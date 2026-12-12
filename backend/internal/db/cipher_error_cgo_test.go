//go:build cgo

package db

import (
	"errors"
	"fmt"
	"testing"

	sqlite3 "github.com/SE-I-T-Digital/go-sqlcipher"
)

func TestNativeCiphertextClassifierPreservesErrorIdentity(t *testing.T) {
	for _, scenario := range []struct {
		err  error
		want bool
	}{
		{nil, false},
		{sqlite3.Error{Code: sqlite3.ErrNotADB}, true},
		{fmt.Errorf("wrapped: %w", sqlite3.Error{Code: sqlite3.ErrNotADB}), true},
		{sqlite3.Error{Code: sqlite3.ErrBusy}, false},
		{errors.New("file is not a database"), false},
	} {
		if got := IsUnreadableCiphertext(scenario.err); got != scenario.want {
			t.Fatalf("classification of %v: got %t, want %t", scenario.err, got, scenario.want)
		}
	}
}
