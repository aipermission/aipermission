import { useConsoleSessionCoordinator } from "../console/use-console-session-coordinator";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet as realGet, apiPost as realPost } from "../../lib/api";
import { APIError } from "../../lib/errors";
import { useVaultActionApprovals } from "./use-vault-action-approvals";
import type { VaultApproval } from "../../lib/gateway-contracts/security-contracts.ts";

vi.mock("../../lib/api", () => ({ apiGet: vi.fn(), apiPost: vi.fn() }));
const apiGet = vi.mocked(realGet);
const apiPost = vi.mocked(realPost);

function deferred() {
  let resolve!: (_value: unknown) => void;
  let reject!: (_reason?: unknown) => void;
  const promise = new Promise<unknown>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, reject, resolve };
}

function renderApprovals() {
  const refreshConsoleSessions = vi.fn().mockResolvedValue(undefined);
  const hook = renderHook(() => useVaultActionApprovals({ pollIsCurrent: () => true, refreshConsoleSessions }));
  return { ...hook, refreshConsoleSessions };
}

const pendingApproval: VaultApproval = {
  id: 42,
  status: "approval_pending",
  token_id: 7,
  token_name: "codex",
  project_id: 3,
  project_name: "My Project",
  project_slug: "my-project",
  action_name: "generate_item",
  source: "mcp",
  input: {},
  reason: "coverage",
  approval_context: {
    schema: "vault-action-v3",
    action_name: "generate_item",
    token_id: 7,
    project_id: 3,
    workspace_id: "fixture-workspace",
    runtime_instance_id: "fixture-runtime",
    capability_name: "vault_item_generate",
    execution_rule: "prompt",
    input_hash: "input-hash",
    project_scope_hash: "scope-hash",
  },
  approval_context_hash: "context-hash",
  idempotency_key: "fixture-key",
  created_at: "2026-09-16T00:00:00Z",
  expires_at: "2026-09-16T00:15:00Z",
  updated_at: "2026-09-16T00:00:00Z",
};

function decisionApproval(status: VaultApproval["status"], overrides: Partial<VaultApproval> = {}): VaultApproval {
  return { ...pendingApproval, status, approval_context_hash: "", ...overrides };
}

beforeEach(() => {
  apiGet.mockReset();
  apiPost.mockReset();
});

