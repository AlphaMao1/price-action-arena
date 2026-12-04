# `pa-chart-canvas`

Standalone zero-dependency High-DPI HTML5 Canvas candlestick renderer, magnetic OHLC drawing tool, ATR drawing grader, equity duel mini-chart, and 5-axis skill radar SVG generator extracted from **Price Action Arena**.

Licensed under **[PolyForm Noncommercial License 1.0.0](../../LICENSE)** (`SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`).

---

## Included Capabilities

- **High-DPI Candlestick & Volume Rendering (`KlineCanvas`)**: Crisp DPR-aware OHLC bodies, wicks, volume histogram, toggleable `20EMA`, `T0` decision anchor line, collision-free X-axis spacing, pinch/wheel zoom, and touch/mouse panning.
- **Magnetic OHLC Drawing Tools (`hline` / `stop` / `trend`)**: Snaps user clicks within `14px` to the nearest bar's `O/H/L/C`, supports dragging existing horizontal/stop lines, undo/clear, and live breach highlighting for defense stop lines.
- **Animated Post-Match Structural Overlays (`overlayLines`)**: Smooth cubic ease-out line drawing animation with automatic vertical label collision avoidance, plus stacked bar markers (`markers`).
- **Objective ATR Drawing Grader (`gradeUserDrawings`)**: Grades player-drawn horizontal key levels and defense stop lines against structural anchors normalized by `ATR_0`.
- **Companion Visualizers**: `renderCandleThumb()`, `renderEquityMini()`, and `renderRadarSvg()`.

## Try the Standalone Synthetic Demo

Open [`demo.html`](./demo.html) directly in any modern browser (no build step, no server, zero proprietary levels or AI weights — runs on a deterministic synthetic 75-bar breakout sample).

```html
<canvas id="chart"></canvas>
<script src="./pa-chart-canvas.js"></script>
<script>
  const chart = new window.PA_CHART.KlineCanvas(document.getElementById('chart'), {
    lang: 'en', // 'en' | 'zh'
    onUserLinesChange: (lines) => console.log('Drawn lines:', lines),
  });
  chart.setData({
    bars,            // [{ o, h, l, c, v, ema, label }]
    t0Index: 59,
    paletteKey: 'us', // 'us' (green up) | 'cn' (red up)
    showEma: true,
    markers: [],
    overlayLines: [],
  });
</script>
```
