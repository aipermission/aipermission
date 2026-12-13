package messagequeue

import (
	"context"
	"database/sql"
	"fmt"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	gatewaydb "github.com/aipermission/aipermission/backend/internal/db"
)

func TestStoreValidatesScopesRedactsAndMarksRead(t *testing.T) {
	database := openTestDatabase(t)
	tokenID := insertTestToken(t, database)
	firstRuntime := insertTestRuntime(t, database, "first", "active", "live_console")
	secondRuntime := insertTestRuntime(t, database, "second", "active", "live_console")
	archivedRuntime := insertTestRuntime(t, database, "archived", "archived", "live_console")
	nonConsoleRuntime := insertTestRuntime(t, database, "action", "active", "structured_action")
	store := NewStore(database, func(_ context.Context, value string) string {
		return strings.ReplaceAll(value, "secret-value", "[REDACTED]")
	})

	for name, request := range map[string]CreateRequest{
		"missing token":    {Message: "hello"},
		"unknown token":    {TokenID: tokenID + 999, Message: "hello"},
		"empty message":    {TokenID: tokenID, Message: " "},
		"bad direction":    {TokenID: tokenID, Direction: "sideways", Message: "hello"},
		"archived runtime": {TokenID: tokenID, RuntimeID: &archivedRuntime, Message: "hello"},
		"wrong capability": {TokenID: tokenID, RuntimeID: &nonConsoleRuntime, Message: "hello"},
	} {
		t.Run(name, func(t *testing.T) {
			if _, err := store.Insert(context.Background(), request); err == nil {
				t.Fatal("expected insert to fail")
			}
		})
	}
	tooLarge := strings.Repeat("x", MaxMessageBytes+1)
	if _, err := store.Insert(context.Background(), CreateRequest{TokenID: tokenID, Message: tooLarge}); err == nil || !strings.Contains(err.Error(), "8192 bytes or less") {
		t.Fatalf("unexpected size validation: %v", err)
	}

	first, err := store.Insert(context.Background(), CreateRequest{
		TokenID: tokenID, RuntimeID: &firstRuntime, Message: " token=secret-value ",
	})
	if err != nil {
		t.Fatalf("insert first message: %v", err)
	}
	if first.Message != "token=[REDACTED]" || first.TargetName != "first" {
		t.Fatalf("unexpected persisted record: %#v", first)
	}
	reply, err := store.Insert(context.Background(), CreateRequest{
		TokenID: tokenID, RuntimeID: &secondRuntime, Direction: "ai_to_user", Message: "reply",
	})
	if err != nil {
		t.Fatalf("insert reply: %v", err)
	}
	items, err := store.List(context.Background(), Filter{RuntimeID: firstRuntime})
	if err != nil || len(items) != 1 || items[0].ID != first.ID {
		t.Fatalf("filtered list mismatch: items=%#v err=%v", items, err)
	}
	count, err := store.MarkRuntimeRead(context.Background(), secondRuntime, []int64{reply.ID})
	if err != nil || count != 1 {
		t.Fatalf("mark read: count=%d err=%v", count, err)
	}
	replies, err := store.List(context.Background(), Filter{Direction: "ai_to_user"})
	if err != nil || len(replies) != 1 || replies[0].ConsumedAt == nil {
		t.Fatalf("marked reply mismatch: items=%#v err=%v", replies, err)
	}
}

func TestStorePrefersSessionThenRuntimeThenGeneric(t *testing.T) {
	database := openTestDatabase(t)
	tokenID := insertTestToken(t, database)
	runtimeID := insertTestRuntime(t, database, "worker", "active", "live_console")
	otherRuntimeID := insertTestRuntime(t, database, "other", "active", "live_console")
	sessionOne := insertTestSession(t, database, runtimeID, "one")
	sessionTwo := insertTestSession(t, database, runtimeID, "two")
	store := NewStore(database, nil)

	mismatch := CreateRequest{TokenID: tokenID, RuntimeID: &otherRuntimeID, SessionID: &sessionOne, Message: "wrong"}
	if _, err := store.Insert(context.Background(), mismatch); err == nil || !strings.Contains(err.Error(), "does not belong") {
		t.Fatalf("expected session mismatch, got %v", err)
	}
	for _, request := range []CreateRequest{
		{TokenID: tokenID, RuntimeID: &runtimeID, SessionID: &sessionOne, Message: "session-one"},
		{TokenID: tokenID, RuntimeID: &runtimeID, Message: "runtime"},
		{TokenID: tokenID, Message: "generic"},
		{TokenID: tokenID, RuntimeID: &runtimeID, SessionID: &sessionTwo, Message: "session-two"},
	} {
		if _, err := store.Insert(context.Background(), request); err != nil {
			t.Fatalf("insert %q: %v", request.Message, err)
		}
	}
	assertNextMessage(t, store, tokenID, runtimeID, sessionTwo, "session-two")
	assertNextMessage(t, store, tokenID, runtimeID, 0, "runtime")
	assertNextMessage(t, store, tokenID, runtimeID, sessionOne, "session-one")
	assertNextMessage(t, store, tokenID, runtimeID, 0, "generic")
	empty := insertTestAction(t, database, tokenID, runtimeID, nil)
	if note, err := store.DeliveryForAction(t.Context(), tokenID, empty, nil); err != nil || note != nil {
		t.Fatalf("expected empty queue, note=%v err=%v", note, err)
	}
}

