import { maxRetryScopes, maxEntries } from "./constants.ts";
import { newActionAttempt, newRetryEntry } from "./records.ts";
import { storesTransactionPromise } from "./storage.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { allEntries, getEntry, releaseEntryAttempt, replaceReconciledEntry, reserveEntry, updateEntryIfMatching } from "./entries.ts";
import { reserveSigningKey } from "./signing.ts";
import { openRetryDatabase, requestPromise, resetRetryStorage, transactionPromise } from "./storage.ts";
import type { PreparedRetry } from "./records.ts";

const scope = { key: "workspace-records" };
const signature = "a".repeat(64);

beforeEach(() => vi.stubGlobal("indexedDB", new IDBFactory()));
afterEach(async () => {
  await resetRetryStorage();
  vi.unstubAllGlobals();
});

async function reserve() {
  const signed = await reserveSigningKey(scope);
  return reserveEntry(scope, signature, signed.id);
}

describe("typed retry entry storage", () => {
  it("shares an existing retry entry without sharing attempt identity", async () => {
    const first = await reserve();
    const second = await reserve();
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.entry.key).toBe(first.entry.key);
    expect(second.attempt.id).not.toBe(first.attempt.id);
    expect(await allEntries(scope)).toEqual([first.entry]);
    expect(await allEntries({ key: "another-workspace" })).toEqual([]);
  });

  it("rejects corrupt persisted entries before exposing them to callers", async () => {
    const { entry } = await reserve();
    const database = await openRetryDatabase();
    await transactionPromise(database, "entries", "readwrite", (store) => requestPromise(store.put({ ...entry, signature: 42 })));
    await expect(getEntry(scope, signature)).rejects.toThrow("Secure retry storage is unavailable");
    await expect(allEntries(scope)).rejects.toThrow("Secure retry storage is unavailable");
  });

  it("prevents reconciliation from replacing an identity while an attempt is active", async () => {
    const { entry, attempt } = await reserve();
    const prepared: PreparedRetry = {
      scope,
      signature,
      idempotencyKey: entry.key,
      revision: entry.revision,
      attemptID: attempt.id,
      reused: false,
    };
    const identity = { scope, signature, idempotencyKey: entry.key, revision: entry.revision };
    await updateEntryIfMatching(identity, (current) => ({ ...current, state: "outcome_unknown" }));
    const unknown = { ...entry, state: "outcome_unknown" as const };
    const signed = await reserveSigningKey(scope);
    await expect(replaceReconciledEntry(scope, unknown, signed.id)).rejects.toThrow("retry identity changed");
    await releaseEntryAttempt(prepared);
    const { entry: replacement } = await replaceReconciledEntry(scope, unknown, signed.id);
    expect(replacement.key).not.toBe(entry.key);
    const again = await reserveSigningKey(scope);
    await expect(replaceReconciledEntry(scope, unknown, again.id)).rejects.toThrow("retry identity changed");
    expect(await getEntry(scope, signature)).toEqual(replacement);
  });

  it.each(["indexeddb", "memory"])("%s rejects reservation after a previously observed pending entry became unknown", async (storage) => {
    if (storage === "memory") vi.stubGlobal("window", undefined);
    const { entry, attempt } = await reserve();
    const prepared: PreparedRetry = {
      scope,
      signature,
      idempotencyKey: entry.key,
      revision: entry.revision,
      attemptID: attempt.id,
      reused: false,
    };
    await updateEntryIfMatching(prepared, (current) => ({ ...current, state: "outcome_unknown", revision: current.revision + 1 }));
    await expect(reserve()).rejects.toThrow("retry identity changed");
    expect(await getEntry(scope, signature)).toMatchObject({ state: "outcome_unknown", key: entry.key });
  });
});

it.each(["entries", "scopes"])("reclaims retired identities at the %s limit before admission", async (limit) => {
  const database = await openRetryDatabase();
  const key = await crypto.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const size = limit === "entries" ? maxEntries : maxRetryScopes;
  await storesTransactionPromise(database, ["entries", "attempts", "keys"], "readwrite", async (stores) => {
    for (let i = 0; i < size; i++) {
      const owner = limit === "entries" ? scope : { key: "old-" + i };
      const entry = newRetryEntry(owner, i.toString(16).padStart(64, "0"));
      const attempt = newActionAttempt(owner, entry, "old-attempt-" + i);
      await requestPromise(stores.keys.put({ scope: owner.key, key, updated_at: new Date().toISOString() }));
      await requestPromise(stores.entries.add({ ...entry, state: "retired" }));
      await requestPromise(stores.attempts.add({ ...attempt, expires_at: new Date(0).toISOString() }));
    }
  });
  const next = await reserve();
  expect(next.created).toBe(true);
  for (const store of ["entries", "keys", "attempts"]) {
    expect(await requestPromise(database.transaction(store).objectStore(store).count())).toBe(1);
  }
});
