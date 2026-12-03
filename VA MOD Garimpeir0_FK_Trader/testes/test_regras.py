"""
Testes de regressao das regras que ainda emitem sinal: R2, R3, R6, R7 e R9.

Cada teste monta um fluxo sintetico de ticks (rates + provider_time) que produz
exatamente as velas necessarias para a regra disparar, alimenta o
SignalDetector.feed() e verifica o sinal emitido -- nada toca disco.

Rodar:  python -m pytest testes/test_regras.py -q
"""

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))

import signal_logger as sl  # noqa: E402

# Hora 0 UTC esta em ALLOWED_HOURS e nao esta em R7_BLOCKED_HOURS.
BASE = datetime(2026, 11, 17, 0, 0, 0, tzinfo=timezone.utc)


# ------------------------------------------------------------------
# FERRAMENTAS DE FLUXO SINTETICO
# ------------------------------------------------------------------
def montar_ticks(cs, velas, inicio=BASE):
    """
    Converte uma lista de velas em ticks.

    `velas` e uma lista de listas de rates: cada vela do timeframe `cs`
    recebe seus ticks distribuidos uniformemente dentro dos `cs` segundos.
    O primeiro tick de cada vela cai exatamente na fronteira do candle, entao
    ele tambem e o tick que FECHA a vela anterior.
    """
    ticks = []
    for i, rates in enumerate(velas):
        n = len(rates)
        c0 = inicio + timedelta(seconds=i * cs)
        for k, rate in enumerate(rates):
            t = c0 + timedelta(seconds=k * cs / n)
            ticks.append({"provider_time": t.isoformat(), "rate": rate})
    return ticks


def montar_ticks_manuais(pares, inicio=BASE):
    """Ticks com offset explicito em segundos: [(offset, rate), ...].

    Necessario para simular buracos de servidor (o candle so fecha no tick
    seguinte, por mais tarde que ele venha).
    """
    return [
        {"provider_time": (inicio + timedelta(seconds=off)).isoformat(), "rate": rate}
        for off, rate in pares
    ]


def processar_ticks(ticks):
    detector = sl.SignalDetector()
    eventos = []
    for tick in ticks:
        eventos.extend(detector.feed(tick))
    return eventos


def processar(velas_por_cs, inicio=BASE):
    """Roda o detector sobre varios fluxos (um por timeframe) e devolve os eventos."""
    eventos = []
    for cs, velas in velas_por_cs.items():
        eventos.extend(processar_ticks(montar_ticks(cs, velas, inicio)))
    return eventos


def sinais(eventos, regra):
    return [sig for kind, sig in eventos if kind == "signal" and sig["rule"] == regra]


def resolucoes(eventos, signal_id):
    return [
        sig for kind, sig in eventos
        if kind == "resolved" and sig["signal_id"] == signal_id
    ]


# ------------------------------------------------------------------
# R6 [30s] POC no FUNDO -> CALL
# ------------------------------------------------------------------
def test_r6_poc_fundo_emite_call_no_30s():
    # POC = 100.00 (3 de 4 ticks) = minima da vela -> zona FUNDO
    vela_fundo = [100.00, 100.00, 100.00, 100.05]
    velas = [vela_fundo, vela_fundo, vela_fundo]

    emitidos = sinais(processar({sl.TF_30S: velas}), "R6")

    # A 2a vela tambem qualifica, mas o cooldown (R6=2) bloqueia: 1 sinal so.
    assert len(emitidos) == 1
    sig = emitidos[0]
    assert sig["direction"] == "CALL"
    assert sig["tf"] == "30s"
    assert sig["expiry_sec"] == sl.TF_30S
    assert sig["trigger_poc_zone"] == "FUNDO"
    assert sig["trigger_open"] == 100.00
    assert sig["trigger_close"] == 100.05
    assert sig["is_pct"] == sl.RULE_DECLARED["R6"]["is_pct"]
    assert sig["oos_pct"] == sl.RULE_DECLARED["R6"]["oos_pct"]
    assert "validated_oos" not in sig
    assert sig["rules_version"] == sl.RULES_VERSION
    assert sig["result"] == "PENDENTE"


