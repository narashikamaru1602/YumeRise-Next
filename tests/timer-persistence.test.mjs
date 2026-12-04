/**
 * Timer persistence & concurrency tests with an in-memory IndexedDB (P1-5).
 */

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { deleteAllLocalData } from '../src/data/reset.js';

const sessions = [];
let failWrite = false;
let writeDelayMs = 0;

function makeIdb() {
  class Store {
    constructor(name, tx) { this.name = name; this.tx = tx; }
    createIndex() {}
    put(val) {
      const req = { result: val.id, error: null, onsuccess: null, onerror: null };
      this.tx._pending += 1;
      const run = () => {
        if (failWrite) {
          const err = new Error('Simulated IDB write failure');
          req.error = err;
          req.onerror?.();
          this.tx._fail(err);
          return;
        }
        sessions.push(structuredClone(val));
        req.onsuccess?.();
        this.tx._done();
      };
      if (writeDelayMs > 0) setTimeout(run, writeDelayMs);
      else queueMicrotask(run);
      return req;
    }
  }
  class Tx {
    constructor() { this._pending = 0; this._aborted = false; this.oncomplete = null; this.onerror = null; this.onabort = null; this.error = null; }
    objectStore(n) { return new Store(n, this); }
    abort() { this._aborted = true; queueMicrotask(() => this.onabort?.()); }
    _fail(err) { this._aborted = true; this.error = err; queueMicrotask(() => this.onerror?.()); }
    _done() { this._pending -= 1; if (this._pending === 0 && !this._aborted) queueMicrotask(() => this.oncomplete?.()); }
  }
  const db = {
    objectStoreNames: { contains: () => true },
    transaction() { return new Tx(); },
    close() {},
  };
  return {
    open() {
      const req = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => { req.onsuccess?.(); });
      return req;
    },
  };
}

globalThis.indexedDB = makeIdb();
const timer = await import('../src/features/focus/timer.js');

test('endEarly preserves original startedAt across pause/resume and prevents duplicate writes', async () => {
  sessions.length = 0;
  failWrite = false;
  writeDelayMs = 0;
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    const startMs = Date.now();
    const expectedStartIso = new Date(startMs).toISOString();
    timer.reset(25);
    timer.start();

    // Focus 2 minutes, then pause for 10 minutes, then end early.
    mock.timers.setTime(startMs + 120_000);
    mock.timers.tick(1000);
    timer.pause();
    mock.timers.setTime(startMs + 720_000);

    // Fire two concurrent endEarly() calls; second must be ignored.
    const [m1, m2] = await Promise.all([timer.endEarly(), timer.endEarly()]);
    assert.equal(m1, 2);
    assert.equal(m2, 0);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].minutes, 2);
    assert.equal(sessions[0].startedAt, expectedStartIso, 'original startedAt preserved across pause');
  } finally {
    timer.pause();
    timer.reset(25);
    mock.timers.reset();
  }
});

test('complete() failure retains pendingSession and retrySave() persists it once storage recovers', async () => {
  sessions.length = 0;
  failWrite = true;
  writeDelayMs = 0;
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    timer.reset(3);
    timer.start();
    mock.timers.setTime(Date.now() + 3 * 60_000 + 1000);
    mock.timers.tick(1000);

    await new Promise((r) => setImmediate(r));
    assert.equal(sessions.length, 0);
    assert.ok(timer.snapshot().saveError);

    // Storage recovers; retrySave persists the exact 3-minute session.
    failWrite = false;
    const ok = await timer.retrySave();
    assert.equal(ok, true);
    assert.equal(timer.snapshot().saveError, null);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].minutes, 3);
  } finally {
    failWrite = false;
    writeDelayMs = 0;
    timer.pause();
    timer.reset(25);
    mock.timers.reset();
  }
});

