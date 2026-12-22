# Price Action Arena（K线价格行为实战台）

**简体中文** | **[English README →](README.en.md)** · **[在线直玩（GitHub Pages） →](https://alphamao1.github.io/price-action-arena/)** · **[下载离线单文件版 →](https://github.com/AlphaMao1/price-action-arena/releases/latest)**

> **v1.1.0 全面开源！** 采用 **[MIT License (Excluding Anthropic / Claude)](LICENSE)**，完整公开 **关卡与行情编译体系**、**零泄露因果 AI 引擎**、**裸 K 磁吸画线 Canvas 引擎** 与 **Web / 移动端 / 小红书小工具前端** 四大解耦模块。

一款零安装、免 API Key、100% 离线可运行的真实裸 K 价格行为实战与复盘平台：内置 **520 局真实前复权 A 股（T+1）与美股/ETF（T+0 双向）** 历史日线波段（正反例严格 1:1 盲排防剧透），支持手把手 7 步游戏式聚光灯实操教学、10% 精细调仓、五合一指标自由叠加（默认 `20EMA` + `10/60EMA` + `20日高低` + `沪深300/SPY大盘叠线`）、磁吸画线与赛后 4 帧动态复盘。

---

## 即点即玩（零安装 · 免梯子 · 全离线）

- **在线直玩（手机 / 电脑浏览器通用）**：**[alphamao1.github.io/price-action-arena](https://alphamao1.github.io/price-action-arena/)**
- **离线单文件可玩版（GitHub Releases）**：前往 **[Releases 页面](https://github.com/AlphaMao1/price-action-arena/releases/latest)** 下载 `price-action-arena-v1.1.0-offline.zip`（或直接下载单个 `.html` 文件），双击用任意浏览器即可离线畅玩。
- **小红书端内小工具**：在小红书搜索「**K线价格行为实战台**」直接体验移动端原生版，支持击败 AI / 跑赢大盘一键晒战报到评论区。

<p align="center">
  <img src="./assets/v110_mobile_tutorial.png" alt="v1.1.0 游戏式聚光灯实操教学关" width="44%" />
  &nbsp;&nbsp;
  <img src="./assets/v110_mobile_indicators.png" alt="v1.1.0 一屏锁定主屏与五合一指标" width="44%" />
</p>

---

## v1.1.0 核心升级亮点

1. **一屏锁定、零下滑直达买入（Attio 清冷精密亮色 UI）**
   - 移动端主屏严格锁死 `100vh` 无滚动，大幅放大核心收益率、目标仓位与操作按键字号；保留 **10% 步进拖动滑块 + 5 个大按钮快捷档位**，动态主按钮（`买入至 50%` / `加仓` / `减仓` / `清仓` / `做空`）永远常驻底部，彻底告别下滑找买入键。
2. **首次进入：7 步游戏式聚光灯实操教学关**
   - 全屏暗色聚光灯镂空高亮真实控件，手把手带你走完第一单：看懂 `20EMA` 下单 → 看懂人机同拍亮牌 → 亲手打开「指标」叠加大盘与均线 → 亲手在 K 线上画一条磁吸支撑/止损线 → 体验「快进3日」→ 认识底部「题库 / 学堂 / 档案」→ 进复盘看画线批改。
3. **五合一「指标」悬浮开关**
   - 图表右上角仅留「指标」与「画线」两键，浮层覆盖 0px 挤压下方按钮，自由组合 **`20EMA`（默认开）/ `10EMA` / `60EMA` / `20日高低箱体` / `沪深300(SPY)同期大盘叠线`**。
4. **题库扩充至 520 局 + 全库防重复**
   - 从 208 局扩充至 **520 局**（13 个市场×母题分组各 40 局，正反例严格 1:1，同标的间隔 `≥ 40` 个交易日，2024–2026 样本外占 269 局 / 51.7%），本地持久化记录已玩关卡，整库刷完前不重复出题。
5. **复盘去噪 + 一键晒战绩**
   - 清理冗余小字与脚注，聚焦核心结论与人机逐日仓位 PK；支持生成 3:4 高清战报海报，小红书端支持一键晒图到评论区，Web 端一键下载战报并复制战绩文案。

---

## 四大解耦开源架构（方便二次开发与社区维护）

仓库按职责拆分为四个完全独立的模块，改动任何一层都不会污染其他层：

```text
price-action-arena/
├── packages/
│   ├── level-compiler/     # 【体系 1】行情抓取、正反例 1:1 质检切关、大盘基准注入与分片编译
│   ├── ai-engine/          # 【体系 2】双层因果 LightGBM 权重 + 有状态 10% 仓位控制器 + 复盘诊断
│   ├── pa-chart-canvas/    # 【体系 3】零依赖高分屏 Canvas 裸K引擎 + 五合一指标 + 磁吸画线与雷达图
│   └── app-web/            # 【体系 4】Web 桌面/移动端 + 小红书小工具双端前端 + 一键单文件打包脚本
├── docs/                   # 因果时间隔离方法论与一致性审计报告
├── schemas/                # 盲测关卡 JSON Schema 契约
└── LICENSE                 # MIT License (Excluding Anthropic / Claude)
```

| 模块 | 目录 | 独立维护什么 |
| :--- | :--- | :--- |
| **关卡与行情编译体系** | [`packages/level-compiler/`](./packages/level-compiler/) | 更新最新 A 股/美股日线、调优正反例筛选门禁、扩充到更多标的或期货/加密品种 |
| **零泄露因果 AI 引擎** | [`packages/ai-engine/`](./packages/ai-engine/) | 替换或升级对手盘策略（LightGBM / 强化学习 / 纯价格行为状态机）与复盘诊断逻辑 |
| **裸 K 渲染与画线引擎** | [`packages/pa-chart-canvas/`](./packages/pa-chart-canvas/) | 零依赖 Canvas 2D K 线渲染、五合一指标、磁吸画线与 ATR 自动批改，可直接嵌入其他项目 |
| **桌面/移动/小工具前端** | [`packages/app-web/`](./packages/app-web/) | UI 交互、7 步教学关、学堂/题库/档案页面，以及一键打包单文件离线 HTML / 小红书 ZIP |

---

## 本地运行与一键构建 Release

```bash
# 1. 克隆仓库并本地运行（零 npm 依赖，任意静态服务器即可）
git clone https://github.com/AlphaMao1/price-action-arena.git
cd price-action-arena
python -m http.server 8080
# 打开 http://127.0.0.1:8080/packages/app-web/index.html

# 2. 一键打包离线单文件 HTML + Release ZIP + GitHub Pages
python packages/app-web/build_release.py
```

---

## 开源协议与免责声明

- 本项目全量源码采用 **[MIT License (Excluding Anthropic / Claude)](LICENSE)** 开源，欢迎个人学习、二次开发与社区共建（明确排除 Anthropic / Claude 相关主体及产品使用）。
- 本工具全部历史行情模拟、形态标注与 AI 复盘仅用于价格行为学学习与盘感训练，**不构成任何证券投资建议**。
