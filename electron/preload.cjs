const { contextBridge, ipcRenderer } = require('electron');

// Read-only preload bridge — no raw Node APIs leak into the renderer.
contextBridge.exposeInMainWorld('lrShell', {
  onOpenUrl: (cb) => {
    const handler = (_e, url) => cb(url);
    ipcRenderer.on('lr:open-url', handler);
    return () => ipcRenderer.removeListener('lr:open-url', handler);
  },
  openExternal: (url) => ipcRenderer.send('lr:open-external', String(url)),
  onQuickCapture: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('lr:quick-capture', handler);
    return () => ipcRenderer.removeListener('lr:quick-capture', handler);
  },
  startSync: () => ipcRenderer.invoke('lr:sync-start'),
  stopSync: () => ipcRenderer.invoke('lr:sync-stop'),
  updateSyncSnapshot: (json) => ipcRenderer.send('lr:sync-snapshot', String(json)),
  onSyncReceived: (cb) => {
    const handler = (_e, json) => cb(json);
    ipcRenderer.on('lr:sync-received', handler);
    return () => ipcRenderer.removeListener('lr:sync-received', handler);
  },
  onSyncStopped: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('lr:sync-stopped', handler);
    return () => ipcRenderer.removeListener('lr:sync-stopped', handler);
  },
  checkUpdate: () => ipcRenderer.invoke('lr:update-check'),
  downloadUpdate: () => ipcRenderer.invoke('lr:update-download'),
  installUpdate: () => ipcRenderer.invoke('lr:update-install'),
  onUpdateStatus: (cb) => {
    const handler = (_e, payload) => cb(payload);
    ipcRenderer.on('lr:update-status', handler);
    return () => ipcRenderer.removeListener('lr:update-status', handler);
  },
});