test('F-05: monotonic sessionGen prevents stale async complete/endEarly writes from mutating a new session', async () => {
  sessions.length = 0;
  failWrite = true;
  writeDelayMs = 30;
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    // Generation 1 finishes and starts a slow failing save.
    timer.reset(2);
    timer.start();
    mock.timers.setTime(Date.now() + 2 * 60_000 + 1000);
    mock.timers.tick(1000);

    // User immediately resets and starts Generation 2 before Gen 1's save settles.
    timer.reset(10);
    timer.start();
    const seqBefore = timer.snapshot().recordedSeq;

    // Wait past Gen 1's failing write delay; Gen 2 must remain clean and running.
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(timer.snapshot().durationMin, 10);
    assert.equal(timer.snapshot().running, true);
    assert.equal(timer.snapshot().saveError, null);
    assert.equal(timer.snapshot().finished, false);
    assert.equal(timer.snapshot().recordedSeq, seqBefore);

    // Now race endEarly() slow success against a subsequent reset + start.
    failWrite = false;
    mock.timers.setTime(Date.now() + 2 * 60_000);
    mock.timers.tick(1000);
    const earlyPromise = timer.endEarly();
    timer.reset(15);
    timer.start();
    const earlyRes = await earlyPromise;
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(earlyRes, 0, 'superseded endEarly does not report active completion');
    assert.equal(timer.snapshot().durationMin, 15);
    assert.equal(timer.snapshot().running, true);
    assert.equal(timer.snapshot().inProgress, true);
    assert.equal(timer.snapshot().recordedSeq, seqBefore);
  } finally {
    failWrite = false;
    writeDelayMs = 0;
    timer.pause();
    timer.reset(25);
    mock.timers.reset();
  }
});

test('F-05: endEarly recalculates remainingSec from endsAtMs when backgrounded without ticks', async () => {
  sessions.length = 0;
  failWrite = false;
  writeDelayMs = 0;
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    const startMs = Date.now();
    timer.reset(25);
    timer.start();

    // Advance wall clock by 10 minutes WITHOUT calling mock.timers.tick() (throttled background tab).
    mock.timers.setTime(startMs + 10 * 60_000);
    const recorded = await timer.endEarly();
    assert.equal(recorded, 10);
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].minutes, 10);
  } finally {
    timer.pause();
    timer.reset(25);
    mock.timers.reset();
  }
});

test('F-05: deleteAllLocalData awaits/suspends timer persistence so stale writes cannot resurrect cleared data', async () => {
  sessions.length = 0;
  failWrite = false;
  writeDelayMs = 40;
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    timer.reset(2);
    timer.start();
    mock.timers.setTime(Date.now() + 2 * 60_000 + 1000);
    mock.timers.tick(1000); // complete() write now in flight (40ms)

    await deleteAllLocalData({
      beforeClear: () => timer.beginDataClear(),
      clearStores: async () => { sessions.length = 0; },
      clearPreferences: () => {},
      resetTimer: () => timer.resetForDataClear(),
    });

    await new Promise((r) => setTimeout(r, 60));
    assert.equal(sessions.length, 0, 'cleared store stays empty after in-flight session settles before clear');
  } finally {
    failWrite = false;
    writeDelayMs = 0;
    timer.resetForDataClear();
    mock.timers.reset();
  }
});