describe("useVaultActionApprovals", () => {
  it("ignores an older approval load after a newer load completes", async () => {
    const older = deferred();
    apiGet.mockReturnValueOnce(older.promise).mockResolvedValueOnce([pendingApproval]);
    const { result } = renderApprovals();

    let olderLoad: ReturnType<ReturnType<typeof useVaultActionApprovals>["load"]> | undefined;
    await act(async () => {
      olderLoad = result.current.load();
      await result.current.load();
    });
    await act(async () => older.resolve([]));
    await olderLoad;

    expect(result.current.approvals.data).toEqual([pendingApproval]);
    expect(result.current.dialog.approval).toEqual(pendingApproval);
  });

  it("ignores an older approval load failure after a newer load completes", async () => {
    const older = deferred();
    apiGet.mockReturnValueOnce(older.promise).mockResolvedValueOnce([pendingApproval]);
    const { result } = renderApprovals();

    let olderLoad: ReturnType<ReturnType<typeof useVaultActionApprovals>["load"]> | undefined;
    await act(async () => {
      olderLoad = result.current.load();
      await result.current.load();
    });
    await act(async () => older.reject(new Error("late failure")));
    await olderLoad;

    expect(result.current.approvals).toEqual({ state: "ready", data: [pendingApproval], error: null });
  });

  it("rejects malformed approval data without opening an approval dialog", async () => {
    apiGet.mockResolvedValueOnce([{ id: "not-an-id", status: "approval_pending" }]);
    const { result } = renderApprovals();

    await act(async () => result.current.load());

    expect(result.current.approvals).toMatchObject({ state: "error", data: [] });
    expect(result.current.approvals.error).toContain("Invalid Vault approvals response from gateway.");
    expect(result.current.dialog.approval).toBeNull();
  });

  it("keeps approval context read-only through a transient failure and recovers", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([pendingApproval]);
    const { result } = renderApprovals();

    await act(async () => result.current.load());
    await act(async () => result.current.load());
    expect(result.current.approvals).toEqual({ state: "error", data: [pendingApproval], error: "offline" });
    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "load_error" });

    await act(async () => result.current.run());
    expect(apiPost).not.toHaveBeenCalled();

    await act(async () => result.current.load());
    expect(result.current.approvals).toEqual({ state: "ready", data: [pendingApproval], error: null });
    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "idle", error: null });
  });

  it("does not replace an in-flight decision with a poll error", async () => {
    const decision = deferred();
    apiGet.mockResolvedValueOnce([pendingApproval]).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce([]);
    apiPost.mockReturnValue(decision.promise);
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    let run: Promise<void> | undefined;
    act(() => {
      run = result.current.run();
    });
    await act(async () => result.current.load());
    expect(result.current.dialog.state).toBe("running");

    await act(async () => decision.resolve(decisionApproval("completed")));
    await run;
    expect(result.current.dialog).toEqual({ approval: null, note: "", state: "idle", error: null });
  });

  it("reopens a dismissed pending approval for an explicit decision", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce([]);
    apiPost.mockResolvedValue(decisionApproval("completed"));
    const { result } = renderApprovals();
    await act(async () => result.current.load());
    act(() => result.current.close());
    await act(async () => result.current.load());
    expect(result.current.dialog.approval).toBeNull();

    act(() => result.current.openPending());
    expect(result.current.dialog.approval).toEqual(pendingApproval);
    await act(async () => result.current.run());
    expect(apiPost).toHaveBeenCalledWith("/api/vault-action-approvals/42/run", {
      user_note: "",
      approval_context_hash: "context-hash",
    });
  });

  it("preserves an owned decision through dismissal and refreshes its resulting sessions", async () => {
    const decision = deferred();
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValue([]);
    apiPost.mockReturnValue(decision.promise);
    const { result, refreshConsoleSessions } = renderApprovals();
    await act(async () => result.current.load());

    let run: Promise<void> | undefined;
    act(() => {
      run = result.current.run();
    });
    act(() => result.current.close());
    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "running" });
    await act(async () => decision.resolve(decisionApproval("completed")));
    await run;

    expect(result.current.dialog).toEqual({ approval: null, note: "", state: "idle", error: null });
    expect(refreshConsoleSessions).toHaveBeenCalledOnce();
  });

  it("does not start follow-up work when a decision completes after unmount", async () => {
    const decision = deferred();
    apiGet.mockResolvedValueOnce([pendingApproval]);
    apiPost.mockReturnValue(decision.promise);
    const { result, refreshConsoleSessions, unmount } = renderApprovals();
    await act(async () => result.current.load());

    let run;
    act(() => {
      run = result.current.run();
    });
    unmount();
    await act(async () => decision.resolve(decisionApproval("completed")));
    await run;

    expect(apiGet).toHaveBeenCalledOnce();
    expect(refreshConsoleSessions).not.toHaveBeenCalled();
  });
});