def test_r6_nao_dispara_com_poc_no_meio():
    # POC no centro da vela -> zona MEIO, R6 nao pode disparar
    vela_meio = [100.00, 100.05, 100.02, 100.05, 100.06]
    assert sinais(processar({sl.TF_30S: [vela_meio] * 3}), "R6") == []


# ------------------------------------------------------------------
# R2 [M1] 5 velas CALL seguidas -> CALL
# ------------------------------------------------------------------
def test_r2_cinco_calls_seguidas_emite_call():
    def vela_alta(i):
        base = 100.00 + i * 0.10
        return [base, base + 0.01, base + 0.02]

    velas = [vela_alta(i) for i in range(7)]

    emitidos = sinais(processar({sl.TF_M1: velas}), "R2")

    # Dispara no fechamento da 5a vela; a 6a qualifica mas cai no cooldown (R2=5).
    assert len(emitidos) == 1
    sig = emitidos[0]
    assert sig["direction"] == "CALL"
    assert sig["tf"] == "M1"
    assert sig["trigger_close"] == 100.42
    assert sig["regime"] == "NORMAL"
    assert sig["oos_pct"] == sl.RULE_DECLARED["R2"]["oos_pct"]


def test_r2_exige_cinco_calls_quatro_nao_basta():
    def vela_alta(i):
        base = 100.00 + i * 0.10
        return [base, base + 0.01, base + 0.02]

    # Quatro altas e depois uma de baixa: nunca ha 5 CALLs seguidas
    velas = [vela_alta(i) for i in range(4)]
    velas.append([100.40, 100.39, 100.38])
    velas.append([100.30, 100.31, 100.32])

    assert sinais(processar({sl.TF_M1: velas}), "R2") == []


# ------------------------------------------------------------------
# R7 [M1] pressao neutra + POC no FUNDO -> CALL
# ------------------------------------------------------------------
def _vela_neutra_fundo():
    # Ultimos 5 ticks: +/ -/ +/ - -> press5 = 0
    # POC 100.00 (5 ocorrencias) = minima da vela -> zona FUNDO
    return [100.00, 100.00, 100.00, 100.02, 100.00, 100.02, 100.00]


def test_r7_pressao_neutra_com_poc_fundo_emite_call():
    velas = [_vela_neutra_fundo() for _ in range(3)]

    emitidos = sinais(processar({sl.TF_M1: velas}), "R7")

    # Cooldown R7=2 bloqueia as velas seguintes: 1 sinal so.
    assert len(emitidos) == 1
    sig = emitidos[0]
    assert sig["direction"] == "CALL"
    assert sig["trigger_press5"] == 0
    assert sig["trigger_poc_zone"] == "FUNDO"
    assert sig["oos_pct"] == sl.RULE_DECLARED["R7"]["oos_pct"]


def test_r7_bloqueada_as_16h_utc():
    inicio = datetime(2026, 11, 17, 16, 0, 0, tzinfo=timezone.utc)
    velas = [_vela_neutra_fundo() for _ in range(3)]

    eventos = processar({sl.TF_M1: velas}, inicio)

    # 16h esta em ALLOWED_HOURS, mas R7 tem bloqueio proprio nesse horario.
    assert sinais(eventos, "R7") == []


# ------------------------------------------------------------------
# R9 [M1] vela com muitos ticks -> continuacao (lag+2)
# ------------------------------------------------------------------
def test_r9_vela_de_alta_atividade_emite_call_com_lag_2():
    # 150 ticks > R9_TICK_THRESHOLD (149), vela de alta
    vela_ativa = [round(100.00 + 0.001 * k, 3) for k in range(150)]
    vela_morna = [100.00, 100.00, 100.00]      # historico: nc tem que ser >= 2
    vela_baixa = [100.30, 100.29, 100.28]     # vela de resultado 1 (nao usada)
    vela_resultado = [100.10, 100.12, 100.13]  # vela de resultado 2: fecha acima da entrada

    velas = [vela_morna, vela_ativa, vela_baixa, vela_resultado,
             [100.13, 100.13, 100.13]]
    eventos = processar({sl.TF_M1: velas})

    emitidos = sinais(eventos, "R9")
    assert len(emitidos) == 1
    sig = emitidos[0]
    assert sig["direction"] == "CALL"
    assert sig["tf"] == "M1"
    assert sig["trigger_close"] == vela_ativa[-1]
    assert sig["oos_pct"] == sl.RULE_DECLARED["R9"]["oos_pct"]
    assert "validated_oos" not in sig

    # lag+2: entra no primeiro tick da vela seguinte a imediata...
    assert sig["entry_price"] == vela_resultado[0]
    # ...e so resolve quando essa segunda vela fecha.
    resolvidos = resolucoes(eventos, sig["signal_id"])
    assert len(resolvidos) == 1
    assert resolvidos[0]["observed_close"] == vela_resultado[-1]
    assert resolvidos[0]["result"] == "CALL"
    assert resolvidos[0]["pnl"] == sl.PAYOUT


