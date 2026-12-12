package db

// IsUnreadableCiphertext distinguishes a rejected key/file from storage errors.
func IsUnreadableCiphertext(err error) bool {
	return (ciphertextClassifier{}).isUnreadable(err)
}

type unavailableCiphertextClassifier struct{}

// Without native support there is no evidence of a rejected credential.
func (unavailableCiphertextClassifier) isUnreadable(error) bool { return false }
