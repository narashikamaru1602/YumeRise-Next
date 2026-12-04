/**
 * Focus timer feature.
 *
 * A small, framework-free countdown that survives navigation (it lives in a
 * module singleton, not inside a view) and records a session when it finishes.
 * Durations are validated; completion writes through the repository so the
 * session is real stored data.
 */

import { addSession } from '../../data/repositories.js';
import { formatClock, uid } from '../../core/utils.js';

const listeners = new Set();

/* Bumped every time a session is actually persisted; views compare it against
   the last value they saw so a finished session re-renders its lists once the
   record really exists (not while the write is still in flight). */
let recordedSeq = 0;

/* Monotonically incremented whenever a timer lifecycle is reset/replaced so an
   older in-flight persistence call can never mutate a newer timer state. */
let sessionGen = 0;
let persistingPromise = null;
let clearSuspended = false;
const persistedSessionIds = new Set();

function runTrackedWrite(fn) {
  const p = Promise.resolve().then(fn);
  const tracked = p.catch(() => {});
  persistingPromise = tracked;
  tracked.finally(() => {
    if (persistingPromise === tracked) persistingPromise = null;
  });
  return p;
}

/**
 * Pause new focus persistence writes and await any in-flight write before
 * clearing IndexedDB, preventing late async writes from restoring cleared data.
 */
export async function beginDataClear() {
  clearSuspended = true;
  if (persistingPromise) await persistingPromise;
  return () => {
    clearSuspended = false;
  };
}

/* Configurable session length: 1–180 minutes. The chosen length is persisted
   as a local preference ('yrn.focusMin') the same way theme/accent are kept
   in core/theme.js — a preference, never a record; nothing in storage changes
   when the user only picks a different length. */
export const MIN_DURATION_MIN = 1;
export const MAX_DURATION_MIN = 180;
const DEFAULT_DURATION_MIN = 25;
const DURATION_KEY = 'yrn.focusMin';
const ACTIVE_KEY = 'yrn.focusActive';

/** Read the stored preference; anything invalid falls back to the default. */
function readStoredDuration() {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_DURATION_MIN;
    const raw = localStorage.getItem(DURATION_KEY);
    // Absent (null) is not "0 minutes": Number(null) is 0, which would
    // wrongly clamp up to 1 — no stored value means "use the default".
    if (raw == null || raw === '') return DEFAULT_DURATION_MIN;
    return clampDuration(raw);
  } catch (err) {
    // Storage blocked (private mode, embedded WebView): default is fine.
    return DEFAULT_DURATION_MIN;
  }
}

/** Best-effort write; a failed preference save must never break the timer. */
function persistDuration(durationMin) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(DURATION_KEY, String(durationMin));
  } catch (err) {
    /* preference simply won't survive a reload */
  }
}

function writeActiveCheckpoint() {
  try {
    if (typeof localStorage === 'undefined') return;
    const hasActive = state.running || state.startedAt != null || state.pendingSession != null || state.taskId != null || state.blockId != null;
    if (!hasActive) {
      localStorage.removeItem(ACTIVE_KEY);
      return;
    }
    localStorage.setItem(
      ACTIVE_KEY,
      JSON.stringify({
        activeId: state.activeId,
        durationMin: state.durationMin,
        remainingSec: state.remainingSec,
        running: state.running,
        finished: state.finished,
        saveError: state.saveError,
        pendingSession: state.pendingSession,
        startedAt: state.startedAt,
        endsAtMs: state.endsAtMs,
        taskId: state.taskId,
        taskTitle: state.taskTitle,
        blockId: state.blockId,
      })
    );
  } catch {
    /* ignore storage failures */
  }
}

function clearActiveCheckpoint() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ACTIVE_KEY);
  } catch {
    /* ignore */
  }
}

const initialDurationMin = readStoredDuration();

