package gatewayoperations

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/websocket"
)

type fakeMaintenanceRuntime struct {
	descriptor MaintenanceConsoleDescriptor
	snapshot   MaintenanceConsoleSnapshot
	active     bool
	closed     bool
}

func (r *fakeMaintenanceRuntime) Descriptor() MaintenanceConsoleDescriptor {
	return r.descriptor
}
func (r *fakeMaintenanceRuntime) Snapshot() (MaintenanceConsoleSnapshot, bool) {
	return r.snapshot, r.active
}
func (r *fakeMaintenanceRuntime) Open() (MaintenanceConsoleSnapshot, error) {
	r.active = true
	return r.snapshot, nil
}
func (r *fakeMaintenanceRuntime) Active() bool                   { return r.active }
func (r *fakeMaintenanceRuntime) Attach(*websocket.Conn, string) {}
func (r *fakeMaintenanceRuntime) CloseGeneration(generation string) bool {
	return r.snapshot.Generation == generation && r.Close()
}
func (r *fakeMaintenanceRuntime) Close() bool {
	closed := r.active
	r.active = false
	r.closed = closed
	return closed
}

func TestMaintenanceHTTPHandlersOwnLifecycleResponses(t *testing.T) {
	runtime := &fakeMaintenanceRuntime{
		descriptor: MaintenanceConsoleDescriptor{Supported: true, Shell: "/bin/sh", MaxInputBytes: 1024, MaxTranscriptBytes: 2048},
		snapshot:   MaintenanceConsoleSnapshot{Generation: "current", Status: "connected", Shell: "/bin/sh"},
	}
	observed := make([]string, 0, 2)
	handlers := NewMaintenanceHTTPHandlers(func(http.ResponseWriter) (MaintenanceHTTPScope, bool) {
		return MaintenanceHTTPScope{
			Runtime: runtime,
			Observe: func(_ context.Context, action string, _ map[string]any) { observed = append(observed, action) },
		}, true
	})

	status := httptest.NewRecorder()
	handlers.Status(status, httptest.NewRequest(http.MethodGet, "/status", nil))
	if status.Code != http.StatusOK || !strings.Contains(status.Body.String(), `"enabled":true`) {
		t.Fatalf("status response = %d %s", status.Code, status.Body.String())
	}
	opened := httptest.NewRecorder()
	handlers.Open(opened, httptest.NewRequest(http.MethodPost, "/open", nil))
	if opened.Code != http.StatusOK || !strings.Contains(opened.Body.String(), `"generation":"current"`) || !runtime.active || len(observed) != 1 || observed[0] != "maintenance_console.opened" {
		t.Fatalf("open response = %d %s active=%v observed=%v", opened.Code, opened.Body.String(), runtime.active, observed)
	}
	closed := httptest.NewRecorder()
	handlers.Close(closed, httptest.NewRequest(http.MethodPost, "/close", nil))
	if closed.Code != http.StatusOK || !runtime.closed || len(observed) != 2 || observed[1] != "maintenance_console.closed" {
		t.Fatalf("close response = %d %s closed=%v observed=%v", closed.Code, closed.Body.String(), runtime.closed, observed)
	}
}

func TestMaintenanceHTTPHandlersUseRequirementSpecificPorts(t *testing.T) {
	handlers := NewMaintenanceHTTPHandlers(func(http.ResponseWriter) (MaintenanceHTTPScope, bool) {
		return MaintenanceHTTPScope{}, true
	})
	status := httptest.NewRecorder()
	handlers.Status(status, httptest.NewRequest(http.MethodGet, "/status", nil))
	if status.Code != http.StatusOK {
		t.Fatalf("status without mutation ports = %d %s", status.Code, status.Body.String())
	}
	opened := httptest.NewRecorder()
	handlers.Open(opened, httptest.NewRequest(http.MethodPost, "/open", nil))
	if opened.Code != http.StatusInternalServerError {
		t.Fatalf("open without observation port = %d %s", opened.Code, opened.Body.String())
	}
}

func TestMaintenanceCloseDoesNotReleaseNewerOpen(t *testing.T) {
	runtime := &fakeMaintenanceRuntime{active: true, snapshot: MaintenanceConsoleSnapshot{Generation: "new"}}
	h := NewMaintenanceHTTPHandlers(func(http.ResponseWriter) (MaintenanceHTTPScope, bool) {
		return MaintenanceHTTPScope{Runtime: runtime, Observe: func(context.Context, string, map[string]any) {}}, true
	})
	for _, body := range []string{`{"generation":null}`, `{"generation":""}`, `null`} {
		req := httptest.NewRequest(http.MethodPost, "/close", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		h.Close(res, req)
		if res.Code != 400 || !runtime.active {
			t.Fatalf("bad close %s: %d", body, res.Code)
		}
	}
	for _, generation := range []string{"old", "new"} {
		req := httptest.NewRequest(http.MethodPost, "/close", strings.NewReader(`{"generation":"`+generation+`"}`))
		req.Header.Set("Content-Type", "application/json")
		res := httptest.NewRecorder()
		h.Close(res, req)
		if res.Code != 200 || runtime.active != (generation == "old") {
			t.Fatalf("%s: %d %s", generation, res.Code, res.Body)
		}
	}
}
