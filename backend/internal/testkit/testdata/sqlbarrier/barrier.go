//go:build cgo

// Package sqlbarrier coordinates test-only readers and waiting writers on the
// single-connection SQLite pool used by native workspace fixtures.
package sqlbarrier

import (
	"context"
	"database/sql"
	"errors"
	"runtime"
	"sync/atomic"
	"testing"
	"time"

	sqlite3 "github.com/SE-I-T-Digital/go-sqlcipher"
)

// QueueWrite holds the first read of table until the writer is provably
// waiting for the only connection. Call the returned function after the read.
func QueueWrite(t *testing.T, db *sql.DB, table, statement string, args ...any) func() {
	t.Helper()
	if db.Stats().MaxOpenConnections != 1 {
		t.Fatal("expected single-connection fixture")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	t.Cleanup(cancel)
	var triggered atomic.Bool
	done := make(chan error, 1)
	set := func(callback func(int, string, string, string) int) {
		conn, err := db.Conn(ctx)
		if err != nil {
			t.Fatal(err)
		}
		defer conn.Close()
		if err := conn.Raw(func(raw any) error { raw.(*sqlite3.SQLiteConn).RegisterAuthorizer(callback); return nil }); err != nil {
			t.Fatal(err)
		}
	}
	set(func(op int, name, _, _ string) int {
		if op != sqlite3.SQLITE_READ || name != table || !triggered.CompareAndSwap(false, true) {
			return sqlite3.SQLITE_OK
		}
		before := db.Stats().WaitCount
		go func() {
			result, err := db.ExecContext(ctx, statement, args...)
			if err == nil {
				if n, e := result.RowsAffected(); e != nil || n < 1 {
					err = errors.New("writer did not change fixture")
				}
			}
			done <- err
		}()
		for db.Stats().WaitCount == before {
			if ctx.Err() != nil {
				return sqlite3.SQLITE_DENY
			}
			runtime.Gosched()
		}
		return sqlite3.SQLITE_OK
	})
	return func() {
		t.Helper()
		if !triggered.Load() {
			t.Fatal("read barrier not reached")
		}
		select {
		case err := <-done:
			if err != nil {
				t.Fatal(err)
			}
		case <-ctx.Done():
			t.Fatal(ctx.Err())
		}
		set(nil)
	}
}
