package api

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/api/httptransport"
	"github.com/aipermission/aipermission/backend/internal/config"
	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
	dbpkg "github.com/aipermission/aipermission/backend/internal/db"
	gatewayinfra "github.com/aipermission/aipermission/backend/internal/gatewayinfrastructure"
	"github.com/aipermission/aipermission/backend/internal/maintenanceconsole"
	"github.com/aipermission/aipermission/backend/internal/mcpconnector"
	"github.com/aipermission/aipermission/backend/internal/securitypolicy"
	"github.com/aipermission/aipermission/backend/internal/tokens"
	"github.com/aipermission/aipermission/backend/internal/vault"
	"golang.org/x/crypto/ssh"
)

type apiTestFixture struct {
	server  *Server
	db      *sql.DB
	tokens  *tokens.Store
	sshKeys *testSSHKeyResourceStore
}

func createAPITestToken(t *testing.T, fixture apiTestFixture, ctx context.Context, name string) tokens.CreateResponse {
	t.Helper()
	token, err := fixture.tokens.Create(ctx, tokens.CreateRequest{Name: name})
	if err != nil {
		t.Fatalf("create token %q: %v", name, err)
	}
	return token
}

type testSSHConnectorProfile struct {
	ID        int64
	TargetID  int64
	ProfileID int64
	Name      string
	Host      string
	Port      int
	Username  string
	SSHKeyID  int64
	TargetRef string
}

const testUICSRFToken = "test-ui-csrf"

var (
	testUICookieMu         sync.Mutex
	testUICookie           *http.Cookie
	testUIWorkspaceBinding string
)

func newAPITestFixture(t *testing.T, catalogOptions ...testCatalogOption) apiTestFixture {
	t.Helper()
	bootstrapDatabase, err := dbpkg.OpenEncrypted(filepath.Join(t.TempDir(), "test.db"), "test-password")
	if err != nil {
		t.Fatalf("open db: %v", err)
	}
	t.Cleanup(func() {
		if err := bootstrapDatabase.Close(); err != nil && !strings.Contains(err.Error(), "database is closed") {
			t.Errorf("close bootstrap database: %v", err)
		}
	})
	secretVault, err := vault.New("test-password")
	if err != nil {
		t.Fatalf("new vault: %v", err)
	}
	catalog := newTestConnectorCatalog(t)
	for _, option := range catalogOptions {
		if option != nil {
			option(t, catalog)
		}
	}
	srv, err := NewServer(config.Config{
		Host:           "127.0.0.1",
		Port:           "8080",
		DataPath:       filepath.Join(t.TempDir(), "aipermission.db"),
		GatewaySecret:  "gateway-secret",
		AllowedOrigins: []string{"http://localhost:3001"},
	}, testOpenWorkspaceInput(bootstrapDatabase),
		WithConnectorRegistry(catalog.connectors),
		WithConnectorAdapterRegistry(catalog.adapters),
		WithMaintenanceConsole(maintenanceconsole.NewRuntime()),
	)
	if err != nil {
		t.Fatalf("new server: %v", err)
	}
	t.Cleanup(func() {
		ctx, cancel := context.WithTimeout(context.Background(), defaultWorkspaceShutdownTimeout)
		defer cancel()
		if err := srv.CloseContext(ctx); err != nil {
			t.Errorf("close API test server: %v", err)
		}
	})
	// Fixture writes must share the runtime's single owned connection pool.
	if err := bootstrapDatabase.Close(); err != nil {
		t.Fatalf("close bootstrap database: %v", err)
	}
	database := testRuntimeDatabase(t, srv, srv.activeRuntime())
	tokenStore := tokens.NewStore(database)
	registerRuntimeTestOwner(t, srv.activeRuntime(), runtimeTestOwner{
		workspaceOwner: srv.workspaceOwner, accessOwner: srv.accessOwner,
		connectorActionOwner: srv.connectorActionOwner, connectorManagementOwner: srv.connectorManagementOwner,
		connectorPortsOwner: srv.connectorPortsOwner, observationOwner: srv.observationOwner,
		operationsOwner: srv.operationsOwner, vaultOwner: srv.vaultOwner,
		database: database, secretVault: secretVault,
		tokens: tokenStore, registry: catalog.connectors, adapters: catalog.adapters,
	})
	sshKeyStore := newFixtureSSHKeyStore(t, srv, srv.activeRuntime())
	testRuntimeControlState(t, srv, srv.activeRuntime()).SetMCPStarted(true)
	authorizeTestUISession(srv)
	return apiTestFixture{server: srv, db: database, tokens: tokenStore, sshKeys: sshKeyStore}
}

