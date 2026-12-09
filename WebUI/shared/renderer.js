import { BackgroundEngine } from './backgrounds.js';
import {
  HistoryStore,
  escapeHtml,
  evaluateReactiveAccent,
  formatNumPrecision,
  patchClockHandsFast,
  patchWidgetSlowFields,
  patchWidgetSmoothFrame,
  renderWidgetContent,
  updateAudioSpectrumWidget,
  updateHistoryFromSnapshot
} from './widgets.js';

export class SideScreenRenderer {
  constructor(mountEl, options = {}) {
    this.mountEl = mountEl;
    this.interactive = Boolean(options.interactive);
    this.onSelectWidget = options.onSelectWidget || null;
    this.onEditTarget = options.onEditTarget || null;
    this.onEmptyCellClick = options.onEmptyCellClick || null;
    this.onLayoutChange = options.onLayoutChange || null;
    this.onStepPage = options.onStepPage || null;
    this.onSelectPage = options.onSelectPage || null;
    this.onMediaControl = options.onMediaControl || null;

    this.stage = document.createElement('div');
    this.stage.className = 'ss-stage';

    this.bgLayer = document.createElement('div');
    this.bgLayer.className = 'ss-bg-layer';
    this.stage.appendChild(this.bgLayer);

    this.grid = document.createElement('div');
    this.grid.className = 'ss-grid';
    this.stage.appendChild(this.grid);

    this.dimmer = document.createElement('div');
    this.dimmer.className = 'ss-dimmer';
    this.dimmer.style.opacity = '0';
    this.stage.appendChild(this.dimmer);

    this.pageDots = document.createElement('div');
    this.pageDots.className = 'ss-page-dots';
    this.pageDots.style.display = 'none';
    this.stage.appendChild(this.pageDots);

    this.popupLayer = document.createElement('div');
    this.popupLayer.className = 'ss-popup-layer';
    this.stage.appendChild(this.popupLayer);
    this._popupTimer = null;

    this.mountEl.innerHTML = '';
    this.mountEl.appendChild(this.stage);

    this.bgEngine = new BackgroundEngine(this.bgLayer);
    this.history = new HistoryStore(40);
    this.profile = null;
    this.config = null;
    this.snapshot = null;
    this.selectedWidgetId = null;
    this.cardEls = new Map();
    this.peakMap = new Map();
    this._shiftIdx = 0;

    // 60fps smooth interpolation state
    this._smoothRaf = null;
    this._lastSmoothTs = 0;
    this.target = {
      cpuLoad: 0,
      gpuLoad: 0,
      ramPct: 0,
      ramUsedGb: 0,
      vramPct: 0,
      vramUsedGb: 0,
      powerW: 0,
      netDown: 0,
      netUp: 0,
      coreLoads: [],
      rawMap: new Map()
    };
    this.smooth = {
      cpuLoad: 0,
      gpuLoad: 0,
      ramPct: 0,
      ramUsedGb: 0,
      vramPct: 0,
      vramUsedGb: 0,
      powerW: 0,
      netDown: 0,
      netUp: 0,
      coreLoads: [],
      rawMap: new Map()
    };

    // Live clock refresh every second + fast sweep timer for smooth analog second hands
    this._clockTimer = setInterval(() => this._refreshClockWidgets(), 1000);
    this._sweepTimer = setInterval(() => this._refreshAnalogSweepHands(), 55);
    this._pixelShiftTimer = setInterval(() => this._applyPixelShift(), 60000);
    if (this.interactive) {
      this._bindEditorEvents();
    } else {
      this._bindDisplayInteractions();
    }
  }

  setState({ config, profile, snapshot, selectedWidgetId }) {
    if (config) this.config = config;
    if (snapshot) {
      this.snapshot = snapshot;
      updateHistoryFromSnapshot(this.history, snapshot);
      this._ingestTargets(snapshot, true);
    }
    if (selectedWidgetId !== undefined) {
      this.selectedWidgetId = selectedWidgetId;
    }

    if (profile) {
      const prevId = this.profile?.id;
      const structureChanged = this._didStructureChange(this.profile, profile);
      this.profile = structuredClone(profile);
      this._applyTheme();
      if (structureChanged || this.cardEls.size !== this.profile.widgets.length) {
        this._rebuildGrid();
      } else {
        this._updateGridGeometry();
        this._patchAllWidgets(true);
      }
      if (!this.interactive && prevId && prevId !== this.profile.id) {
        this.grid.style.opacity = '0';
        requestAnimationFrame(() => {
          this.grid.style.transform = 'translateX(0px)';
          this.grid.style.opacity = '1';
        });
      }
    } else {
      this._patchAllWidgets(true);
    }

    this._renderPageDots();
    this._syncSelectionHighlight();
  }