def test_r9_ignora_vela_abaixo_do_threshold_de_ticks():
    # 100 ticks <= 149: nao dispara
    vela_morna = [round(100.00 + 0.001 * k, 3) for k in range(100)]
    velas = [[100.00, 100.00, 100.00], vela_morna,
             [100.20, 100.21, 100.22], [100.22, 100.22, 100.22]]

    assert sinais(processar({sl.TF_M1: velas}), "R9") == []


# ------------------------------------------------------------------
# R3 [M2] POC subiu com regime NORMAL -> CALL
# ------------------------------------------------------------------
def _velas_m2_poc_subindo():
    velas = []
    for i in range(7):
        base = 100.00 + i * 0.50
        # 4 ticks na base (POC) + 1 tick no topo; amplitude constante de 0.04
        velas.append([base, base, base, base, base + 0.04])
    return velas


def test_r3_poc_subindo_em_regime_normal_emite_call():
    velas = _velas_m2_poc_subindo()

    emitidos = sinais(processar({sl.TF_M2: velas}), "R3")

    # Primeiro fechamento com 5 velas no buffer ja classifica NORMAL e o POC
    # subiu; a vela seguinte cai no cooldown (R3=2).
    assert len(emitidos) == 1
    sig = emitidos[0]
    assert sig["direction"] == "CALL"
    assert sig["tf"] == "M2"
    assert sig["expiry_sec"] == sl.TF_M2
    assert sig["regime"] == "NORMAL"
    assert sig["trigger_poc"] == 100.00 + 4 * 0.50
    assert sig["oos_pct"] == sl.RULE_DECLARED["R3"]["oos_pct"]


def test_r3_nao_dispara_quando_poc_cai():
    velas = []
    for i in range(7):
        base = 104.00 - i * 0.50
        velas.append([base, base, base, base, base + 0.04])

    assert sinais(processar({sl.TF_M2: velas}), "R3") == []


def test_r3_nao_dispara_com_regime_diferente_de_normal():
    # POC constante no historico; a ultima vela sobe o POC mas tem amplitude
    # 10x a media -> TRENDING, entao R3 nao pode disparar nela.
    velas = [[100.00, 100.00, 100.00, 100.00, 100.04] for _ in range(6)]
    velas.append([100.40, 100.40, 100.60, 100.80, 100.44])
    velas.append([100.44, 100.44, 100.44])   # flush: fecha a vela anomala

    assert sinais(processar({sl.TF_M2: velas}), "R3") == []


# ------------------------------------------------------------------
# GESTAO DE RISCO -- pausa apos losses consecutivos
# ------------------------------------------------------------------
def _velas_r6_loss(n_velas):
    """c0 aquecimento; depois alterna gatilho FUNDO e resultado em baixa.

    O sinal nasce no fechamento do gatilho, entra no 2o tick da vela de
    resultado (100.20) e esse candle fecha em 100.10 -> PUT, loss.
    """
    velas = [[100.00, 100.00, 100.00]]
    for i in range(n_velas):
        if i % 2 == 0:
            velas.append([100.00, 100.00, 100.05])   # POC no fundo -> gatilho
        else:
            velas.append([100.20, 100.20, 100.10])   # fecha abaixo da entrada
    return velas


