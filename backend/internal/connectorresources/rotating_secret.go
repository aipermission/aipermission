package connectorresources

import (
	"context"
	"database/sql"
	"errors"
	"time"

	resourcecontract "github.com/aipermission/aipermission/backend/internal/gatewayconnectorapi/credentialresource"
	"github.com/aipermission/aipermission/backend/internal/recordcrypto"
)

func (s *scopedStore) GetByName(ctx context.Context, name string) (resourcecontract.CredentialResource, error) {
	if err := s.validate(); err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	var item resourcecontract.CredentialResource
	err := s.store.db.QueryRowContext(ctx, `SELECT id, name, resource_type, public_data, fingerprint, created_at, updated_at
		FROM connector_credential_resources WHERE connector_kind = ? AND resource_kind = ? AND name = ?`,
		s.connectorKind, s.resourceKind, name).
		Scan(&item.ID, &item.Name, &item.ResourceType, &item.PublicData, &item.Fingerprint, &item.CreatedAt, &item.UpdatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return resourcecontract.CredentialResource{}, resourcecontract.ErrCredentialResourceNotFound
	}
	return item, err
}

func (s *scopedStore) ReplaceSecret(ctx context.Context, expected resourcecontract.CredentialResource, secret any) (resourcecontract.CredentialResource, error) {
	if err := s.validate(); err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	if expected.ID < 1 || expected.UpdatedAt == "" || secret == nil {
		return resourcecontract.CredentialResource{}, resourcecontract.ErrCredentialResourceChanged
	}
	encrypted, err := recordcrypto.EncryptJSON(s.store.vault, s.store.workspaceID, recordcrypto.ConnectorCredentialResource, expected.ID, secret)
	if err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	updatedAt := nextResourceRevision(expected.UpdatedAt)
	result, err := s.store.db.ExecContext(ctx, `UPDATE connector_credential_resources SET encrypted_secret = ?, updated_at = ?
		WHERE id = ? AND connector_kind = ? AND resource_kind = ? AND name = ? AND resource_type = ?
		AND public_data = ? AND fingerprint = ? AND created_at = ? AND updated_at = ?`,
		encrypted, updatedAt, expected.ID, s.connectorKind, s.resourceKind, expected.Name, expected.ResourceType,
		expected.PublicData, expected.Fingerprint, expected.CreatedAt, expected.UpdatedAt)
	if err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return resourcecontract.CredentialResource{}, err
	}
	if affected != 1 {
		return resourcecontract.CredentialResource{}, resourcecontract.ErrCredentialResourceChanged
	}
	expected.UpdatedAt = updatedAt
	return expected, nil
}

var _ resourcecontract.RotatingSecretStore = (*scopedStore)(nil)

func nextResourceRevision(previous string) string {
	next := time.Now().UTC()
	if parsed, err := time.Parse(time.RFC3339Nano, previous); err == nil && !next.After(parsed) {
		next = parsed.Add(time.Nanosecond)
	}
	return next.Format(time.RFC3339Nano)
}
