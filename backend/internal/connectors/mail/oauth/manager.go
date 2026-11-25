package mailoauth

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"time"

	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
	"golang.org/x/oauth2"
)

type Binding struct {
	TargetID, ProfileID                             int64
	TargetRevision, ProfileRevision, SecretRevision string
	Provider, ClientID, Mailbox                     string
	SMTP                                            bool
}

type Attempt struct {
	StateHash, Verifier, RedirectURI, RuntimeID string
	ExpiresAt                                   time.Time
}

type grant struct {
	Binding          Binding
	Token            *oauth2.Token
	Attempt          *Attempt
	Refreshing       bool
	RefreshExpiresAt time.Time
}

type Manager struct {
	store  resourcecontract.RotatingSecretStore
	client *http.Client
	config func(Binding, string, string) oauth2.Config
	now    func() time.Time
}

func New(store resourcecontract.CredentialResourceStore) *Manager {
	rotating, _ := store.(resourcecontract.RotatingSecretStore)
	return &Manager{store: rotating, client: tokenHTTPClient(), config: providerConfig, now: time.Now}
}

func (*Manager) ConnectorRuntimeCapability() string { return CapabilityName }

func providerConfig(binding Binding, secret, redirect string) oauth2.Config {
	provider, _ := Lookup(binding.Provider)
	return oauth2.Config{ClientID: binding.ClientID, ClientSecret: secret, RedirectURL: redirect, Endpoint: provider.Endpoint, Scopes: Scopes(binding.Provider, binding.SMTP)}
}

func (m *Manager) read(ctx context.Context, binding Binding, create bool) (resourcecontract.CredentialResource, grant, error) {
	if m == nil || m.store == nil || ctx == nil || binding.TargetID < 1 || binding.ProfileID < 1 || binding.Mailbox == "" || !ValidClientID(binding.ClientID) {
		return resourcecontract.CredentialResource{}, grant{}, ErrReconnect
	}
	if _, err := Lookup(binding.Provider); err != nil {
		return resourcecontract.CredentialResource{}, grant{}, err
	}
	name := fmt.Sprintf("mail-oauth-%d-%d", binding.TargetID, binding.ProfileID)
	row, err := m.store.GetByName(ctx, name)
	if errors.Is(err, resourcecontract.ErrCredentialResourceNotFound) && create {
		row, err = m.store.Create(ctx, resourcecontract.CreateCredentialResourceInput{Name: name, ResourceType: "mail.oauth.v1", PublicData: "{}", Secret: grant{Binding: binding}})
		if errors.Is(err, resourcecontract.ErrCredentialResourceNameExists) {
			row, err = m.store.GetByName(ctx, name)
		}
	}
	if err != nil {
		return resourcecontract.CredentialResource{}, grant{}, ErrReconnect
	}
	if row.ResourceType != "mail.oauth.v1" || row.Name != name {
		return resourcecontract.CredentialResource{}, grant{}, ErrReconnect
	}
	var current grant
	if err := m.store.GetSecret(ctx, row.ID, &current); err != nil {
		return resourcecontract.CredentialResource{}, grant{}, ErrReconnect
	}
	return row, current, nil
}

func digest(value string) string {
	hash := sha256.Sum256([]byte(value))
	return hex.EncodeToString(hash[:])
}

func (m *Manager) context(ctx context.Context) (context.Context, context.CancelFunc) {
	bounded, cancel := context.WithTimeout(ctx, 20*time.Second)
	return context.WithValue(bounded, oauth2.HTTPClient, m.client), cancel
}

func (m *Manager) Status(ctx context.Context, binding Binding) string {
	_, current, err := m.read(ctx, binding, false)
	if err != nil || current.Binding != binding || current.Token == nil || current.Token.RefreshToken == "" {
		return "disconnected"
	}
	if current.Refreshing {
		if !current.RefreshExpiresAt.After(m.now()) {
			return "disconnected"
		}
		return "refreshing"
	}
	return "connected"
}

func (m *Manager) Disconnect(ctx context.Context, binding Binding) error {
	row, _, err := m.read(ctx, binding, false)
	if err != nil {
		return ErrReconnect
	}
	_, err = m.store.ReplaceSecret(ctx, row, grant{Binding: binding})
	return err
}
