/**
 * Interactive Accent Color Picker (Settings -> Appearance).
 *
 * Google-search-inspired 2D Saturation/Brightness canvas + Rainbow Hue slider
 * + synchronized HEX / RGB / CMYK / HSV / HSL controls + Copy HEX + quick
 * presets + live YumeRise mini-component preview + transactional Apply/Cancel/Reset.
 */

import { h } from '../core/dom.js';
import { icon } from '../core/icons.js';
import { openDialog, toast } from './kit.js';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  DEFAULT_PALETTE,
  normalizeHex,
  hexToRgb,
  rgbToHex,
  rgbToHsv,
  hsvToRgb,
  rgbToHsl,
  hslToRgb,
  rgbToCmyk,
  deriveAccentTokens,
  getAccent,
  getPalette,
  getPaletteInfo,
  getApplied,
  getActiveSurfaceHex,
  getResolvedAccentHex,
  setAccent,
  setCustomAccent,
  previewAccent,
  cancelAccentPreview,
  resetAccent,
} from '../core/theme.js';

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

/** Pure coordinate -> HSV helper for 2D saturation/brightness canvas. */
export function canvasCoordsToSv(clientX, clientY, rect) {
  if (!rect || rect.width <= 0 || rect.height <= 0) return { s: 0, v: 100 };
  const s = clamp(((clientX - rect.left) / rect.width) * 100, 0, 100);
  const v = clamp((1 - (clientY - rect.top) / rect.height) * 100, 0, 100);
  return { s: Math.round(s), v: Math.round(v) };
}

/** Pure coordinate -> Hue degree helper for horizontal rainbow spectrum bar. */
export function sliderCoordToHue(clientX, rect) {
  if (!rect || rect.width <= 0) return 0;
  const frac = clamp((clientX - rect.left) / rect.width, 0, 1);
  return Math.round(frac * 359);
}

/** Format synchronized RGB/CMYK/HSV/HSL strings from HSV, preserving exact HEX/RGB when supplied. */
export function computeColorReadouts(hue, sat, val, exactHex = null) {
  const cleanExact = exactHex ? normalizeHex(exactHex) : null;
  const rgb = cleanExact ? hexToRgb(cleanExact) : hsvToRgb(hue, sat, val);
  const hex = cleanExact || rgbToHex(rgb.r, rgb.g, rgb.b);
  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const cmyk = rgbToCmyk(rgb.r, rgb.g, rgb.b);
  return {
    hex,
    rgb,
    hsl,
    cmyk,
    hsv: { h: Math.round(hue) % 360, s: Math.round(sat), v: Math.round(val) },
    rgbText: `${rgb.r}, ${rgb.g}, ${rgb.b}`,
    cmykText: `${cmyk.c}%, ${cmyk.m}%, ${cmyk.y}%, ${cmyk.k}%`,
    hsvText: `${Math.round(hue) % 360}°, ${Math.round(sat)}%, ${Math.round(val)}%`,
    hslText: `${hsl.h}°, ${hsl.s}%, ${hsl.l}%`,
  };
}

export function parseRgbText(raw) {
  const nums = String(raw || '').match(/-?\d+/g);
  if (!nums || nums.length !== 3) return null;
  const [r, g, b] = nums.map(Number);
  if ([r, g, b].some((n) => !Number.isFinite(n) || n < 0 || n > 255)) return null;
  return { r: Math.round(r), g: Math.round(g), b: Math.round(b) };
}

export function parseHsvText(raw) {
  const nums = String(raw || '').match(/-?\d+/g);
  if (!nums || nums.length !== 3) return null;
  const [hVal, sVal, vVal] = nums.map(Number);
  if (hVal < 0 || hVal > 360 || sVal < 0 || sVal > 100 || vVal < 0 || vVal > 100) return null;
  return { h: Math.round(hVal) % 360, s: Math.round(sVal), v: Math.round(vVal) };
}

export function parseHslText(raw) {
  const nums = String(raw || '').match(/-?\d+/g);
  if (!nums || nums.length !== 3) return null;
  const [hVal, sVal, lVal] = nums.map(Number);
  if (hVal < 0 || hVal > 360 || sVal < 0 || sVal > 100 || lVal < 0 || lVal > 100) return null;
  return { h: Math.round(hVal) % 360, s: Math.round(sVal), l: Math.round(lVal) };
}

async function copyHexText(hex) {
  const upper = hex.toUpperCase();
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(upper);
      return true;
    } catch {
      /* fallback below */
    }
  }
  const ta = document.createElement('textarea');
  ta.value = upper;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  ta.remove();
  return ok;
}

/**
 * Open the interactive Color Picker modal inside Settings -> Appearance.
 * Previews changes immediately while keeping localStorage untouched until Apply.
 */
