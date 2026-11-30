import {
  connectorCredentialRows,
  firstTargetCredentialForm,
  standardSubmitLabel,
  createTargetProfileLifecycle,
  defaultTargetProfile,
} from "../_shared/target-profile-lifecycle";
import { mailProtocolsEnabled } from "./helpers";
import { mailProvider, mailProviderPresets, mailProviderFromEndpoints } from "./provider-presets";
import { mailOAuthSignature, mailOAuthProfileForm, mailSecretUpdates } from "./oauth/contracts";
import { folderNames, folderTargetSignature } from "./folders/contracts";
import type { MailCredentialForm, MailModelForm, MailProfile, MailProfileForm, MailTarget } from "./form-types";
import type { ConnectorDeleteDialog } from "../../editor/connector-editor-dialog-types";

const emptyMailCredentialForm: MailCredentialForm = {
  auth_provider: "password",
  oauth_client_id: "",
  oauth_client_secret: "",
  target_id: "",
  profile_label: "mailbox",
  mailbox_address: "",
  display_name: "",
  reply_to: "",
  imap_enabled: true,
  imap_username: "",
  imap_password: "",
  smtp_auth_mode: "disabled",
  smtp_username: "",
  smtp_password: "",
  allowed_read_folders: "INBOX",
  allowed_mutation_source_folders: "INBOX",
  allowed_mutation_destination_folders: "",
  sent_folder: "",
  archive_folder: "",
  trash_folder: "",
  risk_label: "mailbox access",
};
const lifecycle = createTargetProfileLifecycle<MailModelForm, MailCredentialForm, MailProfile, MailTarget>({
  connectorKind: "mail",
  connectorLabel: "Mail",
  targetPayload: (form) => ({ name: form.name, config: targetConfig(form) }),
  profilePayload: (form, { profile, operation }) => credentialPayload(form, operation.endsWith("create"), profile),
  beforeSave: ({ form, mode }) => {
    if (mode === "create" && mailProvider(form.provider_preset) === "outlook" && form.auth_provider !== "microsoft")
      throw new Error("Outlook.com requires Microsoft OAuth.");
    requireMailProtocol(form, "connector");
  },
  beforeSaveCredential: ({ form }) => requireMailProtocol(form, "credential"),
});

export const { credentialFormProps, deleteCredential, deleteTarget, save, saveCredential, test } = lifecycle;

export function emptyForm(): MailModelForm {
  const { imap, smtp } = mailProviderPresets.custom;
  return {
    connector_kind: "mail",
    name: "mailbox",
    connection_mode: "direct",
    transport_target_ref: "",
    imap_host: imap.host,
    imap_port: imap.port,
    imap_tls_mode: imap.tls,
    smtp_host: smtp.host,
    smtp_port: smtp.port,
    smtp_tls_mode: smtp.tls,
    allowed_recipient_domains: "",
    ...emptyMailCredentialForm,
  };
}

export function formFromTarget({ target, profile }: { target: MailTarget; profile?: MailProfile | null }): MailModelForm {
  const selectedProfile = defaultTargetProfile(target, profile);
  const result: MailModelForm = {
    connector_kind: "mail",
    profile_id: selectedProfile.id ? String(selectedProfile.id) : "",
    provider_preset: mailProviderFromEndpoints(target.config),
    name: target.name || "",
    connection_mode: target.config?.connection_mode || "direct",
    transport_target_ref: target.config?.transport_target_ref || "",
    imap_host: target.config?.imap_host || "",
    imap_port: target.config?.imap_port || 993,
    imap_tls_mode: target.config?.imap_tls_mode || "implicit_tls",
    smtp_host: target.config?.smtp_host || "",
    smtp_port: target.config?.smtp_port || 465,
    smtp_tls_mode: target.config?.smtp_tls_mode || "implicit_tls",
    allowed_recipient_domains: listText(target.config?.allowed_recipient_domains),
    ...credentialFormFromProfile(selectedProfile),
    oauth_target_id: Number(target.id) || undefined,
  };
  return { ...result, folder_saved_target_signature: folderTargetSignature(result) };
}

