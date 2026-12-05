/**
 * Individual Semantic Button Color Customizer (Settings -> Appearance).
 *
 * Allows customizing a single semantic button's background color and text color
 * (or Auto accessible contrast), previews changes live in the app before Apply,
 * warns when custom text color produces poor contrast with a one-click accessible
 * fix, and supports resetting the button to its active palette default.
 */

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { openDialog, toast } from './kit.js';
import {
  ACCENT_PRESETS,
  normalizeHex,
  evaluateButtonColor,
  getApplied,
  getPaletteInfo,
  getActiveSurfaceHex,
  getButtonColor,
  getButtonColors,
  setButtonColor,
  resetButtonColor,
  previewButtonColors,
  cancelButtonPreview,
} from '../core/theme.js';

export function openButtonCustomizerDialog(buttonDef, { onSaved } = {}) {
  if (!buttonDef) return null;
  const appliedTheme = getApplied();
  const surfaceHex = getActiveSurfaceHex(appliedTheme);
  const palette = getPaletteInfo();
  const baseMap = getButtonColors();
  const existing = getButtonColor(buttonDef.id);
  const fallbackBg = palette.accent?.[appliedTheme] || ACCENT_PRESETS[0][appliedTheme];

  const state = {
    bg: existing?.bg || normalizeHex(fallbackBg) || '#5b47e6',
    textMode: existing?.text ? 'custom' : 'auto',
    customText: existing?.text || '#ffffff',
  };
  let committed = false;

  // Quick color choices sourced from current palette exact colors + presets.
  const quickColors = [...new Set([
    ...palette.swatches.map((c) => normalizeHex(c)),
    '#2b2b2e',
    '#6b5b7b',
    '#f2c14e',
    '#2f4a3a',
    '#f3e8d0',
    '#c46858',
    '#1b2b4a',
    '#e8dcc5',
    '#d97736',
    '#5b47e6',
    '#0f766e',
    '#be123c',
  ].filter(Boolean))].slice(0, 10);

  /* ---- Live preview area on current palette surface ---- */
  const previewNormalBtn = h(
    'button',
    { type: 'button', class: `btn btn-${buttonDef.variant}`, tabindex: '-1' },
    buttonDef.variant === 'primary' || buttonDef.id === 'quick-focus' ? icon('play') : null,
    buttonDef.sampleLabel
  );
  const previewDisabledBtn = h(
    'button',
    { type: 'button', class: `btn btn-${buttonDef.variant}`, disabled: true },
    'Disabled'
  );
  const contrastBadge = h('span', { class: 'chip' }, '');

  const previewSurface = h(
    'div',
    { class: 'bc-preview-box' },
    h(
      'div',
      { class: 'bc-preview-head' },
      h('span', { class: 'cp-preview-title' }, 'Live Preview'),
      contrastBadge
    ),
    h('div', { class: 'cp-preview-row' }, previewNormalBtn, previewDisabledBtn)
  );

  /* ---- Background color controls ---- */
  const bgPicker = h('input', {
    type: 'color',
    class: 'bc-color-well',
    value: state.bg,
    'aria-label': `Background color picker for ${buttonDef.label}`,
  });
  const bgHexInput = h('input', {
    type: 'text',
    class: 'input cp-hex-input',
    maxlength: '7',
    spellcheck: 'false',
    value: state.bg.toUpperCase(),
    'aria-label': `Background HEX code for ${buttonDef.label}`,
  });

  const bgSwatches = h(
    'div',
    { class: 'bc-swatch-row', role: 'group', 'aria-label': 'Palette & preset quick colors' },
    ...quickColors.map((hex) =>
      h('button', {
        type: 'button',
        class: 'bc-swatch-btn',
        style: { background: hex },
        title: hex.toUpperCase(),
        'aria-label': `Choose ${hex.toUpperCase()}`,
        onClick: () => {
          state.bg = hex;
          sync();
        },
      })
    )
  );

  /* ---- Text color controls ---- */
  const autoTextBtn = h('button', { type: 'button', role: 'radio', 'aria-checked': String(state.textMode === 'auto') }, 'Auto contrast');
  const customTextBtn = h('button', { type: 'button', role: 'radio', 'aria-checked': String(state.textMode === 'custom') }, 'Custom text');
  const textModeGroup = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Text color mode' }, autoTextBtn, customTextBtn);

  const textPicker = h('input', {
    type: 'color',
    class: 'bc-color-well',
    value: state.customText,
    'aria-label': `Text color picker for ${buttonDef.label}`,
  });
  const textHexInput = h('input', {
    type: 'text',
    class: 'input cp-hex-input',
    maxlength: '7',
    spellcheck: 'false',
    value: state.customText.toUpperCase(),
    'aria-label': `Text HEX code for ${buttonDef.label}`,
  });
  const customTextRow = h('div', { class: 'cp-hex-row', hidden: state.textMode !== 'custom' }, textPicker, textHexInput);

  /* ---- Contrast warning & accessible fix ---- */
  const warningMessage = h('span', {}, '');
  let onFixClick = null;
  const fixTextBtn = h('button', { type: 'button', class: 'btn btn-secondary btn-sm', onClick: () => onFixClick?.() }, '');
  const contrastWarning = h(
    'div',
    { class: 'bc-warning', role: 'alert', hidden: true },
    warningMessage,
    fixTextBtn
  );

  function currentDiag() {
    return evaluateButtonColor(state.bg, state.textMode === 'custom' ? state.customText : null, surfaceHex);
  }

  function sync({ skip = null } = {}) {
    const diag = currentDiag();
    if (!diag) return;

    bgPicker.value = diag.bg;
    if (skip !== 'bgHex') {
      bgHexInput.value = diag.bg.toUpperCase();
      bgHexInput.classList.remove('is-invalid');
    }

    autoTextBtn.setAttribute('aria-checked', String(state.textMode === 'auto'));
    customTextBtn.setAttribute('aria-checked', String(state.textMode === 'custom'));
    customTextRow.hidden = state.textMode !== 'custom';

    const shownTextHex = state.textMode === 'custom' ? diag.effectiveText : diag.suggestedText;
    textPicker.value = shownTextHex;
    if (skip !== 'textHex') {
      textHexInput.value = shownTextHex.toUpperCase();
      textHexInput.classList.remove('is-invalid');
    }

    previewNormalBtn.style.background = diag.bg;
    previewNormalBtn.style.color = diag.effectiveText;
    previewNormalBtn.style.borderColor = diag.border;

    previewDisabledBtn.style.background = diag.bg;
    previewDisabledBtn.style.color = diag.effectiveText;

    const ratioTxt = `${diag.textContrastRatio.toFixed(1)}:1`;
    contrastBadge.className = `chip ${diag.poorTextContrast ? 'rose' : 'emerald'}`;
    contrastBadge.textContent = diag.poorTextContrast ? `Low contrast · ${ratioTxt}` : `WCAG AA · ${ratioTxt}`;

    if (diag.poorTextContrast) {
      warningMessage.textContent = `Poor text contrast (${ratioTxt}) against ${diag.bg.toUpperCase()}. Recommended accessible text: ${diag.suggestedText.toUpperCase()} (${diag.suggestedRatio.toFixed(1)}:1).`;
      fixTextBtn.textContent = `Use ${diag.suggestedText.toUpperCase()}`;
      fixTextBtn.hidden = false;
      onFixClick = () => {
        state.textMode = 'custom';
        state.customText = diag.suggestedText;
        sync();
      };
      contrastWarning.hidden = false;
    } else if (diag.lowSurfaceContrast) {
      warningMessage.textContent = `Subtle fill against current surface (${diag.surfaceContrastRatio.toFixed(1)}:1). A subtle border is added automatically for visibility.`;
      fixTextBtn.textContent = 'Switch to Auto text';
      fixTextBtn.hidden = state.textMode === 'auto';
      onFixClick = () => {
        state.textMode = 'auto';
        sync();
      };
      contrastWarning.hidden = false;
    } else {
      onFixClick = null;
      contrastWarning.hidden = true;
      fixTextBtn.hidden = false;
    }

    // Live preview across the app prior to Apply.
    previewButtonColors({
      ...baseMap,
      [buttonDef.id]: {
        bg: diag.bg,
        text: state.textMode === 'custom' ? diag.effectiveText : null,
      },
    });
  }

  bgPicker.addEventListener('input', () => {
    const clean = normalizeHex(bgPicker.value);
    if (clean) {
      state.bg = clean;
      sync();
    }
  });
  bgHexInput.addEventListener('input', () => {
    const clean = normalizeHex(bgHexInput.value);
    if (!clean) {
      bgHexInput.classList.add('is-invalid');
      return;
    }
    bgHexInput.classList.remove('is-invalid');
    state.bg = clean;
    sync({ skip: 'bgHex' });
  });

  autoTextBtn.addEventListener('click', () => {
    state.textMode = 'auto';
    sync();
  });
  customTextBtn.addEventListener('click', () => {
    if (state.textMode !== 'custom') {
      const d = currentDiag();
      state.customText = d?.suggestedText || '#ffffff';
    }
    state.textMode = 'custom';
    sync();
  });

  textPicker.addEventListener('input', () => {
    const clean = normalizeHex(textPicker.value);
    if (clean) {
      state.textMode = 'custom';
      state.customText = clean;
      sync();
    }
  });
  textHexInput.addEventListener('input', () => {
    const clean = normalizeHex(textHexInput.value);
    if (!clean) {
      textHexInput.classList.add('is-invalid');
      return;
    }
    textHexInput.classList.remove('is-invalid');
    state.textMode = 'custom';
    state.customText = clean;
    sync({ skip: 'textHex' });
  });

  const content = h(
    'div',
    { class: 'bc-root' },
    h('p', { class: 'hint' }, buttonDef.description),
    previewSurface,
    contrastWarning,
    h(
      'div',
      { class: 'bc-field' },
      h('label', { class: 'bc-label' }, 'Background color'),
      h('div', { class: 'cp-hex-row' }, bgPicker, bgHexInput),
      bgSwatches
    ),
    h(
      'div',
      { class: 'bc-field' },
      h('label', { class: 'bc-label' }, 'Text color'),
      textModeGroup,
      customTextRow
    )
  );

  const resetBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost',
      style: { marginRight: 'auto' },
      onClick: () => {
        committed = true;
        resetButtonColor(buttonDef.id);
        dlg.close();
        toast(`${buttonDef.label} reset to palette default`, { type: 'success' });
        onSaved?.();
      },
    },
    icon('reset'),
    'Reset button'
  );
  const cancelBtn = h(
    'button',
    { type: 'button', class: 'btn btn-secondary', onClick: () => dlg.close() },
    'Cancel'
  );
  const applyBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-primary',
      onClick: () => {
        const diag = currentDiag();
        if (!diag) return;
        committed = true;
        setButtonColor(buttonDef.id, {
          bg: diag.bg,
          text: state.textMode === 'custom' ? diag.effectiveText : null,
        });
        dlg.close();
        toast(`${buttonDef.label} color saved`, { type: 'success' });
        onSaved?.();
      },
    },
    icon('check'),
    'Apply'
  );

  const dlg = openDialog({
    title: `Customize "${buttonDef.label}" button`,
    size: 'sm',
    content,
    actions: h('div', { class: 'dialog-actions' }, resetBtn, cancelBtn, applyBtn),
    onClose: () => {
      if (!committed) cancelButtonPreview();
    },
  });

  sync();
  return dlg;
}