export function openColorPickerDialog({ onApplied } = {}) {
  const appliedTheme = getApplied();
  const initialAccentId = getAccent();
  const initialHex = getResolvedAccentHex(appliedTheme);
  const initialRgb = hexToRgb(initialHex);
  const initialHsv = rgbToHsv(initialRgb.r, initialRgb.g, initialRgb.b);

  const state = {
    h: initialHsv.h,
    s: initialHsv.s,
    v: initialHsv.v,
    exactHex: normalizeHex(initialHex),
    presetId: initialAccentId === 'palette'
      ? 'palette'
      : ACCENT_PRESETS.some((p) => p.id === initialAccentId)
        ? initialAccentId
        : null,
  };
  let committed = false;
  const currentReadouts = () => computeColorReadouts(state.h, state.s, state.v, state.exactHex);

  /* ---- 2D Saturation / Brightness canvas ---- */
  const svThumb = h('div', { class: 'cp-thumb' });
  const svCanvas = h(
    'div',
    {
      class: 'cp-canvas',
      tabindex: '0',
      role: 'slider',
      'aria-label': 'Saturation and brightness',
      'aria-valuemin': '0',
      'aria-valuemax': '100',
    },
    h('div', { class: 'cp-canvas-sat' }),
    h('div', { class: 'cp-canvas-val' }),
    svThumb
  );

  /* ---- Rainbow hue slider ---- */
  const hueThumb = h('div', { class: 'cp-hue-thumb' });
  const hueTrack = h(
    'div',
    {
      class: 'cp-hue-track',
      tabindex: '0',
      role: 'slider',
      'aria-label': 'Hue spectrum',
      'aria-valuemin': '0',
      'aria-valuemax': '359',
    },
    hueThumb
  );

  /* ---- Editable HEX + Copy + Synchronized color value inputs ---- */
  const liveSwatch = h('span', { class: 'cp-swatch-live', 'aria-hidden': 'true' });
  const hexInput = h('input', {
    class: 'input cp-hex-input',
    type: 'text',
    maxlength: '7',
    spellcheck: 'false',
    'aria-label': 'HEX color code',
  });
  const copyBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      'aria-label': 'Copy HEX code',
      onClick: async () => {
        const readouts = currentReadouts();
        const ok = await copyHexText(readouts.hex);
        toast(ok ? `Copied ${readouts.hex.toUpperCase()}` : 'Clipboard unavailable', {
          type: ok ? 'success' : 'error',
        });
      },
    },
    'Copy HEX'
  );

  const rgbInput = h('input', { class: 'cp-model-input', type: 'text', 'aria-label': 'RGB values' });
  const cmykVal = h('span', { class: 'cp-model-val' });
  const hsvInput = h('input', { class: 'cp-model-input', type: 'text', 'aria-label': 'HSV values' });
  const hslInput = h('input', { class: 'cp-model-input', type: 'text', 'aria-label': 'HSL values' });

  const clampNote = h('p', { class: 'cp-clamp-note', hidden: true });

  /* ---- Curated preset buttons ---- */
  const presetBtns = new Map();
  const presetRow = h(
    'div',
    { class: 'cp-presets', role: 'group', 'aria-label': 'Curated preset colors' },
    ...ACCENT_PRESETS.map((preset) => {
      const swatchHex = appliedTheme === 'dark' ? preset.dark : preset.light;
      const btn = h(
        'button',
        {
          type: 'button',
          class: 'cp-preset-btn',
          'aria-pressed': String(state.presetId === preset.id),
          onClick: () => selectPreset(preset.id),
        },
        h('span', { class: 'cp-preset-dot', style: { background: swatchHex }, 'aria-hidden': 'true' }),
        preset.label
      );
      presetBtns.set(preset.id, btn);
      return btn;
    })
  );

  /* ---- Live mini-component preview ---- */
  const previewCard = h(
    'div',
    { class: 'cp-preview' },
    h('span', { class: 'cp-preview-title' }, 'Live YumeRise Preview'),
    h(
      'div',
      { class: 'cp-preview-row' },
      h('button', { type: 'button', class: 'btn btn-primary btn-sm', tabindex: '-1' }, icon('play'), 'Primary Action'),
      h('button', { type: 'button', class: 'btn btn-soft btn-sm', tabindex: '-1' }, 'Soft Action'),
      h('span', { class: 'chip accent' }, 'Active Tab'),
      h('span', { class: 'switch', role: 'presentation', 'aria-checked': 'true' })
    ),
    h('div', { class: 'progress', style: { marginTop: '0' } }, h('span', { style: { width: '68%', background: 'var(--accent)' } }))
  );

  function syncUi({ skipInput = null } = {}) {
    const r = currentReadouts();

    svCanvas.style.backgroundColor = `hsl(${state.h}, 100%, 50%)`;
    svThumb.style.left = `${state.s}%`;
    svThumb.style.top = `${100 - state.v}%`;
    svThumb.style.backgroundColor = r.hex;
    svCanvas.setAttribute('aria-valuenow', String(state.s));
    svCanvas.setAttribute('aria-valuetext', `Saturation ${state.s}%, Brightness ${state.v}%`);

    hueThumb.style.left = `${(state.h / 359) * 100}%`;
    hueThumb.style.backgroundColor = `hsl(${state.h}, 100%, 50%)`;
    hueTrack.setAttribute('aria-valuenow', String(state.h));

    liveSwatch.style.backgroundColor = r.hex;
    if (skipInput !== 'hex') {
      hexInput.value = r.hex.toUpperCase();
      hexInput.classList.remove('is-invalid');
    }
    if (skipInput !== 'rgb') rgbInput.value = r.rgbText;
    cmykVal.textContent = r.cmykText;
    if (skipInput !== 'hsv') hsvInput.value = r.hsvText;
    if (skipInput !== 'hsl') hslInput.value = r.hslText;

    for (const [id, btn] of presetBtns) {
      btn.setAttribute('aria-pressed', String(state.presetId === id));
    }

    if (state.presetId === 'palette') {
      previewAccent({ presetId: 'palette' });
      clampNote.hidden = true;
    } else if (state.presetId) {
      previewAccent({ presetId: state.presetId });
      clampNote.hidden = true;
    } else {
      previewAccent({ hex: r.hex });
      const check = deriveAccentTokens(r.hex, appliedTheme, getActiveSurfaceHex(appliedTheme));
      if (check.contrastClamped) {
        clampNote.textContent = `Contrast adjusted automatically for ${appliedTheme} mode readability (applied fill ${check.appliedAccent.toUpperCase()}).`;
        clampNote.hidden = false;
      } else {
        clampNote.hidden = true;
      }
    }
  }

  function resetToPaletteDefault() {
    const palId = getPalette();
    if (palId === DEFAULT_PALETTE) {
      selectPreset(DEFAULT_ACCENT);
      return;
    }
    const palette = getPaletteInfo(palId);
    const hex = palette.accent?.[appliedTheme] || palette.buttonBg?.[appliedTheme] || ACCENT_PRESETS[0][appliedTheme];
    const rgb = hexToRgb(hex);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    if (hsv.s > 0) state.h = hsv.h;
    state.s = hsv.s;
    state.v = hsv.v;
    state.exactHex = normalizeHex(hex);
    state.presetId = 'palette';
    syncUi();
  }

  function setFromRgb(rgb, { skipInput = null, exactHex = null } = {}) {
    const nextHsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    // Preserve hue if grayscale/black so hue slider does not snap unexpectedly during HEX/RGB typing.
    if (nextHsv.s > 0) state.h = nextHsv.h;
    state.s = nextHsv.s;
    state.v = nextHsv.v;
    state.exactHex = exactHex || rgbToHex(rgb.r, rgb.g, rgb.b);
    state.presetId = null;
    syncUi({ skipInput });
  }

  function selectPreset(presetId) {
    const preset = ACCENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const hex = appliedTheme === 'dark' ? preset.dark : preset.light;
    const rgb = hexToRgb(hex);
    const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
    if (hsv.s > 0) state.h = hsv.h;
    state.s = hsv.s;
    state.v = hsv.v;
    state.exactHex = normalizeHex(hex);
    state.presetId = preset.id;
    syncUi();
  }

  /* ---- Pointer dragging for 2D SV Canvas ---- */
  function attachDrag(el, onPoint) {
    let dragging = false;
    const handle = (event) => onPoint(event.clientX, event.clientY, el.getBoundingClientRect());
    el.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      dragging = true;
      el.focus();
      el.setPointerCapture?.(event.pointerId);
      handle(event);
    });
    el.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      handle(event);
    });
    const end = (event) => {
      if (!dragging) return;
      dragging = false;
      el.releasePointerCapture?.(event.pointerId);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  attachDrag(svCanvas, (x, y, rect) => {
    const { s, v } = canvasCoordsToSv(x, y, rect);
    state.s = s;
    state.v = v;
    state.exactHex = null;
    state.presetId = null;
    syncUi();
  });

  attachDrag(hueTrack, (x, _y, rect) => {
    state.h = sliderCoordToHue(x, rect);
    state.exactHex = null;
    state.presetId = null;
    syncUi();
  });

  /* ---- Keyboard access for canvas & hue bar ---- */
  svCanvas.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 10 : 2;
    let handled = true;
    if (event.key === 'ArrowLeft') state.s = clamp(state.s - step, 0, 100);
    else if (event.key === 'ArrowRight') state.s = clamp(state.s + step, 0, 100);
    else if (event.key === 'ArrowUp') state.v = clamp(state.v + step, 0, 100);
    else if (event.key === 'ArrowDown') state.v = clamp(state.v - step, 0, 100);
    else handled = false;
    if (!handled) return;
    event.preventDefault();
    state.exactHex = null;
    state.presetId = null;
    syncUi();
  });

  hueTrack.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 15 : 3;
    let handled = true;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') state.h = (state.h - step + 360) % 360;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') state.h = (state.h + step) % 360;
    else handled = false;
    if (!handled) return;
    event.preventDefault();
    state.exactHex = null;
    state.presetId = null;
    syncUi();
  });

  /* ---- Live text input handlers (HEX, RGB, HSV, HSL) ---- */
  hexInput.addEventListener('input', () => {
    const clean = normalizeHex(hexInput.value);
    if (!clean) {
      hexInput.classList.add('is-invalid');
      return;
    }
    hexInput.classList.remove('is-invalid');
    const rgb = hexToRgb(clean);
    if (rgb) setFromRgb(rgb, { skipInput: 'hex', exactHex: clean });
  });
  hexInput.addEventListener('blur', () => {
    const r = currentReadouts();
    hexInput.value = r.hex.toUpperCase();
    hexInput.classList.remove('is-invalid');
  });

  rgbInput.addEventListener('change', () => {
    const parsed = parseRgbText(rgbInput.value);
    if (parsed) setFromRgb(parsed, { skipInput: 'rgb' });
    else rgbInput.value = currentReadouts().rgbText;
  });

  hsvInput.addEventListener('change', () => {
    const parsed = parseHsvText(hsvInput.value);
    if (parsed) {
      state.h = parsed.h;
      state.s = parsed.s;
      state.v = parsed.v;
      state.exactHex = null;
      state.presetId = null;
      syncUi({ skipInput: 'hsv' });
    } else {
      hsvInput.value = currentReadouts().hsvText;
    }
  });

  hslInput.addEventListener('change', () => {
    const parsed = parseHslText(hslInput.value);
    if (parsed) {
      const rgb = hslToRgb(parsed.h, parsed.s, parsed.l);
      state.h = parsed.h;
      const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
      state.s = hsv.s;
      state.v = hsv.v;
      state.exactHex = rgbToHex(rgb.r, rgb.g, rgb.b);
      state.presetId = null;
      syncUi({ skipInput: 'hsl' });
    } else {
      hslInput.value = currentReadouts().hslText;
    }
  });

  const content = h(
    'div',
    { class: 'cp-root' },
    svCanvas,
    hueTrack,
    h('div', { class: 'cp-hex-row' }, liveSwatch, hexInput, copyBtn),
    h(
      'div',
      { class: 'cp-models' },
      h('div', { class: 'cp-model-box' }, h('span', { class: 'cp-model-label' }, 'RGB'), rgbInput),
      h('div', { class: 'cp-model-box' }, h('span', { class: 'cp-model-label' }, 'CMYK'), cmykVal),
      h('div', { class: 'cp-model-box' }, h('span', { class: 'cp-model-label' }, 'HSV'), hsvInput),
      h('div', { class: 'cp-model-box' }, h('span', { class: 'cp-model-label' }, 'HSL'), hslInput)
    ),
    clampNote,
    presetRow,
    previewCard
  );

  const resetBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-ghost',
      style: { marginRight: 'auto' },
      onClick: () => resetToPaletteDefault(),
    },
    icon('reset'),
    'Reset'
  );
  const cancelBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-secondary',
      onClick: () => dlg.close(),
    },
    'Cancel'
  );
  const applyBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-primary',
      onClick: () => {
        committed = true;
        if (state.presetId === 'palette' || (getPalette() === DEFAULT_PALETTE && state.presetId === DEFAULT_ACCENT)) {
          resetAccent();
        } else if (state.presetId) {
          setAccent(state.presetId);
        } else {
          const readouts = currentReadouts();
          setCustomAccent(readouts.hex);
        }
        dlg.close();
        toast('Accent color updated', { type: 'success' });
        onApplied?.();
      },
    },
    icon('check'),
    'Apply'
  );

  const dlg = openDialog({
    title: 'Customize Accent Color',
    size: 'md',
    content,
    actions: h('div', { class: 'dialog-actions' }, resetBtn, cancelBtn, applyBtn),
    onClose: () => {
      if (!committed) cancelAccentPreview();
    },
  });

  syncUi();
  return dlg;
}
