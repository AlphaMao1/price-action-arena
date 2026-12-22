# -*- coding: utf-8 -*-
"""
Build single-file offline HTML playable release, offline ZIP, and GitHub Pages bundle
directly from the modular open-source packages (`ai-engine/`, `pa-chart-canvas/`, `app-web/`).
"""
from __future__ import annotations

import base64
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
PKG_DIR = APP_DIR.parent
REPO_ROOT = PKG_DIR.parent
VERSION = "v1.1.0"

OUT_PAGES = REPO_ROOT / "_dist_pages"
OUT_RELEASE = REPO_ROOT / "_dist_release"

JS_SOURCES = [
    APP_DIR / "web-bridge.js",
    PKG_DIR / "ai-engine" / "pa_model.js",
    APP_DIR / "data" / "pa_levels.js",
    APP_DIR / "data" / "pa_levels_2.js",
    APP_DIR / "knowledge-data.js",
    PKG_DIR / "ai-engine" / "ai-engine.js",
    PKG_DIR / "pa-chart-canvas" / "pa-chart-canvas.js",
    APP_DIR / "poster.js",
    APP_DIR / "app.js",
]


def find_esbuild() -> str | None:
    found = shutil.which("esbuild")
    if found:
        return found
    for p in Path(r"D:\Project\research-studio").rglob("esbuild.exe"):
        if p.is_file():
            return str(p)
    return None


def main() -> None:
    esbuild = find_esbuild()
    print("[Build] esbuild:", esbuild or "not found (using raw bundle)")

    parts = [f"/* Price Action Arena {VERSION} · MIT License (Excluding Anthropic / Claude) */", "(function(){"]
    for p in JS_SOURCES:
        assert p.is_file(), f"Missing {p}"
        parts.append(p.read_text(encoding="utf-8"))
    parts.append("})();")
    raw_js_str = "\n;\n".join(parts)
    raw_css_str = (APP_DIR / "style.css").read_text(encoding="utf-8")

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        if esbuild:
            raw_js = tmp_dir / "bundle.raw.js"
            min_js = tmp_dir / "bundle.min.js"
            min_css = tmp_dir / "style.min.css"
            raw_js.write_text(raw_js_str, encoding="utf-8")
            subprocess.run(
                [esbuild, str(raw_js), "--minify", "--legal-comments=none", "--target=es2017", "--charset=utf8", f"--outfile={min_js}"],
                check=True,
            )
            subprocess.run(
                [esbuild, str(APP_DIR / "style.css"), "--minify", "--legal-comments=none", "--charset=utf8", f"--outfile={min_css}"],
                check=True,
            )
            js_str = min_js.read_text(encoding="utf-8").strip()
            css_str = min_css.read_text(encoding="utf-8").strip()
        else:
            js_str = raw_js_str
            css_str = raw_css_str

    js_str = js_str.replace("</script>", "<\\/script>")
    fav_svg = (APP_DIR / "favicon.svg").read_text(encoding="utf-8")
    fav_b64 = base64.b64encode(fav_svg.encode("utf-8")).decode("ascii")

    single_html = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<meta name="description" content="K线价格行为实战台（Price Action Arena {VERSION}）— 520 局真实 A 股与美股/ETF 裸 K 盲测对决、零泄露因果 AI、7 步互动教学与 4 帧动态复盘。">
<title>K线价格行为实战台 · Price Action Arena {VERSION}</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,{fav_b64}">
<style>{css_str}</style>
</head>
<body>
<div id="app-root">
<div id="boot-shell" class="boot-shell"><div class="boot-card">
<span class="boot-kicker">520 局真实历史裸K · 10% 自由调仓 · AI 同台对决</span>
<h1 class="boot-title">K线价格行为实战台</h1>
<p class="boot-sub">在 A 股（T+1）与美股/ETF（T+0 双向）真实历史裸 K 上亲手画线、按 10% 调仓，与防偷看 AI 同台盲测对决。</p>
<div class="boot-chart-ph" aria-busy="true">正在载入 520 局真实历史行情…</div>
<p id="boot-status" class="boot-status" role="status">正在准备首局实战…</p>
</div></div>
</div>
<script>{js_str}</script>
</body>
</html>
"""

    if OUT_PAGES.exists():
        shutil.rmtree(OUT_PAGES)
    OUT_PAGES.mkdir(parents=True, exist_ok=True)
    (OUT_PAGES / "index.html").write_text(single_html, encoding="utf-8")
    (OUT_PAGES / "favicon.svg").write_text(fav_svg, encoding="utf-8")
    (OUT_PAGES / ".nojekyll").write_text("", encoding="utf-8")

    if OUT_RELEASE.exists():
        shutil.rmtree(OUT_RELEASE)
    OUT_RELEASE.mkdir(parents=True, exist_ok=True)

    html_name = f"price-action-arena-{VERSION}.html"
    zip_name = f"price-action-arena-{VERSION}-offline.zip"
    html_out = OUT_RELEASE / html_name
    zip_out = OUT_RELEASE / zip_name
    html_out.write_text(single_html, encoding="utf-8")

    readme_txt = (
        f"K线价格行为实战台 · Price Action Arena ({VERSION}) 离线单文件版\n"
        "================================================================\n\n"
        "怎么玩：\n"
        f"  1. 直接双击 `{html_name}`，用 Chrome / Edge / Safari / Firefox 打开即玩。\n"
        "  2. 100% 纯本地离线运行，内置 520 局真实历史 A 股(T+1)与美股/ETF(T+0)裸 K 关卡与防偷看 AI。\n"
        "  3. 首次进入自带 7 步游戏式聚光灯实操教学关（看 20EMA、下单、切换指标叠大盘、亲手磁吸画线、快进3日、复盘）。\n"
        "  4. 桌面端快捷键：左右方向键调 10% 仓位，Space 空格键确认推进下一棒。\n\n"
        "开源仓库与协议：\n"
        "  https://github.com/AlphaMao1/price-action-arena\n"
        "  License: MIT License (Excluding Anthropic / Claude)\n"
        "  免责声明：历史行情模拟仅供价格行为学学习与盘感训练，不构成任何投资建议。\n"
    )
    with zipfile.ZipFile(zip_out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr(html_name, single_html.encode("utf-8"))
        zf.writestr("README-PLAY.txt", readme_txt.encode("utf-8"))

    print(f"[Build] Single HTML : {html_out} ({html_out.stat().st_size / 1024:.1f} KB)")
    print(f"[Build] Offline ZIP : {zip_out} ({zip_out.stat().st_size / 1024:.1f} KB)")
    print(f"[Build] Pages Dir   : {OUT_PAGES}")


if __name__ == "__main__":
    main()
