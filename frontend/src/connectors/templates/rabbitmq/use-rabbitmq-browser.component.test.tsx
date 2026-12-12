import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { apiGet } from "../../../lib/api";
import { runGuardedConnectorAction } from "../_shared/action-runner";
import { useRabbitMQBrowser } from "./use-rabbitmq-browser";
import type { RabbitBrowserProps } from "./browser-types";
import type { ConnectorActionResponse } from "../../../lib/gateway-contracts/security-contracts";
import { mutationTestWorkspace, setupMutationRetryStorage } from "../../../test/connector-mutation-test-state";
import { connectorApprovalFixture } from "../../../test/connector-action-fixtures";
import type { ConnectorApproval } from "../../../lib/gateway-contracts/security-contracts";
import { isDefinitiveConnectorActionStatus } from "../../../lib/gateway-contracts/connector-action-contract";

setupMutationRetryStorage();

vi.mock("../_shared/action-runner", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../_shared/action-runner")>()),
  runGuardedConnectorAction: vi.fn(),
}));
vi.mock("../../../lib/api", () => ({ apiGet: vi.fn(), currentWorkspaceBinding: () => browserWorkspace }));
let browserWorkspace = mutationTestWorkspace;

const queues = [
  { name: "jobs.ready", vhost: "/", messages: 2 },
  { name: "jobs.failed", vhost: "/", messages: 1 },
];
const mockedGet = vi.mocked(apiGet);
const mockedRunner = vi.mocked(runGuardedConnectorAction);
const remoteRequests = new Map<number, ConnectorApproval>();
type ActionResolver = (_value: ConnectorActionResponse | null) => void;

function actionResponse(output: unknown, extra: Partial<ConnectorActionResponse> = {}): ConnectorActionResponse {
  return {
    status: "completed",
    request_id: 1,
    target_ref: "rabbitmq:1:1",
    connector_kind: "rabbitmq",
    action_name: "fixture",
    retry_policy: { class: "read_only", guidance: "Read again." },
    output,
    ...extra,
  };
}

beforeEach(() => {
  browserWorkspace = mutationTestWorkspace;
  mockedGet.mockReset();
  remoteRequests.clear();
  mockedGet.mockImplementation(async (path) => {
    const url = new URL(path, "http://localhost");
    const id = Number(url.pathname.split("/").at(-1));
    if (id) {
      const item = remoteRequests.get(id);
      if (!item) throw new Error("Synthetic request has not been observed");
      return item;
    }
    return [...remoteRequests.values()].filter(
      (item) =>
        item.target_ref === url.searchParams.get("target_ref") &&
        item.action_name === url.searchParams.get("action_name") &&
        !isDefinitiveConnectorActionStatus(item.status),
    );
  });
  mockedRunner.mockReset();
  mockedRunner.mockImplementation(async ({ actionName, input }) => responseFor(actionName, input));
});

function renderBrowser(approvals: NonNullable<RabbitBrowserProps["approvals"]> = { state: "ready", data: [] }) {
  const initialProps: { activity: NonNullable<RabbitBrowserProps["approvals"]>; targetRef?: string } = {
    activity: approvals,
    targetRef: "rabbitmq:1:1",
  };
  return renderHook(
    ({ activity, targetRef = "rabbitmq:1:1" }) => {
      recordRemoteActivity(activity);
      return useRabbitMQBrowser({
        target: { ref: targetRef, config: { vhost: "/" } },
        approvals: activity,
        session: { active: true, startedAt: "now" },
        onRefreshActivity: vi.fn(),
      });
    },
    { initialProps },
  );
}

it("does not clear a new workspace draft when an old workspace publish completes", async () => {
  let finish!: ActionResolver;
  mockedRunner.mockImplementation(async ({ actionName, input }) =>
    actionName === "publish_message"
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : responseFor(actionName, input),
  );
  const rendered = renderBrowser();
  await waitFor(() => expect(rendered.result.current.publishLocked).toBe(false));
  act(() => rendered.result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "old workspace draft" })));
  act(() => {
    void rendered.result.current.publishMessage();
  });
  await waitFor(() => expect(finish).toBeTypeOf("function"));
  browserWorkspace = "next-rabbit-workspace";
  rendered.rerender({ activity: { state: "ready", data: [] }, targetRef: "rabbitmq:1:1" });
  await waitFor(() => expect(rendered.result.current.publishLocked).toBe(false));
  act(() => rendered.result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "new workspace draft" })));
  await act(async () => {
    finish(actionResponse({ routed: true }));
  });
  expect(rendered.result.current.publish.payload).toBe("new workspace draft");
});