def _rodar_com_detector(velas, cs=None):
    detector = sl.SignalDetector()
    eventos = []
    for tick in montar_ticks(cs or sl.TF_30S, velas):
        eventos.extend(detector.feed(tick))
    return detector, eventos


def test_tres_losses_seguidos_pausam_a_regra():
    detector, eventos = _rodar_com_detector(_velas_r6_loss(12))

    emitidos = sinais(eventos, "R6")
    assert len(emitidos) == 3                      # antes da pausa
    assert detector.loss_streak["R6"] == sl.PAUSE_AFTER_LOSSES
    assert "R6_30" in detector.pause_until

    pausas = [sig for kind, sig in eventos if kind == "paused"]
    assert len(pausas) == 1
    assert pausas[0]["rule"] == "R6"
    assert pausas[0]["pnl"] == -1.0


def test_pausa_bloqueia_novos_sinais_ate_expirar():
    detector, eventos = _rodar_com_detector(_velas_r6_loss(80))

    pausa = [sig for kind, sig in eventos if kind == "paused"][0]
    inicio = int(sl.parse_dt(pausa["resolved_at"]).timestamp()) // sl.TF_30S
    fim    = inicio + sl.PAUSE_CANDLES

    # signal_at cai no tick que fecha o gatilho (= abertura do proximo candle).
    cids_gatilho = [
        int(sl.parse_dt(s["signal_at"]).timestamp()) // sl.TF_30S - 1
        for s in sinais(eventos, "R6")
    ]
    assert all(cid < inicio or cid >= fim for cid in cids_gatilho)
    assert any(cid >= fim for cid in cids_gatilho)   # voltou a emitir


def test_vitoria_zera_a_sequencia_de_losses():
    velas = [[100.00, 100.00, 100.00]]
    velas += [[100.00, 100.00, 100.05], [100.20, 100.20, 100.10],   # gatilho + loss
              [100.00, 100.00, 100.05], [100.20, 100.20, 100.10],   # gatilho + loss
              [100.00, 100.00, 100.05], [100.10, 100.10, 100.30],   # gatilho + WIN
              [100.30, 100.30, 100.30]]                              # flush
    detector, eventos = _rodar_com_detector(velas)

    assert len(sinais(eventos, "R6")) == 3
    assert detector.loss_streak["R6"] == 0
    assert [sig for kind, sig in eventos if kind == "paused"] == []


# ------------------------------------------------------------------
# INTEGRIDADE DA AMOSTRA -- replay e duplicatas
# ------------------------------------------------------------------
def test_sinal_ao_vivo_nao_e_replay():
    vela_fundo = [100.00, 100.00, 100.00, 100.05]
    detector = sl.SignalDetector()
    eventos = []
    for tick in montar_ticks(sl.TF_30S, [vela_fundo] * 3):
        eventos.extend(detector.feed(tick))

    sig = sinais(eventos, "R6")[0]
    assert sig["replay"] is False


def test_sinal_de_replay_e_marcado_e_nao_vira_forward():
    vela_fundo = [100.00, 100.00, 100.00, 100.05]
    detector = sl.SignalDetector()
    detector.is_replay = True          # modo historico, nao coleta ao vivo
    eventos = []
    for tick in montar_ticks(sl.TF_30S, [vela_fundo] * 3):
        eventos.extend(detector.feed(tick))

    sig = sinais(eventos, "R6")[0]
    assert sig["replay"] is True


