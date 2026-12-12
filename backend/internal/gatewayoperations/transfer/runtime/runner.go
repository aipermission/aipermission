package transferruntime

import (
	"context"
	"errors"
	"fmt"
	"log"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/filetransfer"
	"github.com/aipermission/aipermission/backend/internal/transferjobs"
)

const (
	fileTransferPersistenceRetryInterval  = 100 * time.Millisecond
	fileTransferPersistenceMaxRetryDelay  = 2 * time.Second
	fileTransferPersistenceAttemptTimeout = 2 * time.Second
	fileTransferProgressAttemptTimeout    = 100 * time.Millisecond
)

func transferLaunchError(result transferjobs.LaunchResult) error {
	switch result {
	case transferjobs.LaunchAccepted, transferjobs.LaunchAlreadyRunning:
		return nil
	case transferjobs.LaunchRejectedClosed:
		return ErrRuntimeClosing
	default:
		return ErrLaunchInvalid
	}
}

func (s Runner) RejectTransferLaunch(runtime *Runtime, transferID int64) {
	s.failTransferStart(runtime, transferID, filetransfer.FailureKindInterrupted)
}

func (s Runner) failTransferStart(runtime *Runtime, transferID int64, kind string) {
	var changed bool
	durable := s.persistFileTransferTerminal(runtime, transferID, func(ctx context.Context) (bool, error) {
		var err error
		changed, err = runtime.store.FailWithKind(ctx, transferID, "file transfer could not start", kind)
		return changed, err
	})
	// An existing terminal result can own a valid download.
	if durable && changed {
		s.RemoveTransferTemp(runtime, transferID)
	}
}

func (s Runner) RejectBatchLaunch(runtime *Runtime, batchID int64) {
	s.failBatchStart(runtime, batchID, filetransfer.FailureKindInterrupted)
}

func (s Runner) failBatchStart(runtime *Runtime, batchID int64, kind string) {
	var changed bool
	durable := s.persistFileTransferBatchTerminal(runtime, batchID, func(ctx context.Context) (bool, error) {
		var err error
		changed, err = runtime.store.FailBatchWithKind(ctx, batchID, "file transfer batch could not start", kind)
		return changed, err
	})
	s.cleanupBatchTempsIfDurable(runtime, batchID, durable && changed)
}

func (s Runner) claimTransfer(ctx context.Context, runtime *Runtime, id int64) bool {
	ok, err := runtime.store.MarkRunning(ctx, id)
	if err == nil {
		return ok
	}
	log.Printf("claim file transfer failed transfer=%d error=%v", id, err)
	if classifyFileTransferInterruption(ctx, err) == fileTransferNotInterrupted {
		s.failTransferStart(runtime, id, filetransfer.FailureKindLocalPersistence)
	} else if s.finishFileTransferError(runtime, id, ctx, nil, err) {
		s.RemoveTransferTemp(runtime, id)
	}
	return false
}

func (s Runner) LaunchUpload(ctx context.Context, runtime *Runtime, transferID int64, overwrite bool, execution Execution) error {
	item, err := runtime.store.Get(ctx, transferID)
	if err != nil {
		return err
	}
	if !execution.ValidFor(item.RuntimeID) {
		return ErrExecutionStale
	}
	if item.Source == filetransfer.SourceMCP && (execution.AuthorizeUpload == nil || execution.UploadTokenID < 1) {
		return ErrExecutionStale
	}
	ctx, cancel := context.WithTimeout(context.Background(), s.transferTimeout)
	return transferLaunchError(runtime.jobs.Files.TryLaunch(transferID, cancel, func() {
		s.RunUpload(ctx, runtime, transferID, overwrite, execution)
	}))
}

