"""
VAMOD - Logger de Sinais Hipoteticos (Fase 3 do Roadmap)
=========================================================
Regras ativas (OOS validadas + candidatas em coleta):

  VALIDADAS OOS:
    R2 [M1]  5xCALL consecutivos      -> CALL  (OOS=70.0%, n=20)
    R3 [M2]  POC_SUBIU                -> CALL  (OOS=59.3%, n=54)
    R6 [30s] POC_FUNDO                -> CALL  (OOS=59.4%, n=64)

  CANDIDATAS (IS validado, coletando OOS):
    R4 [M2]  3xCALL consecutivos      -> CALL  (IS=63.5%, n=52)
    R5 [M2]  3xPUT consecutivos       -> PUT   (IS=64.3%, n=28)
    R7 [M1]  press_NEUTRA+POC_FUNDO   -> CALL  (IS=63.9%, n=61)

Mecanismo anti-autocorrelacao (cooldown):
  Cada regra tem um cooldown em candles. Apos disparar, a regra
  fica bloqueada por N candles do mesmo timeframe para evitar
  sinais dependentes em sequencias consecutivas.
  - R2: cooldown 5 candles M1 (tamanho da janela de entrada)
  - R3: cooldown 2 candles M2
  - R4: cooldown 3 candles M2
  - R5: cooldown 3 candles M2
  - R6: cooldown 2 candles 30s
  - R7: cooldown 2 candles M1

Modo de uso:
  python signal_logger.py             # processa historico + fica em tail
  python signal_logger.py --history   # so processa historico e sai
  python signal_logger.py --report    # mostra resumo do arquivo de sinais
  python signal_logger.py --saude     # ticks chegando? forward crescendo?

IMPORTANTE:
  - Nenhuma ordem real e enviada.
  - Os sinais sao hipoteticos para fins de estudo (Fase 3 do Roadmap).
  - R4, R5, R7 ainda nao foram validadas OOS -- sao candidatas em coleta.
"""

import json
import os
import sys
import time
import argparse
import hashlib
import tempfile
from datetime import datetime, timezone
from collections import defaultdict, deque
from math import sqrt
from pathlib import Path


BASE_DIR   = os.path.dirname(os.path.abspath(__file__))


def _pid_alive(pid):
    """Verifica se um PID esta vivo."""
    if not pid:
        return False
    try:
        pid = int(pid)
    except (ValueError, TypeError):
        return False
    try:
        if os.name == "nt":
            import ctypes
            kernel32 = ctypes.windll.kernel32
            PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
            handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid)
            if handle:
                kernel32.CloseHandle(handle)
                return True
            return False
        else:
            os.kill(pid, 0)
            return True
    except (OSError, ProcessLookupError, ValueError):
        return False
TICK_LOG   = Path(os.getenv(
    "VAMOD_TICK_LOG",
    os.path.join(BASE_DIR, "data", "cryptoidx_ticks.jsonl")
))
SIGNAL_LOG = Path(os.path.join(BASE_DIR, "data", "sinais_hipoteticos.jsonl"))
COLLECTOR_INFO = Path(os.path.join(BASE_DIR, "data", "collector.info.json"))
LOGGER_LOCK = Path(os.path.join(BASE_DIR, "data", "logger.lock"))
LOGGER_INFO = Path(os.path.join(BASE_DIR, "data", "logger.info.json"))
PAIR       = "Z-CRY/IDX"
PAYOUT     = 0.84   # 84% -> break-even 54.35%
BREAK_EVEN = 54.35

# Timeframes (segundos)
TF_30S = 30
TF_M1  = 60
TF_M2  = 120

# Cooldown por regra (em numero de candles do mesmo TF apos o sinal)
# Evita sinais autocorrelacionados em sequencias de candles adjacentes
COOLDOWN = {
    "R2": 5,   # janela de 5 M1 -- bloqueia ate condicao mudar
    "R3": 2,   # POC subiu 2x seguidas sao eventos distintos, mas dependentes
    # R4 descartada -- 53.4% IC=[47.4%,59.3%] n=266, IC lower abaixo break-even
    # R5 descartada -- 41.0% IC=[27.1%,56.6%] n=39, edge negativo confirmado
    "R6": 2,   # POC_FUNDO consecutivos sao dependentes
    "R7": 2,   # press_NEUTRA pode persistir varios candles
    # R8 descartada -- 47.7% IC=[45.3%,50.0%] n=1728, edge negativo com n alto
    "R9": 3,   # alta atividade -- lag+2 = aguarda 3 candles antes de reutilizar
}

# Filtro de confluencia: so salva sinais com >=2 regras concorrentes.
# Quando True, sinais solo (sem confluencia) sao descartados (nao gravados no log).
# Abre nova janela forward (RULES_VERSION muda).
# Configuravel via env VAMOD_CONFLUENCE_REQUIRED (1/0) — default on.
CONFLUENCE_REQUIRED = os.getenv("VAMOD_CONFLUENCE_REQUIRED", "1").strip().lower() in ("1", "true", "yes", "on")
# Limiar de confluencia: minimo de regras CONCORRENTES (outras regras na mesma
# janela de resultado) para o sinal ser considerado com confluencia.
# >=1 concorrente == >=2 regras no total, alinhado ao HUD (>=2 fatores reais).
CONFLUENCE_MIN_CONCURRENT_RULES = 1

# Filtro de horário -- só emite sinais nas janelas com edge confirmado
# Baseado em análise de 2.672 sinais: horários bons = 57.3% (n=1.621), ruins = 46.7% (n=875)
# HOUR_FILTER_ON = False desliga o filtro sem apagar a configuracao
# Horários em UTC (provider_time da Binomo é UTC)
ALLOWED_HOURS  = {0, 1, 2, 16, 17, 18, 22}  # 57.3% de acerto confirmado
HOUR_FILTER_ON = True

# R9: threshold de n_ticks definido no teste IS (P90% do treino = 149 ticks)
# IS=54.9% (n=133) OOS=65.4% IC=[51.8%,76.8%] n=52 -- candidata, n insuficiente
R9_TICK_THRESHOLD = 149

# Filtros por regra que nao estao em COOLDOWN/ALLOWED_HOURS.
# Extraidos para constantes para entrarem no hash de RULES_VERSION.
R3_REQUIRED_REGIME = "NORMAL"   # 59.5% em NORMAL vs 52.4% em UNKNOWN
R7_BLOCKED_HOURS   = {16}       # 0% as 16h UTC (n=8), abertura europeia desordenada

# Pausa automatica: apos 3 losses decisivos seguidos, a regra para de emitir
# por PAUSE_CANDLES candles do proprio TF. Vitoria zera a sequencia; TIE e
# EXPIRADO nao contam. Estado vive em memoria -- reiniciar o logger zera a pausa.
PAUSE_AFTER_LOSSES = 3
PAUSE_CANDLES      = 30

# Metricas DECLARADAS por regra -- unica fonte das constantes gravadas em cada
# sinal novo. NAO sao medidas no log: `is_pct` vem do teste in-sample original
# e `oos_pct` do teste OOS que aprovou a regra (amostras pequenas). O --report
# mostra as duas lado a lado com o acerto realmente medido.
RULE_DECLARED = {
    "R2": {"is_pct": 63.3, "oos_pct": 70.0},
    "R3": {"is_pct": 60.4, "oos_pct": 59.3},
    "R6": {"is_pct": 58.0, "oos_pct": 59.4},
    "R7": {"is_pct": 63.9, "oos_pct": 71.6},
    "R9": {"is_pct": 54.9, "oos_pct": 66.7},
}

# Amostra minima no bloco FORWARD para uma regra sair de "em coleta".
FORWARD_MIN_N = 200

# Um tick com provider_time mais antigo que isto (em relacao ao inicio da
# execucao) e replay do historico, nao coleta ao vivo. Sinais nascidos de
# replay NAO contam como forward: a config atual foi escolhida olhando esses
# mesmos candles, entao o acerto deles continua sendo in-sample.
REPLAY_TOLERANCE_SEC = 300


