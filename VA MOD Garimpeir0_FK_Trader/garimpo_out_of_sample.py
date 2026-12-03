"""
VAMOD - Validacao Out-of-Sample (OOS)
======================================
Metodologia:
  1. Divisao CRONOLOGICA: treino = primeiros 66%, teste = ultimos 34%.
  2. As REGRAS abaixo foram definidas OLHANDO APENAS os dados de treino
     (resultados do garimpo_binario.py) e CONGELADAS antes de ver o teste.
  3. O conjunto de teste e rodado UMA UNICA VEZ. Qualquer ajuste apos ver
     o resultado de teste invalida o estudo (overfitting).

Logica binaria correta:
  entry = open do candle (primeiro tick recebido no periodo)
  resultado = close > entry -> CALL ganhou | close < entry -> PUT ganhou

Break-even payout 84% = 54.35% de acerto.

REGRAS CONGELADAS (definidas no treino, nunca alteradas):
  R1 [M1]  POC_FUNDO -> CALL          (IS=65.8%, n_IS=73)
  R2 [M1]  5xCALL -> CALL             (IS=63.3%, n_IS=30)
  R3 [M2]  POC_SUBIU -> CALL          (IS=60.4%, n_IS=144)
  R4 [M2]  3xCALL -> CALL             (IS=63.5%, n_IS=52)
  R5 [M2]  3xPUT -> PUT               (IS=64.3%, n_IS=28)
  R6 [30s] POC_FUNDO -> CALL          (IS=58.0%, n_IS=181)
  R7 [M1]  press_NEUTRA+POC_FUNDO->CALL (IS=63.9%, n_IS=61)

Interpretacao:
  OOS >= 54.35%     -> passa break-even, candidato a Fase 3
  OOS < 54.35%      -> nao valida, descartar
  delta IS->OOS > -10pp -> aceitavel
  delta IS->OOS < -10pp -> overfitting provavel
  n_oos < 20        -> amostra insuficiente, inconclusivo
"""

import json, os, sys
from datetime import datetime
from collections import defaultdict
from math import sqrt

DEFAULT_LOG = os.path.join(os.path.dirname(__file__), "data", "cryptoidx_ticks.jsonl")
PAIR        = "Z-CRY/IDX"
TRAIN_FRAC  = 0.66
BREAK_EVEN  = 54.35

# ============================================================
# UTILITARIOS
# ============================================================
def parse(v):
    if not v: return None
    try: return datetime.fromisoformat(v.replace("Z", "+00:00"))
    except: return None

def load(path, pair):
    ticks = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            try:
                t = json.loads(line.strip())
                if t.get("pair") == pair and isinstance(t.get("rate"), (int, float)):
                    ticks.append(t)
            except: pass
    return ticks

def build_candles(ticks, cs):
    candles, cur = [], None
    for t in ticks:
        prov = parse(t.get("provider_time"))
        if not prov: continue
        cid = int(prov.timestamp()) // cs
        r   = float(t["rate"])
        if cur is None or cid != cur["id"]:
            if cur and len(cur["ticks"]) >= 3: candles.append(cur)
            cur = {"id": cid, "open": r, "close": r, "high": r, "low": r, "ticks": [t]}
        else:
            cur["close"] = r
            cur["high"]  = max(cur["high"], r)
            cur["low"]   = min(cur["low"],  r)
            cur["ticks"].append(t)
    if cur and len(cur["ticks"]) >= 3: candles.append(cur)
    return candles

def calc_poc(c):
    freq = defaultdict(int)
    for t in c["ticks"]: freq[round(float(t["rate"]), 8)] += 1
    if not freq: return None, 0, 0
    poc = max(freq, key=freq.get)
    return poc, freq[poc], sum(freq.values())

def enrich(candles):
    out = []
    for c in candles:
        poc_price, poc_vol, total_vol = calc_poc(c)
        rng     = c["high"] - c["low"]
        poc_pos = (poc_price - c["low"]) / rng if rng > 0 else 0.5
        last5   = [float(t["rate"]) for t in c["ticks"][-5:]]
        press5  = sum(1 if b > a else -1 if b < a else 0 for a, b in zip(last5, last5[1:]))
        out.append({**c,
            "poc_price": poc_price, "poc_vol": poc_vol, "total_vol": total_vol,
            "poc_pos": poc_pos, "poc_concentration": poc_vol/total_vol if total_vol else 0,
            "rng": rng, "press5": press5})
    return out

