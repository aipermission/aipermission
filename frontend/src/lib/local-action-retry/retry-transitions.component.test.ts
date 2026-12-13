import { expect, it, vi } from "vitest";
import {
  completeLocalActionRetry,
  listLocalActionRetryEntries,
  localActionReconciliationEvent,
  markLocalActionRetryOutcome,
  prepareLocalActionRetry,
  preserveLocalActionRetryAttempt,
  releaseLocalActionRetryAttempt,
  resolveLocalActionRetryEntry,
  retireLocalActionRetryAttempt,
} from "../local-action-retry";
import { getEntry } from "./entries";
import { currentRetryScope } from "./runtime";
import { mutationTestWorkspace, setupMutationRetryStorage } from "../../test/connector-mutation-test-state";

const subject = { target_ref: "example:1:1", action_name: "read_value" };
const options = { workspaceID: mutationTestWorkspace };
const request = () => ({ path: "/api/connector-actions/local-run", body: { ...subject, input: { value: "original" } } });
setupMutationRetryStorage();

it("orders retries by their newest observation and retains numeric operation references", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-12-24T00:00:00Z"));
    const first = await prepareLocalActionRetry(request(), options);
    vi.setSystemTime(new Date("2026-12-24T00:01:00Z"));
    const value = request();
    value.body.input.value = "second operation";
    const second = await prepareLocalActionRetry(value, options);
    expect((await listLocalActionRetryEntries()).map((entry) => entry.key)).toEqual([second.idempotencyKey, first.idempotencyKey]);

    vi.setSystemTime(new Date("2026-12-24T00:02:00Z"));
    await markLocalActionRetryOutcome(first, { request_id: 41, ...subject, operation_id: 13 });
    const entries = await listLocalActionRetryEntries();
    expect(entries.map((entry) => entry.key)).toEqual([first.idempotencyKey, second.idempotencyKey]);
    expect(entries[0]).toMatchObject({ state: "outcome_unknown", request_id: 41, operation_ref: "operation:13" });
  } finally {
    vi.useRealTimers();
  }
});

it("ignores malformed prepared identities without changing a protected retry", async () => {
  const prepared = await prepareLocalActionRetry(request(), options);
  const before = await listLocalActionRetryEntries();
  for (const invalid of [
    null,
    [],
    {},
    { ...prepared, scope: { key: "" } },
    { ...prepared, scope: { ...prepared.scope, legacyKey: 5 } },
    { ...prepared, signature: "not-a-signature" },
    { ...prepared, revision: 0 },
    { ...prepared, attemptID: "" },
    { ...prepared, reused: "true" },
  ]) {
    await expect(markLocalActionRetryOutcome(invalid, { request_id: 99 })).resolves.toBeUndefined();
    await expect(completeLocalActionRetry(invalid)).resolves.toBeUndefined();
    await expect(releaseLocalActionRetryAttempt(invalid)).resolves.toBeUndefined();
    await expect(retireLocalActionRetryAttempt(invalid)).resolves.toBeUndefined();
    await expect(preserveLocalActionRetryAttempt(invalid)).resolves.toBeUndefined();
  }
  expect(await listLocalActionRetryEntries()).toEqual(before);
  await completeLocalActionRetry(prepared);
});

it.each([{ request_id: 42 }, { target_ref: "example:2:1" }, { action_name: "other_action" }])(
  "rejects a conflicting acknowledgement %j without replacing the accepted identity",
  async (conflict) => {
    const prepared = await prepareLocalActionRetry(request(), options);
    await preserveLocalActionRetryAttempt(prepared, { request_id: 41, ...subject });
    const replay = await prepareLocalActionRetry(request(), options);
    expect(replay.idempotencyKey).toBe(prepared.idempotencyKey);
    const accepted = await getEntry(prepared.scope, prepared.signature);
    await expect(preserveLocalActionRetryAttempt(replay, { request_id: 41, ...subject, ...conflict })).rejects.toThrow(
      /protected retry identity/i,
    );
    expect(await getEntry(prepared.scope, prepared.signature)).toEqual(accepted);
    await releaseLocalActionRetryAttempt(replay);
  },
);

