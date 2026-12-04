# Methodology, Anti-Leakage Guardrails & Consistency Audit

[简体中文](methodology.zh-CN.md) | **English**

This document specifies the causal boundaries, market execution rules, automated Price Action consistency audit, and out-of-sample benchmark protocol behind **Price Action Arena**.

---

## 1. Zero-Leakage Causal Boundary

A candlestick trading game loses all educational value if the opponent peeks at future bars, or if players can infer outcomes from ticker symbols, dates, or drill filters. Price Action Arena enforces four hard causal invariants:

1. **Temporal Split + 15-Bar Purge Window**
   - All statistical prior weights (`PA-Alpha` dual-stage LightGBM) are fit strictly on historical daily bars **`<= 2023-12-31`** with a **15-trading-day purge gap** before any validation window.
   - **127 of the 208 levels (61.1%)** occur strictly out-of-sample in **2024–2026**, never seen during feature scaling, model training, or hyperparameter selection.
2. **Zero-Lookahead Entry Shift Invariant (`safeShifts`)**
   - Levels support small replay entry shifts (`[-1, 0]` on 63 levels; `[0]` on 145 levels) to prevent rote memorization across retries.
   - Every allowed shift is mathematically verified so the shifted decision start bar `T0` strictly precedes the primary structural breakout / reversal pivot bar (`0` shift-overruns-pivot violations across all 208 levels).
3. **1:1 Symmetric Winner / Twin-Trap Pairing**
   - Even when a player filters drills by a single motif family (e.g., *Breakout Pullback BP*, *20EMA H2 Pullback*, *Range/VCP Breakout*, *Wedge/Spring Low*), the pool pairs real continuation winners (`positive`) and twin failure traps (`negative`) **1:1** in blind shuffled order.
4. **Live Blind Rendering**
   - Security names, tickers, calendar dates, motif labels, and structural reference lines remain masked until after `T+14` settles. Prices are linearly scaled during live play so familiar absolute price levels (e.g., NVDA or Moutai) cannot be recognized by memory, then seamlessly restored to real prices in Post-Match Frame 1 alongside the player's own drawings.

---

## 2. Market Execution Rules

Both the human player and the AI opponent execute through the exact same deterministic portfolio simulator:

| Parameter | CN A-Shares (`cn_t1`) | US Stocks & US-Listed ETFs (`us_t0`) |
| :--- | :--- | :--- |
| **Position Grid** | `0%` to `100%` in `10%` increments (`11` discrete targets) | `-100%` to `+100%` in `10%` increments (`21` discrete targets) |
| **Shorting & Reversal Flips** | Prohibited (Long Only) | Enabled (instant long -> flat -> short flips) |
| **Settlement Lock** | **T+1 enforced**: shares bought on bar `t` cannot be sold until bar `t + 1`; sellable legacy quota tracked explicitly | **T+0**: full position freely adjustable every bar |
| **Price Limit Freezes** | Daily limit-up blocks buys; daily limit-down blocks sells | None |
| **Transaction Friction** | `8 bps` (`0.08%`) one-way on position delta | `5 bps` (`0.05%`) one-way on position delta |
| **Starting Equity** | `100,000` (identical for Player & AI) | `100,000` (identical for Player & AI) |

---

## 3. Automated 10-Rule Price Action Consistency Audit

Offline review narratives, structural labels, and bar-by-bar evidence cards (`208 levels × 15 bars = 9,306 cards`) are audited programmatically so the review text never contradicts the actual candlesticks or the AI's real execution state.

Key defect classes caught and driven to **0** before `v1.0.0` release:

