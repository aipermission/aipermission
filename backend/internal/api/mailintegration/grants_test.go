package mailintegration_test

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/aipermission/aipermission/backend/internal/connectors"
	"github.com/aipermission/aipermission/backend/internal/mcpconnector"
	"github.com/aipermission/aipermission/backend/internal/vaultrequests"
)

func TestMCPMailReaderDoesNotInheritOtherAuthority(t *testing.T) {
	f := newFixture(t)
	reader := f.token(t, "inbox-only")
	f.grant(t, reader.ID, "check_mailbox", "always_run")
	allowed := mcpconnector.ActionCallRequest{TargetRef: ref(f.target), ActionName: "check_mailbox", IdempotencyKey: "allowed-mail-check"}
	if result := f.call(t, reader.TokenValue, http.MethodPost, callPath, allowed); result.Status != "completed" {
		t.Fatal("reader's granted action did not run")
	}
	key := decode[struct{ ID int64 }](t, f.request(t, http.MethodPost, "/api/connectors/ssh/credentials", "", map[string]any{
		"name": "Fixture key", "key_type": "ed25519",
	}, http.StatusCreated))
	ssh := f.createTarget(t, "ssh", map[string]any{"host": "ssh.example.test"}, map[string]any{
		"kind": "private_key", "label": "SSH profile", "public": map[string]any{"username": "fixture", "ssh_key_id": key.ID},
	})
	pg := f.createTarget(t, "postgres", map[string]any{"host": "postgres.example.test", "database": "fixture"}, map[string]any{
		"kind": "username_password", "label": "SQL profile", "public": map[string]any{"username": "fixture"},
		"secret": map[string]any{"password": "fixture-db-only"},
	})
	for _, denied := range []struct{ target, action string }{
		{ref(f.target), "send_message"}, {ref(f.target), "reply_message"}, {ref(f.target), "mark_read"}, {ref(f.target), "mark_unread"},
		{ref(f.target), "move_message"}, {ref(f.target), "archive_message"}, {ref(f.target), "delete_message"},
		{ref(ssh), "exec"}, {ref(ssh), "upload_file"}, {ref(pg), "query_readonly"},
	} {
		t.Run(denied.action, func(t *testing.T) {
			call := mcpconnector.ActionCallRequest{TargetRef: denied.target, ActionName: denied.action, IdempotencyKey: "denied-" + denied.action}
			f.request(t, http.MethodPost, callPath, reader.TokenValue, call, http.StatusNotFound)
		})
	}
	if f.mail.dispatches.Load() != 1 {
		t.Fatal("an ungranted mail write reached dispatch")
	}
	assertMailReaderCannotUpload(t, f, reader.TokenValue, ref(ssh))
	assertMailReaderVaultIsolation(t, f, reader.TokenValue, ref(ssh))
}

