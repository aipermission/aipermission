//go:build cgo

package transferstorage

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/db"
	"github.com/aipermission/aipermission/backend/internal/projectvault"
)

const collectionPassword = "StorageCleanup123"

type collectionFixture struct {
	base, path, root string
	database         *sql.DB
}

func newCollectionFixture(t *testing.T, nested bool) collectionFixture {
	t.Helper()
	base := filepath.Join(t.TempDir(), "default.db")
	path := base
	if nested {
		path = filepath.Join(filepath.Dir(base), "databases", "second.db")
	}
	database, err := db.OpenEncryptedForMigration(path, collectionPassword)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	for _, statement := range []string{
		"CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)",
		"CREATE TABLE file_transfers (temp_path TEXT)",
		"CREATE TABLE file_transfer_batches (archive_path TEXT)",
	} {
		if _, err := database.Exec(statement); err != nil {
			t.Fatal(err)
		}
	}
	identity, err := projectvault.EnsureUIRetryIdentity(t.Context(), database)
	if err != nil {
		t.Fatal(err)
	}
	root := Directory(base, identity)
	if err := os.MkdirAll(root, 0700); err != nil {
		t.Fatal(err)
	}
	return collectionFixture{base, path, root, database}
}

func TestCollectAndStageKeepExactWorkspaceOwnership(t *testing.T) {
	for _, nested := range []bool{false, true} {
		t.Run(map[bool]string{false: "default", true: "nested"}[nested], func(t *testing.T) {
			fixture := newCollectionFixture(t, nested)
			owned := filepath.Join(fixture.root, "upload-1")
			archive := filepath.Join(fixture.root, "archive-2.zip")
			foreign := filepath.Join(filepath.Dir(fixture.base), "foreign-file")
			untracked := filepath.Join(fixture.root, "download-3")
			invalid := filepath.Join(fixture.root, "notes.txt")
			missing := filepath.Join(fixture.root, "download-4")
			for _, path := range []string{owned, archive, foreign, untracked, invalid} {
				if err := os.WriteFile(path, []byte("original"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			for _, path := range []string{owned, foreign, invalid, missing} {
				if _, err := fixture.database.Exec("INSERT INTO file_transfers VALUES (?)", path); err != nil {
					t.Fatal(err)
				}
			}
			if _, err := fixture.database.Exec("INSERT INTO file_transfer_batches VALUES (?)", archive); err != nil {
				t.Fatal(err)
			}
			if err := fixture.database.Close(); err != nil {
				t.Fatal(err)
			}
			deletion, err := Collect(fixture.path, fixture.base, collectionPassword)
			if err != nil || deletion == nil {
				t.Fatalf("collect: %v, %v", deletion, err)
			}
			quarantine := t.TempDir()
			if err := deletion.Stage(quarantine); err != nil {
				t.Fatal(err)
			}
			entries, err := os.ReadDir(quarantine)
			if err != nil || len(entries) != 2 {
				t.Fatalf("pins: %v, %v", entries, err)
			}
			for _, entry := range entries {
				if err := FinishDeletion(filepath.Dir(fixture.path), quarantine, entry.Name(), func(dir string) error {
					if dir != fixture.root {
						t.Fatalf("sync escaped owner: %q", dir)
					}
					return nil
				}); err != nil {
					t.Fatal(err)
				}
			}
			for _, path := range []string{owned, archive} {
				if _, err := os.Lstat(path); !os.IsNotExist(err) {
					t.Fatalf("recorded path not removed: %v", err)
				}
			}
			for _, path := range []string{foreign, untracked, invalid, fixture.path} {
				if _, err := os.Lstat(path); err != nil {
					t.Fatalf("unowned path changed: %v", err)
				}
			}
		})
	}
}

func TestCollectDeclinesIncompleteIdentityAndRejectsBrokenRecords(t *testing.T) {
	for _, scenario := range []struct {
		name, statement string
		wantError       bool
	}{
		{"old schema", "DROP TABLE file_transfer_batches", false},
		{"missing identity", "DELETE FROM settings", false},
		{"broken identity", "ALTER TABLE settings RENAME COLUMN value TO invalid", true},
		{"broken paths", "ALTER TABLE file_transfers RENAME COLUMN temp_path TO invalid", true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			fixture := newCollectionFixture(t, false)
			if _, err := fixture.database.Exec(scenario.statement); err != nil {
				t.Fatal(err)
			}
			if err := fixture.database.Close(); err != nil {
				t.Fatal(err)
			}
			deletion, err := Collect(fixture.path, fixture.base, collectionPassword)
			if deletion != nil || (err != nil) != scenario.wantError {
				t.Fatalf("collect: %v, %v", deletion, err)
			}
		})
	}
}

func TestCollectRejectsInvalidWorkspaceLocations(t *testing.T) {
	blocked := filepath.Join(t.TempDir(), "not-a-directory")
	if err := os.WriteFile(blocked, nil, 0600); err != nil {
		t.Fatal(err)
	}
	invalid := filepath.Join(blocked, "default.db")
	if deletion, _ := Collect(invalid, invalid, collectionPassword); deletion != nil {
		t.Fatal("collected an invalid transfer namespace parent")
	}
	base := filepath.Join(t.TempDir(), "default.db")
	if deletion, err := Collect(base, base, collectionPassword); deletion != nil || err != nil {
		t.Fatalf("no transfers: %v, %v", deletion, err)
	}
	if _, err := Collect(filepath.Join(filepath.Dir(base), "unexpected", "other.db"), base, collectionPassword); err == nil {
		t.Fatal("accepted unexpected workspace directory")
	}
	if err := os.Mkdir(filepath.Join(filepath.Dir(base), "file-transfers"), 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := Collect(base, base, collectionPassword); err == nil {
		t.Fatal("accepted missing workspace database")
	}
	if err := os.Mkdir(base, 0700); err != nil {
		t.Fatal(err)
	}
	if _, err := Collect(base, base, collectionPassword); err == nil {
		t.Fatal("accepted nonregular workspace database")
	}
	if err := os.Remove(base); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(base, []byte("not a database"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := Collect(base, base, collectionPassword); err == nil {
		t.Fatal("accepted unreadable workspace database")
	}
}