const state = {
  activeId: null,
  durationMin: initialDurationMin,
  remainingSec: initialDurationMin * 60,
  running: false,
  finished: false,
  persisting: false,
  saveError: null,
  pendingSession: null,
  intervalId: null,
  startedAt: null,
  // Wall-clock end time while running; null when paused/reset. This keeps the
  // countdown honest when setInterval is throttled (background tab, WebView).
  endsAtMs: null,
  // Optional Daily Plan / Task context associated before or during focus.
  taskId: null,
  taskTitle: '',
  blockId: null,
};

/**
 * Restore an active, paused, or interrupted Focus session saved before app
 * closure. Safe on corrupt data; paused time while closed is never added.
 */
export function restoreActiveSession(nowMs = Date.now()) {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem(ACTIVE_KEY);
    if (!raw) return false;
    const saved = JSON.parse(raw);
    if (!saved || typeof saved !== 'object') {
      clearActiveCheckpoint();
      return false;
    }

    clearTick();
    sessionGen += 1;
    const durMin = clampDuration(saved.durationMin ?? initialDurationMin);
    const maxSec = durMin * 60;
    const taskId = typeof saved.taskId === 'string' && saved.taskId ? saved.taskId : null;
    const taskTitle = typeof saved.taskTitle === 'string' ? saved.taskTitle : '';
    const blockId = typeof saved.blockId === 'string' && saved.blockId ? saved.blockId : null;
    const activeId = typeof saved.activeId === 'string' && saved.activeId ? saved.activeId : null;

    if (saved.finished && saved.pendingSession && typeof saved.pendingSession === 'object') {
      state.activeId = activeId || saved.pendingSession.id || uid();
      state.durationMin = durMin;
      state.remainingSec = 0;
      state.running = false;
      state.finished = true;
      state.persisting = false;
      state.startedAt = saved.startedAt || saved.pendingSession.startedAt || null;
      state.endsAtMs = null;
      state.taskId = taskId;
      state.taskTitle = taskTitle;
      state.blockId = blockId;
      state.pendingSession = { ...saved.pendingSession, id: state.activeId };
      state.saveError = typeof saved.saveError === 'string' && saved.saveError
        ? saved.saveError
        : 'Previous session was not saved yet.';
      emit();
      return true;
    }

    if (typeof saved.startedAt === 'string' && saved.startedAt) {
      let rem = Number.isFinite(Number(saved.remainingSec))
        ? Math.min(maxSec, Math.max(0, Math.round(Number(saved.remainingSec))))
        : maxSec;
      if (saved.running && Number.isFinite(Number(saved.endsAtMs))) {
        rem = remainingFrom(Number(saved.endsAtMs), nowMs);
      }

      state.activeId = activeId || uid();
      state.durationMin = durMin;
      state.startedAt = saved.startedAt;
      state.endsAtMs = null;
      state.running = false;
      state.persisting = false;
      state.taskId = taskId;
      state.taskTitle = taskTitle;
      state.blockId = blockId;

      if (rem <= 0) {
        // Countdown elapsed while the app was closed: preserve as pending save
        // rather than silently dropping or double-saving behind the user's back.
        state.remainingSec = 0;
        state.finished = true;
        state.pendingSession = {
          id: state.activeId,
          minutes: durMin,
          startedAt: saved.startedAt,
          taskId,
          taskTitle,
          blockId,
        };
        state.saveError = 'Session reached 00:00 while closed. Save session or reset.';
      } else {
        // Restored paused at the honest remaining time.
        state.remainingSec = rem;
        state.finished = false;
        state.pendingSession = null;
        state.saveError = null;
      }
      writeActiveCheckpoint();
      emit();
      return true;
    }

    if (taskId || blockId) {
      state.activeId = null;
      state.durationMin = durMin;
      state.remainingSec = maxSec;
      state.running = false;
      state.finished = false;
      state.startedAt = null;
      state.endsAtMs = null;
      state.taskId = taskId;
      state.taskTitle = taskTitle;
      state.blockId = blockId;
      state.pendingSession = null;
      state.saveError = null;
      emit();
      return true;
    }

    clearActiveCheckpoint();
    return false;
  } catch {
    clearActiveCheckpoint();
    return false;
  }
}

