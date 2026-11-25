import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { apiPost } from "../../lib/api";
import { emptyForm } from "../../connectors/templates/mail/model";
import { mailOAuthSignature } from "../../connectors/templates/mail/oauth/contracts";
import { MailOAuthPanel } from "../../connectors/templates/mail/oauth/panel";

vi.mock("../../lib/api", () => ({ apiPost: vi.fn(), currentWorkspaceBinding: () => "workspace" }));
beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(apiPost).mockReset();
  vi.mocked(apiPost).mockResolvedValue({ status: "connected" });
});

it("retires pending sign-in when an unsaved client secret changes", async () => {
  let finish!: (_value: unknown) => void;
  const { rerender } = render(<MailOAuthPanel form={savedForm()} />);
  await screen.findByText("connected");
  vi.mocked(apiPost).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  fireEvent.click(screen.getByRole("button", { name: "Connect with Microsoft" }));
  rerender(<MailOAuthPanel form={{ ...savedForm(), oauth_client_secret: "unsaved-application-value" }} />);
  const query = new URLSearchParams({
    client_id: "fixture-client",
    response_type: "code",
    redirect_uri: window.location.origin + "/mail/oauth/callback",
    state: "s".repeat(43),
    code_challenge: "c".repeat(43),
    code_challenge_method: "S256",
  });
  finish({
    authorization_url: "https://login.microsoftonline.com/consumers/oauth2/v2.0/authorize?" + query,
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });
  await waitFor(() => expect(screen.getByRole("button", { name: "Connect with Microsoft" })).toBeDisabled());
  expect(sessionStorage.length).toBe(0);
});

function savedForm() {
  const form = {
    ...emptyForm(),
    auth_provider: "microsoft",
    oauth_client_id: "fixture-client",
    mailbox_address: "mailbox@example.test",
    oauth_target_id: 4,
    oauth_profile_id: 5,
  };
  return { ...form, oauth_saved_signature: mailOAuthSignature(form) };
}

it("loads connection state only for saved profiles and allows local disconnect", async () => {
  render(<MailOAuthPanel form={savedForm()} />);
  expect(await screen.findByText("connected")).toBeInTheDocument();
  vi.mocked(apiPost).mockResolvedValueOnce({ status: "disconnected" });
  fireEvent.click(screen.getByRole("button", { name: "Disconnect mailbox OAuth" }));
  expect(await screen.findByText("disconnected")).toBeInTheDocument();
  expect(apiPost).toHaveBeenLastCalledWith(
    "/api/connector-targets/4/operations/oauth-disconnect",
    { profile_id: "5", input: {} },
    expect.objectContaining({ workspaceBinding: "workspace" }),
  );
});

it("does not authorize unsaved or changed account identities", async () => {
  const { rerender } = render(<MailOAuthPanel form={savedForm()} />);
  await screen.findByText("connected");
  vi.mocked(apiPost).mockClear();
  rerender(<MailOAuthPanel form={{ ...savedForm(), mailbox_address: "other@example.test" }} />);
  await waitFor(() => expect(screen.getByRole("button", { name: "Connect with Microsoft" })).toBeDisabled());
  expect(apiPost).not.toHaveBeenCalled();
});

it("ignores late status from the previous mailbox", async () => {
  let resolveOld!: (_value: unknown) => void;
  vi.mocked(apiPost).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  const { rerender } = render(<MailOAuthPanel form={savedForm()} />);
  await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(1));
  vi.mocked(apiPost).mockResolvedValueOnce({ status: "disconnected" });
  rerender(<MailOAuthPanel form={{ ...savedForm(), oauth_profile_id: 6 }} />);
  await screen.findByText("disconnected");
  resolveOld({ status: "connected" });
  await waitFor(() => expect(screen.queryByText("connected")).not.toBeInTheDocument());
  expect(screen.getByText("disconnected")).toBeInTheDocument();
});

it("reports invalid authorization instead of navigating to a foreign provider", async () => {
  render(<MailOAuthPanel form={savedForm()} />);
  await screen.findByText("connected");
  vi.mocked(apiPost).mockResolvedValueOnce({
    authorization_url: "https://evil.test/authorize",
    expires_at: new Date(Date.now() + 60_000).toISOString(),
  });
  fireEvent.click(screen.getByRole("button", { name: "Connect with Microsoft" }));
  await screen.findByText(/authorization was changed or expired/);
  expect(sessionStorage.length).toBe(0);
});
