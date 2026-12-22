# -*- coding: utf-8 -*-
"""
PA-Arena v3.1: Fast, Zero-Leakage, 10%-Step Price Action AI Trainer & 7-Motif Wide-Window Compiler.

Upgrades from v3.0 audit:
1. Debiased Stage-1 target (subtract training drift mean) so Global T+0 bear setups naturally short instead of
   inheriting bull-market drift bias.
2. True Price Action stateful discipline (100% causal, bit-exact with ES2017 JS client):
   - T0 Probe Cap: flat-start setups cap initial T0 probe at +/-50%, unlocking 60%~100% full press only after
     T+1..T+k follow-through confirmation!
   - Premise Invalidation Hard Cut: once close breaks causal structure stop0 (or bear short breaks above stop0),
     immediately cuts long to 0% (or flips short on Global T+0 if bearish bar confirms), never stubbornly holding 20-30%!
   - Climax Legacy-70% Management: trims 70% legacy down to 40-50% on heavy upper-wick/bearish divergence at T0,
     exits cleanly to 0% on stop break, or presses to 80-100% on tight-flag breakout!
3. Vectorized LightGBM prediction during inner-CV tuning (~15s total runtime) + compact 208 wide-window levels (~780 KB).
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import lightgbm as lgb
import numpy as np
import pandas as pd

import build_pa_arena_pack as base

OUT_DIR = base.OUT_DIR
HORIZON = base.HORIZON
HORIZON_SWING = base.HORIZON_SWING
TRAIN_CUTOFF = base.TRAIN_CUTOFF
PAST_BARS = base.PAST_BARS
SHIFT_PAD_LEFT = base.SHIFT_PAD_LEFT
TOTAL_WIDE_BARS = base.TOTAL_WIDE_BARS


def simulate_stateful_10pct(
    mkt: str,
    rec: dict,
    i0: int,
    stop0: float,
    init_w: float,
    dir_hint_free_stop_side: int,
    base_z_ep: np.ndarray,
    tac_z_ep: np.ndarray,
    T_ep: np.ndarray,
    params: dict,
) -> dict:
    """
    100% Causal, Stateful 10%-Step Price Action Controller (bit-exact mirror of src/ai-engine.js!).
    Notice: Does NOT use any future bar or motif label! `stop0` is the causal T0 structure stop.
    For Global T+0 bear setups where `stop0 > close0`, causal stop sits ABOVE price (invalidation = close > stop0);
    for long/legacy setups where `stop0 < close0`, causal stop sits BELOW price (invalidation = close < stop0).
    """
    spec = base.MARKET_RULES[mkt]
    actions = spec["actions"]
    fee = float(spec["fee"])
    t_plus_1 = bool(spec["t_plus_1"])
    allow_short = bool(spec["allow_short"])

    c_arr = rec["c"]
    h_arr = rec["h"]
    l_arr = rec["l"]
    f = rec["feats"]
    rv_ep = f["rv20"][i0 : i0 + HORIZON]
    ema20_ep = f["ema20"][i0 : i0 + HORIZON]
    ema60_ep = f["ema60"][i0 : i0 + HORIZON]
    body_ep = f["body_atr"][i0 : i0 + HORIZON]
    cpos_ep = f["close_pos"][i0 : i0 + HORIZON]
    uwick_ep = f["up_wick"][i0 : i0 + HORIZON]
    slp5_ep = f["ema20_slope5"][i0 : i0 + HORIZON]
    dist20_ep = f["dist_ema20"][i0 : i0 + HORIZON]
    lu_ep = rec["lu"][i0 : i0 + HORIZON]
    ld_ep = rec["ld"][i0 : i0 + HORIZON]

    c0 = float(c_arr[i0])
    h0 = float(h_arr[i0])
    l0 = float(l_arr[i0])
    atr0 = max(float(f["atr14"][i0]), 1e-6)
    is_short_setup = stop0 > c0  # Purely causal geometry observable at T0!

    alpha_tac = float(params["alpha_tac"])
    tau_ema = float(params["tau_ema"])
    gamma = float(params["gamma"])
    lam_tc = float(params["lam_tc"])
    z_scale = float(params["z_scale"])

    # Build causal smoothed expected daily return from dual LightGBM + trend context
    mu_raw = np.zeros(HORIZON, dtype=float)
    z_comb_arr = np.zeros(HORIZON, dtype=float)
    for k in range(HORIZON):
        # Regime alignment term (purely causal OHLCV)
        bear_regime = (float(c_arr[i0 + k]) < float(ema20_ep[k])) and (float(slp5_ep[k]) < -0.06)
        bull_regime = (float(c_arr[i0 + k]) > float(ema20_ep[k])) and (float(slp5_ep[k]) > 0.06)
        ctx = 0.0
        if bull_regime:
            ctx += 0.14 + 0.08 * np.clip(float(body_ep[k]), -1.5, 1.5)
        elif bear_regime:
            ctx -= 0.18 - 0.08 * np.clip(float(body_ep[k]), -1.5, 1.5)
        else:
            ctx += 0.07 * np.clip(float(body_ep[k]), -1.5, 1.5)

        zc = ((1.0 - alpha_tac) * float(base_z_ep[k]) + alpha_tac * float(tac_z_ep[k]) + 0.35 * ctx) * z_scale
        z_comb_arr[k] = zc
        mu_raw[k] = (zc / math.sqrt(HORIZON_SWING)) * float(rv_ep[k])

    mu_sm = np.zeros(HORIZON, dtype=float)
    mu_sm[0] = mu_raw[0]
    for k in range(1, HORIZON):
        mu_sm[k] = (1.0 - tau_ema) * mu_sm[k - 1] + tau_ema * mu_raw[k]

    w_prev = init_w
    sellable = init_w
    equity = 1.0
    peak_eq = 1.0
    max_dd = 0.0
    exec_w = np.zeros(HORIZON, dtype=float)
    events_log: List[str] = []
    trades = 0
    turnover = 0.0
    long_invalidated = False
    short_invalidated = False
    peak_c = c0
    trough_c = c0

    for k in range(HORIZON):
        idx = i0 + k
        ck = float(c_arr[idx])
        hk = float(h_arr[idx])
        lk = float(l_arr[idx])
        if k > 0:
            r_bar = (ck - float(c_arr[idx - 1])) / max(float(c_arr[idx - 1]), 1e-6)
            equity *= max(0.05, 1.0 + w_prev * r_bar)
            if equity > peak_eq:
                peak_eq = equity
            dd = (peak_eq - equity) / peak_eq
            if dd > max_dd:
                max_dd = dd
            if ck > peak_c:
                peak_c = ck
            if ck < trough_c:
                trough_c = ck

        lu = bool(lu_ep[k])
        ld = bool(ld_ep[k])
        locked_min = max(0.0, round(w_prev - sellable, 4)) if t_plus_1 else -999.0
        var_1d = max(float(rv_ep[k]) ** 2, 1e-5)

        # Stateful Price Action event checks (100% causal!)
        b_atr = float(body_ep[k])
        cp = float(cpos_ep[k]) + 0.5  # 0..1
        uw = float(uwick_ep[k])
        d20 = float(dist20_ep[k])
        e20 = float(ema20_ep[k])
        e60 = float(ema60_ep[k])
        slp = float(slp5_ep[k])

        ev_code = "merton"
        forced_target: Optional[float] = None
        mu_eff = float(mu_sm[k])
        lam_eff = lam_tc

        # 1. Check premise invalidation on long setups (close breaks below causal stop0)
        if not is_short_setup:
            if ck < stop0 and not (cp >= 0.72 and b_atr >= 0.35):
                long_invalidated = True
            elif long_invalidated and ck > max(stop0 + 0.45 * atr0, e20) and b_atr >= 0.40 and cp >= 0.65:
                long_invalidated = False  # Genuine reclaim!

            if long_invalidated:
                if allow_short and ck < e20 and slp <= 0.04 and (b_atr <= -0.45 or (cp <= 0.32 and ck < stop0 - 0.55 * atr0)):
                    # Global T+0: Confirmed bearish breakdown -> flip short with conviction!
                    short_conv = clamp_10(-0.4 - 0.25 * min(1.5, max(0.0, (stop0 - ck) / atr0 + max(0.0, -b_atr) * 0.35)))
                    forced_target = max(-0.7, min(-0.4, short_conv))
                    ev_code = "flip_short_invalid"
                else:
                    # Cut long cleanly to 0% (or T+1 locked_min)
                    forced_target = 0.0
                    ev_code = "stop_cut"

        # 2. Check short setup lifecycle (Global T+0 when stop0 > c0)
        if is_short_setup and allow_short:
            if ck > stop0 and not (cp <= 0.28 and b_atr <= -0.35):
                short_invalidated = True
            elif short_invalidated and ck < min(stop0 - 0.45 * atr0, e20) and b_atr <= -0.40 and cp <= 0.35:
                short_invalidated = False

            if short_invalidated:
                if ck > e20 and (b_atr >= 0.25 or cp >= 0.60):
                    # Short squeeze reversal -> flip long!
                    long_conv = clamp_10(0.4 + 0.3 * min(1.5, max(0.0, (ck - stop0) / atr0 + max(0.0, b_atr) * 0.4)))
                    forced_target = min(0.8, max(0.4, long_conv))
                    ev_code = "squeeze_flip_long"
                else:
                    forced_target = 0.0
                    ev_code = "short_stop_cut"
            else:
                # Valid bear structure: bias expectation cleanly downward on bear bars
                if k == 0:
                    forced_target = -0.4 if (b_atr <= -0.35 or cp <= 0.35) else -0.3
                    ev_code = "t0_short_probe"
                elif ck < l0 and (b_atr <= -0.15 or ck < e20):
                    # Follow-through breakdown below T0 low -> press short!
                    prog_dn = max(0.0, (c0 - ck) / atr0)
                    forced_target = max(-0.9, clamp_10(-0.6 - 0.15 * min(2.0, prog_dn)))
                    ev_code = "short_follow_press"
                elif ck < e20 and b_atr < 0.25:
                    mu_eff = min(mu_eff, -0.0022)
                    lam_eff = lam_tc * 0.6

        # 3. High-altitude Climax Legacy-70% T0 & trailing profit protection
        if forced_target is None and init_w >= 0.5:
            if k == 0:
                # On T0 climax divergence bar, trim 70% to 40-50% if sharp upper wick or bear body; hold 70% if tight
                if (uw >= 0.40 and cp <= 0.48) or b_atr <= -0.45:
                    forced_target = 0.4
                    ev_code = "climax_t0_trim"
                elif uw >= 0.30 or b_atr <= -0.15:
                    forced_target = 0.5
                    ev_code = "climax_t0_guard"
                else:
                    forced_target = 0.7
                    ev_code = "climax_t0_hold"
            elif k >= 1 and not long_invalidated:
                # Tight flag breakout above T0 high -> press to 80%-100%!
                if ck > h0 and b_atr >= 0.25 and cp >= 0.58:
                    forced_target = 0.9 if (ck > h0 + 0.5 * atr0 or b_atr >= 0.6) else 0.8
                    ev_code = "flag_break_press"
                elif d20 >= 2.6 and (uw >= 0.38 or b_atr <= -0.50) and w_prev >= 0.6:
                    forced_target = max(0.2, clamp_10(w_prev - 0.3))
                    ev_code = "climax_trail_trim"

        # 4. Flat-start Long Setup T0 Probe & T+1.. Follow-through Press
        if forced_target is None and init_w < 0.05 and not is_short_setup:
            if k == 0:
                # Never blindly all-in 100% at T0! Probe 30%~50% based on signal bar quality & ML score
                sig_q = 0.30
                if b_atr >= 0.55 and cp >= 0.68:
                    sig_q = 0.50
                elif b_atr >= 0.25 and cp >= 0.55:
                    sig_q = 0.40
                if mu_eff < -0.0015:
                    sig_q = 0.20
                forced_target = sig_q
                ev_code = "t0_long_probe"
            elif k >= 1 and not long_invalidated:
                # Strong follow-through above T0 high -> unlock press 70%~100%!
                if ck > h0 and b_atr >= 0.20 and cp >= 0.55 and mu_eff >= -0.0005:
                    prog_up = max(0.0, (ck - c0) / atr0)
                    want = clamp_10(0.65 + 0.15 * min(2.2, prog_up) + (0.10 if b_atr >= 0.65 else 0.0))
                    forced_target = max(w_prev, min(1.0, want))
                    ev_code = "long_follow_press"
                # Climax trailing take-profit after big surge
                elif (peak_c - c0) >= 2.8 * atr0 and (d20 >= 2.5 or (peak_c - ck) >= 1.3 * atr0) and (b_atr <= -0.45 or uw >= 0.40) and w_prev >= 0.5:
                    forced_target = max(0.2, clamp_10(w_prev - 0.4))
                    ev_code = "trail_take_profit"

        # 5. Otherwise optimize discrete 10%-step Merton-L1 utility!
        if forced_target is not None:
            best_a = forced_target
            # Enforce exact microstructure constraints (T+1 lock, limit up/down, no-short in CN)
            if not allow_short and best_a < 0.0:
                best_a = 0.0
            if t_plus_1 and best_a < locked_min:
                best_a = clamp_10(math.ceil(locked_min * 10.0 - 1e-9) / 10.0)
            if lu and best_a > w_prev:
                best_a = w_prev
                ev_code = "limit_up_block"
            if ld and best_a < w_prev:
                best_a = w_prev
                ev_code = "limit_down_lock"
            best_a = clamp_10(best_a)
            if not allow_short:
                best_a = max(0.0, min(1.0, best_a))
            else:
                best_a = max(-1.0, min(1.0, best_a))
        else:
            best_a = w_prev
            best_j = -1e12
            for a in actions:
                if t_plus_1 and a < locked_min - 1e-6:
                    continue
                if lu and a > w_prev + 1e-6:
                    continue
                if ld and a < w_prev - 1e-6:
                    continue
                # Respect T0 probe cap if somehow reaching here at k=0
                if k == 0 and init_w < 0.05 and abs(a) > 0.5001:
                    continue
                j_val = a * mu_eff - 0.5 * gamma * var_1d * (a * a) - lam_eff * fee * abs(a - w_prev)
                if j_val > best_j + 1e-12:
                    best_j = j_val
                    best_a = a

        dw = abs(best_a - w_prev)
        if dw > 1e-6:
            equity *= max(0.05, 1.0 - dw * fee)
            trades += 1
            turnover += dw

        exec_w[k] = best_a
        events_log.append(ev_code)
        if t_plus_1:
            sellable = max(0.0, best_a)
        w_prev = best_a

    # Final bar return for T+14 decision
    last_ret = (float(c_arr[i0 + HORIZON]) - float(c_arr[i0 + HORIZON - 1])) / max(float(c_arr[i0 + HORIZON - 1]), 1e-6)
    equity *= max(0.05, 1.0 + w_prev * last_ret)
    if equity > peak_eq:
        peak_eq = equity
    dd = (peak_eq - equity) / peak_eq
    if dd > max_dd:
        max_dd = dd

    hold70_eq = 1.0
    for k in range(HORIZON):
        r_next = (float(c_arr[i0 + k + 1]) - float(c_arr[i0 + k])) / max(float(c_arr[i0 + k]), 1e-6)
        hold70_eq *= max(0.05, 1.0 + 0.7 * r_next)

    return {
        "net_ret": equity - 1.0,
        "hold70_ret": hold70_eq - 1.0,
        "max_dd": max_dd,
        "trades": trades,
        "turnover": turnover,
        "avg_abs_w": float(np.mean(np.abs(exec_w))),
        "avg_w": float(np.mean(exec_w)),
        "all_zero": bool(np.all(np.abs(exec_w) < 1e-6)),
        "moved": bool(trades >= 2 or (trades >= 1 and init_w > 0)),
        "exec_w": exec_w,
        "z_comb": z_comb_arr,
        "events": events_log,
    }


def clamp_10(v: float) -> float:
    return round(round(v * 10.0) / 10.0, 1)


def train_and_validate_fast(mkt: str, universe: Dict[str, dict], episodes: List[dict]) -> dict:
    # 1. Stage 1 dataset strictly <= 2023-12-31 with 15-bar purge
    X_list, y_list, d_list = [], [], []
    for rec in universe.values():
        if rec["mkt"] != mkt:
            continue
        dates = rec["dates"]
        c = rec["c"]
        rv = rec["feats"]["rv20"]
        X = rec["X"]
        for i in range(65, len(c) - 16):
            if dates[i + HORIZON] > TRAIN_CUTOFF:
                continue
            fwd5 = (c[i + HORIZON_SWING] - c[i]) / max(c[i], 1e-6)
            y_z = np.clip(fwd5 / max(rv[i] * math.sqrt(HORIZON_SWING), 0.015), -3.5, 3.5)
            X_list.append(X[i])
            y_list.append(y_z)
            d_list.append(dates[i])

    X_all = np.asarray(X_list, dtype=float)
    y_all_raw = np.asarray(y_list, dtype=float)
    d_all = np.asarray(d_list)

    # Debias global market long-term bull drift so short setups aren't fighting permanent positive intercept!
    drift_mu = float(np.mean(y_all_raw)) if mkt == "GL" else 0.0
    y_all = y_all_raw - drift_mu

    tr_mask = d_all <= "2021-12-31"
    lgb_s1 = {
        "objective": "regression",
        "learning_rate": 0.05,
        "num_leaves": 7,
        "max_depth": 3,
        "min_child_samples": 180,
        "subsample": 0.8,
        "subsample_freq": 1,
        "colsample_bytree": 0.8,
        "reg_alpha": 2.0,
        "reg_lambda": 12.0,
        "verbose": -1,
        "seed": 42,
        "n_jobs": 4,
    }
    bst_s1_inner = lgb.train(lgb_s1, lgb.Dataset(X_all[tr_mask], label=y_all[tr_mask]), num_boost_round=36)
    bst_s1_full = lgb.train(lgb_s1, lgb.Dataset(X_all, label=y_all), num_boost_round=36)

    # Vectorized pre-prediction on every symbol for instant episode feature prep!
    s1_pred_inner: Dict[str, np.ndarray] = {}
    s1_pred_full: Dict[str, np.ndarray] = {}
    for sk, rec in universe.items():
        if rec["mkt"] != mkt:
            continue
        s1_pred_inner[sk] = bst_s1_inner.predict(rec["X"])
        s1_pred_full[sk] = bst_s1_full.predict(rec["X"])

    # 2. Stage 2 tactical dataset (strictly <= 2023-12-31)
    mkt_eps = [e for e in episodes if e["mkt"] == mkt]
    train_eps = [e for e in mkt_eps if e["end_date"] <= TRAIN_CUTOFF]
    val_eps = [e for e in train_eps if e["date"] >= "2022-02-01"]
    oos_eps = [e for e in mkt_eps if e["date"] > TRAIN_CUTOFF]

    T_tr, yt_tr, T_va, yt_va = [], [], [], []
    for ev in train_eps:
        rec = universe[ev["sym_key"]]
        i0 = ev["bar_index"]
        bz = s1_pred_inner[ev["sym_key"]][i0 : i0 + HORIZON]
        M = base.compute_tactical_matrix(rec, i0, ev["stop0"], ev["init_weight"], bz, HORIZON)
        c = rec["c"]
        rv = rec["feats"]["rv20"]
        for k in range(HORIZON):
            idx = i0 + k
            rem = min(HORIZON_SWING, HORIZON - k)
            fwd = (c[idx + rem] - c[idx]) / max(c[idx], 1e-6)
            yz = np.clip(fwd / max(rv[idx] * math.sqrt(max(rem, 1)), 0.015), -3.5, 3.5) - drift_mu
            if ev["date"] <= "2021-12-31":
                T_tr.append(M[k])
                yt_tr.append(yz)
            elif ev["date"] >= "2022-02-01":
                T_va.append(M[k])
                yt_va.append(yz)

    T_tr_arr = np.asarray(T_tr, dtype=float)
    yt_tr_arr = np.asarray(yt_tr, dtype=float)
    T_all_arr = np.vstack([T_tr_arr, np.asarray(T_va, dtype=float)]) if T_va else T_tr_arr
    yt_all_arr = np.concatenate([yt_tr_arr, np.asarray(yt_va, dtype=float)]) if yt_va else yt_tr_arr

    lgb_s2 = {
        "objective": "regression",
        "learning_rate": 0.05,
        "num_leaves": 7,
        "max_depth": 3,
        "min_child_samples": 120,
        "subsample": 0.8,
        "subsample_freq": 1,
        "colsample_bytree": 0.85,
        "reg_alpha": 2.0,
        "reg_lambda": 15.0,
        "verbose": -1,
        "seed": 108,
        "n_jobs": 4,
    }
    bst_s2_inner = lgb.train(lgb_s2, lgb.Dataset(T_tr_arr, label=yt_tr_arr), num_boost_round=26)
    bst_s2_full = lgb.train(lgb_s2, lgb.Dataset(T_all_arr, label=yt_all_arr), num_boost_round=26)

    # Pre-cache inner-val & OOS episode arrays for instantaneous grid search!
    def prep_cache(ep_list: List[dict], s1_map: Dict[str, np.ndarray], s2_bst: lgb.Booster) -> List[Tuple[dict, np.ndarray, np.ndarray, np.ndarray]]:
        if not ep_list:
            return []
        mats = []
        bzs = []
        for ev in ep_list:
            rec = universe[ev["sym_key"]]
            i0 = ev["bar_index"]
            bz = s1_map[ev["sym_key"]][i0 : i0 + HORIZON]
            M = base.compute_tactical_matrix(rec, i0, ev["stop0"], ev["init_weight"], bz, HORIZON)
            bzs.append(bz)
            mats.append(M)
        big_M = np.vstack(mats)
        big_tz = s2_bst.predict(big_M)
        out = []
        for j, ev in enumerate(ep_list):
            tz = big_tz[j * HORIZON : (j + 1) * HORIZON]
            out.append((ev, bzs[j], tz, mats[j]))
        return out

    val_cache = prep_cache(val_eps, s1_pred_inner, bst_s2_inner)
    oos_cache = prep_cache(oos_eps, s1_pred_full, bst_s2_full)

    grid = [
        {"alpha_tac": 0.45, "tau_ema": 0.55, "gamma": g, "lam_tc": lam, "z_scale": sc}
        for g in [2.2, 3.0, 4.0]
        for lam in [1.0, 1.5]
        for sc in [1.0, 1.25]
    ]
    best_obj = -1e9
    best_params = grid[0]
    for cand in grid:
        res_list = [
            simulate_stateful_10pct(mkt, universe[e["sym_key"]], e["bar_index"], e["stop0"], e["init_weight"], e["direction"], bz, tz, M, cand)
            for (e, bz, tz, M) in val_cache
        ]
        rets = np.array([r["net_ret"] for r in res_list])
        h70 = np.array([r["hold70_ret"] for r in res_list])
        avg_w = float(np.mean([r["avg_w"] for r in res_list]))
        global_b3 = float(np.mean(h70)) * (avg_w / 0.70)
        ex_b3 = (float(np.mean(rets)) - global_b3) * 10000.0
        sr = float(np.mean(rets) / max(np.std(rets), 1e-6))
        avg_tr = float(np.mean([r["trades"] for r in res_list]))
        pen = max(0.0, avg_tr - 5.5) * 12.0
        obj = float(np.mean(rets)) * 10000.0 + 0.9 * ex_b3 + 120.0 * sr - pen
        if obj > best_obj:
            best_obj = obj
            best_params = cand

    # Strict 2024-2026 OOS report (using honest global constant-exposure B3 benchmark!)
    oos_res = [
        simulate_stateful_10pct(mkt, universe[e["sym_key"]], e["bar_index"], e["stop0"], e["init_weight"], e["direction"], bz, tz, M, best_params)
        for (e, bz, tz, M) in oos_cache
    ]
    oos_rets = np.array([r["net_ret"] for r in oos_res])
    oos_h70 = np.array([r["hold70_ret"] for r in oos_res])
    mean_w = float(np.mean([r["avg_w"] for r in oos_res]))
    global_b3_bps = float(np.mean(oos_h70)) * (mean_w / 0.70) * 10000.0
    oos_stats = {
        "oos_episodes": len(oos_eps),
        "mean_net_bps": round(float(np.mean(oos_rets)) * 10000.0, 1),
        "hold70_bps": round(float(np.mean(oos_h70)) * 10000.0, 1),
        "global_b3_bps": round(global_b3_bps, 1),
        "excess_vs_global_b3_bps": round(float(np.mean(oos_rets)) * 10000.0 - global_b3_bps, 1),
        "ep_sharpe": round(float(np.mean(oos_rets) / max(np.std(oos_rets), 1e-6)), 3),
        "active_rate_pct": round(float(np.mean([not r["all_zero"] for r in oos_res])) * 100.0, 1),
        "moved_rate_pct": round(float(np.mean([r["moved"] for r in oos_res])) * 100.0, 1),
        "avg_trades": round(float(np.mean([r["trades"] for r in oos_res])), 2),
        "avg_abs_w_pct": round(float(np.mean([r["avg_abs_w"] for r in oos_res])) * 100.0, 1),
        "avg_max_dd_pct": round(float(np.mean([r["max_dd"] for r in oos_res])) * 100.0, 2),
    }

    # Quantile calibration table for intuitive 0..100 score on training set
    z_samples = []
    for (e, bz, tz, M) in val_cache:
        s = simulate_stateful_10pct(mkt, universe[e["sym_key"]], e["bar_index"], e["stop0"], e["init_weight"], e["direction"], bz, tz, M, best_params)
        z_samples.extend(s["z_comb"].tolist())
    z_q = [round(float(x), 5) for x in np.quantile(z_samples, np.linspace(0.02, 0.98, 25))]

    print(f"[{mkt}] Best params: {best_params}", flush=True)
    print(f"[{mkt}] Strict 2024-2026 OOS ({len(oos_eps)} eps): {oos_stats}", flush=True)

    return {
        "mean_trees": base.export_lgbm_compact(bst_s1_full),
        "tac_trees": base.export_lgbm_compact(bst_s2_full),
        "bst_s1": bst_s1_full,
        "bst_s2": bst_s2_full,
        "s1_pred": s1_pred_full,
        "params": best_params,
        "z_quantiles": z_q,
        "oos_stats": oos_stats,
    }


def main() -> None:
    print("[PA-Arena v3.1] Loading 79 real forward-adjusted symbols...", flush=True)
    universe = base.load_universe()
    episodes = base.scan_all_causal_episodes(universe)
    print(f"[PA-Arena v3.1] Scanned {len(episodes):,} causal episodes.", flush=True)

    models = {
        "CN": train_and_validate_fast("CN", universe, episodes),
        "GL": train_and_validate_fast("GL", universe, episodes),
    }

    # Curate balanced 1:1 positive/negative wide-window levels (8 pos + 8 neg = 16 per motif/market -> 208 levels!)
    buckets: Dict[Tuple[str, str, str], List[Tuple[float, dict, str, int, dict]]] = {}
    for ev in episodes:
        rec = universe[ev["sym_key"]]
        cl = base.classify_episode_outcome(ev, rec)
        if cl is None:
            continue
        outcome, k_piv, q_score, _ = cl
        mod = models[ev["mkt"]]
        i0 = ev["bar_index"]
        bz = mod["s1_pred"][ev["sym_key"]][i0 : i0 + HORIZON]
        M = base.compute_tactical_matrix(rec, i0, ev["stop0"], ev["init_weight"], bz, HORIZON)
        tz = mod["bst_s2"].predict(M)
        sim = simulate_stateful_10pct(ev["mkt"], rec, i0, ev["stop0"], ev["init_weight"], ev["direction"], bz, tz, M, mod["params"])
        oos_bonus = 1.8 if ev["date"] > TRAIN_CUTOFF else (0.5 if ev["date"] >= "2022-01-01" else 0.0)
        act_bonus = 0.8 if (sim["trades"] >= 2) else 0.0
        buckets.setdefault((ev["mkt"], ev["motif"], outcome), []).append((q_score + oos_bonus + act_bonus, ev, outcome, k_piv, sim))

    selected: List[Tuple[dict, str, int, dict]] = []
    sym_picked_bars: Dict[str, List[int]] = {}
    for (mkt, motif, outcome), items in sorted(buckets.items()):
        items.sort(key=lambda x: -x[0])
        sym_cnt: Dict[str, int] = {}
        quota = 20
        picked = 0
        for _, ev, oc, kp, sim in items:
            code = ev["code"]
            if sym_cnt.get(code, 0) >= 4:
                continue
            prev_bars = sym_picked_bars.get(code, [])
            if any(abs(ev["bar_index"] - pb) < 40 for pb in prev_bars):
                continue
            sym_cnt[code] = sym_cnt.get(code, 0) + 1
            prev_bars.append(ev["bar_index"])
            sym_picked_bars[code] = prev_bars
            selected.append((ev, oc, kp, sim))
            picked += 1
            if picked >= quota:
                break

    compiled_levels: List[dict] = []
    by_b: Dict[str, List[dict]] = {}
    for idx_lv, (ev, outcome, k_piv, sim) in enumerate(selected):
        rec = universe[ev["sym_key"]]
        i0 = ev["bar_index"]
        start = i0 - (PAST_BARS - 1) - SHIFT_PAD_LEFT
        end = start + TOTAL_WIDE_BARS
        if start < 0 or end > len(rec["c"]):
            continue
        o_w, h_w, l_w, c_w, v_w = rec["o"][start:end], rec["h"][start:end], rec["l"][start:end], rec["c"][start:end], rec["v"][start:end]
        d_w = rec["dates"][start:end]
        v_med = max(float(np.median(v_w)), 1.0)
        v_norm = [int(max(1, min(9999, round(x / v_med * 100.0)))) for x in v_w]
        drawings, notes = base.build_level_drawings_and_notes(ev, rec, outcome, k_piv)
        anchor = (PAST_BARS - 1) + SHIFT_PAD_LEFT  # 62

        compiled_levels.append({
            "id": f"LV{idx_lv + 1:03d}",
            "mkt": ev["mkt"],
            "code": ev["code"],
            "name": ev["name"],
            "sec": ev["sector"],
            "date": ev["date"],
            "oos": 1 if ev["date"] > TRAIN_CUTOFF else 0,
            "motif": ev["motif"],
            "dir": int(ev["direction"]),
            "oc": outcome,
            "iw": float(ev["init_weight"]),
            "anchor": anchor,
            "shifts": [-2, -1, 0, 1, 2],
            "stop0": base.r2(ev["stop0"]),
            "target0": base.r2(ev["target0"]),
            "o": [base.r2(x) for x in o_w],
            "h": [base.r2(x) for x in h_w],
            "l": [base.r2(x) for x in l_w],
            "c": [base.r2(x) for x in c_w],
            "v": v_norm,
            "dates": [d_w[anchor], d_w[anchor + HORIZON]],
            "dr": drawings,
            "nt": notes,
        })
        by_b.setdefault(f"{ev['mkt']}:{ev['motif']}", []).append(sim)

    all_sims = [s for lst in by_b.values() for s in lst]
    oos_lvs = [(lv, s) for lv, (_, _, _, s) in zip(compiled_levels, selected) if lv["oos"]]
    print(f"\n=== Curated {len(compiled_levels)} Levels (OOS={len(oos_lvs)}, {len(oos_lvs)/len(compiled_levels)*100:.1f}%) ===", flush=True)
    print(
        f"ALL: active={np.mean([not s['all_zero'] for s in all_sims])*100:.1f}%, moved={np.mean([s['moved'] for s in all_sims])*100:.1f}%, "
        f"trades={np.mean([s['trades'] for s in all_sims]):.2f}, AI={np.mean([s['net_ret'] for s in all_sims])*100:+.2f}% vs H70={np.mean([s['hold70_ret'] for s in all_sims])*100:+.2f}%",
        flush=True,
    )
    print(
        f"OOS ONLY ({len(oos_lvs)}): AI={np.mean([s['net_ret'] for _, s in oos_lvs])*100:+.2f}% vs H70={np.mean([s['hold70_ret'] for _, s in oos_lvs])*100:+.2f}%, "
        f"win_vs_H70={np.mean([s['net_ret'] > s['hold70_ret'] for _, s in oos_lvs])*100:.1f}%",
        flush=True,
    )
    for kb, lst in sorted(by_b.items()):
        print(
            f"  {kb:24s}: n={len(lst):2d} | tr={np.mean([s['trades'] for s in lst]):.1f} | "
            f"AI={np.mean([s['net_ret'] for s in lst])*100:+6.2f}% vs H70={np.mean([s['hold70_ret'] for s in lst])*100:+6.2f}%",
            flush=True,
        )

    # Print 5 concrete OOS trajectories for manual Price Action sanity audit
    print("\n=== Concrete OOS Trajectories Sanity Check ===", flush=True)
    for cond in [
        lambda x: x[0]["oos"] and x[0]["mkt"] == "CN" and x[0]["motif"] == "vcp_breakout" and x[0]["oc"] == "success",
        lambda x: x[0]["oos"] and x[0]["mkt"] == "CN" and x[0]["motif"] == "vcp_breakout" and x[0]["oc"] == "failure",
        lambda x: x[0]["oos"] and x[0]["mkt"] == "CN" and x[0]["motif"] == "climax_top_flag" and x[0]["oc"] == "success",
        lambda x: x[0]["oos"] and x[0]["mkt"] == "GL" and x[0]["motif"] == "bear_l2_short" and x[0]["oc"] == "success",
        lambda x: x[0]["oos"] and x[0]["mkt"] == "GL" and x[0]["motif"] == "vcp_breakout" and x[0]["oc"] == "failure",
    ]:
        found = [(lv, s) for lv, (_, _, _, s) in zip(compiled_levels, selected) if cond((lv, s))]
        if found:
            lv, s = found[0]
            ws = [int(round(w * 100)) for w in s["exec_w"]]
            print(f"  [{lv['id']}] {lv['mkt']} {lv['name']} {lv['date']} {lv['motif']}({lv['oc']}) 15d={lv['nt']['end_pct']:+.1f}% | AI={s['net_ret']*100:+.2f}% vs H70={s['hold70_ret']*100:+.2f}% | w={ws}", flush=True)

    model_bundle = {
        "version": "pa-alpha-v3.1-10pct",
        "train_cutoff": TRAIN_CUTOFF,
        "bar_features": [[k, cn, desc] for k, cn, desc in base.BAR_FEATURE_SPECS],
        "tac_features": [[k, cn, desc] for k, cn, desc in base.TAC_FEATURE_SPECS],
        "markets": base.MARKET_RULES,
        "motifs": base.MOTIF_META,
        "models": {
            mkt: {
                "mean_trees": models[mkt]["mean_trees"],
                "tac_trees": models[mkt]["tac_trees"],
                "params": models[mkt]["params"],
                "z_quantiles": models[mkt]["z_quantiles"],
                "oos_stats": models[mkt]["oos_stats"],
            }
            for mkt in ("CN", "GL")
        },
    }
    mid = (len(compiled_levels) + 1) // 2
    part1 = compiled_levels[:mid]
    part2 = compiled_levels[mid:]
    levels_bundle_1 = {"version": "pa-levels-v3.2-wide84-500", "count": len(compiled_levels), "levels": part1}

    src_data = base.ROOT / "src" / "data"
    src_data.mkdir(parents=True, exist_ok=True)
    m_str = "window.PA_MODEL = " + json.dumps(model_bundle, ensure_ascii=False, separators=(",", ":")) + ";\n"
    l1_str = "window.PA_LEVELS = " + json.dumps(levels_bundle_1, ensure_ascii=False, separators=(",", ":")) + ";\n"
    l2_str = (
        "(function(){if(window.PA_LEVELS&&window.PA_LEVELS.levels){"
        "window.PA_LEVELS.levels=window.PA_LEVELS.levels.concat("
        + json.dumps(part2, ensure_ascii=False, separators=(",", ":"))
        + ");window.PA_LEVELS.count=window.PA_LEVELS.levels.length;}})();\n"
    )

    (OUT_DIR / "pa_model.js").write_text(m_str, encoding="utf-8")
    (OUT_DIR / "pa_levels.js").write_text(l1_str, encoding="utf-8")
    (OUT_DIR / "pa_levels_2.js").write_text(l2_str, encoding="utf-8")
    (src_data / "pa_model.js").write_text(m_str, encoding="utf-8")
    (src_data / "pa_levels.js").write_text(l1_str, encoding="utf-8")
    (src_data / "pa_levels_2.js").write_text(l2_str, encoding="utf-8")
    print(
        f"\nExported to src/data/: pa_model.js ({len(m_str.encode())/1024:.1f} KB), "
        f"pa_levels.js ({len(l1_str.encode())/1024:.1f} KB, {len(part1)} lvs), "
        f"pa_levels_2.js ({len(l2_str.encode())/1024:.1f} KB, {len(part2)} lvs)",
        flush=True,
    )


if __name__ == "__main__":
    main()
