/* PA-Arena v3 · 3:4 High-DPI Xiaohongshu Battle Report Poster Canvas Generator (ES2017) */
(function () {
  'use strict';

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function spct(v) {
    var n = Number(v) || 0;
    return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n * 100).toFixed(2) + '%';
  }

  function generateBattlePoster(payload) {
    /* 3:4 Portrait Canvas (900 x 1200) optimized for Xiaohongshu Notes */
    var W = 900;
    var H = 1200;
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');

    /* Clean luxury light financial paper canvas */
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#F5F7FB');
    bg.addColorStop(1, '#EBF0F8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    /* Subtle top Klein blue header card */
    roundRect(ctx, 44, 44, W - 88, 250, 28);
    var headGrad = ctx.createLinearGradient(44, 44, W - 44, 294);
    headGrad.addColorStop(0, '#121B2E');
    headGrad.addColorStop(1, '#1E2D4D');
    ctx.fillStyle = headGrad;
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '600 22px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText('K线价格行为实战台 · 真实裸K盲测战报', 82, 102);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '700 46px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(payload.rank || '价格行为实战家', 82, 170);

    var pRetV = payload.playerRet || 0;
    var aRetV = payload.aiRet || 0;
    var hasBench = typeof payload.benchRet === 'number';
    var bRetV = hasBench ? payload.benchRet : 0;
    var beatAi = pRetV >= aRetV - 0.0015;
    var tier = payload.tier || '';
    var pillTxt = tier === 'double_win'
      ? '🏆 双重完胜 · 节奏达标且击败 AI！'
      : (tier === 'solid_win'
          ? '🎯 实战过关 · 稳健跑出正表现'
          : (tier === 'beat_ai'
              ? '⚡ 人机对决胜出 · 击败同台 AI'
              : (tier === 'safe_hold'
                  ? '🛡️ 稳健守住本金 · 风控自律'
                  : (pRetV >= 0 && beatAi ? '🏆 稳健盈利并击败 AI' : '📌 明盘复盘 · 磨炼盘感'))));
    ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
    var pillW = Math.ceil(ctx.measureText(pillTxt).width) + 42;
    roundRect(ctx, 82, 200, pillW, 48, 24);
    ctx.fillStyle = (tier === 'double_win' || (pRetV >= 0 && beatAi)) ? 'rgba(16,185,129,0.28)' : ((tier === 'solid_win' || tier === 'beat_ai' || tier === 'safe_hold') ? 'rgba(37,70,232,0.28)' : 'rgba(217,119,6,0.25)');
    ctx.fill();
    ctx.fillStyle = (tier === 'double_win' || (pRetV >= 0 && beatAi)) ? '#6EE7B7' : ((tier === 'solid_win' || tier === 'beat_ai' || tier === 'safe_hold') ? '#BFDBFE' : '#FCD34D');
    ctx.fillText(pillTxt, 102, 232);

    /* Right side mode pill */
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '500 20px "SF Mono", Menlo, monospace';
    ctx.fillText(payload.subtitle || '真实历史裸K · 10%自由调仓', W - 82, 102);
    ctx.textAlign = 'left';

    /* Main KPI comparison card */
    roundRect(ctx, 44, 322, W - 88, 224, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    var cols = [
      { lbl: '你的盲盘收益', val: spct(pRetV), sub: '终值 ' + Math.round(payload.playerEquity || 100000).toLocaleString('zh-CN'), col: pRetV >= 0 ? '#E13B3B' : '#0D9D6E' },
      { lbl: payload.benchLabel || '标的15日涨跌', val: spct(bRetV), sub: '客观行情背景', col: '#475569' },
      { lbl: 'AI 盲盘参照', val: spct(aRetV), sub: '人机差值 ' + spct(pRetV - aRetV), col: '#D97706' },
    ];
    for (var i = 0; i < 3; i++) {
      var cx = 82 + i * 268;
      ctx.fillStyle = '#64748B';
      ctx.font = '600 20px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(cols[i].lbl, cx, 380);
      ctx.fillStyle = cols[i].col;
      ctx.font = '700 44px "SF Mono", Menlo, Consolas, monospace';
      ctx.fillText(cols[i].val, cx, 446);
      ctx.fillStyle = '#94A3B8';
      ctx.font = '500 19px "SF Mono", Menlo, monospace';
      ctx.fillText(cols[i].sub, cx, 496);
    }

    /* Level breakdown card */
    roundRect(ctx, 44, 574, W - 88, 430, 24);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 24px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('对决明牌战绩拆解', 82, 628);

    var details = (payload.details || []).slice(0, 4);
    var rowY = 668;
    for (var j = 0; j < details.length; j++) {
      var it = details[j];
      roundRect(ctx, 76, rowY, W - 152, 74, 14);
      ctx.fillStyle = '#F8FAFC';
      ctx.fill();
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 22px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText((j + 1) + '. ' + it.name + ' (' + it.code + ')', 98, rowY + 30);
      ctx.fillStyle = '#64748B';
      ctx.font = '500 18px -apple-system, "PingFang SC", sans-serif';
      ctx.fillText(it.date + ' · ' + it.motifCn + ' · ' + it.mktCn, 98, rowY + 57);

      ctx.textAlign = 'right';
      ctx.fillStyle = it.pRet >= 0 ? '#E13B3B' : '#0D9D6E';
      ctx.font = '700 24px "SF Mono", Menlo, monospace';
      ctx.fillText('你 ' + spct(it.pRet), W - 98, rowY + 32);
      ctx.fillStyle = '#B45309';
      ctx.font = '600 18px "SF Mono", Menlo, monospace';
      ctx.fillText('AI ' + spct(it.aRet), W - 98, rowY + 57);
      ctx.textAlign = 'left';
      rowY += 86;
    }

    /* Footer takeaway & disclaimer (auto-wrapped cleanly inside card!) */
    roundRect(ctx, 44, 1024, W - 88, 134, 20);
    ctx.fillStyle = '#EFF3FF';
    ctx.fill();
    ctx.fillStyle = '#1E3A8A';
    ctx.font = '700 20px -apple-system, "PingFang SC", sans-serif';
    var tkRaw = '实战铁律：' + (payload.takeaway || 'T0 只是交易假设，T+1/T+2 的跟随确认与前提证伪才是裁判。');
    var line1 = tkRaw.slice(0, 32);
    var line2 = tkRaw.length > 32 ? tkRaw.slice(32, 62) + (tkRaw.length > 62 ? '…' : '') : '';
    ctx.fillText(line1, 74, 1064);
    if (line2) ctx.fillText(line2, 74, 1094);
    ctx.fillStyle = '#64748B';
    ctx.font = '500 17px -apple-system, "PingFang SC", sans-serif';
    ctx.fillText('历史真实行情价格行为盘感练习，不构成任何投资建议', 74, 1134);

    return canvas.toDataURL('image/png');
  }

  window.PA_POSTER = {
    generateBattlePoster: generateBattlePoster,
  };
}());
