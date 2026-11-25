import { beforeEach, expect, it } from "vitest";
import { captureConnectorBrowserCallback } from "../../connectors/templates/browser-callback-registry";
import { browserCallback } from "../../connectors/templates/mail/browser-callback";
import { mailSecretUpdates } from "../../connectors/templates/mail/oauth/contracts";
import { emptyForm } from "../../connectors/templates/mail/model";
import { captureMailOAuthCallback, consumeMailOAuthPending } from "../../connectors/templates/mail/oauth/callback-state";
import {
  mailOAuthAuthorization,
  mailOAuthCallbackPath,
  mailOAuthPendingKey,
  mailOAuthStatus,
} from "../../connectors/templates/mail/oauth/contracts";

const state = "s".repeat(43);

it("clears incompatible credentials instead of merging old passwords or another application secret", () => {
  const oldPassword = { id: 2, label: "Mailbox", kind: "password", public: {} };
  const form = { ...emptyForm(), auth_provider: "google", oauth_client_id: "new-client" };
  expect(mailSecretUpdates(form, oldPassword, "oauth2")).toEqual({
    imap_username: null,
    imap_password: null,
    smtp_username: null,
    smtp_password: null,
    oauth_client_secret: null,
  });
  const oldGoogle = { ...oldPassword, kind: "oauth2", public: { auth_provider: "google", oauth_client_id: "old-client" } };
  expect(mailSecretUpdates(form, oldGoogle, "oauth2")).toEqual({ oauth_client_secret: null });
  expect(mailSecretUpdates({ ...form, oauth_client_secret: "new-application-value" }, oldGoogle, "oauth2")).toEqual({
    oauth_client_secret: "new-application-value",
  });
  expect(mailSecretUpdates({ ...form, oauth_client_id: "old-client" }, oldGoogle, "oauth2")).toEqual({});
  expect(
    mailSecretUpdates({ ...form, auth_provider: "password", imap_username: "user", imap_password: "new-password" }, oldGoogle, "password"),
  ).toMatchObject({ imap_username: "user", imap_password: "new-password", oauth_client_secret: null });
});
beforeEach(() => {
  sessionStorage.clear();
  window.history.replaceState({}, "", "/");
});

it("captures connector callbacks without routing or touching normal pages", () => {
  expect(browserCallback.capture()).toBeNull();
  expect(captureConnectorBrowserCallback()).toBeNull();
  window.history.replaceState({}, "", `${mailOAuthCallbackPath}?code=private-code&state=${state}`);
  expect(typeof captureConnectorBrowserCallback()).toBe("function");
  expect(window.location.search).toBe("");
});

function authorization() {
  const query = new URLSearchParams({
    client_id: "client-id",
    state,
    response_type: "code",
    redirect_uri: window.location.origin + mailOAuthCallbackPath,
    code_challenge_method: "S256",
    code_challenge: "c".repeat(43),
  });
  return {
    authorization_url: "https://accounts.google.com/o/oauth2/v2/auth?" + query,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  };
}

it("accepts only exact provider authorization and local callback contracts", () => {
  expect(mailOAuthAuthorization(authorization(), "google", "client-id", window.location.origin).state).toBe(state);
  for (const change of [
    "https://evil.test/authorize",
    "https://accounts.google.com.evil.test/o/oauth2/v2/auth",
    authorization().authorization_url.replace("S256", "plain"),
    authorization().authorization_url.replace("client-id", "other-client"),
  ])
    expect(() =>
      mailOAuthAuthorization({ ...authorization(), authorization_url: change }, "google", "client-id", window.location.origin),
    ).toThrow();
  expect(() => mailOAuthStatus({ status: "unknown" })).toThrow();
  expect(() => mailOAuthAuthorization(authorization(), "unknown", "client-id", window.location.origin)).toThrow();
});

it("scrubs callback secrets immediately and consumes browser state once", () => {
  window.history.replaceState({}, "", `${mailOAuthCallbackPath}?code=private-code&state=${state}`);
  const callback = captureMailOAuthCallback();
  expect(window.location.search).toBe("");
  expect(callback).toEqual({ code: "private-code", state, rejected: false });
  sessionStorage.setItem(
    mailOAuthPendingKey,
    JSON.stringify({ targetID: 4, profileID: 5, state, workspace: "workspace", expiresAt: Date.now() + 60_000 }),
  );
  expect(consumeMailOAuthPending(callback!, "workspace")).toEqual({ targetID: 4, profileID: 5 });
  expect(sessionStorage.getItem(mailOAuthPendingKey)).toBeNull();
  expect(() => consumeMailOAuthPending(callback!, "workspace")).toThrow();
});

it.each(["foreign-workspace", "expired", "bad-id", "bad-state", "duplicate-code"])("rejects %s callback state", (scenario) => {
  const pending = { targetID: 4, profileID: 5, state, workspace: "workspace", expiresAt: Date.now() + 60_000 };
  if (scenario === "expired") pending.expiresAt = Date.now() - 1;
  if (scenario === "bad-id") pending.profileID = -1;
  if (scenario === "bad-state") pending.state = "x".repeat(43);
  window.history.replaceState(
    {},
    "",
    `${mailOAuthCallbackPath}?code=private-code&state=${state}${scenario === "duplicate-code" ? "&code=second-code" : ""}`,
  );
  const callback = captureMailOAuthCallback();
  sessionStorage.setItem(mailOAuthPendingKey, JSON.stringify(pending));
  expect(() => consumeMailOAuthPending(callback!, scenario === "foreign-workspace" ? "different" : "workspace")).toThrow();
  expect(window.location.search).toBe("");
});