describe("Vault decision ownership", () => {
  it("does not follow a confirmed decline with reads after the owner unmounts", async () => {
    const mutation = deferred();
    apiGet.mockResolvedValueOnce([pendingApproval]);
    apiPost.mockReturnValue(mutation.promise);
    const { result, unmount } = renderApprovals();
    await act(async () => result.current.load());
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.decline();
    });
    unmount();
    await act(async () => {
      mutation.resolve(decisionApproval("declined"));
      await pending;
    });
    expect(apiPost).toHaveBeenCalledOnce();
    expect(apiGet).toHaveBeenCalledOnce();
  });

  it("retires a dismissed request after it disappears and discovers a later pending request", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce([]).mockResolvedValueOnce([pendingApproval]);
    const { result } = renderApprovals();
    await act(async () => result.current.load());
    act(() => result.current.close());
    await act(async () => result.current.load());
    act(() => result.current.openPending());
    expect(result.current.dialog.approval).toBeNull();
    await act(async () => result.current.load());
    expect(result.current.dialog.approval).toEqual(pendingApproval);
  });

  it("makes an idle request acknowledgement-only when polling no longer lists it", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce([]);
    const { result } = renderApprovals();
    await act(async () => result.current.load());
    await act(async () => result.current.load());
    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "stale" });
    await act(async () => result.current.run());
    expect(apiPost).not.toHaveBeenCalled();
  });

  it("serializes same-tick decisions and retains the dialog until resulting sessions refresh", async () => {
    const mutation = deferred();
    const refresh = deferred();
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValue([]);
    apiPost.mockReturnValue(mutation.promise);
    const { result, refreshConsoleSessions } = renderApprovals();
    refreshConsoleSessions.mockReturnValue(refresh.promise);
    await act(async () => result.current.load());
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.run();
      void result.current.run();
      void result.current.decline();
      result.current.close();
      result.current.setNote("Late edit");
    });
    expect(apiPost).toHaveBeenCalledOnce();
    expect(result.current.dialog).toMatchObject({ state: "running", note: "", approval: pendingApproval });
    await act(async () => {
      mutation.resolve(decisionApproval("completed"));
      await Promise.resolve();
    });
    expect(result.current.dialog.state).toBe("running");
    act(() => result.current.close());
    expect(result.current.dialog.approval).toEqual(pendingApproval);
    await act(async () => {
      refresh.resolve(undefined);
      await pending;
    });
    expect(result.current.dialog.approval).toBeNull();
  });

  it.each([false, true])("keeps confirmed completion acknowledgement-only if session refresh fails (lost response %s)", async (lost) => {
    apiGet
      .mockResolvedValueOnce([pendingApproval])
      .mockImplementation(async (path) => (path.endsWith("/42") ? decisionApproval("completed") : []));
    if (lost) apiPost.mockRejectedValue(new Error("Response lost"));
    else apiPost.mockResolvedValue(decisionApproval("completed"));
    const { result, refreshConsoleSessions } = renderApprovals();
    refreshConsoleSessions.mockImplementation(() => {
      throw new Error("Session refresh failed");
    });
    await act(async () => result.current.load());
    await act(async () => result.current.run());
    expect(result.current.dialog).toMatchObject({ approval: { status: "completed" }, state: "stale" });
    expect(result.current.dialog.error).toContain("refreshing sessions failed");
    await act(async () => {
      await result.current.run();
      await result.current.decline();
    });
    expect(apiPost).toHaveBeenCalledOnce();
    act(() => result.current.close());
    expect(result.current.dialog.approval).toBeNull();
  });
});

