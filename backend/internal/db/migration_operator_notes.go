package db

// Enroll only new notes. Older rows may have already lost their original
// session or runtime through SET NULL and must not become token-wide messages.
func operatorNoteMigration() migration {
	return migration{
		version:     44,
		description: "scope-preserving operator note delivery",
		statements: []string{
			`CREATE TABLE IF NOT EXISTS operator_note_delivery (
 message_id INTEGER PRIMARY KEY REFERENCES message_queue(id) ON DELETE CASCADE,
 runtime_id INTEGER REFERENCES connector_runtime_surfaces(id) ON DELETE CASCADE,
 session_id INTEGER REFERENCES console_sessions(id) ON DELETE CASCADE
 )`,
			// Retention may delete a message before its request. Keep only the
			// request identity so replay cannot claim a second note.
			`CREATE TABLE IF NOT EXISTS operator_note_claims (
 request_id INTEGER PRIMARY KEY REFERENCES connector_action_requests(id) ON DELETE CASCADE,
 message_id INTEGER UNIQUE REFERENCES operator_note_delivery(message_id) ON DELETE SET NULL
 )`,
			`CREATE INDEX IF NOT EXISTS idx_note_delivery_runtime ON operator_note_delivery(runtime_id)`,
			`CREATE INDEX IF NOT EXISTS idx_note_delivery_session ON operator_note_delivery(session_id)`,
			`CREATE TRIGGER IF NOT EXISTS enroll_operator_note AFTER INSERT ON message_queue
 WHEN NEW.direction='user_to_ai'
 BEGIN
 INSERT INTO operator_note_delivery(message_id,runtime_id,session_id)
 VALUES (NEW.id,NEW.runtime_id,NEW.session_id);
 END`,
		},
	}
}
