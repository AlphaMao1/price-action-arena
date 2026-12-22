# `packages/ai-engine` — 零泄露因果 AI 对手与复盘诊断引擎

本模块是纯 ES2017 JavaScript（零外部依赖、兼容 Chrome 61+ 与离线 WebView）的端侧 AI 推理与复盘引擎，与 UI 完全解耦。

## 文件职责

| 文件 | 职责 |
| :--- | :--- |
| `pa_model.js` | 导出的双层因果 LightGBM 树模型权重（28.5 KB）与市场交易规则/母题元数据 |
| `ai-engine.js` | 100% 因果逐棒特征计算、离散 10% 仓位有状态控制器（含 T0 试探上限、结构止损硬砍、高潮老仓风控）、赛后个人五维诊断与外部大模型深拆提示词生成器 |

## 如何替换你自己的 AI 策略

只需在 `ai-engine.js` 中替换或扩展 `createPlayableInstance()` 生成的 `aiDaily` 逐日动作数组（每拍返回合法 10% 离散目标仓位，严格只读取截止 `T+k` 的历史 OHLCV），即可无缝接入强化学习、纯 Al Brooks 规则状态机或任意自定义量化策略。
