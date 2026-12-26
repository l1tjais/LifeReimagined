const { app, BrowserWindow, Tray, Menu, globalShortcut, nativeImage, ipcMain, shell } = require('electron');
const path = require('path');
const http = require('http');
const os = require('os');
const crypto = require('crypto');

const openUrlListeners = new Set();

let mainWindow = null;
let tray = null;
let isQuitting = false;

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

function sendUpdateStatus(payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('lr:update-status', payload);
  }
}

function initAutoUpdater() {
  if (!autoUpdater) return;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({ state: 'checking' });
  });
  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({
      state: 'available',
      version: info?.version || '',
      notes: typeof info?.releaseNotes === 'string' ? info.releaseNotes : '',
    });
  });
  autoUpdater.on('update-not-available', (info) => {
    sendUpdateStatus({ state: 'up-to-date', version: info?.version || '' });
  });
  autoUpdater.on('download-progress', (progress) => {
    sendUpdateStatus({
      state: 'downloading',
      percent: Math.round(progress?.percent || 0),
    });
  });
  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateStatus({ state: 'downloaded', version: info?.version || '' });
  });
  autoUpdater.on('error', (err) => {
    sendUpdateStatus({ state: 'error', message: err ? String(err.message || err) : 'Update error' });
  });
}

// Local Wi-Fi sync server state (hosted temporarily on demand from Settings)
let syncServer = null;
let syncPin = null;
let syncSnapshot = '{}';
let syncTimer = null;
let syncFailures = 0;
const MAX_SYNC_BYTES = 15 * 1024 * 1024; // 15 MB
// After this many wrong PINs the server shuts itself down, so nobody on the
// network can work through the 900,000 possible PINs.
const MAX_SYNC_PIN_FAILURES = 10;
// Only the LifeReimagined app itself may talk to the sync server from a web
// page. Native/no-Origin clients still need the PIN.
const SYNC_ALLOWED_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
]);

function getLanIP() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        return net.address;
      }
    }
  }
  return '127.0.0.1';
}

function stopSyncServer(reason) {
  const wasRunning = Boolean(syncServer);
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  if (syncServer) {
    try { syncServer.close(); } catch { /* ignore */ }
    syncServer = null;
  }
  syncPin = null;
  syncFailures = 0;
  if (wasRunning && reason && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('lr:sync-stopped', { reason });
  }
}

