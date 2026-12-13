import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet } from "../../../lib/api";
import { runGuardedConnectorAction } from "../_shared/action-runner";
import { useRedisBrowser } from "./use-redis-browser";
import type { ConnectorActionResponse } from "../../../lib/gateway-contracts/security-contracts";
import type { GuardedConnectorActionOptions } from "../_shared/action-runner";
import type { RedisBrowserProps } from "./browser-types";
import { errorMessage } from "../../../lib/errors";
import { mutationTestWorkspace, setupMutationRetryStorage } from "../../../test/connector-mutation-test-state";

setupMutationRetryStorage();
vi.mock("../../../lib/api", () => ({ apiGet: vi.fn(async () => []), currentWorkspaceBinding: () => mutationTestWorkspace }));

vi.mock("../_shared/action-runner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_shared/action-runner")>()),
  runGuardedConnectorAction: vi.fn(),
}));

type MockActionOptions = GuardedConnectorActionOptions & { input: Record<string, unknown> };
type ActionResolver = (_response: ConnectorActionResponse | null) => void;
let actionImplementation: (_options: MockActionOptions) => Promise<ConnectorActionResponse | null>;

beforeEach(() => {
  vi.mocked(apiGet).mockReset().mockResolvedValue([]);
  actionImplementation = async ({ actionName, input }) => completed(actionName, responseFor(actionName, input));
  vi.mocked(runGuardedConnectorAction).mockReset();
  vi.mocked(runGuardedConnectorAction).mockImplementation(async (options) => {
    const request = options.requestGuard.begin(options.channel || options.actionName);
    const visibility = options.requestGuard.claimVisibility();
    options.setState({ state: options.busy || "running", error: "", message: "" });
    try {
      const item = await actionImplementation({ ...options, input: options.input || {} });
      if (!request.isCurrent()) return null;
      if (visibility.isCurrent()) options.setState({ state: "idle", error: "", message: "" });
      return item;
    } catch (error) {
      if (request.isCurrent() && visibility.isCurrent()) options.setState({ state: "error", error: errorMessage(error), message: "" });
      throw error;
    } finally {
      request.complete();
    }
  });
});

function renderBrowser({ active = false } = {}) {
  const props: RedisBrowserProps = {
    target: { ref: "redis:1:1", connector_kind: "redis", config: {} },
    approvals: { state: "ready", data: [] },
    session: { active, startedAt: active ? "2026-09-07T12:00:00Z" : "" },
    onRefreshActivity: vi.fn(),
  };
  return { ...renderHook((next) => useRedisBrowser(next), { initialProps: props }), props };
}