it("distinguishes unavailable, limited, partial and complete binding lists across selections", async () => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  for (const [limit, truncated, count, status] of [
    [false, false, -1, "unavailable"],
    [true, false, 0, "partial"],
    [false, true, 250, "partial"],
    [false, false, 250, "complete"],
    [false, false, 0, "complete"],
  ] as const) {
    mockedRunner.mockImplementation(async ({ actionName, input }) => {
      if (actionName !== "list_bindings") return responseFor(actionName, input);
      if (count < 0) throw new Error("bindings failed");
      return actionResponse({ bindings: Array.from({ length: count }, () => ({})), scan_limit_reached: limit, truncated });
    });
    await act(async () => result.current.selectQueue("jobs.ready"));
    expect(result.current.queueDetail?.name).toBe("jobs.ready");
    expect(result.current.bindingStatus).toBe(status);
    expect(result.current.bindingScanLimited).toBe(limit);
    expect(result.current.bindings).toHaveLength(Math.max(0, count));
  }
});

it("keeps malformed remote identities out of the queue workspace", async () => {
  mockedRunner.mockImplementation(async ({ actionName }) =>
    actionResponse(actionName === "list_queues" ? { queues: [null, { name: {} }, { name: "valid", state: [] }] } : { name: {} }),
  );
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(1));
  expect(result.current.queues[0].name).toBe("valid");
  expect(result.current.queues[0].state).toBeUndefined();
  await act(async () => result.current.selectQueue("valid"));
  expect(result.current.queueDetail).toBeNull();
  expect(result.current.bindings).toEqual([]);
});

it("loads and filters RabbitMQ queues through connector-owned state", async () => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => result.current.setPattern("FAILED"));
  expect(result.current.filteredQueues.map((queue) => queue.name)).toEqual(["jobs.failed"]);
});

it("keeps the current queue list when a refresh returns no action item", async () => {
  mockedRunner.mockResolvedValue(null);
  const { result } = renderBrowser();

  await act(async () => result.current.refreshQueues());

  expect(result.current.queues).toEqual([]);
});

it("retires queue detail and messages when a refresh no longer contains the selection", async () => {
  mockedRunner.mockImplementation(async ({ actionName, input }) =>
    actionName === "list_bindings" ? actionResponse({ bindings: [{ routing_key: "jobs.ready" }] }) : responseFor(actionName, input),
  );
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  await act(async () => result.current.selectQueue("jobs.ready"));
  expect(result.current.queueDetail?.name).toBe("jobs.ready");
  expect(result.current.bindings).toEqual([{ routing_key: "jobs.ready" }]);
  mockedRunner.mockResolvedValueOnce(actionResponse({ messages: [{ payload: "sample" }] }));
  await act(async () => result.current.peekMessages());
  expect(result.current.messages).toEqual([{ payload: "sample" }]);

  mockedRunner.mockResolvedValueOnce(actionResponse(null));
  await act(async () => result.current.refreshQueues());

  expect(result.current.queues).toEqual([]);
  expect(result.current.activeQueue).toBe("");
  expect(result.current.queueDetail).toBeNull();
  expect(result.current.messages).toEqual([]);
  expect(result.current.bindings).toEqual([]);
});

