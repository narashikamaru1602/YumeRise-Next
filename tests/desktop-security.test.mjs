/**
 * Electron security & IPC guard failure-path tests (P1-1).
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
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
} = require('../desktop/security.cjs');

const DEV_URL = 'http://localhost:5180';
const PROD_INDEX = path.resolve('dist/index.html');
const PROD_URL = pathToFileURL(PROD_INDEX).href;

test('isTrustedAppUrl allows only exact app origin in dev and dist/index.html in prod', () => {
  assert.equal(isTrustedAppUrl('http://localhost:5180/#/tasks', { isDev: true, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), true);
  assert.equal(isTrustedAppUrl('http://localhost:5180.evil.com/', { isDev: true, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), false);
  assert.equal(isTrustedAppUrl('https://evil.example/', { isDev: true, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), false);
  assert.equal(isTrustedAppUrl('file:///C:/Windows/System32/cmd.exe', { isDev: true, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), false);

  assert.equal(isTrustedAppUrl(`${PROD_URL}#/progress`, { isDev: false, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), true);
  assert.equal(isTrustedAppUrl('file:///C:/other/index.html', { isDev: false, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), false);
  assert.equal(isTrustedAppUrl('http://localhost:5180/', { isDev: false, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), false);
  assert.equal(isTrustedAppUrl('not-a-url', { isDev: false, devUrl: DEV_URL, prodIndexPath: PROD_INDEX }), false);
});

test('isAllowedExternalUrl allows only http, https, and mailto', () => {
  assert.equal(isAllowedExternalUrl('https://example.com'), true);
  assert.equal(isAllowedExternalUrl('http://example.com'), true);
  assert.equal(isAllowedExternalUrl('mailto:user@example.com'), true);
  assert.equal(isAllowedExternalUrl('file:///C:/Windows/win.ini'), false);
  assert.equal(isAllowedExternalUrl('javascript:alert(1)'), false);
  assert.equal(isAllowedExternalUrl('custom-proto://x'), false);
});

test('assertTrustedIpcSender rejects missing windows, foreign webContents, subframes, and untrusted origins', () => {
  const mainFrame = { url: `${PROD_URL}#/home` };
  const webContents = { id: 1, mainFrame };
  const mainWindow = { isDestroyed: () => false, webContents };
  const ctx = { mainWindow, isDev: false, devUrl: DEV_URL, prodIndexPath: PROD_INDEX };

  // Valid main frame sender passes.
  assert.doesNotThrow(() => assertTrustedIpcSender({ sender: webContents, senderFrame: mainFrame }, ctx));

  // Subframe inside mainWindow rejected.
  const subFrame = { url: `${PROD_URL}#/home` };
  assert.throws(() => assertTrustedIpcSender({ sender: webContents, senderFrame: subFrame }, ctx), /non-main frame/);

  // Foreign webContents rejected.
  assert.throws(() => assertTrustedIpcSender({ sender: { id: 2 }, senderFrame: mainFrame }, ctx), /unrecognized webContents/);

  // Untrusted frame URL rejected.
  const badMainFrame = { url: 'file:///C:/evil.html' };
  const badWindow = { isDestroyed: () => false, webContents: { id: 1, mainFrame: badMainFrame } };
  assert.throws(
    () => assertTrustedIpcSender({ sender: badWindow.webContents, senderFrame: badMainFrame }, { ...ctx, mainWindow: badWindow }),
    /untrusted origin/
  );

  // Destroyed window rejected.
  const destroyedWindow = { isDestroyed: () => true, webContents };
  assert.throws(
    () => assertTrustedIpcSender({ sender: webContents, senderFrame: mainFrame }, { ...ctx, mainWindow: destroyedWindow }),
    /unavailable/
  );
});

test('createSaveApprovalRegistry normalizes paths, binds to sender, and prevents reuse', () => {
  const reg = createSaveApprovalRegistry({ platform: 'win32' });
  const target = 'D:\\Users\\Test\\export.json';

  // Unapproved path is rejected.
  assert.throws(() => reg.consume(1, target), /not approved/);

  // Relative, empty, or null-byte paths are rejected.
  assert.throws(() => reg.approve(1, 'relative.json'), /absolute/);
  assert.throws(() => reg.approve(1, 'D:\\bad\0path.json'), /Invalid file path/);
  assert.throws(() => canonicalPath(''), /Invalid file path/);

  // Approved for sender 1 with mixed casing & redundant segments.
  const normalized = reg.approve(1, 'd:\\Users\\Test\\..\\Test\\export.json');
  assert.equal(normalized, path.resolve('d:\\Users\\Test\\export.json'));

  // Sender 2 cannot consume sender 1's approval.
  assert.throws(() => reg.consume(2, target), /not approved/);

  // First consume by sender 1 succeeds.
  const consumed = reg.consume(1, 'd:\\Users\\Test\\export.json');
  assert.equal(consumed.filePath, path.resolve('d:\\Users\\Test\\export.json'));

  // Second consume (reuse) is rejected.
  assert.throws(() => reg.consume(1, target), /not approved/);

  // clearSender drops unused approvals.
  reg.approve(1, target);
  reg.clearSender(1);
  assert.throws(() => reg.consume(1, target), /not approved/);
});

test('F-01: canonical parent directory mismatch after approval (e.g. symlink/junction swap) is rejected', async () => {
  const reg = createSaveApprovalRegistry({ platform: process.platform });
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'yr-f01-'));
  try {
    const approvedDir = path.join(tmpRoot, 'approved');
    const swappedDir = path.join(tmpRoot, 'outside');
    await fs.mkdir(approvedDir, { recursive: true });
    await fs.mkdir(swappedDir, { recursive: true });

    const approvedFile = path.join(approvedDir, 'report.pdf');
    const approvedParentReal = await fs.realpath(approvedDir);
    reg.approve(1, approvedFile, { parentRealPath: approvedParentReal });

    // Simulated symlink/junction swap where dirname resolves to a different directory.
    const { expectedParentReal } = reg.consume(1, approvedFile);
    const actualSwappedReal = await fs.realpath(swappedDir);
    assert.throws(
      () => assertExpectedParentReal(expectedParentReal, actualSwappedReal, process.platform),
      /parent directory no longer matches/
    );

    // Same canonical directory succeeds.
    reg.approve(1, approvedFile, { parentRealPath: approvedParentReal });
    const ok = reg.consume(1, approvedFile);
    assert.doesNotThrow(() => assertExpectedParentReal(ok.expectedParentReal, approvedParentReal, process.platform));
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('F-06: top-level did-navigate (even same-origin) and did-redirect-navigation clear unused save approvals', () => {
  const reg = createSaveApprovalRegistry({ platform: process.platform });
  const emitter = new EventEmitter();
  emitter.id = 7;
  attachNavigationApprovalClear(emitter, reg);

  const fileA = path.resolve(os.tmpdir(), 'a.json');
  reg.approve(7, fileA);
  emitter.emit('did-navigate', {}, 'http://localhost:5180/#/home');
  assert.throws(() => reg.consume(7, fileA), /not approved/);

  reg.approve(7, fileA);
  emitter.emit('did-redirect-navigation', {}, 'http://localhost:5180/#/redirected');
  assert.throws(() => reg.consume(7, fileA), /not approved/);
});

test('F-08: parseWriteData rejects malformed data URLs and oversized payloads before consuming approval', () => {
  const reg = createSaveApprovalRegistry({ platform: process.platform });
  const target = path.resolve(os.tmpdir(), 'export.pdf');
  reg.approve(3, target);

  // Invalid base64 data URLs are rejected.
  assert.throws(() => parseWriteData('data:text/plain,not-base64'), /Malformed base64 data URL/);
  assert.throws(() => parseWriteData('data:application/pdf;base64,!!!invalid!!!'), /Malformed base64 data URL/);
  assert.throws(() => parseWriteData({}), /Unsupported data type/);
  assert.throws(() => parseWriteData('abcd', { maxBytes: 3 }), /exceeds maximum size/);
  assert.throws(() => parseWriteData('data:text/plain;base64,SGVsbG8=', { maxBytes: 3 }), /exceeds maximum size/);

  // Simulating write-file order (validate payload BEFORE consume) leaves approval intact.
  assert.throws(() => {
    parseWriteData('data:text/plain,bad');
    reg.consume(3, target);
  }, /Malformed base64 data URL/);

  // Valid payload succeeds and consumes the preserved approval.
  const buf = parseWriteData('data:text/plain;base64,SGVsbG8=');
  assert.equal(buf.toString('utf8'), 'Hello');
  const consumed = reg.consume(3, target);
  assert.equal(consumed.filePath, target);
});

test('sanitizeGetPathName, dialog options, and notify payload enforce strict allowlists', () => {
  assert.equal(sanitizeGetPathName('documents'), 'documents');
  assert.equal(sanitizeGetPathName('downloads'), 'downloads');
  assert.throws(() => sanitizeGetPathName('exe'), /Disallowed path name/);
  assert.throws(() => sanitizeGetPathName('userData'), /Disallowed path name/);
  assert.throws(() => sanitizeGetPathName(null), /Disallowed path name/);

  const saveOpts = sanitizeSaveDialogOptions({ title: 'Export', defaultPath: '../../etc/passwd' });
  assert.equal(saveOpts.defaultPath, 'passwd');

  const openOpts = sanitizeOpenDialogOptions({ properties: ['openDirectory', 'openFile', 'showHiddenFiles'] });
  assert.deepEqual(openOpts.properties, ['openFile']);

  assert.throws(() => sanitizeNotifyPayload(null), /Invalid notification payload/);
  assert.throws(() => sanitizeNotifyPayload([]), /Invalid notification payload/);
  assert.deepEqual(sanitizeNotifyPayload({ title: 'Done', body: 123 }), { title: 'Done', body: '' });
});

test('F-02: About dialog omits window argument when null or destroyed instead of passing undefined', () => {
  const calls = [];
  const fakeDialog = {
    showMessageBox(...args) {
      calls.push(args);
      return Promise.resolve({ response: 0 });
    },
  };

  showAboutMessageBox(fakeDialog, null, '1.2.3');
  showAboutMessageBox(fakeDialog, { isDestroyed: () => true }, '1.2.3');
  const activeWin = { isDestroyed: () => false };
  showAboutMessageBox(fakeDialog, activeWin, '1.2.3');

  assert.equal(calls[0].length, 1, 'null window passes single options arg');
  assert.equal(calls[0][0].title, 'About YumeRise Next');
  assert.equal(calls[1].length, 1, 'destroyed window passes single options arg');
  assert.equal(calls[2].length, 2, 'active window passes (win, options)');
  assert.equal(calls[2][0], activeWin);
});

test('F-07: duplicate instance without lock quits immediately without wiring app.whenReady', () => {
  const events = [];
  let readyCalled = false;
  let quitCalled = false;
  const secondApp = {
    requestSingleInstanceLock: () => false,
    quit: () => { quitCalled = true; },
    on: (ev) => { events.push(ev); },
    whenReady: () => { readyCalled = true; return Promise.resolve(); },
  };

  const started = registerSingleInstanceLifecycle(secondApp, {
    onSecondInstance: () => {},
    onReady: () => {},
    onWindowAllClosed: () => {},
  });

  assert.equal(started, false);
  assert.equal(quitCalled, true);
  assert.equal(readyCalled, false);
  assert.deepEqual(events, []);

  // Primary instance with lock registers lifecycle handlers normally.
  const primaryEvents = [];
  let primaryReady = false;
  let primaryQuit = false;
  const primaryApp = {
    requestSingleInstanceLock: () => true,
    quit: () => { primaryQuit = true; },
    on: (ev) => { primaryEvents.push(ev); },
    whenReady: () => { primaryReady = true; return Promise.resolve(); },
  };
  const startedPrimary = registerSingleInstanceLifecycle(primaryApp, {
    onSecondInstance: () => {},
    onReady: () => {},
    onWindowAllClosed: () => {},
  });
  assert.equal(startedPrimary, true);
  assert.equal(primaryQuit, false);
  assert.equal(primaryReady, true);
  assert.deepEqual(primaryEvents, ['second-instance', 'window-all-closed']);
});
