/**
 * IndexedDB layer — the local-first data store for YumeRise Next.
 *
 * The legacy web client had NO offline storage (no IndexedDB, no service
 * worker); its data lived behind an authenticated API. YumeRise Next stores
 * everything locally first, so it works offline and inside the Capacitor
 * WebView without a network. There is no legacy IndexedDB schema to stay
 * compatible with — this is a fresh, versioned schema.
 *
 * No external dependency: a small promise wrapper over raw IndexedDB.
 */

const DB_NAME = 'yumerise-next';
const DB_VERSION = 1;
const DEFAULT_BLOCKED_TIMEOUT_MS = 8000;

export const STORES = Object.freeze({
  tasks: 'tasks',
  goals: 'goals',
  sessions: 'sessions',   // focus sessions
  blocks: 'blocks',       // planned time blocks (plan view)
  settings: 'settings',
});

let dbPromise = null;
let blockedTimeoutMs = DEFAULT_BLOCKED_TIMEOUT_MS;

/** Configure database behavior (primarily for deterministic testing). */
export function configureDb(opts = {}) {
  if (typeof opts.blockedTimeoutMs === 'number' && opts.blockedTimeoutMs > 0) {
    blockedTimeoutMs = opts.blockedTimeoutMs;
  }
}

/** Close any cached connection and reset the singleton promise. */
export async function closeDb() {
  const pending = dbPromise;
  dbPromise = null;
  if (!pending) return;
  try {
    const db = await pending;
    db?.close?.();
  } catch {
    /* ignore failed open */
  }
}

function isClosedConnectionError(err) {
  return Boolean(err && (err.name === 'InvalidStateError' || /closing|closed/i.test(String(err.message || ''))));
}

function open() {
  if (dbPromise) return dbPromise;
  let settled = false;
  let currentPromise = null;
  currentPromise = new Promise((resolve, reject) => {
    let blockedTimer = null;

    const clearTimer = () => {
      if (blockedTimer != null) {
        clearTimeout(blockedTimer);
        blockedTimer = null;
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimer();
      if (currentPromise && dbPromise === currentPromise) dbPromise = null;
      reject(err);
    };

    let req;
    try {
      req = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      fail(err);
      return;
    }

    req.onupgradeneeded = () => {
      clearTimer();
      const db = req.result;
      if (!db.objectStoreNames.contains(STORES.tasks)) {
        const tasks = db.createObjectStore(STORES.tasks, { keyPath: 'id' });
        tasks.createIndex('date', 'date', { unique: false });
        tasks.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.goals)) {
        const goals = db.createObjectStore(STORES.goals, { keyPath: 'id' });
        goals.createIndex('kind', 'kind', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.sessions)) {
        const sessions = db.createObjectStore(STORES.sessions, { keyPath: 'id' });
        sessions.createIndex('startedAt', 'startedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.blocks)) {
        const blocks = db.createObjectStore(STORES.blocks, { keyPath: 'id' });
        blocks.createIndex('date', 'date', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.settings)) {
        db.createObjectStore(STORES.settings, { keyPath: 'key' });
      }
    };

    // onblocked is NOT immediately fatal: once the blocking tab closes,
    // onupgradeneeded/onsuccess still fires on this same request. Wait up to
    // blockedTimeoutMs before failing recoverably.
    req.onblocked = () => {
      if (settled || blockedTimer != null) return;
      console.warn('IndexedDB open is blocked by another open connection; waiting…');
      blockedTimer = setTimeout(() => {
        fail(new Error('IndexedDB is blocked by another open tab or window. Close other tabs and try again.'));
      }, blockedTimeoutMs);
    };

    req.onsuccess = () => {
      clearTimer();
      const db = req.result;
      if (settled) {
        // The request succeeded after the blocked timeout already rejected.
        // Close the stale handle so it does not leak or block future opens.
        try { db.close(); } catch { /* ignore */ }
        return;
      }
      settled = true;

      // Release handle cleanly when another tab upgrades, and clear cache on
      // unexpected browser-initiated closure so subsequent operations reopen.
      db.onversionchange = () => {
        try { db.close(); } catch { /* ignore */ }
        if (dbPromise === currentPromise) dbPromise = null;
      };
      db.onclose = () => {
        if (dbPromise === currentPromise) dbPromise = null;
      };

      resolve(db);
    };

    req.onerror = () => {
      fail(req.error || new Error('IndexedDB open failed'));
    };
  });

  if (!settled) dbPromise = currentPromise;
  return currentPromise;
}

function unwrapRequestResult(result) {
  if (result && typeof result === 'object' && 'result' in result) {
    return result.result;
  }
  return result;
}

/** Run `fn(db)` with automatic single-retry recovery if the connection closed unexpectedly. */
async function withDb(fn) {
  const usedPromise = open();
  const db = await usedPromise;
  try {
    return await fn(db);
  } catch (err) {
    if (isClosedConnectionError(err)) {
      // Only clear cache if this call failed on the current cached promise so
      // concurrent callers recover via one shared reopen attempt.
      if (dbPromise === usedPromise) dbPromise = null;
      const freshDb = await open();
      return fn(freshDb);
    }
    throw err;
  }
}

function tx(storeName, mode, fn) {
  return withDb(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);
        let result;
        try {
          result = fn(store);
        } catch (err) {
          try { transaction.abort(); } catch { /* ignore */ }
          reject(err);
          return;
        }
        transaction.oncomplete = () => resolve(unwrapRequestResult(result));
        transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed'));
        transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted'));
      })
  );
}