  updateTelemetry(snapshot) {
    this.snapshot = snapshot;
    updateHistoryFromSnapshot(this.history, snapshot);

    if (!this.interactive) {
      const gm = Boolean(snapshot?.isGameModeActive);
      this.stage.classList.toggle('is-game-mode', gm);
      this.bgEngine.setGameMode(gm);
    }

    this._ingestTargets(snapshot, false);
    this._patchAllWidgets(false);
    this._kickSmoothLoop();
  }

  updateAudio(audio) {
    if (!this.profile || !audio) return;
    if (this.snapshot) this.snapshot.audio = audio;
    for (const w of this.profile.widgets) {
      if (w.type !== 'audio_viz') continue;
      const card = this.cardEls.get(w.id);
      if (card) updateAudioSpectrumWidget(card, audio);
    }
  }

  showNotificationPopup(item, config) {
    if (!item) return;
    const cfg = config || this.config || {};
    const style = cfg.notificationPopupStyle || 'ios';
    const pos = cfg.notificationPopupPosition || 'top';
    const durMs = Math.max(2000, Math.min(20000, (cfg.notificationPopupDurationSec || 6) * 1000));

    clearTimeout(this._popupTimer);
    this.popupLayer.dataset.style = style;
    this.popupLayer.dataset.pos = pos;

    const iconHtml = item.iconBase64
      ? `<img class="ss-popup-icon" src="${item.iconBase64}" alt=""/>`
      : `<div class="ss-popup-icon">${escapeHtml((item.appName || '!')[0].toUpperCase())}</div>`;

    this.popupLayer.innerHTML = `
      <div class="ss-popup-card" data-style="${escapeHtml(style)}">
        ${iconHtml}
        <div class="ss-popup-body">
          <div class="ss-popup-app">${escapeHtml(item.appName || 'Notification')}</div>
          <div class="ss-popup-title">${escapeHtml(item.title || item.appName || 'Alert')}</div>
          ${item.body ? `<div class="ss-popup-msg">${escapeHtml(item.body)}</div>` : ''}
        </div>
        <div class="ss-popup-progress"></div>
      </div>`;

    const card = this.popupLayer.querySelector('.ss-popup-card');
    const prog = this.popupLayer.querySelector('.ss-popup-progress');
    requestAnimationFrame(() => {
      card?.classList.add('is-visible');
      if (prog) {
        prog.style.transition = `transform ${durMs}ms linear`;
        requestAnimationFrame(() => {
          prog.style.transform = 'scaleX(0)';
        });
      }
    });

    this._popupTimer = setTimeout(() => {
      card?.classList.remove('is-visible');
      setTimeout(() => {
        if (!card?.classList.contains('is-visible')) {
          this.popupLayer.innerHTML = '';
        }
      }, 340);
    }, durMs);
  }

  setSelectedWidget(widgetId) {
    this.selectedWidgetId = widgetId;
    this._syncSelectionHighlight();
  }

