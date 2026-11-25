package mailoauth

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

type transportFunc func(*http.Request) (*http.Response, error)

func (fn transportFunc) RoundTrip(r *http.Request) (*http.Response, error) { return fn(r) }

func TestTokenTransportRejectsUnreviewedURLsAndBoundsResponses(t *testing.T) {
	calls := 0
	transport := boundedTransport{base: transportFunc(func(*http.Request) (*http.Response, error) {
		calls++
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(strings.Repeat("x", 100<<10)))}, nil
	})}
	for _, address := range []string{"http://oauth2.googleapis.com/token", "https://evil.test/token", "https://oauth2.googleapis.com/other", "https://login.microsoftonline.com/common/oauth2/v2.0/token"} {
		request, _ := http.NewRequest("POST", address, nil)
		if _, err := transport.RoundTrip(request); err == nil {
			t.Fatalf("unapproved endpoint accepted: %s", address)
		}
	}
	if calls != 0 {
		t.Fatal("rejected endpoint reached transport")
	}
	request, _ := http.NewRequest("POST", "https://oauth2.googleapis.com/token", nil)
	response, err := transport.RoundTrip(request)
	if err != nil {
		t.Fatal(err)
	}
	defer response.Body.Close()
	data, err := io.ReadAll(response.Body)
	if err == nil || len(data) > 64<<10 {
		t.Fatal("provider response was not bounded")
	}
}

func TestSASLRejectsFramingInjectionAndLimitsErrorChallenges(t *testing.T) {
	for _, identity := range []string{"user\x01auth=other", "user\r\nother", ""} {
		if _, _, err := NewSASL(identity, "token", nil).Start(); err == nil {
			t.Fatal("unsafe SASL identity accepted")
		}
	}
	auth := NewSASL("mailbox@example.test", "private-fixture", nil)
	mechanism, wire, err := auth.Start()
	if err != nil || mechanism != "XOAUTH2" || !strings.Contains(string(wire), "\x01auth=Bearer ") {
		t.Fatal("wrong OAuth SASL framing")
	}
	if response, err := auth.Next([]byte("untrusted error")); err != nil || len(response) != 0 {
		t.Fatal("SASL error challenge was not acknowledged")
	}
	if _, err := auth.Next(nil); err == nil {
		t.Fatal("unbounded SASL challenge exchange")
	}
}