/** Run a readwrite or readonly operation across multiple stores in ONE transaction. */
export function txStores(storeNames, mode, fn) {
  return withDb(
    (db) =>
      new Promise((resolve, reject) => {
        const transaction = db.transaction(storeNames, mode);
        const stores = Object.fromEntries(storeNames.map((name) => [name, transaction.objectStore(name)]));
        let failed = null;
        const abort = (err) => {
          if (!failed) {
            failed = err instanceof Error ? err : new Error(String(err || 'IndexedDB transaction aborted'));
          }
          try { transaction.abort(); } catch { /* ignore */ }
        };
        let result;
        try {
          result = fn(stores, transaction, abort);
        } catch (err) {
          failed = err;
          try { transaction.abort(); } catch { /* ignore */ }
          reject(err);
          return;
        }
        transaction.oncomplete = () => resolve(unwrapRequestResult(result));
        transaction.onerror = () => reject(failed || transaction.error || new Error('IndexedDB transaction failed'));
        transaction.onabort = () => reject(failed || transaction.error || new Error('IndexedDB transaction aborted'));
      })
  );
}

function reqToPromise(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function getAll(storeName) {
  return withDb((db) => {
    const txr = db.transaction(storeName, 'readonly');
    return reqToPromise(txr.objectStore(storeName).getAll());
  });
}

export function get(storeName, key) {
  return withDb((db) => {
    const txr = db.transaction(storeName, 'readonly');
    return reqToPromise(txr.objectStore(storeName).get(key));
  });
}

export function put(storeName, value) {
  return tx(storeName, 'readwrite', (store) => store.put(value));
}

export function del(storeName, key) {
  return tx(storeName, 'readwrite', (store) => store.delete(key));
}

export function clear(storeName) {
  return withDb(
    (db) =>
      new Promise((resolve, reject) => {
        const txr = db.transaction(storeName, 'readwrite');
        txr.objectStore(storeName).clear();
        txr.oncomplete = () => resolve();
        txr.onerror = () => reject(txr.error || new Error('IndexedDB clear failed'));
        txr.onabort = () => reject(txr.error || new Error('IndexedDB clear aborted'));
      })
  );
}

/**
 * Clear several stores in ONE transaction: "delete all data" is either fully
 * applied or nothing changes (never half-deleted).
 */
export function clearAll(storeNames) {
  return withDb(
    (db) =>
      new Promise((resolve, reject) => {
        const txr = db.transaction(storeNames, 'readwrite');
        for (const name of storeNames) txr.objectStore(name).clear();
        txr.oncomplete = () => resolve();
        txr.onerror = () => reject(txr.error || new Error('clear all failed'));
        txr.onabort = () => reject(txr.error || new Error('clear all aborted'));
      })
  );
}

/**
 * Write every collection in ONE IndexedDB transaction.
 *
 * IndexedDB transactions are atomic: if any put fails, or the transaction
 * aborts, none of the writes are applied. This is what makes an import (or a
 * replace-all) all-or-nothing — callers can rely on "either the whole change
 * landed or nothing did".
 *
 * Every store here is keyed by a keyPath, so values are passed to put() on
 * their own (the key is read from the record itself).
 *
 * @param {Record<string, Array<object>>} byStore
 *        e.g. { tasks: [...], goals: [...] }. A store omitted from the map is
 *        left untouched.
 * @param {{ replaceStores?: string[] }} [options]
 *        Stores listed here are cleared first, inside the SAME transaction,
 *        before their records are written. This is what makes a replace-all
 *        import genuinely replace: records absent from the file are deleted,
 *        not left behind by the put()s.
 */
export async function atomicWrite(byStore, { replaceStores = [] } = {}) {
  const storeNames = Object.keys(byStore);
  if (!storeNames.length) return;
  for (const name of storeNames) {
    if (!Object.values(STORES).includes(name)) {
      throw new Error(`Unknown store: ${name}`);
    }
  }
  await withDb(
    (db) =>
      new Promise((resolve, reject) => {
        let transaction;
        try {
          transaction = db.transaction(storeNames, 'readwrite');
        } catch (err) {
          reject(err || new Error('Could not start write transaction'));
          return;
        }
        let failed = null;
        try {
          for (const name of storeNames) {
            const store = transaction.objectStore(name);
            if (replaceStores.includes(name)) store.clear();
            for (const value of byStore[name] || []) store.put(value);
          }
        } catch (err) {
          failed = err;
          try { transaction.abort(); } catch { /* already aborting */ }
          return;
        }
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error('Write transaction failed'));
        transaction.onabort = () => reject(failed || transaction.error || new Error('Write transaction aborted'));
      })
  );
}

/** Settings helpers (key/value, JSON-encoded). */
export async function getSetting(key, fallback = null) {
  const row = await get(STORES.settings, key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}

export async function setSetting(key, value) {
  return put(STORES.settings, { key, value: JSON.stringify(value) });
}