test('F-13: focusPanel exposes Retry save button when a finished session failed to persist', async () => {
  class FakeNode {
    constructor(tag) {
      this.tag = tag;
      this.children = [];
      this.attrs = {};
      this.style = {};
      this.dataset = {};
      this.listeners = {};
      this.className = '';
      this.textContent = '';
    }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
  }
  const fakeDocument = {
    createElement: (tag) => new FakeNode(tag),
    createTextNode: (text) => String(text),
  };
  const findAll = (node, pred, out = []) => {
    if (!node || typeof node !== 'object') return out;
    if (pred(node)) out.push(node);
    for (const child of node.children || []) findAll(child, pred, out);
    return out;
  };

  const prevDoc = globalThis.document;
  const prevNode = globalThis.Node;
  globalThis.document = fakeDocument;
  globalThis.Node = FakeNode;
  try {
    const { focusPanel } = await import('../src/ui/components.js');

    // Without saveError, Retry save is hidden.
    const normalTree = focusPanel(
      { durationMin: 25, remainingSec: 0, running: false, finished: true, persisting: false, saveError: null, display: '00:00', progress: 100 },
      { onStart: () => {}, onPause: () => {}, onReset: () => {}, onRetrySave: () => {} }
    );
    assert.equal(findAll(normalTree, (n) => n.className?.includes('btn-retry-save')).length, 0);

    // With finished + saveError, Retry save button & alert text appear and invoke onRetrySave.
    sessions.length = 0;
    failWrite = true;
    writeDelayMs = 0;
    mock.timers.enable({ apis: ['setInterval', 'Date'] });
    timer.reset(2);
    timer.start();
    mock.timers.setTime(Date.now() + 2 * 60_000 + 1000);
    mock.timers.tick(1000);
    await new Promise((r) => setImmediate(r));

    const errorTree = focusPanel(timer.snapshot(), {
      onStart: () => {},
      onPause: () => {},
      onReset: () => {},
      onRetrySave: () => timer.retrySave(),
    });
    const retryBtns = findAll(errorTree, (n) => n.className?.includes('btn-retry-save'));
    assert.equal(retryBtns.length, 1);
    assert.equal(retryBtns[0].attrs.type, 'button');
    assert.ok(retryBtns[0].children.includes('Retry save'));
    assert.equal(findAll(errorTree, (n) => n.attrs?.role === 'alert').length, 1);

    failWrite = false;
    const saved = await retryBtns[0].listeners.click();
    assert.equal(saved, true);
    assert.equal(sessions.length, 1);
    assert.equal(timer.snapshot().saveError, null);
  } finally {
    failWrite = false;
    writeDelayMs = 0;
    timer.resetForDataClear();
    mock.timers.reset();
    globalThis.document = prevDoc;
    globalThis.Node = prevNode;
  }
});


function installMemoryStorage() {
  const map = new Map();
  const prev = globalThis.localStorage;
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
  return {
    map,
    restore: () => {
      if (prev === undefined) delete globalThis.localStorage;
      else globalThis.localStorage = prev;
    },
  };
}

test('P2-1: task and block context binds to completed and Quick Focus sessions without double-counting pause gaps', async () => {
  sessions.length = 0;
  failWrite = false;
  writeDelayMs = 0;
  const ls = installMemoryStorage();
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    timer.resetForDataClear();

    // Select a plan block linked to a task; switches duration cleanly before start.
    const ok = timer.setTaskContext({
      taskId: 'task-1',
      taskTitle: 'Write API spec',
      blockId: 'blk-1',
      durationMin: 10,
    });
    assert.equal(ok, true);
    assert.equal(timer.snapshot().taskId, 'task-1');
    assert.equal(timer.snapshot().blockId, 'blk-1');
    assert.equal(timer.snapshot().durationMin, 10);

    // Mid-session context changes are refused while running or paused.
    timer.start();
    assert.equal(timer.setTaskContext({ taskId: 'task-2', taskTitle: 'Other' }), false);
    const t0 = Date.now();
    mock.timers.setTime(t0 + 4 * 60_000);
    mock.timers.tick(1000);
    timer.pause();
    assert.equal(timer.clearTaskContext(), false, 'cannot clear task link while paused mid-session');

    // Idle for 20 minutes while paused, then resume for remaining 6 minutes.
    mock.timers.setTime(t0 + 24 * 60_000);
    timer.start();
    mock.timers.setTime(t0 + 30 * 60_000 + 1000);
    mock.timers.tick(1000);
    await new Promise((r) => setImmediate(r));

    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].minutes, 10, 'paused duration excluded from focused minutes');
    assert.equal(sessions[0].taskId, 'task-1');
    assert.equal(sessions[0].taskTitle, 'Write API spec');
    assert.equal(sessions[0].blockId, 'blk-1');

    // Quick Focus without any linked task or block.
    assert.equal(timer.clearTaskContext(), true);
    timer.reset(2);
    timer.start();
    mock.timers.setTime(Date.now() + 2 * 60_000 + 1000);
    mock.timers.tick(1000);
    await new Promise((r) => setImmediate(r));

    assert.equal(sessions.length, 2);
    assert.equal(sessions[1].minutes, 2);
    assert.equal(sessions[1].taskId ?? null, null);
    assert.equal(sessions[1].taskTitle || '', '');
    assert.equal(sessions[1].blockId ?? null, null);
  } finally {
    timer.resetForDataClear();
    mock.timers.reset();
    ls.restore();
  }
});

