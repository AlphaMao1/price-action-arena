# -*- coding: utf-8 -*-
"""
Audit & surgically refine src/data/pa_levels.js for strict Price Action fidelity:
1. Fix 6 short double-top MTR failure labels wrongly tagged as 'L2'.
2. Fix MTR base_line labels ('双底抬高连线' vs '双顶压制连线').
3. Make vcp_breakout Frame 1 narrative honest: only claim VCP contraction when pre-T0 ATR5/ATR14 < 0.95;
   describe the rest accurately as Trading Range / Box Breakouts.
4. Make wedge_spring_low Frame 1 narrative honest: distinguish true Wyckoff Spring (pierced & reclaimed low)
   vs low-test support recovery without claiming unverified 3-push wedge.
5. Fix LV109 (and any level whose key_day hit fallback 2 without breaking T0 bar) to exact breakout/confirm bar.
6. Restrict dynamic `shifts` per level strictly to safe causal shifts (0, or [-1, 0] ONLY when stop0 does not
   depend on bar `anchor` AND c[anchor-1] stays strictly on the valid side of stop0), eliminating lookahead,
   inverted isShortSetup, and overrun key_day!
"""
import json
import re
from pathlib import Path
import numpy as np

ROOT = Path(r"D:\Xiaohongshu_Content\Projects\2026-11-30_K线价格行为小工具")
SRC_LEVELS = ROOT / "src" / "data" / "pa_levels.js"
OUT_LEVELS = ROOT / "engine_v3" / "out" / "pa_levels.js"


def calc_atr(h: np.ndarray, l: np.ndarray, c: np.ndarray, span: int) -> np.ndarray:
    alpha = 1.0 / span
    out = np.empty(len(c), dtype=float)
    out[0] = max(h[0] - l[0], c[0] * 0.01, 1e-6)
    for i in range(1, len(c)):
        tr = max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1]), 1e-6)
        out[i] = out[i - 1] + alpha * (tr - out[i - 1])
    return out


