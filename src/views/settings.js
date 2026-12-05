/**
 * Settings screen — organized Appearance (Theme Mode, Complete Color Palettes,
 * Custom Accent Color Picker, Individual Button Colors, Reset Appearance),
 * local data controls (Export, ChatGPT Export, Import, Delete All Data), and About.
 */

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { pageHead } from '../ui/components.js';
import { toast, confirmDialog } from '../ui/kit.js';
import { openColorPickerDialog } from '../ui/colorPicker.js';
import { openButtonCustomizerDialog } from '../ui/buttonCustomizer.js';
import {
  ACCENT_PRESETS,
  COLOR_PALETTES,
  DEFAULT_PALETTE,
  CUSTOMIZABLE_BUTTONS,
  getMode,
  setMode,
  getPalette,
  getPaletteInfo,
  setPalette,
  previewPalette,
  cancelPalettePreview,
  getAccent,
  getCustomColor,
  getResolvedAccentHex,
  getApplied,
  getActiveSurfaceHex,
  resetAccent,
  getButtonColors,
  evaluateButtonColor,
  resetButtonColor,
  resetAllButtonColors,
  resetAppearance,
  onThemeChange,
} from '../core/theme.js';
import { STORES, getAll, clearAll } from '../core/db.js';
import { refresh } from '../core/router.js';
import { todayLabel } from '../core/utils.js';
import { deleteAllLocalData } from '../data/reset.js';
import { beginDataClear, clearStoredDuration, resetForDataClear } from '../features/focus/timer.js';
import { openImportDialog } from '../features/import/dialog.js';

const MODES = [
  { value: 'light', label: 'Light', iconName: 'sun' },
  { value: 'dark', label: 'Dark', iconName: 'moon' },
  { value: 'system', label: 'System', iconName: 'monitor' },
];

