package reference

import (
	"math"
	"reflect"
	"testing"
)

func TestReferenceRoundTripAndExactUIDBounds(t *testing.T) {
	ref := Ref{Folder: "INBOX", UIDValidity: 7, UID: 9}
	for _, input := range []any{ref.Map(), `{"folder":"INBOX","uidvalidity":7,"uid":9}`, map[string]any{"folder": " INBOX ", "uidvalidity": float64(7), "uid": float64(9)}} {
		parsed, err := Parse(input)
		if err != nil || !reflect.DeepEqual(parsed, ref) {
			t.Fatalf("reference round trip: %#v / %v", parsed, err)
		}
	}
	for _, value := range []any{uint32(4294967295), float64(4294967295), "4294967295", float64(1000000)} {
		if uint32Value(value) == 0 {
			t.Fatalf("valid exact UID rejected: %#v", value)
		}
	}
	for _, value := range []any{nil, -1, "invalid", float64(1.5), math.NaN(), math.Inf(1), float64(4294967296)} {
		if uint32Value(value) != 0 {
			t.Fatalf("invalid UID accepted: %#v", value)
		}
	}
}

func TestReferenceRejectsMissingOrInvalidIdentity(t *testing.T) {
	for _, value := range []any{nil, 1, `{broken`, `[]`, `{"folder":"","uid":9,"uidvalidity":7}`, map[string]any{"folder": "INBOX", "uid": 0, "uidvalidity": 7}, map[string]any{"folder": "INBOX", "uid": 9}} {
		if _, err := Parse(value); err == nil {
			t.Fatalf("invalid message identity accepted: %#v", value)
		}
	}
}
