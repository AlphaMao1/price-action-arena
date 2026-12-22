/* PA-Arena v3 · Main Application Controller (ES2017 / Chrome 61 / Offline XHS MiniTool) */
(function () {
  'use strict';

  var STORAGE_KEY = 'pa_arena_v3_profile';
  var CAPITAL = 100000;
  var HORIZON = 15;

  var SKILL_META = [
    { key: 'cycle_read', cn: '周期与画线', desc: '识别市场四周期与关键支撑阻力位', motif: 'vcp_breakout' },
    { key: 'follow_add', cn: '右侧跟随', desc: '确认棒出现后顺势推高仓位吃主升', motif: 'bull_h2_pullback' },
    { key: 'invalid_cut', cn: '证伪止损', desc: '假突破或破位时第一时间砍仓避险', motif: 'breakout_pullback' },
    { key: 'climax_protect', cn: '高潮锁利', desc: '持 70% 老仓区分高位派发与紧旗形', motif: 'climax_top_flag' },
    { key: 'short_flip', cn: '双向反手', desc: '美股/ETF（T+0）顺势放空与轧空反手', motif: 'bear_l2_short' },
  ];

  /* ------------------------------------------------------------- Global App State */
  var state = {
    view: 'arena', /* 'arena' | 'practice' | 'academy' | 'profile' */
    palette: 'cn', /* 'cn' (red up) | 'us' (green up) */
    showEma: true,
    showEma10: false,
    showEma60: false,
    showRange20: false,
    showBenchmark: false, /* Default OFF: pure naked K first; 1-tap toggles inside Indicators panel */
    autoStep: false,
    coachHint: false, /* Default OFF: pure blind duel without score/reason hints */
    marketFilter: 'ALL', /* 'ALL' | 'CN' | 'GL' */
    practiceMarket: 'ALL',
    practiceMotif: 'ALL',
    academyLesson: 'cycle',
    indBarOpen: false,
    drawBarOpen: false,
    drawTool: 'none',
    tutStage: 0, /* 0: buy spotlight, 1: ai-strip spotlight, 2: ind/draw spotlight, 3: fast-3 spotlight, 4: settle spotlight */

    /* Active Game Session */
    session: null,

    /* Persisted User Profile */
    profile: {
      played: 0,
      wins: 0,
      beatAi: 0,
      totalPnl: 0,
      totalAiPnl: 0,
      quizTotal: 0,
      quizRight: 0,
      seenIds: [],
      bestByLevel: {},
      byMotif: {},
      skills: {},
      wrongBook: [],
      matches: [],
      seenReviewDisclaimer: false,
      seenGuide: false,
    },
  };

  var mainChart = null;
  var reviewChart = null;
  var autoTimer = null;
  var toastTimer = null;

  /* ------------------------------------------------------------- Helpers */
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtMoney(v) {
    var n = Math.round(Number(v) || 0);
    return n.toLocaleString('zh-CN');
  }

  function fmtSignedMoney(v) {
    var n = Math.round(Number(v) || 0);
    return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n).toLocaleString('zh-CN');
  }

  function fmtSignedPct(v, digits) {
    var d = typeof digits === 'number' ? digits : 2;
    var n = Number(v) || 0;
    var pctVal = n * 100;
    var thr = Math.pow(10, -d) * 0.5;
    if (Math.abs(pctVal) < thr) return (0).toFixed(d) + '%';
    return (pctVal > 0 ? '+' : '-') + Math.abs(pctVal).toFixed(d) + '%';
  }

  function fmtWeight(w, mkt) {
    var p = Math.round((Number(w) || 0) * 100);
    if (mkt === 'GL' && p > 0) return '+' + p + '%';
    return p + '%';
  }

  function motifCn(key) {
    var m = window.PA_MODEL && window.PA_MODEL.motifs && window.PA_MODEL.motifs[key];
    return m ? m.cn : key;
  }

  function motifShort(key) {
    var m = window.PA_MODEL && window.PA_MODEL.motifs && window.PA_MODEL.motifs[key];
    return m ? m.short_cn : key;
  }

  function renderRichTerms(text) {
    var safe = esc(text || '');
    return safe.replace(/\[\[([a-z0-9_]+)\|([^\]]+)\]\]/g, function (_, id, label) {
      return '<button type="button" class="term-link" data-term="' + id + '">' + label + '</button>';
    });
  }

  function showToast(msg, tone) {
    var box = document.getElementById('pa-toast-box');
    if (!box) return;
    var el = document.createElement('div');
    el.className = 'toast-pill' + (tone === 'err' ? ' err' : '');
    el.textContent = msg;
    box.innerHTML = '';
    box.appendChild(el);
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      if (box.contains(el)) box.removeChild(el);
    }, 3000);
  }

  function openDialogEl(dlg) {
    if (!dlg) return;
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', 'open');
    }
  }

  function closeDialogEl(dlg) {
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) {
      dlg.close();
      dlg.returnValue = '';
    } else {
      dlg.removeAttribute('open');
    }
  }

  /* Light-dismiss fallback for browsers without native <dialog closedby="any"> */
  function attachLightDismiss(dlg, allowOutside) {
    if (!dlg || !allowOutside) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;
    var pressedOutside = false;
    function isOutside(e) {
      var target = dlg.firstElementChild || dlg;
      var r = target.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    }
    dlg.addEventListener('pointerdown', function (e) { pressedOutside = isOutside(e); });
    dlg.addEventListener('pointerup', function (e) {
      if (pressedOutside && isOutside(e)) closeDialogEl(dlg);
      pressedOutside = false;
    });
  }

  /* ------------------------------------------------------------- Persistence */
  async function loadProfile() {
    if (!window.PA_XHS) return;
    var saved = await window.PA_XHS.getStorage(STORAGE_KEY);
    if (saved && typeof saved === 'object') {
      state.profile = Object.assign({}, state.profile, saved);
      if (saved.palette === 'us' || saved.palette === 'cn') {
        state.palette = saved.palette;
        applyPaletteClass();
      }
    }
  }

  function saveProfile() {
    if (!window.PA_XHS) return;
    var toSave = Object.assign({}, state.profile, { palette: state.palette });
    window.PA_XHS.setStorage(STORAGE_KEY, toSave);
  }

  function applyPaletteClass() {
    if (state.palette === 'us') document.documentElement.classList.add('pal-us');
    else document.documentElement.classList.remove('pal-us');
  }

  function getSessionHorizon(sess) {
    var s = sess || state.session;
    return (s && s.mode === 'tutorial') ? 5 : HORIZON;
  }

  /* ------------------------------------------------------------- Smart Deck & Dynamic Session Builder */
  function pickBalancedChallengeDeck(marketFilter) {
    var all = (window.PA_LEVELS && window.PA_LEVELS.levels) || [];
    var pool = all.filter(function (lv) {
      return marketFilter === 'ALL' ? true : lv.mkt === marketFilter;
    });
    var seenSet = {};
    var seenList = state.profile.seenIds || [];
    for (var i = 0; i < seenList.length; i++) seenSet[seenList[i]] = true;

    /* If the player has completed almost the entire pool, auto-reset seenIds for this pool */
    var unseenCount = 0;
    for (var u = 0; u < pool.length; u++) {
      if (!seenSet[pool[u].id]) unseenCount++;
    }
    if (pool.length > 8 && unseenCount < 4) {
      var poolMap = {};
      for (var pm = 0; pm < pool.length; pm++) poolMap[pool[pm].id] = true;
      state.profile.seenIds = seenList.filter(function (id) { return !poolMap[id]; });
      seenSet = {};
      for (var si = 0; si < state.profile.seenIds.length; si++) seenSet[state.profile.seenIds[si]] = true;
      saveProfile();
    }

    function pickOne(pred, usedIds) {
      var fresh = pool.filter(function (x) { return pred(x) && !usedIds[x.id] && !seenSet[x.id]; });
      var list = fresh.length ? fresh : pool.filter(function (x) { return pred(x) && !usedIds[x.id]; });
      if (!list.length) list = pool.filter(function (x) { return !usedIds[x.id]; });
      if (!list.length) return null;
      /* Bias towards 2024-2026 OOS gems */
      var oosList = list.filter(function (x) { return x.oos === 1; });
      var src = (oosList.length && Math.random() < 0.72) ? oosList : list;
      var chosen = src[Math.floor(Math.random() * src.length)];
      usedIds[chosen.id] = true;
      return chosen;
    }

    var used = {};
    /* 4-Level Balanced Gauntlet: >=2 attack/follow gems + 1 legacy-70% climax/flag + 1 trap/short duel */
    var slots = [
      pickOne(function (x) { return x.iw === 0 && x.oc === 'success' && (x.motif === 'vcp_breakout' || x.motif === 'bull_h2_pullback' || x.motif === 'breakout_pullback'); }, used),
      pickOne(function (x) { return x.motif === 'climax_top_flag'; }, used),
      pickOne(function (x) { return x.iw === 0 && x.oc === 'failure'; }, used),
      pickOne(function (x) { return marketFilter === 'CN' ? (x.iw === 0 && x.oc === 'success') : (x.mkt === 'GL' && (x.motif === 'bear_l2_short' || x.motif === 'mtr_reversal' || x.motif === 'wedge_spring_low')); }, used),
    ].filter(Boolean);

    /* Shuffle order so player never guesses slot pattern! */
    for (var k = slots.length - 1; k > 0; k--) {
      var r = Math.floor(Math.random() * (k + 1));
      var tmp = slots[k];
      slots[k] = slots[r];
      slots[r] = tmp;
    }
    return slots;
  }

  function makeRandomShiftAndScale(rawLevel, isDynamic) {
    if (!isDynamic) return { shift: 0, maskScale: 1.0 };
    var allowed = (rawLevel && rawLevel.shifts && rawLevel.shifts.length) ? rawLevel.shifts : [0];
    var sh = allowed[Math.floor(Math.random() * allowed.length)];
    var sc = Math.round((0.68 + Math.random() * 0.72) * 100) / 100;
    return { shift: sh, maskScale: sc };
  }

  function initLevelState(rawLevel, dynamicMode) {
    var dyn = makeRandomShiftAndScale(rawLevel, dynamicMode);
    var inst = window.PA_ENGINE.createPlayableInstance(rawLevel, dyn);
    var initW = inst.initWeight;
    return {
      instance: inst,
      dayIndex: 0,
      pendingWeight: initW,
      stagedNext: false,
      revealedDay: null,
      playerWeight: initW,
      playerSellable: initW,
      playerEquity: CAPITAL,
      aiWeight: initW,
      aiEquity: CAPITAL,
      playerWeights: {},
      aiWeights: {},
      playerCurve: [{ day: -1, equity: CAPITAL, weight: initW }],
      aiCurve: [{ day: -1, equity: CAPITAL, weight: initW }],
      tradeMarkers: [],
      log: [],
      userLines: [],
      quizChoice: null,
      settled: false,
      reviewStep: 1,
      inspectDay: 0,
      lastDiag: null,
      lastPrompt: '',
    };
  }

  function startTutorialLevel() {
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = null; }
    var all = (window.PA_LEVELS && window.PA_LEVELS.levels) || [];
    var cand = all.filter(function (x) {
      return x.mkt === 'CN' && x.iw === 0 && x.oc === 'success' && (x.motif === 'vcp_breakout' || x.motif === 'bull_h2_pullback');
    });
    var chosen = cand.length ? cand[0] : (all[0] || null);
    if (!chosen) return startChallenge('ALL');
    state.session = {
      mode: 'tutorial',
      deck: [chosen],
      index: 0,
      total: 1,
      dynamic: false,
      cumPlayerEquity: CAPITAL,
      cumAiEquity: CAPITAL,
      cumBenchEquity: CAPITAL,
      levelResults: [],
      level: initLevelState(chosen, false),
    };
    state.indBarOpen = false;
    state.drawBarOpen = false;
    state.drawTool = 'none';
    state.tutStage = 0;
    state.view = 'arena';
    renderApp();
  }

  function startChallenge(marketFilter) {
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = null; }
    if (marketFilter) state.marketFilter = marketFilter;
    var deck = pickBalancedChallengeDeck(state.marketFilter);
    if (!deck.length) return;
    state.session = {
      mode: 'challenge',
      deck: deck,
      index: 0,
      total: deck.length,
      dynamic: true,
      cumPlayerEquity: CAPITAL,
      cumAiEquity: CAPITAL,
      cumBenchEquity: CAPITAL,
      levelResults: [],
      level: initLevelState(deck[0], true),
    };
    state.indBarOpen = false;
    state.drawBarOpen = false;
    state.drawTool = 'none';
    state.tutStage = 0;
    state.view = 'arena';
    renderApp();
  }

  function startPracticeLevel(levelId, dynamicShift) {
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = null; }
    var all = (window.PA_LEVELS && window.PA_LEVELS.levels) || [];
    var lv = null;
    for (var i = 0; i < all.length; i++) {
      if (all[i].id === levelId) { lv = all[i]; break; }
    }
    if (!lv) return;
    state.session = {
      mode: 'practice',
      deck: [lv],
      index: 0,
      total: 1,
      dynamic: Boolean(dynamicShift),
      cumPlayerEquity: CAPITAL,
      cumAiEquity: CAPITAL,
      cumBenchEquity: CAPITAL,
      levelResults: [],
      level: initLevelState(lv, Boolean(dynamicShift)),
    };
    state.drawBarOpen = false;
    state.drawTool = 'none';
    state.view = 'arena';
    renderApp();
  }

  function startRandomBlindPractice(market, motif) {
    var all = (window.PA_LEVELS && window.PA_LEVELS.levels) || [];
    var pool = all.filter(function (x) {
      if (market !== 'ALL' && x.mkt !== market) return false;
      if (motif !== 'ALL' && x.motif !== motif) return false;
      return true;
    });
    if (!pool.length) {
      showToast('当前筛选下暂无关卡', 'err');
      return;
    }
    /* Enforce 50/50 positive/negative blind coin-flip so single-motif practice NEVER leaks outcome! */
    var wantOc = Math.random() < 0.5 ? 'success' : 'failure';
    var sub = pool.filter(function (x) { return x.oc === wantOc; });
    var pickPool = sub.length ? sub : pool;
    var lv = pickPool[Math.floor(Math.random() * pickPool.length)];
    startPracticeLevel(lv.id, true);
    showToast('已随机抽好新一局');
  }

  /* ------------------------------------------------------------- Trade Execution & Same-Beat Reveal */
  function getPlayerLockedMin(lvState) {
    var rules = lvState.instance.rules;
    if (!rules.t_plus_1) return -1.0;
    return Math.max(0, Math.round((lvState.playerWeight - lvState.playerSellable) * 10) / 10);
  }

  function executeSingleStep(lvState, targetW) {
    var inst = lvState.instance;
    var k = lvState.dayIndex;
    if (k >= HORIZON) return null;
    var rules = inst.rules;
    var fee = rules.fee;
    var curBar = inst.realBars[inst.t0BarIndex + k];
    var nextBar = inst.realBars[inst.t0BarIndex + k + 1];

    /* 1. Clamp player target weight to real market rules (T+1 lock + limit up/down) at day k close */
    var wPrevP = lvState.playerWeight;
    var wWant = window.PA_ENGINE.round10(targetW);
    wWant = rules.allow_short ? Math.max(-1.0, Math.min(1.0, wWant)) : Math.max(0.0, Math.min(1.0, wWant));
    var lockMin = getPlayerLockedMin(lvState);
    var limitNote = '';
    if (rules.t_plus_1 && wWant < lockMin - 1e-6) {
      wWant = lockMin;
      limitNote = '受 A 股 T+1 锁定限制';
    }
    if (curBar.lu && wWant > wPrevP + 1e-6) {
      wWant = wPrevP;
      limitNote = '封涨停无法追买';
    }
    if (curBar.ld && wWant < wPrevP - 1e-6) {
      wWant = wPrevP;
      limitNote = '封跌停无法卖出';
    }
    var dwP = Math.abs(wWant - wPrevP);
    if (dwP > 1e-6) {
      lvState.playerEquity *= (1 - dwP * fee);
    }

    /* 2. Execute exact causal AI decision for day k */
    var aiStep = inst.aiDaily[k];
    var wPrevA = lvState.aiWeight;
    var wAfterA = aiStep.weight;
    var dwA = Math.abs(wAfterA - wPrevA);
    if (dwA > 1e-6) {
      lvState.aiEquity *= (1 - dwA * fee);
    }

    /* 3. Immediately advance to nextBar (T+k -> T+(k+1)) and mark-to-market BOTH sides in one fluid beat! */
    if (nextBar) {
      var nextRet = (nextBar.c - curBar.c) / Math.max(curBar.c, 1e-6);
      lvState.playerEquity = Math.max(5000, lvState.playerEquity * (1 + wWant * nextRet));
      lvState.aiEquity = Math.max(5000, lvState.aiEquity * (1 + wAfterA * nextRet));
    }

    /* Update T+1 unlock & weights for next bar's decision */
    lvState.playerWeight = wWant;
    lvState.playerSellable = rules.t_plus_1 ? Math.max(0, wWant) : 1.0;
    lvState.aiWeight = wAfterA;
    lvState.playerWeights[k] = wWant;
    lvState.aiWeights[k] = wAfterA;

    lvState.playerCurve.push({ day: k, equity: lvState.playerEquity, weight: wWant });
    lvState.aiCurve.push({ day: k, equity: lvState.aiEquity, weight: wAfterA });

    /* Add Chart Trade Markers anchored cleanly on day k bar (where decision was made) */
    var bIdx = inst.t0BarIndex + k;
    var pAction = wWant > wPrevP + 0.04 ? 'buy' : (wWant < wPrevP - 0.04 ? 'sell' : 'hold');
    if (pAction !== 'hold') {
      lvState.tradeMarkers.push({
        barIndex: bIdx,
        pos: 'belowBar',
        shape: pAction === 'buy' ? 'arrowUp' : 'arrowDown',
        color: '#2546E8',
        title: '你→' + fmtWeight(wWant, inst.mkt),
      });
    }
    if (aiStep.action !== 'hold') {
      lvState.tradeMarkers.push({
        barIndex: bIdx,
        pos: 'aboveBar',
        shape: aiStep.action === 'buy' ? 'arrowUp' : 'arrowDown',
        color: '#D97706',
        title: 'AI→' + fmtWeight(wAfterA, inst.mkt),
      });
    }

    var pDeltaTxt = pAction === 'hold'
      ? '稳守 ' + fmtWeight(wWant, inst.mkt)
      : fmtWeight(wPrevP, inst.mkt) + '→' + fmtWeight(wWant, inst.mkt);
    var aDeltaTxt = aiStep.action === 'hold'
      ? '稳守 ' + fmtWeight(wAfterA, inst.mkt)
      : fmtWeight(wPrevA, inst.mkt) + '→' + fmtWeight(wAfterA, inst.mkt);

    lvState.log.unshift({
      day: aiStep.day,
      nextDay: nextBar ? nextBar.label : '结算',
      pBefore: wPrevP,
      pAfter: wWant,
      pTxt: pDeltaTxt,
      aBefore: wPrevA,
      aAfter: wAfterA,
      aTxt: aDeltaTxt,
      aAction: aiStep.action,
      pRet: (lvState.playerEquity - CAPITAL) / CAPITAL,
      aRet: (lvState.aiEquity - CAPITAL) / CAPITAL,
      aiScore: aiStep.score,
      aiReason: aiStep.reason,
      limitNote: limitNote,
    });

    lvState.dayIndex = k + 1;
    lvState.pendingWeight = wWant;
    return lvState.log[0];
  }

  function handleConfirmOrNext() {
    var sess = state.session;
    if (!sess) return;
    var lv = sess.level;
    var horizon = getSessionHorizon(sess);
    if (lv.settled) {
      openReviewModal();
      return;
    }
    if (lv.dayIndex >= horizon) {
      settleCurrentLevel();
      return;
    }

    /* Single-click fluid flow: reveal AI action AND advance to next bar simultaneously! */
    var rec = executeSingleStep(lv, lv.pendingWeight);
    if (!rec) return;
    if (rec.limitNote) showToast(rec.limitNote);
    if (window.PA_XHS) window.PA_XHS.vibrate('light');

    lv.stagedNext = false;
    lv.revealedDay = rec;
    if (sess.mode === 'tutorial') {
      if (lv.dayIndex >= horizon) {
        state.tutStage = state.tutStage < 6 ? 6 : 7;
      } else if (state.tutStage === 0) {
        state.tutStage = 1;
      }
    }
    renderArenaDynamic();
  }

  function commitStagedNextBar() {
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = null; }
    var sess = state.session;
    if (!sess) return;
    var lv = sess.level;
    if (!lv.stagedNext) return;
    lv.stagedNext = false;
    lv.revealedDay = null;
    if (window.PA_XHS) window.PA_XHS.vibrate('light');
    renderArenaDynamic();
  }

  function handleFastForward(steps) {
    if (autoTimer) { window.clearTimeout(autoTimer); autoTimer = null; }
    var sess = state.session;
    if (!sess) return;
    var lv = sess.level;
    var horizon = getSessionHorizon(sess);
    lv.stagedNext = false;
    var ran = 0;
    var lastRec = null;
    while (ran < steps && lv.dayIndex < horizon) {
      lastRec = executeSingleStep(lv, lv.pendingWeight);
      ran++;
    }
    lv.revealedDay = lastRec;
    if (sess.mode === 'tutorial') {
      if (lv.dayIndex >= horizon) {
        state.tutStage = 7;
      } else if (state.tutStage === 6) {
        /* Keep fast-forwarding automatically in tutorial if needed to finish the 5-bar mini game */
        while (lv.dayIndex < horizon) {
          lv.revealedDay = executeSingleStep(lv, lv.pendingWeight);
        }
        state.tutStage = 7;
      }
    }
    if (window.PA_XHS) window.PA_XHS.vibrate('light');
    renderArenaDynamic();
  }

  function settleCurrentLevel() {
    var sess = state.session;
    if (!sess) return;
    var lv = sess.level;
    if (!lv.settled) {
      lv.settled = true;
      var inst = lv.instance;
      var raw = inst.raw;
      var pRet = (lv.playerEquity - CAPITAL) / CAPITAL;
      var aRet = (lv.aiEquity - CAPITAL) / CAPITAL;
      var pPnl = lv.playerEquity - CAPITAL;
      var aPnl = lv.aiEquity - CAPITAL;

      var diag = window.PA_ENGINE.buildPersonalDiagnosis(inst, lv.playerWeights, lv.aiWeights, lv.userLines, lv.quizChoice, {
        pRet: pRet,
        aRet: aRet,
        pCurve: lv.playerCurve,
        aCurve: lv.aiCurve,
      });
      lv.lastDiag = diag;
      lv.inspectDay = typeof diag.highlightDay === 'number' ? diag.highlightDay : diag.divDay;
      lv.reviewStep = 1;
      lv.lastPrompt = window.PA_ENGINE.buildDeepReviewPrompt(
        inst,
        { ret: pRet, equity: lv.playerEquity },
        { ret: aRet, equity: lv.aiEquity },
        lv.playerWeights,
        lv.aiWeights,
        lv.userLines,
        lv.quizChoice,
        diag
      );

      /* Update cumulative gauntlet stats (including Market / Passive Baseline!) */
      var benchRet = typeof diag.benchRet === 'number' ? diag.benchRet : (typeof inst.playedEndPct === 'number' ? inst.playedEndPct / 100 : 0);
      sess.cumPlayerEquity *= (1 + pRet);
      sess.cumAiEquity *= (1 + aRet);
      sess.cumBenchEquity = (sess.cumBenchEquity || CAPITAL) * (1 + benchRet);
      sess.levelResults.push({
        id: raw.id,
        name: raw.name,
        code: raw.code,
        date: raw.date,
        mkt: raw.mkt,
        mktCn: inst.rules.cn,
        motif: raw.motif,
        motifCn: motifCn(raw.motif),
        ocCn: raw.nt.oc_cn,
        pRet: pRet,
        aRet: aRet,
        benchRet: benchRet,
        pPnl: pPnl,
        aPnl: aPnl,
        prompt: lv.lastPrompt,
      });

      /* Persist to user profile (skip polluting stats on tutorial, just mark tutorial complete) */
      var pr = state.profile;
      if (sess.mode === 'tutorial') {
        pr.seenGuide = true;
        saveProfile();
      } else {
        pr.played += 1;
        if (pPnl > 0) pr.wins += 1;
        if (pPnl >= aPnl) pr.beatAi += 1;
        pr.totalPnl += pPnl;
        pr.totalAiPnl += aPnl;
        if (lv.quizChoice) {
          pr.quizTotal += 1;
          if (lv.quizChoice === raw.motif) pr.quizRight += 1;
        }
        if (pr.seenIds.indexOf(raw.id) < 0) pr.seenIds.push(raw.id);

        var prevBest = pr.bestByLevel[raw.id];
        if (!prevBest || pRet > prevBest.ret) {
          pr.bestByLevel[raw.id] = { ret: pRet, aiRet: aRet, at: Date.now() };
        }

        if (!pr.byMotif[raw.motif]) {
          pr.byMotif[raw.motif] = { played: 0, beatAi: 0, retSum: 0, aiRetSum: 0 };
        }
        var mb = pr.byMotif[raw.motif];
        mb.played += 1;
        if (pPnl >= aPnl) mb.beatAi += 1;
        mb.retSum += pRet;
        mb.aiRetSum += aRet;

        /* Update 5-axis skill exponential moving average */
        var skKeys = Object.keys(diag.skillScores || {});
        for (var i = 0; i < skKeys.length; i++) {
          var sk = skKeys[i];
          var val = diag.skillScores[sk];
          if (!pr.skills[sk]) pr.skills[sk] = { sum: 0, count: 0 };
          pr.skills[sk].sum += val;
          pr.skills[sk].count += 1;
        }

        /* Auto-record into Wrong Book ONLY on real loss, weak performance grade, or missed pre-game read */
        var isWrong = pRet < -0.015 || diag.perfGrade === 'weak' || (lv.quizChoice && lv.quizChoice !== raw.motif);
        if (isWrong) {
          pr.wrongBook = pr.wrongBook.filter(function (w) { return w.id !== raw.id; });
          pr.wrongBook.unshift({
            id: raw.id,
            name: raw.name,
            code: raw.code,
            date: raw.date,
            mktCn: inst.rules.cn,
            motif: raw.motif,
            motifCn: motifCn(raw.motif),
            ocCn: raw.nt.oc_cn,
            pRet: pRet,
            aRet: aRet,
            benchRet: benchRet,
            prompt: lv.lastPrompt,
            at: Date.now(),
          });
          if (pr.wrongBook.length > 40) pr.wrongBook = pr.wrongBook.slice(0, 40);
        }

        /* If gauntlet finished, store honor record */
        if (sess.mode === 'challenge' && sess.index >= sess.total - 1) {
          var totPRet = (sess.cumPlayerEquity - CAPITAL) / CAPITAL;
          var totARet = (sess.cumAiEquity - CAPITAL) / CAPITAL;
          var totBRet = ((sess.cumBenchEquity || CAPITAL) - CAPITAL) / CAPITAL;
          pr.matches.unshift({
            id: 'M_' + Date.now(),
            at: Date.now(),
            levels: sess.total,
            pRet: totPRet,
            aRet: totARet,
            benchRet: totBRet,
            rank: computeRank(totPRet, totARet, totBRet),
          });
          if (pr.matches.length > 20) pr.matches = pr.matches.slice(0, 20);
        }

        saveProfile();
      }
    }
    openReviewModal();
  }

  function computeRank(pRet, aRet, benchRet, diag) {
    var vsAi = pRet - aRet;
    if (diag && diag.tier) {
      if (diag.tier === 'double_win' && pRet >= 0.04) return '价格行为宗师 · 双重完胜';
      if (diag.tier === 'double_win') return '盘感猎手 · 实战与人机双胜';
      if (diag.tier === 'solid_win') return '稳健实战赢家 · 节奏过关';
      if (diag.tier === 'beat_ai') return '人机对决胜者 · 击败AI';
      if (diag.tier === 'safe_hold') return '纪律风控守门员';
      return '复盘精进学徒';
    }
    var hasB = typeof benchRet === 'number';
    var effectiveFloor = hasB ? Math.max(0, benchRet) : 0;
    if (pRet > 0.05 && pRet >= effectiveFloor && vsAi >= 0.01) return '价格行为宗师 · 双重完胜';
    if (pRet >= effectiveFloor && vsAi >= 0) return '盘感猎手 · 实战与人机双胜';
    if (pRet >= 0.02) return '稳健波段操盘手';
    if (pRet >= -0.01 && vsAi >= 0.005) return '人机对决胜者 · 击败AI';
    if (pRet >= -0.01) return '纪律风控守门员';
    return '复盘精进学徒';
  }

  /* ------------------------------------------------------------- Render Shell & Views */
  function renderApp() {
    var root = document.getElementById('app-root');
    if (!root) return;
    if (!state.session) {
      var deck = pickBalancedChallengeDeck(state.marketFilter);
      if (deck.length) {
        state.session = {
          mode: 'challenge',
          deck: deck,
          index: 0,
          total: deck.length,
          dynamic: true,
          cumPlayerEquity: CAPITAL,
          cumAiEquity: CAPITAL,
          cumBenchEquity: CAPITAL,
          levelResults: [],
          level: initLevelState(deck[0], true),
        };
      }
    }

    var html = [];
    html.push('<div class="app-shell">');
    html.push(renderTopBar());
    html.push('<main class="main-area" id="main-area">');
    if (state.view === 'arena') html.push(renderArenaMarkup());
    else if (state.view === 'practice') html.push(renderPracticeMarkup());
    else if (state.view === 'academy') html.push(renderAcademyMarkup());
    else html.push(renderProfileMarkup());
    html.push('</main>');
    html.push(renderBottomTabs());
    html.push('</div>');

    /* Reusable Native <dialog> Modals */
    html.push('<dialog id="dlg-review" class="pa-dialog" aria-labelledby="dlg-review-title"></dialog>');
    html.push('<dialog id="dlg-disclaimer" class="pa-dialog" aria-labelledby="dlg-disc-title" style="z-index:260"></dialog>');
    html.push('<dialog id="dlg-glossary" class="pa-dialog" closedby="any" aria-labelledby="dlg-gloss-title"></dialog>');
    html.push('<dialog id="dlg-prompt" class="pa-dialog" closedby="any" aria-labelledby="dlg-prompt-title"></dialog>');
    html.push('<dialog id="dlg-poster" class="pa-dialog" closedby="any" aria-labelledby="dlg-poster-title"></dialog>');
    html.push('<dialog id="dlg-quiz" class="pa-dialog" closedby="any" aria-labelledby="dlg-quiz-title"></dialog>');
    html.push('<dialog id="dlg-summary" class="pa-dialog" closedby="any" aria-labelledby="dlg-summary-title"></dialog>');
    html.push('<dialog id="dlg-log" class="pa-dialog" closedby="any" aria-labelledby="dlg-log-title"></dialog>');
    html.push('<dialog id="dlg-more" class="pa-dialog" closedby="any" aria-labelledby="dlg-more-title"></dialog>');
    html.push('<dialog id="dlg-guide" class="pa-dialog" closedby="any" aria-labelledby="dlg-guide-title" style="z-index:250"></dialog>');
    html.push('<div id="pa-tut-overlay" class="tut-overlay" aria-live="polite"></div>');
    html.push('<div id="pa-toast-box" class="toast-box" role="status" aria-live="polite"></div>');

    root.innerHTML = html.join('');
    bindGlobalHandlers();

    if (state.view === 'arena') mountArenaInteractive();
    else if (state.view === 'practice') mountPracticeThumbs();
  }

  function renderTopBar() {
    var navs = [
      { k: 'arena', t: '裸K实战台' },
      { k: 'practice', t: '专项题库' },
      { k: 'academy', t: '价格行为学堂' },
      { k: 'profile', t: '五维档案' },
    ];
    var navBtns = navs.map(function (n) {
      return '<button type="button" class="desk-nav-btn' + (state.view === n.k ? ' active' : '') + '" data-nav="' + n.k + '">' + n.t + '</button>';
    }).join('');

    var palLbl = state.palette === 'cn' ? '红涨' : '绿涨';
    var mktLbl = state.marketFilter === 'ALL' ? '全市场' : (state.marketFilter === 'CN' ? 'A股' : '美股');
    var sess = state.session;
    var isArena = state.view === 'arena' && sess;
    var isGL = isArena && sess.level && sess.level.instance.mkt === 'GL';
    var mobStageTxt = !isArena
      ? (state.view === 'practice' ? '专项题库' : state.view === 'academy' ? '价格行为学堂' : '五维档案')
      : (sess.mode === 'tutorial' ? '新手教学关' : (sess.mode === 'challenge' ? '第 ' + (sess.index + 1) + '/' + sess.total + ' 关' : '专项练习'));
    var mobMktHtml = isArena
      ? '<span class="mkt-banner ' + (isGL ? 'gl' : 'cn') + '">' + (isGL ? '美股 T+0' : 'A股 T+1') + '</span>'
      : '';

    return (
      '<header class="topbar"><div class="topbar-inner">' +
        '<div class="brand-wrap">' +
          '<span class="brand-icon desk-only-flex" aria-hidden="true">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><line x1="7" y1="4" x2="7" y2="20"/><rect x="5" y="8" width="4" height="7" fill="currentColor"/><line x1="17" y1="3" x2="17" y2="21"/><rect x="15" y="10" width="4" height="6" fill="currentColor"/></svg>' +
          '</span>' +
          '<div class="desk-only-block"><div class="brand-title">K线价格行为实战台</div><div class="brand-sub">520 局真实历史裸K · 10%自由调仓 · AI 同台对决</div></div>' +
          '<div class="mob-stage-wrap"><span class="mob-stage-title">' + esc(mobStageTxt) + '</span>' + mobMktHtml + '</div>' +
          '<nav class="desk-nav" aria-label="主导航">' + navBtns + '</nav>' +
        '</div>' +
        '<div class="topbar-actions">' +
          '<button type="button" class="pill-btn desk-only-inline" id="btn-cycle-mkt" title="切换市场范围">' + mktLbl + '</button>' +
          '<button type="button" class="pill-btn desk-only-inline" id="btn-toggle-pal" title="切换红涨绿跌 / 绿涨红跌">' + palLbl + '</button>' +
          '<button type="button" class="pill-btn" id="btn-toggle-lang" title="Switch language / 切换语言">' + (window.__PAA_LANG__ === 'en' ? '中文' : 'EN') + '</button>' +
          '<button type="button" class="pill-btn" id="btn-new-gauntlet">新开</button>' +
          '<button type="button" class="pill-btn more-icon" id="btn-open-more" aria-label="更多设置" title="更多设置与辅助">⋯</button>' +
        '</div>' +
      '</div></header>'
    );
  }

  function renderBottomTabs() {
    var tabs = [
      { k: 'arena', t: '实战', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/><path d="M19 21l2-2"/></svg>' },
      { k: 'practice', t: '题库', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>' },
      { k: 'academy', t: '学堂', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 7l10-4 10 4-10 4-10-4z"/><path d="M6 9v6c0 1.7 2.7 3 6 3s6-1.3 6-3V9"/></svg>' },
      { k: 'profile', t: '档案', svg: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><line x1="12" y1="3" x2="12" y2="8"/></svg>' },
    ];
    return '<nav class="bottom-tabs" aria-label="底部导航">' + tabs.map(function (t) {
      return '<button type="button" class="tab-item' + (state.view === t.k ? ' active' : '') + '" data-nav="' + t.k + '">' + t.svg + '<span>' + t.t + '</span></button>';
    }).join('') + '</nav>';
  }

  function renderTutorialOverlay() {
    var box = document.getElementById('pa-tut-overlay');
    if (!box) return;
    var sess = state.session;
    if (!sess || sess.mode !== 'tutorial' || state.view !== 'arena' || (sess.level && sess.level.settled)) {
      box.className = 'tut-overlay';
      box.innerHTML = '';
      return;
    }

    var stage = state.tutStage || 0;
    /* Interactive 7-step game tutorial:
     * 0: Explain 20EMA + Buy first position (real cockpit click)
     * 1: Explain AI simultaneous reveal strip
     * 2: Tap "指标" button to open 5-in-1 indicator bar (real click)
     * 3: Try toggling 沪深300 / EMAs / 20日高低 & explain what each line does (real clicks + continue)
     * 4: Tap "画线" button (real click)
     * 5: Draw a real line on the K-line chart (real canvas tap -> auto advances!)
     * 55 (encoded as 5b -> let's use 6 for fast-3, 7 for bottom tabs tour, 8 for reveal!)
     */
    var steps = [
      {
        sel: '.cockpit-card',
        stepLbl: '新手教学 1/7 · 看20EMA并下单',
        title: '蓝线是 20EMA，先下你的第一单',
        desc: '图上默认开启的蓝线是 20EMA（20日均线），股价站稳蓝线上方说明多头占优。\n现在点「50%」或拖动滑块，再点蓝色「买入」按钮！',
        pos: 'above',
        ackBtn: '',
        allowTargetClick: true,
        hint: '直接操作下方高亮区下单继续',
      },
      {
        sel: '#arena-ai-strip',
        stepLbl: '新手教学 2/7 · 同拍亮牌',
        title: 'AI 与你同拍亮牌，绝不偷看未来',
        desc: '你每走一拍，AI 都会在盲测状态下同步亮出仓位。平时点右侧「详情」可随时看双净值曲线和逐拍动作。',
        pos: 'above',
        ackBtn: '下一步：体验指标切换 →',
        allowTargetClick: false,
      },
      {
        sel: '#btn-toggle-ind',
        stepLbl: '新手教学 3/7 · 切换指标',
        title: '点开「指标」，自由组合 5 种参考线',
        desc: '点一下右上角高亮的「指标」按钮，看看除了 20EMA 还能叠加哪些线。',
        pos: 'below',
        ackBtn: '',
        allowTargetClick: true,
        hint: '点击上方高亮的「指标」按钮',
      },
      {
        sel: '#ind-toolbar',
        stepLbl: '新手教学 3/7 · 认识每条线',
        title: '试试点「沪深300」叠加大盘走势',
        desc: '• 20EMA：默认核心趋势线（多空分水岭）\n• 10 / 60EMA：短线动量线 / 中期生命线\n• 20日高低：近 20 根箱体支撑阻力参考\n• 沪深300 / SPY：叠同期大盘，一眼看强弱顺逆风！',
        pos: 'below',
        ackBtn: '试好了，去亲手画线 →',
        allowTargetClick: true,
        hint: '可先点上方指标开关体验，再点右下继续',
      },
      {
        sel: '#btn-toggle-draw',
        stepLbl: '新手教学 4/7 · 磁吸画线',
        title: '点开「画线」，亲手标关键位与止损',
        desc: '价格行为实战讲究“先画防线再动手”。点一下高亮的「画线」按钮！',
        pos: 'below',
        ackBtn: '',
        allowTargetClick: true,
        hint: '点击上方高亮的「画线」按钮',
      },
      {
        sel: '.chart-card',
        stepLbl: '新手教学 4/7 · 亲手画一条线',
        title: '轻点 K 线图，画一条支撑或止损线',
        desc: '已为你选中「━ 水平位」（也可切趋势线/止损线）。现在直接轻点图里任意一根 K 线画 1 条线，赛后系统会自动批改你画得准不准！',
        pos: 'below',
        ackBtn: '先跳过画线，下一步 ›',
        ackSecondary: true,
        allowTargetClick: true,
        hint: '轻点上方高亮 K 线图自动磁吸画线',
      },
      {
        sel: '#btn-fast-3',
        stepLbl: '新手教学 5/7 · 提速打完',
        title: '看准方向？点「快进3日」连推 3 棒',
        desc: '趋势明朗时不用每天微调，点右下角「快进3日」保持仓位推进。现在点一下把这局教学打完！',
        pos: 'above',
        ackBtn: '',
        allowTargetClick: true,
        hint: '点击下方高亮的「快进3日」按钮',
      },
      {
        sel: '.bottom-tabs',
        stepLbl: '新手教学 6/7 · 进阶阵地',
        title: '底部还有题库、学堂与五维档案',
        desc: '• 题库：520 局按 7 大经典形态专练（可开陪跑提示）\n• 学堂：6 讲价格行为课程 + 28 张可点击术语图解\n• 档案：五维能力雷达、错题本重练与 520 局防重进度',
        pos: 'above',
        ackBtn: '知道了，去揭晓复盘 →',
        allowTargetClick: false,
      },
      {
        sel: '#btn-confirm-step',
        stepLbl: '新手教学 7/7 · 收官复盘',
        title: '点击揭晓真实标的与画线批改',
        desc: '点下方蓝色按钮揭晓真实股票走势、查看你刚才画的线准不准，还能把战绩一键晒到评论区！',
        pos: 'above',
        ackBtn: '',
        allowTargetClick: true,
        hint: '点击下方蓝色按钮进入复盘',
      },
    ];

    var cfg = steps[Math.min(stage, steps.length - 1)];
    var targetEl = document.querySelector(cfg.sel);
    if (!targetEl || targetEl.offsetParent === null) {
      if (stage === 1) targetEl = document.getElementById('arena-ai-card');
      else if (stage === 7) targetEl = document.querySelector('.desk-nav');
    }
    if (!targetEl) {
      box.className = 'tut-overlay';
      box.innerHTML = '';
      return;
    }

    var r = targetEl.getBoundingClientRect();
    var pad = 5;
    var winW = window.innerWidth || 375;
    var winH = window.innerHeight || 667;
    var top = Math.max(0, Math.round(r.top - pad));
    var left = Math.max(0, Math.round(r.left - pad));
    var right = Math.min(winW, Math.round(r.right + pad));
    var bottom = Math.min(winH, Math.round(r.bottom + pad));
    var holeW = Math.max(20, right - left);
    var holeH = Math.max(20, bottom - top);

    /* Position coach dialog cleanly above or below spotlight cutout */
    var cardStyle = '';
    if (cfg.pos === 'below') {
      var spaceBelow = winH - bottom - 14;
      if (spaceBelow < 165) {
        cardStyle = 'bottom:12px;';
      } else {
        cardStyle = 'top:' + (bottom + 12) + 'px;';
      }
    } else {
      cardStyle = 'bottom:' + Math.min(winH - 190, Math.max(12, winH - top + 12)) + 'px;';
    }

    var btnCls = cfg.ackSecondary ? 'btn btn-secondary btn-sm' : 'btn btn-primary btn-sm';

    box.className = 'tut-overlay open';
    box.innerHTML =
      '<div class="tut-mask" style="top:0;left:0;right:0;height:' + top + 'px"></div>' +
      '<div class="tut-mask" style="top:' + bottom + 'px;left:0;right:0;bottom:0"></div>' +
      '<div class="tut-mask" style="top:' + top + 'px;left:0;width:' + left + 'px;height:' + holeH + 'px"></div>' +
      '<div class="tut-mask" style="top:' + top + 'px;left:' + right + 'px;right:0;height:' + holeH + 'px"></div>' +
      (!cfg.allowTargetClick ? '<div class="tut-mask-clear" style="top:' + top + 'px;left:' + left + 'px;width:' + holeW + 'px;height:' + holeH + 'px"></div>' : '') +
      '<div class="tut-ring" style="top:' + top + 'px;left:' + left + 'px;width:' + holeW + 'px;height:' + holeH + 'px"></div>' +
      '<div class="tut-card" style="' + cardStyle + '">' +
        '<div class="tut-card-top">' +
          '<span class="tut-badge">' + esc(cfg.stepLbl) + '</span>' +
          '<button type="button" class="tut-skip-link" id="btn-tut-skip-all">跳过教学</button>' +
        '</div>' +
        '<div class="tut-card-title">' + esc(cfg.title) + '</div>' +
        '<div class="tut-card-desc">' + esc(cfg.desc) + '</div>' +
        '<div class="tut-card-foot">' +
          (cfg.hint ? '<span class="tut-card-hint">' + esc(cfg.hint) + '</span>' : '<span></span>') +
          (cfg.ackBtn ? '<button type="button" class="' + btnCls + '" id="btn-tut-next-step">' + esc(cfg.ackBtn) + '</button>' : '') +
        '</div>' +
      '</div>';

    var bSkip = document.getElementById('btn-tut-skip-all');
    if (bSkip) bSkip.addEventListener('click', function () {
      state.profile.seenGuide = true;
      saveProfile();
      startChallenge(state.marketFilter);
      showToast('已跳过教学，正式开始 4 关盲测！');
    });
    var bNext = document.getElementById('btn-tut-next-step');
    if (bNext) bNext.addEventListener('click', function () {
      if (stage === 1) {
        state.tutStage = 2;
      } else if (stage === 3) {
        state.indBarOpen = false;
        var iBar = document.getElementById('ind-toolbar');
        if (iBar) iBar.className = 'float-toolbar';
        syncIndicatorButtons();
        state.tutStage = 4;
      } else if (stage === 5) {
        state.drawBarOpen = false;
        state.drawTool = 'none';
        if (mainChart) mainChart.setDrawTool('none');
        var dBar = document.getElementById('draw-toolbar');
        if (dBar) dBar.className = 'float-toolbar';
        var bDr = document.getElementById('btn-toggle-draw');
        if (bDr) bDr.className = 'icon-chip';
        syncDrawButtons();
        state.tutStage = 6;
      } else if (stage === 7) {
        state.tutStage = 8;
      } else {
        state.tutStage = Math.min(8, stage + 1);
      }
      renderTutorialOverlay();
    });
  }

  /* ------------------------------------------------------------- ARENA SCREEN */
  function renderArenaMarkup() {
    var sess = state.session;
    if (!sess) return '<div class="scroll-view">暂无可用关卡</div>';
    var lv = sess.level;
    var inst = lv.instance;
    var isGL = inst.mkt === 'GL';
    var posBadge = inst.initWeight > 0 ? '<span class="badge badge-amber">开局 70% 老仓</span>' : '';

    var indActiveCnt = (state.showEma ? 1 : 0) + (state.showEma10 ? 1 : 0) + (state.showEma60 ? 1 : 0) + (state.showRange20 ? 1 : 0) + (state.showBenchmark ? 1 : 0);

    return (
      '<div class="arena-root">' +
        /* Compact High-Legibility Score & Progress Strip */
        '<div class="score-strip">' +
          '<div class="score-nums">' +
            '<div class="score-cell">' +
              '<div class="score-lbl">你 · 持仓 <strong id="st-pw" class="tnum"></strong>' + (posBadge ? ' ' + posBadge : '') + '</div>' +
              '<div class="score-val tnum" id="st-peq"></div>' +
            '</div>' +
            '<div class="score-cell center">' +
              '<div class="score-day tnum" id="st-day-lbl">T0 / ' + getSessionHorizon(sess) + '</div>' +
              '<div class="day-progress" id="arena-day-pips"></div>' +
              '<div class="score-diff tnum" id="st-diff"></div>' +
            '</div>' +
            '<div class="score-cell right">' +
              '<div class="score-lbl">AI · 持仓 <strong id="st-aw" class="tnum"></strong></div>' +
              '<div class="score-val tnum" id="st-aeq"></div>' +
            '</div>' +
          '</div>' +
        '</div>' +

        /* 3-Column Desktop / Locked Single-Screen Mobile Arena Body */
        '<div class="arena-body">' +
          /* Desktop Left Column */
          '<aside class="arena-left-col">' +
            '<div class="card" style="flex:1;min-height:0;display:flex;flex-direction:column;overflow:hidden">' +
              '<div style="padding:10px 12px;border-bottom:1px solid #E5EAF1;font-size:13px;font-weight:700">人机逐拍动作流</div>' +
              '<div id="desk-duel-log" style="flex:1;overflow-y:auto;padding:8px"></div>' +
            '</div>' +
          '</aside>' +

          /* Center Column: Main Pure Candlestick Chart + Floating Indicators/Draw Tools + 1-Line AI Strip */
          '<section class="arena-center-col">' +
            '<div class="card chart-card">' +
              '<div class="chart-head">' +
                '<div class="ohlc-bar tnum" id="arena-ohlc">正在载入裸 K…</div>' +
                '<div class="chart-tools-mini">' +
                  '<button type="button" class="icon-chip' + (state.indBarOpen || indActiveCnt > 0 ? ' active' : '') + '" id="btn-toggle-ind">指标<span id="ind-cnt">' + (indActiveCnt ? '·' + indActiveCnt : '') + '</span></button>' +
                  '<button type="button" class="icon-chip' + (state.drawBarOpen ? ' active' : '') + '" id="btn-toggle-draw">画线<span id="draw-cnt"></span></button>' +
                '</div>' +
              '</div>' +
              '<div class="chart-canvas-wrap">' +
                /* Floating 5-in-1 Indicator Overlay Panel (0px layout shift!) */
                '<div class="float-toolbar' + (state.indBarOpen ? ' open' : '') + '" id="ind-toolbar">' +
                  '<div class="draw-btn-group">' +
                    '<button type="button" class="draw-btn' + (state.showEma ? ' active' : '') + '" data-ind="ema20">20EMA</button>' +
                    '<button type="button" class="draw-btn' + (state.showEma10 ? ' active' : '') + '" data-ind="ema10">10EMA</button>' +
                    '<button type="button" class="draw-btn' + (state.showEma60 ? ' active' : '') + '" data-ind="ema60">60EMA</button>' +
                    '<button type="button" class="draw-btn' + (state.showRange20 ? ' active' : '') + '" data-ind="range20">20日高低</button>' +
                    '<button type="button" class="draw-btn' + (state.showBenchmark ? ' active' : '') + '" data-ind="benchmark" id="btn-ind-bm">' + (isGL ? 'SPY大盘' : '沪深300') + '</button>' +
                  '</div>' +
                '</div>' +
                /* Floating 3-in-1 Magnetic Drawing Toolbar (0px layout shift!) */
                '<div class="float-toolbar' + (state.drawBarOpen ? ' open' : '') + '" id="draw-toolbar">' +
                  '<div class="draw-btn-group">' +
                    '<button type="button" class="draw-btn" data-dtool="hline">━ 水平位</button>' +
                    '<button type="button" class="draw-btn" data-dtool="trend">╱ 趋势线</button>' +
                    '<button type="button" class="draw-btn stop-tool" data-dtool="stop">┈ 止损线</button>' +
                    '<button type="button" class="draw-btn" id="btn-draw-undo">撤销</button>' +
                    '<button type="button" class="draw-btn" id="btn-draw-clear">清空</button>' +
                    '<button type="button" class="draw-btn" data-dtool="none">完成</button>' +
                  '</div>' +
                '</div>' +
                '<canvas id="arena-kline-canvas"></canvas>' +
              '</div>' +
              /* Mobile 1-Line Clickable AI Live Reveal Strip */
              '<button type="button" class="ai-live-strip" id="arena-ai-strip">' +
                '<span class="ai-live-txt" id="ai-strip-txt">AI 已就绪 · 选好仓位点下方确认，同拍亮牌</span>' +
                '<span class="ai-live-more">详情 ›</span>' +
              '</button>' +
              /* Desktop-only Position Compare Strip */
              '<div class="pos-strip-wrap desk-only-block">' +
                '<div class="pos-strip-head">' +
                  '<span>逐日仓位对照 (T0～T+14)</span>' +
                  '<span><i class="legend-dot" style="background:#2563EB"></i>你 &nbsp;<i class="legend-dot" style="background:#D97706"></i>AI</span>' +
                '</div>' +
                '<div class="pos-strip-grid" id="arena-pos-strip"></div>' +
              '</div>' +
            '</div>' +

            '<div class="card equity-card-desk" style="padding:8px 12px">' +
              '<div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700;margin-bottom:4px">' +
                '<span>本关实时双净值曲线</span>' +
                '<span><i class="legend-dot" style="background:#2563EB"></i>你 &nbsp;<i class="legend-dot" style="background:#D97706"></i>AI</span>' +
              '</div>' +
              '<div style="height:76px"><canvas id="desk-equity-canvas" style="width:100%;height:100%"></canvas></div>' +
            '</div>' +
          '</section>' +

          /* Right Column (Desktop) / Always-Visible Bottom Trade Dock (Mobile, Zero Scroll!) */
          '<section class="arena-right-col">' +
            '<div class="ai-card desk-only-block" id="arena-ai-card"></div>' +
            '<div class="card cockpit-card">' +
              '<div class="cockpit-head">' +
                '<div class="target-readout">' +
                  '<span class="target-lbl">目标仓位</span>' +
                  '<span class="target-pct tnum" id="cp-target-pct">0%</span>' +
                '</div>' +
                '<span class="lock-hint" id="cp-lock-hint"></span>' +
              '</div>' +
              '<div id="cp-rail-area"></div>' +
              '<div class="slider-wrap">' +
                '<input type="range" id="cp-range-slider" class="pos-slider' + (isGL ? ' bidir' : '') + '" min="' + (isGL ? '-100' : '0') + '" max="100" step="10" value="' + Math.round(lv.pendingWeight * 100) + '" aria-label="目标仓位百分比" />' +
              '</div>' +
              '<div class="action-row">' +
                '<button type="button" class="btn btn-primary btn-lg action-main" id="btn-confirm-step">买入 · 下一棒</button>' +
                '<button type="button" class="btn btn-secondary btn-lg action-sub" id="btn-fast-3">快进3日</button>' +
              '</div>' +
            '</div>' +
            '<div class="rule-foot-desk">' +
              '<strong>当前战场规则：</strong>' +
              (isGL
                ? '美股/ETF（T+0 多空双向），支持 -100%～+100% 每 10% 自由调仓与反手，单边成本 0.05%。键盘 ←→ 调 10%，Space 亮牌。'
                : 'A 股实盘制度（T+1 仅做多），支持 0%～100% 每 10% 自由调仓，当日新买锁定次日可卖，单边成本 0.08%。键盘 ←→ 调 10%，Space 亮牌。') +
            '</div>' +
          '</section>' +
        '</div>' +
      '</div>'
    );
  }

  function mountArenaInteractive() {
    var canvas = document.getElementById('arena-kline-canvas');
    if (!canvas || !state.session) return;
    if (mainChart) mainChart.destroy();
    mainChart = new window.PA_CHART.KlineCanvas(canvas, {
      onHoverBar: function (idx, bar) {
        var b = bar || getCurrentVisibleBar();
        updateOhlcBar(b);
        updateBenchmarkPill(b);
      },
      onUserLinesChange: function (lines) {
        if (state.session) state.session.level.userLines = lines;
        var cnt = document.getElementById('draw-cnt');
        if (cnt) cnt.textContent = lines.length ? ' (' + lines.length + ')' : '';
        if (state.session && state.session.mode === 'tutorial' && state.tutStage === 5 && lines.length >= 1) {
          showToast('画得漂亮！赛后系统会自动批改这条线');
          state.drawBarOpen = false;
          state.drawTool = 'none';
          if (mainChart) mainChart.setDrawTool('none');
          var dBarDone = document.getElementById('draw-toolbar');
          if (dBarDone) dBarDone.className = 'float-toolbar';
          var bDrDone = document.getElementById('btn-toggle-draw');
          if (bDrDone) bDrDone.className = 'icon-chip';
          syncDrawButtons();
          state.tutStage = 6;
          window.setTimeout(renderTutorialOverlay, 40);
        }
      },
    });
    mainChart.setPalette(state.palette);
    mainChart.setIndicators({
      ema20: state.showEma,
      ema10: state.showEma10,
      ema60: state.showEma60,
      range20: state.showRange20,
      benchmark: state.showBenchmark,
    });
    mainChart.setUserLines(state.session.level.userLines);
    mainChart.setDrawTool(state.drawTool);

    /* Bind Arena Controls */
    var slider = document.getElementById('cp-range-slider');
    if (slider) {
      slider.addEventListener('input', function () {
        setPendingWeightFromUi(Number(slider.value) / 100);
      });
    }

    var btnConfirm = document.getElementById('btn-confirm-step');
    if (btnConfirm) btnConfirm.addEventListener('click', handleConfirmOrNext);

    var btnFast3 = document.getElementById('btn-fast-3');
    if (btnFast3) btnFast3.addEventListener('click', function () { handleFastForward(3); });

    var btnSkipTut = document.getElementById('btn-skip-tut');
    if (btnSkipTut) btnSkipTut.addEventListener('click', function () {
      state.profile.seenGuide = true;
      saveProfile();
      startChallenge(state.marketFilter);
      showToast('已跳过教学，正式开始 4 关盲测！');
    });

    var btnInd = document.getElementById('btn-toggle-ind');
    if (btnInd) btnInd.addEventListener('click', function () {
      state.indBarOpen = !state.indBarOpen;
      if (state.indBarOpen && state.drawBarOpen) {
        state.drawBarOpen = false;
        state.drawTool = 'none';
        if (mainChart) mainChart.setDrawTool('none');
        var dBar = document.getElementById('draw-toolbar');
        if (dBar) dBar.className = 'float-toolbar';
        var bDr = document.getElementById('btn-toggle-draw');
        if (bDr) bDr.className = 'icon-chip';
      }
      var iBar = document.getElementById('ind-toolbar');
      if (iBar) iBar.className = 'float-toolbar' + (state.indBarOpen ? ' open' : '');
      syncIndicatorButtons();
      if (state.session && state.session.mode === 'tutorial' && state.tutStage === 2 && state.indBarOpen) {
        state.tutStage = 3;
        window.setTimeout(renderTutorialOverlay, 30);
      }
    });

    var indBtns = document.querySelectorAll('[data-ind]');
    for (var ii = 0; ii < indBtns.length; ii++) {
      indBtns[ii].addEventListener('click', function () {
        var key = this.getAttribute('data-ind');
        if (key === 'ema20') state.showEma = !state.showEma;
        else if (key === 'ema10') state.showEma10 = !state.showEma10;
        else if (key === 'ema60') state.showEma60 = !state.showEma60;
        else if (key === 'range20') state.showRange20 = !state.showRange20;
        else if (key === 'benchmark') state.showBenchmark = !state.showBenchmark;
        if (mainChart) {
          mainChart.setIndicators({
            ema20: state.showEma,
            ema10: state.showEma10,
            ema60: state.showEma60,
            range20: state.showRange20,
            benchmark: state.showBenchmark,
          });
        }
        syncIndicatorButtons();
      });
    }

    var btnDraw = document.getElementById('btn-toggle-draw');
    if (btnDraw) btnDraw.addEventListener('click', function () {
      state.drawBarOpen = !state.drawBarOpen;
      if (state.drawBarOpen && state.indBarOpen) {
        state.indBarOpen = false;
        var iBar2 = document.getElementById('ind-toolbar');
        if (iBar2) iBar2.className = 'float-toolbar';
        syncIndicatorButtons();
      }
      var bar = document.getElementById('draw-toolbar');
      if (bar) bar.className = 'float-toolbar' + (state.drawBarOpen ? ' open' : '');
      btnDraw.className = 'icon-chip' + (state.drawBarOpen ? ' active' : '');
      if (!state.drawBarOpen) {
        state.drawTool = 'none';
        if (mainChart) mainChart.setDrawTool('none');
      } else if (state.session && state.session.mode === 'tutorial' && state.tutStage === 4) {
        state.drawTool = 'hline';
        if (mainChart) mainChart.setDrawTool('hline');
        syncDrawButtons();
        state.tutStage = 5;
        window.setTimeout(renderTutorialOverlay, 30);
      }
    });

    var drawBtns = document.querySelectorAll('[data-dtool]');
    for (var i = 0; i < drawBtns.length; i++) {
      drawBtns[i].addEventListener('click', function () {
        var tool = this.getAttribute('data-dtool');
        if (tool === 'none') {
          state.drawTool = 'none';
          state.drawBarOpen = false;
          var dBar2 = document.getElementById('draw-toolbar');
          if (dBar2) dBar2.className = 'float-toolbar';
          var bDr2 = document.getElementById('btn-toggle-draw');
          if (bDr2) bDr2.className = 'icon-chip';
        } else {
          state.drawTool = (state.drawTool === tool) ? 'none' : tool;
        }
        if (mainChart) mainChart.setDrawTool(state.drawTool);
        syncDrawButtons();
        if (state.drawTool === 'hline') showToast('轻点 K 线自动磁吸画「水平位」，可拖动微调');
        else if (state.drawTool === 'stop') showToast('轻点 K 线画「止损线」，盘中触及将高亮提醒');
        else if (state.drawTool === 'trend') showToast('依次点选两个 K 线锚点拉出「趋势线」');
      });
    }

    var btnUndo = document.getElementById('btn-draw-undo');
    var btnClr = document.getElementById('btn-draw-clear');
    if (btnUndo) btnUndo.addEventListener('click', function () { if (mainChart) mainChart.undoUserLine(); });
    if (btnClr) btnClr.addEventListener('click', function () { if (mainChart) mainChart.clearUserLines(); });

    var aiStrip = document.getElementById('arena-ai-strip');
    if (aiStrip) aiStrip.addEventListener('click', openDuelLogModal);

    /* Desktop Left Quiz Click */
    var deskQuizBtns = document.querySelectorAll('#desk-quiz-list [data-quiz]');
    for (var q = 0; q < deskQuizBtns.length; q++) {
      deskQuizBtns[q].addEventListener('click', function () {
        submitQuizChoice(this.getAttribute('data-quiz'));
      });
    }

    syncIndicatorButtons();
    syncDrawButtons();
    renderArenaDynamic(true);
    window.setTimeout(function () { if (mainChart) mainChart.resize(); }, 30);
  }

  function syncIndicatorButtons() {
    var map = {
      ema20: state.showEma,
      ema10: state.showEma10,
      ema60: state.showEma60,
      range20: state.showRange20,
      benchmark: state.showBenchmark,
    };
    var cnt = 0;
    var btns = document.querySelectorAll('[data-ind]');
    for (var i = 0; i < btns.length; i++) {
      var k = btns[i].getAttribute('data-ind');
      if (map[k]) {
        btns[i].classList.add('active');
        cnt++;
      } else {
        btns[i].classList.remove('active');
      }
    }
    var bInd = document.getElementById('btn-toggle-ind');
    if (bInd) bInd.className = 'icon-chip' + (state.indBarOpen || cnt > 0 ? ' active' : '');
    var cEl = document.getElementById('ind-cnt');
    if (cEl) cEl.textContent = cnt ? '·' + cnt : '';
  }

  function syncDrawButtons() {
    var btns = document.querySelectorAll('[data-dtool]');
    for (var i = 0; i < btns.length; i++) {
      var t = btns[i].getAttribute('data-dtool');
      if (t !== 'none' && t === state.drawTool) btns[i].classList.add('active');
      else btns[i].classList.remove('active');
    }
  }

  function submitQuizChoice(motifKey) {
    if (!state.session) return;
    var lv = state.session.level;
    if (lv.quizChoice) return;
    lv.quizChoice = motifKey;
    showToast('已锁定盘前判断「' + motifShort(motifKey) + '」，赛后揭晓对错');
    var btnQ = document.getElementById('btn-open-quiz');
    if (btnQ) btnQ.textContent = '已打卡 ✓';
    var marks = document.querySelectorAll('[data-qmark]');
    for (var i = 0; i < marks.length; i++) {
      marks[i].textContent = marks[i].getAttribute('data-qmark') === motifKey ? '✓' : '';
    }
  }

  function setPendingWeightFromUi(rawW) {
    var sess = state.session;
    if (!sess) return;
    var lv = sess.level;
    var horizon = getSessionHorizon(sess);
    if (lv.stagedNext || lv.dayIndex >= horizon) return;
    var rules = lv.instance.rules;
    var w = window.PA_ENGINE.round10(rawW);
    var lo = rules.allow_short ? -1.0 : getPlayerLockedMin(lv);
    w = Math.max(lo, Math.min(1.0, w));
    if (Math.abs(w - lv.pendingWeight) > 1e-6 && window.PA_XHS) {
      window.PA_XHS.vibrate('light');
    }
    lv.pendingWeight = w;
    updateCockpitControls();
  }

  function getCurrentVisibleBar() {
    if (!state.session) return null;
    var lv = state.session.level;
    var inst = lv.instance;
    var showCount = getVisibleBarCount(lv);
    return inst.blindBars[Math.min(showCount - 1, inst.blindBars.length - 1)];
  }

  function getVisibleBarCount(lv) {
    /* Single-click simultaneous reveal + advance: after deciding day k, immediately show bar k+1! */
    var base = lv.instance.t0BarIndex + 1; /* 60 bars showing up to T0 */
    return Math.min(lv.instance.blindBars.length, base + lv.dayIndex);
  }

  function updateOhlcBar(bar) {
    var el = document.getElementById('arena-ohlc');
    if (!el || !bar) return;
    var fp = window.PA_CHART.fmtPrice;
    var chg = bar.o > 0 ? (bar.c - bar.o) / bar.o : 0;
    var chgCls = chg >= 0 ? 'text-up' : 'text-down';
    el.innerHTML =
      '<strong class="ohlc-close">' + fp(bar.c) + '</strong>' +
      '<span class="ohlc-chg ' + chgCls + '">' + fmtSignedPct(chg, 1) + '</span>' +
      '<span class="ohlc-extra">' + esc(bar.label) + ' · 开 ' + fp(bar.o) + ' 高 ' + fp(bar.h) + ' 低 ' + fp(bar.l) + '</span>';
  }

  function formatBmRegimeMeta(reg) {
    if (reg === 'bull') return { cls: 'bull', txt: '↗顺风', full: '多头顺风' };
    if (reg === 'bear') return { cls: 'bear', txt: '↘逆风', full: '空头逆风' };
    return { cls: 'chop', txt: '━震荡', full: '震荡分化' };
  }

  function fmtBmPoint(val, mkt) {
    if (!isFinite(val)) return '—';
    return mkt === 'CN' ? String(Math.round(val)) : val.toFixed(1);
  }

  function updateBenchmarkPill(hoverBar) {
    var el = document.getElementById('btn-toggle-bm');
    if (!el || !state.session) return;
    var lv = state.session.level;
    var inst = lv.instance;
    var visCount = getVisibleBarCount(lv);
    var curIdx = Math.min(visCount - 1, inst.blindBars.length - 1);
    var curBar = hoverBar || inst.blindBars[curIdx];
    if (!curBar || !isFinite(curBar.bmC)) {
      el.style.display = 'none';
      return;
    }
    el.style.display = 'inline-flex';
    el.className = 'bm-overlay-pill' + (state.showBenchmark ? ' active' : '');
    var rm = formatBmRegimeMeta(curBar.bmReg);
    var idxName = inst.mkt === 'CN' ? '沪深300' : 'SPY';
    var ptStr = fmtBmPoint(curBar.bmC, inst.mkt);
    var chg = isFinite(curBar.bmChg) ? curBar.bmChg : 0;
    var chgCls = chg >= 0 ? 'pos' : 'neg';
    el.innerHTML =
      '<span class="bm-dot ' + rm.cls + '"></span>' +
      '<span>' + idxName + '</span>' +
      '<strong class="tnum" style="margin-left:4px;color:#0F172A">' + ptStr + '</strong>' +
      '<span class="bm-rel tnum ' + chgCls + '">' + fmtSignedPct(chg, 1) + '</span>' +
      '<span style="margin-left:4px;color:#64748B">' + (state.showBenchmark ? '✓' : '·叠线') + '</span>';
  }

  function renderArenaDynamic(resetView) {
    var sess = state.session;
    if (!sess) return;
    var lv = sess.level;
    var inst = lv.instance;
    var mkt = inst.mkt;
    var horizon = getSessionHorizon(sess);
    var pRet = (lv.playerEquity - CAPITAL) / CAPITAL;
    var aRet = (lv.aiEquity - CAPITAL) / CAPITAL;
    var diffRet = pRet - aRet;

    /* 1. Top Score Strip (Crisp, High-Legibility Numbers) */
    var elPeq = document.getElementById('st-peq');
    var elAeq = document.getElementById('st-aeq');
    var elDiff = document.getElementById('st-diff');
    var elPw = document.getElementById('st-pw');
    var elAw = document.getElementById('st-aw');
    var elDay = document.getElementById('st-day-lbl');
    if (elPeq) {
      elPeq.textContent = fmtSignedPct(pRet, 1);
      elPeq.className = 'score-val tnum ' + (pRet > 0 ? 'text-up' : pRet < 0 ? 'text-down' : '');
    }
    if (elAeq) {
      elAeq.textContent = fmtSignedPct(aRet, 1);
      elAeq.className = 'score-val tnum ' + (aRet > 0 ? 'text-up' : aRet < 0 ? 'text-down' : '');
    }
    if (elDiff) {
      elDiff.textContent = (diffRet >= 0 ? '胜AI ' : '负AI ') + fmtSignedPct(diffRet, 1);
      elDiff.className = 'score-diff tnum ' + (diffRet >= 0 ? 'text-brand' : 'text-amber');
    }
    if (elPw) elPw.textContent = fmtWeight(lv.playerWeight, mkt);
    if (elAw) elAw.textContent = fmtWeight(lv.aiWeight, mkt);
    if (elDay) {
      var dCur = Math.min(lv.dayIndex, horizon);
      elDay.textContent = (dCur === 0 ? 'T0' : 'T+' + dCur) + ' / ' + horizon;
    }

    var tutTxt = document.getElementById('tut-hint-txt');
    if (tutTxt && sess.mode === 'tutorial') {
      tutTxt.textContent = getTutorialHint(lv);
    }

    /* Day Pips */
    var pips = document.getElementById('arena-day-pips');
    if (pips) {
      var ph = [];
      for (var i = 0; i < horizon; i++) {
        var cls = i < lv.dayIndex ? 'done' : (i === lv.dayIndex ? 'cur' : '');
        ph.push('<span class="day-pip ' + cls + '"></span>');
      }
      pips.innerHTML = ph.join('');
    }

    /* 2. Main Candlestick Chart (STRICTLY zero spoiler overlays during play!) */
    var visCount = getVisibleBarCount(lv);
    var visBars = inst.blindBars.slice(0, visCount);
    var liveMarkers = [
      { barIndex: inst.t0BarIndex, pos: 'belowBar', shape: 'circle', color: '#D97706', title: 'T0起点' },
    ].concat(lv.tradeMarkers.filter(function (m) { return m.barIndex < visCount; }));

    if (mainChart) {
      mainChart.setData({
        bars: visBars,
        t0Index: inst.t0BarIndex,
        markers: liveMarkers,
        overlayLines: [],
        showEma: state.showEma,
        showEma10: state.showEma10,
        showEma60: state.showEma60,
        showRange20: state.showRange20,
        showBenchmark: state.showBenchmark,
        bmLabel: inst.mkt === 'CN' ? '沪深300' : 'SPY',
        resetView: Boolean(resetView),
      });
    }
    updateOhlcBar(visBars[visBars.length - 1]);
    updateBenchmarkPill();

    /* Mobile 1-Line AI Live Reveal Strip */
    var aiStripTxt = document.getElementById('ai-strip-txt');
    if (aiStripTxt) {
      if (!lv.revealedDay) {
        aiStripTxt.innerHTML = 'AI 已就绪 · 选好仓位点下方确认，同拍亮牌';
      } else {
        var rv = lv.revealedDay;
        var coachBit = (state.coachHint && sess.mode === 'practice' && rv.aiReason) ? ' · ' + esc(rv.aiReason.slice(0, 18)) : '';
        aiStripTxt.innerHTML =
          '上拍 <strong class="tnum">' + esc(rv.day) + '</strong>：你 <strong class="tnum text-brand">' + esc(rv.pTxt) + '</strong> · AI <strong class="tnum text-amber">' + esc(rv.aTxt) + '</strong>' + coachBit;
      }
    }

    /* 3. T0~T+14 Position Compare Strip */
    renderPosStrip('arena-pos-strip', lv.playerWeights, lv.aiWeights, mkt === 'GL', null, null);

    /* 4. Desktop Equity Chart & Duel Log */
    var eqCanvas = document.getElementById('desk-equity-canvas');
    if (eqCanvas && eqCanvas.offsetParent !== null) {
      window.PA_CHART.renderEquityMini(eqCanvas, lv.playerCurve, lv.aiCurve);
    }
    var deskLog = document.getElementById('desk-duel-log');
    if (deskLog) {
      deskLog.innerHTML = lv.log.length === 0
        ? '<div style="text-align:center;padding:28px 8px;font-size:11px;color:#94A3B8">确认 T0 仓位后，这里实时滚动双方调仓记录</div>'
        : lv.log.map(function (it) {
            return (
              '<div style="padding:7px 8px;border:1px solid #E5EAF1;border-radius:9px;margin-bottom:6px;background:#FFF">' +
                '<div style="display:flex;justify-content:space-between;font-size:11px;font-weight:700">' +
                  '<span class="tnum">' + it.day + '</span>' +
                  '<span class="tnum"><span class="text-brand">你 ' + it.pTxt + '</span> · <span class="text-amber">AI ' + it.aTxt + '</span></span>' +
                '</div>' +
                '<div class="tnum" style="font-size:10px;color:#64748B;margin-top:2px">累计收益：你 ' + fmtSignedPct(it.pRet, 1) + ' vs AI ' + fmtSignedPct(it.aRet, 1) + '</div>' +
              '</div>'
            );
          }).join('');
    }

    /* 5. Deep Slate-Navy AI Duel Reveal Card (ZERO score/reason spoilers by default!) */
    renderAiDuelCard(lv);

    /* 6. 10%-Step Cockpit & Action Buttons */
    updateCockpitControls();

    /* 7. Spotlight Game Tutorial Overlay (when in tutorial mode) */
    window.setTimeout(renderTutorialOverlay, 35);
  }

  function renderAiDuelCard(lv) {
    var card = document.getElementById('arena-ai-card');
    if (!card) return;
    var inst = lv.instance;
    var curBar = getCurrentVisibleBar();
    var dayLbl = curBar ? curBar.label : 'T0';
    var rev = lv.revealedDay;

    if (!rev) {
      card.className = 'ai-card desk-only-block';
      card.innerHTML =
        '<div class="ai-card-top">' +
          '<div class="ai-kicker"><span class="ai-pulse-dot"></span>AI 对手</div>' +
          '<span class="badge" style="background:rgba(255,255,255,0.12);color:#E2E8F0">盘中盲测</span>' +
        '</div>' +
        '<div class="ai-headline">' + esc(dayLbl) + ' 已落子 · 等你确认亮牌</div>' +
        '<div class="ai-subtext">选好下方仓位点「确认」同拍亮牌；点图上方「画线」可先标出关键位，赛后自动批改。</div>';
      return;
    }

    card.className = 'ai-card revealed desk-only-block';
    var pRet = (lv.playerEquity - CAPITAL) / CAPITAL;
    var aRet = (lv.aiEquity - CAPITAL) / CAPITAL;
    var leadTxt = pRet >= aRet
      ? '你暂时领先 ' + fmtSignedPct(pRet - aRet, 1)
      : 'AI 暂时领先 ' + fmtSignedPct(aRet - pRet, 1);

    var coachHtml = '';
    if (state.coachHint && state.session && state.session.mode === 'practice') {
      coachHtml =
        '<div class="coach-hint-box">' +
          '<strong>陪跑提示（' + rev.day + ' · AI看多温度 ' + rev.aiScore + '/100）：</strong>' + esc(rev.aiReason) +
        '</div>';
    }

    card.innerHTML =
      '<div class="ai-card-top">' +
        '<div class="ai-kicker"><span class="ai-pulse-dot"></span>上一拍 ' + esc(rev.day) + ' 亮牌 · 已推进至 ' + esc(rev.nextDay || '下一棒') + '</div>' +
        '<span class="badge tnum" style="background:' + (pRet >= aRet ? 'rgba(37,70,232,0.4)' : 'rgba(217,119,6,0.38)') + ';color:#FFFFFF">' + leadTxt + '</span>' +
      '</div>' +
      '<div class="ai-duel-grid">' +
        '<div class="ai-duel-box">' +
          '<div class="ai-duel-lbl">你刚执行 · 累计 ' + fmtSignedPct(pRet, 1) + '</div>' +
          '<div class="ai-duel-val tnum">' + esc(rev.pTxt) + '</div>' +
        '</div>' +
        '<div class="ai-duel-box ai-hl">' +
          '<div class="ai-duel-lbl">AI 刚执行 · 累计 ' + fmtSignedPct(aRet, 1) + '</div>' +
          '<div class="ai-duel-val tnum" style="color:#FDE68A">' + esc(rev.aTxt) + '</div>' +
        '</div>' +
      '</div>' +
      coachHtml;
  }

  function updateCockpitControls() {
    var sess = state.session;
    if (!sess) return;
    var lv = sess.level;
    var inst = lv.instance;
    var isGL = inst.mkt === 'GL';
    var horizon = getSessionHorizon(sess);
    var lockedMin = getPlayerLockedMin(lv);
    var curPct = Math.round(lv.pendingWeight * 100);
    var heldPct = Math.round(lv.playerWeight * 100);
    var controlsDisabled = lv.stagedNext || lv.dayIndex >= horizon;

    var pctEl = document.getElementById('cp-target-pct');
    if (pctEl) {
      pctEl.textContent = fmtWeight(lv.pendingWeight, inst.mkt);
      pctEl.className = 'target-pct tnum' + (curPct < 0 ? ' short' : '');
    }
    var lockEl = document.getElementById('cp-lock-hint');
    if (lockEl) {
      if (isGL) {
        lockEl.textContent = curPct < 0 ? '做空（跌则赚）' : (curPct > 0 ? '做多（涨则赚）' : '空仓观望');
      } else {
        var lockPct = Math.round(lockedMin * 100);
        var sellPct = Math.round(lv.playerSellable * 100);
        lockEl.textContent = lockPct > 0 ? ('T+1 锁 ' + lockPct + '% · 可卖 ' + sellPct + '%') : ('可卖 ' + sellPct + '%');
      }
    }

    /* Render 5 large, thumb-friendly quick-pick anchors (retained 10% slider below handles any 10% precision!) */
    var rail = document.getElementById('cp-rail-area');
    if (rail) {
      var lockP = Math.round(lockedMin * 100);
      var presets = isGL
        ? [
            { v: -100, lbl: '满空' },
            { v: -50, lbl: '-50%' },
            { v: 0, lbl: '空仓' },
            { v: 50, lbl: '+50%' },
            { v: 100, lbl: '满多' },
          ]
        : [
            { v: 0, lbl: '空仓' },
            { v: 30, lbl: '30%' },
            { v: 50, lbl: '50%' },
            { v: 70, lbl: '70%' },
            { v: 100, lbl: '满仓' },
          ];
      rail.innerHTML = '<div class="quick-anchors">' + presets.map(function (p) {
        var isLocked = !isGL && p.v < lockP;
        var cls = 'anchor-chip tnum';
        if (isLocked) cls += ' locked';
        else if (p.v === curPct) cls += ' active';
        return '<button type="button" class="' + cls + '" data-pick-w="' + (p.v / 100) + '"' + (isLocked || controlsDisabled ? ' disabled' : '') + '>' + p.lbl + '</button>';
      }).join('') + '</div>';
      var pickBtns = rail.querySelectorAll('[data-pick-w]');
      for (var j = 0; j < pickBtns.length; j++) {
        pickBtns[j].addEventListener('click', function () {
          setPendingWeightFromUi(Number(this.getAttribute('data-pick-w')));
        });
      }
    }

    /* Sync native <input type="range"> & CSS fill progress */
    var slider = document.getElementById('cp-range-slider');
    if (slider) {
      slider.value = String(curPct);
      slider.disabled = controlsDisabled;
      slider.setAttribute('aria-valuetext', fmtWeight(lv.pendingWeight, inst.mkt));
      var minV = isGL ? -100 : 0;
      var prog = ((curPct - minV) / (100 - minV)) * 100;
      slider.style.setProperty('--slider-progress', prog.toFixed(1) + '%');
      slider.style.setProperty('--slider-fill', curPct < 0 ? '#059669' : '#2563EB');
    }

    var btnMain = document.getElementById('btn-confirm-step');
    var btnFast = document.getElementById('btn-fast-3');
    if (btnMain) {
      if (lv.dayIndex >= horizon) {
        btnMain.textContent = sess.mode === 'tutorial' ? '揭晓标的 · 体验复盘 →' : '揭晓真实标的 · 看复盘 →';
      } else {
        var actionTxt = '';
        if (curPct > heldPct) {
          actionTxt = heldPct <= 0 ? ('买入至 ' + fmtWeight(lv.pendingWeight, inst.mkt)) : ('加仓至 ' + fmtWeight(lv.pendingWeight, inst.mkt));
        } else if (curPct < heldPct) {
          if (curPct < 0) actionTxt = '做空至 ' + fmtWeight(lv.pendingWeight, inst.mkt);
          else if (curPct === 0) actionTxt = '清仓观望';
          else actionTxt = '减仓至 ' + fmtWeight(lv.pendingWeight, inst.mkt);
        } else {
          actionTxt = curPct === 0 ? '空仓观望' : ('持有 ' + fmtWeight(lv.pendingWeight, inst.mkt));
        }
        btnMain.textContent = actionTxt + ' · 下一棒';
      }
    }
    if (btnFast) btnFast.disabled = lv.dayIndex >= horizon;
  }

  function renderPosStrip(elId, pMap, aMap, isBidir, activeDay, onSelect) {
    var box = document.getElementById(elId);
    if (!box) return;
    var items = [];
    for (var d = 0; d < HORIZON; d++) {
      var has = typeof pMap[d] === 'number';
      var pw = has ? Math.round(pMap[d] * 100) : 0;
      var aw = has ? Math.round((aMap[d] || 0) * 100) : 0;
      var lbl = d === 0 ? 'T0' : '+' + d;
      var cls = 'pos-day-btn' + (!has ? ' pending' : '') + (activeDay === d ? ' selected' : '');

      var pStyle, aStyle;
      if (isBidir) {
        var ph = Math.max(Math.abs(pw) * 0.5, pw !== 0 ? 10 : 0);
        var ah = Math.max(Math.abs(aw) * 0.5, aw !== 0 ? 10 : 0);
        pStyle = pw >= 0 ? 'bottom:50%;height:' + ph + '%' : 'top:50%;height:' + ph + '%';
        aStyle = aw >= 0 ? 'bottom:50%;height:' + ah + '%' : 'top:50%;height:' + ah + '%';
      } else {
        pStyle = 'bottom:0;height:' + (pw > 0 ? Math.max(pw, 14) : 0) + '%';
        aStyle = 'bottom:0;height:' + (aw > 0 ? Math.max(aw, 14) : 0) + '%';
      }
      items.push(
        '<button type="button" class="' + cls + '" data-pos-day="' + d + '"' + (!has || !onSelect ? ' disabled' : '') + ' title="' + (d === 0 ? 'T0' : 'T+' + d) + ' 你' + pw + '% vs AI ' + aw + '%">' +
          '<div class="pos-bars-box' + (isBidir ? ' bidir' : '') + '">' +
            (isBidir ? '<span class="pos-zero-line"></span>' : '') +
            '<span class="pos-col"><span class="pos-fill ' + (pw < 0 ? 'short-player' : 'player') + '" style="' + pStyle + '"></span></span>' +
            '<span class="pos-col"><span class="pos-fill ' + (aw < 0 ? 'short-ai' : 'ai') + '" style="' + aStyle + '"></span></span>' +
          '</div>' +
          '<span class="pos-day-lbl tnum">' + lbl + '</span>' +
        '</button>'
      );
    }
    box.innerHTML = items.join('');
    if (onSelect) {
      var btns = box.querySelectorAll('[data-pos-day]');
      for (var i = 0; i < btns.length; i++) {
        btns[i].addEventListener('click', function () {
          onSelect(Number(this.getAttribute('data-pos-day')));
        });
      }
    }
  }

  /* ------------------------------------------------------------- 4-FRAME DYNAMIC REVIEW MODAL */
  function openReviewDisclaimerOnce() {
    if (state.profile.seenReviewDisclaimer) return;
    var dlg = document.getElementById('dlg-disclaimer');
    if (!dlg) return;
    dlg.innerHTML =
      '<div class="dlg-compact" style="max-width:420px;padding:18px 18px 16px">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">' +
          '<span class="badge badge-amber">首次复盘提示 · 仅弹出一次</span>' +
        '</div>' +
        '<h3 id="dlg-disc-title" style="font-size:15.5px;font-weight:800;color:#0F172A;margin-bottom:8px">关于自动复盘内容的客观说明</h3>' +
        '<div style="font-size:12.5px;color:#334155;line-height:1.7">' +
          '<p style="margin-bottom:7px">1. 本工具的<strong>形态归类、参考画线、AI 拆解与复盘文案均由离线算法自动生成</strong>（基于历史公开行情与价格行为统计模型），<strong>不保证 100% 准确</strong>。</p>' +
          '<p style="margin-bottom:7px">2. 实战价格行为学允许不同视角（如周期级别、画线取点、进出场风格差异），请把复盘当作<strong>自查对照与思路启发</strong>，而非唯一标准答案。</p>' +
          '<p style="margin-bottom:0;color:#64748B;font-size:11.5px">3. 历史行情模拟与复盘分析仅用于盘感训练和学习交流，不构成任何证券投资建议。</p>' +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-lg" id="btn-accept-disclaimer" style="width:100%;margin-top:14px">我知道了，开始看复盘</button>' +
      '</div>';
    var btn = dlg.querySelector('#btn-accept-disclaimer');
    function markSeenAndClose() {
      state.profile.seenReviewDisclaimer = true;
      saveProfile();
      closeDialogEl(dlg);
    }
    if (btn) btn.addEventListener('click', markSeenAndClose);
    dlg.addEventListener('cancel', function () {
      state.profile.seenReviewDisclaimer = true;
      saveProfile();
    });
    openDialogEl(dlg);
  }

  function openReviewModal() {
    var sess = state.session;
    if (!sess) return;
    var dlg = document.getElementById('dlg-review');
    if (!dlg) return;
    renderReviewModalContent(dlg, sess);
    openDialogEl(dlg);
    mountReviewChart(sess.level);
    openReviewDisclaimerOnce();
  }

  function adjustShiftDayText(txt, origKd, actualKd, shift) {
    var s = String(txt || '');
    if (!shift) return s;
    if (origKd && actualKd && origKd !== actualKd) {
      s = s.split('T+' + origKd).join('T+' + actualKd);
    }
    return s;
  }

  function buildOneLineStory(lv) {
    var inst = lv.instance;
    var raw = inst.raw;
    var pRet = (lv.playerEquity - CAPITAL) / CAPITAL;
    var aRet = (lv.aiEquity - CAPITAL) / CAPITAL;
    var diag = lv.lastDiag || { tier: 'learn', divDay: 0, maxDiff: 0 };
    var benchRet = typeof diag.benchRet === 'number' ? diag.benchRet : (typeof inst.playedEndPct === 'number' ? inst.playedEndPct / 100 : 0);
    var bShort = diag.benchShortLabel || (inst.initWeight > 0 ? '老仓不动' : '标的');
    var vsAi = pRet - aRet;
    var hiDay = typeof diag.highlightDay === 'number' ? diag.highlightDay : (diag.divDay || 0);
    var hiLbl = hiDay === 0 ? 'T0' : 'T+' + hiDay;
    var pw = fmtWeight(lv.playerWeights[hiDay] || 0, inst.mkt);
    var aw = fmtWeight(lv.aiWeights[hiDay] || 0, inst.mkt);

    if (diag.tier === 'double_win') {
      var aiTag = diag.aiOutcome === 'win' ? '，同时领先 AI ' + fmtSignedPct(vsAi, 1) : '，并与 AI 并驾齐驱';
      return '<span class="verdict-pill double">🏆 双重完胜</span><strong>漂亮！</strong>' + esc(raw.name) + ' ' + bShort + ' ' + fmtSignedPct(benchRet, 1) + '，你盲测拿到 <strong>' + fmtSignedPct(pRet, 1) + '</strong>' + aiTag + '！最亮一手在 <strong>' + hiLbl + '</strong>（你 ' + pw + ' vs AI ' + aw + '）。';
    }
    if (diag.tier === 'solid_win') {
      return '<span class="verdict-pill mkt">🎯 实战过关</span><strong>打得不错！</strong>' + esc(raw.name) + ' ' + bShort + ' ' + fmtSignedPct(benchRet, 1) + '，你拿到 <strong>' + fmtSignedPct(pRet, 1) + '</strong>；同台 AI 为 ' + fmtSignedPct(aRet, 1) + '（仅供对照）。';
    }
    if (diag.tier === 'beat_ai') {
      return '<span class="verdict-pill ai">⚡ 击败 AI</span><strong>人机对决胜出！</strong>你 ' + fmtSignedPct(pRet, 1) + ' 领先 AI ' + fmtSignedPct(vsAi, 1) + '；本局 ' + esc(raw.name) + ' ' + bShort + ' 走 ' + fmtSignedPct(benchRet, 1) + '，双方都略偏谨慎。';
    }
    if (diag.tier === 'safe_hold') {
      return '<span class="verdict-pill safe">🛡️ 守住本金</span>' + esc(raw.name) + ' ' + bShort + ' ' + fmtSignedPct(benchRet, 1) + '，你稳在 <strong>' + fmtSignedPct(pRet, 1) + '</strong> 没踩坑（同台 AI ' + fmtSignedPct(aRet, 1) + '）。';
    }
    return '<span class="verdict-pill learn">📌 复盘校准</span>' + esc(raw.name) + '（' + esc(raw.nt.oc_cn) + '）' + bShort + ' ' + fmtSignedPct(benchRet, 1) + '，你收 ' + fmtSignedPct(pRet, 1) + '（AI ' + fmtSignedPct(aRet, 1) + '）。重点看第 2 帧明盘走势与 <strong>' + hiLbl + '</strong>。';
  }

  function renderReviewModalContent(dlg, sess) {
    var lv = sess.level;
    var inst = lv.instance;
    var raw = inst.raw;
    var pRet = (lv.playerEquity - CAPITAL) / CAPITAL;
    var aRet = (lv.aiEquity - CAPITAL) / CAPITAL;
    var diag = lv.lastDiag || { tier: 'learn' };
    var benchRet = typeof diag.benchRet === 'number' ? diag.benchRet : (typeof inst.playedEndPct === 'number' ? inst.playedEndPct / 100 : 0);
    var bShort = diag.benchShortLabel || (inst.initWeight > 0 ? '老仓不动' : '标的');
    var bannerCls = diag.tier === 'double_win'
      ? ' tier-double'
      : (diag.tier === 'solid_win' ? ' tier-mkt' : (diag.tier === 'beat_ai' ? ' tier-ai' : (diag.tier === 'safe_hold' ? ' tier-safe' : '')));
    var step = lv.reviewStep;
    var isTut = sess.mode === 'tutorial';
    var hasNext = sess.mode === 'challenge' && sess.index < sess.total - 1;
    var nextTxt = isTut
      ? '完成教学 · 开始正式 4 关 →'
      : (hasNext
        ? '进入第 ' + (sess.index + 2) + '/' + sess.total + ' 关 →'
        : (sess.mode === 'challenge' ? '查看 4 关总战报' : '再盲抽一关 →'));

    var stepTabs = [
      { id: 1, t: '① 开局与画线' },
      { id: 2, t: '② 明盘走势课' },
      { id: 3, t: '③ 盲盘复盘室' },
      { id: 4, t: '④ 带走铁律' },
    ];

    var beatBoth = (pRet >= aRet && pRet >= benchRet);
    var shareCommentLbl = beatBoth ? '晒战绩到评论区' : '晒到评论区';

    dlg.innerHTML =
      '<div class="dlg-sheet">' +
        '<div class="rev-head">' +
          '<div class="rev-title" id="dlg-review-title">' +
            '<span>' + esc(raw.name) + '</span>' +
            '<span class="tnum" style="font-size:12.5px;color:#64748B;font-weight:600">' + esc(raw.code) + '</span>' +
            '<span class="badge badge-brand">' + esc(motifShort(raw.motif)) + '</span>' +
          '</div>' +
          '<div class="rev-score-row">' +
            '<div class="tnum rev-score-nums">' +
              '你 <strong class="' + (pRet >= 0 ? 'text-up' : 'text-down') + '">' + fmtSignedPct(pRet, 1) + '</strong>' +
              ' · ' + esc(bShort) + ' <strong>' + fmtSignedPct(benchRet, 1) + '</strong>' +
              ' · AI <strong class="text-amber">' + fmtSignedPct(aRet, 1) + '</strong>' +
            '</div>' +
            '<div style="display:flex;align-items:center">' +
              '<button type="button" class="btn btn-primary btn-sm" id="btn-rev-comment" style="height:28px;padding:0 10px">' + shareCommentLbl + '</button>' +
              '<button type="button" class="btn btn-secondary btn-sm" id="btn-rev-poster" style="height:28px;padding:0 9px;margin-left:5px">战报图</button>' +
            '</div>' +
          '</div>' +
        '</div>' +

        '<div class="rev-story-banner' + bannerCls + '">' + buildOneLineStory(lv) + '</div>' +

        '<div class="rev-steps">' +
          stepTabs.map(function (st) {
            return '<button type="button" class="rev-step-btn' + (step === st.id ? ' active' : '') + '" data-rev-step="' + st.id + '">' + st.t + '</button>';
          }).join('') +
        '</div>' +

        '<div class="rev-body">' +
          '<div class="card rev-chart-box">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 11px;border-bottom:1px solid #E5EAF1;font-size:12px;font-weight:700">' +
              '<span id="rev-chart-caption">' +
                (step === 1 ? '开局结构与画线批改' : step === 2 ? '走势拆解与关键转折' : '点击 K 线或日期格回看当日对决') +
              '</span>' +
              '<span style="display:inline-flex;align-items:center;flex-shrink:0">' +
                (inst.bmContext ? '<button type="button" class="icon-chip' + (state.showBenchmark ? ' active' : '') + '" id="btn-rev-toggle-bm" style="height:24px">' + esc(inst.bmContext.shortName) + '</button>' : '') +
              '</span>' +
            '</div>' +
            '<div class="rev-canvas-wrap"><canvas id="rev-kline-canvas"></canvas></div>' +
            (step >= 3
              ? '<div class="pos-strip-wrap"><div class="pos-strip-grid" id="rev-pos-strip"></div></div>'
              : '') +
          '</div>' +

          '<div class="card rev-coach-box" id="rev-coach-panel">' + renderReviewCoachPanel(lv) + '</div>' +
        '</div>' +

        '<div class="rev-foot">' +
          '<div style="display:flex;align-items:center">' +
            '<button type="button" class="btn btn-secondary btn-sm" id="btn-rev-prev"' + (step <= 1 ? ' disabled' : '') + '>上一帧</button>' +
            (step < 4
              ? '<button type="button" class="btn btn-primary btn-sm" id="btn-rev-next-step" style="margin-left:5px">下一帧(' + step + '/4)</button>'
              : '<button type="button" class="btn btn-primary btn-sm" id="btn-rev-proceed" style="margin-left:5px">' + nextTxt + '</button>') +
          '</div>' +
          '<div style="display:flex;align-items:center">' +
            '<button type="button" class="btn btn-secondary btn-sm" id="btn-rev-prompt">问AI深拆</button>' +
            (step < 4 ? '<button type="button" class="btn btn-dark btn-sm" id="btn-rev-proceed-fast" style="margin-left:5px">' + (isTut ? '去实战→' : (hasNext ? '下一关→' : '去结算→')) + '</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';

    /* Bind Review Step & Actions */
    var sBtns = dlg.querySelectorAll('[data-rev-step]');
    for (var i = 0; i < sBtns.length; i++) {
      sBtns[i].addEventListener('click', function () {
        lv.reviewStep = Number(this.getAttribute('data-rev-step'));
        renderReviewModalContent(dlg, sess);
        mountReviewChart(lv);
      });
    }
    var bPrev = dlg.querySelector('#btn-rev-prev');
    var bNextS = dlg.querySelector('#btn-rev-next-step');
    if (bPrev) bPrev.addEventListener('click', function () {
      lv.reviewStep = Math.max(1, lv.reviewStep - 1);
      renderReviewModalContent(dlg, sess);
      mountReviewChart(lv);
    });
    if (bNextS) bNextS.addEventListener('click', function () {
      lv.reviewStep = Math.min(4, lv.reviewStep + 1);
      renderReviewModalContent(dlg, sess);
      mountReviewChart(lv);
    });

    function onProceed() {
      closeDialogEl(dlg);
      if (isTut) {
        state.profile.seenGuide = true;
        saveProfile();
        startChallenge(state.marketFilter);
        showToast('教学完成！正式开启 4 关盲测挑战');
      } else if (hasNext) {
        sess.index += 1;
        sess.level = initLevelState(sess.deck[sess.index], sess.dynamic);
        state.drawTool = 'none';
        renderApp();
      } else if (sess.mode === 'challenge') {
        openGauntletSummaryModal(sess);
      } else {
        startRandomBlindPractice(state.practiceMarket, state.practiceMotif);
      }
    }
    var bProc = dlg.querySelector('#btn-rev-proceed');
    var bProcF = dlg.querySelector('#btn-rev-proceed-fast');
    if (bProc) bProc.addEventListener('click', onProceed);
    if (bProcF) bProcF.addEventListener('click', onProceed);

    var bPrompt = dlg.querySelector('#btn-rev-prompt');
    if (bPrompt) bPrompt.addEventListener('click', function () { openPromptModal(lv.lastPrompt); });

    function buildReviewPosterPayload() {
      var lastRes = sess.levelResults[sess.levelResults.length - 1];
      return {
        rank: computeRank(pRet, aRet, benchRet, diag),
        subtitle: raw.name + ' · ' + inst.rules.cn,
        playerRet: pRet,
        aiRet: aRet,
        benchRet: benchRet,
        benchLabel: diag.benchLabel || '标的15日涨跌',
        tier: diag.tier,
        playerEquity: lv.playerEquity,
        aiEquity: lv.aiEquity,
        levelsCount: 1,
        details: lastRes ? [lastRes] : [],
        takeaway: raw.nt.takeaway,
      };
    }

    var bComment = dlg.querySelector('#btn-rev-comment');
    if (bComment) bComment.addEventListener('click', function () {
      shareBattleToComment(buildReviewPosterPayload(), raw.id);
    });

    var bPoster = dlg.querySelector('#btn-rev-poster');
    if (bPoster) bPoster.addEventListener('click', function () {
      openPosterModal(buildReviewPosterPayload());
    });

    var bAcad = dlg.querySelector('#btn-rev-academy');
    if (bAcad) bAcad.addEventListener('click', function () {
      var tk = bAcad.getAttribute('data-theory') || 'cycle';
      closeDialogEl(dlg);
      state.academyLesson = tk;
      state.view = 'academy';
      renderApp();
    });

    var bRevBm = dlg.querySelector('#btn-rev-toggle-bm');
    if (bRevBm) bRevBm.addEventListener('click', function () {
      state.showBenchmark = !state.showBenchmark;
      renderReviewModalContent(dlg, sess);
      mountReviewChart(lv);
    });

    bindTermLinks(dlg);
  }

  function renderReviewCoachPanel(lv) {
    var inst = lv.instance;
    var raw = inst.raw;
    var step = lv.reviewStep;
    var nt = raw.nt;
    var diag = lv.lastDiag || { items: [], skillScores: {} };

    /* Convert player lines back to unscaled real prices for honest comparison */
    var realUserLines = (lv.userLines || []).map(function (u) {
      if (u.kind === 'trend') {
        return {
          id: u.id, kind: 'trend',
          p1: { idx: u.p1.idx, price: u.p1.price / inst.maskScale },
          p2: { idx: u.p2.idx, price: u.p2.price / inst.maskScale },
        };
      }
      return { id: u.id, kind: u.kind, idx: u.idx, price: u.price / inst.maskScale };
    });

    /* Cleaned up repetitive tiny footnotes; keep review cards focused and legible */
    var autoFootnote = '';

    if (step === 1) {
      var drawGrades = window.PA_CHART.gradeUserDrawings(realUserLines, inst.stdLines, inst.stop0Real, inst.atr0Real);
      var drawHtml = drawGrades
        ? drawGrades.map(function (g) {
            return '<div class="diag-card ' + g.tone + '"><strong>画线对照：' + esc(g.title) + '</strong><div style="margin-top:3px;color:#475569">' + esc(g.detail) + '</div></div>';
          }).join('')
        : '<div class="diag-card info"><strong>画线练习建议：</strong>下一局可点主图右上角「画线」先画出支撑阻力或防守红线，赛后系统会自动对照批改！</div>';

      var quizHtml = lv.quizChoice
        ? (lv.quizChoice === raw.motif
            ? '<span class="text-down" style="font-weight:700">✅ 眼力精准（识别为 ' + esc(motifCn(lv.quizChoice)) + '）</span>'
            : '<span class="text-up" style="font-weight:700">❌ 盘前误判为「' + esc(motifCn(lv.quizChoice)) + '」（真实：' + esc(motifCn(raw.motif)) + '）</span>')
        : '<span style="color:#64748B">本局未做盘前打卡（开局可轻点顶部「盘前打卡」测试眼力）</span>';

      var shiftNote = inst.shift < 0
        ? '<div style="font-size:11px;color:#2546E8;margin-top:5px">本局从信号前 ' + Math.abs(inst.shift) + ' 个交易日切入，关键信号棒落在 <strong>T+' + Math.abs(inst.shift) + '</strong>。</div>'
        : '';

      return (
        '<span class="badge badge-brand">第 1 层 · 周期定性与画线批改</span>' +
        '<h3 style="font-size:15.5px;font-weight:800;margin:8px 0 6px">' + esc(nt.f1_title) + '</h3>' +
        '<p style="font-size:13.5px;color:#1E293B;line-height:1.65">' + renderRichTerms(nt.f1_body) + '</p>' +
        shiftNote +
        drawHtml
      );
    }

    if (step === 2) {
      var pivDay = typeof inst.pivDay === 'number' ? inst.pivDay : Math.max(1, Math.min(HORIZON - 1, (nt.key_day || 2) - inst.shift));
      var pivBar = inst.realBars[inst.t0BarIndex + pivDay] || inst.realBars[inst.t0BarIndex];
      var pivPrev = inst.realBars[inst.t0BarIndex + pivDay - 1] || pivBar;
      var pivChg = (pivBar.c - pivPrev.c) / Math.max(pivPrev.c, 1e-6);
      var pivAi = inst.aiDaily[pivDay];
      var stopRuleTxt = raw.dir === -1 ? '向上突破即空头认错，压在下方即空头有效' : '跌破即认错，守住即有效';
      var f2TitleAdj = adjustShiftDayText(nt.f2_title, nt.key_day, pivDay, inst.shift);
      var f2BodyAdj = adjustShiftDayText(nt.f2_body, nt.key_day, pivDay, inst.shift);
      if (inst.shift !== 0 && typeof inst.playedEndPct === 'number') {
        var origEndS = (nt.end_pct > 0 ? '+' : '') + nt.end_pct.toFixed(1) + '%';
        var newEndS = (inst.playedEndPct > 0 ? '+' : '') + inst.playedEndPct.toFixed(1) + '%';
        f2BodyAdj = f2BodyAdj.replace(origEndS, newEndS);
      }
      var bmStepNote = '';
      if (inst.bmContext) {
        var bmc = inst.bmContext;
        var t0Pt = fmtBmPoint(bmc.t0Val, inst.mkt);
        var endPt = fmtBmPoint(bmc.endVal, inst.mkt);
        var relTxt = bmc.relAlpha15 >= 0.02
          ? '本标的明显强于大盘（超额 ' + fmtSignedPct(bmc.relAlpha15, 1) + '）'
          : (bmc.relAlpha15 <= -0.02
              ? '本标的弱于大盘（跑输 ' + fmtSignedPct(bmc.relAlpha15, 1) + '）'
              : '与大盘节奏基本同步（相对 ' + fmtSignedPct(bmc.relAlpha15, 1) + '）');
        bmStepNote = '<div style="margin-top:4px;font-size:11px;color:#475569">同期' + esc(bmc.name) + ' 15日走 <strong class="tnum">' + fmtSignedPct(bmc.bmRet15, 1) + '</strong>（<span class="tnum">' + t0Pt + ' → ' + endPt + '</span>），' + relTxt + '。</div>';
      }
      return (
        '<span class="badge badge-brand">3 步看懂本局走势</span>' +
        '<h3 style="font-size:15px;font-weight:800;margin:8px 0 4px">' + esc(f2TitleAdj) + '</h3>' +
        '<div class="story-step-card">' +
          '<span class="story-step-num">第 1 步 · 开局阵势</span>' +
          '<div>' + esc(nt.f1_title) + '。客观生死防守红线定在 <strong class="tnum">' + inst.stop0Real + '</strong>（' + stopRuleTxt + '）。</div>' +
          bmStepNote +
        '</div>' +
        '<div class="story-step-card">' +
          '<span class="story-step-num">第 2 步 · 转折那天发生了什么</span>' +
          '<div>在 <strong class="tnum">T+' + pivDay + '</strong>，股价收在 <strong class="tnum">' + pivBar.c + '</strong>（当日 <strong class="tnum ' + (pivChg >= 0 ? 'text-up' : 'text-down') + '">' + fmtSignedPct(pivChg, 1) + '</strong>），走出「' + esc(pivAi ? pivAi.candle : '关键转折棒') + '」。</div>' +
        '</div>' +
        '<div class="story-step-card">' +
          '<span class="story-step-num">第 3 步 · 为什么定了胜负</span>' +
          '<div>' + renderRichTerms(f2BodyAdj) + '</div>' +
        '</div>' +
        '<div class="diag-card good" style="margin-top:8px"><strong>✅ 确认条件：</strong>' + renderRichTerms(nt.confirm) + '</div>' +
        '<div class="diag-card bad"><strong>⛔ 证伪红线（' + inst.stop0Real + '）：</strong>' + renderRichTerms(nt.invalidate) + '</div>' +
        autoFootnote
      );
    }

    if (step === 3) {
      var dIdx = Math.max(0, Math.min(HORIZON - 1, lv.inspectDay || 0));
      var ai = inst.aiDaily[dIdx];
      var bar = inst.realBars[inst.t0BarIndex + dIdx];
      var prevB = inst.realBars[inst.t0BarIndex + dIdx - 1] || bar;
      var dayChg = (bar.c - prevB.c) / Math.max(prevB.c, 1e-6);
      var pw = lv.playerWeights[dIdx] || 0;
      var aw = lv.aiWeights[dIdx] || 0;
      var pivD = Math.max(1, Math.min(HORIZON - 1, (nt.key_day || 2) - inst.shift));
      var hiD = typeof diag.highlightDay === 'number' ? diag.highlightDay : (diag.divDay || 0);
      var ds = (diag.dayStats && diag.dayStats[dIdx]) ? diag.dayStats[dIdx] : { nextRet: 0, pDayPnl: 0, aDayPnl: 0, edgeVsAi: 0, nextDay: '次日' };
      var rc = diag.refereeCard || { tone: 'info', title: '本局明盘总评', playerLine: '', aiLine: '' };

      var dayVerdictCls = ds.edgeVsAi > 0.002 ? 'player-win' : (ds.edgeVsAi < -0.002 ? 'ai-win' : 'even');
      var dayVerdictTxt = ds.edgeVsAi > 0.002
        ? '🏆 这一拍你赢了 AI ' + fmtSignedPct(ds.edgeVsAi, 2) + '（次日 ' + ds.nextDay + ' 标的走 ' + fmtSignedPct(ds.nextRet, 1) + '，你的判断更准）'
        : (ds.edgeVsAi < -0.002
            ? '⚖️ 这一拍 AI 多拿 ' + fmtSignedPct(-ds.edgeVsAi, 2) + '（次日 ' + ds.nextDay + ' 标的走 ' + fmtSignedPct(ds.nextRet, 1) + '）'
            : '⚖️ 这一拍人机收益基本持平（次日 ' + ds.nextDay + ' 标的走 ' + fmtSignedPct(ds.nextRet, 1) + '）');

      var factorsHtml = ai.top3.map(function (f) {
        return (
          '<div class="factor-row ' + (f.push ? 'pos' : 'neg') + '">' +
            '<div style="padding-right:8px"><strong>' + esc(f.name) + '</strong>：' + esc(f.desc) + '</div>' +
            '<span class="tnum" style="font-weight:800;white-space:nowrap;color:' + (f.push ? '#B91C1C' : '#047857') + '">' + (f.pts > 0 ? '+' + f.pts : f.pts) + '分</span>' +
          '</div>'
        );
      }).join('');

      var hiBtnLbl = (diag.tier === 'double_win' || diag.tier === 'beat_ai' || diag.tier === 'solid_win')
        ? '🏆 你的高光棒(' + (hiD === 0 ? 'T0' : 'T+' + hiD) + ')'
        : '🎯 关键失分棒(' + (hiD === 0 ? 'T0' : 'T+' + hiD) + ')';

      return (
        '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between">' +
          '<span class="badge badge-brand">盲盘复盘室 · 明盘裁判双评</span>' +
          '<div style="display:flex">' +
            '<button type="button" class="icon-chip" data-jump-day="' + hiD + '">' + hiBtnLbl + '</button>' +
            '<button type="button" class="icon-chip" data-jump-day="' + pivD + '">⚡ 转折棒(T+' + pivD + ')</button>' +
          '</div>' +
        '</div>' +
        '<div class="referee-card ' + rc.tone + '">' +
          '<strong style="font-size:12.5px">' + esc(rc.title) + '</strong>' +
          '<div style="margin-top:4px;color:#1E293B"><strong>评你的盲盘：</strong>' + esc(rc.playerLine) + '</div>' +
          '<div class="referee-sub"><strong>评 AI 盲盘：</strong>' + esc(rc.aiLine) + '</div>' +
        '</div>' +
        '<div style="margin-top:9px;padding:11px;border-radius:12px;border:1px solid #E5EAF1;background:#FFFFFF">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #E5EAF1;padding-bottom:7px">' +
            '<div><strong class="tnum" style="font-size:13px">' + ai.day + ' · 收 ' + bar.c + ' (<span class="' + (dayChg >= 0 ? 'text-up' : 'text-down') + '">' + fmtSignedPct(dayChg, 1) + '</span>)</strong><div style="font-size:11px;color:#64748B;margin-top:2px">' + esc(ai.candle) + '</div></div>' +
            '<span class="badge badge-neutral tnum">点击格子切日</span>' +
          '</div>' +
          '<div class="pk-compare-row">' +
            '<div class="pk-box' + (ds.edgeVsAi > 0.002 ? ' win-side' : '') + '"><div style="font-size:10px;color:#64748B">你的盲盘仓位</div><div class="tnum text-brand" style="font-size:15px;font-weight:800;margin-top:2px">' + fmtWeight(pw, inst.mkt) + '</div><div class="tnum" style="font-size:10px;color:#475569;margin-top:2px">次日 ' + fmtSignedPct(ds.pDayPnl, 1) + '</div></div>' +
            '<div class="pk-box mkt-side"><div style="font-size:10px;color:#475569">次日行情(' + ds.nextDay + ')</div><div class="tnum ' + (ds.nextRet >= 0 ? 'text-up' : 'text-down') + '" style="font-size:15px;font-weight:800;margin-top:2px">' + fmtSignedPct(ds.nextRet, 1) + '</div><div class="tnum" style="font-size:10px;color:#64748B;margin-top:2px">客观裁判</div></div>' +
            '<div class="pk-box ai-side"><div style="font-size:10px;color:#92400E">AI 盲盘仓位</div><div class="tnum text-amber" style="font-size:15px;font-weight:800;margin-top:2px">' + fmtWeight(aw, inst.mkt) + '</div><div class="tnum" style="font-size:10px;color:#92400E;margin-top:2px">次日 ' + fmtSignedPct(ds.aDayPnl, 1) + '</div></div>' +
          '</div>' +
          '<div class="day-verdict-bar ' + dayVerdictCls + '">' + dayVerdictTxt + '</div>' +
          factorsHtml +
        '</div>'
      );
    }

    /* Step 4: Takeaway & Skill Archive */
    var mMeta = window.PA_MODEL.motifs[raw.motif] || {};
    var skRows = Object.keys(diag.skillScores || {}).map(function (sk) {
      var meta = SKILL_META.filter(function (x) { return x.key === sk; })[0] || { cn: sk };
      var v = diag.skillScores[sk];
      return (
        '<div class="skill-bar-row">' +
          '<div style="display:flex;justify-content:space-between;font-size:11.5px;font-weight:700"><span>' + esc(meta.cn) + '</span><span class="tnum">' + v + ' / 100</span></div>' +
          '<div class="skill-track"><div class="skill-fill" style="width:' + v + '%"></div></div>' +
        '</div>'
      );
    }).join('');

    return (
      '<span class="badge badge-brand">第 4 层 · 实战铁律归档</span>' +
      '<h3 style="font-size:15px;font-weight:800;margin:8px 0 6px">本关核心行动准则</h3>' +
      '<div class="lesson-core" style="font-weight:600">' + esc(nt.takeaway) + '</div>' +
      (skRows ? '<div style="font-size:12px;font-weight:800;margin-top:12px">本关计入「五维价格行为能力雷达」</div>' + skRows : '') +
      '<button type="button" class="btn btn-secondary btn-md" id="btn-rev-academy" data-theory="' + (mMeta.theory_key || 'cycle') + '" style="width:100%;margin-top:12px;justify-content:space-between">' +
        '<span>📖 前往「价格行为学堂」精读本课题底层图解</span><span>→</span>' +
      '</button>' +
      '<div style="font-size:11px;color:#64748B;margin-top:10px">提示：亏损或同时跑输市场基准与 AI 的关卡已自动收入「档案 → 错题本」，可随时重练或导出给外部 AI 深拆。</div>' +
      autoFootnote
    );
  }

  function mountReviewChart(lv) {
    var canvas = document.getElementById('rev-kline-canvas');
    if (!canvas) return;
    if (reviewChart) reviewChart.destroy();
    var inst = lv.instance;
    var step = lv.reviewStep;
    var bars = step === 1 ? inst.realBars.slice(0, inst.t0BarIndex + 1) : inst.realBars;
    /* Ultra-clean chart per frame (NO overlapping clutter!):
       Frame 1: context geometry (step === 1) + player lines
       Frame 2: ONLY stop0 red line + target0 green line + key pivot arrow
       Frame 3-4: ONLY stop0 red line + focused day bubbles */
    var lines = step === 1
      ? inst.stdLines.filter(function (l) { return (l.step || 1) === 1; })
      : step === 2
        ? inst.stdLines.filter(function (l) { return l.step === 2; })
        : inst.stdLines.filter(function (l) { return l.id === 'stop0'; });

    var markers = step === 1
      ? inst.stdMarkers.filter(function (m) { return (m.step || 1) === 1; })
      : inst.stdMarkers.filter(function (m) { return m.step === 2; });
    if (step >= 3) {
      /* Keep chart ultra-clean: compact arrow markers on all trade days, text bubble ONLY on inspected bar! */
      var focusBarIdx = inst.t0BarIndex + (lv.inspectDay || 0);
      var cleanTradeMks = lv.tradeMarkers.map(function (m) {
        return {
          barIndex: m.barIndex,
          pos: m.pos,
          shape: m.shape,
          color: m.color,
          title: m.barIndex === focusBarIdx ? m.title : '',
        };
      });
      markers = markers.concat(cleanTradeMks);
    }

    var realUserLines = (lv.userLines || []).map(function (u) {
      if (u.kind === 'trend') {
        return {
          id: u.id, kind: 'trend',
          p1: { idx: u.p1.idx, price: u.p1.price / inst.maskScale },
          p2: { idx: u.p2.idx, price: u.p2.price / inst.maskScale },
        };
      }
      return { id: u.id, kind: u.kind, idx: u.idx, price: u.price / inst.maskScale };
    });

    reviewChart = new window.PA_CHART.KlineCanvas(canvas, {
      allowEditLines: false,
      onSelectBar: function (idx) {
        var d = idx - inst.t0BarIndex;
        if (d >= 0 && d < HORIZON) {
          lv.inspectDay = d;
          if (lv.reviewStep < 3) lv.reviewStep = 3;
          var dlg = document.getElementById('dlg-review');
          if (dlg) {
            renderReviewModalContent(dlg, state.session);
            mountReviewChart(lv);
          }
        }
      },
    });
    reviewChart.setPalette(state.palette);
    reviewChart.setShowEma(true);
    reviewChart.setShowBenchmark(state.showBenchmark);
    reviewChart.setUserLines(realUserLines);
    var focus = step === 1 ? [16, inst.t0BarIndex + 1] : [30, bars.length];
    reviewChart.setData({
      bars: bars,
      t0Index: inst.t0BarIndex,
      markers: markers,
      overlayLines: lines,
      showBenchmark: state.showBenchmark,
      bmLabel: inst.bmContext ? inst.bmContext.shortName : '大盘',
      selectedBar: step >= 3 ? inst.t0BarIndex + (lv.inspectDay || 0) : null,
      focusRange: focus,
      animateOverlays: step <= 2,
    });

    if (step >= 3) {
      var bindJumpBtns = function () {
        var jBtns = document.querySelectorAll('#rev-coach-panel [data-jump-day]');
        for (var ji = 0; ji < jBtns.length; ji++) {
          jBtns[ji].addEventListener('click', function () {
            onPickRevDay(Number(this.getAttribute('data-jump-day')));
          });
        }
      };
      var onPickRevDay = function (dayIdx) {
        lv.inspectDay = dayIdx;
        var panel = document.getElementById('rev-coach-panel');
        if (panel) {
          panel.innerHTML = renderReviewCoachPanel(lv);
          bindTermLinks(panel);
          bindJumpBtns();
        }
        renderPosStrip('rev-pos-strip', lv.playerWeights, lv.aiWeights, inst.mkt === 'GL', lv.inspectDay, onPickRevDay);
        if (reviewChart) {
          var fIdx = inst.t0BarIndex + dayIdx;
          var nextMks = inst.stdMarkers.filter(function (m) { return m.step === 2; }).concat(
            lv.tradeMarkers.map(function (m) {
              return { barIndex: m.barIndex, pos: m.pos, shape: m.shape, color: m.color, title: m.barIndex === fIdx ? m.title : '' };
            })
          );
          reviewChart.selectedBar = fIdx;
          reviewChart.markers = nextMks;
          reviewChart.render();
        }
      };
      bindJumpBtns();
      renderPosStrip('rev-pos-strip', lv.playerWeights, lv.aiWeights, inst.mkt === 'GL', lv.inspectDay, onPickRevDay);
    }
    window.setTimeout(function () { if (reviewChart) reviewChart.resize(); }, 25);
  }

  /* ------------------------------------------------------------- Auxiliary Modals (Glossary / Prompt / Poster / Quiz / Summary / Log) */
  function bindTermLinks(container) {
    if (!container) return;
    var links = container.querySelectorAll('[data-term]');
    for (var i = 0; i < links.length; i++) {
      links[i].addEventListener('click', function () {
        openGlossaryCard(this.getAttribute('data-term'));
      });
    }
  }

  function openGlossaryCard(termId) {
    var g = window.PA_KNOWLEDGE && window.PA_KNOWLEDGE.GLOSSARY[termId];
    var dlg = document.getElementById('dlg-glossary');
    if (!g || !dlg) return;
    dlg.innerHTML =
      '<div class="dlg-compact" style="padding:16px">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start">' +
          '<div><span class="badge badge-brand">即点即懂 · 价格行为词条</span><h2 id="dlg-gloss-title" style="font-size:16px;font-weight:800;margin-top:6px">' + esc(g.term) + '</h2><div style="font-size:11px;color:#64748B">' + esc(g.en) + '</div></div>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="btn-close-gloss">关闭</button>' +
        '</div>' +
        '<div style="margin:12px 0;padding:10px;border-radius:12px;background:#F8FAFC;border:1px solid #E5EAF1;text-align:center">' + g.svg + '</div>' +
        '<div style="font-size:12.5px;color:#0F172A;line-height:1.6"><strong>白话解释：</strong>' + esc(g.summary) + '</div>' +
        '<div class="diag-card info" style="margin-top:10px"><strong>实战怎么用：</strong>' + esc(g.tip) + '</div>' +
        '<div style="display:flex;justify-content:flex-end;margin-top:12px">' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-gloss-lesson">去学堂看完整章节 →</button>' +
        '</div>' +
      '</div>';
    dlg.querySelector('#btn-close-gloss').addEventListener('click', function () { closeDialogEl(dlg); });
    dlg.querySelector('#btn-gloss-lesson').addEventListener('click', function () {
      closeDialogEl(dlg);
      closeDialogEl(document.getElementById('dlg-review'));
      state.academyLesson = g.lesson || 'cycle';
      state.view = 'academy';
      renderApp();
    });
    attachLightDismiss(dlg, true);
    openDialogEl(dlg);
  }

  function openPromptModal(promptText) {
    var dlg = document.getElementById('dlg-prompt');
    if (!dlg) return;
    dlg.innerHTML =
      '<div class="dlg-compact" style="padding:16px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
          '<div><h2 id="dlg-prompt-title" style="font-size:15px;font-weight:800">AI 深度复盘提示词</h2><div style="font-size:11px;color:#64748B">已自动组装本局真实标的、画线与逐日人机仓位对照</div></div>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="btn-close-prompt">关闭</button>' +
        '</div>' +
        '<textarea id="pa-prompt-ta" class="prompt-ta" readonly>' + esc(promptText) + '</textarea>' +
        '<div style="font-size:11px;color:#475569;margin-top:8px;line-height:1.5">点下方「一键全选文本」后，直接点系统弹出的「复制」（或 Ctrl/Cmd+C），粘贴发给豆包 / DeepSeek / ChatGPT 即可获得专属教练深拆！</div>' +
        '<div style="display:flex;justify-content:flex-end;margin-top:10px">' +
          '<button type="button" class="btn btn-primary btn-md" id="btn-select-all-prompt">一键全选提示词文本</button>' +
        '</div>' +
      '</div>';
    dlg.querySelector('#btn-close-prompt').addEventListener('click', function () { closeDialogEl(dlg); });
    dlg.querySelector('#btn-select-all-prompt').addEventListener('click', function () {
      var ta = dlg.querySelector('#pa-prompt-ta');
      if (ta) {
        ta.focus();
        ta.setSelectionRange(0, ta.value.length);
        showToast('已全选提示词，直接点系统菜单「复制」即可粘贴给 AI');
      }
    });
    attachLightDismiss(dlg, true);
    openDialogEl(dlg);
  }

  async function shareBattleToComment(payload, levelId) {
    if (!window.PA_POSTER || !window.PA_XHS) return;
    var dataUrl = window.PA_POSTER.generateBattlePoster(payload);
    var pRet = Number(payload.playerRet) || 0;
    var aRet = Number(payload.aiRet) || 0;
    var bRet = typeof payload.benchRet === 'number' ? payload.benchRet : 0;
    var beatAi = pRet >= aRet;
    var beatMkt = pRet >= bRet;
    var nTxt = payload.levelsCount > 1 ? (payload.levelsCount + '关盲测累计 ') : '本局裸K盲测 ';
    var commentTxt = '';
    if (beatAi && beatMkt && pRet > 0) {
      commentTxt = nTxt + fmtSignedPct(pRet, 1) + '，同时跑赢大盘（' + fmtSignedPct(bRet, 1) + '）和 AI（' + fmtSignedPct(aRet, 1) + '）！评论区来比比盘感';
    } else if (beatAi) {
      commentTxt = nTxt + fmtSignedPct(pRet, 1) + '，成功击败防偷看 AI（' + fmtSignedPct(aRet, 1) + '）！晒一下战报';
    } else {
      commentTxt = nTxt + fmtSignedPct(pRet, 1) + '（AI ' + fmtSignedPct(aRet, 1) + '），这波行情太考验盘感了，晒图复盘！';
    }
    var res = await window.PA_XHS.postToComment(dataUrl, commentTxt, { view: 'arena', levelId: levelId || '' });
    if (res && res.ok) {
      showToast(res.message);
    } else {
      showToast(res && res.message ? res.message : '当前环境请先保存战报图晒到评论区');
      openPosterModal(payload);
    }
  }

  function openMoreDrawer() {
    var dlg = document.getElementById('dlg-more');
    if (!dlg) return;
    var sess = state.session;
    var lv = sess && sess.level;
    var mktOpts = [
      { k: 'ALL', t: '全市场' },
      { k: 'CN', t: 'A股 T+1' },
      { k: 'GL', t: '美股 T+0' },
    ];
    var mktBtns = mktOpts.map(function (m) {
      return '<button type="button" class="btn ' + (state.marketFilter === m.k ? 'btn-primary' : 'btn-secondary') + ' btn-sm" data-set-mkt="' + m.k + '" style="flex:1">' + m.t + '</button>';
    }).join('');

    dlg.innerHTML =
      '<div class="dlg-compact more-drawer">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">' +
          '<h2 id="dlg-more-title" style="font-size:16px;font-weight:800">实战设置与辅助</h2>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="btn-close-more">关闭</button>' +
        '</div>' +
        '<div class="more-sec">' +
          '<div class="more-lbl">闯关市场范围</div>' +
          '<div class="more-btn-row">' + mktBtns + '</div>' +
        '</div>' +
        '<div class="more-sec">' +
          '<div class="more-lbl">K 线涨跌配色</div>' +
          '<div class="more-btn-row">' +
            '<button type="button" class="btn ' + (state.palette === 'cn' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" data-set-pal="cn" style="flex:1">红涨绿跌（A股）</button>' +
            '<button type="button" class="btn ' + (state.palette === 'us' ? 'btn-primary' : 'btn-secondary') + ' btn-sm" data-set-pal="us" style="flex:1">绿涨红跌（美股）</button>' +
          '</div>' +
        '</div>' +
        '<div class="more-sec">' +
          '<div class="more-lbl">盘中辅助工具</div>' +
          '<div class="more-list">' +
            (sess && sess.mode === 'practice'
              ? '<button type="button" class="more-row-btn" id="btn-more-coach"><span>专项陪跑提示（亮牌附思路）</span><span class="more-row-val">' + (state.coachHint ? '已开启' : '已关闭') + '</span></button>'
              : '') +
            '<button type="button" class="more-row-btn" id="btn-more-tut"><span>重玩新手教学关</span><span class="more-row-val">开始 ›</span></button>' +
            '<button type="button" class="more-row-btn" id="btn-more-guide"><span>查看完整玩法说明</span><span class="more-row-val">查看 ›</span></button>' +
          '</div>' +
        '</div>' +
      '</div>';

    dlg.querySelector('#btn-close-more').addEventListener('click', function () { closeDialogEl(dlg); });
    var mBtns = dlg.querySelectorAll('[data-set-mkt]');
    for (var i = 0; i < mBtns.length; i++) {
      mBtns[i].addEventListener('click', function () {
        var nk = this.getAttribute('data-set-mkt');
        closeDialogEl(dlg);
        startChallenge(nk);
        showToast('已切换战场：' + (nk === 'ALL' ? '全市场' : nk === 'CN' ? 'A股 T+1' : '美股 T+0'));
      });
    }
    var pBtns = dlg.querySelectorAll('[data-set-pal]');
    for (var j = 0; j < pBtns.length; j++) {
      pBtns[j].addEventListener('click', function () {
        state.palette = this.getAttribute('data-set-pal');
        applyPaletteClass();
        saveProfile();
        closeDialogEl(dlg);
        renderApp();
        showToast(state.palette === 'cn' ? '已切换：红涨绿跌' : '已切换：绿涨红跌');
      });
    }
    var bMq = dlg.querySelector('#btn-more-quiz');
    if (bMq) bMq.addEventListener('click', function () { closeDialogEl(dlg); openQuizModal(); });
    var bMc = dlg.querySelector('#btn-more-coach');
    if (bMc) bMc.addEventListener('click', function () {
      state.coachHint = !state.coachHint;
      closeDialogEl(dlg);
      renderArenaDynamic();
      showToast(state.coachHint ? '已开启陪跑提示' : '已关闭陪跑提示');
    });
    var bMt = dlg.querySelector('#btn-more-tut');
    if (bMt) bMt.addEventListener('click', function () {
      closeDialogEl(dlg);
      startTutorialLevel();
    });
    var bMg = dlg.querySelector('#btn-more-guide');
    if (bMg) bMg.addEventListener('click', function () {
      closeDialogEl(dlg);
      openGuideModal(1);
    });

    attachLightDismiss(dlg, true);
    openDialogEl(dlg);
  }

  function openPosterModal(payload) {
    var dlg = document.getElementById('dlg-poster');
    if (!dlg || !window.PA_POSTER) return;
    var dataUrl = window.PA_POSTER.generateBattlePoster(payload);
    dlg.innerHTML =
      '<div class="dlg-compact" style="padding:16px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
          '<h2 id="dlg-poster-title" style="font-size:15px;font-weight:800">小红书 3:4 战报海报</h2>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="btn-close-poster">关闭</button>' +
        '</div>' +
        '<img src="' + dataUrl + '" alt="K线价格行为实战战报" class="poster-img" />' +
        '<div style="display:flex;margin-top:12px">' +
          '<button type="button" class="btn btn-primary btn-md" id="btn-comment-poster" style="flex:1">一键晒到评论区</button>' +
        '</div>' +
        '<div style="display:flex;margin-top:8px">' +
          '<button type="button" class="btn btn-secondary btn-md" id="btn-save-poster" style="flex:1">保存到相册</button>' +
          '<button type="button" class="btn btn-secondary btn-md" id="btn-share-poster" style="flex:1;margin-left:8px">发小红书笔记</button>' +
        '</div>' +
      '</div>';
    dlg.querySelector('#btn-close-poster').addEventListener('click', function () { closeDialogEl(dlg); });
    dlg.querySelector('#btn-comment-poster').addEventListener('click', function () {
      shareBattleToComment(payload, '');
    });
    dlg.querySelector('#btn-save-poster').addEventListener('click', async function () {
      var mt = window.xhs && window.xhs.miniTool ? window.xhs.miniTool : null;
      if (!mt || typeof mt.saveImageToPhotosAlbum !== 'function') {
        showToast('请长按或右键保存下方战报图', 'err');
        return;
      }
      try {
        var savePath = await window.PA_XHS.writePosterTempFile(dataUrl);
        await mt.saveImageToPhotosAlbum({ filePath: savePath });
        showToast('已保存高清战报至系统相册', 'ok');
      } catch (e) {
        showToast('保存相册未完成，请长按图片保存或检查相册权限', 'err');
      }
    });
    dlg.querySelector('#btn-share-poster').addEventListener('click', async function () {
      var r = await window.PA_XHS.sharePoster(dataUrl, '我的K线价格行为盲测战报', '刚在真实历史裸K上和 AI 打了一局价格行为盲测，收益 ' + fmtSignedPct(payload.playerRet, 1) + '！');
      showToast(r.message, r.ok ? 'ok' : 'err');
    });
    attachLightDismiss(dlg, true);
    openDialogEl(dlg);
  }

  function openQuizModal() {
    var dlg = document.getElementById('dlg-quiz');
    if (!dlg || !state.session) return;
    var lv = state.session.level;
    var opts = Object.keys(window.PA_MODEL.motifs).map(function (mk) {
      var picked = lv.quizChoice === mk;
      return (
        '<button type="button" class="btn ' + (picked ? 'btn-primary' : 'btn-secondary') + ' btn-md" data-mquiz="' + mk + '" style="width:100%;margin-bottom:7px;justify-content:space-between"' + (lv.quizChoice ? ' disabled' : '') + '>' +
          '<span>' + esc(motifCn(mk)) + '</span><span>' + (picked ? '已选 ✓' : '盲判') + '</span>' +
        '</button>'
      );
    }).join('');
    dlg.innerHTML =
      '<div class="dlg-compact" style="padding:16px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
          '<div><h2 id="dlg-quiz-title" style="font-size:15px;font-weight:800">盘前眼力打卡</h2><div style="font-size:11px;color:#64748B">凭前 60 根裸 K 判断本局起手结构，赛后揭晓并计入周期辨识分</div></div>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="btn-close-quiz">关闭</button>' +
        '</div>' +
        opts +
      '</div>';
    dlg.querySelector('#btn-close-quiz').addEventListener('click', function () { closeDialogEl(dlg); });
    var btns = dlg.querySelectorAll('[data-mquiz]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        submitQuizChoice(this.getAttribute('data-mquiz'));
        closeDialogEl(dlg);
      });
    }
    attachLightDismiss(dlg, true);
    openDialogEl(dlg);
  }

  function openDuelLogModal() {
    var dlg = document.getElementById('dlg-log');
    if (!dlg || !state.session) return;
    var lv = state.session.level;
    var inst = lv.instance;
    var rows = lv.log.length === 0
      ? '<div style="text-align:center;padding:24px;color:#94A3B8;font-size:13px">尚无交手记录，完成首拍确认后实时更新。</div>'
      : lv.log.map(function (it) {
          return (
            '<div style="padding:9px 11px;border:1px solid #E5EAF1;border-radius:10px;margin-bottom:7px;background:#F8FAFC">' +
              '<div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700">' +
                '<span class="tnum">' + it.day + '</span>' +
                '<span class="tnum"><span class="text-brand">你 ' + it.pTxt + '</span> ｜ <span class="text-amber">AI ' + it.aTxt + '</span></span>' +
              '</div>' +
              '<div class="tnum" style="font-size:12px;color:#64748B;margin-top:3px">累计收益：你 ' + fmtSignedPct(it.pRet, 2) + ' vs AI ' + fmtSignedPct(it.aRet, 2) + '</div>' +
            '</div>'
          );
        }).join('');
    dlg.innerHTML =
      '<div class="dlg-compact" style="padding:16px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
          '<h2 id="dlg-log-title" style="font-size:16px;font-weight:800">人机逐拍详情与仓位对照</h2>' +
          '<button type="button" class="btn btn-secondary btn-sm" id="btn-close-log">关闭</button>' +
        '</div>' +
        '<div style="height:96px;margin-bottom:8px;border:1px solid #E5EAF1;border-radius:10px;padding:6px"><canvas id="modal-eq-canvas" style="width:100%;height:100%"></canvas></div>' +
        '<div class="pos-strip-wrap" style="border:1px solid #E5EAF1;border-radius:10px;margin-bottom:10px"><div class="pos-strip-head"><span>逐日仓位对照</span><span><i class="legend-dot" style="background:#2563EB"></i>你 &nbsp;<i class="legend-dot" style="background:#D97706"></i>AI</span></div><div class="pos-strip-grid" id="modal-pos-strip"></div></div>' +
        '<div style="max-height:220px;overflow-y:auto">' + rows + '</div>' +
      '</div>';
    dlg.querySelector('#btn-close-log').addEventListener('click', function () { closeDialogEl(dlg); });
    attachLightDismiss(dlg, true);
    openDialogEl(dlg);
    window.setTimeout(function () {
      window.PA_CHART.renderEquityMini(dlg.querySelector('#modal-eq-canvas'), lv.playerCurve, lv.aiCurve);
      renderPosStrip('modal-pos-strip', lv.playerWeights, lv.aiWeights, inst.mkt === 'GL', null, null);
    }, 20);
  }

  function openGauntletSummaryModal(sess) {
    var dlg = document.getElementById('dlg-summary');
    if (!dlg) return;
    var pRet = (sess.cumPlayerEquity - CAPITAL) / CAPITAL;
    var aRet = (sess.cumAiEquity - CAPITAL) / CAPITAL;
    var bRet = ((sess.cumBenchEquity || CAPITAL) - CAPITAL) / CAPITAL;
    var rank = computeRank(pRet, aRet, bRet);
    var rows = sess.levelResults.map(function (r, idx) {
      var rb = typeof r.benchRet === 'number' ? r.benchRet : 0;
      return (
        '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border-radius:10px;background:#F8FAFC;border:1px solid #E5EAF1;margin-bottom:6px">' +
          '<div><div style="font-size:12px;font-weight:700">' + (idx + 1) + '. ' + esc(r.name) + ' (' + esc(r.code) + ')</div><div style="font-size:10.5px;color:#64748B">' + esc(r.date) + ' · ' + esc(r.motifCn) + '</div></div>' +
          '<div class="tnum" style="text-align:right;font-size:11px;font-weight:700"><div class="' + (r.pRet >= 0 ? 'text-up' : 'text-down') + '">你 ' + fmtSignedPct(r.pRet, 1) + '</div><div style="color:#64748B;font-size:10px">基准 ' + fmtSignedPct(rb, 1) + ' · <span class="text-amber">AI ' + fmtSignedPct(r.aRet, 1) + '</span></div></div>' +
        '</div>'
      );
    }).join('');
    dlg.innerHTML =
      '<div class="dlg-compact" style="padding:18px">' +
        '<span class="badge badge-brand">4 关盲测闯关结算</span>' +
        '<h2 id="dlg-summary-title" style="font-size:18px;font-weight:800;margin-top:6px">' + esc(rank) + '</h2>' +
        '<div style="display:flex;margin:12px 0">' +
          '<div class="card" style="flex:1;padding:9px;margin-right:6px"><div class="kpi-lbl">你的滚存收益</div><div class="tnum ' + (pRet >= 0 ? 'text-up' : 'text-down') + '" style="font-size:16px;font-weight:800;margin-top:2px">' + fmtSignedPct(pRet, 2) + '</div></div>' +
          '<div class="card" style="flex:1;padding:9px;margin-right:6px"><div class="kpi-lbl">市场死拿基准</div><div class="tnum" style="font-size:16px;font-weight:800;margin-top:2px;color:#475569">' + fmtSignedPct(bRet, 2) + '</div></div>' +
          '<div class="card" style="flex:1;padding:9px"><div class="kpi-lbl">AI 对手参照</div><div class="tnum text-amber" style="font-size:16px;font-weight:800;margin-top:2px">' + fmtSignedPct(aRet, 2) + '</div></div>' +
        '</div>' +
        '<div>' + rows + '</div>' +
        '<div style="display:flex;margin-top:12px">' +
          '<button type="button" class="btn btn-primary btn-md" id="btn-sum-comment" style="flex:1">一键晒战绩到评论区</button>' +
        '</div>' +
        '<div style="display:flex;margin-top:8px">' +
          '<button type="button" class="btn btn-secondary btn-md" id="btn-sum-poster" style="flex:1">生成 3:4 战报图</button>' +
          '<button type="button" class="btn btn-secondary btn-md" id="btn-sum-again" style="flex:1;margin-left:8px">再来一轮新闯关</button>' +
        '</div>' +
      '</div>';
    function buildSummaryPayload() {
      return {
        rank: rank,
        subtitle: '4关连续盲测 · ' + (state.marketFilter === 'ALL' ? '跨市场混战' : (state.marketFilter === 'CN' ? 'A股 T+1' : '美股/ETF T+0')),
        playerRet: pRet,
        aiRet: aRet,
        benchRet: bRet,
        benchLabel: '市场死拿基准',
        playerEquity: sess.cumPlayerEquity,
        aiEquity: sess.cumAiEquity,
        levelsCount: sess.levelResults.length,
        details: sess.levelResults,
      };
    }
    dlg.querySelector('#btn-sum-comment').addEventListener('click', function () {
      shareBattleToComment(buildSummaryPayload(), '');
    });
    dlg.querySelector('#btn-sum-poster').addEventListener('click', function () {
      openPosterModal(buildSummaryPayload());
    });
    dlg.querySelector('#btn-sum-again').addEventListener('click', function () {
      closeDialogEl(dlg);
      startChallenge(state.marketFilter);
    });
    attachLightDismiss(dlg, true);
    openDialogEl(dlg);
  }

  /* ------------------------------------------------------------- PRACTICE SCREEN */
  function renderPracticeMarkup() {
    var all = (window.PA_LEVELS && window.PA_LEVELS.levels) || [];
    var filtered = all.filter(function (lv) {
      if (state.practiceMarket !== 'ALL' && lv.mkt !== state.practiceMarket) return false;
      if (state.practiceMotif !== 'ALL' && lv.motif !== state.practiceMotif) return false;
      return true;
    });
    /* Deterministic interleaved order so positive/negative twin levels never appear grouped! */
    var sorted = filtered.slice().sort(function (a, b) {
      var ha = (parseInt(a.id.slice(2), 10) * 37) % 97;
      var hb = (parseInt(b.id.slice(2), 10) * 37) % 97;
      return ha - hb;
    });

    var mktPills = [
      { k: 'ALL', t: '全市场 (' + all.length + ')' },
      { k: 'CN', t: 'A股 · T+1' },
      { k: 'GL', t: '美股/ETF · T+0 双向' },
    ].map(function (m) {
      return '<button type="button" class="filter-pill' + (state.practiceMarket === m.k ? ' active' : '') + '" data-pmkt="' + m.k + '">' + m.t + '</button>';
    }).join('');

    var motifPills = [{ k: 'ALL', t: '全部 7 大图形' }].concat(
      Object.keys(window.PA_MODEL.motifs).map(function (mk) { return { k: mk, t: motifShort(mk) }; })
    ).map(function (m) {
      return '<button type="button" class="filter-pill' + (state.practiceMotif === m.k ? ' active' : '') + '" data-pmotif="' + m.k + '">' + esc(m.t) + '</button>';
    }).join('');

    var cards = sorted.slice(0, 48).map(function (lv) {
      var best = state.profile.bestByLevel[lv.id];
      return (
        '<button type="button" class="card level-card" data-start-lv="' + lv.id + '">' +
          '<div class="level-thumb-box"><canvas class="lv-thumb-cv" data-lv-id="' + lv.id + '"></canvas></div>' +
          '<div class="level-card-body">' +
            '<div class="level-card-top">' +
              '<span class="badge ' + (lv.mkt === 'GL' ? 'badge-brand' : 'badge-dark') + '">' + (lv.mkt === 'GL' ? '美股/ETF · T+0' : 'A股 · T+1') + '</span>' +
              '<span class="badge ' + (lv.oos ? 'badge-amber' : 'badge-neutral') + '">' + (lv.oos ? '近期行情' : '经典行情') + '</span>' +
            '</div>' +
            '<div style="font-size:12px;font-weight:700;color:#0F172A">' + esc(motifCn(lv.motif)) + ' · 盲测 #' + lv.id.slice(2) + '</div>' +
            '<div style="font-size:10.5px;color:#64748B;margin-top:2px">' + (lv.iw > 0 ? '开局持 70% 获利老仓' : '开局 0% 空仓自主建仓') + ' · 结局已隐藏</div>' +
            '<div class="level-card-foot">' +
              '<span style="color:#64748B">' + (best ? '历史最佳' : '待挑战') + '</span>' +
              '<span class="tnum" style="font-weight:700;color:' + (!best ? '#2546E8' : best.ret >= 0 ? '#E13B3B' : '#0D9D6E') + '">' + (best ? fmtSignedPct(best.ret, 1) : '盲测开打 →') + '</span>' +
            '</div>' +
          '</div>' +
        '</button>'
      );
    }).join('');

    return (
      '<div class="scroll-view">' +
        '<div style="max-width:1180px;margin:0 auto">' +
          '<div class="section-head">' +
            '<div><h1 class="section-h1">专项形态题库（' + all.length + ' 局真实行情）</h1><div class="section-desc">按市场或形态专项训练；真假突破随机混合，打完揭晓真实标的</div></div>' +
          '</div>' +
          '<div class="practice-banner">' +
            '<div><div style="font-size:13px;font-weight:800;color:#0F172A">🎲 随机盲抽一局</div><div style="font-size:11px;color:#475569;margin-top:2px">从当前筛选范围随机抽一局真实行情，隐藏股名与结局直接开打（专项练习支持开「陪跑提示」）</div></div>' +
            '<button type="button" class="btn btn-primary btn-md" id="btn-blind-random" style="margin-top:6px">随机来一局 →</button>' +
          '</div>' +
          '<div class="filter-strip">' + mktPills + '</div>' +
          '<div class="filter-strip">' + motifPills + '</div>' +
          '<div class="level-grid">' + cards + '</div>' +
          (sorted.length > 48 ? '<div style="text-align:center;padding:14px;font-size:11px;color:#64748B">当前展示前 48 关，共 ' + sorted.length + ' 关符合筛选；点上方「随机来一局」可从全部 ' + sorted.length + ' 关随机抽题</div>' : '') +
        '</div>' +
      '</div>'
    );
  }

  function mountPracticeThumbs() {
    var map = {};
    var all = (window.PA_LEVELS && window.PA_LEVELS.levels) || [];
    var i;
    for (i = 0; i < all.length; i++) map[all[i].id] = all[i];
    var cvs = document.querySelectorAll('.lv-thumb-cv');
    for (i = 0; i < cvs.length; i++) {
      var lv = map[cvs[i].getAttribute('data-lv-id')];
      if (!lv) continue;
      /* Show ONLY pre-T0 42 bars on card thumbnail — NEVER leak future outcome! */
      var end = lv.anchor + 1;
      var st = Math.max(0, end - 42);
      window.PA_CHART.renderCandleThumb(cvs[i], lv.o.slice(st, end), lv.h.slice(st, end), lv.l.slice(st, end), lv.c.slice(st, end), state.palette);
    }

    var mBtns = document.querySelectorAll('[data-pmkt]');
    for (i = 0; i < mBtns.length; i++) {
      mBtns[i].addEventListener('click', function () {
        state.practiceMarket = this.getAttribute('data-pmkt');
        renderApp();
      });
    }
    var mtBtns = document.querySelectorAll('[data-pmotif]');
    for (i = 0; i < mtBtns.length; i++) {
      mtBtns[i].addEventListener('click', function () {
        state.practiceMotif = this.getAttribute('data-pmotif');
        renderApp();
      });
    }
    var lBtns = document.querySelectorAll('[data-start-lv]');
    for (i = 0; i < lBtns.length; i++) {
      lBtns[i].addEventListener('click', function () {
        startPracticeLevel(this.getAttribute('data-start-lv'), false);
      });
    }
    var bRnd = document.getElementById('btn-blind-random');
    if (bRnd) bRnd.addEventListener('click', function () {
      startRandomBlindPractice(state.practiceMarket, state.practiceMotif);
    });
  }

  /* ------------------------------------------------------------- ACADEMY SCREEN (6 Pillars + Glossary) */
  function renderAcademyMarkup() {
    var lessons = (window.PA_KNOWLEDGE && window.PA_KNOWLEDGE.LESSONS) || [];
    var cur = lessons[0];
    for (var i = 0; i < lessons.length; i++) {
      if (lessons[i].key === state.academyLesson) { cur = lessons[i]; break; }
    }
    var toc = lessons.map(function (l) {
      return (
        '<button type="button" class="toc-btn' + (l.key === cur.key ? ' active' : '') + '" data-lesson="' + l.key + '">' +
          '<div class="toc-num tnum">支柱 ' + l.num + '</div>' +
          '<div class="toc-t">' + esc(l.title.split('：')[0]) + '</div>' +
        '</button>'
      );
    }).join('');

    var pts = cur.points.map(function (pt, idx) {
      return '<div class="lesson-pt"><h4>' + (idx + 1) + '. ' + esc(pt.title) + '</h4><p>' + esc(pt.detail) + '</p></div>';
    }).join('');

    var glossChips = Object.keys(window.PA_KNOWLEDGE.GLOSSARY).map(function (gid) {
      var g = window.PA_KNOWLEDGE.GLOSSARY[gid];
      return '<button type="button" class="pill-btn" data-term="' + gid + '" style="margin:0 6px 6px 0">' + esc(g.term) + '</button>';
    }).join('');

    return (
      '<div class="scroll-view">' +
        '<div class="academy-wrap">' +
          '<aside class="academy-toc">' + toc + '</aside>' +
          '<div style="flex:1;min-width:0">' +
            '<div class="card lesson-card">' +
              '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start">' +
                '<div style="max-width:640px">' +
                  '<span class="badge badge-brand">' + esc(cur.badge) + '</span>' +
                  '<h1 style="font-size:19px;font-weight:800;margin-top:7px;line-height:1.3">' + esc(cur.title) + '</h1>' +
                  '<p style="font-size:12px;color:#64748B;margin-top:5px">' + esc(cur.subtitle) + '</p>' +
                '</div>' +
                '<button type="button" class="btn btn-primary btn-md" id="btn-acad-practice" data-motif="' + cur.practiceMotif + '" style="margin-top:8px">' + esc(cur.practiceLabel) + ' →</button>' +
              '</div>' +
              cur.diagram +
              '<div class="lesson-core"><strong>核心公理：</strong>' + esc(cur.coreIdea) + '</div>' +
              '<div class="lesson-pts">' + pts + '</div>' +
            '</div>' +
            '<div class="card" style="padding:14px;margin-top:12px">' +
              '<div style="font-size:13px;font-weight:800;margin-bottom:4px">📚 价格行为学 28 词速查图解百科（随点随看）</div>' +
              '<div style="font-size:11px;color:#64748B;margin-bottom:10px">点击任意词条立刻弹出 3 秒几何示意图 + 白话定义 + 实战用法：</div>' +
              '<div id="acad-gloss-box" style="display:flex;flex-wrap:wrap">' + glossChips + '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------- PROFILE SCREEN (5-Axis Radar + Wrong Book) */
  function renderProfileMarkup() {
    var pr = state.profile;
    var winRate = pr.played ? Math.round((pr.wins / pr.played) * 100) + '%' : '—';
    var beatRate = pr.played ? Math.round((pr.beatAi / pr.played) * 100) + '%' : '—';
    var quizRate = pr.quizTotal ? Math.round((pr.quizRight / pr.quizTotal) * 100) + '%' : '—';

    var skillObjs = SKILL_META.map(function (sm) {
      var rec = pr.skills[sm.key];
      var sc = rec && rec.count ? Math.round(rec.sum / rec.count) : null;
      return { key: sm.key, cn: sm.cn, desc: sm.desc, motif: sm.motif, count: rec ? rec.count : 0, score: sc };
    });

    var skillBars = skillObjs.map(function (s) {
      return (
        '<div class="skill-bar-row">' +
          '<div style="display:flex;justify-content:space-between;align-items:center">' +
            '<div><strong style="font-size:12px">' + esc(s.cn) + '</strong> <span style="font-size:10px;color:#94A3B8">(' + s.count + '关样本)</span></div>' +
            '<div><span class="tnum" style="font-size:12px;font-weight:800;margin-right:8px">' + (s.score !== null ? s.score + '分' : '待测') + '</span><button type="button" class="text-brand" style="font-size:11px;font-weight:700" data-train-motif="' + s.motif + '">专项特训 →</button></div>' +
          '</div>' +
          '<div style="font-size:10.5px;color:#64748B;margin-top:2px">' + esc(s.desc) + '</div>' +
          '<div class="skill-track"><div class="skill-fill" style="width:' + (s.score !== null ? s.score : 0) + '%"></div></div>' +
        '</div>'
      );
    }).join('');

    var wrongHtml = !pr.wrongBook.length
      ? '<div style="text-align:center;padding:24px 12px;font-size:11.5px;color:#94A3B8">错题本暂无记录。遇到死扛证伪棒、跑输 AI 或盘前误判的关卡会自动归档于此。</div>'
      : pr.wrongBook.map(function (w, idx) {
          return (
            '<div class="wrong-item">' +
              '<div style="display:flex;justify-content:space-between;align-items:center">' +
                '<strong style="font-size:12.5px">' + esc(w.name) + ' · ' + esc(w.date) + '</strong>' +
                '<span class="badge badge-neutral">' + esc(w.mktCn) + '</span>' +
              '</div>' +
              '<div style="font-size:11px;color:#64748B;margin-top:3px">' + esc(w.motifCn) + ' ｜ ' + esc(w.ocCn) + '</div>' +
              '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:7px">' +
                '<span class="tnum" style="font-size:11px">上次你 <strong class="' + (w.pRet >= 0 ? 'text-up' : 'text-down') + '">' + fmtSignedPct(w.pRet, 1) + '</strong> vs AI <strong class="text-amber">' + fmtSignedPct(w.aRet, 1) + '</strong></span>' +
                '<div>' +
                  '<button type="button" class="btn btn-secondary btn-sm" data-wrong-prompt="' + idx + '">AI复盘词</button>' +
                  '<button type="button" class="btn btn-primary btn-sm" data-retry-lv="' + w.id + '" style="margin-left:5px">重练本关</button>' +
                '</div>' +
              '</div>' +
            '</div>'
          );
        }).join('');

    var matchRows = !pr.matches.length
      ? '<div style="text-align:center;padding:18px;font-size:11.5px;color:#94A3B8">完成一轮 4 关盲测闯关后在此记录称号与战绩</div>'
      : pr.matches.slice(0, 6).map(function (m) {
          return (
            '<div style="display:flex;justify-content:space-between;padding:8px 10px;border:1px solid #E5EAF1;border-radius:10px;margin-bottom:6px;background:#FFF">' +
              '<div><div style="font-size:12px;font-weight:700">' + esc(m.rank) + '</div><div style="font-size:10px;color:#94A3B8">' + m.levels + '关连战</div></div>' +
              '<div class="tnum" style="text-align:right;font-size:11.5px;font-weight:700"><div class="' + (m.pRet >= 0 ? 'text-up' : 'text-down') + '">你 ' + fmtSignedPct(m.pRet, 1) + '</div><div class="text-amber">AI ' + fmtSignedPct(m.aRet, 1) + '</div></div>' +
            '</div>'
          );
        }).join('');

    return (
      '<div class="scroll-view">' +
        '<div style="max-width:1180px;margin:0 auto">' +
          '<div class="kpi-grid">' +
            '<div class="card kpi-card"><div class="kpi-lbl">累计实战关卡</div><div class="kpi-val tnum">' + pr.played + ' 关</div><div class="kpi-sub">盈利胜率 ' + winRate + '</div></div>' +
            '<div class="card kpi-card"><div class="kpi-lbl">累计净盈亏</div><div class="kpi-val tnum ' + (pr.totalPnl >= 0 ? 'text-up' : 'text-down') + '">' + fmtSignedMoney(pr.totalPnl) + '</div><div class="kpi-sub">AI 同期 ' + fmtSignedMoney(pr.totalAiPnl) + '</div></div>' +
            '<div class="card kpi-card"><div class="kpi-lbl">击败 AI 胜率</div><div class="kpi-val tnum text-brand">' + beatRate + '</div><div class="kpi-sub">同规则 10% 对决</div></div>' +
            '<div class="card kpi-card"><div class="kpi-lbl">已刷题库进度</div><div class="kpi-val tnum">' + (pr.seenIds ? pr.seenIds.length : 0) + ' / ' + ((window.PA_LEVELS && window.PA_LEVELS.levels) ? window.PA_LEVELS.levels.length : 520) + '</div><div class="kpi-sub">本轮不重复出题</div></div>' +
          '</div>' +

          '<div class="profile-grid">' +
            '<div class="card" style="padding:14px">' +
              '<div style="font-size:14px;font-weight:800">五维价格行为基本功雷达</div>' +
              '<div style="font-size:11px;color:#64748B;margin-top:2px">定位你在周期画线、右侧跟随、证伪止损、高潮锁利与双向反手上的真实短板</div>' +
              '<div class="radar-wrap">' + window.PA_CHART.renderRadarSvg(skillObjs) + '</div>' +
              skillBars +
            '</div>' +

            '<div>' +
              '<div class="card" style="padding:14px;margin-bottom:12px">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
                  '<div><div style="font-size:14px;font-weight:800">价格行为错题本 (' + pr.wrongBook.length + ')</div><div style="font-size:10.5px;color:#64748B">一键重练或导出提示词交外部大模型深拆</div></div>' +
                  (pr.wrongBook.length ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-clear-wrong">清空</button>' : '') +
                '</div>' +
                wrongHtml +
              '</div>' +
              '<div class="card" style="padding:14px">' +
                '<div style="font-size:14px;font-weight:800;margin-bottom:8px">近期 4 关闯关荣誉记录</div>' +
                matchRows +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  /* ------------------------------------------------------------- Global Event Wiring */
  function bindGlobalHandlers() {
    var navBtns = document.querySelectorAll('[data-nav]');
    var i;
    for (i = 0; i < navBtns.length; i++) {
      navBtns[i].addEventListener('click', function () {
        var target = this.getAttribute('data-nav');
        if (target && target !== state.view) {
          state.view = target;
          renderApp();
        }
      });
    }

    var bPal = document.getElementById('btn-toggle-pal');
    if (bPal) bPal.addEventListener('click', function () {
      state.palette = state.palette === 'cn' ? 'us' : 'cn';
      applyPaletteClass();
      saveProfile();
      renderApp();
      showToast(state.palette === 'cn' ? '已切换：红涨绿跌（A股习惯）' : '已切换：绿涨红跌（美股/期货习惯）');
    });

    var bMkt = document.getElementById('btn-cycle-mkt');
    if (bMkt) bMkt.addEventListener('click', function () {
      var order = ['ALL', 'CN', 'GL'];
      var next = order[(order.indexOf(state.marketFilter) + 1) % order.length];
      startChallenge(next);
      showToast('已切换闯关战场：' + (next === 'ALL' ? '全市场混战（A股 + 美股/ETF）' : next === 'CN' ? 'A股 · T+1 专场' : '美股/ETF · T+0 双向专场'));
    });

    var bLang = document.getElementById('btn-toggle-lang');
    if (bLang) bLang.addEventListener('click', function () {
      var next = window.__PAA_LANG__ === 'en' ? 'zh' : 'en';
      try { localStorage.setItem('paa_lang', next); } catch (e) {}
      var u = new URL(location.href);
      u.searchParams.set('lang', next);
      location.replace(u.toString());
    });

    var bNew = document.getElementById('btn-new-gauntlet');
    if (bNew) bNew.addEventListener('click', function () {
      startChallenge(state.marketFilter);
      showToast('已开启全新 4 关实战！');
    });

    var bMore = document.getElementById('btn-open-more');
    if (bMore) bMore.addEventListener('click', function () {
      openMoreDrawer();
    });

    var bGuide = document.getElementById('btn-open-guide');
    if (bGuide) bGuide.addEventListener('click', function () {
      openGuideModal(1);
    });

    /* Academy interactions */
    var lBtns = document.querySelectorAll('[data-lesson]');
    for (i = 0; i < lBtns.length; i++) {
      lBtns[i].addEventListener('click', function () {
        state.academyLesson = this.getAttribute('data-lesson');
        renderApp();
      });
    }
    var bAcadP = document.getElementById('btn-acad-practice');
    if (bAcadP) bAcadP.addEventListener('click', function () {
      state.practiceMotif = this.getAttribute('data-motif') || 'ALL';
      state.practiceMarket = state.practiceMotif === 'bear_l2_short' ? 'GL' : 'ALL';
      state.view = 'practice';
      renderApp();
    });
    bindTermLinks(document.getElementById('acad-gloss-box'));

    /* Profile interactions */
    var tBtns = document.querySelectorAll('[data-train-motif]');
    for (i = 0; i < tBtns.length; i++) {
      tBtns[i].addEventListener('click', function () {
        state.practiceMotif = this.getAttribute('data-train-motif');
        state.practiceMarket = state.practiceMotif === 'bear_l2_short' ? 'GL' : 'ALL';
        state.view = 'practice';
        renderApp();
      });
    }
    var rBtns = document.querySelectorAll('[data-retry-lv]');
    for (i = 0; i < rBtns.length; i++) {
      rBtns[i].addEventListener('click', function () {
        startPracticeLevel(this.getAttribute('data-retry-lv'), false);
      });
    }
    var wpBtns = document.querySelectorAll('[data-wrong-prompt]');
    for (i = 0; i < wpBtns.length; i++) {
      wpBtns[i].addEventListener('click', function () {
        var idx = Number(this.getAttribute('data-wrong-prompt'));
        var item = state.profile.wrongBook[idx];
        if (item && item.prompt) openPromptModal(item.prompt);
      });
    }
    var bClrW = document.getElementById('btn-clear-wrong');
    if (bClrW) bClrW.addEventListener('click', function () {
      state.profile.wrongBook = [];
      saveProfile();
      renderApp();
      showToast('已清空错题本');
    });
  }

  /* Keyboard shortcuts for Desktop Play */
  window.addEventListener('keydown', function (e) {
    if (state.view !== 'arena' || !state.session) return;
    var anyOpen = document.querySelector('dialog.pa-dialog[open]');
    if (anyOpen) return;
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space') {
      e.preventDefault();
      handleConfirmOrNext();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      setPendingWeightFromUi(state.session.level.pendingWeight + 0.1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      setPendingWeightFromUi(state.session.level.pendingWeight - 0.1);
    }
  });

  window.addEventListener('resize', function () {
    if (mainChart) mainChart.resize();
    if (reviewChart) reviewChart.resize();
    renderTutorialOverlay();
  });

  /* ------------------------------------------------------------- 3-Step Feature Discovery Guide Modal */
  function openGuideModal(startStep) {
    var dlg = document.getElementById('dlg-guide');
    if (!dlg) return;
    var step = startStep || 1;

    function finishGuide() {
      if (!state.profile.seenGuide) {
        state.profile.seenGuide = true;
        saveProfile();
      }
      closeDialogEl(dlg);
    }

    function renderStep() {
      var tabs = [
        { id: 1, t: '① 怎么打' },
        { id: 2, t: '② 盘中工具' },
        { id: 3, t: '③ 复盘与进阶' },
      ];
      var bodyHtml = '';
      if (step === 1) {
        bodyHtml =
          '<div class="guide-item"><div class="guide-ic">📊</div><div><div class="guide-item-title">60 根真实历史裸 K，盲打 15 个交易日</div><div class="guide-item-desc">每局隐藏股名与日期，从 T0 起连打 15 天。结束后揭晓真实股票与完整走势。</div></div></div>' +
          '<div class="guide-item"><div class="guide-ic">🎛️</div><div><div class="guide-item-title">10% 精细调仓，支持美股 T+0 做空</div><div class="guide-item-desc">拖动下方滑块或点仓位档位即可调仓；切到美股/ETF 专场可负仓位做空反手。</div></div></div>' +
          '<div class="guide-item"><div class="guide-ic">⚡</div><div><div class="guide-item-title">确认即同拍亮牌 · 看准可「快进3日」</div><div class="guide-item-desc">点「确认」立刻同时亮出你与 AI 的仓位并推下一棒；趋势明朗时可点右侧「快进3日」提速。</div></div></div>';
      } else if (step === 2) {
        bodyHtml =
          '<div class="guide-item"><div class="guide-ic">✏️</div><div><div class="guide-item-title">「画线」自动磁吸，赛后系统批改</div><div class="guide-item-desc">点图表右上角「画线」，可画水平关键位、趋势斜线和防守止损线，赛后第 1 帧会自动核对你画得准不准。</div></div></div>' +
          '<div class="guide-item"><div class="guide-ic">📈</div><div><div class="guide-item-title">点左上角「沪深300 / SPY」叠大盘</div><div class="guide-item-desc">主图左上角实时显示同期沪深300 / SPY 点位与涨跌，轻点一下即可把大盘曲线叠到图上对照强弱。</div></div></div>' +
          '<div class="guide-item"><div class="guide-ic">🎯</div><div><div class="guide-item-title">「盘前打卡」与顶栏市场/配色切换</div><div class="guide-item-desc">开局点顶部「盘前打卡」盲猜形态验眼力；顶栏随时切「全市场 / A股 / 美股」及「红涨 / 绿涨」。</div></div></div>';
      } else {
        bodyHtml =
          '<div class="guide-item"><div class="guide-ic">🔍</div><div><div class="guide-item-title">赛后 4 帧复盘：点 K 线可逐日对账</div><div class="guide-item-desc">打完 15 日自动进入复盘：第 3 帧直接点图上任意 K 线或下方日期格，就能看当天你与 AI 的仓位胜负。</div></div></div>' +
          '<div class="guide-item"><div class="guide-ic">💡</div><div><div class="guide-item-title">蓝色虚线术语可点 · 支持「问AI深拆」</div><div class="guide-item-desc">复盘里带蓝虚线的术语都能直接点开看 3 秒图解；点「问AI深拆」可一键复制提示词发给外部大模型深聊。</div></div></div>' +
          '<div class="guide-item"><div class="guide-ic">🗂️</div><div><div class="guide-item-title">底部「题库 / 学堂 / 档案」别漏掉</div><div class="guide-item-desc">「题库」支持按形态专练并开「陪跑提示」；「学堂」含 6 讲与 28 词图解；「档案」自动沉淀错题重练。</div></div></div>';
      }

      dlg.innerHTML =
        '<div class="guide-sheet">' +
          '<div class="guide-head">' +
            '<div style="display:flex;justify-content:space-between;align-items:center">' +
              '<h2 id="dlg-guide-title" style="font-size:15.5px;font-weight:800;margin:0">实战台 10 秒上手指南</h2>' +
              '<span style="font-size:11px;opacity:0.78">随时点顶栏 ? 重看</span>' +
            '</div>' +
            '<div style="font-size:11.5px;opacity:0.86;margin-top:4px">快速找到画线批改、大盘叠线、盘前打卡和赛后复盘入口</div>' +
          '</div>' +
          '<div class="guide-tabs">' +
            tabs.map(function (tb) {
              return '<button type="button" class="guide-tab' + (step === tb.id ? ' active' : '') + '" data-gstep="' + tb.id + '">' + tb.t + '</button>';
            }).join('') +
          '</div>' +
          '<div class="guide-body">' + bodyHtml + '</div>' +
          '<div class="guide-foot">' +
            '<button type="button" class="btn btn-secondary btn-sm" id="btn-guide-skip">跳过</button>' +
            '<div style="display:flex;align-items:center">' +
              (step > 1 ? '<button type="button" class="btn btn-secondary btn-sm" id="btn-guide-prev" style="margin-right:6px">上一步</button>' : '') +
              (step < 3
                ? '<button type="button" class="btn btn-primary btn-sm" id="btn-guide-next">下一步 (' + step + '/3)</button>'
                : '<button type="button" class="btn btn-primary btn-sm" id="btn-guide-done">开始实战 →</button>') +
            '</div>' +
          '</div>' +
        '</div>';

      var tBtns = dlg.querySelectorAll('[data-gstep]');
      for (var i = 0; i < tBtns.length; i++) {
        tBtns[i].addEventListener('click', function () {
          step = Number(this.getAttribute('data-gstep'));
          renderStep();
        });
      }
      var bSkip = dlg.querySelector('#btn-guide-skip');
      var bPrev = dlg.querySelector('#btn-guide-prev');
      var bNext = dlg.querySelector('#btn-guide-next');
      var bDone = dlg.querySelector('#btn-guide-done');
      if (bSkip) bSkip.addEventListener('click', finishGuide);
      if (bPrev) bPrev.addEventListener('click', function () { step = Math.max(1, step - 1); renderStep(); });
      if (bNext) bNext.addEventListener('click', function () { step = Math.min(3, step + 1); renderStep(); });
      if (bDone) bDone.addEventListener('click', finishGuide);
    }

    renderStep();
    attachLightDismiss(dlg, true);
    dlg.addEventListener('close', function () {
      if (!state.profile.seenGuide) {
        state.profile.seenGuide = true;
        saveProfile();
      }
    }, { once: true });
    openDialogEl(dlg);
  }

  /* ------------------------------------------------------------- Bootstrap */
  async function boot() {
    var statusEl = document.getElementById('boot-status');
    try {
      if (window.PA_XHS) window.PA_XHS.initEnvironment();
      if (!window.PA_MODEL || !window.PA_LEVELS || !window.PA_ENGINE) {
        throw new Error('数据模块未完整载入');
      }
      await loadProfile();
      applyPaletteClass();
      if (!state.profile.seenGuide && state.profile.played === 0) {
        startTutorialLevel();
      } else {
        renderApp();
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = '载入失败：' + (err && err.message ? err.message : '未知错误') + '，请退出后重新打开。';
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
}());
