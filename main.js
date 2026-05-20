const { app, BrowserWindow, Tray, ipcMain, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

// Create the tray icon image if it doesn't exist
const iconPath = path.join(__dirname, 'tray-icon.png');
if (!fs.existsSync(iconPath)) {
  const iconBase64 = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAACXBIWXMAAAsTAAALEwEAmpwYAAACTElEQVRYR8WXv0sUYRjHP8+7s6KDFsEtEtziIMhBoZtDsGvQDdwhCGpqaWhoCmsKWkK3prAGh6CgpamxIaghoSEoKGhpamxIDm5I7vR9nhfveR29O727q/fAD154n+d9n+e55/s8H6Kq1Cr8d6qRjUqOa25wW05wB8fBOMD6K+N13P4D15m5u89HfsCjWpXhCswW+2DAPXk2Kk8lR+QpD5f5q6C4mE58G5g0TpxeXh48aDX40gvw7X6dSc0QjEsv5Y3kibw7gO4zWn8uQJ+fB8Zc57vkmTznc4kfgD/4tD6HwM8D3zFf1q/lpf7E95K/eP8u77X/m4GxB6OewZ3W76k8H5Un8nzWn5Z/Zc29N/u3Q8tU4Lw9A7jD2iV9XspzyTNy9aVvFv61tfdp761NrwJj7qX1Vv167bK8/d9d/Wv7t2/rNq3AWDH/A3sGd2b95/L8L/eC8lS+lV651c6/a+cfa/PPrWp0aJkB8V1l40Dk8W29jGfP9f61/d/1XlX4u8e+1X0DGNts+5Z3d94+a9rO19bX2j9p7y/fALb24E5t74O2bXvXq3kL1tfe7/B52+8HwNgXFp+H1oGkUa/W44H1/n669w/7t0XLYGA1m7/uGe9Y21+TPrv2PmrZtveV9v5gH2Hw80U92823qWf7mffV9r7Q3tffCwbG/GvA3r+x/zdr7/uWfR33v/7e/6V3wP8GfsU64j/gYh3xH3CxjvgPuFhH/AdcrCP+A/42+A16z7T7p/wDbgAAAABJRU5ErkJggg==';
  fs.writeFileSync(iconPath, Buffer.from(iconBase64, 'base64'));
}

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  return;
}

let mainWindow = null;
let tray = null;

// File paths
const userDataPath = app.getPath('userData');
const logsFilePath = path.join(userDataPath, 'time-logs.json');
const settingsFilePath = path.join(userDataPath, 'settings.json');

// Default configurations
let settings = {
  alwaysOnTop: true,
  mode: 'widget' // 'widget' (floating on desktop) or 'tray' (dropdown from tray icon)
};

// Load settings on startup
function loadSettings() {
  try {
    if (fs.existsSync(settingsFilePath)) {
      const data = fs.readFileSync(settingsFilePath, 'utf8');
      settings = { ...settings, ...JSON.parse(data) };
    }
  } catch (err) {
    console.error('Error loading settings:', err);
  }
}

