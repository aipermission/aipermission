package mailschema

import (
	"slices"
	"testing"
)

func TestSMTPModesMatchProfileAuthentication(t *testing.T) {
	want := map[string][]string{"password": {"disabled", "reuse_imap", "separate"}, "oauth2": {"disabled", "reuse_imap"}}
	for _, profile := range Credentials() {
		for _, field := range profile.Schema.Fields {
			if field.Name != "smtp_auth_mode" {
				continue
			}
			var modes []string
			for _, option := range field.Options {
				modes = append(modes, option.Value)
			}
			if !slices.Equal(modes, want[profile.Kind]) {
				t.Fatalf("%s: %v", profile.Kind, modes)
			}
			delete(want, profile.Kind)
		}
	}
	if len(want) != 0 {
		t.Fatalf("missing SMTP modes: %v", want)
	}
}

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
