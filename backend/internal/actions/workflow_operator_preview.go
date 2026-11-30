package actions

import (
	"context"
	"errors"
	"time"

	"github.com/aipermission/aipermission/backend/internal/actionresult"
	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
)

const maxOperatorApprovalContextBytes = 256 << 10

type operatorContextRead struct {
	data     map[string]any
	boundary actionresult.CredentialBoundary
}

// This path is called by local approval detail only, never by MCP submission,
// polling, or list projection. The remote observation is not persisted or used
// as execution input; the sealed payload and existing dispatch checks stay intact.
func (r *Runtime) withOperatorApprovalContext(ctx context.Context, item connectortargets.ActionRequest, envelope ExecutionEnvelope, preview map[string]any) (map[string]any, error) {
	connector, ok := r.service.registry.Get(item.ConnectorKind)
	provider, supported := connector.(connectors.OperatorApprovalContextProvider)
	if !ok || !supported || !provider.SupportsOperatorApprovalContext(item.ActionName) {
		return preview, nil
	}
	observation := map[string]any{
		"status": "unavailable", "request_id": item.ID, "approval_context_hash": item.ApprovalContextHash,
		"error": "The message context could not be verified. Close and reopen this approval before running it; declining remains available.",
	}
	preview["operator_context"] = observation
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	read, readErr := r.readOperatorApprovalContext(ctx, item, envelope, provider)
	if !read.boundary.Valid() {
		return preview, nil
	}
	// Apply newly registered wire credentials to the original review fields too.
	value, err := read.boundary.RedactStructured(preview)
	if err != nil {
		return nil, err
	}
	clean, ok := value.(map[string]any)
	if !ok {
		return nil, errors.New("redacted approval preview must be an object")
	}
	if readErr != nil {
		clean["operator_context"] = observation
		return clean, nil
	}
	observation["status"] = "verified"
	observation["data"] = read.data
	delete(observation, "error")
	clean["operator_context"] = observation
	return clean, nil
}

func (r *Runtime) readOperatorApprovalContext(ctx context.Context, item connectortargets.ActionRequest, envelope ExecutionEnvelope, provider connectors.OperatorApprovalContextProvider) (operatorContextRead, error) {
	prepared, err := r.service.Prepare(ctx, PrepareRequest{
		Source: item.Source, TargetRef: connectors.FormatTargetRef(item.ConnectorKind, item.TargetID, item.ProfileID),
		ActionName: item.ActionName, Input: envelope.Input, Reason: envelope.Reason, CreatedAt: r.now().UTC(),
	})
	if err != nil {
		return operatorContextRead{}, err
	}
	prepared, err = r.Revalidate(ctx, item, prepared, connectortargets.ActionPermissionApprovalRequired)
	if err != nil {
		return operatorContextRead{}, err
	}
	snapshot, err := r.Snapshot(ctx, prepared)
	if err != nil {
		return operatorContextRead{}, err
	}
	principal, err := r.localPrincipal()
	if err != nil {
		return operatorContextRead{}, err
	}
	// Operator previews may show declared action input, but never credentials or
	// wire tokens registered while retrieving the remote header metadata.
	snapshot.CredentialBoundary = actionresult.NewCredentialBoundary(snapshot.Secrets)
	read := operatorContextRead{boundary: snapshot.CredentialBoundary}
	prepared.Action.Payload = envelope.Payload
	data, err := provider.ReadOperatorApprovalContext(ctx, r.connectorRuntime(principal, prepared, snapshot), prepared.Action)
	if err != nil {
		return read, err
	}
	if data == nil {
		return read, errors.New("operator approval context must be an object")
	}
	limits := actionresult.DefaultLimits()
	limits.EncodedBytes = maxOperatorApprovalContextBytes
	redacted, err := actionresult.CanonicalizeAndRedact(data, limits, actionresult.RedactionOptions{
		RedactText: read.boundary.Redact, RedactKey: read.boundary.RedactKey, RedactScalar: read.boundary.Redact,
	})
	if err != nil {
		return read, err
	}
	if _, err := r.Revalidate(ctx, item, prepared, connectortargets.ActionPermissionApprovalRequired); err != nil {
		return read, err
	}
	current, err := connectortargets.NewStore(r.database).GetActionRequest(ctx, item.ID)
	if err != nil || current.Status != connectors.ResultApprovalPending {
		return read, connectortargets.ErrActionRequestNotPending
	}
	result, ok := redacted.(map[string]any)
	if !ok {
		return read, errors.New("operator approval context must be an object")
	}
	return operatorContextRead{data: result, boundary: snapshot.CredentialBoundary}, nil
}
