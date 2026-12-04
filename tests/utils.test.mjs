import test from 'node:test';
import assert from 'node:assert/strict';
import {
  todayLabel,
  localDayOf,
  addDaysLabel,
  labelToDate,
  timeToMinutes,
  minutesToTime,
  formatDuration,
  formatClock,
  dayIndex,
  startOfWeek,
  summarizeWeekSessions,
  summarizeTaskFocus,
} from '../src/core/utils.js';

test('todayLabel formats YYYY-MM-DD with zero padding', () => {
  assert.equal(todayLabel(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(todayLabel(new Date(2026, 10, 23)), '2026-11-23');
});

test('addDaysLabel rolls across month and year boundaries', () => {
  assert.equal(addDaysLabel('2026-01-01', -1), '2025-12-31');
  assert.equal(addDaysLabel('2026-02-28', 1), '2026-03-01');
  assert.equal(addDaysLabel('2026-12-31', 1), '2027-01-01');
});

test('labelToDate returns a local-midnight date', () => {
  const d = labelToDate('2026-10-18');
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 9);
  assert.equal(d.getDate(), 18);
});

test('timeToMinutes parses HH:MM and rejects garbage', () => {
  assert.equal(timeToMinutes('09:30'), 570);
  assert.equal(timeToMinutes('0:05'), 5);
  assert.equal(timeToMinutes('23:59'), 1439);
  assert.equal(timeToMinutes('24:00'), null);
  assert.equal(timeToMinutes(''), null);
  assert.equal(timeToMinutes('abc'), null);
  assert.equal(timeToMinutes(null), null);
});

test('minutesToTime round-trips and normalises negatives', () => {
  assert.equal(minutesToTime(570), '09:30');
  assert.equal(minutesToTime(0), '00:00');
  assert.equal(minutesToTime(-30), '23:30');
  assert.equal(minutesToTime(undefined), '');
});

test('formatDuration produces compact human text', () => {
  assert.equal(formatDuration(0), '0m');
  assert.equal(formatDuration(45), '45m');
  assert.equal(formatDuration(60), '1h');
  assert.equal(formatDuration(90), '1h 30m');
  assert.equal(formatDuration(120), '2h');
});

test('formatClock renders mm:ss and clamps negatives', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(1500), '25:00');
  assert.equal(formatClock(-5), '00:00');
});

test('dayIndex is Monday-first', () => {
  assert.equal(dayIndex('2026-10-19'), 0); // Monday
  assert.equal(dayIndex('2026-10-25'), 6); // Sunday
});

test('startOfWeek returns the Monday of the same week', () => {
  assert.equal(startOfWeek('2026-10-21'), '2026-10-19'); // Wednesday -> Monday
  assert.equal(startOfWeek('2026-10-19'), '2026-10-19'); // Monday stays
  assert.equal(startOfWeek('2026-10-25'), '2026-10-19'); // Sunday -> prior Monday
});

test('localDayOf formats valid timestamps in local time and rejects invalid/non-string inputs', () => {
  assert.equal(localDayOf('2026-10-15T14:30:00'), '2026-10-15');
  assert.equal(localDayOf(''), null);
  assert.equal(localDayOf(null), null);
  assert.equal(localDayOf(undefined), null);
  assert.equal(localDayOf('not-a-date'), null);

  // Explicit UTC timestamp must map to whatever local calendar day Date produces.
  const utc = '2026-10-15T22:30:00.000Z';
  assert.equal(localDayOf(utc), todayLabel(new Date(utc)));
});

test('summarizeWeekSessions buckets by local day and excludes future or malformed records', () => {
  // Construct local timestamps near midnight via Date so test is valid in every timezone.
  const monLate = new Date(2026, 9, 12, 23, 45, 0).toISOString(); // Mon 12 Oct 23:45 local
  const wed = new Date(2026, 9, 14, 10, 0, 0).toISOString();     // Wed 14 Oct 10:00 local (today)
  const thuFuture = new Date(2026, 9, 15, 9, 0, 0).toISOString(); // Thu 15 Oct (future relative to Wed)
  const lastSun = new Date(2026, 9, 11, 23, 55, 0).toISOString(); // Prior week

  const summary = summarizeWeekSessions(
    [
      { id: 's1', minutes: 30, startedAt: monLate },
      { id: 's2', minutes: 45, startedAt: wed },
      { id: 's3', minutes: 60, startedAt: thuFuture },
      { id: 's4', minutes: 20, startedAt: lastSun },
      { id: 'bad', minutes: 50, startedAt: 'garbage' },
    ],
    '2026-10-14'
  );

  assert.equal(summary.todayMinutes, 45);
  assert.equal(summary.weekMinutes, 75);
  assert.equal(summary.weekSessionsCount, 2);
  assert.equal(summary.weekData[0].value, 30); // Mon
  assert.equal(summary.weekData[2].value, 45); // Wed
  assert.equal(summary.weekData[3].value, 0);  // Thu future excluded
});


test('summarizeTaskFocus aggregates minutes, session counts, and latest timestamp by taskId', () => {
  const map = summarizeTaskFocus([
    { id: 's1', taskId: 't1', minutes: 25, startedAt: '2026-10-15T09:00:00.000Z' },
    { id: 's2', taskId: 't1', minutes: 15, startedAt: '2026-10-15T11:30:00.000Z' },
    { id: 's3', taskId: 't2', minutes: 40, startedAt: '2026-10-15T14:00:00.000Z' },
    { id: 's4', taskId: null, minutes: 20, startedAt: '2026-10-15T15:00:00.000Z' },
    { id: 's5', taskId: 't1', minutes: 0, startedAt: '2026-10-15T16:00:00.000Z' },
    { id: 's6', taskId: 't2', minutes: 10, startedAt: 'not-a-date' },
  ]);

  assert.equal(map.size, 2);
  assert.deepEqual(map.get('t1'), {
    minutes: 40,
    count: 2,
    lastStartedAt: '2026-10-15T11:30:00.000Z',
  });
  assert.deepEqual(map.get('t2'), {
    minutes: 40,
    count: 1,
    lastStartedAt: '2026-10-15T14:00:00.000Z',
  });
});
