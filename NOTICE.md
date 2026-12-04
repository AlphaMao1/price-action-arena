# Scope & Source-Available Notice / 开源边界与使用说明

**Copyright (c) 2026 AlphaMao1. All Rights Reserved.**

This repository follows a **partial source-available** model under the **[PolyForm Noncommercial License 1.0.0](LICENSE)** (`SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0`).

---

## 1. Included in This Repository (Licensed under PolyForm Noncommercial 1.0.0)

You are welcome to inspect, learn from, fork, and use the following artifacts for **personal, educational, academic, and non-commercial research** purposes:

| Path / Distribution | Contents |
| :--- | :--- |
| [`packages/pa-chart-canvas/`](./packages/pa-chart-canvas/) | Standalone zero-dependency High-DPI HTML5 Canvas candlestick renderer, magnetic OHLC drawing tool (`hline` / `stop` / `trend`), ATR drawing grader, equity duel mini-chart, 5-axis skill radar SVG generator, and synthetic-data `demo.html`. |
| [`schemas/level-contract.schema.json`](./schemas/level-contract.schema.json) | Formal JSON Schema for blind-play OHLCV windows, zero-lookahead entry shift invariants, structural reference overlays, and bar-by-bar Price Action evidence cards. |
| [`docs/methodology.md`](./docs/methodology.md) / [`docs/methodology.zh-CN.md`](./docs/methodology.zh-CN.md) | Causal temporal purge specification, 10-rule Price Action consistency audit breakdown, market execution rules (`CN T+1` & `US/ETF T+0`), and out-of-sample benchmark protocol. |
| `gh-pages` & GitHub Releases (`v1.0.0+`) | Compiled bilingual web app and self-contained offline single-file HTML builds for free personal chart-reading practice. |

## 2. Kept Private (Not Distributed in Source Form)

To protect data curation effort and prevent commercial repackaging or paid courseware cloning, the following components remain strictly private and are **not** included in this repository:

- Raw historical OHLCV datasets (`79` CN A-share & US stock/ETF tickers, `176k` daily bars).
- Pattern-scanning, twin-failure pairing (`1:1` symmetric balance), and level-curation pipelines.
- Feature engineering, temporal cross-validation, LightGBM training code, calibrated model weights, and stateful sizing solver parameters.
- Production application orchestration and platform-specific packaging scripts.

## 3. Noncommercial Boundary & Disclaimer

- **Strictly Noncommercial**: Under `PolyForm Noncommercial 1.0.0`, neither the published source modules nor the compiled web/offline builds may be used for commercial purposes, sold, repackaged into paid courses/apps, or monetized without prior written permission from the author.
- **Educational Only**: All historical simulations, automated pattern annotations, and AI reviews are provided "AS IS" for educational practice only, are not guaranteed to be 100% accurate, and do **not** constitute investment or trading advice.

---

### 中文摘要

本仓库采用 **部分源码公开 + 在线/离线可玩发布** 模式，公开代码模块（[`packages/pa-chart-canvas/`](./packages/pa-chart-canvas/)、[`schemas/`](./schemas/)、[`docs/`](./docs/)）与官方编译可玩构建统一受 **[PolyForm Noncommercial License 1.0.0](LICENSE)** 约束：

- **允许**：免费在线试玩、下载离线单文件包自用、阅读与学习已公开的裸 K 画线渲染引擎与评测方法论、在**非商业**前提下做个人研究与二次练习。
- **禁止**：将本仓库源码、编译构建、208 关题库或 AI 输出用于任何商业用途、付费课程打包、收费小程序/App 套壳或反编译提取私有模型与数据集。
- **保密范围**：原始 79 只标的 17.6 万根前复权日线库、形态自动扫描与 1:1 孪生反例选关管线、LightGBM 特征与训练脚本、状态机调仓参数及生产打包脚本保留私有，不随本仓公开。