it.each(["get_queue", "list_bindings"])("recovers queue reads after a rejected %s request", async (failedAction) => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  mockedRunner.mockImplementation(async (options) => {
    if (options.actionName !== failedAction) return responseFor(options.actionName, options.input);
    options.setState({
      state: options.suppressError ? "idle" : "error",
      error: options.suppressError ? "" : "Fixture read failed",
      message: "",
    });
    throw new Error("Fixture read failed");
  });
  await act(async () => result.current.selectQueue("jobs.ready"));
  expect(result.current.bindings).toEqual([]);
  expect(result.current.state.error).toBe(failedAction === "get_queue" ? "Fixture read failed" : "");
  expect(result.current.queueDetail?.name).toBe(failedAction === "get_queue" ? undefined : "jobs.ready");

  mockedRunner.mockImplementation(async ({ actionName, input }) =>
    actionName === "list_bindings" ? actionResponse({ bindings: [{ routing_key: "jobs.failed" }] }) : responseFor(actionName, input),
  );
  await act(async () => result.current.selectQueue("jobs.failed"));
  expect(result.current.activeQueue).toBe("jobs.failed");
  expect(result.current.queueDetail?.name).toBe("jobs.failed");
  expect(result.current.bindings).toEqual([{ routing_key: "jobs.failed" }]);
});

it("starts with no queue or dispatch when no session has been supplied", async () => {
  const { result } = renderHook(() => useRabbitMQBrowser({ target: { ref: "rabbitmq:1:1" }, onRefreshActivity: vi.fn() }));
  await act(async () => {
    await result.current.refreshQueues();
    await result.current.selectQueue("jobs.ready");
    await result.current.peekMessages();
  });
  expect(mockedRunner).not.toHaveBeenCalled();
  expect(result.current.activeSession.active).toBe(false);
  expect(result.current.queues).toEqual([]);
  expect(result.current.vhost).toBe("/");
});

it("blocks refresh, selection and an otherwise valid publish after the session closes", async () => {
  const { result, rerender } = renderHook(
    ({ active }) =>
      useRabbitMQBrowser({
        target: { ref: "rabbitmq:1:1", config: { vhost: "/" } },
        approvals: { state: "ready", data: [] },
        session: { active, startedAt: "same-session" },
        onRefreshActivity: vi.fn(),
      }),
    { initialProps: { active: true } },
  );
  await waitFor(() => expect(result.current.publishLocked).toBe(false));
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  await act(async () => result.current.selectQueue("jobs.ready"));
  act(() => result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "valid draft" })));
  rerender({ active: false });
  expect(result.current.activeQueue).toBe("jobs.ready");
  expect(result.current.publishLocked).toBe(false);
  mockedRunner.mockClear();
  await act(async () => {
    await result.current.refreshQueues();
    await result.current.selectQueue("jobs.failed");
    await result.current.publishMessage();
  });
  expect(mockedRunner).not.toHaveBeenCalled();
  expect(result.current.activeQueue).toBe("jobs.ready");
  expect(result.current.publish.payload).toBe("valid draft");
});

it("clears queue identity when the operator changes vhost", async () => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  await act(async () => result.current.selectQueue("jobs.ready"));
  expect(result.current.queueDetail?.name).toBe("jobs.ready");

  act(() => result.current.setVhostDraft("/other"));
  act(() => result.current.applyVhost());
  expect(result.current.activeQueue).toBe("");
  expect(result.current.queueDetail).toBeNull();
  expect(result.current.bindings).toEqual([]);
});

it("keeps the selected queue when the vhost value does not change", async () => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  await act(async () => result.current.selectQueue("jobs.ready"));
  expect(result.current.queueDetail?.name).toBe("jobs.ready");

  act(() => result.current.setVhostDraft("/"));
  act(() => result.current.applyVhost());

  expect(result.current.activeQueue).toBe("jobs.ready");
  expect(result.current.queueDetail?.name).toBe("jobs.ready");
});

it("retires busy queue reads when the operator changes vhost", async () => {
  let resolveDetail: ActionResolver = () => {};
  mockedRunner.mockImplementation(async (options) => {
    if (options.actionName !== "get_queue") return responseFor(options.actionName, options.input);
    options.setState({ state: options.busy || "running", error: "", message: "" });
    return new Promise<ConnectorActionResponse | null>((resolve) => {
      resolveDetail = resolve;
    });
  });
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => void result.current.selectQueue("jobs.ready"));
  await waitFor(() => expect(result.current.state.state).toBe("reading"));

  act(() => result.current.setVhostDraft("/other"));
  act(() => result.current.applyVhost());
  expect(result.current.state).toEqual({ state: "idle", error: "", message: "" });

  await act(async () => resolveDetail(actionResponse({ name: "jobs.ready" })));
  expect(result.current.queueDetail).toBeNull();
});

