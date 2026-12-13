import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiGet, apiPut } from "./api";
import { connectorActionCacheKey, useConnectorPermissions } from "./use-connector-permissions";
import {
  connectorPermissionFixture as permission,
  connectorPermissionSnapshot as snapshot,
} from "../test/connector-permission-fixtures.ts";

vi.mock("./api", () => ({
  apiGet: vi.fn(),
  apiPut: vi.fn(),
}));

function deferred() {
  let resolve!: (_value: unknown) => void;
  const promise = new Promise<unknown>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.mocked(apiGet).mockReset();
  vi.mocked(apiPut).mockReset();
});

describe("useConnectorPermissions", () => {
  it("does not let an older permission load overwrite the latest token set", async () => {
    const first = deferred();
    const second = deferred();
    vi.mocked(apiGet).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const { result } = renderHook(() => useConnectorPermissions());

    act(() => {
      void result.current.loadAllConnectorPermissions([{ id: 1 }]);
      void result.current.loadAllConnectorPermissions([{ id: 2 }]);
    });
    await act(async () => first.resolve({ items: [{ action_name: "old" }] }));
    expect(result.current.connectorPermissionState.data).toEqual({});

    await act(async () => second.resolve(snapshot([permission({ action_name: "new" })], "r2")));
    expect(result.current.connectorPermissionState.data).toEqual({ 2: [permission({ action_name: "new" })] });
  });

  it("rejects a strict permission refresh when a newer load supersedes it", async () => {
    const stale = deferred();
    vi.mocked(apiGet).mockReturnValueOnce(stale.promise);
    const { result } = renderHook(() => useConnectorPermissions());

    let strictRefresh: ReturnType<ReturnType<typeof useConnectorPermissions>["loadAllConnectorPermissions"]> | undefined;
    await act(async () => {
      strictRefresh = result.current.loadAllConnectorPermissions([{ id: 1 }], { requireCurrent: true });
      await result.current.loadAllConnectorPermissions([]);
      stale.resolve({ items: [{ action_name: "stale" }] });
      await expect(strictRefresh).rejects.toThrow("Permission refresh was superseded");
    });

    expect(result.current.connectorPermissionState.data).toEqual({});
  });

  it("rejects a strict permission refresh when the current request fails", async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new Error("permission service unavailable"));
    const { result } = renderHook(() => useConnectorPermissions());

    await act(async () => {
      await expect(result.current.loadAllConnectorPermissions([{ id: 1 }], { requireCurrent: true })).rejects.toThrow(
        "permission service unavailable",
      );
    });

    expect(result.current.connectorPermissionState).toMatchObject({ state: "error", error: "permission service unavailable" });
  });

  it("rejects a malformed current permission snapshot without committing it", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ items: [permission({ execution_rule: "future" })], revision: "r1" });
    const { result } = renderHook(() => useConnectorPermissions());

    await act(async () => {
      await expect(result.current.loadAllConnectorPermissions([{ id: 1 }], { requireCurrent: true })).rejects.toThrow(
        "Invalid token permission response from gateway.",
      );
    });

    expect(result.current.connectorPermissionState).toMatchObject({ state: "error", data: {} });
  });

  it("keeps the newest action catalog for the same target profile", async () => {
    const first = deferred();
    const second = deferred();
    vi.mocked(apiGet).mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const target = { connector_kind: "example", target_id: 7, profile_id: 9 };
    const cacheKey = connectorActionCacheKey(target, target.profile_id);
    const { result } = renderHook(() => useConnectorPermissions());

    act(() => {
      void result.current.loadConnectorActions(target);
      void result.current.loadConnectorActions(target);
    });
    await act(async () => second.resolve({ items: [{ name: "new" }] }));
    expect(result.current.connectorPermissionState.actionsByTargetRef[cacheKey]).toEqual([{ name: "new" }]);

    await act(async () => first.resolve({ items: [{ name: "old" }] }));
    expect(result.current.connectorPermissionState.actionsByTargetRef[cacheKey]).toEqual([{ name: "new" }]);
    for (const invalid of [
      { description: "missing name" },
      { name: "" },
      { name: "read", risk: true },
      { name: "read", category: [] },
      { name: "read", description: {} },
    ]) {
      vi.mocked(apiGet).mockResolvedValueOnce({ items: [invalid] });
      await act(async () => result.current.loadConnectorActions(target));
      expect(result.current.connectorPermissionState.actionsByTargetRef[cacheKey]).toEqual([{ name: "new" }]);
      expect(result.current.connectorPermissionState.error).toBe("Invalid connector action catalog from gateway.");
    }
  });

  it("does not let an older permission GET overwrite a successful mutation", async () => {
    const load = deferred();
    let loadSignal: AbortSignal | undefined;
    vi.mocked(apiGet).mockImplementationOnce((_path, options) => {
      loadSignal = options?.signal;
      return load.promise;
    });
    vi.mocked(apiPut).mockResolvedValueOnce(snapshot([permission({ action_name: "write", execution_rule: "always_run" })], "r2"));
    const { result } = renderHook(() => useConnectorPermissions());

    let loadResult: ReturnType<ReturnType<typeof useConnectorPermissions>["loadAllConnectorPermissions"]> | undefined;
    await act(async () => {
      loadResult = result.current.loadAllConnectorPermissions([{ id: 1 }]);
      await result.current.replaceTokenConnectorPermissions(1, [
        { target_id: 7, profile_id: 9, action_name: "write", execution_rule: "always_run" },
      ]);
    });
    expect(loadSignal?.aborted).toBe(true);
    expect(result.current.connectorPermissionState.data[1]).toEqual([permission({ action_name: "write", execution_rule: "always_run" })]);

    await act(async () => load.resolve({ items: [{ action_name: "old", execution_rule: "disabled" }] }));
    await loadResult;
    expect(result.current.connectorPermissionState.data[1]).toEqual([permission({ action_name: "write", execution_rule: "always_run" })]);
  });

  it("submits the server revision and advances it after a permission update", async () => {
    vi.mocked(apiGet).mockResolvedValueOnce({ items: [], revision: "permissions-1" });
    vi.mocked(apiPut).mockResolvedValueOnce(snapshot([permission({ action_name: "read" })], "permissions-2"));
    const { result } = renderHook(() => useConnectorPermissions());

    await act(async () => result.current.loadAllConnectorPermissions([{ id: 1 }]));
    await act(async () =>
      result.current.replaceTokenConnectorPermissions(1, [
        { target_id: 7, profile_id: 9, action_name: "read", execution_rule: "approval_required" },
      ]),
    );

    expect(apiPut).toHaveBeenCalledWith(
      "/api/tokens/1/connector-permissions",
      {
        permissions: [
          {
            target_id: 7,
            profile_id: 9,
            action_name: "read",
            execution_rule: "approval_required",
            expires_at: undefined,
          },
        ],
        expected_revision: "permissions-1",
      },
      { signal: expect.any(AbortSignal) },
    );
    expect(result.current.connectorPermissionState.revisionsByToken[1]).toBe("permissions-2");
  });

  it("keeps only the newest mutation result for one token", async () => {
    const first = deferred();
    const second = deferred();
    const signals: (AbortSignal | undefined)[] = [];
    vi.mocked(apiPut)
      .mockImplementationOnce((_path, _body, options) => {
        signals.push(options?.signal);
        return first.promise;
      })
      .mockImplementationOnce((_path, _body, options) => {
        signals.push(options?.signal);
        return second.promise;
      });
    const { result } = renderHook(() => useConnectorPermissions());

    let firstResult: ReturnType<ReturnType<typeof useConnectorPermissions>["replaceTokenConnectorPermissions"]> | undefined;
    let secondResult: ReturnType<ReturnType<typeof useConnectorPermissions>["replaceTokenConnectorPermissions"]> | undefined;
    act(() => {
      firstResult = result.current.replaceTokenConnectorPermissions(1, [
        { target_id: 7, profile_id: 9, action_name: "read", execution_rule: "approval_required" },
      ]);
      secondResult = result.current.replaceTokenConnectorPermissions(1, [
        { target_id: 7, profile_id: 9, action_name: "read", execution_rule: "always_run" },
      ]);
    });
    expect(signals[0]?.aborted).toBe(true);

    await act(async () => second.resolve(snapshot([permission({ action_name: "read", execution_rule: "always_run" })], "r2")));
    await secondResult;
    await act(async () => first.resolve({ items: [{ action_name: "read", execution_rule: "approval_required" }] }));
    await firstResult;

    expect(result.current.connectorPermissionState.data[1]).toEqual([permission({ action_name: "read", execution_rule: "always_run" })]);
  });

  it("does not let a superseded mutation invalidate a later permission load", async () => {
    const staleMutation = deferred();
    const currentLoad = deferred();
    vi.mocked(apiPut)
      .mockReturnValueOnce(staleMutation.promise)
      .mockResolvedValueOnce(snapshot([permission({ action_name: "read", execution_rule: "always_run" })], "r2"));
    vi.mocked(apiGet).mockReturnValueOnce(currentLoad.promise);
    const { result } = renderHook(() => useConnectorPermissions());

    let staleResult: ReturnType<ReturnType<typeof useConnectorPermissions>["replaceTokenConnectorPermissions"]> | undefined;
    await act(async () => {
      staleResult = result.current.replaceTokenConnectorPermissions(1, [
        { target_id: 7, profile_id: 9, action_name: "read", execution_rule: "approval_required" },
      ]);
      await result.current.replaceTokenConnectorPermissions(1, [
        { target_id: 7, profile_id: 9, action_name: "read", execution_rule: "always_run" },
      ]);
    });

    let loadResult: ReturnType<ReturnType<typeof useConnectorPermissions>["loadAllConnectorPermissions"]> | undefined;
    act(() => {
      loadResult = result.current.loadAllConnectorPermissions([{ id: 1 }]);
    });
    await act(async () => staleMutation.resolve({ items: [{ action_name: "read", execution_rule: "approval_required" }] }));
    await staleResult;
    await act(async () => currentLoad.resolve(snapshot([permission({ action_name: "read", execution_rule: "always_run" })], "r3")));
    await loadResult;

    expect(result.current.connectorPermissionState.state).toBe("ready");
    expect(result.current.connectorPermissionState.data[1]).toEqual([permission({ action_name: "read", execution_rule: "always_run" })]);
  });
});

