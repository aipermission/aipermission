import type { MailProfileForm, MailProfile, MailLoginSecrets } from "../form-types";
import type { ConnectorFieldChange } from "../../_shared/connector-form-types";

export const mailOAuthCallbackPath = "/mail/oauth/callback";
export const mailOAuthPendingKey = "aipermission.mail.oauth.pending.v1";

export function setMailAuthentication(provider: string, smtpMode: string, onChange: ConnectorFieldChange<MailProfileForm>) {
  onChange("auth_provider", provider);
  onChange("oauth_client_secret", "");
  if (provider === "password") return;
  onChange("imap_enabled", true);
  if (smtpMode === "separate") onChange("smtp_auth_mode", "disabled");
}

export function mailSecretUpdates(form: MailProfileForm, existing: MailProfile | null, kind: string): MailLoginSecrets {
  const secret: MailLoginSecrets = {};
  const loginFields = ["imap_username", "imap_password", "smtp_username", "smtp_password"] as const;
  if (existing && existing.kind !== kind) {
    for (const field of [...loginFields, "oauth_client_secret"] as const) secret[field] = null;
  }
  if (kind === "oauth2") {
    if (existing && (existing.public?.auth_provider !== form.auth_provider || existing.public?.oauth_client_id !== form.oauth_client_id))
      secret.oauth_client_secret = null;
    if (form.auth_provider === "google" && form.oauth_client_secret) secret.oauth_client_secret = form.oauth_client_secret;
  } else {
    for (const field of loginFields) if (form[field]) secret[field] = form[field];
  }
  return secret;
}

export function mailOAuthProfileForm(profile: Partial<MailProfile>) {
  return {
    auth_provider: profile.kind === "oauth2" ? profile.public?.auth_provider || "" : "password",
    oauth_client_id: profile.public?.oauth_client_id || "",
    oauth_client_secret: "",
    oauth_profile_id: profile.id,
  };
}

export function mailOAuthSignature(form: MailProfileForm) {
  return JSON.stringify([
    form.auth_provider || "password",
    form.oauth_client_id || "",
    form.mailbox_address,
    form.imap_enabled,
    form.smtp_auth_mode,
  ]);
}

export function mailOAuthStatus(value: unknown): string {
  if (
    !value ||
    typeof value !== "object" ||
    !("status" in value) ||
    !["connected", "disconnected", "refreshing"].includes(String(value.status))
  )
    throw new Error("Invalid Mail OAuth status response.");
  return String(value.status);
}

export function mailOAuthAuthorization(value: unknown, provider: string, clientID: string, origin: string) {
  if (
    !["google", "microsoft"].includes(provider) ||
    !value ||
    typeof value !== "object" ||
    !("authorization_url" in value) ||
    typeof value.authorization_url !== "string" ||
    !("expires_at" in value) ||
    typeof value.expires_at !== "string"
  )
    throw new Error("Invalid Mail OAuth authorization response.");
  const url = new URL(value.authorization_url);
  const expected =
    provider === "google"
      ? "https://accounts.google.com/o/oauth2/v2/auth"
      : "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize";
  const query = url.searchParams;
  const state = query.get("state") || "";
  const expiry = Date.parse(value.expires_at);
  if (
    url.origin + url.pathname !== expected ||
    url.username ||
    url.password ||
    url.hash ||
    query.get("redirect_uri") !== origin + mailOAuthCallbackPath ||
    query.get("client_id") !== clientID ||
    query.get("response_type") !== "code" ||
    query.get("code_challenge_method") !== "S256" ||
    !/^[A-Za-z0-9_-]{43}$/.test(query.get("code_challenge") || "") ||
    !/^[A-Za-z0-9_-]{43}$/.test(state) ||
    !Number.isFinite(expiry) ||
    expiry <= Date.now() ||
    expiry > Date.now() + 6 * 60_000
  )
    throw new Error("Mail OAuth authorization was changed or expired. Start sign-in again.");
  return { url: url.toString(), state, expiry };
}
