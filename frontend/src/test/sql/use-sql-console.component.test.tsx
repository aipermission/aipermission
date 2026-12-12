import { connectorActionRequest } from "../connector-action-fixtures";
import { StrictMode } from "react";
import type { ComponentType, ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiPost } from "../../lib/api";
import { useSQLConsole } from "../../connectors/templates/_shared/use-sql-console";
import type { SQLConsoleProps } from "../../connectors/templates/_shared/use-sql-console";

// async-owner: src/connectors/templates/_shared/use-sql-metadata.ts

vi.mock("../../lib/api", () => ({ apiPost: vi.fn(), apiGet: vi.fn(async () => []), currentWorkspaceBinding: () => "sql-test" }));
const post = vi.mocked(apiPost);

const config = {
  label: "Test SQL",
  queryAction: "query_readonly",
  describeAction: "describe_table",
  metadataSQL: "SELECT metadata",
  metadataReason: "load test metadata",
  manualReason: "manual test query",
  browserLabel: "Schema",
};

beforeEach(() => {
  post.mockReset();
  post.mockImplementation(async (_path, payload) =>
    completed(
      connectorActionRequest(payload).input.sql === config.metadataSQL
        ? metadataOutput("public", "users")
        : { columns: ["id"], rows: [{ id: 1 }] },
    ),
  );
});

