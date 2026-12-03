#!/usr/bin/env python3
"""
VAMOD Backtester - Order Flow Setup Performance Analyzer v2
Processa cryptoidx_ticks.jsonl e gera backtest_results.json

NOTA SOBRE THRESHOLDS:
  Crypto IDX da Binomo tem spread ≈ 0 nos dados históricos (bid≈ask≈rate).
  Os dados de DOM (Order Book) com volumes reais NÃO existem no histórico.
  Por isso os thresholds são ADAPTADOS para a realidade dos dados:
  - Setup A: buy_pct ≥ 55% (live usa 65% com DOM real)
  - Setup C: move ≥ 1 pip absoluto (live usa ppm com DOM)
  - Setup D: repeat ≥ 1 (live usa ≥ 3)
  - Score mínimo: 40 (menos indicadores disponíveis no backtest)
"""
import argparse
import json, os
from datetime import datetime, timezone
from collections import defaultdict

BASE_DIR  = os.path.dirname(os.path.abspath(__file__))
TICKS_FILE = os.path.join(BASE_DIR, "data", "cryptoidx_ticks.jsonl")
OUT_FILE   = os.path.join(BASE_DIR, "data", "backtest_results.json")

# ── Thresholds adaptados ao dado histórico ───────────────────────────────────
SCORE_THRESHOLD      = 40    # live usa 70, mas temos menos indicadores no BT
MIN_TICKS_PER_CANDLE = 20

# ── Modo STRICT: thresholds idênticos ao live (signal_hud.js) ─────────────
# Usado com: python backtest_engine.py --strict
STRICT_SCORE_THRESHOLD = 70
STRICT_A_STRONG        = 65
STRICT_A_WEAK          = 55
STRICT_C_MIN_PIPS      = 2.0
STRICT_D_MIN_REPEAT    = 3

# Setup A — direção dos ticks (proxy do Tug-of-War)
A_STRONG  = 60   # buy_pct >= 60% → +30pts CALL  |  sell_pct >= 60% → +30pts PUT
A_WEAK    = 55   # buy_pct >= 55% → +20pts CALL  |  sell_pct >= 55% → +20pts PUT

# Setup C — movimento em pips absolutos (proxy do Delta)
C_MIN_PIPS = 1.0   # >= 1 pip de movimento líquido na vela

# Setup D — ticks repetidos (proxy do Iceberg)
D_MIN_REPEAT = 1   # live usa 3, mas no histórico é bem raro
# ─────────────────────────────────────────────────────────────────────────────


