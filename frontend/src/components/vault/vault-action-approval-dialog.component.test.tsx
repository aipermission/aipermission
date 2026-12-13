import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { VaultActionApprovalDialog } from "./vault-action-approval-dialog";
import type { ComponentProps } from "react";
import type { VaultApproval } from "../../lib/gateway-contracts/security-contracts.ts";

const approval: VaultApproval = {
  id: 91,
  token_id: 7,
  project_id: 3,
  project_slug: "my-project",
  source: "mcp",
  status: "approval_pending",
  approval_context_hash: "fixture-context-hash",
  idempotency_key: "fixture-key",
  updated_at: "2026-08-11T00:00:00Z",
  token_name: "codex",
  project_name: "My Project",
  action_name: "generate_item",
  reason: "Create a deployment token",
  input: { name: "DEPLOY_TOKEN" },
  created_at: "2026-08-11T00:00:00Z",
  expires_at: "2026-08-11T00:10:00Z",
  approval_context: {},
};

function renderDialog(
  overrides: { approval?: Partial<VaultApproval>; action?: ComponentProps<typeof VaultActionApprovalDialog>["action"] } = {},
) {
  const handlers = { onNoteChange: vi.fn(), onRun: vi.fn(), onDecline: vi.fn(), onClose: vi.fn() };
  render(
    <VaultActionApprovalDialog
      approval={{ ...approval, ...overrides.approval }}
      note=""
      action={overrides.action || { state: "idle", error: "" }}
      {...handlers}
    />,
  );
  return handlers;
}

describe("VaultActionApprovalDialog", () => {
  it.each(["completed", "declined"] as const)("reflects a confirmed %s decision even if refresh failed", (status) => {
    renderDialog({ approval: { status }, action: { state: "stale", error: "Refresh failed." } });
    expect(screen.getByText(status)).toBeVisible();
    expect(screen.queryByText("pending")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Run" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Decision note" })).toBeDisabled();
  });

  it.each(["running", "declining"])("blocks every dismissal path and note edits while %s", async (state) => {
    const user = userEvent.setup();
    const handlers = renderDialog({ action: { state, error: "" } });
    expect(screen.getByRole("button", { name: "Close dialog" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Decision note" })).toBeDisabled();
    await user.keyboard("{Escape}");
    fireEvent.pointerDown(screen.getByTestId("dialog-overlay"));
    expect(handlers.onClose).not.toHaveBeenCalled();
  });
  it("keeps generation decisions explicit without exposing a value", async () => {
    const user = userEvent.setup();
    const handlers = renderDialog();

    expect(screen.getByText(/generated value stays hidden/i)).toBeVisible();
    expect(screen.queryByText(/secret value/i)).not.toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Decision note" }), "Approved locally");
    await user.click(screen.getByRole("button", { name: "Run" }));
    expect(handlers.onNoteChange).toHaveBeenCalled();
    expect(handlers.onRun).toHaveBeenCalledOnce();
  });

  it("shows exact environment assignments and makes stale approvals acknowledgement-only", async () => {
    const user = userEvent.setup();
    const handlers = renderDialog({
      approval: {
        action_name: "restart_session_with_environment",
        approval_context: {
          connector_kind: "ssh",
          target_id: 4,
          profile_id: 8,
          expected_session_id: 12,
          items: [
            { item_id: 7, source_project_id: 2, name: "DEPLOY_TOKEN", replace_existing: true, value_version: 1, metadata_revision: 1 },
          ],
        },
      },
      action: { state: "stale", error: "Approval context changed." },
    });

    expect(screen.getByText("DEPLOY_TOKEN")).toBeVisible();
    expect(screen.getByText(/overwrites existing shell value/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Run" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(handlers.onClose).toHaveBeenCalledOnce();
  });

  it("renders failed environment approvals without inventing missing context", async () => {
    const user = userEvent.setup();
    const handlers = renderDialog({
      approval: {
        created_at: "",
        expires_at: "",
        reason: "",
        approval_context: {
          connector_kind: "ssh",
          target_id: 4,
          profile_id: 8,
          items: [
            { item_id: 7, source_project_id: 2, name: "DEPLOY_TOKEN", replace_existing: false, value_version: 1, metadata_revision: 1 },
          ],
        },
      },
      action: { state: "failed", error: "Delivery failed." },
    });

    expect(screen.getByText("No reason supplied.")).toBeVisible();
    expect(screen.getByText(/session new/i)).toBeVisible();
    expect(screen.queryByText(/overwrites existing shell value/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "OK" }));
    expect(handlers.onClose).toHaveBeenCalledOnce();
  });

  it("makes approvals acknowledgement-only while their source cannot refresh", () => {
    renderDialog({ action: { state: "load_error", error: "Approval refresh failed." } });

    expect(screen.getByText("Approval refresh failed.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Run" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "OK" })).toBeVisible();
  });

  it("does not render approval content after the request closes", () => {
    render(
      <VaultActionApprovalDialog
        approval={null}
        note=""
        action={{ state: "idle", error: "" }}
        onNoteChange={() => {}}
        onRun={() => {}}
        onDecline={() => {}}
        onClose={() => {}}
      />,
    );

    expect(screen.queryByText("Requested metadata")).not.toBeInTheDocument();
  });

  it("shows expiry and target context for an active approval", () => {
    renderDialog({
      approval: {
        created_at: new Date(Date.now() - 1000).toISOString(),
        expires_at: new Date(Date.now() + 60000).toISOString(),
        approval_context: { connector_kind: "ssh", target_id: 4, profile_id: 8, expected_session_id: 12 },
      },
      action: { state: "running", error: "" },
    });
    expect(screen.getByText(/ssh target 4 · profile 8 · session 12/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Running..." })).toBeDisabled();
  });
});
