/**
 * Repository validation & referential integrity tests (P1-2).
 */

import test from 'node:test';
import assert from 'node:assert/strict';

function makeIdb() {
  const backing = new Map();
  class Store {
    constructor(name, tx) {
      this.name = name;
      this.tx = tx;
      this.keyPath = name === 'settings' ? 'key' : 'id';
      if (!backing.has(name)) backing.set(name, new Map());
    }
    createIndex() {}
    _m() { return backing.get(this.name); }
    _req(fn) {
      const req = { result: undefined, error: null, onsuccess: null, onerror: null };
      this.tx._pending += 1;
      queueMicrotask(() => {
        try {
          req.result = fn();
          req.onsuccess?.();
        } catch (err) {
          req.error = err;
          req.onerror?.();
          this.tx._fail(err);
          return;
        }
        this.tx._done();
      });
      return req;
    }
    getAll() { return this._req(() => [...this._m().values()].map((v) => structuredClone(v))); }
    get(k) { return this._req(() => structuredClone(this._m().get(k))); }
    put(v) { return this._req(() => { this._m().set(v[this.keyPath], structuredClone(v)); return v[this.keyPath]; }); }
    delete(k) { return this._req(() => { this._m().delete(k); }); }
    clear() { return this._req(() => { this._m().clear(); }); }
  }
  class Tx {
    constructor() {
      this._pending = 0;
      this._aborted = false;
      this.oncomplete = null;
      this.onerror = null;
      this.onabort = null;
      this.error = null;
    }
    objectStore(n) { return new Store(n, this); }
    abort() { this._aborted = true; queueMicrotask(() => this.onabort?.()); }
    _fail(err) { this._aborted = true; this.error = err; queueMicrotask(() => this.onerror?.()); }
    _done() {
      this._pending -= 1;
      if (this._pending === 0 && !this._aborted) queueMicrotask(() => this.oncomplete?.());
    }
  }
  const db = {
    objectStoreNames: { contains: (n) => backing.has(n) },
    createObjectStore(n) { if (!backing.has(n)) backing.set(n, new Map()); return new Store(n, { _pending: 0, _done() {}, _fail() {} }); },
    transaction() { return new Tx(); },
    close() {},
  };
  return {
    backing,
    open() {
      const req = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => { req.onupgradeneeded?.(); req.onsuccess?.(); });
      return req;
    },
  };
}

globalThis.indexedDB = makeIdb();

const db = await import('../src/core/db.js');
const repo = await import('../src/data/repositories.js');

test('addSession rejects zero, negative, and non-numeric durations', async () => {
  await db.clearAll(Object.values(db.STORES));
  await assert.rejects(() => repo.addSession({ minutes: 0 }), /positive/);
  await assert.rejects(() => repo.addSession({ minutes: -10 }), /positive/);
  await assert.rejects(() => repo.addSession({ minutes: 'abc' }), /positive/);
  await assert.rejects(() => repo.addSession({ minutes: NaN }), /positive/);

  const saved = await repo.addSession({ minutes: 25, note: '  deep work  ' });
  assert.equal(saved.minutes, 25);
  assert.equal(saved.note, 'deep work');
});

test('saveTask validates required fields and preserves valid task structure', async () => {
  await db.clearAll(Object.values(db.STORES));
  await assert.rejects(() => repo.saveTask({}), /id is required/);
  await assert.rejects(() => repo.saveTask({ id: 't1', title: '   ' }), /title is required/);

  const created = await repo.addTask({
    title: 'Initial',
    priority: 'High',
    checklist: [{ text: 'Step 1', done: true }],
  });
  const updated = await repo.saveTask({
    ...created,
    title: '  Updated title  ',
    priority: 'InvalidPriority', // normalizes safely
  });
  assert.equal(updated.id, created.id);
  assert.equal(updated.title, 'Updated title');
  assert.equal(updated.priority, 'Medium');
  assert.equal(updated.checklist.length, 1);
  assert.equal(updated.checklist[0].id, created.checklist[0].id);
  assert.equal(updated.checklist[0].done, true);
});

