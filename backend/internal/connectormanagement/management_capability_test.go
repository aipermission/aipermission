package connectormanagement

import (
	"context"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/actionresult"
	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/securitypolicy"
)

func TestManagementCapabilityUsesCustomRulesAndMandatoryCredentialBoundary(t *testing.T) {
	redactor, err := actionresult.NewRedactor(func(_ context.Context, text string) string { return securitypolicy.RedactBasic(text) }, func(_ context.Context, text string) string {
		return strings.ReplaceAll(text, "CUSTOM-BLOCKED", "[CUSTOM]")
	}, 4096)
	if err != nil {
		t.Fatal(err)
	}
	ports := CredentialRuntimePorts{RedactResult: func(ctx context.Context, result connectors.ActionResult, boundary CredentialBoundary, hints ...connectors.OutputHint) (connectors.ActionResult, error) {
		return redactor.ResultWithCredentialBoundary(ctx, result, boundary, hints...)
	}}
	url := "https://accounts.google.com/o/oauth2/v2/auth?state=ghp_abcdefghijklmnopqrstuvwxyz123456&scope=mail"
	for _, scenario := range []struct {
		input   string
		blocked bool
	}{{url, false}, {url + "&value=private-material", true}, {url + "&value=CUSTOM-BLOCKED", true}} {
		_, payload, err := ProjectManagementResponse(t.Context(), ports, connectors.ManagementResponse{StatusCode: 200, Payload: map[string]string{"authorization_url": scenario.input}, OutputHint: connectors.OutputHint{TemporaryCapabilityFields: []string{"authorization_url"}}}, actionresult.NewCredentialBoundary(map[string]any{"secret": "private-material"}))
		if err != nil {
			t.Fatal(err)
		}
		projected := payload.(map[string]any)["authorization_url"].(string)
		if !scenario.blocked && projected != scenario.input {
			t.Fatal("temporary capability corrupted by provider-token heuristic")
		}
		if strings.Contains(projected, "private-material") || strings.Contains(projected, "CUSTOM-BLOCKED") {
			t.Fatal("capability bypassed credential or custom masking")
		}
	}
}