func (s Runner) RunUpload(ctx context.Context, runtime *Runtime, transferID int64, overwrite bool, execution Execution) {
	if !s.claimTransfer(ctx, runtime, transferID) {
		return
	}
	item, err := runtime.store.Get(ctx, transferID)
	if err != nil {
		if s.finishFileTransferError(runtime, transferID, ctx, &execution, err) {
			s.RemoveTransferTemp(runtime, transferID)
		}
		log.Printf("read file upload failed transfer=%d error=%v", transferID, err)
		return
	}
	options := s.transferOptions(ctx, runtime, transferID, nil, 0)
	result, err := runBoundUpload(ctx, execution, item, overwrite, options)
	if evidenceErr := transferjobs.PersistFileTransferEvidence(runtime.finalization.Context(), runtime.store, transferID, result.Bytes, result.ChecksumSHA256); evidenceErr != nil {
		log.Printf("file upload final evidence unavailable transfer=%d error=%v", transferID, evidenceErr)
		return
	}
	if err != nil {
		if s.finishFileTransferError(runtime, transferID, ctx, &execution, err) {
			s.cleanupTransferTempAfterError(runtime, transferID, item.TempPath, err)
		}
		return
	}
	completed, err := transferjobs.FinalizeSuccessfulFileTransfer(runtime.finalization.Context(), runtime.store, transferID, result.Bytes, result.ChecksumSHA256)
	if err != nil {
		log.Printf("complete file upload failed transfer=%d error=%v", transferID, err)
	}
	if completed || s.transferTerminalDurable(runtime, transferID) {
		s.removeTransferTemp(runtime, transferID, item.TempPath)
	}
	if !completed {
		return
	}
	actor, tokenID := uploadActor(execution)
	runtime.Observe(context.Background(), actor, tokenID, item.RuntimeID, "file_transfer.upload.completed", map[string]any{
		"transfer_id":     transferID,
		"remote_path":     item.RemotePath,
		"bytes":           result.Bytes,
		"checksum_sha256": result.ChecksumSHA256,
		"duration_ms":     result.DurationMS,
	})
}

func (s Runner) LaunchDownload(ctx context.Context, runtime *Runtime, transferID int64, execution Execution) error {
	item, err := runtime.store.Get(ctx, transferID)
	if err != nil {
		return err
	}
	if !execution.ValidFor(item.RuntimeID) {
		return ErrExecutionStale
	}
	ctx, cancel := context.WithTimeout(context.Background(), s.transferTimeout)
	return transferLaunchError(runtime.jobs.Files.TryLaunch(transferID, cancel, func() {
		s.RunDownload(ctx, runtime, transferID, execution)
	}))
}

func (s Runner) RunDownload(ctx context.Context, runtime *Runtime, transferID int64, execution Execution) {
	if !s.claimTransfer(ctx, runtime, transferID) {
		return
	}
	item, err := runtime.store.Get(ctx, transferID)
	if err != nil {
		if s.finishFileTransferError(runtime, transferID, ctx, &execution, err) {
			s.RemoveTransferTemp(runtime, transferID)
		}
		log.Printf("read file download failed transfer=%d error=%v", transferID, err)
		return
	}
	result, err := execution.Adapter.DownloadFile(ctx, execution.Gateway, execution.Runtime, item.RuntimeID, item.RemotePath, item.TempPath, connectors.TransferOptions{
		Progress: s.transferProgress(ctx, runtime, transferID),
		MaxBytes: s.maxObjectBytes,
	})
	if evidenceErr := transferjobs.PersistFileTransferEvidence(runtime.finalization.Context(), runtime.store, transferID, result.Bytes, result.ChecksumSHA256); evidenceErr != nil {
		log.Printf("file download final evidence unavailable transfer=%d error=%v", transferID, evidenceErr)
		return
	}
	if err != nil {
		if s.finishFileTransferError(runtime, transferID, ctx, &execution, err) {
			s.RemoveTempPath(runtime, item.TempPath)
		}
		return
	}
	completed, err := transferjobs.FinalizeSuccessfulFileTransfer(runtime.finalization.Context(), runtime.store, transferID, result.Bytes, result.ChecksumSHA256)
	if err != nil {
		log.Printf("complete file download failed transfer=%d error=%v", transferID, err)
	}
	if completed || s.transferTerminalDurable(runtime, transferID) {
		s.scheduleTransferRecordTempCleanup(runtime, transferID, item.TempPath, time.Now().Add(s.tempTTL))
	}
	if !completed {
		return
	}
	runtime.Observe(context.Background(), "user", nil, item.RuntimeID, "file_transfer.download.completed", map[string]any{
		"transfer_id":     transferID,
		"remote_path":     item.RemotePath,
		"bytes":           result.Bytes,
		"checksum_sha256": result.ChecksumSHA256,
		"duration_ms":     result.DurationMS,
	})
}

