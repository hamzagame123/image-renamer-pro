import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('smartRenamer', {
  selectFiles: () => ipcRenderer.invoke('select-files'),
  selectFolder: () => ipcRenderer.invoke('select-folder'),
  processFiles: (paths, options) => ipcRenderer.invoke('process-files', { paths, options }),
  applyRenames: (items) => ipcRenderer.invoke('apply-renames', items),
  getHistory: () => ipcRenderer.invoke('get-history'),
  undoLast: () => ipcRenderer.invoke('undo-last'),
  redoLast: () => ipcRenderer.invoke('redo-last'),
  clearHistory: () => ipcRenderer.invoke('clear-history'),
  exportHistory: (format) => ipcRenderer.invoke('export-history', { format }),
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  addWatchedFolder: (folder) => ipcRenderer.invoke('add-watched-folder', folder),
  removeWatchedFolder: (folder) => ipcRenderer.invoke('remove-watched-folder', folder),
  openInFolder: (filePath) => ipcRenderer.invoke('open-in-folder', filePath),
  onWatcherQueued: (callback) => ipcRenderer.on('watcher-queued', (_event, data) => callback(data)),
  onHistoryUpdated: (callback) => ipcRenderer.on('history-updated', (_event, history) => callback(history)),
  onRenameError: (callback) => ipcRenderer.on('rename-error', (_event, payload) => callback(payload))
});
