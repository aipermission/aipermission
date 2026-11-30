package conformance_test

import (
	"reflect"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailconnector "github.com/aipermission/aipermission/backend/internal/connectors/mail"
)

func assertMailFolderDiscovery(t *testing.T, runtime connectors.RuntimeContext) {
	t.Helper()
	public := make(map[string]any, len(runtime.Profile.Public))
	for key, value := range runtime.Profile.Public {
		public[key] = value
	}
	public["allowed_read_folders"] = []string{"INBOX"}
	runtime.Profile.Public = public
	output, err := mailconnector.DiscoverFolders(t.Context(), runtime)
	if err != nil {
		t.Fatal(err)
	}
	foundTrash := false
	for _, folder := range output["folders"].([]map[string]any) {
		foundTrash = foundTrash || folder["name"] == "Trash" && folder["selectable"] == true && folder["role"] == "trash"
		assertMailEnvelopeOnly(t, folder)
	}
	if !foundTrash || output["trust"] != "untrusted_external_content" || !reflect.DeepEqual(public["allowed_read_folders"], []string{"INBOX"}) {
		t.Fatalf("local folder discovery lost metadata or changed policy: %#v", output)
	}
	filtered := assertUntrustedMailOutput(t, executeAction(t, mailconnector.New(), runtime, mailconnector.ActionListFolders, nil))
	if filtered["count"] != 1 || filtered["folders"].([]map[string]any)[0]["name"] != "INBOX" {
		t.Fatal("local discovery widened the MCP list_folders grant")
	}
}
