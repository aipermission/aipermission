import type { QueueCounters, RabbitMessage, RabbitQueue } from "./browser-types";

export function filterQueues(queues: RabbitQueue[], pattern: string) {
  const needle = String(pattern || "")
    .trim()
    .toLowerCase();
  if (!needle) return queues;
  return queues.filter((queue) =>
    String(queue.name || "")
      .toLowerCase()
      .includes(needle),
  );
}

export function uniqueQueueNames(queues: readonly Pick<RabbitQueue, "name">[] | null | undefined) {
  return Array.from(new Set((queues || []).map((queue) => queue.name).filter((name) => typeof name === "string" && name !== ""))).sort(
    (left, right) => left.localeCompare(right),
  );
}

export function queueNameLabel(name: string) {
  return JSON.stringify(name).replace(/\s/gu, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

export function queueMetaText(queue: QueueCounters) {
  return `ready ${numberText(queue.messages_ready)} · unacked ${numberText(queue.messages_unacknowledged)} · consumers ${numberText(queue.consumers)} · durable ${queue.durable ? "yes" : "no"}`;
}

export function formatMessages(messages: readonly RabbitMessage[]) {
  return JSON.stringify(
    messages.map((message, index) => ({
      index: index + 1,
      payload: message.payload,
      payload_encoding: message.payload_encoding,
      redelivered: message.redelivered,
      properties: message.properties,
    })),
    null,
    2,
  );
}

export function queueTotals(queues: readonly QueueCounters[] | null | undefined) {
  return (queues || []).reduce<{ ready: number; unacked: number; messages: number; consumers: number }>(
    (totals, queue) => ({
      ready: totals.ready + numericValue(queue.messages_ready),
      unacked: totals.unacked + numericValue(queue.messages_unacknowledged),
      messages: totals.messages + numericValue(queue.messages),
      consumers: totals.consumers + numericValue(queue.consumers),
    }),
    { ready: 0, unacked: 0, messages: 0, consumers: 0 },
  );
}

export function parsePublishProperties(value: string): { value: string; error: "" } | { value: null; error: string } {
  if (!value.trim()) return { value: "{}", error: "" };
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRabbitRecord(parsed)) return { value: null, error: "Properties must be a JSON object." };
    // Validate shape only. The gateway parses the original number tokens.
    return { value, error: "" };
  } catch {
    return { value: null, error: "Properties must be a JSON object." };
  }
}

export function isRabbitRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

export function readRabbitQueue(value: unknown): RabbitQueue | null {
  if (!isRabbitRecord(value) || typeof value.name !== "string") return null;
  return {
    ...value,
    name: value.name,
    vhost: typeof value.vhost === "string" ? value.vhost : undefined,
    state: typeof value.state === "string" ? value.state : undefined,
  };
}

export function readRabbitQueues(value: unknown): RabbitQueue[] {
  return Array.isArray(value) ? value.map(readRabbitQueue).filter((queue) => queue !== null) : [];
}

export function readRabbitQueueDiscovery(value: unknown, appliedPattern: string) {
  const output = isRabbitRecord(value) ? value : {};
  return {
    queues: readRabbitQueues(output.queues),
    discovery: {
      appliedPattern,
      partial: output.truncated !== false || output.scan_limit_reached !== false,
      scanLimitReached: output.scan_limit_reached === true,
    },
  };
}

export type BindingState = "idle" | "loading" | "unavailable" | "complete" | "partial";

export function bindingResult(status: BindingState, rows: Record<string, unknown>[] = [], scanLimitReached = false) {
  return { status, rows, scanLimitReached };
}

export function readBindings(value: unknown) {
  if (!isRabbitRecord(value) || !Array.isArray(value.bindings)) return bindingResult("unavailable");
  const rows = readRabbitRecords(value.bindings);
  const complete = rows.length === value.bindings.length && value.truncated === false && value.scan_limit_reached === false;
  return bindingResult(complete ? "complete" : "partial", rows, value.scan_limit_reached === true);
}

export function readRabbitRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRabbitRecord) : [];
}

function numberText(value: unknown) {
  if (value === undefined || value === null || value === "") return "0";
  return String(value);
}

function numericValue(value: unknown) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}