func (s Runner) LaunchBatch(ctx context.Context, runtime *Runtime, batchID int64, overwrite bool, execution Execution) error {
	batch, err := runtime.store.GetBatch(ctx, batchID)
	if err != nil {
		return err
	}
	if !execution.ValidFor(batch.RuntimeID) {
		return ErrExecutionStale
	}
	ctx, cancel := context.WithTimeout(context.Background(), s.batchTimeout)
	return transferLaunchError(runtime.jobs.Batches.TryLaunch(batchID, cancel, func() {
		s.runBatch(ctx, runtime, batchID, overwrite, execution)
	}))
}

func (s Runner) runBatch(ctx context.Context, runtime *Runtime, batchID int64, overwrite bool, execution Execution) {
	control := &transferjobs.Control{}
	runtime.jobs.Batches.RegisterControl(batchID, control)
	defer runtime.jobs.Batches.UnregisterControl(batchID)

	if ok, err := runtime.store.MarkBatchRunning(ctx, batchID); err != nil {
		log.Printf("claim file transfer batch failed batch=%d error=%v", batchID, err)
		if classifyFileTransferInterruption(ctx, err) == fileTransferNotInterrupted {
			s.failBatchStart(runtime, batchID, filetransfer.FailureKindLocalPersistence)
		} else {
			s.cleanupBatchTempsIfDurable(runtime, batchID, s.finishFileTransferBatchError(runtime, batchID, ctx, &execution, err))
		}
		return
	} else if !ok {
		return
	}
	batch, err := runtime.store.GetBatch(ctx, batchID)
	if err != nil {
		s.cleanupBatchTempsIfDurable(runtime, batchID, s.finishFileTransferBatchError(runtime, batchID, ctx, &execution, err))
		log.Printf("read file transfer batch before run failed batch=%d error=%v", batchID, err)
		return
	}
	if batch.Direction == filetransfer.DirectionDownload {
		if err := s.validateDownloadBatchBeforeRun(ctx, runtime, batch, execution, control); err != nil {
			if classifyFileTransferInterruption(ctx, err) != fileTransferNotInterrupted {
				s.cleanupBatchTempsIfDurable(runtime, batchID, s.finishFileTransferBatchError(runtime, batchID, ctx, &execution, err))
				return
			}
			message := credentialSafeErrorMessage(&execution, "file transfer batch guardrail rejected", err)
			log.Printf("reject file transfer batch before run batch=%d error=%s", batchID, message)
			durable := s.persistFileTransferBatchTerminal(runtime, batchID, func(ctx context.Context) (bool, error) {
				return runtime.store.FailBatchWithKind(ctx, batchID, message, filetransfer.FailureKindValidation)
			})
			s.cleanupBatchTempsIfDurable(runtime, batchID, durable)
			runtime.Observe(context.Background(), "gateway", nil, batch.RuntimeID, "file_transfer.batch.guardrail_rejected", map[string]any{
				"batch_id": batchID,
				"error":    message,
			})
			return
		}
	}
	batch, err = runtime.store.GetBatch(ctx, batchID)
	if err != nil {
		s.cleanupBatchTempsIfDurable(runtime, batchID, s.finishFileTransferBatchError(runtime, batchID, ctx, &execution, err))
		log.Printf("read file transfer batch failed batch=%d error=%v", batchID, err)
		return
	}
	budget, err := s.downloadBudget(runtime, batch)
	if err != nil {
		s.rejectDownloadBatchBudget(runtime, batchID, &execution, err)
		return
	}
	for {
		if err := control.Wait(ctx); err != nil {
			break
		}
		latest, err := runtime.store.NextBatchPendingItem(ctx, batchID)
		if errors.Is(err, filetransfer.ErrNotFound) {
			break
		}
		if err != nil {
			log.Printf("read next file transfer batch item failed batch=%d error=%v", batchID, err)
			s.cleanupBatchTempsIfDurable(runtime, batchID, s.finishFileTransferBatchError(runtime, batchID, ctx, &execution, err))
			return
		}
		if err := s.runTransferBatchItem(ctx, runtime, latest.ID, overwrite, control, execution, budget); err != nil {
			if errors.Is(err, transferjobs.ErrEvidenceNotDurable) {
				return
			}
			s.rejectDownloadBatchBudget(runtime, batchID, &execution, err)
			return
		}
		_ = runtime.store.RecalculateBatch(context.Background(), batchID)
		if ctx.Err() != nil {
			break
		}
	}
	if ctx.Err() != nil {
		s.cleanupBatchTempsIfDurable(runtime, batchID, s.finishFileTransferBatchError(runtime, batchID, ctx, &execution, ctx.Err()))
		return
	}
	batch, err = transferjobs.PrepareFileTransferBatch(runtime.finalization.Context(), runtime.store, batchID)
	if err != nil {
		log.Printf("prepare completed file transfer batch failed batch=%d error=%v", batchID, err)
		s.cleanupBatchTempsIfDurable(runtime, batchID, s.finishFileTransferBatchError(runtime, batchID, ctx, &execution, err))
		return
	}
	if batch.Direction == filetransfer.DirectionDownload && batch.FailedItems == 0 && batch.CompletedItems > 0 {
		if len(batch.Items) > 1 {
			archivePath, err := s.CreateDownloadArchive(runtime, batch)
			if err != nil {
				log.Printf("create file transfer archive failed batch=%d error=%v", batchID, err)
				message := credentialSafeErrorMessage(&execution, "create file transfer archive failed", err)
				durable := s.persistFileTransferBatchTerminal(runtime, batchID, func(ctx context.Context) (bool, error) {
					return runtime.store.FailBatchWithKind(ctx, batchID, message, filetransfer.FailureKindUnknown)
				})
				s.cleanupBatchTempsIfDurable(runtime, batchID, durable)
				return
			}
			if !s.PersistDownloadBatchArchive(runtime.finalization.Context(), runtime, &batch, archivePath, &execution) {
				return
			}
			batch.ArchivePath = archivePath
		}
	}
	if err := transferjobs.FinalizeFileTransferBatch(runtime.finalization.Context(), runtime.store, batchID); err != nil {
		log.Printf("complete file transfer batch failed batch=%d error=%v", batchID, err)
		return
	}
	if batch.Direction == filetransfer.DirectionDownload && batch.FailedItems == 0 && batch.CompletedItems > 0 {
		s.scheduleBatchTempCleanup(runtime, batch)
	}
}

