package postgresconnector

import (
	"context"
	"errors"
	"io"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/jackc/pgx/v5/pgproto3"
)

func TestConnectionCancellationInterruptsSilentTunnelStartup(t *testing.T) {
	client, peer := net.Pipe()
	defer client.Close()
	defer peer.Close()
	fixture := &cleanupWireFixture{client: noDeadlineExecutionConn{client}}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	result := make(chan connectors.TestResult, 1)
	go func() {
		value, _ := New().TestConnection(ctx, cleanupFixtureRuntime(fixture))
		result <- value
	}()
	if err := peer.SetReadDeadline(time.Now().Add(3 * time.Second)); err != nil {
		t.Fatal(err)
	}
	if _, err := pgproto3.NewBackend(peer, peer).ReceiveStartupMessage(); err != nil {
		t.Fatal(err)
	}
	cancel()
	select {
	case value := <-result:
		if value.Status == connectors.TestOK {
			t.Fatal("canceled startup reported success")
		}
	case <-time.After(2 * time.Second):
		t.Fatal("cancellation left a reader waiting for a startup reply")
	}
}

func TestQueryFailureBoundsSilentRollbackAndClosesSocket(t *testing.T) {
	for _, cancelMode := range []string{"cancel", "deadline"} {
		t.Run(cancelMode, func(t *testing.T) { assertSilentRollbackBounded(t, cancelMode) })
	}
}

func assertSilentRollbackBounded(t *testing.T, cancelMode string) {
	t.Helper()
	fixture := newCleanupWireFixture(t, "silent-rollback")
	if cancelMode == "cancel" {
		fixture.client = noDeadlineExecutionConn{fixture.client}
	}
	ctx, cancel := context.WithCancel(t.Context())
	if cancelMode == "deadline" {
		cancel()
		ctx, cancel = context.WithTimeout(t.Context(), time.Second)
	}
	defer cancel()
	result := make(chan error, 1)
	go func() {
		runtime := cleanupFixtureRuntime(fixture)
		action, err := New().PrepareAction(ctx, connectors.ActionRequest{Target: runtime.Target, Profile: runtime.Profile, ActionName: ActionGetSchemas})
		if err == nil {
			_, err = New().ExecuteAction(ctx, runtime, action)
		}
		result <- err
	}()
	select {
	case <-fixture.rollback:
	case err := <-result:
		t.Fatalf("action returned before rollback: %v", err)
	case <-time.After(2 * time.Second):
		t.Fatal("query failure did not reach rollback")
	}
	if cancelMode == "cancel" {
		cancel()
	} else {
		<-ctx.Done()
	}
	select {
	case err := <-result:
		if err == nil || !strings.Contains(err.Error(), "fixture metadata query failed") || errors.Is(err, context.Canceled) {
			t.Fatalf("bounded cleanup lost the definite original query error: %v", err)
		}
	case <-time.After(6 * time.Second):
		t.Fatal("silent rollback retained the action after its cleanup budget")
	}
	select {
	case <-fixture.done:
	case <-time.After(time.Second):
		t.Fatal("bounded rollback did not close the underlying socket and join its peer")
	}
}

func TestConnectionSuccessBoundsSilentClose(t *testing.T) {
	for _, tunnel := range []bool{false, true} {
		assertSilentClose(t, tunnel)
	}
}

func assertSilentClose(t *testing.T, tunnel bool) {
	t.Helper()
	fixture := newCleanupWireFixture(t, "silent-close")
	if tunnel {
		fixture.client = noDeadlineExecutionConn{fixture.client}
	}
	result := make(chan connectors.TestResult, 1)
	go func() {
		value, _ := New().TestConnection(t.Context(), cleanupFixtureRuntime(fixture))
		result <- value
	}()
	select {
	case value := <-result:
		if value.Status != connectors.TestOK {
			t.Fatalf("successful query result changed by close failure: %#v", value)
		}
	case <-time.After(6 * time.Second):
		t.Fatal("silent peer retained connection-test completion")
	}
	if _, err := fixture.client.Write(nil); !errors.Is(err, io.ErrClosedPipe) {
		t.Fatalf("connection socket remains open: %v", err)
	}
}

func cleanupFixtureRuntime(transport connectors.NetworkTransport) connectors.RuntimeContext {
	return connectors.RuntimeContext{
		Target:  connectors.TargetView{ID: 1, Ref: "postgres:1:2", ConnectorKind: Kind, Config: map[string]any{"host": "127.0.0.1", "port": 5432, "database": "fixture", "ssl_mode": "disable"}},
		Profile: connectors.CredentialProfileView{ID: 2, TargetID: 1, ConnectorKind: Kind, Kind: "username_password", Public: map[string]any{"username": "fixture"}},
		Secrets: fakeSecrets{"password": "fixture-only"}, Capabilities: fakePostgresCapabilities{transport: transport},
	}
}
