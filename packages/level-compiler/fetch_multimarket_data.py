# -*- coding: utf-8 -*-
"""Fetch clean, forward-adjusted historical daily OHLCV across two real market regimes:
1. CN_ASHARE (A-shares: T+1, Long/Flat only) via BaoStock (adjustflag='2' forward-adjusted)
2. GLOBAL_T0 (US Equities + Gold/Silver/Oil/Macro ETFs: T+0, Long/Short bidirectional) via yfinance / akshare fallback

Date window: 2017-01-01 to 2026-04-30 (strictly >=7 months historical lag for compliance).
"""
from __future__ import annotations

import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
RAW_CN = ROOT / "data_raw" / "cn"
RAW_GL = ROOT / "data_raw" / "global"
RAW_CN.mkdir(parents=True, exist_ok=True)
RAW_GL.mkdir(parents=True, exist_ok=True)

START_DATE = "2017-01-01"
END_DATE = "2026-04-30"

CN_UNIVERSE: List[Tuple[str, str, str]] = [
    ("sh.000300", "沪深300", "宽基指数"),
    ("sh.600519", "贵州茅台", "食品饮料"),
    ("sz.000858", "五粮液", "食品饮料"),
    ("sh.600887", "伊利股份", "食品饮料"),
    ("sz.000333", "美的集团", "家用电器"),
    ("sh.600690", "海尔智家", "家用电器"),
    ("sz.002594", "比亚迪", "新能源汽车"),
    ("sh.600660", "福耀玻璃", "汽车零部件"),
    ("sz.300308", "中际旭创", "光模块算力"),
    ("sz.002475", "立讯精密", "消费电子"),
    ("sz.002371", "北方华创", "半导体设备"),
    ("sh.603501", "韦尔股份", "芯片设计"),
    ("sh.603986", "兆易创新", "存储芯片"),
    ("sz.002230", "科大讯飞", "人工智能"),
    ("sh.601138", "工业富联", "算力硬件"),
    ("sz.002415", "海康威视", "智能安防"),
    ("sz.000063", "中兴通讯", "通信设备"),
    ("sh.688036", "传音控股", "智能终端"),
    ("sh.688012", "中微公司", "半导体设备"),
    ("sz.300750", "宁德时代", "动力电池"),
    ("sz.300274", "阳光电源", "光伏储能"),
    ("sh.601012", "隆基绿能", "光伏龙头"),
    ("sz.300124", "汇川技术", "工业自动化"),
    ("sh.600406", "国电南瑞", "电网设备"),
    ("sh.600900", "长江电力", "水电公用"),
    ("sh.600089", "特变电工", "电力设备"),
    ("sz.300760", "迈瑞医疗", "医疗器械"),
    ("sh.600276", "恒瑞医药", "创新医药"),
    ("sh.603259", "药明康德", "医药研发"),
    ("sz.300015", "爱尔眼科", "医疗服务"),
    ("sh.600436", "片仔癀", "品牌中药"),
    ("sh.601899", "紫金矿业", "有色黄金"),
    ("sh.600309", "万华化学", "化工新材"),
    ("sh.600031", "三一重工", "工程机械"),
    ("sh.601088", "中国神华", "煤炭能源"),
    ("sh.603993", "洛阳钼业", "有色金属"),
    ("sh.600019", "宝钢股份", "钢铁制造"),
    ("sh.600150", "中国船舶", "船舶制造"),
    ("sh.601919", "中远海控", "航运物流"),
    ("sz.000338", "潍柴动力", "重卡动力"),
    ("sz.002352", "顺丰控股", "快递物流"),
    ("sh.600036", "招商银行", "股份制银行"),
    ("sh.601318", "中国平安", "综合保险"),
    ("sz.300059", "东方财富", "互联网券商"),
    ("sh.600030", "中信证券", "头部券商"),
    ("sz.002142", "宁波银行", "城商银行"),
    ("sz.000002", "万科A", "地产开发"),
    ("sh.600048", "保利发展", "地产央企"),
    ("sh.601888", "中国中免", "免税消费"),
]

