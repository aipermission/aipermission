package filetransfer

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

func (s *Store) ListBatches(ctx context.Context, filter BatchListFilter) ([]BatchRecord, int, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, 0, err
	}
	defer tx.Rollback()
	filter = normalizeBatchListFilter(filter)
	where, args := batchListWhere(filter)
	countQuery := `SELECT COUNT(*) FROM file_transfer_batches b LEFT JOIN connector_runtime_surfaces rs ON rs.id = b.runtime_id LEFT JOIN connector_credential_profiles cp ON cp.id = rs.profile_id AND cp.target_id = rs.target_id AND cp.connector_kind = rs.connector_kind LEFT JOIN connector_targets ct ON ct.id = cp.target_id AND ct.connector_kind = cp.connector_kind` + where
	var total int
	if err := tx.QueryRowContext(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, fmt.Errorf("count file transfer batches: %w", err)
	}

	query := `
		SELECT b.id, b.runtime_id, COALESCE(ct.name, ''), b.direction, b.source, b.status,
			b.archive_name, COALESCE(b.approval_note, ''), COALESCE(b.overwrite, 0), b.archive_path, COALESCE(b.archive_expires_at, ''), b.total_items, b.completed_items, b.failed_items,
			b.canceled_items, b.size_bytes, b.transferred_bytes, b.bytes_per_second,
			b.eta_seconds, b.error, b.failure_kind, b.created_at, COALESCE(b.started_at, ''),
			COALESCE(b.completed_at, ''), b.updated_at
		FROM file_transfer_batches b
		LEFT JOIN connector_runtime_surfaces rs ON rs.id = b.runtime_id
		LEFT JOIN connector_credential_profiles cp ON cp.id = rs.profile_id AND cp.target_id = rs.target_id AND cp.connector_kind = rs.connector_kind
		LEFT JOIN connector_targets ct ON ct.id = cp.target_id AND ct.connector_kind = cp.connector_kind` + where + `
		ORDER BY b.created_at DESC, b.id DESC
		LIMIT ? OFFSET ?`
	args = append(args, filter.Limit, filter.Offset)
	rows, err := tx.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, 0, fmt.Errorf("list file transfer batches: %w", err)
	}
	defer rows.Close()

	items := []BatchRecord{}
	for rows.Next() {
		var item BatchRecord
		var overwrite int
		if err := rows.Scan(
			&item.ID,
			&item.RuntimeID,
			&item.TargetName,
			&item.Direction,
			&item.Source,
			&item.Status,
			&item.ArchiveName,
			&item.ApprovalNote,
			&overwrite,
			&item.ArchivePath,
			&item.ArchiveExpiresAt,
			&item.TotalItems,
			&item.CompletedItems,
			&item.FailedItems,
			&item.CanceledItems,
			&item.SizeBytes,
			&item.TransferredBytes,
			&item.BytesPerSecond,
			&item.ETASeconds,
			&item.Error,
			&item.FailureKind,
			&item.CreatedAt,
			&item.StartedAt,
			&item.CompletedAt,
			&item.UpdatedAt,
		); err != nil {
			return nil, 0, fmt.Errorf("scan file transfer batch: %w", err)
		}
		item.Overwrite = overwrite != 0
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, fmt.Errorf("iterate file transfer batches: %w", err)
	}
	// Release the parent cursor before loading children on the single-connection store.
	if err := rows.Close(); err != nil {
		return nil, 0, fmt.Errorf("close file transfer batches: %w", err)
	}
	if err := loadBatchPageItems(ctx, tx, items); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func loadBatchPageItems(ctx context.Context, tx *sql.Tx, batches []BatchRecord) error {
	if len(batches) == 0 {
		return nil
	}
	args := make([]any, len(batches))
	indexes := make(map[int64]int, len(batches))
	for index, batch := range batches {
		args[index] = batch.ID
		indexes[batch.ID] = index
	}
	rows, err := tx.QueryContext(ctx, transferSelect+
		` WHERE ft.batch_id IN (`+placeholders(len(batches))+`) ORDER BY ft.batch_id ASC, ft.queue_index ASC, ft.id ASC`, args...)
	if err != nil {
		return fmt.Errorf("list file transfer batch items for page: %w", err)
	}
	defer rows.Close()
	for rows.Next() {
		item, err := scanTransfer(rows)
		if err != nil {
			return fmt.Errorf("scan file transfer batch item for page: %w", err)
		}
		index := indexes[item.BatchID]
		batches[index].Items = append(batches[index].Items, item)
	}
	if err := rows.Err(); err != nil {
		return fmt.Errorf("iterate file transfer batch items for page: %w", err)
	}
	return nil
}

