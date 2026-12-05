/**
 * Shared UI utilities: toasts, accessible dialogs, confirmations, form
 * helpers with inline error support, and empty/loading/error state blocks.
 */

import { h, mount } from '../core/dom.js';
import { icon } from '../core/icons.js';

/* ---------------- Toasts ---------------- */

let toastRegion = null;

function region() {
  if (!toastRegion) toastRegion = document.getElementById('toast-region');
  return toastRegion;
}

export function toast(message, { type = 'info', timeout = 3200 } = {}) {
  const el = region();
  if (!el) return;
  const node = h(
    'div',
    { class: `toast ${type}` },
    h('span', { class: 'toast-dot' }),
    h('span', {}, message)
  );
  el.appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transition = 'opacity 180ms';
    setTimeout(() => node.remove(), 200);
  }, timeout);
}

/* ---------------- Dialog ---------------- */

const openClosers = new Set();

export function closeOpenDialogs() {
  for (const close of [...openClosers]) {
    try {
      close();
    } catch (err) {
      console.error('could not close dialog', err);
    }
  }
}

/**
 * Open an accessible modal dialog with sticky header, scrollable body, and
 * optional sticky footer actions. Supports size: 'sm' | 'md' | 'lg'.
 */
export function openDialog({ title, content, actions, size = 'md', onClose }) {
  const root = document.getElementById('dialog-root');
  const appRoot = document.getElementById('app');
  const previouslyFocused = document.activeElement;
  let closed = false;

  const sizeClass = size === 'sm' ? 'dialog-sm' : size === 'lg' ? 'dialog-lg' : '';

  const bodyEl =
    content instanceof Node && content.classList?.contains('dialog-body')
      ? content
      : h('div', { class: 'dialog-body' }, content);

  const dialogEl = h(
    'div',
    {
      class: `dialog ${sizeClass}`.trim(),
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': title,
    },
    h(
      'div',
      { class: 'dialog-header' },
      h('h2', {}, title),
      h('button', { class: 'icon-btn bare', type: 'button', 'aria-label': 'Close dialog', onClick: () => close() }, icon('close'))
    ),
    bodyEl
  );

  if (actions) {
    dialogEl.appendChild(h('div', { class: 'dialog-footer' }, actions));
  }

  const backdrop = h('div', { class: 'dialog-backdrop' }, dialogEl);

  function close(result) {
    if (closed) return;
    closed = true;
    openClosers.delete(close);
    backdrop.remove();
    document.removeEventListener('keydown', onKeydown);
    if (openClosers.size === 0) {
      appRoot?.removeAttribute('inert');
    }
    if (previouslyFocused && typeof previouslyFocused.focus === 'function' && previouslyFocused.isConnected) {
      previouslyFocused.focus({ preventScroll: true });
    }
    if (typeof onClose === 'function') onClose(result);
  }

  function onKeydown(event) {
    // Only the top-most dialog reacts to Escape / Tab trapping.
    if (backdrop.nextElementSibling) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'Tab') {
      trapFocus(event, dialogEl);
    }
  }

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKeydown);

  root.appendChild(backdrop);
  appRoot?.setAttribute('inert', '');
  openClosers.add(close);

  const focusable = dialogEl.querySelector(
    'input:not([disabled]), select:not([disabled]), textarea:not([disabled]), .dialog-footer button:not([disabled]), button:not([aria-label="Close dialog"]):not([disabled])'
  );
  (focusable || dialogEl.querySelector('.icon-btn'))?.focus({ preventScroll: true });

  return { close, element: dialogEl };
}

/**
 * In-app confirmation modal replacing native window.confirm().
 * Resolves true when confirmed, false when cancelled or dismissed.
 */
export function confirmDialog({
  title = 'Confirm action',
  message = 'Are you sure you want to continue?',
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
} = {}) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };

    const cancelBtn = h(
      'button',
      { type: 'button', class: 'btn btn-secondary', onClick: () => { finish(false); dlg.close(false); } },
      cancelLabel
    );
    const confirmBtn = h(
      'button',
      {
        type: 'button',
        class: tone === 'danger' ? 'btn btn-danger-solid' : 'btn btn-primary',
        onClick: () => { finish(true); dlg.close(true); },
      },
      confirmLabel
    );

    const dlg = openDialog({
      title,
      size: 'sm',
      content: h('p', { class: 'confirm-message' }, message),
      actions: h('div', { class: 'dialog-actions' }, cancelBtn, confirmBtn),
      onClose: () => finish(false),
    });
  });
}

