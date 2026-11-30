package conformance_test

import (
	"reflect"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	mailconnector "github.com/aipermission/aipermission/backend/internal/connectors/mail"
	"github.com/emersion/go-imap/client"
)

func assertMailOperatorApprovalContext(t *testing.T, runtime connectors.RuntimeContext, mailbox *client.Client, row map[string]any) {
	t.Helper()
	connector := mailconnector.New()
	input := map[string]any{"message_ref": row["message_ref"]}
	prepared, err := connector.PrepareAction(t.Context(), connectors.ActionRequest{Target: runtime.Target, Profile: runtime.Profile, ActionName: mailconnector.ActionDeleteMessage, Input: input})
	if err != nil {
		t.Fatal(err)
	}
	runtime.Principal = connectors.Principal{Kind: connectors.PrincipalLocalOperator, WorkspaceID: "conformance", RuntimeInstanceID: "owned-runtime"}
	metadata, err := connector.ReadOperatorApprovalContext(t.Context(), runtime, prepared)
	if err != nil || metadata["subject"] != row["subject"] || !reflect.DeepEqual(metadata["message_ref"], row["message_ref"]) || metadata["trust"] != "untrusted_external_content" {
		t.Fatalf("operator context did not identify the exact server message: %#v / %v", metadata, err)
	}
	assertMailEnvelopeOnly(t, metadata)
	if _, found := metadata["attachments"]; found {
		t.Fatal("approval context fetched attachment metadata")
	}
	assertIndependentSeenFlag(t, mailbox, row["message_ref"].(map[string]any), false)
	runtime.Principal.Kind, runtime.Principal.TokenID = connectors.PrincipalMCPToken, 1
	if _, err := connector.ReadOperatorApprovalContext(t.Context(), runtime, prepared); err != connectors.ErrInvalidPrincipal {
		t.Fatalf("MCP principal acquired operator-only context: %v", err)
	}
}