GLOBAL_UNIVERSE: List[Tuple[str, str, str]] = [
    ("SPY", "标普500ETF", "美股宽基"),
    ("QQQ", "纳指100ETF", "科技宽基"),
    ("IWM", "罗素2000ETF", "中小盘宽基"),
    ("GLD", "黄金现货ETF", "贵金属"),
    ("SLV", "白银现货ETF", "贵金属"),
    ("USO", "原油基金ETF", "大宗能源"),
    ("TLT", "20年美债ETF", "宏观利率"),
    ("SMH", "半导体ETF", "全球芯片"),
    ("XLE", "美股能源ETF", "传统能源"),
    ("NVDA", "英伟达", "AI算力"),
    ("AAPL", "苹果", "消费科技"),
    ("MSFT", "微软", "云计算AI"),
    ("META", "Meta", "社交广告"),
    ("AMZN", "亚马逊", "电商云服务"),
    ("GOOGL", "谷歌", "搜索与AI"),
    ("TSLA", "特斯拉", "智能电动"),
    ("AMD", "超威半导体", "高性能芯片"),
    ("AVGO", "博通", "通信芯片"),
    ("NFLX", "奈飞", "流媒体"),
    ("CRM", "赛富时", "企业软件"),
    ("COST", "好市多", "仓储零售"),
    ("JPM", "摩根大通", "全球投行"),
    ("GS", "高盛集团", "投资银行"),
    ("XOM", "埃克森美孚", "石油巨头"),
    ("CAT", "卡特彼勒", "工业机械"),
    ("BA", "波音", "航空制造"),
    ("LLY", "礼来制药", "生物医药"),
    ("UNH", "联合健康", "医疗保险"),
    ("DIS", "迪士尼", "传媒娱乐"),
    ("UBER", "优步", "出行平台"),
]


def clean_ohlcv(df: pd.DataFrame, is_index: bool = False) -> pd.DataFrame:
    cols = ["date", "open", "high", "low", "close", "volume"]
    d = df[cols].copy()
    d["date"] = pd.to_datetime(d["date"]).dt.strftime("%Y-%m-%d")
    for c in ["open", "high", "low", "close", "volume"]:
        d[c] = pd.to_numeric(d[c], errors="coerce")
    d = d.dropna(subset=["open", "high", "low", "close"])
    d["volume"] = d["volume"].fillna(0.0)
    if not is_index:
        d = d[d["volume"] > 0]
    d = d[(d["low"] > 0) & (d["open"] > 0) & (d["close"] > 0)]
    # Enforce exact OHLC envelope consistency against minor rounding
    hi = np.maximum.reduce([d["high"].to_numpy(), d["open"].to_numpy(), d["close"].to_numpy()])
    lo = np.minimum.reduce([d["low"].to_numpy(), d["open"].to_numpy(), d["close"].to_numpy()])
    d["high"] = np.round(hi, 4)
    d["low"] = np.round(lo, 4)
    d["open"] = np.round(d["open"].to_numpy(), 4)
    d["close"] = np.round(d["close"].to_numpy(), 4)
    d = d.drop_duplicates(subset=["date"]).sort_values("date").reset_index(drop=True)
    # Check for corrupt unadjusted split jumps (>45% single-day gap in normal trading)
    if len(d) > 50:
        ret = d["close"].pct_change().abs()
        if (ret > 0.65).any():
            bad_idx = ret[ret > 0.65].index.tolist()
            # Keep segment after last extreme split artifact if any
            last_bad = max(bad_idx)
            if len(d) - last_bad >= 300:
                d = d.iloc[last_bad:].reset_index(drop=True)
            else:
                return pd.DataFrame()
    return d


def fetch_cn_baostock() -> List[dict]:
    import baostock as bs

    lg = bs.login()
    if lg.error_code != "0":
        raise RuntimeError(f"BaoStock login failed: {lg.error_msg}")

    summary = []
    try:
        for code, name, sector in CN_UNIVERSE:
            out_file = RAW_CN / f"{code.replace('.', '_')}.csv"
            if out_file.exists() and out_file.stat().st_size > 15_000:
                df_cached = pd.read_csv(out_file)
                if len(df_cached) >= 400:
                    summary.append({
                        "market": "CN_ASHARE", "code": code, "name": name, "sector": sector,
                        "rows": len(df_cached), "start": df_cached["date"].iloc[0], "end": df_cached["date"].iloc[-1],
                    })
                    continue

            is_idx = code == "sh.000300"
            fields = "date,open,high,low,close,volume" if is_idx else "date,open,high,low,close,volume,tradestatus"
            rs = bs.query_history_k_data_plus(
                code,
                fields,
                start_date=START_DATE,
                end_date=END_DATE,
                frequency="d",
                adjustflag="3" if is_idx else "2",  # '2' = forward-adjusted (前复权)
            )
            rows = []
            while (rs.error_code == "0") and rs.next():
                rows.append(rs.get_row_data())
            if not rows:
                print(f"[WARN] CN empty: {code} {name}")
                continue
            df = pd.DataFrame(rows, columns=rs.fields)
            if "tradestatus" in df.columns:
                df = df[df["tradestatus"] == "1"]
            df = clean_ohlcv(df, is_index=is_idx)
            if len(df) >= 350:
                df.to_csv(out_file, index=False, encoding="utf-8")
                summary.append({
                    "market": "CN_ASHARE", "code": code, "name": name, "sector": sector,
                    "rows": len(df), "start": df["date"].iloc[0], "end": df["date"].iloc[-1],
                })
                print(f"[CN OK] {code} {name}: {len(df)} bars ({df['date'].iloc[0]} ~ {df['date'].iloc[-1]})")
            else:
                print(f"[CN SKIP] {code} {name}: too few clean bars ({len(df)})")
    finally:
        bs.logout()
    return summary


