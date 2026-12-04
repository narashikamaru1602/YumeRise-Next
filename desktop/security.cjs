/**
 * Pure Electron security helpers for IPC sender verification, navigation guards,
 * dialog option sanitization, and single-use save-dialog path approvals.
 *
 * Kept dependency-free and CommonJS so desktop/main.cjs and Node tests can
 * share the exact enforcement logic.
 */

const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ALLOWED_GET_PATH_NAMES = new Set(['documents', 'downloads', 'desktop']);
const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);
const ALLOWED_OPEN_PROPERTIES = new Set(['openFile']);

function canonicalPath(filePath, platform = process.platform) {
  if (typeof filePath !== 'string' || !filePath.trim() || filePath.includes('\0')) {
    throw new Error('Invalid file path');
  }
  if (!path.isAbsolute(filePath)) {
    throw new Error('File path must be absolute');
  }
  const resolved = path.resolve(filePath);
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

function isAllowedExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

function isTrustedAppUrl(rawUrl, { isDev, devUrl, prodIndexPath, platform = process.platform }) {
  if (typeof rawUrl !== 'string' || !rawUrl) return false;
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }
  if (isDev) {
    try {
      return parsed.origin === new URL(devUrl).origin;
    } catch {
      return false;
    }
  }
  if (parsed.protocol !== 'file:') return false;
  const expected = pathToFileURL(path.resolve(prodIndexPath));
  if (platform === 'win32') {
    return parsed.pathname.toLowerCase() === expected.pathname.toLowerCase();
  }
  return parsed.pathname === expected.pathname;
}

function assertTrustedIpcSender(event, context) {
  const { mainWindow } = context;
  if (!mainWindow || mainWindow.isDestroyed?.()) {
    throw new Error('Untrusted IPC sender: main window unavailable');
  }
  if (!event || event.sender !== mainWindow.webContents) {
    throw new Error('Untrusted IPC sender: unrecognized webContents');
  }
  if (!event.senderFrame || event.senderFrame !== mainWindow.webContents.mainFrame) {
    throw new Error('Untrusted IPC sender: non-main frame rejected');
  }
  if (!isTrustedAppUrl(event.senderFrame.url, context)) {
    throw new Error('Untrusted IPC sender: untrusted origin');
  }
}

function sanitizeGetPathName(name) {
  if (typeof name !== 'string' || !ALLOWED_GET_PATH_NAMES.has(name)) {
    throw new Error('Disallowed path name');
  }
  return name;
}

function sanitizeFilters(filters, fallback) {
  if (!Array.isArray(filters)) return fallback;
  const clean = [];
  for (const f of filters.slice(0, 10)) {
    if (!f || typeof f !== 'object') continue;
    const name = typeof f.name === 'string' ? f.name.slice(0, 60) : 'Files';
    const extensions = Array.isArray(f.extensions)
      ? f.extensions.filter((ext) => typeof ext === 'string' && /^[a-z0-9*]{1,16}$/i.test(ext)).slice(0, 10)
      : [];
    if (extensions.length) clean.push({ name, extensions });
  }
  return clean.length ? clean : fallback;
}

function sanitizeSaveDialogOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const clean = {
    title: typeof opts.title === 'string' && opts.title.trim() ? opts.title.slice(0, 120) : 'Save file',
    filters: sanitizeFilters(opts.filters, [{ name: 'All Files', extensions: ['*'] }]),
  };
  if (typeof opts.defaultPath === 'string' && opts.defaultPath && !opts.defaultPath.includes('\0')) {
    clean.defaultPath = path.basename(opts.defaultPath).slice(0, 200);
  }
  return clean;
}

function sanitizeOpenDialogOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  const props = Array.isArray(opts.properties)
    ? opts.properties.filter((p) => ALLOWED_OPEN_PROPERTIES.has(p))
    : [];
  return {
    title: typeof opts.title === 'string' && opts.title.trim() ? opts.title.slice(0, 120) : 'Open file',
    properties: props.length ? props : ['openFile'],
    filters: sanitizeFilters(opts.filters, [{ name: 'JSON', extensions: ['json'] }]),
  };
}

function sanitizeNotifyPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid notification payload');
  }
  return {
    title: typeof payload.title === 'string' && payload.title.trim()
      ? payload.title.slice(0, 200)
      : 'Yumerise',
    body: typeof payload.body === 'string' ? payload.body.slice(0, 1000) : '',
  };
}

const MAX_WRITE_BYTES = 25 * 1024 * 1024;
const DATA_URL_BASE64_RE =
  /^data:([a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:;[a-z0-9._-]+=[a-z0-9._-]+)*)?;base64,([A-Za-z0-9+/]*={0,2})$/i;

/**
 * Verify that an untrusted path resolves inside the same canonical parent
 * directory captured when the save dialog approved the file path.
 */
function assertExpectedParentReal(expectedParentReal, actualParentReal, platform = process.platform) {
  if (expectedParentReal == null) return;
  if (typeof actualParentReal !== 'string' || !actualParentReal) {
    throw new Error('Write rejected: missing canonical parent directory');
  }
  if (canonicalPath(actualParentReal, platform) !== canonicalPath(expectedParentReal, platform)) {
    throw new Error('Write rejected: target parent directory no longer matches save dialog approval');
  }
}

