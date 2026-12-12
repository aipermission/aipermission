//go:build cgo

package gatewaytransfer

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	sqlite3 "github.com/SE-I-T-Digital/go-sqlcipher"
	transferapp "github.com/aipermission/aipermission/backend/internal/gatewayoperations/transfer/runtime"
)

func TestUploadSurvivesClientDisconnectAtCommit(t *testing.T) {
	for _, kind := range []string{"single", "batch"} {
		t.Run(kind, func(t *testing.T) {
			adapter := &successfulBatchUploadAdapter{}
			fixture := newTransferTestFixtureWithAdapter(t, adapter)
			fixture.handlers.scope = func(http.ResponseWriter) (*transferapp.Runtime, bool) { return fixture.runtime, true }
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			conn, err := fixture.database.Conn(t.Context())
			if err != nil {
				t.Fatal(err)
			}
			err = conn.Raw(func(raw any) error {
				raw.(*sqlite3.SQLiteConn).RegisterCommitHook(func() int { cancel(); return 0 })
				return nil
			})
			conn.Close()
			if err != nil {
				t.Fatal(err)
			}
			handler := fixture.handlers.StartUpload
			remote, dir := "/upload.txt", ""
			if kind == "batch" {
				handler = fixture.handlers.StartUploadBatch
				remote, dir = "", "/uploads"
			}
			start := func(ctx context.Context) int {
				response := httptest.NewRecorder()
				handler(response, newMultipartTransferRequest(t, fixture.runtimeID, remote, dir).WithContext(ctx))
				if !fixture.jobs.Wait(t.Context()) {
					t.Fatal("runner did not drain")
				}
				return response.Code
			}
			first := start(ctx)
			if ctx.Err() == nil {
				t.Fatal("commit hook was not reached")
			}
			replay := start(t.Context())
			var status string
			err = fixture.database.QueryRow("SELECT status FROM file_transfers").Scan(&status)
			if err != nil || status != "completed" || adapter.calls.Load() != 1 || replay != http.StatusAccepted {
				t.Fatalf("http=%d replay=%d status=%s calls=%d err=%v", first, replay, status, adapter.calls.Load(), err)
			}
		})
	}
}
