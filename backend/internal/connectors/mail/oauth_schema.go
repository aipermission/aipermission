package mailconnector

import (
	"fmt"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailoauth "github.com/aipermission/aipermission/backend/internal/connectors/mail/oauth"
	mailschema "github.com/aipermission/aipermission/backend/internal/connectors/mail/schema"
)

func (Connector) CredentialSchemas() []connectors.CredentialSchema {
	return mailschema.Credentials()
}

func (Connector) ValidateCredentialProfileInput(kind string, public, submitted map[string]any, previous *connectors.CredentialProfileView) error {
	return mailschema.ValidateInput(kind, public, submitted, previous)
}

func validateOAuthProfile(profile profileConfig) error {
	if _, err := mailoauth.Lookup(profile.AuthProvider); err != nil {
		return err
	}
	if !mailoauth.ValidClientID(profile.OAuthClientID) {
		return fmt.Errorf("a valid OAuth application client ID is required")
	}
	return nil
}

func validateOAuthTarget(target targetConfig, profile profileConfig) error {
	if profile.AuthProvider == "password" {
		return nil
	}
	provider, err := mailoauth.Lookup(profile.AuthProvider)
	if err != nil {
		return err
	}
	if target.ConnectionMode != "direct" || target.IMAPHost != provider.IMAPHost || target.IMAPPort != 993 || target.IMAPTLSMode != "implicit_tls" || target.SMTPHost != provider.SMTPHost || target.SMTPPort != provider.SMTPPort || target.SMTPTLSMode != provider.SMTPTLS {
		return fmt.Errorf("OAuth requires the selected provider's fixed TLS endpoints and Direct connection mode")
	}
	return nil
}
