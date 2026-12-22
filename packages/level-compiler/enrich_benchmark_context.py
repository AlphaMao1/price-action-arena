# -*- coding: utf-8 -*-
"""Enrich all 208 levels in src/data/pa_levels.js with real aligned market benchmark closes (`bm`).

- CN levels -> sh_000300.csv (沪深300 real index points, rounded to 1 decimal)
- GL levels -> SPY.csv (SPY real close price, rounded to 2 decimals)
"""
from __future__ import annotations

import bisect
import csv
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEVELS_SRC = ROOT / "src" / "data" / "pa_levels.js"
LEVELS_ART = ROOT / "engine_v3" / "artifacts" / "pa_levels.js"


def load_series(fp: Path) -> tuple[list[str], list[float]]:
    dates: list[str] = []
    closes: list[float] = []
    with fp.open("r", encoding="utf-8-sig") as f:
        reader = csv.DictReader(f)
        assert reader.fieldnames
        dcol = [c for c in reader.fieldnames if "date" in c.lower()][0]
        ccol = [c for c in reader.fieldnames if c.lower() == "close"][0]
        for row in reader:
            d = row[dcol].strip()[:10]
            try:
                v = float(row[ccol])
                dates.append(d)
                closes.append(v)
            except Exception:
                pass
    return dates, closes


def lookup_causal(bm_dates: list[str], bm_closes: list[float], target_date: str) -> float:
    pos = bisect.bisect_right(bm_dates, target_date) - 1
    if pos < 0:
        pos = 0
    return bm_closes[pos]


def enrich_list(levels: list[dict], stock_map, cn_bm_d, cn_bm_c, gl_bm_d, gl_bm_c) -> dict:
    samples = {}
    for lv in levels:
        mkt = lv["mkt"]
        code = lv["code"]
        ds, cs = stock_map.get((mkt, code)) or stock_map[(mkt, code.replace(".", "_"))]
        t0_date = lv["dates"][0]
        anchor = lv["anchor"]
        n = len(lv["c"])
        t0_pos = ds.index(t0_date)
        start_pos = t0_pos - anchor
        assert start_pos >= 0 and start_pos + n <= len(ds), f"Slice OOB for {lv['id']}"

        bm_d, bm_c = (cn_bm_d, cn_bm_c) if mkt == "CN" else (gl_bm_d, gl_bm_c)
        bar_dates = ds[start_pos : start_pos + n]
        decimals = 1 if mkt == "CN" else 2
        bm_vals = [round(lookup_causal(bm_d, bm_c, d), decimals) for d in bar_dates]
        lv["bm"] = bm_vals
        if mkt not in samples:
            samples[mkt] = (lv["id"], t0_date, bm_vals[anchor])
    return samples


def main() -> int:
    cn_bm_d, cn_bm_c = load_series(ROOT / "data_raw" / "cn" / "sh_000300.csv")
    gl_bm_d, gl_bm_c = load_series(ROOT / "data_raw" / "global" / "SPY.csv")

    stock_map: dict[tuple[str, str], tuple[list[str], list[float]]] = {}
    for sub, mkt in [("cn", "CN"), ("global", "GL")]:
        for fp in (ROOT / "data_raw" / sub).glob("*.csv"):
            ds, cs = load_series(fp)
            stock_map[(mkt, fp.stem)] = (ds, cs)
            stock_map[(mkt, fp.stem.replace("_", "."))] = (ds, cs)

    txt = LEVELS_SRC.read_text(encoding="utf-8")
    m = re.search(r"window\.PA_LEVELS\s*=\s*", txt)
    assert m, "Cannot locate window.PA_LEVELS assignment"
    prefix = txt[: m.end()]
    payload_str = txt[m.end() :].strip()
    has_semi = payload_str.endswith(";")
    if has_semi:
        payload_str = payload_str[:-1].strip()
    data = json.loads(payload_str)
    levels = data["levels"] if isinstance(data, dict) else data
    samples = enrich_list(levels, stock_map, cn_bm_d, cn_bm_c, gl_bm_d, gl_bm_c)

    out_json = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    out_text = prefix + out_json + (";\n" if has_semi else "\n")
    LEVELS_SRC.write_text(out_text, encoding="utf-8")
    if LEVELS_ART.parent.exists():
        LEVELS_ART.write_text(out_text, encoding="utf-8")

    total_enriched = len(levels)
    levels2_src = ROOT / "src" / "data" / "pa_levels_2.js"
    levels2_art = ROOT / "engine_v3" / "artifacts" / "pa_levels_2.js"
    if levels2_src.exists():
        t2 = levels2_src.read_text(encoding="utf-8")
        i_start = t2.index("concat(") + len("concat(")
        i_end = t2.rindex(");window.PA_LEVELS.count")
        part2 = json.loads(t2[i_start:i_end])
        enrich_list(part2, stock_map, cn_bm_d, cn_bm_c, gl_bm_d, gl_bm_c)
        out2 = t2[:i_start] + json.dumps(part2, ensure_ascii=False, separators=(",", ":")) + t2[i_end:]
        levels2_src.write_text(out2, encoding="utf-8")
        if levels2_art.parent.exists():
            levels2_art.write_text(out2, encoding="utf-8")
        total_enriched += len(part2)
        print(f"pa_levels_2.js size: {len(out2.encode('utf-8'))/1024:.1f} KB")

    print(f"Enriched {total_enriched} levels with real benchmark closes. pa_levels.js size: {len(out_text.encode('utf-8'))/1024:.1f} KB")
    print("Samples:", samples)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
