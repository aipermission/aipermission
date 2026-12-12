package db

import (
	"errors"
	"testing"
)

func TestUnavailableCiphertextClassifierDoesNotRejectCredentials(t *testing.T) {
	classifier := unavailableCiphertextClassifier{}
	for _, err := range []error{nil, errors.New("file is not a database"), errors.New("disk unavailable")} {
		if classifier.isUnreadable(err) {
			t.Fatalf("unavailable native classifier rejected %v", err)
		}
	}
}