def binary_result(entry, close):
    if close > entry: return "CALL"
    if close < entry: return "PUT"
    return "TIE"

def zone(pos):
    if pos < 0.25: return "FUNDO"
    if pos < 0.40: return "BAIXO"
    if pos < 0.60: return "MEIO"
    if pos < 0.75: return "ALTO"
    return "TOPO"

def binom_ci_95(n, k):
    if n == 0: return 0.0, 100.0
    p, z = k / n, 1.96
    d = 1 + z*z/n
    c = (p + z*z/(2*n)) / d
    m = z * sqrt(p*(1-p)/n + z*z/(4*n*n)) / d
    return max(0.0, (c-m)*100), min(100.0, (c+m)*100)

# ============================================================
# AVALIACAO
# ============================================================
def evaluate(label, results, is_pct, expected_dir=None):
    cw = results.get("CALL", 0)
    pw = results.get("PUT",  0)
    ti = results.get("TIE",  0)
    nd = cw + pw
    if nd == 0:
        print(f"  {label:<44} n=0  (sem ocorrencias no OOS)"); return None
    if expected_dir in ("CALL", "PUT"):
        bd = expected_dir
        wins = cw if expected_dir == "CALL" else pw
    else:
        bd = "CALL" if cw >= pw else "PUT"
        wins = max(cw, pw)
    bp    = 100 * wins / nd
    delta = bp - is_pct
    lo, hi = binom_ci_95(nd, wins)
    if nd < 20:
        v = "n insuf"
    elif bp >= BREAK_EVEN:
        v = "VALIDA (deg>10pp)" if delta < -10 else "VALIDA"
    else:
        v = "REPROVADO"
    mark = "[V]" if "VALIDA" in v else ("[?]" if "insuf" in v else "[X]")
    print(f"  {label:<44} n={nd:4d}  tie={ti:2d}  {bd}={bp:5.1f}%  IS={is_pct:.1f}%"
          f"  D={delta:+.1f}pp  IC95=[{lo:.1f}%,{hi:.1f}%]  {mark} {v}")
    return {"label": label, "n": nd, "oos_pct": bp, "is_pct": is_pct,
            "delta": delta, "ic_lo": lo, "ic_hi": hi, "verdict": v}

# ============================================================
# REGRAS CONGELADAS
# ============================================================
def apply_rules(candles, tf):
    n = len(candles)
    for c in candles: c["binary"] = binary_result(c["open"], c["close"])
    res = []
    bins = [c["binary"] for c in candles]
    ids  = [c["id"] for c in candles]

    if tf == "M1":
        # R1
        r = defaultdict(int)
        for i in range(n-1):
            if ids[i+1] != ids[i] + 1: continue
            if zone(candles[i]["poc_pos"]) == "FUNDO": r[candles[i+1]["binary"]] += 1
        res.append(evaluate("R1 [M1]  POC_FUNDO->CALL", r, 65.8, "CALL"))
        # R2
        r = defaultdict(int)
        for i in range(5, n):
            if any(ids[k] != ids[k-1] + 1 for k in range(i-4, i+1)): continue
            if all(b == "CALL" for b in bins[i-5:i]): r[candles[i]["binary"]] += 1
        res.append(evaluate("R2 [M1]  5xCALL->CALL", r, 63.3, "CALL"))
        # R7
        r = defaultdict(int)
        for i in range(n-1):
            if ids[i+1] != ids[i] + 1: continue
            if candles[i]["press5"] == 0 and zone(candles[i]["poc_pos"]) == "FUNDO":
                r[candles[i+1]["binary"]] += 1
        res.append(evaluate("R7 [M1]  press_NEUTRA+POC_FUNDO->CALL", r, 63.9, "CALL"))

    if tf == "M2":
        # R3
        r = defaultdict(int)
        for i in range(1, n-1):
            if ids[i] != ids[i-1] + 1 or ids[i+1] != ids[i] + 1: continue
            if candles[i]["poc_price"] > candles[i-1]["poc_price"]: r[candles[i+1]["binary"]] += 1
        res.append(evaluate("R3 [M2]  POC_SUBIU->CALL", r, 60.4, "CALL"))
        # R4
        r = defaultdict(int)
        for i in range(3, n):
            if any(ids[k] != ids[k-1] + 1 for k in range(i-2, i+1)): continue
            if all(b == "CALL" for b in bins[i-3:i]): r[candles[i]["binary"]] += 1
        res.append(evaluate("R4 [M2]  3xCALL->CALL", r, 63.5, "CALL"))
        # R5
        r = defaultdict(int)
        for i in range(3, n):
            if any(ids[k] != ids[k-1] + 1 for k in range(i-2, i+1)): continue
            if all(b == "PUT" for b in bins[i-3:i]): r[candles[i]["binary"]] += 1
        res.append(evaluate("R5 [M2]  3xPUT->PUT", r, 64.3, "PUT"))

    if tf == "30s":
        # R6
        r = defaultdict(int)
        for i in range(n-1):
            if ids[i+1] != ids[i] + 1: continue
            if zone(candles[i]["poc_pos"]) == "FUNDO": r[candles[i+1]["binary"]] += 1
        res.append(evaluate("R6 [30s] POC_FUNDO->CALL", r, 58.0, "CALL"))

    return [x for x in res if x is not None]