# ============================================================
# VERSAO DA CONFIGURACAO DE REGRAS
# ============================================================
# Hash curto de tudo que altera QUAIS sinais sao emitidos. Gravado em cada
# sinal novo (campo rules_version) para separar, no --report, o que foi
# coletado sob a config atual (evidencia forward) do que foi coletado sob
# configs antigas (in-sample, inflado por filtros escolhidos a posteriori).
# Qualquer mudanca em COOLDOWN, ALLOWED_HOURS, HOUR_FILTER_ON,
# R9_TICK_THRESHOLD ou nos filtros por regra muda o hash e abre uma nova
# janela forward -- as amostras antigas deixam de contar como evidencia.
def _compute_rules_version():
    payload = "|".join([
        "cooldown=" + ",".join(f"{k}:{v}" for k, v in sorted(COOLDOWN.items())),
        "hours=" + ",".join(str(h) for h in sorted(ALLOWED_HOURS)),
        f"hour_filter={'on' if HOUR_FILTER_ON else 'off'}",
        f"r9_thr={R9_TICK_THRESHOLD}",
        f"r3_regime={R3_REQUIRED_REGIME}",
        "r7_blocked=" + ",".join(str(h) for h in sorted(R7_BLOCKED_HOURS)),
        f"confluence_required={'on' if CONFLUENCE_REQUIRED else 'off'}",
         f"confluence_min_concurrent={CONFLUENCE_MIN_CONCURRENT_RULES}",
        f"pause={PAUSE_AFTER_LOSSES}:{PAUSE_CANDLES}",
        f"payout={PAYOUT}",
        f"breakeven={BREAK_EVEN}",
    ])
    return hashlib.sha1(payload.encode("utf-8")).hexdigest()[:8]


RULES_VERSION = _compute_rules_version()


# ============================================================
# UTILITARIOS
# ============================================================
def parse_dt(v):
    if not v:
        return None
    try:
        return datetime.fromisoformat(v.replace("Z", "+00:00"))
    except (ValueError, TypeError):
        return None


def now_utc():
    return datetime.now(timezone.utc).isoformat()


def zone(pos):
    if pos < 0.25:
        return "FUNDO"
    if pos < 0.40:
        return "BAIXO"
    if pos < 0.60:
        return "MEIO"
    if pos < 0.75:
        return "ALTO"
    return "TOPO"


def calc_poc(ticks_rates):
    """Calcula POC de uma lista de rates (float)."""
    freq = defaultdict(int)
    for r in ticks_rates:
        freq[round(float(r), 8)] += 1
    if not freq:
        return None
    return max(freq, key=freq.get)


def calc_press5(rates):
    """Pressao final: direcao dos ultimos 5 ticks (-4 a +4)."""
    last5 = rates[-5:] if len(rates) >= 5 else rates
    return sum(
        1 if b > a else -1 if b < a else 0
        for a, b in zip(last5, last5[1:])
    )


def binary_result(entry, close):
    if close > entry:
        return "CALL"
    if close < entry:
        return "PUT"
    return "TIE"


