package transferruntime

import (
	"context"
	"errors"
	"os"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/actionresult"
	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/filetransfer"
	connectorapi "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi"
)

type editedDownloadAdapter struct {
	*byteBudgetAdapter
	edit func()
}

func (a *editedDownloadAdapter) StatRemotePath(_ context.Context, _ connectorapi.FileTransferGateway, _ connectorapi.TransferRuntime, _ int64, path string) (connectors.RemotePathStatus, error) {
	if a.edit != nil {
		a.edit()
		a.edit = nil
	}
	if path == "/object-0" {
		return connectors.RemotePathStatus{}, errors.New("removed file no longer exists")
	}
	return connectors.RemotePathStatus{Exists: true, Type: "file", Size: 1}, nil
}

func TestDownloadPreflightDiscardsRemovedItemAfterPause(t *testing.T) {
	runner, runtime, batch, _ := newNativeDownloadBudgetFixture(t, 2)
	ctx := t.Context()
	adapter := &editedDownloadAdapter{byteBudgetAdapter: &byteBudgetAdapter{}}
	adapter.edit = func() {
		control := runtime.BatchControl(batch.ID)
		if control == nil || !control.Pause() {
			t.Fatal("no pause gate")
		}
		if ok, err := runtime.store.PauseBatch(ctx, batch.ID); err != nil || !ok {
			t.Fatalf("pause: %v %v", ok, err)
		}
		removed, err := runtime.store.UpdatePausedBatchQueue(ctx, batch.ID, []int64{batch.Items[1].ID})
		if err != nil || len(removed) != 1 {
			t.Fatalf("queue change: %v %v", removed, err)
		}
		if ok, err := runtime.store.ResumeBatch(ctx, batch.ID); err != nil || !ok || !control.Resume() {
			t.Fatalf("resume: %v %v", ok, err)
		}
	}
	adapter.download = func(_ context.Context, path string, _ connectors.TransferOptions) (connectors.TransferResult, error) {
		if path != batch.Items[1].TempPath {
			t.Fatal("removed file dispatched")
		}
		return connectors.TransferResult{Bytes: 1}, os.WriteFile(path, []byte("x"), 0600)
	}
	runner.runBatch(ctx, runtime, batch.ID, false, Execution{Adapter: adapter, Boundary: actionresult.NewCredentialBoundary(nil)})
	stored, err := runtime.store.GetBatch(ctx, batch.ID)
	if err != nil || stored.Status != filetransfer.StatusCompleted || stored.TotalItems != 1 || stored.CompletedItems != 1 || stored.SizeBytes != 1 || len(adapter.limits) != 1 {
		t.Fatalf("retained queue: %#v %v", stored, err)
	}
}
