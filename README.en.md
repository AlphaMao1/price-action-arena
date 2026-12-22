# Price Action Arena

**[简体中文 →](README.md)** | **English** · **[Play Online (English) →](https://alphamao1.github.io/price-action-arena/?lang=en)** · **[Download Offline Release →](https://github.com/AlphaMao1/price-action-arena/releases/latest)**

> **Fully Open-Sourced in v1.1.0** under the **[MIT License (Excluding Anthropic / Claude)](LICENSE)** with a clean 4-package modular architecture: Level Compiler, Causal AI Engine, Zero-Dependency Canvas Chart Engine, and Universal Web/Mobile Frontend.

An offline-first, zero-spoiler candlestick price action trading arena featuring **520 real forward-adjusted CN A-Share (T+1) & US Stock/ETF (T+0 long/short) setups** (strictly 1:1 balanced breakout vs. trap), a zero-leakage stateful LightGBM AI opponent, a **7-step interactive spotlight tutorial**, **5-in-1 toggleable indicators** (`20EMA`, `10EMA`, `60EMA`, `20-bar High/Low`, `CSI 300 / SPY Benchmark`), magnetic chart drawing with ATR auto-grading, and 4-frame post-match coaching reviews.

<p align="center">
  <img src="./assets/demo_duel_en.gif" alt="Price Action Arena Live Blind Duel Demo" width="88%" />
</p>

## Play Now (Zero Install · 100% Offline)

- **Play Online (Desktop & Mobile):** **[alphamao1.github.io/price-action-arena/?lang=en](https://alphamao1.github.io/price-action-arena/?lang=en)** — switch anytime between **EN / 中文** from the top bar (defaults to Chinese on bare URL, remembers your choice in `localStorage`).
- **Offline Single-File Release:** Download `price-action-arena-v1.1.0-offline.zip` (or the standalone `.html`) from **[GitHub Releases](https://github.com/AlphaMao1/price-action-arena/releases/latest)** and open it directly in any browser — no server, no API key, no internet required.

<p align="center">
  <img src="./assets/exhibit_hero_en.png" alt="Price Action Arena Blind Duel & AI Opponent" width="47%" />
  &nbsp;&nbsp;
  <img src="./assets/exhibit_review_en.png" alt="4-Frame Post-Match Coaching Review" width="47%" />
</p>

## What's New in v1.1.0

1. **Single-Screen Precision UI (`100vh` locked on mobile)** — Crisp light theme with large KPI readouts, **10%-step position slider + 5 quick-preset buttons**, and an always-visible primary action button (`Buy to 50%` / `Add` / `Trim` / `Exit` / `Short`).
2. **7-Step Interactive Spotlight Tutorial** — Hands-on guided onboarding covering `20EMA` reads, placing your first blind order, simultaneous AI reveal, toggling overlays, magnetic trendline/stop drawing, `Fast-Forward 3D`, and post-match grading.
3. **5-in-1 Overlay Indicators** — Zero-shift popover menu toggling `20EMA` (default), `10EMA`, `60EMA`, `20-bar High/Low Box`, and `CSI 300 / SPY Benchmark` overlay.
4. **520 Real Setups with Zero-Repeat Deck** — Expanded from 208 to **520 setups** (13 market × motif buckets × 40 each, strictly 1:1 breakout vs. trap, `≥ 40` trading days spacing per ticker, 269 out-of-sample 2024–2026 setups / 51.7%).
5. **Bilingual EN / 中文 UI + Level Data** — Full runtime language switcher (`?lang=en` / `?lang=zh`) translating all 960 UI strings, 26 inline glossary diagrams, and all 520 real setup descriptions/coaching notes without duplicating the level dataset.

## Modular Architecture

```text
price-action-arena/
├── packages/
│   ├── level-compiler/     # Market data fetcher, 1:1 quality-gated level slicer & benchmark enricher
│   ├── ai-engine/          # Causal dual-stage LightGBM weights + stateful 10% position controller + review engine
│   ├── pa-chart-canvas/    # Zero-dependency High-DPI Canvas K-line renderer, 5-in-1 indicators & magnetic drawing
│   └── app-web/            # Responsive Desktop/Mobile/MiniTool frontend + bilingual single-file release builder
├── docs/                   # Zero-leakage methodology & consistency audit
├── schemas/                # Level JSON Schema contract
└── LICENSE                 # MIT License (Excluding Anthropic / Claude)
```

| Package | Path | Responsibility |
| :--- | :--- | :--- |
| **Level Compiler** | [`packages/level-compiler/`](./packages/level-compiler/) | Fetch OHLCV bars, enforce 1:1 breakout/trap gating, inject CSI 300 / SPY benchmarks |
| **Causal AI Engine** | [`packages/ai-engine/`](./packages/ai-engine/) | Zero-leakage LightGBM weights, stateful 10% position controller, post-match diagnostics |
| **Chart & Drawing Engine** | [`packages/pa-chart-canvas/`](./packages/pa-chart-canvas/) | Zero-dependency Canvas 2D K-line renderer, 5-in-1 overlays, magnetic drawing & ATR grading |
| **Web / Mobile Frontend** | [`packages/app-web/`](./packages/app-web/) | UI, 7-step tutorial, Academy/Bank/Profile views, and single-file bilingual bundler |

## Quick Start

```bash
git clone https://github.com/AlphaMao1/price-action-arena.git
cd price-action-arena
python -m http.server 8080
# Open http://127.0.0.1:8080/packages/app-web/index.html?lang=en

# Build standalone bilingual offline HTML + Release ZIP + GitHub Pages
python packages/app-web/build_release.py
```

## License & Disclaimer

- Licensed under **[MIT License (Excluding Anthropic / Claude)](LICENSE)** (note: this is a custom source-available license excluding Anthropic / Claude entities and products, not an OSI-approved license).
- Educational price-action simulation only; **not investment advice**.
