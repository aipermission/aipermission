import { mailOAuthCallbackPath, mailOAuthPendingKey } from "./contracts";

export type MailOAuthCallback = { code: string; state: string; rejected: boolean };

export function captureMailOAuthCallback(): MailOAuthCallback | null {
  if (window.location.pathname !== mailOAuthCallbackPath) return null;
  const query = new URLSearchParams(window.location.search);
  window.history.replaceState(window.history.state, "", mailOAuthCallbackPath);
  const code = query.get("code") || "";
  const state = query.get("state") || "";
  return {
    code: code.length <= 16384 && !/[\r\n]/.test(code) ? code : "",
    state: /^[A-Za-z0-9_-]{43}$/.test(state) ? state : "",
    rejected: query.has("error") || query.getAll("code").length !== 1 || query.getAll("state").length !== 1,
  };
}

export function consumeMailOAuthPending(callback: MailOAuthCallback, workspace: string) {
  const raw = sessionStorage.getItem(mailOAuthPendingKey);
  sessionStorage.removeItem(mailOAuthPendingKey);
  if (!raw || raw.length > 2048 || callback.rejected || !callback.code || !callback.state)
    throw new Error("Mail sign-in was declined, expired, or is missing its original browser tab. Start sign-in again.");
  const value: unknown = JSON.parse(raw);
  if (
    !value ||
    typeof value !== "object" ||
    !("state" in value) ||
    value.state !== callback.state ||
    !("workspace" in value) ||
    !workspace ||
    value.workspace !== workspace ||
    !("targetID" in value) ||
    !Number.isSafeInteger(value.targetID) ||
    Number(value.targetID) < 1 ||
    !("profileID" in value) ||
    !Number.isSafeInteger(value.profileID) ||
    Number(value.profileID) < 1 ||
    !("expiresAt" in value) ||
    typeof value.expiresAt !== "number" ||
    !Number.isFinite(value.expiresAt) ||
    value.expiresAt <= Date.now()
  )
    throw new Error("Mail sign-in no longer belongs to the current database or mailbox. Start sign-in again.");
  return { targetID: Number(value.targetID), profileID: Number(value.profileID) };
}
