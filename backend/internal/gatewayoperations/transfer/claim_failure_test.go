package gatewaytransfer

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/filetransfer"
	transferapp "github.com/aipermission/aipermission/backend/internal/gatewayoperations/transfer/runtime"
)

func TestInitialClaimFailureDoesNotStrandAcceptedTransfers(t *testing.T) {
	for _, tc := range []struct {
		name, table string
		start       func(*testing.T, transferTestFixture) *httptest.ResponseRecorder
	}{
		{"upload", "file_transfers", invokeTestUpload},
		{"download", "file_transfers", invokeTestDownload},
		{"upload batch", "file_transfer_batches", invokeTestUploadBatch},
		{"download batch", "file_transfer_batches", invokeTestDownloadBatch},
	} {
		t.Run(tc.name, func(t *testing.T) {
			adapter := &successfulBatchUploadAdapter{}
			fixture := newTransferTestFixtureWithAdapter(t, adapter)
			fixture.handlers.scope = func(http.ResponseWriter) (*transferapp.Runtime, bool) { return fixture.runtime, true }
			_, err := fixture.database.Exec("CREATE TRIGGER reject_claim BEFORE UPDATE OF status ON " + tc.table +
				" WHEN NEW.status='running' BEGIN SELECT RAISE(ABORT,'claim rejected'); END")
			if err != nil {
				t.Fatal(err)
			}
			response := tc.start(t, fixture)
			if response.Code != http.StatusAccepted || !fixture.jobs.Wait(t.Context()) {
				t.Fatalf("job not accepted or not drained: %d %s", response.Code, response.Body.String())
			}
			var status, kind, child, tempPath string
			if err := fixture.database.QueryRow("SELECT status,failure_kind FROM "+tc.table).Scan(&status, &kind); err != nil {
				t.Fatal(err)
			}
			if err := fixture.database.QueryRow("SELECT status,temp_path FROM file_transfers").Scan(&child, &tempPath); err != nil {
				t.Fatal(err)
			}
			if status != filetransfer.StatusFailed || kind != filetransfer.FailureKindLocalPersistence || child != filetransfer.StatusFailed || tempPath != "" || adapter.calls.Load() != 0 {
				t.Fatalf("job=%s kind=%s child=%s retained=%t uploads=%d", status, kind, child, tempPath != "", adapter.calls.Load())
			}
		})
	}
}
