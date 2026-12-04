/**
 * Plan screen — a day timeline of time blocks with day navigation, editing,
 * task linking, and Focus handoff. All records live in IndexedDB.
 */

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import { pageHead, card } from '../ui/components.js';
import { emptyState, loadingState, errorState, toast, openDialog, field, textInput, selectInput } from '../ui/kit.js';
import { listBlocks, listTasks, listSessions, addBlock, saveBlock, deleteBlock } from '../data/repositories.js';
import * as timer from '../features/focus/timer.js';
import {
  todayLabel, addDaysLabel, formatDateLong, formatDateShort, formatTime, formatDuration, isValidDateLabel, timeToMinutes,
} from '../core/utils.js';
import { openDailyPlanner } from '../features/schedule/planner.js';

function blockDurationMinutes(startTime, endTime) {
  const a = timeToMinutes(startTime);
  const b = timeToMinutes(endTime);
  if (a == null || b == null || b <= a) return null;
  return b - a;
}

export async function planView() {
  const root = h('div', { class: 'page' });
  let date = todayLabel();
  let tasks = [];
  let blocks = [];
  let sessions = [];

  async function render() {
    root.replaceChildren(loadingState('Loading your plan…'));

    try {
      [blocks, tasks, sessions] = await Promise.all([listBlocks(), listTasks(), listSessions()]);
    } catch (err) {
      console.error('plan load failed', err);
      root.replaceChildren(errorState('Your plan could not be read.', render));
      return;
    }

    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const dayBlocks = blocks.filter((b) => b.date === date);

    // Aggregate recorded focus time by blockId (and separately by taskId) without double-counting.
    const focusByBlock = new Map();
    const focusByTask = new Map();
    const seenSessionIds = new Set();
    let dayFocusedMin = 0;
    const dayBlockIds = new Set(dayBlocks.map((b) => b.id));
    const dayLinkedTaskIds = new Set(dayBlocks.map((b) => b.linkedTaskId).filter(Boolean));
    for (const s of sessions) {
      const min = Number(s.minutes) || 0;
      if (min <= 0) continue;
      if (s.blockId) focusByBlock.set(s.blockId, (focusByBlock.get(s.blockId) || 0) + min);
      if (s.taskId) focusByTask.set(s.taskId, (focusByTask.get(s.taskId) || 0) + min);
      if (
        (s.blockId && dayBlockIds.has(s.blockId)) ||
        (s.taskId && dayLinkedTaskIds.has(s.taskId))
      ) {
        if (!s.id || !seenSessionIds.has(s.id)) {
          if (s.id) seenSessionIds.add(s.id);
          dayFocusedMin += min;
        }
      }
    }

    root.replaceChildren();
    root.appendChild(
      pageHead({
        title: 'Plan',
        sub: dayBlocks.length
          ? `${dayBlocks.length} block${dayBlocks.length === 1 ? '' : 's'} planned${dayFocusedMin > 0 ? ` · ${formatDuration(dayFocusedMin)} focused` : ''}`
          : 'Nothing planned yet',
      })
    );

    const isToday = date === todayLabel();
    root.appendChild(
      h(
        'div',
        { class: 'plan-daybar' },
        h(
          'button',
          { class: 'icon-btn', 'aria-label': 'Previous day', onClick: () => { date = addDaysLabel(date, -1); renderRefocus('Previous day'); } },
          icon('chevronLeft')
        ),
        h(
          'div',
          { style: { textAlign: 'center' } },
          h('p', { class: 'plan-date' }, isToday ? 'Today' : formatDateLong(date)),
          // Full date subtitle only under "Today" — otherwise it repeated the
          // identical string that the line above already shows.
          h('p', { style: { fontSize: 'var(--text-xs)', color: 'var(--text-muted)' } }, isToday ? formatDateLong(date) : null)
        ),
        h(
          'button',
          { class: 'icon-btn', 'aria-label': 'Next day', onClick: () => { date = addDaysLabel(date, 1); renderRefocus('Next day'); } },
          icon('chevronRight')
        )
      )
    );

    if (!isToday) {
      root.appendChild(
        h(
          'div',
          { style: { textAlign: 'center', marginBottom: 'var(--space-4)' } },
          h('button', { class: 'btn btn-soft', 'aria-label': 'Back to today', onClick: () => { date = todayLabel(); renderRefocus('Back to today'); } }, 'Back to today')
        )
      );
    }

    if (!dayBlocks.length) {
      root.appendChild(
        emptyState({
          iconName: 'plan',
          title: 'No blocks for this day',
          hint: 'Time blocks give your day shape. Add one to schedule work and link tasks.',
          actionLabel: 'Add a block',
          onAction: () => openBlockDialog(),
        })
      );
    } else {
      const timeline = h('div', { class: 'timeline' });
      for (const block of dayBlocks) {
        const start = block.startTime ? formatTime(`2000-01-01T${block.startTime}:00`) : '';
        const span = blockDurationMinutes(block.startTime, block.endTime);
        const linkedTask = block.linkedTaskId ? taskById.get(block.linkedTaskId) || null : null;
        const isDone = linkedTask?.status === 'done';
        const blockFocus = focusByBlock.get(block.id) || 0;
        const taskFocus = linkedTask ? (focusByTask.get(linkedTask.id) || 0) : 0;

        const timeMeta = [];
        if (block.endTime) {
          timeMeta.push(`until ${formatTime(`2000-01-01T${block.endTime}:00`)}${span ? ` (${formatDuration(span)})` : ''}`);
        }
        if (blockFocus > 0) {
          timeMeta.push(`${formatDuration(blockFocus)} focused`);
        } else if (taskFocus > 0 && linkedTask) {
          timeMeta.push(`${formatDuration(taskFocus)} on linked task`);
        }

        const linkChips = [];
        if (linkedTask) {
          linkChips.push(
            h('span', { class: `chip ${isDone ? 'emerald' : 'accent'}` }, isDone ? `Done · ${linkedTask.title}` : `Task: ${linkedTask.title}`)
          );
          linkChips.push(
            h(
              'button',
              {
                type: 'button',
                class: 'text-link block-task-link',
                onClick: () => navigate('tasks'),
              },
              'View task'
            )
          );
        } else if (block.linkedTaskId) {
          linkChips.push(h('span', { class: 'chip' }, 'Linked task removed'));
        }

        timeline.appendChild(
          h(
            'div',
            { class: `timeline-block ${isDone ? 'done' : ''}`.trim() },
            h(
              'div',
              { class: 'block-card' },
              h('span', { class: 'block-time' }, start || '—'),
              h(
                'div',
                { style: { flex: 1, minWidth: 0 } },
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'block-title as-button',
                    onClick: () => openBlockDialog(block),
                  },
                  block.title
                ),
                block.description ? h('p', { class: 'block-desc' }, block.description) : null,
                timeMeta.length ? h('p', { class: 'block-sub' }, timeMeta.join(' · ')) : null,
                linkChips.length ? h('div', { class: 'block-meta' }, linkChips) : null
              ),
              h(
                'div',
                { class: 'block-actions' },
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn-soft block-focus-btn',
                    'aria-label': `Start focus for “${block.title}”`,
                    onClick: () => {
                      const ok = timer.setTaskContext({
                        taskId: linkedTask?.id || null,
                        taskTitle: linkedTask?.title || block.title,
                        blockId: block.id,
                        durationMin: span || undefined,
                      });
                      if (!ok) {
                        toast('Finish or reset your active Focus session before starting this block.', { type: 'info' });
                        return;
                      }
                      navigate('focus');
                    },
                  },
                  icon('play'),
                  'Focus'
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'icon-btn bare',
                    'aria-label': `Edit “${block.title}”`,
                    onClick: () => openBlockDialog(block),
                  },
                  icon('edit')
                ),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'icon-btn bare',
                    'aria-label': `Remove “${block.title}”`,
                    onClick: async () => {
                      if (!confirm(`Remove “${block.title}” from your plan?`)) return;
                      try {
                        await deleteBlock(block.id);
                        toast('Block removed', { type: 'success' });
                        await render();
                        focusHeading(); // the remove button was just replaced
                      } catch (err) {
                        console.error(err);
                        toast('Could not remove the block', { type: 'error' });
                      }
                    },
                  },
                  icon('trash')
                )
              )
            )
          )
        );
      }
      root.appendChild(card({ body: timeline }));
    }

    root.appendChild(
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexWrap: 'wrap',
            gap: 'var(--space-2)',
            justifyContent: 'center',
            marginTop: 'var(--space-4)',
          },
        },
        h(
          'button',
          {
            class: 'btn btn-secondary',
            type: 'button',
            'aria-label': 'Open daily planner',
            onClick: () =>
              openDailyPlanner({
                date,
                onSaved: async () => {
                  await render();
                  focusHeading();
                },
              }),
          },
          icon('spark'),
          'Daily planner'
        ),
        h('button', { class: 'btn btn-primary', type: 'button', onClick: () => openBlockDialog() }, icon('plus'), 'Add block')
      )
    );
  }

  /* After a dialog closes and the page re-renders, the opener element is gone
     and focus silently falls to <body>. Move it to the page heading instead. */
  function focusHeading() {
    const heading = root.querySelector('h1');
    if (!heading) return;
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
  }

  /* Re-render and return focus to a fixed-label control: the render replaces
     the node that had focus, which would otherwise drop keyboard focus to
     <body> on every day-step. */
  async function renderRefocus(label) {
    await render();
    const btn = root.querySelector(`[aria-label="${label}"]`);
    if (btn) btn.focus();
  }

  function openBlockDialog(block = null) {
    const isEdit = Boolean(block);
    const title = textInput({ value: block?.title || '', placeholder: 'What is this block for?', required: true, maxlength: '160' });
    const description = h('textarea', { class: 'textarea', placeholder: 'Optional notes for this block', maxlength: '500' });
    description.value = block?.description || '';
    const blockDate = h('input', { class: 'input', type: 'date', value: block?.date || date });
    const start = h('input', { class: 'input', type: 'time', value: block?.startTime || '09:00', required: true });
    const end = h('input', { class: 'input', type: 'time', value: block?.endTime || '' });

    const sortedTasks = [...tasks].sort((a, b) => {
      if (a.id === block?.linkedTaskId) return -1;
      if (b.id === block?.linkedTaskId) return 1;
      if ((a.status === 'done') !== (b.status === 'done')) return a.status === 'done' ? 1 : -1;
      if ((a.date === blockDate.value) !== (b.date === blockDate.value)) return a.date === blockDate.value ? -1 : 1;
      return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    });

    const taskOptions = [
      { value: '', label: 'No linked task', selected: !block?.linkedTaskId },
      ...sortedTasks.map((t) => ({
        value: t.id,
        label: `${t.title}${t.status === 'done' ? ' (done)' : t.date ? ` · ${formatDateShort(t.date)}` : ''}`,
        selected: block?.linkedTaskId === t.id,
      })),
    ];
    const linkedSelect = selectInput(taskOptions);
    const linkHint = h('p', { class: 'hint', style: { fontSize: 'var(--text-xs)', color: 'var(--text-muted)' } }, '');
    let lastAutoTitle = '';

    function syncLinkHint() {
      const selected = tasks.find((t) => t.id === linkedSelect.value) || null;
      if (!selected) {
        linkHint.textContent = tasks.length
          ? 'Optionally associate an existing task with this block.'
          : 'No tasks available to link yet — create one in My Tasks.';
        return;
      }
      linkHint.textContent = `${selected.priority} priority · ${selected.status === 'done' ? 'Completed' : 'Open'}${selected.date ? ` · ${formatDateShort(selected.date)}` : ''}`;
      if (!isEdit && (!title.value.trim() || title.value.trim() === lastAutoTitle)) {
        title.value = selected.title;
        lastAutoTitle = selected.title;
        if (selected.startTime && start.value === '09:00') start.value = selected.startTime;
        if (selected.endTime && !end.value) end.value = selected.endTime;
      }
    }
    linkedSelect.addEventListener('change', syncLinkHint);
    syncLinkHint();

    const content = h(
      'div',
      {},
      field('Title', title),
      field('Date', blockDate),
      h(
        'div',
        { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' } },
        field('Start', start),
        field('End (optional)', end)
      ),
      field('Linked task (optional)', linkedSelect),
      linkHint,
      field('Notes (optional)', description)
    );

    const saveBtn = h(
      'button',
      {
        type: 'button',
        class: 'btn btn-primary',
        onClick: async () => {
          const trimmed = title.value.trim();
          if (!trimmed) {
            title.focus();
            toast('A title is required', { type: 'error' });
            return;
          }
          if (!isValidDateLabel(blockDate.value)) {
            blockDate.focus();
            toast('Choose a valid calendar date', { type: 'error' });
            return;
          }
          const startMin = timeToMinutes(start.value);
          if (startMin == null) {
            start.focus();
            toast('Start time must be a valid clock time', { type: 'error' });
            return;
          }
          if (end.value) {
            const endMin = timeToMinutes(end.value);
            if (endMin == null || endMin <= startMin) {
              end.focus();
              toast('End time must be after start time', { type: 'error' });
              return;
            }
          }

          saveBtn.disabled = true;
          try {
            const payload = {
              title: trimmed,
              description: description.value.trim(),
              date: blockDate.value,
              startTime: start.value,
              endTime: end.value,
              linkedTaskId: linkedSelect.value || null,
            };
            if (isEdit) {
              await saveBlock({ ...block, ...payload });
              const moved = payload.date !== date;
              if (moved) date = payload.date;
              toast(moved ? `Block moved to ${formatDateShort(payload.date)}` : 'Block updated', { type: 'success' });
            } else {
              await addBlock(payload);
              date = payload.date;
              toast('Block added', { type: 'success' });
            }
            dialog.close();
            await render();
            focusHeading();
          } catch (err) {
            console.error(err);
            toast(err?.message || 'Could not save the block', { type: 'error' });
            saveBtn.disabled = false;
          }
        },
      },
      isEdit ? 'Save changes' : 'Add block'
    );

    const dialog = openDialog({
      title: isEdit ? 'Edit time block' : 'New time block',
      content,
      actions: h(
        'div',
        { class: 'dialog-actions' },
        h('button', { type: 'button', class: 'btn btn-secondary', onClick: () => dialog.close() }, 'Cancel'),
        saveBtn
      ),
    });
  }

  await render();
  return { element: root, dispose: () => {} };
}
