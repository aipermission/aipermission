package mailschema

import (
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func TestOAuthApplicationChangesRequireExplicitSecretDisposition(t *testing.T) {
	previous := &connectors.CredentialProfileView{Kind: "oauth2", Public: map[string]any{"auth_provider": "google", "oauth_client_id": "previous-client"}}
	for _, test := range []struct {
		kind              string
		previous          *connectors.CredentialProfileView
		public, submitted map[string]any
		wantError         bool
	}{
		{"password", previous, nil, nil, false},
		{"oauth2", nil, nil, nil, false},
		{"oauth2", &connectors.CredentialProfileView{Kind: "password"}, nil, nil, false},
		{"oauth2", previous, previous.Public, nil, false},
		{"oauth2", previous, map[string]any{"auth_provider": "microsoft", "oauth_client_id": "new-client"}, nil, true},
		{"oauth2", previous, map[string]any{"auth_provider": "google", "oauth_client_id": "new-client"}, map[string]any{"oauth_client_secret": nil}, false},
	} {
		if err := ValidateInput(test.kind, test.public, test.submitted, test.previous); (err != nil) != test.wantError {
			t.Fatalf("kind=%s public=%v: %v", test.kind, test.public, err)
		}
	}
}
