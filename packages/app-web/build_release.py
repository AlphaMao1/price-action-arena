# -*- coding: utf-8 -*-
"""
Build single-file bilingual (ZH default / ?lang=en) offline HTML playable release,
offline ZIP, and GitHub Pages bundle directly from the modular open-source packages
(`ai-engine/`, `pa-chart-canvas/`, `app-web/`).
"""
from __future__ import annotations

import base64
import json
import re
import shutil
import subprocess
import tempfile
import zipfile
from pathlib import Path

APP_DIR = Path(__file__).resolve().parent
PKG_DIR = APP_DIR.parent
REPO_ROOT = PKG_DIR.parent
I18N_DIR = APP_DIR / "i18n"
VERSION = "v1.1.0"

OUT_PAGES = REPO_ROOT / "_dist_pages"
OUT_RELEASE = REPO_ROOT / "_dist_release"

DATA_SOURCES = [
    APP_DIR / "web-bridge.js",
    APP_DIR / "data" / "pa_levels.js",
    APP_DIR / "data" / "pa_levels_2.js",
]

UI_SOURCES = [
    PKG_DIR / "ai-engine" / "pa_model.js",
    APP_DIR / "knowledge-data.js",
    PKG_DIR / "ai-engine" / "ai-engine.js",
    PKG_DIR / "pa-chart-canvas" / "pa-chart-canvas.js",
    APP_DIR / "poster.js",
    APP_DIR / "app.js",
]

CJK_RE = re.compile(r"[\u4e00-\u9fff]")


def find_esbuild() -> str | None:
    found = shutil.which("esbuild")
    if found:
        return found
    for p in Path(r"D:\Project\research-studio").rglob("esbuild.exe"):
        if p.is_file():
            return str(p)
    return None


def translate_js_source(src: str, ui_dict: dict[str, str]) -> str:
    """
    Quote-aware JS string literal translator:
    - Skips line comments (//...) and block comments (/*...*/)
    - Translates single/double/template string bodies using longest-first exact dict lookup
    - Escapes newly introduced quotes matching the surrounding delimiter so JS always stays valid
    - Preserves '中文' intentionally used by the EN/中文 language toggle button
    """
    keys_sorted = sorted(ui_dict.keys(), key=len, reverse=True)
    out: list[str] = []
    i = 0
    n = len(src)

    def _prev_sig_char() -> str:
        j = len(out) - 1
        while j >= 0:
            s = out[j]
            k = len(s) - 1
            while k >= 0:
                ch = s[k]
                if not ch.isspace():
                    return ch
                k -= 1
            j -= 1
        return ""

    while i < n:
        ch = src[i]
        # Line comment
        if ch == "/" and i + 1 < n and src[i + 1] == "/":
            end = src.find("\n", i)
            if end < 0:
                out.append(src[i:])
                break
            out.append(src[i : end + 1])
            i = end + 1
            continue
        # Block comment
        if ch == "/" and i + 1 < n and src[i + 1] == "*":
            end = src.find("*/", i + 2)
            if end < 0:
                out.append(src[i:])
                break
            out.append(src[i : end + 2])
            i = end + 2
            continue
        # Regex literal heuristic (avoid swallowing quotes inside regexes)
        if ch == "/" and _prev_sig_char() in {"", "(", ",", "=", ":", "[", "!", "&", "|", "?", ";", "{", "}", "\n"}:
            j = i + 1
            in_cls = False
            while j < n:
                rc = src[j]
                if rc == "\\":
                    j += 2
                    continue
                if rc == "[":
                    in_cls = True
                elif rc == "]":
                    in_cls = False
                elif rc == "/" and not in_cls:
                    j += 1
                    while j < n and src[j].isalpha():
                        j += 1
                    break
                elif rc == "\n":
                    j = i + 1
                    break
                j += 1
            out.append(src[i:j])
            i = j
            continue
        # String literal
        if ch in {"'", '"', "`"}:
            quote = ch
            j = i + 1
            while j < n:
                sc = src[j]
                if sc == "\\":
                    j += 2
                    continue
                if sc == quote:
                    break
                j += 1
            body = src[i + 1 : j]
            if CJK_RE.search(body) and body != "中文":
                new_body = body
                for k in keys_sorted:
                    if k in new_body:
                        val = ui_dict[k]
                        # Escape unescaped matching quote characters introduced by the translation
                        if quote == "'":
                            val = re.sub(r"(?<!\\)'", r"\\'", val)
                        elif quote == '"':
                            val = re.sub(r'(?<!\\)"', r'\\"', val)
                        else:
                            val = re.sub(r"(?<!\\)`", r"\\`", val)
                        new_body = new_body.replace(k, val)
                out.append(quote + new_body + quote)
            else:
                out.append(src[i : j + 1])
            i = j + 1
            continue
        out.append(ch)
        i += 1
    return "".join(out)