func assertMailReaderCannotUpload(t *testing.T, f *fixture, token, sshRef string) {
	t.Helper()
	var body bytes.Buffer
	payload := []byte("fixture")
	writer := multipart.NewWriter(&body)
	metadata, err := writer.CreateFormField("metadata")
	if err != nil {
		t.Fatal(err)
	}
	if err := json.NewEncoder(metadata).Encode(map[string]any{
		"target_ref": sshRef, "action_name": "upload_file", "idempotency_key": "ungranted-upload",
		"reason": "Verify the inbox token cannot stage a file.",
		"manifest": connectors.FileUploadManifest{FileName: "fixture.txt", RemotePath: "/tmp/fixture.txt",
			SizeBytes: int64(len(payload)), ChecksumSHA256: fmt.Sprintf("%x", sha256.Sum256(payload))},
	}); err != nil {
		t.Fatal(err)
	}
	file, err := writer.CreateFormFile("file", "fixture.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := file.Write(payload); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequestWithContext(t.Context(), http.MethodPost, "http://localhost:8080/api/mcp/connector-actions/upload", &body)
	r.RemoteAddr = "127.0.0.1:12345"
	r.Header.Set("X-API-Key", token)
	r.Header.Set("Content-Type", writer.FormDataContentType())
	response := httptest.NewRecorder()
	f.handler.ServeHTTP(response, r)
	if response.Code != http.StatusNotFound {
		t.Fatalf("multipart upload was not denied at target scope: %d", response.Code)
	}
}

func assertMailReaderVaultIsolation(t *testing.T, f *fixture, token, sshRef string) {
	t.Helper()
	item := decode[struct{ ID int64 }](t, f.request(t, http.MethodPost, "/api/vault-items", "", map[string]any{
		"name": "FIXTURE_MAIL_VAULT_ITEM", "owner_project_id": f.target.ProjectID, "secret_type": "generic_secret",
		"value": "fixture-value", "source": "imported",
	}, http.StatusCreated))
	projectRef := fmt.Sprintf("id:%d", f.target.ProjectID)
	list := f.request(t, http.MethodGet, "/api/mcp/vault-items?project_ref="+projectRef, token, nil, http.StatusOK)
	items := decode[struct{ Items []any }](t, list)
	if len(items.Items) != 0 {
		t.Fatal("mail reader received ungranted Vault metadata")
	}
	for action, input := range map[string]map[string]any{
		vaultrequests.ActionGenerateItem: {"name": "FIXTURE_MAIL_GENERATE", "secret_type": "generic_secret", "generator_kind": "random_token"},
		vaultrequests.ActionRestartSession: {"target_ref": sshRef, "items": []map[string]any{
			{"item_id": item.ID, "source_project_id": f.target.ProjectID},
		}},
	} {
		result := f.request(t, http.MethodPost, "/api/mcp/vault-actions/call", token, vaultrequests.MCPActionCallRequest{
			ProjectRef: projectRef, ActionName: action, IdempotencyKey: "ungranted-mail-vault-" + action,
			Input: input, Reason: "Verify an inbox-only grant permits no Vault write.",
		}, http.StatusBadRequest)
		if !strings.Contains(result.Body.String(), "project capability not found") {
			t.Fatalf("Vault request %s was not rejected at the project capability boundary", action)
		}
	}
}

func TestMCPMailPromptBindsDraftAndRejectsDrift(t *testing.T) {
	f := newFixture(t)
	sender := f.token(t, "mail-sender")
	f.grant(t, sender.ID, "reply_message", "approval_required")
	source := map[string]any{"folder": "INBOX", "uidvalidity": 7, "uid": 8}
	call := mcpconnector.ActionCallRequest{
		TargetRef: ref(f.target), ActionName: "reply_message", IdempotencyKey: "mail-draft", Reason: "Submit fixture draft for local review.",
		Input: map[string]any{"to": []string{"to@example.test"}, "cc": []string{"visible@example.test"}, "bcc": []string{"copy@example.test"},
			"subject": "Sample", "text_body": "Fixture draft text", "message_ref": source},
	}
	notAllowed := call
	notAllowed.IdempotencyKey = "denied-recipient"
	notAllowed.Input = map[string]any{
		"to": []string{"reply@not-allowed.test"}, "subject": "Sample", "text_body": "Fixture draft text", "message_ref": source,
	}
	f.request(t, http.MethodPost, callPath, sender.TokenValue, notAllowed, http.StatusBadRequest)
	pending := f.call(t, sender.TokenValue, http.MethodPost, callPath, call)
	if pending.RequestID < 1 || pending.Status != "approval_pending" || f.mail.dispatches.Load() != 0 {
		t.Fatal("send was not held for approval")
	}
	path := fmt.Sprintf("/api/connector-action-approvals/%d", pending.RequestID)
	original := assertDraftPreview(t, f, path, "<copy@example.test>")
	for field, replacement := range map[string]any{
		"to": []string{"other@example.test"}, "bcc": []string{"other@example.test"}, "text_body": "Different text",
		"message_ref": map[string]any{"folder": "INBOX", "uidvalidity": 7, "uid": 9},
	} {
		original := call.Input[field]
		call.Input[field] = replacement
		f.request(t, http.MethodPost, callPath, sender.TokenValue, call, http.StatusConflict)
		call.Input[field] = original
	}
	call.IdempotencyKey = "separate-mail-draft"
	call.Input["bcc"] = []string{"other@example.test"}
	next := f.call(t, sender.TokenValue, http.MethodPost, callPath, call)
	if next.Status != "approval_pending" || next.RequestID == pending.RequestID {
		t.Fatal("new key did not require a new approval")
	}
	nextPath := fmt.Sprintf("/api/connector-action-approvals/%d", next.RequestID)
	approved := assertDraftPreview(t, f, nextPath, "<other@example.test>")
	f.request(t, http.MethodPost, nextPath+"/run", "", map[string]any{"approval_context_hash": approved}, http.StatusOK)
	assertApprovedReply(t, f, sender.TokenValue, call, next.RequestID)
	f.grant(t, sender.ID, "reply_message", "blocked")
	f.request(t, http.MethodPost, path+"/run", "", map[string]any{"approval_context_hash": original}, http.StatusConflict)
	if f.mail.dispatches.Load() != 1 {
		t.Fatal("a replay or stale approval dispatched another email")
	}
}

func assertDraftPreview(t *testing.T, f *fixture, path, bcc string) string {
	t.Helper()
	detail := decode[struct {
		Hash    string `json:"approval_context_hash"`
		Preview struct {
			To       []string             `json:"to"`
			CC       []string             `json:"cc"`
			BCC      []string             `json:"bcc"`
			TextBody string               `json:"text_body"`
			Source   struct{ UID uint32 } `json:"source_message_ref"`
		} `json:"preview"`
	}](t, f.request(t, http.MethodGet, path, "", nil, http.StatusOK))
	if detail.Hash == "" || !reflect.DeepEqual(detail.Preview.To, []string{"<to@example.test>"}) ||
		!reflect.DeepEqual(detail.Preview.CC, []string{"<visible@example.test>"}) ||
		!reflect.DeepEqual(detail.Preview.BCC, []string{bcc}) || detail.Preview.Source.UID != 8 || detail.Preview.TextBody != "Fixture draft text" {
		t.Fatal("local approval preview differs from the exact prepared draft")
	}
	return detail.Hash
}

func assertApprovedReply(t *testing.T, f *fixture, token string, call mcpconnector.ActionCallRequest, id int64) {
	t.Helper()
	select {
	case action := <-f.mail.approved:
		if !reflect.DeepEqual(action.Payload["to"], []string{"<to@example.test>"}) ||
			!reflect.DeepEqual(action.Payload["cc"], []string{"<visible@example.test>"}) ||
			!reflect.DeepEqual(action.Payload["bcc"], []string{"<other@example.test>"}) ||
			action.Payload["text_body"] != "Fixture draft text" {
			t.Fatal("the executed reply did not match the approved recipients and body")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("approved reply did not reach dispatch")
	}
	deadline := time.Now().Add(3 * time.Second)
	for {
		replay := f.call(t, token, http.MethodPost, callPath, call)
		if replay.Status != "running" || time.Now().After(deadline) {
			output, _ := replay.Output.(map[string]any)
			if replay.Status != "outcome_unknown" || !replay.Replayed || replay.RequestID != id ||
				output["submission_status"] != "submission_unknown" || output["retry_safe"] != false ||
				!strings.Contains(replay.AssistantHint, "Do not retry") {
				t.Fatal("stored ambiguous send did not preserve the original outcome and retry policy")
			}
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
}
