# Price Action Arena

[简体中文](README.md) | **English**

An interactive bilingual (`EN / 中文`) Price Action candlestick trading arena where you draw key levels, manage positions in 10% increments, and duel a zero-leakage stateful AI across **208 real historical CN A-share (T+1) and US stock/ETF (T+0)** setups—followed by a 4-frame dynamic coaching review.

**Play immediately (zero install, zero API key):**
- **Live Interactive App**: **[alphamao1.github.io/price-action-arena](https://alphamao1.github.io/price-action-arena/)**
- **Offline Single-File Release**: Download `price-action-arena-v1.0.0-offline.zip` from **[GitHub Releases](https://github.com/AlphaMao1/price-action-arena/releases/latest)** and double-click the self-contained HTML file in any modern browser.

<p>
  <a href="https://alphamao1.github.io/price-action-arena/">
    <img src="./assets/demo_duel_en.gif" alt="Price Action Arena Live Interactive Duel & 4-Frame Coaching Review" width="100%">
  </a>
</p>

<details><summary>Static high-DPI screenshots</summary>

<p>
  <a href="https://alphamao1.github.io/price-action-arena/">
    <img src="./assets/exhibit_hero_en.png" alt="Price Action Arena Live Interactive Duel Workbench" width="100%">
  </a>
</p>
</details>

---

## Why It Exists & Design Guardrails

Most candlestick practice apps either show static hindsight charts or pit traders against hindsight-leaking indicators. Price Action Arena enforces realistic execution and strict causal boundaries so chart reading translates into position discipline:

- **Zero-Spoiler Blind Execution**: During live play, security names, calendar dates, pattern labels, and AI conviction scores stay completely hidden—only the prior 60 pure bars, toggleable `20EMA`, volume, and your own live magnetic drawings appear. Every setup category mixes real continuation winners and twin failure traps **1:1** so you cannot guess the outcome from the drill filter.
- **Zero-Leakage Causal AI Boundary**: The dual-stage LightGBM + stateful Price Action risk controller is trained strictly on historical daily bars **`<= 2023-12-31`** (with a 15-bar purge boundary) and verified out-of-sample on **127 strictly 2024–2026 levels (61.1% of the deck)**. The AI follows the exact same T+1 locks, limit-up/down freezes, 10% discrete sizing grid, and transaction costs as the human player.
- **Honest Auto-Review & Source-Available Boundary**: Post-match motif labels, reference lines, and bar-by-bar evidence cards are generated offline by deterministic rules and audited for 100% sign-to-text consistency—with a clear first-review notice reminding players that automated reviews are an analytical mirror rather than investment advice. This repository openly publishes the standalone Canvas chart/drawing renderer, JSON data contract, and full anti-leakage audit methodology under **[PolyForm Noncommercial 1.0.0](LICENSE)** while keeping raw OHLCV datasets, level-curation pipelines, and trained AI model weights private (see [`NOTICE.md`](NOTICE.md)).

---

## Core Features

1. **Two Distinct Real-Market Rule Sets**
   - **CN A-Shares (`T+1 Long Only`)**: `0%` to `100%` in `10%` steps (`11` levels), enforcing same-day buy lockups, sellable legacy balances, daily limit-up/limit-down execution constraints, and `8 bps` one-way friction.
   - **US Stocks & US-Listed ETFs (`T+0 Bidirectional`)**: `-100%` to `+100%` in `10%` steps (`21` levels) across major US equities and gold/oil/sector ETFs (`TSLA`, `AMD`, `NVDA`, `META`, `USO`, `GLD`, `SLV`, `XLE`, `IWM`, `SMH`, etc.), supporting instant shorting and reversal flips with `5 bps` one-way cost.
2. **Live Magnetic Drawing Tool & Automatic Line Grading**
   - Sketch horizontal key levels, 2-point trendlines, and defense stop lines (with live breach alerts) directly on the candlestick chart. Post-match Frame 1 overlays your drawings in real unscaled prices against objective structural levels and grades stop placement in ATR units.
3. **Single-Click Reveal & 4-Frame Dynamic Coaching Review**
   - Confirming a day's position reveals the AI's move, pins both trade markers, and advances to the next bar in one fluid beat (desktop shortcuts: `←` / `→` adjust `10%`, `Space` confirms).
   - After 15 bars, a 4-frame progressive review walks through: **(1) Context & Drawing Grade** → **(2) 3-Step Pivot Story** → **(3) You vs AI Bar-by-Bar Price Action Audit** → **(4) Actionable Rule, 5-Axis Skill Radar & 1-Click External LLM Prompt Export**.
4. **Integrated Bilingual Price Action Academy (`EN / 中文`)**
   - 6 structured curriculum pillars grounded in Al Brooks Price Action, Wyckoff liquidity traps, and VCP contraction mechanics, plus **28 clickable inline SVG glossary cards** accessible inside every review without losing your place.
   - Auto-detects browser language (`EN` / `中文`) with an instant topbar toggle that relocalizes live sessions in place.

<p>
  <img src="./assets/exhibit_review_en.png" alt="4-Frame Dynamic Post-Match Coaching Review" width="100%">
</p>

---

## Out-of-Sample AI Benchmark Verification

Evaluated directly on the exact client-side JavaScript engine across all **208 symmetric 1:1 levels** and the **127 strictly out-of-sample (2024–2026) levels**, compared against five standard trading baselines under identical fees and T+1/T+0 constraints:

| Strategy | All 208 Avg Return | All 208 Profit Factor | All 208 Avg Drawdown | **2024–2026 OOS (127) Avg** | **OOS Profit Factor** | **OOS Drawdown** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **PA-Alpha AI (Opponent)** | **+13.18%** | **7.41** | **6.1%** | **+9.11%** | **4.80** | **6.0%** |
| Hold 100% (All-In Buy & Hold) | +8.51% | 1.77 | 15.9% | +7.93% | 2.02 | 13.5% |
| Hold 70% (Static 70% Long) | +5.31% | 1.56 | 11.9% | +5.19% | 1.72 | 10.3% |
| Fixed Stop 5% / TP 12% | +3.13% | 1.50 | 7.9% | +2.80% | 1.50 | 7.5% |
| Random Retail Sizing | +1.58% | 1.19 | 12.0% | +2.15% | 1.29 | 10.4% |

- On strict **2024–2026 OOS**, PA-Alpha outperforms `Hold 70%` on **70.9%** of levels and cuts average drawdown to **6.0%** (vs `13.5%` for `Hold 100%`), delivering **>2.3× higher profit factor** through disciplined T0 probing (`<=50%`), follow-through scaling, and immediate stop-invalidation exits/flips.
- Across all **208 levels × 15 bars (`9,306` displayed Price Action evidence cards)**, automated consistency audits confirm **0** sign-to-text contradictions and **0** action-to-reason mismatches.

---

## Repository Map & Partial Source-Available Scope

Licensed under **[PolyForm Noncommercial License 1.0.0](LICENSE)** (free for personal learning, study, and non-commercial research; commercial use or paid repackaging prohibited — see [`NOTICE.md`](NOTICE.md)):

| Path | What's Inside |
| :--- | :--- |
| [`packages/pa-chart-canvas/`](./packages/pa-chart-canvas/) | Standalone zero-dependency High-DPI HTML5 Canvas candlestick renderer, `14px` magnetic OHLC drawing tool (`hline` / `stop` / `trend`), ATR drawing grader, equity duel curve, 5-axis skill radar SVG, and synthetic-data [`demo.html`](./packages/pa-chart-canvas/demo.html). |
| [`docs/methodology.md`](./docs/methodology.md) | Full causal temporal purge specification (`<= 2023-12-31` + 15-bar purge), 10-rule Price Action consistency audit breakdown (`3,733 -> 0` contradictions fixed), CN `T+1` vs US/ETF `T+0` execution formulas, and benchmark protocol. |
| [`schemas/level-contract.schema.json`](./schemas/level-contract.schema.json) | Formal JSON Schema (`draft-2020-12`) for zero-leakage blind-play OHLCV windows, safe entry-shift boundaries, overlay geometry, and bar-by-bar PA evidence cards. |
| `gh-pages` & [Releases](https://github.com/AlphaMao1/price-action-arena/releases/latest) | Compiled bilingual web app (`alphamao1.github.io/price-action-arena`) and self-contained offline single-file HTML package. |

*(Kept private: raw 79-symbol OHLCV CSVs, 1:1 twin-trap level scanner, LightGBM feature/training pipeline, calibrated weights, and stateful sizing solver.)*

---

## Comparison & FAQ

Price Action Arena is an offline-capable, zero-leakage candlestick training simulator focused on Al Brooks Price Action, Wyckoff Spring/Distribution structure, and dynamic 10%-step position sizing across real Chinese A-share and US equity/ETF daily bars.

| Dimension | Static Chart Replay Tools | Chat-First AI Chart Analysis | Price Action Arena |
| :--- | :--- | :--- | :--- |
| **Hindsight Bias** | Ticker, date, or known pattern often visible | User describes charts after the move | Hidden ticker/date, linear price masking, 1:1 balanced winner/trap blind draws |
| **Position Sizing Mechanics** | Binary buy/sell or paper all-in | No execution state or T+1 constraint | Discrete 10% grid with real CN T+1 locks, limit freezes, and US/ETF T+0 short flips |
| **Opponent & Feedback** | Solo replay with no causal benchmark | Generic textbook commentary | Strictly `<=2023` causal AI duel + bar-by-bar real-OHLCV evidence + line grading |
| **Deployment Friction** | Account sign-up or desktop install | Requires paid API keys | Zero-install GitHub Pages web app + single-file offline HTML release (`~331 KB` zip) |

### FAQ

- **Does it require an API key, login, or internet connection?** No. Both the GitHub Pages app and the single-file offline Release run 100% locally inside your browser with zero external requests and zero telemetry.
- **Why is only part of the source code published here?** This repository follows a source-available model under **[PolyForm Noncommercial 1.0.0](LICENSE)**: the standalone Canvas candlestick & magnetic drawing engine ([`packages/pa-chart-canvas/`](./packages/pa-chart-canvas/)), level schema ([`schemas/`](./schemas/)), causal audit methodology ([`docs/methodology.md`](./docs/methodology.md)), and compiled web/offline playable builds are published for free non-commercial learning, while raw historical datasets, level-curation recipes, and LightGBM training weights stay private (see [`NOTICE.md`](NOTICE.md)).
- **Can I switch between English and Chinese mid-game?** Yes. Click `EN / 中文` in the top-right bar at any time—the active chart, live AI duel tape, 4-frame coaching review, Academy curriculum, and 28 SVG glossary cards relocalize instantaneously without resetting your level.
- **Can I export a finished match to Claude, ChatGPT, or Gemini for deeper coaching?** Yes. Click **Ask AI Prompt** in any post-match review (or from Profile → Mistake Log) to copy a structured prompt containing the real security, your live drawings, and the day-by-day player-vs-AI position table.

---

*All historical simulations, automated pattern annotations, and AI reviews are provided strictly for educational chart-reading practice and are not guaranteed to be 100% accurate. Nothing herein constitutes investment advice.*

*Part of [AlphaMao1](https://github.com/AlphaMao1) · Indexed in [investment-ai-lab](https://github.com/AlphaMao1/investment-ai-lab/blob/main/README.en.md) · [PolyForm Noncommercial 1.0.0](LICENSE).*