def main() -> None:
    raw_txt = SRC_LEVELS.read_text(encoding="utf-8")
    m = re.search(r"^(window\.PA_LEVELS\s*=\s*)(\{.*\})(;?\s*)$", raw_txt, re.S)
    assert m, "Cannot parse pa_levels.js"
    prefix, body_json, _ = m.group(1), m.group(2), m.group(3)
    bundle = json.loads(body_json)
    levels = bundle["levels"]

    stats = {
        "mtr_l2_fixed": 0,
        "mtr_line_fixed": 0,
        "vcp_box_honest": 0,
        "vcp_true_kept": 0,
        "spring_honest": 0,
        "key_day_fixed": 0,
        "shifts_with_m1": 0,
        "shifts_zero_only": 0,
    }

    for lv in levels:
        a = lv["anchor"]
        h = np.asarray(lv["h"], dtype=float)
        l = np.asarray(lv["l"], dtype=float)
        c = np.asarray(lv["c"], dtype=float)
        d = int(lv["dir"])
        motif = lv["motif"]
        oc = lv["oc"]
        s0 = float(lv["stop0"])
        nt = lv["nt"]
        dr = lv["dr"]

        # 1. Fix MTR short failure wrongly labeled as L2
        if motif == "mtr_reversal" and d == -1 and "L2" in nt.get("oc_cn", ""):
            nt["oc_cn"] = "双顶 MTR 做空失败 · 多头反包轧空"
            stats["mtr_l2_fixed"] += 1

        # 2. Fix MTR base_line generic label
        if motif == "mtr_reversal":
            for ln in dr.get("lines", []):
                if ln.get("id") == "base_line":
                    ln["label"] = "双底抬高连线" if d == 1 else "双顶压制连线"
                    stats["mtr_line_fixed"] += 1

        # 3. Honest VCP vs Horizontal Box Breakout text
        if motif == "vcp_breakout":
            a5 = calc_atr(h, l, c, 5)
            a14 = calc_atr(h, l, c, 14)
            is_vcp = bool(a5[a - 1] / max(a14[a - 1], 1e-6) < 0.95)
            if is_vcp:
                stats["vcp_true_kept"] += 1
            else:
                nt["f1_title"] = "横向交易区间箱顶的放量突破尝试"
                nt["f1_body"] = (
                    "前 20 余根 K 线横向拉锯形成清晰 [[market_cycle|交易区间（箱体）]]，T0 放量阳线试图冲出箱体上沿。"
                    "牢记 [[range_80|80% 区间突破失败铁律]]：T0 只是发出试探假设，真假全看次日跟随。"
                )
                stats["vcp_box_honest"] += 1

        # 4. Honest Spring vs low-test support text (no unverified 3-push wedge claim)
        if motif == "wedge_spring_low":
            prev_lo = float(np.min(l[a - 15 : a]))
            true_spring = (l[a] <= prev_lo * 1.005) and (c[a] > prev_lo)
            if true_spring:
                nt["f1_title"] = "急跌末端刺破前低收回，博弈弹簧底反转"
                nt["f1_body"] = (
                    "连续下杀脱离 20EMA 后，价格盘中向下刺穿前低扫掉止损，却在收盘拉回前低上方，"
                    "呈现典型的 [[spring_upthrust|威科夫弹簧底 (Spring)]] 特征，具备高盈亏比反弹条件。"
                )
            else:
                nt["f1_title"] = "急跌远离 20EMA 回测前低企稳，博弈超跌反抽"
                nt["f1_body"] = (
                    "连续下杀远离 [[ema20_magnet|20EMA 磁力位]] 后，T0 回测前低支撑带出现强承接收阳（[[wick_rejection|低位买盘承接]]），"
                    "具备博弈空头回补向均线回归的盈亏比条件。"
                )
            stats["spring_honest"] += 1

        # 5. Fix fallback key_day if it didn't actually trigger confirmation on that bar
        kd = int(nt["key_day"])
        if motif != "climax_top_flag" and oc == "success":
            h0, l0 = float(h[a]), float(l[a])
            cond_kd = (d == 1 and c[a + kd] > h0) or (d == -1 and c[a + kd] < l0)
            if not cond_kd:
                # Search full 1..14 for actual confirmation close beyond T0 extreme
                better = None
                for k_try in range(1, 15):
                    if (d == 1 and c[a + k_try] > h0) or (d == -1 and c[a + k_try] < l0):
                        better = k_try
                        break
                if better is not None and better != kd:
                    old_tag = f"T+{kd}"
                    new_tag = f"T+{better}"
                    nt["key_day"] = better
                    nt["f2_title"] = nt["f2_title"].replace(old_tag, new_tag)
                    nt["f2_body"] = nt["f2_body"].replace(old_tag, new_tag)
                    for mk in dr.get("markers", []):
                        if mk.get("step") == 2 and mk.get("off") == kd:
                            mk["off"] = better
                            mk["text"] = mk["text"].replace(old_tag, new_tag)
                    stats["key_day_fixed"] += 1

        # 6. Compute strictly safe causal shifts (never positive shift overrunning pivot, never crossing stop0,
        #    never leaking stop0 built from bar `anchor`!)
        # Motifs whose stop0 depends strictly on bars <= anchor-1: vcp_breakout (box_hi/lo except l[i] guard),
        # breakout_pullback (prior_res/retest_lo), mtr_reversal (l1/l2 or h1/h2 pivots >= 2 bars before anchor).
        # To be 100% zero-lookahead on stop0, only allow shift = -1 when motif in ('breakout_pullback', 'mtr_reversal')
        # AND c[anchor - 1] is strictly on the valid side of stop0 by >= 0.25 ATR!
        a14_all = calc_atr(h, l, c, 14)
        atr0 = max(float(a14_all[a]), 1e-6)
        c_m1 = float(c[a - 1])
        valid_m1 = (
            motif in ("breakout_pullback", "mtr_reversal")
            and ((d == 1 and c_m1 > s0 + 0.25 * atr0) or (d == -1 and c_m1 < s0 - 0.25 * atr0))
        )
        if valid_m1:
            lv["shifts"] = [-1, 0]
            stats["shifts_with_m1"] += 1
        else:
            lv["shifts"] = [0]
            stats["shifts_zero_only"] += 1

    bundle["version"] = "pa-levels-v3.2-audited"
    out_str = prefix + json.dumps(bundle, ensure_ascii=False, separators=(",", ":")) + ";\n"
    SRC_LEVELS.write_text(out_str, encoding="utf-8")
    if OUT_LEVELS.parent.exists():
        OUT_LEVELS.write_text(out_str, encoding="utf-8")

    print("[PA Refine] Done:", stats)
    print(f"[PA Refine] Wrote {SRC_LEVELS} ({len(out_str.encode('utf-8'))/1024:.1f} KB)")


if __name__ == "__main__":
    main()
