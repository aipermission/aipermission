package messagequeue

import (
	"context"
	"database/sql"
	"errors"
)

type Delivery struct {
	ID      int64  `json:"id"`
	Message string `json:"message"`
}

// Prefer an existing assignment. Otherwise use the most specific eligible
// scope first and FIFO within that scope. The request, not the caller, supplies
// the profile and session. An empty queue must not start a write transaction.
const deliverySQL = `
 SELECT mq.id,mq.message,claim.request_id IS NOT NULL
 FROM connector_action_requests a
 LEFT JOIN connector_runtime_surfaces rs ON rs.target_id=a.target_id AND rs.profile_id=a.profile_id
  AND rs.connector_kind=a.connector_kind AND rs.capability_kind='live_console' AND rs.status='active'
 LEFT JOIN console_sessions cs ON cs.id=a.session_id AND cs.generation=a.session_generation AND cs.runtime_id=rs.id
 LEFT JOIN operator_note_claims claim ON claim.request_id=a.id
 JOIN operator_note_delivery d ON d.message_id=CASE WHEN claim.request_id IS NOT NULL THEN claim.message_id ELSE
  (SELECT q.id FROM message_queue q JOIN operator_note_delivery eligible ON eligible.message_id=q.id
   WHERE q.token_id=a.token_id AND q.direction='user_to_ai' AND q.consumed_at IS NULL
    AND (eligible.runtime_id IS NULL OR eligible.runtime_id=rs.id)
    AND (eligible.session_id IS NULL OR eligible.session_id=cs.id)
   ORDER BY q.session_id IS NOT NULL DESC,q.runtime_id IS NOT NULL DESC,q.created_at,q.id LIMIT 1) END
 JOIN message_queue mq ON mq.id=d.message_id AND mq.token_id=a.token_id
 WHERE a.id=? AND a.token_id=? AND a.session_id IS ?
  AND (d.runtime_id IS NULL OR d.runtime_id=rs.id)
  AND (d.session_id IS NULL OR d.session_id=cs.id)`

func (s *Store) DeliveryForAction(ctx context.Context, tokenID, requestID int64, sessionID *int64) (*Delivery, error) {
	if err := s.ready(); err != nil {
		return nil, err
	}
	// One re-read resolves simultaneous polls for the same request or note.
	for range 2 {
		var note Delivery
		var assigned bool
		err := s.database.QueryRowContext(ctx, deliverySQL, requestID, tokenID, sessionID).Scan(&note.ID, &note.Message, &assigned)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		if assigned {
			return &note, nil
		}
		claimed, err := s.claim(ctx, note.ID, requestID)
		if err != nil {
			return nil, err
		}
		if claimed {
			return &note, nil
		}
	}
	return nil, nil
}

func (s *Store) claim(ctx context.Context, id, requestID int64) (bool, error) {
	tx, err := s.database.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()
	result, err := tx.ExecContext(ctx, `INSERT INTO operator_note_claims(request_id,message_id)
 SELECT ?,message_id FROM operator_note_delivery WHERE message_id=?
 ON CONFLICT DO NOTHING`, requestID, id)
	if err != nil {
		return false, err
	}
	if n, err := result.RowsAffected(); err != nil || n == 0 {
		return false, err
	}
	result, err = tx.ExecContext(ctx, `UPDATE message_queue SET consumed_at=? WHERE id=? AND consumed_at IS NULL`, nowUTC(), id)
	if err != nil {
		return false, err
	}
	if n, err := result.RowsAffected(); err != nil || n == 0 {
		return false, err
	}
	return true, tx.Commit()
}
