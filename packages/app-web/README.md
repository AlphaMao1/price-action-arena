# `packages/app-web` — 桌面 & 移动端全功能前端应用（Web / 小红书双端）

一套纯静态 HTML/CSS/JS 前端代码同时驱动 **浏览器桌面三栏版 / 手机一屏锁定版 / 离线单文件 HTML / 小红书离线小工具**。

## 关键文件

- `index.html` + `web-bridge.js`：浏览器/桌面端直接运行的入口（基于 `localStorage` 持久化 + 一键下载战报 PNG）。
- `xhs-bridge.js`：小红书离线小工具桥接层（接入 `getWindowInfo` 胶囊避让、`setStorage` 持久化、`vibrateShort` 触感与 `interactionOpenApi` 一键晒战绩到评论区）。
- `app.js` + `style.css`：Attio 清冷精密亮色主实战屏、移动端 `100vh` 一屏无滚动、7 步游戏式聚光灯实操教学关、五合一指标浮层、4 帧复盘、6 讲学堂与五维档案。
- `build_release.py`：一键构建单文件离线 HTML（`price-action-arena-v1.1.0.html`）、离线发布 ZIP 与 GitHub Pages 产物。

## 本地运行与打包

```bash
# 本地预览（任意静态服务器，在仓库根目录运行）
python -m http.server 8080
# 浏览器打开 http://127.0.0.1:8080/packages/app-web/index.html

# 一键打包离线单文件 HTML + Release ZIP + GitHub Pages
python packages/app-web/build_release.py
```
