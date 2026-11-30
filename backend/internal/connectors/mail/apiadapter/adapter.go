// Package apiadapter composes the Mail connector's local credential operations.
package apiadapter

import (
	"context"
	"net/http"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailoauth "github.com/aipermission/aipermission/backend/internal/connectors/mail/oauth"
	connectorapi "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi"
	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
)

type adapter struct{}

func New() connectorapi.Adapter { return adapter{} }

func (adapter) ScopedResourceCapabilities(runtime resourcecontract.ScopedResourceRuntime) map[string]connectors.RuntimeCapability {
	var store resourcecontract.CredentialResourceStore
	if !resourcecontract.IsNilDependency(runtime) {
		store = runtime.CredentialResources(mailoauth.ResourceKind)
	}
	return map[string]connectors.RuntimeCapability{mailoauth.CapabilityName: mailoauth.New(store)}
}

func (adapter) SupportsCredentialTargetOperation(operation string) bool {
	switch operation {
	case "oauth-begin", "oauth-finish", "oauth-status", "oauth-disconnect", "discover-folders":
		return true
	}
	return false
}

func (adapter) ChangesCredentialAuthorization(operation string) bool {
	return operation == "oauth-begin" || operation == "oauth-disconnect"
}

func (adapter) FinalizesCredentialAuthorization(operation string) bool {
	return operation == "oauth-finish"
}

func (adapter) RunCredentialTargetOperation(ctx context.Context, gateway connectorapi.TargetOperationGateway, runtime connectors.RuntimeContext, operation string, input map[string]any) (connectors.ManagementResponse, error) {
	if !(adapter{}).SupportsCredentialTargetOperation(operation) {
		return connectors.ManagementResponse{StatusCode: http.StatusBadRequest, Payload: map[string]string{"error": "unsupported Mail credential operation"}}, nil
	}
	if operation != "oauth-status" {
		if gateway == nil || gateway.ConnectorWriteTargetAudit(ctx, "connector.mail."+operation, map[string]any{"profile_id": runtime.Profile.ID}) != nil {
			return connectors.ManagementResponse{}, context.Canceled
		}
	}
	payload, err := runCredentialOperation(ctx, runtime, operation, input, connectorapi.CredentialBrowserOrigin(ctx))
	if err != nil {
		return connectors.ManagementResponse{StatusCode: http.StatusConflict, Payload: map[string]string{"error": err.Error()}}, nil
	}
	hint := connectors.OutputHint{TemporaryCapabilityFields: []string{"authorization_url"}}
	if operation == "discover-folders" {
		hint = connectors.OutputHint{Format: "json", MaxRows: 200, MaxBytes: 512 << 10}
	}
	return connectors.ManagementResponse{StatusCode: http.StatusOK, Payload: payload, OutputHint: hint}, nil
}
