import {
  removeExpiredMemoryAttempts,
  removeExpiredAttempts,
  removeUnusedMemorySigningKey,
  removeUnusedSigningKey,
} from "./attempt-cleanup.ts";
import { attemptsStore, entriesStore, keysStore, maxRetryScopes, reservationsStore } from "./constants.ts";
import { ledgerFullError, retryIdentityChangedError, storageError } from "./errors.ts";
import { newSigningReservation, validSigningKeyRecord, validSigningReservation } from "./records.ts";
import type { RetryScope, SigningKeyRecord, SigningReservation } from "./records.ts";
import { usesIndexedDB } from "./runtime.ts";
import {
  memoryKeys,
  memoryReservations,
  openRetryDatabase,
  requestPromise,
  type RetryStores,
  storesTransactionPromise,
  withMemoryTransaction,
} from "./storage.ts";

export async function reserveSigningKey(scope: RetryScope): Promise<{ id: string; key: CryptoKey }> {
  const cryptoAPI = globalThis.crypto;
  if (!cryptoAPI?.subtle) throw new Error("Secure request hashing is unavailable; the connector action was not sent.");
  const reservation = newSigningReservation(scope);
  if (!usesIndexedDB()) {
    return withMemoryTransaction(async () => {
      let key = memoryKeys.get(scope.key);
      if (!key) {
        removeExpiredMemoryAttempts();
        if (memoryKeys.size >= maxRetryScopes) reclaimExpiredMemoryReservations();
        if (memoryKeys.size >= maxRetryScopes) throw ledgerFullError();
        key = await cryptoAPI.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        memoryKeys.set(scope.key, key);
      }
      const reservations = memoryReservations.get(scope.key) || new Map<string, SigningReservation>();
      reservations.set(reservation.id, reservation);
      memoryReservations.set(scope.key, reservations);
      return { id: reservation.id, key };
    });
  }
  const database = await openRetryDatabase();
  const generated = await cryptoAPI.subtle.generateKey({ name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return storesTransactionPromise(database, [keysStore, entriesStore, reservationsStore, attemptsStore], "readwrite", async (stores) => {
    await removeExpiredSigningReservations(stores, Date.now());
    const stored = await requestPromise<unknown>(stores.keys.get(scope.key));
    let current: SigningKeyRecord;
    if (stored !== undefined) {
      if (!validSigningKeyRecord(stored, scope.key)) throw storageError();
      current = stored;
    } else {
      const scopedEntries = await requestPromise(stores.entries.index("scope").count(scope.key));
      if (scopedEntries > 0) throw storageError();
      if ((await requestPromise(stores.keys.count())) >= maxRetryScopes) await removeExpiredAttempts(stores, Date.now());
      await reclaimUnusedSigningKeys(stores);
      const keyCount = await requestPromise(stores.keys.count());
      if (keyCount >= maxRetryScopes) throw ledgerFullError();
      current = { scope: scope.key, key: generated, updated_at: new Date().toISOString() };
      await requestPromise(stores.keys.add(current));
    }
    await requestPromise(stores.reservations.add(reservation));
    return { id: reservation.id, key: current.key };
  });
}

export async function releaseSigningReservation(scope: RetryScope, reservationID: string) {
  if (!reservationID) return;
  if (!usesIndexedDB()) {
    await withMemoryTransaction(() => {
      removeMemorySigningReservation(scope, reservationID);
      removeUnusedMemorySigningKey(scope);
    });
    return;
  }
  const database = await openRetryDatabase();
  await storesTransactionPromise(database, [entriesStore, keysStore, reservationsStore], "readwrite", async (stores) => {
    const reservation = await requestPromise<unknown>(stores.reservations.get(reservationID));
    if (reservation !== undefined) {
      if (!validSigningReservation(reservation, scope.key, reservationID)) throw storageError();
      await requestPromise(stores.reservations.delete(reservationID));
    }
    await removeUnusedSigningKey(stores, scope.key);
  });
}

export async function requireSigningReservation(store: IDBObjectStore, scope: RetryScope, reservationID: string) {
  const reservation = await requestPromise<unknown>(store.get(reservationID));
  if (!validSigningReservation(reservation, scope.key, reservationID) || Date.parse(reservation.expires_at) <= Date.now()) {
    throw retryIdentityChangedError();
  }
}

export function requireMemorySigningReservation(scope: RetryScope, reservationID: string) {
  const reservation = memoryReservations.get(scope.key)?.get(reservationID);
  if (!validSigningReservation(reservation, scope.key, reservationID) || Date.parse(reservation.expires_at) <= Date.now()) {
    removeMemorySigningReservation(scope, reservationID);
    removeUnusedMemorySigningKey(scope);
    throw retryIdentityChangedError();
  }
}

export function removeMemorySigningReservation(scope: RetryScope, reservationID: string) {
  const reservations = memoryReservations.get(scope.key);
  reservations?.delete(reservationID);
  if (reservations?.size === 0) memoryReservations.delete(scope.key);
}

async function removeExpiredSigningReservations(stores: RetryStores, now: number) {
  const reservations = await requestPromise<unknown[]>(stores.reservations.getAll());
  const affectedScopes = new Set<string>();
  for (const reservation of reservations) {
    if (!validSigningReservation(reservation)) throw storageError();
    if (Date.parse(reservation.expires_at) > now) continue;
    affectedScopes.add(reservation.scope);
    await requestPromise(stores.reservations.delete(reservation.id));
  }
  for (const scope of affectedScopes) await removeUnusedSigningKey(stores, scope);
}

async function reclaimUnusedSigningKeys(stores: RetryStores) {
  const records = await requestPromise<unknown[]>(stores.keys.getAll());
  for (const record of records) {
    const scope = record && typeof record === "object" && "scope" in record ? record.scope : undefined;
    if (typeof scope !== "string" || !validSigningKeyRecord(record, scope)) throw storageError();
    await removeUnusedSigningKey(stores, record.scope);
  }
}

function reclaimExpiredMemoryReservations() {
  const now = Date.now();
  for (const [key, reservations] of memoryReservations) {
    for (const [id, reservation] of reservations) {
      if (!validSigningReservation(reservation, key, id)) throw storageError();
      if (Date.parse(reservation.expires_at) <= now) removeMemorySigningReservation({ key }, id);
    }
    removeUnusedMemorySigningKey({ key });
  }
}