test('P2-1: syncTaskMetadata and clearDeletedTask keep task context honest', () => {
  const ls = installMemoryStorage();
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    timer.resetForDataClear();
    timer.setTaskContext({ taskId: 'task-edit', taskTitle: 'Old name', blockId: 'blk-2', durationMin: 15 });
    timer.start();
    mock.timers.setTime(Date.now() + 60_000);
    mock.timers.tick(1000);

    timer.syncTaskMetadata({ id: 'task-edit', title: 'Renamed task' });
    assert.equal(timer.snapshot().taskTitle, 'Renamed task');

    // Deleting the task mid-session unlinks taskId while preserving snapshot label for the active session.
    timer.clearDeletedTask('task-edit');
    assert.equal(timer.snapshot().taskId, null);
    assert.equal(timer.snapshot().taskTitle, 'Renamed task');

    // When idle, deleting the linked task clears both taskId and taskTitle.
    timer.reset(15);
    timer.setTaskContext({ taskId: 'task-idle', taskTitle: 'Idle task', blockId: 'blk-3', durationMin: 15 });
    timer.clearDeletedTask('task-idle');
    assert.equal(timer.snapshot().taskId, null);
    assert.equal(timer.snapshot().taskTitle, '');
    assert.equal(timer.snapshot().blockId, null);
  } finally {
    timer.resetForDataClear();
    mock.timers.reset();
    ls.restore();
  }
});

test('P2-1: restoreActiveSession recovers paused, elapsed, and corrupt checkpoints safely', async () => {
  sessions.length = 0;
  failWrite = false;
  writeDelayMs = 0;
  const ls = installMemoryStorage();
  mock.timers.enable({ apis: ['setInterval', 'Date'] });
  try {
    timer.resetForDataClear();
    const baseMs = Date.now();

    // 1. Paused checkpoint restores exact remaining seconds without adding closed time.
    timer.setTaskContext({ taskId: 't-pause', taskTitle: 'Paused focus', blockId: null, durationMin: 20 });
    timer.start();
    mock.timers.setTime(baseMs + 5 * 60_000 - 1000);
    mock.timers.tick(1000);
    timer.pause();
    const rawPaused = ls.map.get('yrn.focusActive');
    assert.ok(rawPaused);

    timer.resetForDataClear();
    ls.map.set('yrn.focusActive', rawPaused);
    assert.equal(timer.restoreActiveSession(baseMs + 60 * 60_000), true);
    const pausedSnap = timer.snapshot();
    assert.equal(pausedSnap.running, false);
    assert.equal(pausedSnap.inProgress, true);
    assert.equal(pausedSnap.remainingSec, 15 * 60);
    assert.equal(pausedSnap.taskId, 't-pause');
    assert.equal(pausedSnap.taskTitle, 'Paused focus');

    // 2. Running session whose countdown expired while app closed recovers as pending save.
    timer.resetForDataClear();
    timer.setTaskContext({ taskId: 't-exp', taskTitle: 'Overdue focus', blockId: 'blk-exp', durationMin: 5 });
    timer.start();
    const rawRunning = ls.map.get('yrn.focusActive');
    assert.ok(rawRunning);

    timer.resetForDataClear();
    ls.map.set('yrn.focusActive', rawRunning);
    assert.equal(timer.restoreActiveSession(Date.now() + 6 * 60_000), true);
    const expSnap = timer.snapshot();
    assert.equal(expSnap.finished, true);
    assert.ok(expSnap.saveError);
    assert.equal(await timer.retrySave(), true);
    assert.equal(await timer.retrySave(), false, 'idempotent retrySave does not double-write');
    assert.equal(sessions.length, 1);
    assert.equal(sessions[0].minutes, 5);
    assert.equal(sessions[0].taskId, 't-exp');
    assert.equal(sessions[0].blockId, 'blk-exp');

    // 3. Corrupt JSON checkpoint is cleared safely without throwing.
    timer.resetForDataClear();
    ls.map.set('yrn.focusActive', '{not-json');
    assert.equal(timer.restoreActiveSession(Date.now()), false);
    assert.equal(ls.map.has('yrn.focusActive'), false);
  } finally {
    failWrite = false;
    writeDelayMs = 0;
    timer.resetForDataClear();
    mock.timers.reset();
    ls.restore();
  }
});