/**
 * Validate and decode a `desktop:write-file` payload before any save approval
 * is consumed so malformed inputs never burn a user's dialog approval.
 */
function parseWriteData(data, { maxBytes = MAX_WRITE_BYTES } = {}) {
  if (Buffer.isBuffer(data)) {
    if (data.byteLength > maxBytes) {
      throw new Error('Write rejected: payload exceeds maximum size');
    }
    return data;
  }
  if (typeof data !== 'string') {
    throw new Error('Unsupported data type for write-file');
  }
  if (data.startsWith('data:')) {
    const match = DATA_URL_BASE64_RE.exec(data);
    if (!match) {
      throw new Error('Malformed base64 data URL');
    }
    const base64 = match[2];
    if (base64.length % 4 !== 0) {
      throw new Error('Malformed base64 data URL');
    }
    const estimatedBytes = Math.floor((base64.length * 3) / 4);
    if (estimatedBytes > maxBytes) {
      throw new Error('Write rejected: payload exceeds maximum size');
    }
    const buf = Buffer.from(base64, 'base64');
    if (buf.byteLength > maxBytes) {
      throw new Error('Write rejected: payload exceeds maximum size');
    }
    return buf;
  }
  if (Buffer.byteLength(data, 'utf8') > maxBytes) {
    throw new Error('Write rejected: payload exceeds maximum size');
  }
  return Buffer.from(data, 'utf8');
}

/**
 * Per-webContents registry of save-dialog-approved file paths.
 * Paths and canonical parent directories are normalized before storage and
 * consumed atomically (single-use) before any filesystem write occurs.
 */
function createSaveApprovalRegistry({ platform = process.platform } = {}) {
  /** @type {Map<number, Map<string, { parentReal: string | null }>>} */
  const bySender = new Map();

  function approve(senderId, filePath, { parentRealPath = null } = {}) {
    if (!Number.isInteger(senderId) || senderId < 0) {
      throw new Error('Invalid sender id');
    }
    const key = canonicalPath(filePath, platform);
    const parentReal =
      typeof parentRealPath === 'string' && parentRealPath
        ? canonicalPath(parentRealPath, platform)
        : null;
    let map = bySender.get(senderId);
    if (!map) {
      map = new Map();
      bySender.set(senderId, map);
    }
    map.set(key, { parentReal });
    return path.resolve(filePath);
  }

  function consume(senderId, filePath, { actualParentRealPath = null } = {}) {
    if (!Number.isInteger(senderId) || senderId < 0) {
      throw new Error('Invalid sender id');
    }
    const key = canonicalPath(filePath, platform);
    const map = bySender.get(senderId);
    const entry = map ? map.get(key) : null;
    if (!entry) {
      throw new Error('Write rejected: path was not approved by save dialog');
    }
    // Single-use: consume synchronously before async write starts.
    map.delete(key);
    if (map.size === 0) bySender.delete(senderId);
    if (entry.parentReal !== null && actualParentRealPath !== null) {
      assertExpectedParentReal(entry.parentReal, actualParentRealPath, platform);
    }
    return { filePath: path.resolve(filePath), expectedParentReal: entry.parentReal };
  }

  function clearSender(senderId) {
    bySender.delete(senderId);
  }

  return { approve, consume, clearSender };
}

/**
 * Unconditionally drop unused save approvals whenever a top-level document
 * navigation or server/client redirect occurs on the webContents.
 */
function attachNavigationApprovalClear(webContents, saveApprovals) {
  const clear = () => saveApprovals.clearSender(webContents.id);
  webContents.on('did-navigate', clear);
  webContents.on('did-redirect-navigation', clear);
  return clear;
}

/**
 * Show the Help -> About dialog without passing an `undefined` or destroyed
 * BrowserWindow argument (Electron rejects `showMessageBox(undefined, opts)`).
 */
function showAboutMessageBox(dialog, win, version) {
  const options = {
    type: 'info',
    title: 'About YumeRise Next',
    message: 'YumeRise Next',
    detail: `Version ${version}\nLocal-first productivity app for tasks, planning, focus sessions, and progress.`,
    buttons: ['OK'],
  };
  const target = win && !win.isDestroyed?.() ? win : null;
  return target ? dialog.showMessageBox(target, options) : dialog.showMessageBox(options);
}

/**
 * Acquire the single-instance lock before registering ready/window lifecycle
 * handlers so a duplicate launch exits cleanly without creating windows.
 */
function registerSingleInstanceLifecycle(app, { onSecondInstance, onReady, onWindowAllClosed }) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return false;
  }
  app.on('second-instance', onSecondInstance);
  app.whenReady().then(onReady);
  app.on('window-all-closed', onWindowAllClosed);
  return true;
}

module.exports = {
  ALLOWED_GET_PATH_NAMES,
  MAX_WRITE_BYTES,
  canonicalPath,
  isAllowedExternalUrl,
  isTrustedAppUrl,
  assertTrustedIpcSender,
  assertExpectedParentReal,
  parseWriteData,
  sanitizeGetPathName,
  sanitizeSaveDialogOptions,
  sanitizeOpenDialogOptions,
  sanitizeNotifyPayload,
  createSaveApprovalRegistry,
  attachNavigationApprovalClear,
  showAboutMessageBox,
  registerSingleInstanceLifecycle,
};
