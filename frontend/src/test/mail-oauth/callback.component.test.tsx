import { render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { apiPost } from "../../lib/api";
import { MailOAuthCallbackPage } from "../../connectors/templates/mail/oauth/callback";
import { mailOAuthPendingKey } from "../../connectors/templates/mail/oauth/contracts";

vi.mock("../../lib/api", () => ({ apiPost: vi.fn(), currentWorkspaceBinding: () => "workspace" }));
beforeEach(() => {
  vi.mocked(apiPost).mockReset();
  sessionStorage.clear();
});

it("finishes browser authorization once under StrictMode without persisting the code", async () => {
  const callback = { code: "private-code", state: "s".repeat(43), rejected: false };
  sessionStorage.setItem(
    mailOAuthPendingKey,
    JSON.stringify({ targetID: 4, profileID: 5, state: callback.state, workspace: "workspace", expiresAt: Date.now() + 60_000 }),
  );
  vi.mocked(apiPost).mockResolvedValue({ status: "connected" });
  render(
    <StrictMode>
      <MailOAuthCallbackPage callback={callback} ready unavailable={false} />
    </StrictMode>,
  );
  expect(await screen.findByText("Mailbox connected.")).toBeInTheDocument();
  expect(apiPost).toHaveBeenCalledTimes(1);
  expect(apiPost).toHaveBeenCalledWith(
    "/api/connector-targets/4/operations/oauth-finish",
    { profile_id: "5", input: { code: "private-code", state: callback.state } },
    { workspaceBinding: "workspace" },
  );
  expect(sessionStorage.length).toBe(0);
  expect(document.body).not.toHaveTextContent("private-code");
});

it("does not complete authorization against a locked workspace", async () => {
  render(<MailOAuthCallbackPage callback={{ code: "private-code", state: "s".repeat(43), rejected: false }} ready={false} unavailable />);
  await waitFor(() => expect(screen.getByText(/original database session/)).toBeInTheDocument());
  expect(apiPost).not.toHaveBeenCalled();
});

it("does not retry a failed single-use authorization code", async () => {
  const callback = { code: "private-code", state: "s".repeat(43), rejected: false };
  sessionStorage.setItem(
    mailOAuthPendingKey,
    JSON.stringify({ targetID: 4, profileID: 5, state: callback.state, workspace: "workspace", expiresAt: Date.now() + 60_000 }),
  );
  vi.mocked(apiPost).mockRejectedValue(new Error("Provider connection failed"));
  const { rerender } = render(<MailOAuthCallbackPage callback={callback} ready unavailable={false} />);
  await screen.findByText("Provider connection failed");
  rerender(<MailOAuthCallbackPage callback={callback} ready unavailable={false} />);
  expect(apiPost).toHaveBeenCalledTimes(1);
  expect(sessionStorage.getItem(mailOAuthPendingKey)).toBeNull();
});
