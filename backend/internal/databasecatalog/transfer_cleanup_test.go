package databasecatalog

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/db"
	"github.com/aipermission/aipermission/backend/internal/filetransfer/transferstorage"
	"github.com/aipermission/aipermission/backend/internal/projectvault"
)

func TestWorkspaceDeletionOwnsOnlyRecordedTransferFiles(t *testing.T) {
	for _, scenario := range []string{"default", "nested", "relative", "rollback", "restart"} {
		t.Run(scenario, func(t *testing.T) {
			base := filepath.Join(t.TempDir(), "default.db")
			path := base
			if scenario != "default" {
				path = filepath.Join(filepath.Dir(base), "databases", "second.db")
			}
			const password = "TransferCleanup123"
			database, err := db.OpenEncryptedForMigration(path, password)
			if err != nil {
				t.Fatal(err)
			}
			defer database.Close()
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
			root := transferstorage.Directory(base, identity)
			other := transferstorage.Directory(base, "other")
			download := filepath.Join(root, "download-12")
			archive := filepath.Join(root, "archive-32.zip")
			foreign := filepath.Join(other, "download-12")
			untracked := filepath.Join(root, "download-33")
			for _, name := range []string{download, archive, foreign, untracked} {
				if err := os.MkdirAll(filepath.Dir(name), 0700); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(name, []byte("original"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			recorded := download
			if scenario == "relative" {
				t.Chdir(filepath.Dir(base))
				recorded, err = filepath.Rel(filepath.Dir(base), download)
				if err != nil {
					t.Fatal(err)
				}
			}
			if _, err := database.Exec("INSERT INTO file_transfers VALUES (?),(?)", recorded, foreign); err != nil {
				t.Fatal(err)
			}
			if _, err := database.Exec("INSERT INTO file_transfer_batches VALUES (?)", archive); err != nil {
				t.Fatal(err)
			}
			if err := database.Close(); err != nil {
				t.Fatal(err)
			}
			if scenario == "default" || scenario == "nested" || scenario == "relative" {
				if err := DeleteWorkspaceDatabase(path, base, password); err != nil {
					t.Fatal(err)
				}
			} else {
				ops := defaultDatabaseDeleteOps()
				ops.transfers, err = transferstorage.Collect(path, base, password)
				if err != nil {
					t.Fatal(err)
				}
				injected := errors.New("injected filesystem fault")
				if scenario == "rollback" {
					rename := ops.rename
					ops.rename = func(source, dest string) error {
						if source != path {
							return rename(source, dest)
						}
						links, err := filepath.Glob(filepath.Join(filepath.Dir(dest), ".transfer-*"))
						if err != nil || len(links) != 2 {
							t.Fatalf("expected both receipts before rollback: %v %v", links, err)
						}
						return injected
					}
				} else {
					remove := ops.remove
					ops.remove = func(name string) error {
						if filepath.Base(name) == databaseDeleteManifestFile {
							return injected
						}
						return remove(name)
					}
				}
				err = deleteDatabaseWithOps(path, ops)
				if (scenario == "rollback" && !errors.Is(err, injected)) || (scenario == "restart" && err != nil) {
					t.Fatalf("delete: %v", err)
				}
				if _, err := os.Stat(download); err != nil {
					t.Fatalf("removed too early: %v", err)
				}
				if scenario == "restart" {
					if err := os.Remove(download); err != nil {
						t.Fatal(err)
					}
					if err := os.WriteFile(download, []byte("replacement"), 0600); err != nil {
						t.Fatal(err)
					}
				}
				if err := recoverDatabaseDeleteQuarantines(filepath.Dir(path)); err != nil {
					t.Fatal(err)
				}
			}
			for _, name := range []string{download, archive, foreign, untracked, path} {
				_, err := os.Stat(name)
				keep := scenario == "rollback" || name == foreign || name == untracked || (name == download && scenario == "restart")
				if (keep && err != nil) || (!keep && !os.IsNotExist(err)) {
					t.Errorf("file=%s keep=%t err=%v", name, keep, err)
				}
			}
			if pending, err := filepath.Glob(filepath.Join(filepath.Dir(path), databaseDeleteQuarantinePrefix+"*")); err != nil || len(pending) != 0 {
				t.Fatalf("quarantine remaining: %v %v", pending, err)
			}
		})
	}
}

func TestUncommittedReceiptWithoutManifestPreservesOriginal(t *testing.T) {
	dir := t.TempDir()
	quarantine := filepath.Join(dir, databaseDeleteQuarantinePrefix+"interrupted")
	if err := os.Mkdir(quarantine, 0700); err != nil {
		t.Fatal(err)
	}
	root := transferstorage.Directory(filepath.Join(dir, "app.db"), "example")
	if err := os.MkdirAll(root, 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "download-1")
	if err := os.WriteFile(file, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Link(file, filepath.Join(quarantine, ".transfer-0-"+filepath.Base(root)+"-download-1")); err != nil {
		t.Fatal(err)
	}
	if err := recoverDatabaseDeleteQuarantines(dir); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(file); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(quarantine); !os.IsNotExist(err) {
		t.Fatalf("expected cleanup: %v", err)
	}
}
