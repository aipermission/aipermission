package databasecatalog

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestScavengeDatabaseTempPathsRemovesOnlyStaleTemporaryFiles(t *testing.T) {
	root := t.TempDir()
	defaultPath := filepath.Join(root, "aipermission.db")
	directory := filepath.Join(root, databaseTempDirectoryName)
	if err := os.MkdirAll(directory, 0o700); err != nil {
		t.Fatal(err)
	}
	stale := filepath.Join(directory, "snapshot-stale.aipdb")
	staleRemote := filepath.Join(directory, "remote-backup-1-stale.aipdb")
	staleFirstRun := filepath.Join(directory, "first-run-restore-stale.aipdb")
	legacyRemote := filepath.Join(root, ".remote-backup-legacy.aipdb")
	legacyFirstRun := filepath.Join(root, "databases", ".first-run-restore-legacy.aipdb")
	legacyBackup := filepath.Join(root, ".default-123.backup.aipdb")
	fresh := filepath.Join(directory, "import-fresh.aipdb")
	unowned := filepath.Join(directory, "operator-note.txt")
	if err := os.MkdirAll(filepath.Dir(legacyFirstRun), 0o700); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{stale, staleRemote, staleFirstRun, legacyRemote, legacyFirstRun, legacyBackup, fresh, unowned} {
		if err := os.WriteFile(path, []byte("temporary"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	now := time.Now()
	if err := os.Chtimes(stale, now.Add(-25*time.Hour), now.Add(-25*time.Hour)); err != nil {
		t.Fatal(err)
	}
	for _, path := range []string{staleRemote, staleFirstRun, legacyRemote, legacyFirstRun, legacyBackup} {
		if err := os.Chtimes(path, now.Add(-25*time.Hour), now.Add(-25*time.Hour)); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Chtimes(unowned, now.Add(-25*time.Hour), now.Add(-25*time.Hour)); err != nil {
		t.Fatal(err)
	}
	ScavengeTempPaths(defaultPath, now)
	if _, err := os.Stat(stale); !os.IsNotExist(err) {
		t.Fatalf("stale temporary file remains: %v", err)
	}
	for _, path := range []string{staleRemote, staleFirstRun} {
		if _, err := os.Stat(path); !os.IsNotExist(err) {
			t.Fatalf("stale remote temporary file remains: %s: %v", path, err)
		}
	}
	for _, path := range []string{fresh, unowned, legacyRemote, legacyFirstRun, legacyBackup} {
		if _, err := os.Stat(path); err != nil {
			t.Errorf("fresh or unowned file was removed: %v", err)
		}
	}
}

func TestScavengeSkipsLinkedTemporaryDirectory(t *testing.T) {
	root := t.TempDir()
	base := filepath.Join(root, "snapshot-project.db")
	if err := os.WriteFile(base, []byte("workspace"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(root, filepath.Join(root, databaseTempDirectoryName)); err != nil {
		t.Skipf("cannot create directory link: %v", err)
	}
	ScavengeTempPaths(base, time.Now().Add(25*time.Hour))
	if _, err := os.Stat(base); err != nil {
		t.Fatal(err)
	}
}

func TestScavengePreservesCustomDatabaseAndRecoveryFiles(t *testing.T) {
	for _, name := range []string{".remote-backup-team.aipdb", ".first-run-restore-team.aipdb", ".team.backup.aipdb"} {
		t.Run(name, func(t *testing.T) {
			base := filepath.Join(t.TempDir(), name)
			paths := []string{base, base + ".pre-migration-v18.aipdb", base + ".pre-migration-v19.aipdb.pending"}
			for _, path := range paths {
				if err := os.WriteFile(path, []byte(path), 0o600); err != nil {
					t.Fatal(err)
				}
			}
			ScavengeTempPaths(base, time.Now().Add(25*time.Hour))
			for _, path := range paths {
				if data, err := os.ReadFile(path); err != nil || string(data) != path {
					t.Errorf("lost database artifact %s: %v", path, err)
				}
			}
		})
	}
}

func TestScavengeDatabaseTempPathsPreservesPersistentWorkspaceNames(t *testing.T) {
	root := t.TempDir()
	defaultPath := filepath.Join(root, "aipermission.db")
	databaseDirectory := filepath.Join(root, "databases")
	if err := os.MkdirAll(databaseDirectory, 0o700); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	for _, name := range []string{
		"snapshot-project.db",
		"import-project.db",
		"remote-backup-project.db",
		"first-run-restore-project.db",
	} {
		path := filepath.Join(databaseDirectory, name)
		want := []byte("persistent workspace " + name)
		if err := os.WriteFile(path, want, 0o600); err != nil {
			t.Fatal(err)
		}
		if err := os.Chtimes(path, now.Add(-25*time.Hour), now.Add(-25*time.Hour)); err != nil {
			t.Fatal(err)
		}
	}

	ScavengeTempPaths(defaultPath, now)

	for _, name := range []string{
		"snapshot-project.db",
		"import-project.db",
		"remote-backup-project.db",
		"first-run-restore-project.db",
	} {
		path := filepath.Join(databaseDirectory, name)
		got, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("persistent workspace %q was removed: %v", name, err)
		}
		want := "persistent workspace " + name
		if string(got) != want {
			t.Fatalf("persistent workspace %q changed: got %q want %q", name, got, want)
		}
	}
}