def load_candles():
    """
    Lê o JSONL e agrupa por vela M1.
    - up_ticks: quantas vezes o rate subiu em relação ao tick anterior
    - dn_ticks: quantas vezes o rate caiu
    - repeat_count: quantas vezes rate == rate anterior (tick "congelado")
    """
    candles = defaultdict(lambda: {
        "prices": [], "up_ticks": 0, "dn_ticks": 0,
        "repeat_count": 0, "_dt": None, "_cid": None
    })
    with open(TICKS_FILE, "r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            try:
                obj  = json.loads(line)
                if obj.get("pair") != "Z-CRY/IDX":
                    continue
                ts_raw = obj.get("provider_time") or obj.get("created_at")
                if not ts_raw:
                    continue
                dt   = datetime.fromisoformat(ts_raw.replace("Z", "+00:00"))
                rate = float(obj.get("rate", 0))
                if rate <= 0:
                    continue
                cid  = int(dt.timestamp()) // 60
                key  = dt.strftime("%Y-%m-%d %H:%M")
                rep  = int(obj.get("repeat", 0))
                c    = candles[key]
                c["_cid"] = cid

                if c["prices"]:
                    prev = c["prices"][-1]
                    if rate > prev:
                        c["up_ticks"] += 1
                    elif rate < prev:
                        c["dn_ticks"] += 1
                    else:
                        c["repeat_count"] += 1   # preço parado = iceberg proxy

                # repeat do campo JSON também conta
                if rep:
                    c["repeat_count"] += 1

                c["prices"].append(rate)
                c["_dt"] = dt
            except Exception:
                pass
    return candles


def analyze_candle(c):
    """Detecta os 4 setups e retorna sinal ou None."""
    prices = c["prices"]
    if len(prices) < MIN_TICKS_PER_CANDLE:
        return None

    open_p      = prices[0]
    close_p     = prices[-1]
    micro_vwap  = sum(prices) / len(prices)

    # Setup A ─ direção dos ticks
    total_moves = c["up_ticks"] + c["dn_ticks"]
    buy_pct  = round(c["up_ticks"] / total_moves * 100, 1) if total_moves > 0 else 50.0
    sell_pct = 100.0 - buy_pct

    # Setup C ─ movimento líquido em pips (5 casas decimais → x100000)
    candle_move_pips = (close_p - open_p) * 100_000  # positivo=alta, negativo=baixa

    # Setup D ─ ticks repetidos
    repeat_count = c["repeat_count"]

    call_score  = 0
    put_score   = 0
    call_setups = []
    put_setups  = []

    # ── Setup A ─────────────────────────────────────────────────────────────
    if buy_pct >= A_STRONG:
        call_score += 30; call_setups.append("A")
    elif buy_pct >= A_WEAK:
        call_score += 20; call_setups.append("A")
    elif sell_pct >= A_STRONG:
        put_score  += 30; put_setups.append("A")
    elif sell_pct >= A_WEAK:
        put_score  += 20; put_setups.append("A")

    # ── Setup B ─────────────────────────────────────────────────────────────
    if close_p > micro_vwap:
        call_score += 20; call_setups.append("B")
    elif close_p < micro_vwap:
        put_score  += 20; put_setups.append("B")

    # ── Setup C ─────────────────────────────────────────────────────────────
    if candle_move_pips >= C_MIN_PIPS:
        call_score += 20; call_setups.append("C")
    elif candle_move_pips <= -C_MIN_PIPS:
        put_score  += 20; put_setups.append("C")

    # ── Setup D ─────────────────────────────────────────────────────────────
    if repeat_count >= D_MIN_REPEAT:
        # direciona com base no balanço de ticks
        if buy_pct >= 50:
            call_score += 20; call_setups.append("D")
        else:
            put_score  += 20; put_setups.append("D")

    # ── Decisão ─────────────────────────────────────────────────────────────
    if call_score >= SCORE_THRESHOLD and call_score > put_score:
        return {
            "direction": "CALL", "score": min(99, call_score), "setups": call_setups,
            "close": close_p, "micro_vwap": micro_vwap,
            "buy_pct": buy_pct, "move_pips": round(candle_move_pips, 2),
            "repeat": repeat_count,
        }
    if put_score >= SCORE_THRESHOLD and put_score > call_score:
        return {
            "direction": "PUT", "score": min(99, put_score), "setups": put_setups,
            "close": close_p, "micro_vwap": micro_vwap,
            "buy_pct": buy_pct, "move_pips": round(candle_move_pips, 2),
            "repeat": repeat_count,
        }
    return None


def parse_args():
    p = argparse.ArgumentParser()
    p.add_argument("--strict", action="store_true",
                   help="Usa thresholds idênticos ao live (signal_hud.js)")
    return p.parse_args()


def run(strict=False):
    global SCORE_THRESHOLD, A_STRONG, A_WEAK, C_MIN_PIPS, D_MIN_REPEAT, OUT_FILE
    if strict:
        SCORE_THRESHOLD = STRICT_SCORE_THRESHOLD
        A_STRONG        = STRICT_A_STRONG
        A_WEAK          = STRICT_A_WEAK
        C_MIN_PIPS      = STRICT_C_MIN_PIPS
        D_MIN_REPEAT    = STRICT_D_MIN_REPEAT
        OUT_FILE = os.path.join(BASE_DIR, "data", "backtest_strict_results.json")
        print("[BACKTEST-STRICT] Modo STRICT: thresholds live (score>=70, A>=65%%, D>=3)")
    else:
        OUT_FILE = os.path.join(BASE_DIR, "data", "backtest_results.json")
    print("[BACKTEST] Carregando ticks...")
    candles = load_candles()
    keys    = sorted(candles.keys())
    print(f"[BACKTEST] {len(keys)} velas M1 carregadas.")

    signals_log = []
    by_setup    = {s: {"signals": 0, "wins": 0, "losses": 0} for s in ["A", "B", "C", "D", "triple"]}
    by_hour     = {str(h): {"signals": 0, "wins": 0, "losses": 0} for h in range(24)}
    by_dow      = {str(d): {"signals": 0, "wins": 0, "losses": 0} for d in range(7)}
    total_wins  = 0
    total_loss  = 0

    for i, key in enumerate(keys[:-1]):
        c    = candles[key]
        c_dt = c.get("_dt")
        sig  = analyze_candle(c)
        if sig is None:
            continue

        next_key    = keys[i + 1]
        next_c      = candles[next_key]
        if c.get("_cid") is None or next_c.get("_cid") != c["_cid"] + 1:
            continue
        next_prices = next_c["prices"]
        if not next_prices:
            continue

        next_close = next_prices[-1]
        entry      = sig["close"]

        if next_close == entry:
            continue
        if sig["direction"] == "CALL":
            result = "WIN" if next_close > entry else "LOSS"
        else:
            result = "WIN" if next_close < entry else "LOSS"

        hour = str(c_dt.hour)     if c_dt else "0"
        dow  = str(c_dt.weekday()) if c_dt else "0"

        signals_log.append({
            "candle_time": key,
            "direction":   sig["direction"],
            "score":       sig["score"],
            "setups":      sig["setups"],
            "result":      result,
            "entry_price": round(entry, 8),
            "exit_price":  round(next_close, 8),
            "move_pips":   sig["move_pips"],
            "buy_pct":     sig["buy_pct"],
            "hour":        int(hour),
            "dow":         int(dow),
        })

        if result == "WIN":
            total_wins += 1
        else:
            total_loss += 1

        # por setup
        for s in sig["setups"]:
            if s in by_setup:
                by_setup[s]["signals"] += 1
                if result == "WIN":
                    by_setup[s]["wins"] += 1
                else:
                    by_setup[s]["losses"] += 1

        if len(sig["setups"]) >= 3:
            by_setup["triple"]["signals"] += 1
            if result == "WIN":
                by_setup["triple"]["wins"] += 1
            else:
                by_setup["triple"]["losses"] += 1

        by_hour[hour]["signals"] += 1
        by_dow[dow]["signals"]   += 1
        if result == "WIN":
            by_hour[hour]["wins"] += 1
            by_dow[dow]["wins"]   += 1
        else:
            by_hour[hour]["losses"] += 1
            by_dow[dow]["losses"]   += 1

    def wr(d):
        t = d["wins"] + d["losses"]
        return round(d["wins"] / t * 100, 1) if t > 0 else 0.0

    for s in by_setup:
        by_setup[s]["win_rate"] = wr(by_setup[s])
    for h in by_hour:
        by_hour[h]["win_rate"] = wr(by_hour[h])
    for d in by_dow:
        by_dow[d]["win_rate"] = wr(by_dow[d])

    total_signals = total_wins + total_loss
    overall_wr    = round(total_wins / total_signals * 100, 1) if total_signals > 0 else 0.0

    result_obj = {
        "mode":          "strict" if strict else "proxy",
        "limitations": [
            "Setups DOM (iceberg, stacking, Tug-of-War) NAO existem no historico de ticks",
            "Setup B usa micro_vwap simples (proxy do VWAP ponderado por bid/ask)",
            "Setup D requer >= 3 ticks repetidos (raro em dados historicos)",
            "Thresholds strict = live (signal_hud.js auto-dispatch >= 70)",
        ],
        "generated_at":  datetime.now(timezone.utc).isoformat(),
        "total_candles": len(keys),
        "total_signals": total_signals,
        "thresholds": {
            "score_min":      SCORE_THRESHOLD,
            "setup_a_weak":   A_WEAK,
            "setup_a_strong": A_STRONG,
            "setup_c_pips":   C_MIN_PIPS,
            "setup_d_repeat": D_MIN_REPEAT,
        },
        "overall": {
            "wins":     total_wins,
            "losses":   total_loss,
            "win_rate": overall_wr
        },
        "by_setup":       by_setup,
        "by_hour":        by_hour,
        "by_day_of_week": by_dow,
        "signals_log":    signals_log[-500:]   # últimos 500 para não inflar o JSON
    }

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump(result_obj, f, ensure_ascii=False, indent=2)

    print(f"[BACKTEST] Concluído! {total_signals} sinais | Win Rate Geral: {overall_wr}%")
    print(f"[BACKTEST] Resultado salvo em: {OUT_FILE}")
    for s, v in by_setup.items():
        print(f"  Setup {s}: {v['signals']} sinais | WR: {v['win_rate']}%")


if __name__ == "__main__":
    args = parse_args()
    run(strict=args.strict)