func (s *Store) CreateBatch(ctx context.Context, request CreateBatchRequest) (BatchRecord, error) {
	normalized, err := normalizeBatchCreateRequest(request)
	if err != nil {
		return BatchRecord{}, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return BatchRecord{}, fmt.Errorf("begin file transfer batch: %w", err)
	}
	defer tx.Rollback()
	batchID, err := insertBatch(ctx, tx, normalized, nowString())
	if err != nil {
		return BatchRecord{}, err
	}
	if err := syncBatchTransferHistoryWithExecutor(ctx, tx, batchID); err != nil {
		return BatchRecord{}, err
	}
	return commitBatch(ctx, tx, batchID)
}

func (s *Store) CreateBatchIdempotent(ctx context.Context, request CreateBatchRequest, claim IdempotencyClaim) (BatchRecord, bool, error) {
	normalized, err := normalizeBatchCreateRequest(request)
	if err != nil {
		return BatchRecord{}, false, err
	}
	claim, err = normalizeIdempotencyClaim(claim, IdempotencyResourceBatch)
	if err != nil {
		return BatchRecord{}, false, err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return BatchRecord{}, false, fmt.Errorf("begin idempotent file transfer batch: %w", err)
	}
	defer tx.Rollback()
	record, created, err := claimIdempotencyKey(ctx, tx, claim)
	if err != nil {
		return BatchRecord{}, false, err
	}
	if !created {
		_ = tx.Rollback()
		batch, getErr := s.createdBatch(ctx, record.ResourceID)
		if errors.Is(getErr, ErrNotFound) {
			return BatchRecord{}, false, ErrIdempotencyResultExpired
		}
		return batch, false, getErr
	}
	batchID, err := insertBatch(ctx, tx, normalized, nowString())
	if err != nil {
		return BatchRecord{}, false, err
	}
	if err := syncBatchTransferHistoryWithExecutor(ctx, tx, batchID); err != nil {
		return BatchRecord{}, false, err
	}
	if err := completeIdempotencyClaim(ctx, tx, claim, batchID); err != nil {
		return BatchRecord{}, false, err
	}
	batch, err := commitBatch(ctx, tx, batchID)
	return batch, err == nil, err
}

func commitBatch(ctx context.Context, tx *sql.Tx, id int64) (BatchRecord, error) {
	batch, err := getBatch(ctx, tx, id)
	if err != nil {
		return BatchRecord{}, err
	}
	if err := tx.Commit(); err != nil {
		return BatchRecord{}, fmt.Errorf("commit file transfer batch: %w", err)
	}
	return batch, nil
}

