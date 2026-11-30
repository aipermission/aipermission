package gatewayconnectormanagement

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	connectorapi "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi"
)

func TestCredentialFolderDiscoveryCannotBypassMandatoryHTTPMasking(t *testing.T) {
	adapter := &credentialOnlyOperationAdapter{run: func(_ context.Context, _ connectorapi.TargetOperationGateway, _ connectors.RuntimeContext, _ string, _ map[string]any) (connectors.ManagementResponse, error) {
		return connectors.ManagementResponse{StatusCode: http.StatusOK, Payload: map[string]any{
			"bounded": true, "count": 3, "truncated": false, "trust": "untrusted_external_content",
			"folders": []map[string]any{
				{"name": "alice/Invoices", "role": "trash", "selectable": true},
				{"name": "bob/Invoices", "role": "trash", "selectable": true},
				{"name": "INBOX", "role": "inbox", "selectable": true},
			},
		}}, nil
	}}
	fixture := newCredentialOperationHTTPFixture(t, adapter)
	fixture.workspace.Credentials.OperationRuntime.value.DecryptSecret = func(context.Context, int64, string) (map[string]any, error) {
		return map[string]any{"imap_username": "alice", "smtp_username": "bob", "imap_password": "trash"}, nil
	}
	response := httptest.NewRecorder()
	fixture.component.HTTPHandlers().TargetOperation.Run(response, targetOperationRequest(fixture.target.ID, "inspect", credentialOperationBody(fixture.profile.ID)))
	if response.Code != http.StatusOK || strings.Contains(response.Body.String(), "alice") {
		t.Fatalf("folder metadata escaped mandatory HTTP projection: %d %s", response.Code, response.Body.String())
	}
	var output struct {
		Folders []struct {
			Name       string
			Role       string
			Selectable bool
		}
	}
	if err := json.Unmarshal(response.Body.Bytes(), &output); err != nil {
		t.Fatal(err)
	}
	if len(output.Folders) != 3 || output.Folders[0].Name != "[REDACTED CREDENTIAL]/Invoices" ||
		output.Folders[1].Name != output.Folders[0].Name || output.Folders[0].Role != "[REDACTED CREDENTIAL]" ||
		output.Folders[2].Name != "INBOX" || !output.Folders[0].Selectable {
		t.Fatalf("projected identity regression fixture changed: %#v", output)
	}
}
