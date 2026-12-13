package messagequeue

import "testing"

func TestRetentionCannotGiveTheSameRequestAnotherNote(t *testing.T) {
	db := openTestDatabase(t)
	token := insertTestToken(t, db)
	runtime := insertTestRuntime(t, db, "first", "active", "live_console")
	id := insertTestAction(t, db, token, runtime, nil)
	store := NewStore(db, nil)
	for _, text := range []string{"old", "next"} {
		if err := EnqueueUserNote(t.Context(), db, token, text); err != nil {
			t.Fatal(err)
		}
	}
	first, err := store.DeliveryForAction(t.Context(), token, id, nil)
	if err != nil || first == nil || first.Message != "old" {
		t.Fatalf("first = %+v %v", first, err)
	}
	if _, err := db.Exec("DELETE FROM message_queue WHERE id=?", first.ID); err != nil {
		t.Fatal(err)
	}
	if replay, err := store.DeliveryForAction(t.Context(), token, id, nil); err != nil || replay != nil {
		t.Fatalf("purged replay = %+v %v", replay, err)
	}
	assertNextMessage(t, store, token, runtime, 0, "next")
	if _, err := db.Exec("DELETE FROM connector_action_requests WHERE id=?", id); err != nil {
		t.Fatal(err)
	}
	var count int
	if err := db.QueryRow("SELECT COUNT(*) FROM operator_note_claims WHERE request_id=?", id).Scan(&count); err != nil || count != 0 {
		t.Fatalf("retired request still owns %d claims: %v", count, err)
	}
}

func TestDeliveryDoesNotBroadenScopeOrEnrollOldMessages(t *testing.T) {
	db := openTestDatabase(t)
	token := insertTestToken(t, db)
	other := insertTestToken(t, db)
	runtime := insertTestRuntime(t, db, "first", "active", "live_console")
	session := insertTestSession(t, db, runtime, "old")
	store := NewStore(db, nil)
	for _, q := range []CreateRequest{
		{TokenID: token, SessionID: &session, Message: "old session"},
		{TokenID: other, Message: "other token"},
	} {
		if _, err := store.Insert(t.Context(), q); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec("DELETE FROM console_sessions WHERE id=?", session); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec("DROP TRIGGER enroll_operator_note"); err != nil {
		t.Fatal(err)
	}
	if err := EnqueueUserNote(t.Context(), db, token, "pre-migration note"); err != nil {
		t.Fatal(err)
	}
	id := insertTestAction(t, db, token, runtime, nil)
	for _, owner := range []int64{token, other} {
		if note, err := store.DeliveryForAction(t.Context(), owner, id, nil); err != nil || note != nil {
			t.Fatalf("unexpected note = %v, err=%v", note, err)
		}
	}
}

func TestOperatorNoteClaimRollsBackOnConsumeFailure(t *testing.T) {
	db := openTestDatabase(t)
	token := insertTestToken(t, db)
	runtime := insertTestRuntime(t, db, "first", "active", "live_console")
	id := insertTestAction(t, db, token, runtime, nil)
	if err := EnqueueUserNote(t.Context(), db, token, "approval"); err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TRIGGER reject_consume BEFORE UPDATE OF consumed_at ON message_queue
 BEGIN SELECT RAISE(ABORT,'fixture'); END`); err != nil {
		t.Fatal(err)
	}
	store := NewStore(db, nil)
	if note, err := store.DeliveryForAction(t.Context(), token, id, nil); err == nil || note != nil {
		t.Fatalf("unexpected note = %v, err=%v", note, err)
	}
	if _, err := db.Exec("DROP TRIGGER reject_consume"); err != nil {
		t.Fatal(err)
	}
	assertNextMessage(t, store, token, runtime, 0, "approval")
}
