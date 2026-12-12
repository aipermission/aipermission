//go:build cgo

package sqlstore

import (
	"path/filepath"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/db"
	"github.com/aipermission/aipermission/backend/internal/testkit/testdata/sqlbarrier"
)

func TestPolicyReadCannotMixConcurrentSettings(t *testing.T) {
	database, err := db.OpenEncrypted(filepath.Join(t.TempDir(), "policy.db"), "PolicyPassword123")
	if err != nil {
		t.Fatal(err)
	}
	defer database.Close()
	store := Store{}
	keys := []string{"history", "audit", "messages", "console"}
	for _, key := range keys {
		if err := store.WriteSetting(t.Context(), database, key, "7", "2026-01-01"); err != nil {
			t.Fatal(err)
		}
	}
	wait := sqlbarrier.QueueWrite(t, database, "settings", "UPDATE settings SET value='30' WHERE key IN ('history','audit','messages','console')")
	values, err := store.ReadSettings(t.Context(), database, append(keys, "missing"))
	wait()
	if err != nil || len(values) != 4 {
		t.Fatalf("read: %v %v", values, err)
	}
	for _, key := range keys {
		if values[key] != "7" {
			t.Fatalf("torn settings: %v", values)
		}
	}
}