describe("useRedisBrowser", () => {
  it("keeps manual key selection within one delete batch while allowing replacements", () => {
    const { result } = renderBrowser();
    act(() => result.current.setSelectedKeys(Array.from({ length: 1000 }, (_, i) => String(i))));
    act(() => result.current.toggleSelection("next"));
    expect(result.current.selectedKeys).not.toContain("next");
    act(() => {
      result.current.toggleSelection("0");
      result.current.toggleSelection("next");
    });
    expect(result.current.selectedKeys).toContain("next");
    expect(result.current.selectedKeys).toHaveLength(1000);
  });
  it.each(["query", "refresh"])("retires an open destructive confirmation after a %s change", async (change) => {
    let finishDiscovery!: (_value: unknown) => void;
    vi.mocked(apiGet).mockReturnValueOnce(
      new Promise((resolve) => {
        finishDiscovery = resolve;
      }),
    );
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));
    await waitFor(() => expect(apiGet).toHaveBeenCalled());
    expect(result.current.mutationLocked).toBe(true);
    act(() => result.current.toggleSelection("alpha"));
    act(() => result.current.deleteSelected());
    expect(result.current.confirmDialog.open).toBe(false);
    await act(async () => finishDiscovery([]));
    await waitFor(() => expect(result.current.mutationLocked).toBe(false));
    act(() => result.current.deleteSelected());
    expect(result.current.confirmDialog.open).toBe(true);
    if (change === "query") act(() => result.current.setPattern("new:*"));
    else await act(async () => result.current.scanKeys({ reset: true }));
    expect(result.current.confirmDialog.open).toBe(false);
    vi.mocked(runGuardedConnectorAction).mockClear();
    await act(async () => result.current.confirmPendingAction());
    expect(runGuardedConnectorAction).not.toHaveBeenCalled();
  });

  it("does not repopulate a changed query after an already dispatched write completes", async () => {
    let finish: ActionResolver = () => {
      throw new Error("Write not dispatched");
    };
    actionImplementation = ({ actionName, input }) =>
      actionName === "set_string"
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : Promise.resolve(completed(actionName, responseFor(actionName, input)));
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));
    await act(async () => result.current.loadKey("alpha"));
    act(() => result.current.saveStringValue());
    act(() => void result.current.confirmPendingAction());
    await waitFor(() => expect(result.current.confirmDialog.pending).toBe(true));
    act(() => result.current.setPattern("new:*"));
    vi.mocked(runGuardedConnectorAction).mockClear();
    await act(async () => finish(completed("set_string", { key: "alpha" })));
    expect(result.current.keys).toEqual([]);
    expect(result.current.activeKey).toBe("");
    expect(result.current.confirmDialog.open).toBe(false);
    expect(runGuardedConnectorAction).not.toHaveBeenCalled();
  });

  it("does not reuse another query's cursor or destructive selection", async () => {
    actionImplementation = async ({ actionName, input }) =>
      completed(
        actionName,
        actionName === "scan_keys" ? { keys: [String(input.pattern)], next_cursor: "17" } : responseFor(actionName, input),
      );
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.cursor).toBe("17"));
    act(() => result.current.toggleSelection(result.current.keys[0]));
    await act(async () => result.current.loadKey(result.current.keys[0]));
    act(() => result.current.setPattern("new:*"));
    expect(result.current.selectedKeys).toEqual([]);
    expect(result.current.activeKey).toBe("");
    expect(result.current.canScanMore).toBe(false);
    vi.mocked(runGuardedConnectorAction).mockClear();
    await act(async () => result.current.scanKeys());
    expect(runGuardedConnectorAction).not.toHaveBeenCalled();
    await act(async () => result.current.scanKeys({ reset: true }));
    expect(result.current.keys).toEqual(["new:*"]);
    expect(vi.mocked(runGuardedConnectorAction).mock.calls[0][0].input).toMatchObject({ pattern: "new:*", cursor: "0" });
    await act(async () => result.current.scanKeys());
    expect(vi.mocked(runGuardedConnectorAction).mock.calls[1][0].input).toMatchObject({ pattern: "new:*", cursor: "17" });
    act(() => result.current.toggleSelection("new:*"));
    await act(async () => result.current.scanKeys({ reset: true }));
    expect(result.current.selectedKeys).toEqual([]);
  });

  it.each(["resolve", "reject"])("discards a previous query's late scan %s", async (settlement) => {
    let finish: () => void = () => {
      throw new Error("Scan not dispatched");
    };
    actionImplementation = () =>
      new Promise((resolve, reject) => {
        finish =
          settlement === "resolve"
            ? () => resolve(completed("scan_keys", { keys: ["old"], next_cursor: "99" }))
            : () => reject(new Error("old query failed"));
      });
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.state.state).toBe("scanning"));
    act(() => result.current.setPattern("current:*"));
    await act(async () => finish());
    expect(result.current.keys).toEqual([]);
    expect(result.current.cursor).toBe("0");
    expect(result.current.state.state).toBe("idle");
  });
});