it("reads the initial token list and resets it without transport when it becomes empty", async () => {
  vi.mocked(apiGet).mockResolvedValue(snapshot([permission()], "permissions-1"));
  const { result } = renderHook(() => useConnectorPermissions([{ id: 3 }]));
  await act(async () => result.current.loadAllConnectorPermissions());
  expect(result.current.connectorPermissionState.data).toEqual({ 3: [permission()] });
  await act(async () => result.current.loadAllConnectorPermissions([]));
  expect(result.current.connectorPermissionState).toMatchObject({ state: "ready", data: {}, revisionsByToken: {}, error: null });
  expect(apiGet).toHaveBeenCalledOnce();
});

it("loads actions using a sole profile but never guesses between multiple profiles", async () => {
  vi.mocked(apiGet).mockResolvedValue({ items: [{ name: "inspect", risk: "read" }] });
  const { result } = renderHook(() => useConnectorPermissions());
  await act(async () => result.current.loadConnectorActions({ id: 3, connector_kind: "example", profiles: [{ id: 7 }] }));
  expect(apiGet).toHaveBeenCalledExactlyOnceWith("/api/connector-targets/3/profiles/7/actions", { signal: expect.any(AbortSignal) });
  expect(result.current.connectorPermissionState.actionsByTargetRef["example:3:7"]).toEqual([{ name: "inspect", risk: "read" }]);
  for (const target of [null, undefined, "example", {}, { id: 3, profiles: [{ id: 7 }, { id: 8 }] }]) {
    await act(async () => expect(await result.current.loadConnectorActions(target)).toEqual([]));
  }
  expect(apiGet).toHaveBeenCalledOnce();
  expect(connectorActionCacheKey(undefined, null)).toBe("connector::");
});

