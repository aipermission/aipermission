package connectormanagement

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
	targethttp "github.com/aipermission/aipermission/backend/internal/connectortargets/httpapi"
	"github.com/aipermission/aipermission/backend/internal/httptransport"
)

func (h *HTTPHandlers) ListTargets(w http.ResponseWriter, r *http.Request) {
	scope, ok := h.resolve(w, requireDatabase)
	if !ok {
		return
	}
	kind := strings.TrimSpace(r.URL.Query().Get("kind"))
	targets, err := connectortargets.NewStore(scope.Database).ListTargets(
		r.Context(), connectortargets.ListTargetsFilter{ConnectorKind: kind},
	)
	if err != nil {
		writeTargetError(w, err)
		return
	}
	items := make([]TargetResponse, 0, len(targets))
	for _, target := range targets {
		items = append(items, TargetToResponse(target, nil))
	}
	httptransport.WriteJSON(w, http.StatusOK, map[string]any{"items": items})
}

func (h *HTTPHandlers) ListTargetInventory(w http.ResponseWriter, r *http.Request) {
	scope, ok := h.resolve(w, requireDatabase|requireRegistry|requireFeatures|requireSessionEnvironment)
	if !ok {
		return
	}
	kind := strings.TrimSpace(r.URL.Query().Get("kind"))
	snapshot, err := readInventory(r.Context(), scope, kind)
	if err != nil {
		writeTargetError(w, err)
		return
	}
	// Runtime capabilities may use the workspace connection themselves.
	items := make([]TargetResponse, 0, len(snapshot))
	for _, entry := range snapshot {
		target := entry.response
		connector, exists := scope.Registry.Get(target.ConnectorKind)
		if !exists {
			httptransport.WriteError(w, http.StatusBadRequest, "unsupported connector kind")
			return
		}
		target.Profiles = make([]ProfileSummary, 0, len(entry.profiles))
		for _, profile := range entry.profiles {
			summary := profile.summary
			view := connectors.TargetView{
				ID: target.ID, ProjectID: target.ProjectID, Ref: connectors.FormatTargetRef(target.ConnectorKind, target.ID, profile.view.ID),
				ConnectorKind: target.ConnectorKind, Name: target.Name, Config: target.Config, UpdatedAt: target.UpdatedAt,
			}
			actions, err := connectors.GetActionDefinitions(r.Context(), connector, view, profile.view)
			if err != nil {
				httptransport.WriteInternalError(w)
				return
			}
			summary.Actions = actions
			if summary.RuntimeID > 0 {
				summary.VaultSession = scope.SessionEnvironmentSupported(r.Context(), summary.RuntimeID)
			}
			target.Profiles = append(target.Profiles, summary)
		}
		items = append(items, target)
	}
	httptransport.WriteJSON(w, http.StatusOK, map[string]any{"items": items})
}

type inventoryEntry struct {
	response TargetResponse
	profiles []inventoryProfile
}

type inventoryProfile struct {
	summary ProfileSummary
	view    connectors.CredentialProfileView
}

func readInventory(ctx context.Context, scope Scope, kind string) ([]inventoryEntry, error) {
	tx, err := scope.Database.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	store := connectortargets.NewTxStore(tx)
	targets, err := store.ListTargets(ctx, connectortargets.ListTargetsFilter{ConnectorKind: kind})
	if err != nil {
		return nil, err
	}
	items := make([]inventoryEntry, 0, len(targets))
	for _, target := range targets {
		profiles, err := store.ListCredentialProfiles(ctx, target.ID)
		if err != nil {
			return nil, err
		}
		entry := inventoryEntry{response: TargetToResponse(target, nil)}
		features := scope.Features(target.ConnectorKind)
		for _, profile := range profiles {
			summary := ProfileToSummary(profile)
			surfaceID := func(capability string) (int64, error) {
				surface, err := store.GetRuntimeSurfaceByProfile(ctx, target.ConnectorKind, target.ID, profile.ID, capability)
				if errors.Is(err, connectortargets.ErrRuntimeSurfaceNotFound) {
					return 0, nil
				}
				return surface.ID, err
			}
			if features.LiveConsoleCapability != "" {
				summary.RuntimeID, err = surfaceID(features.LiveConsoleCapability)
				if err != nil {
					return nil, err
				}
			}
			if features.FileTransfer {
				summary.TransferRuntimeID, err = surfaceID(connectortargets.RuntimeCapabilityFileTransfer)
				if err != nil {
					return nil, err
				}
			}
			entry.profiles = append(entry.profiles, inventoryProfile{summary, connectortargets.CredentialProfileView(profile)})
		}
		items = append(items, entry)
	}
	return items, nil
}

