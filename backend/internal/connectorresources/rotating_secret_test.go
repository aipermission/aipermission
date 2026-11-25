package connectorresources

import (
	"context"
	"errors"
	"sync"
	"testing"

	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
)

func TestRotatingSecretPreservesScopeAndRejectsStaleSnapshot(t *testing.T) {
	database, scope := newResourceTransactionFixture(t)
	store := scope.(resourcecontract.RotatingSecretStore)
	row, err := store.Create(t.Context(), resourcecontract.CreateCredentialResourceInput{
		Name: "mailbox", ResourceType: "oauth.v1", PublicData: "{}", Secret: map[string]string{"token": "initial-private-value"},
	})
	if err != nil {
		t.Fatal(err)
	}
	found, err := store.GetByName(t.Context(), row.Name)
	if err != nil || found != row {
		t.Fatalf("find: %#v %v", found, err)
	}
	updated, err := store.ReplaceSecret(t.Context(), row, map[string]string{"token": "rotated-private-value"})
	if err != nil || updated.UpdatedAt == row.UpdatedAt {
		t.Fatalf("rotate: %#v %v", updated, err)
	}
	if _, err := store.Update(t.Context(), row.ID, resourcecontract.UpdateCredentialResourceInput{Name: row.Name, PublicData: row.PublicData}); err != nil {
		t.Fatal(err)
	}
	if _, err := store.ReplaceSecret(t.Context(), row, map[string]string{"token": "stale"}); !errors.Is(err, resourcecontract.ErrCredentialResourceChanged) {
		t.Fatalf("stale rotation accepted: %v", err)
	}
	var secret map[string]string
	if err := store.GetSecret(t.Context(), row.ID, &secret); err != nil || secret["token"] != "rotated-private-value" {
		t.Fatalf("rotation lost: %v", err)
	}
	for _, statement := range []string{
		`SELECT encrypted_secret FROM connector_credential_resources WHERE id = ?`,
	} {
		var encrypted string
		if err := database.QueryRow(statement, row.ID).Scan(&encrypted); err != nil || encrypted == "" || encrypted == secret["token"] {
			t.Fatalf("unencrypted rotation: %v", err)
		}
	}
	if err := store.Delete(t.Context(), row.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := store.ReplaceSecret(t.Context(), updated, map[string]string{"token": "resurrected"}); !errors.Is(err, resourcecontract.ErrCredentialResourceChanged) {
		t.Fatalf("deleted grant resurrected: %v", err)
	}
}

func TestRotatingSecretChecksEverySnapshotAndScopeField(t *testing.T) {
	_, scope := newResourceTransactionFixture(t)
	store := scope.(resourcecontract.RotatingSecretStore)
	row, err := store.Create(t.Context(), resourcecontract.CreateCredentialResourceInput{Name: "bound", ResourceType: "oauth.v1", PublicData: "{}", Fingerprint: "bound", Secret: "original"})
	if err != nil {
		t.Fatal(err)
	}
	mutations := map[string]func(*resourcecontract.CredentialResource){
		"id":          func(r *resourcecontract.CredentialResource) { r.ID++ },
		"name":        func(r *resourcecontract.CredentialResource) { r.Name += "x" },
		"type":        func(r *resourcecontract.CredentialResource) { r.ResourceType += "x" },
		"public":      func(r *resourcecontract.CredentialResource) { r.PublicData += "x" },
		"fingerprint": func(r *resourcecontract.CredentialResource) { r.Fingerprint += "x" },
		"created":     func(r *resourcecontract.CredentialResource) { r.CreatedAt += "x" },
		"updated":     func(r *resourcecontract.CredentialResource) { r.UpdatedAt += "x" },
	}
	for name, mutate := range mutations {
		t.Run(name, func(t *testing.T) {
			changed := row
			mutate(&changed)
			if _, err := store.ReplaceSecret(t.Context(), changed, "wrong"); !errors.Is(err, resourcecontract.ErrCredentialResourceChanged) {
				t.Fatalf("snapshot field ignored: %v", err)
			}
		})
	}
	owner := scope.(*scopedStore)
	for _, foreign := range []*scopedStore{
		{store: owner.store, connectorKind: "other", resourceKind: owner.resourceKind},
		{store: owner.store, connectorKind: owner.connectorKind, resourceKind: "other"},
	} {
		if _, err := foreign.GetByName(t.Context(), row.Name); !errors.Is(err, resourcecontract.ErrCredentialResourceNotFound) {
			t.Fatalf("scope find: %v", err)
		}
		if _, err := foreign.ReplaceSecret(t.Context(), row, "wrong"); !errors.Is(err, resourcecontract.ErrCredentialResourceChanged) {
			t.Fatalf("scope update: %v", err)
		}
	}
}

func TestConcurrentSecretRotationsHaveOneWinner(t *testing.T) {
	_, scope := newResourceTransactionFixture(t)
	store := scope.(resourcecontract.RotatingSecretStore)
	row, err := store.Create(t.Context(), resourcecontract.CreateCredentialResourceInput{Name: "concurrent", ResourceType: "oauth.v1", Secret: "initial"})
	if err != nil {
		t.Fatal(err)
	}
	start := make(chan struct{})
	errorsByAttempt := make(chan error, 2)
	var workers sync.WaitGroup
	for _, value := range []string{"first", "second"} {
		workers.Go(func() { <-start; _, err := store.ReplaceSecret(t.Context(), row, value); errorsByAttempt <- err })
	}
	close(start)
	workers.Wait()
	close(errorsByAttempt)
	winners, conflicts := 0, 0
	for err := range errorsByAttempt {
		if err == nil {
			winners++
		} else if errors.Is(err, resourcecontract.ErrCredentialResourceChanged) {
			conflicts++
		} else {
			t.Fatal(err)
		}
	}
	if winners != 1 || conflicts != 1 {
		t.Fatalf("winners=%d conflicts=%d", winners, conflicts)
	}
}

func TestRotatingSecretRejectsCancellationAndForeignScope(t *testing.T) {
	database, scope := newResourceTransactionFixture(t)
	store := scope.(resourcecontract.RotatingSecretStore)
	row, err := store.Create(t.Context(), resourcecontract.CreateCredentialResourceInput{Name: "grant", ResourceType: "oauth.v1", Secret: "private"})
	if err != nil {
		t.Fatal(err)
	}
	foreign := &scopedStore{store: &Store{db: database}, connectorKind: "other", resourceKind: "other"}
	// Retain the real codec, but narrow to a different owner and resource kind.
	foreign.store = scope.(*scopedStore).store
	if _, err := foreign.GetByName(t.Context(), row.Name); !errors.Is(err, resourcecontract.ErrCredentialResourceNotFound) {
		t.Fatalf("foreign find: %v", err)
	}
	if _, err := foreign.ReplaceSecret(t.Context(), row, "foreign"); !errors.Is(err, resourcecontract.ErrCredentialResourceChanged) {
		t.Fatalf("foreign rotate: %v", err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := store.ReplaceSecret(ctx, row, "canceled"); !errors.Is(err, context.Canceled) {
		t.Fatalf("canceled rotate: %v", err)
	}
	var secret string
	if err := store.GetSecret(t.Context(), row.ID, &secret); err != nil || secret != "private" {
		t.Fatalf("canceled/foreign update changed secret: %v", err)
	}
}
