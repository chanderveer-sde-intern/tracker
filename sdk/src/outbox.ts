import type { Batch } from './types';

// Persistent buffer: every batch is saved here before it is sent and removed once the
// server confirms it. If the network is down or the tab closes, the batch survives
// and is retried later. Falls back to memory when IndexedDB is unavailable.

const DB_NAME = 'tracker-outbox';
const STORE = 'batches';

let dbPromise: Promise<IDBDatabase | null> | null = null;
const memoryFallback = new Map<string, Batch>();

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') {
        resolve(null);
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(STORE, { keyPath: 'batchId' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function run<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, mode);
      const req = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => resolve(undefined);
      tx.onabort = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function putBatch(batch: Batch): Promise<void> {
  const db = await openDb();
  if (!db) {
    memoryFallback.set(batch.batchId, batch);
    return;
  }
  await run(db, 'readwrite', (s) => s.put(batch));
}

export async function deleteBatch(batchId: string): Promise<void> {
  memoryFallback.delete(batchId);
  const db = await openDb();
  if (!db) return;
  await run(db, 'readwrite', (s) => s.delete(batchId));
}

export async function getAllBatches(): Promise<Batch[]> {
  const db = await openDb();
  if (!db) return [...memoryFallback.values()];
  return (await run<Batch[]>(db, 'readonly', (s) => s.getAll())) ?? [];
}