export async function settingsView() {
  const root = h('div', { class: 'page page-wide' });
  let disposeTheme = null;
  let pendingPaletteId = null;

  function currentAccentLabel() {
    const id = getAccent();
    if (id === 'custom') return `Custom (${getCustomColor().toUpperCase()})`;
    if (id === 'palette') return `${getPaletteInfo().label} default`;
    const match = ACCENT_PRESETS.find((p) => p.id === id);
    return match ? match.label : 'Studio Indigo';
  }

  function renderPalettePreviewTile(palette, applied) {
    const tokens = palette[applied] || {};
    const roles = palette.roles?.[applied] || {};
    const bg = tokens['--workspace-bg'] || tokens['--bg'] || (applied === 'dark' ? '#0c0e12' : '#f6f7f9');
    const surface = palette.surfaces?.[applied] || (applied === 'dark' ? '#14171f' : '#ffffff');
    const accent = roles['--btn-primary-bg'] || palette.buttonBg?.[applied] || palette.accent?.[applied] || '#5b47e6';
    const ring = roles['--focus-ring-fill'] || palette.accent?.[applied] || '#6B5B7B';
    const textCol = tokens['--heading-color'] || tokens['--text'] || (applied === 'dark' ? '#f3f4f6' : '#111827');

    return h(
      'div',
      { class: 'palette-mini', style: { background: bg, borderColor: tokens['--border'] || '' }, 'aria-hidden': 'true' },
      h(
        'div',
        { class: 'palette-mini-card', style: { background: surface, color: textCol } },
        h('span', { class: 'palette-mini-line' }),
        h(
          'div',
          { class: 'palette-mini-row' },
          h('span', { class: 'palette-mini-pill', style: { background: accent } }),
          h('span', { class: 'palette-mini-dot', style: { background: ring } })
        )
      )
    );
  }

  function render() {
    root.replaceChildren();
    root.appendChild(pageHead({ title: 'Settings', sub: 'Appearance, local backups, and application details.' }));

    const mode = getMode();
    const applied = getApplied();
    const persistedPalette = getPalette();
    const shownPalette = pendingPaletteId || persistedPalette;
    const isPreviewingPalette = Boolean(pendingPaletteId && pendingPaletteId !== persistedPalette);
    const activeSurfaceHex = getActiveSurfaceHex(applied, shownPalette);
    const activeHex = getResolvedAccentHex().toUpperCase();
    const buttonColors = getButtonColors();
    const customBtnCount = Object.keys(buttonColors).length;
    const isAppearanceCustomized =
      persistedPalette !== DEFAULT_PALETTE || getAccent() !== 'indigo' || customBtnCount > 0;

    /* ---- 1. Theme Mode ---- */
    const modeCards = h('div', { class: 'theme-cards', role: 'radiogroup', 'aria-label': 'Theme Mode' });
    for (const m of MODES) {
      modeCards.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'theme-card',
            role: 'radio',
            'aria-checked': String(mode === m.value),
            onClick: () => {
              setMode(m.value);
              render();
            },
          },
          icon(m.iconName),
          m.label
        )
      );
    }

    /* ---- 2. Complete Color Palettes ---- */
    const paletteGrid = h('div', { class: 'palette-grid', role: 'radiogroup', 'aria-label': 'Complete Color Palettes' });
    for (const pal of COLOR_PALETTES) {
      const selected = shownPalette === pal.id;
      const isPersisted = persistedPalette === pal.id;
      paletteGrid.appendChild(
        h(
          'button',
          {
            type: 'button',
            class: 'palette-card',
            role: 'radio',
            'aria-checked': String(selected),
            onClick: () => {
              if (pal.id === persistedPalette) {
                pendingPaletteId = null;
                cancelPalettePreview();
              } else {
                pendingPaletteId = pal.id;
                previewPalette(pal.id);
              }
              render();
            },
          },
          renderPalettePreviewTile(pal, applied),
          h(
            'div',
            { class: 'palette-card-meta' },
            h(
              'div',
              { class: 'palette-card-head' },
              h('span', { class: 'palette-card-title' }, pal.label),
              selected && isPreviewingPalette
                ? h('span', { class: 'chip accent' }, 'Preview')
                : isPersisted
                  ? h('span', { class: 'chip emerald' }, 'Active')
                  : null
            ),
            h('span', { class: 'palette-card-sub' }, pal.subtitle),
            h(
              'div',
              { class: 'palette-swatches', 'aria-hidden': 'true' },
              ...pal.swatches.map((hex) => h('span', { class: 'palette-swatch', style: { background: hex }, title: hex }))
            )
          )
        )
      );
    }

    const palettePreviewBar = isPreviewingPalette
      ? h(
          'div',
          { class: 'palette-preview-bar' },
          h(
            'span',
            { class: 'palette-preview-msg' },
            `Previewing ${getPaletteInfo(pendingPaletteId).label}. Custom button colors are preserved.`
          ),
          h(
            'div',
            { class: 'palette-preview-actions' },
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-secondary btn-sm',
                onClick: () => {
                  pendingPaletteId = null;
                  cancelPalettePreview();
                  render();
                },
              },
              'Cancel'
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-primary btn-sm',
                onClick: () => {
                  const chosen = pendingPaletteId;
                  pendingPaletteId = null;
                  setPalette(chosen);
                  toast(`Applied ${getPaletteInfo(chosen).label} palette`, { type: 'success' });
                  render();
                },
              },
              icon('check'),
              'Apply palette'
            )
          )
        )
      : null;

    /* ---- 3. Custom Accent Color ---- */
    const customAccentRow = h(
      'div',
      { class: 'settings-accent-row' },
      h(
        'div',
        { class: 'settings-accent-meta' },
        h('span', { class: 'settings-accent-dot', 'aria-hidden': 'true' }),
        h(
          'div',
          {},
          h('p', { class: 'settings-accent-label' }, `Accent · ${currentAccentLabel()}`),
          h('p', { class: 'settings-accent-sub' }, `${activeHex} · active in ${applied} mode`)
        )
      ),
      h(
        'div',
        { class: 'card-actions' },
        getAccent() === 'custom'
          ? h(
              'button',
              {
                type: 'button',
                class: 'btn btn-ghost btn-sm',
                onClick: () => {
                  resetAccent();
                  toast('Accent reset to palette default', { type: 'success' });
                  render();
                },
              },
              'Use palette accent'
            )
          : null,
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-secondary',
            onClick: () => openColorPickerDialog({ onApplied: () => render() }),
          },
          icon('edit'),
          'Customize Accent Color'
        )
      )
    );

    /* ---- 4. Individual Button Colors ---- */
    const buttonRows = h(
      'div',
      { class: 'btn-custom-list' },
      ...CUSTOMIZABLE_BUTTONS.map((btnDef) => {
        const customEntry = buttonColors[btnDef.id] || null;
        const diag = customEntry ? evaluateButtonColor(customEntry.bg, customEntry.text, activeSurfaceHex) : null;
        const hasIssue = Boolean(diag && (diag.poorTextContrast || diag.lowSurfaceContrast));

        let statusChip;
        if (!customEntry) {
          statusChip = h('span', { class: 'chip' }, 'Palette default');
        } else if (hasIssue) {
          statusChip = h('span', { class: 'chip amber' }, 'Customized · Check contrast');
        } else {
          statusChip = h('span', { class: 'chip accent' }, 'Customized');
        }

        return h(
          'div',
          { class: 'btn-custom-row' },
          h(
            'div',
            { class: 'btn-custom-info' },
            h(
              'div',
              { class: 'btn-custom-title-line' },
              h('span', { class: 'btn-custom-name' }, btnDef.label),
              statusChip
            ),
            h('p', { class: 'btn-custom-desc' }, btnDef.description)
          ),
          h(
            'div',
            { class: 'btn-custom-actions' },
            h(
              'button',
              {
                type: 'button',
                class: `btn btn-${btnDef.variant} btn-sm`,
                'data-btn-id': btnDef.id,
                onClick: () => openButtonCustomizerDialog(btnDef, { onSaved: () => render() }),
              },
              btnDef.sampleLabel
            ),
            h(
              'button',
              {
                type: 'button',
                class: 'btn btn-secondary btn-sm',
                'aria-label': `Customize ${btnDef.label} button color`,
                onClick: () => openButtonCustomizerDialog(btnDef, { onSaved: () => render() }),
              },
              'Customize'
            ),
            customEntry
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'btn btn-ghost btn-sm',
                    'aria-label': `Reset ${btnDef.label} button color`,
                    onClick: () => {
                      resetButtonColor(btnDef.id);
                      toast(`${btnDef.label} reset to palette default`, { type: 'success' });
                      render();
                    },
                  },
                  'Reset'
                )
              : null
          )
        );
      })
    );

    const buttonsHeadActions = customBtnCount > 0
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn btn-ghost btn-sm',
            onClick: async () => {
              const ok = await confirmDialog({
                title: 'Reset all button colors?',
                message: 'All individual button overrides will be cleared so every button follows your active palette.',
                confirmLabel: 'Reset all buttons',
                tone: 'primary',
              });
              if (!ok) return;
              resetAllButtonColors();
              toast('Button colors reset to palette defaults', { type: 'success' });
              render();
            },
          },
          icon('reset'),
          `Reset all (${customBtnCount})`
        )
      : null;

    /* ---- 5. Reset Appearance ---- */
    const resetAppearanceRow = h(
      'div',
      { class: 'settings-reset-row' },
      h(
        'div',
        {},
        h('p', { class: 'switch-title' }, 'Reset Appearance'),
        h('p', { class: 'switch-sub' }, 'Restore Classic Neutral palette, Studio Indigo accent, and default button colors.')
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn-danger',
          disabled: !isAppearanceCustomized,
          onClick: async () => {
            const ok = await confirmDialog({
              title: 'Reset appearance settings?',
              message: 'Your color palette, custom accent color, and individual button colors will be reset to defaults. Tasks, plans, and sessions remain intact.',
              confirmLabel: 'Reset appearance',
              tone: 'danger',
            });
            if (!ok) return;
            pendingPaletteId = null;
            resetAppearance();
            toast('Appearance reset to defaults', { type: 'success' });
            render();
          },
        },
        icon('reset'),
        'Reset appearance'
      )
    );

    root.appendChild(
      h(
        'section',
        { class: 'settings-section' },
        h('h2', {}, 'Appearance'),
        h(
          'div',
          { class: 'settings-appearance-grid' },
          h(
            'div',
            { class: 'card' },
            h('h3', { class: 'appearance-heading' }, '1. Theme Mode'),
            h('p', { class: 'appearance-sub' }, 'Switch between Light, Dark, or follow your desktop theme.'),
            modeCards
          ),
          h(
            'div',
            { class: 'card' },
            h('h3', { class: 'appearance-heading' }, '2. Complete Color Palettes'),
            h('p', { class: 'appearance-sub' }, 'Select a palette to preview across Light & Dark themes, then apply. Saved button colors are preserved.'),
            paletteGrid,
            palettePreviewBar
          ),
          h(
            'div',
            { class: 'card settings-span-full' },
            h('h3', { class: 'appearance-heading' }, '3. Custom Accent Color'),
            h('p', { class: 'appearance-sub' }, 'Open the interactive color picker to set any HEX, RGB, HSV, HSL, or CMYK accent.'),
            customAccentRow
          ),
          h(
            'div',
            { class: 'card settings-span-full' },
            h(
              'div',
              { class: 'appearance-block-head' },
              h(
                'div',
                {},
                h('h3', { class: 'appearance-heading' }, '4. Individual Button Colors'),
                h('p', { class: 'appearance-sub' }, 'Customize key semantic buttons independently with automatic contrast checking.')
              ),
              buttonsHeadActions
            ),
            buttonRows
          ),
          h(
            'div',
            { class: 'card settings-span-full' },
            h('h3', { class: 'appearance-heading' }, '5. Reset Appearance'),
            resetAppearanceRow
          )
        )
      )
    );

    /* ---- Data & About ---- */
    root.appendChild(
      h(
        'div',
        { class: 'settings-footer-grid' },
        h(
          'section',
          { class: 'settings-section' },
          h('h2', {}, 'Your data'),
          h(
            'div',
            { class: 'card' },
            h(
              'div',
              { class: 'switch-row' },
              h(
                'div',
                { class: 'switch-text' },
                h('p', { class: 'switch-title' }, 'Stored on this device'),
                h('p', { class: 'switch-sub' }, 'Tasks, focus sessions and plans live locally in IndexedDB. Nothing is uploaded.')
              )
            ),
            h(
              'div',
              { class: 'settings-data-actions' },
              h(
                'button',
                { type: 'button', class: 'btn btn-secondary', onClick: exportData },
                icon('download'),
                'Export data'
              ),
              h(
                'button',
                { type: 'button', class: 'btn btn-secondary', onClick: exportForChatGpt },
                icon('spark'),
                'Export for ChatGPT'
              ),
              h(
                'button',
                { type: 'button', class: 'btn btn-secondary', onClick: openImport },
                icon('upload'),
                'Import data'
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'btn btn-danger',
                  onClick: async (event) => {
                    const btn = event.currentTarget;
                    if (btn?.disabled) return;
                    const confirmed = await confirmDialog({
                      title: 'Delete all local data?',
                      message: 'All tasks, plan blocks, and recorded focus sessions on this device will be permanently deleted. Appearance preferences remain.',
                      confirmLabel: 'Delete all data',
                      tone: 'danger',
                    });
                    if (!confirmed) return;
                    if (btn) btn.disabled = true;
                    try {
                      await deleteAllLocalData({
                        beforeClear: () => beginDataClear(),
                        clearStores: () => clearAll(Object.values(STORES)),
                        clearPreferences: () => clearStoredDuration(),
                        resetTimer: () => resetForDataClear(),
                        refreshUi: () => refresh(),
                      });
                      toast('All local data deleted', { type: 'success' });
                    } catch (err) {
                      console.error(err);
                      toast('Could not clear data', { type: 'error' });
                    } finally {
                      if (btn && btn.isConnected) btn.disabled = false;
                    }
                  },
                },
                icon('trash'),
                'Delete all data'
              )
            )
          )
        ),
        h(
          'section',
          { class: 'settings-section' },
          h('h2', {}, 'About'),
          h(
            'div',
            { class: 'card' },
            h(
              'div',
              { class: 'row' },
              h('span', { class: 'settings-about-badge', 'aria-hidden': 'true' }, icon('spark')),
              h(
                'div',
                { class: 'row-main' },
                h('p', { class: 'row-title' }, 'YumeRise Next'),
                h('p', { class: 'row-sub' }, `Version ${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.2.0'} · local-first`)
              )
            ),
            h(
              'p',
              { class: 'settings-about-copy' },
              'Local-first productivity workspace for tasks, daily planning, focus sessions, and progress analytics.'
            )
          )
        )
      )
    );
  }

  function openImport() {
    openImportDialog({
      onImported: () => render(),
    });
  }

  function downloadJson(payload, filename) {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  async function exportData() {
    try {
      const [tasks, sessions, blocks] = await Promise.all([
        getAll(STORES.tasks),
        getAll(STORES.sessions),
        getAll(STORES.blocks),
      ]);
      const payload = { app: 'yumerise-next', version: 1, exportedAt: new Date().toISOString(), tasks, sessions, blocks };
      downloadJson(payload, `yumerise-next-export-${todayLabel()}.json`);
      toast('Export downloaded', { type: 'success' });
    } catch (err) {
      console.error(err);
      toast('Export failed', { type: 'error' });
    }
  }

  async function exportForChatGpt() {
    try {
      const [tasks, sessions, blocks] = await Promise.all([
        getAll(STORES.tasks),
        getAll(STORES.sessions),
        getAll(STORES.blocks),
      ]);
      const payload = {
        app: 'yumerise-next',
        kind: 'chatgpt-export',
        version: 1,
        exportedAt: new Date().toISOString(),
        tasks,
        sessions,
        blocks,
        guide: {
          about: 'YumeRise Next records prepared for analysis in ChatGPT. Upload this file and ask for a summary of task completion, focus time and daily planning.',
          dateFormats: 'Day labels are YYYY-MM-DD (local day). Timestamps are ISO 8601 UTC, e.g. 2026-10-23T18:00:00.000Z.',
          tasks: 'id, title, description, date, startTime, endTime, priority (Low|Medium|High), status (todo|done), checklist [{id,text,done}], createdAt, updatedAt.',
          sessions: 'id, minutes (actual recorded focus minutes), startedAt (ISO 8601), note, taskId, taskTitle, blockId, createdAt.',
          blocks: 'id, title, description, date, startTime, endTime, linkedTaskId, createdAt, updatedAt.',
          excluded: 'Not included: appearance settings and preferences (theme, accent, palette, focus duration) and any credentials - YumeRise stores none.',
        },
      };
      downloadJson(payload, `yumerise-chatgpt-export-${todayLabel()}.json`);
      toast('ChatGPT export downloaded', { type: 'success' });
    } catch (err) {
      console.error(err);
      toast('ChatGPT export failed', { type: 'error' });
    }
  }

  disposeTheme = onThemeChange(() => {
    const dlgRoot = document.getElementById('dialog-root');
    if (dlgRoot && dlgRoot.children.length > 0) return;
    render();
  });
  render();
  return {
    element: root,
    dispose: () => {
      cancelPalettePreview();
      if (disposeTheme) disposeTheme();
    },
  };
}
