export const WIDGET_CATALOG = [
  { type: 'cpu', category: 'compute', label: 'Processor (CPU)', desc: 'Load %, temp, clock & wattage', defaultSpan: [3, 3], variants: ['ring', 'sparkline', 'bar', 'compact'] },
  { type: 'gpu', category: 'compute', label: 'Graphics (GPU)', desc: 'Load %, core temp, VRAM & clocks', defaultSpan: [3, 3], variants: ['ring', 'sparkline', 'bar', 'compact'] },
  { type: 'cpu_cores', category: 'compute', label: 'CPU Core Matrix', desc: 'Per-core equalizer bars & peak clock', defaultSpan: [6, 2], variants: ['bar', 'compact'] },
  { type: 'vram', category: 'compute', label: 'VRAM & Clocks', desc: 'Dedicated GPU memory, clocks & hotspot', defaultSpan: [3, 2], variants: ['bar', 'ring', 'compact'] },
  { type: 'ram', category: 'compute', label: 'Memory (RAM)', desc: 'Used / total GB and pressure bar', defaultSpan: [3, 2], variants: ['bar', 'ring', 'compact'] },
  { type: 'temps', category: 'system', label: 'Thermal Array', desc: 'CPU, GPU, HotSpot & NVMe temps at a glance', defaultSpan: [6, 2], variants: ['bar', 'compact'] },
  { type: 'power', category: 'system', label: 'System Power', desc: 'Combined CPU + GPU wattage & efficiency', defaultSpan: [3, 2], variants: ['compact', 'bar'] },
  { type: 'fans', category: 'system', label: 'Cooling & Fans', desc: 'Live RPMs with animated blades', defaultSpan: [3, 2], variants: ['compact', 'bar'] },
  { type: 'network', category: 'system', label: 'Network Speed', desc: 'Live download & upload speed', defaultSpan: [3, 2], variants: ['sparkline', 'bar', 'compact'] },
  { type: 'storage', category: 'system', label: 'Storage Drives', desc: 'Free space, temp & disk I/O', defaultSpan: [3, 2], variants: ['bar', 'compact'] },
  { type: 'clock', category: 'utility', label: 'Clock & Date', desc: 'Digital & analog clocks with world time', defaultSpan: [4, 2], variants: ['hero', 'compact', 'minimal', 'analog', 'analog_modern'] },
  { type: 'weather', category: 'utility', label: 'Local Weather', desc: 'Temp, feels-like, range bar & multi-day forecast', defaultSpan: [2, 2], variants: ['compact', 'hero', 'bar', 'list'] },
  { type: 'media', category: 'utility', label: 'Now Playing', desc: 'Spotify/browser track, art & progress', defaultSpan: [6, 2], variants: ['hero', 'compact'] },
  { type: 'notifications', category: 'utility', label: 'Notifications', desc: 'App icon badges, counts & recent pings', defaultSpan: [6, 3], variants: ['badges', 'list', 'compact'] },
  { type: 'audio_viz', category: 'utility', label: 'Audio Spectrum', desc: 'Live 30fps WASAPI audio equalizer', defaultSpan: [6, 2], variants: ['bar', 'compact'] },
  { type: 'sysinfo', category: 'system', label: 'System Status', desc: 'Hostname, uptime & sensor status', defaultSpan: [6, 1], variants: ['compact'] },
  { type: 'badge', category: 'utility', label: 'Rig Banner', desc: 'Custom PC build title or status tagline', defaultSpan: [4, 1], variants: ['compact', 'hero'] },
  { type: 'sensor', category: 'compute', label: 'Custom Sensor', desc: 'Bind any motherboard/hardware sensor', defaultSpan: [3, 2], variants: ['ring', 'sparkline', 'bar', 'compact'] },
  { type: 'divider', category: 'utility', label: 'Section Title', desc: 'Clean label header or spacer', defaultSpan: [6, 1], variants: ['compact'] }
];

const RING_R = 46;
const RING_CIRC = 2 * Math.PI * RING_R;
const RING_ARC = RING_CIRC * 0.78;

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function fmtTemp(tempC, unit = 'C') {
  if (tempC === null || tempC === undefined || Number.isNaN(tempC) || tempC <= 0) return '--';
  const val = unit === 'F' ? (tempC * 9) / 5 + 32 : tempC;
  return `${Math.round(val)}°${unit}`;
}

export function tempPillClass(tempC) {
  if (tempC === null || tempC === undefined || tempC <= 0) return '';
  if (tempC >= 82) return 'hot';
  if (tempC >= 68) return 'warm';
  return 'cool';
}

export function fmtClock(mhz) {
  if (!mhz || mhz <= 0) return '--';
  return mhz >= 1000 ? `${(mhz / 1000).toFixed(2)} GHz` : `${Math.round(mhz)} MHz`;
}

