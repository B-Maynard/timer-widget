// DOM Elements
const btnMinimize = document.getElementById('btn-minimize');
const btnClose = document.getElementById('btn-close');
const statusBadge = document.getElementById('status-badge');
const statusText = document.getElementById('status-text');
const timerDisplay = document.getElementById('timer-display');
const btnAction = document.getElementById('btn-action');
const btnLabel = document.getElementById('btn-label');
const toggleHistory = document.getElementById('toggle-history');
const btnToggleHistory = document.getElementById('btn-toggle-history');
const historySection = document.getElementById('history-section');
const historyList = document.getElementById('history-list');
const btnSettingsToggle = document.getElementById('btn-settings-toggle');
const btnSettingsClose = document.getElementById('btn-settings-close');
const settingsOverlay = document.getElementById('settings-overlay');
const selectMode = document.getElementById('select-mode');
const toggleOntop = document.getElementById('toggle-ontop');
const btnExportLogs = document.getElementById('btn-export-logs');
const btnClearLogs = document.getElementById('btn-clear-logs');
const layoutModeIndicator = document.getElementById('layout-mode-indicator');
const widgetContainer = document.getElementById('widget-container');

// Timer State
let isTracking = false;
let startTime = null;
let timerInterval = null;
let logs = [];
let settings = { alwaysOnTop: true, mode: 'widget' };

// Initial Startup & Load
window.addEventListener('DOMContentLoaded', async () => {
  // 1. Fetch settings from main process
  settings = await window.api.getSettings();
  applySettingsUI(settings);
  
  // 2. Fetch logs from file storage
  logs = await window.api.getLogs();
  renderLogs();
  
  // 3. Setup IPC listener for settings updates
  window.api.onSettingsChanged((updatedSettings) => {
    settings = updatedSettings;
    applySettingsUI(settings);
  });

  // 4. Recover active tracking session if any
  recoverActiveSession();

  // 5. Add UI Event Listeners
  setupEventListeners();
});

// Event listeners attachment
function setupEventListeners() {
  // Window controls
  btnMinimize.addEventListener('click', () => window.api.minimize());
  btnClose.addEventListener('click', () => window.api.close());

  // Action Button
  btnAction.addEventListener('click', handleActionButton);

  // Expandable History Panel
  toggleHistory.addEventListener('click', () => {
    historySection.classList.toggle('collapsed');
  });

  // Settings Drawer triggers
  btnSettingsToggle.addEventListener('click', () => {
    settingsOverlay.classList.add('show');
  });

  btnSettingsClose.addEventListener('click', () => {
    settingsOverlay.classList.remove('show');
  });

  // Settings inputs
  selectMode.addEventListener('change', async () => {
    settings.mode = selectMode.value;
    await window.api.setWindowMode(settings.mode);
  });

  toggleOntop.addEventListener('change', async () => {
    settings.alwaysOnTop = toggleOntop.checked;
    await window.api.setAlwaysOnTop(settings.alwaysOnTop);
  });

  // Clear logs button
  btnClearLogs.addEventListener('click', async () => {
    if (confirm('Are you sure you want to delete ALL tracking logs? This cannot be undone.')) {
      logs = [];
      await window.api.saveLogs(logs);
      renderLogs();
      settingsOverlay.classList.remove('show');
    }
  });

  // Export logs to CSV
  btnExportLogs.addEventListener('click', exportLogsToCSV);
}

// Recover active tracking state from LocalStorage on launch
function recoverActiveSession() {
  const savedStartTime = localStorage.getItem('active_session_start');
  if (savedStartTime) {
    startTime = parseInt(savedStartTime, 10);
    isTracking = true;
    
    // Update UI components
    btnAction.classList.remove('stop-state');
    btnAction.classList.add('active-state');
    btnLabel.textContent = 'Stop Tracking';
    
    statusBadge.classList.add('active');
    statusText.textContent = 'Tracking';
    
    // Start the counting interval
    tickTimer();
    timerInterval = setInterval(tickTimer, 200);
  }
}

