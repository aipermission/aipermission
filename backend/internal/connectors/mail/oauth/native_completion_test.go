package mailoauth

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectorresources"
	"github.com/aipermission/aipermission/backend/internal/db"
	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
	"github.com/aipermission/aipermission/backend/internal/vault"
)

func nativeGrantStore(t *testing.T) resourcecontract.RotatingSecretStore {
	t.Helper()
	database, err := db.OpenEncrypted(filepath.Join(t.TempDir(), "private", "oauth.aipdb"), "NativeOAuthPassword123")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = database.Close() })
	secretVault, err := vault.New("NativeOAuthPassword123")
	if err != nil {
		t.Fatal(err)
	}
	return connectorresources.NewStore(database, secretVault, "native-oauth-fixture").Scope("mail", ResourceKind).(resourcecontract.RotatingSecretStore)
}

func TestNativeVerifiedCallbackPersistsAfterCallerCancellation(t *testing.T) {
	m, b := fixture(t, func(w http.ResponseWriter, _ *http.Request) { respondToken(w) })
	m.store = nativeGrantStore(t)
	auth, err := m.Begin(t.Context(), b, "", "http://localhost:3212"+CallbackPath, "unlock-one")
	if err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(auth.URL)
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	err = m.Finish(ctx, b, "", u.Query().Get("state"), "fixture-code", "unlock-one", func(context.Context, string) error { cancel(); return nil })
	if !errors.Is(err, context.Canceled) {
		t.Fatalf("callback cancellation ignored: %v", err)
	}
	_, stored, err := m.read(t.Context(), b, false)
	if err != nil || stored.Attempt != nil || stored.Token == nil || stored.Token.RefreshToken != "fixture-refresh-material" || m.Status(t.Context(), b) != "connected" {
		t.Fatal("verified native grant was lost")
	}
}

func TestNativeRefreshRotationSurvivesCanceledCaller(t *testing.T) {
	m, b := fixture(t, func(w http.ResponseWriter, _ *http.Request) { respondToken(w) })
	m.store = nativeGrantStore(t)
	seed(t, m, b, time.Now().Add(-time.Hour))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	m.store = cancelBeforePersistence{m.store, cancel}
	if _, err := m.AccessToken(ctx, b, ""); !errors.Is(err, context.Canceled) {
		t.Fatalf("refresh cancellation ignored: %v", err)
	}
	_, stored, err := m.read(t.Context(), b, false)
	if err != nil || stored.Refreshing || stored.Token == nil || stored.Token.RefreshToken != "fixture-refresh-material" {
		t.Fatal("native rotated grant was lost")
	}
}

func TestDispatchedAmbiguousRefreshDoesNotReplay(t *testing.T) {
	var calls atomic.Int32
	m, b := fixture(t, func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		connection, _, err := w.(http.Hijacker).Hijack()
		if err != nil {
			t.Error(err)
			return
		}
		_ = connection.Close()
	})
	m.store = nativeGrantStore(t)
	seed(t, m, b, time.Now().Add(-time.Hour))
	for range 2 {
		if _, err := m.AccessToken(t.Context(), b, ""); !errors.Is(err, ErrReconnect) {
			t.Fatalf("ambiguous refresh accepted: %v", err)
		}
	}
	if calls.Load() != 1 {
		t.Fatal("ambiguous rotating credential was replayed")
	}
}
