package gatewayconnectormanagement

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectortargets"
)

func prepareOperationAuthorization(ctx context.Context, workspace Workspace, target Target, previous connectortargets.CredentialProfile, advance bool) (connectortargets.CredentialProfile, error) {
	if workspace.Storage.Transaction == nil || workspace.Lifecycle.AfterChange == nil {
		return connectortargets.CredentialProfile{}, errors.New("credential authorization lifecycle is unavailable")
	}
	change := operationAuthorizationChange(target.ID, previous.ID)
	updated := previous
	err := workspace.Storage.Transaction(ctx, func(tx *sql.Tx, audit AuditAppender) error {
		if tx == nil || audit == nil {
			return errors.New("credential authorization transaction is unavailable")
		}
		var err error
		if advance {
			updated, err = connectortargets.NewTxStore(tx).UpdateCredentialProfile(ctx, connectortargets.UpdateCredentialProfileInput{
				TargetID: previous.TargetID, ProfileID: previous.ID, ConnectorKind: previous.ConnectorKind,
				Kind: previous.Kind, Label: previous.Label, Public: previous.Public, RiskLabel: previous.RiskLabel,
			})
		}
		if err != nil {
			return err
		}
		if err := connectortargets.NewLifecycleFinalizationStore(tx).Queue(ctx, connectortargets.LifecycleFinalizationChange(change)); err != nil {
			return err
		}
		return audit(tx, "user", nil, 0, "connector.profile.authorization_changed", map[string]any{"target_id": target.ID, "profile_id": previous.ID})
	})
	if err != nil {
		return connectortargets.CredentialProfile{}, err
	}
	if advance {
		if err := finishOperationAuthorization(ctx, workspace, target.ID, previous.ID); err != nil {
			return connectortargets.CredentialProfile{}, err
		}
	}
	return updated, nil
}

func finishOperationAuthorization(ctx context.Context, workspace Workspace, targetID, profileID int64) error {
	bounded, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
	defer cancel()
	if err := workspace.Lifecycle.AfterChange(bounded, operationAuthorizationChange(targetID, profileID)); err != nil {
		return errors.Join(connectortargets.ErrLifecycleFinalizationPending, err)
	}
	return nil
}

func operationAuthorizationChange(targetID, profileID int64) TargetLifecycleChange {
	return TargetLifecycleChange{TargetID: targetID, ProfileID: profileID, IncludeRunning: true, StaleReason: "connector authorization changed; request approval again", UserMessage: "connector authorization changed; send a fresh request"}
}
