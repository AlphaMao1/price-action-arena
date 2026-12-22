# `packages/level-compiler` — 关卡与行情编译体系

本模块负责从真实前复权日线行情中**自动扫描、质检、平衡筛选并编译盲测关卡**，与前端 UI 和 AI 推理引擎完全解耦。

## 文件职责

| 文件 | 职责 |
| :--- | :--- |
| `fetch_multimarket_data.py` | 拉取 A 股 + 美股/ETF 真实前复权日线行情至 `data_raw/` |
| `build_pa_arena_pack.py` | 7 大价格行为母题扫描、`classify_episode_outcome()` 硬性定量门禁（过滤连板/死鱼横盘、正反例 1:1 校验）与 4 帧复盘画线/文案生成器 |
| `build_pa_arena_v31.py` | 双层因果 LightGBM 训练、同标的 `≥ 40` 交易日防重叠切关、导出分片关卡包 `pa_levels.js` + `pa_levels_2.js`（共 520 局） |
| `enrich_benchmark_context.py` | 为每局宽窗口日线注入严格因果对齐的同期大盘点位（A 股→沪深300，美股→SPY） |
| `audit_and_refine_pa.py` | 全库盘面证据符号一致性与文案自动化审计 |

## 快速重编译 / 扩充题库

```bash
# 1. 拉取或更新本地日线行情（可选）
python fetch_multimarket_data.py

# 2. 训练因果模型并编译 520 局正反例 1:1 关卡包（需 numpy / pandas / lightgbm）
uv run --with lightgbm --with pandas --with numpy python build_pa_arena_v31.py

# 3. 注入同期沪深300 / SPY 大盘点位
python enrich_benchmark_context.py
```

修改 `build_pa_arena_v31.py` 中的 `quota = 20` 即可自由调节题库总规模（26 个市场×母题×正反例分组，默认 `26 × 20 = 520` 局）。
