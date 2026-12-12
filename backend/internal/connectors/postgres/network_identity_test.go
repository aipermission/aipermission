package postgresconnector

import (
	"context"
	"errors"
	"net"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

type nameTransport struct {
	*cleanupWireFixture
	calls []connectors.NetworkDialRequest
	err   error
}

func (tr *nameTransport) DialConnectorTCP(_ context.Context, req connectors.NetworkDialRequest) (net.Conn, error) {
	tr.calls = append(tr.calls, req)
	return nil, tr.err
}

func TestConnectionDelegatesResolutionToTransport(t *testing.T) {
	for _, mode := range []string{"direct", "over_ssh"} {
		tr := &nameTransport{err: errors.New("fixture dial")}
		rt := cleanupFixtureRuntime(tr)
		rt.Target.Config["connection_mode"] = mode
		rt.Target.Config["host"] = "db.remote.invalid"
		rt.Target.Config["ssl_mode"] = "verify-full"
		if mode == "over_ssh" {
			rt.Target.Config["transport_target_ref"] = "ssh:3:4"
		}
		_, err := connect(t.Context(), rt)
		if !errors.Is(err, tr.err) || len(tr.calls) != 1 || tr.calls[0].Host != "db.remote.invalid" || tr.calls[0].Mode != mode {
			t.Fatalf("%s: calls=%+v err=%v", mode, tr.calls, err)
		}
	}
}

func TestInvalidStoredPortStopsBothPostgresClients(t *testing.T) {
	tr := &nameTransport{err: errors.New("unexpected dial")}
	rt := cleanupFixtureRuntime(tr)
	rt.Target.Config["port"] = 65536
	if _, err := connect(t.Context(), rt); !errors.Is(err, ErrInvalidConfig) || len(tr.calls) != 0 {
		t.Fatalf("native: calls=%v err=%v", tr.calls, err)
	}
	if _, err := postgresCLIConnection(t.Context(), rt); !errors.Is(err, ErrInvalidConfig) {
		t.Fatalf("CLI: %v", err)
	}
}