| Audit Rule | What It Detects | Pre-Audit Findings | Post-Fix (`v1.0.0`) |
| :--- | :--- | :---: | :---: |
| `top3SignContradict` | Bar-by-bar evidence card polarity contradicting the real bar's Price Action direction (caused by raw mean-reversion tree deltas) | `3,733 / 9,360` | **`0 / 9,306`** |
| `shiftOverrunsPivot` | Replay shift offset pushing `T0` onto or past the key structural pivot bar | `114` | **`0`** |
| `shortFlipWrong` | US/ETF T+0 review referencing a short flip inconsistent with actual negative exposure timing | `94` | **`0`** |
| `cushionWrongOnShort` | Profit-cushion wording written from a long-only perspective while holding a short position | `38` | **`0`** |
| `mtrL2Err` | Major Trend Reversal (`MTR`) vs Bear `L2` label mismatch against prior swing structure | `6` | **`0`** |
| `emaBreakPostAction` | Review citing a `20EMA` break occurring *after* the AI's highlighted execution bar | `5` | **`0`** |
| `succPivErr` | Breakout-success pivot index pointing to an off-by-one bar | `1` | **`0`** |
| `vcpHonestyCheck` | Separating true volatility-contraction (`VCP`) setups (`10`) from horizontal box breakouts (`22`) | Checked & split | **100% honest** |
| `springHonestyCheck` | Separating true liquidity-sweep Springs (`30`) from standard support retests (`2`) | Checked & split | **100% honest** |
| `actionReasonSync` | Any bar where AI action (`Buy/Add/Hold/Trim/Exit/Flip`) disagrees with its plain-language reason | Audited | **`0`** |

> **Transparency Note**: Despite automated auditing, pattern classification and narrative explanations are generated deterministically from daily OHLCV rules and are **not guaranteed to be 100% accurate**. A one-time first-review notice surfaces this caveat explicitly inside the app.

---

## 4. Out-of-Sample Benchmark Protocol

All strategies below are simulated on the exact client-side JavaScript engine under identical `cn_t1` / `us_t0` rules and fees across the full 208-level deck (`96` CN A-share + `112` US/ETF) and the strict **2024–2026 OOS** subset (`127` levels):

| Strategy | All 208 Avg Return | All 208 Profit Factor | All 208 Avg Drawdown | **2024–2026 OOS (127) Avg** | **OOS Profit Factor** | **OOS Drawdown** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **PA-Alpha AI (Opponent)** | **+13.18%** | **7.41** | **6.12%** | **+9.11%** | **4.80** | **6.03%** |
| Hold 100% (All-In Buy & Hold) | +8.51% | 1.77 | 15.90% | +7.93% | 2.02 | 13.50% |
| Hold 70% (Static 70% Long) | +5.31% | 1.56 | 11.90% | +5.19% | 1.72 | 10.30% |
| Fixed Stop 5% / TP 12% | +3.13% | 1.50 | 7.90% | +2.80% | 1.50 | 7.50% |
| Random Retail Sizing | +1.58% | 1.19 | 12.00% | +2.15% | 1.29 | 10.40% |

- **US/ETF T+0 Subset (112 levels)**: PA-Alpha achieves **`+12.40%`** average return and **`7.70`** profit factor by pairing long follow-through with disciplined short flips when breakout premises fail.
- **Risk-Adjusted Edge**: Rather than predicting magic bottoms, the AI's primary edge over static holding comes from **capped initial probing (`<=50%`)**, **adding only on follow-through confirmation**, and **cutting immediately on structural stop invalidation** — cutting average OOS drawdown more than in half (`6.03%` vs `13.50%`).

---

## 5. Interactive Drawing Grading Formula

In Post-Match Frame 1, player-drawn horizontal key levels and defense stop lines are graded against objective structural anchors normalized by `ATR_0` (14-period Average True Range at `T0`, implemented openly in [`packages/pa-chart-canvas/pa-chart-canvas.js`](../packages/pa-chart-canvas/pa-chart-canvas.js)):

- **Defense Stop Error**: `err_atr = |P_user_stop - P_structural_stop| / ATR_0`
  - `err_atr <= 0.45`: **Spot-on Stop Placement**
  - `err_atr > 0.45` inside structure: **Slightly Tight** (vulnerable to normal pullback noise)
  - `err_atr > 0.45` outside structure: **Slightly Wide** (amplifies false-breakout tail loss)
- **Key Level Alignment**: Minimum normalized distance `min |P_user_level - P_ref_level| / ATR_0` across Step-1 structural boundaries (`<= 0.55 ATR` graded as accurate).
