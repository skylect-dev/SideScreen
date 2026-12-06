export class BackgroundEngine {
  constructor(container) {
    this.container = container;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'ss-bg-canvas';
    this.ctx = this.canvas.getContext('2d');
    this.mediaEl = null;
    this.rafId = null;
    this.theme = null;
    this.stars = [];
    this.matrixDrops = [];
    this.particles = [];
    this.t = 0;
    this.lastDrawTime = 0;
    this.isGameMode = false;
    this._mediaSeekNonce = 0;
    this._mediaBlobUrl = null;
    this._gifState = null;
    this._boomerangDir = 1;
    this._boomerangRaf = null;
    this._lastBoomerangTs = 0;

    this.container.appendChild(this.canvas);
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    this.resize();
  }

  resize() {
    const rect = this.container.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, Math.floor(rect.width));
    this.h = Math.max(1, Math.floor(rect.height));
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._initStars();
  }

  _initStars() {
    const count = Math.min(110, Math.max(36, Math.floor((this.w * this.h) / 9000)));
    this.stars = Array.from({ length: count }, () => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      r: 0.6 + Math.random() * 1.8,
      speed: 0.12 + Math.random() * 0.45,
      phase: Math.random() * Math.PI * 2
    }));

    const cols = Math.max(12, Math.floor(this.w / 22));
    this.matrixDrops = Array.from({ length: cols }, (_, i) => ({
      x: i * 22 + 8,
      y: Math.random() * this.h,
      len: 5 + Math.floor(Math.random() * 12),
      speed: 1.2 + Math.random() * 2.4
    }));

    const pCount = Math.min(48, Math.max(18, Math.floor((this.w * this.h) / 18000)));
    this.particles = Array.from({ length: pCount }, () => ({
      x: Math.random() * this.w,
      y: Math.random() * this.h,
      vx: (Math.random() - 0.5) * 0.55,
      vy: (Math.random() - 0.5) * 0.55,
      r: 1.5 + Math.random() * 3.5,
      useSec: Math.random() > 0.55
    }));
  }

  setTheme(theme) {
    const prevMedia = this.theme?.backgroundMediaFile;
    const prevType = this.theme?.backgroundType;
    this.theme = theme || {};

    if (this.theme.backgroundType === 'media' && this.theme.backgroundMediaFile) {
      if (!this.mediaEl || prevMedia !== this.theme.backgroundMediaFile || prevType !== 'media') {
        this._mountMedia(this.theme.backgroundMediaFile);
      }
      if (this.mediaEl) {
        this.mediaEl.style.opacity = String(this.theme.backgroundMediaOpacity ?? 0.65);
        this.mediaEl.style.objectFit = this.theme.backgroundMediaFit || 'cover';
        this.mediaEl.style.filter = this.theme.backgroundBlur > 0
          ? `blur(${this.theme.backgroundBlur}px)`
          : 'none';
        this._syncVideoPlayback();
      }
    } else if (this.mediaEl) {
      this._stopBoomerang();
      this._disposeGifState();
      this._revokeMediaBlob();
      this.mediaEl.remove();
      this.mediaEl = null;
    }

    this._syncLoopState();
  }

  setGameMode(active) {
    const next = Boolean(active);
    if (this.isGameMode === next) return;
    this.isGameMode = next;
    this._syncVideoPlayback();
    this._syncLoopState();
  }

  _syncVideoPlayback() {
    const el = this.mediaEl;
    if (!el) return;

    const th = this.theme || {};
    const mode = th.backgroundMediaLoopMode || 'loop';
    const speed = Math.max(0.25, Math.min(2.0, th.backgroundMediaSpeed ?? 1.0));
    const startSec = Math.max(0, th.backgroundMediaStartSec || 0);
    const paused = Boolean(th.backgroundMediaPaused) || this.isGameMode;

    // Handle animated GIF/WebP canvas player
    if (this._gifState) {
      if ((th.backgroundMediaSeekNonce || 0) !== this._mediaSeekNonce) {
        this._mediaSeekNonce = th.backgroundMediaSeekNonce || 0;
        this._gifState.dir = 1;
        this._gifState.index = this._gifStartIndex();
        this._gifState.accMs = 0;
        this._drawGifFrame(this._gifState.index);
      }
      if (paused) {
        this._stopGifLoop();
      } else {
        this._startGifLoop();
      }
      return;
    }

    if (el.tagName !== 'VIDEO') return;

    el.playbackRate = speed;
    el.loop = mode === 'loop' && !(th.backgroundMediaEndSec > startSec) && startSec === 0;

    if ((th.backgroundMediaSeekNonce || 0) !== this._mediaSeekNonce) {
      this._mediaSeekNonce = th.backgroundMediaSeekNonce || 0;
      this._boomerangDir = 1;
      try { el.currentTime = startSec; } catch { /* ignore if metadata loading */ }
    }

    if (paused) {
      this._stopBoomerang();
      el.pause();
      return;
    }

    if (mode === 'boomerang') {
      this._startBoomerang();
      if (this._boomerangDir === 1) {
        el.play().catch(() => {});
      } else {
        el.pause();
      }
    } else {
      this._stopBoomerang();
      this._boomerangDir = 1;
      el.play().catch(() => {});
    }
  }

  _gifStartIndex() {
    const gs = this._gifState;
    if (!gs || !gs.frames.length) return 0;
    const startSec = Math.max(0, this.theme?.backgroundMediaStartSec || 0);
    if (startSec <= 0) return 0;
    let acc = 0;
    for (let i = 0; i < gs.frames.length; i++) {
      if (acc >= startSec * 1000) return i;
      acc += gs.frames[i].durationMs;
    }
    return 0;
  }

  _gifEndIndex() {
    const gs = this._gifState;
    if (!gs || !gs.frames.length) return 0;
    const endSec = this.theme?.backgroundMediaEndSec || 0;
    const startSec = Math.max(0, this.theme?.backgroundMediaStartSec || 0);
    if (endSec <= startSec) return gs.frames.length - 1;
    let acc = 0;
    for (let i = 0; i < gs.frames.length; i++) {
      acc += gs.frames[i].durationMs;
      if (acc >= endSec * 1000) return i;
    }
    return gs.frames.length - 1;
  }

  _drawGifFrame(idx) {
    const gs = this._gifState;
    if (!gs || !gs.frames[idx] || !gs.ctx) return;
    const bmp = gs.frames[idx].bitmap;
    if (gs.canvas.width !== bmp.width || gs.canvas.height !== bmp.height) {
      gs.canvas.width = bmp.width;
      gs.canvas.height = bmp.height;
    }
    gs.ctx.clearRect(0, 0, gs.canvas.width, gs.canvas.height);
    gs.ctx.drawImage(bmp, 0, 0);
  }

  _startGifLoop() {
    const gs = this._gifState;
    if (!gs || gs.rafId) return;
    gs.lastTs = performance.now();
    const tick = (now) => {
      if (this._gifState !== gs || this.isGameMode || this.theme?.backgroundMediaPaused) {
        gs.rafId = null;
        return;
      }
      const dtMs = Math.min(100, Math.max(0, now - gs.lastTs));
      gs.lastTs = now;
      const speed = Math.max(0.25, Math.min(2.0, this.theme?.backgroundMediaSpeed ?? 1.0));
      gs.accMs += dtMs * speed;

      const curFrame = gs.frames[gs.index];
      const frameDur = curFrame ? curFrame.durationMs : 40;
      if (gs.accMs >= frameDur) {
        gs.accMs -= frameDur;
        const startIdx = this._gifStartIndex();
        const endIdx = Math.max(startIdx, this._gifEndIndex());
        const mode = this.theme?.backgroundMediaLoopMode || 'loop';

        if (mode === 'boomerang') {
          let next = gs.index + gs.dir;
          if (next > endIdx) {
            gs.dir = -1;
            next = Math.max(startIdx, endIdx - 1);
          } else if (next < startIdx) {
            gs.dir = 1;
            next = Math.min(endIdx, startIdx + 1);
          }
          gs.index = next;
        } else if (mode === 'once') {
          if (gs.index < endIdx) {
            gs.index++;
          } else {
            gs.rafId = null;
            this._drawGifFrame(gs.index);
            return;
          }
        } else {
          gs.dir = 1;
          gs.index = gs.index + 1 > endIdx ? startIdx : gs.index + 1;
        }
        this._drawGifFrame(gs.index);
      }

      gs.rafId = requestAnimationFrame(tick);
    };
    gs.rafId = requestAnimationFrame(tick);
  }

  _stopGifLoop() {
    if (this._gifState?.rafId) {
      cancelAnimationFrame(this._gifState.rafId);
      this._gifState.rafId = null;
    }
  }

  _disposeGifState() {
    this._stopGifLoop();
    if (this._gifState) {
      for (const f of this._gifState.frames) {
        try { f.bitmap.close(); } catch { /* ignore */ }
      }
      this._gifState = null;
    }
  }

  _startBoomerang() {
    if (this._boomerangRaf) return;
    this._lastBoomerangTs = performance.now();
    const step = (now) => {
      const el = this.mediaEl;
      if (!el || el.tagName !== 'VIDEO' || this.isGameMode || this.theme?.backgroundMediaPaused || this.theme?.backgroundMediaLoopMode !== 'boomerang') {
        this._boomerangRaf = null;
        return;
      }

      const th = this.theme || {};
      const startSec = Math.max(0, th.backgroundMediaStartSec || 0);
      const rawEnd = th.backgroundMediaEndSec || 0;
      const endSec = rawEnd > startSec && el.duration ? Math.min(rawEnd, el.duration) : (el.duration || 0);
      const speed = Math.max(0.25, Math.min(2.0, th.backgroundMediaSpeed ?? 1.0));

      if (this._boomerangDir === 1) {
        this._lastBoomerangTs = now;
        if (endSec > startSec + 0.1 && (el.ended || el.currentTime >= endSec - 0.045)) {
          this._boomerangDir = -1;
          el.pause();
        }
      } else if (!el.seeking) {
        const dt = Math.min(0.06, Math.max(0.008, (now - this._lastBoomerangTs) / 1000));
        if (dt >= 0.025) {
          this._lastBoomerangTs = now;
          const nextTime = el.currentTime - dt * speed;
          if (nextTime <= startSec + 0.045) {
            this._boomerangDir = 1;
            el.currentTime = startSec;
            el.play().catch(() => {});
          } else {
            el.currentTime = nextTime;
          }
        }
      } else {
        // Keep timestamp fresh while waiting for decoder seek so next step doesn't jump
        this._lastBoomerangTs = now;
      }

      this._boomerangRaf = requestAnimationFrame(step);
    };
    this._boomerangRaf = requestAnimationFrame(step);
  }

  _stopBoomerang() {
    if (this._boomerangRaf) {
      cancelAnimationFrame(this._boomerangRaf);
      this._boomerangRaf = null;
    }
  }

  _revokeMediaBlob() {
    if (this._mediaBlobUrl) {
      URL.revokeObjectURL(this._mediaBlobUrl);
      this._mediaBlobUrl = null;
    }
  }

  _syncLoopState() {
    const fpsCap = this.theme?.animationFpsCap ?? 30;
    const isStatic = this.isGameMode || fpsCap === 0 || this.theme?.backgroundType === 'solid';

    if (isStatic) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      this._draw();
      return;
    }

    if (!this.rafId) {
      this.lastDrawTime = 0;
      this._loop(performance.now());
    }
  }

  _mountMedia(fileName) {
    this._stopBoomerang();
    this._disposeGifState();
    this._revokeMediaBlob();
    if (this.mediaEl) {
      this.mediaEl.remove();
      this.mediaEl = null;
    }
    const url = `https://sidescreen-media.local/${encodeURIComponent(fileName)}`;
    const isVideo = /\.(mp4|webm)$/i.test(fileName);
    const isAnimatedImg = /\.(gif|webp)$/i.test(fileName);

    if (isAnimatedImg && 'ImageDecoder' in window) {
      const canvas = document.createElement('canvas');
      canvas.className = 'ss-bg-media';
      this.container.insertBefore(canvas, this.canvas);
      this.mediaEl = canvas;
      this._loadAnimatedImage(url, canvas, /\.gif$/i.test(fileName) ? 'image/gif' : 'image/webp');
      return;
    }

    const el = document.createElement(isVideo ? 'video' : 'img');
    el.className = 'ss-bg-media';
    if (!isVideo) {
      el.src = url;
    } else {
      el.autoplay = true;
      el.loop = false;
      el.muted = true;
      el.playsInline = true;
      el.preload = 'auto';

      // Load as Blob URL so reverse frame seeking in Boomerang mode is instantaneous
      fetch(url)
        .then(r => r.blob())
        .then(blob => {
          if (this.mediaEl !== el) return;
          this._mediaBlobUrl = URL.createObjectURL(blob);
          el.src = this._mediaBlobUrl;
        })
        .catch(() => {
          if (this.mediaEl === el) el.src = url;
        });

      el.addEventListener('loadedmetadata', () => {
        const startSec = Math.max(0, this.theme?.backgroundMediaStartSec || 0);
        if (startSec > 0 && el.duration > startSec) el.currentTime = startSec;
        this._syncVideoPlayback();
      });
      el.addEventListener('timeupdate', () => {
        const th = this.theme || {};
        const mode = th.backgroundMediaLoopMode || 'loop';
        if (mode === 'boomerang') return; // Handled frame-accurately in _startBoomerang
        const startSec = Math.max(0, th.backgroundMediaStartSec || 0);
        const rawEnd = th.backgroundMediaEndSec || 0;
        const endSec = rawEnd > startSec && el.duration ? Math.min(rawEnd, el.duration) : (el.duration || 0);
        if (!endSec) return;

        if (el.currentTime >= endSec - 0.06) {
          if (mode === 'loop') {
            el.currentTime = startSec;
          } else if (mode === 'once') {
            el.pause();
          }
        }
      });
      el.addEventListener('ended', () => {
        const mode = this.theme?.backgroundMediaLoopMode || 'loop';
        const startSec = Math.max(0, this.theme?.backgroundMediaStartSec || 0);
        if (mode === 'boomerang') {
          this._boomerangDir = -1;
          el.pause();
          this._startBoomerang();
        } else if (mode === 'loop') {
          el.currentTime = startSec;
          el.play().catch(() => {});
        }
      });
    }
    this.container.insertBefore(el, this.canvas);
    this.mediaEl = el;
  }

  async _loadAnimatedImage(url, canvas, mime) {
    try {
      const resp = await fetch(url);
      const buf = await resp.arrayBuffer();
      if (this.mediaEl !== canvas) return;

      const decoder = new ImageDecoder({ data: buf, type: mime });
      await decoder.tracks.ready;
      const track = decoder.tracks.selectedTrack;
      const count = Math.min(200, Math.max(1, track?.frameCount || 1));

      if (count <= 1) {
        decoder.close();
        const fallbackImg = document.createElement('img');
        fallbackImg.className = 'ss-bg-media';
        fallbackImg.src = url;
        fallbackImg.style.opacity = canvas.style.opacity;
        fallbackImg.style.objectFit = canvas.style.objectFit;
        fallbackImg.style.filter = canvas.style.filter;
        if (this.mediaEl === canvas) {
          canvas.replaceWith(fallbackImg);
          this.mediaEl = fallbackImg;
        }
        return;
      }

      const frames = [];
      for (let i = 0; i < count; i++) {
        if (this.mediaEl !== canvas) {
          for (const f of frames) f.bitmap.close();
          decoder.close();
          return;
        }
        const res = await decoder.decode({ frameIndex: i });
        const bmp = await createImageBitmap(res.image);
        const durMs = Math.max(20, Math.round((res.image.duration || 50000) / 1000));
        res.image.close();
        frames.push({ bitmap: bmp, durationMs: durMs });
      }
      decoder.close();

      if (this.mediaEl !== canvas) {
        for (const f of frames) f.bitmap.close();
        return;
      }

      this._gifState = {
        canvas,
        ctx: canvas.getContext('2d'),
        frames,
        index: 0,
        dir: 1,
        accMs: 0,
        lastTs: performance.now(),
        rafId: null
      };
      this._gifState.index = this._gifStartIndex();
      this._drawGifFrame(this._gifState.index);
      this._syncVideoPlayback();
    } catch {
      if (this.mediaEl === canvas) {
        const fallbackImg = document.createElement('img');
        fallbackImg.className = 'ss-bg-media';
        fallbackImg.src = url;
        fallbackImg.style.opacity = canvas.style.opacity;
        fallbackImg.style.objectFit = canvas.style.objectFit;
        fallbackImg.style.filter = canvas.style.filter;
        canvas.replaceWith(fallbackImg);
        this.mediaEl = fallbackImg;
      }
    }
  }

  _loop(now = performance.now()) {
    const fpsCap = this.theme?.animationFpsCap ?? 30;
    if (this.isGameMode || fpsCap === 0) {
      this.rafId = null;
      return;
    }

    const minDelta = 1000 / Math.max(1, fpsCap);
    if (!this.lastDrawTime || now - this.lastDrawTime >= minDelta) {
      this.lastDrawTime = now;
      this._draw();
    }

    this.rafId = requestAnimationFrame((ts) => this._loop(ts));
  }

  _draw() {
    const ctx = this.ctx;
    const w = this.w;
    const h = this.h;
    const th = this.theme || {};
    const type = th.backgroundType || 'aurora';
    const bg1 = th.backgroundColor || '#06080f';
    const bg2 = th.backgroundSecondary || '#0f172a';
    const accent = th.accentColor || '#38bdf8';
    const secondary = th.secondaryColor || '#a855f7';
    const intensity = th.animationIntensity ?? 1.0;

    this.t += 0.012 * Math.max(0.1, intensity);
    ctx.clearRect(0, 0, w, h);

    if (type === 'media') {
      // Dark vignette over media for legible widgets
      const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.1, w * 0.5, h * 0.5, Math.max(w, h) * 0.85);
      grad.addColorStop(0, 'rgba(6, 8, 15, 0.15)');
      grad.addColorStop(1, 'rgba(6, 8, 15, 0.65)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    // Base fill
    if (type === 'solid') {
      ctx.fillStyle = bg1;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    const baseGrad = ctx.createLinearGradient(0, 0, w, h);
    baseGrad.addColorStop(0, bg1);
    baseGrad.addColorStop(1, bg2);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, w, h);

    if (type === 'gradient') {
      const gx = w * (0.5 + 0.3 * Math.sin(this.t * 0.7));
      const gy = h * (0.5 + 0.3 * Math.cos(this.t * 0.5));
      const rg = ctx.createRadialGradient(gx, gy, 0, gx, gy, Math.max(w, h) * 0.75);
      rg.addColorStop(0, this._alpha(accent, 0.28));
      rg.addColorStop(0.55, this._alpha(secondary, 0.14));
      rg.addColorStop(1, 'transparent');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
      return;
    }

    if (type === 'aurora') {
      const blobs = [
        { x: 0.25 + 0.18 * Math.sin(this.t * 0.7), y: 0.22 + 0.12 * Math.cos(this.t * 0.6), r: 0.65, c: accent, a: 0.26 },
        { x: 0.76 + 0.16 * Math.cos(this.t * 0.5), y: 0.72 + 0.14 * Math.sin(this.t * 0.8), r: 0.7, c: secondary, a: 0.24 },
        { x: 0.5 + 0.2 * Math.sin(this.t * 0.4 + 2), y: 0.5 + 0.15 * Math.cos(this.t * 0.55), r: 0.5, c: accent, a: 0.14 }
      ];
      for (const b of blobs) {
        const cx = b.x * w;
        const cy = b.y * h;
        const rad = Math.max(w, h) * b.r;
        const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        rg.addColorStop(0, this._alpha(b.c, b.a));
        rg.addColorStop(1, 'transparent');
        ctx.fillStyle = rg;
        ctx.fillRect(0, 0, w, h);
      }
      return;
    }

    if (type === 'cyber') {
      // Subtle horizon glow + drifting perspective grid
      const hg = ctx.createRadialGradient(w * 0.5, h * 0.55, 0, w * 0.5, h * 0.55, Math.max(w, h) * 0.75);
      hg.addColorStop(0, this._alpha(accent, 0.22));
      hg.addColorStop(0.6, this._alpha(secondary, 0.12));
      hg.addColorStop(1, 'transparent');
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = this._alpha(accent, 0.14);
      ctx.lineWidth = 1;
      const step = 42;
      const offset = (this.t * 22) % step;

      ctx.beginPath();
      for (let x = 0; x <= w; x += step) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = offset; y <= h; y += step) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();
      return;
    }

    if (type === 'starfield') {
      const hg = ctx.createRadialGradient(w * 0.5, h * 0.35, 0, w * 0.5, h * 0.35, Math.max(w, h) * 0.75);
      hg.addColorStop(0, this._alpha(secondary, 0.18));
      hg.addColorStop(1, 'transparent');
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, w, h);

      for (const s of this.stars) {
        s.y -= s.speed * (0.4 + intensity * 0.6);
        if (s.y < -4) {
          s.y = h + 4;
          s.x = Math.random() * w;
        }
        const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.t * 2.4 + s.phase));
        ctx.fillStyle = `rgba(226, 232, 240, ${twinkle.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (type === 'matrix') {
      ctx.font = '12px monospace';
      const chars = '01ABCDEF9753';
      for (const d of this.matrixDrops) {
        d.y += d.speed * (0.4 + intensity * 0.65);
        if (d.y - d.len * 14 > h) {
          d.y = -20;
        }
        for (let k = 0; k < d.len; k++) {
          const cy = d.y - k * 14;
          if (cy < -14 || cy > h + 14) continue;
          const alpha = k === 0 ? 0.55 : Math.max(0.03, 0.28 * (1 - k / d.len));
          ctx.fillStyle = this._alpha(k === 0 ? '#ffffff' : accent, alpha);
          const ch = chars[Math.floor((this.t * 14 + d.x + k) % chars.length)];
          ctx.fillText(ch, d.x, cy);
        }
      }
      return;
    }

    if (type === 'particles') {
      const maxDist = Math.min(140, Math.max(75, w * 0.18));
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        p.x += p.vx * (0.4 + intensity * 0.8);
        p.y += p.vy * (0.4 + intensity * 0.8);
        if (p.x < 0 || p.x > w) p.vx *= -1;
        if (p.y < 0 || p.y > h) p.vy *= -1;

        for (let j = i + 1; j < this.particles.length; j++) {
          const q = this.particles[j];
          const dist = Math.hypot(p.x - q.x, p.y - q.y);
          if (dist < maxDist) {
            ctx.strokeStyle = this._alpha(accent, (1 - dist / maxDist) * 0.16);
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = this._alpha(p.useSec ? secondary : accent, 0.45);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }

    if (type === 'waves') {
      const layers = [
        { amp: h * 0.08, freq: 0.008, speed: 1.0, yBase: h * 0.48, color: accent, alpha: 0.22 },
        { amp: h * 0.06, freq: 0.011, speed: -0.8, yBase: h * 0.58, color: secondary, alpha: 0.20 },
        { amp: h * 0.09, freq: 0.006, speed: 0.55, yBase: h * 0.72, color: accent, alpha: 0.14 }
      ];
      for (const l of layers) {
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w; x += 14) {
          const y = l.yBase + Math.sin(x * l.freq + this.t * l.speed * 1.4) * l.amp + Math.cos(x * l.freq * 0.5 - this.t) * (l.amp * 0.45);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = this._alpha(l.color, l.alpha);
        ctx.fill();
      }
      return;
    }

    if (type === 'pulse') {
      const cx = w * 0.5;
      const cy = h * 0.46;
      const maxR = Math.hypot(w, h) * 0.6;
      for (let i = 0; i < 4; i++) {
        const prog = ((this.t * 0.25 + i * 0.25) % 1);
        const rad = prog * maxR;
        const alpha = (1 - prog) * 0.26;
        ctx.strokeStyle = this._alpha(i % 2 === 0 ? accent : secondary, alpha);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  _alpha(hex, alpha) {
    const clean = (hex || '#38bdf8').replace('#', '');
    if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this._stopBoomerang();
    this._disposeGifState();
    this._revokeMediaBlob();
    window.removeEventListener('resize', this._onResize);
  }
}
