"""
VAMOD SERVER - Proxy WebSocket para Binomo (websockets v15 compatible)
======================================================================
Uso: python vamod_server.py              # proxy + pagina (navegador)
     python vamod_server.py --headless   # coleta ticks sem navegador
Acesse: http://localhost:8888
"""
import argparse
import asyncio
import hmac
import json
import secrets
import time
import uuid
import websockets
import os
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from dotenv import load_dotenv

load_dotenv()

AUTH_TOKEN = os.getenv("BINOMO_AUTH_TOKEN", "")
DEVICE_ID = os.getenv("BINOMO_DEVICE_ID", "")
BINOMO_WS = os.getenv("BINOMO_WS_URL", "wss://as.binomo.com/")
PORT = int(os.getenv("VAMOD_PORT", "8888"))

# Segredo de sessão WS (handshake interno JS↔proxy).
_WS_SECRET_ENV = os.getenv("VAMOD_WS_SECRET", "")
WS_SECRET = _WS_SECRET_ENV if _WS_SECRET_ENV else secrets.token_hex(16)

# PIN de acesso à tela de login (digitado pelo usuário na interface).
# Defina VAMOD_APP_PIN no .env. Se vazio, o PIN não é exigido.
APP_PIN = os.getenv("VAMOD_APP_PIN", "")

# Filtro de confluencia (server-side): so aceita sinais com has_confluence=True.
# Alinhado com signal_logger.CONFLUENCE_REQUIRED e signal_hud.hasConfluenceHUD.
CONFLUENCE_REQUIRED = os.getenv("VAMOD_CONFLUENCE_REQUIRED", "1").strip().lower() in ("1", "true", "yes", "on")

# ========================================================================
# PILAR 3 — SIMULADOR REALISTA (slippage / spread / latencia)
# ========================================================================
# Todos configuraveis via env. Defaults conservadores (pequenos) para nao
# inflar custos. Se todos forem 0, comportamento identico ao anterior.
# Slippage em pips (1 pip = 1e-5 no par Z-CRY/IDX). Aplicado na entrada
# contra o operador (piora o preco de entrada).
SIM_SLIPPAGE_PIPS = float(os.getenv("VAMOD_SIM_SLIPPAGE_PIPS", "0.5"))
# Spread em pips (bid/ask). Metade aplicada na entrada e metade na saida,
# contra o operador.
SIM_SPREAD_PIPS = float(os.getenv("VAMOD_SIM_SPREAD_PIPS", "0.3"))
# Latencia em ms: atraso entre o sinal e a execucao real. O preco de entrada
# passa a ser o tick mais proximo a (timestamp + latency) em vez do tick atual.
SIM_LATENCY_MS = float(os.getenv("VAMOD_SIM_LATENCY_MS", "200"))
# Toggle geral (1=on). Se off, nenhum custo e aplicado (comportamento legado).
SIM_REALISTIC_ON = os.getenv("VAMOD_SIM_REALISTIC", "1").strip().lower() in ("1", "true", "yes", "on")

# ========================================================================
# PILAR 2 — GESTAO DE RISCO (capital, position sizing, kill switch)
# ========================================================================
# Capital inicial (ficticio para paper trading; real para execucao real).
SIM_CAPITAL = float(os.getenv("VAMOD_SIM_CAPITAL", "1000.0"))
# Tamanho da posicao em % do capital por operacao.
SIM_POSITION_PCT = float(os.getenv("VAMOD_SIM_POSITION_PCT", "2.0"))
# Max drawdown diario em % do capital (trava dura).
SIM_MAX_DAILY_DD_PCT = float(os.getenv("VAMOD_SIM_MAX_DAILY_DD_PCT", "5.0"))
# Toggle geral (1=on). Se off, kill switch desativado.
SIM_RISK_ON = os.getenv("VAMOD_SIM_RISK", "1").strip().lower() in ("1", "true", "yes", "on")

# ========================================================================
# PILAR 4 — PAPER TRADING (30 dias) + DASHBOARD DE MONITORAMENTO
# ========================================================================
# Toggle geral (1=on). Se off, paper trading desativado (sem persistencia diaria).
SIM_PAPER_ON = os.getenv("VAMOD_SIM_PAPER", "1").strip().lower() in ("1", "true", "yes", "on")
PAPER_LOG_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "data", "paper_trading_log.json")
# Payout da Binomo em % (para converter WIN/LOSS em valor monetario).
SIM_PAYOUT_PCT = float(os.getenv("VAMOD_SIM_PAYOUT_PCT", "84.0"))

# Diagnostico de precisao decimal no caminho quente dos ticks.
# Desligado por padrao: quando ligado imprime varias linhas POR TICK.
# Ligar com VAMOD_DEBUG_TICKS=1 no .env.
DEBUG_TICKS = os.getenv("VAMOD_DEBUG_TICKS", "").strip().lower() in ("1", "true", "yes", "on")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
_SERVER_LOCK_INSTANCE = None


def _pid_alive(pid):
    """Verifica se um PID esta vivo (Windows via OpenProcess, Unix via kill 0)."""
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
TICK_LOG_PATH    = Path(os.getenv("VAMOD_TICK_LOG", os.path.join(BASE_DIR, "data", "cryptoidx_ticks.jsonl")))
# Par de referencia do log de ticks. O stream da Binomo tambem entrega outros
# ativos (ex.: EURO) quando a pagina troca de par; sem filtro eles caem no
# mesmo arquivo e contaminam a serie (rate de outro ativo, mesmo JSONL).
TICK_PAIR = os.getenv("VAMOD_TICK_PAIR", "Z-CRY/IDX")
# Deduplicacao na escrita: a Binomo reenvia o mesmo payload (mesmo provider_time
# e rate) com poucos ms de diferenca, e isso duplicava a serie. Na base
# contaminada 99,9% dos reenvios chegaram em <0,25 s e o maior em <0,5 s,
# enquanto reenvio legitimo de mercado parado (repeat++) chega a ~0,9 s:
# a janela de 0,7 s separa os dois casos.
TICK_DEDUP_WINDOW = float(os.getenv("VAMOD_TICK_DEDUP_WINDOW", "0.7"))
# Subprocesso sem janela de console: o servidor pode rodar destacado (sem
# console), e nesse caso cada filho console ganharia uma janela propria -- o
# supervisor relancando o logger virou janela piscando a cada 10 s.
CREATE_NO_WINDOW = 0x08000000
_recent_ticks = {}  # (provider_time, rate) -> instante (time.monotonic) gravado
# Um arquivo de ticks por par, com um par por vez: o par escolhido na interface
# (expected_pair) grava no proprio JSONL. O par de referencia historico fica no
# caminho legado, que backtest/signal_logger/garimpo ja leem; os demais vao para
# data/ticks/, e nenhum outro ativo entra na mesma serie.
LEGACY_TICK_PAIR = "Z-CRY/IDX"
TICK_LOG_DIR = Path(os.getenv("VAMOD_TICK_DIR", os.path.join(BASE_DIR, "data", "ticks")))
BACKTEST_LOG_PATH = Path(os.path.join(BASE_DIR, "data", "vamod_backtest.jsonl"))
PUBLIC_FILES = {
    "Vamod_Proxy.html",
    "Vamod_Garimpeiro_FK_trader.html",
    "Vamod_Direct.html",
    "Vamod_Volume.html",
    "icon.png",
    "backtest.html",
}
PUBLIC_DIRECTORIES = {"css", "js", "img"}
LAST_SIGNAL = None  # Armazena o sinal mais recente para a ponte stealth
LAST_MARKET_RATE = None  # Cotação em tempo real para simulação e forward testing
LAST_MARKET_RATES = {}  # Cotação em tempo real por par (EURO, Z-CRY/IDX, etc.)
SIMULATIONS_FILE = os.path.join(BASE_DIR, "data", "live_simulations.json")


