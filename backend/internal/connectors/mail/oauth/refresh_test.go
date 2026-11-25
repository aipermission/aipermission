package mailoauth

import (
	"context"
	"errors"
	"net/http"
	"sync/atomic"
	"testing"
	"time"
)

func TestRefreshIsClaimedBeforeDispatchAndDisconnectWins(t *testing.T) {
	entered, release := make(chan struct{}), make(chan struct{})
	var calls atomic.Int32
	m, b := fixture(t, func(w http.ResponseWriter, r *http.Request) { calls.Add(1); close(entered); <-release; respondToken(w) })
	seed(t, m, b, time.Now().Add(-time.Hour))
	done := make(chan error, 1)
	go func() { _, err := m.AccessToken(t.Context(), b, ""); done <- err }()
	<-entered
	waiter := make(chan error, 1)
	go func() { _, err := m.AccessToken(t.Context(), b, ""); waiter <- err }()
	if err := m.Disconnect(t.Context(), b); err != nil {
		t.Fatal(err)
	}
	close(release)
	if err := <-done; !errors.Is(err, ErrReconnect) {
		t.Fatalf("disconnected refresh delivered token: %v", err)
	}
	if err := <-waiter; !errors.Is(err, ErrReconnect) {
		t.Fatalf("waiting call delivered disconnected token: %v", err)
	}
	if calls.Load() != 1 || m.Status(t.Context(), b) != "disconnected" {
		t.Fatal("disconnect lost or refresh duplicated")
	}
}

func TestConcurrentProtocolsWaitForOneRefresh(t *testing.T) {
	entered, release := make(chan struct{}), make(chan struct{})
	var calls atomic.Int32
	m, b := fixture(t, func(w http.ResponseWriter, _ *http.Request) { calls.Add(1); close(entered); <-release; respondToken(w) })
	seed(t, m, b, time.Now().Add(-time.Hour))
	done := make(chan error, 2)
	read := func() {
		token, err := m.AccessToken(t.Context(), b, "")
		if err == nil && token != "fixture-access-material" {
			err = errors.New("wrong token")
		}
		done <- err
	}
	go read()
	<-entered
	go read()
	close(release)
	for range 2 {
		if err := <-done; err != nil {
			t.Fatal(err)
		}
	}
	if calls.Load() != 1 {
		t.Fatal("concurrent protocols refreshed twice")
	}
}

func TestWaitingRefreshRespectsCallerCancellation(t *testing.T) {
	m, b := fixture(t, func(http.ResponseWriter, *http.Request) { t.Error("waiting call dispatched") })
	seed(t, m, b, time.Now().Add(-time.Hour))
	row, current, _ := m.read(t.Context(), b, false)
	current.Refreshing, current.RefreshExpiresAt = true, time.Now().Add(time.Minute)
	if _, err := m.store.ReplaceSecret(t.Context(), row, current); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Millisecond)
	defer cancel()
	if _, err := m.AccessToken(ctx, b, ""); !errors.Is(err, ErrBusy) {
		t.Fatalf("unbounded waiting: %v", err)
	}
}

func TestRefreshPersistsRotationAndCachesOnlyInEncryptedStore(t *testing.T) {
	var calls atomic.Int32
	m, b := fixture(t, func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if err := r.ParseForm(); err != nil {
			t.Error(err)
		}
		if r.Form.Get("refresh_token") != "old-refresh" {
			t.Error("wrong refresh token")
		}
		respondToken(w)
	})
	seed(t, m, b, time.Now().Add(-time.Hour))
	for range 2 {
		token, err := m.AccessToken(t.Context(), b, "")
		if err != nil || token != "fixture-access-material" {
			t.Fatalf("refresh failed: %v", err)
		}
	}
	_, stored, err := m.read(t.Context(), b, false)
	if err != nil || stored.Token.RefreshToken != "fixture-refresh-material" || calls.Load() != 1 {
		t.Fatal("rotation not durable or duplicate refresh")
	}
}

func TestCanceledRefreshFailsClosed(t *testing.T) {
	m, b := fixture(t, func(http.ResponseWriter, *http.Request) { t.Error("canceled refresh dispatched") })
	seed(t, m, b, time.Now().Add(-time.Hour))
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := m.AccessToken(ctx, b, ""); err == nil {
		t.Fatal("canceled access accepted")
	}
}