restoreActiveSession();

function emit() {
  for (const fn of listeners) {
    try { fn(snapshot()); } catch (err) { console.error('timer listener failed', err); }
  }
}

export function snapshot() {
  return {
    activeId: state.activeId,
    durationMin: state.durationMin,
    remainingSec: state.remainingSec,
    running: state.running,
    finished: state.finished,
    persisting: state.persisting,
    saveError: state.saveError,
    taskId: state.taskId,
    taskTitle: state.taskTitle,
    blockId: state.blockId,
    // A session the user is still in: running, or started-and-paused with
    // elapsed time. Its countdown must never be changed or discarded.
    inProgress: state.running || (state.startedAt != null && !state.finished),
    display: formatClock(state.remainingSec),
    recordedSeq,
    // 0..100 elapsed, for the ring.
    progress: state.durationMin > 0
      ? Math.min(100, ((state.durationMin * 60 - state.remainingSec) / (state.durationMin * 60)) * 100)
      : 0,
  };
}

export function subscribe(fn) {
  listeners.add(fn);
  // Same guard as emit(): a failing subscriber must not break subscription
  // or starve the other listeners.
  try { fn(snapshot()); } catch (err) { console.error('timer listener failed', err); }
  return () => listeners.delete(fn);
}

function clearTick() {
  if (state.intervalId) {
    clearInterval(state.intervalId);
    state.intervalId = null;
  }
}

/**
 * Seconds left at `nowMs` for a countdown ending at `endsAtMs`. Never negative.
 * Pure so the wall-clock behaviour is unit-testable without real timers.
 */
export function remainingFrom(endsAtMs, nowMs) {
  return Math.max(0, Math.round((endsAtMs - nowMs) / 1000));
}

function tick() {
  if (!state.running) return;
  if (state.endsAtMs != null) {
    // Recompute from the wall clock: throttled intervals fire late but the
    // session still ends at the right real-world time (no stretched sessions).
    state.remainingSec = remainingFrom(state.endsAtMs, Date.now());
  } else {
    state.remainingSec -= 1;
  }
  if (state.remainingSec <= 0) {
    state.remainingSec = 0;
    state.running = false;
    state.finished = true;
    state.endsAtMs = null;
    clearTick();
    // Views are notified ONCE, after the save attempt settles: emitting before
    // the save made them render the session log before the record existed, so
    // the just-finished session never appeared until the next interaction.
    const gen = sessionGen;
    complete().finally(() => {
      if (gen === sessionGen) emit();
    });
    return;
  }
  emit();
}

function buildSessionPayload(minutes, startedAt) {
  if (!state.activeId) state.activeId = uid();
  return {
    id: state.activeId,
    minutes,
    startedAt,
    taskId: state.taskId || null,
    taskTitle: state.taskTitle || '',
    blockId: state.blockId || null,
  };
}

async function persistSessionOnce(payload) {
  if (payload?.id && persistedSessionIds.has(payload.id)) {
    return false;
  }
  await runTrackedWrite(() => addSession(payload));
  if (payload?.id) persistedSessionIds.add(payload.id);
  return true;
}

async function complete() {
  const gen = sessionGen;
  const payload = buildSessionPayload(
    state.durationMin,
    state.startedAt || new Date(Date.now() - state.durationMin * 60000).toISOString()
  );
  if (clearSuspended) {
    state.saveError = 'Save paused while clearing data.';
    state.pendingSession = payload;
    writeActiveCheckpoint();
    return;
  }
  state.persisting = true;
  state.saveError = null;
  try {
    const wrote = await persistSessionOnce(payload);
    if (gen !== sessionGen) return;
    if (wrote) recordedSeq += 1;
    state.pendingSession = null;
    clearActiveCheckpoint();
  } catch (err) {
    if (gen !== sessionGen) return;
    console.error('failed to record focus session', err);
    state.saveError = 'Could not save the completed session.';
    state.pendingSession = payload;
    writeActiveCheckpoint();
  } finally {
    if (gen === sessionGen) state.persisting = false;
  }
}

