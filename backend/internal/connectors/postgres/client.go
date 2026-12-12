package postgresconnector

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"strconv"
	"strings"
	"sync/atomic"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectors/postgres/cleanup"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// Bound allocation before pgx decodes a row, notice, error or metadata message.
// This is separate from the smaller limits applied to projected action output.
const maxProtocolMessageBytes = 4 << 20

type postgresSessionOptions struct {
	timeout  time.Duration
	onNotice pgconn.NoticeHandler
}

// pgx interrupts startup, queries and detached cleanup by setting a socket
// deadline. SSH channels can reject deadlines. A connection that cannot
// honor a requested bound must be discarded, not reused or left blocked.
type postgresDeadlineConn struct{ net.Conn }

func (c postgresDeadlineConn) SetDeadline(deadline time.Time) error {
	err := c.Conn.SetDeadline(deadline)
	if err != nil && !deadline.IsZero() {
		_ = c.Close()
	}
	return err
}

func connect(ctx context.Context, runtime connectors.RuntimeContext, options ...postgresSessionOptions) (*pgx.Conn, error) {
	port, err := connectors.TargetPort(runtime.Target.Config, 5432)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidConfig, err)
	}
	username := strings.TrimSpace(publicString(runtime.Profile.Public, "username"))
	if username == "" {
		return nil, fmt.Errorf("%w: username", ErrMissingSecret)
	}
	if runtime.Secrets == nil {
		return nil, fmt.Errorf("%w: password", ErrMissingSecret)
	}
	password, err := runtime.Secrets.GetSecret(ctx, "password")
	if err != nil && !errors.Is(err, connectors.ErrSecretNotFound) {
		return nil, fmt.Errorf("%w: resolve postgres password: %w", connectors.ErrSecretProvider, err)
	}
	if err != nil || strings.TrimSpace(password) == "" {
		return nil, fmt.Errorf("%w: password", ErrMissingSecret)
	}

	host := targetString(runtime.Target.Config, "host")
	database := targetString(runtime.Target.Config, "database")
	if host == "" {
		return nil, fmt.Errorf("%w: host is required", ErrInvalidConfig)
	}
	if database == "" {
		return nil, fmt.Errorf("%w: database is required", ErrInvalidConfig)
	}

	connURL := url.URL{
		Scheme: "postgres",
		User:   url.UserPassword(username, password),
		Host:   net.JoinHostPort(host, strconv.Itoa(port)),
		Path:   "/" + database,
	}
	query := connURL.Query()
	query.Set("sslmode", postgresTLSPlanForTarget(runtime.Target).Mode)
	query.Set("connect_timeout", "10")
	connURL.RawQuery = query.Encode()

	config, err := pgx.ParseConfig(connURL.String())
	if err != nil {
		return nil, fmt.Errorf("parse postgres connection config: %w", err)
	}
	config.Config.MaxProtocolMessageBodyLen = maxProtocolMessageBytes
	timeout := queryTimeout
	if len(options) > 0 {
		timeout = options[0].timeout
		config.OnNotice = options[0].onNotice
	}
	transport, err := postgresNetworkTransport(runtime)
	if err != nil {
		return nil, err
	}
	dialRequest := postgresNetworkDialRequest(runtime.Target, port)
	// The transport owns resolution and address fallback. A tunnel endpoint
	// may exist only on the remote network. Keep pgx's TLS hostname intact.
	config.Config.LookupFunc = func(_ context.Context, host string) ([]string, error) {
		return []string{host}, nil
	}
	lifetime := ctx
	var established atomic.Bool
	config.Config.DialFunc = func(dialCtx context.Context, network string, address string) (net.Conn, error) {
		conn, err := transport.DialConnectorTCP(dialCtx, dialRequest)
		if err != nil {
			return nil, err
		}
		boundContext := lifetime
		// pgx opens a separate cancellation socket after the action ends.
		if established.Load() {
			boundContext = dialCtx
		}
		return postgresDeadlineConn{connectors.BindNetworkConnectionContext(boundContext, conn)}, nil
	}

	conn, err := pgx.ConnectConfig(ctx, config)
	if err != nil {
		return nil, fmt.Errorf("connect postgres: %w", err)
	}
	established.Store(true)
	configurePostgresTypes(conn.TypeMap())
	if err := configurePostgresSession(ctx, conn, timeout); err != nil {
		_ = cleanup.Run(ctx, conn.Close)
		return nil, err
	}
	return conn, nil
}

func configurePostgresSession(ctx context.Context, conn *pgx.Conn, timeout time.Duration) error {
	if _, err := conn.Exec(ctx, `SELECT set_config('application_name', 'aipermission', false)`); err != nil {
		return fmt.Errorf("configure postgres application name: %w", err)
	}
	statementTimeout := strconv.FormatInt(timeout.Milliseconds(), 10) + "ms"
	if _, err := conn.Exec(ctx, `SELECT set_config('statement_timeout', $1, false)`, statementTimeout); err != nil {
		return fmt.Errorf("configure postgres statement timeout: %w", err)
	}
	return nil
}

func postgresNetworkTransport(runtime connectors.RuntimeContext) (connectors.NetworkTransport, error) {
	transport, _ := runtime.Capability(connectors.NetworkTransportCapabilityName).(connectors.NetworkTransport)
	if transport == nil {
		return nil, ErrMissingTransport
	}
	return transport, nil
}

func postgresNetworkDialRequest(target connectors.TargetView, port int) connectors.NetworkDialRequest {
	return connectors.NetworkDialRequest{
		SourceTargetRef:    target.Ref,
		SourceProjectID:    target.ProjectID,
		Mode:               connectionMode(target),
		Host:               targetString(target.Config, "host"),
		Port:               port,
		TransportTargetRef: strings.TrimSpace(targetString(target.Config, "transport_target_ref")),
	}
}

func startPostgresTunnel(ctx context.Context, runtime connectors.RuntimeContext, port int) (string, int, func(), error) {
	transport, err := postgresNetworkTransport(runtime)
	if err != nil {
		return "", 0, nil, err
	}
	request := postgresNetworkDialRequest(runtime.Target, port)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return "", 0, nil, fmt.Errorf("start postgres local tunnel: %w", err)
	}
	tunnelCtx, cancel := context.WithCancel(ctx)
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			localConn, err := listener.Accept()
			if err != nil {
				return
			}
			go pipePostgresTunnelConn(tunnelCtx, transport, request, localConn)
		}
	}()
	addr, ok := listener.Addr().(*net.TCPAddr)
	if !ok {
		cancel()
		_ = listener.Close()
		<-done
		return "", 0, nil, fmt.Errorf("postgres local tunnel address is not TCP")
	}
	cleanup := func() {
		cancel()
		_ = listener.Close()
		<-done
	}
	return "127.0.0.1", addr.Port, cleanup, nil
}

func pipePostgresTunnelConn(ctx context.Context, transport connectors.NetworkTransport, request connectors.NetworkDialRequest, localConn net.Conn) {
	remoteConn, err := transport.DialConnectorTCP(ctx, request)
	if err != nil {
		_ = localConn.Close()
		return
	}
	copyDone := make(chan struct{}, 2)
	go func() {
		_, _ = io.Copy(remoteConn, localConn)
		_ = remoteConn.Close()
		_ = localConn.Close()
		copyDone <- struct{}{}
	}()
	go func() {
		_, _ = io.Copy(localConn, remoteConn)
		_ = localConn.Close()
		_ = remoteConn.Close()
		copyDone <- struct{}{}
	}()
	<-copyDone
}
