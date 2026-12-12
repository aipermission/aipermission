package rabbitmqconnector

import (
	"bytes"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func TestPublishPreservesExactPropertyNumbers(t *testing.T) {
	const properties = `{"headers":{"ids":[9007199254740991,9007199254740993,9223372036854775807],"ratio":0.12345678901234567891}}`
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		data, err := io.ReadAll(r.Body)
		if err != nil || !bytes.Contains(data, []byte(properties)) {
			t.Errorf("request %s: %v", data, err)
		}
		_, _ = io.WriteString(w, `{"routed":true}`)
	}))
	defer server.Close()
	rt := testRuntimeForServer(t, server)
	input := map[string]any{"routing_key": "q", "payload": "test", "properties": properties}
	req := connectors.ActionRequest{Target: rt.Target, Profile: rt.Profile, ActionName: ActionPublish, Input: input}
	prepared, err := New().PrepareAction(t.Context(), req)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = New().ExecuteAction(t.Context(), rt, prepared); err != nil {
		t.Fatal(err)
	}
	for _, bad := range []string{"null", "{} {}", "[]", "{} trailing", `{"k":"\ud800"}`} {
		input["properties"] = bad
		if _, err := New().PrepareAction(t.Context(), req); err == nil {
			t.Fatalf("accepted %q", bad)
		}
	}
}