func insertBatch(ctx context.Context, tx *sql.Tx, request CreateBatchRequest, now string) (int64, error) {
	var totalSize int64
	for _, item := range request.Items {
		totalSize += item.SizeBytes
	}
	result, err := tx.ExecContext(ctx, `
		INSERT INTO file_transfer_batches (
			runtime_id, direction, source, status, archive_name, approval_note, overwrite, total_items,
			size_bytes, eta_seconds, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		request.RuntimeID,
		request.Direction,
		request.Source,
		request.Status,
		request.ArchiveName,
		request.ApprovalNote,
		boolInt(request.Overwrite),
		len(request.Items),
		totalSize,
		-1,
		now,
		now,
	)
	if err != nil {
		return 0, fmt.Errorf("create file transfer batch: %w", err)
	}
	batchID, err := result.LastInsertId()
	if err != nil {
		return 0, fmt.Errorf("read file transfer batch id: %w", err)
	}
	for i, item := range request.Items {
		item.BatchID = batchID
		item.QueueIndex = i
		_, err := insertTransfer(ctx, tx, item, request.Status, now)
		if err != nil {
			return 0, fmt.Errorf("create file transfer batch item: %w", err)
		}
	}
	return batchID, nil
}

func (s *Store) createdBatch(ctx context.Context, batchID int64) (BatchRecord, error) {
	return s.GetBatch(ctx, batchID)
}

func (s *Store) GetBatch(ctx context.Context, id int64) (BatchRecord, error) {
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return BatchRecord{}, err
	}
	defer tx.Rollback()
	return getBatch(ctx, tx, id)
}

func getBatch(ctx context.Context, db transferReader, id int64) (BatchRecord, error) {
	var item BatchRecord
	var overwrite int
	err := db.QueryRowContext(ctx, `
		SELECT b.id, b.runtime_id, COALESCE(ct.name, ''), b.direction, b.source, b.status,
			b.archive_name, COALESCE(b.approval_note, ''), COALESCE(b.overwrite, 0), b.archive_path, COALESCE(b.archive_expires_at, ''), b.total_items, b.completed_items, b.failed_items,
			b.canceled_items, b.size_bytes, b.transferred_bytes, b.bytes_per_second,
			b.eta_seconds, b.error, b.failure_kind, b.created_at, COALESCE(b.started_at, ''),
			COALESCE(b.completed_at, ''), b.updated_at
		FROM file_transfer_batches b
		LEFT JOIN connector_runtime_surfaces rs ON rs.id = b.runtime_id
		LEFT JOIN connector_credential_profiles cp ON cp.id = rs.profile_id AND cp.target_id = rs.target_id AND cp.connector_kind = rs.connector_kind
		LEFT JOIN connector_targets ct ON ct.id = cp.target_id AND ct.connector_kind = cp.connector_kind
		WHERE b.id = ?`,
		id,
	).Scan(
		&item.ID,
		&item.RuntimeID,
		&item.TargetName,
		&item.Direction,
		&item.Source,
		&item.Status,
		&item.ArchiveName,
		&item.ApprovalNote,
		&overwrite,
		&item.ArchivePath,
		&item.ArchiveExpiresAt,
		&item.TotalItems,
		&item.CompletedItems,
		&item.FailedItems,
		&item.CanceledItems,
		&item.SizeBytes,
		&item.TransferredBytes,
		&item.BytesPerSecond,
		&item.ETASeconds,
		&item.Error,
		&item.FailureKind,
		&item.CreatedAt,
		&item.StartedAt,
		&item.CompletedAt,
		&item.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return BatchRecord{}, ErrNotFound
	}
	if err != nil {
		return BatchRecord{}, fmt.Errorf("get file transfer batch: %w", err)
	}
	item.Overwrite = overwrite != 0
	items, err := listBatchItems(ctx, db, id)
	if err != nil {
		return BatchRecord{}, err
	}
	item.Items = items
	return item, nil
}

func (s *Store) ListBatchItems(ctx context.Context, batchID int64) ([]Record, error) {
	return listBatchItems(ctx, s.db, batchID)
}

func listBatchItems(ctx context.Context, db transferReader, batchID int64) ([]Record, error) {
	rows, err := db.QueryContext(ctx, transferSelect+` WHERE ft.batch_id = ? ORDER BY ft.queue_index ASC, ft.id ASC`, batchID)
	if err != nil {
		return nil, fmt.Errorf("list file transfer batch items: %w", err)
	}
	defer rows.Close()
	var items []Record
	for rows.Next() {
		item, err := scanTransfer(rows)
		if err != nil {
			return nil, fmt.Errorf("scan file transfer batch item: %w", err)
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate file transfer batch items: %w", err)
	}
	return items, nil
}

func (s *Store) NextBatchPendingItem(ctx context.Context, batchID int64) (Record, error) {
	item, err := scanTransfer(s.db.QueryRowContext(ctx,
		transferSelect+` WHERE ft.batch_id = ? AND ft.status = ? ORDER BY ft.queue_index ASC, ft.id ASC LIMIT 1`,
		batchID, StatusPending,
	))
	if errors.Is(err, sql.ErrNoRows) {
		return Record{}, ErrNotFound
	} else if err != nil {
		return Record{}, fmt.Errorf("get next pending file transfer batch item: %w", err)
	}
	return item, nil
}

func (s *Store) UpdatePendingBatchItemSizes(ctx context.Context, batchID int64, sizes map[int64]int64) error {
	if batchID < 1 || len(sizes) == 0 {
		return ErrInvalidArgument
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin file transfer batch size update: %w", err)
	}
	defer tx.Rollback()
	for itemID, size := range sizes {
		if itemID < 1 || size < 0 {
			return ErrInvalidArgument
		}
		result, err := tx.ExecContext(ctx, `
			UPDATE file_transfers
			SET size_bytes = ?, updated_at = ?
			WHERE id = ? AND batch_id = ? AND status = ?`,
			size,
			nowString(),
			itemID,
			batchID,
			StatusPending,
		)
		if err != nil {
			return fmt.Errorf("update pending file transfer size: %w", err)
		}
		rows, err := result.RowsAffected()
		if err != nil {
			return fmt.Errorf("read pending file transfer size rows: %w", err)
		}
		if rows != 1 {
			return ErrInvalidState
		}
	}
	if err := recalculateBatch(ctx, tx, batchID); err != nil {
		return err
	}
	if err := syncBatchTransferHistoryWithExecutor(ctx, tx, batchID); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit file transfer batch size update: %w", err)
	}
	return nil
}
