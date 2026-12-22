/* PA-Arena v3 · High-DPI Canvas 2D K-Line, Magnetic Drawing Tool & Mini Chart Engine (ES2017 / Chrome 61) */
(function () {
  'use strict';

  var PALETTES = {
    cn: { up: '#E13B3B', upVol: 'rgba(225,59,59,0.28)', down: '#0D9D6E', downVol: 'rgba(13,157,110,0.28)' },
    us: { up: '#0D9D6E', upVol: 'rgba(13,157,110,0.28)', down: '#E13B3B', downVol: 'rgba(225,59,59,0.28)' },
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function fmtPrice(v) {
    if (!isFinite(v)) return '—';
    if (Math.abs(v) >= 1000) return v.toFixed(1);
    if (Math.abs(v) >= 100) return v.toFixed(2);
    return v.toFixed(2);
  }

  /* ------------------------------------------------------------------ KlineCanvas */
  function KlineCanvas(canvas, options) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.opts = options || {};
    this.bars = [];
    this.showEma = true;
    this.showEma10 = false;
    this.showEma60 = false;
    this.showRange20 = false;
    this.showBenchmark = false;
    this._ema10 = [];
    this._ema60 = [];
    this.bmLabel = '大盘';
    this.paletteKey = 'cn';
    this.t0Index = 59;
    this.markers = [];
    this.overlayLines = [];
    this.userLines = [];
    this.drawTool = 'none'; /* 'none' | 'hline' | 'stop' | 'trend' */
    this.pendingPt = null;  /* { idx, price } first point of trend line */
    this.selectedBar = null;
    this.hoverBar = null;
    this.hoverY = null;
    this.viewStart = 0;
    this.viewEnd = 60;
    this.focusLocked = false;
    this.animProgress = 1;
    this._animRaf = null;
    this._dragging = false;
    this._dragMode = 'none'; /* 'pan' | 'crosshair' | 'moveLine' */
    this._dragStartX = 0;
    this._dragStartView = [0, 60];
    this._moveLineId = null;
    this._pinchDist = 0;
    this._touchPointers = {};
    this._dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._w = 320;
    this._h = 260;
    this._pad = { top: 18, right: 54, bottom: 22, left: 8 };
    this._lastPriceRange = [0, 1];
    this._destroyed = false;

    this._bindEvents();
    this.resize();
  }

  KlineCanvas.prototype.destroy = function () {
    this._destroyed = true;
    if (this._animRaf) window.cancelAnimationFrame(this._animRaf);
  };

  KlineCanvas.prototype.setPalette = function (key) {
    this.paletteKey = key === 'us' ? 'us' : 'cn';
    this.render();
  };

  KlineCanvas.prototype.setShowEma = function (flag) {
    this.showEma = Boolean(flag);
    this.render();
  };

  KlineCanvas.prototype.setShowBenchmark = function (flag) {
    this.showBenchmark = Boolean(flag);
    this.render();
  };

  KlineCanvas.prototype.setIndicators = function (cfg) {
    if (!cfg) return;
    if (typeof cfg.ema20 === 'boolean') this.showEma = cfg.ema20;
    if (typeof cfg.ema10 === 'boolean') this.showEma10 = cfg.ema10;
    if (typeof cfg.ema60 === 'boolean') this.showEma60 = cfg.ema60;
    if (typeof cfg.range20 === 'boolean') this.showRange20 = cfg.range20;
    if (typeof cfg.benchmark === 'boolean') this.showBenchmark = cfg.benchmark;
    this.render();
  };

  KlineCanvas.prototype.setDrawTool = function (tool) {
    this.drawTool = tool || 'none';
    this.pendingPt = null;
    this.canvas.style.cursor = this.drawTool === 'none' ? 'crosshair' : 'cell';
    this.render();
  };

  KlineCanvas.prototype.setUserLines = function (lines) {
    this.userLines = (lines || []).slice();
    this.pendingPt = null;
    this.render();
  };

  KlineCanvas.prototype.getUserLines = function () {
    return this.userLines.slice();
  };

  KlineCanvas.prototype.undoUserLine = function () {
    if (this.pendingPt) {
      this.pendingPt = null;
      this.render();
      return true;
    }
    if (!this.userLines.length) return false;
    this.userLines.pop();
    if (typeof this.opts.onUserLinesChange === 'function') {
      this.opts.onUserLinesChange(this.getUserLines());
    }
    this.render();
    return true;
  };

  KlineCanvas.prototype.clearUserLines = function () {
    this.pendingPt = null;
    this.userLines = [];
    if (typeof this.opts.onUserLinesChange === 'function') {
      this.opts.onUserLinesChange([]);
    }
    this.render();
  };

  KlineCanvas.prototype.setData = function (cfg) {
    var prevLen = this.bars.length;
    this.bars = cfg.bars || [];
    this.t0Index = typeof cfg.t0Index === 'number' ? cfg.t0Index : 59;
    this.markers = cfg.markers || [];
    this.overlayLines = cfg.overlayLines || [];
    if (typeof cfg.selectedBar !== 'undefined') this.selectedBar = cfg.selectedBar;
    if (typeof cfg.showEma === 'boolean') this.showEma = cfg.showEma;
    if (typeof cfg.showEma10 === 'boolean') this.showEma10 = cfg.showEma10;
    if (typeof cfg.showEma60 === 'boolean') this.showEma60 = cfg.showEma60;
    if (typeof cfg.showRange20 === 'boolean') this.showRange20 = cfg.showRange20;
    if (typeof cfg.showBenchmark === 'boolean') this.showBenchmark = cfg.showBenchmark;
    this._ema10 = [];
    this._ema60 = [];
    if (this.bars.length) {
      var k10 = 2 / 11;
      var k60 = 2 / 61;
      var e10 = this.bars[0].c;
      var e60 = this.bars[0].c;
      for (var bi = 0; bi < this.bars.length; bi++) {
        var cv = this.bars[bi].c;
        if (bi > 0) {
          e10 = cv * k10 + e10 * (1 - k10);
          e60 = cv * k60 + e60 * (1 - k60);
        }
        this._ema10.push(e10);
        this._ema60.push(e60);
      }
    }
    if (typeof cfg.bmLabel === 'string' && cfg.bmLabel) this.bmLabel = cfg.bmLabel;
    if (cfg.paletteKey) this.paletteKey = cfg.paletteKey;

    if (cfg.focusRange && cfg.focusRange.length === 2) {
      this.viewStart = Math.max(0, cfg.focusRange[0]);
      this.viewEnd = Math.min(this.bars.length, cfg.focusRange[1]);
      this.focusLocked = true;
    } else if (cfg.resetView || !prevLen || !this.focusLocked) {
      var n = this.bars.length;
      var maxVisible = this._w < 480 ? 44 : 68;
      this.viewEnd = n;
      this.viewStart = Math.max(0, n - maxVisible);
      this.focusLocked = false;
    } else {
      /* Follow newly revealed bar seamlessly */
      var span = Math.max(20, this.viewEnd - this.viewStart);
      this.viewEnd = this.bars.length;
      this.viewStart = Math.max(0, this.viewEnd - span);
    }

    if (cfg.animateOverlays && this.overlayLines.length) {
      this._startOverlayAnimation();
    } else {
      this.animProgress = 1;
      this.render();
    }
  };

  KlineCanvas.prototype._startOverlayAnimation = function () {
    var self = this;
    if (self._animRaf) window.cancelAnimationFrame(self._animRaf);
    var startTs = Date.now();
    var dur = 420;
    function tick() {
      if (self._destroyed) return;
      var p = clamp((Date.now() - startTs) / dur, 0, 1);
      self.animProgress = 1 - Math.pow(1 - p, 3);
      self.render();
      if (p < 1) {
        self._animRaf = window.requestAnimationFrame(tick);
      } else {
        self._animRaf = null;
      }
    }
    self.animProgress = 0.04;
    self._animRaf = window.requestAnimationFrame(tick);
  };

  KlineCanvas.prototype.resize = function () {
    var rect = this.canvas.parentNode ? this.canvas.parentNode.getBoundingClientRect() : this.canvas.getBoundingClientRect();
    var w = Math.max(220, Math.floor(rect.width || 320));
    var h = Math.max(170, Math.floor(rect.height || 260));
    this._dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._w = w;
    this._h = h;
    this.canvas.width = Math.round(w * this._dpr);
    this.canvas.height = Math.round(h * this._dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this._pad.right = w < 420 ? 48 : 56;
    this.render();
  };

  KlineCanvas.prototype._plotRect = function () {
    var p = this._pad;
    var pw = Math.max(40, this._w - p.left - p.right);
    var totalH = Math.max(80, this._h - p.top - p.bottom);
    var priceH = Math.floor(totalH * 0.77);
    var volTop = p.top + priceH + 6;
    var volH = Math.max(22, totalH - priceH - 6);
    return { x: p.left, y: p.top, w: pw, priceH: priceH, volTop: volTop, volH: volH };
  };

  KlineCanvas.prototype._idxToX = function (idx, rect) {
    var count = Math.max(1, this.viewEnd - this.viewStart);
    var rightPad = 1.8;
    var step = rect.w / (count + rightPad);
    return rect.x + (idx - this.viewStart + 0.5) * step;
  };

  KlineCanvas.prototype._xToIdx = function (x, rect) {
    var count = Math.max(1, this.viewEnd - this.viewStart);
    var rightPad = 1.8;
    var step = rect.w / (count + rightPad);
    var raw = Math.round((x - rect.x) / step - 0.5 + this.viewStart);
    return clamp(raw, 0, Math.max(0, this.bars.length - 1));
  };

  KlineCanvas.prototype._priceToY = function (price, rect) {
    var lo = this._lastPriceRange[0];
    var hi = this._lastPriceRange[1];
    return rect.y + (1 - (price - lo) / Math.max(hi - lo, 1e-6)) * rect.priceH;
  };

  KlineCanvas.prototype._yToPrice = function (y, rect) {
    var lo = this._lastPriceRange[0];
    var hi = this._lastPriceRange[1];
    var ratio = 1 - (y - rect.y) / Math.max(rect.priceH, 1);
    return lo + ratio * (hi - lo);
  };

  /* Magnetic snap to nearest OHLC on the hovered bar */
  KlineCanvas.prototype._snapPrice = function (idx, rawPrice, rect) {
    var bar = this.bars[idx];
    if (!bar) return rawPrice;
    var cands = [bar.h, bar.l, bar.c, bar.o];
    var best = rawPrice;
    var bestPx = 14; /* 14px magnetic pull radius */
    var rawY = this._priceToY(rawPrice, rect);
    for (var i = 0; i < cands.length; i++) {
      var cy = this._priceToY(cands[i], rect);
      var d = Math.abs(cy - rawY);
      if (d < bestPx) {
        bestPx = d;
        best = cands[i];
      }
    }
    return Number(best.toFixed(2));
  };

  KlineCanvas.prototype._findNearUserHLine = function (y, rect) {
    var bestId = null;
    var bestDist = 13;
    for (var i = this.userLines.length - 1; i >= 0; i--) {
      var ln = this.userLines[i];
      if (ln.kind === 'hline' || ln.kind === 'stop') {
        var ly = this._priceToY(ln.price, rect);
        var d = Math.abs(ly - y);
        if (d < bestDist) {
          bestDist = d;
          bestId = ln.id;
        }
      }
    }
    return bestId;
  };

  KlineCanvas.prototype._getLocalPos = function (e) {
    var r = this.canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  KlineCanvas.prototype._bindEvents = function () {
    var self = this;
    var el = this.canvas;

    function notifyHover(idx) {
      if (typeof self.opts.onHoverBar === 'function' && idx !== null && self.bars[idx]) {
        self.opts.onHoverBar(idx, self.bars[idx]);
      }
    }

    el.addEventListener('pointerdown', function (e) {
      if (!self.bars.length) return;
      if (typeof el.setPointerCapture === 'function') {
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
      }
      var pos = self._getLocalPos(e);
      self._touchPointers[e.pointerId] = pos;
      var ids = Object.keys(self._touchPointers);

      if (ids.length === 2) {
        var p1 = self._touchPointers[ids[0]];
        var p2 = self._touchPointers[ids[1]];
        self._pinchDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        self._dragMode = 'pinch';
        return;
      }

      var rect = self._plotRect();
      var idx = self._xToIdx(pos.x, rect);
      var rawPrice = self._yToPrice(pos.y, rect);

      /* Drawing tool mode */
      if (self.drawTool !== 'none') {
        var snapped = self._snapPrice(idx, rawPrice, rect);
        if (self.drawTool === 'hline' || self.drawTool === 'stop') {
          var newLine = {
            id: 'ul_' + Date.now() + '_' + Math.floor(Math.random() * 999),
            kind: self.drawTool,
            price: snapped,
            idx: idx,
          };
          self.userLines.push(newLine);
          if (typeof self.opts.onUserLinesChange === 'function') {
            self.opts.onUserLinesChange(self.getUserLines());
          }
          if (window.PA_XHS) window.PA_XHS.vibrate('light');
          self.render();
          return;
        }
        if (self.drawTool === 'trend') {
          if (!self.pendingPt) {
            self.pendingPt = { idx: idx, price: snapped };
            if (window.PA_XHS) window.PA_XHS.vibrate('light');
            self.render();
          } else {
            if (idx === self.pendingPt.idx) idx = Math.min(self.bars.length - 1, idx + 3);
            var pA = self.pendingPt.idx <= idx ? self.pendingPt : { idx: idx, price: snapped };
            var pB = self.pendingPt.idx <= idx ? { idx: idx, price: snapped } : self.pendingPt;
            self.userLines.push({
              id: 'ul_' + Date.now() + '_' + Math.floor(Math.random() * 999),
              kind: 'trend',
              p1: pA,
              p2: pB,
            });
            self.pendingPt = null;
            if (typeof self.opts.onUserLinesChange === 'function') {
              self.opts.onUserLinesChange(self.getUserLines());
            }
            if (window.PA_XHS) window.PA_XHS.vibrate('light');
            self.render();
          }
          return;
        }
      }

      /* Check if dragging an existing user horizontal/stop line */
      var hitId = self._findNearUserHLine(pos.y, rect);
      if (hitId && self.opts.allowEditLines !== false) {
        self._dragging = true;
        self._dragMode = 'moveLine';
        self._moveLineId = hitId;
        return;
      }

      self._dragging = true;
      self._dragMode = 'pan';
      self._dragStartX = pos.x;
      self._dragStartView = [self.viewStart, self.viewEnd];
      self._movedPx = 0;
      self.hoverBar = idx;
      self.hoverY = pos.y;
      notifyHover(idx);
      self.render();
    });

    el.addEventListener('pointermove', function (e) {
      if (!self.bars.length) return;
      var pos = self._getLocalPos(e);
      if (self._touchPointers[e.pointerId]) self._touchPointers[e.pointerId] = pos;
      var rect = self._plotRect();

      /* Pinch zoom */
      var ids = Object.keys(self._touchPointers);
      if (ids.length === 2 && self._dragMode === 'pinch') {
        var p1 = self._touchPointers[ids[0]];
        var p2 = self._touchPointers[ids[1]];
        var dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
        if (self._pinchDist > 10 && Math.abs(dist - self._pinchDist) > 6) {
          var factor = self._pinchDist / dist;
          self._zoomBy(factor);
          self._pinchDist = dist;
        }
        return;
      }

      if (self._dragging && self._dragMode === 'moveLine' && self._moveLineId) {
        var idxM = self._xToIdx(pos.x, rect);
        var pr = self._snapPrice(idxM, self._yToPrice(pos.y, rect), rect);
        for (var i = 0; i < self.userLines.length; i++) {
          if (self.userLines[i].id === self._moveLineId) {
            self.userLines[i].price = pr;
            break;
          }
        }
        self.render();
        return;
      }

      if (self._dragging && self._dragMode === 'pan') {
        var dx = pos.x - self._dragStartX;
        self._movedPx = Math.max(self._movedPx || 0, Math.abs(dx));
        var span = self._dragStartView[1] - self._dragStartView[0];
        var barW = rect.w / Math.max(1, span + 1.8);
        var shiftBars = Math.round(-dx / Math.max(barW, 2));
        var n = self.bars.length;
        var ns = clamp(self._dragStartView[0] + shiftBars, 0, Math.max(0, n - span));
        self.viewStart = ns;
        self.viewEnd = Math.min(n, ns + span);
        self.focusLocked = true;
        self.hoverBar = self._xToIdx(pos.x, rect);
        self.hoverY = pos.y;
        notifyHover(self.hoverBar);
        self.render();
        return;
      }

      /* Passive desktop crosshair hover */
      if (e.pointerType === 'mouse') {
        var hIdx = self._xToIdx(pos.x, rect);
        self.hoverBar = hIdx;
        self.hoverY = pos.y;
        notifyHover(hIdx);
        self.render();
      }
    });

    function onEnd(e) {
      delete self._touchPointers[e.pointerId];
      if (self._dragMode === 'moveLine' && self._moveLineId) {
        if (typeof self.opts.onUserLinesChange === 'function') {
          self.opts.onUserLinesChange(self.getUserLines());
        }
      } else if (self._dragMode === 'pan' && (self._movedPx || 0) < 6) {
        var pos = self._getLocalPos(e);
        var rect = self._plotRect();
        var clickedIdx = self._xToIdx(pos.x, rect);
        if (typeof self.opts.onSelectBar === 'function') {
          self.opts.onSelectBar(clickedIdx, self.bars[clickedIdx]);
        }
      }
      self._dragging = false;
      self._dragMode = 'none';
      self._moveLineId = null;
    }

    el.addEventListener('pointerup', onEnd);
    el.addEventListener('pointercancel', onEnd);
    el.addEventListener('pointerleave', function (e) {
      if (e.pointerType === 'mouse' && !self._dragging) {
        self.hoverBar = null;
        self.hoverY = null;
        if (typeof self.opts.onHoverBar === 'function') self.opts.onHoverBar(null, null);
        self.render();
      }
    });

    el.addEventListener('wheel', function (e) {
      if (!self.bars.length) return;
      e.preventDefault();
      var factor = e.deltaY > 0 ? 1.14 : 0.88;
      self._zoomBy(factor);
    }, { passive: false });
  };

  KlineCanvas.prototype._zoomBy = function (factor) {
    var n = this.bars.length;
    var curSpan = Math.max(14, this.viewEnd - this.viewStart);
    var nextSpan = Math.round(clamp(curSpan * factor, 18, n));
    var right = this.viewEnd;
    var left = Math.max(0, right - nextSpan);
    if (left === 0) right = Math.min(n, nextSpan);
    this.viewStart = left;
    this.viewEnd = right;
    this.focusLocked = true;
    this.render();
  };

  KlineCanvas.prototype.render = function () {
    var ctx = this.ctx;
    if (!ctx) return;
    var dpr = this._dpr;
    var w = this._w;
    var h = this._h;
    ctx.save();
    ctx.scale(dpr, dpr);

    /* Crisp white paper background */
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    if (!this.bars.length) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '12px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('正在准备真实历史裸 K 数据…', w / 2, h / 2);
      ctx.restore();
      return;
    }

    var rect = this._plotRect();
    var vs = clamp(this.viewStart, 0, Math.max(0, this.bars.length - 1));
    var ve = clamp(this.viewEnd, vs + 1, this.bars.length);
    var pal = PALETTES[this.paletteKey] || PALETTES.cn;

    /* Compute price & volume bounds over visible slice + overlays */
    var lo = Infinity;
    var hi = -Infinity;
    var maxVol = 1;
    var i, b;
    for (i = vs; i < ve; i++) {
      b = this.bars[i];
      if (b.l < lo) lo = b.l;
      if (b.h > hi) hi = b.h;
      if (this.showEma && isFinite(b.ema)) {
        if (b.ema < lo) lo = b.ema;
        if (b.ema > hi) hi = b.ema;
      }
      if (this.showEma10 && isFinite(this._ema10[i])) {
        if (this._ema10[i] < lo) lo = this._ema10[i];
        if (this._ema10[i] > hi) hi = this._ema10[i];
      }
      if (this.showEma60 && isFinite(this._ema60[i])) {
        if (this._ema60[i] < lo) lo = this._ema60[i];
        if (this._ema60[i] > hi) hi = this._ema60[i];
      }
      if ((b.v || 0) > maxVol) maxVol = b.v || 0;
    }
    /* Include overlay lines inside visible price window (with gentle clamp so outliers don't squash candles) */
    var spanBase = Math.max(hi - lo, hi * 0.02, 1e-4);
    /* Optional synchronized market benchmark curve (沪深300 / SPY real points shown on tag) */
    var bmRefIdx = -1;
    var bmPrices = null;
    var bmLastVal = null;
    if (this.showBenchmark && ve > vs) {
      var candRef = clamp(this.t0Index - 28, vs, Math.min(ve - 1, this.t0Index));
      if (this.bars[candRef] && isFinite(this.bars[candRef].bmC) && this.bars[candRef].bmC > 0) {
        bmRefIdx = candRef;
        var refClose = this.bars[bmRefIdx].c;
        var refBm = this.bars[bmRefIdx].bmC;
        bmPrices = {};
        for (i = vs; i < ve; i++) {
          var bc = this.bars[i].bmC;
          if (!isFinite(bc) || bc <= 0) continue;
          var bp = refClose * (bc / refBm);
          bmPrices[i] = bp;
          bmLastVal = bc;
          if (bp >= lo - spanBase * 0.22 && bp <= hi + spanBase * 0.22) {
            if (bp < lo) lo = bp;
            if (bp > hi) hi = bp;
          }
        }
      }
    }
    for (i = 0; i < this.overlayLines.length; i++) {
      var ol = this.overlayLines[i];
      for (var j = 0; j < (ol.points || []).length; j++) {
        var pv = ol.points[j].price;
        if (pv >= lo - spanBase * 0.35 && pv <= hi + spanBase * 0.35) {
          if (pv < lo) lo = pv;
          if (pv > hi) hi = pv;
        }
      }
    }
    var padP = Math.max((hi - lo) * 0.11, hi * 0.008);
    lo -= padP;
    hi += padP;
    this._lastPriceRange = [lo, hi];

    var count = Math.max(1, ve - vs);
    var stepX = rect.w / (count + 1.8);
    var bodyW = clamp(stepX * 0.64, 2, 14);

    /* Horizontal price grid lines & right axis labels */
    ctx.strokeStyle = '#F1F4F8';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#8A95A5';
    ctx.font = '10px "SF Mono", Menlo, Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    var gridSteps = 4;
    for (i = 0; i <= gridSteps; i++) {
      var gy = Math.round(rect.y + (rect.priceH * i) / gridSteps) + 0.5;
      var gp = hi - ((hi - lo) * i) / gridSteps;
      ctx.beginPath();
      ctx.moveTo(rect.x, gy);
      ctx.lineTo(rect.x + rect.w, gy);
      ctx.stroke();
      ctx.fillText(fmtPrice(gp), rect.x + rect.w + 6, gy);
    }

    /* Volume separator hairline */
    ctx.strokeStyle = '#ECEFF4';
    ctx.beginPath();
    ctx.moveTo(rect.x, Math.round(rect.volTop - 3) + 0.5);
    ctx.lineTo(rect.x + rect.w, Math.round(rect.volTop - 3) + 0.5);
    ctx.stroke();

    /* T0 anchor subtle vertical guide */
    if (this.t0Index >= vs && this.t0Index < ve) {
      var t0x = Math.round(this._idxToX(this.t0Index, rect)) + 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 119, 6, 0.32)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(t0x, rect.y);
      ctx.lineTo(t0x, rect.volTop + rect.volH);
      ctx.stroke();
      ctx.restore();
    }

    /* Highlight selected bar (in post-match review Frame 3) */
    if (this.selectedBar !== null && this.selectedBar >= vs && this.selectedBar < ve) {
      var sx = this._idxToX(this.selectedBar, rect);
      ctx.fillStyle = 'rgba(37, 70, 232, 0.08)';
      ctx.fillRect(sx - stepX * 0.5, rect.y, stepX, rect.priceH + rect.volH + 6);
    }

    /* Volume histogram & Candlesticks */
    for (i = vs; i < ve; i++) {
      b = this.bars[i];
      var cx = this._idxToX(i, rect);
      var isUp = b.c >= b.o;
      var color = isUp ? pal.up : pal.down;

      /* Volume bar */
      var vh = clamp(((b.v || 0) / maxVol) * (rect.volH - 4), 1.5, rect.volH - 2);
      ctx.fillStyle = isUp ? pal.upVol : pal.downVol;
      ctx.fillRect(cx - bodyW / 2, rect.volTop + rect.volH - vh, bodyW, vh);

      /* Wick */
      var yH = this._priceToY(b.h, rect);
      var yL = this._priceToY(b.l, rect);
      var yO = this._priceToY(b.o, rect);
      var yC = this._priceToY(b.c, rect);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1, Math.min(1.6, bodyW * 0.22));
      ctx.beginPath();
      ctx.moveTo(Math.round(cx) + 0.5, yH);
      ctx.lineTo(Math.round(cx) + 0.5, yL);
      ctx.stroke();

      /* Body */
      var topY = Math.min(yO, yC);
      var bh = Math.max(1.4, Math.abs(yC - yO));
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyW / 2, topY, bodyW, bh);
    }

    /* Optional normalized market benchmark curve (sleek slate-violet dashed line, strictly clipped to price area) */
    if (this.showBenchmark && bmPrices && bmRefIdx >= 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(rect.x, rect.y, rect.w, rect.priceH);
      ctx.clip();
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.6;
      ctx.lineJoin = 'round';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      var bmStarted = false;
      var lastBmX = 0;
      var lastBmY = 0;
      for (i = vs; i < ve; i++) {
        if (typeof bmPrices[i] !== 'number') continue;
        var bx = this._idxToX(i, rect);
        var by = this._priceToY(bmPrices[i], rect);
        if (!bmStarted) {
          ctx.moveTo(bx, by);
          bmStarted = true;
        } else {
          ctx.lineTo(bx, by);
        }
        lastBmX = bx;
        lastBmY = by;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      if (bmStarted) {
        /* Subtle anchor ring at normalization reference point */
        var refX = this._idxToX(bmRefIdx, rect);
        var refY = this._priceToY(bmPrices[bmRefIdx], rect);
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(refX, refY, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        /* Real index name + live point label at end of benchmark line */
        var valStr = isFinite(bmLastVal) ? (bmLastVal >= 1000 ? Math.round(bmLastVal) : bmLastVal.toFixed(1)) : '';
        var tagTxt = (this.bmLabel || '大盘') + (valStr ? ' ' + valStr : '');
        ctx.font = 'bold 9.5px "SF Mono", Menlo, Consolas, "PingFang SC", sans-serif';
        var tw = ctx.measureText(tagTxt).width + 8;
        var tx = clamp(lastBmX - tw - 4, rect.x + 6, rect.x + rect.w - tw - 4);
        var ty = clamp(lastBmY - 12, rect.y + 26, rect.y + rect.priceH - 16);
        ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
        ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
        ctx.lineWidth = 1;
        ctx.fillRect(tx, ty, tw, 14);
        ctx.strokeRect(tx, ty, tw, 14);
        ctx.fillStyle = '#334155';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagTxt, tx + 4, ty + 7);
      }
      ctx.restore();
    }

    /* Optional 20-bar causal High / Low range reference lines */
    if (this.showRange20 && ve > vs) {
      var rEnd = ve - 1;
      var rStart = Math.max(0, rEnd - 19);
      var rHi = -Infinity;
      var rLo = Infinity;
      for (i = rStart; i <= rEnd; i++) {
        if (this.bars[i].h > rHi) rHi = this.bars[i].h;
        if (this.bars[i].l < rLo) rLo = this.bars[i].l;
      }
      if (isFinite(rHi) && isFinite(rLo)) {
        var xStart = this._idxToX(Math.max(vs, rStart), rect);
        var xEnd = rect.x + rect.w;
        var yRHi = Math.round(this._priceToY(rHi, rect)) + 0.5;
        var yRLo = Math.round(this._priceToY(rLo, rect)) + 0.5;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.55)';
        ctx.beginPath();
        ctx.moveTo(xStart, yRHi);
        ctx.lineTo(xEnd, yRHi);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(5, 150, 105, 0.55)';
        ctx.beginPath();
        ctx.moveTo(xStart, yRLo);
        ctx.lineTo(xEnd, yRLo);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = 'bold 9.5px "SF Mono", Menlo, Consolas, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = '#B91C1C';
        ctx.fillText('20H ' + fmtPrice(rHi), xEnd - 4, Math.max(rect.y + 12, yRHi - 2));
        ctx.textBaseline = 'top';
        ctx.fillStyle = '#047857';
        ctx.fillText('20L ' + fmtPrice(rLo), xEnd - 4, Math.min(rect.y + rect.priceH - 12, yRLo + 2));
        ctx.restore();
      }
    }

    /* 60EMA medium trend violet line */
    if (this.showEma60 && this._ema60.length) {
      ctx.save();
      ctx.strokeStyle = '#7C3AED';
      ctx.lineWidth = 1.45;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      var s60 = false;
      for (i = vs; i < ve; i++) {
        var v60 = this._ema60[i];
        if (!isFinite(v60)) continue;
        var x60 = this._idxToX(i, rect);
        var y60 = this._priceToY(v60, rect);
        if (!s60) { ctx.moveTo(x60, y60); s60 = true; } else { ctx.lineTo(x60, y60); }
      }
      ctx.stroke();
      ctx.restore();
    }

    /* 20EMA smooth blue line */
    if (this.showEma) {
      ctx.save();
      ctx.strokeStyle = '#2563EB';
      ctx.lineWidth = 1.75;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      var started = false;
      for (i = vs; i < ve; i++) {
        b = this.bars[i];
        if (!isFinite(b.ema)) continue;
        var ex = this._idxToX(i, rect);
        var ey = this._priceToY(b.ema, rect);
        if (!started) {
          ctx.moveTo(ex, ey);
          started = true;
        } else {
          ctx.lineTo(ex, ey);
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    /* 10EMA fast momentum amber line */
    if (this.showEma10 && this._ema10.length) {
      ctx.save();
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.3;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      var s10 = false;
      for (i = vs; i < ve; i++) {
        var v10 = this._ema10[i];
        if (!isFinite(v10)) continue;
        var x10 = this._idxToX(i, rect);
        var y10 = this._priceToY(v10, rect);
        if (!s10) { ctx.moveTo(x10, y10); s10 = true; } else { ctx.lineTo(x10, y10); }
      }
      ctx.stroke();
      ctx.restore();
    }

    /* Player-drawn lines (in-game & post-match review comparison!) */
    var latestBar = this.bars[this.bars.length - 1];
    this._drawUserLines(ctx, rect, vs, ve, latestBar);

    /* Pending first anchor point for Trend Line */
    if (this.pendingPt) {
      var ppx = this._idxToX(this.pendingPt.idx, rect);
      var ppy = this._priceToY(this.pendingPt.price, rect);
      ctx.save();
      ctx.fillStyle = '#0EA5E9';
      ctx.beginPath();
      ctx.arc(ppx, ppy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0369A1';
      ctx.font = 'bold 10px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('起点已定·点选第2点', clamp(ppx + 8, rect.x + 4, rect.x + rect.w - 96), clamp(ppy - 8, rect.y + 12, rect.y + rect.priceH - 8));
      ctx.restore();
    }

    /* System Overlay Lines (Post-match Frame 1 & Frame 2 animated geometry!) */
    this._drawSystemOverlays(ctx, rect, vs, ve);

    /* Markers (T0 anchor, Player & AI trade bubbles, Review pivot arrows) */
    this._drawMarkers(ctx, rect, vs, ve);

    /* Latest close price pill on right axis */
    if (latestBar) {
      var ly = clamp(this._priceToY(latestBar.c, rect), rect.y + 8, rect.y + rect.priceH - 8);
      var lUp = latestBar.c >= latestBar.o;
      ctx.fillStyle = lUp ? pal.up : pal.down;
      ctx.fillRect(rect.x + rect.w + 2, ly - 8, this._pad.right - 4, 16);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 10px "SF Mono", Menlo, Consolas, monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(fmtPrice(latestBar.c), rect.x + rect.w + 5, ly);
    }

    /* Bottom X-axis labels (zero date leakage during live play, collision-free spacing!) */
    ctx.fillStyle = '#8A95A5';
    ctx.font = '10px "SF Mono", Menlo, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    var labelEvery = Math.max(5, Math.round(count / (w < 420 ? 5 : 7)));
    var drawnXs = [];
    function canDrawX(xPos) {
      for (var dxi = 0; dxi < drawnXs.length; dxi++) {
        if (Math.abs(drawnXs[dxi] - xPos) < 34) return false;
      }
      return true;
    }
    /* Always prioritize T0 label first */
    if (this.t0Index >= vs && this.t0Index < ve) {
      var t0lx = this._idxToX(this.t0Index, rect);
      if (t0lx >= rect.x + 12 && t0lx <= rect.x + rect.w - 12) {
        ctx.fillStyle = '#B45309';
        ctx.font = 'bold 10px "SF Mono", Menlo, Consolas, monospace';
        ctx.fillText(this.bars[this.t0Index].label || 'T0', t0lx, rect.volTop + rect.volH + 5);
        drawnXs.push(t0lx);
      }
    }
    ctx.fillStyle = '#8A95A5';
    ctx.font = '10px "SF Mono", Menlo, Consolas, monospace';
    for (i = vs; i < ve; i++) {
      if (i === this.t0Index) continue;
      var isLast = i === ve - 1;
      if (isLast || (i - this.t0Index) % labelEvery === 0) {
        var lx = this._idxToX(i, rect);
        if (lx < rect.x + 14 || lx > rect.x + rect.w - 14) continue;
        if (!canDrawX(lx)) continue;
        ctx.fillText(this.bars[i].label || '', lx, rect.volTop + rect.volH + 5);
        drawnXs.push(lx);
      }
    }

    /* Crosshair overlay */
    if (this.hoverBar !== null && this.hoverBar >= vs && this.hoverBar < ve) {
      var hx = Math.round(this._idxToX(this.hoverBar, rect)) + 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(71, 85, 105, 0.45)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, rect.y);
      ctx.lineTo(hx, rect.volTop + rect.volH);
      ctx.stroke();
      if (this.hoverY !== null && this.hoverY >= rect.y && this.hoverY <= rect.y + rect.priceH) {
        var hy = Math.round(this.hoverY) + 0.5;
        ctx.beginPath();
        ctx.moveTo(rect.x, hy);
        ctx.lineTo(rect.x + rect.w, hy);
        ctx.stroke();
        var hp = this._yToPrice(hy, rect);
        ctx.setLineDash([]);
        ctx.fillStyle = '#1E293B';
        ctx.fillRect(rect.x + rect.w + 2, hy - 8, this._pad.right - 4, 16);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '10px "SF Mono", Menlo, Consolas, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(fmtPrice(hp), rect.x + rect.w + 5, hy);
      }
      ctx.restore();
    }

    ctx.restore();
  };

  KlineCanvas.prototype._drawUserLines = function (ctx, rect, vs, ve, latestBar) {
    if (!this.userLines.length) return;
    ctx.save();
    for (var i = 0; i < this.userLines.length; i++) {
      var ln = this.userLines[i];
      var isReview = Boolean(this.overlayLines.length);
      if (ln.kind === 'hline' || ln.kind === 'stop') {
        var ly = this._priceToY(ln.price, rect);
        if (ly < rect.y - 4 || ly > rect.y + rect.priceH + 4) continue;
        var breached = ln.kind === 'stop' && latestBar && !isReview && latestBar.l <= ln.price && latestBar.c <= ln.price * 1.003;
        ctx.strokeStyle = ln.kind === 'stop' ? '#E13B3B' : '#0284C7';
        ctx.lineWidth = breached ? 2.4 : 1.6;
        ctx.setLineDash(ln.kind === 'stop' ? [5, 3] : (isReview ? [4, 3] : []));
        ctx.beginPath();
        ctx.moveTo(rect.x, ly);
        ctx.lineTo(rect.x + rect.w, ly);
        ctx.stroke();
        ctx.setLineDash([]);

        var tag = breached
          ? '⚠ 触及你的防守线 ' + fmtPrice(ln.price)
          : (ln.kind === 'stop' ? (isReview ? '你的防守线 ' : '防守线 ') : (isReview ? '你的关键位 ' : '关键位 ')) + fmtPrice(ln.price);
        ctx.font = 'bold 10px -apple-system, "PingFang SC", sans-serif';
        var tw = ctx.measureText(tag).width + 10;
        var tx = rect.x + 6;
        var ty = clamp(ly - 16, rect.y + 2, rect.y + rect.priceH - 16);
        ctx.fillStyle = breached ? '#E13B3B' : (ln.kind === 'stop' ? 'rgba(225,59,59,0.9)' : 'rgba(2,132,199,0.88)');
        ctx.fillRect(tx, ty, tw, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, tx + 5, ty + 7.5);
      } else if (ln.kind === 'trend' && ln.p1 && ln.p2) {
        var dxIdx = Math.max(1, ln.p2.idx - ln.p1.idx);
        var slope = (ln.p2.price - ln.p1.price) / dxIdx;
        var endIdx = Math.min(this.bars.length - 1, Math.max(ln.p2.idx, ve - 1));
        var endPrice = ln.p1.price + slope * (endIdx - ln.p1.idx);
        var x1 = this._idxToX(ln.p1.idx, rect);
        var y1 = this._priceToY(ln.p1.price, rect);
        var x2 = this._idxToX(endIdx, rect);
        var y2 = this._priceToY(endPrice, rect);
        ctx.strokeStyle = '#0EA5E9';
        ctx.lineWidth = 1.8;
        ctx.setLineDash(isReview ? [5, 3] : []);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#0EA5E9';
        ctx.beginPath();
        ctx.arc(x1, y1, 3, 0, Math.PI * 2);
        ctx.arc(this._idxToX(ln.p2.idx, rect), this._priceToY(ln.p2.price, rect), 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  };

  KlineCanvas.prototype._drawSystemOverlays = function (ctx, rect, vs, ve) {
    if (!this.overlayLines.length) return;
    ctx.save();
    var placedLabels = [];
    for (var i = 0; i < this.overlayLines.length; i++) {
      var ln = this.overlayLines[i];
      var pts = ln.points || [];
      if (pts.length < 2) continue;
      var p0 = pts[0];
      var p1 = pts[pts.length - 1];
      var x0 = clamp(this._idxToX(p0.barIndex, rect), rect.x, rect.x + rect.w);
      var y0 = this._priceToY(p0.price, rect);
      var x1Full = clamp(this._idxToX(p1.barIndex, rect), rect.x, rect.x + rect.w);
      var y1Full = this._priceToY(p1.price, rect);
      var x1 = x0 + (x1Full - x0) * this.animProgress;
      var y1 = y0 + (y1Full - y0) * this.animProgress;

      ctx.strokeStyle = ln.color || '#2546E8';
      ctx.lineWidth = ln.width || 1.8;
      ctx.setLineDash(ln.style === 'dashed' ? [5, 4] : []);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      ctx.setLineDash([]);

      if (ln.label && this.animProgress > 0.65) {
        var lbl = ln.label + ' ' + fmtPrice(p1.price);
        ctx.font = 'bold 10px -apple-system, "PingFang SC", sans-serif';
        var tw = ctx.measureText(lbl).width + 10;
        var lx = clamp(x1Full - tw - 4, rect.x + 4, rect.x + rect.w - tw - 4);
        var ly = clamp(y1Full - 16, rect.y + 2, rect.y + rect.priceH - 16);
        /* Avoid vertical collision with already placed overlay pills */
        for (var tries = 0; tries < 4; tries++) {
          var hit = false;
          for (var pi = 0; pi < placedLabels.length; pi++) {
            var pl = placedLabels[pi];
            if (Math.abs(pl.y - ly) < 17 && lx < pl.x + pl.w + 4 && lx + tw + 4 > pl.x) {
              hit = true;
              ly = ly + 17 <= rect.y + rect.priceH - 16 ? ly + 17 : Math.max(rect.y + 2, ly - 17);
              break;
            }
          }
          if (!hit) break;
        }
        placedLabels.push({ x: lx, y: ly, w: tw });
        ctx.fillStyle = ln.color || '#2546E8';
        ctx.fillRect(lx, ly, tw, 15);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(lbl, lx + 5, ly + 7.5);
      }
    }
    ctx.restore();
  };

  KlineCanvas.prototype._drawMarkers = function (ctx, rect, vs, ve) {
    if (!this.markers.length) return;
    ctx.save();
    /* Stack offsets when multiple markers share the same bar & side */
    var stackMap = {};
    for (var i = 0; i < this.markers.length; i++) {
      var m = this.markers[i];
      if (m.barIndex < vs || m.barIndex >= ve) continue;
      var b = this.bars[m.barIndex];
      if (!b) continue;
      var side = m.pos === 'aboveBar' ? 'above' : 'below';
      var sk = m.barIndex + '_' + side;
      var slot = stackMap[sk] || 0;
      stackMap[sk] = slot + 1;

      var cx = this._idxToX(m.barIndex, rect);
      var anchorY = side === 'above'
        ? this._priceToY(b.h, rect) - 10 - slot * 18
        : this._priceToY(b.l, rect) + 12 + slot * 18;
      anchorY = clamp(anchorY, rect.y + 10, rect.y + rect.priceH - 10);

      var col = m.color || '#2546E8';
      ctx.fillStyle = col;
      ctx.beginPath();
      if (m.shape === 'arrowUp') {
        ctx.moveTo(cx, anchorY - 4);
        ctx.lineTo(cx - 4, anchorY + 3);
        ctx.lineTo(cx + 4, anchorY + 3);
        ctx.closePath();
        ctx.fill();
      } else if (m.shape === 'arrowDown') {
        ctx.moveTo(cx, anchorY + 4);
        ctx.lineTo(cx - 4, anchorY - 3);
        ctx.lineTo(cx + 4, anchorY - 3);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.arc(cx, anchorY, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (m.title) {
        ctx.font = 'bold 9.5px -apple-system, "PingFang SC", sans-serif';
        var tw = ctx.measureText(m.title).width + 8;
        var tx = clamp(cx - tw / 2, rect.x + 2, rect.x + rect.w - tw - 2);
        var ty = side === 'above' ? anchorY - 19 : anchorY + 5;
        ty = clamp(ty, rect.y + 1, rect.y + rect.priceH - 15);
        ctx.fillStyle = col;
        ctx.fillRect(tx, ty, tw, 14);
        ctx.fillStyle = '#FFFFFF';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(m.title, tx + tw / 2, ty + 7);
      }
    }
    ctx.restore();
  };

  /* ------------------------------------------------------------------ User Drawing Grader */
  function gradeUserDrawings(userLines, stdLines, stop0, atr0) {
    if (!userLines || !userLines.length) return null;
    var a = Math.max(Number(atr0) || 1, 1e-4);
    var res = [];
    var stopLine = null;
    var keyLines = [];
    var i;
    for (i = 0; i < userLines.length; i++) {
      if (userLines[i].kind === 'stop') stopLine = userLines[i];
      else if (userLines[i].kind === 'hline') keyLines.push(userLines[i]);
    }
    if (stopLine && isFinite(stop0)) {
      var diffAtr = Math.abs(stopLine.price - stop0) / a;
      if (diffAtr <= 0.45) {
        res.push({
          tone: 'good',
          title: '防守止损线画得很准（仅差 ' + diffAtr.toFixed(2) + ' ATR）',
          detail: '你标出的防守线（' + fmtPrice(stopLine.price) + '）几乎贴合客观结构证伪位（' + fmtPrice(stop0) + '），纪律锚点清晰！',
        });
      } else if (stopLine.price > stop0) {
        res.push({
          tone: 'warn',
          title: '你的防守止损线偏紧（高出标准位 ' + diffAtr.toFixed(1) + ' ATR）',
          detail: '止损设在结构内部容易被正常缩量洗盘扫出局；标准证伪防守位在 ' + fmtPrice(stop0) + '（信号棒/结构外沿）。',
        });
      } else {
        res.push({
          tone: 'warn',
          title: '你的防守止损线偏宽（低于标准位 ' + diffAtr.toFixed(1) + ' ATR）',
          detail: '防线给得过宽会放大单笔假突破亏损；标准结构证伪位在 ' + fmtPrice(stop0) + '，有效跌破就应果断减仓。',
        });
      }
    }
    if (keyLines.length && stdLines && stdLines.length) {
      var bestD = 99;
      var bestLbl = '';
      var bestStd = 0;
      var bestUsr = 0;
      for (i = 0; i < keyLines.length; i++) {
        for (var j = 0; j < stdLines.length; j++) {
          var sl = stdLines[j];
          if (sl.step !== 1 || !sl.points || !sl.points.length) continue;
          var sp = sl.points[sl.points.length - 1].price;
          var d = Math.abs(keyLines[i].price - sp) / a;
          if (d < bestD) {
            bestD = d;
            bestLbl = sl.label || '关键结构位';
            bestStd = sp;
            bestUsr = keyLines[i].price;
          }
        }
      }
      if (bestD <= 0.55) {
        res.push({
          tone: 'good',
          title: '精准找到「' + bestLbl + '」（误差 ' + bestD.toFixed(2) + ' ATR）',
          detail: '你盘中亲手画的关键位 ' + fmtPrice(bestUsr) + ' 与标准结构线 ' + fmtPrice(bestStd) + ' 高度重合，裸 K 找位能力出色！',
        });
      } else if (bestD < 10) {
        res.push({
          tone: 'warn',
          title: '关键位略有偏移（距「' + bestLbl + '」差 ' + bestD.toFixed(1) + ' ATR）',
          detail: '请对比图上青色虚线（你的画线）与蓝色实线（标准结构位），多关注多次触碰形成的前高/箱沿。',
        });
      }
    }
    if (!res.length) {
      res.push({
        tone: 'good',
        title: '已叠加你盘中绘制的 ' + userLines.length + ' 条趋势参考线',
        detail: '对比青色虚线（你的视角）与系统标准结构线，复盘自己在趋势斜率与拐点锚定上的差异。',
      });
    }
    return res;
  }

  /* ------------------------------------------------------------------ Mini Thumb & Equity Charts */
  function renderCandleThumb(canvas, oArr, hArr, lArr, cArr, paletteKey) {
    if (!canvas || !cArr || !cArr.length) return;
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth || 220;
    var h = canvas.clientHeight || 58;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    var pal = PALETTES[paletteKey === 'us' ? 'us' : 'cn'];
    var lo = Infinity;
    var hi = -Infinity;
    var n = cArr.length;
    var i;
    for (i = 0; i < n; i++) {
      if (lArr[i] < lo) lo = lArr[i];
      if (hArr[i] > hi) hi = hArr[i];
    }
    var pad = Math.max((hi - lo) * 0.1, 1e-4);
    lo -= pad;
    hi += pad;
    var step = (w - 8) / Math.max(n, 1);
    var bw = Math.max(1.2, step * 0.62);
    for (i = 0; i < n; i++) {
      var x = 4 + i * step + step / 2;
      var up = cArr[i] >= oArr[i];
      var col = up ? pal.up : pal.down;
      var yH = 3 + (1 - (hArr[i] - lo) / (hi - lo)) * (h - 6);
      var yL = 3 + (1 - (lArr[i] - lo) / (hi - lo)) * (h - 6);
      var yO = 3 + (1 - (oArr[i] - lo) / (hi - lo)) * (h - 6);
      var yC = 3 + (1 - (cArr[i] - lo) / (hi - lo)) * (h - 6);
      ctx.strokeStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yH);
      ctx.lineTo(x, yL);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.fillRect(x - bw / 2, Math.min(yO, yC), bw, Math.max(1, Math.abs(yC - yO)));
    }
    ctx.restore();
  }

  function renderEquityMini(canvas, playerCurve, aiCurve) {
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth || 300;
    var h = canvas.clientHeight || 86;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    var pPts = playerCurve || [];
    var aPts = aiCurve || [];
    if (pPts.length < 2) {
      ctx.fillStyle = '#94A3B8';
      ctx.font = '11px -apple-system, "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('完成首日推演后实时绘制双净值曲线', w / 2, h / 2 + 3);
      ctx.restore();
      return;
    }

    var lo = Infinity;
    var hi = -Infinity;
    var i;
    for (i = 0; i < pPts.length; i++) {
      if (pPts[i].equity < lo) lo = pPts[i].equity;
      if (pPts[i].equity > hi) hi = pPts[i].equity;
    }
    for (i = 0; i < aPts.length; i++) {
      if (aPts[i].equity < lo) lo = aPts[i].equity;
      if (aPts[i].equity > hi) hi = aPts[i].equity;
    }
    var sp = Math.max(hi - lo, 1200);
    lo -= sp * 0.14;
    hi += sp * 0.14;

    var left = 8;
    var right = w - 8;
    var top = 8;
    var bot = h - 10;
    var n = Math.max(pPts.length, aPts.length, 2);
    function gx(idx) { return left + (idx / Math.max(n - 1, 1)) * (right - left); }
    function gy(val) { return top + (1 - (val - lo) / (hi - lo)) * (bot - top); }

    /* Baseline 100k dashed */
    var baseEq = pPts[0].equity;
    var by = gy(baseEq);
    ctx.strokeStyle = '#E2E8F0';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(left, by);
    ctx.lineTo(right, by);
    ctx.stroke();
    ctx.setLineDash([]);

    /* AI dashed amber curve */
    if (aPts.length >= 2) {
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      for (i = 0; i < aPts.length; i++) {
        if (i === 0) ctx.moveTo(gx(i), gy(aPts[i].equity));
        else ctx.lineTo(gx(i), gy(aPts[i].equity));
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }

    /* Player solid Klein blue curve */
    ctx.strokeStyle = '#2546E8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (i = 0; i < pPts.length; i++) {
      if (i === 0) ctx.moveTo(gx(i), gy(pPts[i].equity));
      else ctx.lineTo(gx(i), gy(pPts[i].equity));
    }
    ctx.stroke();
    ctx.restore();
  }

  function renderRadarSvg(skills) {
    /* 5-Axis Price Action Skill Radar */
    var cx = 115;
    var cy = 108;
    var R = 64;
    var axes = [
      { key: 'cycle_read', label: '周期与画线' },
      { key: 'follow_add', label: '右侧跟随' },
      { key: 'invalid_cut', label: '证伪止损' },
      { key: 'climax_protect', label: '高潮锁利' },
      { key: 'short_flip', label: '双向反手' },
    ];
    var map = {};
    var i;
    for (i = 0; i < (skills || []).length; i++) map[skills[i].key] = skills[i];
    var dirs = [];
    for (i = 0; i < 5; i++) {
      var ang = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
      dirs.push([Math.cos(ang), Math.sin(ang)]);
    }
    var grids = [0.33, 0.66, 1.0].map(function (lv) {
      var pts = dirs.map(function (d) { return (cx + d[0] * R * lv).toFixed(1) + ',' + (cy + d[1] * R * lv).toFixed(1); }).join(' ');
      return '<polygon points="' + pts + '" fill="none" stroke="#E2E8F0" stroke-width="1"/>';
    }).join('');
    var spokes = dirs.map(function (d) {
      return '<line x1="' + cx + '" y1="' + cy + '" x2="' + (cx + d[0] * R).toFixed(1) + '" y2="' + (cy + d[1] * R).toFixed(1) + '" stroke="#E2E8F0" stroke-width="1"/>';
    }).join('');
    var vals = axes.map(function (a) {
      var s = map[a.key] && map[a.key].score !== null ? map[a.key].score : 45;
      return clamp(s, 18, 100) / 100;
    });
    var polyPts = vals.map(function (v, idx) {
      return (cx + dirs[idx][0] * R * v).toFixed(1) + ',' + (cy + dirs[idx][1] * R * v).toFixed(1);
    }).join(' ');
    var dots = vals.map(function (v, idx) {
      return '<circle cx="' + (cx + dirs[idx][0] * R * v).toFixed(1) + '" cy="' + (cy + dirs[idx][1] * R * v).toFixed(1) + '" r="3.5" fill="#2546E8"/>';
    }).join('');
    var labels = axes.map(function (a, idx) {
      var lx = cx + dirs[idx][0] * (R + 22);
      var ly = cy + dirs[idx][1] * (R + 18) + 3;
      var anchor = Math.abs(dirs[idx][0]) < 0.2 ? 'middle' : (dirs[idx][0] > 0 ? 'start' : 'end');
      if (anchor === 'start') lx -= 6;
      if (anchor === 'end') lx += 6;
      return '<text x="' + lx.toFixed(1) + '" y="' + ly.toFixed(1) + '" text-anchor="' + anchor + '" font-size="10" font-weight="600" fill="#334155">' + a.label + '</text>';
    }).join('');
    return '<svg viewBox="0 0 230 214" class="radar-svg">' + grids + spokes + '<polygon points="' + polyPts + '" fill="rgba(37,70,232,0.16)" stroke="#2546E8" stroke-width="2"/>' + dots + labels + '</svg>';
  }

  window.PA_CHART = {
    KlineCanvas: KlineCanvas,
    gradeUserDrawings: gradeUserDrawings,
    renderCandleThumb: renderCandleThumb,
    renderEquityMini: renderEquityMini,
    renderRadarSvg: renderRadarSvg,
    fmtPrice: fmtPrice,
  };
}());