  _ingestTargets(snap, snapImmediate) {
    if (!snap) return;
    const cpu = snap.cpu || {};
    const gpu = snap.gpu || {};
    const mem = snap.memory || {};
    const net = snap.network || {};

    this.target.cpuLoad = cpu.loadPercent ?? 0;
    this.target.gpuLoad = gpu.loadPercent ?? 0;
    this.target.ramPct = mem.loadPercent ?? 0;
    this.target.ramUsedGb = mem.usedGb ?? 0;
    this.target.vramUsedGb = (gpu.vramUsedMb || 0) / 1024;
    this.target.vramPct = gpu.vramTotalMb > 0 ? ((gpu.vramUsedMb || 0) / gpu.vramTotalMb) * 100 : 0;
    this.target.powerW = (cpu.powerWatts || 0) + (gpu.powerWatts || 0);
    this.target.netDown = net.downloadMbps ?? 0;
    this.target.netUp = net.uploadMbps ?? 0;

    const rawCores = (cpu.coreLoads || []).slice(0, 16);
    if (rawCores.length) {
      this.target.coreLoads = rawCores;
    } else {
      const count = Math.min(12, cpu.coreCount || 8);
      this.target.coreLoads = Array.from({ length: count }, (_, i) =>
        Math.max(6, Math.min(100, this.target.cpuLoad + Math.sin(i * 1.7 + this.target.cpuLoad * 0.1) * 12))
      );
    }

    if (this.profile) {
      const rawList = snap.rawSensors || [];
      for (const s of rawList) {
        this.target.rawMap.set(s.id, s.value);
      }
      if (rawList.length > 0) {
        for (const w of this.profile.widgets) {
          if (w.type === 'sensor' && !w.customSensorId && !w.options?.primarySensorId) {
            this.target.rawMap.set(rawList[0].id, rawList[0].value);
          }
        }
      }
    }

    if (snapImmediate) {
      this.smooth.cpuLoad = this.target.cpuLoad;
      this.smooth.gpuLoad = this.target.gpuLoad;
      this.smooth.ramPct = this.target.ramPct;
      this.smooth.ramUsedGb = this.target.ramUsedGb;
      this.smooth.vramPct = this.target.vramPct;
      this.smooth.vramUsedGb = this.target.vramUsedGb;
      this.smooth.powerW = this.target.powerW;
      this.smooth.netDown = this.target.netDown;
      this.smooth.netUp = this.target.netUp;
      this.smooth.coreLoads = [...this.target.coreLoads];
      this.smooth.rawMap = new Map(this.target.rawMap);
    }
  }

  _kickSmoothLoop() {
    if (this._smoothRaf) return;
    this._lastSmoothTs = performance.now();
    const step = (now) => {
      const dt = Math.min(0.1, Math.max(0.008, (now - this._lastSmoothTs) / 1000));
      this._lastSmoothTs = now;
      // Exponential ease factor: smooth, organic glide with zero overshoot
      const alpha = 1 - Math.exp(-dt * 7.5);
      let active = false;

      const lerpKey = (k) => {
        const diff = this.target[k] - this.smooth[k];
        if (Math.abs(diff) > 0.04) {
          this.smooth[k] += diff * alpha;
          active = true;
        } else {
          this.smooth[k] = this.target[k];
        }
      };

      lerpKey('cpuLoad');
      lerpKey('gpuLoad');
      lerpKey('ramPct');
      lerpKey('ramUsedGb');
      lerpKey('vramPct');
      lerpKey('vramUsedGb');
      lerpKey('powerW');
      lerpKey('netDown');
      lerpKey('netUp');

      if (this.smooth.coreLoads.length !== this.target.coreLoads.length) {
        this.smooth.coreLoads = [...this.target.coreLoads];
      } else {
        for (let i = 0; i < this.target.coreLoads.length; i++) {
          const diff = this.target.coreLoads[i] - this.smooth.coreLoads[i];
          if (Math.abs(diff) > 0.15) {
            this.smooth.coreLoads[i] += diff * alpha;
            active = true;
          } else {
            this.smooth.coreLoads[i] = this.target.coreLoads[i];
          }
        }
      }

      for (const [id, tgt] of this.target.rawMap.entries()) {
        const cur = this.smooth.rawMap.get(id) ?? tgt;
        const diff = tgt - cur;
        if (Math.abs(diff) > 0.05) {
          this.smooth.rawMap.set(id, cur + diff * alpha);
          active = true;
        } else {
          this.smooth.rawMap.set(id, tgt);
        }
      }

      if (this.profile) {
        for (const w of this.profile.widgets) {
          const card = this.cardEls.get(w.id);
          if (card) patchWidgetSmoothFrame(card, w, this.smooth, this.snapshot, this.config);
        }
      }

      if (active) {
        this._smoothRaf = requestAnimationFrame(step);
      } else {
        this._smoothRaf = null;
      }
    };
    this._smoothRaf = requestAnimationFrame(step);
  }