it.each([new Error("Catalog unavailable"), null])("reports a current action catalog transport failure safely: %s", async (failure) => {
  vi.mocked(apiGet).mockRejectedValue(failure);
  const { result } = renderHook(() => useConnectorPermissions());
  await act(async () => result.current.loadConnectorActions({ target_id: 3, profile_id: 7 }));
  expect(result.current.connectorPermissionState).toMatchObject({
    state: "error",
    actionsByTargetRef: {},
    error: failure instanceof Error ? failure.message : "Failed to load connector actions.",
  });
});

it("ignores a stale catalog rejection after an explicit selection refresh", async () => {
  let reject!: (_error: Error) => void;
  vi.mocked(apiGet)
    .mockReturnValueOnce(
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
    )
    .mockResolvedValueOnce({ items: [] });
  const { result } = renderHook(() => useConnectorPermissions());
  const target = { target_id: 3, profile_id: 7 };
  let first: Promise<unknown> | undefined;
  act(() => {
    first = result.current.loadConnectorActions(target);
  });
  await act(async () => result.current.loadConnectorActions(target));
  await act(async () => {
    reject(new Error("Stale catalog"));
    await first;
  });
  expect(result.current.connectorPermissionState.error).toBeNull();
  expect(result.current.connectorPermissionState.actionsByTargetRef["connector:3:7"]).toEqual([]);
});

