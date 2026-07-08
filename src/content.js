// Auto Page Turner - Content Script
// Handles the actual scrolling logic on the page

const AUTO_TURN_KEY = 'autoPageTurner:config';
const SCROLL_STEP = 0.8; // base px per tick per speed level
const TICK_INTERVAL = 30; // ms between ticks
const NEAR_BOTTOM_THRESHOLD = 300; // px from bottom to be "near"
const BOTTOM_STALL = 1500; // ms to wait for lazy-load before stopping

let scrollTimer = null;
let config = { speed: 3, enabled: false };
let bottomTimer = null;
let scrollContainer = null;
let containerName = '';
let scrollAccum = 0; // fractional scroll accumulator

// Restore persisted config
(function restoreConfig() {
  try {
    const saved = localStorage.getItem(AUTO_TURN_KEY);
    if (saved) {
      config = JSON.parse(saved);
    }
  } catch { /* ignore parse errors */ }
})();

// ── Scrollable container detection ──────────────────────────

function findScrollContainers() {
  const containers = [];

  // Check main document
  if (document.documentElement.scrollHeight > document.documentElement.clientHeight) {
    containers.push({ el: document.documentElement, name: '主页面' });
  }

  // Find nested scrollable elements
  let counter = 1;
  const all = document.querySelectorAll('*');
  for (const el of all) {
    const style = getComputedStyle(el);
    if ((style.overflowY === 'auto' || style.overflowY === 'scroll') &&
        el.scrollHeight > el.clientHeight + 10) {
      const tag = el.tagName.toLowerCase();
      const id = el.id;
      const cls = el.className && typeof el.className === 'string'
        ? el.className.trim().split(/\s+/).filter(c => c).join('.') : '';

      let name;
      if (tag === 'main') name = '主内容区';
      else if (tag === 'article') name = '文章区';
      else if (id && /^(content|main|app|root|page|wrapper|container|article|post)$/i.test(id)) name = `主内容区`;
      else if (id) name = `#${id}`;
      else if (cls && cls.length < 20) name = `.${cls}`;
      else name = `滚动区域 ${counter++}`;

      containers.push({ el, name });
    }
  }

  // Sort by scrollable content area (largest first)
  containers.sort((a, b) =>
    (b.el.scrollHeight - b.el.clientHeight) - (a.el.scrollHeight - a.el.clientHeight)
  );

  return containers;
}

function autoSelectContainer() {
  const containers = findScrollContainers();
  if (containers.length > 0) {
    scrollContainer = containers[0].el;
    containerName = containers[0].name;
  } else {
    scrollContainer = document.documentElement;
    containerName = '页面主窗口';
  }
}

function getScrollHeight() {
  return scrollContainer ? scrollContainer.scrollHeight : document.documentElement.scrollHeight;
}

function getScrollTop() {
  return scrollContainer ? scrollContainer.scrollTop : (window.scrollY || document.documentElement.scrollTop);
}

function getClientHeight() {
  return scrollContainer ? scrollContainer.clientHeight : window.innerHeight;
}

function isNearBottom() {
  return getScrollTop() + getClientHeight() >= getScrollHeight() - NEAR_BOTTOM_THRESHOLD;
}

function scrollDown() {
  if (!config.enabled) {
    stopScrolling();
    return;
  }

  // Accumulate fractional step, only scroll when ≥ 1px
  scrollAccum += SCROLL_STEP * config.speed;
  const step = Math.floor(scrollAccum);
  if (step < 1) return;

  scrollAccum -= step;

  if (scrollContainer === document.documentElement) {
    window.scrollBy(0, step);
  } else {
    scrollContainer.scrollBy(0, step);
  }

  // If near bottom, check if lazy-load adds more content
  if (isNearBottom()) {
    const currentHeight = getScrollHeight();

    if (!bottomTimer) {
      bottomTimer = setTimeout(() => {
        if (getScrollHeight() > currentHeight + 100) {
          bottomTimer = null;
          scrollDown();
        } else {
          stopScrolling();
        }
      }, BOTTOM_STALL);
    }
  } else {
    if (bottomTimer) {
      clearTimeout(bottomTimer);
      bottomTimer = null;
    }
  }
}

function startScrolling() {
  if (scrollTimer) return;
  autoSelectContainer();
  scrollAccum = 0;
  config.enabled = true;
  persistConfig();
  scrollTimer = setInterval(scrollDown, TICK_INTERVAL);
  notifyPopup();
  updateIndicator();
}

function stopScrolling() {
  if (scrollTimer) {
    clearInterval(scrollTimer);
    scrollTimer = null;
  }
  if (bottomTimer) {
    clearTimeout(bottomTimer);
    bottomTimer = null;
  }
  config.enabled = false;
  persistConfig();
  notifyPopup();
  updateIndicator();
}

