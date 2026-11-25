package mailconnector

import (
	"context"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

// VerifyOAuthMailbox authenticates an issued token against the saved mailbox;
// a provider login hint alone is not proof of mailbox ownership.
func VerifyOAuthMailbox(ctx context.Context, runtime connectors.RuntimeContext, token string) error {
	target, err := targetConfigFrom(runtime.Target)
	if err != nil {
		return err
	}
	profile, err := profileConfigFrom(runtime.Profile)
	if err != nil {
		return err
	}
	_, binding, _, err := OAuthRuntime(ctx, runtime)
	if err != nil {
		return err
	}
	connectors.RegisterSensitiveValue(runtime.Secrets, token)
	connection, err := openIMAP(ctx, runtime, target, profile, protocolSecrets{OAuthToken: token, IMAPUsername: binding.Mailbox})
	if err == nil {
		closeIMAP(connection)
	}
	return err
}
