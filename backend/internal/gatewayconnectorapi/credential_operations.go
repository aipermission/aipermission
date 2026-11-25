package gatewayconnectorapi

import (
	"context"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

// CredentialTargetOperationRunner is optional for authenticated local operator
// operations requiring one current credential. Core binds target/profile and
// owns exclusive admission, credential decryption and response/audit masking.
// Implementations receive no raw database, Vault or profile publication port.
type CredentialTargetOperationRunner interface {
	// SupportsCredentialTargetOperation must be side-effect-free and stable.
	SupportsCredentialTargetOperation(operation string) bool
	RunCredentialTargetOperation(ctx context.Context, gateway TargetOperationGateway, runtime connectors.RuntimeContext, operation string, input map[string]any) (connectors.ManagementResponse, error)
}

// CredentialAuthorizationPolicy marks operations that replace an external
// authorization. Begin/disconnect advance identity before dispatch; finish
// holds a durable invalidation barrier through delivery and retires approvals
// afterwards. Routine token refresh must not request either transition.
type CredentialAuthorizationPolicy interface {
	ChangesCredentialAuthorization(operation string) bool
	FinalizesCredentialAuthorization(operation string) bool
}

type browserOriginKey struct{}

func WithCredentialBrowserOrigin(ctx context.Context, origin string) context.Context {
	return context.WithValue(ctx, browserOriginKey{}, origin)
}

func CredentialBrowserOrigin(ctx context.Context) string {
	value, _ := ctx.Value(browserOriginKey{}).(string)
	return value
}
