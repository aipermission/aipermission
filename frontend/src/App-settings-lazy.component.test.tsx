import { useEffect } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Outlet } from "react-router";
import { expect, it, vi } from "vitest";
import App from "./App";

const state = vi.hoisted(() => {
  let resolve!: () => void;
  const ready = new Promise<void>((done) => {
    resolve = done;
  });
  return { unlocked: false, ready, resolve, loadSettings: vi.fn(), fetchSettings: vi.fn() };
});

vi.mock("./lib/use-unlock-status.ts", () => ({
  useUnlockStatus: () => ({
    unlock: { state: "ready", data: { state: state.unlocked ? "unlocked" : "locked" } },
    loadUnlockStatus: vi.fn(),
  }),
}));
vi.mock("./lib/theme", () => ({ useTheme: () => ({ theme: "dark", setTheme: vi.fn() }) }));
vi.mock("./components/app-shell", () => ({
  Shell: () => (
    <div>
      <span>Unlocked workspace</span>
      <Link to="/settings">Settings</Link>
      <Link to="/credentials">Credentials</Link>
      <Outlet />
    </div>
  ),
}));
vi.mock("./pages/unlock", () => ({ UnlockPage: () => <div>Locked database</div>, UnlockShell: () => null }));
vi.mock("./pages/credentials", () => ({ CredentialsPage: () => <h1>Credentials route</h1> }));
vi.mock("./pages/settings", async () => {
  state.loadSettings();
  await state.ready;
  return {
    SettingsPage: () => {
      useEffect(() => {
        state.fetchSettings();
      }, []);
      return <h1>Settings workspace</h1>;
    },
  };
});

it("loads Settings only on its unlocked route and ignores a late import until returning to the cached module", async () => {
  const previous = window.location.href;
  const user = userEvent.setup();
  window.history.replaceState(null, "", "/settings");
  try {
    const view = render(<App />);
    expect(screen.getByText("Locked database")).toBeVisible();
    expect(state.loadSettings).not.toHaveBeenCalled();
    state.unlocked = true;
    window.history.replaceState(null, "", "/credentials");
    view.rerender(<App />);
    expect(screen.getByRole("heading", { name: "Credentials route" })).toBeVisible();
    expect(state.loadSettings).not.toHaveBeenCalled();

    await user.click(screen.getByRole("link", { name: "Settings" }));
    expect(await screen.findByText("Loading settings...")).toBeVisible();
    expect(state.loadSettings).toHaveBeenCalledOnce();
    expect(state.fetchSettings).not.toHaveBeenCalled();
    expect(screen.getByText("Unlocked workspace")).toBeVisible();

    await user.click(screen.getByRole("link", { name: "Credentials" }));
    await act(async () => state.resolve());
    expect(screen.getByRole("heading", { name: "Credentials route" })).toBeVisible();
    expect(screen.queryByRole("heading", { name: "Settings workspace" })).not.toBeInTheDocument();
    expect(state.fetchSettings).not.toHaveBeenCalled();

    await user.click(screen.getByRole("link", { name: "Settings" }));
    expect(await screen.findByRole("heading", { name: "Settings workspace" })).toBeVisible();
    expect(state.loadSettings).toHaveBeenCalledOnce();
    expect(state.fetchSettings).toHaveBeenCalledOnce();
    expect(screen.queryByText("Loading settings...")).not.toBeInTheDocument();
  } finally {
    state.unlocked = false;
    window.history.replaceState(null, "", previous);
  }
});
