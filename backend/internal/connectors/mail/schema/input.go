package mailschema

import (
	"errors"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

// Changing an OAuth application must not silently reuse another application's
// client secret through the generic credential-field merge.
func ValidateInput(kind string, public, submitted map[string]any, previous *connectors.CredentialProfileView) error {
	if kind != "oauth2" || previous == nil || previous.Kind != "oauth2" {
		return nil
	}
	if previous.Public["auth_provider"] == public["auth_provider"] && previous.Public["oauth_client_id"] == public["oauth_client_id"] {
		return nil
	}
	if _, supplied := submitted["oauth_client_secret"]; !supplied {
		return errors.New("clear or replace the application client secret when changing OAuth provider or client ID")
	}
	return nil
}
