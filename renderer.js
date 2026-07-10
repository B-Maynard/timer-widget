// DOM Elements
const statusBadge = document.getElementById('status-badge');
const statusText = document.getElementById('status-text');
const timerDisplay = document.getElementById('timer-display');
const btnAction = document.getElementById('btn-action');
const btnLabel = document.getElementById('btn-label');
const toggleHistory = document.getElementById('toggle-history');
const historySection = document.getElementById('history-section');
const historyList = document.getElementById('history-list');
const btnExportLogs = document.getElementById('btn-export-logs');
const btnClearLogs = document.getElementById('btn-clear-logs');

// Timer State
let isTracking = false;
let startTime = null;
let timerInterval = null;
let logs = [];

// --- Inline confirmation dialog ---
function showConfirm(message) {
  return new Promise(resolve => {
    const overlay = document.getElementById('confirm-overlay');
    const msg = document.getElementById('confirm-message');
    const btnOk = document.getElementById('confirm-ok');
    const btnCancel = document.getElementById('confirm-cancel');
    msg.textContent = message;
    overlay.classList.add('active');
    function done(result) {
      overlay.classList.remove('active');
      btnOk.removeEventListener('click', onOk);
      btnCancel.removeEventListener('click', onCancel);
      resolve(result);
    }
    function onOk() { done(true); }
    function onCancel() { done(false); }
    btnOk.addEventListener('click', onOk);
    btnCancel.addEventListener('click', onCancel);
  });
}

// --- chrome.storage.local helpers ---
function storageGet(keys) {
  return new Promise(resolve => chrome.storage.local.get(keys, resolve));
}
function storageSet(data) {
  return new Promise(resolve => chrome.storage.local.set(data, resolve));
}

// --- chrome.storage.sync helpers (individual items, filtered by 'log_' prefix) ---
function syncSaveLog(log) {
  return new Promise(resolve => {
    try { chrome.storage.sync.set({ [log.id]: log }, resolve); } catch { resolve(); }
  });
}
function syncDeleteLog(id) {
  return new Promise(resolve => {
    try { chrome.storage.sync.remove(id, resolve); } catch { resolve(); }
  });
}
function syncGetAllLogs() {
  return new Promise(resolve => {
    try {
      chrome.storage.sync.get(null, data => {
        resolve(
          Object.keys(data).filter(k => k.startsWith('log_')).map(k => data[k])
            .sort((a, b) => b.id.localeCompare(a.id))
        );
      });
    } catch { resolve([]); }
  });
}
function syncClearAll() {
  return new Promise(resolve => {
    try {
      chrome.storage.sync.get(null, data => {
        const keys = Object.keys(data).filter(k => k.startsWith('log_'));
        keys.length ? chrome.storage.sync.remove(keys, resolve) : resolve();
      });
    } catch { resolve(); }
  });
}

// Initial load
document.addEventListener('DOMContentLoaded', async () => {
  const data = await storageGet({ logs: [], activeSessionStart: null });
  logs = data.logs || [];

  // Merge local cache with sync (sync is source of truth, keep pending local-only logs)
  const syncLogs = await syncGetAllLogs();
  const syncIds = new Set(syncLogs.map(l => l.id));
  const pending = logs.filter(l => !syncIds.has(l.id));
  logs = [...syncLogs, ...pending].sort((a, b) => b.id.localeCompare(a.id));
  await storageSet({ logs });

  // Push any local-only logs to sync (migration on first run + retry failed writes)
  for (const log of pending) await syncSaveLog(log);

  renderLogs();

  // Recover active session
  if (data.activeSessionStart) {
    startTime = data.activeSessionStart;
    isTracking = true;
    btnAction.classList.remove('stop-state');
    btnAction.classList.add('active-state');
    btnLabel.textContent = 'Stop Tracking';
    statusBadge.classList.add('active');
    statusText.textContent = 'Tracking';
    tickTimer();
    timerInterval = setInterval(tickTimer, 200);
  }

  // Event listeners
  btnAction.addEventListener('click', handleActionButton);
  toggleHistory.addEventListener('click', () => historySection.classList.toggle('collapsed'));
  btnExportLogs.addEventListener('click', exportLogsToCSV);
  btnClearLogs.addEventListener('click', clearAllLogs);

  // Live sync: reflect remote changes in the popup when open
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    if (!Object.keys(changes).some(k => k.startsWith('log_'))) return;
    syncGetAllLogs().then(syncLogs => {
      const syncIds = new Set(syncLogs.map(l => l.id));
      const pending = logs.filter(l => !syncIds.has(l.id));
      logs = [...syncLogs, ...pending].sort((a, b) => b.id.localeCompare(a.id));
      storageSet({ logs }).then(() => renderLogs());
    });
  });
});