/** Retry saving a completed session that previously failed to persist. */
export async function retrySave() {
  if (!state.pendingSession || state.persisting || clearSuspended) return false;
  const gen = sessionGen;
  const payload = state.pendingSession;
  state.persisting = true;
  state.saveError = null;
  emit();
  try {
    const wrote = await persistSessionOnce(payload);
    if (gen !== sessionGen) return false;
    state.pendingSession = null;
    if (wrote) recordedSeq += 1;
    state.persisting = false;
    clearActiveCheckpoint();
    emit();
    return true;
  } catch (err) {
    if (gen !== sessionGen) return false;
    state.saveError = 'Could not save the completed session.';
    state.persisting = false;
    writeActiveCheckpoint();
    emit();
    throw err;
  }
}

/* A hidden tab / backgrounded WebView throttles setInterval; resync from the
   wall clock as soon as the app is visible again. */
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.running) tick();
  });
}

export function start() {
  if (state.running || state.persisting) return;
  if (state.remainingSec <= 0) reset(state.durationMin);
  state.activeId = state.activeId || uid();
  state.running = true;
  state.finished = false;
  state.saveError = null;
  state.pendingSession = null;
  state.startedAt = state.startedAt || new Date().toISOString();
  state.endsAtMs = Date.now() + state.remainingSec * 1000;
  clearTick();
  state.intervalId = setInterval(tick, 1000);
  writeActiveCheckpoint();
  emit();
}

export function pause() {
  if (state.running && state.endsAtMs != null) {
    state.remainingSec = remainingFrom(state.endsAtMs, Date.now());
  }
  state.running = false;
  state.endsAtMs = null;
  clearTick();
  writeActiveCheckpoint();
  emit();
}

export function reset(durationMin = state.durationMin) {
  sessionGen += 1;
  clearTick();
  state.activeId = null;
  state.durationMin = clampDuration(durationMin);
  state.remainingSec = state.durationMin * 60;
  state.running = false;
  state.finished = false;
  state.persisting = false;
  state.saveError = null;
  state.pendingSession = null;
  state.startedAt = null;
  state.endsAtMs = null;
  writeActiveCheckpoint();
  emit();
}

/**
 * Associate (or clear) the task / Daily Plan block before starting a session.
 * Refused while a session is running, paused with elapsed time, or waiting on
 * an unsaved pending session so active timing is never corrupted.
 */
export function setTaskContext({ taskId = null, taskTitle = '', blockId = null, durationMin } = {}) {
  const inProgress = state.running || (state.startedAt != null && !state.finished);
  if (inProgress || state.persisting || state.pendingSession) return false;
  if (state.finished) {
    reset(durationMin != null ? durationMin : state.durationMin);
  } else if (durationMin != null) {
    state.durationMin = clampDuration(durationMin);
    state.remainingSec = state.durationMin * 60;
  }
  state.taskId = typeof taskId === 'string' && taskId.trim() ? taskId.trim() : null;
  state.taskTitle = String(taskTitle || '').trim();
  state.blockId = typeof blockId === 'string' && blockId.trim() ? blockId.trim() : null;
  writeActiveCheckpoint();
  emit();
  return true;
}

export function clearTaskContext() {
  return setTaskContext({ taskId: null, taskTitle: '', blockId: null });
}

/** Sync updated title if the linked task was edited. */
export function syncTaskMetadata(task) {
  if (!task || state.taskId !== task.id) return;
  const nextTitle = String(task.title || '').trim();
  if (!nextTitle || nextTitle === state.taskTitle) return;
  state.taskTitle = nextTitle;
  if (state.pendingSession) state.pendingSession.taskTitle = nextTitle;
  writeActiveCheckpoint();
  emit();
}