func newFixtureSSHKeyStore(t *testing.T, server *Server, runtime *gatewayinfra.WorkspaceHandle) *testSSHKeyResourceStore {
	t.Helper()
	if server == nil || runtime == nil {
		t.Fatalf("ssh key resource store is not available")
	}
	resources := server.connectorRuntime.CredentialResourceRuntime(runtime, testSSHConnectorKind)
	return newTestSSHKeyStore(resources.CredentialResources("private_key"))
}

func TestRuntimeOwnerCleanupIsFixtureScoped(t *testing.T) {
	live := new(gatewayinfra.WorkspaceHandle)
	other := new(gatewayinfra.WorkspaceHandle)
	registerRuntimeTestOwner(t, live, runtimeTestOwner{})
	t.Run("temporary", func(t *testing.T) {
		registerRuntimeTestOwner(t, other, runtimeTestOwner{})
		requireRuntimeTestOwner(t, other)
	})
	requireRuntimeTestOwner(t, live)
	if _, ok := runtimeTestOwners.Load(other); ok {
		t.Fatal("completed fixture retained")
	}
}

func TestAPITestFixtureUsesRuntimeOwnedDatabase(t *testing.T) {
	fixture := newAPITestFixture(t)
	if fixture.db != testRuntimeDatabase(t, fixture.server, fixture.server.activeRuntime()) {
		t.Fatal("fixture mutations use a second database pool instead of the runtime owner")
	}
	if fixture.db.Stats().MaxOpenConnections != 1 {
		t.Fatal("fixture database does not preserve the single runtime writer")
	}
	if err := fixture.server.CloseContext(t.Context()); err != nil {
		t.Fatalf("close fixture runtime: %v", err)
	}
	if err := fixture.db.PingContext(t.Context()); err == nil || !strings.Contains(err.Error(), "database is closed") {
		t.Fatalf("fixture database outlives its runtime owner: %v", err)
	}
}

func (f apiTestFixture) createKeyAndServer(t *testing.T, name string) testSSHConnectorProfile {
	t.Helper()
	return createTestSSHConnectorProfile(t, f.db, f.sshKeys, name)
}

func (f apiTestFixture) trustServerHostKey(t *testing.T, profile testSSHConnectorProfile) {
	t.Helper()
	key, err := f.sshKeys.Get(t.Context(), profile.SSHKeyID)
	if err != nil {
		t.Fatalf("get test SSH public key: %v", err)
	}
	publicKey, _, _, _, err := ssh.ParseAuthorizedKey([]byte(key.PublicKey))
	if err != nil {
		t.Fatalf("parse test SSH public key: %v", err)
	}
	if err := trustTestSSHHostKey(
		f.server.connectorTrustStorePath(),
		net.JoinHostPort(profile.Host, strconv.Itoa(profile.Port)),
		base64.StdEncoding.EncodeToString(publicKey.Marshal()),
	); err != nil {
		t.Fatalf("trust test SSH host key: %v", err)
	}
}