describe("useRedisBrowser key and mutation ownership", () => {
  it("drops pending writes and stale status when the target changes", async () => {
    const hook = renderBrowser();
    await waitFor(() => expect(hook.result.current.mutationLocked).toBe(false));
    act(() => {
      hook.result.current.setNewKey("session:key");
      hook.result.current.setNewValue("value");
    });
    act(() => hook.result.current.saveStringValue());
    expect(hook.result.current.confirmDialog.open).toBe(true);

    hook.rerender({ ...hook.props, target: { ref: "redis:2:2", connector_kind: "redis", config: {} } });

    expect(hook.result.current.confirmDialog.open).toBe(false);
    expect(hook.result.current.state).toEqual({ state: "idle", error: "", message: "" });
    expect(hook.result.current.newKey).toBe("");
  });

  it("scans an active session and ignores a superseded key read", async () => {
    const pending = new Map<string, ActionResolver>();
    actionImplementation = ({ actionName, input }) => {
      if (actionName !== "get_key") return Promise.resolve(completed(actionName, responseFor(actionName, input)));
      return new Promise<ConnectorActionResponse | null>((resolve) => pending.set(String(input.key), resolve));
    };
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));

    act(() => void result.current.loadKey("alpha"));
    await waitFor(() => expect(pending.has("alpha")).toBe(true));
    act(() => void result.current.loadKey("beta"));
    await waitFor(() => expect(pending.has("beta")).toBe(true));
    await act(async () => pending.get("alpha")?.(completed("get_key", { key: "alpha", type: "string", value: "old", ttl_ms: -1 })));
    expect(result.current.keyResult).toBeNull();
    await act(async () => pending.get("beta")?.(completed("get_key", { key: "beta", type: "string", value: "current", ttl_ms: -1 })));

    expect(result.current.activeKey).toBe("beta");
    expect(result.current.valueDraft).toBe("current");
  });

  it("clears another key's draft when the selected key read fails", async () => {
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));
    await act(async () => result.current.loadKey("alpha"));
    expect(result.current.canSaveString).toBe(true);

    actionImplementation = async ({ actionName, input }) => {
      if (actionName === "get_key" && input.key === "beta") throw new Error("read failed");
      return completed(actionName, responseFor(actionName, input));
    };
    await act(async () => result.current.loadKey("beta"));

    expect(result.current.activeKey).toBe("beta");
    expect(result.current.keyResult).toBeNull();
    expect(result.current.valueDraft).toBe("");
    expect(result.current.canSaveString).toBe(false);
    act(() => result.current.saveStringValue());
    expect(result.current.confirmDialog.open).toBe(false);
    expect(result.current.state.error).toBe("Reload the complete string value before saving it.");
  });

  it("keeps truncated string previews read-only", async () => {
    actionImplementation = async ({ actionName, input }) =>
      completed(
        actionName,
        actionName === "get_key"
          ? { key: input.key, type: "string", value: "partial...[truncated]", ttl_ms: -1, truncated: true }
          : responseFor(actionName, input),
      );
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));
    await act(async () => result.current.loadKey("alpha"));

    expect(result.current.valueDraft).toBe("partial...[truncated]");
    expect(result.current.canSaveString).toBe(false);
    expect(result.current.editableString).toBe(false);
    act(() => result.current.saveStringValue());
    expect(result.current.confirmDialog.open).toBe(false);
  });

  it.each(["resolve", "reject"])("retires a pending read and restores idle state when New is selected (%s)", async (settlement) => {
    let settleRead: () => void = () => {
      throw new Error("Key read was not dispatched");
    };
    actionImplementation = ({ actionName, input }) => {
      if (actionName !== "get_key") return Promise.resolve(completed(actionName, responseFor(actionName, input)));
      return new Promise<ConnectorActionResponse | null>((resolve, reject) => {
        settleRead =
          settlement === "resolve"
            ? () => resolve(completed("get_key", responseFor("get_key", input)))
            : () => reject(new Error("late failure"));
      });
    };
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));

    act(() => void result.current.loadKey("alpha"));
    await waitFor(() => expect(result.current.state.state).toBe("reading"));
    act(() => result.current.startNewKey());
    expect(result.current.state.state).toBe("idle");
    expect(result.current.activeKey).toBe("");

    await act(async () => settleRead());
    expect(result.current.state).toEqual({ state: "idle", error: "", message: "" });
    expect(result.current.canSaveString).toBe(false);
  });

  it("owns read failures in browser state without rejecting the UI event", async () => {
    actionImplementation = async () => {
      throw new Error("Redis is unavailable");
    };
    const { result } = renderBrowser({ active: true });

    await waitFor(() => expect(result.current.state.error).toBe("Redis is unavailable"));
    await expect(result.current.scanKeys({ reset: true })).resolves.toBeUndefined();
  });

  it("validates writes before confirmation and binds an approved write to its captured key", async () => {
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));
    vi.mocked(runGuardedConnectorAction).mockClear();
    act(() => result.current.saveStringValue());
    expect(result.current.state.error).toBe("Key is required.");
    expect(result.current.confirmDialog.open).toBe(false);
    expect(runGuardedConnectorAction).not.toHaveBeenCalled();

    await act(async () => result.current.loadKey("alpha"));
    act(() => result.current.setValueDraft("replacement"));
    act(() => result.current.saveStringValue());
    await act(async () => result.current.loadKey("beta"));
    vi.mocked(runGuardedConnectorAction).mockClear();
    await act(async () => result.current.confirmPendingAction());

    const write = vi.mocked(runGuardedConnectorAction).mock.calls.find(([options]) => options.actionName === "set_string")?.[0];
    expect(write?.input).toEqual({ key: "alpha", value: "replacement", ttl_seconds: 0 });
  });

  it("preserves whitespace in Redis key and string value identities", async () => {
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));
    vi.mocked(runGuardedConnectorAction).mockClear();

    act(() => {
      result.current.startNewKey();
      result.current.setNewKey(" padded key ");
      result.current.setNewValue("   ");
    });
    expect(result.current.canSaveString).toBe(true);
    act(() => result.current.saveStringValue());
    expect(result.current.confirmDialog.details).toContainEqual({ label: "Key", value: " padded key " });
    await act(async () => result.current.confirmPendingAction());

    const write = vi.mocked(runGuardedConnectorAction).mock.calls.find(([options]) => options.actionName === "set_string")?.[0];
    expect(write?.input).toEqual({ key: " padded key ", value: "   ", ttl_seconds: 0, create_only: true });
  });

  it("preserves dirty text when saving TTL separately would reload the original value", async () => {
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));
    await act(async () => result.current.loadKey("alpha"));
    act(() => {
      result.current.setTTLDraft("31536000");
      result.current.setValueDraft("unsaved");
    });
    expect(result.current.canUpdateTTL).toBe(false);
    act(() => result.current.updateTTL());
    expect(result.current.confirmDialog.open).toBe(false);
    expect(result.current.valueDraft).toBe("unsaved");
    act(() => result.current.saveStringValue());
    expect(result.current.confirmDialog.details).toContainEqual({ label: "TTL", value: "31536000s" });
    await act(async () => result.current.confirmPendingAction());
    const write = vi.mocked(runGuardedConnectorAction).mock.calls.find(([opts]) => opts.actionName === "set_string")?.[0];
    expect(write?.input).toEqual({ key: "alpha", value: "unsaved", ttl_seconds: 31536000 });
  });

  it("guards TTL updates until the selected key result is current", async () => {
    const { result } = renderBrowser({ active: true });
    await waitFor(() => expect(result.current.keys).toEqual(["alpha", "beta"]));

    act(() => result.current.updateTTL());
    expect(result.current.confirmDialog.open).toBe(false);
    await act(async () => result.current.loadKey("alpha"));
    act(() => result.current.setTTLDraft("30"));
    act(() => result.current.updateTTL());
    expect(result.current.confirmDialog.type).toBe("ttl");
    act(() => result.current.closeConfirmDialog());
    expect(result.current.confirmDialog.open).toBe(false);
  });

  it.each(["resolve", "reject"])("does not retire a newer target's confirmation after a stale write %s", async (settlement) => {
    const pending = new Map<string, { resolve: ActionResolver; reject: (_error: Error) => void }>();
    actionImplementation = ({ actionName, input }) =>
      new Promise<ConnectorActionResponse | null>((resolve, reject) => {
        if (actionName !== "set_string") {
          resolve(completed(actionName, responseFor(actionName, input)));
          return;
        }
        pending.set(String(input.key), { resolve, reject });
      });
    const hook = renderBrowser();
    await waitFor(() => expect(hook.result.current.mutationLocked).toBe(false));
    act(() => {
      hook.result.current.setNewKey("old");
      hook.result.current.setNewValue("old value");
    });
    act(() => hook.result.current.saveStringValue());
    act(() => void hook.result.current.confirmPendingAction());
    await waitFor(() => expect(pending.has("old")).toBe(true));
    hook.rerender({ ...hook.props, target: { ref: "redis:2:2", config: {} } });
    await waitFor(() => expect(hook.result.current.mutationLocked).toBe(false));
    act(() => {
      hook.result.current.setNewKey("current");
      hook.result.current.setNewValue("current value");
    });
    act(() => hook.result.current.saveStringValue());
    act(() => void hook.result.current.confirmPendingAction());
    await waitFor(() => expect(pending.has("current")).toBe(true));

    await act(async () => {
      if (settlement === "resolve") pending.get("old")?.resolve(completed("set_string", { key: "old" }));
      else pending.get("old")?.reject(new Error("Old target failed"));
    });
    expect(hook.result.current.confirmDialog.pending).toBe(true);
    expect(hook.result.current.confirmDialog.details).toContainEqual({ label: "Key", value: "current" });
    expect(hook.result.current.newValue).toBe("current value");
    expect(hook.result.current.confirmDialog.error).toBe("");
    await act(async () => pending.get("current")?.resolve(completed("set_string", { key: "current" })));
    expect(hook.result.current.confirmDialog.open).toBe(false);
  });

  it("does not dispatch the same confirmation twice before the pending state renders", async () => {
    let finish: ActionResolver = () => {
      throw new Error("Write was not dispatched");
    };
    actionImplementation = () =>
      new Promise<ConnectorActionResponse | null>((resolve) => {
        finish = resolve;
      });
    const { result } = renderBrowser();
    await waitFor(() => expect(result.current.mutationLocked).toBe(false));
    act(() => {
      result.current.setNewKey("key");
      result.current.setNewValue("value");
    });
    act(() => result.current.saveStringValue());
    act(() => {
      void result.current.confirmPendingAction();
      void result.current.confirmPendingAction();
    });
    expect(vi.mocked(runGuardedConnectorAction)).toHaveBeenCalledOnce();
    await act(async () => finish(completed("set_string", { key: "key" })));
  });
});

function completed(actionName: string, output: unknown): ConnectorActionResponse {
  return {
    request_id: 1,
    status: "completed",
    target_ref: "redis:1:1",
    connector_kind: "redis",
    action_name: actionName,
    retry_policy: { class: "read_only", guidance: "Safe to retry." },
    output,
  };
}

function responseFor(actionName: string, input: Record<string, unknown>): unknown {
  const outputs: Record<string, unknown> = {
    scan_keys: { keys: ["alpha", "beta"], next_cursor: "0" },
    get_key: { key: input.key, type: "string", value: input.key, ttl_ms: -1, truncated: false },
    set_string: { key: input.key },
  };
  return outputs[actionName] || {};
}
