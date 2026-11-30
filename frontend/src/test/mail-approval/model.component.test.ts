import { expect, it } from "vitest";
import { mailApprovalView, messageApprovalRows } from "../../connectors/templates/mail/approval/model";
import { mailApprovalFixture } from "./fixtures";

it("requires exact server context for every source-message action", () => {
  for (const action of [
    "delete_message",
    "archive_message",
    "move_message",
    "mark_read",
    "mark_unread",
    "get_message",
    "list_attachments",
    "reply_message",
  ]) {
    const view = mailApprovalView(mailApprovalFixture(action));
    expect(view.ready).toBe(true);
    expect(view.message?.subject).toBe("Monthly status");
    expect(messageApprovalRows(view.message!)).toContainEqual(["From", "Example Sender <sender@example.test>"]);
  }
  const empty = messageApprovalRows({ subject: "", from: [], to: [], cc: [{ name: "Copy", address: "copy@example.test" }] });
  expect(empty).toContainEqual(["From", "(not provided)"]);
  expect(empty).toContainEqual(["To", "(not provided)"]);
  expect(empty).toContainEqual(["Subject", "(no subject)"]);
  expect(empty).toContainEqual(["CC", "Copy <copy@example.test>"]);
});

it("never accepts a stale, cross-request, untrusted or incomplete message observation", () => {
  for (const change of [
    { status: "unavailable" },
    { request_id: 82 },
    { approval_context_hash: "other" },
    { data: {} },
    { data: { trust: "trusted" } },
  ]) {
    const item = mailApprovalFixture();
    item.preview = { ...item.preview, operator_context: { ...(item.preview?.operator_context as object), ...change } };
    expect(mailApprovalView(item).ready).toBe(false);
  }
  for (const change of [
    { message_ref: { folder: "Archive", uidvalidity: 7, uid: 9 } },
    { message_ref: { folder: "INBOX", uidvalidity: 8, uid: 9 } },
    { message_ref: { folder: "INBOX", uidvalidity: 7, uid: 10 } },
    { message_ref: { folder: "", uidvalidity: 7, uid: 9 } },
    { message_ref: { folder: "INBOX", uidvalidity: 7, uid: 0 } },
    { message_ref: { folder: "INBOX", uidvalidity: 7, uid: 4294967296 } },
    { subject: 1 },
    { from: null },
    { to: [{ name: "x", address: 1 }] },
    { cc: Array.from({ length: 21 }, () => ({ name: "x", address: "x@example.test" })) },
  ]) {
    const item = mailApprovalFixture();
    const proof = item.preview?.operator_context as Record<string, unknown>;
    proof.data = { ...(proof.data as object), ...change };
    expect(mailApprovalView(item).ready).toBe(false);
  }
  for (const change of [
    { connector_kind: "postgres" },
    { action_name: "__proto__" },
    { action_name: "unknown" },
    { approval_context_hash: undefined },
  ]) {
    expect(mailApprovalView({ ...mailApprovalFixture(), ...change }).ready).toBe(false);
  }
  for (const preview of [{}, { permanent_expunge: true }, { destination_folder: "" }]) {
    const item = mailApprovalFixture();
    item.preview = Object.keys(preview).length ? { ...item.preview, ...preview } : undefined;
    expect(mailApprovalView(item).ready).toBe(false);
  }
});

it("shows complete outbound recipients and both differing plain-text alternatives", () => {
  const item = mailApprovalFixture("send_message");
  item.preview = {
    ...item.preview,
    cc: ["copy@example.test"],
    bcc: ["private-copy@example.test"],
    has_html_alternative: true,
    formatted_text_matches_fallback: false,
    formatted_text_body: "Additional formatted content",
  };
  const view = mailApprovalView(item);
  expect(view.ready).toBe(true);
  expect(view.rows).toContainEqual(["BCC", "private-copy@example.test"]);
  expect(view.rows).toContainEqual(["CC", "copy@example.test"]);
  expect(view.textBody).toBe("Only send this after approval.");
  expect(view.formattedBody).toBe("Additional formatted content");
  const matching = mailApprovalView({ ...item, preview: { ...item.preview, formatted_text_matches_fallback: true } });
  expect(matching.ready).toBe(true);
  expect(matching.formattedBody).toBeUndefined();
  const empty = mailApprovalView({ ...item, preview: { ...item.preview, formatted_text_body: "" } });
  expect(empty.ready).toBe(true);
  expect(empty.formattedBody).toBe("");
  expect(mailApprovalView({ ...item, preview: { ...item.preview, text_body: "\n" } }).ready).toBe(true);
  for (const bad of [
    { to: [] },
    { to: [1] },
    { cc: null },
    { bcc: Array(21).fill("x@example.test") },
    { subject: "" },
    { text_body: null },
    { text_body: "" },
    { from: 1 },
    { has_html_alternative: undefined },
    { formatted_text_matches_fallback: undefined },
    { formatted_text_body: null },
  ]) {
    expect(mailApprovalView({ ...item, preview: { ...item.preview, ...bad } }).ready).toBe(false);
  }
});

it("describes bounded query approvals without fetching message context", () => {
  expect(mailApprovalView(mailApprovalFixture("list_folders")).ready).toBe(true);
  const item = mailApprovalFixture("search_messages");
  item.preview = {
    ...item.preview,
    unread_only: false,
    sender: "sender@example.test",
    recipient: "reader@example.test",
    subject: "Status",
    since: "2026-11-29",
    before: "2026-12-01",
  };
  const view = mailApprovalView(item);
  expect(view.ready).toBe(true);
  expect(view.rows).toContainEqual(["Messages", "All"]);
  expect(mailApprovalView(mailApprovalFixture("check_mailbox")).rows).toContainEqual(["Messages", "Unread only"]);
  for (const bad of [{ limit: 0 }, { limit: 101 }, { limit: 1.5 }, { unread_only: null }, { sender: {} }, { folder: null }]) {
    expect(mailApprovalView({ ...item, preview: { ...item.preview, ...bad } }).ready).toBe(false);
  }
});
