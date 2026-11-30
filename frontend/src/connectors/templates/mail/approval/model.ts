import { addressLabel, messageRefKey } from "../helpers";
import { readMailMessage, readMailRecord } from "../message-output";
import type { MailMessage } from "../message-types";
import type { ConnectorApproval } from "../../../../lib/gateway-contracts/security-contracts";

type Spec = { title: string; source?: boolean; outgoing?: boolean; destination?: boolean; query?: boolean };
const specs: Readonly<Record<string, Spec>> = Object.freeze({
  delete_message: { title: "Move message to Trash", source: true, destination: true },
  archive_message: { title: "Archive message", source: true, destination: true },
  move_message: { title: "Move message", source: true, destination: true },
  mark_read: { title: "Mark message as read", source: true },
  mark_unread: { title: "Mark message as unread", source: true },
  get_message: { title: "Read message", source: true },
  list_attachments: { title: "List attachment metadata", source: true },
  reply_message: { title: "Reply to email", source: true, outgoing: true },
  send_message: { title: "Send email", outgoing: true },
  list_folders: { title: "List mailbox folders" },
  check_mailbox: { title: "Check mailbox", query: true },
  search_messages: { title: "Search messages", query: true },
});
export type ApprovalRow = readonly [string, string];
export type MailApprovalView = {
  ready: boolean;
  title: string;
  rows: ApprovalRow[];
  message: MailMessage | null;
  textBody?: string;
  formattedBody?: string;
  error?: string;
};
const invalid = "This mail approval could not be verified. Close and reopen it before running; declining remains available.";

export function mailApprovalView(approval: ConnectorApproval): MailApprovalView {
  const spec = Object.hasOwn(specs, approval.action_name) ? specs[approval.action_name] : null;
  const view: MailApprovalView = { ready: false, title: spec?.title || "Mail approval", rows: [], message: null };
  if (approval.connector_kind !== "mail" || !spec) return { ...view, error: invalid };
  const preview = readMailRecord(approval.preview);
  try {
    if (spec.source) {
      const message = verifiedMessage(approval, preview);
      if (!message) throw new Error(invalid);
      view.message = message;
      view.rows.push(["Source folder", text(readMailRecord(message.message_ref).folder)]);
    }
    if (spec.outgoing) describeOutgoing(view, preview);
    if (spec.destination) view.rows.push(["Destination", requiredText(preview.destination_folder)]);
    if (approval.action_name === "delete_message") {
      if (preview.permanent_expunge !== false) throw new Error(invalid);
      view.rows.push(["Permanent deletion", "No"]);
    }
    if (spec.query) {
      view.rows.push(["Folder", requiredText(preview.folder)]);
      if (!Number.isSafeInteger(preview.limit) || Number(preview.limit) < 1 || Number(preview.limit) > 100) throw new Error(invalid);
      view.rows.push(["Maximum messages", String(preview.limit)]);
      if (typeof preview.unread_only !== "boolean") throw new Error(invalid);
      view.rows.push(["Messages", preview.unread_only ? "Unread only" : "All"]);
      for (const [field, label] of [
        ["sender", "Sender"],
        ["recipient", "Recipient"],
        ["subject", "Subject"],
        ["since", "Since"],
        ["before", "Before"],
      ] as const) {
        if (preview[field]) view.rows.push([label, requiredText(preview[field])]);
      }
    }
    view.ready = true;
  } catch {
    view.error = invalid;
  }
  return view;
}

function describeOutgoing(view: MailApprovalView, preview: Record<string, unknown>) {
  view.rows.push(["From", requiredText(preview.from)], ["To", recipients(preview.to, true)]);
  for (const [field, label] of [
    ["cc", "CC"],
    ["bcc", "BCC"],
  ] as const) {
    const value = recipients(preview[field], false);
    if (value) view.rows.push([label, value]);
  }
  view.rows.push(["Subject", requiredText(preview.subject)]);
  if (typeof preview.text_body !== "string" || preview.text_body.length === 0) throw new Error(invalid);
  view.textBody = preview.text_body;
  if (typeof preview.has_html_alternative !== "boolean") throw new Error(invalid);
  if (preview.has_html_alternative && typeof preview.formatted_text_matches_fallback !== "boolean") throw new Error(invalid);
  if (preview.has_html_alternative === true && preview.formatted_text_matches_fallback === false) {
    if (typeof preview.formatted_text_body !== "string") throw new Error(invalid);
    view.formattedBody = preview.formatted_text_body;
  }
}

function verifiedMessage(approval: ConnectorApproval, preview: Record<string, unknown>): MailMessage | null {
  const proof = readMailRecord(preview.operator_context);
  if (
    proof.status !== "verified" ||
    proof.request_id !== approval.id ||
    !approval.approval_context_hash ||
    proof.approval_context_hash !== approval.approval_context_hash
  )
    return null;
  const data = readMailRecord(proof.data);
  const ref = readMailRecord(data.message_ref);
  const expected = preview.source_message_ref || preview.message_ref;
  if (
    data.trust !== "untrusted_external_content" ||
    typeof ref.folder !== "string" ||
    !ref.folder ||
    !positiveUID(ref.uid) ||
    !positiveUID(ref.uidvalidity) ||
    messageRefKey(ref) !== messageRefKey(expected)
  )
    return null;
  if (typeof data.subject !== "string" || !validAddresses(data.from) || !validAddresses(data.to) || !validAddresses(data.cc)) return null;
  return readMailMessage(data);
}

function validAddresses(value: unknown) {
  return (
    Array.isArray(value) &&
    value.length <= 20 &&
    value.every((entry: unknown) => {
      const address = readMailRecord(entry);
      return typeof address.name === "string" && typeof address.address === "string";
    })
  );
}

function positiveUID(value: unknown) {
  return Number.isSafeInteger(value) && Number(value) > 0 && Number(value) <= 4294967295;
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

function requiredText(value: unknown) {
  if (typeof value !== "string" || !value.trim()) throw new Error(invalid);
  return value;
}

function recipients(value: unknown, required: boolean) {
  if (!Array.isArray(value) || value.length > 20 || !value.every((entry: unknown) => typeof entry === "string" && entry.trim()))
    throw new Error(invalid);
  if (required && value.length === 0) throw new Error(invalid);
  return value.join(", ");
}

export function messageApprovalRows(message: MailMessage): ApprovalRow[] {
  const rows: ApprovalRow[] = [
    ["From", message.from?.length ? addressLabel(message.from) : "(not provided)"],
    ["To", message.to?.length ? addressLabel(message.to) : "(not provided)"],
    ["Subject", message.subject || "(no subject)"],
  ];
  if (message.cc?.length) rows.push(["CC", addressLabel(message.cc)]);
  return rows;
}
