import type { ConnectorApproval } from "../../lib/gateway-contracts/security-contracts";

export function mailApprovalFixture(action = "delete_message"): ConnectorApproval {
  const ref = { folder: "INBOX", uidvalidity: 7, uid: 9 };
  const preview: Record<string, unknown> = {
    message_ref: ref,
    destination_folder: "Deleted",
    permanent_expunge: false,
    operator_context: {
      status: "verified",
      request_id: 81,
      approval_context_hash: "fixture-context",
      data: {
        message_ref: ref,
        subject: "Monthly status",
        from: [{ name: "Example Sender", address: "sender@example.test" }],
        to: [{ name: "Example Reader", address: "reader@example.test" }],
        cc: [],
        trust: "untrusted_external_content",
      },
    },
  };
  if (action === "send_message" || action === "reply_message") {
    Object.assign(preview, {
      from: "reader@example.test",
      to: ["recipient@example.test"],
      cc: [],
      bcc: [],
      subject: "Approval smoke test",
      text_body: "Only send this after approval.",
      has_html_alternative: false,
    });
    if (action === "reply_message") preview.source_message_ref = ref;
  }
  if (action === "search_messages" || action === "check_mailbox") Object.assign(preview, { folder: "INBOX", limit: 3, unread_only: true });
  return {
    id: 81,
    target_id: 4,
    profile_id: 5,
    target_ref: "mail:4:5",
    target_name: "Example mailbox",
    profile_label: "Mailbox",
    connector_kind: "mail",
    action_name: action,
    status: "approval_pending",
    approval_context_hash: "fixture-context",
    created_at: "2026-11-30T10:00:00Z",
    input: { message_ref: ref },
    preview,
    retry_policy: { class: "non_idempotent", guidance: "Do not retry automatically." },
  };
}