export function fmtDuration(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function formatRelativeTime(tsMs) {
  if (!tsMs) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export class HistoryStore {
  constructor(maxPoints = 40) {
    this.maxPoints = maxPoints;
    this.series = new Map();
  }

  push(key, value) {
    const arr = this.series.get(key) || [];
    const safe = Number.isFinite(value) ? value : 0;
    // Gentle 3-tap smoothing into sparkline history so 100ms-250ms graphs flow cleanly
    const prev = arr.length ? arr[arr.length - 1] : safe;
    arr.push(prev * 0.45 + safe * 0.55);
    if (arr.length > this.maxPoints) arr.shift();
    this.series.set(key, arr);
    return arr;
  }

  get(key) {
    return this.series.get(key) || [0, 0];
  }
}

function setText(root, field, val) {
  const el = root.querySelector(`[data-field="${field}"]`);
  if (el && el.textContent !== val) el.textContent = val;
}

function setRingPercent(root, percent) {
  const circle = root.querySelector('[data-ring-fill]');
  if (!circle) return;
  const clamped = Math.max(0, Math.min(100, percent || 0));
  const offset = RING_ARC - (clamped / 100) * RING_ARC;
  circle.setAttribute('stroke-dashoffset', offset.toFixed(2));
}

function setSegBar(root, percent) {
  const bar = root.querySelector('[data-seg-bar]');
  if (!bar) return;
  const active = Math.round((Math.max(0, Math.min(100, percent || 0)) / 100) * 12);
  const cells = bar.children;
  for (let i = 0; i < cells.length; i++) {
    cells[i].classList.toggle('on', i < active);
  }
}

function computeSparkPaths(values, maxVal, secondaryValues = null) {
  const w = 220;
  const h = 64;
  const pts = values.length >= 2 ? values : [0, values[0] || 0];
  const peak = Math.max(maxVal || 1, ...pts, ...(secondaryValues || [0]), 1);

  const toCoords = (arr) => arr.map((v, i) => {
    const x = (i / Math.max(1, arr.length - 1)) * w;
    const y = h - Math.max(2, Math.min(h - 3, (v / peak) * (h - 8)));
    return [x, y];
  });

  const smoothPath = (coords) => {
    if (coords.length < 2) return '';
    let d = `M ${coords[0][0].toFixed(1)} ${coords[0][1].toFixed(1)}`;
    for (let i = 1; i < coords.length; i++) {
      const [x0, y0] = coords[i - 1];
      const [x1, y1] = coords[i];
      const cx = ((x0 + x1) / 2).toFixed(1);
      d += ` C ${cx} ${y0.toFixed(1)}, ${cx} ${y1.toFixed(1)}, ${x1.toFixed(1)} ${y1.toFixed(1)}`;
    }
    return d;
  };

  const line1 = smoothPath(toCoords(pts));
  const area1 = `${line1} L ${w} ${h} L 0 ${h} Z`;
  const line2 = secondaryValues && secondaryValues.length >= 2 ? smoothPath(toCoords(secondaryValues)) : '';
  return { line1, area1, line2 };
}

function buildSegmentedBar(percent) {
  const active = Math.round((Math.max(0, Math.min(100, percent || 0)) / 100) * 12);
  let cells = '';
  for (let i = 0; i < 12; i++) {
    cells += `<div class="ss-seg-cell ${i < active ? 'on' : ''}"></div>`;
  }
  return `<div class="ss-seg-bar" data-seg-bar>${cells}</div>`;
}

function buildSparklineSvg(values, maxVal, strokeColor, gradId, secondaryValues = null, secondaryColor = '#a855f7') {
  const { line1, area1, line2 } = computeSparkPaths(values, maxVal, secondaryValues);
  return `
    <svg class="ss-spark-svg" viewBox="0 0 220 64" preserveAspectRatio="none">
      <defs>
        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.42"/>
          <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      <path data-spark-area d="${area1}" fill="url(#${gradId})"/>
      <path data-spark-line d="${line1}" fill="none" stroke="${strokeColor}" stroke-width="2.4" stroke-linecap="round"/>
      ${secondaryValues ? `<path data-spark-line2 d="${line2}" fill="none" stroke="${secondaryColor}" stroke-width="2" stroke-opacity="0.85" stroke-linecap="round"/>` : ''}
    </svg>`;
}

function buildRingMarkup(percent, valueText, unitText, subText, accent, gradId) {
  const clamped = Math.max(0, Math.min(100, percent || 0));
  const offset = RING_ARC - (clamped / 100) * RING_ARC;

  return `
    <div class="ss-ring-wrap">
      <div class="ss-ring-box">
        <svg class="ss-ring-svg" viewBox="0 0 120 120">
          <defs>
            <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${accent}"/>
              <stop offset="100%" stop-color="var(--ss-secondary)"/>
            </linearGradient>
          </defs>
          <circle class="ss-ring-track"
            cx="60" cy="60" r="${RING_R}"
            stroke-width="9"
            stroke-dasharray="${RING_ARC.toFixed(2)} ${RING_CIRC.toFixed(2)}"
            transform="rotate(130 60 60)" />
          <circle class="ss-ring-fill" data-ring-fill
            cx="60" cy="60" r="${RING_R}"
            stroke="url(#${gradId})"
            stroke-width="9"
            stroke-dasharray="${RING_ARC.toFixed(2)} ${RING_CIRC.toFixed(2)}"
            stroke-dashoffset="${offset.toFixed(2)}"
            transform="rotate(130 60 60)" />
        </svg>
        <div class="ss-ring-center">
          <div class="ss-ring-value"><span data-field="main-val">${valueText}</span><span class="ss-ring-unit" data-field="main-unit">${unitText}</span></div>
        </div>
      </div>
      <div class="ss-ring-sub" data-field="sub-text">${subText || ''}</div>
    </div>`;
}

function weatherIconSvg(code, isDay = true) {
  if (code === 0 || code === 1) {
    if (!isDay) {
      return `<svg viewBox="0 0 32 32" fill="none">
        <path d="M21.5 18.2A8.5 8.5 0 0 1 13.8 6.5a8.5 8.5 0 1 0 11.7 11.7 8.4 8.4 0 0 1-4 0Z" fill="rgba(165,180,252,0.28)" stroke="#a5b4fc" stroke-width="1.8" stroke-linejoin="round"/>
        <circle cx="22.5" cy="8.5" r="1.1" fill="#fde68a"/><circle cx="25" cy="12" r="0.8" fill="#fde68a"/>
      </svg>`;
    }
    return `<svg viewBox="0 0 32 32" fill="none">
      <circle cx="16" cy="16" r="6" fill="rgba(251,191,36,0.34)" stroke="#fbbf24" stroke-width="1.9"/>
      <path d="M16 4v3m0 18v3M7.5 7.5l2.1 2.1m12.8 12.8 2.1 2.1M4 16h3m18 0h3M7.5 24.5l2.1-2.1m12.8-12.8 2.1-2.1" stroke="#fbbf24" stroke-width="1.9" stroke-linecap="round"/>
    </svg>`;
  }
  if (code === 2) {
    return isDay
      ? `<svg viewBox="0 0 32 32" fill="none">
           <circle cx="12" cy="12" r="4.5" fill="rgba(251,191,36,0.35)" stroke="#fbbf24" stroke-width="1.7"/>
           <path d="M12 4.5v1.6M6.7 6.7l1.1 1.1M4.5 12h1.6M17.3 6.7l-1.1 1.1" stroke="#fbbf24" stroke-width="1.7" stroke-linecap="round"/>
           <path d="M21 24H10.5a4.5 4.5 0 0 1-.4-8.98 6 6 0 0 1 11.4 1.68A3.8 3.8 0 0 1 21 24Z" fill="rgba(226,232,240,0.2)" stroke="#e2e8f0" stroke-width="1.8" stroke-linejoin="round"/>
         </svg>`
      : `<svg viewBox="0 0 32 32" fill="none">
           <path d="M14.5 14.5a5 5 0 0 1-3.2-7 5 5 0 1 0 6.7 6.7" fill="rgba(165,180,252,0.24)" stroke="#a5b4fc" stroke-width="1.7" stroke-linecap="round"/>
           <path d="M21.5 24.5H11a4.5 4.5 0 0 1-.4-8.98 6 6 0 0 1 11.4 1.68A3.8 3.8 0 0 1 21.5 24.5Z" fill="rgba(226,232,240,0.18)" stroke="#e2e8f0" stroke-width="1.8" stroke-linejoin="round"/>
         </svg>`;
  }
  if (code === 45 || code === 48) {
    return `<svg viewBox="0 0 32 32" fill="none">
      <path d="M22 18H9.5a4.5 4.5 0 0 1-.3-9A6 6 0 0 1 21 10.2 4 4 0 0 1 22 18Z" fill="rgba(148,163,184,0.2)" stroke="#cbd5e1" stroke-width="1.8"/>
      <path d="M7 22h16M9 26h14" stroke="#94a3b8" stroke-width="1.9" stroke-linecap="round"/>
    </svg>`;
  }
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) {
    return `<svg viewBox="0 0 32 32" fill="none">
      <path d="M22.5 19H9.5a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 20.8 11.5 3.9 3.9 0 0 1 22.5 19Z" fill="rgba(148,163,184,0.2)" stroke="#cbd5e1" stroke-width="1.8"/>
      <path d="M11 22.5 9.8 26M16 22.5 14.8 26M21 22.5 19.8 26" stroke="#38bdf8" stroke-width="2" stroke-linecap="round"/>
    </svg>`;
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return `<svg viewBox="0 0 32 32" fill="none">
      <path d="M22.5 19H9.5a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 20.8 11.5 3.9 3.9 0 0 1 22.5 19Z" fill="rgba(226,232,240,0.22)" stroke="#e2e8f0" stroke-width="1.8"/>
      <circle cx="11" cy="23.5" r="1.3" fill="#bae6fd"/><circle cx="16" cy="25" r="1.3" fill="#bae6fd"/><circle cx="21" cy="23.5" r="1.3" fill="#bae6fd"/>
    </svg>`;
  }
  if (code >= 95) {
    return `<svg viewBox="0 0 32 32" fill="none">
      <path d="M22.5 18.5H9.5a4.5 4.5 0 0 1-.4-8.98A6 6 0 0 1 20.8 11 3.9 3.9 0 0 1 22.5 18.5Z" fill="rgba(100,116,139,0.28)" stroke="#cbd5e1" stroke-width="1.8"/>
      <path d="m17 19.5-3.2 4.5h3.2l-1.8 4.5" stroke="#facc15" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 32 32" fill="none">
    <path d="M22.5 22.5H9.5a4.8 4.8 0 0 1-.4-9.58 6.4 6.4 0 0 1 12.2 1.68 4.1 4.1 0 0 1 1.2 7.9Z" fill="rgba(148,163,184,0.22)" stroke="#cbd5e1" stroke-width="1.8" stroke-linejoin="round"/>
  </svg>`;
}

function fmtShortDeg(tempC, unit = 'C') {
  if (tempC === null || tempC === undefined || Number.isNaN(tempC)) return '--';
  const val = unit === 'F' ? (tempC * 9) / 5 + 32 : tempC;
  return `${Math.round(val)}°`;
}

function getWeatherViewModel(widget, snap, config) {
  const w = snap?.weather;
  const opts = widget?.options || {};
  const weatherUnit = config?.weatherTemperatureUnit || config?.temperatureUnit || 'C';
  const windUnit = opts.windUnit || (weatherUnit === 'F' ? 'mph' : 'km/h');
  const loaded = Boolean(w?.isLoaded);
  const code = w?.weatherCode ?? 2;
  const isDay = w?.isDay !== false;

  const customCity = opts.customCity || '';
  const city = customCity || w?.city || (config?.weatherCity && config.weatherCity !== 'Auto' ? config.weatherCity : 'Weather');
  const temp = loaded ? fmtTemp(w.tempC, weatherUnit) : '--';
  const feelsVal = loaded ? fmtTemp(w.feelsLikeC ?? w.tempC, weatherUnit) : '--';
  const hiShort = loaded ? fmtShortDeg(w.highC, weatherUnit) : '--';
  const loShort = loaded ? fmtShortDeg(w.lowC, weatherUnit) : '--';
  const cond = widget.customSubtext || (loaded ? w.condition : 'Syncing...');
  const hum = loaded ? `${w.humidity}%` : '--';
  const windKmh = w?.windSpeedKmh || 0;
  const wind = loaded
    ? (windUnit === 'mph' ? `${Math.round(windKmh * 0.621371)} mph` : `${Math.round(windKmh)} km/h`)
    : '--';
  const precip = loaded ? `${w.precipChance ?? 0}%` : '--';
  const uv = loaded ? `UV ${Math.round(w.uvIndex ?? 0)}` : '--';

  let pillMode = opts.weatherPill || '';
  if (!pillMode) {
    pillMode = opts.showHumidity === 'false' ? 'none' : 'humidity';
  }
  let pillText = '';
  if (pillMode !== 'none') {
    if (pillMode === 'feels') pillText = loaded ? `Feels ${feelsVal}` : '--';
    else if (pillMode === 'precip') pillText = loaded ? `${w.precipChance ?? 0}% Rain` : '--';
    else if (pillMode === 'wind') pillText = wind;
    else if (pillMode === 'uv') pillText = uv;
    else if (pillMode === 'condition') pillText = cond;
    else pillText = loaded ? `${w.humidity}% RH` : '--';
  }

  let tint = 'rgba(148, 163, 184, 0.18)';
  if (code <= 1) tint = isDay ? 'rgba(251, 191, 36, 0.24)' : 'rgba(129, 140, 248, 0.24)';
  else if (code === 2) tint = isDay ? 'rgba(251, 191, 36, 0.16)' : 'rgba(129, 140, 248, 0.18)';
  else if ((code >= 51 && code <= 86) || code >= 95) tint = 'rgba(56, 189, 248, 0.24)';

  const span = loaded && w.highC > w.lowC ? (w.highC - w.lowC) : 1;
  const rangePct = loaded && w.highC > w.lowC
    ? Math.max(4, Math.min(96, ((w.tempC - w.lowC) / span) * 100))
    : 50;

  return {
    loaded, code, isDay, city, temp, feelsVal, hiShort, loShort, cond,
    hum, wind, precip, uv, pillMode, pillText, tint, rangePct, weatherUnit,
    showFeels: opts.showFeelsLike !== 'false',
    showHiLo: opts.showHiLo !== 'false',
    showExtra: opts.showExtraMetrics !== 'false',
    showGlow: opts.showWeatherGlow !== 'false',
    forecast: w?.forecast || []
  };
}

function renderWeatherForecastRows(vm, maxDays = 3) {
  const days = (vm.forecast || []).slice(0, maxDays);
  if (!days.length) {
    return `<div class="ss-subtext" style="margin:auto 0">Loading multi-day forecast...</div>`;
  }
  const allLows = days.map(d => d.lowC);
  const allHighs = days.map(d => d.highC);
  const gMin = Math.min(...allLows);
  const gMax = Math.max(...allHighs);
  const span = Math.max(1, gMax - gMin);

  return `
    <div class="ss-weather-forecast">
      ${days.map(d => {
        const leftPct = Math.max(0, ((d.lowC - gMin) / span) * 100);
        const widthPct = Math.max(10, ((d.highC - d.lowC) / span) * 100);
        return `
          <div class="ss-weather-fday">
            <span class="ss-weather-fday-name">${escapeHtml(d.Day || d.day)}</span>
            <span style="width:18px;height:18px;display:inline-flex">${weatherIconSvg(d.WeatherCode ?? d.weatherCode ?? 2, true)}</span>
            <span class="ss-weather-lo" style="text-align:right">${fmtShortDeg(d.LowC ?? d.lowC, vm.weatherUnit)}</span>
            <div class="ss-weather-fday-bar"><div class="ss-weather-fday-fill" style="left:${leftPct.toFixed(1)}%;width:${Math.min(100 - leftPct, widthPct).toFixed(1)}%"></div></div>
            <span class="ss-weather-hi" style="text-align:right">${fmtShortDeg(d.HighC ?? d.highC, vm.weatherUnit)}</span>
          </div>`;
      }).join('')}
    </div>`;
}

export function updateHistoryFromSnapshot(history, snap) {
  if (!snap) return;
  history.push('cpu', snap.cpu?.loadPercent ?? 0);
  history.push('gpu', snap.gpu?.loadPercent ?? 0);
  history.push('ram', snap.memory?.loadPercent ?? 0);
  history.push('netDown', snap.network?.downloadMbps ?? 0);
  history.push('netUp', snap.network?.uploadMbps ?? 0);

  if (Array.isArray(snap.rawSensors)) {
    for (const s of snap.rawSensors) {
      history.push(`raw:${s.id}`, s.value);
    }
  }
}

function findRawSensor(snap, sensorId) {
  if (!sensorId || sensorId === 'auto') return null;
  return (snap?.rawSensors || []).find(s => s.id === sensorId) || null;
}

export function formatNumPrecision(val, decimalsOpt) {
  if (val === null || val === undefined || Number.isNaN(val)) return '--';
  if (decimalsOpt === '0') return String(Math.round(val));
  if (decimalsOpt === '1') return Number(val).toFixed(1);
  if (decimalsOpt === '2') return Number(val).toFixed(2);
  const abs = Math.abs(val);
  if (abs >= 100) return String(Math.round(val));
  return Number.isInteger(val) ? String(val) : Number(val).toFixed(1);
}

function inferSensorMax(s, customMax, tempUnit = 'C') {
  const cm = Number(customMax);
  if (customMax !== undefined && customMax !== '' && !Number.isNaN(cm) && cm > 0) return cm;
  const u = (s?.unit || '').trim();
  if (u.endsWith('C') && !u.includes('Clock') && tempUnit === 'F') return 212;
  if (u === '%' || u.includes('C') || u.includes('F')) return 100;
  if (u.includes('MHz')) return 6000;
  if (u.includes('GHz')) return 6;
  if (u.includes('RPM')) return 3000;
  if (u === 'W') return 450;
  if (u === 'GB') return 32;
  if (u === 'V') return 2;
  return Math.max(100, (s?.value || 0) * 1.25);
}

function getConvertedRawHistory(history, sensor, tempUnit = 'C') {
  const arr = history.get(`raw:${sensor?.id || ''}`);
  if (tempUnit === 'F' && sensor?.unit?.trim().endsWith('C') && !sensor?.unit?.includes('Clock')) {
    return arr.map(v => (v * 9) / 5 + 32);
  }
  return arr;
}

function formatRawForDisplay(s, tempUnit = 'C', decimalsOpt = '') {
  if (!s) return { val: 0, dispVal: '--', unit: '', rawTempC: null };
  let val = s.value ?? 0;
  let u = s.unit || '';
  let rawTempC = null;
  if (u.trim().endsWith('C') && !u.includes('Clock')) {
    rawTempC = val;
    if (tempUnit === 'F') {
      val = (val * 9) / 5 + 32;
      u = '°F';
    }
  }
  return { val, dispVal: formatNumPrecision(val, decimalsOpt), unit: u, rawTempC };
}

export function getPrimaryOverride(widget, snap, config) {
  const sid = widget?.options?.primarySensorId || (widget?.type === 'sensor' ? widget?.customSensorId : '');
  const s = findRawSensor(snap, sid);
  if (!s) return { active: false };
  const unit = config?.temperatureUnit || 'C';
  const f = formatRawForDisplay(s, unit, widget?.options?.decimals);
  const max = inferSensorMax(s, widget?.options?.primaryMax, unit);
  const pct = Math.max(0, Math.min(100, (f.val / Math.max(0.01, max)) * 100));
  return {
    active: true,
    sensor: s,
    val: f.val,
    dispVal: f.dispVal,
    unit: f.unit,
    pct,
    max,
    histKey: `raw:${s.id}`,
    label: `${s.hardware} · ${s.name}`
  };
}

function getSubBarData(widget, snap, config, smoothValOverride = null) {
  const opts = widget?.options || {};
  const enabled = opts.subBarEnabled === 'true' ||
    (widget.type === 'gpu' && widget.variant === 'bar' && opts.subBarEnabled !== 'false');
  if (!enabled) return { enabled: false };

  const unit = config?.temperatureUnit || 'C';
  const sid = opts.subBarSensorId;
  if (sid && sid !== 'auto') {
    const s = findRawSensor(snap, sid);
    if (!s) {
      return { enabled: true, label: opts.subBarLabel || 'Sensor', valText: '--', pct: 0, sensorId: sid };
    }
    const valRaw = smoothValOverride !== null ? smoothValOverride : s.value;
    const f = formatRawForDisplay({ ...s, value: valRaw }, unit, opts.decimals);
    const max = inferSensorMax(s, opts.subBarMax, unit);
    const pct = Math.max(0, Math.min(100, (f.val / Math.max(0.01, max)) * 100));
    return {
      enabled: true,
      sensorId: s.id,
      max,
      isTemp: f.rawTempC !== null,
      label: opts.subBarLabel || s.name,
      valText: `${f.dispVal}${f.unit ? ` ${f.unit}` : ''}`,
      pct
    };
  }

  // Smart built-in default per widget type
  switch (widget.type) {
    case 'gpu': {
      const gpu = snap?.gpu || {};
      const pct = gpu.vramTotalMb > 0 ? Math.round(((gpu.vramUsedMb || 0) / gpu.vramTotalMb) * 100) : 0;
      return { enabled: true, autoKey: 'vram', label: opts.subBarLabel || 'VRAM', valText: `${pct}%`, pct };
    }
    case 'cpu': {
      const cpu = snap?.cpu || {};
      const tempC = cpu.tempC ?? 0;
      const pct = tempC > 0 ? Math.min(100, Math.round((tempC / 95) * 100)) : Math.min(100, Math.round(((cpu.clockMhz || 0) / 5800) * 100));
      const valText = tempC > 0 ? fmtTemp(tempC, unit) : fmtClock(cpu.clockMhz);
      return { enabled: true, autoKey: 'cpu_sub', label: opts.subBarLabel || (tempC > 0 ? 'Package Temp' : 'Clock'), valText, pct };
    }
    case 'vram': {
      const gpu = snap?.gpu || {};
      const hot = gpu.hotSpotTempC ?? gpu.tempC ?? 0;
      const pct = hot > 0 ? Math.min(100, Math.round((hot / 100) * 100)) : 0;
      return { enabled: true, autoKey: 'hotspot', label: opts.subBarLabel || 'HotSpot', valText: fmtTemp(hot, unit), pct };
    }
    case 'ram': {
      const mem = snap?.memory || {};
      const pct = Math.round(mem.loadPercent ?? 0);
      return { enabled: true, autoKey: 'ram_sub', label: opts.subBarLabel || 'Usage', valText: `${pct}%`, pct };
    }
    case 'power': {
      const cpuW = snap?.cpu?.powerWatts || 0;
      const gpuW = snap?.gpu?.powerWatts || 0;
      const tot = cpuW + gpuW;
      const pct = tot > 0 ? Math.round((gpuW / tot) * 100) : 0;
      return { enabled: true, autoKey: 'pwr_sub', label: opts.subBarLabel || 'GPU Share', valText: `${pct}%`, pct };
    }
    case 'network': {
      const up = snap?.network?.uploadMbps ?? 0;
      const isMB = opts.netUnit === 'MBs';
      const val = isMB ? (up * 0.125).toFixed(2) : up.toFixed(1);
      const pct = Math.min(100, Math.round((up / 50) * 100));
      return { enabled: true, autoKey: 'net_up', label: opts.subBarLabel || 'Upload', valText: `${val} ${isMB ? 'MB/s' : 'Mbps'}`, pct };
    }
    default: {
      const pOv = getPrimaryOverride(widget, snap, config);
      if (pOv.active) {
        return { enabled: true, autoKey: 'prim', label: opts.subBarLabel || pOv.sensor.name, valText: `${pOv.dispVal}${pOv.unit}`, pct: pOv.pct };
      }
      return { enabled: true, autoKey: 'none', label: opts.subBarLabel || 'Activity', valText: '--', pct: 0 };
    }
  }
}

function buildSubBarMarkup(widget, snap, config) {
  const sb = getSubBarData(widget, snap, config);
  if (!sb.enabled) return '';
  return `
    <div class="ss-subbar-wrap" data-field="subbar">
      <div class="ss-subbar-head">
        <span data-field="subbar-lbl">${escapeHtml(sb.label)}</span>
        <strong data-field="subbar-val">${escapeHtml(sb.valText)}</strong>
      </div>
      <div class="ss-bar-track" style="height:4px">
        <div class="ss-bar-fill" data-bar-fill="subbar" style="width:${Math.max(0, Math.min(100, sb.pct)).toFixed(1)}%"></div>
      </div>
    </div>`;
}

function patchSubBarEl(cardEl, widget, snap, config, smoothVal = null) {
  const wrap = cardEl.querySelector('[data-field="subbar"]');
  if (!wrap) return;
  const sb = getSubBarData(widget, snap, config, smoothVal);
  if (!sb.enabled) return;
  setText(cardEl, 'subbar-lbl', sb.label);
  setText(cardEl, 'subbar-val', sb.valText);
  const fill = cardEl.querySelector('[data-bar-fill="subbar"]');
  if (fill) fill.style.width = `${Math.max(0, Math.min(100, sb.pct)).toFixed(1)}%`;
}

export function patchPillOverride(cardEl, widget, snap, config) {
  const sid = widget?.options?.pillSensorId;
  if (!sid || sid === 'auto') return false;
  const s = findRawSensor(snap, sid);
  const pill = cardEl.querySelector('.ss-header .ss-pill');
  if (!pill) return false;
  if (!s) {
    pill.textContent = '--';
    pill.className = 'ss-pill';
    return true;
  }
  const f = formatRawForDisplay(s, config?.temperatureUnit || 'C', widget?.options?.decimals);
  pill.textContent = `${f.dispVal}${f.unit}`;
  pill.className = f.rawTempC !== null ? `ss-pill ${tempPillClass(f.rawTempC)}` : 'ss-pill';
  return true;
}

export function renderWidgetContent(widget, snap, config, history) {
  const accent = 'var(--w-accent, var(--ss-accent))';
  const unit = config?.temperatureUnit || 'C';
  const weatherUnit = config?.weatherTemperatureUnit || unit;
  const clockFmt = config?.clockFormat || '24h';
  const variant = widget.variant || 'ring';
  const title = escapeHtml(widget.title || widget.type.toUpperCase());
  const customSub = widget.customSubtext ? escapeHtml(widget.customSubtext) : '';
  const opts = widget.options || {};
  const showHeader = widget.showHeader !== false;
  const showFooter = widget.showFooter !== false;
  const gradId = `g_${widget.id}`;

  const html = renderWidgetSkeleton(widget, snap, config, history, {
    accent, unit, weatherUnit, clockFmt, variant, title, customSub, opts, gradId
  });

  if (showHeader && showFooter) return html;

  const parserEl = document.createElement('div');
  parserEl.innerHTML = html;
  if (!showHeader) parserEl.querySelectorAll('.ss-header').forEach(el => { el.style.display = 'none'; });
  if (!showFooter) parserEl.querySelectorAll('.ss-meta-row').forEach(el => { el.style.display = 'none'; });
  return parserEl.innerHTML;
}

function getClockState(widget, config) {
  const opts = widget?.options || {};
  const fmt = (opts.clockFormatOverride === '12h' || opts.clockFormatOverride === '24h')
    ? opts.clockFormatOverride
    : (config?.clockFormat || '24h');
  const is12 = fmt === '12h';
  const showSeconds = opts.showSeconds !== 'false';
  const showAmPm = is12 && opts.showAmPm !== 'false';
  const smoothSweep = opts.smoothSweep === 'true';
  const dateFormat = opts.dateFormat || 'short';
  const offRaw = opts.utcOffsetHours;
  const hasOffset = offRaw !== undefined && offRaw !== '' && !Number.isNaN(Number(offRaw));
  const now = hasOffset ? new Date(Date.now() + Number(offRaw) * 3600000) : new Date();

  const h24 = hasOffset ? now.getUTCHours() : now.getHours();
  const min = hasOffset ? now.getUTCMinutes() : now.getMinutes();
  const sec = hasOffset ? now.getUTCSeconds() : now.getSeconds();
  const ms = hasOffset ? now.getUTCMilliseconds() : now.getMilliseconds();

  const ampm = h24 >= 12 ? 'PM' : 'AM';
  const hDisp = is12 ? (h24 % 12 || 12) : h24;
  const hh = is12 ? String(hDisp) : String(hDisp).padStart(2, '0');
  const mm = String(min).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');

  let dateStr = '';
  if (dateFormat !== 'none') {
    const tzOpt = hasOffset ? { timeZone: 'UTC' } : {};
    if (dateFormat === 'full') {
      dateStr = now.toLocaleDateString(undefined, { ...tzOpt, weekday: 'long', month: 'long', day: 'numeric' });
    } else if (dateFormat === 'numeric') {
      dateStr = now.toLocaleDateString(undefined, { ...tzOpt, year: 'numeric', month: '2-digit', day: '2-digit' });
    } else {
      dateStr = now.toLocaleDateString(undefined, { ...tzOpt, weekday: 'short', month: 'short', day: 'numeric' });
    }
  }

  const secFrac = smoothSweep ? (sec + ms / 1000) : sec;
  const secDeg = secFrac * 6;
  const minDeg = (min + secFrac / 60) * 6;
  const hourDeg = ((h24 % 12) + min / 60 + secFrac / 3600) * 30;

  return { is12, showSeconds, showAmPm, smoothSweep, dateFormat, hh, mm, ss, ampm, dateStr, secDeg, minDeg, hourDeg };
}

function buildAnalogDialSvg(cs) {
  let ticks = '';
  for (let i = 0; i < 60; i++) {
    const isMajor = i % 5 === 0;
    const len = isMajor ? 7 : 3;
    const rOuter = 53;
    const rInner = rOuter - len;
    const rad = (i * 6 * Math.PI) / 180;
    const x1 = (60 + rInner * Math.sin(rad)).toFixed(2);
    const y1 = (60 - rInner * Math.cos(rad)).toFixed(2);
    const x2 = (60 + rOuter * Math.sin(rad)).toFixed(2);
    const y2 = (60 - rOuter * Math.cos(rad)).toFixed(2);
    ticks += `<line class="ss-dial-tick ${isMajor ? 'major' : ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke-width="${isMajor ? 1.8 : 0.9}" />`;
  }

  return `
    <svg class="ss-clock-svg" viewBox="0 0 120 120">
      <circle class="ss-dial-face" cx="60" cy="60" r="56" />
      ${ticks}
      <line class="ss-dial-hour" data-hand="hour" x1="60" y1="64" x2="60" y2="30" transform="rotate(${cs.hourDeg.toFixed(2)} 60 60)" />
      <line class="ss-dial-min" data-hand="min" x1="60" y1="65" x2="60" y2="18" transform="rotate(${cs.minDeg.toFixed(2)} 60 60)" />
      ${cs.showSeconds ? `<line class="ss-dial-sec" data-hand="sec" x1="60" y1="70" x2="60" y2="14" transform="rotate(${cs.secDeg.toFixed(2)} 60 60)" />` : ''}
      <circle class="ss-dial-cap" cx="60" cy="60" r="3.4" />
    </svg>`;
}

export function patchClockHandsFast(cardEl, widget, config) {
  const cs = getClockState(widget, config);
  const hEl = cardEl.querySelector('[data-hand="hour"]');
  const mEl = cardEl.querySelector('[data-hand="min"]');
  const sEl = cardEl.querySelector('[data-hand="sec"]');
  if (hEl) hEl.setAttribute('transform', `rotate(${cs.hourDeg.toFixed(2)} 60 60)`);
  if (mEl) mEl.setAttribute('transform', `rotate(${cs.minDeg.toFixed(2)} 60 60)`);
  if (sEl) sEl.setAttribute('transform', `rotate(${cs.secDeg.toFixed(2)} 60 60)`);
}

function renderWidgetSkeleton(widget, snap, config, history, ctx) {
  const { accent, unit, weatherUnit, clockFmt, variant, title, customSub, opts, gradId } = ctx;

  switch (widget.type) {
    case 'clock': {
      const cs = getClockState(widget, config);
      const dateText = customSub || escapeHtml(cs.dateStr);
      const secSpan = cs.showSeconds ? `<span class="ss-clock-sec" data-field="clock-s">${cs.ss}</span>` : '';

      if (variant === 'analog') {
        return `
          <div class="ss-card-inner">
            <div class="ss-header">
              <div class="ss-label"><span class="ss-dot"></span>${title}</div>
              ${dateText ? `<span class="ss-pill" data-field="clock-date">${dateText}</span>` : ''}
            </div>
            <div class="ss-clock-analog-wrap">${buildAnalogDialSvg(cs)}</div>
          </div>`;
      }

      if (variant === 'analog_modern') {
        return `
          <div class="ss-card-inner">
            <div class="ss-header">
              <div class="ss-label"><span class="ss-dot"></span>${title}</div>
              ${cs.showAmPm ? `<span class="ss-pill" data-field="clock-ampm">${cs.ampm}</span>` : ''}
            </div>
            <div class="ss-clock-analog-wrap is-modern">
              ${buildAnalogDialSvg(cs)}
              <div class="ss-clock-modern-side">
                <div class="ss-clock-time" style="font-size:calc(clamp(16px,22cqmin,40px) * var(--w-text-scale, var(--ss-text-scale, 1)) * var(--w-scale-value, 1))"><span data-field="clock-hm">${cs.hh}:${cs.mm}</span>${secSpan}</div>
                ${dateText ? `<div class="ss-clock-date" data-field="clock-date">${dateText}</div>` : ''}
              </div>
            </div>
          </div>`;
      }

      if (variant === 'minimal') {
        return `
          <div class="ss-card-inner" style="justify-content:center;align-items:center;text-align:center">
            <div class="ss-clock-body" style="align-items:center">
              <div class="ss-clock-time"><span data-field="clock-hm">${cs.hh}:${cs.mm}</span>${secSpan}</div>
              ${dateText ? `<div class="ss-clock-date" data-field="clock-date">${dateText}</div>` : ''}
            </div>
          </div>`;
      }

      if (variant === 'compact') {
        return `
          <div class="ss-card-inner">
            <div class="ss-header">
              <div class="ss-label"><span class="ss-dot"></span><span data-field="clock-date">${dateText || title}</span></div>
              ${cs.showAmPm ? `<span class="ss-pill" data-field="clock-ampm">${cs.ampm}</span>` : ''}
            </div>
            <div class="ss-big-stat">
              <div class="ss-big-value"><span data-field="clock-hm">${cs.hh}:${cs.mm}</span>${secSpan}</div>
            </div>
          </div>`;
      }

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            ${cs.showAmPm ? `<span class="ss-pill" data-field="clock-ampm">${cs.ampm}</span>` : ''}
          </div>
          <div class="ss-clock-body">
            <div class="ss-clock-time"><span data-field="clock-hm">${cs.hh}:${cs.mm}</span>${secSpan}</div>
            ${dateText ? `<div class="ss-clock-date" data-field="clock-date">${dateText}</div>` : ''}
          </div>
        </div>`;
    }

    case 'weather': {
      const vm = getWeatherViewModel(widget, snap, config);
      const pillHtml = vm.pillText ? `<span class="ss-pill" data-field="w-pill">${escapeHtml(vm.pillText)}</span>` : '';
      const glowHtml = vm.showGlow ? `<div class="ss-weather-glow" data-field="w-glow" style="--w-weather-tint:${vm.tint}"></div>` : '';
      const hiLoHtml = vm.showHiLo
        ? `<div class="ss-weather-hilo" data-field="w-hilo"><span class="ss-weather-hi">↑${escapeHtml(vm.hiShort)}</span><span class="ss-weather-lo">↓${escapeHtml(vm.loShort)}</span></div>`
        : '';

      if (variant === 'list') {
        const maxDays = Math.max(2, Math.min(4, Number(opts.maxItems || 3)));
        return `
          ${glowHtml}
          <div class="ss-card-inner">
            <div class="ss-header">
              <div class="ss-label"><span class="ss-dot"></span><span data-field="w-city">${escapeHtml(vm.city)}</span></div>
              ${pillHtml}
            </div>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding-bottom:4px;border-bottom:1px solid rgba(255,255,255,0.06)">
              <div style="display:flex;align-items:center;gap:8px">
                <div class="ss-weather-ico" style="width:26px;height:26px" data-field="w-icon">${weatherIconSvg(vm.code, vm.isDay)}</div>
                <strong style="font-size:1.25em;font-variant-numeric:tabular-nums" data-field="w-temp">${escapeHtml(vm.temp)}</strong>
                <span class="ss-subtext" data-field="w-cond">${escapeHtml(vm.cond)}</span>
              </div>
              ${vm.showFeels ? `<span class="ss-weather-feels" data-field="w-feels">Feels ${escapeHtml(vm.feelsVal)}</span>` : ''}
            </div>
            <div data-field="w-forecast" style="flex:1;min-height:0;display:flex">${renderWeatherForecastRows(vm, maxDays)}</div>
          </div>`;
      }

      if (variant === 'bar') {
        return `
          ${glowHtml}
          <div class="ss-card-inner">
            <div class="ss-header">
              <div class="ss-label"><span class="ss-dot"></span><span data-field="w-city">${escapeHtml(vm.city)}</span></div>
              ${pillHtml}
            </div>
            <div class="ss-weather-main" style="flex:0 1 auto">
              <div class="ss-weather-primary">
                <div class="ss-weather-ico" style="width:34px;height:34px" data-field="w-icon">${weatherIconSvg(vm.code, vm.isDay)}</div>
                <div class="ss-weather-temp" data-field="w-temp">${escapeHtml(vm.temp)}</div>
              </div>
              <div class="ss-weather-side">
                <div class="ss-weather-cond" data-field="w-cond">${escapeHtml(vm.cond)}</div>
                ${vm.showFeels ? `<div class="ss-weather-feels" data-field="w-feels">Feels ${escapeHtml(vm.feelsVal)}</div>` : ''}
              </div>
            </div>
            ${vm.showHiLo ? `
              <div class="ss-weather-range-wrap">
                <div class="ss-weather-range-row">
                  <span class="ss-weather-lo" data-field="w-lo">↓${escapeHtml(vm.loShort)}</span>
                  <div class="ss-weather-range-track">
                    <div class="ss-weather-range-dot" data-field="w-rdot" style="left:${vm.rangePct.toFixed(1)}%"></div>
                  </div>
                  <span class="ss-weather-hi" data-field="w-hi">↑${escapeHtml(vm.hiShort)}</span>
                </div>
              </div>` : ''}
            ${vm.showExtra ? `
              <div class="ss-meta-row">
                <div class="ss-meta-item"><span>Humidity</span><strong data-field="w-hum">${escapeHtml(vm.hum)}</strong></div>
                <div class="ss-meta-item"><span>Wind</span><strong data-field="w-wind">${escapeHtml(vm.wind)}</strong></div>
                <div class="ss-meta-item" style="text-align:right"><span>Rain</span><strong data-field="w-rain">${escapeHtml(vm.precip)}</strong></div>
              </div>` : ''}
          </div>`;
      }

      if (variant === 'hero') {
        return `
          ${glowHtml}
          <div class="ss-card-inner">
            <div class="ss-header">
              <div class="ss-label"><span class="ss-dot"></span><span data-field="w-city">${escapeHtml(vm.city)}</span></div>
              ${pillHtml}
            </div>
            <div class="ss-weather-main">
              <div class="ss-weather-primary">
                <div class="ss-weather-ico" data-field="w-icon">${weatherIconSvg(vm.code, vm.isDay)}</div>
                <div class="ss-weather-temp" data-field="w-temp">${escapeHtml(vm.temp)}</div>
              </div>
              <div class="ss-weather-side">
                <div class="ss-weather-cond" data-field="w-cond">${escapeHtml(vm.cond)}</div>
                ${vm.showFeels ? `<div class="ss-weather-feels" data-field="w-feels">Feels ${escapeHtml(vm.feelsVal)}</div>` : ''}
                ${hiLoHtml}
              </div>
            </div>
            ${vm.showExtra ? `
              <div class="ss-weather-chips">
                <div class="ss-weather-chip"><span>Hum</span><strong data-field="w-hum">${escapeHtml(vm.hum)}</strong></div>
                <div class="ss-weather-chip"><span>Wind</span><strong data-field="w-wind">${escapeHtml(vm.wind)}</strong></div>
                <div class="ss-weather-chip"><span>Rain</span><strong data-field="w-rain">${escapeHtml(vm.precip)}</strong></div>
              </div>` : ''}
          </div>`;
      }

      // 'compact' (Balanced Split Card)
      return `
        ${glowHtml}
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span><span data-field="w-city">${escapeHtml(vm.city)}</span></div>
            ${pillHtml}
          </div>
          <div class="ss-weather-main">
            <div class="ss-weather-primary">
              <div class="ss-weather-ico" data-field="w-icon">${weatherIconSvg(vm.code, vm.isDay)}</div>
              <div class="ss-weather-temp" data-field="w-temp">${escapeHtml(vm.temp)}</div>
            </div>
            <div class="ss-weather-side">
              <div class="ss-weather-cond" data-field="w-cond">${escapeHtml(vm.cond)}</div>
              ${vm.showFeels ? `<div class="ss-weather-feels" data-field="w-feels">Feels ${escapeHtml(vm.feelsVal)}</div>` : ''}
              ${hiLoHtml}
            </div>
          </div>
          ${vm.showExtra ? `
            <div class="ss-meta-row">
              <div class="ss-meta-item"><span>Feels</span><strong data-field="w-feels-foot">${escapeHtml(vm.feelsVal)}</strong></div>
              <div class="ss-meta-item"><span>Wind</span><strong data-field="w-wind">${escapeHtml(vm.wind)}</strong></div>
              <div class="ss-meta-item" style="text-align:right"><span>Rain</span><strong data-field="w-rain">${escapeHtml(vm.precip)}</strong></div>
            </div>` : ''}
        </div>`;
    }

    case 'cpu': {
      const cpu = snap?.cpu || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const load = pOv.active ? pOv.pct : Math.round(cpu.loadPercent ?? 0);
      const dispVal = pOv.active ? pOv.dispVal : formatNumPrecision(load, opts.decimals || '0');
      const dispUnit = pOv.active ? escapeHtml(pOv.unit) : '%';
      const sparkVals = pOv.active ? getConvertedRawHistory(history, pOv.sensor, unit) : history.get('cpu');
      const sparkMax = pOv.active ? pOv.max : 100;
      const shortName = customSub || escapeHtml(pOv.active ? pOv.label : (cpu.name || 'CPU').replace(/AMD |Intel Core /gi, ''));
      const clockStr = fmtClock(cpu.clockMhz);
      const powerStr = cpu.powerWatts ? `${Math.round(cpu.powerWatts)} W` : `${cpu.coreCount || 0} Threads`;
      const leftLbl = escapeHtml(opts.metaLeftLabel || 'Clock');
      const rightLbl = escapeHtml(opts.metaRightLabel || 'Power');

      let body = '';
      if (variant === 'sparkline') {
        body = `
          <div class="ss-big-stat">
            <div class="ss-big-value"><span data-field="main-val">${dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
            <span class="ss-subtext" data-field="sub-text">${shortName}</span>
          </div>
          <div class="ss-spark-wrap">${buildSparklineSvg(sparkVals, sparkMax, accent, gradId)}</div>`;
      } else if (variant === 'bar') {
        body = `
          <div class="ss-big-stat">
            <div class="ss-big-value"><span data-field="main-val">${dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
            <span class="ss-subtext" data-field="sub-text">${shortName}</span>
          </div>
          ${buildSegmentedBar(load)}`;
      } else if (variant === 'compact') {
        body = `
          <div class="ss-big-stat">
            <div class="ss-big-value"><span data-field="main-val">${dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
            <div style="text-align:right">
              <div class="ss-subtext" style="font-weight:600;color:var(--ss-text)" data-field="sub-text">${shortName}</div>
              <div class="ss-subtext">${cpu.coreCount || 0} Threads</div>
            </div>
          </div>`;
      } else {
        body = buildRingMarkup(load, dispVal, dispUnit, shortName, accent, gradId);
      }

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill ${tempPillClass(cpu.tempC)}" data-field="temp-pill">${fmtTemp(cpu.tempC, unit)}</span>
          </div>
          ${body}
          ${buildSubBarMarkup(widget, snap, config)}
          <div class="ss-meta-row">
            <div class="ss-meta-item"><span>${leftLbl}</span><strong data-field="meta-left">${clockStr}</strong></div>
            <div class="ss-meta-item" style="text-align:right"><span>${rightLbl}</span><strong data-field="meta-right">${powerStr}</strong></div>
          </div>
        </div>`;
    }

    case 'gpu': {
      const gpu = snap?.gpu || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const load = pOv.active ? pOv.pct : Math.round(gpu.loadPercent ?? 0);
      const dispVal = pOv.active ? pOv.dispVal : formatNumPrecision(load, opts.decimals || '0');
      const dispUnit = pOv.active ? escapeHtml(pOv.unit) : '%';
      const sparkVals = pOv.active ? getConvertedRawHistory(history, pOv.sensor, unit) : history.get('gpu');
      const sparkMax = pOv.active ? pOv.max : 100;
      const vramUsedGb = ((gpu.vramUsedMb || 0) / 1024).toFixed(1);
      const vramTotalGb = ((gpu.vramTotalMb || 0) / 1024).toFixed(0);
      const vramStr = gpu.vramTotalMb ? `${vramUsedGb}/${vramTotalGb} GB` : '--';
      const powerStr = gpu.powerWatts ? `${Math.round(gpu.powerWatts)} W` : fmtClock(gpu.coreClockMhz);
      const shortName = customSub || escapeHtml(pOv.active ? pOv.label : (gpu.name || 'GPU'));
      const leftLbl = escapeHtml(opts.metaLeftLabel || 'VRAM');
      const rightLbl = escapeHtml(opts.metaRightLabel || 'Power');

      let body = '';
      if (variant === 'sparkline') {
        body = `
          <div class="ss-big-stat">
            <div class="ss-big-value"><span data-field="main-val">${dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
            <span class="ss-subtext" data-field="sub-text">${shortName}</span>
          </div>
          <div class="ss-spark-wrap">${buildSparklineSvg(sparkVals, sparkMax, accent, gradId)}</div>`;
      } else if (variant === 'bar') {
        body = `
          <div class="ss-big-stat">
            <div class="ss-big-value"><span data-field="main-val">${dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
            <span class="ss-subtext" data-field="sub-text">${shortName}</span>
          </div>
          ${buildSegmentedBar(load)}`;
      } else if (variant === 'compact') {
        body = `
          <div class="ss-big-stat">
            <div class="ss-big-value"><span data-field="main-val">${dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
            <div style="text-align:right">
              <div class="ss-subtext" style="font-weight:600;color:var(--ss-text)" data-field="sub-text">${shortName}</div>
              <div class="ss-subtext" data-field="gpu-clk">${fmtClock(gpu.coreClockMhz)}</div>
            </div>
          </div>`;
      } else {
        body = buildRingMarkup(load, dispVal, dispUnit, shortName, accent, gradId);
      }

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill ${tempPillClass(gpu.tempC)}" data-field="temp-pill">${fmtTemp(gpu.tempC, unit)}</span>
          </div>
          ${body}
          ${buildSubBarMarkup(widget, snap, config)}
          <div class="ss-meta-row">
            <div class="ss-meta-item"><span>${leftLbl}</span><strong data-field="meta-left">${vramStr}</strong></div>
            <div class="ss-meta-item" style="text-align:right"><span>${rightLbl}</span><strong data-field="meta-right">${powerStr}</strong></div>
          </div>
        </div>`;
    }

    case 'cpu_cores': {
      const cpu = snap?.cpu || {};
      const cores = (cpu.coreLoads || []).slice(0, 16);
      const count = cores.length || Math.min(12, cpu.coreCount || 8);
      const avg = Math.round(cpu.loadPercent ?? 0);
      const values = cores.length
        ? cores
        : Array.from({ length: count }, (_, i) => Math.max(4, Math.min(100, avg + Math.sin(i * 1.7 + avg) * 14)));

      const body = variant === 'compact'
        ? `<div class="ss-list-rows">
             <div class="ss-list-row"><span class="ss-list-name">${escapeHtml(opts.metaLeftLabel || 'Active Cores')}</span><span class="ss-list-val" data-field="cores-cnt">${cpu.coreCount || count}</span></div>
             <div class="ss-list-row"><span class="ss-list-name">${escapeHtml(opts.metaRightLabel || 'Peak Clock')}</span><span class="ss-list-val" data-field="cores-clk">${fmtClock(cpu.clockMhz)}</span></div>
           </div>`
        : `<div class="ss-core-grid" data-core-grid>
             ${values.map((v, idx) => `
               <div class="ss-core-col">
                 <div class="ss-core-bar" data-core-idx="${idx}" style="height:${Math.max(10, Math.round(v))}%"></div>
               </div>`).join('')}
           </div>`;

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill" data-field="cores-pill">${fmtClock(cpu.clockMhz)}</span>
          </div>
          ${body}
        </div>`;
    }

    case 'vram': {
      const gpu = snap?.gpu || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const usedGb = pOv.active ? pOv.dispVal : formatNumPrecision((gpu.vramUsedMb || 0) / 1024, opts.decimals || '1');
      const totalGb = ((gpu.vramTotalMb || 0) / 1024).toFixed(0);
      const pct = pOv.active ? pOv.pct : (gpu.vramTotalMb > 0 ? Math.round((gpu.vramUsedMb / gpu.vramTotalMb) * 100) : 0);
      const dispUnit = pOv.active ? escapeHtml(pOv.unit) : 'GB';

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill" data-field="vram-pill">${Math.round(pct)}%</span>
          </div>
          ${variant === 'ring'
            ? buildRingMarkup(pct, usedGb, dispUnit, customSub || (pOv.active ? escapeHtml(pOv.label) : `of ${totalGb} GB`), accent, gradId)
            : variant === 'bar'
              ? `<div class="ss-big-stat">
                   <div class="ss-big-value"><span data-field="main-val">${usedGb}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
                   <span class="ss-subtext" data-field="vram-memclk">${escapeHtml(opts.metaLeftLabel || 'Mem')} ${fmtClock(gpu.memoryClockMhz)}</span>
                 </div>
                 <div class="ss-bar-track"><div class="ss-bar-fill" data-bar-fill="main" style="width:${pct}%"></div></div>`
              : `<div class="ss-big-stat">
                   <div class="ss-big-value"><span data-field="main-val">${usedGb}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
                   <div style="text-align:right">
                     <div class="ss-subtext" data-field="vram-hot">HotSpot ${fmtTemp(gpu.hotSpotTempC, unit)}</div>
                     <div class="ss-subtext" data-field="vram-clk">${escapeHtml(opts.metaRightLabel || 'Core')} ${fmtClock(gpu.coreClockMhz)}</div>
                   </div>
                 </div>`}
          ${buildSubBarMarkup(widget, snap, config)}
        </div>`;
    }

    case 'ram': {
      const mem = snap?.memory || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const pct = pOv.active ? pOv.pct : Math.round(mem.loadPercent ?? 0);
      const used = pOv.active ? pOv.dispVal : formatNumPrecision(mem.usedGb ?? 0, opts.decimals || '1');
      const dispUnit = pOv.active ? escapeHtml(pOv.unit) : 'GB';
      const total = (mem.totalGb ?? 0).toFixed(0);
      const free = Math.max(0, (mem.totalGb ?? 0) - (mem.usedGb ?? 0)).toFixed(1);
      const freeSuffix = escapeHtml(opts.freeSuffix || 'free');
      const totalPrefix = escapeHtml(opts.totalPrefix || 'Total');

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill" data-field="ram-pill">${Math.round(pct)}%</span>
          </div>
          ${variant === 'ring'
            ? buildRingMarkup(pct, used, dispUnit, customSub || (pOv.active ? escapeHtml(pOv.label) : `of ${total} GB`), accent, gradId)
            : variant === 'bar'
              ? `<div class="ss-big-stat">
                   <div class="ss-big-value"><span data-field="main-val">${used}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
                   <span class="ss-subtext" data-field="ram-free">${free} GB ${freeSuffix}</span>
                 </div>
                 ${buildSegmentedBar(pct)}`
              : `<div class="ss-big-stat">
                   <div class="ss-big-value"><span data-field="main-val">${used}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
                   <div style="text-align:right">
                     <div class="ss-subtext" data-field="ram-tot">${totalPrefix} ${total} GB</div>
                     <div class="ss-subtext" data-field="ram-free">${free} GB ${freeSuffix}</div>
                   </div>
                 </div>`}
          ${buildSubBarMarkup(widget, snap, config)}
        </div>`;
    }

    case 'temps': {
      const rows = [
        { key: 'cpu', label: opts.temp1Label || 'CPU', val: snap?.cpu?.tempC },
        { key: 'gpu', label: opts.temp2Label || 'GPU', val: snap?.gpu?.tempC },
        { key: 'hot', label: opts.temp3Label || 'HotSpot', val: snap?.gpu?.hotSpotTempC },
        { key: 'nvme', label: opts.temp4Label || 'NVMe', val: (snap?.storage || []).find(d => d.tempC > 0)?.tempC }
      ];

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            ${opts.pillSensorId && opts.pillSensorId !== 'auto' ? '<span class="ss-pill" data-field="temp-pill">--</span>' : ''}
          </div>
          ${variant === 'bar'
            ? `<div class="ss-list-rows">
                 ${rows.map(r => {
                   const pct = r.val > 0 ? Math.min(100, Math.round((r.val / 95) * 100)) : 0;
                   return `
                     <div style="display:flex;flex-direction:column;gap:3px">
                       <div class="ss-list-row">
                         <span class="ss-list-name">${escapeHtml(r.label)}</span>
                         <span class="ss-list-val" data-field="t-${r.key}">${fmtTemp(r.val, unit)}</span>
                       </div>
                       <div class="ss-bar-track" style="height:4px"><div class="ss-bar-fill" data-bar-fill="t-${r.key}" style="width:${pct}%"></div></div>
                     </div>`;
                 }).join('')}
               </div>`
            : `<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;flex:1;align-items:center">
                 ${rows.map(r => `
                   <div class="ss-list-row" style="padding:5px 8px;border-radius:8px;background:rgba(255,255,255,0.04)">
                     <span style="color:var(--ss-muted)">${escapeHtml(r.label)}</span>
                     <span class="ss-pill ${tempPillClass(r.val)}" data-field="t-${r.key}" style="padding:1px 6px">${fmtTemp(r.val, unit)}</span>
                   </div>`).join('')}
               </div>`}
        </div>`;
    }

    case 'power': {
      const pOv = getPrimaryOverride(widget, snap, config);
      const cpuW = snap?.cpu?.powerWatts || 0;
      const gpuW = snap?.gpu?.powerWatts || 0;
      const totalW = Math.round(cpuW + gpuW);
      const dispVal = pOv.active ? pOv.dispVal : (totalW > 0 ? formatNumPrecision(totalW, opts.decimals || '0') : '--');
      const dispUnit = pOv.active ? escapeHtml(pOv.unit) : 'W';
      const pct = pOv.active ? pOv.pct : Math.min(100, Math.round((totalW / 600) * 100));
      const leftLbl = escapeHtml(opts.metaLeftLabel || 'CPU');
      const rightLbl = escapeHtml(opts.metaRightLabel || 'GPU');

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill" data-field="pwr-pill">${totalW > 0 ? 'Active' : 'Idle'}</span>
          </div>
          <div class="ss-big-stat">
            <div class="ss-big-value"><span data-field="main-val">${dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${dispUnit}</span></div>
            <div style="text-align:right">
              <div class="ss-subtext" data-field="pwr-cpu">${leftLbl} ${cpuW > 0 ? `${Math.round(cpuW)}W` : '--'}</div>
              <div class="ss-subtext" data-field="pwr-gpu">${rightLbl} ${gpuW > 0 ? `${Math.round(gpuW)}W` : '--'}</div>
            </div>
          </div>
          ${variant === 'bar' ? `<div class="ss-bar-track"><div class="ss-bar-fill" data-bar-fill="main" style="width:${pct}%"></div></div>` : ''}
          ${buildSubBarMarkup(widget, snap, config)}
        </div>`;
    }

    case 'fans':
      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill" data-field="fan-count">0 active</span>
          </div>
          <div class="ss-list-rows" data-field="fan-list"></div>
        </div>`;

    case 'network': {
      const net = snap?.network || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const isMB = opts.netUnit === 'MBs';
      const factor = isMB ? 0.125 : 1;
      const unitTxt = isMB ? 'MB/s' : 'Mbps';
      const down = ((net.downloadMbps ?? 0) * factor).toFixed(isMB ? 2 : 1);
      const up = ((net.uploadMbps ?? 0) * factor).toFixed(isMB ? 2 : 1);
      const downPct = pOv.active ? pOv.pct : Math.min(100, Math.round(((net.downloadMbps ?? 0) / 100) * 100));
      const leftLbl = escapeHtml(opts.metaLeftLabel || '↓ Download');
      const rightLbl = escapeHtml(opts.metaRightLabel || '↑ Upload');

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill ${net.isConnected ? 'cool' : ''}" data-field="net-pill">${net.isConnected ? 'Online' : 'Offline'}</span>
          </div>
          ${pOv.active
            ? `<div class="ss-big-stat">
                 <div class="ss-big-value"><span data-field="main-val">${pOv.dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${escapeHtml(pOv.unit)}</span></div>
                 <span class="ss-subtext" data-field="sub-text">${customSub || escapeHtml(pOv.label)}</span>
               </div>`
            : ''}
          ${variant === 'sparkline'
            ? `<div class="ss-spark-wrap">${pOv.active
                ? buildSparklineSvg(getConvertedRawHistory(history, pOv.sensor, unit), pOv.max, accent, gradId)
                : buildSparklineSvg(history.get('netDown'), 25, accent, gradId, history.get('netUp'), 'var(--ss-secondary)')}</div>`
            : variant === 'bar'
              ? `<div class="ss-bar-track"><div class="ss-bar-fill" data-bar-fill="main" style="width:${Math.max(4, downPct)}%"></div></div>`
              : ''}
          ${buildSubBarMarkup(widget, snap, config)}
          <div class="ss-meta-row" style="border-top:none;padding-top:0">
            <div class="ss-meta-item"><span>${leftLbl}</span><strong data-field="net-down">${down} ${unitTxt}</strong></div>
            <div class="ss-meta-item" style="text-align:right"><span>${rightLbl}</span><strong data-field="net-up">${up} ${unitTxt}</strong></div>
          </div>
        </div>`;
    }

    case 'storage':
      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            ${opts.pillSensorId && opts.pillSensorId !== 'auto' ? '<span class="ss-pill" data-field="temp-pill">--</span>' : ''}
          </div>
          <div class="ss-list-rows" data-field="drive-list"></div>
        </div>`;

    case 'media': {
      const showTouch = config?.touchMediaControls !== false && !config?.displayClickThrough;
      const idleTitle = escapeHtml(opts.idleTitle || 'Nothing Playing');
      const idleSub = escapeHtml(opts.idleSub || 'Start Spotify or browser media');
      return `
        <div class="ss-media-backdrop" data-field="media-bg" style="display:none"></div>
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label">
              <span class="ss-dot"></span>
              <span class="ss-eq-bars" data-field="media-eq" style="display:none"><span></span><span></span><span></span></span>
              <span data-field="media-app">${title}</span>
            </div>
            <span class="ss-pill" data-field="media-dur" style="display:none"></span>
          </div>
          <div class="ss-media-row">
            <div data-field="media-art-wrap">
              <div class="ss-media-art-placeholder">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
                </svg>
              </div>
            </div>
            <div class="ss-media-info">
              <div class="ss-media-title" data-field="media-title">${idleTitle}</div>
              <div class="ss-media-artist" data-field="media-artist">${idleSub}</div>
            </div>
            ${showTouch ? `
              <div class="ss-media-controls" data-field="media-touch">
                <button class="ss-media-btn" data-media-action="previous" title="Previous">⏮</button>
                <button class="ss-media-btn" data-media-action="playPause" data-field="media-pp-btn" title="Play/Pause">⏯</button>
                <button class="ss-media-btn" data-media-action="next" title="Next">⏭</button>
              </div>` : ''}
          </div>
          <div class="ss-bar-track" style="height:4px">
            <div class="ss-bar-fill" data-bar-fill="media" style="width:0%"></div>
          </div>
        </div>`;
    }

    case 'audio_viz': {
      const audio = snap?.audio;
      const bands = Array.isArray(audio?.bands) && audio.bands.length ? audio.bands : new Array(24).fill(0);
      const requested = Number(opts.barCount || 0);
      const count = requested > 0 ? Math.min(24, Math.max(6, requested)) : (variant === 'compact' ? 12 : 24);
      const mirrorCls = opts.barMirror === 'true' ? ' is-mirrored' : '';
      const sharpCls = opts.barShape === 'sharp' ? ' is-sharp' : '';
      const flowLabel = audio?.isCapturing ? `${escapeHtml(audio.flow || 'Output')}` : 'Idle';
      const subLabel = customSub || (audio?.deviceName ? escapeHtml(audio.deviceName) : '');
      const bars = Array.from({ length: count }, (_, i) => {
        const bandIdx = Math.min(bands.length - 1, Math.floor((i * bands.length) / count));
        const val = Math.max(0, Math.min(1, bands[bandIdx] || 0));
        return `<div class="ss-viz-bar" data-band="${bandIdx}" style="height:${Math.max(6, Math.round(val * 100))}%;opacity:${(0.35 + val * 0.65).toFixed(2)}"></div>`;
      }).join('');

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill ${audio?.peakLevel > 0.05 ? 'cool' : ''}" data-field="audio-pill">${flowLabel}</span>
          </div>
          <div class="ss-viz-bars${mirrorCls}${sharpCls}">${bars}</div>
          ${subLabel && variant !== 'compact' ? `<div class="ss-audio-dev" data-field="audio-dev">${subLabel}</div>` : ''}
        </div>`;
    }

    case 'notifications':
      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            <span class="ss-pill" data-field="notif-total">0</span>
          </div>
          <div data-field="notif-body" style="flex:1;min-height:0;display:flex;flex-direction:column"></div>
        </div>`;

    case 'sysinfo': {
      const host = escapeHtml(customSub || snap?.hostname || 'PC');
      const up = escapeHtml(snap?.uptimeFormatted || '0m');
      const upPrefix = escapeHtml(opts.uptimePrefix || 'Uptime');
      const elevated = snap?.IsElevated ?? snap?.isElevated;
      return `
        <div class="ss-card-inner" style="flex-direction:row;align-items:center;justify-content:space-between">
          <div style="display:flex;align-items:center;gap:8px;min-width:0">
            <span class="ss-dot"></span>
            <strong class="ss-sys-host" data-field="sys-host">${host}</strong>
            <span class="ss-sys-up" data-field="sys-up">${upPrefix} ${up}</span>
          </div>
          <span class="ss-pill ${elevated ? 'cool' : ''}" data-field="sys-elev">${elevated ? 'Full Sensors' : 'Standard Mode'}</span>
        </div>`;
    }

    case 'badge': {
      const cpuShort = (snap?.cpu?.name || 'CPU').replace(/AMD |Intel Core /gi, '');
      const gpuShort = snap?.gpu?.name || 'GPU';
      const rightText = customSub || `${escapeHtml(cpuShort)} · ${escapeHtml(gpuShort)}`;
      return `
        <div class="ss-card-inner" style="justify-content:center">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div class="ss-badge-title">
              <span class="ss-dot" style="display:inline-block;margin-right:8px;vertical-align:middle"></span>${title}
            </div>
            ${variant === 'hero' || customSub ? `<span class="ss-pill" data-field="badge-sub">${rightText}</span>` : ''}
          </div>
        </div>`;
    }

    case 'sensor': {
      const sid = opts.primarySensorId || widget.customSensorId;
      const target = (snap?.rawSensors || []).find(s => s.id === sid) || (snap?.rawSensors || [])[0];
      const f = formatRawForDisplay(target, unit, opts.decimals);
      const sensorName = customSub || (target ? escapeHtml(`${target.hardware} · ${target.name}`) : 'Select sensor in Studio');
      const maxVal = inferSensorMax(target, opts.primaryMax, unit);
      const pct = Math.max(0, Math.min(100, (f.val / Math.max(0.01, maxVal)) * 100));

      return `
        <div class="ss-card-inner">
          <div class="ss-header">
            <div class="ss-label"><span class="ss-dot"></span>${title}</div>
            ${opts.pillSensorId && opts.pillSensorId !== 'auto' ? `<span class="ss-pill" data-field="temp-pill">--</span>` : ''}
          </div>
          ${variant === 'ring'
            ? buildRingMarkup(pct, f.dispVal, escapeHtml(f.unit), sensorName, accent, gradId)
            : variant === 'sparkline'
              ? `<div class="ss-big-stat"><div class="ss-big-value"><span data-field="main-val">${f.dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${escapeHtml(f.unit)}</span></div></div>
                 <div class="ss-spark-wrap">${buildSparklineSvg(getConvertedRawHistory(history, target, unit), maxVal, accent, gradId)}</div>`
              : variant === 'bar'
                ? `<div class="ss-big-stat"><div class="ss-big-value"><span data-field="main-val">${f.dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${escapeHtml(f.unit)}</span></div></div>
                   <div class="ss-bar-track"><div class="ss-bar-fill" data-bar-fill="main" style="width:${pct.toFixed(1)}%"></div></div>`
                : `<div class="ss-big-stat"><div class="ss-big-value"><span data-field="main-val">${f.dispVal}</span><span class="ss-ring-unit" data-field="main-unit">${escapeHtml(f.unit)}</span></div></div>
                   <div class="ss-subtext" data-field="sub-text">${sensorName}</div>`}
          ${buildSubBarMarkup(widget, snap, config)}
        </div>`;
    }

    case 'divider':
      return `
        <div class="ss-card-inner" style="justify-content:center">
          <div class="ss-label ss-div-title">
            <span class="ss-dot"></span>${title}
          </div>
        </div>`;

    default:
      return `<div class="ss-card-inner"><div class="ss-label">${title}</div></div>`;
  }
}

export function patchWidgetSlowFields(cardEl, widget, snap, config, history) {
  const unit = config?.temperatureUnit || 'C';
  const weatherUnit = config?.weatherTemperatureUnit || unit;
  const clockFmt = config?.clockFormat || '24h';
  const variant = widget.variant || 'ring';
  const customSub = widget.customSubtext || '';
  const opts = widget.options || {};
  const accent = 'var(--w-accent, var(--ss-accent))';

  switch (widget.type) {
    case 'clock': {
      const cs = getClockState(widget, config);
      setText(cardEl, 'clock-hm', `${cs.hh}:${cs.mm}`);
      setText(cardEl, 'clock-s', cs.ss);
      setText(cardEl, 'clock-date', customSub || cs.dateStr || '');
      setText(cardEl, 'clock-ampm', cs.ampm);
      patchClockHandsFast(cardEl, widget, config);
      break;
    }

    case 'weather': {
      const vm = getWeatherViewModel(widget, snap, config);
      setText(cardEl, 'w-city', vm.city);
      setText(cardEl, 'w-temp', vm.temp);
      setText(cardEl, 'w-cond', vm.cond);
      setText(cardEl, 'w-feels', `Feels ${vm.feelsVal}`);
      setText(cardEl, 'w-feels-foot', vm.feelsVal);
      setText(cardEl, 'w-hum', vm.hum);
      setText(cardEl, 'w-wind', vm.wind);
      setText(cardEl, 'w-rain', vm.precip);
      setText(cardEl, 'w-pill', vm.pillText);
      setText(cardEl, 'w-lo', `↓${vm.loShort}`);
      setText(cardEl, 'w-hi', `↑${vm.hiShort}`);

      const hiLoEl = cardEl.querySelector('[data-field="w-hilo"]');
      if (hiLoEl) {
        const hiEl = hiLoEl.querySelector('.ss-weather-hi');
        const loEl = hiLoEl.querySelector('.ss-weather-lo');
        if (hiEl) hiEl.textContent = `↑${vm.hiShort}`;
        if (loEl) loEl.textContent = `↓${vm.loShort}`;
      }

      const glowEl = cardEl.querySelector('[data-field="w-glow"]');
      if (glowEl) glowEl.style.setProperty('--w-weather-tint', vm.tint);

      const dotEl = cardEl.querySelector('[data-field="w-rdot"]');
      if (dotEl) dotEl.style.left = `${vm.rangePct.toFixed(1)}%`;

      const iconKey = `${vm.code}|${vm.isDay ? 1 : 0}`;
      if (cardEl.dataset.wCode !== iconKey) {
        cardEl.dataset.wCode = iconKey;
        const iconWrap = cardEl.querySelector('[data-field="w-icon"]');
        if (iconWrap) iconWrap.innerHTML = weatherIconSvg(vm.code, vm.isDay);
      }

      if (variant === 'list') {
        const maxDays = Math.max(2, Math.min(4, Number(opts.maxItems || 3)));
        const fKey = JSON.stringify((vm.forecast || []).slice(0, maxDays)) + `|${vm.weatherUnit}`;
        if (cardEl.dataset.wForecastKey !== fKey) {
          cardEl.dataset.wForecastKey = fKey;
          const fWrap = cardEl.querySelector('[data-field="w-forecast"]');
          if (fWrap) fWrap.innerHTML = renderWeatherForecastRows(vm, maxDays);
        }
      }
      break;
    }

    case 'cpu': {
      const cpu = snap?.cpu || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const pill = cardEl.querySelector('[data-field="temp-pill"]');
      if (pill && !patchPillOverride(cardEl, widget, snap, config)) {
        pill.textContent = fmtTemp(cpu.tempC, unit);
        pill.className = `ss-pill ${tempPillClass(cpu.tempC)}`;
      }
      setText(cardEl, 'sub-text', customSub || (pOv.active ? pOv.label : (cpu.name || 'CPU').replace(/AMD |Intel Core /gi, '')));
      if (pOv.active) setText(cardEl, 'main-unit', pOv.unit);
      setText(cardEl, 'meta-left', fmtClock(cpu.clockMhz));
      setText(cardEl, 'meta-right', cpu.powerWatts ? `${Math.round(cpu.powerWatts)} W` : `${cpu.coreCount || 0} Threads`);
      if (variant === 'sparkline') {
        const { line1, area1 } = computeSparkPaths(pOv.active ? getConvertedRawHistory(history, pOv.sensor, unit) : history.get('cpu'), pOv.active ? pOv.max : 100);
        cardEl.querySelector('[data-spark-line]')?.setAttribute('d', line1);
        cardEl.querySelector('[data-spark-area]')?.setAttribute('d', area1);
      }
      patchSubBarEl(cardEl, widget, snap, config);
      break;
    }

    case 'gpu': {
      const gpu = snap?.gpu || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const pill = cardEl.querySelector('[data-field="temp-pill"]');
      if (pill && !patchPillOverride(cardEl, widget, snap, config)) {
        pill.textContent = fmtTemp(gpu.tempC, unit);
        pill.className = `ss-pill ${tempPillClass(gpu.tempC)}`;
      }
      const vramUsedGb = ((gpu.vramUsedMb || 0) / 1024).toFixed(1);
      const vramTotalGb = ((gpu.vramTotalMb || 0) / 1024).toFixed(0);
      setText(cardEl, 'sub-text', customSub || (pOv.active ? pOv.label : (gpu.name || 'GPU')));
      if (pOv.active) setText(cardEl, 'main-unit', pOv.unit);
      setText(cardEl, 'gpu-clk', fmtClock(gpu.coreClockMhz));
      setText(cardEl, 'meta-left', gpu.vramTotalMb ? `${vramUsedGb}/${vramTotalGb} GB` : '--');
      setText(cardEl, 'meta-right', gpu.powerWatts ? `${Math.round(gpu.powerWatts)} W` : fmtClock(gpu.coreClockMhz));
      if (variant === 'sparkline') {
        const { line1, area1 } = computeSparkPaths(pOv.active ? getConvertedRawHistory(history, pOv.sensor, unit) : history.get('gpu'), pOv.active ? pOv.max : 100);
        cardEl.querySelector('[data-spark-line]')?.setAttribute('d', line1);
        cardEl.querySelector('[data-spark-area]')?.setAttribute('d', area1);
      }
      patchSubBarEl(cardEl, widget, snap, config);
      break;
    }

    case 'cpu_cores': {
      const cpu = snap?.cpu || {};
      if (!patchPillOverride(cardEl, widget, snap, config)) {
        setText(cardEl, 'cores-pill', fmtClock(cpu.clockMhz));
      }
      setText(cardEl, 'cores-cnt', String(cpu.coreCount || 8));
      setText(cardEl, 'cores-clk', fmtClock(cpu.clockMhz));
      break;
    }

    case 'vram': {
      const gpu = snap?.gpu || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const totalGb = ((gpu.vramTotalMb || 0) / 1024).toFixed(0);
      const leftLbl = opts.metaLeftLabel || 'Mem';
      const rightLbl = opts.metaRightLabel || 'Core';
      setText(cardEl, 'main-unit', pOv.active ? pOv.unit : 'GB');
      if (variant === 'ring') {
        setText(cardEl, 'sub-text', customSub || (pOv.active ? pOv.label : `of ${totalGb} GB`));
      }
      patchPillOverride(cardEl, widget, snap, config);
      setText(cardEl, 'vram-memclk', `${leftLbl} ${fmtClock(gpu.memoryClockMhz)}`);
      setText(cardEl, 'vram-hot', `HotSpot ${fmtTemp(gpu.hotSpotTempC, unit)}`);
      setText(cardEl, 'vram-clk', `${rightLbl} ${fmtClock(gpu.coreClockMhz)}`);
      patchSubBarEl(cardEl, widget, snap, config);
      break;
    }

    case 'ram': {
      const mem = snap?.memory || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      const total = (mem.totalGb ?? 0).toFixed(0);
      const free = Math.max(0, (mem.totalGb ?? 0) - (mem.usedGb ?? 0)).toFixed(1);
      const freeSuffix = opts.freeSuffix || 'free';
      const totalPrefix = opts.totalPrefix || 'Total';
      setText(cardEl, 'main-unit', pOv.active ? pOv.unit : 'GB');
      if (variant === 'ring') {
        setText(cardEl, 'sub-text', customSub || (pOv.active ? pOv.label : `of ${total} GB`));
      }
      patchPillOverride(cardEl, widget, snap, config);
      setText(cardEl, 'ram-tot', `${totalPrefix} ${total} GB`);
      setText(cardEl, 'ram-free', `${free} GB ${freeSuffix}`);
      patchSubBarEl(cardEl, widget, snap, config);
      break;
    }

    case 'temps': {
      const rows = [
        { key: 'cpu', val: snap?.cpu?.tempC },
        { key: 'gpu', val: snap?.gpu?.tempC },
        { key: 'hot', val: snap?.gpu?.hotSpotTempC },
        { key: 'nvme', val: (snap?.storage || []).find(d => d.tempC > 0)?.tempC }
      ];
      for (const r of rows) {
        const el = cardEl.querySelector(`[data-field="t-${r.key}"]`);
        if (el) {
          el.textContent = fmtTemp(r.val, unit);
          if (variant !== 'bar') el.className = `ss-pill ${tempPillClass(r.val)}`;
        }
        const bar = cardEl.querySelector(`[data-bar-fill="t-${r.key}"]`);
        if (bar) {
          const pct = r.val > 0 ? Math.min(100, Math.round((r.val / 95) * 100)) : 0;
          bar.style.width = `${pct}%`;
        }
      }
      break;
    }

    case 'power': {
      const pOv = getPrimaryOverride(widget, snap, config);
      const cpuW = snap?.cpu?.powerWatts || 0;
      const gpuW = snap?.gpu?.powerWatts || 0;
      const totalW = Math.round(cpuW + gpuW);
      const leftLbl = opts.metaLeftLabel || 'CPU';
      const rightLbl = opts.metaRightLabel || 'GPU';
      setText(cardEl, 'main-unit', pOv.active ? pOv.unit : 'W');
      setText(cardEl, 'pwr-pill', totalW > 0 ? 'Active' : 'Idle');
      setText(cardEl, 'pwr-cpu', `${leftLbl} ${cpuW > 0 ? `${Math.round(cpuW)}W` : '--'}`);
      setText(cardEl, 'pwr-gpu', `${rightLbl} ${gpuW > 0 ? `${Math.round(gpuW)}W` : '--'}`);
      break;
    }

    case 'fans': {
      const maxF = Math.max(1, Math.min(8, Number(opts.maxItems || 4)));
      const fans = (snap?.fans || []).slice(0, maxF);
      setText(cardEl, 'fan-count', `${fans.length} active`);
      const sig = `${fans.map(f => f.name).join('|')}|${maxF}|${opts.emptyText || ''}` || (snap?.isElevated ? 'none-elev' : 'none-std');
      const listEl = cardEl.querySelector('[data-field="fan-list"]');
      if (!listEl) break;

      if (cardEl.dataset.fanSig !== sig) {
        cardEl.dataset.fanSig = sig;
        listEl.innerHTML = fans.length
          ? fans.map((f, idx) => {
              const dur = f.rpm > 0 ? Math.max(0.4, Math.min(3.5, 2200 / f.rpm)).toFixed(2) : '0';
              const pct = Math.min(100, Math.round((f.rpm / 2600) * 100));
              return variant === 'bar'
                ? `<div style="display:flex;flex-direction:column;gap:3px">
                     <div class="ss-list-row">
                       <span class="ss-list-name">${escapeHtml(f.name)}</span>
                       <span class="ss-list-val" data-fan-val="${idx}">${Math.round(f.rpm)} RPM</span>
                     </div>
                     <div class="ss-bar-track" style="height:4px"><div class="ss-bar-fill" data-fan-bar="${idx}" style="width:${pct}%"></div></div>
                   </div>`
                : `<div class="ss-list-row">
                     <span style="display:flex;align-items:center;gap:6px;min-width:0">
                       <svg class="ss-fan-icon" data-fan-svg="${idx}" style="--fan-dur:${dur}s;flex-shrink:0" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="${accent}" stroke-width="2">
                         <path d="M12 12c-2-3-6-3-6 0s3 2 6 0Zm0 0c3-2 3-6 0-6s-2 3 0 6Zm0 0c2 3 6 3 6 0s-3-2-6 0Zm0 0c-3 2-3 6 0 6s2-3 0-6Z"/>
                       </svg>
                       <span class="ss-list-name">${escapeHtml(f.name)}</span>
                     </span>
                     <span class="ss-list-val" data-fan-val="${idx}">${Math.round(f.rpm)} RPM</span>
                   </div>`;
            }).join('')
          : `<div class="ss-subtext">${escapeHtml(opts.emptyText || `No fan RPMs exposed${snap?.isElevated ? '' : ' (elevate for SuperIO)'}`)}</div>`;
      } else {
        fans.forEach((f, idx) => {
          const valEl = listEl.querySelector(`[data-fan-val="${idx}"]`);
          if (valEl) valEl.textContent = `${Math.round(f.rpm)} RPM`;
          const barEl = listEl.querySelector(`[data-fan-bar="${idx}"]`);
          if (barEl) barEl.style.width = `${Math.min(100, Math.round((f.rpm / 2600) * 100))}%`;
          const svgEl = listEl.querySelector(`[data-fan-svg="${idx}"]`);
          if (svgEl) {
            const dur = f.rpm > 0 ? Math.max(0.4, Math.min(3.5, 2200 / f.rpm)).toFixed(2) : '0';
            svgEl.style.setProperty('--fan-dur', `${dur}s`);
          }
        });
      }
      break;
    }

    case 'network': {
      const net = snap?.network || {};
      const pOv = getPrimaryOverride(widget, snap, config);
      if (pOv.active) {
        setText(cardEl, 'main-unit', pOv.unit);
        setText(cardEl, 'sub-text', customSub || pOv.label);
      }
      const pill = cardEl.querySelector('[data-field="net-pill"]');
      if (pill) {
        pill.textContent = net.isConnected ? 'Online' : 'Offline';
        pill.className = `ss-pill ${net.isConnected ? 'cool' : ''}`;
      }
      if (variant === 'sparkline') {
        if (pOv.active) {
          const { line1, area1 } = computeSparkPaths(getConvertedRawHistory(history, pOv.sensor, unit), pOv.max);
          cardEl.querySelector('[data-spark-line]')?.setAttribute('d', line1);
          cardEl.querySelector('[data-spark-area]')?.setAttribute('d', area1);
        } else {
          const { line1, area1, line2 } = computeSparkPaths(history.get('netDown'), 25, history.get('netUp'));
          cardEl.querySelector('[data-spark-line]')?.setAttribute('d', line1);
          cardEl.querySelector('[data-spark-area]')?.setAttribute('d', area1);
          cardEl.querySelector('[data-spark-line2]')?.setAttribute('d', line2);
        }
      }
      break;
    }

    case 'storage': {
      const maxD = Math.max(1, Math.min(8, Number(opts.maxItems || 3)));
      const showTemp = opts.showDriveTemp !== 'false';
      const usedMode = opts.storageDisplay === 'used';
      const drives = (snap?.storage || []).slice(0, maxD);
      const sig = `${drives.map(d => d.driveLetter).join('|')}|${maxD}|${showTemp}|${usedMode}`;
      const listEl = cardEl.querySelector('[data-field="drive-list"]');
      if (!listEl) break;

      const formatDrv = (d) => {
        const tempTxt = showTemp && d.tempC > 0 ? ` · ${fmtTemp(d.tempC, unit)}` : '';
        if (variant === 'compact' || usedMode) {
          const usedGb = Math.max(0, Math.round((d.totalGb || 0) - (d.freeGb || 0)));
          return `${usedGb} / ${Math.round(d.totalGb)} GB${tempTxt}`;
        }
        return `${Math.round(d.freeGb)} GB free${tempTxt}`;
      };

      if (cardEl.dataset.driveSig !== sig) {
        cardEl.dataset.driveSig = sig;
        listEl.innerHTML = drives.length
          ? drives.map((d, idx) => variant === 'compact'
              ? `<div class="ss-list-row">
                   <span class="ss-list-name">${escapeHtml(d.driveLetter)} ${escapeHtml(d.name)}</span>
                   <span class="ss-list-val" data-drv-val="${idx}">${formatDrv(d)}</span>
                 </div>`
              : `<div style="display:flex;flex-direction:column;gap:4px">
                   <div class="ss-list-row">
                     <span class="ss-list-name">${escapeHtml(d.driveLetter)} ${escapeHtml(d.name)}</span>
                     <span class="ss-list-val" data-drv-val="${idx}">${formatDrv(d)}</span>
                   </div>
                   <div class="ss-bar-track" style="height:5px">
                     <div class="ss-bar-fill" data-drv-bar="${idx}" style="width:${Math.round(d.usedPercent)}%"></div>
                   </div>
                 </div>`).join('')
          : `<span class="ss-subtext">Scanning drives...</span>`;
      } else {
        drives.forEach((d, idx) => {
          const valEl = listEl.querySelector(`[data-drv-val="${idx}"]`);
          if (valEl) valEl.textContent = formatDrv(d);
          const barEl = listEl.querySelector(`[data-drv-bar="${idx}"]`);
          if (barEl) barEl.style.width = `${Math.round(d.usedPercent)}%`;
        });
      }
      break;
    }

    case 'media': {
      const m = snap?.media;
      const active = Boolean(m?.isActive);
      const trackKey = active ? `${m.title}|${m.artist}|${Boolean(m.thumbnailBase64)}` : 'idle';
      setText(cardEl, 'media-app', active ? (m.appName || widget.title || 'Now Playing') : (widget.title || 'Now Playing'));
      setText(cardEl, 'media-title', active ? m.title : (opts.idleTitle || 'Nothing Playing'));
      setText(cardEl, 'media-artist', active ? (m.artist || m.album || 'Playing') : (opts.idleSub || 'Start Spotify or browser media'));

      const eqEl = cardEl.querySelector('[data-field="media-eq"]');
      if (eqEl) eqEl.style.display = active && m.isPlaying ? 'inline-flex' : 'none';
      const ppBtn = cardEl.querySelector('[data-field="media-pp-btn"]');
      if (ppBtn) ppBtn.textContent = active && m.isPlaying ? '⏸' : '▶';

      const durEl = cardEl.querySelector('[data-field="media-dur"]');
      if (durEl) {
        if (active && m.durationSec > 0) {
          durEl.style.display = '';
          durEl.textContent = `${fmtDuration(m.positionSec)} / ${fmtDuration(m.durationSec)}`;
        } else {
          durEl.style.display = 'none';
        }
      }

      const barEl = cardEl.querySelector('[data-bar-fill="media"]');
      if (barEl) {
        const pct = active && m.durationSec > 0 ? Math.min(100, (m.positionSec / m.durationSec) * 100) : 0;
        barEl.style.width = `${pct.toFixed(1)}%`;
      }

      if (cardEl.dataset.mediaKey !== trackKey) {
        cardEl.dataset.mediaKey = trackKey;
        const bgEl = cardEl.querySelector('[data-field="media-bg"]');
        if (bgEl) {
          if (active && m.thumbnailBase64) {
            bgEl.style.display = '';
            bgEl.style.backgroundImage = `url('${m.thumbnailBase64}')`;
          } else {
            bgEl.style.display = 'none';
            bgEl.style.backgroundImage = 'none';
          }
        }
        const artWrap = cardEl.querySelector('[data-field="media-art-wrap"]');
        if (artWrap) {
          artWrap.innerHTML = active && m.thumbnailBase64
            ? `<img class="ss-media-art" src="${m.thumbnailBase64}" alt=""/>`
            : `<div class="ss-media-art-placeholder">
                 <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                   <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
                 </svg>
               </div>`;
        }
      }
      break;
    }

    case 'audio_viz': {
      updateAudioSpectrumWidget(cardEl, snap?.audio);
      if (snap?.audio?.deviceName && !customSub) {
        setText(cardEl, 'audio-dev', snap.audio.deviceName);
      }
      break;
    }

    case 'notifications': {
      const n = snap?.notifications;
      const apps = n?.apps || [];
      const recent = n?.recent || [];
      const total = n?.totalCount ?? 0;
      const pill = cardEl.querySelector('[data-field="notif-total"]');
      if (pill) {
        pill.textContent = total > 0 ? `${total} new` : (n?.accessStatus === 'Denied' ? 'No Access' : 'Clear');
        pill.className = `ss-pill ${total > 0 ? 'cool' : ''}`;
      }

      const bodyEl = cardEl.querySelector('[data-field="notif-body"]');
      if (!bodyEl) break;

      const sig = JSON.stringify({
        v: variant,
        s: n?.accessStatus,
        a: apps.slice(0, 6).map(x => [x.appName, x.count, x.latestTitle]),
        r: recent.slice(0, 4).map(x => [x.id, x.title])
      });
      if (cardEl.dataset.notifSig === sig) break;
      cardEl.dataset.notifSig = sig;

      if (n?.accessStatus === 'Denied') {
        bodyEl.innerHTML = `<div style="font-size:11.5px;color:var(--ss-muted);margin:auto 0">Grant Notification Access in Windows Privacy Settings.</div>`;
        break;
      }

      if (!apps.length && !recent.length) {
        bodyEl.innerHTML = `<div class="ss-subtext" style="margin:auto 0;text-align:center">${escapeHtml(opts.emptyText || 'All caught up — no unread notifications')}</div>`;
        break;
      }

      const renderIcon = (name, iconBase64, sizeCls = 'ss-notif-icon') => iconBase64
        ? `<img class="${sizeCls}" src="${iconBase64}" alt=""/>`
        : `<div class="ss-notif-icon-fallback">${escapeHtml((name || '?')[0].toUpperCase())}</div>`;

      if (variant === 'list') {
        bodyEl.innerHTML = `
          <div class="ss-notif-feed">
            ${recent.slice(0, 4).map(item => `
              <div class="ss-notif-row">
                <div class="ss-notif-icon-wrap" style="width:28px;height:28px;flex-shrink:0">${renderIcon(item.appName, item.iconBase64)}</div>
                <div style="flex:1;min-width:0">
                  <div class="ss-notif-row-title">${escapeHtml(item.title || item.appName)}</div>
                  <div class="ss-notif-row-sub">${escapeHtml(item.body || item.appName)}</div>
                </div>
                <span style="font-size:10px;color:var(--ss-dim);flex-shrink:0">${formatRelativeTime(item.timestampMs)}</span>
              </div>`).join('')}
          </div>`;
      } else if (variant === 'compact') {
        bodyEl.innerHTML = `
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:auto 0">
            ${apps.slice(0, 5).map(a => `
              <div class="ss-notif-icon-wrap" title="${escapeHtml(a.appName)}: ${a.count}">
                ${renderIcon(a.appName, a.iconBase64)}
                <span class="ss-notif-badge">${a.count}</span>
              </div>`).join('')}
          </div>`;
      } else {
        const latest = apps[0];
        bodyEl.innerHTML = `
          <div class="ss-notif-grid">
            ${apps.slice(0, 6).map(a => `
              <div class="ss-notif-tile" title="${escapeHtml(a.latestTitle)}">
                <div class="ss-notif-icon-wrap">
                  ${renderIcon(a.appName, a.iconBase64)}
                  <span class="ss-notif-badge">${a.count}</span>
                </div>
                <div class="ss-notif-app">${escapeHtml(a.appName)}</div>
              </div>`).join('')}
          </div>
          ${latest?.latestTitle ? `<div class="ss-notif-row-sub" style="margin-top:6px;padding-top:5px;border-top:1px solid rgba(255,255,255,0.06)"><strong>${escapeHtml(latest.appName)}:</strong> ${escapeHtml(latest.latestTitle)}${latest.latestBody ? ` — ${escapeHtml(latest.latestBody)}` : ''}</div>` : ''}`;
      }
      break;
    }

    case 'sysinfo': {
      const upPrefix = opts.uptimePrefix || 'Uptime';
      setText(cardEl, 'sys-host', customSub || snap?.hostname || 'PC');
      setText(cardEl, 'sys-up', `${upPrefix} ${snap?.uptimeFormatted || '0m'}`);
      const elev = snap?.IsElevated ?? snap?.isElevated;
      const el = cardEl.querySelector('[data-field="sys-elev"]');
      if (el) {
        el.textContent = elev ? 'Full Sensors' : 'Standard Mode';
        el.className = `ss-pill ${elev ? 'cool' : ''}`;
      }
      break;
    }

    case 'badge': {
      const cpuShort = (snap?.cpu?.name || 'CPU').replace(/AMD |Intel Core /gi, '');
      const gpuShort = snap?.gpu?.name || 'GPU';
      setText(cardEl, 'badge-sub', customSub || `${cpuShort} · ${gpuShort}`);
      break;
    }

    case 'sensor': {
      const sid = opts.primarySensorId || widget.customSensorId;
      const target = (snap?.rawSensors || []).find(s => s.id === sid) || (snap?.rawSensors || [])[0];
      const f = formatRawForDisplay(target, unit, opts.decimals);
      const sensorName = customSub || (target ? `${target.hardware} · ${target.name}` : 'Select sensor in Studio');
      patchPillOverride(cardEl, widget, snap, config);
      setText(cardEl, 'main-unit', f.unit);
      setText(cardEl, 'sub-text', sensorName);
      if (variant === 'sparkline') {
        const maxVal = inferSensorMax(target, opts.primaryMax, unit);
        const { line1, area1 } = computeSparkPaths(getConvertedRawHistory(history, target, unit), maxVal);
        cardEl.querySelector('[data-spark-line]')?.setAttribute('d', line1);
        cardEl.querySelector('[data-spark-area]')?.setAttribute('d', area1);
      }
      patchSubBarEl(cardEl, widget, snap, config);
      break;
    }
  }
  if (widget.type === 'power' || widget.type === 'network') {
    patchSubBarEl(cardEl, widget, snap, config);
  }
  patchPillOverride(cardEl, widget, snap, config);
}

export function patchWidgetSmoothFrame(cardEl, widget, smoothState, snap = null, config = null) {
  const variant = widget.variant || 'ring';
  const opts = widget.options || {};
  const dec = opts.decimals;
  const primId = opts.primarySensorId || (widget.type === 'sensor' ? widget.customSensorId : '');

  if (primId && primId !== 'auto' && smoothState.rawMap.has(primId)) {
    const rawVal = smoothState.rawMap.get(primId);
    const s = findRawSensor(snap, primId);
    const unit = config?.temperatureUnit || 'C';
    const f = formatRawForDisplay({ ...(s || { unit: '' }), value: rawVal }, unit, dec);
    const maxVal = inferSensorMax(s, opts.primaryMax, unit);
    const pct = Math.max(0, Math.min(100, (f.val / Math.max(0.01, maxVal)) * 100));
    setText(cardEl, 'main-val', f.dispVal);
    if (variant === 'ring') setRingPercent(cardEl, pct);
    else if (variant === 'bar') setSegBar(cardEl, pct);
    const bar = cardEl.querySelector('[data-bar-fill="main"]');
    if (bar) bar.style.width = `${pct.toFixed(1)}%`;
    if (opts.subBarSensorId && opts.subBarSensorId !== 'auto' && smoothState.rawMap.has(opts.subBarSensorId)) {
      patchSubBarEl(cardEl, widget, snap, config, smoothState.rawMap.get(opts.subBarSensorId));
    } else if (widget.type === 'gpu' && (opts.subBarEnabled === 'true' || (variant === 'bar' && opts.subBarEnabled !== 'false'))) {
      setText(cardEl, 'subbar-val', `${Math.round(smoothState.vramPct)}%`);
      const sbar = cardEl.querySelector('[data-bar-fill="subbar"]');
      if (sbar) sbar.style.width = `${smoothState.vramPct.toFixed(1)}%`;
    }
    if (widget.type === 'network') {
      const isMB = opts.netUnit === 'MBs';
      const factor = isMB ? 0.125 : 1;
      const unitTxt = isMB ? 'MB/s' : 'Mbps';
      setText(cardEl, 'net-down', `${(smoothState.netDown * factor).toFixed(isMB ? 2 : 1)} ${unitTxt}`);
      setText(cardEl, 'net-up', `${(smoothState.netUp * factor).toFixed(isMB ? 2 : 1)} ${unitTxt}`);
    }
    return;
  }

  switch (widget.type) {
    case 'cpu': {
      const val = smoothState.cpuLoad;
      setText(cardEl, 'main-val', formatNumPrecision(val, dec || '0'));
      if (variant === 'ring') setRingPercent(cardEl, val);
      else if (variant === 'bar') setSegBar(cardEl, val);
      break;
    }

    case 'gpu': {
      const val = smoothState.gpuLoad;
      const vramPct = smoothState.vramPct;
      setText(cardEl, 'main-val', formatNumPrecision(val, dec || '0'));
      if (variant === 'ring') setRingPercent(cardEl, val);
      else if (variant === 'bar') setSegBar(cardEl, val);
      if (opts.subBarEnabled === 'true' || (variant === 'bar' && opts.subBarEnabled !== 'false')) {
        if (!opts.subBarSensorId || opts.subBarSensorId === 'auto') {
          setText(cardEl, 'subbar-val', `${Math.round(vramPct)}%`);
          const sbar = cardEl.querySelector('[data-bar-fill="subbar"]');
          if (sbar) sbar.style.width = `${vramPct.toFixed(1)}%`;
        }
      }
      break;
    }

    case 'cpu_cores': {
      if (variant === 'compact') break;
      const cores = smoothState.coreLoads;
      const bars = cardEl.querySelectorAll('[data-core-idx]');
      for (let i = 0; i < bars.length; i++) {
        const v = i < cores.length ? cores[i] : smoothState.cpuLoad;
        bars[i].style.height = `${Math.max(8, Math.min(100, v)).toFixed(1)}%`;
      }
      break;
    }

    case 'vram': {
      const usedGb = formatNumPrecision(smoothState.vramUsedGb, dec || '1');
      const pct = smoothState.vramPct;
      setText(cardEl, 'main-val', usedGb);
      if (!opts.pillSensorId || opts.pillSensorId === 'auto') setText(cardEl, 'vram-pill', `${Math.round(pct)}%`);
      if (variant === 'ring') setRingPercent(cardEl, pct);
      const bar = cardEl.querySelector('[data-bar-fill="main"]');
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      break;
    }

    case 'ram': {
      const used = formatNumPrecision(smoothState.ramUsedGb, dec || '1');
      const pct = smoothState.ramPct;
      setText(cardEl, 'main-val', used);
      if (!opts.pillSensorId || opts.pillSensorId === 'auto') setText(cardEl, 'ram-pill', `${Math.round(pct)}%`);
      if (variant === 'ring') setRingPercent(cardEl, pct);
      else if (variant === 'bar') setSegBar(cardEl, pct);
      break;
    }

    case 'power': {
      const w = smoothState.powerW;
      setText(cardEl, 'main-val', w > 0 ? formatNumPrecision(w, dec || '0') : '--');
      const bar = cardEl.querySelector('[data-bar-fill="main"]');
      if (bar) bar.style.width = `${Math.min(100, (w / 600) * 100).toFixed(1)}%`;
      break;
    }

    case 'network': {
      const isMB = opts.netUnit === 'MBs';
      const factor = isMB ? 0.125 : 1;
      const unitTxt = isMB ? 'MB/s' : 'Mbps';
      setText(cardEl, 'net-down', `${(smoothState.netDown * factor).toFixed(isMB ? 2 : 1)} ${unitTxt}`);
      setText(cardEl, 'net-up', `${(smoothState.netUp * factor).toFixed(isMB ? 2 : 1)} ${unitTxt}`);
      const bar = cardEl.querySelector('[data-bar-fill="main"]');
      if (bar) bar.style.width = `${Math.max(4, Math.min(100, smoothState.netDown)).toFixed(1)}%`;
      break;
    }

    case 'sensor': {
      const sid = opts.primarySensorId || widget.customSensorId;
      const val = smoothState.rawMap.get(sid);
      if (val === undefined) break;
      const s = findRawSensor(snap, sid);
      const unit = config?.temperatureUnit || 'C';
      const f = formatRawForDisplay({ ...(s || { unit: '' }), value: val }, unit, dec);
      const maxVal = inferSensorMax(s, opts.primaryMax, unit);
      const pct = Math.max(0, Math.min(100, (f.val / Math.max(0.01, maxVal)) * 100));
      setText(cardEl, 'main-val', f.dispVal);
      if (variant === 'ring') setRingPercent(cardEl, pct);
      const bar = cardEl.querySelector('[data-bar-fill="main"]');
      if (bar) bar.style.width = `${pct.toFixed(1)}%`;
      break;
    }
  }

  if (opts.subBarSensorId && opts.subBarSensorId !== 'auto' && smoothState.rawMap.has(opts.subBarSensorId)) {
    patchSubBarEl(cardEl, widget, snap, config, smoothState.rawMap.get(opts.subBarSensorId));
  }
}

export function updateAudioSpectrumWidget(cardEl, audio) {
  if (!cardEl || !audio || !Array.isArray(audio.bands)) return false;
  const bars = cardEl.querySelectorAll('.ss-viz-bar');
  if (!bars.length) return false;
  for (const bar of bars) {
    const idx = Number(bar.dataset.band || 0);
    const val = Math.max(0, Math.min(1, audio.bands[idx] || 0));
    bar.style.height = `${Math.max(6, Math.round(val * 100))}%`;
    bar.style.opacity = (0.35 + val * 0.65).toFixed(2);
  }
  const pill = cardEl.querySelector('.ss-header .ss-pill');
  if (pill) {
    pill.textContent = audio.isCapturing ? (audio.flow || 'Output') : 'Idle';
    pill.classList.toggle('cool', audio.peakLevel > 0.05);
  }
  return true;
}

function parseHexRgb(hex) {
  const clean = String(hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function lerpHex(c1, c2, t) {
  const a = parseHexRgb(c1) || [76, 194, 255];
  const b = parseHexRgb(c2) || [244, 63, 94];
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * k);
  const g = Math.round(a[1] + (b[1] - a[1]) * k);
  const bl = Math.round(a[2] + (b[2] - a[2]) * k);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl.toString(16).padStart(2, '0')}`;
}

export function getReactiveDefaults(source, tempUnit = 'C') {
  const isTemp = ['cpu_temp', 'gpu_temp', 'temps_peak'].includes(source);
  if (isTemp) {
    return tempUnit === 'F'
      ? { min: 110, max: 185, unit: '°F' }
      : { min: 45, max: 85, unit: '°C' };
  }
  if (source === 'power') return { min: 70, max: 450, unit: 'W' };
  return { min: 25, max: 90, unit: '%' };
}

export function resolveEffectiveReactiveSource(widget) {
  const explicit = widget?.options?.reactiveSource;
  if (explicit && explicit !== 'auto') return explicit;
  switch (widget?.type) {
    case 'cpu': return 'cpu_temp';
    case 'cpu_cores': return 'cpu_load';
    case 'gpu': return 'gpu_temp';
    case 'vram': return 'gpu_load';
    case 'ram': return 'ram_load';
    case 'temps': return 'temps_peak';
    case 'power': return 'power';
    case 'audio_viz': return 'audio';
    case 'sensor': return 'sensor';
    default: return 'cpu_temp';
  }
}

export function evaluateReactiveAccent(widget, snapshot, config, fallbackThemeAccent) {
  const base = widget?.accentOverride || fallbackThemeAccent || '#4cc2ff';
  const opts = widget?.options || {};
  const tempUnit = config?.temperatureUnit || 'C';
  const src = resolveEffectiveReactiveSource(widget);
  const defs = getReactiveDefaults(src, tempUnit);
  const min = opts.heatMin !== undefined && opts.heatMin !== '' && !Number.isNaN(Number(opts.heatMin)) ? Number(opts.heatMin) : defs.min;
  const max = opts.heatMax !== undefined && opts.heatMax !== '' && !Number.isNaN(Number(opts.heatMax)) ? Number(opts.heatMax) : defs.max;
  const warmCol = opts.heatWarmColor || '#f59e0b';
  const hotCol = opts.heatHotColor || '#f43f5e';
  const mode = opts.heatMode || 'gradient';

  const toDispTemp = (c) => (c == null || Number.isNaN(c) ? 0 : (tempUnit === 'F' ? (c * 9) / 5 + 32 : c));

  let val = 0;
  let unitLabel = defs.unit;
  if (snapshot) {
    switch (src) {
      case 'cpu_temp': val = toDispTemp(snapshot.cpu?.tempC); break;
      case 'gpu_temp': val = toDispTemp(snapshot.gpu?.tempC); break;
      case 'temps_peak': val = toDispTemp(Math.max(snapshot.cpu?.tempC || 0, snapshot.gpu?.tempC || 0, snapshot.gpu?.hotSpotTempC || 0)); break;
      case 'cpu_load': val = snapshot.cpu?.loadPercent || 0; break;
      case 'gpu_load': val = snapshot.gpu?.loadPercent || 0; break;
      case 'ram_load': val = snapshot.memory?.loadPercent || 0; break;
      case 'power': val = (snapshot.cpu?.powerWatts || 0) + (snapshot.gpu?.powerWatts || 0); break;
      case 'audio': val = (snapshot.audio?.peakLevel || 0) * 100; break;
      case 'sensor': {
        const sid = opts.heatSensorId || widget.customSensorId || opts.primarySensorId;
        const found = (snapshot.rawSensors || []).find(s => s.id === sid);
        if (found) {
          const isTempC = found.unit?.trim().endsWith('C') && !found.unit?.includes('Clock');
          val = isTempC ? toDispTemp(found.value) : found.value;
          unitLabel = (isTempC && tempUnit === 'F') ? '°F' : (found.unit || '');
        }
        break;
      }
    }
  }

  if (opts.dynamicColor !== 'true' || !snapshot) {
    return { color: base, ratio: 0, val, min, max, unitLabel, source: src };
  }

  const span = Math.max(1, max - min);
  const ratio = Math.max(0, Math.min(1, (val - min) / span));

  let color = base;
  if (mode === 'stepped') {
    if (ratio >= 0.85) color = hotCol;
    else if (ratio >= 0.45) color = warmCol;
  } else {
    color = ratio <= 0.5
      ? lerpHex(base, warmCol, ratio * 2)
      : lerpHex(warmCol, hotCol, (ratio - 0.5) * 2);
  }

  return { color, ratio, val, min, max, unitLabel, source: src };
}