func createTestSSHConnectorProfile(t *testing.T, database *sql.DB, sshKeyStore *testSSHKeyResourceStore, name string) testSSHConnectorProfile {
	t.Helper()
	key, err := sshKeyStore.Create(context.Background(), testSSHKeyCreateRequest{Name: name + "-key", KeyType: testSSHKeyTypeED25519})
	if err != nil {
		t.Fatalf("create key: %v", err)
	}
	store := connectortargets.NewStore(database)
	target, err := store.CreateTarget(context.Background(), connectortargets.CreateTargetInput{
		ConnectorKind: "ssh",
		Name:          name,
		Config: map[string]any{
			"host":        "127.0.0.1",
			"port":        22,
			"description": "description for " + name,
		},
	})
	if err != nil {
		t.Fatalf("create connector target: %v", err)
	}
	profile, err := store.CreateCredentialProfile(context.Background(), connectortargets.CreateCredentialProfileInput{
		TargetID:      target.ID,
		ConnectorKind: "ssh",
		Kind:          "private_key",
		Label:         "root",
		Public: map[string]any{
			"username":    "root",
			"ssh_key_id":  key.ID,
			"key_name":    key.Name,
			"key_type":    key.KeyType,
			"fingerprint": key.Fingerprint,
		},
	})
	if err != nil {
		t.Fatalf("create connector profile: %v", err)
	}
	surface, err := store.EnsureRuntimeSurface(context.Background(), connectortargets.EnsureRuntimeSurfaceInput{
		ConnectorKind:  "ssh",
		TargetID:       target.ID,
		ProfileID:      profile.ID,
		CapabilityKind: connectortargets.RuntimeCapabilityLiveConsole,
		Label:          profile.Label,
	})
	if err != nil {
		t.Fatalf("create connector runtime surface: %v", err)
	}
	return testSSHConnectorProfile{
		ID:        surface.ID,
		TargetID:  target.ID,
		ProfileID: profile.ID,
		Name:      name,
		Host:      "127.0.0.1",
		Port:      22,
		Username:  "root",
		SSHKeyID:  key.ID,
		TargetRef: connectors.FormatTargetRef("ssh", target.ID, profile.ID),
	}
}

func performJSON(handler http.Handler, method string, path string, token string, body any) *httptest.ResponseRecorder {
	return performJSONWithOptions(handler, method, path, token, body, true)
}

func performJSONWithoutUICookie(handler http.Handler, method string, path string, token string, body any) *httptest.ResponseRecorder {
	return performJSONWithOptions(handler, method, path, token, body, false)
}

func performJSONWithOptions(handler http.Handler, method string, path string, token string, body any, includeUICookie bool) *httptest.ResponseRecorder {
	return performJSONWithWorkspace(handler, method, path, token, body, includeUICookie, nil)
}

func performJSONForWorkspace(handler http.Handler, method string, path string, body any, workspace string) *httptest.ResponseRecorder {
	return performJSONWithWorkspace(handler, method, path, "", body, true, &workspace)
}

func performJSONWithWorkspace(handler http.Handler, method string, path string, token string, body any, includeUICookie bool, workspace *string) *httptest.ResponseRecorder {
	var payload []byte
	if body != nil {
		payload, _ = json.Marshal(body)
	}
	request := httptest.NewRequest(method, path, bytes.NewReader(payload))
	request.Host = "localhost:8080"
	request.RemoteAddr = "127.0.0.1:12345"
	if body != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		request.Header.Set("X-API-Key", token)
	} else if includeUICookie {
		attachTestUIAuthorization(request)
		if workspace != nil {
			request.Header.Set(httptransport.WorkspaceHeaderName, *workspace)
		}
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	recordTestUIResponse(response)
	return response
}

func attachTestUIAuthorization(request *http.Request) {
	if cookie := currentTestUICookie(); cookie != nil {
		request.AddCookie(cookie)
	}
	request.AddCookie(&http.Cookie{Name: uiCSRFCookieName, Value: testUICSRFToken})
	request.Header.Set(uiCSRFHeaderName, testUICSRFToken)
	if binding := currentTestUIWorkspaceBinding(); binding != "" {
		request.Header.Set(httptransport.WorkspaceHeaderName, binding)
	}
}

func recordTestUIResponse(response *httptest.ResponseRecorder) {
	recordTestUICookies(response.Result().Cookies())
	if _, ok := response.Header()[http.CanonicalHeaderKey(httptransport.WorkspaceHeaderName)]; !ok {
		return
	}
	testUICookieMu.Lock()
	testUIWorkspaceBinding = response.Header().Get(httptransport.WorkspaceHeaderName)
	testUICookieMu.Unlock()
}

func authorizeTestUISession(srv *Server) {
	response := httptest.NewRecorder()
	err := srv.issueUISessionLocked(response)
	if err != nil {
		panic("issue test UI session: " + err.Error())
	}
	recordTestUICookies(response.Result().Cookies())
}

