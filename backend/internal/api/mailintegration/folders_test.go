package mailintegration_test

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/api/httptransport"
	"github.com/aipermission/aipermission/backend/internal/gatewayaccess"
)

func TestFolderDiscoveryRequiresLocalUIAndExactSavedProfile(t *testing.T) {
	f := newFixture(t)
	path := fmt.Sprintf("/api/connector-targets/%d/operations/discover-folders", f.target.ID)
	// Invalid input proves dispatch to the real adapter without external network IO.
	body := map[string]any{"profile_id": strconv.FormatInt(f.target.Profiles[0].ID, 10), "input": map[string]any{"unexpected": true}}
	response := f.request(t, http.MethodPost, path, "", body, http.StatusConflict)
	if !strings.Contains(response.Body.String(), "folder discovery accepts no input") {
		t.Fatal("local UI did not reach discovery validation")
	}
	token := f.token(t, "inbox-agent")
	denied := f.request(t, http.MethodPost, path, token.TokenValue, body, http.StatusUnauthorized)
	if strings.Contains(denied.Body.String(), "folder discovery accepts no input") {
		t.Fatal("MCP token reached local folder discovery")
	}
	encoded, err := json.Marshal(body)
	if err != nil {
		t.Fatal(err)
	}
	for _, failure := range []string{"anonymous", "csrf", "origin", "workspace"} {
		r := httptest.NewRequest(http.MethodPost, "http://localhost:8080"+path, bytes.NewReader(encoded))
		r.RemoteAddr = "127.0.0.1:12345"
		r.Header.Set("Content-Type", "application/json")
		if failure != "anonymous" {
			for _, cookie := range f.cookies {
				r.AddCookie(cookie)
				if failure != "csrf" && strings.HasPrefix(cookie.Name, gatewayaccess.CSRFCookieBase) {
					r.Header.Set(gatewayaccess.CSRFHeaderName, cookie.Value)
				}
			}
			r.Header.Set(httptransport.WorkspaceHeaderName, f.workspace)
		}
		if failure == "origin" {
			r.Header.Set("Origin", "https://foreign.example.test")
		}
		if failure == "workspace" {
			r.Header.Set(httptransport.WorkspaceHeaderName, "foreign-workspace")
		}
		response := httptest.NewRecorder()
		f.handler.ServeHTTP(response, r)
		if response.Code < 400 || strings.Contains(response.Body.String(), "folder discovery accepts no input") {
			t.Fatalf("%s reached discovery: %d %s", failure, response.Code, response.Body.String())
		}
	}
	body["profile_id"] = "999999"
	f.request(t, http.MethodPost, path, "", body, http.StatusNotFound)
	if f.mail.dispatches.Load() != 0 {
		t.Fatal("credential setup dispatched a Mail action")
	}
}