describe("Vault decision reconciliation", () => {
  it("turns an approval context failure into an acknowledgement-only stale state", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValue([]);
    apiPost.mockRejectedValue(new APIError("Approval changed.", { code: "approval_context_changed" }));
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.run());

    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "stale" });
  });

  it("keeps a non-stale failed decision visible for review", async () => {
    apiGet.mockResolvedValue([pendingApproval]);
    apiPost.mockRejectedValue(new Error("Delivery failed"));
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.run());

    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "failed", error: "Delivery failed" });
  });

  it("preserves an approval after a declined decision fails", async () => {
    apiGet.mockResolvedValue([pendingApproval]);
    apiPost.mockRejectedValue(new Error("Decline failed"));
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.decline());

    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "error", error: "Decline failed" });
  });

  it("reloads and makes a stale decline conflict acknowledgement-only", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce(decisionApproval("stale")).mockResolvedValueOnce([]);
    apiPost.mockRejectedValue(new APIError("Approval changed.", { code: "approval_not_pending" }));
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.decline());

    expect(apiGet).toHaveBeenCalledTimes(3);
    expect(result.current.dialog).toMatchObject({ approval: { id: 42, status: "stale" }, state: "stale" });
  });

  it("allows a fresh decline decision when reconciliation still shows the request pending", async () => {
    const refreshed = { ...pendingApproval, approval_context_hash: "new-context-hash" };
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce(refreshed).mockResolvedValueOnce([refreshed]);
    apiPost.mockRejectedValue(new APIError("Approval changed.", { code: "approval_context_changed" }));
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.decline());

    expect(result.current.dialog).toMatchObject({ approval: refreshed, state: "error", error: "Approval changed." });
  });

  it("makes a lost successful decline response acknowledgement-only when the request disappeared", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce(decisionApproval("declined")).mockResolvedValueOnce([]);
    apiPost.mockRejectedValue(new Error("Response was lost."));
    const { result } = renderApprovals();
    await act(async () => result.current.load());
    act(() => result.current.setNote("Reviewed locally"));

    await act(async () => result.current.decline());

    expect(result.current.dialog).toMatchObject({
      approval: { id: 42, status: "declined" },
      note: "Reviewed locally",
      state: "stale",
      error: expect.stringContaining("already"),
    });
  });

  it("reconciles a lost successful run response through the exact request", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce(decisionApproval("completed")).mockResolvedValueOnce([]);
    apiPost.mockRejectedValue(new Error("Response was lost."));
    const { result, refreshConsoleSessions } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.run());

    expect(apiGet).toHaveBeenNthCalledWith(2, "/api/vault-action-approvals/42", expect.any(Object));
    expect(refreshConsoleSessions).toHaveBeenCalledTimes(1);
    expect(result.current.dialog).toMatchObject({ approval: { id: 42, status: "completed" }, state: "stale" });
  });

  it("does not infer a terminal decline from an absent capped-list entry", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValueOnce(pendingApproval).mockResolvedValueOnce([]);
    apiPost.mockRejectedValue(new Error("Decline response was lost."));
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.decline());

    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "error", error: "Decline response was lost." });
  });

  it("does not open a review when no pending approval exists", async () => {
    apiGet.mockResolvedValue([]);
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    act(() => result.current.openPending());

    expect(result.current.dialog.approval).toBeNull();
  });

  it("does not decline before a pending approval is loaded", async () => {
    const { result } = renderApprovals();

    await act(async () => result.current.decline());

    expect(apiPost).not.toHaveBeenCalled();
    expect(result.current.dialog).toEqual({ approval: null, note: "", state: "idle", error: null });
  });

  it("submits the local note and refreshes after declining", async () => {
    apiGet.mockResolvedValueOnce([pendingApproval]).mockResolvedValue([]);
    apiPost.mockResolvedValue(decisionApproval("declined"));
    const { result } = renderApprovals();
    await act(async () => result.current.load());
    act(() => result.current.setNote("Not this time"));

    await act(async () => result.current.decline());

    expect(apiPost).toHaveBeenCalledWith("/api/vault-action-approvals/42/decline", {
      user_note: "Not this time",
      approval_context_hash: "context-hash",
    });
    expect(result.current.dialog.approval).toBeNull();
  });

  it("keeps the approval visible when a run returns a malformed success envelope", async () => {
    apiGet.mockResolvedValue([pendingApproval]);
    apiPost.mockResolvedValue({ id: pendingApproval.id, status: "completed" });
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.run());

    expect(result.current.dialog).toMatchObject({
      approval: pendingApproval,
      state: "failed",
      error: expect.stringContaining("Invalid Vault approval decision"),
    });
  });

  it("keeps the approval visible when a decision response belongs to another request", async () => {
    apiGet.mockResolvedValue([pendingApproval]);
    apiPost.mockResolvedValue(decisionApproval("completed", { id: pendingApproval.id + 1 }));
    const { result } = renderApprovals();
    await act(async () => result.current.load());

    await act(async () => result.current.run());

    expect(result.current.dialog).toMatchObject({ approval: pendingApproval, state: "failed" });
  });
});

it("reports an unsuccessful session GET from the real coordinator after a completed decision", async () => {
  apiGet.mockResolvedValueOnce([pendingApproval]).mockImplementation(async (path) => {
    if (path === "/api/console/sessions") throw new Error("temporarily unavailable");
    return [];
  });
  apiPost.mockResolvedValue(decisionApproval("completed"));
  const { result } = renderHook(() => {
    const pollIsCurrent = () => true;
    const coordinator = useConsoleSessionCoordinator({ pollIsCurrent });
    return useVaultActionApprovals({ pollIsCurrent, refreshConsoleSessions: coordinator.loadSessions });
  });
  await act(async () => result.current.load());
  await act(async () => result.current.run());
  expect(result.current.dialog.error).toContain("refreshing sessions failed");
  expect(result.current.dialog.state).toBe("stale");
  expect(apiPost).toHaveBeenCalledOnce();
});
