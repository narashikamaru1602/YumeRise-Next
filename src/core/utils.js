/**
 * Small shared utilities: ids, dates, time math, formatting.
 * Date labels use the local calendar day (YYYY-MM-DD), matching the legacy
 * model.js convention where a stored date label IS the user's local day.
 */

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function todayLabel(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Verify that `label` is a strict 'YYYY-MM-DD' local calendar date (no rollover
 * dates such as '2026-02-31' or '2026-99-99').
 */
export function isValidDateLabel(label) {
  if (typeof label !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(label);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(y, mo - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d;
}

/**
 * Local 'YYYY-MM-DD' calendar day for an ISO-8601 timestamp string.
 * Returns null for non-strings or invalid dates (never falls back to epoch).
 */
export function localDayOf(iso) {
  if (typeof iso !== 'string' || !iso.trim()) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : todayLabel(d);
}

export function addDaysLabel(label, days) {
  const [y, m, d] = label.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + days);
  return todayLabel(date);
}

export function labelToDate(label) {
  const [y, m, d] = label.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function formatDateLong(label) {
  return labelToDate(label).toLocaleDateString(undefined, {
    weekday: 'long', month: 'long', day: 'numeric',
  });
}

export function formatDateShort(label) {
  return labelToDate(label).toLocaleDateString(undefined, {
    weekday: 'short', month: 'short', day: 'numeric',
  });
}

export function formatTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** 'HH:MM' <-> minutes, matching legacy model.js behaviour. */
export function timeToMinutes(time) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(time || '').trim());
  if (!match) return null;
  const hh = Number(match[1]);
  const mm = Number(match[2]);
  // Both parts must be real clock values: '12:99' used to pass because only
  // the total was checked against 1440.
  if (hh > 23 || mm > 59) return null;
  return hh * 60 + mm;
}

export function minutesToTime(minutes) {
  if (minutes == null || !Number.isFinite(Number(minutes))) return '';
  const m = ((Number(minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Human duration: 90 -> '1h 30m', 45 -> '45m'. */
export function formatDuration(minutes) {
  const value = Number(minutes);
  // Guard non-finite input so nothing ever renders as 'Infinityh'/'NaNm'.
  const total = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

/** mm:ss for the timer display. */
export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.round(totalSeconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Weekday labels Monday-first for charts. */
export function weekLabels() {
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
}

/** Monday-first index (0..6) for a YYYY-MM-DD label. */
export function dayIndex(label) {
  const day = labelToDate(label).getDay(); // 0=Sun
  return (day + 6) % 7;
}

/** Start-of-week label (Monday) for a given label. */
export function startOfWeek(label) {
  return addDaysLabel(label, -dayIndex(label));
}

/**
 * Summarize focus sessions for the week containing `today` (Mon–`today`),
 * bucketing strictly by local calendar day and ignoring malformed or future records.
 */
export function summarizeWeekSessions(sessions, today = todayLabel()) {
  const weekStart = startOfWeek(today);
  const weekEnd = addDaysLabel(weekStart, 6);
  const byDay = new Array(7).fill(0);
  let todayMinutes = 0;
  let weekMinutes = 0;
  let weekSessionsCount = 0;

  for (const s of Array.isArray(sessions) ? sessions : []) {
    const day = localDayOf(s?.startedAt);
    if (!day) continue;
    const rawMin = Number(s?.minutes);
    const min = Number.isFinite(rawMin) ? Math.max(0, rawMin) : 0;
    if (day === today) todayMinutes += min;
    if (day >= weekStart && day <= today) {
      weekMinutes += min;
      weekSessionsCount += 1;
      byDay[dayIndex(day)] += min;
    }
  }

  return {
    today,
    weekStart,
    weekEnd,
    todayMinutes,
    weekMinutes,
    weekSessionsCount,
    weekData: weekLabels().map((label, index) => ({ label, value: byDay[index] })),
  };
}

/**
 * Aggregate recorded Focus sessions by associated taskId (one pass, no
 * double counting even when a session also references a Daily Plan block).
 * Returns a Map<string, { minutes: number, count: number, lastStartedAt: string }>.
 */
export function summarizeTaskFocus(sessions) {
  const byTask = new Map();
  for (const s of Array.isArray(sessions) ? sessions : []) {
    const taskId = typeof s?.taskId === 'string' && s.taskId.trim() ? s.taskId.trim() : null;
    if (!taskId) continue;
    if (!localDayOf(s?.startedAt)) continue;
    const rawMin = Number(s?.minutes);
    const min = Number.isFinite(rawMin) && rawMin > 0 ? Math.round(rawMin) : 0;
    if (min <= 0) continue;
    const startedAt = typeof s?.startedAt === 'string' ? s.startedAt : '';
    const slot = byTask.get(taskId) || { minutes: 0, count: 0, lastStartedAt: '' };
    slot.minutes += min;
    slot.count += 1;
    if (startedAt && (!slot.lastStartedAt || Date.parse(startedAt) > Date.parse(slot.lastStartedAt))) {
      slot.lastStartedAt = startedAt;
    }
    byTask.set(taskId, slot);
  }
  return byTask;
}