func TestStoreConsumesMessageAtMostOnceConcurrently(t *testing.T) {
	database := openTestDatabase(t)
	tokenID := insertTestToken(t, database)
	runtimeID := insertTestRuntime(t, database, "worker", "active", "live_console")
	store := NewStore(database, nil)
	if _, err := store.Insert(context.Background(), CreateRequest{TokenID: tokenID, RuntimeID: &runtimeID, Message: "once"}); err != nil {
		t.Fatalf("insert message: %v", err)
	}

	var consumed atomic.Int32
	var failures atomic.Int32
	var wait sync.WaitGroup
	for range 8 {
		requestID := insertTestAction(t, database, tokenID, runtimeID, nil)
		wait.Add(1)
		go func() {
			defer wait.Done()
			note, err := store.DeliveryForAction(t.Context(), tokenID, requestID, nil)
			if err != nil {
				failures.Add(1)
				return
			}
			if note != nil {
				consumed.Add(1)
			}
		}()
	}
	wait.Wait()
	if failures.Load() != 0 || consumed.Load() != 1 {
		t.Fatalf("concurrent consume failures=%d consumed=%d", failures.Load(), consumed.Load())
	}
}

func TestEnqueueUserNoteParticipatesInCallerTransaction(t *testing.T) {
	database := openTestDatabase(t)
	tokenID := insertTestToken(t, database)
	tx, err := database.BeginTx(context.Background(), nil)
	if err != nil {
		t.Fatalf("begin transaction: %v", err)
	}
	if err := EnqueueUserNote(context.Background(), tx, tokenID, " operator note "); err != nil {
		t.Fatalf("enqueue note: %v", err)
	}
	if err := tx.Rollback(); err != nil {
		t.Fatalf("rollback: %v", err)
	}
	items, err := NewStore(database, nil).List(context.Background(), Filter{TokenID: tokenID})
	if err != nil || len(items) != 0 {
		t.Fatalf("rolled-back note persisted: items=%#v err=%v", items, err)
	}

	if err := EnqueueUserNote(context.Background(), database, tokenID, " operator note "); err != nil {
		t.Fatalf("enqueue committed note: %v", err)
	}
	items, err = NewStore(database, nil).List(context.Background(), Filter{TokenID: tokenID})
	if err != nil || len(items) != 1 || items[0].Message != "operator note" {
		t.Fatalf("committed note mismatch: items=%#v err=%v", items, err)
	}
}

func assertNextMessage(t *testing.T, store *Store, tokenID, runtimeID, sessionID int64, want string) {
	t.Helper()
	var session *int64
	if sessionID > 0 {
		session = &sessionID
	}
	requestID := insertTestAction(t, store.database, tokenID, runtimeID, session)
	note, err := store.DeliveryForAction(t.Context(), tokenID, requestID, session)
	if err != nil || note == nil || note.Message != want {
		t.Fatalf("consume next: got=%v want=%q err=%v", note, want, err)
	}
	replay, err := store.DeliveryForAction(t.Context(), tokenID, requestID, session)
	if err != nil || replay == nil || *replay != *note {
		t.Fatalf("replay: got=%v want=%v err=%v", replay, note, err)
	}
}

func insertTestAction(t *testing.T, database *sql.DB, tokenID, runtimeID int64, session *int64) int64 {
	t.Helper()
	result, err := database.Exec(`INSERT INTO connector_action_requests
 (token_id,target_id,profile_id,connector_kind,action_name,status,created_at,session_id,session_generation)
 SELECT ?,target_id,profile_id,connector_kind,'inspect','running',datetime('now'),?,(SELECT generation FROM console_sessions WHERE id=?)
 FROM connector_runtime_surfaces WHERE id=?`, tokenID, session, session, runtimeID)
	if err != nil {
		t.Fatal(err)
	}
	id, _ := result.LastInsertId()
	return id
}

func openTestDatabase(t *testing.T) *sql.DB {
	t.Helper()
	database, err := gatewaydb.OpenEncrypted(filepath.Join(t.TempDir(), "messages.db"), "test-password")
	if err != nil {
		t.Fatalf("open test database: %v", err)
	}
	t.Cleanup(func() { _ = database.Close() })
	return database
}

