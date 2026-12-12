package searchcursor

import (
	"strings"
	"testing"
)

func TestPositionRoundTripAndScope(t *testing.T) {
	want := Position{Prefix: "daily/", Search: "log", PageToken: "next", Offset: 4, Consumed: "digest"}
	value, err := Encode(want)
	if err != nil {
		t.Fatal(err)
	}
	got, err := Decode(value, want.Prefix, want.Search, want.Offset)
	if err != nil || got != want {
		t.Fatalf("got %+v, %v", got, err)
	}
	for _, tc := range []struct {
		prefix, search string
		limit          int
	}{{"", "log", 4}, {"daily/", "other", 4}, {"daily/", "log", 3}} {
		if _, err := Decode(value, tc.prefix, tc.search, tc.limit); err == nil {
			t.Errorf("accepted %+v", tc)
		}
	}
	for _, bad := range []string{"bad", cursorPrefix + "!", cursorPrefix + "eA", strings.Repeat("x", maxS3SearchCursorBytes+1)} {
		if _, err := Decode(bad, "", "", 10); err == nil {
			t.Error("accepted malformed cursor")
		}
	}
	if _, err := Encode(Position{Search: strings.Repeat("x", maxS3SearchCursorBytes)}); err == nil {
		t.Error("encoded oversized cursor")
	}
	if got, err := Decode("", "a", "b", 10); err != nil || got != (Position{Prefix: "a", Search: "b"}) {
		t.Fatal(got, err)
	}
}
