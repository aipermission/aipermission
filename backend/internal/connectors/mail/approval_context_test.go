package mailconnector

import (
	"context"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
)

func TestOperatorContextIsNotAnMCPActionAndRejectsUntrustedPrincipals(t *testing.T) {
	connector := New()
	for _, action := range []string{ActionGetMessage, ActionListAttachments, ActionMarkRead, ActionMarkUnread, ActionMoveMessage, ActionArchiveMessage, ActionDeleteMessage, ActionReplyMessage} {
		if !connector.SupportsOperatorApprovalContext(action) {
			t.Fatalf("missing message-context support: %s", action)
		}
	}
	for _, action := range []string{ActionSendMessage, ActionCheckMailbox, ActionSearchMessages, ActionListFolders, "unknown"} {
		if connector.SupportsOperatorApprovalContext(action) {
			t.Fatalf("unnecessary context fetch for %s", action)
		}
	}
	for _, principal := range []connectors.Principal{{}, {Kind: connectors.PrincipalLocalOperator}, {Kind: connectors.PrincipalMCPToken, TokenID: 1, WorkspaceID: "fixture", RuntimeInstanceID: "runtime"}} {
		result, err := connector.ReadOperatorApprovalContext(t.Context(), connectors.RuntimeContext{Principal: principal}, connectors.PreparedAction{ActionName: ActionDeleteMessage})
		if err != connectors.ErrInvalidPrincipal || result != nil {
			t.Fatalf("non-operator reached context reader: %#v / %v", result, err)
		}
	}
}

func TestOperatorContextRequiresValidMailboxAndStoredCredentials(t *testing.T) {
	runtime := connectors.RuntimeContext{
		Principal: connectors.Principal{Kind: connectors.PrincipalLocalOperator, WorkspaceID: "fixture", RuntimeInstanceID: "runtime"},
		Target:    connectors.TargetView{Config: validTargetConfig()},
		Profile:   connectors.CredentialProfileView{Kind: "password", Public: validProfilePublic()},
	}
	for _, change := range []func(*connectors.RuntimeContext){
		func(r *connectors.RuntimeContext) { r.Target.Config = map[string]any{} },
		func(r *connectors.RuntimeContext) { r.Profile.Public = map[string]any{} },
		func(r *connectors.RuntimeContext) {
			r.Profile.Public = map[string]any{"mailbox_address": "user@example.test", "imap_enabled": false, "smtp_auth_mode": "separate"}
		},
		func(*connectors.RuntimeContext) {},
	} {
		candidate := runtime
		change(&candidate)
		if result, err := New().ReadOperatorApprovalContext(context.Background(), candidate, connectors.PreparedAction{ActionName: ActionDeleteMessage}); err == nil || result != nil {
			t.Fatalf("unvalidated mailbox context accepted: %#v / %v", result, err)
		}
	}
}
