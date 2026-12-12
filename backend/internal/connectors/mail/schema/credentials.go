// Package mailschema owns the shared Mail profile field declarations.
package mailschema

import (
	"slices"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func Credentials() []connectors.CredentialSchema {
	password := passwordFields()
	oauth := []connectors.Field{
		{Name: "auth_provider", Label: "OAuth provider", Type: connectors.FieldSelect, Required: true, Options: []connectors.FieldOption{{Value: "google", Label: "Google"}, {Value: "microsoft", Label: "Microsoft (personal accounts)"}}},
		{Name: "oauth_client_id", Label: "OAuth application client ID", Type: connectors.FieldString, Required: true},
		{Name: "oauth_client_secret", Label: "Google desktop application client secret", Type: connectors.FieldSecret, Secret: true},
	}
	for _, field := range password {
		if field.Name == "smtp_auth_mode" {
			field.Options = slices.DeleteFunc(slices.Clone(field.Options), func(option connectors.FieldOption) bool { return option.Value == "separate" })
		}
		if !field.Secret {
			oauth = append(oauth, field)
		}
	}
	return []connectors.CredentialSchema{
		{Kind: "password", Label: "Mailbox password", Description: "Mailbox identity and app-password credentials stored in the encrypted local vault.", Schema: connectors.Schema{Fields: password}},
		{Kind: "oauth2", Label: "Microsoft / Google OAuth", Description: "Browser authorization; renewable tokens stay encrypted in connector-owned local storage.", Schema: connectors.Schema{Fields: oauth}},
	}
}

func passwordFields() []connectors.Field {
	return []connectors.Field{
		{Name: "mailbox_address", Label: "Mailbox address", Type: connectors.FieldString, Required: true},
		{Name: "display_name", Label: "Display name", Type: connectors.FieldString},
		{Name: "reply_to", Label: "Reply-to", Type: connectors.FieldString},
		{Name: "imap_enabled", Label: "Enable IMAP", Type: connectors.FieldBoolean, Default: true},
		{Name: "imap_username", Label: "IMAP username", Type: connectors.FieldSecret, Secret: true},
		{Name: "imap_password", Label: "IMAP password or app password", Type: connectors.FieldSecret, Secret: true},
		{Name: "smtp_auth_mode", Label: "SMTP authentication", Type: connectors.FieldSelect, Required: true, Default: "disabled", Options: []connectors.FieldOption{{Value: "disabled", Label: "Disabled"}, {Value: "reuse_imap", Label: "Reuse IMAP credentials"}, {Value: "separate", Label: "Separate credentials"}}},
		{Name: "smtp_username", Label: "SMTP username", Type: connectors.FieldSecret, Secret: true},
		{Name: "smtp_password", Label: "SMTP password or app password", Type: connectors.FieldSecret, Secret: true},
		{Name: "allowed_read_folders", Label: "Readable folders", Type: connectors.FieldJSON, Default: []any{"INBOX"}, Description: "JSON array of folders visible to read actions."},
		{Name: "allowed_mutation_source_folders", Label: "Writable source folders", Type: connectors.FieldJSON, Default: []any{"INBOX"}, Description: "JSON array of folders from which message state may change."},
		{Name: "allowed_mutation_destination_folders", Label: "Move destinations", Type: connectors.FieldJSON, Default: []any{}, Description: "JSON array of existing folders to which messages may move."},
		{Name: "sent_folder", Label: "Sent folder", Type: connectors.FieldString},
		{Name: "archive_folder", Label: "Archive folder", Type: connectors.FieldString},
		{Name: "trash_folder", Label: "Trash folder", Type: connectors.FieldString},
	}
}