it("does not commit detail from a superseded RabbitMQ queue selection", async () => {
  const details = new Map<string, ActionResolver>();
  mockedRunner.mockImplementation(({ actionName, input }) => {
    if (actionName !== "get_queue") return Promise.resolve(responseFor(actionName, input));
    return new Promise<ConnectorActionResponse | null>((resolve) => details.set(String(input?.queue), resolve));
  });
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => void result.current.selectQueue("jobs.ready"));
  await waitFor(() => expect(details.has("jobs.ready")).toBe(true));
  act(() => void result.current.selectQueue("jobs.failed"));
  await waitFor(() => expect(details.has("jobs.failed")).toBe(true));

  await act(async () => details.get("jobs.ready")!(actionResponse({ name: "jobs.ready" })));
  expect(result.current.queueDetail).toBeNull();
  await act(async () => details.get("jobs.failed")!(actionResponse({ name: "jobs.failed" })));
  await waitFor(() => expect(result.current.queueDetail?.name).toBe("jobs.failed"));
});

it.each(["completed", "rejected"])("ignores a superseded binding request when it is %s", async (outcome) => {
  let finish!: ActionResolver;
  let reject!: (_error: Error) => void;
  const pending = new Promise<ConnectorActionResponse | null>((resolve, fail) => {
    finish = resolve;
    reject = fail;
  });
  mockedRunner.mockImplementation(async ({ actionName, input }) => {
    if (actionName !== "list_bindings") return responseFor(actionName, input);
    return input?.queue === "jobs.ready"
      ? pending
      : actionResponse({ bindings: [{ routing_key: "jobs.failed" }], truncated: false, scan_limit_reached: false });
  });
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  let firstSelection!: Promise<void>;
  act(() => {
    firstSelection = result.current.selectQueue("jobs.ready");
  });
  await waitFor(() => expect(result.current.bindingStatus).toBe("loading"));
  await act(async () => result.current.selectQueue("jobs.failed"));
  expect(result.current.bindingStatus).toBe("complete");
  await act(async () => {
    if (outcome === "rejected") reject(new Error("Superseded bindings unavailable"));
    else finish(actionResponse({ bindings: [{ routing_key: "old" }], truncated: true, scan_limit_reached: true }));
    await firstSelection;
  });
  expect(result.current.activeQueue).toBe("jobs.failed");
  expect(result.current.queueDetail?.name).toBe("jobs.failed");
  expect(result.current.bindings).toEqual([{ routing_key: "jobs.failed" }]);
  expect(result.current.bindingStatus).toBe("complete");
  expect(result.current.bindingScanLimited).toBe(false);
});

it("rejects non-object publish properties before dispatch", async () => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "hello", properties: "[]" }));
  });
  mockedRunner.mockClear();
  await act(async () => result.current.publishMessage());

  expect(result.current.state.error).toBe("Properties must be a JSON object.");
  expect(runGuardedConnectorAction).not.toHaveBeenCalled();
});

it.each([
  { routingKey: "", payload: "message" },
  { routingKey: "jobs.ready", payload: "" },
])("rejects an incomplete publish before dispatch: %j", async (draft) => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.publishLocked).toBe(false));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, ...draft }));
  });
  mockedRunner.mockClear();
  await act(async () => result.current.publishMessage());
  expect(result.current.state.error).toBe("Routing key and payload are required.");
  expect(mockedRunner).not.toHaveBeenCalled();
});

it("does not dispatch queue reads while a vhost is only being edited", async () => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  mockedRunner.mockClear();

  act(() => result.current.setVhostDraft("/tenant"));

  expect(result.current.vhost).toBe("/");
  expect(runGuardedConnectorAction).not.toHaveBeenCalled();

  act(() => result.current.applyVhost());
  await waitFor(() => expect(runGuardedConnectorAction).toHaveBeenCalledTimes(1));
  expect(runGuardedConnectorAction).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({ vhost: "/tenant" }) }));
});

