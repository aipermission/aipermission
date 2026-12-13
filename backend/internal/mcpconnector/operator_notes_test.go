package mcpconnector_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/messagequeue"
)

func TestOperatorNotesRequireAuthorizedOptInAndReplayOnConcurrentPoll(t *testing.T) {
	f := newDiscoveryFixture(t)
	auth, request, content := nativeOutputFixture(t, f)
	db := f.database
	token := f.scope.TokenID
	_, err := db.Exec(`INSERT INTO connector_action_requests(id,token_id,target_id,profile_id,connector_kind,action_name,status,created_at)
 VALUES(?,?,?,?,'fixture','inspect','running',datetime('now'))`, request.ID, token, request.TargetID, request.ProfileID)
	if err != nil {
		t.Fatal(err)
	}
	for _, message := range []string{"approved note", "later note"} {
		if err := messagequeue.EnqueueUserNote(t.Context(), db, token, message); err != nil {
			t.Fatal(err)
		}
	}
	read := func(optIn bool) string {
		r := httptest.NewRequest(http.MethodGet, "/", nil)
		if optIn {
			r.Header.Set("X-AIPermission-Operator-Notes", "1")
		}
		w := httptest.NewRecorder()
		auth.Deliver(w, r, token, request, content)
		var body struct {
			Note *messagequeue.Delivery `json:"operator_note"`
		}
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &body) != nil {
			t.Errorf("invalid response: %d", w.Code)
		}
		if body.Note == nil {
			return ""
		}
		return body.Note.Message
	}
	if read(false) != "" {
		t.Fatal("unexpected legacy note")
	}
	auth.MCPStarted = func() bool { return false }
	if read(true) != "" {
		t.Fatal("unexpected withheld note")
	}
	auth.MCPStarted = func() bool { return true }
	var wg sync.WaitGroup
	for range 2 {
		wg.Go(func() {
			if got := read(true); got != "approved note" {
				t.Errorf("poll note=%q", got)
			}
		})
	}
	wg.Wait()
	var consumed int
	if err := db.QueryRow("SELECT count(*) FROM message_queue WHERE consumed_at IS NOT NULL").Scan(&consumed); err != nil || consumed != 1 {
		t.Fatalf("consumed=%d err=%v", consumed, err)
	}
}