func (s Runner) PersistDownloadBatchArchive(ctx context.Context, runtime *Runtime, batch *filetransfer.BatchRecord, archivePath string, execution *Execution) bool {
	if batch == nil {
		return false
	}
	attemptCtx, cancel := context.WithTimeout(ctx, fileTransferPersistenceAttemptTimeout)
	expiresAt := time.Now().Add(s.tempTTL)
	err := runtime.store.SetBatchArchive(attemptCtx, batch.ID, archivePath, expiresAt)
	cancel()
	if err != nil {
		log.Printf("set file transfer archive failed batch=%d error=%v", batch.ID, err)
		message := credentialSafeErrorMessage(execution, "persist file transfer archive failed", err)
		if s.persistDownloadBatchArchiveFailure(ctx, runtime, batch.ID, message) {
			batch.ArchivePath = archivePath
			s.scheduleEphemeralBatchTempCleanup(runtime, *batch)
		}
		return false
	}
	batch.ArchiveExpiresAt = expiresAt.UTC().Format(time.RFC3339Nano)
	return true
}

func (s Runner) persistDownloadBatchArchiveFailure(ctx context.Context, runtime *Runtime, batchID int64, message string) bool {
	loggedFailure := false
	retryDelay := fileTransferPersistenceRetryInterval
	for {
		attemptCtx, cancel := context.WithTimeout(ctx, fileTransferPersistenceAttemptTimeout)
		failed, err := runtime.store.FailBatchWithKind(attemptCtx, batchID, message, filetransfer.FailureKindLocalPersistence)
		if err == nil {
			if failed {
				cancel()
				return true
			}
			current, readErr := runtime.store.GetBatch(attemptCtx, batchID)
			if readErr == nil && fileTransferBatchTerminal(current.Status) {
				cancel()
				return true
			}
			err = readErr
			if err == nil {
				err = fmt.Errorf("batch remained %s", current.Status)
			}
		}
		cancel()
		if !loggedFailure {
			log.Printf("persist file transfer archive failure state delayed batch=%d error=%v", batchID, err)
			loggedFailure = true
		}
		timer := time.NewTimer(retryDelay)
		select {
		case <-ctx.Done():
			timer.Stop()
			checkCtx, checkCancel := context.WithTimeout(context.Background(), fileTransferPersistenceAttemptTimeout)
			current, readErr := runtime.store.GetBatch(checkCtx, batchID)
			checkCancel()
			if readErr == nil && fileTransferBatchTerminal(current.Status) {
				return true
			}
			log.Printf("persist file transfer archive failure state stopped batch=%d error=%v", batchID, ctx.Err())
			return false
		case <-timer.C:
		}
		retryDelay = min(retryDelay*2, fileTransferPersistenceMaxRetryDelay)
	}
}