def wilson_ci(wins, n, z=1.96):
    """Intervalo de Wilson 95% para proporcao. Retorna (lo, hi) em %."""
    if n == 0:
        return (0.0, 100.0)
    p = wins / n
    denom = 1 + z * z / n
    center = (p + z * z / (2 * n)) / denom
    spread = (z * sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / denom
    return (max(0, (center - spread) * 100), min(100, (center + spread) * 100))


def classify_regime(candles):
    """
    Classifica o regime atual com base na amplitude das ultimas velas.
    Retorna: 'TRENDING' | 'RANGING' | 'VOLATILE' | 'DEAD' | 'NORMAL' | 'UNKNOWN'

    Logica (ratio = amplitude_atual / media_amplitude_ultimas_velas):
      DEAD     : ratio < 0.1  -- mercado parado, sem participantes
      RANGING  : ratio < 0.5  -- oscilacao estreita
      TRENDING : ratio > 2.0  E pressao consistente (todos up ou todos down)
      VOLATILE : ratio > 2.0  E pressao mista (sem direcao definida)
      NORMAL   : demais casos (0.5 <= ratio <= 2.0)
    """
    if len(candles) < 5:
        return 'UNKNOWN'
    amplitudes = [c['high'] - c['low'] for c in candles if c['high'] > c['low']]
    if not amplitudes:
        return 'UNKNOWN'
    avg_amp = sum(amplitudes) / len(amplitudes)
    if avg_amp == 0:
        return 'DEAD'
    curr_amp = candles[-1]['high'] - candles[-1]['low']
    ratio = curr_amp / avg_amp
    if ratio < 0.1:
        return 'DEAD'
    if ratio < 0.5:
        return 'RANGING'
    if ratio > 2.0:
        presses = [c.get('press5', 0) for c in candles[-5:]]
        all_bull = all(p > 0 for p in presses)
        all_bear = all(p < 0 for p in presses)
        return 'TRENDING' if (all_bull or all_bear) else 'VOLATILE'
    return 'NORMAL'


def atomic_write_jsonl(path, lines):
    """Grava o arquivo JSONL de forma atomica."""
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_path = tempfile.mkstemp(
        dir=str(path.parent),
        prefix=path.name + ".",
        suffix=".tmp"
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            for line in lines:
                f.write(line.rstrip("\n") + "\n")
        os.replace(tmp_path, path)
    except Exception:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise


# ============================================================
# ESTADO DE CANDLES ROLLING
# ============================================================
class CandleBuffer:
    """
    Mantem os ultimos N candles fechados de um timeframe.
    Atualiza a cada tick recebido.
    """

    def __init__(self, cs, history=10):
        self.cs      = cs
        self.history = history
        self.candles = deque(maxlen=history)
        self.current = None

    def feed(self, provider_time_dt, rate):
        """
        Alimenta um tick.
        Retorna (candle_fechado, press5) se houve fechamento; (None, 0) caso contrario.
        """
        cid = int(provider_time_dt.timestamp()) // self.cs
        r   = float(rate)

        if self.current is None:
            self.current = {
                "id": cid, "open": r, "close": r,
                "high": r, "low": r, "rates": [r],
                "buy_ticks": 0, "sell_ticks": 0
            }
            return None, 0

        if cid != self.current["id"]:
            closed = None
            press5 = 0

            if len(self.current["rates"]) >= 3:
                press5 = calc_press5(self.current["rates"])
                delta  = self.current["buy_ticks"] - self.current["sell_ticks"]
                closed = {
                    "id":        self.current["id"],
                    "open":      self.current["open"],
                    "close":     self.current["close"],
                    "high":      self.current["high"],
                    "low":       self.current["low"],
                    "press5":    press5,
                    "delta":     delta,
                    "n_ticks":   len(self.current["rates"]),  # R9: contagem de ticks da vela
                    "buy_ticks": self.current["buy_ticks"],
                    "sell_ticks":self.current["sell_ticks"],
                }
                closed["poc"] = calc_poc(self.current["rates"])
                rng = closed["high"] - closed["low"]
                closed["poc_pos"] = (
                    (closed["poc"] - closed["low"]) / rng
                    if rng > 0 else 0.5
                )
                self.candles.append(closed)

            self.current = {
                "id": cid, "open": r, "close": r,
                "high": r, "low": r, "rates": [r],
                "buy_ticks": 0, "sell_ticks": 0
            }
            return closed, press5

        # Classifica o tick como buy ou sell pela variacao do rate
        prev_rate = self.current["rates"][-1]
        if r > prev_rate:
            self.current["buy_ticks"] += 1
        elif r < prev_rate:
            self.current["sell_ticks"] += 1

        self.current["close"] = r
        self.current["high"]  = max(self.current["high"], r)
        self.current["low"]   = min(self.current["low"], r)
        self.current["rates"].append(r)
        return None, 0

    def last_n(self, n):
        return list(self.candles)[-n:]


# ============================================================
# DETECTOR DE SINAIS
# ============================================================
class SignalDetector:
    """
    Detecta sinais das 6 regras (3 validadas OOS + 3 candidatas).
    Implementa cooldown por regra para evitar autocorrelacao.
    """

    def __init__(self):
        self.buf_30s = CandleBuffer(TF_30S)
        self.buf_m1  = CandleBuffer(TF_M1)
        self.buf_m2  = CandleBuffer(TF_M2)

        # pending: { "cs:cid_do_candle_de_resultado": [sinais] }
        self.pending = {}

        # cooldown: { "RULE_tf": ultimo_cid_que_disparou }
        self.last_signal_cid = {}

        # risk: sequencia de losses por regra e pausa por "RULE_tf"
        self.loss_streak  = {}
        self.pause_until  = {}

        # Replay: True enquanto os ticks processados vierem do historico e nao
        # da coleta ao vivo. run() ajusta a cada tick; testes deixam False.
        self.is_replay = False

        self.total_signals  = 0
        self.total_resolved = 0

    def _in_cooldown(self, rule, cs, current_cid):
        """Retorna True se a regra ainda esta em cooldown."""
        key = f"{rule}_{cs}"
        last = self.last_signal_cid.get(key)
        if last is None:
            return False
        return (current_cid - last) < COOLDOWN.get(rule, 1)

    def _set_cooldown(self, rule, cs, cid):
        self.last_signal_cid[f"{rule}_{cs}"] = cid

    def _blocked(self, rule, cs, cid):
        """Cooldown normal OU pausa por sequencia de losses."""
        return self._in_cooldown(rule, cs, cid) or self._is_paused(rule, cs, cid)

    def _is_paused(self, rule, cs, cid):
        """True enquanto a pausa valer; libera e zera a sequencia ao expirar."""
        key  = f"{rule}_{cs}"
        until = self.pause_until.get(key)
        if until is None:
            return False
        if cid < until:
            return True
        self.pause_until.pop(key, None)
        self.loss_streak[rule] = 0
        return False

    def _track_result(self, sig):
        """Atualiza a sequencia de losses e arma a pausa no 3o loss seguido.

        So resultado decisivo conta: TIE e EXPIRADO deixam a sequencia intacta.
        Retorna True se a pausa comecou agora.
        """
        rule = sig["rule"]
        pnl  = sig.get("pnl")
        if pnl == PAYOUT:
            self.loss_streak[rule] = 0
            return False
        if pnl != -1.0:
            return False
        streak = self.loss_streak.get(rule, 0) + 1
        self.loss_streak[rule] = streak
        if streak < PAUSE_AFTER_LOSSES:
            return False
        cs   = sig.get("expiry_sec", TF_M1)
        cid  = int(parse_dt(sig["resolved_at"]).timestamp()) // cs
        self.pause_until[f"{rule}_{cs}"] = cid + PAUSE_CANDLES
        return True

    def feed(self, tick):
        """
        Processa um tick.
        Retorna lista de tuplas: (evento, sinal)
        Eventos possiveis: "signal" e "resolved".
        """
        prov = parse_dt(tick.get("provider_time"))
        if not prov:
            return []

        rate   = float(tick["rate"])
        events = []

        buffers = [
            (self.buf_30s, TF_30S, "30s"),
            (self.buf_m1,  TF_M1,  "M1"),
            (self.buf_m2,  TF_M2,  "M2"),
        ]

        for buf, cs, tf_label in buffers:
            closed, press5 = buf.feed(prov, rate)

            # --------------------------------------------------------
            # 1) Define entrada no primeiro tick do candle de resultado
            # --------------------------------------------------------
            current_cid = int(prov.timestamp()) // cs
            current_key = f"{cs}:{current_cid}"

            if current_key in self.pending:
                for sig in self.pending[current_key]:
                    if sig["entry_price"] is None:
                        sig["entry_price"] = rate

            # --------------------------------------------------------
            # 2) Resolve sinais quando o candle de resultado FECHA
            # --------------------------------------------------------
            if closed is not None:
                result_key = f"{cs}:{closed['id']}"

                if result_key in self.pending:
                    signals_to_resolve = self.pending.pop(result_key)

                    for sig in signals_to_resolve:
                        # TTL: descartar sinais pendentes por mais de 3x o expiry_sec
                        # Evita resolucao com preco errado quando servidor fica offline
                        signal_dt = parse_dt(sig.get("signal_at"))
                        if signal_dt:
                            elapsed = (prov - signal_dt).total_seconds()
                            if elapsed > sig.get("expiry_sec", 60) * 3:
                                sig["result"]      = "EXPIRADO"
                                sig["resolved_at"] = prov.isoformat()
                                sig["pnl"]         = None
                                events.append(("resolved", sig))
                                self.total_resolved += 1
                                continue

                        if sig["entry_price"] is None:
                            sig["entry_price"] = closed["open"]

                        sig["observed_close"] = closed["close"]
                        sig["result"] = binary_result(
                            sig["entry_price"], closed["close"]
                        )
                        sig["resolved_at"] = prov.isoformat()

                        if sig["result"] == sig["direction"]:
                            sig["pnl"] = PAYOUT
                        elif sig["result"] == "TIE":
                            sig["pnl"] = 0.0
                        else:
                            sig["pnl"] = -1.0

                        if self._track_result(sig):
                            events.append(("paused", sig))
                        events.append(("resolved", sig))
                        self.total_resolved += 1

            # --------------------------------------------------------
            # 3) Detecta novos sinais no candle recem-fechado
            # --------------------------------------------------------
            if closed is None:
                continue

            # Filtro de horário -- ignora candles fora da janela operacional
            # Os buffers continuam acumulando histórico normalmente
            closed_hour = datetime.fromtimestamp(closed["id"] * cs, tz=timezone.utc).hour
            if HOUR_FILTER_ON and closed_hour not in ALLOWED_HOURS:
                continue

            candles = buf.last_n(8)
            nc      = len(candles)

            if nc < 2:
                continue

            # Classificar regime antes de emitir qualquer sinal desta vela
            regime = classify_regime(candles)

            # Candle de resultado = proximo candle
            next_cid   = closed["id"] + 1
            result_key = f"{cs}:{next_cid}"

            # -- R6 [30s] POC_FUNDO -> CALL --------------------------
            if cs == TF_30S:
                if (zone(closed["poc_pos"]) == "FUNDO"
                        and not self._blocked("R6", cs, closed["id"])):
                    sig = self._make_signal(
                        rule="R6", tf=tf_label, cs=TF_30S,
                        direction="CALL", trigger_candle=closed,
                        signal_time=prov, regime=regime
                    )
                    self._register_pending(result_key, sig)
                    self._set_cooldown("R6", cs, closed["id"])
                    events.append(("signal", sig))
                    self.total_signals += 1

            # -- R2 [M1] 5xCALL -> CALL ------------------------------
            if cs == TF_M1 and nc >= 5:
                last5_bin = [
                    binary_result(c["open"], c["close"])
                    for c in candles[-5:]
                ]
                if (all(b == "CALL" for b in last5_bin)
                        and not self._blocked("R2", cs, closed["id"])):
                    sig = self._make_signal(
                        rule="R2", tf=tf_label, cs=TF_M1,
                        direction="CALL", trigger_candle=closed,
                        signal_time=prov, regime=regime
                    )
                    self._register_pending(result_key, sig)
                    self._set_cooldown("R2", cs, closed["id"])
                    events.append(("signal", sig))
                    self.total_signals += 1

            # -- R7 [M1] press_NEUTRA + POC_FUNDO -> CALL ------------
            if cs == TF_M1:
                if (closed["press5"] == 0
                        and zone(closed["poc_pos"]) == "FUNDO"
                        and closed_hour not in R7_BLOCKED_HOURS   # 0% as 16h UTC (n=8), abertura europeia desordenada
                        and not self._blocked("R7", cs, closed["id"])):
                    sig = self._make_signal(
                        rule="R7", tf=tf_label, cs=TF_M1,
                        direction="CALL", trigger_candle=closed,
                        signal_time=prov, regime=regime
                    )
                    self._register_pending(result_key, sig)
                    self._set_cooldown("R7", cs, closed["id"])
                    events.append(("signal", sig))
                    self.total_signals += 1

            # -- R8 [M1] DESCARTADA (47.7% IC=[45.3%,50.0%] n=1728) --
            # Edge negativo confirmado com n alto. Nao emite novos sinais.
            # Dados historicos preservados no JSONL para referencia.

            # -- R9 [M1] Alta atividade de ticks -> continuacao lag+2 -
            # Vela com n_ticks > R9_TICK_THRESHOLD -> operar na mesma
            # direcao 2 velas depois (lag+2).
            # IS=54.9% (n=133) OOS=65.4% IC=[51.8%,76.8%] n=52
            # Candidata -- n_oos insuficiente para validar formalmente.
            if cs == TF_M1:
                n_tks = closed.get("n_ticks", 0)
                bull  = closed["close"] > closed["open"]
                bear  = closed["close"] < closed["open"]
                if (n_tks > R9_TICK_THRESHOLD
                        and (bull or bear)
                        and not self._blocked("R9", cs, closed["id"])):
                    direction = "CALL" if bull else "PUT"
                    result_key_r9 = f"{cs}:{closed['id'] + 2}"  # lag+2
                    sig = self._make_signal(
                        rule="R9", tf=tf_label, cs=TF_M1,
                        direction=direction, trigger_candle=closed,
                        signal_time=prov, regime=regime
                    )
                    self._register_pending(result_key_r9, sig)
                    self._set_cooldown("R9", cs, closed["id"])
                    events.append(("signal", sig))
                    self.total_signals += 1

            # -- R3 [M2] POC_SUBIU -> CALL ---------------------------
            if cs == TF_M2 and nc >= 2:
                prev = candles[-2]
                curr = candles[-1]
                if (curr["poc"] is not None and prev["poc"] is not None
                        and curr["poc"] > prev["poc"]
                        and regime == R3_REQUIRED_REGIME  # 59.5% IC=[55.5%,63.3%] em NORMAL vs 52.4% em UNKNOWN
                        and not self._blocked("R3", cs, closed["id"])):
                    sig = self._make_signal(
                        rule="R3", tf=tf_label, cs=TF_M2,
                        direction="CALL", trigger_candle=closed,
                        signal_time=prov, regime=regime
                    )
                    self._register_pending(result_key, sig)
                    self._set_cooldown("R3", cs, closed["id"])
                    events.append(("signal", sig))
                    self.total_signals += 1

            # -- R4 [M2] DESCARTADA (53.4% IC=[47.4%,59.3%] n=266) ---
            # IC lower abaixo do break-even com n suficiente. Descartada.
            # Dados historicos preservados no JSONL para referencia.

            # -- R5 [M2] DESCARTADA (41.4%, IC=[25.5%,59.3%], n=29) --
            # Evidencia clara de edge negativo. Nao emite novos sinais.
            # Dados historicos preservados no JSONL para referencia.

        return events

    def _make_signal(self, rule, tf, cs, direction, trigger_candle,
                     signal_time, regime='UNKNOWN'):
        # is_pct/oos_pct saem de RULE_DECLARED (declarado, nao medido).
        # `validated_oos` NAO e gravado: o log nao sustenta essa afirmacao --
        # o status de cada regra e calculado no --report a partir dos dados.
        declared = RULE_DECLARED.get(rule, {})
        return {
            "signal_id":        f"{rule}_{tf}_{int(trigger_candle['id'])}",
            "signal_at":        signal_time.isoformat(),
            "rule":             rule,
            "tf":               tf,
            "expiry_sec":       cs,
            "direction":        direction,
            "trigger_open":     trigger_candle["open"],
            "trigger_close":    trigger_candle["close"],
            "trigger_poc":      trigger_candle["poc"],
            "trigger_poc_zone": zone(trigger_candle["poc_pos"]),
            "trigger_press5":   trigger_candle.get("press5", None),
            "regime":           regime,
            "concurrent_rules": [],   # regras que dispararam na mesma janela de resultado
        "has_confluence":   False, # atualizado em _register_pending (>=1 regra concorrente)
            "is_pct":           declared.get("is_pct"),
            "oos_pct":          declared.get("oos_pct"),
            "entry_price":      None,
            "observed_close":   None,
            "result":           "PENDENTE",
            "pnl":              None,
            "resolved_at":      None,
            "rules_version":    RULES_VERSION,
            "replay":           self.is_replay,
        }

    def _register_pending(self, key, sig):
        if key not in self.pending:
            self.pending[key] = []
        if any(s.get("signal_id") == sig.get("signal_id") for s in self.pending[key]):
            return
        # Preserva concurrent_rules persistidos (reload do log) para nao degradar
        persisted_cr = list(sig.get("concurrent_rules") or [])
        # Registra regras ja pendentes nessa janela como concorrentes
        existing_rules = [s["rule"] for s in self.pending[key]]
        if existing_rules:
            # dict.fromkeys preserva ordem e remove duplicatas
            merged = list(dict.fromkeys(existing_rules + [r for r in persisted_cr if r not in existing_rules]))
            sig["concurrent_rules"] = merged
            # Atualiza os sinais ja pendentes — evita adicionar a mesma regra duas vezes
            for s in self.pending[key]:
                if sig["rule"] not in s.get("concurrent_rules", []):
                    s.setdefault("concurrent_rules", []).append(sig["rule"])
                # mescla persisted tambem nos antigos (nao degradar)
                for r in persisted_cr:
                    if r not in s.get("concurrent_rules", []):
                        s.setdefault("concurrent_rules", []).append(r)
        else:
            # Sem pendentes ainda: preserva persisted (reload) ou inicializa vazio
            if persisted_cr:
                sig["concurrent_rules"] = list(dict.fromkeys(persisted_cr))
            else:
                sig.setdefault("concurrent_rules", [])
        self.pending[key].append(sig)
        # Marca has_confluence para todos os sinais na mesma janela de resultado.
        # Nao degrada: se ja estava True (reload), mantem True.
        for s in self.pending[key]:
            already = bool(s.get("has_confluence", False))
            new_val = len(s.get("concurrent_rules", [])) >= CONFLUENCE_MIN_CONCURRENT_RULES
            s["has_confluence"] = already or new_val

    def load_pending_from_log(self):
        """Recarrega sinais PENDENTES do log ao reiniciar."""
        if not SIGNAL_LOG.exists():
            return
        loaded = 0
        for sig in carregar_sinais():
            if sig.get("result") != "PENDENTE":
                continue
            cs        = sig.get("expiry_sec")
            signal_at = parse_dt(sig.get("signal_at"))
            if not cs or not signal_at:
                continue
            parts = str(sig.get("signal_id", "")).rsplit("_", 1)
            if len(parts) == 2 and parts[1].isdigit():
                trigger_cid = int(parts[1])
            else:
                trigger_cid = (int(signal_at.timestamp()) // cs) - 1
            lag = 2 if sig.get("rule") == "R9" else 1
            key = f"{cs}:{trigger_cid + lag}"
            self._register_pending(key, sig)
            loaded += 1
        if loaded:
            print(f"[*] Sinais pendentes recarregados do log: {loaded}")


# ============================================================
# PERSISTENCIA
# ============================================================
def carregar_sinais():
    """Le o signal log com uma linha por signal_id (a ultima gravacao vence).

    Cada reinicio do logger reprocessa o tick log inteiro e regravava os mesmos
    sinais; sem colapsar as copias, o --report contava o mesmo candle como
    varias operacoes independentes e inflava n (e estreitava o IC).
    """
    if not SIGNAL_LOG.exists():
        return []
    vistos = {}
    with SIGNAL_LOG.open(encoding="utf-8") as f:
        for line in f:
            try:
                sig = json.loads(line.strip())
            except (json.JSONDecodeError, ValueError):
                continue
            sid = sig.get("signal_id")
            if sid is None:
                continue
            vistos[sid] = sig
    return list(vistos.values())


def contar_linhas_signal_log():
    try:
        with SIGNAL_LOG.open(encoding="utf-8") as f:
            return sum(1 for _ in f)
    except OSError:
        return 0


def save_signal(sig):
    SIGNAL_LOG.parent.mkdir(parents=True, exist_ok=True)
    with SIGNAL_LOG.open("a", encoding="utf-8") as f:
        f.write(json.dumps(sig, ensure_ascii=True, default=str) + "\n")


def update_signal(sig):
    """Atualiza a linha correspondente ao signal_id de forma atomica."""
    if not SIGNAL_LOG.exists():
        save_signal(sig)
        return
    lines  = SIGNAL_LOG.read_text(encoding="utf-8").splitlines()
    found  = False
    output = []
    for line in lines:
        try:
            existing = json.loads(line)
        except (json.JSONDecodeError, ValueError):
            output.append(line)
            continue
        if existing.get("signal_id") == sig["signal_id"]:
            output.append(json.dumps(sig, ensure_ascii=True, default=str))
            found = True
        else:
            output.append(line)
    if not found:
        output.append(json.dumps(sig, ensure_ascii=True, default=str))
    atomic_write_jsonl(SIGNAL_LOG, output)


# ============================================================
# MODO REPORT
# ============================================================
def report():
    if not SIGNAL_LOG.exists():
        print(f"Arquivo nao encontrado: {SIGNAL_LOG}")
        return

    sinais = carregar_sinais()

    if not sinais:
        print("Nenhum sinal registrado ainda.")
        return

    linhas     = contar_linhas_signal_log()
    total      = len(sinais)
    pendentes  = [s for s in sinais if s.get("result") == "PENDENTE"]
    expirados  = [s for s in sinais if s.get("result") == "EXPIRADO"]
    resolvidos = [s for s in sinais if s.get("result") not in (None, "PENDENTE", "EXPIRADO")]

    print()
    print("=" * 72)
    print("  RELATORIO DE SINAIS HIPOTETICOS -- VAMOD Fase 3")
    print("=" * 72)
    print(f"  Arquivo    : {SIGNAL_LOG}")
    print(f"  Total      : {total} sinais unicos (linhas no arquivo: {linhas}, "
          f"{linhas - total} copias de replay colapsadas)")
    print(f"  Resolvidos : {len(resolvidos)}")
    print(f"  Expirados  : {len(expirados)}  (servidor offline -- excluidos dos calculos)")
    print(f"  Pendentes  : {len(pendentes)}")
    print(f"  Break-even : {BREAK_EVEN}% (payout 84%)")
    print(f"  Versao cfg : {RULES_VERSION}  (muda quando qualquer filtro/cooldown muda)")
    print(f"  Status: [F]=forward n>={FORWARD_MIN_N}  [C]=forward em coleta  [IS]=in-sample (nao e evidencia)")

    if not resolvidos:
        print("\n  Nenhum sinal resolvido ainda.\n")
        return

    # -- Por regra, separado pela versao da config ----------------------------
    # Sinais cujo rules_version != RULES_VERSION foram emitidos sob filtros
    # diferentes dos atuais. Contam como in-sample: os filtros de hoje foram
    # escolhidos olhando esses mesmos sinais, entao o acerto deles esta
    # inflado e NAO e evidencia out-of-sample.
    # Forward exige replay == False (emitido ao vivo, nao reprocessado do
    # historico). Sinais antigos nao tem o campo e portanto nunca contam como
    # forward -- e o caso dos sinais gravados antes desta correcao.
    resolvidos_forward = [s for s in resolvidos
                          if s.get("rules_version") == RULES_VERSION
                          and s.get("replay") is False]
    resolvidos_legado  = [s for s in resolvidos
                          if not (s.get("rules_version") == RULES_VERSION
                                  and s.get("replay") is False)]
    replay_atual = [s for s in resolvidos
                    if s.get("rules_version") == RULES_VERSION
                    and s.get("replay") is not False]

    def _print_rule_table(rows, forward=False):
        if not rows:
            print("  (nenhum sinal resolvido neste conjunto)")
            return

        print(f"  {'Regra':<6} {'n':>4}  {'Acerto':>7}  {'IC95%':>18}  "
              f"{'PnL/op':>7}  {'IS dec':>6}  {'OOS dec':>7}  {'dif':>6}  "
              f"{'Status':<6}  Dir [TF]")
        print(f"  {'-' * 90}")

        by_rule    = defaultdict(list)
        total_pnl  = 0.0
        total_ops  = 0
        total_wins = 0
        total_ties = 0

        for s in rows:
            by_rule[s["rule"]].append(s)

        for rule, sigs in sorted(by_rule.items()):
            n         = len(sigs)
            wins      = sum(1 for s in sigs if s.get("pnl", -1) > 0)
            ties      = sum(1 for s in sigs if s.get("pnl") == 0.0)
            pnl       = sum(s.get("pnl", 0) for s in sigs)
            decisivos = n - ties
            acerto    = 100 * wins / decisivos if decisivos > 0 else 0
            pnl_op    = pnl / n if n else 0

            ci_lo, ci_hi = wilson_ci(wins, decisivos)
            ci_str       = f"[{ci_lo:.1f}%, {ci_hi:.1f}%]"

            declared = RULE_DECLARED.get(rule, {})
            is_pct   = declared.get("is_pct")
            oos_pct  = declared.get("oos_pct")
            beat     = ">" if acerto >= BREAK_EVEN else "<"
            direcao  = sigs[0]["direction"]
            tf       = sigs[0]["tf"]

            # Status calculado sobre o proprio conjunto, nunca sobre a
            # afirmacao gravada no primeiro registro da regra.
            if not forward:
                marker = "[IS]"
            else:
                marker = "[F]" if n >= FORWARD_MIN_N else "[C]"

            is_str  = f"{is_pct:5.1f}%" if is_pct is not None else "   --"
            oos_str = f"{oos_pct:6.1f}%" if oos_pct is not None else "    --"
            dif_str = f"{acerto - oos_pct:+6.1f}" if oos_pct is not None else "    --"
            print(
                f"  {rule:<6} n={n:4d}  "
                f"{acerto:6.1f}%{beat}  "
                f"{ci_str:>18}  "
                f"{pnl_op:+.3f}  "
                f"{is_str}  "
                f"{oos_str}  "
                f"{dif_str}  "
                f"{marker:<6}  "
                f"{direcao} [{tf}]"
            )

            total_pnl  += pnl
            total_ops  += n
            total_wins += wins
            total_ties += ties

        if total_ops > 0:
            total_dec    = total_ops - total_ties
            total_acerto = 100 * total_wins / total_dec if total_dec > 0 else 0
            total_pnl_op = total_pnl / total_ops
            ci_lo, ci_hi = wilson_ci(total_wins, total_dec)

            print(
                f"  {'TOTAL':<6} n={total_ops:4d}  "
                f"{total_acerto:6.1f}%   "
                f"[{ci_lo:.1f}%, {ci_hi:.1f}%]  "
                f"{total_pnl_op:+.3f}"
            )
            print()
            print(f"  PnL acumulado (unidades): {total_pnl:+.2f}")
            print(f"  Expectativa por op:       {total_pnl_op:+.4f}")
            status = "POSITIVO -- continuar coletando." if total_pnl_op > 0 else "NEGATIVO -- revisar regras."
            print(f"  Status: {status}")

        print()
        print("  IS/OOS dec = constantes declaradas na emissao, NAO medidas neste log.")
        print("  dif = acerto medido - OOS declarado (pontos percentuais).")

    print()
    print("  " + "=" * 88)
    print(f"  FORWARD -- config atual (rules_version={RULES_VERSION}, n={len(resolvidos_forward)})")
    print("  Unica evidencia valida: sinais AO VIVO com os filtros de hoje.")
    if replay_atual:
        print(f"  Fora do forward: {len(replay_atual)} sinais com a config atual gerados "
              f"por replay de ticks antigos (contam como in-sample).")
    print("  " + "=" * 88)
    _print_rule_table(resolvidos_forward, forward=True)

    print()
    print("  " + "=" * 88)
    print(f"  PRE-FILTRO / IN-SAMPLE -- config anterior (n={len(resolvidos_legado)})")
    print("  NAO usar como resultado: filtros escolhidos a posteriori sobre estes dados.")
    print("  " + "=" * 88)
    _print_rule_table(resolvidos_legado, forward=False)

    # Secoes descritivas: usam FORWARD quando existir; senao, caem no legado.
    if resolvidos_forward:
        escopo       = resolvidos_forward
        escopo_label = f"FORWARD (rules_version={RULES_VERSION})"
    else:
        escopo       = resolvidos_legado
        escopo_label = "PRE-FILTRO (nenhum sinal forward ainda -- numeros in-sample)"
    print()
    print(f"  Secoes abaixo calculadas sobre: {escopo_label}")

    # -- Por hora do dia ---------------------------------------------------
    print()
    print(f"  {'-' * 50}")
    print(f"  DESEMPENHO POR HORA DO DIA (todas as regras)")
    print(f"  {'-' * 50}")
    print(f"  {'Hora':>5}  {'n':>4}  {'Acerto':>7}  {'PnL/op':>7}")

    by_hour = defaultdict(list)
    for s in escopo:
        sat = s.get("signal_at", "")
        try:
            dt   = datetime.fromisoformat(sat.replace("Z", "+00:00"))
            hora = dt.hour
        except (ValueError, AttributeError):
            continue
        by_hour[hora].append(s)

    for hora in sorted(by_hour.keys()):
        sigs      = by_hour[hora]
        n         = len(sigs)
        wins      = sum(1 for s in sigs if s.get("pnl", -1) > 0)
        ties      = sum(1 for s in sigs if s.get("pnl") == 0.0)
        pnl       = sum(s.get("pnl", 0) for s in sigs)
        decisivos = n - ties
        acerto    = 100 * wins / decisivos if decisivos > 0 else 0
        pnl_op    = pnl / n if n else 0
        beat      = ">" if acerto >= BREAK_EVEN else "<"
        flag      = " *" if acerto >= 60 and n >= 5 else ""
        print(f"  {hora:02d}h    n={n:4d}  {acerto:6.1f}%{beat}  {pnl_op:+.3f}{flag}")

    # -- Por confluencia ------------------------------------------
    print()
    print(f"  {'-'*50}")
    print(f"  DESEMPENHO POR CONFLUENCIA")
    print(f"  {'-'*50}")
    solo = [s for s in escopo if not s.get('concurrent_rules')]
    conf = [s for s in escopo if s.get('concurrent_rules')]
    for label, lst in [('Solo (sem confluencia)', solo), ('Com confluencia (2+ regras)', conf)]:
        n = len(lst)
        if not n:
            continue
        wins  = sum(1 for s in lst if s.get('pnl', -1) > 0)
        ties  = sum(1 for s in lst if s.get('pnl') == 0.0)
        pnl   = sum(s.get('pnl', 0) for s in lst)
        dec   = n - ties
        ac    = 100 * wins / dec if dec > 0 else 0
        pnl_op = pnl / n
        beat  = '>' if ac >= BREAK_EVEN else '<'
        flag  = ' *' if ac >= 60 and n >= 10 else ''
        print(f"  {label:<30}  n={n:4d}  {ac:6.1f}%{beat}  {pnl_op:+.3f}{flag}")

    # -- Por regime -------------------------------------------------------
    print()
    print(f"  {'-' * 50}")
    print(f"  DESEMPENHO POR REGIME (campo coletado a partir desta versao)")
    print(f"  {'-' * 50}")
    print(f"  {'Regime':<10}  {'n':>4}  {'Acerto':>7}  {'PnL/op':>7}")

    by_regime = defaultdict(list)
    for s in escopo:
        by_regime[s.get('regime', 'UNKNOWN')].append(s)

    for reg in sorted(by_regime.keys()):
        sigs      = by_regime[reg]
        n         = len(sigs)
        wins      = sum(1 for s in sigs if s.get('pnl', -1) > 0)
        ties      = sum(1 for s in sigs if s.get('pnl') == 0.0)
        pnl       = sum(s.get('pnl', 0) for s in sigs)
        decisivos = n - ties
        acerto    = 100 * wins / decisivos if decisivos > 0 else 0
        pnl_op    = pnl / n if n else 0
        beat      = ">" if acerto >= BREAK_EVEN else "<"
        flag      = " *" if acerto >= 60 and n >= 10 else ""
        print(f"  {reg:<10}  n={n:4d}  {acerto:6.1f}%{beat}  {pnl_op:+.3f}{flag}")

    # -- Ultimos sinais ----------------------------------------------------
    print()
    print(f"  Ultimos {min(10, len(escopo))} sinais resolvidos:")
    print(f"  {'Data':>12}  {'Regra':>4}  {'TF':>3}  {'Dir':>4}  "
          f"{'Res':>4}  {'PnL':>5}  {'Entry':>14}  {'Close':>14}")
    print(f"  {'-' * 72}")

    for s in escopo[-10:]:
        dt_str = s["signal_at"][:10] if s.get("signal_at") else "?"
        entry  = f"{s['entry_price']:.8f}"  if s.get("entry_price")     is not None else "N/A"
        close  = f"{s['observed_close']:.8f}" if s.get("observed_close") is not None else "N/A"
        pnl_s  = f"{s['pnl']:+.2f}"          if s.get("pnl")            is not None else "N/A"
        print(
            f"  {dt_str:>12}  {s['rule']:>4}  {s['tf']:>3}  "
            f"{s['direction']:>4}  {s['result']:>4}  {pnl_s:>5}  "
            f"{entry:>14}  {close:>14}"
        )
    print()


# ============================================================
# MODO SAUDE -- a coleta esta viva?
# ============================================================
TICK_STALE_WARN = 5 * 60      # 5 min sem tick -> atrasado
TICK_STALE_DEAD = 15 * 60     # 15 min sem tick -> parado


def fmt_idade(seg):
    """Segundos -> texto curto (45s, 7min, 3h20min)."""
    seg = int(max(seg, 0))
    if seg < 60:
        return f"{seg}s"
    if seg < 3600:
        return f"{seg // 60}min"
    return f"{seg // 3600}h{(seg % 3600) // 60:02d}min"


def _ultimo_tick():
    """Le so o final do tick log: (provider_time, datetime) do ultimo tick."""
    if not TICK_LOG.exists():
        return None, None
    with TICK_LOG.open("rb") as f:
        f.seek(0, os.SEEK_END)
        tam   = f.tell()
        passo = min(64 * 1024, tam)
        f.seek(tam - passo)
        bloco = f.read().decode("utf-8", errors="replace")

    for linha in reversed([l for l in bloco.splitlines() if l.strip()]):
        try:
            tick = json.loads(linha)
        except (json.JSONDecodeError, ValueError):
            continue
        prov = parse_dt(tick.get("provider_time"))
        if prov:
            return tick.get("provider_time"), prov
    return None, None


def _stats_ticks_hoje():
    """Uma passada no tick log: ticks de hoje (UTC), horas cobertas e maior lacuna."""
    if not TICK_LOG.exists():
        return None

    hoje    = datetime.now(timezone.utc).date().isoformat()
    prefixo = f'"provider_time":"{hoje}'.encode()
    ticks    = 0
    horas    = set()
    maior_gap = 0.0
    anterior  = None

    with TICK_LOG.open("rb") as f:
        for linha in f:
            if prefixo not in linha:
                continue
            try:
                prov = parse_dt(json.loads(linha).get("provider_time"))
            except (json.JSONDecodeError, ValueError):
                continue
            if not prov:
                continue
            ticks += 1
            horas.add(prov.hour)
            if anterior is not None:
                maior_gap = max(maior_gap, (prov - anterior).total_seconds())
            anterior = prov

    return {"ticks": ticks, "horas": horas, "maior_gap": maior_gap}


def _sequencia_losses(sigs):
    """Losses consecutivos no fim da serie, ignorando TIE e EXPIRADO."""
    seq = 0
    for s in reversed(sigs):
        pnl = s.get("pnl")
        if pnl is None:
            continue
        if pnl < 0:
            seq += 1
        else:
            break
    return seq


def saude():
    """Diagnostico rapido: os ticks estao entrando e o forward esta crescendo?"""
    agora = datetime.now(timezone.utc)

    print()
    print("=" * 72)
    print("  SAUDE DA COLETA -- VAMOD")
    print("=" * 72)
    print(f"  Agora (UTC) : {agora.strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"  Tick log    : {TICK_LOG}")
    print(f"  Signal log  : {SIGNAL_LOG}")
    print(f"  Versao cfg  : {RULES_VERSION}")

    # Informativo: quem pegou o lock (a trava real e do SO; se o processo for
    # morto o lock cai mas este registro fica, por isso "ultimo").
    try:
        info = json.loads(COLLECTOR_INFO.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        info = None
    if info:
        print(f"  Ultimo coletor : {info.get('mode')} (pid {info.get('pid')}, "
              f"desde {str(info.get('since'))[:19]})")
    else:
        print("  Ultimo coletor : nenhum registrado")

    # -- Ticks -------------------------------------------------------------
    print()
    print(f"  {'-' * 68}")
    print("  TICKS")
    print(f"  {'-' * 68}")

    prov_str, prov_dt = _ultimo_tick()
    estado = "SEM DADOS"
    if prov_dt is not None:
        idade = (agora - prov_dt).total_seconds()
        if idade < TICK_STALE_WARN:
            estado = "OK"
        elif idade < TICK_STALE_DEAD:
            estado = "ATRASADO"
        else:
            estado = "PARADO"
        print(f"  Ultimo tick : {prov_str}  ({fmt_idade(idade)} atras)  -> {estado}")
    else:
        print(f"  Ultimo tick : nenhum legivel  -> {estado}")

    print("  Ticks hoje  : lendo o arquivo (pode levar alguns segundos)...")
    st = _stats_ticks_hoje()
    if st and st["ticks"]:
        print(f"  Ticks hoje  : {st['ticks']}  "
              f"({len(st['horas'])}/24 horas UTC cobertas, "
              f"maior lacuna {fmt_idade(st['maior_gap'])})")
    else:
        print("  Ticks hoje  : 0  (nenhum tick gravado hoje)")

    if estado != "OK":
        print()
        print("  [!] Sem tick recente nenhum numero forward cresce. Os ticks so sao")
        print("      gravados enquanto a pagina estiver conectada ao proxy:")
        print("        1. vamod\\Scripts\\python.exe vamod_server.py")
        print("        2. abrir http://localhost:8888 e conectar (PIN + CONECTAR)")
        print("        3. vamod\\Scripts\\python.exe signal_logger.py")
        print("      Ou use VAMOD_Coleta.bat, que sobe servidor + logger e abre a pagina.")
        print("      Para coletar 24/7 sem navegador:")
        print("        vamod\\Scripts\\python.exe vamod_server.py --headless")

    # -- Sinais forward ----------------------------------------------------
    print()
    print(f"  {'-' * 68}")
    print(f"  SINAIS FORWARD -- config atual (meta: n>={FORWARD_MIN_N} por regra)")
    print(f"  {'-' * 68}")

    if not SIGNAL_LOG.exists():
        print("  (signal log ausente)")
        print()
        return

    sinais = carregar_sinais()

    pendentes = sum(1 for s in sinais if s.get("result") == "PENDENTE")
    expirados = sum(1 for s in sinais if s.get("result") == "EXPIRADO")

    print(f"  {'Regra':<6} {'n fwd':>6}  {'faltam':>6}  {'acerto':>7}  {'seq':>4}  Situacao")
    for rule in sorted(RULE_DECLARED):
        forward = [s for s in sinais
                   if s.get("rule") == rule
                   and s.get("rules_version") == RULES_VERSION
                   and s.get("replay") is False
                   and s.get("result") not in (None, "PENDENTE", "EXPIRADO")]
        n     = len(forward)
        faltam = max(0, FORWARD_MIN_N - n)
        wins  = sum(1 for s in forward if s.get("pnl", 0) > 0)
        ties  = sum(1 for s in forward if s.get("pnl") == 0.0)
        dec   = n - ties
        acerto = f"{100 * wins / dec:5.1f}%" if dec else "    --"

        # Sequencia recente: vale de qualquer versao, porque a pausa e por
        # resultado e nao depende da config que emitiu o sinal.
        da_regra = [s for s in sinais
                    if s.get("rule") == rule and s.get("pnl") is not None]
        da_regra.sort(key=lambda s: s.get("resolved_at") or s.get("signal_at") or "")
        seq = _sequencia_losses(da_regra)

        if n >= FORWARD_MIN_N:
            situacao = "amostra cheia"
        elif seq >= PAUSE_AFTER_LOSSES:
            situacao = f"PAUSA ativa ({seq} losses) se o logger estiver rodando"
        elif seq:
            situacao = f"{seq}/{PAUSE_AFTER_LOSSES} losses ate a pausa"
        else:
            situacao = "coletando"

        print(f"  {rule:<6} {n:>6}  {faltam:>6}  {acerto:>7}  {seq:>4}  {situacao}")

    print()
    print(f"  Pendentes : {pendentes}   Expirados (historico): {expirados}")
    if pendentes > 50:
        print("  [!] Muitos pendentes: sinal de que os ticks pararam antes do candle fechar.")
    print()


# ============================================================
# PROCESSADOR DE ARQUIVO (historico + tail)
# ============================================================
class LoggerLock:
    """Uma instancia do logger por vez.

    Duas instancias leem o mesmo tick log do inicio e escrevem no mesmo
    sinais_hipoteticos.jsonl -- uma sobrescreve/duplica o trabalho da outra.
    Trava de byte do SO: cai sozinha se o processo morrer (sem lock orfao).
    """

    def __init__(self, mode):
        self.mode = mode
        self._fh  = None

    def acquire(self):
        """Tenta pegar o log. False = ja tem outro logger ativo."""
        # Stale PID check: se o titular morreu, limpa o lock stale
        if LOGGER_INFO.exists():
            try:
                info = json.loads(LOGGER_INFO.read_text(encoding="utf-8"))
                if not _pid_alive(info.get("pid")):
                    try:
                        LOGGER_LOCK.unlink(missing_ok=True)
                        LOGGER_INFO.unlink(missing_ok=True)
                    except OSError:
                        pass
            except (OSError, ValueError):
                pass
        LOGGER_LOCK.parent.mkdir(parents=True, exist_ok=True)
        fh = LOGGER_LOCK.open("a+b")

        # A trava precisa incidir sobre pelo menos 1 byte existente.
        fh.seek(0, os.SEEK_END)
        if fh.tell() == 0:
            fh.write(b"0")
            fh.flush()
        fh.seek(0)

        try:
            if os.name == "nt":
                import msvcrt
                msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            fh.close()
            return False

        self._fh = fh
        try:
            LOGGER_INFO.write_text(json.dumps({
                "mode":  self.mode,
                "pid":   os.getpid(),
                "since": datetime.now(timezone.utc).isoformat(),
            }, ensure_ascii=True), encoding="utf-8")
        except OSError:
            pass
        return True

    def release(self):
        if self._fh is None:
            return
        try:
            if os.name == "nt":
                import msvcrt
                self._fh.seek(0)
                msvcrt.locking(self._fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(self._fh.fileno(), fcntl.LOCK_UN)
        except OSError:
            pass
        finally:
            self._fh.close()
            self._fh = None
            try:
                LOGGER_INFO.unlink()
            except OSError:
                pass


def logger_holder():
    """Quem esta com o log agora (informativo -- a verdade e a trava do SO)."""
    try:
        return json.loads(LOGGER_INFO.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def run(history_only=False):
    detector = SignalDetector()

    file_pos    = 0
    new_signals = 0
    resolved    = 0
    errors      = 0

    print()
    print("[*] VAMOD Signal Logger -- Fase 3")
    print(f"[*] Tick log  : {TICK_LOG}")
    print(f"[*] Signal log: {SIGNAL_LOG}")
    print("[*] Regras ativas: R2 R3 R6 (OOS validadas) + R4 R5 R7 (candidatas)")
    print(f"[*] Payout: {PAYOUT * 100:.0f}%  Break-even: {BREAK_EVEN}%")
    print("[*] Anti-autocorrelacao: cooldown ativo por regra")
    if HOUR_FILTER_ON:
        print(f"[*] Filtro de horario: ATIVO -- operando em {sorted(ALLOWED_HOURS)}h UTC")
    else:
        print("[*] Filtro de horario: DESLIGADO -- coletando todos os horarios")

    if not TICK_LOG.exists():
        print(f"[!] Arquivo de ticks nao encontrado: {TICK_LOG}")
        return False

    lock = LoggerLock("historico" if history_only else "tail")
    if not lock.acquire():
        print("[!] Ja existe outro logger ativo -- duas instancias gravariam os "
              "mesmos sinais em duplicidade.")
        print(f"[!] Dono atual: {logger_holder()}")
        print("[!] Pare a outra instancia (ou o VAMOD_Coleta.bat) antes de iniciar.")
        return False

    detector.load_pending_from_log()

    # sinais ja gravados: replay nao regrava a mesma linha a cada reinicio
    sinais_conhecidos = {s["signal_id"] for s in carregar_sinais()
                         if s.get("signal_id")}
    if sinais_conhecidos:
        print(f"[*] Sinais ja no log (nao serao regravados): {len(sinais_conhecidos)}")

    inicio_execucao = datetime.now(timezone.utc)

    mode = "historico" if history_only else "historico + tail (Ctrl+C para parar)"
    print(f"[*] Modo: {mode}")
    print()

    try:
        while True:
            with TICK_LOG.open("rb") as f:
                f.seek(0, os.SEEK_END)
                file_size = f.tell()
                if file_pos > file_size:
                    file_pos = 0
                f.seek(file_pos)

                while True:
                    raw_bytes = f.readline()
                    if not raw_bytes:
                        break
                    if not raw_bytes.endswith(b"\n") and not history_only:
                        f.seek(-len(raw_bytes), os.SEEK_CUR)
                        break
                    raw_line = raw_bytes.decode("utf-8", errors="replace").strip()
                    if not raw_line:
                        continue
                    try:
                        tick = json.loads(raw_line)
                    except (json.JSONDecodeError, ValueError):
                        errors += 1
                        continue

                    if tick.get("pair") != PAIR:
                        continue
                    if not isinstance(tick.get("rate"), (int, float)):
                        continue

                    prov = parse_dt(tick.get("provider_time"))
                    try:
                        idade = (inicio_execucao - prov).total_seconds() if prov else None
                    except TypeError:
                        idade = None
                    detector.is_replay = (idade is None
                                          or idade > REPLAY_TOLERANCE_SEC)

                    events = detector.feed(tick)

                    for etype, sig in events:
                        # Candle ja processado (replay): nao regrava a linha. A
                        # resolucao continua para atualizar o registro existente.
                        if etype == "signal" and sig["signal_id"] not in sinais_conhecidos:
                            sinais_conhecidos.add(sig["signal_id"])
                            # Filtro de confluencia: descarta sinais solo (sem confluencia)
                            if CONFLUENCE_REQUIRED and not sig.get("has_confluence", False):
                                print(
                                    f"  [SOLO-FILTRADO] {sig['signal_at'][:19]}  "
                                    f"{sig['rule']} [{sig['tf']}]  {sig['direction']}  "
                                    f"(sem confluencia - nao gravado)"
                                )
                                continue
                            new_signals += 1
                            save_signal(sig)
                            ts    = sig["signal_at"][:19]
                            conf  = sig.get("concurrent_rules", [])
                            cmark = f"  *** CONFLUENCIA {conf} ***" if conf else ""
                            print(
                                f"  [SINAL] {ts}  "
                                f"{sig['rule']} [{sig['tf']}]  "
                                f"{sig['direction']}  "
                                f"zone={sig['trigger_poc_zone']}  "
                                f"press5={sig.get('trigger_press5', '?')}  "
                                f"OOS dec={sig.get('oos_pct') or 'n/a'}"
                                f"{cmark}"
                            )

                        elif etype == "paused":
                            print(f"  [PAUSA] {sig['rule']} [{sig['tf']}] -- "
                                  f"{PAUSE_AFTER_LOSSES} losses seguidos, "
                                  f"bloqueada por {PAUSE_CANDLES} candles")

                        elif etype == "resolved":
                            resolved += 1
                            update_signal(sig)
                            ts = sig.get("resolved_at", "")[:19]
                            if sig["pnl"] is None:
                                marker = "????"
                            elif sig["pnl"] > 0:
                                marker = "WIN "
                            elif sig["pnl"] < 0:
                                marker = "LOSS"
                            else:
                                marker = "TIE "
                            entry = (f"{sig['entry_price']:.8f}"
                                     if sig["entry_price"] is not None else "N/A")
                            close = (f"{sig['observed_close']:.8f}"
                                     if sig["observed_close"] is not None else "N/A")
                            pnl   = (f"{sig['pnl']:+.2f}"
                                     if sig["pnl"] is not None else "?")
                            print(
                                f"  [{marker}] {ts}  "
                                f"{sig['rule']} [{sig['tf']}]  "
                                f"{sig['direction']} -> {sig['result']}  "
                                f"entry={entry}  close={close}  pnl={pnl}"
                            )

                file_pos = f.tell()

            if history_only:
                break

            time.sleep(0.5)

    except KeyboardInterrupt:
        pass

    lock.release()

    print()
    print(f"[*] Sinais emitidos  : {new_signals}")
    print(f"[*] Sinais resolvidos: {resolved}")
    print(f"[*] Erros de parse   : {errors}")
    print(f"[*] Pendentes        : {len(detector.pending)}")
    print()
    print("[*] Use  python signal_logger.py --report  para ver o resumo.")
    print()
    return True


# ============================================================
# ENTRY POINT
# ============================================================
def main():
    parser = argparse.ArgumentParser(description="VAMOD Signal Logger -- Fase 3")
    parser.add_argument("--history", action="store_true",
                        help="Processa apenas o historico e sai")
    parser.add_argument("--report",  action="store_true",
                        help="Mostra resumo dos sinais registrados e sai")
    parser.add_argument("--saude",   action="store_true",
                        help="Diagnostico: ticks chegando e amostra forward por regra")
    args = parser.parse_args()

    if args.report:
        report()
    elif args.saude:
        saude()
    else:
        if run(history_only=args.history) is False:
            sys.exit(2)


if __name__ == "__main__":
    main()

