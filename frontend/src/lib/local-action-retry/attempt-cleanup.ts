import { storageError } from "./errors.ts";
import { validActionAttempt, validRetryEntry, type RetryEntry, type RetryScope } from "./records.ts";
import { memoryAttempts, memoryEntries, memoryReservations, memoryKeys, requestPromise, type RetryStores } from "./storage.ts";
type RetryEntries = Map<string, RetryEntry>;

export function removeUnusedMemorySigningKey(scope: RetryScope) {
  if ((memoryEntries.get(scope.key)?.size || 0) > 0) return;
  if ((memoryReservations.get(scope.key)?.size || 0) > 0) return;
  memoryKeys.delete(scope.key);
}

export async function removeUnusedSigningKey(stores: RetryStores, scope: string) {
  const entryCount = await requestPromise(stores.entries.index("scope").count(scope));
  if (entryCount > 0) return false;
  const reservationCount = await requestPromise(stores.reservations.index("scope").count(scope));
  if (reservationCount > 0) return false;
  await requestPromise(stores.keys.delete(scope));
  return true;
}

export function cleanupRetiredMemoryEntry(scope: RetryScope, entries: RetryEntries | undefined, entry: RetryEntry | undefined) {
  if (!entries || !entry || entry.state !== "retired" || hasMemoryAttempts(entry.id)) return false;
  entries.delete(entry.signature);
  if (entries.size === 0) memoryEntries.delete(scope.key);
  removeUnusedMemorySigningKey(scope);
  return true;
}

export async function cleanupRetiredStoredEntry(stores: RetryStores, scope: RetryScope, id: string, entry: RetryEntry | undefined) {
  if (!entry || entry.state !== "retired") return false;
  if ((await requestPromise(stores.attempts.index("entry_id").count(id))) > 0) return false;
  await requestPromise(stores.entries.delete(id));
  await removeUnusedSigningKey(stores, scope.key);
  return true;
}

export function hasMemoryAttempts(entryIDValue: string) {
  return Array.from(memoryAttempts.values()).some((attempt) => attempt.entry_id === entryIDValue);
}

export function removeExpiredMemoryAttempts(now = Date.now()) {
  for (const [id, attempt] of memoryAttempts) {
    if (!validActionAttempt(attempt)) throw storageError();
    if (Date.parse(attempt.expires_at) > now) continue;
    memoryAttempts.delete(id);
    const entries = memoryEntries.get(attempt.scope);
    const entry = entries?.get(attempt.signature);
    if (entry && !validRetryEntry(entry, attempt.scope, attempt.signature)) throw storageError();
    cleanupRetiredMemoryEntry({ key: attempt.scope }, entries, entry);
  }
}
export async function removeExpiredAttempts(stores: RetryStores, now: number) {
  const attempts = await requestPromise<unknown[]>(stores.attempts.getAll());
  for (const attempt of attempts) {
    if (!validActionAttempt(attempt)) throw storageError();
    if (Date.parse(attempt.expires_at) > now) continue;
    await requestPromise(stores.attempts.delete(attempt.id));
    const entry = await requestPromise<unknown>(stores.entries.get(attempt.entry_id));
    if (entry === undefined) continue;
    if (!validRetryEntry(entry, attempt.scope, attempt.signature)) throw storageError();
    await cleanupRetiredStoredEntry(stores, { key: attempt.scope }, attempt.entry_id, entry);
  }
}
