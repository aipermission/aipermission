package redisconnector

import (
	"testing"
	"unicode/utf8"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func TestStringPreviewDisallowsLossyReplacement(t *testing.T) {
	for _, tc := range []struct {
		raw      string
		limit    int
		readOnly bool
	}{{"a\xffb", 32, true}, {"a\ufffdb", 32, false}, {"a\u20ac", 3, true}, {"a\u20ac", 4, false}, {"normal", 6, false}} {
		rt := testRuntimeWithScript(t, func(t *testing.T, cmd []string) string {
			switch cmd[0] {
			case "TYPE":
				return "+string\r\n"
			case "PTTL":
				return ":-1\r\n"
			case "GETRANGE":
				return respBulk(tc.raw)
			default:
				t.Errorf("unexpected command %q", cmd)
				return "-ERR unexpected\r\n"
			}
		})
		res, err := New().ExecuteAction(t.Context(), rt, connectors.PreparedAction{ActionName: ActionGetKey, Payload: map[string]any{"key": "k", "max_bytes": tc.limit}})
		if err != nil {
			t.Fatal(err)
		}
		out := res.Output.(map[string]any)
		value, ok := out["value"].(string)
		if !ok || out["truncated"] != tc.readOnly || !utf8.ValidString(value) || !tc.readOnly && value != tc.raw {
			t.Fatalf("%q (limit %d): %#v", tc.raw, tc.limit, out)
		}
	}
}
