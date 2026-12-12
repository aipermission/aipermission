package workspacelifecycle

import (
	"context"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/databasecatalog"
)

func TestDirectOpenRecoversInterruptedRenameBeforeSelectingPath(t *testing.T) {
	for _, operation := range []string{"setup", "unlock"} {
		t.Run(operation, func(t *testing.T) {
			dir := t.TempDir()
			source := filepath.Join(dir, "default.db")
			target := filepath.Join(dir, "databases", "renamed.db")
			journal := filepath.Join(dir, ".aipermission-move-interrupted")
			for _, name := range []string{journal, filepath.Dir(target)} {
				if err := os.Mkdir(name, 0700); err != nil {
					t.Fatal(err)
				}
			}
			data, err := json.Marshal(map[string]any{
				"source_base": source, "target_base": target,
				"moves": []map[string]string{{"source": source, "target": target}},
			})
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(journal, "manifest.json"), data, 0600); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(target, []byte("original"), 0600); err != nil {
				t.Fatal(err)
			}
			service, err := NewService(Dependencies[*serviceRuntime]{
				DataPath: source, Registry: NewRegistry(source, "default", func(r *serviceRuntime) Identity { return r.identity }),
				Open: func(context.Context, string, string, string) (*serviceRuntime, error) {
					t.Fatal("attempted to open the wrong basename")
					return nil, os.ErrNotExist
				},
				Close: func(*serviceRuntime) error { return nil },
			})
			if err != nil {
				t.Fatal(err)
			}
			if operation == "setup" {
				_, err = service.Setup(t.Context(), "", "", "test")
				if !errors.Is(err, databasecatalog.ErrDatabaseExists) {
					t.Fatal(err)
				}
			} else {
				_, err = service.Unlock(t.Context(), "renamed", "test")
				if !errors.Is(err, ErrNotInitialized) {
					t.Fatal(err)
				}
			}
			if data, err := os.ReadFile(source); err != nil || string(data) != "original" {
				t.Fatalf("source: %q %v", data, err)
			}
		})
	}
}