# ============================================================
# MAIN
# ============================================================
def main():
    path  = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_LOG
    ticks = load(path, PAIR)
    print(f"[*] {len(ticks)} ticks Z-CRY/IDX | break-even = {BREAK_EVEN}%")

    split       = int(len(ticks) * TRAIN_FRAC)
    train_ticks = ticks[:split]
    test_ticks  = ticks[split:]

    print(f"\n{'='*72}")
    print(f"  DIVISAO CRONOLOGICA  |  treino={len(train_ticks):,}  teste={len(test_ticks):,} ticks")
    print(f"  REGRAS CONGELADAS antes de ver o teste (definidas em garimpo_binario.py)")
    print(f"{'='*72}")

    all_oos = []
    for cs, lbl in [(30,"30s"),(60,"M1"),(120,"M2")]:
        tc = enrich(build_candles(train_ticks, cs))
        vc = enrich(build_candles(test_ticks,  cs))
        for c in tc: c["binary"] = binary_result(c["open"], c["close"])
        for c in vc: c["binary"] = binary_result(c["open"], c["close"])
        tr_call = sum(1 for c in tc if c["binary"]=="CALL")
        tr_n    = sum(1 for c in tc if c["binary"] in ("CALL","PUT"))
        te_call = sum(1 for c in vc if c["binary"]=="CALL")
        te_n    = sum(1 for c in vc if c["binary"] in ("CALL","PUT"))
        print(f"\n  TF={lbl}  treino={len(tc)} candles  teste={len(vc)} candles")
        tr_pct = (100*tr_call/tr_n) if tr_n else 0.0
        te_pct = (100*te_call/te_n) if te_n else 0.0
        print(f"  Base CALL: treino={tr_pct:.1f}%  teste={te_pct:.1f}%")
        print(f"  {'-'*68}")
        all_oos.extend(apply_rules(vc, lbl))

    passed = [r for r in all_oos if "VALIDA" in r["verdict"]]
    failed = [r for r in all_oos if r["verdict"] == "REPROVADO"]
    insuf  = [r for r in all_oos if "insuf"   in r["verdict"]]

    print(f"\n{'='*72}")
    print(f"  RESUMO")
    print(f"{'='*72}")
    print(f"  Validados (OOS >= {BREAK_EVEN}%): {len(passed)}")
    print(f"  Reprovados:                      {len(failed)}")
    print(f"  Inconclusivos (n<20):            {len(insuf)}")

    if passed:
        print(f"\n  Candidatos a Fase 3:")
        for r in sorted(passed, key=lambda x: -x["oos_pct"]):
            print(f"    {r['label']:<46}  OOS={r['oos_pct']:.1f}%  IC95=[{r['ic_lo']:.1f}%,{r['ic_hi']:.1f}%]")
        print(f"\n  Proximos passos:")
        print(f"  1. Criar log de sinais hipoteticos para os {len(passed)} sinal(is) validado(s).")
        print(f"  2. Coletar 30+ dias adicionais para n OOS maior.")
        print(f"  3. Verificar estabilidade por horario/regime antes de paper trading.")
    else:
        print(f"\n  Nenhum sinal validou OOS. Sem evidencia de vantagem estatistica.")
        print(f"  Proximos passos:")
        print(f"  1. Coletar 30+ dias e repetir analise.")
        print(f"  2. NAO usar estes sinais para operacoes reais.")

    print(f"\n  [V]=VALIDA  [X]=REPROVADO  [?]=n insuficiente")
    print(f"  IC95 = Intervalo de Wilson 95%  |  D = OOS% - IS%")
    print()

if __name__ == "__main__":
    main()