/** Clear foreign key if the linked task was deleted while preserving title snapshots mid-session. */
export function clearDeletedTask(taskId) {
  if (!taskId || state.taskId !== taskId) return;
  const inProgress = state.running || (state.startedAt != null && !state.finished);
  state.taskId = null;
  if (!inProgress && !state.pendingSession) {
    state.taskTitle = '';
    state.blockId = null;
  } else if (state.pendingSession) {
    state.pendingSession.taskId = null;
  }
  writeActiveCheckpoint();
  emit();
}

/** Remove the persisted duration preference and reset the timer to its default. */
export function clearStoredDuration() {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(DURATION_KEY);
    localStorage.removeItem(ACTIVE_KEY);
  }
}

export function resetForDataClear() {
  clearSuspended = false;
  persistedSessionIds.clear();
  state.taskId = null;
  state.taskTitle = '';
  state.blockId = null;
  clearStoredDuration();
  reset(DEFAULT_DURATION_MIN);
}

/**
 * Choose a new session length (1–180 minutes). Returns true when applied,
 * false when refused.
 *
 * Refused — and never silently applied — while a session is in progress
 * (running, or paused with elapsed time): changing the length there would
 * discard the countdown and the time already focused. The user finishes or
 * resets first, then picks a new length.
 */
export function setDuration(durationMin) {
  if (state.running || state.persisting || (state.startedAt != null && !state.finished)) return false;
  reset(durationMin);
  persistDuration(state.durationMin);
  return true;
}

/** Finish early and record whatever minutes actually elapsed. */
export async function endEarly() {
  // The countdown already finished on its own, or a write is already in flight.
  if (state.finished || state.persisting || clearSuspended) return 0;
  if (state.running && state.endsAtMs != null) {
    // Sync from wall clock in case setInterval was throttled in a background tab.
    state.remainingSec = remainingFrom(state.endsAtMs, Date.now());
  }
  const elapsedMin = Math.round((state.durationMin * 60 - state.remainingSec) / 60);
  clearTick();
  state.running = false;
  state.endsAtMs = null;

  if (elapsedMin < 1) {
    state.activeId = null;
    state.remainingSec = state.durationMin * 60;
    state.startedAt = null;
    state.saveError = null;
    state.pendingSession = null;
    writeActiveCheckpoint();
    emit();
    return 0;
  }

  const gen = sessionGen;
  const startedAt = state.startedAt || new Date(Date.now() - elapsedMin * 60000).toISOString();
  const payload = buildSessionPayload(elapsedMin, startedAt);
  state.persisting = true;
  state.saveError = null;
  emit();
  try {
    // Persist BEFORE resetting countdown state: if IndexedDB fails, the paused
    // elapsed progress and original startedAt remain intact so nothing is lost.
    const wrote = await persistSessionOnce(payload);
    if (gen !== sessionGen) return 0;
    if (wrote) recordedSeq += 1;
  } catch (err) {
    if (gen !== sessionGen) return 0;
    state.persisting = false;
    state.saveError = 'Could not save the session.';
    writeActiveCheckpoint();
    emit();
    throw err;
  }
  state.persisting = false;
  state.activeId = null;
  state.remainingSec = state.durationMin * 60;
  state.startedAt = null;
  state.saveError = null;
  state.pendingSession = null;
  clearActiveCheckpoint();
  emit(); // other mounted views (e.g. Home stats) pick up the new record
  return elapsedMin;
}

export const PRESETS = [15, 25, 50];

/**
 * Coerce any value to a whole minute count inside 1–180.
 * Non-numeric input falls back to the default length; 0 clamps up to 1
 * (the repository stores whole minutes ≥ 1 anyway).
 */
function clampDuration(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_DURATION_MIN;
  return Math.min(MAX_DURATION_MIN, Math.max(MIN_DURATION_MIN, n));
}
