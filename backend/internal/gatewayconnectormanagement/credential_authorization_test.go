package gatewayconnectormanagement

import (
	"context"
	"database/sql"
	"errors"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectortargets"
	"github.com/aipermission/aipermission/backend/internal/transactionstate"
)

func TestAuthorizationChangePublishesRevisionAndDurableInvalidationTogether(t *testing.T) {
	fixture := newCredentialOperationHTTPFixture(t, &credentialOnlyOperationAdapter{})
	workspace := *fixture.workspace
	audits, finalizations := 0, 0
	workspace.Storage.Transaction = func(ctx context.Context, mutate func(*sql.Tx, AuditAppender) error) error {
		return transactionstate.Run(ctx, workspace.Storage.Database, func(tx *sql.Tx) error {
			return mutate(tx, func(_ *sql.Tx, actor string, _ *int64, _ int64, action string, payload any) error {
				if actor != "user" || action != "connector.profile.authorization_changed" {
					t.Fatal("wrong authorization audit")
				}
				audits++
				return nil
			})
		})
	}
	workspace.Lifecycle.AfterChange = func(ctx context.Context, change TargetLifecycleChange) error {
		finalizations++
		if change.ProfileID != fixture.profile.ID || change.TargetID != fixture.target.ID {
			t.Fatal("wrong invalidation scope")
		}
		pending, err := connectortargets.NewLifecycleFinalizationStore(workspace.Storage.Database).Pending(ctx)
		if err != nil || len(pending) != 1 || pending[0].Change.ProfileID != fixture.profile.ID {
			t.Fatalf("missing durable invalidation: %#v %v", pending, err)
		}
		return nil
	}
	updated, err := prepareOperationAuthorization(t.Context(), workspace, targetFromDomain(fixture.target), fixture.profile, true)
	if err != nil {
		t.Fatal(err)
	}
	if updated.UpdatedAt == fixture.profile.UpdatedAt || updated.EncryptedSecretJSON != fixture.profile.EncryptedSecretJSON || updated.SecretRevision != fixture.profile.SecretRevision || audits != 1 || finalizations != 1 {
		t.Fatal("authorization rotation changed secrets or failed to advance identity")
	}
}

func TestAuthorizationChangeRollsBackWhenAuditCannotBeCommitted(t *testing.T) {
	fixture := newCredentialOperationHTTPFixture(t, &credentialOnlyOperationAdapter{})
	workspace := *fixture.workspace
	workspace.Storage.Transaction = func(ctx context.Context, mutate func(*sql.Tx, AuditAppender) error) error {
		return transactionstate.Run(ctx, workspace.Storage.Database, func(tx *sql.Tx) error {
			return mutate(tx, func(*sql.Tx, string, *int64, int64, string, any) error { return errors.New("audit unavailable") })
		})
	}
	workspace.Lifecycle.AfterChange = func(context.Context, TargetLifecycleChange) error {
		t.Fatal("uncommitted authorization finalized")
		return nil
	}
	if _, err := prepareOperationAuthorization(t.Context(), workspace, targetFromDomain(fixture.target), fixture.profile, true); err == nil {
		t.Fatal("failed audit accepted")
	}
	current, err := connectortargets.NewStore(workspace.Storage.Database).GetCredentialProfile(t.Context(), fixture.target.ID, fixture.profile.ID)
	if err != nil || current.UpdatedAt != fixture.profile.UpdatedAt {
		t.Fatal("failed audit changed credential identity")
	}
	pending, err := connectortargets.NewLifecycleFinalizationStore(workspace.Storage.Database).Pending(t.Context())
	if err != nil || len(pending) != 0 {
		t.Fatal("failed audit left invalidation intent")
	}
}

func TestCommittedAuthorizationFinalizationSurvivesCallerCancellation(t *testing.T) {
	fixture := newCredentialOperationHTTPFixture(t, &credentialOnlyOperationAdapter{})
	workspace := *fixture.workspace
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	workspace.Storage.Transaction = func(ctx context.Context, mutate func(*sql.Tx, AuditAppender) error) error {
		err := transactionstate.Run(ctx, workspace.Storage.Database, func(tx *sql.Tx) error {
			return mutate(tx, func(*sql.Tx, string, *int64, int64, string, any) error { return nil })
		})
		if err == nil {
			cancel()
		}
		return err
	}
	finalized := false
	workspace.Lifecycle.AfterChange = func(finalizeCtx context.Context, _ TargetLifecycleChange) error {
		if ctx.Err() == nil || finalizeCtx.Err() != nil {
			t.Fatal("finalization retained canceled caller lifetime")
		}
		if _, bounded := finalizeCtx.Deadline(); !bounded {
			t.Fatal("detached finalization is unbounded")
		}
		finalized = true
		return nil
	}
	if _, err := prepareOperationAuthorization(ctx, workspace, targetFromDomain(fixture.target), fixture.profile, true); err != nil || !finalized {
		t.Fatalf("committed authorization was not finalized: %v", err)
	}
}