it.each([" tenant ", " \t ", ""])("applies the exact vhost draft and defaults only an empty value: %j", async (draft) => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => result.current.setVhostDraft(draft));
  mockedRunner.mockClear();
  act(() => result.current.applyVhost());
  const vhost = draft || "/";
  expect(result.current.vhost).toBe(vhost);
  expect(result.current.vhostDraft).toBe(draft);
  await waitFor(() =>
    expect(mockedRunner).toHaveBeenCalledWith(
      expect.objectContaining({
        actionName: "list_queues",
        input: expect.objectContaining({ vhost }),
      }),
    ),
  );
  await act(async () => result.current.selectQueue(" jobs "));
  expect(mockedRunner).toHaveBeenCalledWith(
    expect.objectContaining({
      actionName: "get_queue",
      input: { vhost, queue: " jobs " },
    }),
  );
  await waitFor(() => expect(result.current.publishLocked).toBe(false));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, payload: "Exact vhost" }));
  });
  await act(async () => result.current.publishMessage());
  expect(mockedRunner).toHaveBeenCalledWith(
    expect.objectContaining({
      actionName: "publish_message",
      input: expect.objectContaining({ vhost, exchange: "amq.default", routing_key: " jobs " }),
    }),
  );
});

it.each([" tenant ", " ", "", undefined])("retains configured vhost identity on browser initialization: %j", async (configured) => {
  const { result } = renderHook(() =>
    useRabbitMQBrowser({
      target: { ref: "rabbitmq:1:1", config: { vhost: configured } },
      approvals: { state: "ready", data: [] },
      session: { active: true, startedAt: "now" },
      onRefreshActivity: vi.fn(),
    }),
  );
  const vhost = configured || "/";
  expect(result.current.vhost).toBe(vhost);
  expect(result.current.vhostDraft).toBe(vhost);
  await waitFor(() =>
    expect(mockedRunner).toHaveBeenCalledWith(
      expect.objectContaining({
        actionName: "list_queues",
        input: expect.objectContaining({ vhost }),
      }),
    ),
  );
});

it("requires an applied vhost and a new route before dispatching an existing draft", async () => {
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => {
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "draft" }));
    result.current.setVhostDraft("/other");
  });
  await act(async () => result.current.publishMessage());
  act(() => result.current.applyVhost());
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  expect(result.current.publish).toMatchObject({ routingKey: "", payload: "draft" });
  await act(async () => result.current.publishMessage());
  expect(mockedRunner.mock.calls.some(([op]) => op.actionName === "publish_message")).toBe(false);
});

it.each([{ routed: false }, {}])("keeps the draft and routing warning across refreshes for %j", async (output) => {
  mockedRunner.mockImplementation(async ({ actionName, input }) =>
    actionName === "publish_message" ? actionResponse(output) : responseFor(actionName, input),
  );
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "draft" })));
  await act(async () => result.current.publishMessage());
  await act(async () => result.current.refreshQueues());
  mockedRunner.mockRejectedValueOnce(new Error("refresh failed"));
  await act(async () => result.current.refreshQueues());
  expect(result.current.publish.payload).toBe("draft");
  expect(result.current.publishWarning).toMatch(/did not route|could not be confirmed/);
  expect(mockedRunner.mock.calls.filter(([op]) => op.actionName === "publish_message")).toHaveLength(1);
  if ("routed" in output) mockedRunner.mockResolvedValueOnce(null);
  else mockedRunner.mockRejectedValueOnce(new Error("unknown outcome"));
  await act(async () => result.current.publishMessage());
  expect(result.current.publishWarning).toBe("");
  expect(result.current.publish.payload).toBe("draft");
});

it("keeps publish ownership when the vhost draft changes", async () => {
  let resolvePublish: ActionResolver = () => {};
  mockedRunner.mockImplementation((options) => {
    if (options.actionName !== "publish_message") return Promise.resolve(responseFor(options.actionName, options.input));
    options.setState({ state: options.busy || "running", error: "", message: "" });
    return new Promise<ConnectorActionResponse | null>((resolve) => {
      resolvePublish = resolve;
    });
  });
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "hello" }));
  });
  act(() => void result.current.publishMessage());
  await waitFor(() => expect(result.current.state.state).toBe("publishing"));

  act(() => result.current.setVhostDraft("/other"));
  expect(result.current.vhost).toBe("/");
  await act(async () => resolvePublish(actionResponse({ routed: true })));

  await waitFor(() => expect(result.current.publish.payload).toBe(""));
});

