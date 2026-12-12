package transferstorage

import (
	"errors"
	"os"
	"path/filepath"
	"testing"
)

func TestFinishDeletionRetriesDirectorySyncAfterUnlink(t *testing.T) {
	parent := t.TempDir()
	root := Directory(filepath.Join(parent, "default.db"), "test")
	if err := os.MkdirAll(root, 0700); err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(root, "download-1")
	if err := os.WriteFile(file, nil, 0600); err != nil {
		t.Fatal(err)
	}
	quarantine := filepath.Join(parent, "quarantine")
	if err := os.Mkdir(quarantine, 0700); err != nil {
		t.Fatal(err)
	}
	name := ".transfer-0-" + filepath.Base(root) + "-download-1"
	if err := os.Link(file, filepath.Join(quarantine, name)); err != nil {
		t.Fatal(err)
	}
	fault := errors.New("sync unavailable")
	calls := 0
	syncDir := func(dir string) error {
		if dir != root {
			t.Fatalf("unexpected sync directory %q", dir)
		}
		calls++
		if calls == 1 {
			return fault
		}
		return nil
	}
	if err := FinishDeletion(parent, quarantine, name, syncDir); !errors.Is(err, fault) {
		t.Fatal(err)
	}
	if _, err := os.Stat(file); !os.IsNotExist(err) {
		t.Fatalf("expected unlink: %v", err)
	}
	if err := FinishDeletion(parent, quarantine, name, syncDir); err != nil || calls != 2 {
		t.Fatalf("recovery syncs=%d err=%v", calls, err)
	}
}

func TestStageRejectsNonRegularStorageAndFailedPin(t *testing.T) {
	var absent *Deletion
	if err := absent.Stage(t.TempDir()); err != nil {
		t.Fatal(err)
	}
	for _, scenario := range []string{"directory entry", "storage replaced", "existing pin"} {
		t.Run(scenario, func(t *testing.T) {
			root := Directory(filepath.Join(t.TempDir(), "default.db"), "test")
			if err := os.MkdirAll(root, 0700); err != nil {
				t.Fatal(err)
			}
			path := filepath.Join(root, "download-1")
			if scenario == "directory entry" {
				if err := os.Mkdir(path, 0700); err != nil {
					t.Fatal(err)
				}
			} else if err := os.WriteFile(path, nil, 0600); err != nil {
				t.Fatal(err)
			}
			if scenario == "storage replaced" {
				if err := os.Rename(root, root+"-previous"); err != nil {
					t.Fatal(err)
				}
				if err := os.WriteFile(root, nil, 0600); err != nil {
					t.Fatal(err)
				}
			}
			quarantine := t.TempDir()
			name := ".transfer-0-" + filepath.Base(root) + "-download-1"
			if err := os.WriteFile(filepath.Join(quarantine, name), nil, 0600); err != nil {
				t.Fatal(err)
			}
			deletion := Deletion{root: root, level: "0", paths: map[string]struct{}{path: {}}}
			if err := deletion.Stage(quarantine); err == nil {
				t.Fatal("accepted an unsafe pin")
			}
		})
	}
}

func TestFinishDeletionPreservesReplacementAndRejectsUnprovenReceipt(t *testing.T) {
	parent := t.TempDir()
	root := Directory(filepath.Join(parent, "default.db"), "test")
	if err := os.MkdirAll(root, 0700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(root, "download-1")
	if err := os.WriteFile(path, []byte("original"), 0600); err != nil {
		t.Fatal(err)
	}
	quarantine := t.TempDir()
	name := ".transfer-0-" + filepath.Base(root) + "-download-1"
	syncs := 0
	syncDir := func(string) error { syncs++; return nil }
	if err := FinishDeletion(parent, quarantine, "not-a-receipt", syncDir); err != nil || syncs != 0 {
		t.Fatalf("invalid receipt: %v", err)
	}
	if err := FinishDeletion(parent, quarantine, ".transfer-1-"+filepath.Base(root)+"-download-1", syncDir); err == nil {
		t.Fatal("accepted nested receipt outside databases directory")
	}
	if err := FinishDeletion(parent, quarantine, name, syncDir); !os.IsNotExist(err) {
		t.Fatalf("missing pin: %v", err)
	}
	if err := os.Link(path, filepath.Join(quarantine, name)); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte("replacement"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := FinishDeletion(parent, quarantine, name, syncDir); err != nil || syncs != 1 {
		t.Fatalf("finish: syncs=%d, err=%v", syncs, err)
	}
	if data, err := os.ReadFile(path); err != nil || string(data) != "replacement" {
		t.Fatalf("replacement changed: %q, %v", data, err)
	}
	if err := os.Rename(root, root+"-previous"); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(root, nil, 0600); err != nil {
		t.Fatal(err)
	}
	if err := FinishDeletion(parent, quarantine, name, syncDir); err == nil || syncs != 1 {
		t.Fatalf("accepted changed storage namespace: %v", err)
	}
}
