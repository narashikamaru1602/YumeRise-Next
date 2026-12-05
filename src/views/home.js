/**
 * Home dashboard — calm workspace header, 3-metric KPI strip, today's tasks
 * with quick Focus launch, live focus panel, and weekly chart.
 */

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { navigate, refresh } from '../core/router.js';
import { greeting, statCard, taskItem, card, focusPanel } from '../ui/components.js';
import { emptyState, loadingState, errorState, toast } from '../ui/kit.js';
import { barChart } from '../ui/charts.js';
import { listTasks, toggleTask, toggleChecklistItem, listSessions } from '../data/repositories.js';
import * as timer from '../features/focus/timer.js';
import { todayLabel, formatDateLong, formatDuration, summarizeWeekSessions, summarizeTaskFocus, timeToMinutes } from '../core/utils.js';

export async function homeView() {
  const root = h('div', { class: 'page' });
  root.appendChild(loadingState('Loading your day…'));

  let disposeTimer = null;
  let disposed = false;

  async function render() {
    try {
      const [tasks, sessions] = await Promise.all([listTasks(), listSessions()]);
      const taskById = new Map(tasks.map((t) => [t.id, t]));
      const snapPre = timer.snapshot();
      if (snapPre.taskId) {
        const linked = taskById.get(snapPre.taskId);
        if (linked) timer.syncTaskMetadata(linked);
        else timer.clearDeletedTask(snapPre.taskId);
      }

      const today = todayLabel();
      const todayTasks = tasks.filter((t) => t.date === today);
      const doneToday = todayTasks.filter((t) => t.status === 'done').length;
      const openToday = todayTasks.length - doneToday;
      const taskFocusMap = summarizeTaskFocus(sessions);

      const {
        todayMinutes,
        weekMinutes,
        weekSessionsCount,
        weekData,
      } = summarizeWeekSessions(sessions, today);

      const completion = todayTasks.length ? (doneToday / todayTasks.length) * 100 : 0;
      const summary = todayTasks.length
        ? `${openToday} open task${openToday === 1 ? '' : 's'} today · ${formatDuration(todayMinutes)} focused`
        : 'Clear priorities, steady focus.';

      root.replaceChildren();

      root.appendChild(
        greeting({
          dateLabel: formatDateLong(today),
          summary,
          actions: [
            h('button', { type: 'button', class: 'btn btn-secondary', 'data-btn-id': 'plan-day', onClick: () => navigate('plan') }, icon('plan'), 'Plan day'),
            h('button', { type: 'button', class: 'btn btn-primary', onClick: () => navigate('tasks') }, icon('tasks'), 'Open tasks'),
          ],
        })
      );

      root.appendChild(
        h(
          'div',
          { class: 'stat-row', 'aria-label': 'Today overview' },
          statCard({
            label: 'Tasks done today',
            value: String(doneToday),
            small: `/ ${todayTasks.length}`,
            meta: todayTasks.length ? `${Math.round(completion)}% complete` : 'No tasks scheduled today',
            progress: completion,
            tone: 'emerald',
          }),
          statCard({
            label: 'Focus today',
            value: formatDuration(todayMinutes),
            meta: todayMinutes ? 'logged on this device' : 'No focus logged yet',
          }),
          statCard({
            label: 'This week',
            value: formatDuration(weekMinutes),
            meta: `${weekSessionsCount} session${weekSessionsCount === 1 ? '' : 's'} this week`,
          })
        )
      );

      const contentGrid = h('div', { class: 'content-grid' });

      /* ---- Left column: today's tasks ---- */
      const left = h('div', {});
      const todayList = h('ul', { class: 'task-list', role: 'list' });
      if (!todayTasks.length) {
        todayList.appendChild(
          h('li', {}, emptyState({
            iconName: 'tasks',
            title: 'No tasks for today',
            hint: 'Add a task for today or schedule a block in Daily Plan.',
            actionLabel: 'Go to Tasks',
            onAction: () => navigate('tasks'),
          }))
        );
      } else {
        for (const task of todayTasks.slice(0, 6)) {
          const sMin = task.startTime ? timeToMinutes(task.startTime) : null;
          const eMin = task.endTime ? timeToMinutes(task.endTime) : null;
          const spanMin = sMin != null && eMin != null && eMin > sMin ? eMin - sMin : undefined;

          todayList.appendChild(
            taskItem(task, {
              showDate: false,
              focusStats: taskFocusMap.get(task.id) || null,
              onToggle: async (done) => {
                try {
                  await toggleTask(task.id, done);
                  toast(done ? 'Task completed' : 'Task reopened', { type: 'success' });
                  refresh();
                } catch (err) {
                  console.error(err);
                  toast('Could not update the task', { type: 'error' });
                }
              },
              onToggleChecklist: async (item, itemDone) => {
                try {
                  await toggleChecklistItem(task.id, item.id, itemDone);
                  refresh();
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
              onOpen: () => navigate('tasks'),
            })
          );
        }
      }

      left.appendChild(
        card({
          title: "Today's tasks",
          actions: [
            h('button', { type: 'button', class: 'text-link', onClick: () => navigate('tasks') }, 'View all'),
          ],
          body: todayList,
        })
      );
      contentGrid.appendChild(left);

      /* ---- Right column: focus + week chart ---- */
      const right = h('div', {});

      right.appendChild(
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
        })
      );

      right.appendChild(
        card({
          title: 'Focus this week',
          actions: [h('span', { class: 'chart-meta' }, formatDuration(weekMinutes))],
          body: h(
            'div',
            {},
            barChart(weekData, {
              ariaLabel: `Focus minutes by day this week. Total ${Math.round(weekMinutes)} minutes.`,
              valueFormatter: (v) => `${v}m`,
            }),
            h('div', { class: 'legend' },
              h('span', { class: 'legend-item' },
                h('span', { class: 'legend-swatch', style: { background: 'var(--chart-1)' } }),
                'Focus minutes per day'))
          ),
        })
      );

      contentGrid.appendChild(right);
      root.appendChild(contentGrid);

      /* ---- Timer live updates ---- */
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

        const primary = root.querySelector('.focus-actions .btn-primary')
          || root.querySelector('.focus-actions .btn-secondary');
        const retryBtn = root.querySelector('.focus-actions .btn-retry-save');
        const taskChipText = root.querySelector('.focus-task-chip')?.textContent?.trim() || '';
        const text = primary ? primary.textContent.trim() : '';
        const showsPause = text === 'Pause';
        const showsComplete = text === 'Session complete';
        const wantRetry = Boolean(state.finished && state.saveError);
        const dataChanged = state.recordedSeq !== seenRecorded;
        if (dataChanged) seenRecorded = state.recordedSeq;
        if (
          dataChanged ||
          (taskChipText !== (state.taskTitle || '')) ||
          (state.running && !showsPause) ||
          (!state.running && showsPause) ||
          (state.finished && !showsComplete) ||
          (!state.finished && showsComplete) ||
          (wantRetry !== Boolean(retryBtn)) ||
          (retryBtn && Boolean(retryBtn.disabled) !== Boolean(state.persisting))
        ) {
          render();
        }
      });
    } catch (err) {
      console.error('home render failed', err);
      root.replaceChildren(errorState('Your saved data could not be read.', render));
    }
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
