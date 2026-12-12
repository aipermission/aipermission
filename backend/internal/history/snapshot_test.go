//go:build cgo

package history

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/testkit/testdata/sqlbarrier"
)

func TestHistoryListKeepsCountRowsAndLabelsTogether(t *testing.T) {
	db := openTestDB(t)
	token := insertToken(t, db)
	target, profile := insertTargetProfile(t, db, "postgres", "orders", "username_password", "readonly")
	id := insertConnectorActionRequest(t, db, token, target, profile)
	if err := NewStore(db).SyncConnectorActionRequest(t.Context(), id); err != nil {
		t.Fatal(err)
	}
	label, _, err := NewLabelStore(db).CreateOrGet(t.Context(), "review", "#aabbcc")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec("INSERT INTO history_entry_labels (history_entry_id,label_id,created_at) SELECT id,?,datetime('now') FROM history_entries", label.ID); err != nil {
		t.Fatal(err)
	}
	wait := sqlbarrier.QueueWrite(t, db, "history_entries", "DELETE FROM history_entry_labels WHERE label_id=?", label.ID)
	w := httptest.NewRecorder()
	New(func(http.ResponseWriter) (Scope, bool) { return Scope{Database: db}, true }).ListEntries(w, httptest.NewRequest(http.MethodGet, "/?label_id="+strconv.FormatInt(label.ID, 10), nil))
	wait()
	var page PageResponse
	if err := json.Unmarshal(w.Body.Bytes(), &page); err != nil || page.Total == nil || *page.Total != 1 || len(page.Items) != 1 || len(page.Items[0].Labels) != 1 {
		t.Fatalf("mixed history snapshot: %s %v", w.Body.String(), err)
	}
}