export function activeCredential() {
  return null;
}

export function syncForm({ form }: { form: MailModelForm }) {
  if (form.connector_kind !== "mail") return form;
  const next = { ...form };
  if (next.connection_mode === "direct") next.transport_target_ref = "";
  if (!next.imap_tls_mode) next.imap_tls_mode = "implicit_tls";
  if (!next.smtp_tls_mode) next.smtp_tls_mode = "implicit_tls";
  if (!next.smtp_auth_mode) next.smtp_auth_mode = "disabled";
  if (next.imap_enabled === false && next.smtp_auth_mode === "reuse_imap") next.smtp_auth_mode = "disabled";
  return next;
}

export function submitDisabled({ state, form }: { state: { state: string }; form: MailModelForm }) {
  return state.state === "saving" || !mailProtocolsEnabled(form);
}

export function submitLabel({ state, mode }: { state: { state: string }; mode: string }) {
  return standardSubmitLabel({ state, mode });
}

export function emptyCredentialState({ targets = [] }: { targets?: MailTarget[] } = {}) {
  return firstTargetCredentialForm(targets, "mail", emptyMailCredentialForm);
}

export function credentialStateFromRow({ row }: { row: { target_id: number; profile?: MailProfile } }) {
  return { form: { target_id: String(row.target_id || ""), ...credentialFormFromProfile(row.profile), oauth_target_id: row.target_id } };
}

export function credentialRows<Profile extends MailProfile, Target extends MailTarget & { profiles?: Profile[] }>({
  targets,
}: {
  targets: Target[];
}) {
  return connectorCredentialRows<Profile, Target, string[]>({
    targets,
    connectorKind: "mail",
    connectorLabel: "Mail",
    targetEndpoint,
    credentialMetadata,
  });
}

export function canEdit() {
  return true;
}

export function canDelete() {
  return true;
}

export function credentialHint() {
  return null;
}

export function targetEndpoint({ target }: { target: MailTarget }) {
  const mode = target.config?.connection_mode === "over_ssh" ? "over ssh" : "direct";
  return `IMAP ${target.config?.imap_host || "host"}:${target.config?.imap_port || 993} · SMTP ${target.config?.smtp_host || "host"}:${target.config?.smtp_port || 465} · ${mode}`;
}

export function targetDisplayName({ target }: { target?: MailTarget | null }) {
  return target?.target_name || target?.name || "Mail target";
}

export function targetSubtitle({ target }: { target: MailTarget }) {
  return targetEndpoint({ target });
}

export function targetProfileLabel({ target }: { target?: MailTarget | null }) {
  return target?.profile_label || "mailbox";
}

export function usesLiveConsole() {
  return false;
}

export function recoverableRunningActions() {
  return [];
}

export function deleteDialog({ target }: { target?: MailTarget | null }): ConnectorDeleteDialog {
  return {
    title: target ? `Delete ${target.name}` : "Delete connector",
    description: "Remove this Mail connector target, credential profiles, and token action permissions from aipermission.",
    details: [
      { label: "Connector", value: target?.name },
      { label: "Reference", value: target ? `${target.connector_kind}:${target.id}` : "" },
    ],
    notice: "This removes local connector configuration. It does not delete mailbox messages or change the mail server.",
    actions: [
      { label: "Cancel", action: "close", variant: "outline" },
      { label: "Delete connector", pendingLabel: "Deleting...", removeKey: false },
    ],
  };
}

export function operationFromError() {
  return null;
}

