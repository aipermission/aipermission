export function mcpRuntimePresentation(runtime?: { state: string; data?: { enabled: boolean } | null } | null) {
  const known = runtime?.state === "ready" && runtime.data != null;
  const mcpStarted = Boolean(runtime?.data?.enabled);
  const tone = !known ? "warn" : mcpStarted ? "good" : "bad";
  return { known, mcpStarted, tone, label: mcpRuntimeLabel(runtime?.state, runtime?.data?.enabled) } as const;
}

export function mcpRuntimeLabel(state?: string, enabled?: boolean) {
  if (enabled === undefined) return "Unknown";
  const label = enabled ? "Started" : "Stopped";
  return state === "error" ? `${label} (stale)` : label;
}
