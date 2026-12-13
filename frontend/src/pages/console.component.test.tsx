import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Outlet, Route, Routes } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { ConsolePage } from "./console";
import type { ComponentProps } from "react";
import type { GatewayContext } from "../lib/gateway-context";
import type { ConsoleWorkspacePanel } from "../components/console/console-workspace-panel";
import { gatewayTargetFixture } from "../test/connector-inventory-fixtures";
import { connectorApprovalFixture } from "../test/connector-action-fixtures";
import { apiGet } from "../lib/api";
import type { ConsolePageDialogsProps } from "../components/console/console-page-dialogs";
import type {
  CompletedConsoleOperation,
  ConsoleOperation,
  ConsoleOperationResult,
} from "../components/console/console-connector-view-types";

vi.mock("../lib/api", async (original) => ({ ...(await original<typeof import("../lib/api")>()), apiGet: vi.fn(async () => []) }));

let workspaceProps: ComponentProps<typeof ConsoleWorkspacePanel> | undefined;
let dialogProps: ConsolePageDialogsProps<ConsoleOperation, [ConsoleOperationResult, CompletedConsoleOperation]> | undefined;
const media = vi.hoisted(() => ({ wide: false }));
vi.mock("../lib/use-media-query", () => ({ useMediaQuery: () => media.wide }));
vi.mock("../components/console/console-workspace-panel", () => ({
  ConsoleWorkspacePanel: (props: ComponentProps<typeof ConsoleWorkspacePanel>) => {
    workspaceProps = props;
    return <div data-testid="console-workspace" />;
  },
}));
vi.mock("../components/console/console-page-dialogs", () => ({
  ConsolePageDialogs: (props: NonNullable<typeof dialogProps>) => {
    dialogProps = props;
    return null;
  },
}));

beforeEach(() => {
  workspaceProps = undefined;
  dialogProps = undefined;
  media.wide = false;
});

it("keeps a bare console route unselected without loading target actions or attaching existing sessions", async () => {
  media.wide = true;
  const context = gateway({
    targets: resource([
      gatewayTargetFixture({ connector_kind: "sqlserver", ref: "sqlserver:1:10", target_id: 1, profile_id: 10 }),
      gatewayTargetFixture({ connector_kind: "ssh", ref: "ssh:2:20", target_id: 2, profile_id: 20, runtime_id: 2 }),
    ]),
    liveConsoleTargets: resource([{ id: 2, name: "ops" }]),
    consoleSessions: resource([{ id: 9, runtime_id: 2, status: "connected", transcript: "" }]),
  });
  renderConsole(context);
  expect(workspaceProps?.targetView.selectedTarget).toBeNull();
  expect(workspaceProps?.targetView.selectedRuntimeTarget).toBeNull();
  expect(workspaceProps?.connectorView.Console).toBeNull();
  expect(apiGet).not.toHaveBeenCalled();
  expect(context.attachConsoleSession).not.toHaveBeenCalled();
  await act(async () => {
    if (!workspaceProps) throw new Error("Console workspace did not render");
    workspaceProps.actions.endLiveSession();
    workspaceProps.actions.interruptSession();
    workspaceProps.actions.resizeSession(120, 40);
    workspaceProps.actions.sendInput("uptime\n");
    workspaceProps.actions.startLiveSession();
    await workspaceProps.actions.startLiveSessionWithOptions();
  });
  expect(context.closeConsoleSession).not.toHaveBeenCalled();
  expect(context.cancelConsoleCommand).not.toHaveBeenCalled();
  expect(context.resizeConsoleSession).not.toHaveBeenCalled();
  expect(context.sendConsoleInput).not.toHaveBeenCalled();
  expect(context.newConsoleSession).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTitle("Collapse tokens"));
  expect(screen.getByTitle("Expand tokens")).toBeVisible();
  fireEvent.click(screen.getByTitle("Expand tokens"));
  expect(screen.getByTitle("Collapse tokens")).toBeVisible();
  fireEvent.click(screen.getByTitle("Refresh connector permissions"));
  await act(async () => {});
  expect(context.loadTokens).toHaveBeenCalledOnce();
  expect(context.loadTargets).toHaveBeenCalledOnce();
});

