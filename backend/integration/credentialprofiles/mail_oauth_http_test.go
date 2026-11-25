package credentialprofiles_test

import (
	"fmt"
	"net/http"
	"net/url"
	"testing"

	management "github.com/aipermission/aipermission/backend/internal/connectormanagement"
	"github.com/aipermission/aipermission/backend/internal/connectormanagement/profileinput"
	"github.com/aipermission/aipermission/backend/internal/connectors/builtin"
	mailconnector "github.com/aipermission/aipermission/backend/internal/connectors/mail"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
	"github.com/aipermission/aipermission/backend/internal/projectvault"
	"github.com/aipermission/aipermission/backend/internal/recordcrypto"
	"github.com/aipermission/aipermission/backend/internal/vault"
)

func TestMailOAuthProfileSwitchesRemoveIncompatibleSecretsThroughHTTP(t *testing.T) {
	for _, combined := range []bool{false, true} {
		t.Run(fmt.Sprintf("combined=%t", combined), func(t *testing.T) {
			adapters, err := builtin.NewAdapterRegistry()
			if err != nil {
				t.Fatal(err)
			}
			fixture := newManagedMetadataHTTPFixtureWithAdapters(t, adapters, mailconnector.New())
			config := map[string]any{"imap_host": "imap.gmail.com", "imap_port": 993, "imap_tls_mode": "implicit_tls", "smtp_host": "smtp.gmail.com", "smtp_port": 465, "smtp_tls_mode": "implicit_tls"}
			public := map[string]any{"mailbox_address": "mailbox@example.test", "imap_enabled": true, "smtp_auth_mode": "disabled"}
			created := performManagedJSON(t, fixture.handler, http.MethodPost, "/api/connector-targets/with-profile", management.CreateTargetWithProfileRequest{
				Target:  management.CreateTargetRequest{ConnectorKind: "mail", Name: "My mailbox", Config: config},
				Profile: profileinput.Input{Kind: "password", Label: "mailbox", Public: public, Secret: map[string]any{"imap_username": "old-user", "imap_password": "old-password"}},
			})
			if created.Code != http.StatusCreated {
				t.Fatalf("create: %d %s", created.Code, created.Body.String())
			}
			target := decodeManagedResponse[management.TargetResponse](t, created.Body.Bytes())
			profileID := target.Profiles[0].ID
			save := func(kind string, public, secret map[string]any, want int) {
				t.Helper()
				path := fmt.Sprintf("/api/connector-targets/%d/profiles/%d", target.ID, profileID)
				var body any = profileinput.Input{Kind: kind, Label: "mailbox", Public: public, Secret: secret}
				if combined {
					path = fmt.Sprintf("/api/connector-targets/%d/with-profile/%d", target.ID, profileID)
					body = map[string]any{"target": management.UpdateTargetRequest{Name: target.Name, Config: config}, "profile": body}
				}
				response := performManagedJSON(t, fixture.handler, http.MethodPut, path, body)
				if response.Code != want {
					t.Fatalf("save %s: %d %s", kind, response.Code, response.Body.String())
				}
			}
			oauthPublic := map[string]any{"mailbox_address": "mailbox@example.test", "imap_enabled": true, "smtp_auth_mode": "disabled", "auth_provider": "google", "oauth_client_id": "first-client"}
			save("oauth2", oauthPublic, map[string]any{"imap_username": nil, "imap_password": nil, "smtp_username": nil, "smtp_password": nil, "oauth_client_secret": "first-application-value"}, http.StatusOK)
			secrets := readMailProfileSecrets(t, fixture, target.ID, profileID)
			if len(secrets) != 1 || secrets["oauth_client_secret"] != "first-application-value" {
				t.Fatal("password secrets survived OAuth switch")
			}
			operation := func(name string) map[string]any {
				t.Helper()
				response := performManagedJSON(t, fixture.handler, http.MethodPost, fmt.Sprintf("/api/connector-targets/%d/operations/%s", target.ID, name), map[string]any{"profile_id": fmt.Sprint(profileID), "input": map[string]any{}})
				if response.Code != http.StatusOK {
					t.Fatalf("%s: %d %s", name, response.Code, response.Body.String())
				}
				return decodeManagedResponse[map[string]any](t, response.Body.Bytes())
			}
			if operation("oauth-status")["status"] != "disconnected" {
				t.Fatal("unsaved grant reported connected")
			}
			begin := operation("oauth-begin")
			authorization, err := url.Parse(begin["authorization_url"].(string))
			if err != nil || authorization.Query().Get("redirect_uri") != "http://localhost:3001/mail/oauth/callback" || len(authorization.Query().Get("state")) != 43 {
				t.Fatal("native authorization URL lost its browser origin or was corrupted by projection")
			}
			if operation("oauth-disconnect")["status"] != "disconnected" {
				t.Fatal("local disconnect failed")
			}
			oauthPublic["oauth_client_id"] = "second-client"
			save("oauth2", oauthPublic, nil, http.StatusBadRequest)
			if readMailProfileSecrets(t, fixture, target.ID, profileID)["oauth_client_secret"] != "first-application-value" {
				t.Fatal("rejected application switch mutated ciphertext")
			}
			save("oauth2", oauthPublic, map[string]any{"oauth_client_secret": nil}, http.StatusOK)
			if len(readMailProfileSecrets(t, fixture, target.ID, profileID)) != 0 {
				t.Fatal("old application secret survived client-ID change")
			}
			oauthPublic["auth_provider"] = "microsoft"
			save("oauth2", oauthPublic, map[string]any{"oauth_client_secret": nil}, http.StatusOK)
			if len(readMailProfileSecrets(t, fixture, target.ID, profileID)) != 0 {
				t.Fatal("provider switch restored application secret")
			}
			save("password", public, map[string]any{"oauth_client_secret": nil, "imap_username": "new-user", "imap_password": "new-password"}, http.StatusOK)
			secrets = readMailProfileSecrets(t, fixture, target.ID, profileID)
			if len(secrets) != 2 || secrets["imap_password"] != "new-password" {
				t.Fatal("OAuth secret survived password switch")
			}
		})
	}
}

func readMailProfileSecrets(t *testing.T, fixture managedMetadataHTTPFixture, targetID, profileID int64) map[string]any {
	t.Helper()
	profile, err := connectortargets.NewStore(fixture.db).GetCredentialProfile(t.Context(), targetID, profileID)
	if err != nil {
		t.Fatal(err)
	}
	secret, err := projectvault.ResolveGatewaySecret(t.Context(), fixture.db, "metadata-test-only")
	if err != nil {
		t.Fatal(err)
	}
	secretVault, err := vault.New(secret)
	if err != nil {
		t.Fatal(err)
	}
	workspace, err := projectvault.ReadWorkspaceUUID(t.Context(), fixture.db)
	if err != nil {
		t.Fatal(err)
	}
	var values map[string]any
	if err := recordcrypto.DecryptJSON(secretVault, workspace, recordcrypto.ConnectorCredentialProfile, profileID, profile.EncryptedSecretJSON, &values); err != nil {
		t.Fatal(err)
	}
	return values
}