function targetConfig(form: MailModelForm) {
  return {
    connection_mode: form.connection_mode || "direct",
    transport_target_ref: form.connection_mode === "over_ssh" ? form.transport_target_ref || "" : "",
    imap_host: form.imap_host,
    imap_port: Number(form.imap_port) || 993,
    imap_tls_mode: form.imap_tls_mode || "implicit_tls",
    smtp_host: form.smtp_host,
    smtp_port: Number(form.smtp_port) || 465,
    smtp_tls_mode: form.smtp_tls_mode || "implicit_tls",
    allowed_recipient_domains: lineList(form.allowed_recipient_domains),
  };
}

function requireMailProtocol(form: Pick<MailProfileForm, "imap_enabled" | "smtp_auth_mode">, resource: string) {
  if (!mailProtocolsEnabled(form)) throw new Error(`Enable IMAP or SMTP before saving this Mail ${resource}.`);
}

function credentialPayload(form: MailProfileForm, creating: boolean, existing: MailProfile | null = null) {
  const payload = {
    kind: form.auth_provider && form.auth_provider !== "password" ? "oauth2" : "password",
    label: form.profile_label,
    public: {
      mailbox_address: form.mailbox_address,
      ...(form.auth_provider && form.auth_provider !== "password"
        ? { auth_provider: form.auth_provider, oauth_client_id: form.oauth_client_id || "" }
        : {}),
      display_name: form.display_name || "",
      reply_to: form.reply_to || "",
      imap_enabled: Boolean(form.imap_enabled),
      smtp_auth_mode: form.smtp_auth_mode || "disabled",
      allowed_read_folders: folderNames(form.allowed_read_folders),
      allowed_mutation_source_folders: folderNames(form.allowed_mutation_source_folders),
      allowed_mutation_destination_folders: folderNames(form.allowed_mutation_destination_folders),
      sent_folder: form.sent_folder || "",
      archive_folder: form.archive_folder || "",
      trash_folder: form.trash_folder || "",
    },
    risk_label: form.risk_label || "mailbox access",
  };
  const secret = mailSecretUpdates(form, existing, payload.kind);
  return creating || Object.keys(secret).length > 0 || (existing && existing.kind !== payload.kind) ? { ...payload, secret } : payload;
}

function credentialFormFromProfile(profile: Partial<MailProfile> = {}): MailProfileForm {
  const result: MailProfileForm = {
    ...mailOAuthProfileForm(profile),
    profile_label: profile.label || "mailbox",
    mailbox_address: profile.public?.mailbox_address || "",
    display_name: profile.public?.display_name || "",
    reply_to: profile.public?.reply_to || "",
    imap_enabled: profile.public?.imap_enabled !== false,
    imap_username: "",
    imap_password: "",
    smtp_auth_mode: profile.public?.smtp_auth_mode || "disabled",
    smtp_username: "",
    smtp_password: "",
    allowed_read_folders: listText(lineList(profile.public?.allowed_read_folders || ["INBOX"])),
    allowed_mutation_source_folders: listText(lineList(profile.public?.allowed_mutation_source_folders || ["INBOX"])),
    allowed_mutation_destination_folders: listText(lineList(profile.public?.allowed_mutation_destination_folders || [])),
    sent_folder: profile.public?.sent_folder || "",
    archive_folder: profile.public?.archive_folder || "",
    trash_folder: profile.public?.trash_folder || "",
    risk_label: profile.risk_label || "mailbox access",
  };
  return { ...result, oauth_saved_signature: mailOAuthSignature(result) };
}

function lineList(value: unknown) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value || "")
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function listText(value: unknown) {
  return Array.isArray(value) ? value.join("\n") : String(value || "");
}

function credentialMetadata(profile: MailProfile) {
  const items = [];
  if (profile.public?.mailbox_address) items.push(`mailbox: ${profile.public.mailbox_address}`);
  items.push(profile.public?.imap_enabled === false ? "IMAP disabled" : "IMAP enabled");
  items.push(`SMTP: ${profile.public?.smtp_auth_mode || "disabled"}`);
  if (profile.risk_label) items.push(`risk: ${profile.risk_label}`);
  return items;
}