// Apply settings state to UI layout
function applySettingsUI(currentSettings) {
  selectMode.value = currentSettings.mode;
  toggleOntop.checked = currentSettings.alwaysOnTop;
  
  if (currentSettings.mode === 'tray') {
    layoutModeIndicator.textContent = 'Menu Dropdown';
    layoutModeIndicator.style.color = '#38bdf8'; // Blue color for distinction
    layoutModeIndicator.style.background = 'rgba(56, 189, 248, 0.1)';
    layoutModeIndicator.style.borderColor = 'rgba(56, 189, 248, 0.2)';
    
    // In tray mode, we force close button to hide instead of exit,
    // so let's adjust tooltip helper
    btnClose.setAttribute('title', 'Hide Window');
  } else {
    layoutModeIndicator.textContent = 'Widget Mode';
    layoutModeIndicator.style.color = '#6366f1';
    layoutModeIndicator.style.background = 'rgba(99, 102, 241, 0.1)';
    layoutModeIndicator.style.borderColor = 'rgba(99, 102, 241, 0.2)';
    btnClose.setAttribute('title', 'Close');
  }
}

// Action Button Start/Stop Toggle handler
async function handleActionButton() {
  if (!isTracking) {
    // Start tracking
    isTracking = true;
    startTime = Date.now();
    localStorage.setItem('active_session_start', startTime.toString());

    // Update UI elements
    btnAction.classList.remove('stop-state');
    btnAction.classList.add('active-state');
    btnLabel.textContent = 'Stop Tracking';

    statusBadge.classList.add('active');
    statusText.textContent = 'Tracking';

    // Start interval
    tickTimer();
    timerInterval = setInterval(tickTimer, 200);
  } else {
    // Stop tracking
    isTracking = false;
    const endTime = Date.now();
    clearInterval(timerInterval);
    localStorage.removeItem('active_session_start');

    // Reset UI
    btnAction.classList.remove('active-state');
    btnAction.classList.add('stop-state');
    btnLabel.textContent = 'Start Tracking';

    statusBadge.classList.remove('active');
    statusText.textContent = 'Idle';
    timerDisplay.textContent = '00:00:00';

    // Append log entry
    const durationMs = endTime - startTime;
    // Skip logs shorter than 1 second to avoid spam clicking
    if (durationMs >= 1000) {
      const newLog = {
        id: 'log_' + Date.now(),
        date: formatDateKey(new Date(startTime)), // format: YYYY-MM-DD
        startTime: formatTimeStr(new Date(startTime)),
        endTime: formatTimeStr(new Date(endTime)),
        durationMs: durationMs
      };
      
      logs.unshift(newLog); // Prepend to show first
      await window.api.saveLogs(logs);
      renderLogs();
    }
  }
}

// Tick timer update
function tickTimer() {
  if (!startTime) return;
  const elapsed = Date.now() - startTime;
  timerDisplay.textContent = formatMsToTimerString(elapsed);
}

// Render dynamic log list grouped by day
function renderLogs() {
  historyList.innerHTML = '';
  
  if (logs.length === 0) {
    historyList.innerHTML = `
      <div class="empty-state">
        <p>No tracking logs yet.</p>
        <span>Click start to log your first session.</span>
      </div>
    `;
    return;
  }

  // Group logs by date key (YYYY-MM-DD)
  const grouped = {};
  logs.forEach(log => {
    const key = log.date || 'Unknown Date';
    if (!grouped[key]) {
      grouped[key] = {
        items: [],
        totalMs: 0
      };
    }
    grouped[key].items.push(log);
    grouped[key].totalMs += log.durationMs || 0;
  });

  // Sort dates descending
  const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  sortedDates.forEach(dateKey => {
    const group = grouped[dateKey];
    const dayLabel = getDayLabel(dateKey);
    const dayTotalFormatted = formatMsToReadable(group.totalMs);

    // Create day group element
    const groupContainer = document.createElement('div');
    groupContainer.className = 'history-day-group';

    // Day Header
    const headerDiv = document.createElement('div');
    headerDiv.className = 'day-header';
    headerDiv.innerHTML = `
      <span>${dayLabel}</span>
      <span class="day-total-duration">Total: ${dayTotalFormatted}</span>
    `;
    groupContainer.appendChild(headerDiv);

    // Render individual log rows inside group
    group.items.forEach(log => {
      const logItem = document.createElement('div');
      logItem.className = 'log-item';
      logItem.innerHTML = `
        <div class="log-time-range">
          <span class="log-times">${log.startTime} - ${log.endTime}</span>
          <span class="log-date-label">${formatRawDate(dateKey)}</span>
        </div>
        <div class="log-right">
          <span class="log-duration">${formatMsToReadableCompact(log.durationMs)}</span>
          <button class="btn-delete-log" data-id="${log.id}" title="Delete log">
            <svg viewBox="0 0 24 24" width="12" height="12">
              <path fill="currentColor" d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
            </svg>
          </button>
        </div>
      `;
      groupContainer.appendChild(logItem);
    });

    historyList.appendChild(groupContainer);
  });

  // Add click handlers for delete buttons
  document.querySelectorAll('.btn-delete-log').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const logId = btn.getAttribute('data-id');
      if (confirm('Are you sure you want to delete this log entry?')) {
        logs = logs.filter(log => log.id !== logId);
        await window.api.saveLogs(logs);
        renderLogs();
      }
    });
  });
}

