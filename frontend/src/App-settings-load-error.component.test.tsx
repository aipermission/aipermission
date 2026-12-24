import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Link, Outlet } from "react-router";
import { expect, it, vi } from "vitest";
import App from "./App";

const state = vi.hoisted(() => {
  let reject!: (_error: Error) => void;
  const ready = new Promise<never>((_resolve, fail) => {
    reject = fail;
  });
  return { ready, reject, loadSettings: vi.fn() };
});

vi.mock("./lib/use-unlock-status.ts", () => ({
  useUnlockStatus: () => ({ unlock: { state: "ready", data: { state: "unlocked" } }, loadUnlockStatus: vi.fn() }),
}));
vi.mock("./lib/theme", () => ({ useTheme: () => ({ theme: "dark", setTheme: vi.fn() }) }));
vi.mock("./components/app-shell", () => ({
  Shell: () => (
    <div>
      <span>Unlocked workspace</span>
      <Link to="/credentials">Credentials</Link>
      <Link to="/settings">Settings</Link>
      <Outlet />
    </div>
  ),
}));
vi.mock("./pages/credentials", () => ({ CredentialsPage: () => <h1>Credentials route</h1> }));
vi.mock("./pages/settings", async () => {
  state.loadSettings();
  return state.ready;
});

it("keeps the shell and navigation after a Settings import rejection and offers a native reload link", async () => {
  const previous = window.location.href;
  const user = userEvent.setup();
  window.history.replaceState(null, "", "/settings");
  try {
    render(<App />);
    expect(await screen.findByText("Loading settings...")).toBeVisible();
    await act(async () => state.reject(new Error("Settings chunk unavailable")));

    expect(await screen.findByText("Unable to load settings.")).toBeVisible();
    expect(screen.getByRole("link", { name: "Reload settings" })).toHaveAttribute("href", "/settings");
    expect(screen.getByText("Unlocked workspace")).toBeVisible();
    expect(screen.queryByText("Loading settings...")).not.toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Credentials" }));
    expect(await screen.findByRole("heading", { name: "Credentials route" })).toBeVisible();
    expect(screen.queryByText("Unable to load settings.")).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Settings" }));
    expect(await screen.findByText("Unable to load settings.")).toBeVisible();
    expect(state.loadSettings).toHaveBeenCalledOnce();
  } finally {
    window.history.replaceState(null, "", previous);
  }
});
