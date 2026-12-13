package messagequeue

import "context"

type UnreadGroup struct {
	TokenID   int64  `json:"token_id"`
	RuntimeID *int64 `json:"runtime_id,omitempty"`
	Count     int    `json:"unread_count"`
}

// Unread groups do not include message bodies or depend on the conversation page limit.
func (s *Store) Unread(ctx context.Context) ([]UnreadGroup, error) {
	if err := s.ready(); err != nil {
		return nil, err
	}
	rows, err := s.database.QueryContext(ctx, `
		SELECT token_id,runtime_id,COUNT(*) FROM message_queue
		WHERE direction='ai_to_user' AND consumed_at IS NULL AND runtime_id IS NOT NULL
		GROUP BY token_id,runtime_id ORDER BY MAX(id) DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	groups := []UnreadGroup{}
	for rows.Next() {
		var group UnreadGroup
		if err := rows.Scan(&group.TokenID, &group.RuntimeID, &group.Count); err != nil {
			return nil, err
		}
		groups = append(groups, group)
	}
	return groups, rows.Err()
}
