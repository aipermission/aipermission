package mailoauth

import (
	"errors"
	"io"
	"net/http"
	"time"
)

type boundedTransport struct{ base http.RoundTripper }

func (transport boundedTransport) RoundTrip(request *http.Request) (*http.Response, error) {
	if request.URL.Scheme != "https" || request.URL.User != nil || request.URL.Port() != "" ||
		!((request.URL.Host == "oauth2.googleapis.com" && request.URL.Path == "/token") ||
			(request.URL.Host == "login.microsoftonline.com" && request.URL.Path == "/consumers/oauth2/v2.0/token")) {
		return nil, errors.New("Mail OAuth token endpoint is not allowed")
	}
	response, err := transport.base.RoundTrip(request)
	if err != nil {
		return nil, errors.New("Mail OAuth provider is unreachable")
	}
	response.Body = &boundedBody{ReadCloser: response.Body, remaining: 64 << 10}
	return response, nil
}

type boundedBody struct {
	io.ReadCloser
	remaining int64
}

func (body *boundedBody) Read(value []byte) (int, error) {
	if body.remaining <= 0 {
		return 0, errors.New("Mail OAuth provider response exceeds the limit")
	}
	if int64(len(value)) > body.remaining {
		value = value[:body.remaining]
	}
	n, err := body.ReadCloser.Read(value)
	body.remaining -= int64(n)
	return n, err
}

func tokenHTTPClient() *http.Client {
	transport := http.DefaultTransport.(*http.Transport).Clone()
	transport.Proxy = nil
	transport.TLSHandshakeTimeout = 10 * time.Second
	return &http.Client{Timeout: 20 * time.Second, Transport: boundedTransport{base: transport}, CheckRedirect: func(*http.Request, []*http.Request) error {
		return errors.New("Mail OAuth redirects are not allowed")
	}}
}
