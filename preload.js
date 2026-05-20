const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Window controls
  minimize: () => ipcRenderer.send('window-minimize'),
  close: () => ipcRenderer.send('window-close'),
  
  // Data persistence
  getLogs: () => ipcRenderer.invoke('get-logs'),
  saveLogs: (logs) => ipcRenderer.invoke('save-logs', logs),
  
  // Settings
  getSettings: () => ipcRenderer.invoke('get-settings'),
  saveSettings: (settings) => ipcRenderer.invoke('save-settings', settings),
  
  // Dynamic window behavior
  setAlwaysOnTop: (value) => ipcRenderer.invoke('set-always-on-top', value),
  setWindowMode: (mode) => ipcRenderer.invoke('set-window-mode', mode),

  // Notification of layout configuration
  onSettingsChanged: (callback) => ipcRenderer.on('settings-changed', (event, data) => callback(data))
});
