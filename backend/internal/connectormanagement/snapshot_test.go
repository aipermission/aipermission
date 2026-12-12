//go:build cgo

package connectormanagement

import (
	"strconv"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/testkit/testdata/sqlbarrier"
)

func TestTargetInventoryAndDetailKeepProfileSnapshot(t *testing.T) {
	for _, mode := range []string{"inventory", "detail"} {
		t.Run(mode, func(t *testing.T) {
			fixture := newManagementHTTPFixture(t)
			if _, err := fixture.database.Exec("CREATE TRIGGER rename_profile AFTER UPDATE OF name ON connector_targets BEGIN UPDATE connector_credential_profiles SET label='changed' WHERE target_id=NEW.id; END"); err != nil {
				t.Fatal(err)
			}
			wait := sqlbarrier.QueueWrite(t, fixture.database, "connector_targets", "UPDATE connector_targets SET name='changed' WHERE id=?", fixture.target.ID)
			path := "/connector-targets/inventory"
			if mode == "detail" {
				path = "/connector-targets/" + strconv.FormatInt(fixture.target.ID, 10)
			}
			response := performManagementRequest(fixture.mux, path)
			wait()
			var item TargetResponse
			if mode == "inventory" {
				var page struct{ Items []TargetResponse }
				decodeManagementResponse(t, response, &page)
				if len(page.Items) != 1 {
					t.Fatalf("inventory %s", response.Body.String())
				}
				item = page.Items[0]
			} else {
				decodeManagementResponse(t, response, &item)
			}
			if item.Name != fixture.target.Name || len(item.Profiles) != 1 || item.Profiles[0].Label != fixture.profile.Label {
				t.Fatalf("mixed target snapshot: %s", response.Body.String())
			}
		})
	}
}