it("keeps an approval-pending publish locked until activity becomes terminal", async () => {
  mockedRunner.mockImplementation(async (options) => {
    if (options.actionName !== "publish_message") return responseFor(options.actionName, options.input);
    const pending = actionResponse({}, { request_id: 91, status: "approval_pending", display_text: "Awaiting approval" });
    options.onPending?.(pending);
    options.setState({ state: "idle", error: "", message: pending.display_text || "" });
    return null;
  });
  const { result, rerender } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  await act(async () => result.current.selectQueue("jobs.ready"));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "hello" }));
  });
  await act(async () => result.current.publishMessage());

  expect(result.current.publishLocked).toBe(true);
  expect(result.current.publish.payload).toBe("hello");
  const publishCalls = mockedRunner.mock.calls.filter(([options]) => options.actionName === "publish_message");
  await act(async () => result.current.publishMessage());
  expect(mockedRunner.mock.calls.filter(([options]) => options.actionName === "publish_message")).toHaveLength(publishCalls.length);
  mockedRunner.mockClear();
  await act(async () => {
    result.current.setVhostDraft("/other");
    result.current.applyVhost();
    await result.current.selectQueue("jobs.failed");
    await result.current.peekMessages();
    result.current.setDetailMode("inspect");
    result.current.startPublish();
  });
  expect(result.current.vhost).toBe("/");
  expect(result.current.activeQueue).toBe("jobs.ready");
  expect(result.current.detailMode).toBe("inspect");
  expect(mockedRunner).not.toHaveBeenCalled();

  rerender({ activity: { state: "ready", data: [{ id: 91, target_ref: "rabbitmq:1:1", status: "approval_pending" }] } });
  await waitFor(() => expect(result.current.publishLocked).toBe(true));
  rerender({ activity: { state: "ready", data: [{ id: 91, target_ref: "rabbitmq:1:1", status: "completed" }] } });
  await waitFor(() => expect(result.current.publishLocked).toBe(false), { timeout: 4500 });
});

it("keeps an outcome-unknown publish locked for explicit reconciliation", async () => {
  mockedRunner.mockImplementation(async (options) => {
    if (options.actionName !== "publish_message") return responseFor(options.actionName, options.input);
    throw Object.assign(new Error("outcome unknown"), {
      data: { request_id: 92, status: "outcome_unknown" },
    });
  });
  const { result, rerender } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "hello" }));
  });
  await act(async () => result.current.publishMessage());

  expect(result.current.publishLocked).toBe(true);
  rerender({ activity: { state: "ready", data: [{ id: 92, target_ref: "rabbitmq:1:1", status: "outcome_unknown" }] } });
  await waitFor(() => expect(result.current.publishLocked).toBe(true));
  rerender({ activity: { state: "ready", data: [{ id: 92, target_ref: "rabbitmq:1:1", status: "failed" }] } });
  await waitFor(() => expect(result.current.publishLocked).toBe(false), { timeout: 4500 });
});

it("releases publish ownership after a definitive publish failure", async () => {
  mockedRunner.mockImplementation(async (options) => {
    if (options.actionName !== "publish_message") return responseFor(options.actionName, options.input);
    throw Object.assign(new Error("publish rejected"), {
      actionItem: actionResponse({}, { status: "failed", action_name: "publish_message", error: "publish rejected" }),
    });
  });
  const { result } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "hello" }));
  });

  await act(async () => result.current.publishMessage());

  expect(result.current.publishLocked).toBe(false);
});

it("releases provisional publish ownership when a target change retires the request", async () => {
  let resolvePublish: ActionResolver = () => {};
  mockedRunner.mockImplementation((options) => {
    if (options.actionName !== "publish_message") return Promise.resolve(responseFor(options.actionName, options.input));
    return new Promise<ConnectorActionResponse | null>((resolve) => {
      resolvePublish = resolve;
    });
  });
  const { result, rerender } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "hello" }));
  });
  act(() => void result.current.publishMessage());
  await waitFor(() => expect(result.current.publishLocked).toBe(true));

  rerender({ activity: { state: "ready", data: [] }, targetRef: "rabbitmq:2:2" });
  await act(async () => resolvePublish(null));

  await waitFor(() => expect(result.current.publishLocked).toBe(false));
});