func fileTransferBatchTerminal(status string) bool {
	return status == filetransfer.StatusCompleted || status == filetransfer.StatusFailed || status == filetransfer.StatusCanceled
}

func (s Runner) validateDownloadBatchBeforeRun(ctx context.Context, runtime *Runtime, batch filetransfer.BatchRecord, execution Execution, control *transferjobs.Control) error {
	for {
		epoch := control.PauseEpoch()
		if err := control.Wait(ctx); err != nil {
			return err
		}
		if epoch != 0 {
			latest, err := runtime.store.GetBatch(ctx, batch.ID)
			if err != nil {
				return err
			}
			batch = latest
		}
		err := s.validateDownloadSnapshot(ctx, runtime, batch, execution, control, epoch)
		if control.PauseEpoch() == epoch {
			return err
		}
		// Even a failed stat may describe an item removed while paused.
	}
}

func (s Runner) validateDownloadSnapshot(ctx context.Context, runtime *Runtime, batch filetransfer.BatchRecord, execution Execution, control *transferjobs.Control, epoch uint64) error {
	sizes := make(map[int64]int64, len(batch.Items))
	var totalSize int64
	for _, item := range batch.Items {
		if item.Status != filetransfer.StatusPending {
			continue
		}
		if control.PauseEpoch() != epoch {
			return filetransfer.ErrInvalidState
		}
		status, err := execution.Adapter.StatRemotePath(ctx, execution.Gateway, execution.Runtime, batch.RuntimeID, item.RemotePath)
		if control.PauseEpoch() != epoch {
			return filetransfer.ErrInvalidState
		}
		if err != nil {
			return fmt.Errorf("stat %s before download: %w", item.RemotePath, err)
		}
		if !status.Exists || status.Type != "file" {
			return fmt.Errorf("remote path %s is not an existing regular file", item.RemotePath)
		}
		if status.Size < 0 || status.Size > s.maxObjectBytes {
			err := fmt.Errorf("download object cannot exceed %s", filetransfer.FormatByteLimit(s.maxObjectBytes))
			return fmt.Errorf("%s: %w", item.RemotePath, err)
		}
		if totalSize > s.maxBatchBytes-status.Size {
			return fmt.Errorf("download batch cannot exceed %s total size", filetransfer.FormatByteLimit(s.maxBatchBytes))
		}
		totalSize += status.Size
		sizes[item.ID] = status.Size
	}
	if len(sizes) == 0 {
		return fmt.Errorf("download batch has no pending items")
	}
	return runtime.store.UpdatePendingBatchItemSizes(ctx, batch.ID, sizes)
}

