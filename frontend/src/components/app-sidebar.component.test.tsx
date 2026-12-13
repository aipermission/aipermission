import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, expect, it, vi } from "vitest";
import { AppSidebar } from "./app-sidebar";
import { renderSidebar } from "../test/fixtures/app-sidebar";
import { checkForUpdates } from "../lib/update-check";
import { report } from "../test/console-capacity-fixtures";
import { deferredResponse } from "../test/deferred-response";

vi.mock("../lib/update-check", () => ({ checkForUpdates: vi.fn() }));
beforeEach(() => {
  vi.mocked(checkForUpdates).mockReset();
});

it("distinguishes stale MCP data from a confirmed status", () => {
  renderSidebar({ mcpRuntime: { state: "error", data: { enabled: true } } });
  expect(screen.getByText("Started (stale)")).toBeVisible();
  expect(screen.getByRole("button", { name: "Stop MCP" })).toBeDisabled();
});

it.each(["unreachable", "starting"])("keeps workspace controls available while the gateway is %s", async (gatewayState) => {
  const user = userEvent.setup();
  const pending = deferredResponse<void>();
  const props = renderSidebar({
    gatewayState,
    activeTransferCount: 3,
    theme: "light",
    onSetMCPRuntimeEnabled: vi.fn(() => pending.promise),
  });
  expect(screen.getByText(gatewayState)).toBeVisible();
  expect(screen.getByRole("button", { name: /Transfers\s*3/ })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "Dark" }));
  expect(props.onSetTheme).toHaveBeenCalledWith("dark");
  await user.click(screen.getByRole("button", { name: "Stop MCP" }));
  expect(screen.getByRole("button", { name: "Stop MCP" })).toBeDisabled();
  expect(props.onSetMCPRuntimeEnabled).toHaveBeenCalledWith(false);
  await act(async () => pending.resolve());
  expect(screen.getByRole("button", { name: "Stop MCP" })).toBeEnabled();
});

it("opens capacity from the same sidebar controls and shows native usage", async () => {
  const user = userEvent.setup();
  const onOpen = vi.fn();
  renderSidebar({ consoleCapacity: { data: report(), error: null, onOpen } });
  const button = screen.getByRole("button", { name: /Capacity\s*3 \/ 32/ });
  expect(screen.getByRole("progressbar", { name: "Console capacity" })).toHaveValue((3 / 32) * 100);
  await user.click(button);
  expect(onOpen).toHaveBeenCalledOnce();
});

it("renders the complete embedded navigation and reports route selection", async () => {
  const user = userEvent.setup();
  const onNavigate = vi.fn();
  render(
    <MemoryRouter>
      <AppSidebar
        embedded
        pathname="/"
        consoleAttentionCount={2}
        activeTransferCount={0}
        gatewayState="running"
        mcpRuntime={{ state: "ready", data: { enabled: false } }}
        theme="dark"
        onSetTheme={vi.fn()}
        onSetMCPRuntimeEnabled={vi.fn()}
        onOpenTransferCenter={vi.fn()}
        onSwitchDatabase={vi.fn()}
        onLockDatabase={vi.fn()}
        onNavigate={onNavigate}
      />
    </MemoryRouter>,
  );

  expect(screen.getByRole("link", { name: /Dashboard/ })).toBeVisible();
  await user.click(screen.getByRole("link", { name: /Console/ }));
  expect(onNavigate).toHaveBeenCalledOnce();
});

it("dispatches workspace controls and safely reports non-Error runtime failures", async () => {
  const user = userEvent.setup();
  const props = renderSidebar({
    onSetMCPRuntimeEnabled: vi.fn(async () => {
      throw null;
    }),
  });
  await user.click(screen.getByRole("button", { name: "Stop MCP" }));
  expect(props.onSetMCPRuntimeEnabled).toHaveBeenCalledWith(false);
  expect(await screen.findByText("MCP runtime update failed.")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Light" }));
  await user.click(screen.getByRole("button", { name: /Transfers/ }));
  await user.click(screen.getByRole("button", { name: "Switch" }));
  await user.click(screen.getByRole("button", { name: "Lock" }));
  expect(props.onSetTheme).toHaveBeenCalledWith("light");
  expect(props.onOpenTransferCenter).toHaveBeenCalledOnce();
  expect(props.onSwitchDatabase).toHaveBeenCalledOnce();
  expect(props.onLockDatabase).toHaveBeenCalledOnce();
});

it.each([true, false])("checks updates only on demand and shows a validated release result (available=%s)", async (updateAvailable) => {
  const user = userEvent.setup();
  vi.mocked(checkForUpdates).mockResolvedValue({
    latestVersion: "9.0.0",
    localVersion: "1.0.0",
    releaseUrl: "https://github.com/aipermission/aipermission/releases",
    updateAvailable,
  });
  renderSidebar();
  expect(checkForUpdates).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: /Changelog/ }));
  await user.click(screen.getByRole("button", { name: "Check for updates" }));
  expect(await screen.findByText(updateAvailable ? /Update available: 9.0.0/ : /You are up to date. Latest release: 9.0.0/)).toBeVisible();
  expect(screen.getByRole("link", { name: "View releases" })).toHaveAttribute(
    "href",
    "https://github.com/aipermission/aipermission/releases",
  );
});

it("leaves the checking state after a malformed update failure", async () => {
  const user = userEvent.setup();
  vi.mocked(checkForUpdates).mockRejectedValue(undefined);
  renderSidebar();
  await user.click(screen.getByRole("button", { name: /Changelog/ }));
  await user.click(screen.getByRole("button", { name: "Check for updates" }));
  expect(await screen.findByText("Update check failed.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Check for updates" })).toBeEnabled();
});
