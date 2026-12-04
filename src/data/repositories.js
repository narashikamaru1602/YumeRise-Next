/**
 * Domain repositories over IndexedDB.
 *
 * Mirrors the shapes the app stores (tasks with priority/date/status/
 * checklist, focus sessions with minutes and optional task/block links, and
 * daily plan blocks), so the UI always reflects real stored data.
 */

import { STORES, getAll, get, put, txStores } from '../core/db.js';
import { uid, todayLabel, isValidDateLabel, timeToMinutes } from '../core/utils.js';

export const PRIORITIES = ['Low', 'Medium', 'High'];

function normalizeTaskDate(date) {
  if (date == null || date === '') return todayLabel();
  const value = String(date).trim();
  if (!isValidDateLabel(value)) {
    throw new Error('Task date must be a valid YYYY-MM-DD date');
  }
  return value;
}

function normalizeTaskTime(time, label) {
  if (time == null || time === '') return '';
  if (typeof time !== 'string') {
    throw new Error(`Invalid task ${label}`);
  }
  const trimmed = time.trim();
  if (!trimmed) return '';
  if (timeToMinutes(trimmed) == null) {
    throw new Error(`Invalid task ${label}: expected HH:MM`);
  }
  return trimmed;
}

function normalizeChecklist(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((item) => {
      const text = typeof item === 'string'
        ? item
        : (item && typeof item.text === 'string' ? item.text : '');
      return {
        id: typeof item?.id === 'string' && item.id ? item.id : uid(),
        text: text.trim(),
        done: item?.done === true,
      };
    })
    .filter((item) => item.text);
}

function assertValidTaskTimeOrder(startTime, endTime) {
  if (!startTime || !endTime) return;
  const startMin = timeToMinutes(startTime);
  const endMin = timeToMinutes(endTime);
  if (startMin != null && endMin != null && endMin <= startMin) {
    throw new Error('End time must be after start time');
  }
}

/* ---------------- Tasks ---------------- */

export function makeTask(input = {}) {
  const now = new Date().toISOString();
  const title = String(input.title || '').trim();
  if (!title) throw new Error('Task title is required');
  const startTime = normalizeTaskTime(input.startTime, 'startTime'); // 'HH:MM' or ''
  const endTime = normalizeTaskTime(input.endTime, 'endTime');
  assertValidTaskTimeOrder(startTime, endTime);
  return {
    id: uid(),
    title,
    description: String(input.description || '').trim(),
    date: normalizeTaskDate(input.date),
    startTime,
    endTime,
    priority: PRIORITIES.includes(input.priority) ? input.priority : 'Medium',
    status: input.status === 'done' ? 'done' : 'todo', // 'todo' | 'done'
    checklist: normalizeChecklist(input.checklist),
    createdAt: now,
    updatedAt: now,
  };
}

export async function listTasks() {
  const tasks = await getAll(STORES.tasks);
  return tasks.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const at = a.startTime || '99:99';
    const bt = b.startTime || '99:99';
    return at < bt ? -1 : at > bt ? 1 : 0;
  });
}

export async function saveTask(task) {
  if (!task || typeof task !== 'object' || typeof task.id !== 'string' || !task.id.trim()) {
    throw new Error('Task id is required');
  }
  const title = String(task.title || '').trim();
  if (!title) throw new Error('Task title is required');
  const startTime = normalizeTaskTime(task.startTime, 'startTime');
  const endTime = normalizeTaskTime(task.endTime, 'endTime');
  assertValidTaskTimeOrder(startTime, endTime);
  const now = new Date().toISOString();
  const record = {
    id: task.id,
    title,
    description: String(task.description || '').trim(),
    date: normalizeTaskDate(task.date),
    startTime,
    endTime,
    priority: PRIORITIES.includes(task.priority) ? task.priority : 'Medium',
    status: task.status === 'done' ? 'done' : 'todo',
    checklist: normalizeChecklist(task.checklist),
    createdAt: task.createdAt || now,
    updatedAt: now,
  };
  await put(STORES.tasks, record);
  return record;
}

export async function addTask(input) {
  const task = makeTask(input);
  await put(STORES.tasks, task);
  return task;
}

export async function toggleTask(id, done) {
  const task = await get(STORES.tasks, id);
  if (!task) throw new Error('Task not found');
  task.status = done ? 'done' : 'todo';
  task.checklist = normalizeChecklist(task.checklist);
  task.updatedAt = new Date().toISOString();
  await put(STORES.tasks, task);
  return task;
}

export async function deleteTask(id) {
  if (typeof id !== 'string' || !id.trim()) {
    throw new Error('Task id is required');
  }
  const now = new Date().toISOString();
  await txStores([STORES.tasks, STORES.blocks, STORES.sessions], 'readwrite', (stores, _tx, abort) => {
    let deletedTitle = '';
    const taskReq = stores[STORES.tasks].get ? stores[STORES.tasks].get(id) : null;
    if (taskReq) {
      taskReq.onsuccess = () => {
        deletedTitle = taskReq.result?.title || '';
        stores[STORES.tasks].delete(id);
      };
      taskReq.onerror = () => {
        stores[STORES.tasks].delete(id);
      };
    } else {
      stores[STORES.tasks].delete(id);
    }

    const blocksReq = stores[STORES.blocks].getAll();
    blocksReq.onsuccess = () => {
      try {
        for (const block of blocksReq.result || []) {
          if (block && block.linkedTaskId === id) {
            stores[STORES.blocks].put({ ...block, linkedTaskId: null, updatedAt: now });
          }
        }
      } catch (err) {
        abort(err);
      }
    };
    blocksReq.onerror = () => {
      abort(blocksReq.error || new Error('Failed to load linked blocks for task deletion'));
    };

    const sessStore = stores[STORES.sessions];
    if (sessStore?.getAll) {
      const sessReq = sessStore.getAll();
      sessReq.onsuccess = () => {
        try {
          for (const session of sessReq.result || []) {
            if (session && session.taskId === id) {
              // Preserve historical Focus record and task title snapshot while
              // clearing the deleted task foreign key cleanly.
              sessStore.put({
                ...session,
                taskId: null,
                taskTitle: session.taskTitle || deletedTitle || '',
              });
            }
          }
        } catch (err) {
          abort(err);
        }
      };
      sessReq.onerror = () => {
        abort(sessReq.error || new Error('Failed to preserve historical focus sessions during task deletion'));
      };
    }
  });
}

