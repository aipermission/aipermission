package connectors

import (
	"encoding/json"
	"math"
	"testing"
)

func TestTargetPortPreservesExactValuesAndMissingFallback(t *testing.T) {
	for _, config := range []map[string]any{nil, {}} {
		if got, err := TargetPort(config, 5432); err != nil || got != 5432 {
			t.Fatalf("missing port = %d, %v; want fallback 5432", got, err)
		}
	}
	for _, value := range []any{1, int64(1), uint64(1), "1", json.Number("1"), float64(1)} {
		if got, err := TargetPort(map[string]any{"port": value}, 5432); err != nil || got != 1 {
			t.Errorf("TargetPort(%#v) = %d, %v; want 1", value, got, err)
		}
	}
	for _, value := range []any{65535, int64(65535), uint64(65535), "65535", json.Number("65535"), float64(65535)} {
		if got, err := TargetPort(map[string]any{"port": value}, 5432); err != nil || got != 65535 {
			t.Errorf("TargetPort(%#v) = %d, %v; want 65535", value, got, err)
		}
	}
}

func TestTargetPortRejectsInvalidValuesWithoutFallbackOrClamping(t *testing.T) {
	for _, value := range []any{
		nil, true, "", "invalid", 0, -1, 65536, "65536", 1.5, json.Number("1.5"),
		int64(math.MaxInt64), int64(math.MinInt64), uint64(math.MaxUint64),
		int64(4294967297), json.Number("4294967297"),
		json.Number("9223372036854775807"), "18446744073709551615", math.Inf(1), math.NaN(),
	} {
		if got, err := TargetPort(map[string]any{"port": value}, 5432); err == nil || got != 0 {
			t.Errorf("TargetPort(%#v) = %d, %v; want rejection without fallback", value, got, err)
		}
	}
}
