package mailoauth

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"golang.org/x/oauth2"
)

func TestAuthorizationUsesPKCEAndOneTimeRuntimeBoundState(t *testing.T) {
	var exchanges atomic.Int32
	var verifier string
	m, b := fixture(t, func(w http.ResponseWriter, r *http.Request) {
		exchanges.Add(1)
		if err := r.ParseForm(); err != nil {
			t.Error(err)
		}
		verifier = r.Form.Get("code_verifier")
		if r.Form.Get("code") != "fixture-code" || r.Form.Get("grant_type") != "authorization_code" {
			t.Error("wrong code exchange")
		}
		respondToken(w)
	})
	auth, err := m.Begin(t.Context(), b, "", "http://localhost:3212"+CallbackPath, "unlock-one")
	if err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(auth.URL)
	query := u.Query()
	state := query.Get("state")
	if query.Get("code_challenge_method") != "S256" || query.Get("login_hint") != b.Mailbox || strings.Contains(query.Get("scope"), "SMTP.Send") {
		t.Fatalf("unsafe authorization request: %s", auth.URL)
	}
	verify := func(_ context.Context, token string) error {
		if token != "fixture-access-material" {
			t.Fatal("wrong verified token")
		}
		return nil
	}
	if err := m.Finish(t.Context(), b, "", state, "fixture-code", "unlock-two", verify); !errors.Is(err, ErrAttempt) {
		t.Fatalf("old unlock accepted: %v", err)
	}
	if err := m.Finish(t.Context(), b, "", state+"x", "fixture-code", "unlock-one", verify); !errors.Is(err, ErrAttempt) {
		t.Fatalf("wrong state accepted: %v", err)
	}
	if err := m.Finish(t.Context(), b, "", state, "fixture-code", "unlock-one", verify); err != nil {
		t.Fatal(err)
	}
	if oauth2.S256ChallengeFromVerifier(verifier) != query.Get("code_challenge") {
		t.Fatal("PKCE mismatch")
	}
	if m.Status(t.Context(), b) != "connected" {
		t.Fatal("not connected")
	}
	if err := m.Finish(t.Context(), b, "", state, "fixture-code", "unlock-one", verify); !errors.Is(err, ErrAttempt) || exchanges.Load() != 1 {
		t.Fatalf("code replayed: %v", err)
	}
}

func TestAuthorizationRejectsExpiryDriftAndWrongMailbox(t *testing.T) {
	for _, scenario := range []string{"expired", "profile", "target", "client", "mailbox", "smtp", "wrong-account"} {
		t.Run(scenario, func(t *testing.T) {
			m, b := fixture(t, func(w http.ResponseWriter, _ *http.Request) { respondToken(w) })
			auth, err := m.Begin(t.Context(), b, "", "http://localhost:3212"+CallbackPath, "instance")
			if err != nil {
				t.Fatal(err)
			}
			u, _ := url.Parse(auth.URL)
			changed := b
			switch scenario {
			case "expired":
				m.now = func() time.Time { return time.Now().Add(6 * time.Minute) }
			case "profile":
				changed.ProfileRevision += "x"
			case "target":
				changed.TargetRevision += "x"
			case "client":
				changed.ClientID += "x"
			case "mailbox":
				changed.Mailbox = "other@example.test"
			case "smtp":
				changed.SMTP = true
			}
			verify := func(context.Context, string) error {
				if scenario == "wrong-account" {
					return errors.New("foreign mailbox")
				}
				t.Fatal("stale attempt reached verifier")
				return nil
			}
			if err := m.Finish(t.Context(), changed, "", u.Query().Get("state"), "code", "instance", verify); err == nil {
				t.Fatal("invalid attempt accepted")
			}
			if m.Status(t.Context(), b) == "connected" {
				t.Fatal("invalid grant stored")
			}
		})
	}
}

func TestProviderAndRedirectAllowlist(t *testing.T) {
	for _, value := range []string{"https://evil.test" + CallbackPath, "http://localhost.evil.test:3212" + CallbackPath, "http://localhost:3212/other", "http://localhost:3212" + CallbackPath + "?evil=1", "http://user@localhost:3212" + CallbackPath} {
		if _, err := RedirectURI(value); err == nil {
			t.Fatalf("unsafe redirect accepted: %s", value)
		}
	}
	if _, err := Lookup("custom"); err == nil {
		t.Fatal("arbitrary provider accepted")
	}
	if _, err := RedirectURI("http://127.0.0.1:3212" + CallbackPath); err != nil {
		t.Fatal(err)
	}
	if got := strings.Join(Scopes("microsoft", true), " "); !strings.Contains(got, "SMTP.Send") {
		t.Fatal("explicit SMTP scope missing")
	}
	if got := Scopes("google", false); len(got) != 1 || got[0] != "https://mail.google.com/" {
		t.Fatal("wrong Gmail scope")
	}
}