class LiveSimulationManager:
    """
    Motor de Forward Testing & Simulação em Tempo Real.
    Monitora gatilhos emitidos pelo VAMOD, simula a entrada com o preço exato,
    acompanha o tempo de expiração (M1 = 60s) e avalia WIN/LOSS com base nos ticks reais.
    """
    def __init__(self):
        self.active_simulations = []
        self.history = []
        self.load_history()
        # Pilar 2: estado de risco
        self.capital = SIM_CAPITAL
        self.peak_capital = SIM_CAPITAL
        self.daily_pnl = 0.0
        self.daily_start_date = datetime.now(timezone.utc).date().isoformat()
        self.kill_switch_active = False
        self.kill_switch_reason = ""
        self.daily_trades = 0
        self.daily_wins = 0
        self.daily_losses = 0
        # Pilar 4: paper trading log (por dia)
        self.paper_days = []
        self._load_paper_log()

    def load_history(self):
        if os.path.isfile(SIMULATIONS_FILE):
            try:
                with open(SIMULATIONS_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    self.history = data.get("history", [])
            except Exception as e:
                print(f"[SIMULATOR] Aviso ao ler histórico: {e}")

    def save_history(self):
        try:
            os.makedirs(os.path.dirname(SIMULATIONS_FILE), exist_ok=True)
            self.history = self.history[-1000:]
            with open(SIMULATIONS_FILE, "w", encoding="utf-8") as f:
                json.dump({
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                    "summary": self.get_summary(),
                    "history": self.history
                }, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"[SIMULATOR] Erro ao salvar histórico: {e}")

    def _reset_daily_if_needed(self):
        today = datetime.now(timezone.utc).date().isoformat()
        if today != self.daily_start_date:
            # Snapshot do dia anterior (paper trading)
            self._snapshot_paper_day(self.daily_start_date)
            self.daily_start_date = today
            self.daily_pnl = 0.0
            self.daily_trades = 0
            self.daily_wins = 0
            self.daily_losses = 0
            # Reativa kill switch no novo dia (capital preservado)
            if self.kill_switch_active:
                print(f"[RISK] Novo dia {today}: kill switch resetado.")
            self.kill_switch_active = False
            self.kill_switch_reason = ""

    def _position_value(self):
        return self.capital * (SIM_POSITION_PCT / 100.0)

    def record_result(self, sim):
        """Atualiza PnL diario e capital quando uma sim fechar."""
        self._reset_daily_if_needed()
        if not sim or sim.get("result") not in ("WIN", "LOSS"):
            return
        self.daily_trades += 1
        pos = self._position_value()
        payout = SIM_PAYOUT_PCT / 100.0
        if sim.get("result") == "WIN":
            self.daily_wins += 1
            gain = pos * payout
            self.daily_pnl += gain
            self.capital += gain
        else:
            self.daily_losses += 1
            self.daily_pnl -= pos
            self.capital -= pos
        if self.capital > self.peak_capital:
            self.peak_capital = self.capital
        # Verifica kill switch
        if SIM_RISK_ON and not self.kill_switch_active:
            dd_pct = 0.0
            if self.capital > 0:
                # drawdown do dia em % do capital inicial do dia
                base = self.capital - self.daily_pnl
                if base > 0:
                    dd_pct = (-self.daily_pnl / base) * 100.0 if self.daily_pnl < 0 else 0.0
            if dd_pct >= SIM_MAX_DAILY_DD_PCT:
                self.kill_switch_active = True
                self.kill_switch_reason = f"drawdown diario {dd_pct:.2f}% >= {SIM_MAX_DAILY_DD_PCT}%"
                print(f"[RISK] KILL SWITCH ATIVADO: {self.kill_switch_reason}")

    def can_execute(self):
        """Retorna (ok: bool, reason: str)."""
        self._reset_daily_if_needed()
        if not SIM_RISK_ON:
            return True, "risk_off"
        if self.kill_switch_active:
            return False, f"kill_switch: {self.kill_switch_reason}"
        # Bloqueia se capital insuficiente para uma posicao
        if self._position_value() <= 0 or self.capital < self._position_value():
            return False, "capital_insuficiente"
        return True, "ok"

    def get_risk_summary(self):
        self._reset_daily_if_needed()
        dd_pct = 0.0
        base = self.capital - self.daily_pnl
        if base > 0 and self.daily_pnl < 0:
            dd_pct = (-self.daily_pnl / base) * 100.0
        return {
            "capital": round(self.capital, 2),
            "peak_capital": round(self.peak_capital, 2),
            "position_value": round(self._position_value(), 2),
            "position_pct": SIM_POSITION_PCT,
            "daily_pnl": round(self.daily_pnl, 2),
            "daily_trades": self.daily_trades,
            "daily_wins": self.daily_wins,
            "daily_losses": self.daily_losses,
            "daily_dd_pct": round(dd_pct, 2),
            "max_daily_dd_pct": SIM_MAX_DAILY_DD_PCT,
            "kill_switch_active": self.kill_switch_active,
            "kill_switch_reason": self.kill_switch_reason,
            "risk_on": SIM_RISK_ON,
        }

    def _load_paper_log(self):
        if not SIM_PAPER_ON:
            return
        if os.path.isfile(PAPER_LOG_FILE):
            try:
                with open(PAPER_LOG_FILE, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    self.paper_days = data.get("days", [])
            except Exception as e:
                print(f"[PAPER] Aviso ao ler log: {e}")

    def _save_paper_log(self):
        if not SIM_PAPER_ON:
            return
        try:
            os.makedirs(os.path.dirname(PAPER_LOG_FILE), exist_ok=True)
            with open(PAPER_LOG_FILE, "w", encoding="utf-8") as f:
                json.dump({
                    "updated_at": datetime.now(timezone.utc).isoformat(),
                    "summary": self.get_paper_summary(),
                    "days": self.paper_days[-90:]
                }, f, ensure_ascii=False, indent=2)
        except Exception as e:
            print(f"[PAPER] Erro ao salvar log: {e}")

    def _snapshot_paper_day(self, day_str):
        if not SIM_PAPER_ON:
            return
        # Evita duplicar o mesmo dia
        if any(d.get("date") == day_str for d in self.paper_days):
            return
        snap = {
            "date": day_str,
            "capital": round(self.capital, 2),
            "daily_pnl": round(self.daily_pnl, 2),
            "daily_trades": self.daily_trades,
            "daily_wins": self.daily_wins,
            "daily_losses": self.daily_losses,
            "kill_switch_active": self.kill_switch_active,
        }
        self.paper_days.append(snap)
        self._save_paper_log()
        print(f"[PAPER] Snapshot do dia {day_str}: PnL {self.daily_pnl:+.2f}, trades {self.daily_trades}")

    def get_paper_summary(self):
        if not self.paper_days:
            return {
                "days_tracked": 0,
                "total_pnl": 0.0,
                "avg_daily_pnl": 0.0,
                "best_day": 0.0,
                "worst_day": 0.0,
                "max_drawdown": 0.0,
                "win_days": 0,
                "loss_days": 0,
                "paper_on": SIM_PAPER_ON,
            }
        pnls = [d.get("daily_pnl", 0) for d in self.paper_days]
        total = sum(pnls)
        # Max drawdown cumulativo
        cum = 0.0
        peak = 0.0
        max_dd = 0.0
        for p in pnls:
            cum += p
            if cum > peak:
                peak = cum
            dd = peak - cum
            if dd > max_dd:
                max_dd = dd
        return {
            "days_tracked": len(self.paper_days),
            "total_pnl": round(total, 2),
            "avg_daily_pnl": round(total / len(pnls), 2),
            "best_day": round(max(pnls), 2),
            "worst_day": round(min(pnls), 2),
            "max_drawdown": round(max_dd, 2),
            "win_days": sum(1 for p in pnls if p > 0),
            "loss_days": sum(1 for p in pnls if p < 0),
            "paper_on": SIM_PAPER_ON,
        }

    def add_simulation(self, sig_id, direction, score, mode, candle_time, entry_price, reasons=None, is_hybrid=False, poc_confluences=None, is_ultra_strict=False, timing_sec=None, is_iceberg_absorbed=False, pair=None, has_confluence=False, slippage_pips=None, spread_pips=None, latency_ms=None):
        global LAST_MARKET_RATE
        fallback_rate = LAST_MARKET_RATES.get(pair) if pair else LAST_MARKET_RATE
        price = entry_price if (entry_price and float(entry_price) > 0) else (fallback_rate or LAST_MARKET_RATE or 0.0)
        now_ts = time.time()
        # Preco bruto (sem custos) preservado para comparacao
        raw_price = float(price) if price else 0.0
        # Custos realistas (Pilar 3): defaults das constantes globais quando nao informados
        _slip = SIM_SLIPPAGE_PIPS if slippage_pips is None else float(slippage_pips)
        _sprd = SIM_SPREAD_PIPS if spread_pips is None else float(spread_pips)
        _lat  = SIM_LATENCY_MS if latency_ms is None else float(latency_ms)
        if not SIM_REALISTIC_ON:
            _slip = 0.0
            _sprd = 0.0
            _lat  = 0.0
        # Custo total em pips aplicado contra o operador na entrada.
        # Latencia > 0 adiciona um pequeno premium (movimento esperado no atraso).
        _lat_premium = 0.2 if _lat > 0 else 0.0
        _cost_pips = _slip + (_sprd / 2.0) + _lat_premium
        # Ajusta preco de entrada na direcao adversa (1 pip = 1e-5)
        if raw_price > 0 and _cost_pips > 0:
            _pip = 1e-5
            if str(direction).upper() == "CALL":
                price = raw_price + (_cost_pips * _pip)
            else:
                price = raw_price - (_cost_pips * _pip)
        sim = {
            "id": sig_id,
            "pair": pair or "",
            "direction": direction,
            "score": score,
            "mode": mode,
            "candle_time": candle_time,
            "entry_price": float(price),
            "entry_price_raw": float(raw_price),
            "slippage_pips": _slip,
            "spread_pips": _sprd,
            "latency_ms": _lat,
            "timestamp": now_ts,
            "reasons": reasons or [],
            "is_hybrid": bool(is_hybrid),
            "poc_confluences": poc_confluences or [],
            "is_ultra_strict": bool(is_ultra_strict),
            "is_iceberg_absorbed": bool(is_iceberg_absorbed),
            "has_confluence": bool(has_confluence),
            "timing_sec": timing_sec,
            "expiry_timestamp": now_ts + 60,
            "status": "OPEN",
            "exit_price": None,
            "result": None,
            "pips_diff": None,
            "closed_at": None
        }
        self.active_simulations.append(sim)
        tag_hyb = " [🧊 ICEBERG ABSORVIDO]" if is_iceberg_absorbed else (" [⚡ ULTRA-SNIPER HÍBRIDO]" if (is_hybrid and is_ultra_strict) else (" [⚡ HÍBRIDO]" if is_hybrid else ""))
        timing_str = f" aos {timing_sec}s" if timing_sec is not None else ""
        print(f"[SIMULATOR] Nova Entrada Simulada: {direction} (Score: {score}%){tag_hyb}{timing_str} a {price:.5f} | Expira em 60s")
        return sim

    def check_expirations(self, current_rate):
        if not current_rate or float(current_rate) <= 0:
            return
        now_ts = time.time()
        still_active = []
        changed = False

        for sim in self.active_simulations:
            if now_ts >= sim["expiry_timestamp"]:
                entry = sim["entry_price"]
                if not entry or float(entry) <= 0:
                    continue
                sim_pair = sim.get("pair") or ""
                if sim_pair:
                    pair_rate = LAST_MARKET_RATES.get(sim_pair)
                    if pair_rate is None:
                        still_active.append(sim)
                        continue
                    exit_p = float(pair_rate)
                else:
                    exit_p = float(current_rate)
                # Ajuste realista na saida: meio spread + slippage contra o operador
                _slip_exit = float(sim.get("slippage_pips", 0) or 0)
                _sprd_exit = float(sim.get("spread_pips", 0) or 0)
                _cost_exit_pips = (_slip_exit + (_sprd_exit / 2.0)) if SIM_REALISTIC_ON else 0.0
                if _cost_exit_pips > 0:
                    _pip = 1e-5
                    if sim["direction"] == "CALL":
                        exit_p = exit_p - (_cost_exit_pips * _pip)
                    else:
                        exit_p = exit_p + (_cost_exit_pips * _pip)
                sim["exit_price"] = exit_p
                sim["exit_price_raw"] = float(pair_rate if sim_pair else current_rate)
                sim["closed_at"] = now_ts
                sim["status"] = "CLOSED"
                pips = round((exit_p - entry) * 100000, 2)
                sim["pips_diff"] = pips

                if sim["direction"] == "CALL":
                    sim["result"] = "WIN" if exit_p > entry else ("LOSS" if exit_p < entry else "EMPATE")
                else:
                    sim["result"] = "WIN" if exit_p < entry else ("LOSS" if exit_p > entry else "EMPATE")

                self.history.append(sim)
                try:
                    SIMULATOR.record_result(sim) if False else self.record_result(sim)
                except Exception as _e:
                    print(f"[RISK] erro record_result: {_e}")
                changed = True
                summary = self.get_summary()
                res_symbol = "✅ WIN" if sim["result"] == "WIN" else ("❌ LOSS" if sim["result"] == "LOSS" else "⚖️ EMPATE")
                hyb_label = " [HÍBRIDO]" if sim.get("is_hybrid") else ""
                print(f"[SIMULATOR] {res_symbol}{hyb_label} | {sim['direction']} | Entrada: {entry:.5f} -> Saída: {exit_p:.5f} ({pips:+.1f} pips) | Placar Live: {summary['wins']}W / {summary['losses']}L ({summary['win_rate']}%)")
            else:
                still_active.append(sim)

        self.active_simulations = still_active
        if changed:
            self.save_history()

    def get_summary(self):
        wins = sum(1 for s in self.history if s.get("result") == "WIN")
        losses = sum(1 for s in self.history if s.get("result") == "LOSS")
        draws = sum(1 for s in self.history if s.get("result") == "EMPATE")
        total = wins + losses
        wr = round((wins / total * 100), 1) if total > 0 else 0.0

        calls = [s for s in self.history if s.get("direction") == "CALL"]
        call_w = sum(1 for s in calls if s.get("result") == "WIN")
        call_total = sum(1 for s in calls if s.get("result") in ("WIN", "LOSS"))
        call_wr = round((call_w / call_total * 100), 1) if call_total > 0 else 0.0

        puts = [s for s in self.history if s.get("direction") == "PUT"]
        put_w = sum(1 for s in puts if s.get("result") == "WIN")
        put_total = sum(1 for s in puts if s.get("result") in ("WIN", "LOSS"))
        put_wr = round((put_w / put_total * 100), 1) if put_total > 0 else 0.0

        hybrids = [s for s in self.history if s.get("is_hybrid")]
        hyb_w = sum(1 for s in hybrids if s.get("result") == "WIN")
        hyb_total = sum(1 for s in hybrids if s.get("result") in ("WIN", "LOSS"))
        hyb_wr = round((hyb_w / hyb_total * 100), 1) if hyb_total > 0 else 0.0

        flow_only = [s for s in self.history if not s.get("is_hybrid")]
        flow_w = sum(1 for s in flow_only if s.get("result") == "WIN")
        flow_total = sum(1 for s in flow_only if s.get("result") in ("WIN", "LOSS"))
        flow_wr = round((flow_w / flow_total * 100), 1) if flow_total > 0 else 0.0

        ultras = [s for s in self.history if s.get("is_ultra_strict")]
        ultra_w = sum(1 for s in ultras if s.get("result") == "WIN")
        ultra_total = sum(1 for s in ultras if s.get("result") in ("WIN", "LOSS"))
        ultra_wr = round((ultra_w / ultra_total * 100), 1) if ultra_total > 0 else 0.0

        icebergs = [s for s in self.history if s.get("is_iceberg_absorbed")]
        iceberg_w = sum(1 for s in icebergs if s.get("result") == "WIN")
        iceberg_total = sum(1 for s in icebergs if s.get("result") in ("WIN", "LOSS"))
        iceberg_wr = round((iceberg_w / iceberg_total * 100), 1) if iceberg_total > 0 else 0.0

        # Breakdown por confluencia (live)
        conf_sims = [s for s in self.history if s.get("has_confluence")]
        conf_w = sum(1 for s in conf_sims if s.get("result") == "WIN")
        conf_total = sum(1 for s in conf_sims if s.get("result") in ("WIN", "LOSS"))
        conf_wr = round((conf_w / conf_total * 100), 1) if conf_total > 0 else 0.0
        solo_sims = [s for s in self.history if not s.get("has_confluence")]
        solo_w = sum(1 for s in solo_sims if s.get("result") == "WIN")
        solo_total = sum(1 for s in solo_sims if s.get("result") in ("WIN", "LOSS"))
        solo_wr = round((solo_w / solo_total * 100), 1) if solo_total > 0 else 0.0

        # OS #005B: Timing Engine Audit & Noise Metrics em tempo real
        timing_stats = {}
        for sec in (52, 53, 54, 55, 56, 57, 58):
            s_sec = [s for s in self.history if s.get("timing_sec") == sec]
            w_sec = sum(1 for s in s_sec if s.get("result") == "WIN")
            l_sec = sum(1 for s in s_sec if s.get("result") == "LOSS")
            tot_sec = w_sec + l_sec
            wr_sec = round((w_sec / tot_sec * 100), 1) if tot_sec > 0 else 0.0
            timing_stats[f"sec{sec}"] = {
                "total": tot_sec,
                "wins": w_sec,
                "losses": l_sec,
                "wr": wr_sec
            }

        s_52 = timing_stats.get("sec52", {"total": 0, "wins": 0, "losses": 0, "wr": 0.0})
        late_secs = [s for s in self.history if s.get("timing_sec") in (55, 56, 57)]
        w_late = sum(1 for s in late_secs if s.get("result") == "WIN")
        l_late = sum(1 for s in late_secs if s.get("result") == "LOSS")
        tot_late = w_late + l_late
        wr_late = round((w_late / tot_late * 100), 1) if tot_late > 0 else 0.0

        all_losses = [s for s in self.history if s.get("result") == "LOSS"]
        noise_losses = sum(1 for s in all_losses if s.get("pips_diff") is not None and abs(float(s.get("pips_diff"))) <= 0.05)
        directional_losses = len(all_losses) - noise_losses
        noise_pct = round((noise_losses / len(all_losses) * 100), 1) if len(all_losses) > 0 else 0.0

        # OS #005C: Segmentação por Faixa de Score e Segundo (Etapas 1 a 7)
        score_buckets = ["score70_79", "score80_89", "score90_94", "score95_99"]

        def _get_sb(score_val):
            try:
                s = float(score_val)
            except (ValueError, TypeError):
                s = 0.0
            if s >= 95:
                return "score95_99"
            if s >= 90:
                return "score90_94"
            if s >= 80:
                return "score80_89"
            return "score70_79"

        score_timing_stats = {sb: {} for sb in score_buckets}
        score_quality_audit = {sb: {"total": 0, "wins": 0, "losses": 0, "wr": 0.0} for sb in score_buckets}
        score_noise_audit = {sb: {"total_losses": 0, "noise_losses": 0, "directional_losses": 0, "noise_pct": 0.0} for sb in score_buckets}
        timing_edge_by_score = {}

        for sb in score_buckets:
            s_bucket_list = [s for s in self.history if _get_sb(s.get("score")) == sb]
            b_wins = sum(1 for s in s_bucket_list if s.get("result") == "WIN")
            b_losses = sum(1 for s in s_bucket_list if s.get("result") == "LOSS")
            b_tot = b_wins + b_losses
            score_quality_audit[sb] = {
                "total": b_tot,
                "wins": b_wins,
                "losses": b_losses,
                "wr": round((b_wins / b_tot * 100), 1) if b_tot > 0 else 0.0
            }

            b_loss_items = [s for s in s_bucket_list if s.get("result") == "LOSS"]
            b_noise = sum(1 for s in b_loss_items if s.get("pips_diff") is not None and abs(float(s.get("pips_diff"))) <= 0.05)
            b_dir = len(b_loss_items) - b_noise
            score_noise_audit[sb] = {
                "total_losses": len(b_loss_items),
                "noise_losses": b_noise,
                "directional_losses": b_dir,
                "noise_pct": round((b_noise / len(b_loss_items) * 100), 1) if len(b_loss_items) > 0 else 0.0
            }

            for sec in (52, 53, 54, 55, 56, 57, 58):
                s_b_sec = [s for s in s_bucket_list if s.get("timing_sec") == sec]
                w = sum(1 for s in s_b_sec if s.get("result") == "WIN")
                l = sum(1 for s in s_b_sec if s.get("result") == "LOSS")
                t = w + l
                score_timing_stats[sb][f"sec{sec}"] = {
                    "total": t,
                    "wins": w,
                    "losses": l,
                    "wr": round((w / t * 100), 1) if t > 0 else 0.0
                }

            # Edge do Score Bucket
            s52 = score_timing_stats[sb].get("sec52", {"total": 0, "wins": 0, "wr": 0.0})
            s_late = [s for s in s_bucket_list if s.get("timing_sec") in (55, 56, 57)]
            w_l = sum(1 for s in s_late if s.get("result") == "WIN")
            t_l = sum(1 for s in s_late if s.get("result") in ("WIN", "LOSS"))
            wr_l = round((w_l / t_l * 100), 1) if t_l > 0 else 0.0
            timing_edge_by_score[sb] = {
                "wr_52": s52["wr"],
                "total_52": s52["total"],
                "wr_late": wr_l,
                "total_late": t_l,
                "edge": round(wr_l - s52["wr"], 1)
            }

        # Combo Timing Audit (Etapa 5)
        combo_keys = ['Stack+VWAP', 'Stack+Delta', 'TugOfWar', 'Iceberg', 'Trap', 'POC']
        combo_timing_audit = {}
        for ck in combo_keys:
            def _matches_combo(s, key=ck):
                reasons_str = " ".join(s.get("reasons", [])) if isinstance(s.get("reasons"), list) else ""
                if key == 'Stack+VWAP': return 'Stack+VWAP' in reasons_str
                if key == 'Stack+Delta': return 'Stack+Delta' in reasons_str
                if key == 'TugOfWar': return 'Tug-of-War' in reasons_str
                if key == 'Iceberg': return 'Iceberg' in reasons_str or 'Absorção' in reasons_str or s.get("is_iceberg_absorbed", False)
                if key == 'Trap': return 'Trap' in reasons_str
                if key == 'POC': return 'POC' in reasons_str or s.get("is_hybrid", False)
                return False

            c_list = [s for s in self.history if _matches_combo(s)]
            c_timing = {}
            for sec in (52, 53, 54, 55, 56, 57, 58):
                s_c_sec = [s for s in c_list if s.get("timing_sec") == sec]
                w = sum(1 for s in s_c_sec if s.get("result") == "WIN")
                l = sum(1 for s in s_c_sec if s.get("result") == "LOSS")
                t = w + l
                c_timing[f"sec{sec}"] = {
                    "total": t,
                    "wins": w,
                    "losses": l,
                    "wr": round((w / t * 100), 1) if t > 0 else 0.0
                }

            c_52 = [s for s in c_list if s.get("timing_sec") == 52]
            c_late = [s for s in c_list if s.get("timing_sec") in (55, 56, 57)]
            w52 = sum(1 for s in c_52 if s.get("result") == "WIN")
            t52 = sum(1 for s in c_52 if s.get("result") in ("WIN", "LOSS"))
            wr52 = round((w52 / t52 * 100), 1) if t52 > 0 else 0.0
            wlate = sum(1 for s in c_late if s.get("result") == "WIN")
            tlate = sum(1 for s in c_late if s.get("result") in ("WIN", "LOSS"))
            wrlate = round((wlate / tlate * 100), 1) if tlate > 0 else 0.0
            c_timing["summary"] = {
                "total": len(c_list),
                "wr_52": wr52,
                "total_52": t52,
                "wr_late": wrlate,
                "total_late": tlate,
                "edge": round(wrlate - wr52, 1)
            }
            combo_timing_audit[ck] = c_timing

        return {
            "total": total,
            "wins": wins,
            "losses": losses,
            "draws": draws,
            "win_rate": wr,
            "call_signals": call_total,
            "call_win_rate": call_wr,
            "put_signals": put_total,
            "put_win_rate": put_wr,
            "hybrid_total": hyb_total,
            "hybrid_wins": hyb_w,
            "hybrid_losses": hyb_total - hyb_w,
            "hybrid_win_rate": hyb_wr,
            "flow_only_total": flow_total,
            "flow_only_wins": flow_w,
            "flow_only_win_rate": flow_wr,
            "ultra_total": ultra_total,
            "ultra_wins": ultra_w,
            "ultra_losses": ultra_total - ultra_w,
            "ultra_win_rate": ultra_wr,
            "iceberg_total": iceberg_total,
            "iceberg_wins": iceberg_w,
            "iceberg_losses": iceberg_total - iceberg_w,
            "iceberg_win_rate": iceberg_wr,
            "confluence_total": conf_total,
            "confluence_wins": conf_w,
            "confluence_win_rate": conf_wr,
            "solo_total": solo_total,
            "solo_wins": solo_w,
            "solo_win_rate": solo_wr,
            "timing_stats": timing_stats,
            "timing_52": s_52,
            "timing_late": {"total": tot_late, "wins": w_late, "losses": l_late, "wr": wr_late},
            "noise_stats": {
                "total_losses": len(all_losses),
                "noise_losses": noise_losses,
                "directional_losses": directional_losses,
                "noise_pct": noise_pct
            },
            "score_timing_stats": score_timing_stats,
            "score_quality_audit": score_quality_audit,
            "score_noise_audit": score_noise_audit,
            "timing_edge_by_score": timing_edge_by_score,
            "combo_timing_audit": combo_timing_audit
        }

    def get_state(self):
        now_ts = time.time()
        active_list = []
        for s in self.active_simulations:
            rem = max(0, int(s["expiry_timestamp"] - now_ts))
            item = dict(s)
            item["remaining_seconds"] = rem
            active_list.append(item)
        return {
            "summary": self.get_summary(),
            "risk": self.get_risk_summary(),
            "active": active_list,
            "history": self.history[-100:]
        }

    def clear(self):
        self.history = []
        self.active_simulations = []
        self.save_history()


SIMULATOR = LiveSimulationManager()


def get_poc_summary_and_signals():
    """Lê e agrega estatísticas de regras de POC do signal_logger."""
    poc_file = Path(os.path.join(BASE_DIR, "data", "sinais_hipoteticos.jsonl"))
    if not poc_file.exists():
        return {"ok": False, "error": "file_not_found"}

    vistos = {}
    try:
        with poc_file.open(encoding="utf-8", errors="ignore") as f:
            for line in f:
                try:
                    sig = json.loads(line.strip())
                    sid = sig.get("signal_id")
                    if sid:
                        vistos[sid] = sig
                except Exception:
                    pass
    except Exception as e:
        return {"ok": False, "error": str(e)}

    sinais = list(vistos.values())
    resolvidos = [s for s in sinais if s.get("result") not in (None, "PENDENTE", "EXPIRADO")]
    pendentes = [s for s in sinais if s.get("result") == "PENDENTE"]
    expirados = [s for s in sinais if s.get("result") == "EXPIRADO"]

    rule_descriptions = {
        "R2": "5x Velas CALL Consecutivas (M1)",
        "R3": "POC Subiu em M2 (Regime Normal)",
        "R6": "POC no Fundo 30s (Absorção)",
        "R7": "Pressão Neutra + POC Fundo M1",
        "R9": "Pico de Volume de Ticks M1 (Lag+2)",
        "R4": "3x CALL Seguidas M2 (Descartada)",
        "R5": "3x PUT Seguidas M2 (Descartada)",
        "R8": "Exaustão M1 (Descartada)",
    }

    by_rule = defaultdict(lambda: {
        "signals": 0, "wins": 0, "losses": 0, "ties": 0, "pnl": 0.0,
        "tf": "", "direction": "", "status": "ativa", "description": ""
    })

    total_pnl = 0.0
    total_wins = 0
    total_losses = 0
    total_ties = 0

    for s in resolvidos:
        r = s.get("rule", "OTHER")
        pnl = s.get("pnl")
        by_rule[r]["signals"] += 1
        by_rule[r]["tf"] = s.get("tf", "")
        by_rule[r]["direction"] = s.get("direction", "")
        by_rule[r]["description"] = rule_descriptions.get(r, "Regra Estatística")
        if r in ("R4", "R5", "R8"):
            by_rule[r]["status"] = "descartada"
        else:
            by_rule[r]["status"] = "ativa"

        if pnl is not None and pnl > 0:
            by_rule[r]["wins"] += 1
            by_rule[r]["pnl"] += pnl
            total_wins += 1
            total_pnl += pnl
        elif pnl == 0.0:
            by_rule[r]["ties"] += 1
            total_ties += 1
        elif pnl is not None and pnl < 0:
            by_rule[r]["losses"] += 1
            by_rule[r]["pnl"] += pnl
            total_losses += 1
            total_pnl += pnl

    for r, d in by_rule.items():
        dec = d["wins"] + d["losses"]
        d["win_rate"] = round(d["wins"] / dec * 100, 1) if dec > 0 else 0.0
        d["pnl"] = round(d["pnl"], 2)
        d["pnl_per_op"] = round(d["pnl"] / d["signals"], 3) if d["signals"] > 0 else 0.0

    total_dec = total_wins + total_losses
    overall_wr = round(total_wins / total_dec * 100, 1) if total_dec > 0 else 0.0

    ultimos = resolvidos[-200:]
    ultimos.reverse()

    return {
        "ok": True,
        "total_unique": len(sinais),
        "total_resolved": len(resolvidos),
        "total_pending": len(pendentes),
        "total_expired": len(expirados),
        "overall": {
            "wins": total_wins,
            "losses": total_losses,
            "ties": total_ties,
            "win_rate": overall_wr,
            "total_pnl": round(total_pnl, 2),
            "pnl_per_op": round(total_pnl / len(resolvidos), 3) if resolvidos else 0.0
        },
        "by_rule": dict(by_rule),
        "recent_signals": ultimos
    }



async def simulation_ticker_loop():
    """Loop de segundo a segundo que verifica as expirações das simulações."""
    while True:
        try:
            await asyncio.sleep(1)
            if LAST_MARKET_RATE:
                SIMULATOR.check_expirations(LAST_MARKET_RATE)
        except Exception:
            pass


LOGGER_PROCESS = None
LOGGER_DRAIN = []  # tasks que esvaziam stdout/stderr do logger
SUPERVISOR_PAUSED = False


async def _drain_logger_stream(stream, prefix):
    """Consome um pipe do logger linha a linha.

    create_subprocess_exec com PIPE e sem leitor enche o buffer (~64 KB) e o
    filho trava no write, sem erro visivel em lugar nenhum. Ler aqui tambem
    faz a saida do logger aparecer no log do servidor.
    """
    try:
        while True:
            linha = await stream.readline()
            if not linha:
                break
            texto = linha.decode("utf-8", errors="replace").rstrip()
            if texto:
                print(f"{prefix} {texto}")
    except asyncio.CancelledError:
        raise
    except Exception as e:
        print(f"{prefix} (leitura encerrada: {e})")


async def signal_logger_supervisor():
    """Mantém o signal_logger.py rodando continuamente em background (POC Engine)."""
    global LOGGER_PROCESS, LOGGER_DRAIN
    import sys
    script_path = os.path.join(BASE_DIR, "signal_logger.py")
    await asyncio.sleep(2)
    while True:
        try:
            if SUPERVISOR_PAUSED:
                await asyncio.sleep(2)
                continue
            info_file = Path(os.path.join(BASE_DIR, "data", "logger.info.json"))
            if LOGGER_PROCESS is None or LOGGER_PROCESS.returncode is not None:
                # Stale PID check: se o logger anterior morreu, limpa o info
                if info_file.exists():
                    try:
                        info = json.loads(info_file.read_text(encoding="utf-8"))
                        if _pid_alive(info.get("pid")):
                            # Logger ainda vivo -- nao duplicar
                            await asyncio.sleep(10)
                            continue
                        info_file.unlink()
                    except (OSError, ValueError):
                        try:
                            info_file.unlink()
                        except Exception:
                            pass
                print("[SUPERVISOR] Iniciando signal_logger.py em tempo real (POC Engine)...")
                # Fecha os leitores da instancia anterior antes de trocar de processo.
                for tarefa in LOGGER_DRAIN:
                    if not tarefa.done():
                        tarefa.cancel()
                LOGGER_PROCESS = await asyncio.create_subprocess_exec(
                    sys.executable, script_path,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    cwd=BASE_DIR,
                    creationflags=CREATE_NO_WINDOW,
                )
                LOGGER_DRAIN = [
                    asyncio.create_task(_drain_logger_stream(LOGGER_PROCESS.stdout, "[LOGGER]")),
                    asyncio.create_task(_drain_logger_stream(LOGGER_PROCESS.stderr, "[LOGGER ERRO]")),
                ]
            await asyncio.sleep(10)
        except Exception as e:
            print(f"[SUPERVISOR] Erro no supervisor de POC: {e}")
            await asyncio.sleep(15)


def _tick_log_path(pair):
    """Arquivo de ticks do par: legado para Z-CRY/IDX, um por par no resto."""
    if pair == LEGACY_TICK_PAIR:
        return TICK_LOG_PATH
    bruto = str(pair or "sem_par")
    slug = "".join(c if (c.isalnum() or c in "-_") else "_" for c in bruto).strip("_")
    return TICK_LOG_DIR / (slug + ".jsonl")


def _prune_recent_ticks(now_monotonic):
    """Descarta do cache de deduplicacao as chaves ja fora da janela."""
    if len(_recent_ticks) <= 64:
        return
    limite = now_monotonic - TICK_DEDUP_WINDOW
    for chave in [c for c, gravado_em in _recent_ticks.items() if gravado_em < limite]:
        del _recent_ticks[chave]


def log_market_message(message, expected_pair=None):
    """
    Salva ticks com a precisao EXATA que a Binomo envia: o rate e gravado como
    veio no JSON, sem conversao para float. Diagnostico de precisao decimal sob
    demanda: VAMOD_DEBUG_TICKS=1.

    Um par por vez, um arquivo por par: o par escolhido (expected_pair) ou o par
    de referencia (TICK_PAIR) vai para o seu proprio JSONL -- o par de referencia
    historico em data/cryptoidx_ticks.jsonl, os demais em data/ticks/<par>.jsonl.
    Ativo de outro par no payload e descartado, entao duas series nunca se
    misturam.

    Reenvio do mesmo payload (mesmo provider_time e rate) dentro de
    TICK_DEDUP_WINDOW e descartado, para a serie nao ganhar linha duplicada.
    Retorna quantas linhas foram realmente gravadas.
    """
    try:
        # json.loads preserva o literal do "rate" -- nenhuma conversao aqui.
        payload = json.loads(message)
        if not isinstance(payload, dict):
            return 0
        data_list = payload.get("data")
        if not isinstance(data_list, list) or not data_list or not isinstance(data_list[0], dict):
            return 0
        assets = data_list[0].get("assets", [])
        if not isinstance(assets, list) or not assets:
            return 0

        # Saneamento: descarta qualquer ativo que nao seja o par de referencia.
        wanted = expected_pair or TICK_PAIR
        assets = [a for a in assets if a.get("ric") == wanted]
        if not assets:
            return 0

        # Diagnostico de precisao: compara o literal "rate" do JSON com o valor
        # apos o parse. Custa uma regex por tick, por isso so roda com
        # VAMOD_DEBUG_TICKS=1.
        if DEBUG_TICKS:
            import re
            rate_match = re.search(r'"rate"\s*:\s*([0-9]+\.?[0-9]*)', message)
            if rate_match:
                rate_string     = rate_match.group(1)
                decimals_json   = len(rate_string.split('.')[1]) if '.' in rate_string else 0
                rate_parsed     = assets[0].get("rate")
                decimals_parsed = (len(str(rate_parsed).split('.')[1])
                                   if '.' in str(rate_parsed) else 0)
                print(f"[DEBUG TICKS] rate no JSON={rate_string} ({decimals_json} dec) | "
                      f"apos parse={rate_parsed!r} ({decimals_parsed} dec)")
                if decimals_json != decimals_parsed:
                    print("[DEBUG TICKS] ATENCAO: precisao alterada no parse")

        global LAST_MARKET_RATE
        agora_mono = time.monotonic()
        _prune_recent_ticks(agora_mono)
        escritos = 0
        # Ja filtrado: todos os assets sao do par escolhido neste momento.
        caminho = _tick_log_path(wanted)
        caminho.parent.mkdir(parents=True, exist_ok=True)
        with caminho.open("a", encoding="utf-8") as log_file:
            for asset in assets:
                chave = (wanted, asset.get("provider_time"), asset.get("rate"))
                gravado_em = _recent_ticks.get(chave)
                if gravado_em is not None and agora_mono - gravado_em <= TICK_DEDUP_WINDOW:
                    continue
                _recent_ticks[chave] = agora_mono
                rate_val = asset.get("rate")
                # Simulador e sinais usam o par de referencia: rate de outro par
                # nao pode entrar neles.
                if rate_val is not None:
                    try:
                        r_f = float(rate_val)
                        if wanted:
                            LAST_MARKET_RATES[wanted] = r_f
                        LAST_MARKET_RATE = r_f
                        SIMULATOR.check_expirations(LAST_MARKET_RATE)
                    except (ValueError, TypeError):
                        pass
                record = {
                    "received_at": datetime.now(timezone.utc).isoformat(),
                    "pair": asset.get("ric"),
                    "created_at": asset.get("created_at"),
                    "provider_time": asset.get("provider_time"),
                    "rate": asset.get("rate"),  # Mantém como veio do JSON
                    "bid": asset.get("bid"),
                    "ask": asset.get("ask"),
                    "precision": asset.get("precision"),
                    "repeat": asset.get("repeat"),
                }
                # Serializa com separadores compactos, sem espaços
                log_file.write(json.dumps(record, ensure_ascii=True, allow_nan=False, separators=(',', ':')) + "\n")
                escritos += 1
        return escritos
    except (TypeError, ValueError, OSError, IndexError, KeyError):
        return 0


# ========================================================================
# HEADERS DE SESSAO BINOMO (proxy e modo headless usam os mesmos)
# ========================================================================
def _binomo_headers(token, device_id):
    return {
        "Host": "as.binomo.com",
        "Origin": "https://binomo.com",
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        "Cookie": f"authtoken={token}; device_id={device_id}; device_type=web",
        "Authorization-Token": token,
        "Authorization-Version": "2",
        "Device-Id": device_id,
        "Device-Type": "web",
    }


# ========================================================================
# LOCK DE COLETA -- headless e pagina nunca gravam ao mesmo tempo
# ========================================================================
# Duas conexoes simultaneas gravariam os mesmos ticks duas vezes no JSONL e
# duplicariam sinais. A trava e feita pelo proprio SO no byte 0 do arquivo:
# se o processo morrer (ou for morto), o SO libera -- nao fica lock orfao.
COLLECTOR_LOCK = Path(os.path.join(BASE_DIR, "data", "collector.lock"))
COLLECTOR_INFO = Path(os.path.join(BASE_DIR, "data", "collector.info.json"))


class CollectorLock:
    def __init__(self, mode):
        self.mode = mode
        self._fh  = None

    def acquire(self):
        """Tenta pegar a coleta. False = ja tem outro coletor ativo."""
        # Stale PID check: se o titular morreu, limpa o lock stale
        if COLLECTOR_INFO.exists():
            try:
                info = json.loads(COLLECTOR_INFO.read_text(encoding="utf-8"))
                if not _pid_alive(info.get("pid")):
                    try:
                        COLLECTOR_LOCK.unlink(missing_ok=True)
                        COLLECTOR_INFO.unlink(missing_ok=True)
                    except OSError:
                        pass
            except (OSError, ValueError):
                pass
        COLLECTOR_LOCK.parent.mkdir(parents=True, exist_ok=True)
        fh = COLLECTOR_LOCK.open("a+b")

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
            COLLECTOR_INFO.write_text(json.dumps({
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
                COLLECTOR_INFO.unlink()
            except OSError:
                pass


SERVER_LOCK = Path(os.path.join(BASE_DIR, "data", "server.lock"))
SERVER_INFO = Path(os.path.join(BASE_DIR, "data", "server.info.json"))


class ServerLock:
    """Uma instancia do servidor por vez.

    Evita que dois servidores subam nas mesmas portas (8888/8889)
    e causem conflito ou coleta duplicada.
    """

    def __init__(self):
        self._fh = None

    def acquire(self):
        """Tenta pegar o servidor. False = ja tem outro servidor ativo."""
        SERVER_LOCK.parent.mkdir(parents=True, exist_ok=True)

        # Stale PID check
        if SERVER_INFO.exists():
            try:
                info = json.loads(SERVER_INFO.read_text(encoding="utf-8"))
                if not _pid_alive(info.get("pid")):
                    try:
                        SERVER_LOCK.unlink(missing_ok=True)
                        SERVER_INFO.unlink(missing_ok=True)
                    except OSError:
                        pass
                else:
                    print(f"[SERVER] Ja existe um servidor rodando (PID {info['pid']}). "
                          f"Encerrando para evitar duplicata.")
                    return False
            except (OSError, ValueError):
                pass

        fh = SERVER_LOCK.open("a+b")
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
            SERVER_INFO.write_text(json.dumps({
                "pid": os.getpid(),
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
                SERVER_INFO.unlink(missing_ok=True)
            except OSError:
                pass


def collector_holder():
    """Quem esta com a coleta agora (informativo -- a verdade e a trava do SO)."""
    try:
        return json.loads(COLLECTOR_INFO.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


# ========================================================================
# PROXY WEBSOCKET & STEALTH SNIPER BRIDGE
# ========================================================================
STEALTH_CLIENTS = set()

async def handle_stealth_client(client_ws):
    """
    Mantem conexao WebSocket direta com a aba da Binomo.
    Imune a Mixed Content (W3C Trustworthy Origin para 127.0.0.1).
    Recebe broadcasts instantaneos de operacoes com latencia zero!
    """
    STEALTH_CLIENTS.add(client_ws)
    print(f"[STEALTH WS] Aba da Binomo conectada via WebSocket! Total de ouvintes: {len(STEALTH_CLIENTS)}")
    try:
        # Envia confirmacao imediata de boas-vindas
        await client_ws.send(json.dumps({"type": "SNIPER_READY", "status": "connected"}))
        async for msg in client_ws:
            try:
                data = json.loads(msg)
                if data.get("type") == "ACK":
                    sig_id = data.get("signal_id")
                    global LAST_SIGNAL
                    if LAST_SIGNAL and LAST_SIGNAL.get("id") == sig_id:
                        LAST_SIGNAL["consumed"] = True
                        LAST_SIGNAL["status"] = "executed"
                        print(f"[STEALTH WS] Operacao confirmada pela aba: {sig_id}")
            except Exception:
                pass
    except Exception as e:
        print(f"[STEALTH WS] Aba desconectada: {e}")
    finally:
        STEALTH_CLIENTS.discard(client_ws)
        print(f"[STEALTH WS] Ouvinte removido. Restantes: {len(STEALTH_CLIENTS)}")


async def broadcast_stealth_signal(signal_payload):
    """Dispara o sinal imediatamente para todas as abas da Binomo conectadas."""
    if not STEALTH_CLIENTS:
        return
    msg = json.dumps({"type": "SIGNAL", "signal": signal_payload})
    dead = set()
    for ws in list(STEALTH_CLIENTS):
        try:
            await ws.send(msg)
        except Exception:
            dead.add(ws)
    STEALTH_CLIENTS.difference_update(dead)


async def proxy_to_binomo(client_ws):
    token = AUTH_TOKEN
    device_id = DEVICE_ID

    # --- Autenticação ou Identificação do Cliente ---
    try:
        session_msg = await asyncio.wait_for(client_ws.recv(), timeout=5)
        session_data = json.loads(session_msg)
        
        # Se for a aba da Binomo se conectando como Stealth Sniper:
        if session_data.get("type") == "stealth_sniper":
            if not hmac.compare_digest(str(session_data.get("secret", "")), str(WS_SECRET)):
                print("[WS] Stealth Sniper com segredo inválido; encerrando")
                await client_ws.send(json.dumps({"type": "auth_error", "message": "invalid_session_secret"}))
                return
            await handle_stealth_client(client_ws)
            return

        if session_data.get("type") == "session":
            if not hmac.compare_digest(str(session_data.get("secret", "")), str(WS_SECRET)):
                print("[WS] Segredo de sessão inválido; encerrando conexão")
                await client_ws.send(json.dumps({"type": "auth_error", "message": "invalid_session_secret"}))
                return
            print("[WS] Sessão autenticada")
        else:
            # Frame não é "session" nem "stealth_sniper" — rejeitar
            print("[WS] Primeiro frame inesperado; encerrando conexão")
            await client_ws.send(json.dumps({"type": "auth_error", "message": "expected_session_frame"}))
            return
    except Exception:
        print("[WS] Timeout ou erro na autenticação de sessão; encerrando")
        return

    try:
        auth_msg = await asyncio.wait_for(client_ws.recv(), timeout=5)
        auth_data = json.loads(auth_msg)
        if auth_data.get("type") == "auth":
            token = auth_data.get("token") or AUTH_TOKEN
            device_id = auth_data.get("deviceId") or DEVICE_ID
            print("[WS] Credenciais recebidas; validando na Binomo...")
    except Exception:
        print("[WS] Sem auth recebido; usando credenciais do ambiente")

    lock = CollectorLock("pagina")
    if not lock.acquire():
        dono = collector_holder()
        print(f"[WS] Coleta recusada: outro coletor ja esta ativo ({dono})")
        try:
            await client_ws.send(json.dumps({
                "type": "auth_error",
                "message": "collector_busy: ja existe uma coleta ativa "
                           "(modo headless ou outra pagina conectada)",
            }))
        except Exception:
            pass
        return

    headers = _binomo_headers(token, device_id)

    try:
        print("[WS] Conectando ao Binomo...")
        async with websockets.connect(BINOMO_WS, additional_headers=headers) as binomo_ws:
            print("[WS] Binomo conectado!")
            await client_ws.send(json.dumps({"type": "auth_ok"}))
            # Par que a pagina assinou neste socket: os ticks vao para o arquivo
            # desse par, e de mais nenhum. Antes do subscribe nao ha stream; com
            # None o log usa o par de referencia (TICK_PAIR).
            par_assinado = {"par": None}

            async def fwd(src, dst, label):
                try:
                    async for msg in src:
                        print(f"[WS] {label}: {str(msg)[:80]}")
                        if label == "<-":
                            log_market_message(msg, expected_pair=par_assinado["par"])
                        elif isinstance(msg, str) and msg.startswith("subscribe:"):
                            par_assinado["par"] = msg.split(":", 1)[1].strip() or None
                        await dst.send(msg)
                except Exception:
                    pass
            done, pending = await asyncio.wait(
                [
                    asyncio.create_task(fwd(client_ws, binomo_ws, "->")),
                    asyncio.create_task(fwd(binomo_ws, client_ws, "<-")),
                ],
                return_when=asyncio.FIRST_COMPLETED,
            )
            for t in pending:
                t.cancel()
    except Exception as e:
        print(f"[WS] Erro: {e}")
        try:
            await client_ws.send(json.dumps({"type": "auth_error", "message": str(e)}))
        except Exception:
            pass
    finally:
        lock.release()


# ========================================================================
# MODO HEADLESS -- coleta direta, sem navegador
# ========================================================================
HEADLESS_RECV_TIMEOUT = 60      # sem mensagem por 60s -> renova a assinatura
HEADLESS_BACKOFF_MAX  = 60      # teto do backoff entre reconexoes
HEADLESS_HEARTBEAT    = 60      # imprime um resumo a cada N ticks


async def headless_collect(pair, token=None, device_id=None):
    """
    Conecta direto na Binomo com as credenciais do .env (ou das flags), assina
    o par e grava os ticks no mesmo log usado pelo signal_logger.py -- sem
    navegador.

    Repete o protocolo do proxy: headers de sessao + frame "subscribe:<par>".
    Reconecta sozinho com backoff, para a coleta seguir sozinha por dias.
    """
    token     = token or AUTH_TOKEN
    device_id = device_id or DEVICE_ID
    if not token or not device_id:
        print("[HEADLESS] Credenciais ausentes: defina BINOMO_AUTH_TOKEN e "
              "BINOMO_DEVICE_ID no .env")
        return

    print("=" * 60)
    print("  VAMOD COLLECTOR - modo headless (sem navegador)")
    print("=" * 60)
    print(f"  Par      : {pair}")
    print(f"  Destino  : {BINOMO_WS}")
    print(f"  Tick log : {TICK_LOG_PATH}")
    print("=" * 60)

    lock = CollectorLock("headless")
    if not lock.acquire():
        print(f"[HEADLESS] Coleta recusada: outro coletor ja esta ativo "
              f"({collector_holder()})")
        print("[HEADLESS] Feche a pagina conectada no navegador ou pare o outro processo.")
        return

    backoff = 2
    total   = 0
    inicio  = time.monotonic()

    while True:
        try:
            async with websockets.connect(
                BINOMO_WS, additional_headers=_binomo_headers(token, device_id)
            ) as ws:
                print(f"[HEADLESS] Conectado; assinando {pair}")
                await ws.send(f"subscribe:{pair}")
                backoff = 2

                while True:
                    try:
                        msg = await asyncio.wait_for(
                            ws.recv(), timeout=HEADLESS_RECV_TIMEOUT
                        )
                    except asyncio.TimeoutError:
                        print(f"[HEADLESS] {HEADLESS_RECV_TIMEOUT}s sem mensagem; "
                              "renovando assinatura")
                        await ws.send(f"subscribe:{pair}")
                        continue

                    novos = log_market_message(msg, expected_pair=pair)
                    if not novos:
                        continue

                    total += novos
                    if total % HEADLESS_HEARTBEAT < novos:
                        decorrido = time.monotonic() - inicio
                        ritmo = total / decorrido * 60 if decorrido > 0 else 0
                        agora = datetime.now().strftime("%H:%M:%S")
                        print(f"[HEADLESS] {total} ticks gravados "
                              f"({ritmo:.0f}/min, {agora})")

        except asyncio.CancelledError:
            raise
        except websockets.exceptions.InvalidStatus as exc:
            status = getattr(exc.response, "status_code", None)
            if status in (401, 403):
                print(f"[HEADLESS] HTTP {status}: token expirado ou invalido.")
                print("[HEADLESS] Atualize BINOMO_AUTH_TOKEN e BINOMO_DEVICE_ID no .env")
                print("[HEADLESS] (valores atuais dos cookies da Binomo) ou rode com")
                print("[HEADLESS] --token <authtoken> --device-id <device_id>.")
                print("[HEADLESS] Coleta encerrada -- nao adianta reconectar com o mesmo token.")
                lock.release()
                return
            print(f"[HEADLESS] Conexao recusada (HTTP {status}) -- reconectando em {backoff}s")
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, HEADLESS_BACKOFF_MAX)
        except Exception as exc:
            print(f"[HEADLESS] Conexao caiu: {exc} -- reconectando em {backoff}s")
            await asyncio.sleep(backoff)
            backoff = min(backoff * 2, HEADLESS_BACKOFF_MAX)


# ========================================================================
# WEBSOCKET HANDLER - rejeita HTTP, aceita so WS
# ========================================================================
def process_request(connection, request):
    """Rejeita requests HTTP normais, so aceita WebSocket upgrade"""
    # Se NAO for upgrade para WebSocket, retorna pagina de erro
    if request.headers.get("Upgrade", "").lower() != "websocket":
        # Retorna pagina HTML simples
        body = b"<html><body><h1>Use ws://localhost:8889/ws</h1></body></html>"
        return connection.respond(426, "Upgrade Required", body)
    # Se for WebSocket, retorna None (aceita)
    return None


# ========================================================================
# HTTP SERVER (simples, sem threads)
# ========================================================================
def get_content_type(path):
    ext = os.path.splitext(path)[1].lower()
    return {
        ".html": "text/html; charset=utf-8",
        ".js": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".json": "application/json",
        ".mp4": "video/mp4",
    }.get(ext, "application/octet-stream")


HTTP_HEADER_LIMIT = 64 * 1024          # cabecalho maximo aceito
HTTP_BODY_LIMIT   = 8 * 1024 * 1024    # corpo maximo aceito (8 MB)
HTTP_TIMEOUT      = 10                 # segundos por leitura


def _extract_header(header_text, name):
    target = name.lower() + ":"
    for line in header_text.split("\r\n")[1:]:
        if line.lower().startswith(target):
            return line.split(":", 1)[1].strip()
    return ""


def _resolve_cors_origin(header_text):
    origin = _extract_header(header_text, "Origin")
    if not origin:
        return ""
    if origin in (f"http://localhost:{PORT}", f"http://127.0.0.1:{PORT}", "https://binomo.com"):
        return origin
    if origin.startswith("https://") and origin.endswith(".binomo.com"):
        return origin
    return ""


def _is_authorized_request(header_text):
    if not APP_PIN:
        return True
    submitted = _extract_header(header_text, "X-Vamod-Secret")
    return bool(submitted) and hmac.compare_digest(submitted, str(WS_SECRET))


async def send_json(writer, status, payload, cors_origin=""):
    body = json.dumps(payload).encode()
    cors_header = f"Access-Control-Allow-Origin: {cors_origin}\r\nVary: Origin\r\n" if cors_origin else ""
    header = (
        f"HTTP/1.1 {status}\r\n"
        f"Content-Type: application/json; charset=utf-8\r\n"
        f"Content-Length: {len(body)}\r\n"
        f"{cors_header}"
        f"Connection: close\r\n\r\n"
    )
    writer.write(header.encode() + body)
    await writer.drain()
    writer.close()


async def read_http_request(reader):
    """
    Le o request inteiro: cabecalho ate CRLFCRLF e depois exatamente
    Content-Length bytes de corpo.

    Um read() unico truncava corpos maiores que o buffer; o JSON truncado
    falhava e, em /api/login, o erro aparecia como "PIN incorreto" em vez de
    erro de protocolo.
    """
    buffer = b""
    while b"\r\n\r\n" not in buffer:
        chunk = await asyncio.wait_for(reader.read(4096), timeout=HTTP_TIMEOUT)
        if not chunk:
            break
        buffer += chunk
        if len(buffer) > HTTP_HEADER_LIMIT:
            raise ValueError("cabecalho HTTP grande demais")

    if b"\r\n\r\n" not in buffer:
        raise ValueError("request HTTP incompleto")

    head, body = buffer.split(b"\r\n\r\n", 1)
    header_text = head.decode(errors="ignore")

    content_length = 0
    for line in header_text.split("\r\n")[1:]:
        if line.lower().startswith("content-length:"):
            try:
                content_length = int(line.split(":", 1)[1].strip())
            except ValueError:
                raise ValueError("Content-Length invalido")
            break

    if content_length < 0 or content_length > HTTP_BODY_LIMIT:
        raise ValueError(f"corpo HTTP grande demais ({content_length} bytes)")

    while len(body) < content_length:
        chunk = await asyncio.wait_for(
            reader.read(content_length - len(body)), timeout=HTTP_TIMEOUT
        )
        if not chunk:
            raise ValueError("corpo HTTP truncado")
        body += chunk

    return header_text, body


async def process_http(reader, writer):
    try:
        try:
            header_text, body = await read_http_request(reader)
        except (ValueError, asyncio.TimeoutError) as exc:
            print(f"[HTTP] Request invalido: {exc}")
            await send_json(writer, "400 Bad Request", {"ok": False, "error": str(exc)})
            return

        request_line = header_text.split("\r\n")[0]
        parts = request_line.split(" ", 2)
        if len(parts) < 2:
            writer.close()
            return
        method, path, _ = parts
        print(f"[HTTP] {method} {path}")
        file_path_url = urlsplit(path).path
        cors_origin = _resolve_cors_origin(header_text)

        # ── CORS Preflight (OPTIONS) ──────────────────────────────────────
        if method == "OPTIONS":
            cors_hdr = f"Access-Control-Allow-Origin: {cors_origin}\r\nVary: Origin\r\n" if cors_origin else ""
            header = (
                "HTTP/1.1 204 No Content\r\n"
                f"{cors_hdr}"
                "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
                "Access-Control-Allow-Headers: Content-Type, Authorization, X-Vamod-Secret\r\n"
                "Connection: close\r\n\r\n"
            )
            writer.write(header.encode())
            await writer.drain()
            writer.close()
            return

        # ── API: POST /api/login ──────────────────────────────────────────
        if method == "POST" and file_path_url == "/api/login":
            try:
                payload = json.loads(body.decode("utf-8", errors="replace") or "{}")
            except ValueError:
                await send_json(writer, "400 Bad Request",
                                {"ok": False, "message": "corpo JSON invalido"})
                return
            pin_submitted = payload.get("pin", "")

            if APP_PIN and not hmac.compare_digest(str(pin_submitted), str(APP_PIN)):
                resp_body = json.dumps({"ok": False, "message": "PIN incorreto"}).encode()
                header = (
                    f"HTTP/1.1 401 Unauthorized\r\n"
                    f"Content-Type: application/json\r\n"
                    f"Content-Length: {len(resp_body)}\r\n"
                    f"Connection: close\r\n\r\n"
                )
                writer.write(header.encode() + resp_body)
            else:
                # PIN correto (ou PIN não configurado) → devolve o WS_SECRET
                resp_body = json.dumps({"ok": True, "secret": WS_SECRET}).encode()
                header = (
                    f"HTTP/1.1 200 OK\r\n"
                    f"Content-Type: application/json\r\n"
                    f"Content-Length: {len(resp_body)}\r\n"
                    f"Connection: close\r\n\r\n"
                )
                writer.write(header.encode() + resp_body)
            await writer.drain()
            writer.close()
            return
        # ── API: POST /api/save-tick ──────────────────────────────────────
        if method == "POST" and file_path_url == "/api/save-tick":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            try:
                payload = json.loads(body.decode("utf-8", errors="replace"))
                if payload.get("close") is not None:
                    global LAST_MARKET_RATE
                    try:
                        LAST_MARKET_RATE = float(payload.get("close"))
                        SIMULATOR.check_expirations(LAST_MARKET_RATE)
                    except (ValueError, TypeError):
                        pass
                BACKTEST_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
                with BACKTEST_LOG_PATH.open("a", encoding="utf-8") as f:
                    f.write(json.dumps(payload, ensure_ascii=True) + "\n")
                resp_body = json.dumps({"ok": True}).encode()
                status = "200 OK"
            except Exception as e:
                resp_body = json.dumps({"ok": False, "error": str(e)}).encode()
                status = "400 Bad Request"
            cors_hdr = f"Access-Control-Allow-Origin: {cors_origin}\r\nVary: Origin\r\n" if cors_origin else ""
            header = (
                f"HTTP/1.1 {status}\r\n"
                f"Content-Type: application/json\r\n"
                f"Content-Length: {len(resp_body)}\r\n"
                f"{cors_hdr}"
                f"Connection: close\r\n\r\n"
            )
            writer.write(header.encode() + resp_body)
            await writer.drain()
            writer.close()
            return
        # ── API: POST /api/signal (Disparo de Sinal do Sniper HUD & Simulador) ──
        if method == "POST" and file_path_url == "/api/signal":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            try:
                payload = json.loads(body.decode("utf-8", errors="replace") or "{}")
                direction = str(payload.get("direction", "")).upper()
                score = int(payload.get("score", 0))
                mode = str(payload.get("mode", "DEMO")).upper()
                candle_time = payload.get("candleTime", 0)
                entry_price = payload.get("entryPrice")
                reasons = payload.get("reasons") or []
                auto_execute = bool(payload.get("auto_execute", False))
                has_confluence = bool(payload.get("has_confluence", False))

                # Server-side enforcement do filtro de confluencia
                if CONFLUENCE_REQUIRED and not has_confluence:
                    await send_json(writer, "400 Bad Request", {"ok": False, "message": "sem_confluencia"}, cors_origin=cors_origin)
                    return

                if direction not in ("CALL", "PUT"):
                    await send_json(writer, "400 Bad Request", {"ok": False, "message": "direcao invalida"}, cors_origin=cors_origin)
                    return

                global LAST_SIGNAL
                now_ts = time.time()
                # Cooldown de 40s para evitar disparo duplo na mesma vela
                if LAST_SIGNAL and (now_ts - LAST_SIGNAL.get("timestamp", 0) < 40) and LAST_SIGNAL.get("candle_time") == candle_time:
                    await send_json(writer, "200 OK", {"ok": False, "message": "cooldown_ativo_mesma_vela"}, cors_origin=cors_origin)
                    return

                sig_id = f"sig_{int(now_ts)}_{uuid.uuid4().hex[:6]}"
                
                # 1. Registra no Motor de Simulação em Tempo Real (Forward Testing)
                is_hybrid = bool(payload.get("is_hybrid", False))
                poc_confluences = payload.get("poc_confluences") or []
                is_ultra_strict = bool(payload.get("is_ultra_strict", False))
                is_iceberg_absorbed = bool(payload.get("is_iceberg_absorbed", False))
                timing_sec = payload.get("timing_sec")
                pair = str(payload.get("pair", "") or "").strip()

                SIMULATOR.add_simulation(
                    sig_id=sig_id,
                    direction=direction,
                    score=score,
                    mode=mode,
                    candle_time=candle_time,
                    entry_price=entry_price,
                    reasons=reasons,
                    is_hybrid=is_hybrid,
                    poc_confluences=poc_confluences,
                    is_ultra_strict=is_ultra_strict,
                    timing_sec=timing_sec,
                    is_iceberg_absorbed=is_iceberg_absorbed,
                    pair=pair,
                    has_confluence=has_confluence
                )

                # 2. Se a auto-execução física estiver ligada, despacha para a ponte stealth
                # Pilar 2: gate de risco (kill switch / capital)
                risk_ok, risk_reason = SIMULATOR.can_execute()
                if auto_execute and not risk_ok:
                    print(f"[RISK] Execucao bloqueada: {risk_reason}")
                    await send_json(writer, "200 OK", {"ok": True, "signal_id": sig_id, "simulated": True, "executed": False, "risk_blocked": risk_reason}, cors_origin=cors_origin)
                    return
                if auto_execute:
                    LAST_SIGNAL = {
                        "id": sig_id,
                        "direction": direction,
                        "score": score,
                        "mode": mode,
                        "candle_time": candle_time,
                        "timestamp": now_ts,
                        "consumed": False,
                        "status": "pending",
                        "has_confluence": has_confluence
                    }
                    print(f"[STEALTH BRIDGE] Ordem enviada para execucao automatica: {direction} (Score: {score}%, Modo: {mode}, ID: {sig_id})")
                    asyncio.create_task(broadcast_stealth_signal(LAST_SIGNAL))
                else:
                    print(f"[SIMULATOR] Sinal #{sig_id} registrado em observacao passiva (auto_execute=OFF)")
                
                await send_json(writer, "200 OK", {"ok": True, "signal_id": sig_id, "simulated": True, "executed": auto_execute}, cors_origin=cors_origin)
            except Exception as e:
                await send_json(writer, "400 Bad Request", {"ok": False, "error": str(e)}, cors_origin=cors_origin)
            return

        # ── API: GET /api/simulations (Monitoramento de Simulações Live) ──
        if method == "GET" and file_path_url == "/api/simulations":
            await send_json(writer, "200 OK", SIMULATOR.get_state(), cors_origin=cors_origin)
            return

        # ── API: GET /api/risk/status (Pilar 2 — Gestao de Risco) ──
        if method == "GET" and file_path_url == "/api/risk/status":
            await send_json(writer, "200 OK", SIMULATOR.get_risk_summary(), cors_origin=cors_origin)
            return

        # ── API: GET /api/paper/status (Pilar 4 — Paper Trading 30 dias) ──
        if method == "GET" and file_path_url == "/api/paper/status":
            await send_json(writer, "200 OK", {
                "summary": SIMULATOR.get_paper_summary(),
                "days": SIMULATOR.paper_days[-30:],
                "risk": SIMULATOR.get_risk_summary(),
            }, cors_origin=cors_origin)
            return

        # ── API: POST /api/paper/reset (Reseta paper trading) ──
        if method == "POST" and file_path_url == "/api/paper/reset":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            SIMULATOR.paper_days = []
            SIMULATOR.capital = SIM_CAPITAL
            SIMULATOR.peak_capital = SIM_CAPITAL
            SIMULATOR.daily_pnl = 0.0
            SIMULATOR.daily_trades = 0
            SIMULATOR.daily_wins = 0
            SIMULATOR.daily_losses = 0
            SIMULATOR.kill_switch_active = False
            SIMULATOR.kill_switch_reason = ""
            SIMULATOR._save_paper_log()
            await send_json(writer, "200 OK", {"ok": True, "message": "paper trading resetado"}, cors_origin=cors_origin)
            return

        # ── API: POST /api/risk/reset (Reativa kill switch manualmente) ──
        if method == "POST" and file_path_url == "/api/risk/reset":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            SIMULATOR.kill_switch_active = False
            SIMULATOR.kill_switch_reason = ""
            await send_json(writer, "200 OK", {"ok": True, "message": "kill switch resetado"}, cors_origin=cors_origin)
            return

        # ── API: POST /api/simulations/clear (Reseta Histórico de Simulações) ─
        if method == "POST" and file_path_url == "/api/simulations/clear":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            SIMULATOR.clear()
            await send_json(writer, "200 OK", {"ok": True, "message": "historico resetado"}, cors_origin=cors_origin)
            return

        # ── API: GET /api/execution/authorize (Fase 1 — Segurança) ──
        if method == "GET" and file_path_url == "/api/execution/authorize":
            params = parse_qs(urlsplit(path).query)
            signal_id = params.get("signal_id", [""])[0]
            allowed, reason = SIMULATOR.can_execute()
            await send_json(writer, "200 OK", {
                "ok": True,
                "signal_id": signal_id,
                "allowed": allowed,
                "reason": reason,
                "risk": SIMULATOR.get_risk_summary(),
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }, cors_origin=cors_origin)
            return

        # ── API: GET /api/signal/latest (Polling do UserScript da Binomo) ──
        if method == "GET" and file_path_url == "/api/signal/latest":
            now_ts = time.time()
            sig = None
            if LAST_SIGNAL and not LAST_SIGNAL.get("consumed"):
                # Sinal válido por 12 segundos após ser gerado
                if now_ts - LAST_SIGNAL.get("timestamp", 0) <= 12:
                    sig = LAST_SIGNAL
            await send_json(writer, "200 OK", {"ok": True, "signal": sig}, cors_origin=cors_origin)
            return

        # ── API: POST /api/signal/ack (Confirmação de Execução Stealth) ───
        if method == "POST" and file_path_url == "/api/signal/ack":
            try:
                payload = json.loads(body.decode("utf-8", errors="replace") or "{}")
                sig_id = payload.get("signal_id")
                if LAST_SIGNAL and LAST_SIGNAL.get("id") == sig_id:
                    LAST_SIGNAL["consumed"] = True
                    LAST_SIGNAL["status"] = "executed"
                    LAST_SIGNAL["executed_at"] = time.time()
                    LAST_SIGNAL["delay_ms"] = payload.get("delay_ms", 0)
                    print(f"[STEALTH BRIDGE] Ordem executada com sucesso na Binomo! (ID: {sig_id}, delay: {payload.get('delay_ms')}ms)")
                await send_json(writer, "200 OK", {"ok": True}, cors_origin=cors_origin)
            except Exception as e:
                await send_json(writer, "400 Bad Request", {"ok": False, "error": str(e)}, cors_origin=cors_origin)
            return
        # ─────────────────────────────────────────────────────────────────

        # ── API: GET /api/backtest (lê resultado do backtest) ─────────────
        if method == "GET" and file_path_url == "/api/backtest":
            bt_path = os.path.join(BASE_DIR, "data", "backtest_results.json")
            try:
                with open(bt_path, "r", encoding="utf-8") as f:
                    bt_data = f.read()
                bt_bytes = bt_data.encode("utf-8")
                cors_hdr = f"Access-Control-Allow-Origin: {cors_origin}\r\nVary: Origin\r\n" if cors_origin else ""
                header = (
                    "HTTP/1.1 200 OK\r\n"
                    "Content-Type: application/json; charset=utf-8\r\n"
                    f"Content-Length: {len(bt_bytes)}\r\n"
                    f"{cors_hdr}"
                    "Cache-Control: no-cache\r\n"
                    "Connection: close\r\n\r\n"
                )
                writer.write(header.encode() + bt_bytes)
                await writer.drain()
            except FileNotFoundError:
                await send_json(writer, "404 Not Found", {"error": "not_generated_yet"}, cors_origin=cors_origin)
            except Exception as e:
                await send_json(writer, "500 Internal Server Error", {"error": str(e)}, cors_origin=cors_origin)
            return

        # ── API: POST /api/backtest/clear (Zera backtest_results.json) ────
        if method == "POST" and file_path_url == "/api/backtest/clear":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            bt_path = os.path.join(BASE_DIR, "data", "backtest_results.json")
            empty_bt = {
                "overall": {"wins": 0, "losses": 0, "win_rate": 0.0},
                "by_setup": {k: {"wins": 0, "losses": 0, "win_rate": 0.0} for k in ("A", "B", "C", "D", "triple")},
                "by_hour": {},
                "by_day_of_week": {},
                "signals_log": []
            }
            try:
                with open(bt_path, "w", encoding="utf-8") as f:
                    json.dump(empty_bt, f, ensure_ascii=False, indent=2)
                await send_json(writer, "200 OK", {"ok": True, "message": "backtest zerado"}, cors_origin=cors_origin)
            except Exception as e:
                await send_json(writer, "500 Internal Server Error", {"ok": False, "error": str(e)}, cors_origin=cors_origin)
            return

        # ── API: POST /api/backtest/run (roda o motor de backtest) ────────
        if method == "POST" and file_path_url == "/api/backtest/run":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            import sys
            engine_path = os.path.join(BASE_DIR, "backtest_engine.py")
            mode = "strict" if "mode=strict" in urlsplit(path).query else "proxy"
            extra_args = ["--strict"] if mode == "strict" else []
            try:
                proc = await asyncio.create_subprocess_exec(
                    sys.executable, engine_path, *extra_args,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    cwd=BASE_DIR,
                    creationflags=CREATE_NO_WINDOW,
                )
                stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=120)
                ok_run = proc.returncode == 0
                out_txt = (
                    stdout.decode("utf-8", errors="replace") +
                    stderr.decode("utf-8", errors="replace")
                )
                await send_json(writer, "200 OK", {"ok": ok_run, "output": out_txt[-2000:]}, cors_origin=cors_origin)
            except asyncio.TimeoutError:
                await send_json(writer, "200 OK", {"ok": False, "output": "timeout(120s)"}, cors_origin=cors_origin)
            except Exception as e:
                await send_json(writer, "200 OK", {"ok": False, "output": str(e)}, cors_origin=cors_origin)
            return

        # ── API: GET /api/poc-signals (Estatísticas do Signal Logger / POC) ─
        if method == "GET" and file_path_url == "/api/poc-signals":
            data = get_poc_summary_and_signals()
            await send_json(writer, "200 OK", data, cors_origin=cors_origin)
            return

        # ── API: POST /api/poc-signals/clear (Zera histórico de POC) ──
        if method == "POST" and file_path_url == "/api/poc-signals/clear":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            poc_file = Path(os.path.join(BASE_DIR, "data", "sinais_hipoteticos.jsonl"))
            try:
                poc_file.write_text("", encoding="utf-8")
                await send_json(writer, "200 OK", {"ok": True, "message": "historico POC resetado"}, cors_origin=cors_origin)
            except Exception as e:
                await send_json(writer, "500 Internal Server Error", {"ok": False, "error": str(e)}, cors_origin=cors_origin)
            return

        # ── API: POST /api/poc-signals/run (Reprocessa histórico de POC) ──
        if method == "POST" and file_path_url == "/api/poc-signals/run":
            if not _is_authorized_request(header_text):
                await send_json(writer, "401 Unauthorized", {"ok": False, "error": "unauthorized"}, cors_origin=cors_origin)
                return
            import sys
            global LOGGER_PROCESS, SUPERVISOR_PAUSED
            logger_script = os.path.join(BASE_DIR, "signal_logger.py")
            SUPERVISOR_PAUSED = True
            try:
                if LOGGER_PROCESS is not None and LOGGER_PROCESS.returncode is None:
                    LOGGER_PROCESS.terminate()
                    try:
                        await asyncio.wait_for(LOGGER_PROCESS.wait(), timeout=5)
                    except asyncio.TimeoutError:
                        LOGGER_PROCESS.kill()
                        await LOGGER_PROCESS.wait()
                proc = await asyncio.create_subprocess_exec(
                    sys.executable, logger_script, "--history",
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    cwd=BASE_DIR,
                    creationflags=CREATE_NO_WINDOW,
                )
                stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=180)
                ok_run = proc.returncode == 0
                out_txt = (
                    stdout.decode("utf-8", errors="replace") +
                    stderr.decode("utf-8", errors="replace")
                )
                await send_json(writer, "200 OK", {"ok": ok_run, "output": out_txt[-2000:]}, cors_origin=cors_origin)
            except asyncio.TimeoutError:
                await send_json(writer, "200 OK", {"ok": False, "output": "timeout(180s)"}, cors_origin=cors_origin)
            except Exception as e:
                await send_json(writer, "200 OK", {"ok": False, "output": str(e)}, cors_origin=cors_origin)
            finally:
                SUPERVISOR_PAUSED = False
            return
        # ─────────────────────────────────────────────────────────────────

        if file_path_url == "/":
            file_path_url = "/Vamod_Proxy.html"

        requested_path = os.path.normpath(file_path_url.lstrip("/"))
        path_parts = requested_path.replace("\\", "/").split("/")
        is_public = (
            requested_path in PUBLIC_FILES
            or (len(path_parts) >= 2 and path_parts[0] in PUBLIC_DIRECTORIES)
        )
        file_path = os.path.join(BASE_DIR, requested_path)

        if is_public and os.path.isfile(file_path):
            with open(file_path, "rb") as f:
                content = f.read()
            ct = get_content_type(file_path_url)
            cors_hdr = f"Access-Control-Allow-Origin: {cors_origin}\r\nVary: Origin\r\n" if cors_origin else ""
            header = (
                f"HTTP/1.1 200 OK\r\n"
                f"Content-Type: {ct}\r\n"
                f"Content-Length: {len(content)}\r\n"
                f"Cache-Control: no-cache, no-store, must-revalidate\r\n"
                f"Pragma: no-cache\r\n"
                f"Expires: 0\r\n"
                f"{cors_hdr}"
                f"Connection: close\r\n\r\n"
            )
            writer.write(header.encode() + content)
        elif is_public and os.path.isdir(file_path):
            items = sorted(os.listdir(file_path))
            html = f"<html><body><h1>{path}</h1><ul>"
            for item in items:
                slash = "/" if os.path.isdir(os.path.join(file_path, item)) else ""
                html += f'<li><a href="{path.rstrip("/")}/{item}{slash}">{item}{slash}</a></li>'
            html += "</ul></body></html>"
            body = html.encode()
            header = f"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n"
            writer.write(header.encode() + body)
        else:
            body = b"404"
            header = "HTTP/1.1 404 Not Found\r\nContent-Length: 3\r\nConnection: close\r\n\r\n404"
            writer.write(header.encode())

        await writer.drain()
        writer.close()
    except Exception as e:
        print(f"[HTTP] Erro: {e}")
        try:
            writer.close()
        except Exception:
            pass


# ========================================================================
# MAIN
# ========================================================================
async def main():
    # Trava de instancia do servidor -- evita processos duplicados
    global _SERVER_LOCK_INSTANCE
    _SERVER_LOCK_INSTANCE = ServerLock()
    if not _SERVER_LOCK_INSTANCE.acquire():
        return
    parser = argparse.ArgumentParser(description="VAMOD Server / coletor Binomo")
    parser.add_argument("--headless", action="store_true",
                        help="Coleta ticks direto da Binomo, sem navegador nem proxy")
    parser.add_argument("--pair", default=os.getenv("VAMOD_PAIR", "Z-CRY/IDX"),
                        help="Par a assinar no modo headless (padrao: Z-CRY/IDX)")
    parser.add_argument("--token", default=None,
                        help="authtoken da Binomo (sobrepoe BINOMO_AUTH_TOKEN do .env)")
    parser.add_argument("--device-id", dest="device_id", default=None,
                        help="device_id da Binomo (sobrepoe BINOMO_DEVICE_ID do .env)")
    args = parser.parse_args()

    if args.headless:
        await headless_collect(args.pair, args.token, args.device_id)
        return

    print("=" * 60)
    print("  VAMOD SERVER - Proxy para Binomo")
    print("=" * 60)
    print(f"  HTTP:    http://localhost:{PORT}")
    print(f"  WS:      ws://localhost:{PORT + 1}/ws")
    if not _WS_SECRET_ENV:
        print(f"  WS_SECRET (gerado): {WS_SECRET}")
        print("  Dica: defina VAMOD_WS_SECRET no .env para fixar o segredo")
    print("=" * 60)
    print("  1. Abra http://localhost:8888")
    print("  2. Clique Vamod_Proxy.html")
    print("  3. Cole tokens -> CONECTAR")
    print("=" * 60)

    # HTTP server
    http_server = await asyncio.start_server(process_http, "127.0.0.1", PORT)
    print(f"[HTTP] OK em http://localhost:{PORT}")

    # WebSocket server com process_request para rejeitar HTTP
    ws_server = await websockets.serve(
        proxy_to_binomo,
        "127.0.0.1",
        PORT + 1,
        process_request=process_request,
    )
    print(f"[WS] OK em ws://localhost:{PORT + 1}/ws")
    print("\n[*] Rodando... (Ctrl+C para parar)\n")

    # Inicia motor de monitoramento de simulações em segundo plano
    asyncio.create_task(simulation_ticker_loop())
    print("[SIMULATOR] Motor de Forward Testing Live ativado (intervalo: 1s)")

    # Inicia supervisor de background do signal_logger.py (POC em tempo real)
    asyncio.create_task(signal_logger_supervisor())
    print("[SUPERVISOR] Motor de POC em tempo real ativado (signal_logger.py)")

    async with http_server:
        await http_server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[*] Encerrado")
    finally:
        if _SERVER_LOCK_INSTANCE is not None:
            _SERVER_LOCK_INSTANCE.release()
