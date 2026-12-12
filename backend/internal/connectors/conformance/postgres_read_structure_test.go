package conformance_test

import (
	"context"
	"crypto/rand"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/actionresult"
	postgresconnector "github.com/aipermission/aipermission/backend/internal/connectors/postgres"
	"github.com/jackc/pgx/v5"
)

func TestPostgresReadonlyStructureRealService(t *testing.T) {
	requireConformance(t)
	connector := postgresconnector.New()
	runtime := postgresConformanceRuntime(t)
	conn := connectPostgresPolicyFixture(t)
	defer conn.Close(context.Background())
	table := pgx.Identifier{"public", "ap_json_" + rand.Text()}.Sanitize()
	if _, err := conn.Exec(t.Context(), "CREATE TABLE "+table+"(id int, payload jsonb)"); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if _, err := conn.Exec(t.Context(), "DROP TABLE "+table); err != nil {
			t.Error(err)
		}
	}()
	if _, err := conn.Exec(t.Context(), "INSERT INTO "+table+" SELECT i, ('[' || repeat('0,',18999) || '0]')::jsonb FROM generate_series(1,6) AS i"); err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(t.Context(), "INSERT INTO "+table+" VALUES (7,$1)", strings.Repeat("[", 32)+"1"+strings.Repeat("]", 32)); err != nil {
		t.Fatal(err)
	}
	dense := "SELECT payload FROM " + table + " ORDER BY id LIMIT "
	for _, tc := range []struct {
		sql       string
		count     int
		truncated bool
	}{
		{dense + "5", 5, false},
		{dense + "6", 5, true},
		{"SELECT payload FROM " + table + " WHERE id=7", 0, true},
	} {
		result := executeAction(t, connector, runtime, postgresconnector.ActionQueryReadonly, map[string]any{"sql": tc.sql, "max_rows": 10})
		if _, err := actionresult.Canonicalize(result.Output, actionresult.DefaultLimits()); err != nil {
			t.Fatal(err)
		}
		if result.Metadata["truncated"] != tc.truncated || result.Metadata["row_count"] != tc.count {
			t.Fatalf("unexpected read metadata: %v", result.Metadata)
		}
	}
}