def _fetch_one_global_ak(ticker: str) -> Optional[pd.DataFrame]:
    try:
        import akshare as ak
        df = ak.stock_us_daily(symbol=ticker, adjust="qfq")
        if df is not None and len(df) > 0:
            df = df[(df["date"].astype(str) >= START_DATE) & (df["date"].astype(str) <= END_DATE)]
            return df
    except Exception:
        return None
    return None


def _fetch_one_global_yf(ticker: str) -> Optional[pd.DataFrame]:
    try:
        import yfinance as yf
        tk = yf.Ticker(ticker)
        df = tk.history(start=START_DATE, end="2026-05-02", auto_adjust=True)
        if df is not None and len(df) > 0:
            df = df.reset_index()
            date_col = "Date" if "Date" in df.columns else df.columns[0]
            df = df.rename(columns={
                date_col: "date", "Open": "open", "High": "high",
                "Low": "low", "Close": "close", "Volume": "volume",
            })
            df["date"] = pd.to_datetime(df["date"]).dt.tz_localize(None).dt.strftime("%Y-%m-%d")
            df = df[(df["date"] >= START_DATE) & (df["date"] <= END_DATE)]
            return df
    except Exception:
        return None
    return None


def fetch_global_pool() -> List[dict]:
    summary = []
    for ticker, name, sector in GLOBAL_UNIVERSE:
        out_file = RAW_GL / f"{ticker}.csv"
        if out_file.exists() and out_file.stat().st_size > 15_000:
            df_cached = pd.read_csv(out_file)
            if len(df_cached) >= 400:
                summary.append({
                    "market": "GLOBAL_T0", "code": ticker, "name": name, "sector": sector,
                    "rows": len(df_cached), "start": df_cached["date"].iloc[0], "end": df_cached["date"].iloc[-1],
                })
                continue

        df = _fetch_one_global_yf(ticker)
        if df is None or len(df) < 350:
            df = _fetch_one_global_ak(ticker)
        if df is None or len(df) < 350:
            print(f"[GL WARN] Failed or short: {ticker} {name}")
            continue
        df = clean_ohlcv(df, is_index=False)
        if len(df) >= 350:
            df.to_csv(out_file, index=False, encoding="utf-8")
            summary.append({
                "market": "GLOBAL_T0", "code": ticker, "name": name, "sector": sector,
                "rows": len(df), "start": df["date"].iloc[0], "end": df["date"].iloc[-1],
            })
            print(f"[GL OK] {ticker} {name}: {len(df)} bars ({df['date'].iloc[0]} ~ {df['date'].iloc[-1]})")
        time.sleep(0.15)
    return summary


def main():
    t0 = time.time()
    print("=== Fetching A-Share Forward-Adjusted Daily Pool (BaoStock) ===")
    cn_sum = fetch_cn_baostock()
    print(f"CN pool done: {len(cn_sum)} symbols in {time.time() - t0:.1f}s")

    t1 = time.time()
    print("=== Fetching Global T+0 Bidirectional Pool (yfinance/akshare) ===")
    gl_sum = fetch_global_pool()
    print(f"Global pool done: {len(gl_sum)} symbols in {time.time() - t1:.1f}s")

    all_sum = cn_sum + gl_sum
    total_bars = sum(x["rows"] for x in all_sum)
    manifest = {
        "generated_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "start_date": START_DATE,
        "end_date": END_DATE,
        "cn_count": len(cn_sum),
        "global_count": len(gl_sum),
        "total_symbols": len(all_sum),
        "total_bars": total_bars,
        "symbols": all_sum,
    }
    manifest_path = ROOT / "data_raw" / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"=== COMPLETE: {len(all_sum)} symbols, {total_bars:,} clean daily bars -> {manifest_path} ===")


if __name__ == "__main__":
    main()