function trapFocus(event, containerEl) {
  const nodes = [...containerEl.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((n) => n.offsetParent !== null || n === document.activeElement);
  if (!nodes.length) return;
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/* ---------------- State blocks ---------------- */

export function emptyState({ iconName = 'spark', title, hint, actionLabel, actionBtnId, onAction }) {
  return h(
    'div',
    { class: 'state-block' },
    h('div', { class: 'state-icon' }, icon(iconName)),
    h('h3', {}, title),
    hint ? h('p', {}, hint) : null,
    actionLabel && onAction
      ? h(
          'button',
          {
            type: 'button',
            class: 'btn btn-soft',
            ...(actionBtnId ? { 'data-btn-id': actionBtnId } : {}),
            onClick: onAction,
          },
          actionLabel
        )
      : null
  );
}

export function loadingState(label = 'Loading…') {
  const block = h('div', { class: 'state-block', role: 'status', 'aria-live': 'polite' });
  for (let i = 0; i < 3; i += 1) {
    block.appendChild(
      h('div', { class: 'skeleton', style: { width: '100%', maxWidth: '420px', height: i === 0 ? '56px' : '44px' } })
    );
  }
  block.appendChild(h('p', {}, label));
  return block;
}

export function errorState(message, onRetry) {
  return h(
    'div',
    { class: 'state-block' },
    h('div', { class: 'state-icon is-danger' }, icon('warning')),
    h('h3', {}, 'Could not load'),
    h('p', {}, message || 'An unexpected error occurred. Your saved data is safe.'),
    onRetry ? h('button', { type: 'button', class: 'btn btn-secondary', onClick: onRetry }, 'Try again') : null
  );
}

export function banner(text, { iconName = 'info' } = {}) {
  return h('div', { class: 'banner', role: 'note' }, icon(iconName), h('span', {}, text));
}

/* ---------------- Form helpers ---------------- */

export function field(label, inputEl, { hint, id } = {}) {
  const inputId = id || `f-${Math.random().toString(36).slice(2, 8)}`;
  inputEl.id = inputId;
  const errEl = h('span', { class: 'field-error', id: `${inputId}-err`, role: 'alert', hidden: true });
  const hintEl = hint ? h('span', { class: 'hint', id: `${inputId}-hint` }, hint) : null;
  if (hintEl) inputEl.setAttribute('aria-describedby', hintEl.id);

  const wrap = h(
    'div',
    { class: 'field' },
    h('label', { for: inputId }, label),
    inputEl,
    errEl,
    hintEl
  );
  wrap._input = inputEl;
  wrap._errEl = errEl;
  wrap._hintEl = hintEl;
  return wrap;
}

export function setFieldError(inputEl, message) {
  const wrap = inputEl?.closest?.('.field');
  if (!inputEl || !wrap || !wrap._errEl) return;
  if (message) {
    inputEl.classList.add('is-invalid');
    inputEl.setAttribute('aria-invalid', 'true');
    wrap._errEl.textContent = message;
    wrap._errEl.hidden = false;
    const ids = wrap._hintEl ? `${wrap._errEl.id} ${wrap._hintEl.id}` : wrap._errEl.id;
    inputEl.setAttribute('aria-describedby', ids);
  } else {
    inputEl.classList.remove('is-invalid');
    inputEl.removeAttribute('aria-invalid');
    wrap._errEl.textContent = '';
    wrap._errEl.hidden = true;
    if (wrap._hintEl) inputEl.setAttribute('aria-describedby', wrap._hintEl.id);
    else inputEl.removeAttribute('aria-describedby');
  }
}

export function textInput(props = {}) {
  return h('input', { class: 'input', type: 'text', ...props });
}

export function selectInput(options, props = {}) {
  const select = h('select', { class: 'select', ...props });
  for (const opt of options) {
    const o = h('option', { value: opt.value }, opt.label);
    if (opt.selected) o.selected = true;
    select.appendChild(o);
  }
  return select;
}

export function segmented(options, { value, onChange, label }) {
  const group = h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label });

  const select = (btn) => {
    const index = [...group.children].indexOf(btn);
    if (index < 0) return;
    for (const child of group.children) child.setAttribute('aria-checked', 'false');
    btn.setAttribute('aria-checked', 'true');
    onChange(options[index].value);
    btn.focus();
  };

  for (const opt of options) {
    const btn = h(
      'button',
      {
        type: 'button',
        role: 'radio',
        'aria-checked': String(opt.value === value),
        onClick: () => select(btn),
      },
      opt.label
    );
    group.appendChild(btn);
  }

  group.addEventListener('keydown', (event) => {
    if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(event.key)) return;
    const buttons = [...group.children];
    const current = buttons.indexOf(document.activeElement);
    if (current < 0) return;
    event.preventDefault();
    const delta = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1;
    const next = (current + delta + buttons.length) % buttons.length;
    select(buttons[next]);
  });

  return group;
}

export { mount };
