package mailoauth

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
	"golang.org/x/oauth2"
)

type memoryStore struct {
	resourcecontract.CredentialResourceStore
	mu       sync.Mutex
	row      resourcecontract.CredentialResource
	secret   []byte
	revision int
}

func (s *memoryStore) GetByName(ctx context.Context, name string) (resourcecontract.CredentialResource, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	if s.row.ID == 0 || s.row.Name != name {
		return resourcecontract.CredentialResource{}, resourcecontract.ErrCredentialResourceNotFound
	}
	return s.row, nil
}

func (s *memoryStore) Create(ctx context.Context, input resourcecontract.CreateCredentialResourceInput) (resourcecontract.CredentialResource, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	if s.row.ID != 0 {
		return resourcecontract.CredentialResource{}, resourcecontract.ErrCredentialResourceNameExists
	}
	s.row = resourcecontract.CredentialResource{ID: 1, Name: input.Name, ResourceType: input.ResourceType, PublicData: input.PublicData, UpdatedAt: "1"}
	s.revision = 1
	s.secret, _ = json.Marshal(input.Secret)
	return s.row, nil
}

func (s *memoryStore) GetSecret(ctx context.Context, id int64, destination any) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	if s.row.ID != id {
		return resourcecontract.ErrCredentialResourceNotFound
	}
	return json.Unmarshal(s.secret, destination)
}

func (s *memoryStore) ReplaceSecret(ctx context.Context, expected resourcecontract.CredentialResource, secret any) (resourcecontract.CredentialResource, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	if s.row != expected {
		return resourcecontract.CredentialResource{}, resourcecontract.ErrCredentialResourceChanged
	}
	s.revision++
	s.row.UpdatedAt = fmt.Sprint(s.revision)
	s.secret, _ = json.Marshal(secret)
	return s.row, nil
}

func fixture(t *testing.T, handler http.HandlerFunc) (*Manager, Binding) {
	t.Helper()
	server := httptest.NewServer(handler)
	t.Cleanup(server.Close)
	m := New(&memoryStore{})
	m.client = server.Client()
	m.config = func(b Binding, secret, redirect string) oauth2.Config {
		c := providerConfig(b, secret, redirect)
		c.Endpoint = oauth2.Endpoint{AuthURL: server.URL + "/authorize", TokenURL: server.URL + "/token", AuthStyle: oauth2.AuthStyleInParams}
		return c
	}
	return m, Binding{TargetID: 1, ProfileID: 2, TargetRevision: "target", ProfileRevision: "profile", SecretRevision: "secret", Provider: "microsoft", ClientID: "fixture-client", Mailbox: "mailbox@example.test"}
}

func respondToken(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/json")
	_, _ = w.Write([]byte(`{"access_token":"fixture-access-material","refresh_token":"fixture-refresh-material","token_type":"Bearer","expires_in":3600}`))
}

func seed(t *testing.T, m *Manager, b Binding, expiry time.Time) {
	t.Helper()
	row, _, err := m.read(t.Context(), b, true)
	if err != nil {
		t.Fatal(err)
	}
	_, err = m.store.ReplaceSecret(t.Context(), row, grant{Binding: b, Token: &oauth2.Token{AccessToken: "old-access", RefreshToken: "old-refresh", TokenType: "Bearer", Expiry: expiry}})
	if err != nil {
		t.Fatal(err)
	}
}
