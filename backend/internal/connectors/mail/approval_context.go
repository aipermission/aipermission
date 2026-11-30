package mailconnector

import (
	"context"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectors/mail/imapread"
)

func (Connector) SupportsOperatorApprovalContext(name string) bool {
	switch name {
	case ActionGetMessage, ActionListAttachments, ActionMarkRead, ActionMarkUnread, ActionMoveMessage, ActionArchiveMessage, ActionDeleteMessage, ActionReplyMessage:
		return true
	default:
		return false
	}
}

func (connector Connector) ReadOperatorApprovalContext(ctx context.Context, runtime connectors.RuntimeContext, action connectors.PreparedAction) (map[string]any, error) {
	if runtime.Principal.Validate() != nil || runtime.Principal.Kind != connectors.PrincipalLocalOperator || !connector.SupportsOperatorApprovalContext(action.ActionName) {
		return nil, connectors.ErrInvalidPrincipal
	}
	ctx, cancel := context.WithTimeout(ctx, readActionTimeout)
	defer cancel()
	client, profile, err := openReadIMAP(ctx, runtime)
	if err != nil {
		return nil, err
	}
	defer closeIMAP(client)
	ref, err := parseMessageRef(action.Payload["message_ref"])
	if err != nil {
		return nil, err
	}
	allowed := profile.AllowedMutationSources
	if action.ActionName == ActionReplyMessage || action.ActionName == ActionGetMessage || action.ActionName == ActionListAttachments {
		allowed = profile.AllowedReadFolders
	}
	if _, err := requireFolder(ref.Folder, allowed); err != nil {
		return nil, err
	}
	setIMAPTimeout(ctx, client)
	message, err := imapread.Envelope(client, ref)
	if err != nil {
		return nil, err
	}
	result := envelopeRow(ref.Folder, ref.UIDValidity, message)
	addUntrustedContentMetadata(result)
	return result, validateResultSize(result)
}
