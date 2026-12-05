/**
 * YumeRise Next — application entry point.
 *
 * Builds the Soft Minimal collapsible left sidebar shell (248px expanded,
 * 68px collapsed, state persisted locally) paired with a slim top utility
 * bar, wires the hash router, theme engine, keyboard shortcuts, and bridge.
 */

import './styles/tokens.css';
import './styles/base.css';
import './styles/shell.css';
import './styles/components.css';
import './styles/views.css';
import './styles/progress.css';

import { h, must } from './core/dom.js';
import { icon, brandLogo } from './core/icons.js';
import { initTheme, toggle as toggleTheme, getApplied, onThemeChange } from './core/theme.js';
import { startRouter, route, navigate, registerNavListener } from './core/router.js';
import { initNative } from './native/bridge.js';

import { homeView } from './views/home.js';
import { tasksView } from './views/tasks.js';
import { focusView } from './views/focus.js';
import { planView } from './views/plan.js';
import { progressView } from './views/progress.js';
import { settingsView } from './views/settings.js';

/* ---------------- Navigation model ---------------- */

const SIDEBAR_KEY = 'yrn.sidebarCollapsed';

const NAV_SECTIONS = [
  {
    label: 'Workspace',
    items: [
      { key: 'home', label: 'Home', iconName: 'home', shortcut: '1' },
      { key: 'tasks', label: 'Tasks', iconName: 'tasks', shortcut: '2' },
      { key: 'plan', label: 'Daily Plan', iconName: 'plan', shortcut: '3' },
      { key: 'focus', label: 'Focus', iconName: 'focus', shortcut: '4' },
    ],
  },
  {
    label: 'Insights',
    items: [
      { key: 'progress', label: 'Progress', iconName: 'progress', shortcut: '5' },
    ],
  },
];

const ROUTE_TITLES = new Map([
  ['home', 'Home'],
  ['tasks', 'Tasks'],
  ['plan', 'Daily Plan'],
  ['focus', 'Focus'],
  ['progress', 'Progress'],
  ['settings', 'Settings'],
]);

const SHORTCUT_ROUTES = new Map([
  ['1', 'home'],
  ['2', 'tasks'],
  ['3', 'plan'],
  ['4', 'focus'],
  ['5', 'progress'],
  ['6', 'settings'],
]);