func currentTestUICookie() *http.Cookie {
	testUICookieMu.Lock()
	defer testUICookieMu.Unlock()
	if testUICookie == nil {
		return nil
	}
	copy := *testUICookie
	return &copy
}

func currentTestUIWorkspaceBinding() string {
	testUICookieMu.Lock()
	defer testUICookieMu.Unlock()
	return testUIWorkspaceBinding
}

func recordTestUICookies(cookies []*http.Cookie) {
	testUICookieMu.Lock()
	defer testUICookieMu.Unlock()
	for _, cookie := range cookies {
		switch cookie.Name {
		case uiSessionCookieName:
			if cookie.MaxAge < 0 || cookie.Value == "" {
				testUICookie = nil
				continue
			}
			copy := *cookie
			testUICookie = &copy
		case uiWorkspaceCookieName:
			if cookie.MaxAge < 0 {
				testUIWorkspaceBinding = ""
				continue
			}
			testUIWorkspaceBinding = cookie.Value
		}
	}
}

func TestMCPConnectorTargetsRequireValidToken(t *testing.T) {
	fixture := newAPITestFixture(t)
	ctx := context.Background()
	token := createAPITestToken(t, fixture, ctx, "agent")

	response := performJSON(fixture.server.Handler(), http.MethodGet, "/api/mcp/connector-targets", token.TokenValue, nil)
	assertAPITestResponseStatus(t, response, http.StatusOK, "expected 200")
	items := decodeRouteResponse[[]mcpconnector.TargetItem](t, response.Body.Bytes())
	if len(items) != 0 {
		t.Fatalf("new token should not see connector targets without permissions: %#v", items)
	}

	if _, err := fixture.tokens.Revoke(ctx, token.ID); err != nil {
		t.Fatalf("revoke token: %v", err)
	}
	response = performJSON(fixture.server.Handler(), http.MethodGet, "/api/mcp/connector-targets", token.TokenValue, nil)
	assertAPITestResponseStatus(t, response, http.StatusUnauthorized, "expected revoked token to be unauthorized")
}

func TestMCPAuthenticationRejectsMalformedTokenExpiry(t *testing.T) {
	fixture := newAPITestFixture(t)
	token := createAPITestToken(t, fixture, t.Context(), "corrupted-expiry")
	if _, err := fixture.db.Exec(`UPDATE api_tokens SET expires_at = 'not-a-timestamp' WHERE id = ?`, token.ID); err != nil {
		t.Fatalf("corrupt token expiry: %v", err)
	}

	response := performJSON(fixture.server.Handler(), http.MethodGet, "/api/mcp/connector-targets", token.TokenValue, nil)
	assertAPITestResponseStatus(t, response, http.StatusUnauthorized, "malformed token expiry should fail closed")
}

func TestMCPConnectorTargetsExposeMetadataOnlyWhenEnabled(t *testing.T) {
	fixture := newAPITestFixture(t)
	ctx := context.Background()
	token := createAPITestToken(t, fixture, ctx, "agent")
	profile := fixture.createKeyAndServer(t, "core-1")
	store := connectortargets.NewStore(fixture.db)
	if err := store.SetActionPermission(ctx, connectortargets.SetActionPermissionInput{
		TokenID:       token.ID,
		TargetID:      profile.TargetID,
		ProfileID:     profile.ProfileID,
		ActionName:    testSSHExecAction,
		ExecutionRule: connectortargets.ActionPermissionAlwaysRun,
	}); err != nil {
		t.Fatalf("set connector permission: %v", err)
	}

	response := performJSON(fixture.server.Handler(), http.MethodGet, "/api/mcp/connector-targets", token.TokenValue, nil)
	assertAPITestResponseStatus(t, response, http.StatusOK, "list connector targets")
	items := decodeRouteResponse[[]mcpconnector.TargetItem](t, response.Body.Bytes())
	if len(items) != 1 || len(items[0].Metadata) != 0 {
		t.Fatalf("metadata should be hidden by default: %#v", items)
	}

	settingsDocument := decodeRouteResponse[securitypolicy.SettingsDocument](t,
		performJSON(fixture.server.Handler(), http.MethodGet, "/api/settings/security", "", nil).Body.Bytes())
	settingsResponse := performJSON(fixture.server.Handler(), http.MethodPut, "/api/settings/security", "",
		securitypolicy.NewSettingsUpdateRequest(
			securitypolicy.Settings{ExposeMCPServerMetadata: true}, settingsDocument.Revision,
		))
	assertAPITestResponseStatus(t, settingsResponse, http.StatusOK, "enable metadata setting")
	response = performJSON(fixture.server.Handler(), http.MethodGet, "/api/mcp/connector-targets", token.TokenValue, nil)
	assertAPITestResponseStatus(t, response, http.StatusOK, "list connector targets with metadata")
	items = decodeRouteResponse[[]mcpconnector.TargetItem](t, response.Body.Bytes())
	if len(items) != 1 {
		t.Fatalf("expected one connector target, got %#v", items)
	}
	metadata := items[0].Metadata
	if metadata["host"] != profile.Host || metadata["username"] != profile.Username || testMetadataInt64(metadata["port"]) != int64(profile.Port) {
		t.Fatalf("unexpected exposed metadata: %#v", metadata)
	}
	if _, ok := metadata["ssh_key_id"]; ok {
		t.Fatalf("metadata should not expose credential ids: %#v", metadata)
	}
}

