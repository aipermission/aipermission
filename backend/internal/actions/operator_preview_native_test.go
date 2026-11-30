package actions

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/connectortargets"
)

func TestOperatorApprovalContextIsLocalOnlyUnpersistedAndCredentialMasked(t *testing.T) {
	fixture := newNativeWorkflowFixture(t, connectortargets.ActionPermissionApprovalRequired, connectors.RiskWrite)
	fixture.connector.actions[0].SensitiveInputFields = []string{"sql"}
	fixture.connector.preview = func(ctx context.Context, runtime connectors.RuntimeContext, prepared connectors.PreparedAction) (map[string]any, error) {
		if runtime.Principal.Kind != connectors.PrincipalLocalOperator || runtime.Principal.TokenID != 0 || runtime.Principal.Validate() != nil {
			t.Fatal("remote observation did not use the local operator boundary")
		}
		if _, ok := ctx.Deadline(); !ok {
			t.Fatal("operator context must be time bounded")
		}
		connectors.RegisterSensitiveValue(runtime.Secrets, "derived-wire-token")
		return map[string]any{
			"subject": prepared.Payload["sql"], "credential": nativeWorkflowSecret, "wire": "derived-wire-token",
			"from":  []map[string]any{{"name": nativeWorkflowSecret, "address": "derived-wire-token"}},
			"flags": []string{nativeWorkflowSecret, "derived-wire-token"},
		}, nil
	}
	call, err := fixture.runtime.Call(t.Context(), fixture.call)
	if err != nil || call.Request.Status != connectors.ResultApprovalPending || fixture.connector.previews.Load() != 0 || fixture.connector.dispatches.Load() != 0 {
		t.Fatalf("MCP submission must not read context or execute: %#v / %v", call.Request, err)
	}
	preview, err := fixture.runtime.ApprovalPreview(t.Context(), call.Request)
	if err != nil {
		t.Fatal(err)
	}
	proof := preview["operator_context"].(map[string]any)
	data := proof["data"].(map[string]any)
	if proof["status"] != "verified" || proof["request_id"] != call.Request.ID || proof["approval_context_hash"] != call.Request.ApprovalContextHash || data["subject"] != fixture.call.Input["sql"] {
		t.Fatalf("operator context identity or declared-input visibility changed: %#v", proof)
	}
	if strings.Contains(data["credential"].(string), nativeWorkflowSecret) || strings.Contains(data["wire"].(string), "derived-wire-token") {
		t.Fatal("operator context leaked stored or derived credentials")
	}
	encoded, err := json.Marshal(preview)
	if err != nil || strings.Contains(string(encoded), nativeWorkflowSecret) || strings.Contains(string(encoded), "derived-wire-token") {
		t.Fatal("typed address or flag slices bypassed credential redaction")
	}
	stored, err := fixture.store.GetActionRequest(t.Context(), call.Request.ID)
	if err != nil || stored.Preview["operator_context"] != nil || stored.Status != connectors.ResultApprovalPending || fixture.connector.dispatches.Load() != 0 {
		t.Fatalf("UI observation changed MCP-visible persistence or executed the mutation: %#v / %v", stored, err)
	}
	if _, err := fixture.runtime.DeclinePending(t.Context(), call.Request.ID, "deny smoke"); err != nil {
		t.Fatal(err)
	}
	terminal, _ := fixture.store.GetActionRequest(t.Context(), call.Request.ID)
	if _, err := fixture.runtime.ApprovalPreview(t.Context(), terminal); err != nil || fixture.connector.previews.Load() != 1 {
		t.Fatal("terminal request must not fetch remote context")
	}
}

func TestOperatorContextFailureStillMasksNewlyRegisteredCredentials(t *testing.T) {
	for _, scenario := range []string{"failure", "oversized_after_redaction"} {
		t.Run(scenario, func(t *testing.T) {
			fixture := newNativeWorkflowFixture(t, connectortargets.ActionPermissionApprovalRequired, connectors.RiskWrite)
			fixture.call.Input["sql"] = "select 'derived-wire-token'"
			fixture.connector.preview = func(_ context.Context, runtime connectors.RuntimeContext, _ connectors.PreparedAction) (map[string]any, error) {
				connectors.RegisterSensitiveValue(runtime.Secrets, "derived-wire-token")
				if scenario == "failure" {
					return nil, errors.New("derived-wire-token")
				}
				connectors.RegisterSensitiveValue(runtime.Secrets, "xyz")
				return map[string]any{"value": strings.Repeat("xyz ", maxOperatorApprovalContextBytes/5)}, nil
			}
			call, err := fixture.runtime.Call(t.Context(), fixture.call)
			if err != nil {
				t.Fatal(err)
			}
			preview, err := fixture.runtime.ApprovalPreview(t.Context(), call.Request)
			if err != nil || preview["operator_context"].(map[string]any)["status"] != "unavailable" {
				t.Fatalf("context must remain unavailable: %#v / %v", preview, err)
			}
			encoded, err := json.Marshal(preview)
			if err != nil || strings.Contains(string(encoded), "derived-wire-token") {
				t.Fatal("failed context read leaked its newly registered credential")
			}
		})
	}
}

func TestOperatorContextFailureRemainsDeclinableWithoutExecuting(t *testing.T) {
	for _, scenario := range []string{"failure", "oversized", "non_json", "changed_before", "changed_during", "declined_during"} {
		t.Run(scenario, func(t *testing.T) {
			fixture := newNativeWorkflowFixture(t, connectortargets.ActionPermissionApprovalRequired, connectors.RiskWrite)
			fixture.connector.preview = func(_ context.Context, _ connectors.RuntimeContext, _ connectors.PreparedAction) (map[string]any, error) {
				switch scenario {
				case "oversized":
					return map[string]any{"value": strings.Repeat("x", maxOperatorApprovalContextBytes+1)}, nil
				case "non_json":
					return map[string]any{"value": func() {}}, nil
				case "changed_during":
					fixture.runtime.mcpStarted = func() bool { return false }
					return map[string]any{"subject": "observed"}, nil
				case "declined_during":
					// Simulate a decision in another client without re-entering the delivery gate.
					_, err := fixture.database.ExecContext(t.Context(), `UPDATE connector_action_requests SET status = 'declined'`)
					return map[string]any{"subject": "observed"}, err
				default:
					return nil, errors.New(nativeWorkflowSecret)
				}
			}
			call, err := fixture.runtime.Call(t.Context(), fixture.call)
			if err != nil {
				t.Fatal(err)
			}
			if scenario == "changed_before" {
				fixture.runtime.mcpStarted = func() bool { return false }
			}
			preview, err := fixture.runtime.ApprovalPreview(t.Context(), call.Request)
			if err != nil || preview["operator_context"].(map[string]any)["status"] != "unavailable" || fixture.connector.dispatches.Load() != 0 {
				t.Fatalf("unverified context was accepted: %#v / %v", preview, err)
			}
			if scenario == "changed_before" && fixture.connector.previews.Load() != 0 {
				t.Fatal("authorization drift reached the remote context provider")
			}
			if scenario != "declined_during" {
				if _, err := fixture.runtime.DeclinePending(t.Context(), call.Request.ID, "operator denied"); err != nil {
					t.Fatalf("context failure prevented decline: %v", err)
				}
			}
		})
	}
}
