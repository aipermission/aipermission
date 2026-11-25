package mailoauth

import (
	"context"
	"crypto/subtle"
	"errors"
	"strings"
	"time"

	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
	"golang.org/x/oauth2"
)

type Authorization struct {
	URL       string    `json:"authorization_url"`
	ExpiresAt time.Time `json:"expires_at"`
}

func (m *Manager) Begin(ctx context.Context, binding Binding, clientSecret, redirect, runtimeID string) (Authorization, error) {
	redirect, err := RedirectURI(redirect)
	if err != nil || runtimeID == "" {
		return Authorization{}, ErrAttempt
	}
	row, current, err := m.read(ctx, binding, true)
	if err != nil {
		return Authorization{}, err
	}
	state, verifier := oauth2.GenerateVerifier(), oauth2.GenerateVerifier()
	if current.Binding != binding {
		current = grant{Binding: binding}
	}
	current.Attempt = &Attempt{StateHash: digest(state), Verifier: verifier, RedirectURI: redirect, RuntimeID: runtimeID, ExpiresAt: m.now().Add(5 * time.Minute)}
	if _, err := m.store.ReplaceSecret(ctx, row, current); err != nil {
		return Authorization{}, ErrAttempt
	}
	config := m.config(binding, clientSecret, redirect)
	options := []oauth2.AuthCodeOption{oauth2.S256ChallengeOption(verifier), oauth2.AccessTypeOffline, oauth2.SetAuthURLParam("login_hint", binding.Mailbox), oauth2.SetAuthURLParam("prompt", "consent")}
	return Authorization{URL: config.AuthCodeURL(state, options...), ExpiresAt: current.Attempt.ExpiresAt}, nil
}

// Finish consumes state before exchanging a code. The mailbox verifier must
// authenticate this token against the bound provider endpoint before storage.
func (m *Manager) Finish(ctx context.Context, binding Binding, clientSecret, state, code, runtimeID string, verify func(context.Context, string) error) error {
	if len(state) < 32 || len(state) > 128 || code == "" || len(code) > 16384 || strings.ContainsAny(code, "\r\n") || verify == nil {
		return ErrAttempt
	}
	row, current, err := m.read(ctx, binding, false)
	if err != nil || current.Binding != binding || current.Attempt == nil {
		return ErrAttempt
	}
	attempt := *current.Attempt
	if runtimeID == "" || attempt.RuntimeID != runtimeID || !attempt.ExpiresAt.After(m.now()) || subtle.ConstantTimeCompare([]byte(attempt.StateHash), []byte(digest(state))) != 1 {
		return ErrAttempt
	}
	current.Attempt = nil
	claimed, err := m.store.ReplaceSecret(ctx, row, current)
	if err != nil {
		return ErrAttempt
	}
	config := m.config(binding, clientSecret, attempt.RedirectURI)
	bounded, cancel := m.context(ctx)
	defer cancel()
	token, err := config.Exchange(bounded, code, oauth2.VerifierOption(attempt.Verifier))
	if err != nil || !validToken(token, m.now()) || token.RefreshToken == "" {
		return ErrReconnect
	}
	if err := verify(bounded, token.AccessToken); err != nil {
		return errors.New("Microsoft/Google did not authenticate the configured mailbox; verify the selected account and IMAP settings")
	}
	current.Token, current.Refreshing = token, false
	if err := m.persistTokenCompletion(ctx, claimed, current); err != nil {
		return ErrAttempt
	}
	return ctx.Err()
}

func validToken(token *oauth2.Token, now time.Time) bool {
	return token != nil && token.AccessToken != "" && len(token.AccessToken) <= 32768 && len(token.RefreshToken) <= 32768 && strings.EqualFold(token.TokenType, "Bearer") && !token.Expiry.IsZero() && token.Expiry.After(now)
}

func (m *Manager) AccessToken(ctx context.Context, binding Binding, clientSecret string) (string, error) {
	bounded, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	for {
		row, current, err := m.read(bounded, binding, false)
		if err != nil || current.Binding != binding || current.Token == nil {
			return "", ErrReconnect
		}
		if !current.Refreshing {
			if validToken(current.Token, m.now().Add(30*time.Second)) {
				return current.Token.AccessToken, nil
			}
			token, err := m.refresh(bounded, binding, clientSecret, row, current)
			if !errors.Is(err, ErrBusy) {
				return token, err
			}
		} else if !current.RefreshExpiresAt.After(m.now()) {
			return "", ErrReconnect
		}
		timer := time.NewTimer(100 * time.Millisecond)
		select {
		case <-bounded.Done():
			timer.Stop()
			return "", ErrBusy
		case <-timer.C:
		}
	}
}

func (m *Manager) refresh(ctx context.Context, binding Binding, clientSecret string, row resourcecontract.CredentialResource, current grant) (string, error) {
	if current.Token.RefreshToken == "" {
		return "", ErrReconnect
	}
	current.Refreshing = true
	current.RefreshExpiresAt = m.now().Add(25 * time.Second)
	claimed, err := m.store.ReplaceSecret(ctx, row, current)
	if err != nil {
		return "", ErrBusy
	}
	if err := ctx.Err(); err != nil {
		if m.persistTokenCompletion(ctx, claimed, current) != nil {
			return "", ErrReconnect
		}
		return "", err
	}
	bounded, cancel := m.context(ctx)
	defer cancel()
	config := m.config(binding, clientSecret, "")
	token, refreshErr := config.TokenSource(bounded, &oauth2.Token{RefreshToken: current.Token.RefreshToken}).Token()
	var rejection *oauth2.RetrieveError
	if errors.As(refreshErr, &rejection) && (rejection.ErrorCode == "temporarily_unavailable" || rejection.ErrorCode == "server_error") {
		if err := m.persistTokenCompletion(ctx, claimed, current); err != nil {
			return "", ErrReconnect
		}
		return "", ErrRetry
	}
	if refreshErr != nil || !validToken(token, m.now()) {
		current.Token = nil
		_ = m.persistTokenCompletion(ctx, claimed, current)
		return "", ErrReconnect
	}
	current.Token = token
	if err := m.persistTokenCompletion(ctx, claimed, current); err != nil {
		return "", ErrReconnect
	}
	if err := ctx.Err(); err != nil {
		return "", err
	}
	return token.AccessToken, nil
}

func (m *Manager) persistTokenCompletion(ctx context.Context, row resourcecontract.CredentialResource, current grant) error {
	current.Refreshing, current.RefreshExpiresAt = false, time.Time{}
	completion, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	_, err := m.store.ReplaceSecret(completion, row, current)
	return err
}