// Save settings to disk
function saveSettingsOnDisk() {
  try {
    fs.writeFileSync(settingsFilePath, JSON.stringify(settings, null, 2), 'utf8');
  } catch (err) {
    console.error('Error saving settings:', err);
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 320,
    height: 480,
    frame: false,
    transparent: true,
    resizable: false,
    show: false,
    alwaysOnTop: settings.alwaysOnTop,
    skipTaskbar: settings.mode === 'tray',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');

  mainWindow.once('ready-to-show', () => {
    applyWindowMode();
  });

  // If we click outside the app while in tray mode, automatically hide it
  mainWindow.on('blur', () => {
    if (settings.mode === 'tray') {
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function applyWindowMode() {
  if (!mainWindow) return;

  if (settings.mode === 'tray') {
    mainWindow.setSkipTaskbar(true);
    mainWindow.setAlwaysOnTop(true);
    mainWindow.hide();
  } else {
    mainWindow.setSkipTaskbar(false);
    mainWindow.setAlwaysOnTop(settings.alwaysOnTop);
    
    // Center the widget on the desktop for the first show
    mainWindow.center();
    mainWindow.show();
  }
}

function setupTray() {
  const trayImage = nativeImage.createFromPath(iconPath).resize({ width: 18, height: 18 });
  tray = new Tray(trayImage);
  tray.setToolTip('Timer Widget');

  tray.on('click', () => {
    if (!mainWindow) return;
    
    if (settings.mode === 'tray') {
      if (mainWindow.isVisible()) {
        mainWindow.hide();
      } else {
        positionWindowAtTray();
        mainWindow.show();
        mainWindow.focus();
      }
    } else {
      // In widget mode, clicking tray simply toggles show/focus
      if (mainWindow.isVisible()) {
        if (mainWindow.isFocused()) {
          mainWindow.hide();
        } else {
          mainWindow.focus();
        }
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
    }
  });
}

// Calculate the positioning of the window near the tray icon
function positionWindowAtTray() {
  if (!mainWindow || !tray) return;

  const windowBounds = mainWindow.getBounds();
  const trayBounds = tray.getBounds();
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenWidth, height: screenHeight } = primaryDisplay.workAreaSize;

  let x = 0;
  let y = 0;

  // macOS menu bar is at the top. Windows taskbar can be anywhere.
  // Center window horizontally relative to the tray icon
  x = Math.round(trayBounds.x + (trayBounds.width / 2) - (windowBounds.width / 2));
  
  // Align vertically
  if (trayBounds.y < screenHeight / 2) {
    // Tray is at the top (macOS menu bar or top Windows taskbar)
    y = Math.round(trayBounds.y + trayBounds.height + 4);
  } else {
    // Tray is at the bottom (Standard Windows taskbar)
    y = Math.round(trayBounds.y - windowBounds.height - 4);
  }

  // Prevent window from going off-screen horizontally
  if (x < 0) x = 4;
  if (x + windowBounds.width > screenWidth) {
    x = screenWidth - windowBounds.width - 4;
  }

  mainWindow.setPosition(x, y, false);
}

// Handle IPC Invocation for Data Storage & IPC Window Controls
ipcMain.handle('get-logs', () => {
  try {
    if (fs.existsSync(logsFilePath)) {
      const data = fs.readFileSync(logsFilePath, 'utf8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Error reading logs:', err);
  }
  return [];
});

ipcMain.handle('save-logs', (event, logs) => {
  try {
    fs.writeFileSync(logsFilePath, JSON.stringify(logs, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('Error writing logs:', err);
    return false;
  }
});

ipcMain.handle('get-settings', () => {
  return settings;
});

ipcMain.handle('save-settings', (event, newSettings) => {
  settings = { ...settings, ...newSettings };
  saveSettingsOnDisk();
  
  if (mainWindow) {
    applyWindowMode();
    // Notify frontend
    mainWindow.webContents.send('settings-changed', settings);
  }
  return true;
});

ipcMain.handle('set-always-on-top', (event, value) => {
  settings.alwaysOnTop = value;
  saveSettingsOnDisk();
  if (mainWindow && settings.mode === 'widget') {
    mainWindow.setAlwaysOnTop(value);
  }
  return true;
});

ipcMain.handle('set-window-mode', (event, mode) => {
  settings.mode = mode;
  saveSettingsOnDisk();
  applyWindowMode();
  return true;
});

// App window control IPC
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-close', () => {
  if (mainWindow) {
    // If in tray mode, close button can just hide it
    if (settings.mode === 'tray') {
      mainWindow.hide();
    } else {
      app.quit();
    }
  }
});

// Secondary instance behavior
app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
});

app.on('ready', () => {
  loadSettings();
  createWindow();
  setupTray();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
