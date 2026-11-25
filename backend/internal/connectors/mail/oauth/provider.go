// Package mailoauth owns the Mail connector's provider-bound authorization.
package mailoauth

import (
	"errors"
	"net/url"
	"strings"

	"golang.org/x/oauth2"
)

const (
	CapabilityName = "mail_oauth"
	ResourceKind   = "oauth_grant"
	CallbackPath   = "/mail/oauth/callback"
)

var (
	ErrReconnect = errors.New("Mail OAuth connection is unavailable; reconnect this mailbox")
	ErrAttempt   = errors.New("Mail OAuth sign-in expired or changed; start sign-in again")
	ErrBusy      = errors.New("Mail OAuth token refresh is in progress; retry shortly")
	ErrRetry     = errors.New("Mail OAuth provider is temporarily unavailable; retry later")
)

type Provider struct {
	ID, Label          string
	IMAPHost, SMTPHost string
	SMTPPort           int
	SMTPTLS            string
	Endpoint           oauth2.Endpoint
}

func Lookup(id string) (Provider, error) {
	switch id {
	case "google":
		return Provider{ID: id, Label: "Google", IMAPHost: "imap.gmail.com", SMTPHost: "smtp.gmail.com", SMTPPort: 465, SMTPTLS: "implicit_tls", Endpoint: oauth2.Endpoint{
			AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token", AuthStyle: oauth2.AuthStyleInParams,
		}}, nil
	case "microsoft":
		return Provider{ID: id, Label: "Microsoft", IMAPHost: "outlook.office365.com", SMTPHost: "smtp-mail.outlook.com", SMTPPort: 587, SMTPTLS: "starttls", Endpoint: oauth2.Endpoint{
			AuthURL: "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize", TokenURL: "https://login.microsoftonline.com/consumers/oauth2/v2.0/token", AuthStyle: oauth2.AuthStyleInParams,
		}}, nil
	default:
		return Provider{}, errors.New("unsupported Mail OAuth provider")
	}
}

func Scopes(provider string, smtp bool) []string {
	if provider == "google" {
		return []string{"https://mail.google.com/"}
	}
	result := []string{"offline_access", "https://outlook.office.com/IMAP.AccessAsUser.All"}
	if smtp {
		result = append(result, "https://outlook.office.com/SMTP.Send")
	}
	return result
}

// RedirectURI accepts only this app's local callback, never an operator-supplied
// remote redirect, credentials, fragments or arbitrary callback paths.
func RedirectURI(value string) (string, error) {
	u, err := url.Parse(value)
	if err != nil || u.Scheme != "http" || u.User != nil || u.RawQuery != "" || u.Fragment != "" || u.Path != CallbackPath || u.RawPath != "" {
		return "", ErrAttempt
	}
	if u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1" && u.Hostname() != "::1" {
		return "", ErrAttempt
	}
	if u.Port() == "" {
		return "", ErrAttempt
	}
	return u.String(), nil
}

func ValidClientID(value string) bool {
	if len(value) < 8 || len(value) > 256 || strings.TrimSpace(value) != value {
		return false
	}
	for _, ch := range value {
		if ch < 33 || ch > 126 || strings.ContainsRune("&?#/\\\"'<>:", ch) {
			return false
		}
	}
	return true
}
