package mailoauth

import (
	"context"
	"errors"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
)

type cancelBeforePersistence struct {
	resourcecontract.RotatingSecretStore
	cancel context.CancelFunc
}

type cancelAfterClaim struct {
	resourcecontract.RotatingSecretStore
	cancel context.CancelFunc
}

func (s cancelAfterClaim) ReplaceSecret(ctx context.Context, row resourcecontract.CredentialResource, secret any) (resourcecontract.CredentialResource, error) {
	updated, err := s.RotatingSecretStore.ReplaceSecret(ctx, row, secret)
	if err == nil && secret.(grant).Refreshing {
		s.cancel()
	}
	return updated, err
}

func TestCancellationAfterClaimRetainsUndispatchedRefreshCredential(t *testing.T) {
	m, b := fixture(t, func(http.ResponseWriter, *http.Request) { t.Error("canceled refresh reached provider") })
	seed(t, m, b, time.Now().Add(-time.Hour))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	m.store = cancelAfterClaim{m.store, cancel}
	if _, err := m.AccessToken(ctx, b, ""); !errors.Is(err, context.Canceled) {
		t.Fatalf("claim cancellation was ignored: %v", err)
	}
	_, stored, err := m.read(t.Context(), b, false)
	if err != nil || stored.Refreshing || stored.Token == nil || stored.Token.RefreshToken != "old-refresh" {
		t.Fatal("undispatched cancellation destroyed grant or retained claim")
	}
}

func (s cancelBeforePersistence) ReplaceSecret(ctx context.Context, row resourcecontract.CredentialResource, secret any) (resourcecontract.CredentialResource, error) {
	value := secret.(grant)
	if value.Token != nil && value.Token.AccessToken == "fixture-access-material" {
		s.cancel()
	}
	return s.RotatingSecretStore.ReplaceSecret(ctx, row, secret)
}

func TestSuccessfulRefreshPersistsBeforeHonoringCallerCancellation(t *testing.T) {
	var calls atomic.Int32
	m, b := fixture(t, func(w http.ResponseWriter, _ *http.Request) { calls.Add(1); respondToken(w) })
	seed(t, m, b, time.Now().Add(-time.Hour))
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	m.store = cancelBeforePersistence{m.store, cancel}
	if _, err := m.AccessToken(ctx, b, ""); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled caller received token: %v", err)
	}
	_, stored, err := m.read(t.Context(), b, false)
	if err != nil || stored.Refreshing || stored.Token.RefreshToken != "fixture-refresh-material" {
		t.Fatal("successful rotation lost on cancellation")
	}
	if token, err := m.AccessToken(t.Context(), b, ""); err != nil || token != "fixture-access-material" || calls.Load() != 1 {
		t.Fatal("persisted rotation was not reused")
	}
}

func TestExplicitTemporaryRejectionRetainsRefreshCredentialWithoutAutomaticRetry(t *testing.T) {
	var calls atomic.Int32
	m, b := fixture(t, func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"error":"temporarily_unavailable"}`))
	})
	seed(t, m, b, time.Now().Add(-time.Hour))
	if _, err := m.AccessToken(t.Context(), b, ""); !errors.Is(err, ErrRetry) {
		t.Fatalf("temporary error forced reconnect: %v", err)
	}
	_, stored, err := m.read(t.Context(), b, false)
	if err != nil || stored.Refreshing || stored.Token.RefreshToken != "old-refresh" || calls.Load() != 1 {
		t.Fatal("temporary error discarded credential or retried externally")
	}
}
