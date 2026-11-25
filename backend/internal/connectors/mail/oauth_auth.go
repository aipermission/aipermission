package mailconnector

import (
	"context"
	"errors"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailoauth "github.com/aipermission/aipermission/backend/internal/connectors/mail/oauth"
	"github.com/emersion/go-imap/client"
	"github.com/emersion/go-sasl"
)

func OAuthRuntime(ctx context.Context, runtime connectors.RuntimeContext) (*mailoauth.Manager, mailoauth.Binding, string, error) {
	target, err := targetConfigFrom(runtime.Target)
	if err != nil {
		return nil, mailoauth.Binding{}, "", err
	}
	profile, err := profileConfigFrom(runtime.Profile)
	if err != nil {
		return nil, mailoauth.Binding{}, "", err
	}
	if runtime.Profile.Kind != "oauth2" {
		return nil, mailoauth.Binding{}, "", mailoauth.ErrReconnect
	}
	if err := validateOAuthTarget(target, profile); err != nil {
		return nil, mailoauth.Binding{}, "", err
	}
	manager, ok := runtime.Capability(mailoauth.CapabilityName).(*mailoauth.Manager)
	if !ok || manager == nil {
		return nil, mailoauth.Binding{}, "", mailoauth.ErrReconnect
	}
	mailbox, err := parseMailboxAddress(profile.MailboxAddress)
	if err != nil {
		return nil, mailoauth.Binding{}, "", err
	}
	binding := mailoauth.Binding{TargetID: runtime.Target.ID, ProfileID: runtime.Profile.ID, TargetRevision: runtime.Target.UpdatedAt, ProfileRevision: runtime.Profile.UpdatedAt, SecretRevision: runtime.Profile.SecretRevision, Provider: profile.AuthProvider, ClientID: profile.OAuthClientID, Mailbox: mailbox.Address, SMTP: profile.SMTPAuthMode != "disabled"}
	secret := ""
	if profile.AuthProvider == "google" && runtime.Secrets != nil {
		secret, err = runtime.Secrets.GetSecret(ctx, "oauth_client_secret")
		if err != nil && !errors.Is(err, connectors.ErrSecretNotFound) {
			return nil, mailoauth.Binding{}, "", connectors.ErrSecretProvider
		}
	}
	return manager, binding, secret, nil
}

func loadOAuthSecrets(ctx context.Context, runtime connectors.RuntimeContext) (protocolSecrets, error) {
	manager, binding, secret, err := OAuthRuntime(ctx, runtime)
	if err != nil {
		return protocolSecrets{}, err
	}
	token, err := manager.AccessToken(ctx, binding, secret)
	if err != nil {
		return protocolSecrets{}, err
	}
	connectors.RegisterSensitiveValue(runtime.Secrets, token)
	return protocolSecrets{OAuthToken: token, IMAPUsername: binding.Mailbox, SMTPUsername: binding.Mailbox}, nil
}

func oauthProtocolAuth(username, token string, accessor connectors.SecretAccessor) sasl.Client {
	return mailoauth.NewSASL(username, token, func(values ...string) { connectors.RegisterSensitiveValue(accessor, values...) })
}

func authenticateIMAP(connection *client.Client, secrets protocolSecrets, accessor connectors.SecretAccessor) error {
	if secrets.OAuthToken != "" {
		return connection.Authenticate(oauthProtocolAuth(secrets.IMAPUsername, secrets.OAuthToken, accessor))
	}
	return connection.Login(secrets.IMAPUsername, secrets.IMAPPassword)
}

func smtpProtocolAuth(capabilities smtpAuthCapabilities, secrets protocolSecrets, accessor connectors.SecretAccessor) (sasl.Client, error) {
	if secrets.OAuthToken != "" {
		if !capabilities.SupportsAuth("XOAUTH2") {
			return nil, errors.New("SMTP server does not advertise XOAUTH2; password fallback is not allowed")
		}
		return oauthProtocolAuth(secrets.SMTPUsername, secrets.OAuthToken, accessor), nil
	}
	return smtpPasswordAuth(capabilities, secrets.SMTPUsername, secrets.SMTPPassword, accessor)
}