// Start / Stop
async function handleActionButton() {
  if (!isTracking) {
    isTracking = true;
    startTime = Date.now();
    await storageSet({ activeSessionStart: startTime });

    btnAction.classList.remove('stop-state');
    btnAction.classList.add('active-state');
    btnLabel.textContent = 'Stop Tracking';
    statusBadge.classList.add('active');
    statusText.textContent = 'Tracking';

    tickTimer();
    timerInterval = setInterval(tickTimer, 200);
  } else {
    isTracking = false;
    const endTime = Date.now();
    clearInterval(timerInterval);
    await storageSet({ activeSessionStart: null });

    btnAction.classList.remove('active-state');
    btnAction.classList.add('stop-state');
    btnLabel.textContent = 'Start Tracking';
    statusBadge.classList.remove('active');
    statusText.textContent = 'Idle';
    timerDisplay.textContent = '00:00:00';

    const durationMs = endTime - startTime;
    if (durationMs >= 1000) {
      const entry = {
        id: 'log_' + Date.now(),
        date: formatDateKey(new Date(startTime)),
        startTime: formatTimeStr(new Date(startTime)),
        endTime: formatTimeStr(new Date(endTime)),
        durationMs
      };
      logs.unshift(entry);
      await storageSet({ logs });
      await syncSaveLog(entry);
      renderLogs();
    }
  }
}

function tickTimer() {
  if (!startTime) return;
  timerDisplay.textContent = formatMsToTimerString(Date.now() - startTime);
}

function renderLogs() {
  historyList.innerHTML = '';

  if (logs.length === 0) {
    historyList.innerHTML = `
      <div class="empty-state">
        <p>No tracking logs yet.</p>
        <span>Click start to log your first session.</span>
      </div>`;
    return;
  }

  // Group by date
  const grouped = {};
  logs.forEach(log => {
    const key = log.date || 'Unknown Date';
    if (!grouped[key]) grouped[key] = { items: [], totalMs: 0 };
    grouped[key].items.push(log);
    grouped[key].totalMs += log.durationMs || 0;
  });

  const sortedDates = Object.keys(grouped).sort((a, b) => b.localeCompare(a));

  sortedDates.forEach(dateKey => {
    const group = grouped[dateKey];
    const dayLabel = getDayLabel(dateKey);
    const dayTotal = formatMsToReadable(group.totalMs);

    const container = document.createElement('div');
    container.className = 'history-day-group';

    const header = document.createElement('div');
    header.className = 'day-header';
    header.innerHTML = `<span>${dayLabel}</span><span class="day-total-duration">Total: ${dayTotal}</span>`;
    container.appendChild(header);

    group.items.forEach(log => {
      const item = document.createElement('div');
      item.className = 'log-item';
      item.innerHTML = `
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
        </div>`;
      container.appendChild(item);
    });

    historyList.appendChild(container);
  });

  // Delete handlers
  document.querySelectorAll('.btn-delete-log').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (await showConfirm('Delete this log entry?')) {
        const id = btn.getAttribute('data-id');
        logs = logs.filter(l => l.id !== id);
        await storageSet({ logs });
        await syncDeleteLog(id);
        renderLogs();
      }
    });
  });
}

async function clearAllLogs() {
  if (await showConfirm('Delete ALL tracking logs? This cannot be undone.')) {
    logs = [];
    await storageSet({ logs });
    await syncClearAll();
    renderLogs();
  }
}

// --- Formatting helpers ---

function formatMsToTimerString(ms) {
  let s = Math.floor(ms / 1000);
  const h = String(Math.floor(s / 3600)).padStart(2, '0');
  s %= 3600;
  const m = String(Math.floor(s / 60)).padStart(2, '0');
  s = String(s % 60).padStart(2, '0');
  return `${h}:${m}:${s}`;
}

function formatMsToReadable(ms) {
  let s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  const parts = [];
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s || !parts.length) parts.push(`${s}s`);
  return parts.join(' ');
}

function formatMsToReadableCompact(ms) {
  let s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  if (!h && !m) return `${s}s`;
  return (h ? String(h).padStart(2, '0') + ':' : '') +
         String(m).padStart(2, '0') + ':' +
         String(s).padStart(2, '0');
}

function formatDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTimeStr(d) {
  let h = d.getHours();
  const ap = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${String(h).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')} ${ap}`;
}

function getDayLabel(dateStr) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  const date = new Date(y, mo - 1, d);
  const today = new Date();
  const yesterday = new Date(); yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
}

function formatRawDate(dateStr) {
  const [y, mo, d] = dateStr.split('-').map(Number);
  return new Date(y, mo - 1, d).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function exportLogsToCSV() {
  if (!logs.length) { alert('No logs to export.'); return; }
  let csv = 'data:text/csv;charset=utf-8,Date,Start Time,End Time,Duration (Seconds),Duration (Formatted)\r\n';
  logs.forEach(log => {
    csv += `"${formatRawDate(log.date)}","${log.startTime}","${log.endTime}",${Math.floor(log.durationMs / 1000)},"${formatMsToReadable(log.durationMs)}"\r\n`;
  });
  const a = document.createElement('a');
  a.href = encodeURI(csv);
  a.download = `time-logs-export-${formatDateKey(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