function renderConsole(overrides: Partial<SQLConsoleProps> = {}, options: { wrapper?: ComponentType<{ children: ReactNode }> } = {}) {
  const props: SQLConsoleProps = {
    config,
    target: { ref: "test-sql:1:1", name: "Test database", config: { host: "db", port: 1234, database: "app" } },
    approvals: { data: [] },
    session: { active: true, startedAt: "2026-09-07T12:00:00Z" },
    onRefreshActivity: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
  return { ...renderHook((next: SQLConsoleProps) => useSQLConsole(next), { initialProps: props, ...options }), props };
}

describe("useSQLConsole", () => {
  it("loads autocomplete metadata through the configured connector action", async () => {
    const { result } = renderConsole();

    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));

    expect(result.current.browserTables).toEqual([expect.objectContaining({ schema: "public", table: "users", columnCount: 1 })]);
    expect(apiPost).toHaveBeenCalledWith(
      "/api/connector-actions/local-run",
      {
        target_ref: "test-sql:1:1",
        action_name: "query_readonly",
        input: { sql: "SELECT metadata", max_rows: 5000 },
        reason: "load test metadata",
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it("keeps loaded metadata authoritative when activity refresh throws synchronously", async () => {
    const { result } = renderConsole({
      onRefreshActivity: () => {
        throw new Error("activity refresh unavailable");
      },
    });

    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    expect(result.current.metadata.error).toBe("");
    expect(result.current.metadata.tables).toHaveLength(1);
  });

  it("uses exact identifier policy before requesting lazy ClickHouse metadata", async () => {
    post.mockImplementation(async (_path, payload) => {
      if (connectorActionRequest(payload).input.sql === config.metadataSQL) return completed(metadataOutput("Analytics", "Users"));
      return completed(metadataOutput("unexpected", "describe"));
    });
    const { result } = renderConsole({ config: { ...config, identifierPolicy: "exact" } });
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));

    act(() => result.current.setSQL("SELECT * FROM Analytics.Users"));
    await act(async () => new Promise<void>((resolve) => window.setTimeout(resolve, 300)));

    expect(apiPost).toHaveBeenCalledOnce();
    expect(result.current.metadata.tables[0]).toMatchObject({ schema: "Analytics", table: "Users", column: "id" });
  });

  it("loads missing ClickHouse columns with the exact metadata identity", async () => {
    post.mockImplementation(async (_path, payload) => {
      if (connectorActionRequest(payload).input.sql === config.metadataSQL) {
        return completed({ rows: [{ table_schema: "Analytics", table_name: "Users" }] });
      }
      return completed(metadataOutput("Analytics", "Users"));
    });
    const { result } = renderConsole({ config: { ...config, identifierPolicy: "exact" } });
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));

    act(() => result.current.setSQL("SELECT * FROM Analytics.Users"));
    await waitFor(() => expect(apiPost).toHaveBeenCalledTimes(2));

    expect(apiPost).toHaveBeenLastCalledWith(
      "/api/connector-actions/local-run",
      {
        target_ref: "test-sql:1:1",
        action_name: "describe_table",
        input: { schema: "Analytics", table: "Users" },
        reason: "load test metadata",
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    await waitFor(() =>
      expect(result.current.metadata.tables).toContainEqual(expect.objectContaining({ schema: "Analytics", table: "Users", column: "id" })),
    );
  });

  it("survives StrictMode effect replay without leaving metadata stuck loading", async () => {
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const { result } = renderConsole({}, { wrapper });

    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    expect(result.current.metadata.tables).toHaveLength(1);
  });

  it("discards metadata returned after the connector target changes", async () => {
    const pending = new Map<string, (_response: ReturnType<typeof completed>) => void>();
    post.mockImplementation(
      (_path, payload) =>
        new Promise<ReturnType<typeof completed>>((resolve) => pending.set(connectorActionRequest(payload).target_ref, resolve)),
    );
    const { result, rerender, props } = renderConsole();
    await waitFor(() => expect(pending.has("test-sql:1:1")).toBe(true));

    rerender({ ...props, target: { ...props.target, ref: "test-sql:2:2" } });
    await waitFor(() => expect(pending.has("test-sql:2:2")).toBe(true));
    const resolveFirst = pending.get("test-sql:1:1");
    if (!resolveFirst) throw new Error("First metadata request was not dispatched");
    await act(async () => resolveFirst(completed(metadataOutput("stale", "ignored"))));
    expect(result.current.metadata.tables).toEqual([]);

    const resolveSecond = pending.get("test-sql:2:2");
    if (!resolveSecond) throw new Error("Second metadata request was not dispatched");
    await act(async () => resolveSecond(completed(metadataOutput("current", "events"))));
    await waitFor(() => expect(result.current.metadata.tables[0]).toMatchObject({ schema: "current", table: "events" }));
  });

  it("runs the current SQL against the captured target and keeps the editor text", async () => {
    const { result } = renderConsole();
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    post.mockClear();
    act(() => {
      result.current.setSQL("SELECT id FROM users");
      result.current.setMaxRows("25");
    });

    await act(async () => result.current.runQuery());

    expect(apiPost).toHaveBeenCalledWith(
      "/api/connector-actions/local-run",
      {
        target_ref: "test-sql:1:1",
        action_name: "query_readonly",
        input: { sql: "SELECT id FROM users", max_rows: 25 },
        reason: "manual test query",
      },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(result.current.sql).toBe("SELECT id FROM users");
    expect(result.current.selectedID).toBe(41);
    expect(result.current.runState).toEqual({ state: "idle", error: "" });
  });

  it("ignores a query result returned after the connector target changes", async () => {
    let resolveQuery: ((_response: ReturnType<typeof completed>) => void) | undefined;
    post.mockImplementation((_path, payload) => {
      if (connectorActionRequest(payload).input.sql === config.metadataSQL)
        return Promise.resolve(completed(metadataOutput("public", "users")));
      return new Promise<ReturnType<typeof completed>>((resolve) => (resolveQuery = resolve));
    });
    const { result, rerender, props } = renderConsole();
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    act(() => result.current.setSQL("SELECT 1"));
    let queryPromise: Promise<void> | undefined;
    act(() => {
      queryPromise = result.current.runQuery();
    });
    await waitFor(() => expect(resolveQuery).toBeTypeOf("function"));
    if (!resolveQuery) throw new Error("Query request was not dispatched");
    const resolve = resolveQuery;

    rerender({ ...props, target: { ...props.target, ref: "test-sql:2:2" } });
    await act(async () => {
      resolve(completed({ columns: ["value"], rows: [{ value: 1 }] }));
      await queryPromise;
    });

    expect(result.current.selectedID).toBeNull();
    expect(result.current.runState).toEqual({ state: "idle", error: "" });
  });

  it("never falls back to a different result after a failed or superseded activity refresh", async () => {
    const first = {
      id: 40,
      created_at: "2026-09-07T12:01:00Z",
      target_ref: "test-sql:1:1",
      action_name: "query_readonly",
      status: "completed" as const,
    };
    const { result, props, rerender } = renderConsole({ approvals: { state: "ready", data: [first] } });
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    expect(result.current.selected?.id).toBe(40);
    act(() => result.current.setSQL("SELECT 2"));
    await act(async () => result.current.runQuery());
    expect(result.current.selected).toBeNull();
    rerender({ ...props, approvals: { state: "error", data: [first] } });
    expect(result.current.selected).toBeNull();
    expect(result.current.runState.error).toContain("Request #41");
    rerender({ ...props, approvals: { state: "ready", data: [{ ...first, id: 42 }, first] } });
    expect(result.current.selected).toBeNull();
    rerender({ ...props, approvals: { state: "ready", data: [first, { ...first, id: 41 }] } });
    expect(result.current.selected?.id).toBe(41);
    expect(result.current.runState.error).toBe("");
  });

  it("reports activity refresh failure without calling a completed query failed", async () => {
    const onRefreshActivity = vi.fn().mockResolvedValue(undefined);
    const { result } = renderConsole({ onRefreshActivity });
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    await waitFor(() => expect(onRefreshActivity).toHaveBeenCalled());
    onRefreshActivity.mockRejectedValueOnce(new Error("activity unavailable"));
    act(() => result.current.setSQL("SELECT 1"));

    await act(async () => result.current.runQuery());

    expect(result.current.runState).toEqual({
      state: "error",
      error: "Query completed, but activity refresh failed: activity unavailable",
    });
  });

  it("keeps a pending query authoritative when refreshing its activity fails", async () => {
    const onRefreshActivity = vi.fn().mockResolvedValue(undefined);
    const { result } = renderConsole({ onRefreshActivity });
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    await waitFor(() => expect(onRefreshActivity).toHaveBeenCalledOnce());
    onRefreshActivity.mockRejectedValueOnce(new Error("Activity unavailable"));
    post.mockClear().mockResolvedValueOnce({ status: "approval_pending", request_id: 42, display_text: "Operator approval required" });
    act(() => result.current.setSQL("SELECT 1"));

    await act(async () => result.current.runQuery());

    expect(post).toHaveBeenCalledOnce();
    expect(onRefreshActivity).toHaveBeenCalledTimes(2);
    expect(result.current.runState).toEqual({ state: "idle", error: "Operator approval required" });
    expect(result.current.selectedID).toBeNull();
    expect(result.current.sql).toBe("SELECT 1");
    expect(result.current.editorFocusTick).toBe(1);
  });

  it("handles non-Error query failures without rejecting the UI event", async () => {
    const { result } = renderConsole();
    await waitFor(() => expect(result.current.metadata.state).toBe("ready"));
    post.mockRejectedValueOnce(null);
    act(() => result.current.setSQL("SELECT 1"));

    await act(async () => {
      await result.current.runQuery();
    });
    expect(result.current.runState).toEqual({ state: "error", error: "Query failed." });
  });
});

describe("manual SQL admission", () => {
  it("claims a query synchronously before repeated keyboard submissions", async () => {
    const pending = deferredQuery();
    const hook = renderConsole();
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    act(() => hook.result.current.setSQL("SELECT 1"));
    post.mockClear().mockImplementation(() => pending.promise);
    const run = hook.result.current.runQuery;
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => {
      first = run();
      second = run();
    });
    expect(post).toHaveBeenCalledOnce();
    await act(async () => {
      pending.resolve(completed({ rows: [{ result: 1 }] }));
      await first;
      await second;
    });
    expect(hook.result.current.runState.state).toBe("idle");
    expect(hook.result.current.sql).toBe("SELECT 1");
    expect(hook.result.current.editorFocusTick).toBe(1);
    post.mockResolvedValue(completed({ rows: [] }));
    await act(async () => {
      await hook.result.current.runQuery();
    });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it.each(["success", "failure"])("retires pending query %s when closing and reopening the same session", async (outcome) => {
    const pending = deferredQuery();
    const hook = renderConsole();
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    act(() => hook.result.current.setSQL("SELECT 1"));
    post.mockImplementationOnce(() => pending.promise);
    let old!: Promise<void>;
    act(() => {
      old = hook.result.current.runQuery();
    });
    const signal = post.mock.calls.at(-1)?.[2]?.signal;
    hook.rerender({ ...hook.props, session: { ...hook.props.session!, active: false } });
    expect(signal?.aborted).toBe(true);
    hook.rerender(hook.props);
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    await act(async () => {
      await hook.result.current.runQuery();
    });
    const focus = hook.result.current.editorFocusTick;
    await act(async () => {
      if (outcome === "success") pending.resolve({ ...completed({ rows: [] }), request_id: 99 });
      else pending.reject(new Error("Old query failed"));
      await old;
    });
    expect(hook.result.current.selectedID).toBe(41);
    expect(hook.result.current.runState).toEqual({ state: "idle", error: "" });
    expect(hook.result.current.editorFocusTick).toBe(focus);
  });

  it("rejects retained query handlers after target replacement and unmount", async () => {
    const hook = renderConsole();
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    act(() => hook.result.current.setSQL("SELECT 1"));
    const old = hook.result.current.runQuery;
    hook.rerender({ ...hook.props, target: { ...hook.props.target, ref: "test-sql:2:2" } });
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    post.mockClear();
    await act(async () => {
      await old();
    });
    expect(post).not.toHaveBeenCalled();
    const current = hook.result.current.runQuery;
    hook.unmount();
    await current();
    expect(post).not.toHaveBeenCalled();
  });

  it("releases failed-query admission for a deliberate retry", async () => {
    const hook = renderConsole();
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    act(() => hook.result.current.setSQL("SELECT 1"));
    post.mockClear().mockRejectedValueOnce(new Error("Query unavailable"));
    await act(async () => {
      await hook.result.current.runQuery();
    });
    expect(hook.result.current.runState.error).toBe("Query unavailable");
    await act(async () => {
      await hook.result.current.runQuery();
    });
    expect(hook.result.current.runState.state).toBe("idle");
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("does not release a newer pending query when the retired query finishes", async () => {
    const older = deferredQuery();
    const newer = deferredQuery();
    const hook = renderConsole();
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    act(() => hook.result.current.setSQL("SELECT 1"));
    post.mockImplementationOnce(() => older.promise);
    let first!: Promise<void>;
    act(() => {
      first = hook.result.current.runQuery();
    });
    hook.rerender({ ...hook.props, session: { ...hook.props.session!, active: false } });
    hook.rerender(hook.props);
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    post.mockImplementationOnce(() => newer.promise);
    let second!: Promise<void>;
    act(() => {
      second = hook.result.current.runQuery();
    });
    await act(async () => {
      older.resolve(completed({ rows: [] }));
      await first;
    });
    const calls = post.mock.calls.length;
    await act(async () => {
      await hook.result.current.runQuery();
    });
    expect(post).toHaveBeenCalledTimes(calls);
    expect(hook.result.current.runState.state).toBe("running");
    await act(async () => {
      newer.resolve(completed({ rows: [] }));
      await second;
    });
    expect(hook.result.current.runState.state).toBe("idle");
  });

  it("resets busy query UI when only the configured action changes", async () => {
    const pending = deferredQuery();
    const hook = renderConsole();
    await waitFor(() => expect(hook.result.current.metadata.state).toBe("ready"));
    act(() => hook.result.current.setSQL("SELECT 1"));
    post.mockImplementationOnce(() => pending.promise);
    let old!: Promise<void>;
    act(() => {
      old = hook.result.current.runQuery();
    });
    hook.rerender({ ...hook.props, config: { ...config, queryAction: "query_other" } });
    expect(hook.result.current.runState).toEqual({ state: "idle", error: "" });
    expect(hook.result.current.selectedID).toBeNull();
    await act(async () => {
      pending.resolve(completed({ rows: [] }));
      await old;
    });
    expect(hook.result.current.runState.state).toBe("idle");
    expect(hook.result.current.sql).toBe("SELECT 1");
  });
});

function deferredQuery() {
  let resolve!: (_value: ReturnType<typeof completed>) => void;
  let reject!: (_error: Error) => void;
  const promise = new Promise<ReturnType<typeof completed>>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function completed(output: Record<string, unknown>) {
  return { id: 41, request_id: 41, status: "completed", action_name: "query_readonly", output };
}

function metadataOutput(schema: string, table: string) {
  return {
    columns: ["table_schema", "table_name", "column_name", "data_type", "ordinal_position"],
    rows: [{ table_schema: schema, table_name: table, column_name: "id", data_type: "integer", ordinal_position: 1 }],
  };
}
