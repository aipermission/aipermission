import { describe, expect, it } from "vitest";
import { mcpRuntimeLabel, mcpRuntimePresentation } from "./mcp-runtime-label";

type Runtime = Parameters<typeof mcpRuntimePresentation>[0];
type Presentation = ReturnType<typeof mcpRuntimePresentation>;
type ProjectionCase = { name: string; runtime: Runtime; expected: Presentation };

const cases: ProjectionCase[] = [
  { name: "missing runtime", runtime: undefined, expected: { known: false, mcpStarted: false, tone: "warn", label: "Unknown" } },
  { name: "null runtime", runtime: null, expected: { known: false, mcpStarted: false, tone: "warn", label: "Unknown" } },
  {
    name: "unknown runtime state",
    runtime: { state: "unknown", data: null },
    expected: { known: false, mcpStarted: false, tone: "warn", label: "Unknown" },
  },
  {
    name: "ready and started",
    runtime: { state: "ready", data: { enabled: true } },
    expected: { known: true, mcpStarted: true, tone: "good", label: "Started" },
  },
  {
    name: "ready and stopped",
    runtime: { state: "ready", data: { enabled: false } },
    expected: { known: true, mcpStarted: false, tone: "bad", label: "Stopped" },
  },
  {
    name: "failed refresh with cached started state",
    runtime: { state: "error", data: { enabled: true } },
    expected: { known: false, mcpStarted: true, tone: "warn", label: "Started (stale)" },
  },
  {
    name: "failed refresh with cached stopped state",
    runtime: { state: "error", data: { enabled: false } },
    expected: { known: false, mcpStarted: false, tone: "warn", label: "Stopped (stale)" },
  },
  {
    name: "ready without data",
    runtime: { state: "ready" },
    expected: { known: false, mcpStarted: false, tone: "warn", label: "Unknown" },
  },
  {
    name: "ready with null data",
    runtime: { state: "ready", data: null },
    expected: { known: false, mcpStarted: false, tone: "warn", label: "Unknown" },
  },
  {
    name: "initial loading",
    runtime: { state: "loading", data: null },
    expected: { known: false, mcpStarted: false, tone: "warn", label: "Unknown" },
  },
  {
    name: "loading with cached started state",
    runtime: { state: "loading", data: { enabled: true } },
    expected: { known: false, mcpStarted: true, tone: "warn", label: "Started" },
  },
  {
    name: "loading with cached stopped state",
    runtime: { state: "loading", data: { enabled: false } },
    expected: { known: false, mcpStarted: false, tone: "warn", label: "Stopped" },
  },
  {
    name: "failed initial read",
    runtime: { state: "error" },
    expected: { known: false, mcpStarted: false, tone: "warn", label: "Unknown" },
  },
];

describe("MCP runtime presentation", () => {
  it.each(cases)("projects $name without inventing a confirmed state", ({ runtime, expected }) => {
    expect(mcpRuntimePresentation(runtime)).toEqual(expected);
    expect(mcpRuntimeLabel(runtime?.state, runtime?.data?.enabled)).toBe(expected.label);
  });

  it("defaults to unknown when neither a runtime nor a label input is supplied", () => {
    expect(mcpRuntimePresentation()).toEqual({ known: false, mcpStarted: false, tone: "warn", label: "Unknown" });
    expect(mcpRuntimeLabel()).toBe("Unknown");
  });
});
