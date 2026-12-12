package gatewayconnectormanagement

import (
	"net/http"

	"github.com/aipermission/aipermission/backend/internal/connectormanagement"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
	targethttp "github.com/aipermission/aipermission/backend/internal/connectortargets/httpapi"
	connectorapi "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi"
	"github.com/aipermission/aipermission/backend/internal/httptransport"
)

const deletedTargetStaleReason = "connector target was deleted; ask the AI to send a fresh request"

type TargetDeleteHTTPHandler struct{ component *Component }

func (handler *TargetDeleteHTTPHandler) Delete(w http.ResponseWriter, r *http.Request) {
	if handler == nil || handler.component == nil {
		httptransport.WriteInternalError(w)
		return
	}
	workspace, ok := handler.component.active(w)
	if !ok {
		return
	}
	id, ok := httptransport.ParsePathInt64(w, r, "id", "invalid id")
	if !ok {
		return
	}
	if workspace.Storage.Database == nil || workspace.Storage.AcquireExclusive == nil || handler.component.dependencies.Adapters == nil {
		httptransport.WriteInternalError(w)
		return
	}
	release, ok := acquireTargetAdmission(w, r, workspace.Storage, true, "connector target deletion was canceled")
	if !ok {
		return
	}
	defer release()
	target, err := handler.component.Catalog(workspace.Storage.Database, workspace.Storage.Registry).Target(r.Context(), id)
	if err != nil {
		targethttp.WriteManagementError(w, err)
		return
	}

	if err := connectortargets.NewStore(workspace.Storage.Database).CheckTransferCleanup(r.Context(), id, 0); err != nil {
		targethttp.WriteManagementError(w, err)
		return
	}
	adapter, _ := handler.component.dependencies.Adapters.For(target.ConnectorKind).(connectorapi.TargetDeleter)
	if adapter != nil {
		if workspace.Adapters.DeletionGateway == nil || workspace.Adapters.LifecycleRuntime == nil {
			httptransport.WriteInternalError(w)
			return
		}
		gateway := workspace.Adapters.DeletionGateway(target.ConnectorKind, target.ID)
		runtime := workspace.Adapters.LifecycleRuntime(target.ConnectorKind)
		if gateway == nil || runtime == nil {
			httptransport.WriteInternalError(w)
			return
		}
		if err := adapter.DeleteTarget(gateway, w, r, runtime, connectorTarget(target)); err != nil {
			connectormanagement.WriteCommittedLifecycleError(w, err)
		}
		return
	}
	if workspace.Lifecycle.DeleteTarget == nil || workspace.Lifecycle.FinalizeTarget == nil {
		httptransport.WriteInternalError(w)
		return
	}
	if err := workspace.Lifecycle.DeleteTarget(r.Context(), target, nil); err != nil {
		targethttp.WriteManagementError(w, err)
		return
	}
	if _, err := workspace.Lifecycle.FinalizeTarget(r.Context(), target, deletedTargetStaleReason); err != nil {
		connectormanagement.WriteCommittedLifecycleError(w, err)
		return
	}
	httptransport.WriteJSON(w, http.StatusOK, map[string]any{"ok": true})
}
