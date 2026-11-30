package apiadapter

import (
	"context"
	"errors"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailconnector "github.com/aipermission/aipermission/backend/internal/connectors/mail"
	mailoauth "github.com/aipermission/aipermission/backend/internal/connectors/mail/oauth"
)

func runCredentialOperation(ctx context.Context, runtime connectors.RuntimeContext, operation string, input map[string]any, origin string) (any, error) {
	if operation == "discover-folders" {
		if len(input) != 0 {
			return nil, errors.New("folder discovery accepts no input")
		}
		return mailconnector.DiscoverFolders(ctx, runtime)
	}
	return runOAuthOperation(ctx, runtime, operation, input, origin)
}

func runOAuthOperation(ctx context.Context, runtime connectors.RuntimeContext, operation string, input map[string]any, origin string) (any, error) {
	manager, binding, secret, err := mailconnector.OAuthRuntime(ctx, runtime)
	if err != nil {
		return nil, err
	}
	switch operation {
	case "oauth-status":
		if len(input) != 0 {
			return nil, mailoauth.ErrAttempt
		}
		return map[string]string{"status": manager.Status(ctx, binding)}, nil
	case "oauth-begin":
		if len(input) != 0 {
			return nil, mailoauth.ErrAttempt
		}
		return manager.Begin(ctx, binding, secret, origin+mailoauth.CallbackPath, runtime.Principal.RuntimeInstanceID)
	case "oauth-finish":
		state, stateOK := input["state"].(string)
		code, codeOK := input["code"].(string)
		if len(input) != 2 || !stateOK || !codeOK {
			return nil, mailoauth.ErrAttempt
		}
		connectors.RegisterSensitiveValue(runtime.Secrets, code)
		err := manager.Finish(ctx, binding, secret, state, code, runtime.Principal.RuntimeInstanceID, func(ctx context.Context, token string) error {
			return mailconnector.VerifyOAuthMailbox(ctx, runtime, token)
		})
		if err != nil {
			return nil, err
		}
		return map[string]string{"status": "connected"}, nil
	case "oauth-disconnect":
		if len(input) != 0 {
			return nil, mailoauth.ErrAttempt
		}
		if err := manager.Disconnect(ctx, binding); err != nil && !errors.Is(err, mailoauth.ErrReconnect) {
			return nil, err
		}
		return map[string]string{"status": "disconnected"}, nil
	default:
		return nil, errors.New("unsupported Mail OAuth operation")
	}
}
