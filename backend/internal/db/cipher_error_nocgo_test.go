//go:build !cgo

package db

import (
	"errors"
	"testing"
)

func TestCiphertextClassificationWithoutNativeSupport(t *testing.T) {
	for _, err := range []error{nil, errors.New("file is not a database"), errors.New("driver unavailable")} {
		if IsUnreadableCiphertext(err) {
			t.Fatalf("unavailable native support rejected %v", err)
		}
	}
}