def minify_js(esbuild: str | None, tmp_dir: Path, name: str, code: str) -> str:
    if not esbuild:
        return code
    raw = tmp_dir / f"{name}.raw.js"
    out = tmp_dir / f"{name}.min.js"
    raw.write_text(code, encoding="utf-8")
    subprocess.run(
        [esbuild, str(raw), "--minify", "--legal-comments=none", "--target=es2017", "--charset=utf8", f"--outfile={out}"],
        check=True,
    )
    return out.read_text(encoding="utf-8").strip().replace("</script>", "<\\/script>")


def main() -> None:
    esbuild = find_esbuild()
    print("[Build] esbuild:", esbuild or "not found (using raw bundle)")

    ui_dict: dict[str, str] = json.loads((I18N_DIR / "ui_zh_en.json").read_text(encoding="utf-8"))
    levels_dict: dict[str, str] = json.loads((I18N_DIR / "levels_zh_en.json").read_text(encoding="utf-8"))
    print(f"[Build] i18n dicts: UI={len(ui_dict)}, Levels={len(levels_dict)}")

    data_parts = []
    for p in DATA_SOURCES:
        assert p.is_file(), f"Missing {p}"
        data_parts.append(p.read_text(encoding="utf-8"))
    raw_data_js = "(function(){\n" + "\n;\n".join(data_parts) + "\n})();"

    zh_ui_parts = []
    en_ui_parts = []
    for p in UI_SOURCES:
        assert p.is_file(), f"Missing {p}"
        src = p.read_text(encoding="utf-8")
        zh_ui_parts.append(src)
        en_ui_parts.append(translate_js_source(src, ui_dict))

    raw_zh_ui = "function __paaRunZH(){\n" + "\n;\n".join(zh_ui_parts) + "\n}"
    raw_en_ui = "function __paaRunEN(){\n" + "\n;\n".join(en_ui_parts) + "\n}"

    # Static check: report any leftover CJK string literals in raw_en_ui (excluding comments and '中文')
    leftover = set()
    for m in re.finditer(r"""'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)" """, raw_en_ui):
        s = m.group(1) if m.group(1) is not None else m.group(2)
        if s and s != "中文" and CJK_RE.search(s):
            leftover.add(s[:80])
    if leftover:
        print(f"[Build] WARN leftover CJK literals in EN UI ({len(leftover)}):", sorted(leftover)[:10])
    else:
        print("[Build] EN UI string literal audit: 0 leftover CJK literals!")

    levels_map_json = json.dumps(levels_dict, ensure_ascii=False, separators=(",", ":")).replace("</script>", "<\\/script>")
    # Apply level translations in-place only when lang === 'en'
    apply_levels_js = (
        f"window.__PAA_LEVELS_EN__={levels_map_json};"
        "function __paaTranslateLevels(){"
        "var m=window.__PAA_LEVELS_EN__;if(!m||!window.PA_LEVELS||!window.PA_LEVELS.levels)return;"
        "var walk=function(o){"
        "if(!o||typeof o!=='object')return;"
        "if(Array.isArray(o)){for(var i=0;i<o.length;i++){var v=o[i];if(typeof v==='string'){if(m[v])o[i]=m[v];}else if(v&&typeof v==='object'){walk(v);}}return;}"
        "for(var k in o){if(!Object.prototype.hasOwnProperty.call(o,k))continue;var x=o[k];if(typeof x==='string'){if(m[x])o[k]=m[x];}else if(x&&typeof x==='object'){walk(x);}}"
        "};walk(window.PA_LEVELS.levels);}"
    )

    boot_lang_js = (
        "(function(){"
        "var lang='zh';"
        "try{"
        "var q=new URLSearchParams(location.search).get('lang');"
        "if(q==='en'||q==='zh'){lang=q;try{localStorage.setItem('paa_lang',q);}catch(e){}}"
        "else{var s=localStorage.getItem('paa_lang');if(s==='en'||s==='zh')lang=s;}"
        "}catch(e){}"
        "window.__PAA_LANG__=lang;"
        "if(lang==='en'){"
        "document.documentElement.lang='en';"
        f"document.title='Price Action Arena {VERSION}';"
        f"var md=document.querySelector('meta[name=\"description\"]');if(md)md.setAttribute('content','Price Action Arena {VERSION} — 520 real CN A-Share (T+1) & US/ETF (T+0) blind candlestick duels, zero-leakage causal AI, 7-step spotlight tutorial, and 4-frame post-match reviews.');"
        "var t=function(sel,txt){var el=document.querySelector(sel);if(el)el.textContent=txt;};"
        "t('.boot-kicker','520 Real Historical Setups · 10% Position Steps · Blind AI Duel');"
        "t('.boot-title','Price Action Arena');"
        "t('.boot-sub','Draw levels, scale in 10% steps on real CN A-Share (T+1) and US/ETF (T+0 long/short) charts, and duel a zero-leakage AI.');"
        "t('.boot-chart-ph','Loading 520 real historical setups…');"
        "t('#boot-status','Preparing your first match…');"
        "}"
        "})();"
    )

    raw_css_str = (APP_DIR / "style.css").read_text(encoding="utf-8")
    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        data_js = minify_js(esbuild, tmp_dir, "data", raw_data_js)
        zh_js = minify_js(esbuild, tmp_dir, "ui_zh", raw_zh_ui)
        en_js = minify_js(esbuild, tmp_dir, "ui_en", raw_en_ui)
        if esbuild:
            min_css = tmp_dir / "style.min.css"
            subprocess.run(
                [esbuild, str(APP_DIR / "style.css"), "--minify", "--legal-comments=none", "--charset=utf8", f"--outfile={min_css}"],
                check=True,
            )
            css_str = min_css.read_text(encoding="utf-8").strip()
        else:
            css_str = raw_css_str

    fav_svg = (APP_DIR / "favicon.svg").read_text(encoding="utf-8")
    fav_b64 = base64.b64encode(fav_svg.encode("utf-8")).decode("ascii")

    dispatch_js = (
        f"/* Price Action Arena {VERSION} · Bilingual ZH/EN · MIT License (Excluding Anthropic / Claude) */\n"
        f"{data_js}\n"
        f"if(window.__PAA_LANG__==='en'){{{apply_levels_js}\n{en_js}\n__paaTranslateLevels();__paaRunEN();}}"
        f"else{{{zh_js}\n__paaRunZH();}}"
    )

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
<script>{boot_lang_js}</script>
<script>{dispatch_js}</script>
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
        f"Price Action Arena / K线价格行为实战台 ({VERSION}) Bilingual Offline Single-File Edition\n"
        "========================================================================================\n\n"
        "How to Play / 怎么玩:\n"
        f"  1. Open `{html_name}` in Chrome / Edge / Safari / Firefox (works 100% offline!).\n"
        "  2. Switch anytime between English and Chinese using the top-bar `EN / 中文` button (or append `?lang=en`).\n"
        "  3. Built-in 520 real CN A-Share (T+1) & US Stock/ETF (T+0 long/short) setups + zero-leakage causal AI.\n"
        "  4. First visit includes a 7-step interactive spotlight tutorial.\n"
        "  5. Desktop shortcuts: Left/Right arrows adjust position by 10%, Space advances to the next bar.\n\n"
        "Repository & License:\n"
        "  https://github.com/AlphaMao1/price-action-arena\n"
        "  License: MIT License (Excluding Anthropic / Claude)\n"
        "  Disclaimer: Educational price-action simulation only; not investment advice.\n"
    )
    with zipfile.ZipFile(zip_out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        zf.writestr(html_name, single_html.encode("utf-8"))
        zf.writestr("README-PLAY.txt", readme_txt.encode("utf-8"))

    print(f"[Build] Single HTML : {html_out} ({html_out.stat().st_size / 1024:.1f} KB)")
    print(f"[Build] Offline ZIP : {zip_out} ({zip_out.stat().st_size / 1024:.1f} KB)")
    print(f"[Build] Pages Dir   : {OUT_PAGES}")


if __name__ == "__main__":
    main()
