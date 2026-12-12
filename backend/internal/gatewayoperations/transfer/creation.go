package gatewaytransfer

import (
	"context"

	"github.com/aipermission/aipermission/backend/internal/filetransfer"
	transferapp "github.com/aipermission/aipermission/backend/internal/gatewayoperations/transfer/runtime"
)

// Preflight and staging do not hold the delivery gate. Recheck the accepted
// binding under shared admission just before persistence. From commit onward
// the active transfer row blocks exclusive connector deletion.
func (e transferExecution) admitCreation(ctx context.Context) (context.Context, func(), error) {
	if e.acquireDelivery == nil || e.runtime == nil {
		return ctx, nil, errTransferExecutionStale
	}
	ctx, release, err := e.acquireDelivery(ctx)
	if err != nil {
		return ctx, nil, err
	}
	if release == nil {
		return ctx, nil, errTransferExecutionStale
	}
	if _, _, _, err := e.runtime.TargetProfileByRuntimeID(ctx, e.runtimeID); err != nil {
		release()
		return ctx, nil, err
	}
	return ctx, release, nil
}

func (e transferExecution) createTransfer(ctx context.Context, runtime *transferapp.Runtime, req filetransfer.CreateRequest, claim filetransfer.IdempotencyClaim) (filetransfer.Record, bool, error) {
	ctx, release, err := e.admitCreation(ctx)
	if err != nil {
		return filetransfer.Record{}, false, err
	}
	defer release()
	return runtime.Storage().CreateIdempotent(ctx, req, claim)
}

func (e transferExecution) createBatch(ctx context.Context, runtime *transferapp.Runtime, req filetransfer.CreateBatchRequest, claim filetransfer.IdempotencyClaim) (filetransfer.BatchRecord, bool, error) {
	ctx, release, err := e.admitCreation(ctx)
	if err != nil {
		return filetransfer.BatchRecord{}, false, err
	}
	defer release()
	if req.Source == filetransfer.SourceUI {
		return runtime.Storage().CreateBatchIdempotent(ctx, req, claim)
	}
	batch, err := runtime.Storage().CreateBatch(ctx, req)
	return batch, err == nil, err
}
