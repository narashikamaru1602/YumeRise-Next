/**
 * Daily Planner dialog — generate, review, edit, save, or download a day schedule.
 */

import { h } from '../../core/dom.js';
import { icon } from '../../core/icons.js';
import { openDialog, confirmDialog, toast, field, textInput, selectInput } from '../../ui/kit.js';
import { todayLabel, formatDateLong } from '../../core/utils.js';
import { refresh } from '../../core/router.js';
import { defaultOptionsForDate } from '../../data/schedule/defaults.js';
import { generateDailySchedule, materializeFromItems } from '../../data/schedule/generate.js';
import { validateSchedule } from '../../data/schedule/validate.js';
import { saveSchedule } from '../../data/schedule/save.js';
import { scheduleToJsonText, scheduleJsonFilename } from '../../data/schedule/exportJson.js';

function downloadText(text, filename) {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * @param {{ date?: string, onSaved?: () => void }} [opts]
 */
export function openDailyPlanner({ date: initialDate, onSaved } = {}) {
  const state = {
    options: defaultOptionsForDate(initialDate || todayLabel()),
    items: [],
    notes: [],
    generated: false,
    busy: false,
    error: null,
  };

  let dialog = null;
  let bodyEl = null;

  function currentSchedule() {
    const { tasks, blocks } = materializeFromItems(state.options.date, state.items);
    return { date: state.options.date, tasks, blocks };
  }

  async function generate({ replace = true } = {}) {
    if (state.items.length && !replace) return;
    if (state.items.length && replace) {
      const ok = await confirmDialog({
        title: 'Regenerate schedule?',
        message: 'Replace the current proposal with a newly generated schedule? Unsaved edits in this dialog will be lost.',
        confirmLabel: 'Regenerate',
        tone: 'danger',
      });
      if (!ok) return;
    }
    const result = generateDailySchedule(state.options);
    state.items = result.items;
    state.notes = result.notes || [];
    state.generated = true;
    state.error = null;
    renderBody();
  }

  function updateItem(index, patch) {
    const next = { ...state.items[index], ...patch };
    state.items = state.items.slice();
    state.items[index] = next;
  }

  function removeItem(index) {
    state.items = state.items.filter((_, i) => i !== index);
    renderBody();
  }

  function addBlankItem() {
    state.items = state.items.concat([
      {
        key: `custom-${Date.now()}`,
        title: 'New activity',
        description: '',
        startTime: '12:00',
        endTime: '12:30',
        priority: 'Medium',
      },
    ]);
    state.generated = true;
    renderBody();
  }

  async function doSave() {
    if (state.busy) return;
    const schedule = currentSchedule();
    const check = validateSchedule(schedule);
    if (!check.ok) {
      state.error = check.errors.join(' ');
      renderBody();
      toast(check.errors[0] || 'Schedule is invalid', { type: 'error' });
      return;
    }
    state.busy = true;
    state.error = null;
    renderBody();
    const result = await saveSchedule(schedule);
    state.busy = false;
    if (!result.ok) {
      state.error = (result.errors || []).join(' ');
      renderBody();
      toast(result.errors?.[0] || 'Save failed', { type: 'error' });
      return;
    }
    toast(
      `Saved ${result.addedTasks} task${result.addedTasks === 1 ? '' : 's'} and ${result.addedBlocks} block${result.addedBlocks === 1 ? '' : 's'}`,
      { type: 'success' }
    );
    dialog?.close();
    if (typeof onSaved === 'function') onSaved();
    else refresh();
  }

  function doDownload() {
    const schedule = currentSchedule();
    const check = validateSchedule(schedule);
    if (!check.ok) {
      state.error = check.errors.join(' ');
      renderBody();
      toast(check.errors[0] || 'Schedule is invalid', { type: 'error' });
      return;
    }
    downloadText(scheduleToJsonText(schedule), scheduleJsonFilename(schedule.date));
    toast('Schedule JSON downloaded', { type: 'success' });
  }

  function renderBody() {
    if (!bodyEl) return;
    bodyEl.replaceChildren();

    const dateInput = textInput({
      type: 'date',
      value: state.options.date,
      onChange: (e) => {
        const v = e.target.value || todayLabel();
        const keepToggles = state.options;
        state.options = {
          ...defaultOptionsForDate(v),
          hasSchool: keepToggles.hasSchool,
          hasCoaching: keepToggles.hasCoaching,
          includeStrength: keepToggles.includeStrength,
          includeVolleyball: keepToggles.includeVolleyball,
          includePython: keepToggles.includePython,
          includeJapanese: keepToggles.includeJapanese,
          includeMinecraft: keepToggles.includeMinecraft,
          includeYumerise: keepToggles.includeYumerise,
          sleepTarget: keepToggles.sleepTarget,
        };
        state.options.date = v;
        renderBody();
      },
    });

    const toggles = [
      ['hasSchool', 'School day (~7:00–15:00)'],
      ['hasCoaching', 'Coaching (~17:00–20:00)'],
      ['includeStrength', 'Strength training (20m)'],
      ['includeVolleyball', 'Volleyball (20m)'],
      ['includePython', 'Python practice (20m)'],
      ['includeJapanese', 'Japanese practice (20m)'],
      ['includeYumerise', 'YumeRise plan tomorrow (30m)'],
      ['includeMinecraft', 'Minecraft reward (up to 60m)'],
    ];
    const toggleList = h('div', { class: 'planner-options' });
    for (const [key, label] of toggles) {
      const id = `planner-${key}`;
      const input = h('input', {
        type: 'checkbox',
        id,
        checked: Boolean(state.options[key]),
        onChange: (e) => {
          state.options[key] = e.target.checked;
        },
      });
      toggleList.appendChild(h('label', { class: 'planner-check-row', for: id }, input, label));
    }

    const sleepInput = textInput({
      type: 'time',
      value: state.options.sleepTarget,
      onChange: (e) => {
        state.options.sleepTarget = e.target.value || '23:00';
      },
    });

    const optCard = h(
      'div',
      { class: 'card' },
      h('div', { class: 'card-header' }, h('h2', {}, formatDateLong(state.options.date))),
      h('div', { class: 'form-grid-2' }, field('Date', dateInput), field('Sleep target', sleepInput)),
      toggleList,
      h(
        'div',
        { class: 'planner-gen-row' },
        h(
          'button',
          {
            class: 'btn btn-primary',
            type: 'button',
            'data-btn-id': 'plan-day',
            onClick: () => generate({ replace: true }),
          },
          icon('spark'),
          state.items.length ? 'Regenerate' : 'Generate schedule'
        ),
        h(
          'button',
          { class: 'btn btn-soft', type: 'button', onClick: addBlankItem },
          icon('plus'),
          'Add item'
        )
      )
    );
    bodyEl.appendChild(optCard);

    if (state.notes.length) {
      bodyEl.appendChild(
        h('div', { class: 'card planner-notes' }, ...state.notes.map((n) => h('p', {}, n)))
      );
    }

    if (state.error) {
      bodyEl.appendChild(
        h('div', { class: 'card planner-error', role: 'alert' }, h('p', {}, state.error))
      );
    }

    if (!state.items.length) {
      bodyEl.appendChild(
        h(
          'div',
          { class: 'state-block' },
          h('p', {}, 'Generate a schedule for this day, then review and edit items before saving.')
        )
      );
      return;
    }

    const list = h('div', { class: 'planner-item-list' });
    state.items.forEach((item, index) => {
      const titleIn = textInput({
        value: item.title,
        onChange: (e) => updateItem(index, { title: e.target.value }),
      });
      const descIn = textInput({
        value: item.description || '',
        onChange: (e) => updateItem(index, { description: e.target.value }),
      });
      const startIn = textInput({
        type: 'time',
        value: item.startTime,
        onChange: (e) => updateItem(index, { startTime: e.target.value }),
      });
      const endIn = textInput({
        type: 'time',
        value: item.endTime,
        onChange: (e) => updateItem(index, { endTime: e.target.value }),
      });
      const pri = item.priority || 'Medium';
      const priIn = selectInput(
        [
          { value: 'Low', label: 'Low', selected: pri === 'Low' },
          { value: 'Medium', label: 'Medium', selected: pri === 'Medium' },
          { value: 'High', label: 'High', selected: pri === 'High' },
        ],
        { onChange: (e) => updateItem(index, { priority: e.target.value }) }
      );

      list.appendChild(
        h(
          'div',
          { class: 'card planner-item-card' },
          field('Title', titleIn),
          field('Description', descIn),
          h('div', { class: 'form-grid-2' }, field('Start', startIn), field('End', endIn)),
          field('Priority', priIn),
          h(
            'div',
            {},
            h(
              'button',
              { class: 'btn btn-danger btn-sm', type: 'button', onClick: () => removeItem(index) },
              icon('trash'),
              'Remove'
            )
          )
        )
      );
    });
    bodyEl.appendChild(list);
  }

  bodyEl = h('div', { class: 'dialog-body' });
  renderBody();

  dialog = openDialog({
    title: 'Daily planner',
    size: 'lg',
    content: bodyEl,
    actions: h(
      'div',
      { class: 'dialog-actions' },
      h(
        'button',
        { class: 'btn btn-secondary', type: 'button', onClick: doDownload },
        icon('download'),
        'Download JSON'
      ),
      h(
        'button',
        {
          class: 'btn btn-primary',
          type: 'button',
          'data-btn-id': 'save',
          onClick: doSave,
        },
        icon('check'),
        'Save to YumeRise'
      )
    ),
  });
}
