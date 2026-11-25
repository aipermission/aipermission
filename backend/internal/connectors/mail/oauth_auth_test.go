package mailconnector

import (
	"bufio"
	"crypto/tls"
	"encoding/base64"
	"fmt"
	"io"
	"net"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/actionresult"
	"github.com/aipermission/aipermission/backend/internal/connectorcredentials"
	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func TestOAuthUsesXOAUTH2AfterVerifiedSMTPTLS(t *testing.T) {
	certificate, roots := mailTestTLSCertificate(t)
	const token = "oauth-fixture-sensitive-material"
	const username = "mailbox@example.test"
	wire := base64.StdEncoding.EncodeToString([]byte("user=" + username + "\x01auth=Bearer " + token + "\x01\x01"))
	transport := newMailProtocolTransport(func(conn net.Conn) error {
		tlsConn, err := negotiateSMTPTestSTARTTLS(conn, certificate)
		if err != nil {
			return err
		}
		reader := bufio.NewReader(tlsConn)
		line, err := readProtocolLine(reader)
		if err != nil || !strings.HasPrefix(line, "EHLO ") {
			return fmt.Errorf("missing post TLS EHLO")
		}
		if _, err = io.WriteString(tlsConn, "250-mail.test\r\n250 AUTH XOAUTH2 PLAIN LOGIN\r\n"); err != nil {
			return err
		}
		line, err = readProtocolLine(reader)
		if err != nil || line != "AUTH XOAUTH2 "+wire {
			return fmt.Errorf("expected XOAUTH2, not password auth")
		}
		if _, err = io.WriteString(tlsConn, "235 authenticated\r\n"); err != nil {
			return err
		}
		return waitForProtocolClose(reader)
	})
	runtime := mailProtocolRuntime(transport)
	boundary := actionresult.NewCredentialBoundary(nil)
	runtime.Secrets = connectorcredentials.Secrets(nil, boundary)
	connection, err := openSMTPWithTLSConfig(t.Context(), runtime, targetConfig{ConnectionMode: "direct", SMTPHost: "mail.test", SMTPPort: 587, SMTPTLSMode: "starttls"}, profileConfig{SMTPAuthMode: "reuse_imap"}, protocolSecrets{OAuthToken: token, SMTPUsername: username}, func(host string) *tls.Config { return trustedMailTLSConfig(host, roots) })
	if err != nil {
		t.Fatal(err)
	}
	_ = connection.Close()
	if err := <-transport.done; err != nil {
		t.Fatal(err)
	}
	if boundary.Redact(token) == token || boundary.Redact(wire) == wire {
		t.Fatal("OAuth token or wire proof was not registered for mandatory masking")
	}
	if _, err := smtpProtocolAuth(authCapabilitiesStub{"PLAIN": true}, protocolSecrets{OAuthToken: token, SMTPUsername: username}, runtime.Secrets); err == nil {
		t.Fatal("OAuth silently fell back to password auth")
	}
}

type authCapabilitiesStub map[string]bool

func (capabilities authCapabilitiesStub) SupportsAuth(mechanism string) bool {
	return capabilities[mechanism]
}

func TestOAuthUsesXOAUTH2AfterVerifiedIMAPTLS(t *testing.T) {
	certificate, roots := mailTestTLSCertificate(t)
	const token, username = "imap-oauth-fixture-material", "mailbox@example.test"
	wire := base64.StdEncoding.EncodeToString([]byte("user=" + username + "\x01auth=Bearer " + token + "\x01\x01"))
	transport := newMailProtocolTransport(func(conn net.Conn) error {
		tlsConn := tls.Server(conn, &tls.Config{Certificates: []tls.Certificate{certificate}, MinVersion: tls.VersionTLS12})
		if err := tlsConn.Handshake(); err != nil {
			return err
		}
		if _, err := io.WriteString(tlsConn, "* OK [CAPABILITY IMAP4rev1 AUTH=XOAUTH2 SASL-IR] ready\r\n"); err != nil {
			return err
		}
		reader := bufio.NewReader(tlsConn)
		line, err := readProtocolLine(reader)
		if err != nil || !strings.HasSuffix(line, " AUTHENTICATE XOAUTH2 "+wire) {
			return fmt.Errorf("expected OAuth authentication over TLS")
		}
		tag := strings.Fields(line)[0]
		if _, err := io.WriteString(tlsConn, tag+" OK authenticated\r\n"); err != nil {
			return err
		}
		return waitForProtocolClose(reader)
	})
	runtime := mailProtocolRuntime(transport)
	boundary := actionresult.NewCredentialBoundary(nil)
	runtime.Secrets = connectorcredentials.Secrets(nil, boundary)
	connection, err := openIMAPWithTLSConfig(t.Context(), runtime,
		targetConfig{ConnectionMode: "direct", IMAPHost: "mail.test", IMAPPort: 993, IMAPTLSMode: "implicit_tls"},
		profileConfig{IMAPEnabled: true}, protocolSecrets{OAuthToken: token, IMAPUsername: username},
		func(host string) *tls.Config { return trustedMailTLSConfig(host, roots) })
	if err != nil {
		t.Fatal(err)
	}
	_ = connection.Terminate()
	if err := <-transport.done; err != nil {
		t.Fatal(err)
	}
	if boundary.Redact(token) == token || boundary.Redact(wire) == wire {
		t.Fatal("IMAP OAuth proof was not registered for masking")
	}
}

func TestOAuthProfileCannotDeliverTokensToCustomEndpoints(t *testing.T) {
	profile := profileConfig{AuthProvider: "microsoft", OAuthClientID: "fixture-client", IMAPEnabled: true}
	target := targetConfig{ConnectionMode: "direct", IMAPHost: "outlook.office365.com", IMAPPort: 993, IMAPTLSMode: "implicit_tls", SMTPHost: "smtp-mail.outlook.com", SMTPPort: 587, SMTPTLSMode: "starttls"}
	if err := validateOAuthTarget(target, profile); err != nil {
		t.Fatal(err)
	}
	for _, change := range []func(*targetConfig){func(c *targetConfig) { c.IMAPHost = "attacker.example" }, func(c *targetConfig) { c.SMTPHost = "attacker.example" }, func(c *targetConfig) { c.IMAPTLSMode = "starttls" }, func(c *targetConfig) { c.ConnectionMode = "over_ssh" }} {
		changed := target
		change(&changed)
		if err := validateOAuthTarget(changed, profile); err == nil {
			t.Fatal("OAuth endpoint binding was bypassed")
		}
	}
	public := validProfilePublic()
	public["auth_provider"] = "microsoft"
	public["oauth_client_id"] = "fixture-client"
	if err := (Connector{}).ValidateCredentialProfile("oauth2", public, map[string]any{}, nil); err != nil {
		t.Fatalf("disconnected profile rejected: %v", err)
	}
	public["smtp_auth_mode"] = "separate"
	if err := (Connector{}).ValidateCredentialProfile("oauth2", public, map[string]any{}, nil); err == nil {
		t.Fatal("separate OAuth SMTP identity accepted")
	}
	if _, err := loadOAuthSecrets(t.Context(), connectors.RuntimeContext{Target: connectors.TargetView{Config: validTargetConfig()}, Profile: connectors.CredentialProfileView{Kind: "oauth2", Public: public}}); err == nil {
		t.Fatal("OAuth access without grant capability accepted")
	}
}