function setCors(req, res) {
  const origin = req.headers.origin;
  if (origin && SYNC_ALLOWED_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-LR-Pin');
}

function pinMatches(provided) {
  if (!syncPin) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(syncPin, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function startSyncServer() {
  return new Promise((resolve, reject) => {
    stopSyncServer();
    syncPin = String(crypto.randomInt(100000, 1000000));
    syncFailures = 0;

    const server = http.createServer((req, res) => {
      // Browsers on the same network must not be able to read or overwrite
      // data: refuse any web page that isn't the app itself.
      const origin = req.headers.origin;
      if (origin && !SYNC_ALLOWED_ORIGINS.has(origin)) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Origin not allowed' }));
        return;
      }
      setCors(req, res);
      if (req.method === 'OPTIONS') {
        res.writeHead(204);
        res.end();
        return;
      }

      const providedPin = String(req.headers['x-lr-pin'] || '').trim();
      if (!pinMatches(providedPin)) {
        syncFailures += 1;
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid PIN' }));
        if (syncFailures >= MAX_SYNC_PIN_FAILURES) stopSyncServer('too-many-attempts');
        return;
      }

      if (req.url === '/ping' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (req.url === '/data' && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(syncSnapshot || '{}');
        return;
      }

      if (req.url === '/data' && req.method === 'POST') {
        let size = 0;
        const chunks = [];
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size > MAX_SYNC_BYTES) {
            res.writeHead(413, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Payload too large' }));
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => {
          if (res.writableEnded) return;
          const body = Buffer.concat(chunks).toString('utf8');
          try {
            JSON.parse(body); // sanity check JSON
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid JSON' }));
            return;
          }
          syncSnapshot = body;
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('lr:sync-received', body);
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        });
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });

    server.on('error', reject);
    server.listen(0, '0.0.0.0', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      syncServer = server;
      // Auto-stop after 10 minutes so the local port never stays open indefinitely.
      syncTimer = setTimeout(() => stopSyncServer('timeout'), 10 * 60 * 1000);
      resolve({ url: `http://${getLanIP()}:${port}`, pin: syncPin, port });
    });
  });
}

function showMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function triggerQuickCapture() {
  showMainWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('lr:quick-capture');
  }
}

function createTray() {
  if (tray) return;
  const iconPath = path.join(__dirname, 'tray.png');
  let img = nativeImage.createFromPath(iconPath);
  if (img.isEmpty()) img = nativeImage.createEmpty();
  tray = new Tray(img);
  tray.setToolTip('LifeReimagined');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Open LifeReimagined', click: () => showMainWindow() },
      { label: 'Quick capture (Ctrl+Shift+L)', click: () => triggerQuickCapture() },
      { type: 'separator' },
      { label: 'Quit', click: () => { isQuitting = true; app.quit(); } },
    ]),
  );
  tray.on('click', () => showMainWindow());
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 420,
    backgroundColor: '#161a22',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow = win;
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, '../dist/index.html'));

  // Keep running quietly in the system tray so focus timers & reminders stay alive.
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      win.hide();
    }
  });

  // Anti-Browser Interceptor: never let electron open a new window directly.
  win.webContents.setWindowOpenHandler(({ url }) => {
    for (const l of openUrlListeners) {
      try { l(url); } catch { /* listener error — still deny */ }
    }
    win.webContents.send('lr:open-url', url);
    return { action: 'deny' };
  });
}

// Only one copy of the app may run. A second launch (desktop shortcut, Start
// menu, installer relaunch) just brings the already-open window forward, so two
// copies never fight over the same data, tray icon and Ctrl+Shift+L shortcut.
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (app.isReady()) showMainWindow();
  });
}

if (gotSingleInstanceLock) app.whenReady().then(() => {
  ipcMain.on('lr:open-url-ack', () => { /* kept for future use */ });

  ipcMain.on('lr:open-external', (_e, url) => {
    try {
      const u = new URL(String(url));
      if (u.protocol === 'http:' || u.protocol === 'https:') shell.openExternal(u.toString());
    } catch { /* ignore invalid URL */ }
  });

  ipcMain.handle('lr:sync-start', () => startSyncServer());
  ipcMain.handle('lr:sync-stop', () => { stopSyncServer(); return { ok: true }; });
  ipcMain.on('lr:sync-snapshot', (_e, json) => {
    if (typeof json === 'string') syncSnapshot = json;
  });

  ipcMain.handle('lr:update-check', async () => {
    if (!app.isPackaged || !autoUpdater) return { unpackaged: true };
    try {
      await autoUpdater.checkForUpdates();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err ? String(err.message || err) : 'Update check failed' };
    }
  });
  ipcMain.handle('lr:update-download', async () => {
    if (!app.isPackaged || !autoUpdater) return { unpackaged: true };
    try {
      await autoUpdater.downloadUpdate();
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err ? String(err.message || err) : 'Download failed' };
    }
  });
  ipcMain.handle('lr:update-install', () => {
    if (!app.isPackaged || !autoUpdater) return { unpackaged: true };
    isQuitting = true;
    // Silent install, then relaunch: no installer wizard for an in-app update.
    setImmediate(() => autoUpdater.quitAndInstall(true, true));
    return { ok: true };
  });

  initAutoUpdater();
  createWindow();
  createTray();

  try {
    globalShortcut.register('CommandOrControl+Shift+L', () => triggerQuickCapture());
  } catch { /* ignore if shortcut is already taken */ }

  app.on('activate', () => {
    showMainWindow();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  stopSyncServer();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (isQuitting) app.quit();
});
