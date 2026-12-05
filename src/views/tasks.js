/**
 * Tasks screen — filters, structured list with inline checklists and Focus
 * triggers, accessible create/edit modal with inline validation, and safe delete.
 */

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import { taskItem, pageHead, card } from '../ui/components.js';
import {
  emptyState, loadingState, errorState, toast, openDialog, confirmDialog,
  field, setFieldError, textInput, selectInput,
} from '../ui/kit.js';
import {
  listTasks, listSessions, addTask, saveTask, toggleTask, deleteTask, toggleChecklistItem, PRIORITIES,
} from '../data/repositories.js';
import * as timer from '../features/focus/timer.js';
import { todayLabel, uid, timeToMinutes, formatDuration, formatDateShort, localDayOf, summarizeTaskFocus } from '../core/utils.js';

const FILTERS = [
  { key: 'today', label: 'Today' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'all', label: 'All' },
  { key: 'done', label: 'Done' },
];

export async function tasksView() {
  const root = h('div', { class: 'page' });
  let filter = 'today';
  let tasks = [];
  let focusStatsByTask = new Map();

  function filtered() {
    const today = todayLabel();
    switch (filter) {
      case 'today': return tasks.filter((t) => t.date === today);
      case 'upcoming': return tasks.filter((t) => t.date > today && t.status !== 'done');
      case 'done': return tasks.filter((t) => t.status === 'done');
      default: return tasks;
    }
  }

  async function render() {
    root.replaceChildren(loadingState('Loading tasks…'));
    let sessions = [];
    try {
      [tasks, sessions] = await Promise.all([listTasks(), listSessions()]);
      focusStatsByTask = summarizeTaskFocus(sessions);
    } catch (err) {
      console.error('tasks load failed', err);
      root.replaceChildren(errorState('Tasks could not be read from local storage.', render));
      return;
    }

    root.replaceChildren();

    root.appendChild(
      pageHead({
        title: 'Tasks',
        sub: `${tasks.filter((t) => t.status !== 'done').length} open · ${tasks.filter((t) => t.status === 'done').length} done`,
        actions: [
          h('button', { type: 'button', class: 'btn btn-primary', 'data-btn-id': 'add-task', onClick: () => openTaskDialog() }, icon('plus'), 'New task'),
        ],
      })
    );

    const bar = h('div', { class: 'filter-bar', role: 'group', 'aria-label': 'Filter tasks' });
    for (const f of FILTERS) {
      bar.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'filter-chip',
            'aria-pressed': String(filter === f.key),
            onClick: () => {
              filter = f.key;
              render();
            },
          },
          f.label
        )
      );
    }
    root.appendChild(bar);

    const list = filtered();
    const body = h('div', {});

    if (!list.length) {
      body.appendChild(
        emptyState({
          iconName: 'tasks',
          title: filter === 'done' ? 'Nothing completed yet' : 'No tasks here',
          hint:
            filter === 'today'
              ? 'Add your first task for today. Small and specific works best.'
              : 'Tasks you add will appear here.',
          actionLabel: filter === 'done' ? null : 'Add a task',
          actionBtnId: 'add-task',
          onAction: () => openTaskDialog(),
        })
      );
    } else {
      const ul = h('ul', { class: 'task-list', role: 'list' });
      for (const task of list) {
        const sMin = task.startTime ? timeToMinutes(task.startTime) : null;
        const eMin = task.endTime ? timeToMinutes(task.endTime) : null;
        const spanMin = sMin != null && eMin != null && eMin > sMin ? eMin - sMin : undefined;

        ul.appendChild(
          taskItem(task, {
            focusStats: focusStatsByTask.get(task.id) || null,
            onToggle: async (done) => {
              try {
                await toggleTask(task.id, done);
                toast(done ? 'Task completed' : 'Task reopened', { type: 'success' });
                render();
              } catch (err) {
                console.error(err);
                toast('Could not update the task', { type: 'error' });
              }
            },
            onToggleChecklist: async (item, itemDone) => {
              try {
                await toggleChecklistItem(task.id, item.id, itemDone);
                render();
              } catch (err) {
                console.error(err);
                toast('Could not update checklist item', { type: 'error' });
              }
            },
            onFocus: () => {
              const ok = timer.setTaskContext({
                taskId: task.id,
                taskTitle: task.title,
                blockId: null,
                durationMin: spanMin,
              });
              if (!ok) {
                toast('Finish or reset your active Focus session before switching tasks.', { type: 'info' });
                return;
              }
              navigate('focus');
            },
            onOpen: () => openTaskDialog(task),
          })
        );
      }
      body.appendChild(card({ body: ul }));
    }

    root.appendChild(body);
  }

  function focusHeading() {
    const heading = root.querySelector('h1');
    if (!heading) return;
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  /* ---------------- Create / edit dialog ---------------- */

  function openTaskDialog(task = null) {
    const isEdit = Boolean(task);
    const title = textInput({ value: task?.title || '', placeholder: 'What needs your attention?', required: true, maxlength: '200' });
    const date = h('input', { class: 'input', type: 'date', value: task?.date || todayLabel() });
    const start = h('input', { class: 'input', type: 'time', value: task?.startTime || '' });
    const end = h('input', { class: 'input', type: 'time', value: task?.endTime || '' });
    const priority = selectInput(
      PRIORITIES.map((p) => ({ value: p, label: p, selected: (task?.priority || 'Medium') === p }))
    );
    const description = h('textarea', { class: 'textarea', placeholder: 'Optional context', maxlength: '1000' });
    description.value = task?.description || '';

    title.addEventListener('input', () => {
      if (title.value.trim()) setFieldError(title, '');
    });
    const clearTimeError = () => setFieldError(end, '');
    start.addEventListener('change', clearTimeError);
    end.addEventListener('change', clearTimeError);

    const checklistRows = h('div', { class: 'checklist-rows' });
    const checklistEmpty = h(
      'p',
      { class: 'checklist-empty' },
      'No checklist items yet. Add steps to break this task down.'
    );
    const checklistCount = h('span', { class: 'checklist-summary' }, '');

    function syncChecklistMeta() {
      const rows = [...checklistRows.querySelectorAll('.checklist-row')];
      checklistEmpty.hidden = rows.length > 0;
      const doneCount = rows.filter((r) => r._done).length;
      checklistCount.textContent = rows.length ? `${doneCount}/${rows.length} done` : '';
    }

    function addChecklistRow(item = { id: null, text: '', done: false }, { focus = false } = {}) {
      const isDone = item?.done === true;
      const checkBtn = h('input', {
        type: 'checkbox',
        class: 'checklist-check',
        checked: isDone,
        'aria-label': `Mark checklist item “${item?.text || 'new item'}” complete`,
      });
      const input = textInput({
        value: item?.text || '',
        placeholder: 'Checklist step (press Enter for next)',
        maxlength: '160',
        'aria-label': 'Checklist item text',
      });
      input.value = item?.text || '';

      const row = h(
        'div',
        { class: `checklist-row ${isDone ? 'is-done' : ''}`.trim() },
        checkBtn,
        input,
        h(
          'button',
          {
            type: 'button',
            class: 'icon-btn bare',
            'aria-label': 'Remove checklist item',
            onClick: () => {
              row.remove();
              syncChecklistMeta();
            },
          },
          icon('trash')
        )
      );
      row._input = input;
      row._item = item;
      row._done = isDone;

      checkBtn.addEventListener('change', () => {
        row._done = checkBtn.checked;
        row.classList.toggle('is-done', row._done);
        checkBtn.setAttribute(
          'aria-label',
          `Mark checklist item “${input.value.trim() || 'item'}” ${row._done ? 'incomplete' : 'complete'}`
        );
        syncChecklistMeta();
      });

      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          addChecklistRow({ id: null, text: '', done: false }, { focus: true });
        }
      });

      checklistRows.appendChild(row);
      syncChecklistMeta();
      if (focus) input.focus();
    }
    for (const item of task?.checklist || []) addChecklistRow(item);
    syncChecklistMeta();

    const taskFocusStats = isEdit ? focusStatsByTask.get(task.id) || null : null;
    const focusLastDay = taskFocusStats?.lastStartedAt ? localDayOf(taskFocusStats.lastStartedAt) : null;

    const content = h(
      'div',
      {},
      isEdit
        ? h(
            'div',
            { class: 'task-focus-bar' },
            h(
              'span',
              { class: 'hint' },
              taskFocusStats
                ? `${formatDuration(taskFocusStats.minutes)} focused · ${taskFocusStats.count} session${taskFocusStats.count === 1 ? '' : 's'}${focusLastDay ? ` · last ${formatDateShort(focusLastDay)}` : ''}`
                : 'No Focus sessions recorded on this task yet'
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-soft btn-sm',
                'data-btn-id': 'quick-focus',
                onClick: () => {
                  const sMin = start.value ? timeToMinutes(start.value) : null;
                  const eMin = end.value ? timeToMinutes(end.value) : null;
                  const spanMin = sMin != null && eMin != null ? eMin - sMin : null;
                  const ok = timer.setTaskContext({
                    taskId: task.id,
                    taskTitle: title.value.trim() || task.title,
                    blockId: null,
                    durationMin: spanMin && spanMin > 0 ? spanMin : undefined,
                  });
                  if (!ok) {
                    toast('Finish or reset your active Focus session before switching tasks.', { type: 'info' });
                    return;
                  }
                  dialog.close();
                  navigate('focus');
                },
              },
              icon('play'),
              'Focus'
            )
          )
        : null,
      field('Title', title),
      h('div', { class: 'form-grid-2' }, field('Date', date), field('Priority', priority)),
      h(
        'div',
        { class: 'form-grid-2' },
        field('Start time (optional)', start, { hint: 'Leave blank for any time' }),
        field('End time (optional)', end)
      ),
      field('Description', description),
      h(
        'div',
        { class: 'checklist-head' },
        h(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: 'var(--space-2)' } },
          h('span', { class: 'switch-title', style: { fontSize: 'var(--text-sm)' } }, 'Checklist'),
          checklistCount
        ),
        h(
          'button',
          { type: 'button', class: 'btn btn-soft btn-sm', onClick: () => addChecklistRow({ id: null, text: '', done: false }, { focus: true }) },
          icon('plus'),
          'Add item'
        )
      ),
      checklistEmpty,
      checklistRows
    );

    const cancel = h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => dialog.close() }, 'Cancel');
    const delBtn = isEdit
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn btn-danger',
            onClick: async () => {
              if (delBtn.disabled) return;
              const ok = await confirmDialog({
                title: 'Delete task?',
                message: `Delete “${task.title}”? Linked plan blocks will be unlinked, and any recorded Focus sessions will be preserved.`,
                confirmLabel: 'Delete task',
                tone: 'danger',
              });
              if (!ok) return;
              delBtn.disabled = true;
              save.disabled = true;
              try {
                await deleteTask(task.id);
                timer.clearDeletedTask(task.id);
                toast('Task deleted (Focus history kept)', { type: 'success' });
                dialog.close();
                await render();
                focusHeading();
              } catch (err) {
                console.error(err);
                toast('Could not delete the task', { type: 'error' });
                delBtn.disabled = false;
                save.disabled = false;
              }
            },
          },
          icon('trash'),
          'Delete'
        )
      : null;
    const save = h(
      'button',
      { type: 'button', class: 'btn btn-primary', 'data-btn-id': isEdit ? 'save' : 'add-task', onClick: onSubmit },
      isEdit ? 'Save changes' : 'Add task'
    );

    const dialog = openDialog({
      title: isEdit ? 'Edit task' : 'New task',
      content,
      actions: h('div', { class: 'dialog-actions' }, delBtn, cancel, save),
    });

    async function onSubmit() {
      const trimmed = title.value.trim();
      if (!trimmed) {
        setFieldError(title, 'Enter a title for this task.');
        title.focus();
        return;
      }
      if (start.value && end.value) {
        const startMin = timeToMinutes(start.value);
        const endMin = timeToMinutes(end.value);
        if (startMin == null || endMin == null || endMin <= startMin) {
          setFieldError(end, 'End time must be after start time.');
          end.focus();
          return;
        }
      }
      const items = [...checklistRows.querySelectorAll('.checklist-row')]
        .map((row) => {
          const original = row._item;
          return {
            id: original?.id ?? uid(),
            text: row.querySelector('.input').value.trim(),
            done: Boolean(row._done),
          };
        })
        .filter((item) => item.text);

      save.disabled = true;
      if (delBtn) delBtn.disabled = true;
      try {
        const payload = {
          title: trimmed,
          date: date.value || todayLabel(),
          startTime: start.value,
          endTime: end.value,
          priority: priority.value,
          description: description.value,
          checklist: items,
        };
        if (isEdit) {
          const saved = await saveTask({ ...task, ...payload });
          timer.syncTaskMetadata(saved);
          toast('Task saved', { type: 'success' });
        } else {
          await addTask(payload);
          toast('Task added', { type: 'success' });
        }
        dialog.close();
        await render();
        focusHeading();
      } catch (err) {
        console.error(err);
        toast(err?.message || 'Could not save the task', { type: 'error' });
        save.disabled = false;
        if (delBtn) delBtn.disabled = false;
      }
    }
  }

  await render();
  return { element: root, dispose: () => {} };
}
