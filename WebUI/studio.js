import { SideScreenRenderer } from './shared/renderer.js';
import {
  WIDGET_CATALOG,
  escapeHtml,
  evaluateReactiveAccent,
  getReactiveDefaults,
  resolveEffectiveReactiveSource
} from './shared/widgets.js';

window.addEventListener('error', (e) => {
  window.chrome?.webview?.postMessage({
    type: 'jsError',
    message: e.message,
    source: e.filename,
    line: e.lineno
  });
});

window.addEventListener('unhandledrejection', (e) => {
  window.chrome?.webview?.postMessage({
    type: 'jsError',
    message: String(e.reason)
  });
});

const ICONS = {
  plus: `<svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M8 3v10M3 8h10"/></svg>`,
  refresh: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7"/><path d="M13.5 2.5v3h-3"/></svg>`,
  edit: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11.4 2.6a1.4 1.4 0 0 1 2 2L5.5 12.5 2.5 13.5l1-3Z"/></svg>`,
  rename: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12.5h10M6 3.5h4M8 3.5v6.5"/></svg>`,
  copy: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5.5" y="5.5" width="8" height="8" rx="1.2"/><path d="M10.5 5.5V3.7A1.2 1.2 0 0 0 9.3 2.5H3.7A1.2 1.2 0 0 0 2.5 3.7v5.6a1.2 1.2 0 0 0 1.2 1.2h1.8"/></svg>`,
  exportDoc: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 10V2.5M5 5.5 8 2.5l3 3"/><path d="M3 10.5v2A1.5 1.5 0 0 0 4.5 14h7a1.5 1.5 0 0 0 1.5-1.5v-2"/></svg>`,
  trash: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4.5h11M6 4.5V3a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v1.5M4.5 4.5l.6 8.3a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.3"/></svg>`,
  chevLeft: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.5 5.5 8 10 12.5"/></svg>`,
  chevRight: `<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg>`,
  rewind: `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 3.5v9M12.5 4 7 8l5.5 4Z"/></svg>`,
  play: `<svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M4.5 3.2 12.5 8l-8 4.8Z"/></svg>`,
  pause: `<svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><rect x="4" y="3.5" width="2.8" height="9" rx="0.6"/><rect x="9.2" y="3.5" width="2.8" height="9" rx="0.6"/></svg>`,
  shield: `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2 13 4v4c0 3.2-2.1 5.1-5 6-2.9-.9-5-2.8-5-6V4l5-2Z"/></svg>`,
  info: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="#4cc2ff" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="M8 7.5v3.5M8 5.2v.1"/></svg>`
};

const ACCENT_SWATCHES = ['#4cc2ff', '#38bdf8', '#60a5fa', '#2dd4bf', '#34d399', '#f59e0b', '#fb7185', '#c084fc', '#f3f3f3'];

const FONT_OPTIONS = [
  { label: 'Segoe UI Variable (Native)', value: "'Segoe UI Variable', 'Segoe UI', system-ui, sans-serif" },
  { label: 'Technical Mono (Cascadia / Consolas)', value: "'Cascadia Mono', 'JetBrains Mono', 'Consolas', monospace" },
  { label: 'Geometric Display (Bahnschrift)', value: "'Bahnschrift', 'DIN Alternate', 'Segoe UI', sans-serif" },
  { label: 'Modern UI (Inter)', value: "Inter, 'Segoe UI Variable', 'Segoe UI', sans-serif" },
  { label: 'Classic Editorial (Georgia)', value: "Georgia, 'Times New Roman', serif" },
  { label: 'Bold Impact (Segoe UI Black)', value: "'Segoe UI Black', 'Impact', sans-serif" }
];

const PREVIEW_SHAPES = [
  { id: 'monitor', label: 'Selected Monitor' },
  { id: '600x1024', label: '600×1024 (Portrait)', w: 600, h: 1024 },
  { id: '1920x480', label: '1920×480 (Ultrawide)', w: 1920, h: 480 },
  { id: '1024x600', label: '1024×600 (7" Wide)', w: 1024, h: 600 },
  { id: '1920x1080', label: '1920×1080 (16:9)', w: 1920, h: 1080 },
  { id: '480x480', label: '480×480 (Square)', w: 480, h: 480 }
];

const state = {
  config: null,
  monitors: [],
  audioDevices: [],
  snapshot: null,
  isElevated: false,
  isDisplayActive: false,
  appVersion: '0.2.0',
  adminModalDismissed: false,
  renamingProfileId: null,
  activeTab: 'monitors',
  inspectorMode: 'widget', // widget | add | grid
  inspectorTab: 'content', // content | style
  widgetCategory: 'all', // all | compute | system | utility
  presetFilter: 'all',
  selectedWidgetId: null,
  copiedStyle: null,
  widgetSearch: '',
  previewShape: 'monitor',
  sensorFilter: '',
  weatherStatus: '',
  updateResult: null,
  checkingUpdates: false,
  undoStack: [],
  renderer: null,
  onboardingRenderer: null,
  onboardingStep: 1,
  studioPopover: null,
  saveTimer: null,
  lastSaveAt: 0
};

const DEFAULT_TITLES_BY_TYPE = {
  clock: ['clock', 'clock & date', 'time'],
  weather: ['weather', 'local', 'local weather'],
  cpu: ['cpu', 'processor', 'processor (cpu)'],
  gpu: ['gpu', 'graphics', 'graphics (gpu)'],
  cpu_cores: ['cpu', 'cores', 'core matrix', 'cpu core matrix'],
  vram: ['vram', 'vram & clocks'],
  ram: ['ram', 'memory', 'memory (ram)'],
  temps: ['temps', 'thermal', 'thermals', 'thermal array'],
  power: ['power', 'system power', 'total power'],
  fans: ['fans', 'cooling', 'cooling & fans'],
  network: ['network', 'network speed', 'uplink'],
  storage: ['storage', 'drives', 'storage drives'],
  media: ['media', 'now playing'],
  notifications: ['notifications', 'alerts'],
  audio_viz: ['audio', 'audio spectrum'],
  sysinfo: ['sysinfo', 'system', 'system status'],
  badge: ['rig', 'rig banner', 'banner'],
  sensor: ['sensor', 'custom sensor'],
  divider: ['section', 'section title', 'divider']
};

function defaultWidgetTitle(spec) {
  if (!spec) return '';
  const overrides = {
    weather: 'Weather',
    storage: 'Drives',
    media: 'Now Playing',
    audio_viz: 'Audio',
    cpu_cores: 'Core Matrix',
    temps: 'Thermals',
    power: 'System Power',
    sysinfo: 'System',
    badge: 'Rig Banner',
    divider: 'Section'
  };
  return overrides[spec.type] || spec.label.split(' ')[0];
}

const mainEl = document.getElementById('main-content');

function showToast(message) {
  const host = document.getElementById('toast-host');
  if (!host || !message) return;
  const el = document.createElement('div');
  el.className = 'toast-pill';
  el.textContent = message;
  host.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.18s ease';
    setTimeout(() => el.remove(), 200);
  }, 2200);
}

function pushUndo(prof) {
  if (!prof) return;
  state.undoStack.push({ id: prof.id, snapshot: structuredClone(prof) });
  if (state.undoStack.length > 30) state.undoStack.shift();
}

function popUndo() {
  const prof = getActiveProfile();
  if (!prof || !state.undoStack.length) return false;
  for (let i = state.undoStack.length - 1; i >= 0; i--) {
    if (state.undoStack[i].id === prof.id) {
      const entry = state.undoStack.splice(i, 1)[0];
      const idx = state.config.profiles.findIndex(p => p.id === prof.id);
      if (idx >= 0) {
        state.config.profiles[idx] = entry.snapshot;
        if (!entry.snapshot.widgets.some(w => w.id === state.selectedWidgetId)) {
          state.selectedWidgetId = null;
        }
        scheduleSave(true);
        showToast('Undid last layout change');
        renderActiveTab();
        return true;
      }
    }
  }
  return false;
}

function postHost(payload) {
  window.chrome?.webview?.postMessage(payload);
}

function getActiveProfile() {
  if (!state.config) return null;
  return state.config.profiles.find(p => p.id === state.config.activeProfileId) || state.config.profiles[0];
}

function getSelectedMonitor() {
  if (!state.monitors.length) return null;
  return state.monitors.find(m => m.deviceName === state.config?.selectedMonitorDeviceName) || state.monitors[0];
}

function formatMonitorLabel(m) {
  if (!m) return 'None';
  const raw = (m.friendlyName || '').trim();
  const isGeneric = !raw || raw.toLowerCase() === `display ${m.index}`.toLowerCase();
  if (isGeneric) return m.isPrimary ? `Display ${m.index} (Primary)` : `Display ${m.index} (Case Screen)`;
  return `Display ${m.index} · ${raw}`;
}

function ensurePageDeck() {
  if (!state.config) return [];
  const valid = (state.config.pageIds || []).filter(id => state.config.profiles.some(p => p.id === id));
  state.config.pageIds = [...new Set(valid)];
  if (state.config.pageIds.length === 0 && state.config.profiles.length > 0) {
    state.config.pageIds = [state.config.activeProfileId || state.config.profiles[0].id];
  }
  // Keep Active Page coherent with Pages deck so Titlebar, Pages, Studio, and Live Display always match
  if (state.config.activeProfileId &&
      state.config.profiles.some(p => p.id === state.config.activeProfileId) &&
      !state.config.pageIds.includes(state.config.activeProfileId)) {
    state.config.pageIds[0] = state.config.activeProfileId;
  } else if (!state.config.pageIds.includes(state.config.activeProfileId) && state.config.pageIds.length > 0) {
    state.config.activeProfileId = state.config.pageIds[0];
  }
  return state.config.pageIds;
}

function scheduleSave(immediate = false) {
  const now = Date.now();
  clearTimeout(state.saveTimer);

  if (immediate || now - state.lastSaveAt > 75) {
    state.lastSaveAt = now;
    postHost({ type: 'saveConfig', config: state.config });
  } else {
    state.saveTimer = setTimeout(() => {
      state.lastSaveAt = Date.now();
      postHost({ type: 'saveConfig', config: state.config });
    }, 65);
  }
  updateTopBar();
  updateSidebarFooter();
}

function updateTopBar() {
  const pill = document.getElementById('live-status-pill');
  const txt = document.getElementById('live-status-text');
  const btn = document.getElementById('btn-toggle-display');
  const ver = document.getElementById('app-version-chip');
  const stepper = document.getElementById('titlebar-stepper');
  const pageLbl = document.getElementById('titlebar-page-label');
  const mon = getSelectedMonitor();

  if (ver) ver.textContent = `v${state.appVersion}`;
  pill.classList.toggle('live', state.isDisplayActive);
  txt.textContent = state.isDisplayActive
    ? `Live · Display ${mon?.index ?? 1} (${mon?.aspectLabel ?? ''})`
    : `Ready · ${mon ? `Display ${mon.index} (${mon.aspectLabel})` : 'No Display'}`;

  btn.textContent = state.isDisplayActive ? 'Stop Display' : 'Launch Display';
  btn.classList.toggle('btn-danger', state.isDisplayActive);
  btn.classList.toggle('btn-primary', !state.isDisplayActive);

  const ctBtn = document.getElementById('btn-title-clickthrough');
  if (ctBtn && state.config) {
    const isCt = Boolean(state.config.displayClickThrough);
    ctBtn.textContent = isCt ? 'Click-Through' : 'Touch Ready';
    ctBtn.style.borderColor = isCt ? '' : 'rgba(76, 194, 255, 0.45)';
    ctBtn.style.color = isCt ? '' : '#ffffff';
    ctBtn.title = isCt
      ? 'Click-Through ON (mouse passes through). Click to enable Touch & Swipe'
      : 'Interactive ON (Touch & Drag Swipe active). Click to switch to Click-Through';
  }

  const deck = ensurePageDeck();
  if (deck.length > 1) {
    const idx = Math.max(0, deck.indexOf(state.config.activeProfileId));
    stepper.style.display = 'inline-flex';
    pageLbl.textContent = `Page ${idx + 1} of ${deck.length}`;
  } else {
    stepper.style.display = 'none';
  }
}

function updateSidebarFooter() {
  const prof = getActiveProfile();
  document.getElementById('sidebar-profile-name').textContent = prof?.name || 'None';
  document.getElementById('sidebar-profile-grid').textContent = prof ? `${prof.columns}×${prof.rows}` : '';
  document.getElementById('sidebar-elevation-note').textContent = state.isElevated
    ? 'Full hardware sensors active'
    : 'Standard sensor permissions';
}

function destroyPreviewRenderer() {
  if (state.renderer) {
    state.renderer.destroy();
    state.renderer = null;
  }
}

function renderActiveTab() {
  closeSensorCascadeMenu();
  if (state.activeTab === 'theme') {
    state.activeTab = 'editor';
    state.studioPopover = { kind: 'theme' };
  } else if (state.activeTab !== 'editor') {
    closeStudioPopover();
  }
  destroyPreviewRenderer();
  mainEl.classList.toggle('no-pad', state.activeTab === 'editor');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === state.activeTab);
  });

  if (!state.config) {
    mainEl.innerHTML = `<div class="panel">Connecting to SideScreen service...</div>`;
    return;
  }

  switch (state.activeTab) {
    case 'monitors': renderMonitorsTab(); break;
    case 'presets': renderPresetsTab(); break;
    case 'editor': renderEditorTab(); break;
    case 'alerts': renderAlertsTab(); break;
    case 'settings': renderSettingsTab(); break;
  }
}

function getPreviewTargetSize() {
  if (state.previewShape === 'monitor') {
    const mon = getSelectedMonitor();
    if (mon) return { w: mon.width, h: mon.height };
  }
  const shape = PREVIEW_SHAPES.find(s => s.id === state.previewShape);
  return shape ? { w: shape.w, h: shape.h } : { w: 600, h: 1024 };
}

function sizeScaledPreview(viewportEl, bezelEl, mountEl, scaleRootEl, bezelPaddingPx, marginPx) {
  if (!viewportEl || !bezelEl || !mountEl || !scaleRootEl) return;
  const { w: targetW, h: targetH } = getPreviewTargetSize();
  const maxW = Math.max(160, viewportEl.clientWidth - marginPx);
  const maxH = Math.max(160, viewportEl.clientHeight - marginPx);
  const scale = Math.min(maxW / targetW, maxH / targetH);

  const scaledW = Math.round(targetW * scale);
  const scaledH = Math.round(targetH * scale);

  bezelEl.style.width = `${scaledW + bezelPaddingPx}px`;
  bezelEl.style.height = `${scaledH + bezelPaddingPx}px`;
  mountEl.style.width = `${scaledW}px`;
  mountEl.style.height = `${scaledH}px`;

  scaleRootEl.style.width = `${targetW}px`;
  scaleRootEl.style.height = `${targetH}px`;
  scaleRootEl.style.transform = `scale(${scale})`;
  state.renderer?.bgEngine?.resize();
}

/* ==================== TAB 1: DISPLAYS & CONTROL ==================== */
function renderMonitorsTab() {
  const mon = getSelectedMonitor();
  const cfg = state.config;

  mainEl.innerHTML = `
    <div class="section-head">
      <div>
        <h1>Displays &amp; Control</h1>
        <p>Select your PC case monitor and configure touch input, click-through behavior, and page swiping.</p>
      </div>
      <button class="btn btn-sm" id="tab-refresh-monitors">${ICONS.refresh} Refresh Displays</button>
    </div>

    <div class="monitor-map-stage" id="monitor-map"></div>

    <div class="grid-2" style="margin-bottom:12px">
      <div class="panel" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px">
        <div>
          <div class="panel-head">
            <span class="panel-title">Target Display</span>
            ${mon ? `<span class="status-pill live" style="font-size:11px;padding:2px 8px">${mon.orientation}</span>` : ''}
          </div>
          ${mon ? `
            <div>
              <div class="kv-row"><span class="kv-label">Monitor</span><strong>${escapeHtml(formatMonitorLabel(mon))}</strong></div>
              <div class="kv-row"><span class="kv-label">Resolution</span><strong>${mon.width} × ${mon.height} px</strong></div>
              <div class="kv-row"><span class="kv-label">DPI Scaling</span><strong>${Math.round(mon.dpiScale * 100)}%</strong></div>
              <div class="kv-row"><span class="kv-label">Output Role</span><strong>${mon.isPrimary ? 'Primary Desktop' : 'Secondary / Case Panel'}</strong></div>
            </div>
          ` : `<p class="panel-sub">No display detected.</p>`}
        </div>
        ${mon ? `
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-primary btn-sm" id="btn-auto-fit-preset">Best Layout for ${mon.orientation}</button>
            <button class="btn btn-sm" id="btn-open-editor">Edit Layout</button>
          </div>` : ''}
      </div>

      <div class="panel">
        <div class="panel-head" style="margin-bottom:4px">
          <span class="panel-title">Touch &amp; Window Behavior</span>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Click-Through Mode</strong>
            <span>Pass mouse clicks through to desktop, or disable for touch &amp; drag swiping</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="opt-click-through" ${cfg.displayClickThrough ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Media Transport Controls</strong>
            <span>Show previous, play/pause, and next controls when interactive</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="opt-touch-media" ${cfg.touchMediaControls !== false ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Hide Cursor Over Panel</strong>
            <span>Conceals pointer when moving across the dashboard screen</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="opt-hide-cursor" ${cfg.hideCursorOnDisplay ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Always on Top</strong>
            <span>Keeps the dashboard above the secondary taskbar and windows</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="opt-always-top" ${cfg.alwaysOnTop ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Open Display Automatically</strong>
            <span>Launch the secondary display panel as soon as SideScreen starts</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="opt-display-startup" ${cfg.displayEnabledOnStartup ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <span class="panel-title">Page Swiping &amp; Global Hotkeys</span>
          <div class="panel-sub">Swipe horizontally with mouse drag or touch, or cycle pages from any app with hotkeys.</div>
        </div>
        <button class="btn btn-sm" id="btn-go-pages">Manage Page Deck</button>
      </div>
      <div class="grid-3" style="align-items:center">
        <div class="toggle-row" style="border-bottom:none;padding:2px 0">
          <div class="toggle-info">
            <strong>Drag &amp; Touch Swipe</strong>
            <span>Horizontal page gesture</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="opt-swipe-enabled" ${cfg.swipeEnabled !== false ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row" style="border-bottom:none;padding:2px 0">
          <div class="toggle-info">
            <strong>Global Hotkeys</strong>
            <span>Ctrl + Alt + Left / Right</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="opt-hotkeys-enabled" ${cfg.pageHotkeysEnabled !== false ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <div class="field" style="flex:1">
            <label>Auto-Rotate Pages</label>
            <select id="opt-auto-cycle">
              <option value="0" ${(cfg.autoCycleSeconds || 0) === 0 ? 'selected' : ''}>Manual Only</option>
              <option value="15" ${cfg.autoCycleSeconds === 15 ? 'selected' : ''}>Every 15s</option>
              <option value="30" ${cfg.autoCycleSeconds === 30 ? 'selected' : ''}>Every 30s</option>
              <option value="60" ${cfg.autoCycleSeconds === 60 ? 'selected' : ''}>Every 1 min</option>
              <option value="180" ${cfg.autoCycleSeconds === 180 ? 'selected' : ''}>Every 3 min</option>
            </select>
          </div>
          <label style="display:flex;align-items:center;gap:6px;font-size:12px;margin-top:18px;white-space:nowrap;cursor:pointer">
            <input type="checkbox" id="opt-page-dots" ${cfg.showPageIndicator !== false ? 'checked' : ''}> Dots
          </label>
        </div>
      </div>
    </div>
  `;

  drawMonitorMap();

  document.getElementById('tab-refresh-monitors').onclick = () => postHost({ type: 'refreshMonitors' });
  document.getElementById('btn-open-editor')?.addEventListener('click', () => { state.activeTab = 'editor'; renderActiveTab(); });
  document.getElementById('btn-go-pages')?.addEventListener('click', () => { state.activeTab = 'presets'; renderActiveTab(); });

  document.getElementById('btn-auto-fit-preset')?.addEventListener('click', () => {
    if (!mon) return;
    const targetId = mon.orientation === 'Ultrawide'
      ? 'hyperbar-ultrawide'
      : (mon.orientation === 'Landscape' ? 'neon-horizon' : 'obsidian-portrait');
    if (cfg.profiles.some(p => p.id === targetId)) {
      cfg.activeProfileId = targetId;
      if (!cfg.pageIds.includes(targetId)) cfg.pageIds.unshift(targetId);
      scheduleSave(true);
      renderMonitorsTab();
    }
  });

  document.getElementById('opt-click-through').onchange = (e) => { cfg.displayClickThrough = e.target.checked; scheduleSave(true); };
  document.getElementById('opt-touch-media').onchange = (e) => { cfg.touchMediaControls = e.target.checked; scheduleSave(true); };
  document.getElementById('opt-hide-cursor').onchange = (e) => { cfg.hideCursorOnDisplay = e.target.checked; scheduleSave(true); };
  document.getElementById('opt-always-top').onchange = (e) => { cfg.alwaysOnTop = e.target.checked; scheduleSave(true); };
  document.getElementById('opt-display-startup').onchange = (e) => { cfg.displayEnabledOnStartup = e.target.checked; scheduleSave(true); };
  document.getElementById('opt-swipe-enabled').onchange = (e) => { cfg.swipeEnabled = e.target.checked; scheduleSave(true); };
  document.getElementById('opt-hotkeys-enabled').onchange = (e) => { cfg.pageHotkeysEnabled = e.target.checked; scheduleSave(true); };
  document.getElementById('opt-auto-cycle').onchange = (e) => { cfg.autoCycleSeconds = Number(e.target.value); scheduleSave(true); };
  document.getElementById('opt-page-dots').onchange = (e) => { cfg.showPageIndicator = e.target.checked; scheduleSave(true); };
}

function drawMonitorMap(stageId = 'monitor-map', onPicked = null) {
  const stage = document.getElementById(stageId);
  if (!stage || !state.monitors.length) return;

  const mons = state.monitors;
  const minX = Math.min(...mons.map(m => m.x));
  const minY = Math.min(...mons.map(m => m.y));
  const maxX = Math.max(...mons.map(m => m.x + m.width));
  const maxY = Math.max(...mons.map(m => m.y + m.height));

  const totalW = Math.max(1, maxX - minX);
  const totalH = Math.max(1, maxY - minY);
  const pad = 22;
  const stageW = stage.clientWidth - pad * 2;
  const stageH = stage.clientHeight - pad * 2;
  const scale = Math.min(stageW / totalW, stageH / totalH);

  const offsetX = (stage.clientWidth - totalW * scale) / 2;
  const offsetY = (stage.clientHeight - totalH * scale) / 2;

  stage.innerHTML = '';
  for (const m of mons) {
    const box = document.createElement('div');
    const selected = m.deviceName === state.config.selectedMonitorDeviceName;
    box.className = `monitor-box${selected ? ' selected' : ''}`;
    box.style.left = `${offsetX + (m.x - minX) * scale}px`;
    box.style.top = `${offsetY + (m.y - minY) * scale}px`;
    box.style.width = `${Math.max(48, m.width * scale)}px`;
    box.style.height = `${Math.max(48, m.height * scale)}px`;
    box.innerHTML = `
      <div class="monitor-num">${m.index}</div>
      <div class="monitor-res">${m.width}×${m.height}</div>
      <div class="monitor-tag">${m.isPrimary ? 'Primary' : m.orientation}</div>
    `;
    box.onclick = () => {
      state.config.selectedMonitorDeviceName = m.deviceName;
      scheduleSave(true);
      if (onPicked) onPicked(m);
      else renderMonitorsTab();
    };
    stage.appendChild(box);
  }
}

/* ==================== TAB 2: PAGES & PRESETS ==================== */
function renderPresetThumb(p) {
  const th = p.theme || {};
  const bg = `linear-gradient(155deg, ${th.backgroundColor || '#0b0d12'}, ${th.backgroundSecondary || '#171c26'})`;
  const accent = th.accentColor || '#4cc2ff';
  const cells = p.widgets.map(w => {
    const c = w.accentOverride || accent;
    return `
      <div class="preset-mini-cell" style="
        grid-column:${w.col} / span ${w.colSpan};
        grid-row:${w.row} / span ${w.rowSpan};
        border-color:${c}66;
        background:${c}24;
      "></div>`;
  }).join('');

  return `
    <div class="preset-thumb-wrap" style="background:${bg}">
      <div class="preset-mini-grid" style="aspect-ratio:${p.columns} / ${p.rows};max-width:100%;max-height:100%;grid-template-columns:repeat(${p.columns},1fr);grid-template-rows:repeat(${p.rows},1fr)">
        ${cells}
      </div>
    </div>`;
}

function buildBlankProfileTemplate(name = 'New Preset', desc = 'Custom SideScreen layout') {
  const mon = getSelectedMonitor();
  const isWide = mon && mon.width > mon.height;
  return {
    id: `custom-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    name,
    description: desc,
    orientationHint: isWide ? 'landscape' : 'portrait',
    columns: isWide ? 12 : 6,
    rows: isWide ? 6 : 12,
    gap: 10,
    padding: 14,
    theme: {
      accentColor: '#4cc2ff',
      secondaryColor: '#34d399',
      textColor: '#f3f3f3',
      backgroundType: 'solid',
      backgroundColor: '#0a0c10',
      backgroundSecondary: '#141820',
      cardStyle: 'glass',
      cardOpacity: 0.62,
      cornerRadius: 12,
      textScale: 1.0,
      brightness: 1.0
    },
    widgets: [
      { id: `w_${Date.now()}`, type: 'clock', title: 'Clock', col: 1, row: 1, colSpan: 4, rowSpan: 2, variant: 'hero' },
      { id: `w_${Date.now() + 1}`, type: 'cpu', title: 'CPU', col: 1, row: 3, colSpan: 3, rowSpan: 3, variant: 'ring' }
    ]
  };
}

function addPageFromPreset(srcId) {
  const cfg = state.config;
  const deck = ensurePageDeck();
  const src = cfg.profiles.find(p => p.id === srcId);
  if (!src) return;

  let targetId = src.id;
  if (deck.includes(src.id)) {
    const copy = structuredClone(src);
    copy.id = `custom-${Date.now().toString(36)}`;
    copy.name = `${src.name} (Page ${deck.length + 1})`;
    cfg.profiles.push(copy);
    targetId = copy.id;
  }

  cfg.pageIds = [...deck, targetId];
  cfg.activeProfileId = targetId;
  state.selectedWidgetId = null;
  scheduleSave(true);
  showToast(`Added "${cfg.profiles.find(p => p.id === targetId)?.name}" to Pages`);
  renderPresetsTab();
}

function openAddPageModal() {
  if (document.getElementById('add-page-modal')) return;
  const cfg = state.config;
  const deck = ensurePageDeck();

  const modal = document.createElement('div');
  modal.id = 'add-page-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card wide">
      <div class="panel-head" style="margin-bottom:0">
        <div>
          <strong style="font-size:15px;color:#ffffff">Add Page to Dashboard</strong>
          <div class="panel-sub">Start from a blank layout or add a preset as Page ${deck.length + 1}</div>
        </div>
        <button class="icon-btn" id="close-add-page-modal" title="Close">✕</button>
      </div>
      <div class="picker-grid">
        <button class="picker-item blank" id="pick-blank-page">
          <div class="deck-add-ico">${ICONS.plus}</div>
          <strong style="font-size:12.5px">Blank Page</strong>
          <span style="font-size:11px;color:var(--st-muted)">Start empty with Clock &amp; CPU</span>
        </button>
        ${cfg.profiles.map(p => `
          <button class="picker-item" data-pick-preset="${escapeHtml(p.id)}">
            ${renderPresetThumb(p)}
            <div>
              <strong style="font-size:12.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.name)}</strong>
              <span style="font-size:11px;color:var(--st-muted)">${p.columns}×${p.rows} · ${escapeHtml(p.orientationHint)}</span>
            </div>
          </button>`).join('')}
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) modal.remove();
  });
  document.getElementById('close-add-page-modal').onclick = () => modal.remove();

  document.getElementById('pick-blank-page').onclick = () => {
    const blank = buildBlankProfileTemplate(`Page ${deck.length + 1}`, 'Custom dashboard page');
    cfg.profiles.push(blank);
    cfg.pageIds = [...deck, blank.id];
    cfg.activeProfileId = blank.id;
    state.selectedWidgetId = null;
    scheduleSave(true);
    modal.remove();
    showToast(`Created "${blank.name}"`);
    state.activeTab = 'editor';
    renderActiveTab();
  };

  modal.querySelectorAll('[data-pick-preset]').forEach(btn => {
    btn.onclick = () => {
      modal.remove();
      addPageFromPreset(btn.dataset.pickPreset);
    };
  });
}

function renderPresetsTab() {
  const cfg = state.config;
  const deck = ensurePageDeck();
  const activeProf = getActiveProfile();
  const filters = ['all', 'portrait', 'ultrawide', 'landscape', 'auto'];
  const filtered = cfg.profiles.filter(p => state.presetFilter === 'all' || p.orientationHint === state.presetFilter);

  mainEl.innerHTML = `
    <div class="section-head">
      <div>
        <h1>Pages &amp; Presets</h1>
        <p>Manage active pages on your display and organize reusable presets below.</p>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn btn-sm" id="btn-restore-presets">${ICONS.refresh} Restore Defaults</button>
      </div>
    </div>

    <div class="panel" style="margin-bottom:16px">
      <div class="panel-head" style="margin-bottom:10px">
        <div>
          <span class="panel-title">Pages (${deck.length})</span>
          <span class="panel-sub" style="margin-left:8px">Swipe horizontally on your display or press Ctrl+Alt+Left / Right</span>
        </div>
      </div>
      <div class="deck-strip">
        ${deck.map((pid, idx) => {
          const p = cfg.profiles.find(x => x.id === pid);
          if (!p) return '';
          const active = p.id === cfg.activeProfileId;
          const th = p.theme || {};
          const bg = `linear-gradient(155deg, ${th.backgroundColor || '#0b0d12'}, ${th.backgroundSecondary || '#171c26'})`;
          const accent = th.accentColor || '#4cc2ff';
          return `
            <div class="deck-card ${active ? 'active' : ''}" data-deck-id="${escapeHtml(p.id)}">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                <span class="status-pill ${active ? 'live' : ''}" style="font-size:10.5px;padding:1px 6px">Page ${idx + 1}</span>
                <div style="display:flex;gap:1px">
                  ${idx > 0 ? `<button class="icon-btn deck-move" data-idx="${idx}" data-dir="-1" title="Move Left">${ICONS.chevLeft}</button>` : ''}
                  ${idx < deck.length - 1 ? `<button class="icon-btn deck-move" data-idx="${idx}" data-dir="1" title="Move Right">${ICONS.chevRight}</button>` : ''}
                  <button class="icon-btn deck-edit" data-id="${escapeHtml(p.id)}" title="Edit Page in Studio">${ICONS.edit}</button>
                  ${deck.length > 1 ? `<button class="icon-btn danger deck-rm" data-id="${escapeHtml(p.id)}" title="Remove Page">${ICONS.trash}</button>` : ''}
                </div>
              </div>
              <div class="deck-thumb" style="background:${bg}">
                <div class="preset-mini-grid" style="aspect-ratio:${p.columns} / ${p.rows};max-width:100%;max-height:100%;grid-template-columns:repeat(${p.columns},1fr);grid-template-rows:repeat(${p.rows},1fr)">
                  ${p.widgets.map(w => `<div class="preset-mini-cell" style="grid-column:${w.col} / span ${w.colSpan};grid-row:${w.row} / span ${w.rowSpan};border-color:${(w.accentOverride || accent)}66;background:${(w.accentOverride || accent)}24"></div>`).join('')}
                </div>
              </div>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
                <strong style="font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.name)}</strong>
                <span style="font-size:10.5px;color:var(--st-muted);flex-shrink:0">${p.columns}×${p.rows}</span>
              </div>
            </div>`;
        }).join('')}

        <button class="deck-add-card" id="btn-add-page-card" title="Add a page to your dashboard">
          <div class="deck-add-ico">${ICONS.plus}</div>
          <strong style="font-size:12.5px">Add Page</strong>
          <span style="font-size:11px;color:var(--st-muted)">From preset or blank</span>
        </button>
      </div>
    </div>

    <div class="panel-head" style="margin-bottom:10px">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
        <span class="panel-title">Presets Library</span>
        <div class="filter-pills" style="margin-bottom:0">
          ${filters.map(f => `
            <button class="filter-pill ${state.presetFilter === f ? 'active' : ''}" data-filter="${f}">
              ${f === 'all' ? `All (${cfg.profiles.length})` : f[0].toUpperCase() + f.slice(1)}
            </button>`).join('')}
        </div>
      </div>
    </div>

    <div class="grid-3" id="presets-grid">
      <div class="preset-add-card" id="card-new-preset" title="Create a new preset">
        <div class="preset-add-plus">${ICONS.plus}</div>
        <div>
          <strong style="display:block;font-size:13.5px;color:#ffffff">New Preset</strong>
          <span style="font-size:11.5px;color:var(--st-muted)">Create blank, save current page, or import</span>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin-top:4px">
          <button class="btn btn-primary btn-sm" id="btn-new-preset">Blank Preset</button>
          <button class="btn btn-sm" id="btn-save-as-preset" title="Save '${escapeHtml(activeProf?.name || 'Active Page')}' as a reusable preset">Save Page</button>
          <button class="btn btn-sm" id="btn-import-profile">Import</button>
        </div>
      </div>

      ${filtered.map(p => {
        const pageIndex = deck.indexOf(p.id);
        const isCurrent = p.id === cfg.activeProfileId;
        return `
          <div class="preset-card ${isCurrent ? 'active' : ''}" data-profile-id="${escapeHtml(p.id)}">
            ${renderPresetThumb(p)}
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;gap:4px">
                <span class="version-chip">${p.columns}×${p.rows} · ${escapeHtml(p.orientationHint)}</span>
                ${pageIndex >= 0
                  ? `<span class="status-pill ${isCurrent ? 'live' : ''}" style="font-size:10.5px;padding:1px 6px">Page ${pageIndex + 1}</span>`
                  : ''}
              </div>
              ${state.renamingProfileId === p.id ? `
                <div style="display:flex;gap:6px;margin-bottom:6px">
                  <input type="text" class="rename-input" data-id="${escapeHtml(p.id)}" value="${escapeHtml(p.name)}" style="padding:4px 8px;font-size:12.5px">
                  <button class="btn btn-sm btn-primary btn-rename-save" data-id="${escapeHtml(p.id)}">Save</button>
                </div>
              ` : `<strong style="font-size:14px;display:block;margin-bottom:3px;color:#ffffff">${escapeHtml(p.name)}</strong>`}
              <p style="font-size:11.5px;color:var(--st-muted);line-height:1.4">${escapeHtml(p.description || `${p.widgets.length} widgets`)}</p>
            </div>
            <div class="preset-actions-bar">
              <div style="display:flex;gap:5px">
                <button class="btn btn-sm ${isCurrent ? '' : 'btn-primary'} btn-use-preset" data-id="${escapeHtml(p.id)}" title="${pageIndex >= 0 ? 'Switch to this page' : 'Load preset onto active page'}">${isCurrent ? 'Active' : (pageIndex >= 0 ? `Go Page ${pageIndex + 1}` : 'Use')}</button>
                <button class="btn btn-sm btn-add-as-page" data-id="${escapeHtml(p.id)}" title="Append as new page in Pages">${ICONS.plus} Page</button>
              </div>
              <div class="preset-icon-actions">
                <button class="icon-btn btn-rename" data-id="${escapeHtml(p.id)}" title="Rename">${ICONS.rename}</button>
                <button class="icon-btn btn-dup" data-id="${escapeHtml(p.id)}" title="Duplicate Preset">${ICONS.copy}</button>
                <button class="icon-btn btn-exp" data-id="${escapeHtml(p.id)}" title="Export .sidescreen.json">${ICONS.exportDoc}</button>
                ${cfg.profiles.length > 1 ? `<button class="icon-btn danger btn-del" data-id="${escapeHtml(p.id)}" title="Delete Preset">${ICONS.trash}</button>` : ''}
              </div>
            </div>
          </div>`;
      }).join('')}
    </div>
  `;

  document.getElementById('btn-add-page-card').onclick = () => openAddPageModal();

  document.getElementById('card-new-preset').addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    document.getElementById('btn-new-preset').click();
  });

  document.getElementById('btn-new-preset').onclick = (e) => {
    e.stopPropagation();
    const np = buildBlankProfileTemplate(`Custom Preset ${cfg.profiles.length + 1}`, 'Custom SideScreen preset');
    cfg.profiles.push(np);
    const activeIdx = Math.max(0, deck.indexOf(cfg.activeProfileId));
    cfg.pageIds[activeIdx] = np.id;
    cfg.activeProfileId = np.id;
    state.selectedWidgetId = null;
    scheduleSave(true);
    showToast(`Created preset "${np.name}"`);
    state.activeTab = 'editor';
    renderActiveTab();
  };

  document.getElementById('btn-save-as-preset').onclick = (e) => {
    e.stopPropagation();
    if (!activeProf) return;
    const saved = structuredClone(activeProf);
    saved.id = `preset-${Date.now().toString(36)}`;
    saved.name = `${activeProf.name} Preset`;
    saved.description = `Saved preset from ${activeProf.name}`;
    cfg.profiles.push(saved);
    scheduleSave(true);
    showToast(`Saved "${saved.name}" to Presets`);
    renderPresetsTab();
  };

  document.getElementById('btn-import-profile').onclick = (e) => {
    e.stopPropagation();
    postHost({ type: 'importProfile' });
  };
  document.getElementById('btn-restore-presets').onclick = () => {
    state.presetFilter = 'all';
    postHost({ type: 'resetPresets' });
    showToast('Restored built-in presets');
  };

  mainEl.querySelectorAll('.deck-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      cfg.activeProfileId = card.dataset.deckId;
      state.selectedWidgetId = null;
      scheduleSave(true);
      renderPresetsTab();
    });
  });

  mainEl.querySelectorAll('.deck-edit').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      cfg.activeProfileId = btn.dataset.id;
      state.selectedWidgetId = null;
      scheduleSave(true);
      state.activeTab = 'editor';
      renderActiveTab();
    };
  });

  mainEl.querySelectorAll('.deck-move').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.idx);
      const dir = Number(btn.dataset.dir);
      const target = idx + dir;
      if (target < 0 || target >= deck.length) return;
      [deck[idx], deck[target]] = [deck[target], deck[idx]];
      scheduleSave(true);
      renderPresetsTab();
    };
  });

  mainEl.querySelectorAll('.deck-rm').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      if (deck.length <= 1) return;
      const p = cfg.profiles.find(x => x.id === btn.dataset.id);
      cfg.pageIds = deck.filter(id => id !== btn.dataset.id);
      if (!cfg.pageIds.includes(cfg.activeProfileId)) {
        cfg.activeProfileId = cfg.pageIds[0];
      }
      scheduleSave(true);
      showToast(`Removed "${p?.name || 'Page'}" from Pages`);
      renderPresetsTab();
    };
  });

  const applyOrSwitchPreset = (id) => {
    if (deck.includes(id)) {
      cfg.activeProfileId = id;
    } else {
      const slotIdx = Math.max(0, deck.indexOf(cfg.activeProfileId));
      cfg.pageIds[slotIdx] = id;
      cfg.activeProfileId = id;
    }
    state.selectedWidgetId = null;
    scheduleSave(true);
    renderPresetsTab();
  };

  mainEl.querySelectorAll('.btn-use-preset').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      applyOrSwitchPreset(btn.dataset.id);
    };
  });

  mainEl.querySelectorAll('.btn-add-as-page').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      addPageFromPreset(btn.dataset.id);
    };
  });

  mainEl.querySelectorAll('.filter-pill').forEach(btn => {
    btn.onclick = () => {
      state.presetFilter = btn.dataset.filter;
      renderPresetsTab();
    };
  });

  document.querySelectorAll('.preset-card').forEach(card => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('button') || e.target.closest('input')) return;
      applyOrSwitchPreset(card.dataset.profileId);
    });
  });

  document.querySelectorAll('.btn-rename').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      state.renamingProfileId = state.renamingProfileId === btn.dataset.id ? null : btn.dataset.id;
      renderPresetsTab();
      const inp = mainEl.querySelector(`.rename-input[data-id="${CSS.escape(btn.dataset.id)}"]`);
      inp?.focus();
      inp?.select();
    };
  });

  const commitRename = (id) => {
    const inp = mainEl.querySelector(`.rename-input[data-id="${CSS.escape(id)}"]`);
    const target = cfg.profiles.find(p => p.id === id);
    if (inp && target && inp.value.trim()) {
      target.name = inp.value.trim();
      scheduleSave(true);
      showToast(`Renamed to "${target.name}"`);
    }
    state.renamingProfileId = null;
    renderPresetsTab();
  };

  document.querySelectorAll('.btn-rename-save').forEach(btn => { btn.onclick = (e) => { e.stopPropagation(); commitRename(btn.dataset.id); }; });
  document.querySelectorAll('.rename-input').forEach(inp => {
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') commitRename(inp.dataset.id);
      else if (e.key === 'Escape') { state.renamingProfileId = null; renderPresetsTab(); }
    };
  });

  document.querySelectorAll('.btn-dup').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const src = cfg.profiles.find(p => p.id === btn.dataset.id);
      if (!src) return;
      const copy = structuredClone(src);
      copy.id = `custom-${Date.now().toString(36)}`;
      copy.name = `${src.name} Copy`;
      cfg.profiles.push(copy);
      scheduleSave(true);
      showToast(`Created preset "${copy.name}"`);
      renderPresetsTab();
    };
  });

  document.querySelectorAll('.btn-exp').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      postHost({ type: 'exportProfile', profileId: btn.dataset.id });
    };
  });

  document.querySelectorAll('.btn-del').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      if (cfg.profiles.length <= 1) return;
      const rm = cfg.profiles.find(p => p.id === btn.dataset.id);
      cfg.profiles = cfg.profiles.filter(p => p.id !== btn.dataset.id);
      cfg.pageIds = (cfg.pageIds || []).filter(id => id !== btn.dataset.id);
      ensurePageDeck();
      scheduleSave(true);
      showToast(`Deleted preset "${rm?.name || ''}"`);
      renderPresetsTab();
    };
  });
}

/* ==================== TAB 3: LAYOUT STUDIO ==================== */
function renderEditorTab() {
  const prof = getActiveProfile();
  if (!prof) return;
  const deck = ensurePageDeck();
  const canUndo = state.undoStack.some(u => u.id === prof.id);

  mainEl.innerHTML = `
    <div class="editor-layout">
      <div class="editor-stage-wrap" style="flex:1;min-height:0">
        <div class="editor-toolbar">
          <div class="editor-page-pills">
            ${deck.map((pid, idx) => {
              const p = state.config.profiles.find(x => x.id === pid);
              if (!p) return '';
              return `<button class="editor-page-pill ${p.id === prof.id ? 'active' : ''}" data-ed-page="${escapeHtml(p.id)}">Page ${idx + 1}: ${escapeHtml(p.name)}</button>`;
            }).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
            <button class="btn btn-primary btn-sm" id="btn-ed-add" title="Add a widget to the dashboard">${ICONS.plus} Add Widget</button>
            <button class="btn btn-sm" id="btn-ed-grid" title="Edit page name, columns, rows, gap &amp; padding">Grid (${prof.columns}×${prof.rows})</button>
            <button class="btn btn-sm" id="btn-ed-theme" title="Backdrop, GIF/MP4 media, colors, global font &amp; scale">Theme &amp; Media</button>
            <button class="btn btn-sm" id="btn-editor-undo" ${canUndo ? '' : 'disabled style="opacity:0.45;cursor:default"'} title="Undo layout edit (Ctrl+Z)">Undo</button>
            <select id="preview-shape-select" style="width:154px;padding:4px 8px" title="Preview Aspect">
              ${PREVIEW_SHAPES.map(s => `<option value="${s.id}" ${state.previewShape === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="preview-viewport" id="preview-viewport">
          <div class="preview-bezel" id="preview-bezel">
            <div class="preview-mount" id="preview-mount">
              <div class="preview-scale-root" id="preview-scale-root"></div>
            </div>
          </div>
        </div>
        <div class="editor-hint-strip">
          <span>Click any text field or widget to customize · Drag to move · ↘ Resize · Click empty space to add a widget</span>
          <span>Shortcuts: Ctrl+Z Undo · Ctrl+D Clone · Del Remove · Arrows Nudge</span>
        </div>
      </div>
    </div>
  `;

  mainEl.querySelectorAll('[data-ed-page]').forEach(btn => {
    btn.onclick = () => {
      state.config.activeProfileId = btn.dataset.edPage;
      state.selectedWidgetId = null;
      closeStudioPopover();
      scheduleSave(true);
      renderEditorTab();
    };
  });

  document.getElementById('btn-ed-add').onclick = (e) => {
    e.stopPropagation();
    toggleToolbarPopover('add', e.currentTarget);
  };
  document.getElementById('btn-ed-grid').onclick = (e) => {
    e.stopPropagation();
    toggleToolbarPopover('grid', e.currentTarget);
  };
  document.getElementById('btn-ed-theme').onclick = (e) => {
    e.stopPropagation();
    toggleToolbarPopover('theme', e.currentTarget);
  };
  document.getElementById('btn-editor-undo').onclick = () => popUndo();
  document.getElementById('preview-shape-select').onchange = (e) => {
    state.previewShape = e.target.value;
    sizePreviewBezel();
  };

  const scaleRoot = document.getElementById('preview-scale-root');
  state.renderer = new SideScreenRenderer(scaleRoot, {
    interactive: true,
    onSelectWidget: (wid) => {
      state.selectedWidgetId = wid;
    },
    onEditTarget: ({ widgetId, fieldRegion, cardRect }) => {
      state.selectedWidgetId = widgetId;
      openStudioPopover({
        kind: fieldRegion ? 'field' : 'widget',
        widgetId,
        fieldRegion: fieldRegion || 'header',
        anchorRect: cardRect
      });
    },
    onEmptyCellClick: ({ col, row, clientX, clientY }) => {
      openStudioPopover({
        kind: 'add',
        col,
        row,
        anchorRect: { left: clientX - 8, right: clientX + 8, top: clientY - 8, bottom: clientY + 8 }
      });
    },
    onLayoutChange: (updatedProf) => {
      const idx = state.config.profiles.findIndex(p => p.id === updatedProf.id);
      if (idx >= 0) {
        pushUndo(state.config.profiles[idx]);
        state.config.profiles[idx] = updatedProf;
        scheduleSave(true);
        renderEditorTab();
      }
    }
  });

  sizePreviewBezel();
  state.renderer.setState({
    config: state.config,
    profile: prof,
    snapshot: state.snapshot,
    selectedWidgetId: state.selectedWidgetId
  });

  if (state.studioPopover) {
    renderStudioPopover();
  }
}

function sizePreviewBezel() {
  sizeScaledPreview(
    document.getElementById('preview-viewport'),
    document.getElementById('preview-bezel'),
    document.getElementById('preview-mount'),
    document.getElementById('preview-scale-root'),
    14,
    40
  );
}

function formatVariantLabel(v, widgetType = '') {
  if (widgetType === 'weather') {
    const wMap = {
      compact: 'Balanced Split Card',
      hero: 'Ambient Metric Chips',
      bar: 'Daily Temp Range Bar',
      list: 'Multi-Day Forecast'
    };
    if (wMap[v]) return wMap[v];
  }
  const map = {
    hero: 'Hero Digital',
    compact: 'Compact',
    minimal: 'Minimal Center',
    analog: 'Analog Dial',
    analog_modern: 'Analog + Digital',
    ring: 'Ring Gauge',
    sparkline: 'Sparkline Graph',
    bar: 'Progress Bar',
    badges: 'Icon Badges',
    list: 'Activity Feed'
  };
  return map[v] || (v[0].toUpperCase() + v.slice(1));
}

function formatSensorReadingShort(s) {
  if (!s) return '';
  let val = s.value ?? 0;
  let u = s.unit || '';
  if ((state.config?.temperatureUnit || 'C') === 'F' && u.trim().endsWith('C') && !u.includes('Clock')) {
    val = (val * 9) / 5 + 32;
    u = '°F';
  }
  const abs = Math.abs(val);
  const numStr = abs >= 100 ? String(Math.round(val)) : (Number.isInteger(val) ? String(val) : Number(val).toFixed(1));
  return `${numStr}${u}`;
}

function renderSensorPickerControl(rawSensors, selectedId, optKey, autoLabel = 'Auto (Default Metric)') {
  const found = selectedId ? (rawSensors || []).find(s => s.id === selectedId) : null;
  let displayTitle = autoLabel ?? 'Select sensor...';
  let valBadge = '';
  if (selectedId) {
    if (found) {
      displayTitle = `${found.hardware} · ${found.name}`;
      valBadge = formatSensorReadingShort(found);
    } else {
      displayTitle = `Saved (${selectedId})`;
    }
  }
  const autoAttr = autoLabel === null ? '__NONE__' : autoLabel;
  return `
    <button type="button"
      class="sensor-picker-btn"
      data-sensor-picker="1"
      data-opt-key="${escapeHtml(optKey)}"
      data-value="${escapeHtml(selectedId || '')}"
      data-auto-label="${escapeHtml(autoAttr)}"
      title="${escapeHtml(displayTitle)}">
      <span class="sensor-picker-text">${escapeHtml(displayTitle)}</span>
      <span class="sensor-picker-meta">
        ${valBadge ? `<span class="sensor-picker-val">${escapeHtml(valBadge)}</span>` : ''}
        <span class="sensor-picker-caret">▾</span>
      </span>
    </button>`;
}

let activeSensorMenuCleanup = null;
function closeSensorCascadeMenu() {
  if (activeSensorMenuCleanup) {
    activeSensorMenuCleanup();
    activeSensorMenuCleanup = null;
  }
}

function sortSensorCategories(cats) {
  const order = ['Temperature', 'Load', 'Clock', 'Power', 'Fan', 'Control', 'Data', 'SmallData', 'Throughput', 'Voltage', 'Current'];
  return [...cats].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b);
  });
}

function openSensorCascadeMenu(anchorBtn, rawSensors, onPick) {
  const wasSame = anchorBtn.classList.contains('open');
  closeSensorCascadeMenu();
  if (wasSame) return;

  const selectedId = anchorBtn.dataset.value || '';
  const autoAttr = anchorBtn.dataset.autoLabel;
  const autoLabel = autoAttr === '__NONE__' ? null : autoAttr;

  const sensors = rawSensors || [];
  const selectedSensor = selectedId ? sensors.find(s => s.id === selectedId) : null;

  // Build Category -> Sensor[] and Hardware -> Category -> Sensor[]
  const catMap = new Map();
  const hwMap = new Map();
  for (const s of sensors) {
    const cat = s.category || 'Other';
    const hw = s.hardware || 'System Sensors';
    if (!catMap.has(cat)) catMap.set(cat, []);
    catMap.get(cat).push(s);
    if (!hwMap.has(hw)) hwMap.set(hw, new Map());
    const hCats = hwMap.get(hw);
    if (!hCats.has(cat)) hCats.set(cat, []);
    hCats.get(cat).push(s);
  }
  const sortedCats = sortSensorCategories(catMap.keys());
  const hwList = [...hwMap.keys()];

  anchorBtn.classList.add('open');
  const layer = document.createElement('div');
  layer.className = 'sensor-menu-layer';
  document.body.appendChild(layer);

  const panels = new Map(); // depth -> { panel, hoverTimer }
  const btnRect = anchorBtn.getBoundingClientRect();
  const openDirection = btnRect.left > 540 ? 'left' : 'right';

  const clearFromDepth = (depth) => {
    for (const [d, entry] of [...panels.entries()]) {
      if (d >= depth) {
        if (entry.hoverTimer) clearTimeout(entry.hoverTimer);
        entry.panel.remove();
        panels.delete(d);
      }
    }
    const prev = panels.get(depth - 1);
    prev?.panel.querySelectorAll('.sensor-menu-item.is-hovered').forEach(x => x.classList.remove('is-hovered'));
  };

  const makePanel = (depth, width, maxH) => {
    const panel = document.createElement('div');
    panel.className = 'sensor-menu-panel';
    panel.style.width = `${width}px`;
    panel.style.maxHeight = `${Math.min(maxH, Math.max(200, window.innerHeight - 24))}px`;
    panel.addEventListener('click', (e) => e.stopPropagation());
    layer.appendChild(panel);
    panels.set(depth, { panel, hoverTimer: null });
    return panel;
  };

  const placeSubPanel = (panel, rowRect, parentRect, width) => {
    let left = openDirection === 'left'
      ? parentRect.left - width - 4
      : parentRect.right + 4;
    if (left < 10) left = Math.min(window.innerWidth - width - 10, parentRect.right + 4);
    if (left + width > window.innerWidth - 10) left = Math.max(10, parentRect.left - width - 4);
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(rowRect.top - 4)}px`;
    requestAnimationFrame(() => {
      if (!panel.isConnected) return;
      const clampedTop = Math.max(10, Math.min(rowRect.top - 4, window.innerHeight - panel.offsetHeight - 10));
      panel.style.top = `${Math.round(clampedTop)}px`;
    });
  };

  const renderLeafList = (scrollEl, items, showHardwareSub = false) => {
    for (const s of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `sensor-menu-item${selectedId === s.id ? ' is-selected' : ''}`;
      const valStr = formatSensorReadingShort(s);
      btn.innerHTML = `
        <span class="sensor-menu-main">
          <span class="sensor-menu-title">${escapeHtml(s.name)}</span>
          ${showHardwareSub ? `<span class="sensor-menu-sub">${escapeHtml(s.hardware)}</span>` : ''}
        </span>
        <span class="sensor-menu-right">
          <span class="sensor-menu-val">${escapeHtml(valStr)}</span>
        </span>`;
      btn.addEventListener('click', () => {
        closeSensorCascadeMenu();
        onPick(s.id);
      });
      scrollEl.appendChild(btn);
    }
  };

  const openCategorySensorsSub = (depth, catName, items, anchorRow, parentPanel) => {
    clearFromDepth(depth);
    anchorRow.classList.add('is-hovered');
    const sub = makePanel(depth, 286, 440);
    const hdr = document.createElement('div');
    hdr.className = 'sensor-menu-hdr';
    hdr.textContent = `${catName} (${items.length})`;
    sub.appendChild(hdr);
    const sc = document.createElement('div');
    sc.className = 'sensor-menu-scroll';
    renderLeafList(sc, items, true);
    sub.appendChild(sc);
    placeSubPanel(sub, anchorRow.getBoundingClientRect(), parentPanel.getBoundingClientRect(), 286);
  };

  const openHardwareCategoriesSub = (hwName, hCats, anchorRow, parentPanel) => {
    clearFromDepth(1);
    anchorRow.classList.add('is-hovered');
    const sub = makePanel(1, 240, 420);
    const hdr = document.createElement('div');
    hdr.className = 'sensor-menu-hdr';
    hdr.textContent = hwName;
    sub.appendChild(hdr);
    const sc = document.createElement('div');
    sc.className = 'sensor-menu-scroll';

    for (const catName of sortSensorCategories(hCats.keys())) {
      const items = hCats.get(catName) || [];
      const inBranch = selectedSensor && selectedSensor.hardware === hwName && (selectedSensor.category || 'Other') === catName;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `sensor-menu-item${inBranch ? ' is-branch-active' : ''}`;
      row.innerHTML = `
        <span class="sensor-menu-main"><span class="sensor-menu-title">${escapeHtml(catName)}</span></span>
        <span class="sensor-menu-right">
          <span class="sensor-menu-count">${items.length}</span>
          <span class="sensor-menu-chev">›</span>
        </span>`;
      const showSensors = () => {
        clearFromDepth(2);
        row.classList.add('is-hovered');
        const leafPanel = makePanel(2, 276, 440);
        const lHdr = document.createElement('div');
        lHdr.className = 'sensor-menu-hdr';
        lHdr.textContent = `${hwName} · ${catName}`;
        leafPanel.appendChild(lHdr);
        const lSc = document.createElement('div');
        lSc.className = 'sensor-menu-scroll';
        renderLeafList(lSc, items, false);
        leafPanel.appendChild(lSc);
        placeSubPanel(leafPanel, row.getBoundingClientRect(), sub.getBoundingClientRect(), 276);
      };
      row.addEventListener('mouseenter', showSensors);
      row.addEventListener('click', showSensors);
      sc.appendChild(row);
    }

    sub.appendChild(sc);
    placeSubPanel(sub, anchorRow.getBoundingClientRect(), parentPanel.getBoundingClientRect(), 240);
  };

  // Root panel
  const rootWidth = 260;
  const root = makePanel(0, rootWidth, 460);
  const rootLeft = Math.max(10, Math.min(btnRect.right - rootWidth, window.innerWidth - rootWidth - 10));
  root.style.left = `${Math.round(rootLeft)}px`;
  const spaceBelow = window.innerHeight - btnRect.bottom - 14;
  if (spaceBelow < 240 && btnRect.top > spaceBelow) {
    root.style.bottom = `${Math.round(window.innerHeight - btnRect.top + 4)}px`;
  } else {
    root.style.top = `${Math.round(btnRect.bottom + 4)}px`;
  }

  const searchWrap = document.createElement('div');
  searchWrap.className = 'sensor-menu-search-wrap';
  const searchInp = document.createElement('input');
  searchInp.type = 'text';
  searchInp.className = 'sensor-menu-search';
  searchInp.placeholder = `Search ${sensors.length} sensors...`;
  searchWrap.appendChild(searchInp);
  root.appendChild(searchWrap);

  const rootScroll = document.createElement('div');
  rootScroll.className = 'sensor-menu-scroll';
  root.appendChild(rootScroll);

  const renderRootBrowse = () => {
    rootScroll.innerHTML = '';
    clearFromDepth(1);

    if (autoLabel !== null) {
      const autoBtn = document.createElement('button');
      autoBtn.type = 'button';
      autoBtn.className = `sensor-menu-item${!selectedId ? ' is-selected' : ''}`;
      autoBtn.innerHTML = `
        <span class="sensor-menu-main"><span class="sensor-menu-title">${escapeHtml(autoLabel)}</span></span>
        <span class="sensor-menu-right">${!selectedId ? '<span class="sensor-menu-val">✓</span>' : ''}</span>`;
      autoBtn.addEventListener('mouseenter', () => clearFromDepth(1));
      autoBtn.addEventListener('click', () => {
        closeSensorCascadeMenu();
        onPick('');
      });
      rootScroll.appendChild(autoBtn);
    }

    if (!sensors.length) {
      const empty = document.createElement('div');
      empty.className = 'sensor-menu-hdr';
      empty.textContent = 'No sensors detected';
      rootScroll.appendChild(empty);
      return;
    }

    if (autoLabel !== null) {
      const d0 = document.createElement('div');
      d0.className = 'sensor-menu-div';
      rootScroll.appendChild(d0);
    }

    const catHdr = document.createElement('div');
    catHdr.className = 'sensor-menu-hdr';
    catHdr.textContent = 'By Category';
    rootScroll.appendChild(catHdr);

    for (const cat of sortedCats) {
      const items = catMap.get(cat) || [];
      const inBranch = selectedSensor && (selectedSensor.category || 'Other') === cat;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `sensor-menu-item${inBranch ? ' is-branch-active' : ''}`;
      row.innerHTML = `
        <span class="sensor-menu-main"><span class="sensor-menu-title">${escapeHtml(cat)}</span></span>
        <span class="sensor-menu-right">
          <span class="sensor-menu-count">${items.length}</span>
          <span class="sensor-menu-chev">›</span>
        </span>`;
      const openSub = () => openCategorySensorsSub(1, cat, items, row, root);
      row.addEventListener('mouseenter', openSub);
      row.addEventListener('click', openSub);
      rootScroll.appendChild(row);
    }

    const d1 = document.createElement('div');
    d1.className = 'sensor-menu-div';
    rootScroll.appendChild(d1);

    const hwHdr = document.createElement('div');
    hwHdr.className = 'sensor-menu-hdr';
    hwHdr.textContent = 'By Hardware Device';
    rootScroll.appendChild(hwHdr);

    for (const hw of hwList) {
      const hCats = hwMap.get(hw);
      let count = 0;
      for (const arr of hCats.values()) count += arr.length;
      const inBranch = selectedSensor && selectedSensor.hardware === hw;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `sensor-menu-item${inBranch ? ' is-branch-active' : ''}`;
      row.innerHTML = `
        <span class="sensor-menu-main"><span class="sensor-menu-title">${escapeHtml(hw)}</span></span>
        <span class="sensor-menu-right">
          <span class="sensor-menu-count">${count}</span>
          <span class="sensor-menu-chev">›</span>
        </span>`;
      const openSub = () => openHardwareCategoriesSub(hw, hCats, row, root);
      row.addEventListener('mouseenter', openSub);
      row.addEventListener('click', openSub);
      rootScroll.appendChild(row);
    }
  };

  searchInp.addEventListener('input', () => {
    const q = searchInp.value.trim().toLowerCase();
    if (!q) {
      renderRootBrowse();
      return;
    }
    clearFromDepth(1);
    rootScroll.innerHTML = '';
    const matches = sensors.filter(s => `${s.hardware} ${s.category} ${s.name}`.toLowerCase().includes(q)).slice(0, 80);
    if (!matches.length) {
      const none = document.createElement('div');
      none.className = 'sensor-menu-hdr';
      none.textContent = 'No matching sensors';
      rootScroll.appendChild(none);
      return;
    }
    renderLeafList(rootScroll, matches, true);
  });

  renderRootBrowse();
  requestAnimationFrame(() => searchInp.focus());

  const onBackdrop = () => closeSensorCascadeMenu();
  const onKeyDown = (e) => {
    if (e.key === 'Escape') closeSensorCascadeMenu();
  };
  const inspEl = document.getElementById('editor-inspector');
  const onInspScroll = () => closeSensorCascadeMenu();

  layer.addEventListener('click', onBackdrop);
  window.addEventListener('keydown', onKeyDown);
  inspEl?.addEventListener('scroll', onInspScroll, { passive: true });

  activeSensorMenuCleanup = () => {
    anchorBtn.classList.remove('open');
    layer.removeEventListener('click', onBackdrop);
    window.removeEventListener('keydown', onKeyDown);
    inspEl?.removeEventListener('scroll', onInspScroll);
    layer.remove();
  };
}

function renderWidgetCustomFields(selected, rawSensors) {
  const o = selected.options || {};
  const optInput = (key, label, ph) => `
    <div class="field">
      <label>${label}</label>
      <input type="text" data-w-opt="${key}" value="${escapeHtml(o[key] || '')}" placeholder="${escapeHtml(ph)}">
    </div>`;

  const optSelect = (key, label, choices, defVal) => `
    <div class="field">
      <label>${label}</label>
      <select data-w-opt-sel="${key}">
        ${choices.map(([val, txt]) => `<option value="${escapeHtml(val)}" ${(o[key] ?? defVal) === val ? 'selected' : ''}>${escapeHtml(txt)}</option>`).join('')}
      </select>
    </div>`;

  const optCheck = (key, label, defChecked = true) => {
    const isChecked = defChecked ? o[key] !== 'false' : o[key] === 'true';
    return `
      <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
        <input type="checkbox" data-w-opt-chk="${key}" data-def="${defChecked ? '1' : '0'}" ${isChecked ? 'checked' : ''}> ${label}
      </label>`;
  };

  let extra = '';
  switch (selected.type) {
    case 'clock': {
      const tzChoices = [['', 'Local PC Time']];
      for (let h = -12; h <= 14; h++) {
        tzChoices.push([String(h), h === 0 ? 'UTC+0 (GMT)' : `UTC${h > 0 ? '+' : ''}${h}`]);
      }
      extra = `
        <div class="grid-2">
          ${optSelect('clockFormatOverride', 'Time Format', [['', 'Inherit Global'], ['12h', '12-Hour'], ['24h', '24-Hour']], '')}
          ${optSelect('dateFormat', 'Date Format', [['short', 'Short (Sun, Dec 6)'], ['full', 'Full (Sunday, Dec 6)'], ['numeric', 'Numeric'], ['none', 'Hidden']], 'short')}
        </div>
        ${optSelect('utcOffsetHours', 'Time Zone', tzChoices, '')}
        <div style="display:flex;flex-wrap:wrap;gap:10px 14px">
          ${optCheck('showSeconds', 'Show Seconds', true)}
          ${optCheck('showAmPm', 'AM / PM Pill', true)}
          ${optCheck('smoothSweep', 'Smooth Sweep Hand', false)}
        </div>`;
      break;
    }
    case 'cpu':
      extra = `<div class="grid-2">${optInput('metaLeftLabel', 'Left Label', 'Clock')}${optInput('metaRightLabel', 'Right Label', 'Power')}</div>`;
      break;
    case 'gpu':
      extra = `<div class="grid-2">${optInput('metaLeftLabel', 'Left Label', 'VRAM')}${optInput('metaRightLabel', 'Right Label', 'Power')}</div>`;
      break;
    case 'network':
      extra = `
        ${optSelect('netUnit', 'Speed Unit', [['Mbps', 'Mbps (Megabits/s)'], ['MBs', 'MB/s (Megabytes/s)']], 'Mbps')}
        <div class="grid-2">${optInput('metaLeftLabel', 'Down Label', '↓ Download')}${optInput('metaRightLabel', 'Up Label', '↑ Upload')}</div>`;
      break;
    case 'power':
      extra = `<div class="grid-2">${optInput('metaLeftLabel', 'Left Label', 'CPU')}${optInput('metaRightLabel', 'Right Label', 'GPU')}</div>`;
      break;
    case 'vram':
      extra = `<div class="grid-2">${optInput('metaLeftLabel', 'Mem Label', 'Mem')}${optInput('metaRightLabel', 'Core Label', 'Core')}</div>`;
      break;
    case 'ram':
      extra = `<div class="grid-2">${optInput('totalPrefix', 'Total Label', 'Total')}${optInput('freeSuffix', 'Free Suffix', 'free')}</div>`;
      break;
    case 'cpu_cores':
      extra = `<div class="grid-2">${optInput('metaLeftLabel', 'Row 1 Label', 'Active Cores')}${optInput('metaRightLabel', 'Row 2 Label', 'Peak Clock')}</div>`;
      break;
    case 'fans':
      extra = `
        ${optSelect('maxItems', 'Max Fans Shown', [['2', '2 Fans'], ['3', '3 Fans'], ['4', '4 Fans'], ['6', '6 Fans'], ['8', '8 Fans']], '4')}
        ${optInput('emptyText', 'Empty Message', 'No fan RPMs exposed')}`;
      break;
    case 'storage':
      extra = `
        <div class="grid-2">
          ${optSelect('maxItems', 'Max Drives', [['2', '2 Drives'], ['3', '3 Drives'], ['4', '4 Drives'], ['6', '6 Drives']], '3')}
          ${optSelect('storageDisplay', 'Capacity Format', [['free', 'Free Space'], ['used', 'Used / Total']], 'free')}
        </div>
        ${optCheck('showDriveTemp', 'Show Drive Temperature', true)}`;
      break;
    case 'weather': {
      const curCity = state.config?.weatherCity || 'Auto';
      const wUnit = state.config?.weatherTemperatureUnit || state.config?.temperatureUnit || 'C';
      extra = `
        <div class="field">
          <label>Location (<span style="color:var(--st-text)">${escapeHtml(curCity)}</span>)</label>
          <div style="display:flex;gap:5px">
            <input type="text" id="w-weather-city-input" value="${escapeHtml(curCity === 'Auto' ? '' : curCity)}" placeholder="City (or Auto)">
            <button type="button" class="btn btn-sm btn-primary" id="w-weather-city-set">Set</button>
            <button type="button" class="btn btn-sm" id="w-weather-city-auto" title="Detect by IP">Auto</button>
          </div>
          ${state.weatherStatus ? `<span style="font-size:11px;color:var(--st-accent)">${escapeHtml(state.weatherStatus)}</span>` : ''}
        </div>
        ${optInput('customCity', 'Card Header Override', 'Auto detected city')}
        <div class="grid-2">
          <div class="field">
            <label>Temp Unit</label>
            <select id="w-weather-unit">
              <option value="C" ${wUnit === 'C' ? 'selected' : ''}>Celsius (°C)</option>
              <option value="F" ${wUnit === 'F' ? 'selected' : ''}>Fahrenheit (°F)</option>
            </select>
          </div>
          ${optSelect('windUnit', 'Wind Speed', [['', 'Auto (°F→mph / °C→km/h)'], ['mph', 'mph'], ['km/h', 'km/h']], '')}
        </div>
        <div class="grid-2">
          ${optSelect('weatherPill', 'Header Badge', [
            ['humidity', 'Humidity (% RH)'],
            ['feels', 'Feels Like'],
            ['precip', 'Rain Chance'],
            ['wind', 'Wind Speed'],
            ['uv', 'UV Index'],
            ['condition', 'Condition'],
            ['none', 'Hidden']
          ], o.showHumidity === 'false' ? 'none' : 'humidity')}
          ${selected.variant === 'list'
            ? optSelect('maxItems', 'Forecast Days', [['2', '2 Days'], ['3', '3 Days'], ['4', '4 Days']], '3')
            : '<div></div>'}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px 14px">
          ${optCheck('showFeelsLike', 'Feels Like', true)}
          ${optCheck('showHiLo', 'High / Low Range', true)}
          ${optCheck('showExtraMetrics', 'Humidity / Wind / Rain', true)}
          ${optCheck('showWeatherGlow', 'Ambient Glow', true)}
        </div>`;
      break;
    }
    case 'media':
      extra = `${optInput('idleTitle', 'Idle Title', 'Nothing Playing')}${optInput('idleSub', 'Idle Subtitle', 'Start Spotify or browser media')}`;
      break;
    case 'notifications':
      extra = optInput('emptyText', 'Empty Message', 'All caught up — no unread notifications');
      break;
    case 'sysinfo':
      extra = optInput('uptimePrefix', 'Uptime Prefix', 'Uptime');
      break;
    case 'temps':
      extra = `<div class="grid-2">${optInput('temp1Label', 'Label 1', 'CPU')}${optInput('temp2Label', 'Label 2', 'GPU')}</div>
               <div class="grid-2">${optInput('temp3Label', 'Label 3', 'HotSpot')}${optInput('temp4Label', 'Label 4', 'NVMe')}</div>`;
      break;
    case 'sensor':
      extra = `
        <div class="field">
          <label>Bound Hardware Sensor</label>
          ${renderSensorPickerControl(rawSensors, selected.customSensorId || '', 'customSensorId', null)}
        </div>`;
      break;
    case 'audio_viz':
      extra = `
        <div class="field">
          <label>Audio Source</label>
          <select id="w-audio-source">${renderAudioSourceOptions(state.config.audioSourceId)}</select>
        </div>
        <div class="field">
          <label>Spectrum Gain (<span id="w-audio-gain-lbl">${(state.config.audioSensitivity ?? 1.2).toFixed(1)}×</span>)</label>
          <input type="range" id="w-audio-gain" min="0.4" max="3.0" step="0.1" value="${state.config.audioSensitivity ?? 1.2}">
        </div>
        <div class="grid-2">
          ${optSelect('barCount', 'Bars', [['8', '8 Bars'], ['12', '12 Bars'], ['16', '16 Bars'], ['24', '24 Bars']], '24')}
          ${optSelect('barShape', 'Bar Style', [['pill', 'Rounded'], ['sharp', 'Crisp Blocks']], 'pill')}
        </div>
        ${optCheck('barMirror', 'Center-Mirrored Bars', false)}`;
      break;
  }
  return extra;
}

function closeStudioPopover() {
  closeSensorCascadeMenu();
  document.getElementById('studio-popover')?.remove();
  state.studioPopover = null;
  ['btn-ed-add', 'btn-ed-grid', 'btn-ed-theme'].forEach(id => {
    document.getElementById(id)?.classList.remove('active');
  });
}

function toggleToolbarPopover(kind, anchorEl) {
  if (state.studioPopover?.kind === kind && !state.studioPopover.widgetId) {
    closeStudioPopover();
    return;
  }
  openStudioPopover({ kind, anchorEl });
}

function openStudioPopover(opts) {
  state.studioPopover = { ...opts };
  renderStudioPopover();
}

function renderInspector() {
  if (state.studioPopover) renderStudioPopover();
}

function positionStudioPopover(pop, popState) {
  if (!pop) return;
  const anchorRect = popState.anchorEl?.getBoundingClientRect?.() || popState.anchorRect;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const pw = pop.offsetWidth || 340;
  const ph = pop.offsetHeight || 360;
  let left = 24;
  let top = 80;

  if (anchorRect) {
    if (popState.anchorEl) {
      left = Math.min(vw - pw - 14, Math.max(14, anchorRect.right - pw));
      top = anchorRect.bottom + 8;
    } else {
      const spaceRight = vw - anchorRect.right;
      const spaceLeft = anchorRect.left;
      if (spaceRight >= pw + 18) {
        left = anchorRect.right + 12;
      } else if (spaceLeft >= pw + 18) {
        left = anchorRect.left - pw - 12;
      } else {
        left = Math.min(vw - pw - 14, Math.max(14, anchorRect.left));
      }
      top = anchorRect.top;
    }
  }

  left = Math.max(14, Math.min(vw - pw - 14, left));
  top = Math.max(54, Math.min(vh - ph - 14, top));
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

if (!window._studioPopoverOutsideBound) {
  window._studioPopoverOutsideBound = true;
  document.addEventListener('pointerdown', (e) => {
    if (!state.studioPopover) return;
    if (e.target.closest('#studio-popover, #sensor-cascade-menu, .ss-card, .ss-grid, #btn-ed-add, #btn-ed-grid, #btn-ed-theme')) return;
    closeStudioPopover();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.studioPopover && !document.getElementById('sensor-cascade-menu')) {
      closeStudioPopover();
    }
  });
}

function renderStudioPopover() {
  closeSensorCascadeMenu();
  const popState = state.studioPopover;
  const prof = getActiveProfile();
  if (!popState || !prof || state.activeTab !== 'editor') {
    document.getElementById('studio-popover')?.remove();
    return;
  }

  ['btn-ed-add', 'btn-ed-grid', 'btn-ed-theme'].forEach(id => {
    const b = document.getElementById(id);
    if (!b) return;
    const active = (id === 'btn-ed-add' && popState.kind === 'add')
      || (id === 'btn-ed-grid' && popState.kind === 'grid')
      || (id === 'btn-ed-theme' && popState.kind === 'theme');
    b.classList.toggle('active', active);
  });

  if (!['content', 'style'].includes(state.inspectorTab)) state.inspectorTab = 'content';
  const rawSensors = state.snapshot?.rawSensors || [];
  const selected = (popState.widgetId ? prof.widgets.find(w => w.id === popState.widgetId) : null)
    || prof.widgets.find(w => w.id === state.selectedWidgetId)
    || null;

  if ((popState.kind === 'field' || popState.kind === 'widget') && !selected) {
    closeStudioPopover();
    return;
  }

  let pop = document.getElementById('studio-popover');
  if (!pop) {
    pop = document.createElement('div');
    pop.id = 'studio-popover';
    pop.className = 'studio-popover';
    document.body.appendChild(pop);
  }
  const isWide = popState.kind === 'add' || popState.kind === 'theme' || popState.kind === 'widget';
  pop.className = `studio-popover ${isWide ? 'wide' : 'compact'}`;

  const scaleSlider = (opts, key, label) => {
    const val = Number(opts[key] || 1);
    return `
      <div class="field">
        <label style="display:flex;justify-content:space-between"><span>${label}</span><code id="lbl-${key}" style="font-size:10.5px;color:var(--st-text)">${val.toFixed(2)}×</code></label>
        <input type="range" data-scale-opt="${key}" min="0.6" max="2.2" step="0.05" value="${val}">
      </div>`;
  };

  let headTitle = 'Customize';
  let headActions = `<button class="icon-btn" id="btn-pop-close" title="Close">✕</button>`;
  let bodyHtml = '';

  if (popState.kind === 'field' && selected) {
    const reg = popState.fieldRegion || 'header';
    const opts = selected.options || {};
    const catalogItem = WIDGET_CATALOG.find(c => c.type === selected.type);
    const regLabels = { header: 'Header', value: 'Main Value', sub: 'Subtitle', meta: 'Footer / Rows' };
    headTitle = `${escapeHtml(catalogItem?.label || selected.type)} · ${regLabels[reg] || 'Field'}`;
    headActions = `
      <button class="btn btn-sm" id="btn-pop-full-widget" title="Open full widget &amp; reactive settings">All Options</button>
      <button class="btn btn-sm" id="btn-dup-widget" title="Duplicate Widget (Ctrl+D)">Clone</button>
      <button class="icon-btn danger" id="btn-delete-widget" title="Delete Widget (Del)">${ICONS.trash}</button>
      <button class="icon-btn" id="btn-pop-close" title="Close">✕</button>
    `;

    const supportsPrimaryPick = ['cpu', 'gpu', 'ram', 'vram', 'power', 'network'].includes(selected.type);
    const supportsSubBar = ['cpu', 'gpu', 'ram', 'vram', 'power', 'network', 'sensor'].includes(selected.type);
    const subBarActive = opts.subBarEnabled === 'true' || (selected.type === 'gpu' && selected.variant === 'bar' && opts.subBarEnabled !== 'false');

    bodyHtml = `
      <div class="insp-tabs">
        ${['header', 'value', 'sub', 'meta'].map(r => `<button class="insp-tab-btn ${reg === r ? 'active' : ''}" data-field-region="${r}">${regLabels[r]}</button>`).join('')}
      </div>
      ${reg === 'header' ? `
        <div class="insp-group">
          <div class="field">
            <label>Header Title <span style="color:var(--st-muted);font-weight:400">(blank = auto default title)</span></label>
            <input type="text" id="w-title" value="${escapeHtml(selected.title || '')}" placeholder="Blank = auto default title">
          </div>
          ${scaleSlider(opts, 'scaleHeader', 'Header Text Size')}
          <div class="toggle-row" style="padding:2px 0">
            <div class="toggle-info"><strong>Show Header</strong></div>
            <label class="switch"><input type="checkbox" id="w-show-header" ${selected.showHeader !== false ? 'checked' : ''}><span class="slider"></span></label>
          </div>
        </div>` : ''}
      ${reg === 'value' ? `
        <div class="insp-group">
          ${scaleSlider(opts, 'scaleValue', 'Main Value Size')}
          <div class="field">
            <label style="display:flex;justify-content:space-between"><span>Overall Widget Text Scale</span><code id="w-scale-val" style="font-size:10.5px;color:var(--st-text)">${(selected.textScale ?? 1.0).toFixed(2)}×</code></label>
            <input type="range" id="w-text-scale" min="0.65" max="2.2" step="0.05" value="${selected.textScale ?? 1.0}">
          </div>
          <div class="field">
            <label>Visual Style</label>
            <select id="w-variant">
              ${(catalogItem?.variants || ['compact']).map(v => `<option value="${v}" ${selected.variant === v ? 'selected' : ''}>${escapeHtml(formatVariantLabel(v, selected.type))}</option>`).join('')}
            </select>
          </div>
          ${supportsPrimaryPick ? `
            <div class="field">
              <label>Primary Metric Sensor</label>
              ${renderSensorPickerControl(rawSensors, opts.primarySensorId || '', 'primarySensorId', 'Auto (Default Metric)')}
            </div>` : ''}
          ${selected.type === 'sensor' ? `
            <div class="field">
              <label>Bound Sensor</label>
              ${renderSensorPickerControl(rawSensors, selected.customSensorId || '', 'customSensorId', 'Select sensor...')}
            </div>` : ''}
          ${renderWidgetCustomFields(selected, rawSensors) ? `
            <div class="insp-group-title" style="margin-top:4px"><span>Quick Tuning</span></div>
            ${renderWidgetCustomFields(selected, rawSensors)}` : ''}
        </div>` : ''}
      ${reg === 'sub' ? `
        <div class="insp-group">
          <div class="field">
            <label>Custom Subtitle <span style="color:var(--st-muted);font-weight:400">(blank = auto)</span></label>
            <input type="text" id="w-subtext" value="${escapeHtml(selected.customSubtext || '')}" placeholder="Blank = auto model / date / condition">
          </div>
          ${scaleSlider(opts, 'scaleSub', 'Subtitle Text Size')}
        </div>` : ''}
      ${reg === 'meta' ? `
        <div class="insp-group">
          ${scaleSlider(opts, 'scaleMeta', 'Footer / Rows Text Size')}
          <div class="toggle-row" style="padding:2px 0">
            <div class="toggle-info"><strong>Show Footer</strong></div>
            <label class="switch"><input type="checkbox" id="w-show-footer" ${selected.showFooter !== false ? 'checked' : ''}><span class="slider"></span></label>
          </div>
          ${supportsSubBar ? `
            <div class="toggle-row" style="padding:2px 0">
              <div class="toggle-info"><strong>Secondary Sub-Bar</strong></div>
              <label class="switch"><input type="checkbox" id="w-subbar-toggle" ${subBarActive ? 'checked' : ''}><span class="slider"></span></label>
            </div>` : ''}
          ${renderWidgetCustomFields(selected, rawSensors) ? `
            <div class="insp-group-title" style="margin-top:4px"><span>Fields &amp; Rows</span></div>
            ${renderWidgetCustomFields(selected, rawSensors)}` : ''}
        </div>` : ''}
    `;
  } else if (popState.kind === 'widget' && selected) {
    const opts = selected.options || {};
    const catalogItem = WIDGET_CATALOG.find(c => c.type === selected.type);
    const dynActive = opts.dynamicColor === 'true';
    const dynEval = evaluateReactiveAccent(selected, state.snapshot, state.config, prof.theme?.accentColor);
    const effSrc = resolveEffectiveReactiveSource(selected);
    const defs = getReactiveDefaults(effSrc, state.config?.temperatureUnit || 'C');
    const warmCol = opts.heatWarmColor || '#f59e0b';
    const hotCol = opts.heatHotColor || '#f43f5e';
    const coolCol = selected.accentOverride || prof.theme?.accentColor || '#4cc2ff';

    const isMetricWidget = ['cpu', 'gpu', 'ram', 'vram', 'power', 'network', 'sensor', 'cpu_cores', 'temps'].includes(selected.type);
    const supportsPrimaryPick = ['cpu', 'gpu', 'ram', 'vram', 'power', 'network'].includes(selected.type);
    const supportsPillPick = ['cpu', 'gpu', 'ram', 'vram', 'power', 'network', 'sensor', 'cpu_cores', 'temps'].includes(selected.type);
    const supportsSubBar = ['cpu', 'gpu', 'ram', 'vram', 'power', 'network', 'sensor'].includes(selected.type);
    const subBarActive = opts.subBarEnabled === 'true' || (selected.type === 'gpu' && selected.variant === 'bar' && opts.subBarEnabled !== 'false');
    const isTempDefaultHot = ['cpu', 'gpu', 'temps'].includes(selected.type) && !opts.primarySensorId;
    const alertPlaceholder = isTempDefaultHot ? (state.config?.temperatureUnit === 'F' ? '180°F (82°C)' : '82°C (default)') : 'Optional value';
    const heatUnitLabel = effSrc === 'sensor' ? (dynEval.unitLabel || '') : defs.unit;

    headTitle = `Widget Settings`;
    headActions = `
      <button class="icon-btn" id="btn-copy-style" title="Copy Style">${ICONS.copy}</button>
      ${state.copiedStyle ? `<button class="btn btn-sm" id="btn-paste-style" style="padding:2px 7px;font-size:11px" title="Paste copied typography &amp; colors">Paste</button>` : ''}
      <button class="btn btn-sm" id="btn-dup-widget" style="padding:2px 7px;font-size:11px" title="Duplicate Widget (Ctrl+D)">Clone</button>
      <button class="icon-btn danger" id="btn-delete-widget" title="Delete Widget (Del)">${ICONS.trash}</button>
      <button class="icon-btn" id="btn-pop-close" title="Close">✕</button>
    `;

    bodyHtml = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
        <select id="w-type-select" class="insp-type-select" title="Switch widget type while keeping typography, colors &amp; position">
          ${WIDGET_CATALOG.map(c => `<option value="${escapeHtml(c.type)}" ${c.type === selected.type ? 'selected' : ''}>${escapeHtml(c.label)}</option>`).join('')}
        </select>
      </div>

      <div class="insp-tabs">
        <button class="insp-tab-btn ${state.inspectorTab === 'content' ? 'active' : ''}" data-itab="content">Content</button>
        <button class="insp-tab-btn ${state.inspectorTab === 'style' ? 'active' : ''}" data-itab="style">Style &amp; Reactive</button>
      </div>

      <div style="display:${state.inspectorTab === 'content' ? 'flex' : 'none'};flex-direction:column;gap:10px">
        <div class="insp-group">
          <div class="insp-group-title"><span>Labels &amp; Layout Style</span></div>
          <div class="field">
            <label>Header Title <span style="color:var(--st-muted);font-weight:400">(blank = auto default title)</span></label>
            <input type="text" id="w-title" value="${escapeHtml(selected.title || '')}" placeholder="Blank = auto default title">
          </div>
          <div class="field">
            <label>Subtitle Override <span style="color:var(--st-muted);font-weight:400">(blank = auto)</span></label>
            <input type="text" id="w-subtext" value="${escapeHtml(selected.customSubtext || '')}" placeholder="Blank = auto model / date / condition">
          </div>
          <div class="field">
            <label>Visual Style</label>
            <select id="w-variant">
              ${(catalogItem?.variants || ['compact']).map(v => `<option value="${v}" ${selected.variant === v ? 'selected' : ''}>${escapeHtml(formatVariantLabel(v, selected.type))}</option>`).join('')}
            </select>
          </div>
          <div style="display:flex;gap:14px">
            <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
              <input type="checkbox" id="w-show-header" ${selected.showHeader !== false ? 'checked' : ''}> Header
            </label>
            <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
              <input type="checkbox" id="w-show-footer" ${selected.showFooter !== false ? 'checked' : ''}> Footer
            </label>
          </div>
        </div>

        ${renderWidgetCustomFields(selected, rawSensors) ? `
          <div class="insp-group">
            <div class="insp-group-title"><span>Widget Tuning &amp; Fields</span></div>
            ${renderWidgetCustomFields(selected, rawSensors)}
          </div>` : ''}

        ${isMetricWidget ? `
          <div class="insp-group">
            <div class="insp-group-title"><span>Sensors, Sub-Bar &amp; Metrics</span></div>
            ${supportsPrimaryPick ? `
              <div class="field">
                <label>Primary Metric Sensor</label>
                ${renderSensorPickerControl(rawSensors, opts.primarySensorId || '', 'primarySensorId', 'Auto (Default Metric)')}
              </div>` : ''}
            ${(supportsPrimaryPick && opts.primarySensorId) || selected.type === 'sensor' ? `
              <div class="field">
                <label>Gauge / Bar Max Scale</label>
                <input type="number" step="any" data-w-opt="primaryMax" value="${escapeHtml(opts.primaryMax || '')}" placeholder="Auto scale (e.g. 100)">
              </div>` : ''}
            ${supportsPillPick ? `
              <div class="field">
                <label>Header Badge Sensor</label>
                ${renderSensorPickerControl(rawSensors, opts.pillSensorId || '', 'pillSensorId', 'Auto (Default Badge)')}
              </div>` : ''}
            ${supportsSubBar ? `
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
                <input type="checkbox" id="w-subbar-toggle" ${subBarActive ? 'checked' : ''}> Enable Secondary Sub-Bar
              </label>
              ${subBarActive ? `
                <div class="field">
                  <label>Sub-Bar Sensor</label>
                  ${renderSensorPickerControl(rawSensors, opts.subBarSensorId || '', 'subBarSensorId', selected.type === 'gpu' ? 'Auto (VRAM Usage)' : 'Select sensor...')}
                </div>
                <div class="grid-2">
                  <div class="field">
                    <label>Sub-Bar Label</label>
                    <input type="text" data-w-opt="subBarLabel" value="${escapeHtml(opts.subBarLabel || '')}" placeholder="${selected.type === 'gpu' ? 'VRAM' : 'Secondary'}">
                  </div>
                  <div class="field">
                    <label>Sub-Bar Max</label>
                    <input type="number" step="any" data-w-opt="subBarMax" value="${escapeHtml(opts.subBarMax || '')}" placeholder="Auto">
                  </div>
                </div>` : ''}` : ''}
            <div class="grid-2">
              <div class="field">
                <label>Decimals</label>
                <select data-w-opt-sel="decimals">
                  <option value="" ${!opts.decimals ? 'selected' : ''}>Auto</option>
                  <option value="0" ${opts.decimals === '0' ? 'selected' : ''}>0 (42)</option>
                  <option value="1" ${opts.decimals === '1' ? 'selected' : ''}>1 (42.5)</option>
                  <option value="2" ${opts.decimals === '2' ? 'selected' : ''}>2 (42.50)</option>
                </select>
              </div>
              <div class="field">
                <label>Alert Threshold</label>
                <input type="number" step="any" data-w-opt="alertThreshold" value="${escapeHtml(opts.alertThreshold || '')}" placeholder="${alertPlaceholder}">
              </div>
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <label style="display:flex;align-items:center;gap:6px;font-size:12px;cursor:pointer">
                <input type="checkbox" data-w-opt-chk="showMinMax" data-def="0" ${opts.showMinMax === 'true' ? 'checked' : ''}> Show Session Peak
              </label>
              <button type="button" class="btn btn-sm" id="w-reset-peaks" style="padding:2px 8px;font-size:11px">Reset Peaks</button>
            </div>
          </div>` : ''}
      </div>

      <div style="display:${state.inspectorTab === 'style' ? 'flex' : 'none'};flex-direction:column;gap:10px">
        <div class="insp-group">
          <div class="insp-group-title"><span>Surface, Font &amp; Colors</span></div>
          <div class="grid-2">
            <div class="field">
              <label>Card Surface</label>
              <select id="w-card-style">
                <option value="" ${!selected.cardStyleOverride ? 'selected' : ''}>Inherit</option>
                <option value="glass" ${selected.cardStyleOverride === 'glass' ? 'selected' : ''}>Glass</option>
                <option value="neon" ${selected.cardStyleOverride === 'neon' ? 'selected' : ''}>Neon</option>
                <option value="solid" ${selected.cardStyleOverride === 'solid' ? 'selected' : ''}>Solid</option>
                <option value="minimal" ${selected.cardStyleOverride === 'minimal' ? 'selected' : ''}>Minimal</option>
              </select>
            </div>
            <div class="field">
              <label>Font Family</label>
              <select id="w-font">
                <option value="" ${!selected.fontFamily ? 'selected' : ''}>Inherit</option>
                ${FONT_OPTIONS.map(f => `<option value="${escapeHtml(f.value)}" ${selected.fontFamily === f.value ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Accent</label>
              <div style="display:flex;gap:6px;align-items:center">
                <input type="color" id="w-accent" value="${coolCol}" style="width:28px;height:24px;padding:1px;border-radius:4px;border:1px solid var(--st-border)">
                <button class="btn btn-sm" id="w-accent-reset">Reset</button>
              </div>
            </div>
            <div class="field">
              <label>Font Color</label>
              <div style="display:flex;gap:6px;align-items:center">
                <input type="color" id="w-text-color" value="${selected.textColorOverride || prof.theme.textColor || '#f8fafc'}" style="width:28px;height:24px;padding:1px;border-radius:4px;border:1px solid var(--st-border)">
                <button class="btn btn-sm" id="w-text-color-reset">Reset</button>
              </div>
            </div>
          </div>
        </div>

        <div class="insp-group">
          <div class="insp-group-title">
            <span>Text Sizes</span>
            <button class="btn btn-sm btn-subtle" id="w-scales-reset" style="padding:1px 6px;font-size:11px">Reset</button>
          </div>
          <div class="field">
            <label style="display:flex;justify-content:space-between"><span>Overall Scale</span><code id="w-scale-val" style="font-size:10.5px;color:var(--st-text)">${(selected.textScale ?? 1.0).toFixed(2)}×</code></label>
            <input type="range" id="w-text-scale" min="0.65" max="2.2" step="0.05" value="${selected.textScale ?? 1.0}">
          </div>
          <div class="grid-2">
            ${scaleSlider(opts, 'scaleHeader', 'Header')}
            ${scaleSlider(opts, 'scaleValue', 'Main Value')}
            ${scaleSlider(opts, 'scaleSub', 'Subtitle')}
            ${scaleSlider(opts, 'scaleMeta', 'Footer / Rows')}
          </div>
        </div>

        <div class="insp-group">
          <div class="insp-group-title">
            <span>Reactive Color &amp; Motion</span>
            ${dynActive ? `<code style="font-size:10.5px;color:${dynEval.color}">${Math.round(dynEval.val)}${escapeHtml(dynEval.unitLabel)}</code>` : ''}
          </div>
          <label style="display:flex;align-items:center;gap:7px;font-size:12px;cursor:pointer">
            <input type="checkbox" id="w-dyn-color" ${dynActive ? 'checked' : ''}> Reactive Heat / Load Color
          </label>
          ${dynActive ? `
            <div class="field">
              <label>Reactive Metric</label>
              <select id="w-react-src">
                <option value="auto" ${(opts.reactiveSource || 'auto') === 'auto' ? 'selected' : ''}>Auto (${escapeHtml(effSrc.replace('_', ' '))})</option>
                <option value="cpu_temp" ${opts.reactiveSource === 'cpu_temp' ? 'selected' : ''}>CPU Temperature</option>
                <option value="gpu_temp" ${opts.reactiveSource === 'gpu_temp' ? 'selected' : ''}>GPU Temperature</option>
                <option value="temps_peak" ${opts.reactiveSource === 'temps_peak' ? 'selected' : ''}>Peak System Temp</option>
                <option value="cpu_load" ${opts.reactiveSource === 'cpu_load' ? 'selected' : ''}>CPU Load %</option>
                <option value="gpu_load" ${opts.reactiveSource === 'gpu_load' ? 'selected' : ''}>GPU Load %</option>
                <option value="ram_load" ${opts.reactiveSource === 'ram_load' ? 'selected' : ''}>RAM Usage %</option>
                <option value="power" ${opts.reactiveSource === 'power' ? 'selected' : ''}>System Power (W)</option>
                <option value="audio" ${opts.reactiveSource === 'audio' ? 'selected' : ''}>Audio Peak Level</option>
                <option value="sensor" ${opts.reactiveSource === 'sensor' ? 'selected' : ''}>Custom Sensor</option>
              </select>
            </div>
            ${effSrc === 'sensor' ? `
              <div class="field">
                <label>Reactive Sensor</label>
                ${renderSensorPickerControl(rawSensors, opts.heatSensorId || selected.customSensorId || opts.primarySensorId || '', 'heatSensorId', 'Auto (Widget Sensor)')}
              </div>` : ''}
            <div class="grid-2">
              <div class="field">
                <label>Cool Min${heatUnitLabel ? ` (${escapeHtml(heatUnitLabel)})` : ''}</label>
                <input type="number" id="w-heat-min" value="${escapeHtml(opts.heatMin ?? '')}" placeholder="${defs.min}">
              </div>
              <div class="field">
                <label>Peak Hot${heatUnitLabel ? ` (${escapeHtml(heatUnitLabel)})` : ''}</label>
                <input type="number" id="w-heat-max" value="${escapeHtml(opts.heatMax ?? '')}" placeholder="${defs.max}">
              </div>
            </div>
            <div class="heat-preview-bar" style="background:linear-gradient(90deg, ${coolCol}, ${warmCol}, ${hotCol})"></div>
            <div class="grid-2">
              <div class="field">
                <label>Transition</label>
                <select id="w-heat-mode">
                  <option value="gradient" ${(opts.heatMode || 'gradient') === 'gradient' ? 'selected' : ''}>Smooth Blend</option>
                  <option value="stepped" ${opts.heatMode === 'stepped' ? 'selected' : ''}>Stepped Zones</option>
                </select>
              </div>
              <div class="field">
                <label>Warm / Hot</label>
                <div style="display:flex;gap:6px;align-items:center">
                  <input type="color" id="w-heat-warm" value="${warmCol}" style="width:28px;height:24px;padding:1px;border-radius:4px;border:1px solid var(--st-border)" title="Warm Mid Color">
                  <input type="color" id="w-heat-hot" value="${hotCol}" style="width:28px;height:24px;padding:1px;border-radius:4px;border:1px solid var(--st-border)" title="Peak Hot Color">
                </div>
              </div>
            </div>
            <label style="display:flex;align-items:center;gap:7px;font-size:12px;cursor:pointer">
              <input type="checkbox" id="w-heat-glow" ${opts.heatGlow !== 'false' ? 'checked' : ''}> Reactive Inner Card Glow
            </label>` : ''}
          <label style="display:flex;align-items:center;gap:7px;font-size:12px;cursor:pointer">
            <input type="checkbox" id="w-pulse-dot" ${opts.pulseDot === 'true' ? 'checked' : ''}> Live Pulse Indicator Dot
          </label>
        </div>
      </div>
    `;
  } else if (popState.kind === 'add') {
    const cats = [['all', 'All'], ['compute', 'Compute'], ['system', 'System'], ['utility', 'Utility']];
    const filteredCatalog = WIDGET_CATALOG.filter(w => {
      const catOk = state.widgetCategory === 'all' || w.category === state.widgetCategory;
      if (!catOk) return false;
      if (!state.widgetSearch) return true;
      const q = state.widgetSearch.toLowerCase();
      return `${w.label} ${w.desc} ${w.type}`.toLowerCase().includes(q);
    });
    headTitle = popState.col && popState.row
      ? `Add Widget at Col ${popState.col}, Row ${popState.row}`
      : `Add Widget (${WIDGET_CATALOG.length})`;
    bodyHtml = `
      <input type="text" id="widget-search-input" placeholder="Search ${WIDGET_CATALOG.length} widgets..." value="${escapeHtml(state.widgetSearch)}">
      <div class="filter-pills" style="margin-bottom:0">
        ${cats.map(([cid, cname]) => `<button class="filter-pill ${state.widgetCategory === cid ? 'active' : ''}" data-wcat="${cid}" style="padding:3px 9px;font-size:11.5px">${cname}</button>`).join('')}
      </div>
      <div class="widget-chip-grid" id="widget-chip-grid">
        ${filteredCatalog.map(w => `
          <button class="widget-chip" data-add-type="${w.type}" title="${escapeHtml(w.desc)}">
            <strong>${escapeHtml(w.label)}</strong>
            <span>${escapeHtml(w.desc)}</span>
          </button>`).join('')}
      </div>
    `;
  } else if (popState.kind === 'grid') {
    headTitle = `Page Grid & Layout`;
    bodyHtml = `
      <div class="insp-group">
        <div class="field">
          <label>Page Name</label>
          <input type="text" id="prof-name" value="${escapeHtml(prof.name)}" placeholder="Page name">
        </div>
        <div class="grid-2">
          <div class="field"><label>Columns</label><input type="number" id="prof-cols" min="2" max="24" value="${prof.columns}"></div>
          <div class="field"><label>Rows</label><input type="number" id="prof-rows" min="2" max="24" value="${prof.rows}"></div>
          <div class="field"><label>Widget Gap (px)</label><input type="number" id="prof-gap" min="0" max="40" value="${prof.gap}"></div>
          <div class="field"><label>Outer Margin (px)</label><input type="number" id="prof-pad" min="0" max="48" value="${prof.padding}"></div>
        </div>
      </div>
    `;
  } else if (popState.kind === 'theme') {
    const th = prof.theme;
    headTitle = `Theme & Media (${escapeHtml(prof.name)})`;
    bodyHtml = `
      <div class="insp-group">
        <div class="field">
          <label>Backdrop Engine</label>
          <select id="th-bg-type">
            <option value="aurora" ${th.backgroundType === 'aurora' ? 'selected' : ''}>Aurora Mesh (Animated)</option>
            <option value="cyber" ${th.backgroundType === 'cyber' ? 'selected' : ''}>Cyber Horizon Grid (Animated)</option>
            <option value="starfield" ${th.backgroundType === 'starfield' ? 'selected' : ''}>Deep Space Starfield (Animated)</option>
            <option value="matrix" ${th.backgroundType === 'matrix' ? 'selected' : ''}>Matrix Digital Rain (Animated)</option>
            <option value="particles" ${th.backgroundType === 'particles' ? 'selected' : ''}>Bokeh Particle Mesh (Animated)</option>
            <option value="waves" ${th.backgroundType === 'waves' ? 'selected' : ''}>Liquid Neon Waves (Animated)</option>
            <option value="pulse" ${th.backgroundType === 'pulse' ? 'selected' : ''}>Sonar Pulse Rings (Animated)</option>
            <option value="gradient" ${th.backgroundType === 'gradient' ? 'selected' : ''}>Dynamic Glow Gradient</option>
            <option value="solid" ${th.backgroundType === 'solid' ? 'selected' : ''}>Pure Solid Color (OLED Clean)</option>
            <option value="media" ${th.backgroundType === 'media' ? 'selected' : ''}>Custom Image / GIF / MP4 Video</option>
          </select>
        </div>

        <div id="th-media-controls" style="display:${th.backgroundType === 'media' ? 'flex' : 'none'};flex-direction:column;gap:8px;padding:10px;border-radius:6px;background:rgba(255,255,255,0.03);border:1px solid var(--st-border)">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
            <span style="font-size:12px;color:var(--st-muted);overflow:hidden;text-overflow:ellipsis">${th.backgroundMediaFile ? escapeHtml(th.backgroundMediaFile) : 'No file selected'}</span>
            <button class="btn btn-sm btn-primary" id="btn-pick-media">Browse Media</button>
          </div>
          <div class="grid-2">
            <div class="field">
              <label>Media Opacity (<span id="lbl-media-op">${Math.round((th.backgroundMediaOpacity ?? 0.65) * 100)}%</span>)</label>
              <input type="range" id="th-media-op" min="0.1" max="1" step="0.05" value="${th.backgroundMediaOpacity ?? 0.65}">
            </div>
            <div class="field">
              <label>Media Blur (<span id="lbl-media-blur">${th.backgroundBlur ?? 0}px</span>)</label>
              <input type="range" id="th-media-blur" min="0" max="24" step="1" value="${th.backgroundBlur ?? 0}">
            </div>
            <div class="field">
              <label>Loop Mode</label>
              <select id="th-media-loop">
                <option value="loop" ${(th.backgroundMediaLoopMode || 'loop') === 'loop' ? 'selected' : ''}>Seamless Loop</option>
                <option value="boomerang" ${th.backgroundMediaLoopMode === 'boomerang' ? 'selected' : ''}>Boomerang (Fwd / Rev)</option>
                <option value="once" ${th.backgroundMediaLoopMode === 'once' ? 'selected' : ''}>Play Once</option>
              </select>
            </div>
            <div class="field">
              <label>Scaling</label>
              <select id="th-media-fit">
                <option value="cover" ${(th.backgroundMediaFit || 'cover') === 'cover' ? 'selected' : ''}>Cover (Fill)</option>
                <option value="contain" ${th.backgroundMediaFit === 'contain' ? 'selected' : ''}>Contain (Fit)</option>
                <option value="fill" ${th.backgroundMediaFit === 'fill' ? 'selected' : ''}>Stretch</option>
              </select>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1.4fr 0.8fr 0.8fr;gap:8px;align-items:end">
            <div class="field">
              <label>Speed (<span id="lbl-media-speed">${(th.backgroundMediaSpeed ?? 1.0).toFixed(2)}×</span>)</label>
              <input type="range" id="th-media-speed" min="0.25" max="2.0" step="0.05" value="${th.backgroundMediaSpeed ?? 1.0}">
            </div>
            <div class="field"><label>Start (s)</label><input type="number" id="th-media-start" min="0" step="0.5" value="${th.backgroundMediaStartSec ?? 0}"></div>
            <div class="field"><label>End (s)</label><input type="number" id="th-media-end" min="0" step="0.5" value="${th.backgroundMediaEndSec ?? 0}"></div>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-sm" id="btn-media-rewind">${ICONS.rewind} Rewind</button>
            <button class="btn btn-sm" id="btn-media-playpause">${th.backgroundMediaPaused ? `${ICONS.play} Resume` : `${ICONS.pause} Pause`}</button>
          </div>
        </div>

        <div class="field">
          <label>Primary Accent</label>
          <div class="swatch-row">
            ${ACCENT_SWATCHES.map(c => `<div class="swatch ${th.accentColor.toLowerCase() === c ? 'active' : ''}" data-accent="${c}" style="background:${c}"></div>`).join('')}
            <input type="color" id="th-accent" value="${th.accentColor}" style="width:26px;height:22px;padding:1px;border-radius:4px;border:1px solid var(--st-border);background:transparent;cursor:pointer">
          </div>
        </div>

        <div class="color-chip-grid">
          <label class="color-chip-btn">
            <input type="color" id="th-secondary" value="${th.secondaryColor}">
            <div class="color-chip-meta"><span>Secondary</span><code id="hex-secondary">${escapeHtml(th.secondaryColor)}</code></div>
          </label>
          <label class="color-chip-btn">
            <input type="color" id="th-text-color" value="${th.textColor || '#f8fafc'}">
            <div class="color-chip-meta"><span>Font Color</span><code id="hex-text-color">${escapeHtml(th.textColor || '#f8fafc')}</code></div>
          </label>
          <label class="color-chip-btn">
            <input type="color" id="th-bg-color" value="${th.backgroundColor}">
            <div class="color-chip-meta"><span>Base</span><code id="hex-bg-color">${escapeHtml(th.backgroundColor)}</code></div>
          </label>
          <label class="color-chip-btn">
            <input type="color" id="th-bg-sec" value="${th.backgroundSecondary || '#0f172a'}">
            <div class="color-chip-meta"><span>Shade</span><code id="hex-bg-sec">${escapeHtml(th.backgroundSecondary || '#0f172a')}</code></div>
          </label>
        </div>
      </div>

      <div class="insp-group">
        <div class="grid-2">
          <div class="field">
            <label>Widget Card Style</label>
            <select id="th-card-style">
              <option value="glass" ${th.cardStyle === 'glass' ? 'selected' : ''}>Frosted Glass</option>
              <option value="neon" ${th.cardStyle === 'neon' ? 'selected' : ''}>Neon Rim Glow</option>
              <option value="solid" ${th.cardStyle === 'solid' ? 'selected' : ''}>Matte Solid Dark</option>
              <option value="minimal" ${th.cardStyle === 'minimal' ? 'selected' : ''}>Minimal Borderless</option>
            </select>
          </div>
          <div class="field">
            <label>Global Font Family</label>
            <select id="th-font-family">
              ${FONT_OPTIONS.map(f => `<option value="${escapeHtml(f.value)}" ${th.fontFamily === f.value ? 'selected' : ''}>${escapeHtml(f.label)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Card Opacity (<span id="lbl-card-op">${Math.round((th.cardOpacity ?? 0.56) * 100)}%</span>)</label>
            <input type="range" id="th-card-op" min="0.1" max="0.95" step="0.02" value="${th.cardOpacity ?? 0.56}">
          </div>
          <div class="field">
            <label>Corner Radius (<span id="lbl-radius">${th.cornerRadius ?? 18}px</span>)</label>
            <input type="range" id="th-radius" min="0" max="32" step="1" value="${th.cornerRadius ?? 18}">
          </div>
          <div class="field">
            <label>Global Text Size (<span id="lbl-text-scale">${(th.textScale ?? 1.0).toFixed(2)}×</span>)</label>
            <input type="range" id="th-text-scale" min="0.75" max="2.0" step="0.05" value="${th.textScale ?? 1.0}">
          </div>
          <div class="field">
            <label>Animation Speed (<span id="lbl-anim-speed">${(th.animationIntensity ?? 1.0).toFixed(1)}×</span>)</label>
            <input type="range" id="th-anim-speed" min="0.1" max="2.5" step="0.1" value="${th.animationIntensity ?? 1.0}">
          </div>
          <div class="field">
            <label>Brightness (<span id="lbl-brightness">${Math.round((th.brightness ?? 1.0) * 100)}%</span>)</label>
            <input type="range" id="th-brightness" min="0.2" max="1.0" step="0.05" value="${th.brightness ?? 1.0}">
          </div>
          <div class="field">
            <label>Canvas FPS Cap</label>
            <select id="th-fps-cap">
              <option value="60" ${(th.animationFpsCap ?? 30) === 60 ? 'selected' : ''}>60 FPS (Smooth)</option>
              <option value="30" ${(th.animationFpsCap ?? 30) === 30 ? 'selected' : ''}>30 FPS (Balanced)</option>
              <option value="15" ${(th.animationFpsCap ?? 30) === 15 ? 'selected' : ''}>15 FPS (Low GPU)</option>
              <option value="0" ${(th.animationFpsCap ?? 30) === 0 ? 'selected' : ''}>Static (0% GPU)</option>
            </select>
          </div>
        </div>
        <div class="toggle-row" style="padding:4px 0 0">
          <div class="toggle-info">
            <strong>OLED Pixel Shift Protection</strong>
            <span>Subtly shifts widgets ±1px every minute on the live display</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="th-oled-shift" ${th.oledPixelShift ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
      </div>
    `;
  }

  pop.innerHTML = `
    <div class="studio-popover-head">
      <strong>${headTitle}</strong>
      <div style="display:flex;align-items:center;gap:4px">${headActions}</div>
    </div>
    <div class="studio-popover-body">${bodyHtml}</div>
  `;

  positionStudioPopover(pop, popState);

  const syncPreview = (immediate = false) => {
    scheduleSave(immediate);
    state.renderer?.setState({
      config: state.config,
      profile: prof,
      selectedWidgetId: state.selectedWidgetId
    });
  };

  document.getElementById('btn-pop-close')?.addEventListener('click', closeStudioPopover);
  document.getElementById('btn-pop-full-widget')?.addEventListener('click', () => {
    state.studioPopover = { ...popState, kind: 'widget' };
    renderStudioPopover();
  });

  pop.querySelectorAll('[data-field-region]').forEach(btn => {
    btn.onclick = () => {
      state.studioPopover = { ...popState, fieldRegion: btn.dataset.fieldRegion };
      renderStudioPopover();
    };
  });

  pop.querySelectorAll('[data-itab]').forEach(btn => {
    btn.onclick = () => {
      state.inspectorTab = btn.dataset.itab;
      renderStudioPopover();
    };
  });

  if (popState.kind === 'grid') {
    const clampWidgetsToGrid = () => {
      for (const w of prof.widgets) {
        w.colSpan = Math.max(1, Math.min(prof.columns, w.colSpan));
        w.rowSpan = Math.max(1, Math.min(prof.rows, w.rowSpan));
        w.col = Math.max(1, Math.min(prof.columns - w.colSpan + 1, w.col));
        w.row = Math.max(1, Math.min(prof.rows - w.rowSpan + 1, w.row));
      }
    };
    document.getElementById('prof-name')?.addEventListener('input', (e) => { prof.name = e.target.value; syncPreview(); });
    document.getElementById('prof-cols')?.addEventListener('change', (e) => { pushUndo(prof); prof.columns = Math.max(2, Number(e.target.value) || 6); clampWidgetsToGrid(); syncPreview(true); renderEditorTab(); });
    document.getElementById('prof-rows')?.addEventListener('change', (e) => { pushUndo(prof); prof.rows = Math.max(2, Number(e.target.value) || 10); clampWidgetsToGrid(); syncPreview(true); renderEditorTab(); });
    document.getElementById('prof-gap')?.addEventListener('change', (e) => { pushUndo(prof); prof.gap = Math.max(0, Number(e.target.value) || 0); syncPreview(true); });
    document.getElementById('prof-pad')?.addEventListener('change', (e) => { pushUndo(prof); prof.padding = Math.max(0, Number(e.target.value) || 0); syncPreview(true); });
  }

  if (popState.kind === 'add') {
    pop.querySelectorAll('[data-wcat]').forEach(btn => {
      btn.onclick = () => {
        state.widgetCategory = btn.dataset.wcat;
        renderStudioPopover();
      };
    });
    document.getElementById('widget-search-input')?.addEventListener('input', (e) => {
      state.widgetSearch = e.target.value;
      const grid = document.getElementById('widget-chip-grid');
      if (grid) {
        const items = WIDGET_CATALOG.filter(w => {
          const catOk = state.widgetCategory === 'all' || w.category === state.widgetCategory;
          if (!catOk) return false;
          if (!state.widgetSearch) return true;
          const q = state.widgetSearch.toLowerCase();
          return `${w.label} ${w.desc} ${w.type}`.toLowerCase().includes(q);
        });
        grid.innerHTML = items.map(w => `
          <button class="widget-chip" data-add-type="${w.type}" title="${escapeHtml(w.desc)}">
            <strong>${escapeHtml(w.label)}</strong>
            <span>${escapeHtml(w.desc)}</span>
          </button>`).join('');
        bindAddWidgetButtons(pop, prof, rawSensors, syncPreview, popState);
      }
    });
    bindAddWidgetButtons(pop, prof, rawSensors, syncPreview, popState);
  }

  if (popState.kind === 'theme') {
    const th = prof.theme;
    const pushTheme = (immediate = false) => syncPreview(immediate);
    document.getElementById('th-bg-type').onchange = (e) => { th.backgroundType = e.target.value; pushTheme(true); renderStudioPopover(); };
    document.getElementById('btn-pick-media')?.addEventListener('click', () => postHost({ type: 'pickBackgroundMedia' }));
    document.getElementById('th-media-op')?.addEventListener('input', (e) => {
      th.backgroundMediaOpacity = Number(e.target.value);
      document.getElementById('lbl-media-op').textContent = `${Math.round(th.backgroundMediaOpacity * 100)}%`;
      pushTheme();
    });
    document.getElementById('th-media-blur')?.addEventListener('input', (e) => {
      th.backgroundBlur = Number(e.target.value);
      document.getElementById('lbl-media-blur').textContent = `${th.backgroundBlur}px`;
      pushTheme();
    });
    document.getElementById('th-media-loop')?.addEventListener('change', (e) => { th.backgroundMediaLoopMode = e.target.value; pushTheme(true); });
    document.getElementById('th-media-fit')?.addEventListener('change', (e) => { th.backgroundMediaFit = e.target.value; pushTheme(true); });
    document.getElementById('th-media-speed')?.addEventListener('input', (e) => {
      th.backgroundMediaSpeed = Number(e.target.value);
      document.getElementById('lbl-media-speed').textContent = `${th.backgroundMediaSpeed.toFixed(2)}×`;
      pushTheme();
    });
    document.getElementById('th-media-start')?.addEventListener('change', (e) => {
      th.backgroundMediaStartSec = Math.max(0, Number(e.target.value) || 0);
      th.backgroundMediaSeekNonce = (th.backgroundMediaSeekNonce || 0) + 1;
      pushTheme(true);
    });
    document.getElementById('th-media-end')?.addEventListener('change', (e) => {
      th.backgroundMediaEndSec = Math.max(0, Number(e.target.value) || 0);
      pushTheme(true);
    });
    document.getElementById('btn-media-rewind')?.addEventListener('click', () => {
      th.backgroundMediaSeekNonce = (th.backgroundMediaSeekNonce || 0) + 1;
      th.backgroundMediaPaused = false;
      pushTheme(true);
      const pp = document.getElementById('btn-media-playpause');
      if (pp) pp.innerHTML = `${ICONS.pause} Pause`;
    });
    document.getElementById('btn-media-playpause')?.addEventListener('click', (e) => {
      th.backgroundMediaPaused = !th.backgroundMediaPaused;
      e.currentTarget.innerHTML = th.backgroundMediaPaused ? `${ICONS.play} Resume` : `${ICONS.pause} Pause`;
      pushTheme(true);
    });
    pop.querySelectorAll('[data-accent]').forEach(el => {
      el.onclick = () => { th.accentColor = el.dataset.accent; pushTheme(true); renderStudioPopover(); };
    });
    document.getElementById('th-accent').oninput = (e) => { th.accentColor = e.target.value; pushTheme(); };
    document.getElementById('th-secondary').oninput = (e) => {
      th.secondaryColor = e.target.value;
      document.getElementById('hex-secondary').textContent = th.secondaryColor;
      pushTheme();
    };
    document.getElementById('th-text-color').oninput = (e) => {
      th.textColor = e.target.value;
      document.getElementById('hex-text-color').textContent = th.textColor;
      pushTheme();
    };
    document.getElementById('th-bg-color').oninput = (e) => {
      th.backgroundColor = e.target.value;
      document.getElementById('hex-bg-color').textContent = th.backgroundColor;
      pushTheme();
    };
    document.getElementById('th-bg-sec').oninput = (e) => {
      th.backgroundSecondary = e.target.value;
      document.getElementById('hex-bg-sec').textContent = th.backgroundSecondary;
      pushTheme();
    };
    document.getElementById('th-card-style').onchange = (e) => { th.cardStyle = e.target.value; pushTheme(true); };
    document.getElementById('th-font-family').onchange = (e) => { th.fontFamily = e.target.value; pushTheme(true); };
    document.getElementById('th-oled-shift').onchange = (e) => { th.oledPixelShift = e.target.checked; pushTheme(true); };
    document.getElementById('th-card-op').oninput = (e) => {
      th.cardOpacity = Number(e.target.value);
      document.getElementById('lbl-card-op').textContent = `${Math.round(th.cardOpacity * 100)}%`;
      pushTheme();
    };
    document.getElementById('th-radius').oninput = (e) => {
      th.cornerRadius = Number(e.target.value);
      document.getElementById('lbl-radius').textContent = `${th.cornerRadius}px`;
      pushTheme();
    };
    document.getElementById('th-text-scale').oninput = (e) => {
      th.textScale = Number(e.target.value);
      document.getElementById('lbl-text-scale').textContent = `${th.textScale.toFixed(2)}×`;
      pushTheme();
    };
    document.getElementById('th-anim-speed').oninput = (e) => {
      th.animationIntensity = Number(e.target.value);
      document.getElementById('lbl-anim-speed').textContent = `${th.animationIntensity.toFixed(1)}×`;
      pushTheme();
    };
    document.getElementById('th-brightness').oninput = (e) => {
      th.brightness = Number(e.target.value);
      document.getElementById('lbl-brightness').textContent = `${Math.round(th.brightness * 100)}%`;
      pushTheme();
    };
    document.getElementById('th-fps-cap').onchange = (e) => { th.animationFpsCap = Number(e.target.value); pushTheme(true); };
  }

  if (selected && (popState.kind === 'widget' || popState.kind === 'field')) {
    selected.options = selected.options || {};
    document.getElementById('w-type-select')?.addEventListener('change', (e) => {
      const nextType = e.target.value;
      if (!nextType || nextType === selected.type) return;
      const oldSpec = WIDGET_CATALOG.find(c => c.type === selected.type);
      const newSpec = WIDGET_CATALOG.find(c => c.type === nextType);
      if (!newSpec) return;

      pushUndo(prof);
      const oldDefaults = DEFAULT_TITLES_BY_TYPE[selected.type] || [];
      const curTitle = (selected.title || '').trim().toLowerCase();
      if (!curTitle || oldDefaults.includes(curTitle) || (oldSpec && curTitle === oldSpec.label.toLowerCase())) {
        selected.title = defaultWidgetTitle(newSpec);
      }
      selected.customSubtext = null;

      const typeOnlyKeys = [
        'clockFormatOverride', 'dateFormat', 'utcOffsetHours', 'showSeconds', 'showAmPm', 'smoothSweep',
        'netUnit', 'metaLeftLabel', 'metaRightLabel', 'totalPrefix', 'freeSuffix', 'maxItems', 'emptyText',
        'storageDisplay', 'showDriveTemp', 'customCity', 'showHumidity', 'showHiLo', 'weatherPill', 'windUnit',
        'showFeelsLike', 'showExtraMetrics', 'showWeatherGlow', 'idleTitle', 'idleSub',
        'uptimePrefix', 'temp1Label', 'temp2Label', 'temp3Label', 'temp4Label', 'barCount', 'barShape', 'barMirror'
      ];
      for (const k of typeOnlyKeys) delete selected.options[k];

      selected.type = nextType;
      if (!newSpec.variants.includes(selected.variant)) {
        selected.variant = newSpec.variants[0];
      }
      if (nextType === 'sensor') {
        selected.customSensorId = selected.options.primarySensorId || selected.customSensorId || rawSensors[0]?.id || null;
        delete selected.options.primarySensorId;
      }

      syncPreview(true);
      renderStudioPopover();
      showToast(`Switched widget to ${newSpec.label}`);
    });
    document.getElementById('w-title')?.addEventListener('input', (e) => { selected.title = e.target.value; syncPreview(); });
    document.getElementById('w-subtext')?.addEventListener('input', (e) => { selected.customSubtext = e.target.value || null; syncPreview(); });
    document.getElementById('w-variant')?.addEventListener('change', (e) => { selected.variant = e.target.value; syncPreview(true); renderStudioPopover(); });
    document.getElementById('w-card-style')?.addEventListener('change', (e) => { selected.cardStyleOverride = e.target.value || null; syncPreview(true); });
    document.getElementById('w-font')?.addEventListener('change', (e) => { selected.fontFamily = e.target.value || null; syncPreview(true); });
    document.getElementById('w-text-scale')?.addEventListener('input', (e) => {
      selected.textScale = Number(e.target.value);
      const el = document.getElementById('w-scale-val');
      if (el) el.textContent = `${selected.textScale.toFixed(2)}×`;
      syncPreview();
    });
    pop.querySelectorAll('[data-scale-opt]').forEach(rng => {
      rng.oninput = () => {
        const key = rng.dataset.scaleOpt;
        const val = Number(rng.value);
        selected.options[key] = String(val);
        const lbl = document.getElementById(`lbl-${key}`);
        if (lbl) lbl.textContent = `${val.toFixed(2)}×`;
        syncPreview();
      };
    });
    document.getElementById('w-scales-reset')?.addEventListener('click', () => {
      selected.textScale = null;
      delete selected.options.scaleHeader;
      delete selected.options.scaleValue;
      delete selected.options.scaleSub;
      delete selected.options.scaleMeta;
      syncPreview(true);
      renderStudioPopover();
    });
    pop.querySelectorAll('[data-w-opt]').forEach(inp => {
      inp.oninput = () => {
        const key = inp.dataset.wOpt;
        if (inp.value) selected.options[key] = inp.value;
        else delete selected.options[key];
        syncPreview();
      };
    });
    pop.querySelectorAll('[data-w-opt-sel]').forEach(sel => {
      sel.onchange = () => {
        const key = sel.dataset.wOptSel;
        if (sel.value !== '') selected.options[key] = sel.value;
        else delete selected.options[key];
        syncPreview(true);
        if (key === 'primarySensorId' || key === 'heatSensorId') renderStudioPopover();
      };
    });
    document.getElementById('w-subbar-toggle')?.addEventListener('change', (e) => {
      selected.options.subBarEnabled = e.target.checked ? 'true' : 'false';
      syncPreview(true);
      renderStudioPopover();
    });
    document.getElementById('w-reset-peaks')?.addEventListener('click', () => {
      state.renderer?.resetPeaks();
      postHost({ type: 'resetPeaks' });
      syncPreview();
      showToast('Session peaks reset');
    });
    pop.querySelectorAll('[data-w-opt-chk]').forEach(chk => {
      chk.onchange = () => {
        const key = chk.dataset.wOptChk;
        const defOn = chk.dataset.def === '1';
        if (defOn) {
          if (chk.checked) delete selected.options[key];
          else selected.options[key] = 'false';
        } else {
          if (chk.checked) selected.options[key] = 'true';
          else delete selected.options[key];
        }
        syncPreview(true);
      };
    });
    pop.querySelectorAll('[data-sensor-picker]').forEach(btn => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const key = btn.dataset.optKey;
        openSensorCascadeMenu(btn, rawSensors, (newId) => {
          pushUndo(prof);
          if (key === 'customSensorId') {
            selected.customSensorId = newId || null;
            delete selected.options.primarySensorId;
          } else {
            if (newId) selected.options[key] = newId;
            else delete selected.options[key];
          }
          syncPreview(true);
          renderStudioPopover();
        });
      };
    });
    document.getElementById('w-show-header')?.addEventListener('change', (e) => { selected.showHeader = e.target.checked; syncPreview(true); });
    document.getElementById('w-show-footer')?.addEventListener('change', (e) => { selected.showFooter = e.target.checked; syncPreview(true); });
    document.getElementById('w-weather-unit')?.addEventListener('change', (e) => {
      state.config.weatherTemperatureUnit = e.target.value;
      scheduleSave(true);
      syncPreview(true);
    });
    document.getElementById('w-weather-city-set')?.addEventListener('click', () => {
      const q = document.getElementById('w-weather-city-input')?.value.trim();
      if (!q || q.toLowerCase() === 'auto') {
        state.config.weatherCity = 'Auto';
        state.config.weatherLat = null;
        state.config.weatherLon = null;
        state.weatherStatus = 'Using Auto IP location';
        scheduleSave(true);
        renderStudioPopover();
        return;
      }
      state.weatherStatus = 'Looking up city...';
      renderStudioPopover();
      postHost({ type: 'searchWeatherCity', query: q });
    });
    document.getElementById('w-weather-city-auto')?.addEventListener('click', () => {
      state.config.weatherCity = 'Auto';
      state.config.weatherLat = null;
      state.config.weatherLon = null;
      state.weatherStatus = 'Using Auto IP location';
      scheduleSave(true);
      renderStudioPopover();
    });
    document.getElementById('w-audio-source')?.addEventListener('change', (e) => { state.config.audioSourceId = e.target.value; scheduleSave(true); });
    document.getElementById('w-audio-gain')?.addEventListener('input', (e) => {
      state.config.audioSensitivity = Number(e.target.value);
      const lbl = document.getElementById('w-audio-gain-lbl');
      if (lbl) lbl.textContent = `${state.config.audioSensitivity.toFixed(1)}×`;
      scheduleSave();
    });
    document.getElementById('w-accent')?.addEventListener('input', (e) => { selected.accentOverride = e.target.value; syncPreview(); });
    document.getElementById('w-accent-reset')?.addEventListener('click', () => { selected.accentOverride = null; syncPreview(true); renderStudioPopover(); });
    document.getElementById('w-text-color')?.addEventListener('input', (e) => { selected.textColorOverride = e.target.value; syncPreview(); });
    document.getElementById('w-text-color-reset')?.addEventListener('click', () => { selected.textColorOverride = null; syncPreview(true); renderStudioPopover(); });
    document.getElementById('w-dyn-color')?.addEventListener('change', (e) => {
      if (e.target.checked) selected.options.dynamicColor = 'true';
      else delete selected.options.dynamicColor;
      syncPreview(true);
      renderStudioPopover();
    });
    document.getElementById('w-react-src')?.addEventListener('change', (e) => {
      selected.options.reactiveSource = e.target.value;
      delete selected.options.heatMin;
      delete selected.options.heatMax;
      syncPreview(true);
      renderStudioPopover();
    });
    document.getElementById('w-heat-min')?.addEventListener('input', (e) => {
      if (e.target.value !== '') selected.options.heatMin = e.target.value;
      else delete selected.options.heatMin;
      syncPreview();
    });
    document.getElementById('w-heat-max')?.addEventListener('input', (e) => {
      if (e.target.value !== '') selected.options.heatMax = e.target.value;
      else delete selected.options.heatMax;
      syncPreview();
    });
    document.getElementById('w-heat-mode')?.addEventListener('change', (e) => {
      selected.options.heatMode = e.target.value;
      syncPreview(true);
    });
    document.getElementById('w-heat-warm')?.addEventListener('input', (e) => {
      selected.options.heatWarmColor = e.target.value;
      syncPreview();
    });
    document.getElementById('w-heat-hot')?.addEventListener('input', (e) => {
      selected.options.heatHotColor = e.target.value;
      syncPreview();
    });
    document.getElementById('w-heat-glow')?.addEventListener('change', (e) => {
      if (e.target.checked) delete selected.options.heatGlow;
      else selected.options.heatGlow = 'false';
      syncPreview(true);
    });
    document.getElementById('w-pulse-dot')?.addEventListener('change', (e) => {
      if (e.target.checked) selected.options.pulseDot = 'true';
      else delete selected.options.pulseDot;
      syncPreview(true);
    });
    document.getElementById('btn-copy-style')?.addEventListener('click', () => {
      state.copiedStyle = {
        cardStyleOverride: selected.cardStyleOverride || null,
        fontFamily: selected.fontFamily || null,
        accentOverride: selected.accentOverride || null,
        textColorOverride: selected.textColorOverride || null,
        textScale: selected.textScale ?? null,
        scaleHeader: selected.options.scaleHeader,
        scaleValue: selected.options.scaleValue,
        scaleSub: selected.options.scaleSub,
        scaleMeta: selected.options.scaleMeta,
        dynamicColor: selected.options.dynamicColor,
        reactiveSource: selected.options.reactiveSource,
        heatMin: selected.options.heatMin,
        heatMax: selected.options.heatMax,
        heatMode: selected.options.heatMode,
        heatWarmColor: selected.options.heatWarmColor,
        heatHotColor: selected.options.heatHotColor,
        heatGlow: selected.options.heatGlow,
        pulseDot: selected.options.pulseDot,
        heatSensorId: selected.options.heatSensorId
      };
      showToast('Copied widget style');
      renderStudioPopover();
    });
    document.getElementById('btn-paste-style')?.addEventListener('click', () => {
      if (!state.copiedStyle) return;
      pushUndo(prof);
      const s = state.copiedStyle;
      selected.cardStyleOverride = s.cardStyleOverride;
      selected.fontFamily = s.fontFamily;
      selected.accentOverride = s.accentOverride;
      selected.textColorOverride = s.textColorOverride;
      selected.textScale = s.textScale;
      for (const k of ['scaleHeader', 'scaleValue', 'scaleSub', 'scaleMeta', 'dynamicColor', 'reactiveSource', 'heatSensorId', 'heatMin', 'heatMax', 'heatMode', 'heatWarmColor', 'heatHotColor', 'heatGlow', 'pulseDot']) {
        if (s[k] !== undefined) selected.options[k] = s[k];
        else delete selected.options[k];
      }
      syncPreview(true);
      showToast('Pasted style onto widget');
      renderStudioPopover();
    });
    document.getElementById('btn-dup-widget')?.addEventListener('click', () => {
      closeStudioPopover();
      duplicateWidget(prof, selected);
    });
    document.getElementById('btn-delete-widget')?.addEventListener('click', () => {
      pushUndo(prof);
      prof.widgets = prof.widgets.filter(w => w.id !== selected.id);
      state.selectedWidgetId = null;
      closeStudioPopover();
      syncPreview(true);
      showToast('Widget removed (Ctrl+Z to undo)');
      renderEditorTab();
    });
  }
}

function bindAddWidgetButtons(container, prof, rawSensors, syncPreview, popState) {
  container.querySelectorAll('[data-add-type]').forEach(btn => {
    btn.onclick = () => {
      const spec = WIDGET_CATALOG.find(c => c.type === btn.dataset.addType);
      if (!spec) return;
      pushUndo(prof);
      const colSpan = Math.min(prof.columns, spec.defaultSpan[0]);
      const rowSpan = Math.min(prof.rows, spec.defaultSpan[1]);
      const slot = (popState?.col && popState?.row)
        ? {
            col: Math.max(1, Math.min(prof.columns - colSpan + 1, popState.col)),
            row: Math.max(1, Math.min(prof.rows - rowSpan + 1, popState.row))
          }
        : findOpenSlot(prof, colSpan, rowSpan);
      const nw = {
        id: `w_${Date.now().toString(36)}`,
        type: spec.type,
        title: defaultWidgetTitle(spec),
        col: slot.col,
        row: slot.row,
        colSpan,
        rowSpan,
        variant: spec.variants[0],
        customSensorId: spec.type === 'sensor' ? (rawSensors[0]?.id || null) : null
      };
      prof.widgets.push(nw);
      state.selectedWidgetId = nw.id;
      closeStudioPopover();
      syncPreview(true);
      showToast(`Added ${spec.label}`);
      renderEditorTab();
    };
  });
}

function duplicateWidget(prof, src) {
  pushUndo(prof);
  const slot = findOpenSlot(prof, src.colSpan, src.rowSpan);
  const copy = structuredClone(src);
  copy.id = `w_${Date.now().toString(36)}`;
  copy.col = slot.col;
  copy.row = slot.row;
  prof.widgets.push(copy);
  state.selectedWidgetId = copy.id;
  scheduleSave(true);
  showToast('Duplicated widget');
  renderEditorTab();
}

function findOpenSlot(prof, wSpan, hSpan) {
  const occ = new Set();
  for (const w of prof.widgets) {
    for (let c = w.col; c < w.col + w.colSpan; c++) {
      for (let r = w.row; r < w.row + w.rowSpan; r++) {
        occ.add(`${c},${r}`);
      }
    }
  }
  for (let r = 1; r <= Math.max(1, prof.rows - hSpan + 1); r++) {
    for (let c = 1; c <= Math.max(1, prof.columns - wSpan + 1); c++) {
      let fits = true;
      for (let cc = c; cc < c + wSpan && fits; cc++) {
        for (let rr = r; rr < r + hSpan && fits; rr++) {
          if (occ.has(`${cc},${rr}`)) fits = false;
        }
      }
      if (fits) return { col: c, row: r };
    }
  }
  return { col: 1, row: 1 };
}

/* ==================== TAB 5: ALERTS & AUDIO ==================== */
function renderAudioSourceOptions(selectedId) {
  const cur = selectedId || 'auto-output';
  const outputs = state.audioDevices.filter(d => d.flow === 'Output');
  const inputs = state.audioDevices.filter(d => d.flow === 'Input');
  return `
    <option value="auto-output" ${cur === 'auto-output' ? 'selected' : ''}>Default System Output (Loopback)</option>
    <option value="auto-input" ${cur === 'auto-input' ? 'selected' : ''}>Default Microphone / Input</option>
    ${outputs.length ? `<optgroup label="Output Devices">${outputs.map(d => `<option value="${escapeHtml(d.id)}" ${cur === d.id ? 'selected' : ''}>[Out] ${escapeHtml(d.name)}${d.isDefault ? ' (Default)' : ''}</option>`).join('')}</optgroup>` : ''}
    ${inputs.length ? `<optgroup label="Input Devices">${inputs.map(d => `<option value="${escapeHtml(d.id)}" ${cur === d.id ? 'selected' : ''}>[In] ${escapeHtml(d.name)}${d.isDefault ? ' (Default)' : ''}</option>`).join('')}</optgroup>` : ''}
  `;
}

function renderAlertsTab() {
  const cfg = state.config;
  const notif = state.snapshot?.notifications;

  mainEl.innerHTML = `
    <div class="section-head">
      <div>
        <h1>Alerts &amp; Audio</h1>
        <p>Configure Windows &amp; Discord notification popups, badge tracking, and live WASAPI audio capture.</p>
      </div>
    </div>

    <div class="grid-2" style="align-items:start">
      <div class="panel" style="display:flex;flex-direction:column;gap:12px">
        <div class="panel-head" style="margin-bottom:0">
          <div>
            <span class="panel-title">Windows &amp; Discord Notifications</span>
            <div class="panel-sub" style="margin-top:2px">
              Listener: <strong>${escapeHtml(notif?.accessStatus || 'Checking...')}</strong> · Active Badges: <strong>${notif?.totalCount ?? 0}</strong>
            </div>
          </div>
          <div style="display:flex;gap:6px">
            ${notif?.accessStatus === 'Denied' ? `<button class="btn btn-sm" id="btn-open-notif-win">Grant Access</button>` : ''}
            <button class="btn btn-primary btn-sm" id="btn-test-notif">Test Popup</button>
          </div>
        </div>

        <div>
          <div class="toggle-row">
            <div class="toggle-info">
              <strong>Listen for Windows Notifications</strong>
              <span>Feeds the Notifications badge widget and Discord unread ping tracker</span>
            </div>
            <label class="switch">
              <input type="checkbox" id="set-notif-enabled" ${cfg.notificationsEnabled !== false ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </div>

          <div class="toggle-row">
            <div class="toggle-info">
              <strong>Show Case Screen Popups</strong>
              <span>Displays a temporary overlay card on your secondary panel</span>
            </div>
            <label class="switch">
              <input type="checkbox" id="set-notif-popup" ${cfg.notificationPopupEnabled !== false ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field">
            <label>Popup Style</label>
            <select id="set-notif-style">
              <option value="ios" ${(cfg.notificationPopupStyle || 'ios') === 'ios' ? 'selected' : ''}>iOS Dynamic Bubble</option>
              <option value="android" ${cfg.notificationPopupStyle === 'android' ? 'selected' : ''}>Android Material Card</option>
              <option value="fullscreen" ${cfg.notificationPopupStyle === 'fullscreen' ? 'selected' : ''}>Full-Screen Spotlight</option>
              <option value="minimal" ${cfg.notificationPopupStyle === 'minimal' ? 'selected' : ''}>Minimal Ticker</option>
            </select>
          </div>
          <div class="field">
            <label>Position</label>
            <select id="set-notif-pos">
              <option value="top" ${(cfg.notificationPopupPosition || 'top') === 'top' ? 'selected' : ''}>Top</option>
              <option value="bottom" ${cfg.notificationPopupPosition === 'bottom' ? 'selected' : ''}>Bottom</option>
            </select>
          </div>
        </div>

        <div class="field">
          <label>Popup Duration (<span id="lbl-notif-dur">${cfg.notificationPopupDurationSec ?? 6}s</span>)</label>
          <input type="range" id="set-notif-dur" min="2" max="20" step="1" value="${cfg.notificationPopupDurationSec ?? 6}">
        </div>

        <div class="infobar">
          ${ICONS.info}
          <div><strong>Discord Tip:</strong> Enable <em>Desktop Notifications</em> in Discord Settings. Even when Windows Focus Assist suppresses banners on your primary gaming display, SideScreen still captures them.</div>
        </div>
      </div>

      <div class="panel" style="display:flex;flex-direction:column;gap:12px">
        <div class="panel-head" style="margin-bottom:0">
          <div>
            <span class="panel-title">Audio Spectrum Engine</span>
            <div class="panel-sub" style="margin-top:2px">Live 30 FPS WASAPI capture for the Audio Spectrum widget</div>
          </div>
          <button class="btn btn-sm" id="btn-refresh-audio" title="Rescan audio devices">${ICONS.refresh} Scan</button>
        </div>

        <div class="field">
          <label>Audio Source (Outputs &amp; Inputs)</label>
          <select id="set-audio-source">
            ${renderAudioSourceOptions(cfg.audioSourceId)}
          </select>
        </div>

        <div class="field">
          <label>Spectrum Sensitivity (<span id="lbl-audio-sens">${(cfg.audioSensitivity ?? 1.2).toFixed(1)}×</span>)</label>
          <input type="range" id="set-audio-sens" min="0.4" max="3.0" step="0.1" value="${cfg.audioSensitivity ?? 1.2}">
        </div>

        <div style="border-top:1px solid rgba(255,255,255,0.06);padding-top:8px">
          <div class="kv-row"><span class="kv-label">Active Device</span><strong>${escapeHtml(state.snapshot?.audio?.deviceName || 'Standby (add Audio Spectrum widget)')}</strong></div>
          <div class="kv-row"><span class="kv-label">Capture Flow</span><strong>${escapeHtml(state.snapshot?.audio?.flow || 'Output')}</strong></div>
        </div>
      </div>
    </div>
  `;

  document.getElementById('set-notif-enabled').onchange = (e) => { cfg.notificationsEnabled = e.target.checked; scheduleSave(true); };
  document.getElementById('set-notif-popup').onchange = (e) => { cfg.notificationPopupEnabled = e.target.checked; scheduleSave(true); };
  document.getElementById('set-notif-style').onchange = (e) => { cfg.notificationPopupStyle = e.target.value; scheduleSave(true); };
  document.getElementById('set-notif-pos').onchange = (e) => { cfg.notificationPopupPosition = e.target.value; scheduleSave(true); };
  document.getElementById('set-notif-dur').oninput = (e) => {
    cfg.notificationPopupDurationSec = Number(e.target.value);
    document.getElementById('lbl-notif-dur').textContent = `${cfg.notificationPopupDurationSec}s`;
    scheduleSave();
  };
  document.getElementById('btn-test-notif').onclick = () => postHost({ type: 'testNotificationPopup' });
  document.getElementById('btn-open-notif-win')?.addEventListener('click', () => postHost({ type: 'openNotificationSettings' }));

  document.getElementById('set-audio-source').onchange = (e) => { cfg.audioSourceId = e.target.value; scheduleSave(true); };
  document.getElementById('btn-refresh-audio').onclick = () => postHost({ type: 'refreshAudioDevices' });
  document.getElementById('set-audio-sens').oninput = (e) => {
    cfg.audioSensitivity = Number(e.target.value);
    document.getElementById('lbl-audio-sens').textContent = `${cfg.audioSensitivity.toFixed(1)}×`;
    scheduleSave();
  };
}

/* ==================== TAB 6: SETTINGS & UPDATES ==================== */
function renderSettingsTab() {
  const cfg = state.config;
  const sensors = (state.snapshot?.rawSensors || []).filter(s => {
    if (!state.sensorFilter) return true;
    const q = state.sensorFilter.toLowerCase();
    return `${s.hardware} ${s.category} ${s.name}`.toLowerCase().includes(q);
  });

  const upd = state.updateResult;
  const weatherUnit = cfg.weatherTemperatureUnit || cfg.temperatureUnit || 'C';

  mainEl.innerHTML = `
    <div class="section-head">
      <div>
        <h1>Settings &amp; Updates</h1>
        <p>Configure telemetry units, Windows startup integration, app updates, and inspect detected hardware sensors.</p>
      </div>
    </div>

    ${!state.isElevated ? `
      <div class="banner-warn">
        <div>
          <strong>Running in Standard Mode</strong>
          <div style="font-size:12px;opacity:0.9">GPU, RAM, Disk, Network &amp; Media work automatically. Restart as Administrator for full CPU package temps &amp; motherboard fan RPMs.</div>
        </div>
        <button class="btn btn-sm btn-primary" id="btn-elevate-admin">Restart as Admin</button>
      </div>
    ` : ''}

    <div class="grid-2" style="margin-bottom:12px">
      <div class="panel" style="display:flex;flex-direction:column;gap:12px">
        <span class="panel-title">Units, Polling &amp; Weather</span>
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px">
          <div class="field">
            <label>Sensor Temp</label>
            <div class="seg-group">
              <button class="seg-btn ${cfg.temperatureUnit === 'C' ? 'active' : ''}" data-seg-temp="C">°C</button>
              <button class="seg-btn ${cfg.temperatureUnit === 'F' ? 'active' : ''}" data-seg-temp="F">°F</button>
            </div>
          </div>
          <div class="field">
            <label>Weather Temp</label>
            <div class="seg-group">
              <button class="seg-btn ${weatherUnit === 'C' ? 'active' : ''}" data-seg-wtemp="C">°C</button>
              <button class="seg-btn ${weatherUnit === 'F' ? 'active' : ''}" data-seg-wtemp="F">°F</button>
            </div>
          </div>
          <div class="field">
            <label>Clock</label>
            <div class="seg-group">
              <button class="seg-btn ${cfg.clockFormat === '24h' ? 'active' : ''}" data-seg-clk="24h">24h</button>
              <button class="seg-btn ${cfg.clockFormat === '12h' ? 'active' : ''}" data-seg-clk="12h">12h</button>
            </div>
          </div>
        </div>
        <div class="field">
          <label>Sensor Polling Interval</label>
          <select id="set-poll-ms">
            <option value="100" ${cfg.pollingIntervalMs === 100 ? 'selected' : ''}>100 ms (10 Hz Near-Realtime)</option>
            <option value="250" ${cfg.pollingIntervalMs === 250 ? 'selected' : ''}>250 ms (Fast Default)</option>
            <option value="500" ${cfg.pollingIntervalMs === 500 ? 'selected' : ''}>500 ms (Smooth)</option>
            <option value="1000" ${cfg.pollingIntervalMs === 1000 ? 'selected' : ''}>1000 ms (Balanced)</option>
            <option value="2000" ${cfg.pollingIntervalMs === 2000 ? 'selected' : ''}>2000 ms (Minimal CPU Overhead)</option>
          </select>
        </div>
        <div class="field">
          <label>Weather Location ("Auto" for IP geolocation)</label>
          <div style="display:flex;gap:8px">
            <input type="text" id="set-weather-city" value="${escapeHtml(cfg.weatherCity || 'Auto')}" placeholder="City name or Auto">
            <button class="btn btn-sm" id="btn-weather-search">Apply</button>
          </div>
          ${state.weatherStatus ? `<span style="font-size:11px;color:var(--st-muted)">${escapeHtml(state.weatherStatus)}</span>` : ''}
        </div>
      </div>

      <div class="panel">
        <span class="panel-title" style="display:block;margin-bottom:4px">Gaming &amp; Windows Integration</span>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Auto Game Mode</strong>
            <span>Pauses backdrop animations &amp; 30fps audio spectrum while fullscreen games run</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="set-game-mode" ${cfg.pauseWhenFullscreenGame ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Always Start as Administrator</strong>
            <span>Auto-elevates on launch and uses Task Scheduler for boot startup</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="set-always-admin" ${cfg.alwaysRunAsAdmin ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Start with Windows</strong>
            <span>Launch SideScreen automatically when signing in</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="set-start-win" ${cfg.startWithWindows ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Start Minimized to Tray</strong>
            <span>Keep Studio hidden at boot while running the display</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="set-start-min" ${cfg.startMinimizedToTray ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row">
          <div class="toggle-info">
            <strong>Minimize to System Tray on Close</strong>
            <span>Keep the case display running when closing this window</span>
          </div>
          <label class="switch">
            <input type="checkbox" id="set-min-tray" ${cfg.minimizeToTrayOnClose ? 'checked' : ''}>
            <span class="slider"></span>
          </label>
        </div>
        <div class="toggle-row" style="padding-bottom:0">
          <div class="toggle-info">
            <strong>Reset All Settings</strong>
            <span>Restore default presets, layouts, theme, and app preferences</span>
          </div>
          <button class="btn btn-sm btn-danger" id="btn-reset-all-settings">Reset Defaults</button>
        </div>
      </div>
    </div>

    <div class="panel" style="margin-bottom:12px;display:flex;flex-direction:column;gap:10px">
      <div class="panel-head" style="margin-bottom:0">
        <div>
          <span class="panel-title">Application Updates (v${escapeHtml(state.appVersion)})</span>
          <div class="panel-sub">Check a local release folder (with version.json) or a GitHub repo (e.g. owner/SideScreen).</div>
        </div>
        <button class="btn btn-sm btn-primary" id="btn-check-updates">${state.checkingUpdates ? 'Checking...' : 'Check for Updates'}</button>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <input type="text" id="set-update-source" value="${escapeHtml(cfg.updateSource || 'skylect-dev/SideScreen')}" placeholder="skylect-dev/SideScreen or local dist path">
      </div>
      ${upd ? `
        <div style="padding:9px 12px;border-radius:6px;background:rgba(255,255,255,0.03);border:1px solid ${upd.updateAvailable ? 'rgba(108,203,95,0.4)' : 'var(--st-border)'};display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div style="font-size:12px">
            <strong>${escapeHtml(upd.message)}</strong>
            ${upd.releaseNotes ? `<div style="color:var(--st-muted);margin-top:2px">${escapeHtml(upd.releaseNotes.slice(0, 180))}</div>` : ''}
          </div>
          ${upd.updateAvailable && upd.downloadUrl ? `<button class="btn btn-sm btn-primary" id="btn-open-update">Open Update</button>` : ''}
        </div>` : ''}
    </div>

    <div class="panel">
      <div class="panel-head">
        <span class="panel-title">Detected Hardware Sensors (${state.snapshot?.rawSensors?.length ?? 0})</span>
        <input type="text" id="sensor-filter-input" placeholder="Filter sensors (e.g. Temp, Fan, Ryzen, RTX)..." value="${escapeHtml(state.sensorFilter)}" style="max-width:280px">
      </div>
      <div style="max-height:240px;overflow-y:auto">
        <table class="sensor-table">
          <thead><tr><th>Hardware</th><th>Category</th><th>Sensor</th><th style="text-align:right">Value</th></tr></thead>
          <tbody id="sensor-tbody">
            ${sensors.slice(0, 80).map(s => `
              <tr>
                <td>${escapeHtml(s.hardware)}</td>
                <td style="color:var(--st-muted)">${escapeHtml(s.category)}</td>
                <td>${escapeHtml(s.name)}</td>
                <td style="text-align:right;font-variant-numeric:tabular-nums;font-weight:600">${s.value} ${escapeHtml(s.unit)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;

  document.getElementById('btn-elevate-admin')?.addEventListener('click', () => postHost({ type: 'restartAsAdmin' }));
  mainEl.querySelectorAll('[data-seg-temp]').forEach(b => {
    b.onclick = () => { cfg.temperatureUnit = b.dataset.segTemp; scheduleSave(true); renderSettingsTab(); };
  });
  mainEl.querySelectorAll('[data-seg-wtemp]').forEach(b => {
    b.onclick = () => { cfg.weatherTemperatureUnit = b.dataset.segWtemp; scheduleSave(true); renderSettingsTab(); };
  });
  mainEl.querySelectorAll('[data-seg-clk]').forEach(b => {
    b.onclick = () => { cfg.clockFormat = b.dataset.segClk; scheduleSave(true); renderSettingsTab(); };
  });

  document.getElementById('set-poll-ms').onchange = (e) => { cfg.pollingIntervalMs = Number(e.target.value); scheduleSave(true); };
  document.getElementById('set-game-mode').onchange = (e) => { cfg.pauseWhenFullscreenGame = e.target.checked; scheduleSave(true); };
  document.getElementById('set-always-admin').onchange = (e) => {
    cfg.alwaysRunAsAdmin = e.target.checked;
    if (cfg.alwaysRunAsAdmin) cfg.suppressAdminPrompt = true;
    scheduleSave(true);
  };
  document.getElementById('set-start-win').onchange = (e) => { cfg.startWithWindows = e.target.checked; scheduleSave(true); };
  document.getElementById('set-start-min').onchange = (e) => { cfg.startMinimizedToTray = e.target.checked; scheduleSave(true); };
  document.getElementById('set-min-tray').onchange = (e) => { cfg.minimizeToTrayOnClose = e.target.checked; scheduleSave(true); };
  document.getElementById('btn-reset-all-settings')?.addEventListener('click', () => {
    if (!confirm('Reset all SideScreen settings, presets, and custom layouts back to defaults?')) return;
    postHost({ type: 'resetConfig' });
    showToast('Settings reset to defaults');
  });

  document.getElementById('set-update-source').onchange = (e) => { cfg.updateSource = e.target.value.trim(); scheduleSave(true); };
  document.getElementById('btn-check-updates').onclick = () => {
    cfg.updateSource = document.getElementById('set-update-source').value.trim();
    scheduleSave(true);
    state.checkingUpdates = true;
    renderSettingsTab();
    postHost({ type: 'checkUpdates', source: cfg.updateSource });
  };
  document.getElementById('btn-open-update')?.addEventListener('click', () => {
    if (state.updateResult?.downloadUrl) postHost({ type: 'openExternal', target: state.updateResult.downloadUrl });
  });

  document.getElementById('btn-weather-search').onclick = () => {
    const q = document.getElementById('set-weather-city').value.trim();
    if (!q || q.toLowerCase() === 'auto') {
      cfg.weatherCity = 'Auto';
      cfg.weatherLat = null;
      cfg.weatherLon = null;
      state.weatherStatus = 'Using automatic IP geolocation';
      scheduleSave(true);
      renderSettingsTab();
      return;
    }
    state.weatherStatus = 'Searching...';
    postHost({ type: 'searchWeatherCity', query: q });
  };

  document.getElementById('sensor-filter-input').oninput = (e) => {
    state.sensorFilter = e.target.value;
    updateSensorTableRows();
  };
}

function updateSensorTableRows() {
  const tbody = document.getElementById('sensor-tbody');
  if (!tbody) return;
  const sensors = (state.snapshot?.rawSensors || []).filter(s => {
    if (!state.sensorFilter) return true;
    const q = state.sensorFilter.toLowerCase();
    return `${s.hardware} ${s.category} ${s.name}`.toLowerCase().includes(q);
  });
  tbody.innerHTML = sensors.slice(0, 80).map(s => `
    <tr>
      <td>${escapeHtml(s.hardware)}</td>
      <td style="color:var(--st-muted)">${escapeHtml(s.category)}</td>
      <td>${escapeHtml(s.name)}</td>
      <td style="text-align:right;font-variant-numeric:tabular-nums;font-weight:600">${s.value} ${escapeHtml(s.unit)}</td>
    </tr>`).join('');
}

/* ==================== KEYBOARD SHORTCUTS IN EDITOR ==================== */
window.addEventListener('keydown', (e) => {
  if (state.activeTab !== 'editor') return;
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;

  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    if (popUndo()) e.preventDefault();
    return;
  }

  if (!state.selectedWidgetId) return;
  const prof = getActiveProfile();
  const w = prof?.widgets.find(x => x.id === state.selectedWidgetId);
  if (!prof || !w) return;

  if (e.key === 'Delete' || e.key === 'Backspace') {
    pushUndo(prof);
    prof.widgets = prof.widgets.filter(x => x.id !== w.id);
    state.selectedWidgetId = null;
    scheduleSave(true);
    showToast('Widget removed (Ctrl+Z to undo)');
    renderEditorTab();
    e.preventDefault();
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
    duplicateWidget(prof, w);
    e.preventDefault();
  } else if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    pushUndo(prof);
    if (e.key === 'ArrowLeft') w.col = Math.max(1, w.col - 1);
    if (e.key === 'ArrowRight') w.col = Math.min(prof.columns - w.colSpan + 1, w.col + 1);
    if (e.key === 'ArrowUp') w.row = Math.max(1, w.row - 1);
    if (e.key === 'ArrowDown') w.row = Math.min(prof.rows - w.rowSpan + 1, w.row + 1);
    scheduleSave(true);
    state.renderer?.setState({ config: state.config, profile: prof, selectedWidgetId: w.id });
    renderInspector();
    e.preventDefault();
  }
});

/* ==================== WIRING & HOST MESSAGES ==================== */
document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.onclick = () => {
    state.activeTab = btn.dataset.tab;
    renderActiveTab();
  };
});

document.getElementById('btn-prev-page').onclick = () => postHost({ type: 'stepPage', delta: -1 });
document.getElementById('btn-next-page').onclick = () => postHost({ type: 'stepPage', delta: 1 });
document.getElementById('btn-title-clickthrough').onclick = () => {
  if (!state.config) return;
  state.config.displayClickThrough = !state.config.displayClickThrough;
  scheduleSave(true);
  showToast(state.config.displayClickThrough ? 'Click-Through Mode enabled' : 'Touch & Drag Swipe enabled');
  if (state.activeTab === 'monitors') renderMonitorsTab();
};
document.getElementById('btn-identify').onclick = () => postHost({ type: 'identifyMonitors' });
document.getElementById('btn-toggle-display').onclick = () => postHost({ type: 'toggleDisplay' });
document.getElementById('win-min').onclick = () => postHost({ type: 'windowAction', action: 'minimize' });
document.getElementById('win-max').onclick = () => postHost({ type: 'windowAction', action: 'maximize' });
document.getElementById('win-close').onclick = () => postHost({ type: 'windowAction', action: 'close' });
document.getElementById('titlebar-drag').addEventListener('pointerdown', (e) => {
  if (e.button === 0 && !e.target.closest('button')) {
    postHost({ type: 'windowDrag' });
  }
});

document.getElementById('btn-open-onboarding')?.addEventListener('click', () => openOnboardingModal(1));

window.addEventListener('resize', () => {
  if (state.activeTab === 'monitors') drawMonitorMap();
  if (state.activeTab === 'editor') {
    sizePreviewBezel();
    const pop = document.getElementById('studio-popover');
    if (pop && state.studioPopover) positionStudioPopover(pop, state.studioPopover);
  }
  sizeOnboardingPreviewBezel();
});

function closeOnboardingModal(markDone = true) {
  if (state.onboardingRenderer) {
    state.onboardingRenderer.destroy();
    state.onboardingRenderer = null;
  }
  document.getElementById('onboarding-modal')?.remove();
  if (markDone && state.config && !state.config.hasCompletedOnboarding) {
    state.config.hasCompletedOnboarding = true;
    scheduleSave(true);
  }
}

function sizeOnboardingPreviewBezel() {
  sizeScaledPreview(
    document.getElementById('wiz-preview-box'),
    document.getElementById('wiz-preview-bezel'),
    document.getElementById('wiz-preview-mount'),
    document.getElementById('wiz-scale-root'),
    10,
    18
  );
}

function openOnboardingModal(startStep = 1) {
  closeSensorCascadeMenu();
  if (!state.config) return;
  closeOnboardingModal(false);
  state.onboardingStep = startStep;

  const modal = document.createElement('div');
  modal.id = 'onboarding-modal';
  modal.className = 'modal-backdrop';
  document.body.appendChild(modal);

  const stepsMeta = [
    { n: 1, label: 'Display & Sensors' },
    { n: 2, label: 'Pick Preset' },
    { n: 3, label: 'Text Size & Units' },
    { n: 4, label: 'Touch & Alerts' },
    { n: 5, label: 'Studio Tour' }
  ];

  const renderWizard = () => {
    const cfg = state.config;
    const prof = getActiveProfile();
    const mon = getSelectedMonitor();
    const step = state.onboardingStep;
    const th = prof?.theme || {};
    const curScale = Number(th.textScale ?? 1.0);
    const monHint = mon?.orientation === 'Ultrawide'
      ? 'ultrawide'
      : (mon?.orientation === 'Landscape' ? 'landscape' : 'portrait');

    const sortedPresets = [...cfg.profiles].sort((a, b) => {
      const aMatch = a.orientationHint === monHint ? 0 : 1;
      const bMatch = b.orientationHint === monHint ? 0 : 1;
      return aMatch - bMatch;
    });

    let bodyMain = '';
    if (step === 1) {
      bodyMain = `
        <div>
          <h2 style="font-size:17px;font-weight:700;color:#fff;margin-bottom:3px">Welcome to SideScreen</h2>
          <p style="font-size:12.5px;color:var(--st-muted)">Choose which monitor is your PC case display, verify orientation, and check hardware sensor permissions.</p>
        </div>
        <div class="monitor-map-stage" id="wiz-monitor-map" style="height:175px;margin-bottom:0"></div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
          <div style="font-size:12px">
            Selected: <strong style="color:var(--st-accent)">${mon ? `Display ${mon.index} (${mon.width}×${mon.height} · ${mon.orientation})` : 'None'}</strong>
          </div>
          <div style="display:flex;gap:6px">
            <button type="button" class="btn btn-sm" id="wiz-refresh-mons">${ICONS.refresh} Refresh</button>
            <button type="button" class="btn btn-sm" id="wiz-identify">Identify Screens</button>
          </div>
        </div>
        <div class="infobar" style="margin-top:auto">
          ${state.isElevated ? ICONS.info : ICONS.shield}
          <div style="flex:1">
            ${state.isElevated
              ? `<strong>Full Hardware Sensors Active (${state.snapshot?.rawSensors?.length ?? 0} sensors):</strong> CPU temps, fan RPMs, voltages &amp; clocks are unlocked.`
              : `<strong>Running in Standard Mode (${state.snapshot?.rawSensors?.length ?? 0} sensors):</strong> Restarting as Administrator unlocks motherboard fans &amp; CPU package sensors.`}
          </div>
          ${!state.isElevated ? `<button type="button" class="btn btn-sm btn-primary" id="wiz-elevate">Restart as Admin</button>` : ''}
        </div>
      `;
    } else if (step === 2) {
      bodyMain = `
        <div>
          <h2 style="font-size:17px;font-weight:700;color:#fff;margin-bottom:3px">Choose a Starting Layout</h2>
          <p style="font-size:12.5px;color:var(--st-muted)">Presets matched to your <strong>${escapeHtml(mon?.orientation || 'Monitor')}</strong> display are listed first. Click any preset to preview it live.</p>
        </div>
        <div class="wizard-preset-grid">
          <button type="button" class="wizard-preset-card" id="wiz-build-custom" style="border-style:dashed;border-color:rgba(255,255,255,0.25);justify-content:center;align-items:center;text-align:center;min-height:112px">
            <div class="deck-add-ico">${ICONS.plus}</div>
            <strong style="font-size:12.5px;color:#fff">Build Custom Layout</strong>
            <span style="font-size:11px;color:var(--st-muted)">Start from a clean canvas and add your own widgets</span>
          </button>
          ${sortedPresets.map(p => {
            const active = p.id === cfg.activeProfileId;
            const match = p.orientationHint === monHint;
            return `
              <button type="button" class="wizard-preset-card ${active ? 'active' : ''}" data-wiz-preset="${escapeHtml(p.id)}">
                ${renderPresetThumb(p)}
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                  <strong style="font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.name)}</strong>
                  ${match ? `<span class="status-pill live" style="font-size:10px;padding:1px 6px">Best Fit</span>` : `<span class="version-chip">${p.columns}×${p.rows}</span>`}
                </div>
                <span style="font-size:11px;color:var(--st-muted);line-height:1.35">${escapeHtml(p.description || `${p.widgets.length} widgets`)}</span>
              </button>`;
          }).join('')}
        </div>
      `;
    } else if (step === 3) {
      const wUnit = cfg.weatherTemperatureUnit || cfg.temperatureUnit || 'C';
      bodyMain = `
        <div>
          <h2 style="font-size:17px;font-weight:700;color:#fff;margin-bottom:3px">Calibrate Readability &amp; Units</h2>
          <p style="font-size:12.5px;color:var(--st-muted)">Glance at your case screen and adjust text scale until every stat, label, and forecast is effortless to read.</p>
        </div>
        <div class="distance-grid">
          <button type="button" class="distance-chip ${Math.abs(curScale - 1.0) < 0.08 ? 'active' : ''}" data-wiz-scale="1.0">
            <strong>Desk Close · 1.00×</strong>
            <span>Crisp density near keyboard</span>
          </button>
          <button type="button" class="distance-chip ${Math.abs(curScale - 1.2) < 0.08 ? 'active' : ''}" data-wiz-scale="1.2">
            <strong>Case Glass · 1.20×</strong>
            <span>Recommended for PC cases</span>
          </button>
          <button type="button" class="distance-chip ${curScale >= 1.38 ? 'active' : ''}" data-wiz-scale="1.45">
            <strong>Across Desk · 1.45×</strong>
            <span>Bold legibility from afar</span>
          </button>
        </div>
        <div class="field">
          <label style="display:flex;justify-content:space-between"><span>Fine Global Text Scale</span><code id="wiz-scale-lbl" style="color:var(--st-text)">${curScale.toFixed(2)}×</code></label>
          <input type="range" id="wiz-scale-slider" min="0.75" max="2.0" step="0.05" value="${curScale}">
        </div>
        <div class="grid-3">
          <div class="field">
            <label>Hardware Temps</label>
            <div class="seg-ctrl" style="width:100%">
              <button type="button" class="${cfg.temperatureUnit === 'C' ? 'active' : ''}" data-wiz-temp="C">°C</button>
              <button type="button" class="${cfg.temperatureUnit === 'F' ? 'active' : ''}" data-wiz-temp="F">°F</button>
            </div>
          </div>
          <div class="field">
            <label>Weather Temps</label>
            <div class="seg-ctrl" style="width:100%">
              <button type="button" class="${wUnit === 'C' ? 'active' : ''}" data-wiz-wtemp="C">°C</button>
              <button type="button" class="${wUnit === 'F' ? 'active' : ''}" data-wiz-wtemp="F">°F</button>
            </div>
          </div>
          <div class="field">
            <label>Clock Format</label>
            <div class="seg-ctrl" style="width:100%">
              <button type="button" class="${cfg.clockFormat === '12h' ? 'active' : ''}" data-wiz-clk="12h">12h</button>
              <button type="button" class="${cfg.clockFormat === '24h' ? 'active' : ''}" data-wiz-clk="24h">24h</button>
            </div>
          </div>
        </div>
        <div class="field">
          <label>Weather City (<span style="color:var(--st-text)">${escapeHtml(cfg.weatherCity || 'Auto')}</span>)</label>
          <div style="display:flex;gap:6px">
            <input type="text" id="wiz-weather-city" value="${escapeHtml(cfg.weatherCity === 'Auto' ? '' : (cfg.weatherCity || ''))}" placeholder="Auto IP detection or type city...">
            <button type="button" class="btn btn-sm" id="wiz-weather-set">Set City</button>
          </div>
          ${state.weatherStatus ? `<span style="font-size:11px;color:var(--st-accent)">${escapeHtml(state.weatherStatus)}</span>` : ''}
        </div>
        <div class="infobar" style="margin-top:auto">
          ${ICONS.info}
          <div><strong>Want finer control later?</strong> After setup, clicking any individual widget in <strong>Layout Studio</strong> lets you override its font, per-field text sizes, sensors, and colors.</div>
        </div>
      `;
    } else if (step === 4) {
      bodyMain = `
        <div>
          <h2 style="font-size:17px;font-weight:700;color:#fff;margin-bottom:3px">Touch, Swiping &amp; Notifications</h2>
          <p style="font-size:12.5px;color:var(--st-muted)">Configure how you interact with the case display and catch Discord or Windows alerts during full-screen games.</p>
        </div>
        <div class="panel" style="padding:10px 14px">
          <div class="toggle-row">
            <div class="toggle-info">
              <strong>Touch &amp; Drag Page Swiping</strong>
              <span>Keep Click-Through OFF to swipe pages &amp; tap media buttons directly on your panel</span>
            </div>
            <label class="switch">
              <input type="checkbox" id="wiz-interactive" ${!cfg.displayClickThrough ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </div>
          <div class="toggle-row">
            <div class="toggle-info">
              <strong>Windows &amp; Discord Notification Popups</strong>
              <span>Show animated banners on your case screen even when Focus Assist hides desktop toasts</span>
            </div>
            <label class="switch">
              <input type="checkbox" id="wiz-notif-pop" ${cfg.notificationPopupEnabled !== false ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </div>
          <div class="toggle-row">
            <div class="toggle-info">
              <strong>Open Display Automatically &amp; Start with Windows</strong>
              <span>Launch your case dashboard automatically when Windows signs in</span>
            </div>
            <label class="switch">
              <input type="checkbox" id="wiz-startup" ${cfg.startWithWindows ? 'checked' : ''}>
              <span class="slider"></span>
            </label>
          </div>
        </div>
        <div style="display:flex;align-items:flex-end;gap:10px">
          <div class="field" style="flex:1">
            <label>Popup Style</label>
            <select id="wiz-notif-style">
              <option value="ios" ${(cfg.notificationPopupStyle || 'ios') === 'ios' ? 'selected' : ''}>iOS Dynamic Bubble</option>
              <option value="android" ${cfg.notificationPopupStyle === 'android' ? 'selected' : ''}>Android Material Card</option>
              <option value="fullscreen" ${cfg.notificationPopupStyle === 'fullscreen' ? 'selected' : ''}>Full-Screen Spotlight</option>
              <option value="minimal" ${cfg.notificationPopupStyle === 'minimal' ? 'selected' : ''}>Minimal Ticker</option>
            </select>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="wiz-test-popup" style="height:31px">Test Popup on Screen</button>
        </div>
      `;
    } else {
      bodyMain = `
        <div>
          <h2 style="font-size:17px;font-weight:700;color:#fff;margin-bottom:3px">You're Ready — More Control in Studio</h2>
          <p style="font-size:12.5px;color:var(--st-muted)">Your baseline layout is ready on <strong>${escapeHtml(prof?.name || 'your dashboard')}</strong>. Click any widget inside <strong>Layout Studio</strong> after setup to unlock deep per-widget customization:</p>
        </div>
        <div class="tour-grid">
          <div class="tour-card">
            <strong>1. Drag, Resize &amp; Swap Types</strong>
            <p>Drag widgets across the canvas or resize from the corner. Use the top inspector dropdown to switch any widget's type while keeping your styling.</p>
          </div>
          <div class="tour-card">
            <strong>2. Fonts &amp; Per-Field Sizes</strong>
            <p>In <em>Style &amp; Reactive</em>, pick custom fonts per widget and independently scale Header, Main Value, Subtitle, and Footer text sizes.</p>
          </div>
          <div class="tour-card">
            <strong>3. Cascading Sensors &amp; Sub-Bars</strong>
            <p>Hover <em>By Category</em> or <em>By Hardware</em> in any metric widget to swap Primary Sensors, Header Badges, or add Secondary Sub-Bars.</p>
          </div>
          <div class="tour-card">
            <strong>4. Reactive Heat &amp; Multi-Page Deck</strong>
            <p>Make cards shift color by temperature or load, and build extra swipeable pages in <em>Pages &amp; Presets</em> (<code>Ctrl+Alt+←/→</code>).</p>
          </div>
        </div>
      `;
    }

    if (state.onboardingRenderer) {
      state.onboardingRenderer.destroy();
      state.onboardingRenderer = null;
    }

    modal.innerHTML = `
      <div class="wizard-card">
        <div class="wizard-head">
          <div style="display:flex;align-items:center;gap:10px">
            <div class="modal-badge">${ICONS.info}</div>
            <div>
              <strong style="font-size:14.5px;color:#fff">SideScreen Guided Setup</strong>
              <div style="font-size:11.5px;color:var(--st-muted)">Step ${step} of ${stepsMeta.length} · Changes apply live to your case screen</div>
            </div>
          </div>
          <button type="button" class="btn btn-sm btn-subtle" id="wiz-skip">Skip Setup</button>
        </div>

        <div class="wizard-stepper">
          ${stepsMeta.map(s => `
            <button type="button" class="wizard-step-pill ${s.n === step ? 'active' : (s.n < step ? 'done' : '')}" data-wiz-step="${s.n}">
              <span class="wizard-step-num">${s.n < step ? '✓' : s.n}</span>
              <span>${s.label}</span>
            </button>`).join('')}
        </div>

        <div class="wizard-body">
          <div class="wizard-main-col">${bodyMain}</div>
          <div class="wizard-preview-col">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <strong style="font-size:12px">${escapeHtml(prof?.name || 'Preview')}</strong>
              <span style="font-size:11px;color:var(--st-muted)">${mon ? `${mon.width}×${mon.height}` : ''} · ${curScale.toFixed(2)}× text</span>
            </div>
            <div class="wizard-preview-box" id="wiz-preview-box">
              <div class="preview-bezel" id="wiz-preview-bezel">
                <div class="preview-mount" id="wiz-preview-mount">
                  <div class="preview-scale-root" id="wiz-scale-root"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div class="wizard-foot">
          <button type="button" class="btn btn-sm" id="wiz-back" ${step === 1 ? 'disabled' : ''}>← Back</button>
          <div style="display:flex;gap:8px;align-items:center">
            ${!state.isDisplayActive ? `<button type="button" class="btn btn-sm" id="wiz-launch-disp">Launch on Case Display</button>` : `<span class="status-pill live">Live on Display ${mon?.index || ''}</span>`}
            ${step < stepsMeta.length
              ? `<button type="button" class="btn btn-primary" id="wiz-next">Next Step →</button>`
              : `<button type="button" class="btn btn-primary" id="wiz-finish">Finish &amp; Open Studio ✓</button>`}
          </div>
        </div>
      </div>
    `;

    // Mount live preview renderer
    const wizRoot = document.getElementById('wiz-scale-root');
    if (wizRoot && prof) {
      state.onboardingRenderer = new SideScreenRenderer(wizRoot, { interactive: false });
      sizeOnboardingPreviewBezel();
      state.onboardingRenderer.setState({ config: cfg, profile: prof, snapshot: state.snapshot });
    }

    if (step === 1) {
      drawMonitorMap('wiz-monitor-map', () => renderWizard());
      document.getElementById('wiz-refresh-mons')?.addEventListener('click', () => postHost({ type: 'refreshMonitors' }));
      document.getElementById('wiz-identify')?.addEventListener('click', () => postHost({ type: 'identifyMonitors' }));
      document.getElementById('wiz-elevate')?.addEventListener('click', () => postHost({ type: 'restartAsAdmin', alwaysAdmin: true }));
    }

    modal.querySelectorAll('[data-wiz-step]').forEach(b => {
      b.onclick = () => { state.onboardingStep = Number(b.dataset.wizStep); renderWizard(); };
    });
    document.getElementById('wiz-build-custom')?.addEventListener('click', () => {
      const custom = buildBlankProfileTemplate('My Custom Dashboard', 'Custom blank layout');
      cfg.profiles.push(custom);
      cfg.pageIds = [custom.id, ...(cfg.pageIds || []).filter(id => id !== custom.id)];
      cfg.activeProfileId = custom.id;
      state.selectedWidgetId = null;
      scheduleSave(true);
      updateSidebarFooter();
      updateTopBar();
      showToast('Created custom layout — add widgets after setup!');
      renderWizard();
    });
    modal.querySelectorAll('[data-wiz-preset]').forEach(b => {
      b.onclick = () => {
        const pid = b.dataset.wizPreset;
        cfg.activeProfileId = pid;
        if (!cfg.pageIds.includes(pid)) cfg.pageIds.unshift(pid);
        state.selectedWidgetId = null;
        scheduleSave(true);
        updateSidebarFooter();
        updateTopBar();
        renderWizard();
      };
    });
    modal.querySelectorAll('[data-wiz-scale]').forEach(b => {
      b.onclick = () => {
        if (!prof) return;
        prof.theme.textScale = Number(b.dataset.wizScale);
        scheduleSave(true);
        renderWizard();
      };
    });
    document.getElementById('wiz-scale-slider')?.addEventListener('input', (e) => {
      if (!prof) return;
      prof.theme.textScale = Number(e.target.value);
      const lbl = document.getElementById('wiz-scale-lbl');
      if (lbl) lbl.textContent = `${prof.theme.textScale.toFixed(2)}×`;
      state.onboardingRenderer?.setState({ config: cfg, profile: prof });
      scheduleSave();
    });
    modal.querySelectorAll('[data-wiz-temp]').forEach(b => {
      b.onclick = () => { cfg.temperatureUnit = b.dataset.wizTemp; scheduleSave(true); renderWizard(); };
    });
    modal.querySelectorAll('[data-wiz-wtemp]').forEach(b => {
      b.onclick = () => { cfg.weatherTemperatureUnit = b.dataset.wizWtemp; scheduleSave(true); renderWizard(); };
    });
    modal.querySelectorAll('[data-wiz-clk]').forEach(b => {
      b.onclick = () => { cfg.clockFormat = b.dataset.wizClk; scheduleSave(true); renderWizard(); };
    });
    document.getElementById('wiz-weather-set')?.addEventListener('click', () => {
      const q = document.getElementById('wiz-weather-city')?.value.trim();
      if (!q || q.toLowerCase() === 'auto') {
        cfg.weatherCity = 'Auto';
        cfg.weatherLat = null;
        cfg.weatherLon = null;
        state.weatherStatus = 'Using Auto IP geolocation';
        scheduleSave(true);
        renderWizard();
        return;
      }
      state.weatherStatus = 'Searching city...';
      renderWizard();
      postHost({ type: 'searchWeatherCity', query: q });
    });
    document.getElementById('wiz-interactive')?.addEventListener('change', (e) => {
      cfg.displayClickThrough = !e.target.checked;
      scheduleSave(true);
      updateTopBar();
    });
    document.getElementById('wiz-notif-pop')?.addEventListener('change', (e) => {
      cfg.notificationsEnabled = true;
      cfg.notificationPopupEnabled = e.target.checked;
      scheduleSave(true);
    });
    document.getElementById('wiz-notif-style')?.addEventListener('change', (e) => {
      cfg.notificationPopupStyle = e.target.value;
      scheduleSave(true);
    });
    document.getElementById('wiz-startup')?.addEventListener('change', (e) => {
      cfg.startWithWindows = e.target.checked;
      cfg.displayEnabledOnStartup = true;
      scheduleSave(true);
    });
    document.getElementById('wiz-test-popup')?.addEventListener('click', () => postHost({ type: 'testNotificationPopup' }));
    document.getElementById('wiz-launch-disp')?.addEventListener('click', () => postHost({ type: 'toggleDisplay' }));

    document.getElementById('wiz-skip').onclick = () => {
      closeOnboardingModal(true);
      renderActiveTab();
    };
    document.getElementById('wiz-back')?.addEventListener('click', () => {
      if (state.onboardingStep > 1) { state.onboardingStep--; renderWizard(); }
    });
    document.getElementById('wiz-next')?.addEventListener('click', () => {
      if (state.onboardingStep < stepsMeta.length) { state.onboardingStep++; renderWizard(); }
    });
    document.getElementById('wiz-finish')?.addEventListener('click', () => {
      closeOnboardingModal(true);
      state.activeTab = 'editor';
      renderActiveTab();
      showToast('Setup complete — enjoy SideScreen!');
    });
  };

  modal._renderWizard = renderWizard;
  renderWizard();
}

function maybeShowAdminModal() {
  if (state.isElevated || state.adminModalDismissed || state.config?.suppressAdminPrompt) return;
  if (document.getElementById('admin-prompt-modal')) return;

  const modal = document.createElement('div');
  modal.id = 'admin-prompt-modal';
  modal.className = 'modal-backdrop';
  modal.innerHTML = `
    <div class="modal-card">
      <div class="modal-title">
        <div class="modal-badge">${ICONS.shield}</div>
        <div>
          <div>Unlock Full Hardware Sensors</div>
          <div style="font-size:11.5px;font-weight:500;color:var(--st-muted)">Standard Mode Detected</div>
        </div>
      </div>
      <p style="font-size:12.5px;color:#d4d4d4;line-height:1.5">
        SideScreen started in Standard Mode. Restarting as <strong>Administrator</strong> unlocks full CPU package temperatures, motherboard sensors, and case fan RPMs.
      </p>
      <label style="display:flex;align-items:center;gap:9px;padding:9px 11px;border-radius:5px;background:rgba(255,255,255,0.035);border:1px solid var(--st-border);cursor:pointer;font-size:12.5px">
        <input type="checkbox" id="modal-always-admin" checked>
        <span>Always start SideScreen as Administrator</span>
      </label>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:2px;flex-wrap:wrap">
        <button class="btn btn-sm btn-subtle" id="modal-dont-ask">Don't ask again</button>
        <div style="display:flex;gap:8px">
          <button class="btn btn-sm" id="modal-continue">Continue Standard</button>
          <button class="btn btn-sm btn-primary" id="modal-restart-admin">Restart as Admin</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  document.getElementById('modal-continue').onclick = () => { state.adminModalDismissed = true; modal.remove(); };
  document.getElementById('modal-dont-ask').onclick = () => {
    state.adminModalDismissed = true;
    state.config.suppressAdminPrompt = true;
    scheduleSave(true);
    modal.remove();
  };
  document.getElementById('modal-restart-admin').onclick = () => {
    const always = document.getElementById('modal-always-admin').checked;
    postHost({ type: 'restartAsAdmin', alwaysAdmin: always });
  };
}

if (window.chrome?.webview) {
  window.chrome.webview.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || !msg.type) return;

    if (msg.type === 'init') {
      state.config = msg.config;
      state.monitors = msg.monitors || [];
      state.audioDevices = msg.audioDevices || [];
      state.isElevated = Boolean(msg.isElevated);
      state.isDisplayActive = Boolean(msg.isDisplayActive);
      if (msg.appVersion) state.appVersion = msg.appVersion;
      if (msg.snapshot) state.snapshot = msg.snapshot;
      ensurePageDeck();
      updateTopBar();
      updateSidebarFooter();
      renderActiveTab();
      if (!state.config?.hasCompletedOnboarding) {
        openOnboardingModal(1);
      } else {
        maybeShowAdminModal();
      }
      if (document.getElementById('onboarding-modal')?._renderWizard) {
        document.getElementById('onboarding-modal')._renderWizard();
      }
    } else if (msg.type === 'activeProfileChanged') {
      if (state.config && msg.activeProfileId) {
        state.config.activeProfileId = msg.activeProfileId;
        state.selectedWidgetId = null;
        updateTopBar();
        updateSidebarFooter();
        if (['presets', 'editor', 'theme'].includes(state.activeTab)) {
          renderActiveTab();
        }
      }
    } else if (msg.type === 'audioDevices') {
      state.audioDevices = msg.audioDevices || [];
      if (state.activeTab === 'alerts') renderAlertsTab();
      if (state.activeTab === 'editor') renderInspector();
    } else if (msg.type === 'audio') {
      if (state.renderer) state.renderer.updateAudio(msg.audio);
      if (state.onboardingRenderer) state.onboardingRenderer.updateAudio(msg.audio);
    } else if (msg.type === 'notificationPopup') {
      if (state.renderer) state.renderer.showNotificationPopup(msg.item, msg.config);
      if (state.onboardingRenderer) state.onboardingRenderer.showNotificationPopup(msg.item, msg.config);
    } else if (msg.type === 'telemetry') {
      state.snapshot = msg.snapshot;
      if (state.renderer) state.renderer.updateTelemetry(msg.snapshot);
      if (state.onboardingRenderer) state.onboardingRenderer.updateTelemetry(msg.snapshot);
      if (state.activeTab === 'settings') updateSensorTableRows();
    } else if (msg.type === 'status') {
      state.isDisplayActive = Boolean(msg.isDisplayActive);
      state.isElevated = Boolean(msg.isElevated);
      updateTopBar();
      if (document.getElementById('onboarding-modal')?._renderWizard) {
        document.getElementById('onboarding-modal')._renderWizard();
      }
    } else if (msg.type === 'updateResult') {
      state.checkingUpdates = false;
      state.updateResult = msg.result;
      if (state.activeTab === 'settings') renderSettingsTab();
      if (state.activeTab === 'editor') renderInspector();
      if (document.getElementById('onboarding-modal')?._renderWizard) {
        document.getElementById('onboarding-modal')._renderWizard();
      }
    } else if (msg.type === 'mediaPicked') {
      const prof = getActiveProfile();
      if (prof && msg.fileName) {
        prof.theme.backgroundType = 'media';
        prof.theme.backgroundMediaFile = msg.fileName;
        scheduleSave(true);
        if (state.activeTab === 'editor') {
          state.renderer?.setState({ config: state.config, profile: prof });
          if (state.studioPopover?.kind === 'theme') renderStudioPopover();
        }
      }
    } else if (msg.type === 'weatherResolved') {
      if (msg.ok) {
        state.config.weatherCity = msg.city;
        state.config.weatherLat = msg.lat;
        state.config.weatherLon = msg.lon;
        state.weatherStatus = `Set to ${msg.city}`;
        scheduleSave(true);
      } else {
        state.weatherStatus = 'City not found — try another name';
      }
      if (state.activeTab === 'settings') renderSettingsTab();
      if (state.activeTab === 'editor') renderInspector();
      if (document.getElementById('onboarding-modal')?._renderWizard) {
        document.getElementById('onboarding-modal')._renderWizard();
      }
    }
  });
  postHost({ type: 'ready' });
}