  _didStructureChange(prev, next) {
    if (!prev) return true;
    if (prev.widgets.length !== next.widgets.length) return true;
    const stripStyleOpts = (o) => {
      if (!o) return '';
      const clone = { ...o };
      delete clone.scaleHeader;
      delete clone.scaleValue;
      delete clone.scaleSub;
      delete clone.scaleMeta;
      delete clone.dynamicColor;
      delete clone.reactiveSource;
      delete clone.heatMin;
      delete clone.heatMax;
      delete clone.heatMode;
      delete clone.heatWarmColor;
      delete clone.heatHotColor;
      delete clone.heatGlow;
      delete clone.pulseDot;
      delete clone.heatSensorId;
      return JSON.stringify(clone);
    };
    for (let i = 0; i < next.widgets.length; i++) {
      const a = prev.widgets[i];
      const b = next.widgets[i];
      if (a.id !== b.id ||
          a.type !== b.type ||
          a.variant !== b.variant ||
          a.title !== b.title ||
          a.customSubtext !== b.customSubtext ||
          a.showHeader !== b.showHeader ||
          a.showFooter !== b.showFooter ||
          a.customSensorId !== b.customSensorId ||
          stripStyleOpts(a.options) !== stripStyleOpts(b.options)) {
        return true;
      }
    }
    return false;
  }

  _applyTheme() {
    const th = this.profile?.theme || {};
    const s = this.stage.style;
    s.setProperty('--ss-accent', th.accentColor || '#38bdf8');
    s.setProperty('--ss-secondary', th.secondaryColor || '#a855f7');
    s.setProperty('--ss-bg', th.backgroundColor || '#06080f');
    s.setProperty('--ss-bg2', th.backgroundSecondary || '#0f172a');
    s.setProperty('--ss-card-opacity', String(th.cardOpacity ?? 0.56));
    s.setProperty('--ss-radius', `${th.cornerRadius ?? 18}px`);
    if (th.fontFamily) s.setProperty('--ss-font', th.fontFamily);
    const textCol = th.textColor || '#f8fafc';
    s.setProperty('--ss-text', textCol);
    s.setProperty('--ss-muted', `color-mix(in srgb, ${textCol} 65%, transparent)`);
    s.setProperty('--ss-text-scale', String(th.textScale ?? 1.0));
    const brightness = Math.max(0.2, Math.min(1.0, th.brightness ?? 1.0));
    this.dimmer.style.opacity = String((1 - brightness).toFixed(2));
    this._applyPixelShift();
    this.bgEngine.setTheme(th);
  }

