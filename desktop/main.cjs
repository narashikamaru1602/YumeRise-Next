/**
 * YumeRise Next — Electron main process.
 *
 * Loads the Vite-built web app (or the Vite dev server in development).
 * No product logic lives here; this is only the desktop shell.
 * CommonJS for reliable packaging with electron-builder.
 */

const { app, BrowserWindow, shell, Menu, dialog, Notification, ipcMain } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const {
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
} = require('./security.cjs');

const isDev = !app.isPackaged && process.env.YUMERISE_DESKTOP_DEV === '1';
const DEV_URL = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5180';
const PROD_INDEX_PATH = path.join(app.getAppPath(), 'dist', 'index.html');
const saveApprovals = createSaveApprovalRegistry();

/** @type {import('electron').BrowserWindow | null} */
let mainWindow = null;

function securityContext() {
  return {
    mainWindow,
    isDev,
    devUrl: DEV_URL,
    prodIndexPath: PROD_INDEX_PATH,
  };
}

function getIconPath() {
  const candidates = [
    path.join(process.resourcesPath || '', 'icon.ico'),
    path.join(__dirname, 'build', 'icon.ico'),
    path.join(app.getAppPath(), 'desktop', 'build', 'icon.ico'),
    path.join(__dirname, 'icon.png'),
    path.join(__dirname, '../public/icon.png'),
    path.join(__dirname, '../public/icon.svg'),
    path.join(app.getAppPath(), 'public/icon.svg'),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

function createWindow() {
  const icon = getIconPath();
  mainWindow = new BrowserWindow({
    title: 'Yumerise',
    width: 1280,
    height: 840,
    minWidth: 360,
    minHeight: 560,
    show: false,
    backgroundColor: '#f6f7f9',
    icon,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      partition: 'persist:yumerise',
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedAppUrl(url, securityContext())) {
      event.preventDefault();
      if (isAllowedExternalUrl(url)) {
        shell.openExternal(url);
      }
    }
  });

  attachNavigationApprovalClear(mainWindow.webContents, saveApprovals);

  if (isDev) {
    mainWindow.loadURL(DEV_URL);
  } else {
    mainWindow.loadFile(PROD_INDEX_PATH);
  }

  const senderId = mainWindow.webContents.id;
  mainWindow.on('closed', () => {
    saveApprovals.clearSender(senderId);
    mainWindow = null;
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close' } : { role: 'quit' }],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        ...(isDev ? [{ type: 'separator' }, { role: 'toggleDevTools' }] : []),
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        ...(isMac
          ? [{ role: 'zoom' }, { type: 'separator' }, { role: 'front' }]
          : [{ role: 'close' }]),
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About YumeRise Next',
          click: () => {
            const win = BrowserWindow.getFocusedWindow() || mainWindow;
            showAboutMessageBox(dialog, win, app.getVersion());
          },
        },
      ],
    },
  ];
  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

ipcMain.handle('desktop:get-path', (event, name) => {
  assertTrustedIpcSender(event, securityContext());
  const allowedName = sanitizeGetPathName(name);
  return app.getPath(allowedName);
});

ipcMain.handle('desktop:show-save-dialog', async (event, options = {}) => {
  assertTrustedIpcSender(event, securityContext());
  const cleanOptions = sanitizeSaveDialogOptions(options);
  const result = await dialog.showSaveDialog(mainWindow, cleanOptions);
  if (
    result.canceled ||
    !result.filePath ||
    !mainWindow ||
    mainWindow.isDestroyed() ||
    event.sender.isDestroyed() ||
    event.sender !== mainWindow.webContents
  ) {
    return result.canceled ? result : { canceled: true, filePath: '' };
  }
  const parentRealPath = await fs.promises.realpath(path.dirname(result.filePath));
  result.filePath = saveApprovals.approve(event.sender.id, result.filePath, { parentRealPath });
  return result;
});

ipcMain.handle('desktop:show-open-dialog', async (event, options = {}) => {
  assertTrustedIpcSender(event, securityContext());
  const cleanOptions = sanitizeOpenDialogOptions(options);
  return dialog.showOpenDialog(mainWindow, cleanOptions);
});

ipcMain.handle('desktop:write-file', async (event, filePath, data) => {
  assertTrustedIpcSender(event, securityContext());
  // Validate payload before consuming the single-use approval.
  const writeBuffer = parseWriteData(data);
  const { filePath: resolvedPath, expectedParentReal } = saveApprovals.consume(event.sender.id, filePath);
  const parentReal = await fs.promises.realpath(path.dirname(resolvedPath));
  assertExpectedParentReal(expectedParentReal, parentReal);
  const safeTarget = path.join(parentReal, path.basename(resolvedPath));
  try {
    const stat = await fs.promises.lstat(safeTarget);
    if (stat.isSymbolicLink()) {
      throw new Error('Refusing to write through symbolic link');
    }
  } catch (err) {
    if (err && err.code !== 'ENOENT') throw err;
  }

  await fs.promises.writeFile(safeTarget, writeBuffer);
  return true;
});

ipcMain.handle('desktop:notify', (event, payload) => {
  assertTrustedIpcSender(event, securityContext());
  const { title, body } = sanitizeNotifyPayload(payload);
  if (!Notification.isSupported()) return false;
  const n = new Notification({ title, body });
  n.show();
  return true;
});

if (process.platform === 'win32' && typeof app.setAppUserModelId === 'function') {
  app.setAppUserModelId('com.yumerise.next');
}

registerSingleInstanceLifecycle(app, {
  onSecondInstance: () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  },
  onReady: () => {
    buildMenu();
    createWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  },
  onWindowAllClosed: () => {
    if (process.platform !== 'darwin') app.quit();
  },
});