it("returns an empty failed non-strict refresh while retaining the authoritative previous grants", async () => {
  vi.mocked(apiGet)
    .mockResolvedValueOnce(snapshot([permission()], "r1"))
    .mockRejectedValueOnce(null);
  const { result } = renderHook(() => useConnectorPermissions());
  await act(async () => result.current.loadAllConnectorPermissions([{ id: 3 }]));
  await act(async () => expect(await result.current.loadAllConnectorPermissions([{ id: 3 }])).toEqual({}));
  expect(result.current.connectorPermissionState).toMatchObject({
    state: "error",
    data: { 3: [permission()] },
    error: "Failed to load connector permissions.",
  });
});

it.each([new Error("Write unavailable"), null])("preserves grants and the original current mutation rejection: %s", async (failure) => {
  vi.mocked(apiGet).mockResolvedValue(snapshot([permission()], "r1"));
  vi.mocked(apiPut).mockRejectedValue(failure);
  const { result } = renderHook(() => useConnectorPermissions());
  await act(async () => result.current.loadAllConnectorPermissions([{ id: 3 }]));
  await act(async () => expect(result.current.replaceTokenConnectorPermissions(3, [])).rejects.toBe(failure));
  expect(result.current.connectorPermissionState).toMatchObject({
    state: "error",
    data: { 3: [permission()] },
    revisionsByToken: { 3: "r1" },
    error: failure instanceof Error ? failure.message : "Failed to update connector permissions.",
  });
});

it("commits confirmed rows separately and invalidates failed summaries until retry", async () => {
  const { result } = renderHook(() => useConnectorPermissions());
  const tokens = [{ id: 3 }, { id: 4 }];
  for (const strict of [false, true]) {
    vi.mocked(apiGet)
      .mockResolvedValueOnce(snapshot([permission()], "r1"))
      .mockRejectedValueOnce(new Error("offline"));
    await act(async () => {
      const load = result.current.loadAllConnectorPermissions(tokens, { requireCurrent: strict });
      if (strict) await expect(load).rejects.toThrow("offline");
      else await expect(load).resolves.toEqual({ 3: [permission()] });
    });
    expect(result.current.connectorPermissionState).toMatchObject({ state: "error", failedTokenIDs: [4], data: { 3: [permission()] } });
  }
  vi.mocked(apiGet).mockResolvedValue(snapshot([], "r2"));
  await act(async () => result.current.loadAllConnectorPermissions(tokens));
  expect(result.current.connectorPermissionState).toMatchObject({ state: "ready", failedTokenIDs: [], data: { 3: [], 4: [] } });
});

it("clears only the repaired token's failed summary after its permission write is confirmed", async () => {
  vi.mocked(apiGet)
    .mockResolvedValueOnce(snapshot([permission()], "r1"))
    .mockRejectedValueOnce(new Error("token 4 unavailable"))
    .mockRejectedValueOnce(new Error("token 5 unavailable"));
  const { result } = renderHook(() => useConnectorPermissions());
  await act(async () => result.current.loadAllConnectorPermissions([{ id: 3 }, { id: 4 }, { id: 5 }]));
  expect(result.current.connectorPermissionState.failedTokenIDs).toEqual([4, 5]);
  vi.mocked(apiPut).mockResolvedValueOnce(snapshot([], "repaired-4"));
  await act(async () => result.current.replaceTokenConnectorPermissions(4, []));
  expect(apiPut).toHaveBeenCalledWith(
    "/api/tokens/4/connector-permissions",
    { permissions: [], expected_revision: "" },
    { signal: expect.any(AbortSignal) },
  );
  expect(result.current.connectorPermissionState).toMatchObject({
    data: { 3: [permission()], 4: [] },
    failedTokenIDs: [5],
    revisionsByToken: { 3: "r1", 4: "repaired-4" },
  });
});