it("does not let a stale publish continuation release a newer publish owner", async () => {
  const publishResolvers: ActionResolver[] = [];
  mockedRunner.mockImplementation((options) => {
    if (options.actionName !== "publish_message") return Promise.resolve(responseFor(options.actionName, options.input));
    return new Promise<ConnectorActionResponse | null>((resolve) => publishResolvers.push(resolve));
  });
  const { result, rerender } = renderBrowser();
  await waitFor(() => expect(result.current.queues).toHaveLength(2));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "first" }));
  });
  act(() => void result.current.publishMessage());
  await waitFor(() => expect(result.current.publishLocked).toBe(true));

  rerender({ activity: { state: "ready", data: [] }, targetRef: "rabbitmq:2:2" });
  await waitFor(() => expect(result.current.publishLocked).toBe(false));
  act(() => {
    result.current.startPublish();
    result.current.setPublish((current) => ({ ...current, routingKey: "jobs.next", payload: "second" }));
  });
  act(() => void result.current.publishMessage());
  await waitFor(() => expect(publishResolvers).toHaveLength(2));
  expect(result.current.publishLocked).toBe(true);

  await act(async () => publishResolvers[0](null));
  expect(result.current.publishLocked).toBe(true);
  expect(result.current.publish.payload).toBe("second");

  await act(async () => publishResolvers[1](actionResponse({})));
  await waitFor(() => expect(result.current.publishLocked).toBe(false));
});

it("reconstructs pending publish ownership after remount", async () => {
  const pending = { id: 93, target_ref: "rabbitmq:1:1", action_name: "publish_message", status: "approval_pending" };
  const first = renderBrowser({ state: "ready", data: [pending] });
  await waitFor(() => expect(first.result.current.publishLocked).toBe(true));
  first.unmount();

  const second = renderBrowser({ state: "ready", data: [pending] });
  await waitFor(() => expect(second.result.current.publishLocked).toBe(true));
  mockedRunner.mockClear();
  act(() => {
    second.result.current.setPublish((current) => ({ ...current, routingKey: "jobs.ready", payload: "duplicate" }));
  });
  await act(async () => second.result.current.publishMessage());
  expect(runGuardedConnectorAction).not.toHaveBeenCalled();
});

it("keeps pending publish ownership across structured session changes", async () => {
  const pending = { id: 94, target_ref: "rabbitmq:1:1", action_name: "publish_message", status: "approval_pending" };
  recordRemoteActivity({ state: "ready", data: [pending] });
  const { result, rerender } = renderHook(
    ({ startedAt }) =>
      useRabbitMQBrowser({
        target: { ref: "rabbitmq:1:1", config: { vhost: "/" } },
        approvals: { state: "ready", data: [pending] },
        session: { active: true, startedAt },
        onRefreshActivity: vi.fn(),
      }),
    { initialProps: { startedAt: "first" } },
  );
  await waitFor(() => expect(result.current.publishLocked).toBe(true));
  rerender({ startedAt: "second" });
  await waitFor(() => expect(result.current.publishLocked).toBe(true));
});

function recordRemoteActivity(activity: NonNullable<RabbitBrowserProps["approvals"]>) {
  for (const item of activity.data || []) {
    if (!item.id || !item.target_ref) continue;
    remoteRequests.set(
      item.id,
      connectorApprovalFixture({
        id: item.id,
        target_ref: item.target_ref,
        connector_kind: "rabbitmq",
        action_name: item.action_name || "publish_message",
        status: item.status as ConnectorApproval["status"],
      }),
    );
  }
}

function responseFor(actionName: string, input?: Record<string, unknown>) {
  const output =
    actionName === "list_queues"
      ? { queues }
      : actionName === "get_queue"
        ? { name: input?.queue }
        : actionName === "list_bindings"
          ? { bindings: [] }
          : {};
  return actionResponse(output, { action_name: actionName });
}