it("renders the console route and exposes connector navigation on narrow screens", () => {
  renderConsole();

  expect(screen.getByTestId("console-workspace")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Connectors" }));
  expect(screen.getByPlaceholderText("Search connectors")).toBeVisible();
});

it("wires live-console actions to the selected runtime session", async () => {
  const target = gatewayTargetFixture({
    ref: "ssh:2:20",
    connector_kind: "ssh",
    target_id: 2,
    profile_id: 20,
    profile_label: "root",
    runtime_id: 2,
    name: "ops",
  });
  const context = gateway({
    targets: resource([target]),
    liveConsoleTargets: resource([{ id: 2, name: "ops" }]),
    consoleSessions: resource([{ id: 9, runtime_id: 2, status: "connected", transcript: "" }]),
  });
  renderConsole(context, "/console?target=ssh%3A2%3A20");

  await act(async () => {
    if (!workspaceProps) throw new Error("Console workspace did not render");
    workspaceProps.actions.endLiveSession();
    workspaceProps.actions.interruptSession();
    workspaceProps.actions.resizeSession(120, 40);
    workspaceProps.actions.sendInput("uptime\n");
    workspaceProps.actions.startLiveSession();
    await workspaceProps.actions.startLiveSessionWithOptions({ vault_item_ids: [4] });
  });

  expect(context.closeConsoleSession).toHaveBeenCalledWith(9);
  expect(context.cancelConsoleCommand).toHaveBeenCalledWith(9);
  expect(context.resizeConsoleSession).toHaveBeenCalledWith(9, 120, 40);
  expect(context.sendConsoleInput).toHaveBeenCalledWith(9, "uptime\n");
  expect(context.newConsoleSession).toHaveBeenCalled();
});

it("starts a session only when a completed connector operation requests one for a runtime", async () => {
  const runtimeTarget = { id: 2, name: "ops" };
  const target = gatewayTargetFixture({ ref: "ssh:2:20", connector_kind: "ssh", target_id: 2, profile_id: 20, runtime_id: 2 });
  const context = gateway({
    targets: resource([target]),
    liveConsoleTargets: resource([runtimeTarget]),
    tokens: { state: "loading", data: [], error: null },
    connectorActionApprovals: resource([
      connectorApprovalFixture({ status: "running", target_ref: target.ref }),
      connectorApprovalFixture({ id: 2, status: "completed", target_ref: target.ref }),
      connectorApprovalFixture({ id: 3, status: "running", target_ref: "ssh:3:30" }),
    ]),
  });
  renderConsole(context, "/console?target=ssh%3A2%3A20");
  expect(workspaceProps?.targetView.runningApprovalCount).toBe(1);
  await act(async () => {
    if (!dialogProps) throw new Error("Console dialogs did not render");
    const complete = dialogProps.operationDialog.onComplete;
    await complete({}, { connector_kind: "ssh", runtimeTarget });
    await complete({ startConsoleSession: true }, { connector_kind: "ssh" });
    expect(context.newConsoleSession).not.toHaveBeenCalled();
    await complete({ startConsoleSession: true }, { connector_kind: "ssh", runtimeTarget });
  });
  expect(context.newConsoleSession).toHaveBeenCalledExactlyOnceWith(runtimeTarget, {});
});

function renderConsole(context = gateway(), entry = "/console") {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route element={<Outlet context={context} />}>
          <Route path="/console" element={<ConsolePage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

function resource<Data>(data: Data) {
  return { state: "ready" as const, data, error: null };
}

function gateway(overrides: Partial<GatewayContext> = {}) {
  return {
    liveConsoleTargets: resource([]),
    targets: resource([]),
    tokens: resource([]),
    connectorActionApprovals: resource([]),
    messages: resource([]),
    consoleSessions: resource([]),
    mcpRuntime: resource({ enabled: false, start_enabled: false }),
    theme: "dark",
    loadConsoleSessions: vi.fn().mockResolvedValue([]),
    loadTokens: vi.fn().mockResolvedValue([]),
    loadTargets: vi.fn().mockResolvedValue([]),
    loadConnectorActionApprovals: vi.fn().mockResolvedValue([]),
    loadMessages: vi.fn().mockResolvedValue([]),
    markRuntimeMessagesRead: vi.fn(),
    newConsoleSession: vi.fn(async () => ({ id: 10, runtime_id: 2, status: "connecting" })),
    attachConsoleSession: vi.fn(),
    closeConsoleSession: vi.fn(async () => {}),
    cancelConsoleCommand: vi.fn(),
    restartConsoleRuntime: vi.fn(),
    sendConsoleInput: vi.fn(),
    resizeConsoleSession: vi.fn(),
    runConnectorActionApproval: vi.fn(),
    declineConnectorActionApproval: vi.fn(),
    ...overrides,
  } satisfies Partial<GatewayContext>;
}
