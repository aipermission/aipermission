package gatewayconnectormanagement

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
	connectorapi "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi"
	"github.com/aipermission/aipermission/backend/internal/transactionstate"
)

type authorizationFinalizingAdapter struct{ credentialOnlyOperationAdapter }

func (*authorizationFinalizingAdapter) ChangesCredentialAuthorization(string) bool   { return false }
func (*authorizationFinalizingAdapter) FinalizesCredentialAuthorization(string) bool { return true }

func TestCredentialAuthorizationFinishQueuesBeforeDispatchAndFinalizesAfter(t *testing.T) {
	for _, fail := range []bool{false, true} {
		t.Run(map[bool]string{false: "success", true: "runner failure"}[fail], func(t *testing.T) {
			adapter := &authorizationFinalizingAdapter{}
			fixture := newCredentialOperationHTTPFixture(t, adapter)
			workspace := fixture.workspace
			workspace.Storage.Transaction = func(ctx context.Context, mutate func(*sql.Tx, AuditAppender) error) error {
				return transactionstate.Run(ctx, workspace.Storage.Database, func(tx *sql.Tx) error {
					return mutate(tx, func(*sql.Tx, string, *int64, int64, string, any) error { return nil })
				})
			}
			workspace.Credentials.OperationRuntime.value.DecryptSecret = func(context.Context, int64, string) (map[string]any, error) { return map[string]any{}, nil }
			checkPending := func(ctx context.Context) {
				t.Helper()
				pending, err := connectortargets.NewLifecycleFinalizationStore(workspace.Storage.Database).Pending(ctx)
				if err != nil || len(pending) != 1 || !pending[0].Change.IncludeRunning || pending[0].Change.ProfileID != fixture.profile.ID {
					t.Fatalf("authorization barrier missing or excludes claimed requests: %#v %v", pending, err)
				}
			}
			dispatched, finalized := false, false
			adapter.run = func(ctx context.Context, _ connectorapi.TargetOperationGateway, runtime connectors.RuntimeContext, _ string, _ map[string]any) (connectors.ManagementResponse, error) {
				checkPending(ctx)
				if runtime.Profile.UpdatedAt != fixture.profile.UpdatedAt || finalized {
					t.Fatal("finish changed attempt identity or cleared barrier before token delivery")
				}
				dispatched = true
				if fail {
					return connectors.ManagementResponse{}, errors.New("provider unavailable")
				}
				return connectors.ManagementResponse{StatusCode: http.StatusOK, Payload: map[string]any{"connected": true}}, nil
			}
			workspace.Lifecycle.AfterChange = func(ctx context.Context, change TargetLifecycleChange) error {
				checkPending(ctx)
				if !dispatched || !change.IncludeRunning {
					t.Fatal("authorization finalized before runner or left claimed requests live")
				}
				finalized = true
				return nil
			}
			response := httptest.NewRecorder()
			fixture.component.HTTPHandlers().TargetOperation.Run(response, targetOperationRequest(fixture.target.ID, "inspect", credentialOperationBody(fixture.profile.ID)))
			if !dispatched || !finalized {
				t.Fatalf("finish lifecycle incomplete: %d %s", response.Code, response.Body.String())
			}
			if !fail && response.Code != http.StatusOK {
				t.Fatalf("finish rejected: %d %s", response.Code, response.Body.String())
			}
		})
	}
}
