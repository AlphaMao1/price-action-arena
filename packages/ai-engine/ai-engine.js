/* PA-Arena v3.1 · Offline ES2017 Causal AI Engine, Dynamic Entry Shifter & Review Prompt Builder */
(function () {
  'use strict';

  var HORIZON = 15;
  var HORIZON_SWING = 5;
  var PAST_BARS = 60;

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function round10(v) {
    return Math.round(Math.round(v * 10) / 10 * 10) / 10;
  }

  function r2(v) {
    return Math.round(v * 100) / 100;
  }

  /* ------------------------------------------------------------- Bit-Exact Causal Bar Features */
  function computeCausalBarFeatures(o, h, l, c, v) {
    var n = c.length;
    var ema20 = new Array(n);
    var ema60 = new Array(n);
    var atr14 = new Array(n);
    var atr5 = new Array(n);
    var rv20 = new Array(n);
    var ret1Pct = new Array(n);
    var a20 = 2.0 / 21.0;
    var a60 = 2.0 / 61.0;
    var aAtr14 = 1.0 / 14.0;
    var aAtr5 = 1.0 / 5.0;
    var i;

    ema20[0] = c[0];
    ema60[0] = c[0];
    var tr0 = Math.max(h[0] - l[0], c[0] * 0.01, 1e-6);
    atr14[0] = tr0;
    atr5[0] = tr0;
    ret1Pct[0] = 0;

    for (i = 1; i < n; i++) {
      ema20[i] = ema20[i - 1] + a20 * (c[i] - ema20[i - 1]);
      ema60[i] = ema60[i - 1] + a60 * (c[i] - ema60[i - 1]);
      var tr = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]), 1e-6);
      atr14[i] = atr14[i - 1] + aAtr14 * (tr - atr14[i - 1]);
      atr5[i] = atr5[i - 1] + aAtr5 * (tr - atr5[i - 1]);
      ret1Pct[i] = (c[i] - c[i - 1]) / Math.max(c[i - 1], 1e-6);
    }

    for (i = 0; i < n; i++) {
      if (i <= 2) {
        rv20[i] = Math.max((atr14[i] / Math.max(c[i], 1e-6)) * 0.75, 0.012);
      } else {
        var loI = Math.max(1, i - 19);
        var cnt = i - loI + 1;
        var sum = 0;
        var j;
        for (j = loI; j <= i; j++) sum += ret1Pct[j];
        var mean = sum / cnt;
        var sq = 0;
        for (j = loI; j <= i; j++) {
          var diff = ret1Pct[j] - mean;
          sq += diff * diff;
        }
        rv20[i] = Math.max(Math.sqrt(sq / cnt), 0.008);
      }
    }

    var pairOv = new Array(n);
    var X = new Array(n);
    var closePos = new Array(n);
    var bodyAtr = new Array(n);
    var upWick = new Array(n);
    var dnWick = new Array(n);
    var emaSlope5 = new Array(n);
    var distEma20 = new Array(n);
    var volRatio20 = new Array(n);

    for (i = 0; i < n; i++) {
      var a = Math.max(atr14[i], 1e-6);
      var rng = Math.max(h[i] - l[i], 1e-6);
      var cp = (c[i] - l[i]) / rng - 0.5;
      var ba = clamp((c[i] - o[i]) / a, -4, 4);
      var uw = clamp((h[i] - Math.max(o[i], c[i])) / rng, 0, 1);
      var dw = clamp((Math.min(o[i], c[i]) - l[i]) / rng, 0, 1);
      var ra = clamp((h[i] - l[i]) / a, 0, 6);
      var ga = 0;
      var r1 = 0;
      var r3 = 0;
      var r5 = 0;
      var r10 = 0;
      var r20 = 0;
      var slp5 = 0;
      pairOv[i] = 0.5;
      if (i >= 1) {
        ga = clamp((o[i] - c[i - 1]) / a, -3, 3);
        r1 = clamp((c[i] - c[i - 1]) / a, -4, 4);
        var loOv = Math.max(l[i], l[i - 1]);
        var hiOv = Math.min(h[i], h[i - 1]);
        var sp = Math.max(h[i], h[i - 1]) - Math.min(l[i], l[i - 1]);
        pairOv[i] = sp > 1e-6 ? Math.max(0, hiOv - loOv) / sp : 0.5;
      }
      if (i >= 3) r3 = clamp((c[i] - c[i - 3]) / a, -6, 6);
      if (i >= 5) {
        r5 = clamp((c[i] - c[i - 5]) / a, -7, 7);
        slp5 = clamp((ema20[i] - ema20[i - 5]) / a, -3, 3);
      }
      if (i >= 10) r10 = clamp((c[i] - c[i - 10]) / a, -9, 9);
      if (i >= 20) r20 = clamp((c[i] - c[i - 20]) / a, -12, 12);

      var d20 = clamp((c[i] - ema20[i]) / a, -6, 6);
      var d60 = clamp((c[i] - ema60[i]) / a, -8, 8);
      var vcpr = clamp(atr5[i] / a, 0.2, 2.8);

      var vr = 1.0;
      if (i >= 1) {
        var vs = Math.max(0, i - 20);
        var vSum = 0;
        var k;
        for (k = vs; k < i; k++) vSum += v[k];
        vr = clamp(v[i] / Math.max(vSum / (i - vs), 1.0), 0.1, 5.0);
      }

      var ov8 = 0.5;
      if (i >= 1) {
        var os = Math.max(1, i - 7);
        var oSum = 0;
        var m;
        for (m = os; m <= i; m++) oSum += pairOv[m];
        ov8 = oSum / (i - os + 1);
      }

      var rs = Math.max(0, i - 19);
      var h20 = h[rs];
      var l20 = l[rs];
      var q;
      for (q = rs + 1; q <= i; q++) {
        if (h[q] > h20) h20 = h[q];
        if (l[q] < l20) l20 = l[q];
      }
      var pr20 = (c[i] - l20) / Math.max(h20 - l20, 1e-6);

      closePos[i] = cp;
      bodyAtr[i] = ba;
      upWick[i] = uw;
      dnWick[i] = dw;
      emaSlope5[i] = slp5;
      distEma20[i] = d20;
      volRatio20[i] = vr;
      X[i] = [cp, ba, uw, dw, ra, ga, r1, r3, r5, r10, r20, slp5, d20, d60, vcpr, vr, ov8, pr20];
    }

    return {
      ema20: ema20,
      ema60: ema60,
      atr14: atr14,
      rv20: rv20,
      closePos: closePos,
      bodyAtr: bodyAtr,
      upWick: upWick,
      dnWick: dnWick,
      emaSlope5: emaSlope5,
      distEma20: distEma20,
      volRatio20: volRatio20,
      X: X,
    };
  }

  function detectCnLimits(code, h, l, c) {
    var n = c.length;
    var lu = new Array(n);
    var ld = new Array(n);
    var i;
    for (i = 0; i < n; i++) {
      lu[i] = false;
      ld[i] = false;
    }
    if (code === 'sh.000300') return { lu: lu, ld: ld };
    var is20 = code.indexOf('sz.300') === 0 || code.indexOf('sh.688') === 0;
    var lim = is20 ? 0.194 : 0.095;
    for (i = 1; i < n; i++) {
      var r = (c[i] - c[i - 1]) / Math.max(c[i - 1], 1e-6);
      if (r >= lim && Math.abs(c[i] - h[i]) <= Math.max(c[i] * 0.002, 1e-4)) lu[i] = true;
      if (r <= -lim && Math.abs(c[i] - l[i]) <= Math.max(c[i] * 0.002, 1e-4)) ld[i] = true;
    }
    return { lu: lu, ld: ld };
  }

  /* Exact Tree Path-Delta Attribution (mirrors Python `predict_compact_forest`) */
  function predictCompactForest(trees, x) {
    var total = 0;
    var contrib = new Array(x.length);
    var i;
    for (i = 0; i < x.length; i++) contrib[i] = 0;
    for (i = 0; i < trees.length; i++) {
      var cur = trees[i];
      while (cur.length > 1) {
        var fIdx = cur[0];
        var thr = cur[1];
        var left = cur[2];
        var right = cur[3];
        var parentVal = cur[4];
        var nxt = x[fIdx] <= thr ? left : right;
        var childVal = nxt.length === 1 ? nxt[0] : nxt[4];
        contrib[fIdx] += childVal - parentVal;
        cur = nxt;
      }
      total += cur[0];
    }
    return { pred: total, contrib: contrib };
  }

  function scoreFromQuantiles(zVal, quantiles) {
    if (!quantiles || !quantiles.length) return 50;
    var n = quantiles.length;
    if (zVal <= quantiles[0]) return 6;
    if (zVal >= quantiles[n - 1]) return 95;
    var i;
    for (i = 0; i < n - 1; i++) {
      if (zVal <= quantiles[i + 1]) {
        var span = Math.max(quantiles[i + 1] - quantiles[i], 1e-6);
        var frac = (zVal - quantiles[i]) / span;
        var pct = (i + frac) / (n - 1);
        return Math.round(clamp(6 + pct * 89, 5, 96));
      }
    }
    return 50;
  }

  function describeCandle(b, atr, volRatio) {
    var rng = Math.max(b.h - b.l, 1e-6);
    var body = b.c - b.o;
    var absB = Math.abs(body);
    var bAtr = absB / Math.max(atr, 1e-6);
    var cpos = (b.c - b.l) / rng;
    var uw = (b.h - Math.max(b.o, b.c)) / rng;
    var dw = (Math.min(b.o, b.c) - b.l) / rng;
    var volTag = volRatio >= 1.55 ? '放量' : (volRatio <= 0.72 ? '缩量' : '');

    if (bAtr < 0.22) {
      if (uw > 0.42 && dw < 0.25) return volTag + '长上影犹豫棒（上方抛压明显）';
      if (dw > 0.42 && uw < 0.25) return volTag + '长下影探底回升棒（低位有承接）';
      return volTag + '十字星 / 小实体拉锯棒';
    }
    if (body > 0) {
      if (bAtr >= 0.9 && cpos >= 0.75) return volTag + '饱满强阳趋势棒（尾盘买盘坚决）';
      if (uw >= 0.36) return volTag + '冲高回落上影阳线（上方遇阻分歧）';
      if (dw >= 0.36) return volTag + '探底反攻下影阳线（买盘承接有力）';
      return volTag + '实体中阳线（收于日内前 ' + Math.max(5, Math.round((1 - cpos) * 100)) + '%）';
    }
    if (bAtr >= 0.9 && cpos <= 0.25) return volTag + '大实体强阴线（空头全程压盘）';
    if (dw >= 0.36) return volTag + '下影承接阴线（杀跌遇逢低买盘）';
    if (uw >= 0.36) return volTag + '冲高砸回流星阴线（上方强拒绝）';
    return volTag + '实体中阴线（买盘退守）';
  }

  function buildPlainActionReason(evCode, wPrev, wAfter, mkt, topFactorName, candleDesc, t1Locked) {
    var p0 = Math.round(wPrev * 100);
    var p1 = Math.round(wAfter * 100);
    var s0 = p0 > 0 ? '+' + p0 + '%' : p0 + '%';
    var s1 = p1 > 0 ? '+' + p1 + '%' : p1 + '%';
    if (mkt === 'CN') {
      s0 = p0 + '%';
      s1 = p1 + '%';
    }

    if (evCode === 'limit_up_block') return '触发封涨停板无法追买，维持原仓 ' + s1;
    if (evCode === 'limit_down_lock') return '跌停板锁死卖盘流动性，被动持仓 ' + s1;
    if (evCode === 'stop_cut') {
      if (t1Locked && wAfter > 0.05) {
        return '收盘跌穿结构防守线已发止损信号，受 A 股 T+1 当日锁定暂降至 ' + s1 + '，次日优先出清';
      }
      if (wPrev > 0.05 && wAfter < 0.05) {
        return '收盘有效跌破结构防守线，原看多前提证伪，果断清仓 ' + s0 + '→' + s1 + ' 躲开主跌';
      }
      return '仍处于破位证伪区下方，纪律空仓观望等待右侧重构';
    }
    if (evCode === 'flip_short_invalid') {
      if (wPrev > 0.05) return '假突破跌破结构防守线并收弱，多头被套，T+0 果断反手做空 ' + s0 + '→' + s1;
      if (wAfter < wPrev - 0.05) return '破位后空头动能延续，顺势加空 ' + s0 + '→' + s1;
      return '价格压在防守线与均线下方，稳持空单 ' + s1;
    }
    if (evCode === 'ema_break_short') {
      if (wPrev > 0.05) return '中阴有效跌穿 20EMA 且收在低端，短线空头占优，T+0 主动平多反手做空 ' + s0 + '→' + s1;
      if (wAfter < wPrev - 0.04) return '跌穿 20EMA 后空头动能走强，顺势建空/加空 ' + s0 + '→' + s1;
      return '价格受压于 20EMA 下方，稳持空仓 ' + s1;
    }
    if (evCode === 'short_stop_cut') {
      return wPrev < -0.05
        ? '价格向上突破空头防守位，做空前提证伪，果断平空止损 ' + s0 + '→' + s1
        : '空头结构已破坏，空仓观察';
    }
    if (evCode === 'squeeze_flip_long') {
      if (wPrev < -0.05) return '强阳反包突破空头止损位与 20EMA，空头回补轧空，T+0 果断反手做多 ' + s0 + '→' + s1;
      if (wAfter > wPrev + 0.04) return '轧空多头动能延续，顺势加仓 ' + s0 + '→' + s1;
      return '轧空多头动能延续，稳守多仓 ' + s1;
    }
    if (evCode === 't0_short_probe') {
      return '下降通道遇阻出现空头信号棒，先开 ' + s1 + ' 试探空仓，等待次日阴线跟随';
    }
    if (evCode === 'short_follow_press') {
      return wAfter < wPrev - 0.05
        ? '跌破 T0 低点走出空头跟随棒，顺势加空 ' + s0 + '→' + s1 + ' 吃主跌段'
        : '空头通道顺畅延续，坚定持空 ' + s1;
    }
    if (evCode === 'climax_t0_trim' || evCode === 'climax_t0_guard') {
      return '高位远离 20EMA 出现放量分歧，老仓先减仓落袋 ' + s0 + '→' + s1 + '，余仓紧盯分歧棒底';
    }
    if (evCode === 'climax_t0_hold') {
      return '高位虽有换手但收盘依然强韧、未现明显派发，先稳持 ' + s1 + ' 老仓观后效';
    }
    if (evCode === 'flag_break_press') {
      return wAfter > wPrev + 0.05
        ? '守住分歧底并放量反包新高，确认强势紧旗形二波，顺势推仓 ' + s0 + '→' + s1
        : '紧旗形二波主升延续，高仓位 ' + s1 + ' 拿住波段';
    }
    if (evCode === 'climax_trail_trim' || evCode === 'trail_take_profit') {
      return '连续拉升远离 20EMA 后出现高位回吐信号，分档锁利减仓 ' + s0 + '→' + s1;
    }
    if (evCode === 't0_long_probe') {
      return 'T0 出现右侧结构信号棒，遵循试探纪律先建 ' + s1 + ' 试探仓，静候次日跟随确认';
    }
    if (evCode === 'long_follow_press') {
      return wAfter > wPrev + 0.05
        ? '站稳 T0 高点走出有效跟随阳棒，右侧确认加仓 ' + s0 + '→' + s1
        : '右侧主升惯性完好，稳守 ' + s1 + ' 让利润奔跑';
    }

    var delta = wAfter - wPrev;
    if (Math.abs(delta) < 0.05) {
      if (Math.abs(wAfter) < 0.05) return '盘面多空优势尚不明确（' + topFactorName + '），继续空仓等待清晰信号';
      return '当前结构未破坏（' + topFactorName + '），稳守仓位 ' + s1 + ' 不被杂波洗走';
    }
    if (delta > 0) {
      return wPrev < -0.05
        ? '空头动能衰减（' + topFactorName + '），先回补减空 ' + s0 + '→' + s1
        : '价格行为信号转强（' + topFactorName + '），顺势加仓 ' + s0 + '→' + s1;
    }
    return wAfter < -0.05
      ? '空头压制增强（' + topFactorName + '），顺势做空/加空 ' + s0 + '→' + s1
      : '短线动能转弱（' + topFactorName + '），主动控仓减至 ' + s1;
  }

  /* ------------------------------------------------------------- Dynamic Session Builder & Real-Time AI Solver */
  function createPlayableInstance(rawLevel, opts) {
    var modelRoot = window.PA_MODEL;
    var mkt = rawLevel.mkt;
    var mod = modelRoot.models[mkt];
    var spec = modelRoot.markets[mkt];
    var shift = opts && typeof opts.shift === 'number' ? opts.shift : 0;
    var maskScale = opts && typeof opts.maskScale === 'number' ? opts.maskScale : 1.0;

    /* Enforce per-level safe causal shifts (prevents stop0 lookahead, inverted setup side, or overrunning pivot day) */
    var anchor = rawLevel.anchor;
    var allowedShifts = (rawLevel.shifts && rawLevel.shifts.length) ? rawLevel.shifts : [0];
    if (allowedShifts.indexOf(shift) === -1) shift = 0;
    var maxRight = rawLevel.c.length - 1 - HORIZON - anchor;
    var minLeft = (PAST_BARS - 1) - anchor;
    shift = clamp(shift, minLeft, maxRight);
    var i0 = anchor + shift;

    /* Run exact causal feature & tree inference on UNSCALED real prices (invariant to linear price scaling!) */
    var o = rawLevel.o;
    var h = rawLevel.h;
    var l = rawLevel.l;
    var c = rawLevel.c;
    var v = rawLevel.v;
    var feats = computeCausalBarFeatures(o, h, l, c, v);
    var lims = mkt === 'CN' ? detectCnLimits(rawLevel.code, h, l, c) : { lu: [], ld: [] };

    /* Causal stop0 anchored to real structure; if shifted before original T0, adjust conservatively */
    var stop0 = rawLevel.stop0;
    var c0 = c[i0];
    var h0 = h[i0];
    var l0 = l[i0];
    var atr0 = Math.max(feats.atr14[i0], 1e-6);
    var isShortSetup = stop0 > c0;
    var initW = rawLevel.iw || 0;

    /* Stage 1 + Stage 2 predictions + Exact Path Feature Contributions */
    var baseZ = new Array(HORIZON);
    var baseContrib = new Array(HORIZON);
    var k;
    for (k = 0; k < HORIZON; k++) {
      var r1 = predictCompactForest(mod.mean_trees, feats.X[i0 + k]);
      baseZ[k] = r1.pred;
      baseContrib[k] = r1.contrib;
    }

    var TMat = new Array(HORIZON);
    var tacZ = new Array(HORIZON);
    var tacContrib = new Array(HORIZON);
    var maxC = c0;
    var minC = c0;
    var ftEma = 0;
    for (k = 0; k < HORIZON; k++) {
      var idx = i0 + k;
      var ck = c[idx];
      if (k > 0) {
        if (ck > maxC) maxC = ck;
        if (ck < minC) minC = ck;
      }
      var prog = clamp((ck - c0) / atr0, -8, 8);
      var ddPk = clamp((maxC - ck) / atr0, 0, 8);
      var bncLo = clamp((ck - minC) / atr0, 0, 8);
      var cush = clamp((ck - stop0) / atr0, -5, 8);
      var sBrk = ck < stop0 ? 1.0 : 0.0;
      var beyH0 = clamp((ck - h0) / atr0, -6, 8);
      var barSig = feats.bodyAtr[idx] + 0.8 * feats.closePos[idx];
      ftEma = k === 0 ? barSig : 0.55 * ftEma + 0.45 * barSig;
      var climaxRev = (feats.distEma20[idx] >= 1.8 && (feats.upWick[idx] >= 0.35 || feats.bodyAtr[idx] <= -0.55)) ? 1.0 : 0.0;
      TMat[k] = [baseZ[k], prog, ddPk, bncLo, cush, sBrk, beyH0, clamp(ftEma, -4, 4), climaxRev, initW];
      var r2Res = predictCompactForest(mod.tac_trees, TMat[k]);
      tacZ[k] = r2Res.pred;
      tacContrib[k] = r2Res.contrib;
    }

    /* Stateful 10%-step execution mirror */
    var p = mod.params;
    var actions = spec.actions;
    var fee = spec.fee;
    var tPlus1 = spec.t_plus_1;
    var allowShort = spec.allow_short;

    var muRaw = new Array(HORIZON);
    var zCombArr = new Array(HORIZON);
    for (k = 0; k < HORIZON; k++) {
      var idx2 = i0 + k;
      var bearReg = c[idx2] < feats.ema20[idx2] && feats.emaSlope5[idx2] < -0.06;
      var bullReg = c[idx2] > feats.ema20[idx2] && feats.emaSlope5[idx2] > 0.06;
      var ctx = 0;
      if (bullReg) ctx += 0.14 + 0.08 * clamp(feats.bodyAtr[idx2], -1.5, 1.5);
      else if (bearReg) ctx -= 0.18 - 0.08 * clamp(feats.bodyAtr[idx2], -1.5, 1.5);
      else ctx += 0.07 * clamp(feats.bodyAtr[idx2], -1.5, 1.5);

      var zc = ((1.0 - p.alpha_tac) * baseZ[k] + p.alpha_tac * tacZ[k] + 0.35 * ctx) * p.z_scale;
      zCombArr[k] = zc;
      muRaw[k] = (zc / Math.sqrt(HORIZON_SWING)) * feats.rv20[idx2];
    }

    var muSm = new Array(HORIZON);
    muSm[0] = muRaw[0];
    for (k = 1; k < HORIZON; k++) {
      muSm[k] = (1.0 - p.tau_ema) * muSm[k - 1] + p.tau_ema * muRaw[k];
    }

    var wPrev = initW;
    var sellable = initW;
    var longInv = false;
    var shortInv = false;
    var peakC = c0;
    var aiDaily = new Array(HORIZON);
    var barMeta = modelRoot.bar_features;
    var tacMeta = modelRoot.tac_features;

    for (k = 0; k < HORIZON; k++) {
      var bi = i0 + k;
      var ck2 = c[bi];
      if (k > 0 && ck2 > peakC) peakC = ck2;
      var lu = Boolean(lims.lu[bi]);
      var ld = Boolean(lims.ld[bi]);
      var lockedMin = tPlus1 ? Math.max(0, Math.round((wPrev - sellable) * 10000) / 10000) : -999;
      var var1d = Math.max(feats.rv20[bi] * feats.rv20[bi], 1e-5);

      var bAtr = feats.bodyAtr[bi];
      var cp01 = feats.closePos[bi] + 0.5;
      var uw2 = feats.upWick[bi];
      var d20 = feats.distEma20[bi];
      var e20 = feats.ema20[bi];
      var evCode = 'merton';
      var forcedTarget = null;
      var muEff = muSm[k];
      var lamEff = p.lam_tc;

      if (!isShortSetup) {
        if (ck2 < stop0 && !(cp01 >= 0.72 && bAtr >= 0.35)) longInv = true;
        else if (longInv && ck2 > Math.max(stop0 + 0.35 * atr0, e20) && bAtr >= 0.30 && cp01 >= 0.60) longInv = false;
        if (longInv) {
          if (allowShort && ck2 < e20) {
            /* Global T+0: Structure invalidated AND closed below 20EMA -> decisive short flip (no lagging slope lock!) */
            var dnDepth = Math.max(0, (stop0 - ck2) / atr0) + Math.max(0, -bAtr) * 0.45;
            var sc = round10(-0.5 - 0.25 * Math.min(1.6, dnDepth));
            forcedTarget = Math.max(-0.9, Math.min(-0.5, sc));
            evCode = 'flip_short_invalid';
          } else {
            forcedTarget = 0.0;
            evCode = 'stop_cut';
          }
        }
      }

      if (isShortSetup && allowShort) {
        if (ck2 > stop0 && !(cp01 <= 0.28 && bAtr <= -0.35)) shortInv = true;
        else if (shortInv && ck2 < Math.min(stop0 - 0.45 * atr0, e20) && bAtr <= -0.40 && cp01 <= 0.35) shortInv = false;
        if (shortInv) {
          if (ck2 > e20 && (bAtr >= 0.25 || cp01 >= 0.60)) {
            var lc = round10(0.4 + 0.3 * Math.min(1.5, Math.max(0, (ck2 - stop0) / atr0 + Math.max(0, bAtr) * 0.4)));
            forcedTarget = Math.min(0.8, Math.max(0.4, lc));
            evCode = 'squeeze_flip_long';
          } else {
            forcedTarget = 0.0;
            evCode = 'short_stop_cut';
          }
        } else {
          if (k === 0) {
            forcedTarget = (bAtr <= -0.35 || cp01 <= 0.35) ? -0.4 : -0.3;
            evCode = 't0_short_probe';
          } else if (ck2 < l0 && (bAtr <= -0.15 || ck2 < e20)) {
            var progDn = Math.max(0, (c0 - ck2) / atr0);
            forcedTarget = Math.max(-0.9, round10(-0.6 - 0.15 * Math.min(2.0, progDn)));
            evCode = 'short_follow_press';
          } else if (ck2 < e20 && bAtr < 0.25) {
            muEff = Math.min(muEff, -0.0022);
            lamEff = p.lam_tc * 0.6;
          }
        }
      }

      if (forcedTarget === null && initW >= 0.5) {
        if (k === 0) {
          if ((uw2 >= 0.40 && cp01 <= 0.48) || bAtr <= -0.45) {
            forcedTarget = 0.4;
            evCode = 'climax_t0_trim';
          } else if (uw2 >= 0.30 || bAtr <= -0.15) {
            forcedTarget = 0.5;
            evCode = 'climax_t0_guard';
          } else {
            forcedTarget = 0.7;
            evCode = 'climax_t0_hold';
          }
        } else if (k >= 1 && !longInv) {
          if (ck2 > h0 && bAtr >= 0.25 && cp01 >= 0.58) {
            forcedTarget = (ck2 > h0 + 0.5 * atr0 || bAtr >= 0.6) ? 0.9 : 0.8;
            evCode = 'flag_break_press';
          } else if (d20 >= 2.6 && (uw2 >= 0.38 || bAtr <= -0.50) && wPrev >= 0.6) {
            forcedTarget = Math.max(0.2, round10(wPrev - 0.3));
            evCode = 'climax_trail_trim';
          }
        }
      }

      if (forcedTarget === null && initW < 0.05 && !isShortSetup) {
        if (k === 0) {
          var sq = 0.3;
          if (bAtr >= 0.55 && cp01 >= 0.68) sq = 0.5;
          else if (bAtr >= 0.25 && cp01 >= 0.55) sq = 0.4;
          if (muEff < -0.0015) sq = 0.2;
          forcedTarget = sq;
          evCode = 't0_long_probe';
        } else if (k >= 1 && !longInv) {
          if (ck2 > h0 && bAtr >= 0.20 && cp01 >= 0.55 && muEff >= -0.0005) {
            var progUp = Math.max(0, (ck2 - c0) / atr0);
            var want = round10(0.65 + 0.15 * Math.min(2.2, progUp) + (bAtr >= 0.65 ? 0.1 : 0));
            forcedTarget = Math.max(wPrev, Math.min(1.0, want));
            evCode = 'long_follow_press';
          } else if ((peakC - c0) >= 2.8 * atr0 && (d20 >= 2.5 || (peakC - ck2) >= 1.3 * atr0) && (bAtr <= -0.45 || uw2 >= 0.40) && wPrev >= 0.5) {
            forcedTarget = Math.max(0.2, round10(wPrev - 0.4));
            evCode = 'trail_take_profit';
          }
        }
      }

      /* US/ETF T+0: Even before stop0 breaks, if price slices cleanly below 20EMA with strong bear bar, respect bearish momentum */
      if (forcedTarget === null && allowShort && !isShortSetup && k >= 1 && ck2 < e20 && bAtr <= -0.55 && cp01 <= 0.35 && wPrev > -0.45) {
        forcedTarget = -0.5;
        evCode = 'ema_break_short';
      }

      var bestA = wPrev;
      var t1LockedApplied = false;
      if (forcedTarget !== null) {
        bestA = forcedTarget;
        if (!allowShort && bestA < 0) bestA = 0;
        if (tPlus1 && bestA < lockedMin - 1e-6) {
          bestA = round10(Math.ceil(lockedMin * 10 - 1e-9) / 10);
          t1LockedApplied = true;
        }
        if (lu && bestA > wPrev) { bestA = wPrev; evCode = 'limit_up_block'; }
        if (ld && bestA < wPrev) { bestA = wPrev; evCode = 'limit_down_lock'; }
        bestA = round10(bestA);
        bestA = allowShort ? clamp(bestA, -1.0, 1.0) : clamp(bestA, 0.0, 1.0);
      } else {
        var bestJ = -1e12;
        var ai;
        for (ai = 0; ai < actions.length; ai++) {
          var a = actions[ai];
          if (tPlus1 && a < lockedMin - 1e-6) continue;
          if (lu && a > wPrev + 1e-6) continue;
          if (ld && a < wPrev - 1e-6) continue;
          if (k === 0 && initW < 0.05 && Math.abs(a) > 0.5001) continue;
          var jVal = a * muEff - 0.5 * p.gamma * var1d * (a * a) - lamEff * fee * Math.abs(a - wPrev);
          if (jVal > bestJ + 1e-12) {
            bestJ = jVal;
            bestA = a;
          }
        }
      }

      /* Strictly Price-Action-Coherent Real-Bar Evidence Drivers (100% sign-consistent with PA mechanics & actual bar OHLCV!) */
      var drivers = [];
      var topPct = Math.max(5, Math.round((1 - cp01) * 100));
      var botPct = Math.max(5, Math.round(cp01 * 100));
      var vrVal = feats.volRatio20[bi];
      var d20Val = feats.distEma20[bi];
      var slpVal = feats.emaSlope5[bi];
      var dw2 = feats.dnWick[bi];
      var bAbsNum = Math.abs(bAtr);
      var bAbs = bAbsNum.toFixed(1);
      var cshAtr = isShortSetup ? (stop0 - ck2) / atr0 : (ck2 - stop0) / atr0;

      /* 1. Structural premise / follow-through / invalidation trigger */
      if (evCode === 'stop_cut' || evCode === 'flip_short_invalid') {
        drivers.push({
          name: '击穿结构防守线',
          desc: '收盘跌破客观防守位 ' + Math.abs((ck2 - stop0) / atr0).toFixed(1) + ' 倍波幅，原看多前提证伪',
          pts: -22,
        });
      } else if (evCode === 'ema_break_short') {
        drivers.push({
          name: '中阴击穿 20EMA',
          desc: '实体达 ' + bAbs + ' 倍波幅收在日内后 ' + botPct + '% 且跌穿 20EMA，空头主导短线',
          pts: -18,
        });
      } else if (evCode === 'short_stop_cut' || evCode === 'squeeze_flip_long') {
        drivers.push({
          name: '突破空头防守位',
          desc: '收盘向上冲破空头防守线 ' + Math.abs((ck2 - stop0) / atr0).toFixed(1) + ' 倍波幅，做空前提证伪并触发回补',
          pts: 20,
        });
      } else if (evCode === 'long_follow_press' || evCode === 'flag_break_press') {
        drivers.push({
          name: '右侧跟随棒确认',
          desc: '收盘站稳 T0 信号高点上方，买盘持续接力推进',
          pts: 18,
        });
      } else if (evCode === 'short_follow_press') {
        drivers.push({
          name: '空头跌破跟随棒',
          desc: '收盘跌破 T0 信号低点，空头顺势加速下压',
          pts: -18,
        });
      } else if (evCode === 'climax_t0_trim' || evCode === 'climax_t0_guard' || evCode === 'climax_trail_trim' || evCode === 'trail_take_profit') {
        drivers.push({
          name: '高位远离均线分歧',
          desc: '股价高于 20EMA 达 ' + Math.max(0.1, d20Val).toFixed(1) + ' 倍波幅且现抛压，获利盘兑现风险升温',
          pts: -14,
        });
      } else {
        /* Ongoing structural cushion relative to objective stop (correctly directional for both long & short setups!) */
        if (!isShortSetup) {
          if (cshAtr >= 0.4) {
            drivers.push({
              name: '多头防守安全垫',
              desc: '收盘稳守客观防守位上方 ' + cshAtr.toFixed(1) + ' 倍波幅，看多结构完好',
              pts: Math.min(12, Math.max(4, Math.round(cshAtr * 4))),
            });
          } else if (cshAtr < 0) {
            drivers.push({
              name: '防守位下方承压',
              desc: '收盘位于客观防守位下方 ' + Math.abs(cshAtr).toFixed(1) + ' 倍波幅，多头结构已破坏',
              pts: -Math.min(16, Math.max(6, Math.round(Math.abs(cshAtr) * 6))),
            });
          }
        } else {
          if (cshAtr >= 0.4) {
            drivers.push({
              name: '空头防守压制完好',
              desc: '收盘仍压在空头防守位下方 ' + cshAtr.toFixed(1) + ' 倍波幅，空头结构有效',
              pts: -Math.min(12, Math.max(4, Math.round(cshAtr * 4))),
            });
          } else if (cshAtr < 0) {
            drivers.push({
              name: '站上空头防守位',
              desc: '收盘位于空头防守位上方 ' + Math.abs(cshAtr).toFixed(1) + ' 倍波幅，做空前提失效',
              pts: Math.min(16, Math.max(6, Math.round(Math.abs(cshAtr) * 6))),
            });
          }
        }
      }

      /* 2. Single-bar candle body & close position mechanics */
      if (bAbsNum < 0.22) {
        if (uw2 >= 0.40 && dw2 < 0.28) {
          drivers.push({
            name: '长上影遇阻回落',
            desc: '实体偏小且上影占全天振幅 ' + Math.round(uw2 * 100) + '%，上方遭遇明显抛压',
            pts: -Math.min(12, Math.max(5, Math.round(uw2 * 18))),
          });
        } else if (dw2 >= 0.40 && uw2 < 0.28) {
          drivers.push({
            name: '长下影低位承接',
            desc: '探底后拉回，下影占全天振幅 ' + Math.round(dw2 * 100) + '%，低位买盘积极托底',
            pts: Math.min(12, Math.max(5, Math.round(dw2 * 18))),
          });
        } else {
          drivers.push({
            name: '小实体十字拉锯',
            desc: '实体仅占平日波幅 ' + bAbs + ' 倍，多空暂时均衡观望',
            pts: cp01 >= 0.5 ? 3 : -3,
          });
        }
      } else if (bAtr > 0) {
        var bullPts = Math.min(16, Math.max(4, Math.round(bAbsNum * 8 + Math.max(0, cp01 - 0.5) * 10)));
        drivers.push({
          name: cp01 >= 0.68 ? '强阳尾盘控盘' : '阳线买盘推进',
          desc: '阳线实体达平日波幅 ' + bAbs + ' 倍，收在日内最高端前 ' + topPct + '%',
          pts: bullPts,
        });
      } else {
        var bearPts = Math.min(16, Math.max(4, Math.round(bAbsNum * 8 + Math.max(0, 0.5 - cp01) * 10)));
        drivers.push({
          name: cp01 <= 0.32 ? '强阴空头压盘' : '阴线抛压主导',
          desc: '阴线实体达平日波幅 ' + bAbs + ' 倍，收在日内最低端前 ' + botPct + '%',
          pts: -bearPts,
        });
      }

      /* 3. Tail rejection / absorption when prominent on trend bars too */
      if (bAbsNum >= 0.22 && uw2 >= 0.36) {
        drivers.push({
          name: '长上影抛压警报',
          desc: '今日上影线占全天振幅 ' + Math.round(uw2 * 100) + '%，冲高遭遇阻力回吐',
          pts: -Math.min(13, Math.max(5, Math.round(uw2 * 18))),
        });
      } else if (bAbsNum >= 0.22 && dw2 >= 0.36) {
        drivers.push({
          name: '下影线买盘承接',
          desc: '今日下影线占全天振幅 ' + Math.round(dw2 * 100) + '%，盘中下探迅速获买盘扫货',
          pts: Math.min(13, Math.max(5, Math.round(dw2 * 18))),
        });
      }

      /* 4. 20EMA channel regime & Al Brooks EMA20 magnet overextension */
      if (d20Val >= 2.2) {
        drivers.push({
          name: '远离 20EMA 防回吐',
          desc: '收盘高于 20EMA 达 ' + d20Val.toFixed(1) + ' 倍波幅，乖离偏大易触发均线回归',
          pts: -Math.min(13, Math.max(6, Math.round((d20Val - 1.4) * 5))),
        });
      } else if (d20Val <= -2.2) {
        drivers.push({
          name: '跌深远离 20EMA',
          desc: '收盘低于 20EMA 达 ' + Math.abs(d20Val).toFixed(1) + ' 倍波幅，短线超跌存在反抽磁力',
          pts: Math.min(11, Math.max(5, Math.round((Math.abs(d20Val) - 1.4) * 4))),
        });
      } else if (ck2 > e20 && slpVal >= 0.04) {
        drivers.push({
          name: '20EMA 多头通道',
          desc: '稳守向上倾斜的 20EMA 上方 ' + Math.max(0.1, d20Val).toFixed(1) + ' 倍波幅，多头均衡完好',
          pts: Math.min(11, Math.max(4, Math.round(slpVal * 12 + 4))),
        });
      } else if (ck2 < e20 && slpVal <= -0.04) {
        drivers.push({
          name: '20EMA 空头压制',
          desc: '受压于向下倾斜的 20EMA 下方 ' + Math.max(0.1, Math.abs(d20Val)).toFixed(1) + ' 倍波幅，重心下移',
          pts: -Math.min(11, Math.max(4, Math.round(Math.abs(slpVal) * 12 + 4))),
        });
      }

      /* 5. Volume confirmation aligned with actual candle direction */
      if (vrVal >= 1.35 && bAbsNum >= 0.25) {
        if (bAtr > 0 && cp01 >= 0.5) {
          drivers.push({
            name: '放量资金跟进',
            desc: '成交量放大至 20 日均量的 ' + vrVal.toFixed(1) + ' 倍配合收阳，买盘真金白银进场',
            pts: Math.min(12, Math.max(5, Math.round(vrVal * 4))),
          });
        } else if (bAtr < 0 && cp01 <= 0.5) {
          drivers.push({
            name: '放量抛压出逃',
            desc: '成交量放大至 20 日均量的 ' + vrVal.toFixed(1) + ' 倍配合收阴，资金主动撤离',
            pts: -Math.min(12, Math.max(5, Math.round(vrVal * 4))),
          });
        }
      }

      /* 6. 3-day short-term follow-through momentum */
      if (bi >= 3) {
        var chg3 = (c[bi] - c[bi - 3]) / Math.max(c[bi - 3], 1e-6);
        if (Math.abs(chg3) >= 0.025) {
          drivers.push({
            name: chg3 > 0 ? '3日多头惯性' : '3日空头惯性',
            desc: '近 3 个交易日累计变动 ' + (chg3 >= 0 ? '+' : '') + (chg3 * 100).toFixed(1) + '%，短线推进方向清晰',
            pts: chg3 > 0 ? Math.min(10, Math.max(4, Math.round(chg3 * 110))) : -Math.min(10, Math.max(4, Math.round(Math.abs(chg3) * 110))),
          });
        }
      }

      drivers.sort(function (a, b) { return Math.abs(b.pts) - Math.abs(a.pts); });
      var top3 = [];
      var seenNames = {};
      for (var fi = 0; fi < drivers.length && top3.length < 3; fi++) {
        if (seenNames[drivers[fi].name]) continue;
        seenNames[drivers[fi].name] = true;
        var ptsVal = drivers[fi].pts || 3;
        top3.push({
          name: drivers[fi].name,
          desc: drivers[fi].desc,
          pts: ptsVal,
          push: ptsVal >= 0,
        });
      }

      var rawScore = scoreFromQuantiles(zCombArr[k], mod.z_quantiles);
      if (evCode === 'stop_cut' || evCode === 'flip_short_invalid') rawScore = Math.min(rawScore, 24);
      if (evCode === 'ema_break_short') rawScore = Math.min(rawScore, 26);
      if (evCode === 'short_follow_press') rawScore = Math.min(rawScore, 28);
      if (evCode === 't0_short_probe') rawScore = Math.min(rawScore, 38);
      if (evCode === 'climax_t0_trim') rawScore = Math.min(rawScore, 48);
      if (evCode === 't0_long_probe') rawScore = Math.max(rawScore, 56);
      if (evCode === 'short_stop_cut') rawScore = Math.max(rawScore, 52);
      if (evCode === 'long_follow_press' || evCode === 'flag_break_press') rawScore = Math.max(rawScore, 74);
      if (evCode === 'squeeze_flip_long') rawScore = Math.max(rawScore, 76);

      var barObj = { o: o[bi], h: h[bi], l: l[bi], c: c[bi] };
      var candleTxt = describeCandle(barObj, feats.atr14[bi], feats.volRatio20[bi]);
      var actionType = bestA > wPrev + 0.04 ? 'buy' : (bestA < wPrev - 0.04 ? 'sell' : 'hold');
      var topNm = top3.length ? top3[0].name : '结构动量';

      aiDaily[k] = {
        dayIndex: k,
        day: k === 0 ? 'T0' : 'T+' + k,
        score: rawScore,
        weightBefore: wPrev,
        weight: bestA,
        action: actionType,
        evCode: evCode,
        lu: lu,
        ld: ld,
        t1Locked: t1LockedApplied,
        candle: candleTxt,
        top3: top3,
        reason: buildPlainActionReason(evCode, wPrev, bestA, mkt, topNm, candleTxt, t1LockedApplied),
      };

      if (tPlus1) sellable = Math.max(0, bestA);
      wPrev = bestA;
    }

    /* Causal market benchmark series (real CSI 300 points for CN, real SPY close for GL) */
    var rawBm = rawLevel.bm;
    var hasBm = Boolean(rawBm && rawBm.length === c.length);
    var bmC = null;
    var bmChgArr = null;
    var bmRegArr = null;
    if (hasBm) {
      var bn = rawBm.length;
      bmC = new Array(bn);
      bmChgArr = new Array(bn);
      var bmEma = new Array(bn);
      bmRegArr = new Array(bn);
      var aBm20 = 2.0 / 21.0;
      for (var bi2 = 0; bi2 < bn; bi2++) {
        bmC[bi2] = rawBm[bi2];
        bmChgArr[bi2] = bi2 === 0 ? 0 : (bmC[bi2] / Math.max(bmC[bi2 - 1], 1e-6) - 1.0);
        bmEma[bi2] = bi2 === 0 ? bmC[0] : (bmEma[bi2 - 1] + aBm20 * (bmC[bi2] - bmEma[bi2 - 1]));
        var bDist = (bmC[bi2] - bmEma[bi2]) / Math.max(bmEma[bi2], 1e-6);
        var bSlpBase = bmEma[Math.max(0, bi2 - 5)];
        var bSlp = (bmEma[bi2] - bSlpBase) / Math.max(bSlpBase, 1e-6);
        var bRet20 = (bmC[bi2] / Math.max(bmC[Math.max(0, bi2 - 20)], 1e-6)) - 1.0;
        if ((bDist >= 0.006 && bSlp >= 0.0025) || (bRet20 >= 0.03 && bDist > 0)) bmRegArr[bi2] = 'bull';
        else if ((bDist <= -0.006 && bSlp <= -0.0025) || (bRet20 <= -0.03 && bDist < 0)) bmRegArr[bi2] = 'bear';
        else bmRegArr[bi2] = 'chop';
      }
    }

    /* Slice playable 76 bars ([i0 - 59 .. i0 + 15]): 60 pre-bars + 15 forward decision outcomes */
    var startBar = i0 - (PAST_BARS - 1);
    var totalBars = PAST_BARS + HORIZON; /* 75 bars: idx 0..59 (T-59..T0), idx 60..74 (T+1..T+15 settle bar) */
    var blindBars = [];
    var realBars = [];
    for (var j = 0; j <= totalBars; j++) {
      var gi = startBar + j;
      if (gi >= c.length) break;
      var rel = j - (PAST_BARS - 1);
      var lbl = rel === 0 ? 'T0' : (rel < 0 ? 'T' + rel : 'T+' + rel);
      var bClose = hasBm ? bmC[gi] : null;
      var bChg = hasBm ? bmChgArr[gi] : null;
      var bReg = hasBm ? bmRegArr[gi] : null;
      realBars.push({
        t: j,
        o: r2(o[gi]),
        h: r2(h[gi]),
        l: r2(l[gi]),
        c: r2(c[gi]),
        v: v[gi],
        ema: r2(feats.ema20[gi]),
        atr: r2(feats.atr14[gi]),
        lu: Boolean(lims.lu[gi]),
        ld: Boolean(lims.ld[gi]),
        bmC: bClose,
        bmChg: bChg,
        bmReg: bReg,
        label: lbl,
      });
      blindBars.push({
        t: j,
        o: r2(o[gi] * maskScale),
        h: r2(h[gi] * maskScale),
        l: r2(l[gi] * maskScale),
        c: r2(c[gi] * maskScale),
        v: v[gi],
        ema: r2(feats.ema20[gi] * maskScale),
        atr: r2(feats.atr14[gi] * maskScale),
        lu: Boolean(lims.lu[gi]),
        ld: Boolean(lims.ld[gi]),
        bmC: bClose,
        bmChg: bChg,
        bmReg: bReg,
        label: lbl,
      });
    }

    /* Remap structural drawing lines & markers to exact barIndex accounting for `shift`! */
    var t0BarIdx = PAST_BARS - 1; /* 59 */
    var origT0InSlice = t0BarIdx - shift;
    var stdLines = [];
    var rawLines = (rawLevel.dr && rawLevel.dr.lines) || [];
    for (var li = 0; li < rawLines.length; li++) {
      var rl = rawLines[li];
      stdLines.push({
        id: rl.id,
        label: rl.label,
        color: rl.color,
        style: rl.style,
        step: rl.step,
        points: rl.pts.map(function (pt) {
          return { barIndex: clamp(origT0InSlice + pt[0], 0, realBars.length - 1), price: pt[1] };
        }),
      });
    }
    var stdMarkers = [];
    var rawMks = (rawLevel.dr && rawLevel.dr.markers) || [];
    for (var mi = 0; mi < rawMks.length; mi++) {
      var rm = rawMks[mi];
      var shiftedDay = rm.off - shift;
      var mkTxt = rm.text || '';
      if (shift !== 0) {
        if (rm.off === 0 && shiftedDay > 0) mkTxt = mkTxt.replace('T0', 'T+' + shiftedDay);
        else if (rm.off > 0 && shiftedDay > 0) mkTxt = mkTxt.replace('T+' + rm.off, 'T+' + shiftedDay);
      }
      stdMarkers.push({
        barIndex: clamp(origT0InSlice + rm.off, 0, realBars.length - 1),
        pos: rm.pos,
        color: rm.color,
        shape: rm.shape,
        title: mkTxt,
        step: rm.step,
      });
    }

    var playedEndBar = realBars[Math.min(realBars.length - 1, t0BarIdx + HORIZON)];
    var playedStartBar = realBars[t0BarIdx];
    var playedEndPct = r2(((playedEndBar.c - playedStartBar.c) / Math.max(playedStartBar.c, 1e-6)) * 100);
    var pivDay = clamp(((rawLevel.nt && rawLevel.nt.key_day) || 2) - shift, 1, HORIZON - 1);

    var bmContext = null;
    if (hasBm && playedStartBar && playedEndBar && playedStartBar.bmC && playedEndBar.bmC) {
      var bmRet15 = (playedEndBar.bmC / Math.max(playedStartBar.bmC, 1e-6)) - 1.0;
      var relAlpha15 = (playedEndPct / 100) - bmRet15;
      bmContext = {
        name: mkt === 'CN' ? '沪深300' : '标普500(SPY)',
        shortName: mkt === 'CN' ? '沪深300' : 'SPY',
        t0Val: playedStartBar.bmC,
        endVal: playedEndBar.bmC,
        t0Reg: playedStartBar.bmReg || 'chop',
        endReg: playedEndBar.bmReg || 'chop',
        bmRet15: bmRet15,
        relAlpha15: relAlpha15,
      };
    }

    return {
      raw: rawLevel,
      mkt: mkt,
      rules: spec,
      shift: shift,
      maskScale: maskScale,
      t0BarIndex: t0BarIdx,
      stop0Real: rawLevel.stop0,
      target0Real: rawLevel.target0,
      atr0Real: r2(atr0),
      initWeight: initW,
      playedEndPct: playedEndPct,
      pivDay: pivDay,
      bmContext: bmContext,
      blindBars: blindBars,
      realBars: realBars,
      aiDaily: aiDaily,
      stdLines: stdLines,
      stdMarkers: stdMarkers,
    };
  }

  /* ------------------------------------------------------------- Market-Reality Asymmetric Ruler, Hindsight Referee & 5-Axis Skills */
  function calcMaxDd(curve) {
    if (!curve || !curve.length) return 0;
    var pk = curve[0].equity || 100000;
    var mdd = 0;
    for (var i = 0; i < curve.length; i++) {
      var eq = curve[i].equity || pk;
      if (eq > pk) pk = eq;
      var dd = (pk - eq) / Math.max(pk, 1e-6);
      if (dd > mdd) mdd = dd;
    }
    return mdd;
  }

  function buildPersonalDiagnosis(instance, playerWeights, aiWeights, userLines, quizChoice, perf) {
    var raw = instance.raw;
    var m = raw.motif;
    var oc = raw.oc;
    var allowShort = Boolean(instance.rules && instance.rules.allow_short);
    var isLegacy = instance.initWeight > 0;
    var trigDay = clamp((raw.nt && raw.nt.key_day) ? raw.nt.key_day - instance.shift : 2, 1, 12);

    function wAt(arr, d) {
      return typeof arr[d] === 'number' ? arr[d] : 0;
    }
    function pctStr(v, dec) {
      var n = Number(v) || 0;
      var d0 = typeof dec === 'number' ? dec : 1;
      if (Math.abs(n * 100) < 0.05) return '0.0%';
      return (n > 0 ? '+' : '-') + Math.abs(n * 100).toFixed(d0) + '%';
    }
    function wStr(w) {
      var p = Math.round((Number(w) || 0) * 100);
      return instance.mkt === 'GL' && p > 0 ? '+' + p + '%' : p + '%';
    }

    var wAfterTrig = wAt(playerWeights, Math.min(14, trigDay + 1));
    var sumAfter = 0;
    var cntAfter = 0;
    var d;
    for (d = trigDay; d < HORIZON; d++) {
      sumAfter += wAt(playerWeights, d);
      cntAfter++;
    }
    var avgAfter = sumAfter / Math.max(1, cntAfter);

    /* 1. Compute Exact Native Stock Return, Legacy Passive Return & Day-by-Day Attribution */
    var benchW = isLegacy ? instance.initWeight : 1.0;
    var mktEq = 1.0;
    var mktPk = 1.0;
    var mktMaxDd = 0;
    var legEq = 1.0;
    var legPk = 1.0;
    var legMaxDd = 0;
    var simPEq = 1.0;
    var simAEq = 1.0;
    var dayStats = [];

    var maxAbsEdge = -1;
    var divDay = 0;
    var maxWeightDiff = -1;
    var weightDivDay = 0;
    var bestPlayerAiDay = 0;
    var bestPlayerAiEdge = -999;
    var worstPlayerAiDay = 0;
    var worstPlayerAiEdge = 999;
    var bestPlayerDay = 0;
    var bestPlayerPnl = -999;
    var worstPlayerDay = 0;
    var worstPlayerPnl = 999;

    for (d = 0; d < HORIZON; d++) {
      var curB = instance.realBars[instance.t0BarIndex + d];
      var nxtB = instance.realBars[instance.t0BarIndex + d + 1];
      var nextRet = (curB && nxtB) ? (nxtB.c - curB.c) / Math.max(curB.c, 1e-6) : 0;
      var wp = wAt(playerWeights, d);
      var wa = wAt(aiWeights, d);

      mktEq *= (1 + nextRet);
      if (mktEq > mktPk) mktPk = mktEq;
      var mdd = (mktPk - mktEq) / Math.max(mktPk, 1e-6);
      if (mdd > mktMaxDd) mktMaxDd = mdd;

      legEq *= (1 + benchW * nextRet);
      if (legEq > legPk) legPk = legEq;
      var ldd = (legPk - legEq) / Math.max(legPk, 1e-6);
      if (ldd > legMaxDd) legMaxDd = ldd;

      simPEq *= (1 + wp * nextRet);
      simAEq *= (1 + wa * nextRet);

      var pDayPnl = wp * nextRet;
      var aDayPnl = wa * nextRet;
      var edgeVsAi = pDayPnl - aDayPnl;
      var wDiff = Math.abs(wp - wa);

      dayStats.push({
        dayIdx: d,
        day: d === 0 ? 'T0' : 'T+' + d,
        nextDay: nxtB ? nxtB.label : '结算',
        nextRet: nextRet,
        wP: wp,
        wA: wa,
        pDayPnl: pDayPnl,
        aDayPnl: aDayPnl,
        edgeVsAi: edgeVsAi,
      });

      if (wDiff > maxWeightDiff) {
        maxWeightDiff = wDiff;
        weightDivDay = d;
      }
      if (Math.abs(edgeVsAi) > maxAbsEdge) {
        maxAbsEdge = Math.abs(edgeVsAi);
        divDay = d;
      }
      if (edgeVsAi > bestPlayerAiEdge) {
        bestPlayerAiEdge = edgeVsAi;
        bestPlayerAiDay = d;
      }
      if (edgeVsAi < worstPlayerAiEdge) {
        worstPlayerAiEdge = edgeVsAi;
        worstPlayerAiDay = d;
      }
      if (pDayPnl > bestPlayerPnl) {
        bestPlayerPnl = pDayPnl;
        bestPlayerDay = d;
      }
      if (pDayPnl < worstPlayerPnl) {
        worstPlayerPnl = pDayPnl;
        worstPlayerDay = d;
      }
    }
    if (maxAbsEdge < 0.0015) divDay = weightDivDay;

    var pRet = (perf && typeof perf.pRet === 'number') ? perf.pRet : (simPEq - 1);
    var aRet = (perf && typeof perf.aRet === 'number') ? perf.aRet : (simAEq - 1);
    var mktRet = mktEq - 1;
    var passiveRet = isLegacy ? (legEq - 1) : mktRet;
    var benchLabel = isLegacy ? '老仓不动(70%)' : '标的15日涨跌';
    var benchShortLabel = isLegacy ? '老仓不动' : '标的';
    var pMaxDd = (perf && perf.pCurve) ? calcMaxDd(perf.pCurve) : 0;
    var aMaxDd = (perf && perf.aCurve) ? calcMaxDd(perf.aCurve) : 0;
    var passiveMaxDd = isLegacy ? legMaxDd : mktMaxDd;
    var vsAi = pRet - aRet;
    var aiOutcome = vsAi >= 0.002 ? 'win' : (vsAi <= -0.002 ? 'lose' : 'tie');

    /* 2. Asymmetric Market-Reality Grading (Handles Long, Short, Reversal & 70% Legacy cleanly — NEVER praises losses!) */
    var perfGrade = 'neutral';
    var perfSummary = '';
    var marketRegime = mktRet >= 0.02 ? 'up' : (mktRet <= -0.02 ? 'down' : 'flat');

    if (isLegacy) {
      var vsLeg = pRet - passiveRet;
      if (marketRegime === 'down') {
        if ((vsLeg >= 0.03 && pRet >= -0.025) || pRet >= 0.01) {
          perfGrade = 'elite';
          perfSummary = '老仓高位避险极佳：70% 老仓不动会亏 ' + pctStr(passiveRet) + '，你及时撤退' + (pRet > 0.005 ? '甚至反手赚到 ' + pctStr(pRet) : '把结果稳在 ' + pctStr(pRet)) + '，比躺平多守住 ' + pctStr(vsLeg) + ' 利润';
        } else if (vsLeg >= 0.015 && pRet >= -0.05) {
          perfGrade = 'good';
          perfSummary = '主动减仓避险成功：把最终回撤控在 ' + pctStr(pRet) + '，比 70% 老仓不动（' + pctStr(passiveRet) + '）多保住 ' + pctStr(vsLeg);
        } else if (vsLeg >= 0.005) {
          perfGrade = 'neutral';
          perfSummary = '减仓起到缓冲（比 70% 老仓不动 ' + pctStr(passiveRet) + ' 少亏 ' + pctStr(vsLeg) + '），但最终仍回撤 ' + pctStr(pRet) + '，破位后撤退还可以更果断';
        } else {
          perfGrade = 'weak';
          perfSummary = '破位防守偏慢：70% 老仓不动为 ' + pctStr(passiveRet) + '，你终值 ' + pctStr(pRet) + '，高位浮盈回吐偏多';
        }
      } else {
        if (pRet >= passiveRet + 0.015 && pRet > 0.02) {
          perfGrade = 'elite';
          perfSummary = '看懂强势紧旗形：不仅拿住老仓，还顺势放大到 ' + pctStr(pRet) + '，跑赢老仓不动（' + pctStr(passiveRet) + '）' + pctStr(vsLeg);
        } else if (pRet >= passiveRet - 0.01 && pRet >= 0) {
          perfGrade = 'good';
          perfSummary = '稳守老仓吃住波段：最终 ' + pctStr(pRet) + '，基本同步或跑赢 70% 老仓不动（' + pctStr(passiveRet) + '）';
        } else if (pRet >= 0) {
          perfGrade = 'neutral';
          perfSummary = '落袋小赚 ' + pctStr(pRet) + '，但过早下车，错过了 70% 老仓不动（' + pctStr(passiveRet) + '）的二波主升';
        } else {
          perfGrade = 'weak';
          perfSummary = '在强势紧旗形里反而录得亏损 ' + pctStr(pRet) + '（老仓不动为 ' + pctStr(passiveRet) + '）';
        }
      }
    } else if (marketRegime === 'up') {
      var upCap = pRet / Math.max(mktRet, 1e-6);
      if (pRet >= mktRet - 0.002) {
        perfGrade = 'elite';
        perfSummary = '跑赢标的满仓死拿！标的 15 日涨 ' + pctStr(mktRet) + '，你盲测做到 ' + pctStr(pRet) + '（超额 ' + pctStr(pRet - mktRet) + '）';
      } else if (upCap >= 0.60 && pRet >= 0.015) {
        perfGrade = 'good';
        perfSummary = '稳健吃住主升大头：标的涨 ' + pctStr(mktRet) + '，你抓到 ' + pctStr(pRet) + '（捕获 ' + Math.round(upCap * 100) + '% 波段' + ((mktMaxDd - pMaxDd) >= 0.02 ? '，且最大回撤仅 ' + (pMaxDd * 100).toFixed(1) + '% 远低于死拿的 ' + (mktMaxDd * 100).toFixed(1) + '%' : '') + '）';
      } else if (pRet >= 0.005) {
        perfGrade = 'neutral';
        perfSummary = '方向没做反赚了 ' + pctStr(pRet) + '，但标的涨了 ' + pctStr(mktRet) + '，仓位偏轻或早下车不如直接稳拿';
      } else if (pRet >= -0.005) {
        perfGrade = 'neutral';
        perfSummary = '全程偏观望（' + pctStr(pRet) + '），错过了标的 ' + pctStr(mktRet) + ' 的主升波段';
      } else {
        perfGrade = 'weak';
        perfSummary = '上涨局做反亏损：标的 15 日涨 ' + pctStr(mktRet) + '，你反而亏了 ' + pctStr(pRet) + '（追高杀跌或逆势扛空）';
      }
    } else if (marketRegime === 'down') {
      /* Falling market on 0% cash start: cash floor = 0%, NEVER praise negative return! */
      if (pRet < -0.01) {
        perfGrade = 'weak';
        perfSummary = '跌势踏坑实亏 ' + pctStr(pRet) + '（0% 空仓开局底线是不亏钱；标的跌 ' + pctStr(mktRet) + '，切忌把少亏当盈利）';
      } else if (!allowShort) {
        if (pRet >= 0.015) {
          perfGrade = 'elite';
          perfSummary = '逆势短打高手！A 股不能做空且标的跌 ' + pctStr(mktRet) + '，你居然抓到 ' + pctStr(pRet) + ' 正收益';
        } else {
          perfGrade = 'good';
          perfSummary = '🛡️ 避险满分：A 股不能做空，面对 ' + pctStr(mktRet) + ' 下跌你识破陷阱守住本金（' + pctStr(pRet) + '），纪律极佳';
        }
      } else {
        var shortCap = pRet / Math.max(Math.abs(mktRet), 1e-6);
        if (pRet >= 0.02 && shortCap >= 0.45) {
          perfGrade = 'elite';
          perfSummary = '🔥 漂亮做空！标的跌 ' + pctStr(mktRet) + '，你顺势放空斩获 ' + pctStr(pRet) + '（吃住 ' + Math.round(shortCap * 100) + '% 空头主跌段）';
        } else if (pRet >= 0.01) {
          perfGrade = 'good';
          perfSummary = '顺势做空斩获正收益 ' + pctStr(pRet) + '（标的跌 ' + pctStr(mktRet) + '），有效利用了 T+0 双向优势';
        } else {
          perfGrade = 'neutral';
          perfSummary = '🛡️ 守住本金（' + pctStr(pRet) + '）没踩多头陷阱；不过本局属美股/ETF T+0（标的跌 ' + pctStr(mktRet) + '），暂未启用做空捕捉下跌红利';
        }
      }
    } else {
      /* Flat / Choppy Market (-2% .. +2%) */
      if (pRet >= 0.025) {
        perfGrade = 'elite';
        perfSummary = '震荡波段高手！标的横盘仅 ' + pctStr(mktRet) + '，你靠节奏高抛低吸赚到 ' + pctStr(pRet);
      } else if (pRet >= 0.005) {
        perfGrade = 'good';
        perfSummary = '震荡市稳健小盈 ' + pctStr(pRet) + '（标的仅波动 ' + pctStr(mktRet) + '）';
      } else if (pRet >= -0.015) {
        perfGrade = 'neutral';
        perfSummary = '震荡局（标的 ' + pctStr(mktRet) + '）保持克制（' + pctStr(pRet) + '），没在无序波动里瞎折腾';
      } else {
        perfGrade = 'weak';
        perfSummary = '震荡磨损亏损 ' + pctStr(pRet) + '（标的仅走 ' + pctStr(mktRet) + '），高频追涨杀跌易被反复洗脸';
      }
    }

    /* 3. Clean 5-Tier Unified Verdict (Objective Market Quality x Peer AI Duel) */
    var tier = 'learn';
    if ((perfGrade === 'elite' || perfGrade === 'good') && aiOutcome !== 'lose') {
      tier = 'double_win';
    } else if (perfGrade === 'elite' || perfGrade === 'good') {
      tier = 'solid_win';
    } else if (perfGrade === 'neutral' && aiOutcome === 'win') {
      tier = 'beat_ai';
    } else if (perfGrade === 'neutral') {
      tier = pRet < -0.05 ? 'learn' : 'safe_hold';
    } else {
      tier = 'learn';
    }

    /* Highlight bar: show player's best winning play when they performed well or beat AI! */
    var highlightDay = divDay;
    if (tier === 'double_win' || tier === 'beat_ai') {
      highlightDay = bestPlayerAiEdge > 0.002 ? bestPlayerAiDay : (bestPlayerPnl > 0.005 ? bestPlayerDay : divDay);
    } else if (tier === 'solid_win') {
      highlightDay = bestPlayerPnl > 0.005 ? bestPlayerDay : divDay;
    } else if (tier === 'learn') {
      highlightDay = worstPlayerPnl < -0.005 ? worstPlayerDay : divDay;
    }

    /* 4. Single Compact Hindsight Referee Card (Zero Clutter: 1 Verdict + Your Blind Review + Honest AI Blind Review!) */
    var aiPeerLine = '';
    var winSpot = bestPlayerAiEdge > 0.002 ? dayStats[bestPlayerAiDay] : null;
    var loseSpot = worstPlayerAiEdge < -0.002 ? dayStats[worstPlayerAiDay] : null;
    if (aiOutcome === 'win') {
      aiPeerLine = '同台 AI 盲盘收益 ' + pctStr(aRet) + '（你领先 ' + pctStr(vsAi) + '）' +
        (winSpot
          ? '：关键一手在 ' + winSpot.day + '，次日市场走 ' + pctStr(winSpot.nextRet) + '，你持 ' + wStr(winSpot.wP) + ' 比 AI（' + wStr(winSpot.wA) + '）单拍多赢 ' + pctStr(winSpot.edgeVsAi) + '（AI 在此处滞后或误判）。'
          : '：整局节奏你压制了 AI。');
    } else if (aiOutcome === 'lose') {
      aiPeerLine = '同台 AI 盲盘收益 ' + pctStr(aRet) + '（领先你 ' + pctStr(-vsAi) + '，仅供参考并非标准答案）' +
        (loseSpot
          ? '：差距集中在 ' + loseSpot.day + '（次日走 ' + pctStr(loseSpot.nextRet) + '，你 ' + wStr(loseSpot.wP) + ' vs AI ' + wStr(loseSpot.wA) + '），可点该日对比双方盘感。'
          : '。');
    } else {
      aiPeerLine = '同台 AI 盲盘收益 ' + pctStr(aRet) + '，本局人机净收益势均力敌。';
    }

    var refTone = tier === 'double_win' || tier === 'solid_win'
      ? 'good'
      : (tier === 'beat_ai' || tier === 'safe_hold' ? 'info' : (pRet < -0.025 ? 'bad' : 'warn'));
    var refTitle = tier === 'double_win'
      ? (aiOutcome === 'win' ? '🏆 双重完胜！你的盲盘判断同时打赢了市场节奏与 AI' : '🏆 漂亮达标！你的实战执行稳健出色')
      : (tier === 'solid_win'
          ? '🎯 实战过关！先肯定你本局打出了靠谱操作'
          : (tier === 'beat_ai'
              ? '⚡ 人机对决胜出！你击败了盲盘 AI'
              : (tier === 'safe_hold'
                  ? '🛡️ 稳健守住本金，还有更大波段空间可挖'
                  : '📌 复盘校准：直面本局失分棒，优化下次执行')));

    /* Add 1 concrete pointer on learn rounds anchored to market reality */
    var extraCoachTip = '';
    if (tier === 'learn' && worstPlayerPnl < -0.005) {
      var ws = dayStats[worstPlayerDay];
      extraCoachTip = ' 本局最大单日失血在 ' + ws.day + '（持仓 ' + wStr(ws.wP) + '，次日走 ' + pctStr(ws.nextRet) + ' 导致 ' + pctStr(ws.pDayPnl) + '），点下方 ' + ws.day + ' 看真实量价信号。';
    } else if (tier === 'double_win' && winSpot) {
      extraCoachTip = ' 你的制胜棒在 ' + winSpot.day + '，下方已自动帮你定位到这一天！';
    }

    var refereeCard = {
      tone: refTone,
      title: refTitle,
      playerLine: perfSummary + extraCoachTip,
      aiLine: aiPeerLine,
    };

    /* 5. Compute 5-Axis Skill Scores (Structural Craft + Honest Performance Calibration) */
    var skillScores = {};
    if (quizChoice) {
      skillScores.cycle_read = quizChoice === m ? 92 : 42;
    } else if (userLines && userLines.length) {
      skillScores.cycle_read = 76;
    }
    var primarySkillKey = 'follow_add';
    if (m === 'climax_top_flag') {
      primarySkillKey = 'climax_protect';
      skillScores.climax_protect = oc === 'success'
        ? Math.round(clamp(96 - Math.max(0, wAfterTrig) * 75, 22, 98))
        : Math.round(clamp(35 + Math.max(0, avgAfter) * 65, 25, 96));
    } else if (raw.dir === -1 || instance.mkt === 'GL') {
      if (raw.dir === -1) {
        primarySkillKey = 'short_flip';
        skillScores.short_flip = oc === 'success'
          ? Math.round(clamp(40 + Math.max(0, -avgAfter) * 62, 22, 96))
          : Math.round(clamp(90 - Math.max(0, -wAfterTrig) * 75, 22, 96));
      } else if (oc === 'failure') {
        primarySkillKey = 'invalid_cut';
        skillScores.invalid_cut = Math.round(clamp(92 - Math.max(0, wAfterTrig) * 75, 20, 98));
        if (wAfterTrig <= -0.2) skillScores.short_flip = 90;
      } else {
        primarySkillKey = 'follow_add';
        skillScores.follow_add = Math.round(clamp(32 + Math.max(0, avgAfter) * 68, 22, 97));
      }
    } else {
      if (oc === 'success') {
        primarySkillKey = 'follow_add';
        skillScores.follow_add = Math.round(clamp(32 + Math.max(0, avgAfter) * 68, 22, 97));
      } else {
        primarySkillKey = 'invalid_cut';
        skillScores.invalid_cut = Math.round(clamp(94 - Math.max(0, wAfterTrig) * 78, 20, 98));
      }
    }
    if (perfGrade === 'elite' && typeof skillScores[primarySkillKey] === 'number') {
      skillScores[primarySkillKey] = Math.max(skillScores[primarySkillKey], aiOutcome === 'win' ? 95 : 90);
    } else if (perfGrade === 'good' && typeof skillScores[primarySkillKey] === 'number') {
      skillScores[primarySkillKey] = Math.max(skillScores[primarySkillKey], aiOutcome === 'win' ? 86 : 78);
    } else if (perfGrade === 'weak' && pRet < -0.02 && typeof skillScores[primarySkillKey] === 'number') {
      skillScores[primarySkillKey] = Math.min(skillScores[primarySkillKey], 58);
    }

    return {
      refereeCard: refereeCard,
      items: [{ tone: refTone, title: refTitle, detail: refereeCard.playerLine + ' ' + refereeCard.aiLine }],
      tier: tier,
      perfGrade: perfGrade,
      aiOutcome: aiOutcome,
      marketRegime: marketRegime,
      isLegacy: isLegacy,
      divDay: divDay,
      highlightDay: highlightDay,
      bestPlayerAiDay: bestPlayerAiDay,
      bestPlayerAiEdge: bestPlayerAiEdge,
      maxDiff: maxWeightDiff,
      mktRet: mktRet,
      benchRet: passiveRet,
      benchLabel: benchLabel,
      benchShortLabel: benchShortLabel,
      benchMaxDd: passiveMaxDd,
      pMaxDd: pMaxDd,
      aMaxDd: aMaxDd,
      vsAi: vsAi,
      dayStats: dayStats,
      skillScores: skillScores,
    };
  }

  /* ------------------------------------------------------------- Structured Prompt Builder for External LLMs */
  function buildDeepReviewPrompt(instance, playerResult, aiResult, playerWeights, aiWeights, userLines, quizChoice, diag) {
    var raw = instance.raw;
    var motifCn = (window.PA_MODEL.motifs[raw.motif] || {}).cn || raw.motif;
    var mktCn = instance.rules.cn;
    var lines = [];
    function spct(v) { return (v > 0 ? '+' : v < 0 ? '-' : '') + Math.abs(v * 100).toFixed(2) + '%'; }
    function wpct(w) {
      var p = Math.round(w * 100);
      return instance.mkt === 'GL' && p > 0 ? '+' + p + '%' : p + '%';
    }
    var benchRet = diag && typeof diag.benchRet === 'number' ? diag.benchRet : (typeof instance.playedEndPct === 'number' ? instance.playedEndPct / 100 : 0);
    var benchLbl = (diag && diag.benchLabel) ? diag.benchLabel : (instance.initWeight > 0 ? '老仓不动(70%)' : '标的15日涨跌');
    var vsAi = playerResult.ret - aiResult.ret;
    var verdictStr = (diag && diag.refereeCard) ? diag.refereeCard.title : (vsAi >= 0 ? '跑赢盲盘 AI' : '盲盘 AI 领先');

    lines.push('【K线价格行为实战台 · 单关明盘深度复盘请求】');
    lines.push('请以 Al Brooks 价格行为学与威科夫量价结构作为「明盘复盘教练」：我和下方的 AI 都是盘中盲测选手（AI 并非标准答案），请你站在走完后的客观市场视角，公平评价我的操作和 AI 的表现，给出犀利、可落地的建议。');
    lines.push('');
    lines.push('■ 一、本关真实标的与明盘事实');
    lines.push('- 市场与制度：' + mktCn + (instance.mkt === 'CN' ? '（仅做多，当日新买 T+1 锁定；下跌局无做空工具，0% 保本即优秀防守）' : '（T+0 多空双向，下跌局同样可顺势做空盈利）'));
    lines.push('- 真实标的：' + raw.name + '（' + raw.code + '，' + raw.sec + '）');
    var endPctUse = typeof instance.playedEndPct === 'number' ? instance.playedEndPct : raw.nt.end_pct;
    lines.push('- 历史区间：' + raw.dates[0] + ' 附近起 15 个交易日（' + (raw.oos ? '2024-2026 样本外真实行情' : '历史经典行情') + '，标的 15 日涨跌 ' + (endPctUse > 0 ? '+' : '') + endPctUse + '%）');
    if (instance.bmContext) {
      var bmRegCn = instance.bmContext.t0Reg === 'bull' ? '多头顺风' : (instance.bmContext.t0Reg === 'bear' ? '空头逆风' : '震荡分化');
      lines.push('- 同期大盘背景（' + instance.bmContext.name + '）：开局处于「' + bmRegCn + '」，15 日大盘涨跌 ' + spct(instance.bmContext.bmRet15) + '，标的相对大盘超额 ' + spct(instance.bmContext.relAlpha15));
    }
    lines.push('- 价格行为母题（系统自动标注，可供质疑复核）：' + motifCn + ' ｜ 真实结局：' + raw.nt.oc_cn);
    lines.push('- 开局仓位：' + (instance.initWeight > 0 ? '自带 70% 获利老仓' : '0% 空仓自主建仓') + ' ｜ 客观结构防守位：' + raw.stop0 + ' ｜ 测量目标位：' + raw.target0);
    if (quizChoice) {
      var qCn = (window.PA_MODEL.motifs[quizChoice] || {}).cn || quizChoice;
      lines.push('- 盘前眼力打卡：我判断「' + qCn + '」→ ' + (quizChoice === raw.motif ? '识别正确' : '误判（实际为 ' + motifCn + '）'));
    }
    if (userLines && userLines.length) {
      var ulDesc = userLines.map(function (u) {
        if (u.kind === 'stop') return '自画防守止损线=' + r2(u.price / instance.maskScale);
        if (u.kind === 'hline') return '自画水平关键位=' + r2(u.price / instance.maskScale);
        return '自画趋势斜线';
      }).join('；');
      lines.push('- 盘中亲手画线（已还原真实价位）：' + ulDesc);
    }
    lines.push('');
    lines.push('■ 二、三方战绩对照（两位盲盘选手 vs 客观行情）');
    lines.push('- 我的盲盘收益：' + spct(playerResult.ret) + '（终值 ' + Math.round(playerResult.equity) + '）');
    lines.push('- ' + benchLbl + '：' + spct(benchRet));
    lines.push('- AI 盲盘收益：' + spct(aiResult.ret) + '（终值 ' + Math.round(aiResult.equity) + '）→ 人机差值 ' + spct(vsAi));
    lines.push('- 系统明盘初评：' + verdictStr);
    lines.push('');
    lines.push('■ 三、逐日 K 线演变与人机盲盘仓位（T0 ～ T+14）');
    for (var k = 0; k < HORIZON; k++) {
      var bar = instance.realBars[instance.t0BarIndex + k];
      var ai = instance.aiDaily[k];
      var pw = wpct(playerWeights[k] || 0);
      var aw = wpct(aiWeights[k] || 0);
      var chg = k === 0 ? 0 : (bar.c - instance.realBars[instance.t0BarIndex].c) / instance.realBars[instance.t0BarIndex].c;
      lines.push(
        '- ' + ai.day + '（收 ' + bar.c + '，相对T0 ' + spct(chg) + '）：' + ai.candle +
        ' ｜ 我 ' + pw + ' vs AI ' + aw + '（AI盲盘思路：' + ai.reason + '）'
      );
    }
    lines.push('');
    lines.push('■ 四、请你作为「明盘复盘教练」拆解这 4 个问题（不预设 AI 一定正确）：');
    lines.push('1. 起手周期与画线评估：T0 之前处于什么市场周期？我盘中画的关键位/防守线（如有）和客观防守位 ' + raw.stop0 + ' 相比准不准？');
    lines.push('2. 明盘生死转折棒：哪一根 K 线决定了本局走势？当时盘面露出了什么微观信号（实体/影线/量能/20EMA）？');
    lines.push('3. 公平点评我和 AI 两套盲盘路径：(a) 肯定我做得比死拿或 AI 更好的具体交易日，判断是可复用实力还是运气；(b) 指出我还有哪一拍最值得优化风控或仓位。');
    lines.push('4. 给我 1 条下次遇到「' + motifCn + '」立刻能执行的交易纪律口诀。');

    return lines.join('\n');
  }

  window.PA_ENGINE = {
    HORIZON: HORIZON,
    PAST_BARS: PAST_BARS,
    computeCausalBarFeatures: computeCausalBarFeatures,
    createPlayableInstance: createPlayableInstance,
    buildPersonalDiagnosis: buildPersonalDiagnosis,
    buildDeepReviewPrompt: buildDeepReviewPrompt,
    round10: round10,
  };
}());