func (s Runner) runTransferBatchItem(ctx context.Context, runtime *Runtime, transferID int64, overwrite bool, control *transferjobs.Control, execution Execution, budget *batchDownloadBudget) error {
	itemCtx, itemCancel := context.WithCancel(ctx)
	runtime.jobs.Files.RegisterCancel(transferID, itemCancel)
	runtime.jobs.Files.RegisterControl(transferID, control)
	defer runtime.jobs.Files.UnregisterCancel(transferID)
	defer runtime.jobs.Files.UnregisterControl(transferID)
	defer itemCancel()

	if !s.claimTransfer(itemCtx, runtime, transferID) {
		return nil
	}
	item, err := runtime.store.Get(itemCtx, transferID)
	if err != nil {
		if s.finishFileTransferError(runtime, transferID, itemCtx, &execution, err) {
			s.RemoveTransferTemp(runtime, transferID)
		}
		log.Printf("read file transfer failed transfer=%d error=%v", transferID, err)
		return nil
	}
	options := s.transferOptions(itemCtx, runtime, transferID, control.Wait, s.maxObjectBytes)
	var result connectors.TransferResult
	if item.Direction == filetransfer.DirectionUpload {
		result, err = runBoundUpload(itemCtx, execution, item, overwrite, options)
	} else {
		result, err = s.downloadBatchItem(itemCtx, runtime, item, execution, options, budget)
	}
	if evidenceErr := transferjobs.PersistFileTransferEvidence(runtime.finalization.Context(), runtime.store, transferID, result.Bytes, result.ChecksumSHA256); evidenceErr != nil {
		return evidenceErr
	}
	if err != nil {
		if s.finishFileTransferError(runtime, transferID, itemCtx, &execution, err) {
			s.cleanupTransferTempAfterError(runtime, transferID, item.TempPath, err)
		}
		if errors.Is(err, connectors.ErrTransferByteLimit) {
			return err
		}
		return nil
	}
	completed, err := transferjobs.FinalizeSuccessfulFileTransfer(runtime.finalization.Context(), runtime.store, transferID, result.Bytes, result.ChecksumSHA256)
	if err != nil {
		log.Printf("complete file transfer failed transfer=%d error=%v", transferID, err)
	}
	if item.Direction == filetransfer.DirectionUpload && (completed || s.transferTerminalDurable(runtime, transferID)) {
		s.removeTransferTemp(runtime, transferID, item.TempPath)
	}
	if !completed {
		return nil
	}
	if item.Direction == filetransfer.DirectionDownload && item.BatchID == 0 {
		s.scheduleTransferRecordTempCleanup(runtime, transferID, item.TempPath, time.Now().Add(s.tempTTL))
	}
	return nil
}

func (s Runner) transferProgress(owner context.Context, runtime *Runtime, transferID int64) connectors.TransferProgress {
	var lastWrite time.Time
	started := time.Now()
	return func(transferred int64, total int64) {
		now := time.Now()
		if transferred != total && now.Sub(lastWrite) < 250*time.Millisecond {
			return
		}
		lastWrite = now
		ctx, cancel := context.WithTimeout(owner, fileTransferProgressAttemptTimeout)
		defer cancel()
		bytesPerSecond, etaSeconds := filetransfer.SpeedAndETA(transferred, total, now.Sub(started))
		if err := runtime.store.UpdateProgressStats(ctx, transferID, transferred, total, bytesPerSecond, etaSeconds); err != nil {
			log.Printf("update file transfer progress failed transfer=%d error=%v", transferID, err)
			return
		}
		item, err := runtime.store.Get(ctx, transferID)
		if err == nil && item.BatchID > 0 {
			if err := runtime.store.RecalculateBatch(ctx, item.BatchID); err != nil {
				log.Printf("recalculate file transfer batch progress failed batch=%d error=%v", item.BatchID, err)
			}
		}
	}
}

func (s Runner) transferOptions(ctx context.Context, runtime *Runtime, transferID int64, wait func(context.Context) error, maxBytes int64) connectors.TransferOptions {
	return connectors.TransferOptions{
		Progress: s.transferProgress(ctx, runtime, transferID), Wait: wait, MaxBytes: maxBytes,
		RecordStaging: func(_ context.Context, ref string) error {
			ctx, cancel := context.WithTimeout(runtime.finalization.Context(), fileTransferPersistenceAttemptTimeout)
			defer cancel()
			return runtime.store.SetRemoteStagingRef(ctx, transferID, ref)
		},
		ClearStaging: func(_ context.Context, ref string) error {
			ctx, cancel := context.WithTimeout(runtime.finalization.Context(), fileTransferPersistenceAttemptTimeout)
			defer cancel()
			return runtime.store.ClearRemoteStagingRef(ctx, transferID, ref)
		},
	}
}
