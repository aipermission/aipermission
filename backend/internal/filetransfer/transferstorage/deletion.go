// Package transferstorage owns the on-disk transfer namespace and deletion receipts.
package transferstorage

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"

	"github.com/aipermission/aipermission/backend/internal/db"
	"github.com/aipermission/aipermission/backend/internal/filetransfer"
	"github.com/aipermission/aipermission/backend/internal/projectvault"
)

func Directory(dataPath, storageID string) string {
	digest := sha256.Sum256([]byte(storageID))
	return filepath.Join(filepath.Dir(dataPath), "file-transfers", hex.EncodeToString(digest[:16]))
}

var receiptName = regexp.MustCompile(`^\.transfer-([01])-([0-9a-f]{32})-((?:upload|download)-[0-9]+|archive-[0-9]+\.zip)$`)

func IsReceipt(name string) bool { return receiptName.MatchString(name) }

type Deletion struct {
	root, level string
	paths       map[string]struct{}
}

// Collect runs under database ownership after workers have stopped, before
// the catalog snapshots database files (including any remaining sidecars).
func Collect(path, dataPath, password string) (*Deletion, error) {
	level := "0"
	if filepath.Dir(path) != filepath.Dir(dataPath) {
		if filepath.Dir(path) != filepath.Join(filepath.Dir(dataPath), "databases") {
			return nil, errors.New("unexpected workspace deletion directory")
		}
		level = "1"
	}
	if _, err := os.Lstat(filepath.Join(filepath.Dir(dataPath), "file-transfers")); os.IsNotExist(err) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("invalid workspace database")
	}
	database, err := db.OpenEncryptedForMigration(path, password)
	if err != nil {
		return nil, err
	}
	defer database.Close()
	ctx := context.Background()
	var tables int
	if err := database.QueryRowContext(ctx, "SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name IN ('settings','file_transfers','file_transfer_batches')").Scan(&tables); err != nil {
		return nil, err
	}
	if tables != 3 {
		return nil, nil
	}
	identity, err := projectvault.ReadUIRetryIdentity(ctx, database)
	if err != nil || identity == "" {
		return nil, err
	}
	paths, err := filetransfer.NewStore(database).ListManagedTempPaths(ctx)
	if err != nil {
		return nil, err
	}
	root, err := filepath.Abs(Directory(dataPath, identity))
	if err != nil {
		return nil, err
	}
	return &Deletion{root: root, level: level, paths: paths}, nil
}

// A hard link pins the exact file until the delete journal commits or rolls
// back. The journal never carries caller-supplied paths.
func (d *Deletion) Stage(quarantine string) error {
	if d == nil {
		return nil
	}
	root, level, paths := d.root, d.level, d.paths
	for recorded := range paths {
		path, err := filepath.Abs(recorded)
		if err != nil {
			return err
		}
		if filepath.Dir(path) != root {
			continue
		}
		name := ".transfer-" + level + "-" + filepath.Base(root) + "-" + filepath.Base(path)
		if !IsReceipt(name) {
			continue
		}
		info, err := regularFile(path)
		if err != nil {
			return err
		}
		if info == nil {
			continue
		}
		link := filepath.Join(quarantine, name)
		if err := os.Link(path, link); err != nil {
			if os.IsNotExist(err) {
				continue
			}
			return fmt.Errorf("pin transfer for deletion: %w", err)
		}
		pinned, err := os.Lstat(link)
		if err != nil || !os.SameFile(info, pinned) {
			return errors.New("transfer changed during deletion")
		}
	}
	return nil
}

func regularFile(path string) (os.FileInfo, error) {
	for _, directory := range []string{filepath.Dir(filepath.Dir(path)), filepath.Dir(path)} {
		info, err := os.Lstat(directory)
		if os.IsNotExist(err) {
			return nil, nil
		}
		if err != nil {
			return nil, err
		}
		if !info.IsDir() {
			return nil, errors.New("invalid transfer storage directory")
		}
	}
	info, err := os.Lstat(path)
	if os.IsNotExist(err) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() {
		return nil, errors.New("invalid staged transfer file")
	}
	return info, nil
}

// FinishDeletion is safe to repeat after a crash, including when the name
// has since been reused. Never apply it to an uncommitted quarantine.
func FinishDeletion(parent, quarantine, name string, syncDir func(string) error) error {
	parts := receiptName.FindStringSubmatch(name)
	if parts == nil {
		return nil
	}
	if parts[1] == "1" {
		if filepath.Base(parent) != "databases" {
			return errors.New("invalid transfer receipt location")
		}
		parent = filepath.Dir(parent)
	}
	path := filepath.Join(parent, "file-transfers", parts[2], parts[3])
	file, err := regularFile(path)
	if err != nil {
		return err
	}
	if file != nil {
		link, err := os.Lstat(filepath.Join(quarantine, name))
		if err != nil {
			return err
		}
		if os.SameFile(file, link) {
			if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
				return err
			}
		}
	}
	// An earlier attempt may have unlinked the file but failed to sync.
	if err := syncDir(filepath.Dir(path)); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}
