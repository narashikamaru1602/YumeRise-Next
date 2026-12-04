/**
 * IndexedDB reliability & recovery tests (P1-2).
 *
 * Uses a minimal, deterministic in-memory IndexedDB mock (no external deps)
 * to exercise failure paths that cannot be hit in normal happy-path runs:
 * open errors, onblocked races, onversionchange/onclose recovery,
 * InvalidStateError recovery, and clear() transaction completion.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

function makeFakeIndexedDb() {
  const backing = new Map();
  let openHandler = null;
  const openCalls = [];

  class FakeStore {
    constructor(name, tx) {
      this.name = name;
      this.tx = tx;
      this.keyPath = name === 'settings' ? 'key' : 'id';
      if (!backing.has(name)) backing.set(name, new Map());
    }
    createIndex() {}
    _map() { return backing.get(this.name); }
    _req(exec) {
      const req = { result: undefined, error: null, onsuccess: null, onerror: null };
      this.tx._pending += 1;
      queueMicrotask(() => {
        try {
          req.result = exec();
          req.onsuccess?.();
        } catch (err) {
          req.error = err;
          req.onerror?.();
          this.tx._fail(err);
          return;
        }
        this.tx._doneOne();
      });
      return req;
    }
    getAll() { return this._req(() => [...this._map().values()].map((v) => structuredClone(v))); }
    get(k) { return this._req(() => structuredClone(this._map().get(k))); }
    put(v) { return this._req(() => { this._map().set(v[this.keyPath], structuredClone(v)); return v[this.keyPath]; }); }
    delete(k) { return this._req(() => { this._map().delete(k); }); }
    clear() { return this._req(() => { this._map().clear(); }); }
  }

  class FakeTx {
    constructor(db, names) {
      this.db = db;
      this.names = Array.isArray(names) ? names : [names];
      this.oncomplete = null;
      this.onerror = null;
      this.onabort = null;
      this.error = null;
      this._pending = 0;
      this._aborted = false;
      this.forceAbortError = null;
    }
    objectStore(name) { return new FakeStore(name, this); }
    abort() {
      if (this._aborted) return;
      this._aborted = true;
      this.error = this.error || new Error('Transaction aborted');
      queueMicrotask(() => this.onabort?.());
    }
    _fail(err) {
      if (this._aborted) return;
      this._aborted = true;
      this.error = err;
      queueMicrotask(() => this.onerror?.());
    }
    _doneOne() {
      this._pending -= 1;
      if (this._pending === 0 && !this._aborted) {
        queueMicrotask(() => {
          if (this._aborted) return;
          if (this.forceAbortError) {
            this._aborted = true;
            this.error = this.forceAbortError;
            this.onabort?.();
            return;
          }
          this.oncomplete?.();
        });
      }
    }
  }

  class FakeDb {
    constructor() {
      this.closed = false;
      this.onversionchange = null;
      this.onclose = null;
      this.objectStoreNames = {
        contains: (name) => backing.has(name),
      };
    }
    createObjectStore(name) {
      if (!backing.has(name)) backing.set(name, new Map());
      return new FakeStore(name, { _pending: 0, _doneOne() {}, _fail() {} });
    }
    transaction(names) {
      if (this.closed) {
        const err = new Error('The database connection is closing.');
        err.name = 'InvalidStateError';
        throw err;
      }
      const tx = new FakeTx(this, names);
      if (fake.nextTxAbortError) {
        tx.forceAbortError = fake.nextTxAbortError;
        fake.nextTxAbortError = null;
      }
      return tx;
    }
    close() {
      this.closed = true;
    }
  }

  const fake = {
    backing,
    openCalls,
    nextTxAbortError: null,
    setOpenBehavior(fn) { openHandler = fn; },
    open(name, version) {
      const db = new FakeDb();
      const req = {
        result: db,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      };
      openCalls.push({ name, version, req, db });
      if (openHandler) {
        openHandler(req, db, openCalls.length);
      } else {
        queueMicrotask(() => {
          req.onupgradeneeded?.();
          req.onsuccess?.();
        });
      }
      return req;
    },
  };
  return fake;
}

const fakeIdb = makeFakeIndexedDb();
globalThis.indexedDB = fakeIdb;

const dbMod = await import('../src/core/db.js');

test('open() recovers cleanly after a synchronous throw or an initial open failure', async () => {
  await dbMod.closeDb();
  fakeIdb.openCalls.length = 0;

  // Synchronous throw (e.g. SecurityError or missing indexedDB).
  const origOpen = fakeIdb.open;
  fakeIdb.open = () => { throw new Error('sync open security error'); };
  await assert.rejects(() => dbMod.getAll(dbMod.STORES.tasks), /sync open security error/);
  fakeIdb.open = origOpen;

  let attempt = 0;
  fakeIdb.setOpenBehavior((req) => {
    attempt += 1;
    queueMicrotask(() => {
      if (attempt === 1) {
        req.error = new Error('transient open failure');
        req.onerror?.();
      } else {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      }
    });
  });

  await assert.rejects(() => dbMod.getAll(dbMod.STORES.tasks), /transient open failure/);
  fakeIdb.setOpenBehavior(null);
  const rows = await dbMod.getAll(dbMod.STORES.tasks);
  assert.deepEqual(rows, []);
});

test('onblocked does not fail permanently when the blocking connection releases in time', async () => {
  await dbMod.closeDb();
  dbMod.configureDb({ blockedTimeoutMs: 80 });
  fakeIdb.openCalls.length = 0;

  fakeIdb.setOpenBehavior((req) => {
    queueMicrotask(() => {
      req.onblocked?.();
      setTimeout(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      }, 15);
    });
  });

  const rows = await dbMod.getAll(dbMod.STORES.tasks);
  assert.deepEqual(rows, []);
  fakeIdb.setOpenBehavior(null);
});

test('onblocked timeout rejects cleanly and closes any late-arriving DB handle', async () => {
  await dbMod.closeDb();
  dbMod.configureDb({ blockedTimeoutMs: 20 });
  fakeIdb.openCalls.length = 0;

  let lateReq;
  let lateDb;
  fakeIdb.setOpenBehavior((req, db) => {
    lateReq = req;
    lateDb = db;
    queueMicrotask(() => req.onblocked?.());
  });

  await assert.rejects(() => dbMod.getAll(dbMod.STORES.tasks), /blocked/i);

  // Stale request fires onsuccess after timeout: must close the stale handle, not leak it.
  lateReq.onsuccess?.();
  assert.equal(lateDb.closed, true, 'late connection after timeout is closed immediately');

  // Subsequent open works normally.
  fakeIdb.setOpenBehavior(null);
  dbMod.configureDb({ blockedTimeoutMs: 8000 });
  await dbMod.put(dbMod.STORES.tasks, { id: 't1', title: 'Recovered' });
  const list = await dbMod.getAll(dbMod.STORES.tasks);
  assert.equal(list.some((r) => r.id === 't1'), true);
});

test('db recovers transparently after onversionchange, onclose, and InvalidStateError', async () => {
  await dbMod.closeDb();
  fakeIdb.openCalls.length = 0;
  fakeIdb.setOpenBehavior(null);

  await dbMod.put(dbMod.STORES.tasks, { id: 't-keep', title: 'Keep' });
  const firstDb = fakeIdb.openCalls[0].db;

  // Simulate another tab triggering versionchange.
  firstDb.onversionchange?.();
  assert.equal(firstDb.closed, true);

  // Next operation must reopen and read existing data.
  const rows1 = await dbMod.getAll(dbMod.STORES.tasks);
  assert.equal(rows1.some((r) => r.id === 't-keep'), true);
  assert.equal(fakeIdb.openCalls.length, 2);

  // Simulate browser closing connection without versionchange, then onclose.
  const secondDb = fakeIdb.openCalls[1].db;
  secondDb.closed = true;
  // Trigger via InvalidStateError retry even before onclose fires.
  const rows2 = await dbMod.getAll(dbMod.STORES.tasks);
  assert.equal(rows2.some((r) => r.id === 't-keep'), true);
  assert.equal(fakeIdb.openCalls.length, 3);

  // Simulate explicit onclose event.
  fakeIdb.openCalls[2].db.onclose?.();
  const rows3 = await dbMod.getAll(dbMod.STORES.tasks);
  assert.equal(rows3.some((r) => r.id === 't-keep'), true);
  assert.equal(fakeIdb.openCalls.length, 4);
});

test('clear() awaits transaction completion and propagates abort errors', async () => {
  await dbMod.closeDb();
  fakeIdb.setOpenBehavior(null);
  await dbMod.put(dbMod.STORES.tasks, { id: 'c1', title: 'Clearable' });

  fakeIdb.nextTxAbortError = new Error('clear aborted');
  await assert.rejects(() => dbMod.clear(dbMod.STORES.tasks), /clear aborted/);

  // Normal clear succeeds.
  await dbMod.clear(dbMod.STORES.tasks);
  assert.deepEqual(await dbMod.getAll(dbMod.STORES.tasks), []);
});

test('F-03: onupgradeneeded clears blocked timeout so a legitimate slow upgrade completes', async () => {
  await dbMod.closeDb();
  dbMod.configureDb({ blockedTimeoutMs: 25 });
  fakeIdb.openCalls.length = 0;

  fakeIdb.setOpenBehavior((req) => {
    queueMicrotask(() => {
      req.onblocked?.();
      setTimeout(() => {
        req.onupgradeneeded?.();
        setTimeout(() => {
          req.onsuccess?.();
        }, 40);
      }, 10);
    });
  });

  const rows = await dbMod.getAll(dbMod.STORES.tasks);
  assert.deepEqual(rows, []);
  fakeIdb.setOpenBehavior(null);
  dbMod.configureDb({ blockedTimeoutMs: 8000 });
});

test('F-09: concurrent InvalidStateError recoveries share one reopened connection and del returns undefined', async () => {
  await dbMod.closeDb();
  fakeIdb.openCalls.length = 0;
  fakeIdb.setOpenBehavior(null);

  await dbMod.put(dbMod.STORES.tasks, { id: 'shared-1', title: 'Shared' });
  assert.equal(fakeIdb.openCalls.length, 1);
  const firstDb = fakeIdb.openCalls[0].db;
  firstDb.closed = true;

  // Trigger multiple concurrent operations while the handle is closed.
  fakeIdb.setOpenBehavior((req) => {
    setTimeout(() => {
      req.onsuccess?.();
    }, 15);
  });

  const [r1, r2, r3] = await Promise.all([
    dbMod.getAll(dbMod.STORES.tasks),
    dbMod.getAll(dbMod.STORES.tasks),
    dbMod.getAll(dbMod.STORES.tasks),
  ]);
  assert.equal(r1.length, 1);
  assert.equal(r2.length, 1);
  assert.equal(r3.length, 1);
  assert.equal(fakeIdb.openCalls.length, 2, 'concurrent recovery reopens exactly once');

  // del() resolves to undefined rather than leaking the raw IDBRequest object.
  const delResult = await dbMod.del(dbMod.STORES.tasks, 'shared-1');
  assert.equal(delResult, undefined);
  fakeIdb.setOpenBehavior(null);
});
