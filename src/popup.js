// Auto Page Turner - Popup Script

let currentTabId = null;
let disconnected = true;

const statusBar = document.getElementById('statusBar');
const statusText = document.getElementById('statusText');
const speedBadge = document.getElementById('speedBadge');
const toggleBtn = document.getElementById('toggleBtn');
const speedSlider = document.getElementById('speedSlider');
const speedDisplay = document.getElementById('speedDisplay');
const speedPresets = document.querySelectorAll('.preset-btn');
const progressFill = document.getElementById('progressFill');
const progressPercent = document.getElementById('progressPercent');
const errorBox = document.getElementById('errorBox');
const containerSelect = document.getElementById('containerSelect');

function updateUI(status) {
  statusBar.className = `status-bar ${status.enabled ? 'on' : 'off'}`;
  statusText.textContent = status.enabled ? '翻页中...' : '已停止';
  speedBadge.textContent = `速度 ${status.speed}x`;
  speedBadge.style.opacity = status.enabled ? '1' : '0.5';

  toggleBtn.className = `toggle-btn ${status.enabled ? 'stop' : 'start'}`;
  toggleBtn.textContent = status.enabled ? '停止翻页' : '开始翻页';

  speedSlider.value = Math.min(status.speed, 5);
  speedDisplay.textContent = status.speed < 1 ? status.speed.toFixed(1) : status.speed;
  speedPresets.forEach(btn => {
    btn.classList.toggle('active', parseFloat(btn.dataset.speed) === status.speed);
  });

  if (status.scrollHeight > 0) {
    const percent = Math.min(100, Math.round((status.scrollTop / status.scrollHeight) * 100));
    progressFill.style.width = `${percent}%`;
    progressPercent.textContent = percent;
  }
}

function updateContainerSelect(containers, current) {
  containerSelect.innerHTML = '';
  containers.forEach((name, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = name;
    containerSelect.appendChild(opt);
  });
  // Select current container
  const idx = containers.indexOf(current);
  if (idx >= 0) containerSelect.selectedIndex = idx;
  containerSelect.disabled = false;
}

function showDisconnected() {
  disconnected = true;
  statusBar.className = 'status-bar off';
  statusText.textContent = '未连接';
  speedBadge.textContent = '';
  toggleBtn.disabled = true;
  toggleBtn.style.opacity = '0.5';
  toggleBtn.textContent = '刷新页面后重试';
  speedSlider.disabled = true;
  speedSlider.style.opacity = '0.5';
  speedPresets.forEach(btn => { btn.style.opacity = '0.5'; btn.style.pointerEvents = 'none'; });
  containerSelect.disabled = true;
  containerSelect.innerHTML = '<option>未连接</option>';
  errorBox.style.display = 'block';
  progressFill.style.width = '0%';
  progressPercent.textContent = '-';
}

function showConnected(status) {
  disconnected = false;
  errorBox.style.display = 'none';
  toggleBtn.disabled = false;
  toggleBtn.style.opacity = '1';
  speedSlider.disabled = false;
  speedSlider.style.opacity = '1';
  speedPresets.forEach(btn => { btn.style.opacity = '1'; btn.style.pointerEvents = ''; });
  updateUI(status);
}

function sendToContent(type, payload = {}) {
  return new Promise((resolve, reject) => {
    if (!currentTabId) return reject('no tab');
    chrome.tabs.sendMessage(currentTabId, { type, ...payload }, (response) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError.message);
      } else {
        resolve(response);
      }
    });
  });
}

async function refresh() {
  if (!currentTabId) return;
  try {
    const [status, containersRes] = await Promise.all([
      sendToContent('getStatus'),
      sendToContent('getContainers')
    ]);
    if (disconnected) {
      showConnected(status);
    } else {
      updateUI(status);
    }
    if (containersRes && containersRes.containers) {
      updateContainerSelect(containersRes.containers, containersRes.current);
    }
  } catch {
    showDisconnected();
  }
}

// Get current active tab on popup open
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  if (tabs[0]) {
    currentTabId = tabs[0].id;
    refresh();
  } else {
    showDisconnected();
  }
});

toggleBtn.addEventListener('click', async () => {
  if (disconnected) return;
  try {
    await sendToContent('toggle');
    refresh();
  } catch {
    showDisconnected();
  }
});

speedSlider.addEventListener('input', async () => {
  if (disconnected) return;
  try {
    await sendToContent('setSpeed', { speed: parseFloat(speedSlider.value) });
    refresh();
  } catch {
    showDisconnected();
  }
});

speedPresets.forEach(btn => {
  btn.addEventListener('click', async () => {
    if (disconnected) return;
    const speed = parseFloat(btn.dataset.speed);
    speedSlider.value = speed;
    try {
      await sendToContent('setSpeed', { speed });
      refresh();
    } catch {
      showDisconnected();
    }
  });
});

containerSelect.addEventListener('change', async () => {
  if (disconnected) return;
  try {
    await sendToContent('setContainer', { index: parseInt(containerSelect.value) });
    refresh();
  } catch {
    showDisconnected();
  }
});

// Poll status for live updates
setInterval(refresh, 1000);