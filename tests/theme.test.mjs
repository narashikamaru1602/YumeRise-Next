/**
 * Theme & contrast-solver unit tests (Phase 3 Stage 3.1).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT,
  COLOR_PALETTES,
  DEFAULT_PALETTE,
  CUSTOMIZABLE_BUTTONS,
  normalizeHex,
  hexToRgb,
  rgbToHex,
  rgbToHsv,
  hsvToRgb,
  rgbToHsl,
  hslToRgb,
  rgbToCmyk,
  contrastRatio,
  deriveAccentTokens,
  evaluateButtonColor,
  getAccent,
  getCustomColor,
  setAccent,
  setCustomAccent,
  previewAccent,
  cancelAccentPreview,
  resetAccent,
  getPalette,
  setPalette,
  previewPalette,
  cancelPalettePreview,
  getButtonColors,
  setButtonColor,
  resetButtonColor,
  resetAllButtonColors,
  resetAppearance,
  setMode,
  getMode,
} from '../src/core/theme.js';

function installMockDomAndStorage(initial = {}) {
  const store = new Map(Object.entries(initial));
  const styleMap = new Map();
  const prevLs = globalThis.localStorage;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;

  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.document = {
    documentElement: {
      dataset: {},
      style: {
        setProperty: (k, v) => styleMap.set(k, v),
        getPropertyValue: (k) => styleMap.get(k) || '',
      },
    },
  };
  globalThis.window = {
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  };

  return {
    store,
    styleMap,
    restore: () => {
      if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
      if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
      if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    },
  };
}

test('color space conversions round-trip accurately across HEX, RGB, HSV, HSL, CMYK', () => {
  assert.equal(normalizeHex('#5B47E6'), '#5b47e6');
  assert.equal(normalizeHex('f0a'), '#ff00aa');
  assert.equal(normalizeHex('zzzzzz'), null);

  const rgb = hexToRgb('#5b47e6');
  assert.deepEqual(rgb, { r: 91, g: 71, b: 230 });
  assert.equal(rgbToHex(rgb.r, rgb.g, rgb.b), '#5b47e6');

  const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
  const backHsv = hsvToRgb(hsv.h, hsv.s, hsv.v);
  assert.ok(Math.abs(backHsv.r - rgb.r) <= 3);
  assert.ok(Math.abs(backHsv.g - rgb.g) <= 3);
  assert.ok(Math.abs(backHsv.b - rgb.b) <= 3);

  const hsl = rgbToHsl(rgb.r, rgb.g, rgb.b);
  const backHsl = hslToRgb(hsl.h, hsl.s, hsl.l);
  assert.ok(Math.abs(backHsl.r - rgb.r) <= 3);

  assert.deepEqual(rgbToCmyk(0, 0, 0), { c: 0, m: 0, y: 0, k: 100 });
  assert.deepEqual(rgbToCmyk(255, 255, 255), { c: 0, m: 0, y: 0, k: 0 });
  const cmyk = rgbToCmyk(255, 0, 0);
  assert.deepEqual(cmyk, { c: 0, m: 100, y: 100, k: 0 });
});

test('deriveAccentTokens guarantees >= 4.5:1 button and link contrast across all presets and edge colors', () => {
  const candidates = [
    ...ACCENT_PRESETS.flatMap((p) => [p.light, p.dark]),
    '#000000',
    '#ffffff',
    '#ffff00',
    '#00ffff',
    '#ff0000',
    '#9ca3af',
    '#10b981',
  ];

  for (const mode of ['light', 'dark']) {
    const surface = mode === 'dark' ? '#14171f' : '#ffffff';
    for (const hex of candidates) {
      const derived = deriveAccentTokens(hex, mode);
      const t = derived.tokens;
      const btnContrast = contrastRatio(t['--accent-contrast'], t['--accent']);
      const hoverContrast = contrastRatio(t['--accent-contrast'], t['--accent-hover']);
      const inkSurfaceContrast = contrastRatio(t['--accent-ink'], surface);
      assert.ok(btnContrast >= 4.5, `${mode} ${hex} button contrast ${btnContrast.toFixed(2)} < 4.5`);
      assert.ok(hoverContrast >= 4.5, `${mode} ${hex} hover contrast ${hoverContrast.toFixed(2)} < 4.5`);
      assert.ok(inkSurfaceContrast >= 4.5, `${mode} ${hex} ink contrast ${inkSurfaceContrast.toFixed(2)} < 4.5`);
      assert.ok(contrastRatio(t['--accent'], surface) >= 1.5, `${mode} ${hex} fill invisible on surface`);
    }
  }
});

test('theme engine defaults to indigo, preserves rose/graphite, and rolls back cancelled previews', () => {
  const env = installMockDomAndStorage();
  try {
    // Fresh install defaults to Studio Indigo.
    assert.equal(getAccent(), DEFAULT_ACCENT);
    assert.equal(getAccent(), 'indigo');

    // Existing saved preferences ('rose', 'graphite') remain valid and preserved.
    env.store.set('yrn.accent', 'rose');
    assert.equal(getAccent(), 'rose');
    env.store.set('yrn.accent', 'graphite');
    assert.equal(getAccent(), 'graphite');

    // Set persisted custom color in light mode.
    setMode('light');
    assert.equal(getMode(), 'light');
    assert.equal(setCustomAccent('#0f766e'), true);
    assert.equal(getAccent(), 'custom');
    assert.equal(getCustomColor(), '#0f766e');
    assert.ok(env.store.get('yrn.accentCache.light'), 'caches CSS vars for zero-flash startup');
    const appliedFill = env.styleMap.get('--accent');

    // Live preview updates CSS vars WITHOUT mutating localStorage.
    previewAccent({ hex: '#be123c' });
    assert.notEqual(env.styleMap.get('--accent'), appliedFill);
    assert.equal(env.store.get('yrn.accentCustom'), '#0f766e');

    // Cancelling restores persisted accent CSS vars cleanly.
    cancelAccentPreview();
    assert.equal(env.styleMap.get('--accent'), appliedFill);

    // Preset selection clears preview and persists; Reset restores Studio Indigo.
    setAccent('teal');
    assert.equal(getAccent(), 'teal');
    resetAccent();
    assert.equal(getAccent(), 'indigo');
    assert.equal(env.store.has('yrn.accentCustom'), false);
  } finally {
    env.restore();
  }
});


test('Stage 3.4: colorPicker coordinate, readout, and RGB/HSV/HSL parser helpers stay synchronized', async () => {
  const {
    canvasCoordsToSv,
    sliderCoordToHue,
    computeColorReadouts,
    parseRgbText,
    parseHsvText,
    parseHslText,
  } = await import('../src/ui/colorPicker.js');

  const rect = { left: 100, top: 50, width: 200, height: 100 };
  assert.deepEqual(canvasCoordsToSv(100, 50, rect), { s: 0, v: 100 });
  assert.deepEqual(canvasCoordsToSv(300, 150, rect), { s: 100, v: 0 });
  assert.deepEqual(canvasCoordsToSv(200, 100, rect), { s: 50, v: 50 });
  assert.deepEqual(canvasCoordsToSv(50, 10, rect), { s: 0, v: 100 }, 'clamps out-of-bounds drag');

  assert.equal(sliderCoordToHue(100, rect), 0);
  assert.equal(sliderCoordToHue(300, rect), 359);
  assert.equal(sliderCoordToHue(200, rect), 180);

  const red = computeColorReadouts(0, 100, 100);
  assert.equal(red.hex, '#ff0000');
  assert.equal(red.rgbText, '255, 0, 0');
  assert.equal(red.cmykText, '0%, 100%, 100%, 0%');
  assert.equal(red.hsvText, '0°, 100%, 100%');
  assert.equal(red.hslText, '0°, 100%, 50%');

  const black = computeColorReadouts(240, 0, 0);
  assert.equal(black.hex, '#000000');
  assert.equal(black.cmykText, '0%, 0%, 0%, 100%');

  assert.deepEqual(parseRgbText('91, 71, 230'), { r: 91, g: 71, b: 230 });
  assert.equal(parseRgbText('300, 0, 0'), null);
  assert.deepEqual(parseHsvText('248°, 69%, 90%'), { h: 248, s: 69, v: 90 });
  assert.equal(parseHsvText('248, 120, 90'), null);
  assert.deepEqual(parseHslText('248°, 76%, 59%'), { h: 248, s: 76, l: 59 });
  assert.equal(parseHslText('400, 50, 50'), null);
});


test('Stage 3.5: openColorPickerDialog supports live preview, Cancel rollback, Copy HEX, Apply persistence, and startup restore', async () => {
  class MockClassList {
    constructor(node) { this.node = node; }
    add(...cls) { cls.forEach((c) => c && this.node._classSet.add(c)); }
    remove(...cls) { cls.forEach((c) => this.node._classSet.delete(c)); }
    toggle(c, force) {
      const next = force === undefined ? !this.node._classSet.has(c) : Boolean(force);
      if (next) this.node._classSet.add(c); else this.node._classSet.delete(c);
      return next;
    }
    contains(c) { return this.node._classSet.has(c); }
  }
  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.attrs = {};
      this.style = {
        setProperty: (k, v) => { this._vars = this._vars || new Map(); this._vars.set(k, v); },
        getPropertyValue: (k) => this._vars?.get(k) || '',
      };
      this.dataset = {};
      this.listeners = {};
      this._classSet = new Set();
      this.classList = new MockClassList(this);
      this.value = '';
      this.textContent = '';
      this.parentNode = null;
      this.isConnected = true;
    }
    get className() { return [...this._classSet].join(' '); }
    set className(v) { this._classSet = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'class') this.className = v;
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener() {}
    appendChild(child) {
      if (child && typeof child === 'object') child.parentNode = this;
      this.children.push(child);
      return child;
    }
    append(...items) { items.forEach((x) => this.appendChild(x)); }
    replaceChildren(...items) { this.children = []; this.append(...items); }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
    }
    focus() {}
    select() {}
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) {
      const out = [];
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        for (const c of n.children || []) {
          if (cls && c.classList?.contains(cls)) out.push(c);
          else if (!cls && c.tagName === sel.toUpperCase()) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 100 }; }
  }

  const findOne = (node, pred) => {
    if (!node || typeof node !== 'object') return null;
    if (pred(node)) return node;
    for (const c of node.children || []) {
      const hit = findOne(c, pred);
      if (hit) return hit;
    }
    return null;
  };
  const trigger = (el, type, ev = {}) => {
    for (const fn of el.listeners[type] || []) fn({ preventDefault: () => {}, stopPropagation: () => {}, ...ev });
  };

  const store = new Map();
  const rootStyleVars = new Map();
  const prevLs = globalThis.localStorage;
  const prevDoc = globalThis.document;
  const prevNode = globalThis.Node;
  const prevWin = globalThis.window;
  const prevNav = globalThis.navigator;

  const dialogRoot = new FakeEl('div');
  const appEl = new FakeEl('div');
  const bodyEl = new FakeEl('body');
  const docEl = {
    dataset: {},
    style: {
      setProperty: (k, v) => rootStyleVars.set(k, v),
      getPropertyValue: (k) => rootStyleVars.get(k) || '',
    },
  };

  let copiedHex = '';
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  globalThis.Node = FakeEl;
  globalThis.document = {
    documentElement: docEl,
    body: bodyEl,
    activeElement: null,
    createElement: (tag) => new FakeEl(tag),
    createTextNode: (text) => String(text),
    getElementById: (id) => (id === 'dialog-root' ? dialogRoot : id === 'app' ? appEl : null),
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  globalThis.window = {
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText: async (txt) => { copiedHex = txt; } } },
    configurable: true,
  });

  try {
    const { initTheme } = await import('../src/core/theme.js');
    const { openColorPickerDialog } = await import('../src/ui/colorPicker.js');

    setMode('light');
    setAccent('teal');
    const savedTealAccent = rootStyleVars.get('--accent');

    // Open picker -> type a custom HEX -> verify live preview does NOT write localStorage.
    let appliedCount = 0;
    const dlg1 = openColorPickerDialog({ onApplied: () => { appliedCount += 1; } });
    const hexIn = findOne(dlg1.element, (n) => n.classList?.contains('cp-hex-input'));
    hexIn.value = '#c026d3';
    trigger(hexIn, 'input');

    assert.notEqual(rootStyleVars.get('--accent'), savedTealAccent, 'live preview updates CSS var');
    assert.equal(store.get('yrn.accent'), 'teal', 'localStorage unchanged prior to Apply');
    assert.equal(store.has('yrn.accentCustom'), false);

    // Click Copy HEX -> clipboard receives exact uppercase hex.
    const copyBtn = findOne(dlg1.element, (n) => n.attrs?.['aria-label'] === 'Copy HEX code');
    await copyBtn.listeners.click[0]();
    assert.equal(copiedHex, '#C026D3');

    // Click Cancel -> restores persisted Teal accent CSS var.
    const cancelBtn = findOne(dlg1.element, (n) => n.children?.includes('Cancel'));
    cancelBtn.listeners.click[0]();
    assert.equal(rootStyleVars.get('--accent'), savedTealAccent, 'Cancel restores previous accent');
    assert.equal(appliedCount, 0);

    // Re-open -> pick custom color via keyboard Hue/SV + Apply -> persists & survives restart (initTheme).
    const dlg2 = openColorPickerDialog({ onApplied: () => { appliedCount += 1; } });
    const hexIn2 = findOne(dlg2.element, (n) => n.classList?.contains('cp-hex-input'));
    hexIn2.value = '#0284c7';
    trigger(hexIn2, 'input');
    const expectedSkyAccent = rootStyleVars.get('--accent');

    const applyBtn = findOne(dlg2.element, (n) => n.children?.includes('Apply'));
    applyBtn.listeners.click[0]();
    assert.equal(appliedCount, 1);
    assert.equal(store.get('yrn.accent'), 'custom');
    assert.equal(store.get('yrn.accentCustom'), '#0284c7');

    // Simulate fresh boot restoring persisted custom accent.
    rootStyleVars.clear();
    initTheme();
    assert.equal(rootStyleVars.get('--accent'), expectedSkyAccent);
    assert.equal(docEl.dataset.accent, 'custom');

    // Reset + Apply restores Studio Indigo default.
    const dlg3 = openColorPickerDialog();
    const resetBtn = findOne(dlg3.element, (n) => n.children?.includes('Reset'));
    resetBtn.listeners.click[0]();
    findOne(dlg3.element, (n) => n.children?.includes('Apply')).listeners.click[0]();
    assert.equal(getAccent(), 'indigo');
    assert.equal(store.has('yrn.accentCustom'), false);
  } finally {
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevNode === undefined) delete globalThis.Node; else globalThis.Node = prevNode;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
    if (prevNav === undefined) delete globalThis.navigator; else Object.defineProperty(globalThis, 'navigator', { value: prevNav, configurable: true });
  }
});

test('Phase 3 Final: built-in palettes preserve exact supplied HEX values and accessible Light/Dark contrast', () => {
  const dusty = COLOR_PALETTES.find((p) => p.id === 'dusty-purple');
  const forest = COLOR_PALETTES.find((p) => p.id === 'forest-cream');
  const navy = COLOR_PALETTES.find((p) => p.id === 'navy-sand');

  assert.equal(dusty.exactColors.charcoal, '#2B2B2E');
  assert.equal(dusty.exactColors.primary, '#6B5B7B');
  assert.equal(dusty.exactColors.secondary, '#F2C14E');
  assert.equal(dusty.dark['--bg'], '#2B2B2E');
  assert.equal(dusty.light['--text'], '#2B2B2E');
  assert.equal(dusty.roles.dark['--btn-primary-bg'], '#F2C14E');
  assert.equal(dusty.roles.light['--focus-ring-fill'], '#6B5B7B');

  assert.equal(forest.exactColors.forest, '#2F4A3A');
  assert.equal(forest.exactColors.cream, '#F3E8D0');
  assert.equal(forest.surfaces.light, '#2F4A3A');
  assert.equal(forest.light['--bg'], '#F3E8D0');
  assert.equal(forest.dark['--text'], '#F3E8D0');
  assert.equal(forest.roles.light['--btn-primary-bg'], '#C46858');
  assert.equal(forest.roles.dark['--btn-primary-bg'], '#C46858');

  assert.equal(navy.exactColors.navy, '#1B2B4A');
  assert.equal(navy.exactColors.sand, '#E8DCC5');
  assert.equal(navy.light['--bg'], '#E8DCC5');
  assert.equal(navy.light['--text'], '#1B2B4A');
  assert.equal(navy.dark['--bg'], '#1B2B4A');
  assert.equal(navy.roles.dark['--focus-ring-fill'], '#E8DCC5');
  assert.equal(navy.roles.dark['--btn-primary-bg'], '#D97736');

  for (const pal of [dusty, forest, navy]) {
    for (const mode of ['light', 'dark']) {
      const surface = pal.surfaces[mode];
      const text = pal[mode]['--text'];
      assert.ok(contrastRatio(text, surface) >= 4.5, `${pal.id} ${mode} surface/text AA contrast`);
      const btnBg = pal.roles[mode]['--btn-primary-bg'];
      const btnFg = pal.roles[mode]['--btn-primary-fg'];
      assert.ok(contrastRatio(btnFg, btnBg) >= 4.5, `${pal.id} ${mode} primary button AA contrast`);
      for (const sbKey of [
        '--sidebar-bg',
        '--sidebar-border',
        '--sidebar-shadow',
        '--sidebar-text',
      ]) {
        assert.ok(typeof pal[mode][sbKey] === 'string' && pal[mode][sbKey].length > 0, `${pal.id} ${mode} defines ${sbKey}`);
      }
      for (const sbRoleKey of [
        '--sidebar-active-bg',
        '--sidebar-active-fg',
        '--sidebar-indicator',
      ]) {
        assert.ok(typeof pal.roles[mode][sbRoleKey] === 'string' && pal.roles[mode][sbRoleKey].length > 0, `${pal.id} ${mode} defines ${sbRoleKey}`);
      }
      assert.notEqual(pal[mode]['--sidebar-bg'], pal[mode]['--bg'], `${pal.id} ${mode} sidebar distinct from --bg`);
      const activeBg = pal.roles[mode]['--sidebar-active-bg'];
      const activeFg = pal.roles[mode]['--sidebar-active-fg'];
      if (activeBg.startsWith('#') && activeFg.startsWith('#')) {
        assert.ok(
          contrastRatio(activeFg, activeBg) >= 4.5,
          `${pal.id} ${mode} active sidebar item AA contrast`,
        );
      }
      if (pal.id === 'dusty-purple' || pal.id === 'forest-cream') {
        assert.ok(
          typeof pal[mode]['--workspace-bg'] === 'string' && pal[mode]['--workspace-bg'].includes('to bottom right'),
          `${pal.id} ${mode} uses top-right-to-bottom-left diagonal gradient`,
        );
        assert.ok(pal[mode]['--glass-glow-border'] && pal[mode]['--glass-glow-shadow'], `${pal.id} ${mode} defines glowing glass boundaries`);
        assert.notEqual(pal[mode]['--text'].toLowerCase(), '#ffffff', `${pal.id} ${mode} avoids pure white primary text`);
        assert.ok(pal[mode]['--heading-color'] && pal[mode]['--bg-heading'], `${pal.id} ${mode} defines accent heading tokens`);
      }
    }
  }
  assert.ok(dusty.dark['--workspace-bg'].includes('#2B2B2E') && dusty.dark['--workspace-bg'].includes('#6B5B7B'));
  assert.equal(dusty.dark['--heading-color'], '#F2C14E');
  assert.ok(forest.light['--workspace-bg'].includes('#F3E8D0') && forest.light['--workspace-bg'].includes('#2F4A3A'));
  assert.ok(forest.dark['--workspace-bg'].includes('#F3E8D0') && forest.dark['--workspace-bg'].includes('#2F4A3A'));
  assert.equal(forest.light['--bg-heading'], '#C46858');
});

test('Phase 3 Final: evaluateButtonColor flags poor contrast and derives accessible hover/active states', () => {
  const autoDiag = evaluateButtonColor('#1b2b4a', null, '#f5efe2');
  assert.equal(autoDiag.effectiveText, '#ffffff');
  assert.equal(autoDiag.poorTextContrast, false);
  assert.ok(autoDiag.textContrastRatio >= 10);
  assert.notEqual(autoDiag.hover, '#1b2b4a');
  assert.notEqual(autoDiag.active, autoDiag.hover);

  const poorDiag = evaluateButtonColor('#ffffff', '#f2c14e', '#f6f7f9');
  assert.equal(poorDiag.poorTextContrast, true);
  assert.ok(poorDiag.textContrastRatio < 4.5);
  assert.equal(poorDiag.suggestedText, '#0c0e12');
  assert.ok(poorDiag.suggestedRatio >= 15);
  assert.equal(poorDiag.lowSurfaceContrast, true);
});

test('Phase 3 Final: palette switching, button customization DOM dialog, compatibility, and resetAppearance', async () => {
  class MockClassList {
    constructor(node) { this.node = node; }
    add(...cls) { cls.forEach((c) => c && this.node._classSet.add(c)); }
    remove(...cls) { cls.forEach((c) => this.node._classSet.delete(c)); }
    toggle(c, force) {
      const next = force === undefined ? !this.node._classSet.has(c) : Boolean(force);
      if (next) this.node._classSet.add(c); else this.node._classSet.delete(c);
      return next;
    }
    contains(c) { return this.node._classSet.has(c); }
  }
  class FakeEl {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.attrs = {};
      this.style = {
        setProperty: (k, v) => { this._vars = this._vars || new Map(); this._vars.set(k, v); },
        getPropertyValue: (k) => this._vars?.get(k) || '',
      };
      this.dataset = {};
      this.listeners = {};
      this._classSet = new Set();
      this.classList = new MockClassList(this);
      this.value = '';
      this.textContent = '';
      this.parentNode = null;
      this.isConnected = true;
    }
    get className() { return [...this._classSet].join(' '); }
    set className(v) { this._classSet = new Set(String(v || '').split(/\s+/).filter(Boolean)); }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'class') this.className = v;
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    removeAttribute(k) { delete this.attrs[k]; }
    addEventListener(type, fn) { (this.listeners[type] ||= []).push(fn); }
    removeEventListener() {}
    appendChild(child) {
      if (child && typeof child === 'object') child.parentNode = this;
      this.children.push(child);
      return child;
    }
    append(...items) { items.forEach((x) => this.appendChild(x)); }
    replaceChildren(...items) { this.children = []; this.append(...items); }
    remove() {
      if (this.parentNode) {
        this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      }
    }
    focus() {}
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    querySelectorAll(sel) {
      const out = [];
      const cls = sel.startsWith('.') ? sel.slice(1) : null;
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        for (const c of n.children || []) {
          if (cls && c.classList?.contains(cls)) out.push(c);
          else if (!cls && c.tagName === sel.toUpperCase()) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
  }
  const findOne = (node, pred) => {
    if (!node || typeof node !== 'object') return null;
    if (pred(node)) return node;
    for (const c of node.children || []) {
      const hit = findOne(c, pred);
      if (hit) return hit;
    }
    return null;
  };
  const trigger = (el, type) => {
    for (const fn of el.listeners[type] || []) fn({ preventDefault: () => {}, stopPropagation: () => {} });
  };

  const store = new Map();
  const rootStyleVars = new Map();
  const prevLs = globalThis.localStorage;
  const prevDoc = globalThis.document;
  const prevNode = globalThis.Node;
  const prevWin = globalThis.window;

  const dialogRoot = new FakeEl('div');
  const appEl = new FakeEl('div');
  const bodyEl = new FakeEl('body');
  const docEl = {
    dataset: {},
    style: {
      setProperty: (k, v) => rootStyleVars.set(k, v),
      removeProperty: (k) => rootStyleVars.delete(k),
      getPropertyValue: (k) => rootStyleVars.get(k) || '',
    },
  };

  try {
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    };
    globalThis.Node = FakeEl;
    globalThis.document = {
      documentElement: docEl,
      body: bodyEl,
      activeElement: null,
      createElement: (tag) => new FakeEl(tag),
      createTextNode: (t) => String(t),
      getElementById: (id) => (id === 'dialog-root' ? dialogRoot : id === 'app' ? appEl : null),
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    globalThis.window = {
      matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    };

    const { initTheme } = await import('../src/core/theme.js');
    const { openButtonCustomizerDialog } = await import('../src/ui/buttonCustomizer.js');

    // Backward compatibility: older install has only yrn.theme + yrn.accent.
    store.set('yrn.theme', 'dark');
    store.set('yrn.accent', 'rose');
    initTheme();
    assert.equal(getMode(), 'dark');
    assert.equal(getAccent(), 'rose');
    assert.equal(getPalette(), DEFAULT_PALETTE);
    assert.deepEqual(getButtonColors(), {});
    assert.equal(store.has('yrn.palette'), false, 'startup does not overwrite or inject missing preferences');

    // Previewing a palette updates live tokens then Cancel restores persisted state.
    setMode('light');
    previewPalette('forest-cream');
    assert.equal(docEl.dataset.palette, 'forest-cream');
    assert.equal(rootStyleVars.get('--bg'), '#F3E8D0');
    cancelPalettePreview();
    assert.equal(docEl.dataset.palette, 'default');
    assert.equal(rootStyleVars.has('--bg'), false);

    // Customizing a button via openButtonCustomizerDialog (live preview + poor contrast warning + Apply).
    const saveDef = CUSTOMIZABLE_BUTTONS.find((b) => b.id === 'save');
    const dlg = openButtonCustomizerDialog(saveDef);
    const bgIn = findOne(dlg.element, (n) => n.attrs?.['aria-label'] === 'Background HEX code for Save');
    const customTextRadio = findOne(dlg.element, (n) => n.children?.includes('Custom text'));
    bgIn.value = '#ffffff';
    trigger(bgIn, 'input');
    customTextRadio.listeners.click[0]();
    const txtIn = findOne(dlg.element, (n) => n.attrs?.['aria-label'] === 'Text HEX code for Save');
    txtIn.value = '#f2c14e';
    trigger(txtIn, 'input');
    const warning = findOne(dlg.element, (n) => n.classList?.contains('bc-warning'));
    assert.equal(warning.hidden, false, 'poor text contrast triggers warning');
    assert.equal(rootStyleVars.get('--btn-save-bg'), '#ffffff', 'live preview updates CSS variable prior to Apply');
    assert.equal(Object.keys(getButtonColors()).length, 0, 'localStorage untouched prior to Apply');

    // Use accessible recommendation button, then Apply.
    const fixBtn = findOne(warning, (n) => n.tagName === 'BUTTON');
    fixBtn.listeners.click[0]();
    assert.equal(rootStyleVars.get('--btn-save-fg'), '#0c0e12');
    findOne(dlg.element, (n) => n.children?.includes('Apply')).listeners.click[0]();
    assert.deepEqual(getButtonColors().save, { bg: '#ffffff', text: '#0c0e12' });

    // Switching palette preserves saved custom button colors and updates palette colors cleanly.
    setPalette('navy-sand');
    assert.equal(getPalette(), 'navy-sand');
    assert.equal(rootStyleVars.get('--bg'), '#E8DCC5');
    assert.equal(rootStyleVars.get('--accent'), '#1b2b4a');
    assert.equal(rootStyleVars.get('--btn-primary-bg'), '#D97736');
    assert.deepEqual(getButtonColors().save, { bg: '#ffffff', text: '#0c0e12' });
    assert.equal(rootStyleVars.get('--btn-save-bg'), '#ffffff');

    // Restart preserves palette + button colors.
    rootStyleVars.clear();
    initTheme();
    assert.equal(docEl.dataset.palette, 'navy-sand');
    assert.equal(rootStyleVars.get('--btn-save-bg'), '#ffffff');

    // Reset single button, then Reset all, then Reset Appearance.
    setButtonColor('add-task', { bg: '#2f4a3a', text: null });
    assert.equal(Object.keys(getButtonColors()).length, 2);
    resetButtonColor('save');
    assert.equal(getButtonColors().save, undefined);
    assert.equal(rootStyleVars.has('--btn-save-bg'), false);
    assert.equal(getButtonColors()['add-task'].bg, '#2f4a3a');

    resetAppearance();
    assert.equal(getPalette(), DEFAULT_PALETTE);
    assert.equal(getAccent(), DEFAULT_ACCENT);
    assert.deepEqual(getButtonColors(), {});
    assert.equal(docEl.dataset.palette, 'default');

    // Audit fix: Color Picker Reset restores active palette default cleanly without Studio Indigo mismatch.
    const { openColorPickerDialog } = await import('../src/ui/colorPicker.js');
    setPalette('dusty-purple');
    setCustomAccent('#1d4ed8');
    assert.equal(getAccent(), 'custom');

    const cpDlg1 = openColorPickerDialog();
    findOne(cpDlg1.element, (n) => n.tagName === 'BUTTON' && n.children?.includes('Reset')).listeners.click[0]();
    assert.equal(docEl.dataset.accent, 'palette', 'Reset previews active palette default accent');
    assert.equal(rootStyleVars.get('--btn-primary-bg'), '#F2C14E', 'Reset preview keeps Dusty Purple Gold CTA');
    // Cancel discards Reset preview and restores persisted custom accent.
    findOne(cpDlg1.element, (n) => n.tagName === 'BUTTON' && n.children?.includes('Cancel')).listeners.click[0]();
    assert.equal(getAccent(), 'custom');
    assert.equal(docEl.dataset.accent, 'custom');

    // Reset + Apply on Forest & Cream commits palette default cleanly and keeps Coral swatch dot.
    setPalette('forest-cream');
    setMode('light');
    setCustomAccent('#0f766e');
    const cpDlg2 = openColorPickerDialog();
    findOne(cpDlg2.element, (n) => n.tagName === 'BUTTON' && n.children?.includes('Reset')).listeners.click[0]();
    assert.equal(rootStyleVars.get('--settings-dot-bg'), '#C46858');
    findOne(cpDlg2.element, (n) => n.tagName === 'BUTTON' && n.children?.includes('Apply')).listeners.click[0]();
    assert.equal(getAccent(), 'palette');
    assert.equal(docEl.dataset.accent, 'palette');
    assert.equal(rootStyleVars.get('--filter-active-bg'), '#2F4A3A');
    assert.equal(rootStyleVars.get('--banner-fg'), '#F3E8D0');

    // Explicit Studio Indigo selection + Apply on non-default palette commits indigo intentionally.
    const cpDlg3 = openColorPickerDialog();
    const indigoBtn = findOne(
      cpDlg3.element,
      (n) => n.tagName === 'BUTTON' && n.children?.includes('Studio Indigo'),
    );
    indigoBtn.listeners.click[0]();
    findOne(cpDlg3.element, (n) => n.tagName === 'BUTTON' && n.children?.includes('Apply')).listeners.click[0]();
    assert.equal(getAccent(), 'indigo');
    assert.equal(getPalette(), 'forest-cream');

    resetAppearance();
  } finally {
    if (prevLs === undefined) delete globalThis.localStorage; else globalThis.localStorage = prevLs;
    if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    if (prevNode === undefined) delete globalThis.Node; else globalThis.Node = prevNode;
    if (prevWin === undefined) delete globalThis.window; else globalThis.window = prevWin;
  }
});

test('Phase 3 Audit Fixes: composited WCAG AA contrast across diagonal splits, banners, filter chips & swatches', () => {
  const parseCol = (str) => {
    if (!str) return null;
    const s = str.trim();
    if (s.startsWith('#')) {
      const rgb = hexToRgb(s);
      return rgb ? [rgb.r, rgb.g, rgb.b, 1] : null;
    }
    const rx = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    return rx ? [Number(rx[1]), Number(rx[2]), Number(rx[3]), rx[4] === undefined ? 1 : Number(rx[4])] : null;
  };
  const compositeOver = (fgStr, bgHex) => {
    const f = parseCol(fgStr);
    const b = hexToRgb(bgHex);
    if (!f || !b) return null;
    const a = f[3];
    return rgbToHex(
      Math.round(f[0] * a + b.r * (1 - a)),
      Math.round(f[1] * a + b.g * (1 - a)),
      Math.round(f[2] * a + b.b * (1 - a)),
    );
  };

  const defaults = {
    light: {
      '--bg': '#f6f7f9',
      '--surface': 'rgba(255,255,255,0.84)',
      '--sidebar-bg': 'rgba(232,236,243,0.90)',
      '--text': '#111827',
      '--text-secondary': '#4b5563',
      '--text-muted': '#5f6978',
      '--bg-text': '#111827',
      '--bg-heading': '#111827',
      '--bg-heading-sm': '#5f6978',
      '--heading-color': '#111827',
      '--accent-ink': '#4f3ed6',
      '--bubble-bg': 'rgba(91,71,230,0.11)',
      '--bubble-fg': '#4f3ed6',
      '--filter-active-bg': 'rgba(91,71,230,0.11)',
      '--filter-active-fg': '#4f3ed6',
      '--banner-bg': '#fffbeb',
      '--banner-fg': '#111827',
      '--sidebar-active-bg': 'rgba(91,71,230,0.11)',
      '--sidebar-active-fg': '#4f3ed6',
    },
    dark: {
      '--bg': '#0c0e12',
      '--surface': 'rgba(25,30,42,0.78)',
      '--sidebar-bg': 'rgba(7,8,12,0.92)',
      '--text': '#f3f4f6',
      '--text-secondary': '#a1a9b8',
      '--text-muted': '#8a94a6',
      '--bg-text': '#f3f4f6',
      '--bg-heading': '#f3f4f6',
      '--bg-text-muted': '#8a94a6',
      '--bg-heading-sm': '#8a94a6',
      '--heading-color': '#f3f4f6',
      '--accent-ink': '#a59bff',
      '--bubble-bg': 'rgba(139,126,255,0.14)',
      '--bubble-fg': '#a59bff',
      '--filter-active-bg': 'rgba(139,126,255,0.14)',
      '--filter-active-fg': '#a59bff',
      '--banner-bg': 'rgba(251,191,36,0.14)',
      '--banner-fg': '#f3f4f6',
      '--sidebar-active-bg': 'rgba(139,126,255,0.14)',
      '--sidebar-active-fg': '#a59bff',
    },
  };

  for (const pal of COLOR_PALETTES) {
    for (const mode of ['light', 'dark']) {
      const derivedAccent = deriveAccentTokens(pal.accent[mode], mode, pal.surfaces[mode]).tokens;
      const t = { ...defaults[mode], ...pal[mode], ...derivedAccent, ...(pal.roles?.[mode] || {}) };
      if (!pal.roles?.[mode]?.['--filter-active-bg']) {
        t['--filter-active-bg'] = derivedAccent['--accent-soft'];
        t['--filter-active-fg'] = derivedAccent['--accent-ink'];
      }
      const bgs = [t['--bg'], ...((t['--workspace-bg'] || '').match(/#[0-9a-fA-F]{6}/g) || [])];
      const uniqueBgs = [...new Set(bgs.map((h) => normalizeHex(h)).filter(Boolean))];

      for (const diag of uniqueBgs) {
        const surf = compositeOver(t['--surface'], diag);
        assert.ok(contrastRatio(t['--heading-color'], surf) >= 4.5, `${pal.id} ${mode} heading on ${diag}`);
        assert.ok(contrastRatio(t['--text'], surf) >= 4.5, `${pal.id} ${mode} text on ${diag}`);
        assert.ok(contrastRatio(t['--text-secondary'], surf) >= 4.5, `${pal.id} ${mode} secondary on ${diag}`);
        assert.ok(contrastRatio(t['--text-muted'], surf) >= 4.5, `${pal.id} ${mode} muted on ${diag}`);
        assert.ok(contrastRatio(t['--accent-ink'], surf) >= 4.5, `${pal.id} ${mode} accent-ink on ${diag}`);
        const bubbleSurf = compositeOver(t['--bubble-bg'], surf);
        assert.ok(contrastRatio(t['--bubble-fg'], bubbleSurf) >= 4.5, `${pal.id} ${mode} bubble on ${diag}`);
      }

      const sb = compositeOver(t['--sidebar-bg'], t['--bg']);
      assert.ok(contrastRatio(t['--sidebar-text'] || t['--text'], sb) >= 4.5, `${pal.id} ${mode} sidebar text`);
      assert.ok(contrastRatio(t['--sidebar-text-muted'] || t['--text-muted'], sb) >= 4.5, `${pal.id} ${mode} sidebar muted`);
      const sbActiveBg = compositeOver(t['--sidebar-active-bg'], sb);
      assert.ok(contrastRatio(t['--sidebar-active-fg'], sbActiveBg) >= 4.5, `${pal.id} ${mode} sidebar active`);

      assert.ok(contrastRatio(t['--bg-heading'], t['--bg']) >= 3.0, `${pal.id} ${mode} large heading on bg`);
      const bgHeadingSm = pal[mode]['--bg-heading-sm'] || pal.roles?.[mode]?.['--bg-heading-sm'] || t['--bg-text-muted'] || t['--text-muted'];
      assert.ok(contrastRatio(bgHeadingSm, t['--bg']) >= 4.5, `${pal.id} ${mode} small heading on bg`);

      const filterBg = compositeOver(t['--filter-active-bg'], t['--bg']);
      assert.ok(contrastRatio(t['--filter-active-fg'], filterBg) >= 4.5, `${pal.id} ${mode} active filter chip`);

      const bannerBg = compositeOver(t['--banner-bg'], t['--bg']);
      assert.ok(contrastRatio(t['--banner-fg'], bannerBg) >= 4.5, `${pal.id} ${mode} warning banner`);
    }
  }

  const forest = COLOR_PALETTES.find((p) => p.id === 'forest-cream');
  assert.equal(forest.roles.light['--settings-dot-bg'], '#C46858');
  assert.equal(forest.roles.dark['--settings-dot-bg'], '#C46858');
});