def test_carregar_sinais_colapsa_duplicatas_do_replay(monkeypatch, tmp_path):
    arquivo = tmp_path / "sinais.jsonl"
    base = {"signal_id": "R6_30s_1", "rule": "R6", "result": "PENDENTE"}
    resolvido = {**base, "result": "CALL", "pnl": sl.PAYOUT}
    outro = {"signal_id": "R6_30s_2", "rule": "R6", "result": "PUT", "pnl": -1.0}

    arquivo.write_text(
        "\n".join(json.dumps(s) for s in [base, resolvido, outro]) + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(sl, "SIGNAL_LOG", arquivo)

    carregados = sl.carregar_sinais()

    assert len(carregados) == 2                       # 3 linhas, 2 signal_id
    assert sl.contar_linhas_signal_log() == 3
    # A ultima gravacao vence: o resultado resolvido substitui o PENDENTE.
    por_id = {s["signal_id"]: s for s in carregados}
    assert por_id["R6_30s_1"]["result"] == "CALL"


# ------------------------------------------------------------------
# RESOLUCAO DOS SINAIS
# ------------------------------------------------------------------
def test_resolucao_tie_zera_o_pnl():
    # Vela de resultado abre e fecha no mesmo preco do entry -> TIE
    vela_aquecimento = [100.00, 100.00, 100.00]   # deteccao exige nc >= 2
    vela_gatilho = [100.00, 100.00, 100.00, 100.05]
    vela_resultado = [100.10, 100.10, 100.10]
    velas = [vela_aquecimento, vela_gatilho, vela_resultado,
             [100.10, 100.10, 100.10]]

    eventos = processar({sl.TF_30S: velas})
    sig = sinais(eventos, "R6")[0]

    assert sig["entry_price"] == 100.10
    resolvidos = resolucoes(eventos, sig["signal_id"])
    assert len(resolvidos) == 1
    assert resolvidos[0]["observed_close"] == 100.10
    assert resolvidos[0]["result"] == "TIE"
    assert resolvidos[0]["pnl"] == 0.0


def test_resolucao_call_perdedor_desconta_uma_unidade():
    # R2 emite CALL e a vela de resultado fecha abaixo da entrada
    def vela_alta(i):
        base = 100.00 + i * 0.10
        return [base, base + 0.01, base + 0.02]

    velas = [vela_alta(i) for i in range(5)]
    velas.append([100.60, 100.55, 100.50])          # resultado: fecha abaixo
    velas.append([100.50, 100.50, 100.50])          # flush

    eventos = processar({sl.TF_M1: velas})
    sig = sinais(eventos, "R2")[0]
    resolvidos = resolucoes(eventos, sig["signal_id"])

    assert resolvidos[0]["result"] == "PUT"
    assert resolvidos[0]["pnl"] == -1.0


def test_resolucao_put_vencedor_paga_o_payout():
    # R9 em vela de baixa emite PUT; a vela de resultado fecha abaixo -> ganha
    vela_morna = [100.15, 100.15, 100.15]
    vela_ativa = [round(100.15 - 0.001 * k, 3) for k in range(150)]  # baixa
    vela_resultado = [100.10, 100.05, 100.02]        # fecha abaixo da entrada
    velas = [vela_morna, vela_ativa, [100.00, 100.01, 100.00],
             vela_resultado, [100.02, 100.02, 100.02]]

    eventos = processar({sl.TF_M1: velas})
    sig = sinais(eventos, "R9")[0]
    resolvidos = resolucoes(eventos, sig["signal_id"])

    assert sig["direction"] == "PUT"
    assert sig["entry_price"] == 100.10
    assert resolvidos[0]["observed_close"] == 100.02
    assert resolvidos[0]["result"] == "PUT"
    assert resolvidos[0]["pnl"] == sl.PAYOUT


def test_resolucao_expirada_quando_servidor_fica_offline():
    # Sinal as 30s; o candle de resultado so fecha 170s depois (gap de servidor)
    # > expiry_sec*3 (90s) -> EXPIRADO, sem preco observado e sem PnL.
    pares = [
        (0, 100.00), (10, 100.00), (20, 100.00),                  # candle 0: aquecimento
        (30, 100.05), (35, 100.00), (40, 100.00), (49, 100.04),   # candle 1: FUNDO, sinal em 60s
        (60, 100.05), (65, 100.06), (75, 100.05),                 # candle 2: resultado
        (250, 100.05),                                             # gap: fecha o candle 2
    ]
    eventos = processar_ticks(montar_ticks_manuais(pares))
    sig = sinais(eventos, "R6")[0]

    assert sig["signal_at"].startswith("2026-11-17T00:01:00")
    assert sig["entry_price"] == 100.06
    resolvidos = resolucoes(eventos, sig["signal_id"])
    assert len(resolvidos) == 1
    assert resolvidos[0]["result"] == "EXPIRADO"
    assert resolvidos[0]["pnl"] is None
    assert resolvidos[0]["observed_close"] is None
    assert resolvidos[0]["resolved_at"] is not None


def test_entry_price_vem_do_primeiro_tick_da_vela_de_resultado():
    # O preco de entrada nao e o fechamento do candle-gatilho nem o open do
    # candle de resultado calculado pelo buffer: e o primeiro tick recebido
    # dentro da janela de resultado.
    def vela_alta(i):
        base = 100.00 + i * 0.10
        return [base, base + 0.01, base + 0.02]

    velas = [vela_alta(i) for i in range(5)]
    velas.append([100.60, 100.61, 100.66])   # resultado: fecha em alta
    velas.append([100.66, 100.66, 100.66])   # flush

    eventos = processar({sl.TF_M1: velas})
    sig = sinais(eventos, "R2")[0]
    resolvidos = resolucoes(eventos, sig["signal_id"])

    assert sig["trigger_close"] == 100.42
    # O sinal nasce no proprio tick que abre a vela de resultado (o tick que
    # fecha o gatilho), mas o detector so procura preco de entrada nos ticks
    # seguintes -- entao o entry e o 1o tick DEPOIS da emissao (100.61),
    # nao o 100.60 que abriu a vela. Regras com lag (R9) entram no 1o tick.
    assert sig["entry_price"] == 100.61
    assert sig["entry_price"] != sig["trigger_close"]
    assert resolvidos[0]["observed_close"] == 100.66
    assert resolvidos[0]["result"] == "CALL"
    assert resolvidos[0]["pnl"] == sl.PAYOUT


def test_signal_id_duplicado_nao_duplica_pending():
    detector = sl.SignalDetector()
    sig_at = BASE + timedelta(minutes=1)
    sig = {
        "signal_id": "R2_60_10",
        "rule": "R2",
        "tf": "M1",
        "direction": "CALL",
        "signal_at": sig_at.isoformat(),
    }
    detector._register_pending("60:11", sig)
    detector._register_pending("60:11", dict(sig))
    assert len(detector.pending["60:11"]) == 1


def test_load_pending_from_log_reconstroi_trigger_cid_e_r9_lag2(monkeypatch, tmp_path):
    arquivo = tmp_path / "sinais.jsonl"
    sig_at_iso = "2026-11-17T00:01:00+00:00"
    t_m1 = int(datetime.fromisoformat(sig_at_iso).timestamp()) // 60
    t_30 = int(datetime.fromisoformat(sig_at_iso).timestamp()) // 30
    registros = [
        {
            "signal_id": f"R9_M1_{t_m1 - 1}",
            "rule": "R9",
            "tf": "M1",
            "direction": "PUT",
            "signal_at": sig_at_iso,
            "expiry_sec": 60,
            "result": "PENDENTE",
        },
        {
            "signal_id": f"R6_30s_{t_30 - 1}",
            "rule": "R6",
            "tf": "30s",
            "direction": "CALL",
            "signal_at": sig_at_iso,
            "expiry_sec": 30,
            "result": "PENDENTE",
        },
    ]
    arquivo.write_text("\n".join(json.dumps(r) for r in registros) + "\n", encoding="utf-8")
    monkeypatch.setattr(sl, "SIGNAL_LOG", arquivo)

    detector = sl.SignalDetector()
    detector.load_pending_from_log()
    assert f"60:{t_m1 + 1}" in detector.pending
    assert f"30:{t_30}" in detector.pending


def test_filtro_horario_usa_closed_id_em_vez_de_prov():
    # Hora 23 UTC nao esta em ALLOWED_HOURS; o tick que fecha a 5a vela de alta
    # chega as 00:00 UTC (hora permitida), mas o candle fechado pertence as 23:59 UTC.
    inicio_2355 = datetime(2026, 11, 17, 23, 55, 0, tzinfo=timezone.utc)
    velas = [[100.0 + i * 0.1, 100.0 + i * 0.1 + 0.01, 100.0 + i * 0.1 + 0.02] for i in range(5)]
    velas.append([100.6, 100.61, 100.62])
    ticks = montar_ticks(sl.TF_M1, velas, inicio=inicio_2355)
    assert sinais(processar_ticks(ticks), "R2") == []