  _applyPixelShift() {
    if (this.interactive || !this.profile?.theme?.oledPixelShift) {
      this.grid.style.transform = 'none';
      return;
    }
    const offsets = [[0, 0], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
    this._shiftIdx = (this._shiftIdx + 1) % offsets.length;
    const [ox, oy] = offsets[this._shiftIdx];
    this.grid.style.transform = `translate(${ox}px, ${oy}px)`;
  }

  _updateGridGeometry() {
    if (!this.profile) return;
    const g = this.grid.style;
    g.gridTemplateColumns = `repeat(${Math.max(1, this.profile.columns)}, minmax(0, 1fr))`;
    g.gridTemplateRows = `repeat(${Math.max(1, this.profile.rows)}, minmax(0, 1fr))`;
    g.gap = `${this.profile.gap ?? 12}px`;
    g.padding = `${this.profile.padding ?? 16}px`;

    const cardStyle = this.profile.theme?.cardStyle || 'glass';
    const baseThemeAccent = this.profile.theme?.accentColor || '#38bdf8';
    for (const w of this.profile.widgets) {
      const el = this.cardEls.get(w.id);
      if (!el) continue;
      const opts = w.options || {};
      const dyn = evaluateReactiveAccent(w, this.snapshot, this.config, baseThemeAccent);
      el.dataset.cardStyle = w.cardStyleOverride || cardStyle;
      el.style.gridColumn = `${w.col} / span ${w.colSpan}`;
      el.style.gridRow = `${w.row} / span ${w.rowSpan}`;
      el.classList.toggle('is-pulse-dot', opts.pulseDot === 'true');
      el.classList.toggle('is-heat-glow', opts.dynamicColor === 'true' && opts.heatGlow !== 'false' && dyn.ratio > 0.08);
      el.style.setProperty('--w-accent', dyn.color);
      el.style.setProperty('--w-heat-alpha', dyn.ratio.toFixed(2));

      if (w.fontFamily) el.style.setProperty('--w-font', w.fontFamily);
      else el.style.removeProperty('--w-font');
      if (w.textScale) el.style.setProperty('--w-text-scale', String(w.textScale));
      else el.style.removeProperty('--w-text-scale');

      el.style.setProperty('--w-scale-header', String(opts.scaleHeader || '1'));
      el.style.setProperty('--w-scale-value', String(opts.scaleValue || '1'));
      el.style.setProperty('--w-scale-sub', String(opts.scaleSub || '1'));
      el.style.setProperty('--w-scale-meta', String(opts.scaleMeta || '1'));

      if (w.textColorOverride) {
        el.style.setProperty('--ss-text', w.textColorOverride);
        el.style.setProperty('--ss-muted', `color-mix(in srgb, ${w.textColorOverride} 65%, transparent)`);
      } else {
        el.style.removeProperty('--ss-text');
        el.style.removeProperty('--ss-muted');
      }
    }
  }

  _rebuildGrid() {
    this.grid.innerHTML = '';
    this.cardEls.clear();
    if (!this.profile) return;

    const cardStyle = this.profile.theme?.cardStyle || 'glass';

    for (const w of this.profile.widgets) {
      const card = document.createElement('div');
      card.className = `ss-card${this.interactive ? ' is-editable' : ''}`;
      card.dataset.widgetId = w.id;
      card.dataset.cardStyle = w.cardStyleOverride || cardStyle;
      card.style.gridColumn = `${w.col} / span ${w.colSpan}`;
      card.style.gridRow = `${w.row} / span ${w.rowSpan}`;

      const content = document.createElement('div');
      content.className = 'ss-card-content';
      content.style.width = '100%';
      content.style.height = '100%';
      content.innerHTML = renderWidgetContent(w, this.snapshot, this.config, this.history);
      card.appendChild(content);

      if (this.interactive) {
        const handle = document.createElement('div');
        handle.className = 'ss-resize-handle';
        handle.textContent = '↘';
        handle.title = 'Drag to resize widget';
        card.appendChild(handle);
      }

      this.grid.appendChild(card);
      this.cardEls.set(w.id, card);
    }

    this._updateGridGeometry();
    this._patchAllWidgets(true);
    this._syncSelectionHighlight();
  }

  _measureWidgetPrimary(w) {
    const snap = this.snapshot;
    if (!snap) return null;
    const opts = w.options || {};
    const sid = opts.primarySensorId || (w.type === 'sensor' ? w.customSensorId : '');
    if (sid && sid !== 'auto') {
      const s = (snap.rawSensors || []).find(x => x.id === sid);
      if (s) {
        const isF = (this.config?.temperatureUnit || 'C') === 'F' && s.unit?.trim().endsWith('C');
        return { val: isF ? (s.value * 9) / 5 + 32 : s.value, unit: isF ? '°F' : (s.unit || '') };
      }
    }
    switch (w.type) {
      case 'cpu': return { val: snap.cpu?.loadPercent ?? 0, unit: '%' };
      case 'gpu': return { val: snap.gpu?.loadPercent ?? 0, unit: '%' };
      case 'ram': return { val: snap.memory?.loadPercent ?? 0, unit: '%' };
      case 'vram': {
        const pct = snap.gpu?.vramTotalMb > 0 ? (snap.gpu.vramUsedMb / snap.gpu.vramTotalMb) * 100 : 0;
        return { val: pct, unit: '%' };
      }
      case 'power': return { val: (snap.cpu?.powerWatts || 0) + (snap.gpu?.powerWatts || 0), unit: 'W' };
      case 'network': return { val: snap.network?.downloadMbps ?? 0, unit: 'Mbps' };
      case 'temps': {
        const peakC = Math.max(snap.cpu?.tempC || 0, snap.gpu?.tempC || 0, snap.gpu?.hotSpotTempC || 0);
        const isF = (this.config?.temperatureUnit || 'C') === 'F';
        return { val: isF ? (peakC * 9) / 5 + 32 : peakC, unit: isF ? '°F' : '°C' };
      }
      default: return null;
    }
  }

  resetPeaks() {
    this.peakMap.clear();
    this._patchAllWidgets(false);
  }

  _patchAllWidgets(includeSmooth) {
    if (!this.profile) return;
    const baseThemeAccent = this.profile.theme?.accentColor || '#38bdf8';
    for (const w of this.profile.widgets) {
      const card = this.cardEls.get(w.id);
      if (!card) continue;
      const opts = w.options || {};
      if (opts.dynamicColor === 'true') {
        const dyn = evaluateReactiveAccent(w, this.snapshot, this.config, baseThemeAccent);
        card.style.setProperty('--w-accent', dyn.color);
        card.style.setProperty('--w-heat-alpha', dyn.ratio.toFixed(2));
        card.classList.toggle('is-heat-glow', opts.heatGlow !== 'false' && dyn.ratio > 0.08);
      } else {
        card.classList.remove('is-heat-glow');
      }
      patchWidgetSlowFields(card, w, this.snapshot, this.config, this.history);
      if (includeSmooth) {
        patchWidgetSmoothFrame(card, w, this.smooth, this.snapshot, this.config);
      }

      const metric = this._measureWidgetPrimary(w);
      if (opts.showMinMax === 'true' && metric) {
        const prevPeak = this.peakMap.get(w.id) ?? metric.val;
        const peakVal = Math.max(prevPeak, metric.val);
        this.peakMap.set(w.id, peakVal);
        let badge = card.querySelector('[data-field="peak-tag"]');
        if (!badge) {
          const hdr = card.querySelector('.ss-header');
          if (hdr) {
            badge = document.createElement('span');
            badge.className = 'ss-peak-tag';
            badge.dataset.field = 'peak-tag';
            hdr.insertBefore(badge, hdr.querySelector('.ss-pill'));
          }
        }
        if (badge) {
          badge.textContent = `Pk ${formatNumPrecision(peakVal, opts.decimals || '')}${metric.unit}`;
        }
      } else {
        card.querySelector('[data-field="peak-tag"]')?.remove();
      }

      const customThresh = Number(opts.alertThreshold);
      let isHot = false;
      if (opts.alertThreshold !== undefined && opts.alertThreshold !== '' && !Number.isNaN(customThresh) && metric) {
        isHot = metric.val >= customThresh;
      } else {
        isHot =
          (w.type === 'cpu' && (this.snapshot?.cpu?.tempC ?? 0) >= 82) ||
          (w.type === 'gpu' && (this.snapshot?.gpu?.tempC ?? 0) >= 82) ||
          (w.type === 'temps' && Math.max(this.snapshot?.cpu?.tempC ?? 0, this.snapshot?.gpu?.tempC ?? 0, this.snapshot?.gpu?.hotSpotTempC ?? 0) >= 82);
      }
      card.classList.toggle('is-hot', isHot);
    }
  }

  _refreshAnalogSweepHands() {
    if (!this.profile) return;
    for (const w of this.profile.widgets) {
      if (w.type !== 'clock' || w.options?.smoothSweep !== 'true') continue;
      if (w.variant !== 'analog' && w.variant !== 'analog_modern') continue;
      const card = this.cardEls.get(w.id);
      if (card) patchClockHandsFast(card, w, this.config);
    }
  }

  _refreshClockWidgets() {
    if (!this.profile) return;
    for (const w of this.profile.widgets) {
      if (w.type !== 'clock') continue;
      const card = this.cardEls.get(w.id);
      if (card) patchWidgetSlowFields(card, w, this.snapshot, this.config, this.history);
    }
  }

  _syncSelectionHighlight() {
    if (!this.interactive) return;
    for (const [id, el] of this.cardEls.entries()) {
      el.classList.toggle('is-selected', id === this.selectedWidgetId);
    }
  }

  _renderPageDots() {
    if (this.interactive) {
      this.pageDots.style.display = 'none';
      return;
    }
    const pageIds = this.config?.pageIds || [];
    const show = this.config?.showPageIndicator !== false && pageIds.length > 1;
    if (!show) {
      this.pageDots.style.display = 'none';
      return;
    }
    this.pageDots.style.display = 'flex';
    const activeId = this.profile?.id || this.config?.activeProfileId;
    this.pageDots.innerHTML = pageIds.map(id =>
      `<button class="ss-page-dot ${id === activeId ? 'active' : ''}" data-dot-id="${escapeHtml(id)}" title="Switch page"></button>`
    ).join('');
  }

  _bindDisplayInteractions() {
    let swipe = null;

    this.stage.addEventListener('click', (e) => {
      const mediaBtn = e.target.closest('[data-media-action]');
      if (mediaBtn) {
        e.stopPropagation();
        this.onMediaControl?.(mediaBtn.dataset.mediaAction);
        return;
      }
      const dot = e.target.closest('[data-dot-id]');
      if (dot) {
        e.stopPropagation();
        this.onSelectPage?.(dot.dataset.dotId);
        return;
      }
      if (e.target.closest('.ss-popup-card')) {
        clearTimeout(this._popupTimer);
        this.popupLayer.innerHTML = '';
      }
    });

    this.stage.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('[data-media-action], [data-dot-id], .ss-popup-card')) return;
      if (this.config?.displayClickThrough || this.config?.swipeEnabled === false) return;
      if ((this.config?.pageIds?.length || 0) <= 1) return;

      swipe = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startTs: performance.now(),
        dx: 0,
        active: false
      };
      this.stage.setPointerCapture?.(e.pointerId);
    });

    this.stage.addEventListener('pointermove', (e) => {
      if (!swipe || e.pointerId !== swipe.id) return;
      const dx = e.clientX - swipe.startX;
      const dy = e.clientY - swipe.startY;
      if (!swipe.active) {
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          swipe.active = true;
          this.grid.classList.add('is-dragging');
        } else {
          return;
        }
      }
      swipe.dx = dx;
      const w = Math.max(200, this.stage.clientWidth);
      const opacity = Math.max(0.35, 1 - Math.abs(dx) / (w * 0.9));
      this.grid.style.transform = `translateX(${Math.round(dx * 0.55)}px)`;
      this.grid.style.opacity = String(opacity.toFixed(2));
    });

    const finishSwipe = (e) => {
      if (!swipe || e.pointerId !== swipe.id) return;
      const { active, dx, startTs } = swipe;
      swipe = null;
      this.grid.classList.remove('is-dragging');
      if (!active) return;

      const w = Math.max(200, this.stage.clientWidth);
      const elapsed = performance.now() - startTs;
      const triggered = Math.abs(dx) > w * 0.16 || (Math.abs(dx) > 42 && elapsed < 280);

      if (triggered) {
        const delta = dx < 0 ? 1 : -1;
        this.grid.style.transform = `translateX(${dx < 0 ? -40 : 40}px)`;
        this.grid.style.opacity = '0';
        this.onStepPage?.(delta);
      } else {
        this.grid.style.transform = 'translateX(0px)';
        this.grid.style.opacity = '1';
      }
    };

    this.stage.addEventListener('pointerup', finishSwipe);
    this.stage.addEventListener('pointercancel', finishSwipe);
  }

  _bindEditorEvents() {
    let dragState = null;
    let ghost = null;

    const getCellMetrics = () => {
      const rect = this.grid.getBoundingClientRect();
      const unscaledW = Math.max(1, this.grid.clientWidth || rect.width);
      const scale = rect.width / unscaledW;
      const pad = (this.profile?.padding ?? 16) * scale;
      const gap = (this.profile?.gap ?? 12) * scale;
      const cols = Math.max(1, this.profile?.columns ?? 6);
      const rows = Math.max(1, this.profile?.rows ?? 10);
      const innerW = Math.max(1, rect.width - pad * 2 - gap * (cols - 1));
      const innerH = Math.max(1, rect.height - pad * 2 - gap * (rows - 1));
      return {
        rect, pad, gap, cols, rows,
        cellW: innerW / cols,
        cellH: innerH / rows
      };
    };

    this.grid.addEventListener('pointerdown', (e) => {
      const card = e.target.closest('.ss-card');
      if (!card || !this.profile) {
        if (!card && this.profile && e.button === 0 && e.target === this.grid) {
          const m = getCellMetrics();
          const rx = e.clientX - m.rect.left - m.pad;
          const ry = e.clientY - m.rect.top - m.pad;
          const col = Math.max(1, Math.min(m.cols, Math.floor(rx / (m.cellW + m.gap)) + 1));
          const row = Math.max(1, Math.min(m.rows, Math.floor(ry / (m.cellH + m.gap)) + 1));
          this.onEmptyCellClick?.({ col, row, clientX: e.clientX, clientY: e.clientY });
        }
        return;
      }
      const widgetId = card.dataset.widgetId;
      const widget = this.profile.widgets.find(w => w.id === widgetId);
      if (!widget) return;

      this.selectedWidgetId = widgetId;
      this._syncSelectionHighlight();
      this.onSelectWidget?.(widgetId);

      const isResize = Boolean(e.target.closest('.ss-resize-handle'));
      const metrics = getCellMetrics();
      dragState = {
        mode: isResize ? 'resize' : 'move',
        card,
        downTarget: e.target,
        widget,
        startX: e.clientX,
        startY: e.clientY,
        origCol: widget.col,
        origRow: widget.row,
        origColSpan: widget.colSpan,
        origRowSpan: widget.rowSpan,
        nextCol: widget.col,
        nextRow: widget.row,
        nextColSpan: widget.colSpan,
        nextRowSpan: widget.rowSpan,
        metrics
      };

      ghost = document.createElement('div');
      ghost.className = 'ss-drop-ghost';
      ghost.style.gridColumn = `${widget.col} / span ${widget.colSpan}`;
      ghost.style.gridRow = `${widget.row} / span ${widget.rowSpan}`;
      this.grid.appendChild(ghost);

      card.setPointerCapture?.(e.pointerId);
      e.preventDefault();
    });

    window.addEventListener('pointermove', (e) => {
      if (!dragState || !ghost) return;
      const { mode, startX, startY, origCol, origRow, origColSpan, origRowSpan, metrics } = dragState;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const stepX = metrics.cellW + metrics.gap;
      const stepY = metrics.cellH + metrics.gap;
      const dCols = Math.round(dx / stepX);
      const dRows = Math.round(dy / stepY);

      if (mode === 'move') {
        dragState.nextCol = Math.max(1, Math.min(metrics.cols - origColSpan + 1, origCol + dCols));
        dragState.nextRow = Math.max(1, Math.min(metrics.rows - origRowSpan + 1, origRow + dRows));
      } else {
        dragState.nextColSpan = Math.max(1, Math.min(metrics.cols - origCol + 1, origColSpan + dCols));
        dragState.nextRowSpan = Math.max(1, Math.min(metrics.rows - origRow + 1, origRowSpan + dRows));
      }

      ghost.style.gridColumn = `${dragState.nextCol} / span ${dragState.nextColSpan}`;
      ghost.style.gridRow = `${dragState.nextRow} / span ${dragState.nextRowSpan}`;
    });

    window.addEventListener('pointerup', (e) => {
      if (!dragState) return;
      const { mode, card, downTarget, startX, startY, widget, nextCol, nextRow, nextColSpan, nextRowSpan } = dragState;
      if (ghost) {
        ghost.remove();
        ghost = null;
      }

      const changed =
        widget.col !== nextCol ||
        widget.row !== nextRow ||
        widget.colSpan !== nextColSpan ||
        widget.rowSpan !== nextRowSpan;

      if (changed) {
        widget.col = nextCol;
        widget.row = nextRow;
        widget.colSpan = nextColSpan;
        widget.rowSpan = nextRowSpan;
        this._updateGridGeometry();
        this.onLayoutChange?.(structuredClone(this.profile));
      } else if (mode === 'move' && Math.hypot(e.clientX - startX, e.clientY - startY) < 6) {
        const hit = downTarget || e.target;
        let fieldRegion = null;
        if (hit.closest('.ss-header')) fieldRegion = 'header';
        else if (hit.closest('.ss-ring-sub, .ss-subtext, .ss-clock-date, .ss-media-artist, .ss-sys-up, .ss-weather-cond, .ss-weather-feels, .ss-weather-side, .ss-audio-dev')) fieldRegion = 'sub';
        else if (hit.closest('.ss-meta-row, .ss-list-rows, .ss-subbar-wrap, .ss-weather-chips, .ss-weather-range-wrap, .ss-weather-forecast, .ss-notif-grid, .ss-notif-feed')) fieldRegion = 'meta';
        else if (hit.closest('.ss-ring-box, .ss-big-value, .ss-clock-time, .ss-weather-temp, .ss-weather-primary, .ss-media-title, .ss-sys-host, .ss-badge-title, .ss-core-grid, .ss-viz-bars')) fieldRegion = 'value';

        this.onEditTarget?.({
          widgetId: widget.id,
          fieldRegion,
          cardRect: card.getBoundingClientRect(),
          clientX: e.clientX,
          clientY: e.clientY
        });
      }
      dragState = null;
    });
  }

  destroy() {
    clearInterval(this._clockTimer);
    clearInterval(this._sweepTimer);
    clearInterval(this._pixelShiftTimer);
    clearTimeout(this._popupTimer);
    if (this._smoothRaf) cancelAnimationFrame(this._smoothRaf);
    this.bgEngine.destroy();
  }
}