func testMetadataInt64(value any) int64 {
	switch typed := value.(type) {
	case int:
		return int64(typed)
	case int64:
		return typed
	case float64:
		return int64(typed)
	default:
		return 0
	}
}

func TestMCPConnectorActionsOnlyExposeGrantedActions(t *testing.T) {
	fixture := newAPITestFixture(t)
	ctx := context.Background()
	token := createAPITestToken(t, fixture, ctx, "agent")
	store := connectortargets.NewStore(fixture.db)
	target, profile := createAPITestPostgresTargetProfile(t, store, testRuntimeVault(t, fixture.server, fixture.server.activeRuntime()), fixture.server.activeRuntime().Identity().WorkspaceID)
	for action, rule := range map[string]connectortargets.ActionPermissionRule{
		testPostgresGetSchemasAction:  connectortargets.ActionPermissionAlwaysRun,
		testPostgresReadonlySQLAction: connectortargets.ActionPermissionBlocked,
	} {
		if err := store.SetActionPermission(ctx, connectortargets.SetActionPermissionInput{
			TokenID: token.ID, TargetID: target.ID, ProfileID: profile.ID,
			ActionName: action, ExecutionRule: rule,
		}); err != nil {
			t.Fatalf("set %s connector permission: %v", action, err)
		}
	}

	targetRef := connectors.FormatTargetRef(testPostgresConnectorKind, target.ID, profile.ID)
	response := performJSON(fixture.server.Handler(), http.MethodGet, "/api/mcp/connector-actions?target_ref="+url.QueryEscape(targetRef), token.TokenValue, nil)
	assertAPITestResponseStatus(t, response, http.StatusOK, "get connector actions")
	body := response.Body.String()
	if !strings.Contains(body, testPostgresGetSchemasAction) {
		t.Fatalf("granted action missing from response: %s", body)
	}
	if strings.Contains(body, testPostgresReadonlySQLAction) || strings.Contains(body, testPostgresDescribeAction) {
		t.Fatalf("ungranted action leaked through MCP action list: %s", body)
	}
}

func TestOldMCPSSHWrapperRoutesAreNotRegistered(t *testing.T) {
	fixture := newAPITestFixture(t)
	ctx := context.Background()
	token := createAPITestToken(t, fixture, ctx, "agent")

	for _, tc := range []struct {
		method string
		path   string
		body   any
	}{
		{method: http.MethodGet, path: "/api/mcp/servers"},
		{method: http.MethodPost, path: "/api/mcp/exec", body: map[string]any{"runtime_id": 1, "command": "date"}},
		{method: http.MethodGet, path: "/api/mcp/requests"},
		{method: http.MethodGet, path: "/api/mcp/console?runtime_id=1"},
		{method: http.MethodGet, path: "/api/mcp/file-transfers"},
	} {
		response := performJSON(fixture.server.Handler(), tc.method, tc.path, token.TokenValue, tc.body)
		if response.Code != http.StatusNotFound {
			t.Fatalf("%s %s should be removed, got %d", tc.method, tc.path, response.Code)
		}
	}
}
