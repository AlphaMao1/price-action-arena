# Price Action Arena

**[简体中文 →](README.md)** | **English** · **[Play Online (GitHub Pages) →](https://alphamao1.github.io/price-action-arena/)** · **[Download Offline Release →](https://github.com/AlphaMao1/price-action-arena/releases/latest)**

> **Fully Open-Sourced in v1.1.0** under the **[MIT License (Excluding Anthropic / Claude)](LICENSE)** with a clean 4-package modular architecture: Level Compiler, Causal AI Engine, Zero-Dependency Canvas Chart Engine, and Universal Web/Mobile Frontend.

An offline-first, zero-spoiler candlestick price action trading arena featuring **520 real forward-adjusted CN A-Share (T+1) & US Stock/ETF (T+0 long/short) setups** (strictly 1:1 balanced breakout vs. trap), a zero-leakage stateful LightGBM AI opponent, a 7-step interactive spotlight tutorial, 5-in-1 toggleable indicators (`20EMA`, `10EMA`, `60EMA`, `20-bar High/Low`, `CSI300/SPY Benchmark`), magnetic chart drawing with ATR auto-grading, and 4-frame post-match coaching reviews.

## Modular Architecture

```text
price-action-arena/
├── packages/
│   ├── level-compiler/     # Market data fetcher, 1:1 quality-gated level slicer & benchmark enricher
│   ├── ai-engine/          # Causal dual-stage LightGBM weights + stateful 10% position controller + review engine
│   ├── pa-chart-canvas/    # Zero-dependency High-DPI Canvas K-line renderer, 5-in-1 indicators & magnetic drawing
│   └── app-web/            # Responsive Desktop/Mobile/MiniTool frontend + single-file offline release builder
├── docs/                   # Zero-leakage methodology & consistency audit
├── schemas/                # Level JSON Schema contract
└── LICENSE                 # MIT License (Excluding Anthropic / Claude)
```

## Quick Start

```bash
git clone https://github.com/AlphaMao1/price-action-arena.git
cd price-action-arena
python -m http.server 8080
# Open http://127.0.0.1:8080/packages/app-web/index.html

# Build standalone offline HTML + Release ZIP + GitHub Pages
python packages/app-web/build_release.py
```

## License & Disclaimer

Licensed under **[MIT License (Excluding Anthropic / Claude)](LICENSE)**. Educational price-action simulation only; not investment advice.
