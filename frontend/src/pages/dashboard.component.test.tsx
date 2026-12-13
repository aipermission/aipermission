import { act, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DashboardPage } from "./dashboard";
import type { GatewayToken } from "../lib/gateway-contracts/core-resource-contracts.ts";

const tokens: GatewayToken[] = [
  { id: 1, name: "Active", expires_at: "2999-01-01T00:00:00Z" },
  { id: 2, name: "Expired", expires_at: "2000-01-01T00:00:00Z" },
  { id: 3, name: "Revoked", revoked_at: "2000-01-01T00:00:00Z" },
];
const gateway = { state: "running" };
const targets: { connector_kind: string; target_id: number; ref: string }[] = [];
const credentials: { id: number }[] = [];

vi.mock("../lib/gateway-context", () => ({
  useGateway: () => ({
    targets: { data: targets },
    credentials: { data: credentials },
    tokens: {
      data: tokens,
    },
    gatewayState: gateway.state,
  }),
}));

afterEach(() => vi.useRealTimers());
beforeEach(() => {
  gateway.state = "running";
  targets.length = credentials.length = 0;
  tokens.splice(
    0,
    tokens.length,
    { id: 1, name: "Active", expires_at: "2999-01-01T00:00:00Z" },
    { id: 2, name: "Expired", expires_at: "2000-01-01T00:00:00Z" },
    { id: 3, name: "Revoked", revoked_at: "2000-01-01T00:00:00Z" },
  );
});

it("counts active targets separately from profiles and standalone resources", () => {
  targets.push(...[1, 2].map((id) => ({ connector_kind: "postgres", target_id: 1, ref: `postgres:1:${id}` })));
  credentials.push({ id: 8 });
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
  expect(within(screen.getByRole("link", { name: /targets with active profiles/ })).getByText("1")).toBeVisible();
  expect(within(screen.getByRole("link", { name: /standalone credentials: 1/ })).getByText("2")).toBeVisible();
  expect(screen.getByRole("link", { name: /Add a connector/ })).toHaveAttribute("href", "/connectors");
});

it("counts only unrevoked, unexpired tokens as active", () => {
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );

  const tokenMetric = screen.getByRole("link", { name: /Tokens/ });
  expect(within(tokenMetric).getByText("1")).toBeVisible();
  expect(within(tokenMetric).getByText("active MCP/API tokens")).toBeVisible();
});

it("updates the active token metric when a token expires", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-09-21T12:00:00.000Z"));
  tokens.splice(0, tokens.length, { id: 4, name: "Expiring", expires_at: "2026-09-21T12:00:01.000Z" });
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );

  const tokenMetric = screen.getByRole("link", { name: /Tokens/ });
  expect(within(tokenMetric).getByText("1")).toBeVisible();
  await act(async () => vi.advanceTimersByTimeAsync(1001));
  expect(within(tokenMetric).getByText("0")).toBeVisible();
});

it("shows a stopped gateway as a warning instead of a running indicator", () => {
  gateway.state = "stopped";
  render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  );
  expect(screen.getByText("stopped")).toHaveClass("dark-badge-warn");
});
