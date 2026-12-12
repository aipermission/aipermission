//go:build cgo

package db

import (
	"errors"

	sqlite3 "github.com/SE-I-T-Digital/go-sqlcipher"
)

type ciphertextClassifier struct{}

func (ciphertextClassifier) isUnreadable(err error) bool {
	var native sqlite3.Error
	return errors.As(err, &native) && native.Code == sqlite3.ErrNotADB
}
