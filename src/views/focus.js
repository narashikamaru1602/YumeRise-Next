/**
 * Focus screen — cohesive focus workspace card (task/block selector, countdown
 * timer, presets, and end-early bar) paired with weekly chart and clean session log.
 */

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { navigate } from '../core/router.js';
import { pageHead, card, focusPanel, sessionRow } from '../ui/components.js';
import { emptyState, loadingState, errorState, toast, field, selectInput } from '../ui/kit.js';
import { barChart } from '../ui/charts.js';
import { listSessions, listTasks, listBlocks, deleteSession } from '../data/repositories.js';
import * as timer from '../features/focus/timer.js';
import { todayLabel, formatDuration, formatDateShort, formatTime, summarizeWeekSessions, summarizeTaskFocus } from '../core/utils.js';

export async function focusView() {
  const root = h('div', { class: 'page' });
  let disposeTimer = null;
  let disposed = false;

  async function render() {
    root.replaceChildren(loadingState('Loading focus data…'));

    let sessions;
    let tasks;
    let blocks;
    let weekMinutes;
    let todayMinutes;
    let weekData;
    try {
      [sessions, tasks, blocks] = await Promise.all([listSessions(), listTasks(), listBlocks()]);
      ({ weekMinutes, todayMinutes, weekData } = summarizeWeekSessions(sessions, todayLabel()));
    } catch (err) {
      console.error('sessions load failed', err);
      root.replaceChildren(errorState('Focus sessions could not be read.', render));
      return;
    }

    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const blockById = new Map(blocks.map((b) => [b.id, b]));
    const taskFocusMap = summarizeTaskFocus(sessions);

    const preSnap = timer.snapshot();
    if (preSnap.taskId) {
      const matched = taskById.get(preSnap.taskId);
      if (matched) timer.syncTaskMetadata(matched);
      else timer.clearDeletedTask(preSnap.taskId);
    }

    root.replaceChildren();

    root.appendChild(
      pageHead({
        title: 'Focus',
        sub: `${formatDuration(todayMinutes)} today · ${formatDuration(weekMinutes)} this week`,
      })
    );

    const grid = h('div', { class: 'focus-view-grid' });

    const snap = timer.snapshot();
    const inProgress = snap.inProgress;
    const isPreset = timer.PRESETS.includes(snap.durationMin);
    const selectedTask = snap.taskId ? taskById.get(snap.taskId) || null : null;
    const selectedBlock = snap.blockId ? blockById.get(snap.blockId) || null : null;
    const selectedTaskStats = selectedTask ? taskFocusMap.get(selectedTask.id) || null : null;

    const today = todayLabel();
    const selectableTasks = tasks
      .filter((t) => t.status !== 'done' || t.id === snap.taskId)
      .sort((a, b) => {
        if (a.id === snap.taskId) return -1;
        if (b.id === snap.taskId) return 1;
        if ((a.date === today) !== (b.date === today)) return a.date === today ? -1 : 1;
        return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      });

    const taskSelect = selectInput(
      [
        { value: '', label: 'No task linked (Quick Focus)', selected: !snap.taskId },
        ...selectableTasks.map((t) => ({
          value: t.id,
          label: `${t.title}${t.date ? ` · ${formatDateShort(t.date)}` : ''}${t.status === 'done' ? ' (done)' : ''}`,
          selected: snap.taskId === t.id,
        })),
      ],
      {
        'aria-label': 'Task for this Focus session',
        ...(inProgress || snap.persisting || snap.pendingSession ? { disabled: true } : {}),
        onChange: (event) => {
          const nextId = event.target.value || null;
          const nextTask = nextId ? taskById.get(nextId) || null : null;
          const ok = timer.setTaskContext({
            taskId: nextTask ? nextTask.id : null,
            taskTitle: nextTask ? nextTask.title : '',
            blockId: null,
          });
          if (!ok) {
            toast('Finish or reset the session before switching tasks.', { type: 'info' });
          }
          render();
        },
      }
    );

    const contextLines = [];
    if (selectedBlock) {
      const start = selectedBlock.startTime ? formatTime(`2000-01-01T${selectedBlock.startTime}:00`) : '';
      const end = selectedBlock.endTime ? formatTime(`2000-01-01T${selectedBlock.endTime}:00`) : '';
      contextLines.push(`Plan block: ${selectedBlock.title}${start ? ` (${start}${end ? `–${end}` : ''})` : ''}`);
    }
    if (selectedTask) {
      const statsText = selectedTaskStats
        ? `${formatDuration(selectedTaskStats.minutes)} focused across ${selectedTaskStats.count} session${selectedTaskStats.count === 1 ? '' : 's'}`
        : 'No focus logged on this task yet';
      contextLines.push(`${selectedTask.priority} priority · ${statsText}`);
    } else if (!snap.taskTitle) {
      contextLines.push(
        selectableTasks.length
          ? 'Pick a task above to track time against it, or start Quick Focus anytime.'
          : 'No open tasks available — start Quick Focus or add tasks in Tasks.'
      );
    }

    const applyDuration = (value) => {
      if (!timer.setDuration(value)) {
        toast('Finish or reset the session before changing its length.', { type: 'info' });
      }
      render();
    };

    const customInput = h('input', {
      class: 'preset-custom',
      type: 'number',
      min: String(timer.MIN_DURATION_MIN),
      max: String(timer.MAX_DURATION_MIN),
      step: '1',
      inputMode: 'numeric',
      placeholder: 'Custom',
      'aria-label': `Custom session length in minutes (${timer.MIN_DURATION_MIN} to ${timer.MAX_DURATION_MIN})`,
      ...(isPreset ? {} : { value: String(snap.durationMin) }),
      ...(inProgress ? { disabled: true, title: 'Finish or reset the session to change its length' } : {}),
      onChange: (event) => {
        const raw = String(event.target.value).trim();
        if (raw === '') { render(); return; }
        const minutes = Number(raw);
        if (!Number.isInteger(minutes) || minutes < timer.MIN_DURATION_MIN || minutes > timer.MAX_DURATION_MIN) {
          toast(`Choose a session length between ${timer.MIN_DURATION_MIN} and ${timer.MAX_DURATION_MIN} minutes.`, { type: 'error' });
          render();
          return;
        }
        applyDuration(minutes);
      },
    });

    const leftWorkspace = h(
      'div',
      { class: 'focus-workspace' },
      field('Focusing on', taskSelect, { hint: contextLines.join(' · ') }),
      (snap.taskId || snap.blockId) && !inProgress && !snap.persisting && !snap.pendingSession
        ? h(
            'div',
            { class: 'focus-context-actions' },
            selectedTask
              ? h('button', { type: 'button', class: 'text-link', onClick: () => navigate('tasks') }, 'View in Tasks')
              : h('span', {}),
            h(
              'button',
              {
                type: 'button',
                class: 'text-link',
                onClick: () => {
                  timer.clearTaskContext();
                  render();
                },
              },
              'Clear task link'
            )
          )
        : null,
      focusPanel(timer.snapshot(), {
        onStart: () => timer.start(),
        onPause: () => timer.pause(),
        onReset: () => { timer.reset(); render(); },
        onRetrySave: async () => {
          try {
            const saved = await timer.retrySave();
            if (saved) toast('Session saved', { type: 'success' });
          } catch (err) {
            console.error(err);
            toast('Could not save the completed session.', { type: 'error' });
          }
          if (!disposed) render();
        },
      }),
      h(
        'div',
        { class: 'preset-row', role: 'group', 'aria-label': 'Session length' },
        ...timer.PRESETS.map((min) =>
          h(
            'button',
            {
              type: 'button',
              class: 'preset',
              'aria-pressed': String(snap.durationMin === min),
              ...(inProgress ? { disabled: true, title: 'Finish or reset the session to change its length' } : {}),
              onClick: () => applyDuration(min),
            },
            `${min} min`
          )
        ),
        customInput
      ),
      inProgress
        ? h('p', { class: 'preset-note' }, 'Finish or reset the session to change its length.')
        : null,
      h(
        'div',
        { class: 'focus-early-bar' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-secondary btn-sm',
            onClick: async () => {
              try {
                const minutes = await timer.endEarly();
                toast(minutes ? `Recorded ${formatDuration(minutes)}` : 'Session too short to record', {
                  type: minutes ? 'success' : 'info',
                });
              } catch (err) {
                console.error(err);
                toast('Could not save the session', { type: 'error' });
              }
              render();
            },
          },
          'End session early'
        ),
        h(
          'p',
          { class: 'focus-early-hint' },
          'Sessions save on this device when finished. Ending early logs the whole minutes already focused.'
        )
      )
    );

    grid.appendChild(leftWorkspace);

    /* ---- Log column ---- */
    const right = h('div', {});

    right.appendChild(
      card({
        title: 'This week',
        actions: [h('span', { class: 'chart-meta' }, formatDuration(weekMinutes))],
        body: barChart(weekData, {
          ariaLabel: `Focus minutes by day. Total ${Math.round(weekMinutes)} minutes this week.`,
          valueFormatter: (v) => `${v}m`,
        }),
      })
    );

    const logList = h('ul', { class: 'row-list', role: 'list' });
    if (!sessions.length) {
      logList.appendChild(
        h('li', {}, emptyState({
          iconName: 'focus',
          title: 'No sessions yet',
          hint: 'Finish a focus session and it will be recorded here.',
        }))
      );
    } else {
      for (const session of sessions.slice(0, 12)) {
        const deleteBtn = h(
          'button',
          {
            type: 'button',
            class: 'icon-btn bare',
            'aria-label': `Delete ${formatDuration(session.minutes)} session`,
            onClick: async () => {
              try {
                await deleteSession(session.id);
                toast('Session removed', { type: 'success' });
                render();
              } catch (err) {
                console.error(err);
                toast('Could not remove the session', { type: 'error' });
              }
            },
          },
          icon('trash')
        );
        logList.appendChild(
          h('li', {}, sessionRow(session, { taskById, blockById, actions: deleteBtn }))
        );
      }
    }

    right.appendChild(card({ title: 'Recent sessions', body: logList }));
    grid.appendChild(right);
    root.appendChild(grid);

    if (disposed) return;
    if (disposeTimer) disposeTimer();
    let seenRecorded = timer.snapshot().recordedSeq;
    let seenSaveError = timer.snapshot().saveError;
    disposeTimer = timer.subscribe((state) => {
      if (disposed) return;
      const ring = root.querySelector('.focus-timer');
      if (!ring) return;
      ring.style.setProperty('--pct', String(Math.round(state.progress)));
      const value = ring.querySelector('.value');
      if (value) value.textContent = state.display;
      const label = ring.querySelector('.label');
      if (label) label.textContent = state.finished ? 'Done' : state.running ? 'Focusing' : 'Ready';

      if (state.finished && state.saveError && state.saveError !== seenSaveError) {
        seenSaveError = state.saveError;
        toast(state.saveError, { type: 'error' });
      } else if (!state.saveError) {
        seenSaveError = null;
      }

      const primary = root.querySelector('.focus-actions .btn-primary, .focus-actions .btn-secondary');
      if (!primary) return;
      const retryBtn = root.querySelector('.focus-actions .btn-retry-save');
      const taskChipText = root.querySelector('.focus-task-chip')?.textContent?.trim() || '';
      const text = primary.textContent.trim();
      const showsPause = text === 'Pause';
      const showsComplete = text === 'Session complete';
      const wantRetry = Boolean(state.finished && state.saveError);
      const shapeChanged =
        (state.running && !showsPause) ||
        (!state.running && showsPause) ||
        (state.finished && !showsComplete) ||
        (!state.finished && showsComplete) ||
        (wantRetry !== Boolean(retryBtn)) ||
        (retryBtn && Boolean(retryBtn.disabled) !== Boolean(state.persisting)) ||
        (taskChipText !== (state.taskTitle || ''));
      const dataChanged = state.recordedSeq !== seenRecorded;
      if (dataChanged) seenRecorded = state.recordedSeq;
      if (shapeChanged || dataChanged) render();
    });
  }

  await render();

  return {
    element: root,
    dispose: () => {
      disposed = true;
      if (disposeTimer) disposeTimer();
    },
  };
}