// Formatting Helper Functions

// Formats milliseconds to full clock text HH:MM:SS
function formatMsToTimerString(ms) {
  let seconds = Math.floor(ms / 1000);
  let minutes = Math.floor(seconds / 60);
  let hours = Math.floor(minutes / 60);

  seconds = seconds % 60;
  minutes = minutes % 60;

  const h = hours.toString().padStart(2, '0');
  const m = minutes.toString().padStart(2, '0');
  const s = seconds.toString().padStart(2, '0');

  return `${h}:${m}:${s}`;
}

// Format milliseconds to user-readable list string e.g. "2h 45m 12s"
function formatMsToReadable(ms) {
  let seconds = Math.floor(ms / 1000);
  let minutes = Math.floor(seconds / 60);
  let hours = Math.floor(minutes / 60);

  seconds = seconds % 60;
  minutes = minutes % 60;

  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);
  return parts.join(' ');
}

// Format milliseconds to compact badge text e.g. "01:24:12" or "45s"
function formatMsToReadableCompact(ms) {
  let seconds = Math.floor(ms / 1000);
  let minutes = Math.floor(seconds / 60);
  let hours = Math.floor(minutes / 60);

  if (hours === 0 && minutes === 0) {
    return `${seconds}s`;
  }
  
  seconds = seconds % 60;
  minutes = minutes % 60;

  const h = hours > 0 ? hours.toString().padStart(2, '0') + ':' : '';
  const m = minutes.toString().padStart(2, '0');
  const s = seconds.toString().padStart(2, '0');

  return `${h}${m}:${s}`;
}

// Formats Date object to YYYY-MM-DD local key
function formatDateKey(date) {
  const year = date.getFullYear();
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const day = date.getDate().toString().padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Formats Date object to readable time: HH:MM:SS AM/PM
function formatTimeStr(date) {
  let hours = date.getHours();
  const minutes = date.getMinutes().toString().padStart(2, '0');
  const seconds = date.getSeconds().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'PM' : 'AM';
  
  hours = hours % 12;
  hours = hours ? hours : 12; // key '0' as '12'
  const hrStr = hours.toString().padStart(2, '0');
  
  return `${hrStr}:${minutes}:${seconds} ${ampm}`;
}

// Get user-friendly Day header label
function getDayLabel(dateStr) {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  
  const dateDate = new Date(year, month, day);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  if (dateDate.toDateString() === today.toDateString()) {
    return 'Today';
  } else if (dateDate.toDateString() === yesterday.toDateString()) {
    return 'Yesterday';
  } else {
    // Format: Tuesday, May 19
    const options = { weekday: 'long', month: 'short', day: 'numeric' };
    return dateDate.toLocaleDateString(undefined, options);
  }
}

// Formats YYYY-MM-DD back into user readable format e.g. "May 19, 2026"
function formatRawDate(dateStr) {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);
  
  const dateDate = new Date(year, month, day);
  const options = { month: 'short', day: 'numeric', year: 'numeric' };
  return dateDate.toLocaleDateString(undefined, options);
}

// Export history logs to CSV format
function exportLogsToCSV() {
  if (logs.length === 0) {
    alert('No logs to export.');
    return;
  }

  let csvContent = 'data:text/csv;charset=utf-8,';
  // CSV headers
  csvContent += 'Date,Start Time,End Time,Duration (Seconds),Duration (Formatted)\r\n';

  logs.forEach(log => {
    const formattedDuration = formatMsToReadable(log.durationMs);
    const durationSec = Math.floor(log.durationMs / 1000);
    // Escape csv cells if needed
    const row = `"${formatRawDate(log.date)}","${log.startTime}","${log.endTime}",${durationSec},"${formattedDuration}"`;
    csvContent += row + '\r\n';
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `time-logs-export-${formatDateKey(new Date())}.csv`);
  document.body.appendChild(link); // Required for FF
  link.click();
  document.body.removeChild(link);
}
