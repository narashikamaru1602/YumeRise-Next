/**
 * "Delete all data" ordering & failure-path tests (P1-2).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteAllLocalData } from '../src/data/reset.js';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => { store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
};

const timer = await import('../src/features/focus/timer.js');

test('deleteAllLocalData leaves preferences, timer state, and UI untouched if IndexedDB clear fails', async () => {
  store.clear();
  timer.reset(25);
  assert.equal(timer.setDuration(45), true);
  timer.start();
  assert.equal(store.get('yrn.focusMin'), '45');
  assert.equal(timer.snapshot().running, true);

  let prefCleared = false;
  let timerReset = false;
  let refreshed = false;

  await assert.rejects(
    () =>
      deleteAllLocalData({
        clearStores: async () => { throw new Error('IDB transaction aborted'); },
        clearPreferences: () => { prefCleared = true; timer.clearStoredDuration(); },
        resetTimer: () => { timerReset = true; timer.resetForDataClear(); },
        refreshUi: () => { refreshed = true; },
      }),
    /IDB transaction aborted/
  );

  assert.equal(prefCleared, false, 'preferences untouched on DB failure');
  assert.equal(timerReset, false, 'timer untouched on DB failure');
  assert.equal(refreshed, false, 'UI refresh skipped on DB failure');
  assert.equal(store.get('yrn.focusMin'), '45');
  assert.equal(timer.snapshot().durationMin, 45);
  assert.equal(timer.snapshot().running, true);
  timer.pause();
  timer.reset(25);
});

test('deleteAllLocalData clears DB first, then resets focus preference, timer state, and UI', async () => {
  store.clear();
  timer.reset(25);
  assert.equal(timer.setDuration(50), true);
  timer.start();

  const order = [];
  await deleteAllLocalData({
    clearStores: async () => { order.push('db'); },
    clearPreferences: () => { order.push('prefs'); timer.clearStoredDuration(); },
    resetTimer: () => { order.push('timer'); timer.resetForDataClear(); },
    refreshUi: () => { order.push('ui'); },
  });

  assert.deepEqual(order, ['db', 'prefs', 'timer', 'ui']);
  assert.equal(store.has('yrn.focusMin'), false, 'yrn.focusMin preference removed');
  assert.equal(timer.snapshot().durationMin, 25, 'timer returned to 25-minute default');
  assert.equal(timer.snapshot().running, false, 'running timer stopped');
  assert.equal(timer.snapshot().startedAt ?? null, null);
});