func insertTestToken(t *testing.T, database *sql.DB) int64 {
	t.Helper()
	result, err := database.Exec(`
		INSERT INTO api_tokens (name, token_hash, token_prefix, created_at, updated_at)
		VALUES (?, ?, ?, datetime('now'), datetime('now'))`,
		fmt.Sprintf("agent-%d", time.Now().UnixNano()), fmt.Sprintf("hash-%d", time.Now().UnixNano()), "aip_test")
	if err != nil {
		t.Fatalf("insert token: %v", err)
	}
	id, _ := result.LastInsertId()
	return id
}

func insertTestRuntime(t *testing.T, database *sql.DB, name, status, capability string) int64 {
	t.Helper()
	result, err := database.Exec(`
		INSERT INTO connector_targets (project_id, connector_kind, name, config_json, status, created_at, updated_at)
		VALUES ((SELECT id FROM projects WHERE slug = 'ungrouped'), 'test', ?, '{}', 'active', datetime('now'), datetime('now'))`, name)
	if err != nil {
		t.Fatalf("insert target: %v", err)
	}
	targetID, _ := result.LastInsertId()
	result, err = database.Exec(`
		INSERT INTO connector_credential_profiles
			(target_id, connector_kind, kind, label, public_json, encrypted_secret_json, status, created_at, updated_at)
		VALUES (?, 'test', 'test', 'default', '{}', '', 'active', datetime('now'), datetime('now'))`, targetID)
	if err != nil {
		t.Fatalf("insert profile: %v", err)
	}
	profileID, _ := result.LastInsertId()
	result, err = database.Exec(`
		INSERT INTO connector_runtime_surfaces
			(connector_kind, target_id, profile_id, capability_kind, label, status, created_at, updated_at)
		VALUES ('test', ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`, targetID, profileID, capability, capability, status)
	if err != nil {
		t.Fatalf("insert runtime: %v", err)
	}
	runtimeID, _ := result.LastInsertId()
	return runtimeID
}

func insertTestSession(t *testing.T, database *sql.DB, runtimeID int64, name string) int64 {
	t.Helper()
	result, err := database.Exec(`
		INSERT INTO console_sessions (runtime_id, generation, name, status, transcript, cols, rows, created_at, updated_at)
		VALUES (?, ?, ?, 'connected', '', 120, 32, datetime('now'), datetime('now'))`, runtimeID, time.Now().UnixNano(), name)
	if err != nil {
		t.Fatalf("insert session: %v", err)
	}
	id, _ := result.LastInsertId()
	return id
}

func TestUnreadGroupsReachBeyondRecentConversationAcrossTokens(t *testing.T) {
	db := openTestDatabase(t)
	store := NewStore(db, nil)
	runtimeID := insertTestRuntime(t, db, "first", "active", "live_console")
	first, second := insertTestToken(t, db), insertTestToken(t, db)
	removed := insertTestRuntime(t, db, "removed", "active", "live_console")
	for _, runtime := range []*int64{nil, &removed} {
		if _, err := store.Insert(t.Context(), CreateRequest{TokenID: first, RuntimeID: runtime, Direction: "ai_to_user", Message: "no console"}); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := db.Exec("DELETE FROM connector_runtime_surfaces WHERE id=?", removed); err != nil {
		t.Fatal(err)
	}
	for _, input := range []struct {
		token     int64
		direction string
		count     int
	}{{first, "ai_to_user", 1}, {first, "user_to_ai", 101}, {second, "ai_to_user", 102}} {
		if _, err := db.Exec(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<?)
			INSERT INTO message_queue(token_id,runtime_id,direction,message,created_at) SELECT ?,?,?,'note',datetime('now') FROM seq`, input.count, input.token, runtimeID, input.direction); err != nil {
			t.Fatal(err)
		}
	}
	groups, err := store.Unread(t.Context())
	if err != nil || len(groups) != 2 || groups[0].Count != 102 || groups[1].Count != 1 || groups[1].TokenID != first {
		t.Fatalf("unread: %+v %v", groups, err)
	}
	for _, token := range []int64{first, second} {
		items, err := store.List(t.Context(), Filter{TokenID: token, RuntimeID: runtimeID})
		if err != nil || len(items) != 100 || items[0].TokenID != token || items[0].Direction != "ai_to_user" {
			t.Fatalf("page: token=%d rows=%d err=%v", token, len(items), err)
		}
		if _, err := store.MarkRuntimeRead(t.Context(), runtimeID, []int64{items[0].ID}); err != nil {
			t.Fatal(err)
		}
	}
	groups, err = store.Unread(t.Context())
	if err != nil || len(groups) != 1 || groups[0].TokenID != second || groups[0].Count != 101 {
		t.Fatalf("remaining: %+v %v", groups, err)
	}
}