it("never applies late uncertainty or pending acknowledgements to a fresh retry identity", async () => {
  const first = await prepareLocalActionRetry(request(), options);
  await completeLocalActionRetry(first);
  const current = await prepareLocalActionRetry(request(), options);
  expect(current.idempotencyKey).not.toBe(first.idempotencyKey);
  const pending = await getEntry(current.scope, current.signature);
  await expect(markLocalActionRetryOutcome(first, { request_id: 41, ...subject })).rejects.toThrow(/protected retry identity/i);
  await expect(preserveLocalActionRetryAttempt(first, { request_id: 41, ...subject })).rejects.toThrow(/protected retry identity/i);
  expect(await getEntry(current.scope, current.signature)).toEqual(pending);
  await completeLocalActionRetry(current);
});

it.each([undefined, "", "not-an-action"])("does not invent action attribution for invalid action name %s", async (action_name) => {
  const value = request();
  const prepared = await prepareLocalActionRetry({ ...value, body: { ...value.body, action_name } }, options);
  const entry = await getEntry(prepared.scope, prepared.signature);
  expect(entry).toMatchObject({ key: prepared.idempotencyKey, state: "pending" });
  expect(entry).not.toHaveProperty("target_ref");
  expect(entry).not.toHaveProperty("action_name");
  await completeLocalActionRetry(prepared);
});

it("rejects an edited request after confirmation while preserving the unresolved identity", async () => {
  const value = request();
  const prepared = await prepareLocalActionRetry(value, options);
  await markLocalActionRetryOutcome(prepared, { request_id: 41, ...subject, operation_ref: "operation:7" });
  const unresolved = await getEntry(prepared.scope, prepared.signature);
  const confirm = (event: Event) => {
    if (!(event instanceof CustomEvent)) throw new Error("Missing reconciliation event");
    expect(event.detail.requestID).toBe(41);
    expect(event.detail.operationRef).toBe("operation:7");
    event.preventDefault();
    value.body.input.value = "edited during confirmation";
    event.detail.resolve(true);
  };
  window.addEventListener(localActionReconciliationEvent, confirm, { once: true });
  try {
    await expect(prepareLocalActionRetry(value, options)).rejects.toThrow(/protected retry identity/i);
    expect(await getEntry(prepared.scope, prepared.signature)).toEqual(unresolved);
    expect(await listLocalActionRetryEntries()).toEqual([unresolved]);
  } finally {
    window.removeEventListener(localActionReconciliationEvent, confirm);
  }
});

it("resolves only the current workspace's legacy ledger and rejects malformed resolutions", async () => {
  const prepared = await prepareLocalActionRetry(request(), options);
  const pending = await getEntry(prepared.scope, prepared.signature);
  await expect(resolveLocalActionRetryEntry({ signature: "unverified" })).rejects.toThrow(/protected retry identity/i);
  expect(await getEntry(prepared.scope, prepared.signature)).toEqual(pending);
  const current = currentRetryScope();
  const other = currentRetryScope("other-workspace");
  localStorage.setItem(current.legacyKey, "unresolved");
  localStorage.setItem(other.legacyKey, "other unresolved");
  const [legacy] = await listLocalActionRetryEntries();
  expect(legacy).toMatchObject({ signature: "legacy-v2-ledger", invalid: true, state: "outcome_unknown" });
  await expect(resolveLocalActionRetryEntry(legacy)).resolves.toBe(true);
  expect(localStorage.getItem(current.legacyKey)).toBeNull();
  expect(localStorage.getItem(other.legacyKey)).toBe("other unresolved");
  expect(await listLocalActionRetryEntries()).toEqual([pending]);
  await completeLocalActionRetry(prepared);
});