export async function toggleChecklistItem(taskId, itemId, done) {
  const task = await get(STORES.tasks, taskId);
  if (!task) throw new Error('Task not found');
  task.checklist = normalizeChecklist(task.checklist);
  const item = task.checklist.find((c) => c.id === itemId);
  if (!item) throw new Error('Checklist item not found');
  item.done = Boolean(done);
  task.updatedAt = new Date().toISOString();
  await put(STORES.tasks, task);
  return task;
}

/* ---------------- Focus sessions ---------------- */

export async function saveSessionRecord(record) {
  await put(STORES.sessions, record);
  return record;
}

export async function listSessions() {
  const sessions = await getAll(STORES.sessions);
  return sessions.sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0)); // newest first
}

export async function addSession({
  id = null,
  minutes,
  startedAt,
  note = '',
  taskId = null,
  taskTitle = '',
  blockId = null,
} = {}) {
  const raw = Number(minutes);
  if (!Number.isFinite(raw) || raw <= 0) {
    throw new Error('Session minutes must be positive');
  }
  const cleanTaskId = typeof taskId === 'string' && taskId.trim() ? taskId.trim() : null;
  const cleanBlockId = typeof blockId === 'string' && blockId.trim() ? blockId.trim() : null;
  const cleanTaskTitle = String(taskTitle || '').trim();
  const record = {
    id: typeof id === 'string' && id.trim() ? id.trim() : uid(),
    minutes: Math.max(1, Math.round(raw)),
    startedAt: startedAt || new Date().toISOString(),
    note: String(note || '').trim(),
    ...(cleanTaskId ? { taskId: cleanTaskId } : {}),
    ...(cleanTaskTitle ? { taskTitle: cleanTaskTitle } : {}),
    ...(cleanBlockId ? { blockId: cleanBlockId } : {}),
    createdAt: new Date().toISOString(),
  };
  await put(STORES.sessions, record);
  return record;
}

export async function deleteSession(id) {
  await del(STORES.sessions, id);
}

/* ---------------- Plan blocks ---------------- */

function normalizeBlockDate(date) {
  if (date == null || date === '') return todayLabel();
  const value = String(date).trim();
  if (!isValidDateLabel(value)) {
    throw new Error('Block date must be a valid YYYY-MM-DD date');
  }
  return value;
}

function normalizeBlockTime(time, label, { required = false } = {}) {
  if (time == null || time === '') {
    if (required) throw new Error(`Block ${label} is required`);
    return '';
  }
  if (typeof time !== 'string') {
    throw new Error(`Invalid block ${label}`);
  }
  const trimmed = time.trim();
  if (!trimmed) {
    if (required) throw new Error(`Block ${label} is required`);
    return '';
  }
  if (timeToMinutes(trimmed) == null) {
    throw new Error(`Invalid block ${label}: expected HH:MM`);
  }
  return trimmed;
}

function buildValidatedBlockRecord(input, { id, createdAt, now }) {
  const title = String(input?.title || '').trim();
  if (!title) throw new Error('Block title is required');
  const startInput = input?.startTime === undefined || input?.startTime === '' ? '09:00' : input.startTime;
  const startTime = normalizeBlockTime(startInput, 'startTime', { required: true });
  const endTime = normalizeBlockTime(input?.endTime, 'endTime');
  assertValidTaskTimeOrder(startTime, endTime);
  const description = String(input?.description || '').trim();
  const linkedTaskId = typeof input?.linkedTaskId === 'string' && input.linkedTaskId.trim()
    ? input.linkedTaskId.trim()
    : null;
  return {
    id,
    title,
    ...(description ? { description } : {}),
    date: normalizeBlockDate(input?.date),
    startTime,
    endTime,
    linkedTaskId,
    createdAt,
    updatedAt: now,
  };
}

export function makeBlock(input = {}) {
  const now = new Date().toISOString();
  return buildValidatedBlockRecord(input, { id: uid(), createdAt: now, now });
}

export async function listBlocks() {
  const blocks = await getAll(STORES.blocks);
  return blocks.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    return a.startTime < b.startTime ? -1 : a.startTime > b.startTime ? 1 : 0;
  });
}

export async function addBlock(input) {
  const block = makeBlock(input);
  await put(STORES.blocks, block);
  return block;
}

export async function saveBlock(block) {
  if (!block || typeof block !== 'object' || typeof block.id !== 'string' || !block.id.trim()) {
    throw new Error('Block id is required');
  }
  const now = new Date().toISOString();
  const record = buildValidatedBlockRecord(block, {
    id: block.id,
    createdAt: block.createdAt || now,
    now,
  });
  await put(STORES.blocks, record);
  return record;
}

export async function deleteBlock(id) {
  await del(STORES.blocks, id);
}
