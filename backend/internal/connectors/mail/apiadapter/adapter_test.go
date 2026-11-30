package apiadapter

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectorresources"
	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailconnector "github.com/aipermission/aipermission/backend/internal/connectors/mail"
	mailoauth "github.com/aipermission/aipermission/backend/internal/connectors/mail/oauth"
	"github.com/aipermission/aipermission/backend/internal/db"
	connectorapi "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi"
	"github.com/aipermission/aipermission/backend/internal/vault"
)

type testCapabilities map[string]connectors.RuntimeCapability

func (c testCapabilities) RuntimeCapability(name string) connectors.RuntimeCapability { return c[name] }

type auditProbe struct {
	connectorapi.TargetOperationGateway
	calls int
	fail  bool
}

func (a *auditProbe) ConnectorWriteTargetAudit(_ context.Context, _ string, payload any) error {
	a.calls++
	if len(payload.(map[string]any)) != 1 {
		return errors.New("audit includes more than public identity")
	}
	if a.fail {
		return errors.New("audit unavailable")
	}
	return nil
}

func oauthRuntimeFixture(t *testing.T) connectors.RuntimeContext {
	t.Helper()
	database, err := db.OpenEncrypted(filepath.Join(t.TempDir(), "private", "mail.aipdb"), "OAuthAdapterPassword123")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	secretVault, err := vault.New("OAuthAdapterPassword123")
	if err != nil {
		t.Fatal(err)
	}
	manager := mailoauth.New(connectorresources.NewStore(database, secretVault, "workspace").Scope("mail", mailoauth.ResourceKind))
	return connectors.RuntimeContext{
		Target:       connectors.TargetView{ID: 1, UpdatedAt: "target", Config: map[string]any{"imap_host": "outlook.office365.com", "imap_port": 993, "imap_tls_mode": "implicit_tls", "smtp_host": "smtp-mail.outlook.com", "smtp_port": 587, "smtp_tls_mode": "starttls"}},
		Profile:      connectors.CredentialProfileView{ID: 2, Kind: "oauth2", UpdatedAt: "profile", Public: map[string]any{"auth_provider": "microsoft", "oauth_client_id": "fixture-client", "mailbox_address": "mailbox@example.test"}},
		Principal:    connectors.Principal{RuntimeInstanceID: "unlock-instance"},
		Capabilities: testCapabilities{mailoauth.CapabilityName: manager},
	}
}

func TestOAuthAdapterLifecyclePolicyAndAuditedBegin(t *testing.T) {
	if New() == nil {
		t.Fatal("adapter missing")
	}
	runtime, probe := oauthRuntimeFixture(t), &auditProbe{}
	a := adapter{}
	ctx := connectorapi.WithCredentialBrowserOrigin(t.Context(), "http://localhost:3212")
	for _, operation := range []string{"oauth-status", "oauth-begin", "oauth-finish", "oauth-disconnect"} {
		if !a.SupportsCredentialTargetOperation(operation) || a.FinalizesCredentialAuthorization(operation) != (operation == "oauth-finish") || a.ChangesCredentialAuthorization(operation) != (operation == "oauth-begin" || operation == "oauth-disconnect") {
			t.Fatal("wrong lifecycle policy")
		}
	}
	for _, operation := range []string{"oauth-status", "oauth-begin", "oauth-disconnect"} {
		response, err := a.RunCredentialTargetOperation(ctx, probe, runtime, operation, map[string]any{})
		if err != nil || response.StatusCode != http.StatusOK {
			t.Fatalf("%s: %#v %v", operation, response, err)
		}
		if operation == "oauth-begin" {
			authorization, ok := response.Payload.(mailoauth.Authorization)
			if !ok || !strings.Contains(authorization.URL, "code_challenge_method=S256") || len(response.OutputHint.TemporaryCapabilityFields) != 1 {
				t.Fatal("unsafe authorization response")
			}
		}
	}
	if probe.calls != 2 {
		t.Fatal("status caused mutation audit or mutations escaped audit")
	}
	probe.fail = true
	if _, err := a.RunCredentialTargetOperation(ctx, probe, runtime, "oauth-begin", map[string]any{}); err == nil {
		t.Fatal("mutation ignored audit failure")
	}
}

func TestOAuthAdapterRejectsInvalidInputAndMissingCapability(t *testing.T) {
	runtime, probe := oauthRuntimeFixture(t), &auditProbe{}
	a := adapter{}
	for _, operation := range []string{"oauth-status", "oauth-begin", "oauth-finish", "oauth-disconnect", "unknown"} {
		response, err := a.RunCredentialTargetOperation(t.Context(), probe, runtime, operation, map[string]any{"unexpected": true})
		if err == nil && response.StatusCode < 400 {
			t.Fatalf("invalid %s accepted", operation)
		}
	}
	runtime.Capabilities = nil
	response, err := a.RunCredentialTargetOperation(t.Context(), probe, runtime, "oauth-status", map[string]any{})
	if err == nil && response.StatusCode < 400 {
		t.Fatal("missing capability accepted")
	}
	capabilities := a.ScopedResourceCapabilities(nil)
	if capabilities[mailoauth.CapabilityName] == nil {
		t.Fatal("missing unavailable capability sentinel")
	}
}

func TestOAuthUsesParsedMailboxIdentity(t *testing.T) {
	runtime := oauthRuntimeFixture(t)
	runtime.Profile.Public["mailbox_address"] = "Example Person <user@b\u00fccher.example>"
	_, binding, _, err := mailconnector.OAuthRuntime(t.Context(), runtime)
	if err != nil || binding.Mailbox != "user@xn--bcher-kva.example" {
		t.Fatalf("OAuth identity was not canonical: %q %v", binding.Mailbox, err)
	}
}

func TestFolderDiscoveryIsAuditedLocalSetupNotOAuthMutation(t *testing.T) {
	a := adapter{}
	if !a.SupportsCredentialTargetOperation("discover-folders") || a.ChangesCredentialAuthorization("discover-folders") || a.FinalizesCredentialAuthorization("discover-folders") {
		t.Fatal("folder discovery has incorrect operation lifecycle")
	}
	runtime := connectors.RuntimeContext{
		Target:  connectors.TargetView{Config: map[string]any{"imap_host": "imap.example.test", "smtp_host": "smtp.example.test"}},
		Profile: connectors.CredentialProfileView{ID: 3, Kind: "password", Public: map[string]any{"mailbox_address": "mailbox@example.test"}},
	}
	for _, input := range []map[string]any{{"folder": "forbidden-input"}, {}} {
		probe := &auditProbe{}
		response, err := a.RunCredentialTargetOperation(t.Context(), probe, runtime, "discover-folders", input)
		if err != nil || response.StatusCode != http.StatusConflict || probe.calls != 1 {
			t.Fatalf("local discovery did not validate and audit: %#v %v", response, err)
		}
		if strings.Contains(fmt.Sprint(response.Payload), "OAuth") {
			t.Fatal("password discovery incorrectly requires OAuth capability")
		}
	}
	for _, probe := range []*auditProbe{nil, {fail: true}} {
		var gateway connectorapi.TargetOperationGateway
		if probe != nil {
			gateway = probe
		}
		if _, err := a.RunCredentialTargetOperation(t.Context(), gateway, runtime, "discover-folders", map[string]any{}); err == nil {
			t.Fatal("discovery proceeded without a durable audit")
		}
	}
}
