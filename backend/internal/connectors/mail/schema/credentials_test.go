package mailschema

import "testing"

func TestCredentialVariantsSharePolicyButNeverMailboxPasswords(t *testing.T) {
	schemas := Credentials()
	if len(schemas) != 2 || schemas[0].Kind != "password" || schemas[1].Kind != "oauth2" {
		t.Fatal("missing credential variants")
	}
	for _, schema := range schemas {
		seen := map[string]bool{}
		for _, field := range schema.Schema.Fields {
			if seen[field.Name] {
				t.Fatal("duplicated profile field")
			}
			seen[field.Name] = true
			if schema.Kind == "oauth2" && field.Secret && field.Name != "oauth_client_secret" {
				t.Fatal("OAuth accepts mailbox login secrets")
			}
		}
		if !seen["mailbox_address"] || !seen["allowed_read_folders"] || !seen["allowed_mutation_destination_folders"] {
			t.Fatal("profile policy missing")
		}
	}
}