test('deleteTask removes the task and atomically unlinks referencing plan blocks', async () => {
  await db.clearAll(Object.values(db.STORES));
  const t1 = await repo.addTask({ title: 'Target task', date: '2026-10-20' });
  const t2 = await repo.addTask({ title: 'Other task', date: '2026-10-20' });
  const b1 = await repo.addBlock({ title: 'Block 1', date: '2026-10-20', startTime: '09:00', linkedTaskId: t1.id });
  const b2 = await repo.addBlock({ title: 'Block 2', date: '2026-10-20', startTime: '11:00', linkedTaskId: t2.id });

  await repo.deleteTask(t1.id);

  const tasks = await repo.listTasks();
  const blocks = await repo.listBlocks();
  assert.deepEqual(tasks.map((t) => t.id), [t2.id]);
  assert.equal(blocks.find((b) => b.id === b1.id).linkedTaskId, null, 'linked block unlinked atomically');
  assert.equal(blocks.find((b) => b.id === b2.id).linkedTaskId, t2.id, 'unrelated block untouched');
});

test('F-10: deleteTask aborts transaction cleanly when reading or updating linked blocks fails', async () => {
  await db.clearAll(Object.values(db.STORES));
  const t1 = await repo.addTask({ title: 'Fail unlink', date: '2026-10-20' });
  await repo.addBlock({ title: 'Linked', date: '2026-10-20', startTime: '09:00', linkedTaskId: t1.id });

  // Inject a synchronous throw inside blocks.put() triggered inside getAll().onsuccess.
  const origTx = globalThis.indexedDB;
  await db.closeDb();
  let capturedAbort = false;
  globalThis.indexedDB = {
    open() {
      const fakeDb = {
        objectStoreNames: { contains: () => true },
        close() {},
        transaction() {
          const tx = {
            error: null,
            oncomplete: null,
            onerror: null,
            onabort: null,
            abort() {
              capturedAbort = true;
              queueMicrotask(() => tx.onabort?.());
            },
            objectStore(name) {
              return {
                delete() {
                  return { result: undefined, onsuccess: null, onerror: null };
                },
                getAll() {
                  const req = { result: [{ id: 'b-fail', linkedTaskId: t1.id }], onsuccess: null, onerror: null };
                  queueMicrotask(() => req.onsuccess?.());
                  return req;
                },
                put() {
                  if (name === 'blocks') throw new Error('Simulated put failure in unlink');
                },
              };
            },
          };
          return tx;
        },
      };
      const req = { result: fakeDb, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    },
  };

  try {
    await assert.rejects(() => repo.deleteTask(t1.id), /Simulated put failure in unlink/);
    assert.equal(capturedAbort, true, 'transaction aborted on callback error');
  } finally {
    await db.closeDb();
    globalThis.indexedDB = origTx;
  }
});

test('F-11: saveTask validates dates and clock times while preserving valid legacy clock formats', async () => {
  await db.clearAll(Object.values(db.STORES));
  const base = await repo.addTask({ title: 'Scheduled task', date: '2026-10-20', startTime: '9:00', endTime: '10:30' });
  assert.equal(base.startTime, '9:00');

  await assert.rejects(() => repo.saveTask({ ...base, date: '2026-99-99' }), /valid YYYY-MM-DD/);
  await assert.rejects(() => repo.saveTask({ ...base, date: '2026-02-30' }), /valid YYYY-MM-DD/);
  await assert.rejects(() => repo.saveTask({ ...base, startTime: '99:00' }), /Invalid task startTime/);
  await assert.rejects(() => repo.saveTask({ ...base, endTime: '12:99' }), /Invalid task endTime/);

  const saved = await repo.saveTask({ ...base, startTime: '09:00', endTime: '' });
  assert.equal(saved.startTime, '09:00');
  assert.equal(saved.endTime, '');

  await assert.rejects(() => repo.saveTask({ ...base, startTime: '14:00', endTime: '13:00' }), /after start time/);
  await assert.rejects(() => repo.addTask({ title: 'Bad span', date: '2026-10-20', startTime: '10:00', endTime: '10:00' }), /after start time/);
});

test('P2-2: checklist handles malformed items, inline toggles, and reopening task preserves checklist', async () => {
  await db.clearAll(Object.values(db.STORES));
  const t = await repo.addTask({
    title: 'Checklist lifecycle',
    date: '2026-10-20',
    checklist: [null, { bad: 'shape' }, { text: 'Step A', done: 'false' }, 'Step B'],
  });
  assert.equal(t.checklist.length, 2, 'malformed entries filtered without [object Object]');
  assert.equal(t.checklist[0].text, 'Step A');
  assert.equal(t.checklist[0].done, false, 'string "false" stays false');
  assert.equal(t.checklist[1].text, 'Step B');
  assert.equal(t.checklist[1].done, false);

  const stepId = t.checklist[0].id;
  await repo.toggleChecklistItem(t.id, stepId, true);
  await repo.toggleTask(t.id, true);
  const reopened = await repo.toggleTask(t.id, false);
  assert.equal(reopened.status, 'todo');
  assert.equal(reopened.checklist[0].done, true, 'reopening parent task preserves checklist progress');
  assert.equal(reopened.checklist[1].done, false);

  await repo.toggleChecklistItem(t.id, stepId, false);
  const after = (await repo.listTasks()).find((x) => x.id === t.id);
  assert.equal(after.checklist[0].done, false);
});

test('P2-2: deleteTask unlinks blocks and preserves historical Focus sessions with title snapshot', async () => {
  await db.clearAll(Object.values(db.STORES));
  const t = await repo.addTask({ title: 'Deep study', date: '2026-10-20' });
  await repo.addBlock({ title: 'Block A', date: '2026-10-20', startTime: '09:00', linkedTaskId: t.id });
  await db.put(db.STORES.sessions, {
    id: 'ses-keep',
    minutes: 35,
    startedAt: '2026-10-20T09:05:00.000Z',
    taskId: t.id,
    taskTitle: 'Deep study',
    note: '',
    createdAt: '2026-10-20T09:40:00.000Z',
  });

  await repo.deleteTask(t.id);

  assert.equal((await repo.listTasks()).length, 0);
  const blocks = await repo.listBlocks();
  assert.equal(blocks[0].linkedTaskId, null);
  const sessions = await repo.listSessions();
  assert.equal(sessions.length, 1, 'historical focus record preserved');
  assert.equal(sessions[0].minutes, 35);
  assert.equal(sessions[0].taskId, null, 'deleted task foreign key cleared cleanly');
  assert.equal(sessions[0].taskTitle, 'Deep study', 'task title snapshot preserved for history');
});


test('P2-4: makeBlock and saveBlock validate date/times, support description, and preserve/unlink task associations', async () => {
  await db.clearAll(Object.values(db.STORES));
  const t1 = await repo.addTask({ title: 'First task', date: '2026-10-20' });
  const t2 = await repo.addTask({ title: 'Second task', date: '2026-10-21' });

  await assert.rejects(() => repo.addBlock({ title: '  ', date: '2026-10-20', startTime: '09:00' }), /title is required/);
  await assert.rejects(() => repo.addBlock({ title: 'Bad date', date: '2026-02-31', startTime: '09:00' }), /valid YYYY-MM-DD/);
  await assert.rejects(() => repo.addBlock({ title: 'Bad end', date: '2026-10-20', startTime: '14:00', endTime: '13:00' }), /after start time/);
  await assert.rejects(() => repo.addBlock({ title: 'Zero len', date: '2026-10-20', startTime: '14:00', endTime: '14:00' }), /after start time/);

  const b1 = await repo.addBlock({
    title: 'Morning focus',
    description: 'Draft outline',
    date: '2026-10-20',
    startTime: '09:00',
    endTime: '10:30',
    linkedTaskId: t1.id,
  });
  const b2 = await repo.addBlock({
    title: 'Afternoon follow-up',
    date: '2026-10-20',
    startTime: '15:00',
    endTime: '16:00',
    linkedTaskId: t1.id,
  });

  // Edit b1: change date, times, description, and reassign linked task to t2.
  const updated = await repo.saveBlock({
    ...b1,
    title: 'Updated block',
    description: 'Updated notes',
    date: '2026-10-21',
    startTime: '10:00',
    endTime: '11:30',
    linkedTaskId: t2.id,
  });
  assert.equal(updated.id, b1.id);
  assert.equal(updated.createdAt, b1.createdAt);
  assert.equal(updated.description, 'Updated notes');
  assert.equal(updated.date, '2026-10-21');
  assert.equal(updated.linkedTaskId, t2.id);

  // Unlink t2 cleanly.
  const unlinked = await repo.saveBlock({ ...updated, linkedTaskId: null });
  assert.equal(unlinked.linkedTaskId, null);

  // Deleting t1 unlinks b2 cleanly while leaving b1 intact.
  await repo.deleteTask(t1.id);
  const blocks = await repo.listBlocks();
  assert.equal(blocks.length, 2);
  assert.equal(blocks.find((b) => b.id === b2.id).linkedTaskId, null);
  assert.equal(blocks.find((b) => b.id === b1.id).title, 'Updated block');
});