func (h *HTTPHandlers) GetTarget(w http.ResponseWriter, r *http.Request) {
	scope, ok := h.resolve(w, requireDatabase)
	if !ok {
		return
	}
	id, ok := httptransport.ParsePathInt64(w, r, "id", "invalid id")
	if !ok {
		return
	}
	item, err := readTarget(r.Context(), scope.Database, id)
	if err != nil {
		writeTargetError(w, err)
		return
	}
	httptransport.WriteJSON(w, http.StatusOK, item)
}

func readTarget(ctx context.Context, database *sql.DB, id int64) (TargetResponse, error) {
	tx, err := database.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return TargetResponse{}, err
	}
	defer tx.Rollback()
	store := connectortargets.NewTxStore(tx)
	target, err := store.GetTarget(ctx, id)
	if err != nil {
		return TargetResponse{}, err
	}
	profiles, err := store.ListCredentialProfiles(ctx, target.ID)
	if err != nil {
		return TargetResponse{}, err
	}
	return TargetToResponse(target, profiles), nil
}

func (h *HTTPHandlers) ListCredentialProfiles(w http.ResponseWriter, r *http.Request) {
	scope, ok := h.resolve(w, requireDatabase)
	if !ok {
		return
	}
	targetID, ok := httptransport.ParsePathInt64(w, r, "id", "invalid id")
	if !ok {
		return
	}
	store := connectortargets.NewStore(scope.Database)
	if _, err := store.GetTarget(r.Context(), targetID); err != nil {
		writeTargetError(w, err)
		return
	}
	profiles, err := store.ListCredentialProfiles(r.Context(), targetID)
	if err != nil {
		writeTargetError(w, err)
		return
	}
	httptransport.WriteJSON(w, http.StatusOK, map[string]any{"items": ProfileSummaries(profiles)})
}

func (h *HTTPHandlers) ListCredentialProfileActions(w http.ResponseWriter, r *http.Request) {
	scope, ok := h.resolve(w, requireDatabase|requireRegistry)
	if !ok {
		return
	}
	targetID, ok := httptransport.ParsePathInt64(w, r, "id", "invalid id")
	if !ok {
		return
	}
	profileID, ok := httptransport.ParsePathInt64(w, r, "profile_id", "profile_id is required")
	if !ok {
		return
	}
	target, profile, err := connectortargets.NewStore(scope.Database).ResolveTargetProfileViews(r.Context(), targetID, profileID)
	if err != nil {
		writeTargetError(w, err)
		return
	}
	connector, exists := scope.Registry.Get(target.ConnectorKind)
	if !exists {
		httptransport.WriteError(w, http.StatusBadRequest, "unsupported connector kind")
		return
	}
	actions, err := connectors.GetActionDefinitions(r.Context(), connector, target, profile)
	if err != nil {
		httptransport.WriteInternalError(w)
		return
	}
	httptransport.WriteJSON(w, http.StatusOK, map[string]any{"items": actions})
}

func writeTargetError(w http.ResponseWriter, err error) {
	targethttp.WriteManagementError(w, err)
}
