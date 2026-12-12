package redisconnector

import (
	"context"
	"errors"
	"net"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

type identityTransport struct {
	scriptedTransport
	port int
}

func (tr *identityTransport) DialConnectorTCP(ctx context.Context, request connectors.NetworkDialRequest) (net.Conn, error) {
	tr.port = request.Port
	return tr.scriptedTransport.DialConnectorTCP(ctx, request)
}

func TestRedisConnectionPreservesSelectedIdentity(t *testing.T) {
	for _, tc := range []struct {
		db, port int
		valid    bool
	}{{0, 1, true}, {1023, 65535, true}, {1024, 1, false}, {-1, 1, false}, {0, 0, false}, {0, 65536, false}} {
		commands := make(chan []string, 2)
		tr := &identityTransport{scriptedTransport: scriptedTransport{t: t, handler: func(t *testing.T, command []string) string {
			commands <- command
			return "+OK\r\n"
		}}}
		rt := testRuntimeWithScript(t, nil)
		rt.Capabilities = testCapabilities{transport: tr}
		rt.Target.Config["database"] = tc.db
		rt.Target.Config["port"] = tc.port
		rt.Target.Config["tls_mode"] = "disable"
		client, err := openRedisClient(t.Context(), rt)
		if !tc.valid {
			if !errors.Is(err, ErrInvalidConfig) || tr.port != 0 {
				t.Fatalf("invalid %+v dialed %d: %v", tc, tr.port, err)
			}
			continue
		}
		if err != nil {
			t.Fatal(err)
		}
		client.Close()
		if tr.port != tc.port || tc.db == 0 && len(commands) > 0 {
			t.Fatalf("wrong target for %+v", tc)
		}
		if tc.db == 1023 {
			if len(commands) != 1 {
				t.Fatal("missing SELECT")
			}
			cmd := <-commands
			if len(cmd) != 2 || cmd[0] != "SELECT" || cmd[1] != "1023" {
				t.Fatalf("wrong command: %v", cmd)
			}
		}
	}
}