function setSpeed(speed) {
  config.speed = Math.max(0.1, Math.min(10, Math.round(speed * 10) / 10));
  persistConfig();
  notifyPopup();
  updateIndicator();
}

function persistConfig() {
  try {
    localStorage.setItem(AUTO_TURN_KEY, JSON.stringify(config));
  } catch { /* quota exceeded, ignore */ }
}

function notifyPopup() {
  try {
    chrome.runtime.sendMessage({
      type: 'status',
      enabled: config.enabled,
      speed: config.speed,
      scrollTop: Math.round(getScrollTop()),
      scrollHeight: Math.round(getScrollHeight()),
      containerName
    });
  } catch { /* popup might be closed */ }
}

// Visual indicator
const indicator = document.createElement('div');
indicator.id = 'auto-page-turner-indicator';
indicator.style.cssText = `
  position: fixed;
  bottom: 16px;
  right: 16px;
  z-index: 2147483647;
  display: flex;
  align-items: center;
  gap: 0;
  font-family: system-ui, -apple-system, sans-serif;
  user-select: none;
  opacity: 0;
  transition: opacity 0.2s;
`;

const btnStyle = `
  background: #1a73e8;
  color: #fff;
  border: none;
  padding: 0;
  width: 30px;
  height: 30px;
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  outline: none;
`;

const btnDec = document.createElement('button');
btnDec.textContent = '◀';
btnDec.style.cssText = btnStyle + 'border-radius: 6px 0 0 6px;';
btnDec.title = '减慢 0.1';
btnDec.addEventListener('click', (e) => {
  e.stopPropagation();
  setSpeed(config.speed - 0.1);
});

const center = document.createElement('button');
center.style.cssText = btnStyle + 'width: auto; min-width: 50px; padding: 0 10px; font-size: 13px; font-weight: 600; cursor: pointer; border-left: 1px solid rgba(255,255,255,0.2); border-right: 1px solid rgba(255,255,255,0.2);';
center.addEventListener('click', () => {
  config.enabled ? stopScrolling() : startScrolling();
});

const btnInc = document.createElement('button');
btnInc.textContent = '▶';
btnInc.style.cssText = btnStyle;
btnInc.title = '加快 0.1';
btnInc.addEventListener('click', (e) => {
  e.stopPropagation();
  setSpeed(config.speed + 0.1);
});

const btnClose = document.createElement('button');
btnClose.textContent = '✕';
btnClose.style.cssText = btnStyle + 'border-radius: 0 6px 6px 0; font-size: 11px; width: 24px; opacity: 0.6;';
btnClose.title = '隐藏';
btnClose.addEventListener('click', (e) => {
  e.stopPropagation();
  indicator.style.opacity = '0';
});

indicator.appendChild(btnDec);
indicator.appendChild(center);
indicator.appendChild(btnInc);
indicator.appendChild(btnClose);
document.body.appendChild(indicator);

function updateIndicator() {
  if (indicator.style.opacity === '0' && config.enabled) {
    indicator.style.opacity = '0.85';
  } else if (indicator.style.opacity !== '0') {
    indicator.style.opacity = config.enabled ? '0.85' : '0.5';
  }
  const label = config.speed < 1 ? config.speed.toFixed(1) : config.speed;
  center.textContent = `${label}x`;
  center.title = config.enabled
    ? (containerName ? `${containerName} · 点击停止` : '点击停止')
    : '点击开始翻页';
}

// Listen for messages from popup
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  switch (msg.type) {
    case 'start':
      startScrolling();
      sendResponse({ success: true });
      break;
    case 'stop':
      stopScrolling();
      sendResponse({ success: true });
      break;
    case 'setSpeed':
      setSpeed(msg.speed);
      sendResponse({ success: true, speed: config.speed });
      break;
    case 'getStatus':
      sendResponse({
        enabled: config.enabled,
        speed: config.speed,
        scrollTop: Math.round(getScrollTop()),
        scrollHeight: Math.round(getScrollHeight()),
        containerName
      });
      break;
    case 'toggle':
      config.enabled ? stopScrolling() : startScrolling();
      sendResponse({ success: true, enabled: config.enabled });
      break;
    case 'getContainers':
      sendResponse({ containers: findScrollContainers().map(c => c.name), current: containerName });
      break;
    case 'setContainer':
      {
        const containers = findScrollContainers();
        const match = containers[msg.index];
        if (match) {
          scrollContainer = match.el;
          containerName = match.name;
        }
      }
      sendResponse({ success: true, containerName });
      break;
    case 'showIndicator':
      indicator.style.opacity = config.enabled ? '0.85' : '0.5';
      sendResponse({ success: true });
      break;
  }
  return true;
});

// Stop on page unload to clean up
window.addEventListener('beforeunload', () => {
  if (scrollTimer) clearInterval(scrollTimer);
});