function readSidebarCollapsed() {
  try {
    return localStorage.getItem(SIDEBAR_KEY) === '1';
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(collapsed) {
  try {
    localStorage.setItem(SIDEBAR_KEY, collapsed ? '1' : '0');
  } catch {
    /* ignore storage failures */
  }
}

/* ---------------- Theme utility button ---------------- */

function createThemeButton() {
  const isDark = getApplied() === 'dark';
  return h(
    'button',
    {
      class: 'utility-btn theme-toggle',
      type: 'button',
      'aria-label': `Switch to ${isDark ? 'light' : 'dark'} theme`,
      title: `Switch to ${isDark ? 'light' : 'dark'} theme`,
      onClick: () => toggleTheme(),
    },
    icon(isDark ? 'sun' : 'moon')
  );
}

function syncThemeButton(btn) {
  if (!btn) return;
  const isDark = getApplied() === 'dark';
  const label = `Switch to ${isDark ? 'light' : 'dark'} theme`;
  btn.setAttribute('aria-label', label);
  btn.setAttribute('title', label);
  btn.replaceChildren(icon(isDark ? 'sun' : 'moon'));
}

/* ---------------- Shell ---------------- */

function buildShell() {
  let collapsed = readSidebarCollapsed();

  const viewMount = h('main', { class: 'view-mount', id: 'main-content', tabindex: '-1' });
  const navButtons = new Map();

  function makeNavButton(item) {
    const btn = h(
      'button',
      {
        class: 'nav-item',
        type: 'button',
        'aria-label': item.label,
        title: `${item.label} (Ctrl+${item.shortcut})`,
        'data-tooltip': item.label,
        onClick: () => navigate(item.key),
      },
      h('span', { class: 'nav-icon' }, icon(item.iconName)),
      h('span', { class: 'nav-label' }, item.label)
    );
    btn.dataset.navKey = item.key;
    navButtons.set(item.key, btn);
    return btn;
  }

  const sidebarNav = h('nav', { class: 'sidebar-nav', 'aria-label': 'Primary' });
  for (const section of NAV_SECTIONS) {
    const group = h(
      'div',
      { class: 'nav-group', role: 'group', 'aria-label': section.label },
      h('p', { class: 'nav-group-label' }, section.label),
      ...section.items.map(makeNavButton)
    );
    sidebarNav.appendChild(group);
  }

  const settingsItem = { key: 'settings', label: 'Settings', iconName: 'settings', shortcut: '6' };
  const sidebarFooter = h(
    'div',
    { class: 'sidebar-footer' },
    makeNavButton(settingsItem)
  );

  const brandBtn = h(
    'button',
    {
      class: 'sidebar-brand',
      type: 'button',
      'aria-label': 'YumeRise Next — Go to Home',
      title: 'YumeRise Next',
      onClick: () => navigate('home'),
    },
    h('span', { class: 'logo-mark', 'aria-hidden': 'true', html: brandLogo('side') }),
    h('span', { class: 'brand-name' }, 'YumeRise')
  );

  const sidebar = h(
    'aside',
    { class: 'sidebar', 'aria-label': 'Application sidebar' },
    h('div', { class: 'sidebar-header' }, brandBtn),
    sidebarNav,
    sidebarFooter
  );

  const routeBadge = h('span', { class: 'topbar-route' }, 'Home');
  const toggleBtn = h(
    'button',
    {
      class: 'utility-btn sidebar-toggle',
      type: 'button',
      'aria-label': collapsed ? 'Expand sidebar' : 'Collapse sidebar',
      'aria-expanded': String(!collapsed),
      title: collapsed ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)',
      onClick: () => setCollapsed(!collapsed),
    },
    icon('panelLeft')
  );

  const themeBtn = createThemeButton();

  const topbar = h(
    'header',
    { class: 'topbar' },
    h('div', { class: 'topbar-left' }, toggleBtn, routeBadge),
    h('div', { class: 'topbar-actions' }, themeBtn)
  );

  const main = h('div', { class: 'main' }, topbar, viewMount);
  const app = h('div', { class: `app ${collapsed ? 'is-collapsed' : ''}`.trim() }, sidebar, main);

  function setCollapsed(next) {
    collapsed = Boolean(next);
    app.classList.toggle('is-collapsed', collapsed);
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
    toggleBtn.setAttribute('aria-label', label);
    toggleBtn.setAttribute('title', `${label} (Ctrl+B)`);
    writeSidebarCollapsed(collapsed);
  }

  registerNavListener((active) => {
    routeBadge.textContent = ROUTE_TITLES.get(active) || 'Home';
    for (const [key, btn] of navButtons) {
      const isActive = key === active;
      btn.classList.toggle('active', isActive);
      if (isActive) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    }
  });

  // Keyboard shortcuts: Ctrl+1..6 views, Ctrl+B toggle sidebar (ignored in text fields/modals).
  window.addEventListener('keydown', (event) => {
    if (!event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    if (app.hasAttribute('inert')) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return;
    if (event.key.toLowerCase() === 'b') {
      event.preventDefault();
      setCollapsed(!collapsed);
      return;
    }
    const routeKey = SHORTCUT_ROUTES.get(event.key);
    if (!routeKey) return;
    event.preventDefault();
    navigate(routeKey);
  });

  return { app, viewMount, themeBtn };
}

/* ---------------- Boot ---------------- */

async function boot() {
  initTheme();
  initNative();

  route('home', homeView);
  route('tasks', tasksView);
  route('plan', planView);
  route('focus', focusView);
  route('progress', progressView);
  route('settings', settingsView);

  const { app, viewMount, themeBtn } = buildShell();
  onThemeChange(() => syncThemeButton(themeBtn));

  const root = must('#app');
  root.replaceChildren(app);
  root.setAttribute('aria-busy', 'false');

  startRouter(viewMount);
}

boot().catch((err) => {
  console.error('YumeRise failed to start', err);
  const root = document.getElementById('app');
  if (root) {
    root.innerHTML = '';
    root.setAttribute('aria-busy', 'false');
    const msg = document.createElement('div');
    msg.className = 'state-block';
    const h3 = document.createElement('h3');
    h3.textContent = 'Could not start';
    const p = document.createElement('p');
    msg.append(h3, p);
    p.textContent = 'YumeRise Next hit an unexpected error while starting.';
    root.appendChild(msg);
  }
});
