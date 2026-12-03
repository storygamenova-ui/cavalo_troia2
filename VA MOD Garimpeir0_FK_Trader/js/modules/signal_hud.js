/**
 * VA MOD Garimpeiro FK Trader - Módulo Signal HUD (Cyber Sniper 2026)
 * Responsável por:
 * 1. Processamento e Confluência dos 3 Setups Institucionais de Order Flow:
 *    - Setup 1: Absorção com Iceberg / Stacking (Reversão)
 *    - Setup 2: Desequilíbrio & Vácuo no Tug-of-War (Rompimento)
 *    - Setup 3: Alinhamento de Tendência Micro-VWAP + Delta da Vela
 * 2. Cálculo do Score de Confluência (0% a 100%)
 * 3. Validação da Janela de Timing Ótima (:35s a :52s)
 * 4. Painel Visual HUD Flutuante no Canvas
 * 5. Alerta Sonoro Sintetizado via Web Audio API (sem dependências externas)
 */

let _audioCtx = null;
let _audioUnlocked = false;

// Desbloqueia o AudioContext no primeiro gesto do usuário (política de autoplay do navegador)
function _unlockAudio() {
    if (_audioUnlocked) return;
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
        ctx.resume().then(() => { _audioUnlocked = true; }).catch(() => {});
    } else if (ctx) {
        _audioUnlocked = true;
    }
}
if (typeof document !== 'undefined') {
    document.addEventListener('click', _unlockAudio, { once: false });
    document.addEventListener('keydown', _unlockAudio, { once: false });
    document.addEventListener('touchstart', _unlockAudio, { once: false });
}
let _lastSoundCandleId = null;
let _lastDispatchedCandleId = null;

// =========================================================================
// // VAMOD TELEMETRIA & AUDITORIA VWAP V2 (ORDENS DE SERVIÇO #001 & #002)
// Instrumentação não-intrusiva: zero impacto operacional, visual ou em scores
// =========================================================================
if (!window._vwapAuditStats) {
    window._vwapAuditStats = {
        totalCandles: 0,
        stretchCallCount: 0,
        stretchPutCount: 0,
        crossAboveCount: 0,
        crossBelowCount: 0,
        avgDistance: 0,
        maxDistance: 0
    };
}
if (!window._vwapSignalLog) {
    window._vwapSignalLog = [];
}
if (!window._vwapPerformance) {
    window._vwapPerformance = {
        totalSignals: 0,
        wins: 0,
        losses: 0,
        draws: 0,
        winRate: '0.0%'
    };
}
if (!window._vwapStretchStats) {
    window._vwapStretchStats = {
        stretchCalls: 0,
        stretchCallWins: 0,
        stretchCallWR: '0.0%',
        stretchPuts: 0,
        stretchPutWins: 0,
        stretchPutWR: '0.0%'
    };
}
if (!window._vwapDistanceStats) {
    window._vwapDistanceStats = {
        '0-2 pips': { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        '2-4 pips': { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        '4-6 pips': { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        '6+ pips':  { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };
}

// =========================================================================
// // ORDEM DE SERVIÇO #003: TELEMETRIA E AUDITORIA DO MOTOR ICEBERG
// =========================================================================
if (!window._icebergAudit) {
    window._icebergAudit = {
        totalIcebergs: 0,
        icebergWins: 0,
        icebergLosses: 0,
        icebergDraws: 0,
        icebergWR: '0.0%',
        icebergBuyTotal: 0,
        icebergBuyWins: 0,
        icebergBuyWR: '0.0%',
        icebergSellTotal: 0,
        icebergSellWins: 0,
        icebergSellWR: '0.0%'
    };
}
if (!window._icebergSignalLog) {
    window._icebergSignalLog = [];
}
if (!window._icebergClassStats) {
    window._icebergClassStats = {
        FRACO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        MEDIO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        FORTE: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };
}
if (!window._icebergStackStats) {
    window._icebergStackStats = {
        withStack: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        withoutStack: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        deltaStackPositive: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        deltaStackNegative: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };
}
if (!window._icebergPocStats) {
    window._icebergPocStats = {
        TOPO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        MEIO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        FUNDO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };
}

// =========================================================================
// // ORDEM DE SERVIÇO #004: SISTEMA DE EFICIÊNCIA REAL DAS CONFLUÊNCIAS
// =========================================================================
if (!window._factorAuditLog) {
    window._factorAuditLog = [];
}
if (!window._factorStats) {
    window._factorStats = {};
}
if (!window._confluenceRanking) {
    window._confluenceRanking = [];
}
if (!window._comboStats) {
    window._comboStats = {};
}
if (!window._weightAudit) {
    window._weightAudit = [];
}

// =========================================================================
// // ORDEM DE SERVIÇO #005B & #005C: TIMING INTELLIGENCE AUDIT (SHADOW MODE)
// =========================================================================
function _createTimingBucket() {
    return {
        sec52: { total: 0, wins: 0, losses: 0, wr: 0 },
        sec53: { total: 0, wins: 0, losses: 0, wr: 0 },
        sec54: { total: 0, wins: 0, losses: 0, wr: 0 },
        sec55: { total: 0, wins: 0, losses: 0, wr: 0 },
        sec56: { total: 0, wins: 0, losses: 0, wr: 0 },
        sec57: { total: 0, wins: 0, losses: 0, wr: 0 },
        sec58: { total: 0, wins: 0, losses: 0, wr: 0 }
    };
}

function _getScoreBucket(score) {
    const s = Number(score) || 0;
    if (s >= 95) return 'score95_99';
    if (s >= 90) return 'score90_94';
    if (s >= 80) return 'score80_89';
    return 'score70_79';
}

if (!window._timingAudit) {
    window._timingAudit = _createTimingBucket();
}
if (!window._timingSignalLog) {
    window._timingSignalLog = [];
}
if (!window._virtualTimingAudit) {
    window._virtualTimingAudit = [];
}
if (!window._timingComparison) {
    window._timingComparison = {
        real52WR: 0,
        virtual53WR: 0,
        virtual54WR: 0,
        virtual55WR: 0,
        virtual56WR: 0,
        virtual57WR: 0
    };
}

// OS #005C: ETAPA 1 & 2 - Segmentação por Faixa de Score e Segundo
if (!window._scoreTimingStats) {
    window._scoreTimingStats = {
        score70_79: _createTimingBucket(),
        score80_89: _createTimingBucket(),
        score90_94: _createTimingBucket(),
        score95_99: _createTimingBucket()
    };
}

// OS #005C: ETAPA 4 - Overfitting Audit por Faixa de Score
if (!window._scoreQualityAudit) {
    window._scoreQualityAudit = {
        score70_79: { total: 0, wins: 0, losses: 0, wr: 0 },
        score80_89: { total: 0, wins: 0, losses: 0, wr: 0 },
        score90_94: { total: 0, wins: 0, losses: 0, wr: 0 },
        score95_99: { total: 0, wins: 0, losses: 0, wr: 0 }
    };
}

// OS #005C: ETAPA 5 - Combo Timing Audit
if (!window._comboTimingAudit) {
    window._comboTimingAudit = {
        'Stack+VWAP': _createTimingBucket(),
        'Stack+Delta': _createTimingBucket(),
        'TugOfWar': _createTimingBucket(),
        'Iceberg': _createTimingBucket(),
        'Trap': _createTimingBucket(),
        'POC': _createTimingBucket()
    };
}

// OS #005C: ETAPA 3 - Segmentação de Ruído Expandida
if (!window._noiseAudit) {
    window._noiseAudit = {
        totalLosses: 0,
        noiseLosses: 0,
        directionalLosses: 0,
        noiseLossPct: 0,
        score70_79: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 },
        score80_89: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 },
        score90_94: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 },
        score95_99: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 }
    };
}

// OS #005C: ETAPA 7 - Winner Delta (Edge)
if (!window._timingEdge) {
    window._timingEdge = {
        global: { real52: 0, virtual55: 0, edge55: 0, virtual56: 0, edge56: 0 },
        byScore: {
            score70_79: { real52: 0, virtual55: 0, edge55: 0, virtual56: 0, edge56: 0, sampleCount: 0 },
            score80_89: { real52: 0, virtual55: 0, edge55: 0, virtual56: 0, edge56: 0, sampleCount: 0 },
            score90_94: { real52: 0, virtual55: 0, edge55: 0, virtual56: 0, edge56: 0, sampleCount: 0 },
            score95_99: { real52: 0, virtual55: 0, edge55: 0, virtual56: 0, edge56: 0, sampleCount: 0 }
        },
        approvalRecommendation: 'Aguardando amostragem mínima de 100 sinais no Shadow Mode'
    };
}

// =========================================================================
// // ORDEM DE SERVIÇO #006: PROTECTED ENTRY ENGINE (SHADOW MODE)
// Hipótese oficial: o edge real pode não estar em MAIS ACERTOS,
// mas em MELHORES PREÇOS DE ENTRADA para o MESMO sinal.
// Instrumentação pura: NENHUMA ordem real, NENHUM score/timing alterado.
// =========================================================================
const PROTECTED_ENTRY_WINDOW_SEC = 20;   // ETAPA 3: janela de observação da vela N+1
const PROTECTED_ENTRY_FIFO = 1000;       // ETAPA 1: buffer FIFO de 1000 registros
const PROTECTED_PERSISTENCE_THRESHOLD = 0.8; // fator "persistiu" se alinhado em >= 80% das amostras

// ETAPA 8: Tax Conversion Audit
function _createTaxConversionAudit() {
    return {
        lossesTurnedWins: 0,
        winsTurnedLosses: 0,
        unchangedWins: 0,
        unchangedLosses: 0,
        unchangedDraws: 0,
        lossToWinConversionPct: 0,
        winToLossDegradationPct: 0
    };
}

// ETAPA 10: Auditoria por Confluência
function _createProtectedComboStats() {
    const mk = (name) => ({
        combo: name,
        total: 0,
        originalLosses: 0,
        convertedLosses: 0,
        persistenceSum: 0,
        advantageSum: 0,
        avgPersistence: 0,
        avgAdvantage: 0,
        conversionPct: 0
    });
    return {
        'Stack+VWAP': mk('Stack+VWAP'),
        'Stack+Delta': mk('Stack+Delta'),
        'TugOfWar': mk('TugOfWar'),
        'POC': mk('POC'),
        'Iceberg': mk('Iceberg')
    };
}

// ETAPA 9: Persistence Classification
function _createPersistenceStats() {
    const mk = () => ({
        total: 0,
        originalWins: 0,
        originalLosses: 0,
        protectedWins: 0,
        convertedLosses: 0,
        originalWR: 0,
        protectedWR: 0,
        avgPersistence: 0,
        avgAdvantage: 0,
        persistenceSum: 0,
        advantageSum: 0
    });
    return {
        ELITE: mk(),
        FORTE: mk(),
        FRACA: mk(),
        totalEvaluated: 0,
        avgPersistence: 0,
        avgAdvantage: 0,
        avgEntryAdvantage: 0
    };
}

function _classifyProtectedPersistence(score) {
    const s = Number(score) || 0;
    if (s >= 80) return 'ELITE';
    if (s >= 60) return 'FORTE';
    return 'FRACA';
}

// ETAPA 1: Estrutura principal
if (!window._protectedEntryAudit) {
    window._protectedEntryAudit = [];
}
if (!window._taxConversionAudit) {
    window._taxConversionAudit = _createTaxConversionAudit();
}
if (!window._protectedComboStats) {
    window._protectedComboStats = _createProtectedComboStats();
}
if (!window._persistenceStats) {
    window._persistenceStats = _createPersistenceStats();
}

let _protectedLastLoggedSignalCandleId = null;
let _protectedSignalSeq = 0;

let _timingLastLoggedSignalCandleId = null;

let _factorLastLoggedSignalCandleId = null;
let _icebergPersistenceMap = {};

let _vwapLastCandleId = null;
let _vwapLastCloseRelation = null;
let _vwapLastLoggedSignalCandleId = null;
let _vwapDistanceSum = 0;

// Função de recálculo consolidado de performance (OS #002)
function _recalcVwapPerformance() {
    let total = 0, wins = 0, losses = 0, draws = 0;
    let sCalls = 0, sCallWins = 0;
    let sPuts = 0, sPutWins = 0;

    const distRanges = {
        '0-2 pips': { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        '2-4 pips': { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        '4-6 pips': { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        '6+ pips':  { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };

    for (let i = 0; i < window._vwapSignalLog.length; i++) {
        const item = window._vwapSignalLog[i];
        if (!item || !item.result) continue; // Apenas sinais finalizados

        total++;
        if (item.result === 'WIN') wins++;
        else if (item.result === 'LOSS') losses++;
        else if (item.result === 'DRAW') draws++;

        // ETAPA 4: Análise por Stretch
        if (item.isStretchCall) {
            sCalls++;
            if (item.result === 'WIN') sCallWins++;
        }
        if (item.isStretchPut) {
            sPuts++;
            if (item.result === 'WIN') sPutWins++;
        }

        // ETAPA 5: Análise por Distância VWAP em pips
        const absPips = Math.abs(item.vwapDiffPips || 0);
        let rangeKey = '0-2 pips';
        if (absPips >= 6) rangeKey = '6+ pips';
        else if (absPips >= 4) rangeKey = '4-6 pips';
        else if (absPips >= 2) rangeKey = '2-4 pips';

        distRanges[rangeKey].total++;
        if (item.result === 'WIN') distRanges[rangeKey].wins++;
        else if (item.result === 'LOSS') distRanges[rangeKey].losses++;
        else if (item.result === 'DRAW') distRanges[rangeKey].draws++;
    }

    const calcWR = (w, t) => t > 0 ? ((w / t) * 100).toFixed(1) + '%' : '0.0%';

    window._vwapPerformance = {
        totalSignals: total,
        wins: wins,
        losses: losses,
        draws: draws,
        winRate: calcWR(wins, total)
    };

    window._vwapStretchStats = {
        stretchCalls: sCalls,
        stretchCallWins: sCallWins,
        stretchCallWR: calcWR(sCallWins, sCalls),
        stretchPuts: sPuts,
        stretchPutWins: sPutWins,
        stretchPutWR: calcWR(sPutWins, sPuts)
    };

    for (const k in distRanges) {
        distRanges[k].winRate = calcWR(distRanges[k].wins, distRanges[k].total);
    }
    window._vwapDistanceStats = distRanges;
}

// Avaliação automática de WIN / LOSS / DRAW na próxima vela (OS #002 - ETAPA 2)
function _evaluatePendingVwapSignals(data) {
    if (!window._vwapSignalLog || window._vwapSignalLog.length === 0 || !data || data.length < 2) return;
    let hasUpdates = false;

    for (let s = 0; s < window._vwapSignalLog.length; s++) {
        const item = window._vwapSignalLog[s];
        if (!item || item.result !== null) continue; // Já avaliado

        const signalTime = item.signalCandleTime;
        if (!signalTime) continue;

        // Procura em data[] a vela fechada que é imediatamente posterior ao sinal
        for (let i = 1; i < data.length; i++) {
            const cd = data[i];
            if (!cd || cd.time == null || cd.close == null) continue;

            if (cd.time > signalTime) {
                const closeNext = Number(cd.close);
                const entryPrice = item.currentClose;
                let outcome = 'DRAW';

                if (item.signalDirection === 'CALL') {
                    if (closeNext > entryPrice) outcome = 'WIN';
                    else if (closeNext < entryPrice) outcome = 'LOSS';
                    else outcome = 'DRAW';
                } else if (item.signalDirection === 'PUT') {
                    if (closeNext < entryPrice) outcome = 'WIN';
                    else if (closeNext > entryPrice) outcome = 'LOSS';
                    else outcome = 'DRAW';
                }

                item.result = outcome;
                item.closeNext = closeNext;
                hasUpdates = true;
                break;
            }
        }
    }

    if (hasUpdates) {
        _recalcVwapPerformance();
    }
}

// ETAPA 6: Exportadores globais
window.exportVwapAudit = function() {
    const auditData = {
        stats: window._vwapAuditStats,
        signals: window._vwapSignalLog
    };
    console.log(JSON.stringify(auditData, null, 2));
    return auditData;
};

window.exportVwapPerformance = function() {
    _recalcVwapPerformance();
    const result = {
        performance: window._vwapPerformance,
        stretchStats: window._vwapStretchStats,
        distanceStats: window._vwapDistanceStats,
        lastSignals: window._vwapSignalLog.slice(-50)
    };
    console.log(JSON.stringify(result, null, 2));
    return result;
};

// =========================================================================
// // OS #003: Funções de Recálculo, Avaliação e Exportação de Iceberg
// =========================================================================
function _recalcIcebergAudit() {
    let total = 0, wins = 0, losses = 0, draws = 0;
    let buyTotal = 0, buyWins = 0;
    let sellTotal = 0, sellWins = 0;

    const classStats = {
        FRACO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        MEDIO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        FORTE: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };

    const stackStats = {
        withStack: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        withoutStack: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        deltaStackPositive: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        deltaStackNegative: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };

    const pocStats = {
        TOPO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        MEIO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' },
        FUNDO: { total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%' }
    };

    const calcWR = (w, t) => t > 0 ? ((w / t) * 100).toFixed(1) + '%' : '0.0%';

    for (let i = 0; i < window._icebergSignalLog.length; i++) {
        const item = window._icebergSignalLog[i];
        if (!item || !item.result) continue; // Somente avaliados

        total++;
        if (item.result === 'WIN') wins++;
        else if (item.result === 'LOSS') losses++;
        else if (item.result === 'DRAW') draws++;

        // Direção Buy vs Sell
        if (item.direction === 'BUY') {
            buyTotal++;
            if (item.result === 'WIN') buyWins++;
        } else if (item.direction === 'SELL') {
            sellTotal++;
            if (item.result === 'WIN') sellWins++;
        }

        // ETAPA 5: Eficiência por Classe
        const cls = item.icebergClass || 'FRACO';
        const targetCls = cls.replace('ICEBERG_', '');
        if (classStats[targetCls]) {
            classStats[targetCls].total++;
            if (item.result === 'WIN') classStats[targetCls].wins++;
            else if (item.result === 'LOSS') classStats[targetCls].losses++;
            else if (item.result === 'DRAW') classStats[targetCls].draws++;
        }

        // ETAPA 6: Auditoria de DeltaStack
        const hasStack = item.deltaStack && item.deltaStack !== 0;
        if (hasStack) {
            stackStats.withStack.total++;
            if (item.result === 'WIN') stackStats.withStack.wins++;
            else if (item.result === 'LOSS') stackStats.withStack.losses++;
            else if (item.result === 'DRAW') stackStats.withStack.draws++;

            if (item.deltaStack > 0) {
                stackStats.deltaStackPositive.total++;
                if (item.result === 'WIN') stackStats.deltaStackPositive.wins++;
                else if (item.result === 'LOSS') stackStats.deltaStackPositive.losses++;
                else if (item.result === 'DRAW') stackStats.deltaStackPositive.draws++;
            } else if (item.deltaStack < 0) {
                stackStats.deltaStackNegative.total++;
                if (item.result === 'WIN') stackStats.deltaStackNegative.wins++;
                else if (item.result === 'LOSS') stackStats.deltaStackNegative.losses++;
                else if (item.result === 'DRAW') stackStats.deltaStackNegative.draws++;
            }
        } else {
            stackStats.withoutStack.total++;
            if (item.result === 'WIN') stackStats.withoutStack.wins++;
            else if (item.result === 'LOSS') stackStats.withoutStack.losses++;
            else if (item.result === 'DRAW') stackStats.withoutStack.draws++;
        }

        // ETAPA 7: Auditoria de POC
        const pZone = item.pocZone || 'MEIO';
        if (pocStats[pZone]) {
            pocStats[pZone].total++;
            if (item.result === 'WIN') pocStats[pZone].wins++;
            else if (item.result === 'LOSS') pocStats[pZone].losses++;
            else if (item.result === 'DRAW') pocStats[pZone].draws++;
        }
    }

    window._icebergAudit = {
        totalIcebergs: total,
        icebergWins: wins,
        icebergLosses: losses,
        icebergDraws: draws,
        icebergWR: calcWR(wins, total),
        icebergBuyTotal: buyTotal,
        icebergBuyWins: buyWins,
        icebergBuyWR: calcWR(buyWins, buyTotal),
        icebergSellTotal: sellTotal,
        icebergSellWins: sellWins,
        icebergSellWR: calcWR(sellWins, sellTotal)
    };

    for (const c in classStats) {
        classStats[c].winRate = calcWR(classStats[c].wins, classStats[c].total);
    }
    window._icebergClassStats = classStats;

    for (const s in stackStats) {
        stackStats[s].winRate = calcWR(stackStats[s].wins, stackStats[s].total);
    }
    window._icebergStackStats = stackStats;

    for (const p in pocStats) {
        pocStats[p].winRate = calcWR(pocStats[p].wins, pocStats[p].total);
    }
    window._icebergPocStats = pocStats;
}

// Avaliação automática de Icebergs na próxima vela (OS #003 - ETAPA 8)
function _evaluatePendingIcebergSignals(data) {
    if (!window._icebergSignalLog || window._icebergSignalLog.length === 0 || !data || data.length < 2) return;
    let hasUpdates = false;

    for (let s = 0; s < window._icebergSignalLog.length; s++) {
        const item = window._icebergSignalLog[s];
        if (!item || item.result !== null) continue;

        const signalTime = item.candleTime;
        if (!signalTime) continue;

        for (let i = 1; i < data.length; i++) {
            const cd = data[i];
            if (!cd || cd.time == null || cd.close == null) continue;

            if (cd.time > signalTime) {
                const closeNext = Number(cd.close);
                const entryPrice = item.currentClose;
                let outcome = 'DRAW';

                if (item.direction === 'BUY') {
                    if (closeNext > entryPrice) outcome = 'WIN';
                    else if (closeNext < entryPrice) outcome = 'LOSS';
                    else outcome = 'DRAW';
                } else if (item.direction === 'SELL') {
                    if (closeNext < entryPrice) outcome = 'WIN';
                    else if (closeNext > entryPrice) outcome = 'LOSS';
                    else outcome = 'DRAW';
                }

                item.result = outcome;
                item.closeNext = closeNext;
                hasUpdates = true;
                break;
            }
        }
    }

    if (hasUpdates) {
        _recalcIcebergAudit();
    }
}

// Exportador global de Iceberg (OS #003 - ETAPA 9)
window.exportIcebergAudit = function() {
    _recalcIcebergAudit();
    const resultado = {
        audit: window._icebergAudit,
        classStats: window._icebergClassStats,
        stackStats: window._icebergStackStats,
        pocStats: window._icebergPocStats,
        lastIcebergs: window._icebergSignalLog.slice(-50)
    };
    console.log(JSON.stringify(resultado, null, 2));
    return resultado;
};

// =========================================================================
// // OS #004: Motor de Eficiência Real das Confluências (Evidence-Driven Scoring)
// =========================================================================
const CURRENT_FACTOR_WEIGHTS = {
    stackingBuy: 40,
    stackingSell: 40,
    icebergBuy: 10,
    icebergSell: 15,
    microVWAPBull: 20,
    microVWAPBear: 20,
    vwapStretchBuy: 25,
    vwapStretchSell: 25,
    deltaPositive: 20,
    deltaNegative: 20,
    tugOfWar: 30,
    trappedBuyers: 10,
    trappedSellers: 0,
    pocTop: 15,
    pocBottom: 15,
    pocShiftUp: 15,
    pocShiftDown: 0
};

function _classifyFactorWR(wr) {
    if (wr >= 60.0) return 'ELITE';
    if (wr >= 57.0) return 'FORTE';
    if (wr >= 52.0) return 'NEUTRO';
    if (wr >= 50.0) return 'FRACO';
    return 'DESCARTÁVEL';
}

function _recalcFactorAudit() {
    const factorList = [
        'stackingBuy', 'stackingSell',
        'icebergBuy', 'icebergSell',
        'trappedBuyers', 'trappedSellers',
        'deltaPositive', 'deltaNegative',
        'tugOfWar',
        'pocTop', 'pocBottom',
        'pocShiftUp', 'pocShiftDown',
        'microVWAPBull', 'microVWAPBear',
        'vwapStretchBuy', 'vwapStretchSell'
    ];

    const stats = {};
    for (const factor of factorList) {
        stats[factor] = { total: 0, wins: 0, losses: 0, draws: 0, winRate: 0, classification: 'DESCARTÁVEL' };
    }

    const combos = {
        'Stacking + VWAP': { comboName: 'Stacking + VWAP', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' },
        'Stacking + Delta': { comboName: 'Stacking + Delta', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' },
        'VWAP + Delta': { comboName: 'VWAP + Delta', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' },
        'VWAP + Iceberg': { comboName: 'VWAP + Iceberg', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' },
        'Iceberg + Trap': { comboName: 'Iceberg + Trap', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' },
        'POC + VWAP': { comboName: 'POC + VWAP', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' },
        'POC + Delta': { comboName: 'POC + Delta', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' },
        'POC + Stacking': { comboName: 'POC + Stacking', total: 0, wins: 0, losses: 0, draws: 0, winRate: '0.0%', classification: 'DESCARTÁVEL' }
    };

    const calcWR = (w, t) => t > 0 ? Number(((w / t) * 100).toFixed(1)) : 0;

    for (let i = 0; i < window._factorAuditLog.length; i++) {
        const item = window._factorAuditLog[i];
        if (!item || !item.result) continue;

        const res = item.result;
        const f = item.factors || {};

        // 1. Estatística Individual por Fator (ETAPA 3)
        for (const factor of factorList) {
            if (f[factor]) {
                stats[factor].total++;
                if (res === 'WIN') stats[factor].wins++;
                else if (res === 'LOSS') stats[factor].losses++;
                else if (res === 'DRAW') stats[factor].draws++;
            }
        }

        // 2. Combinações de Fatores (ETAPA 5)
        const comboChecks = {
            'Stacking + VWAP': (f.stackingBuy && f.microVWAPBull) || (f.stackingSell && f.microVWAPBear),
            'Stacking + Delta': (f.stackingBuy && f.deltaPositive) || (f.stackingSell && f.deltaNegative),
            'VWAP + Delta': (f.microVWAPBull && f.deltaPositive) || (f.microVWAPBear && f.deltaNegative),
            'VWAP + Iceberg': (f.microVWAPBull && f.icebergBuy) || (f.microVWAPBear && f.icebergSell),
            'Iceberg + Trap': (f.icebergBuy && f.trappedSellers) || (f.icebergSell && f.trappedBuyers),
            'POC + VWAP': (f.pocBottom && f.microVWAPBull) || (f.pocTop && f.microVWAPBear),
            'POC + Delta': (f.pocBottom && f.deltaPositive) || (f.pocTop && f.deltaNegative),
            'POC + Stacking': (f.pocBottom && f.stackingBuy) || (f.pocTop && f.stackingSell)
        };

        for (const cName in comboChecks) {
            if (comboChecks[cName]) {
                combos[cName].total++;
                if (res === 'WIN') combos[cName].wins++;
                else if (res === 'LOSS') combos[cName].losses++;
                else if (res === 'DRAW') combos[cName].draws++;
            }
        }
    }

    // 3. Ranking Dinâmico (ETAPA 4) & Correlação de Peso Atual (ETAPA 6)
    const ranking = [];
    const weightAudit = [];

    for (const factor of factorList) {
        const wrNum = calcWR(stats[factor].wins, stats[factor].total);
        stats[factor].winRate = wrNum;
        stats[factor].classification = _classifyFactorWR(wrNum);

        if (stats[factor].total > 0) {
            ranking.push({
                factor: factor,
                winRate: wrNum,
                total: stats[factor].total,
                wins: stats[factor].wins,
                losses: stats[factor].losses,
                classification: stats[factor].classification
            });

            const weight = CURRENT_FACTOR_WEIGHTS[factor] || 20;
            const discrepancy = Number((wrNum - weight).toFixed(1));
            weightAudit.push({
                factor: factor,
                currentScoreWeight: weight,
                realWinRate: wrNum,
                discrepancy: (discrepancy > 0 ? '+' : '') + discrepancy,
                classification: stats[factor].classification
            });
        }
    }

    // Ordenação decrescente por WinRate
    ranking.sort((a, b) => b.winRate - a.winRate);
    weightAudit.sort((a, b) => b.realWinRate - a.realWinRate);

    for (const cName in combos) {
        const cWR = calcWR(combos[cName].wins, combos[cName].total);
        combos[cName].winRate = cWR.toFixed(1) + '%';
        combos[cName].classification = _classifyFactorWR(cWR);
    }

    window._factorStats = stats;
    window._confluenceRanking = ranking;
    window._comboStats = combos;
    window._weightAudit = weightAudit;
}

// Avaliação automática de Fatores na próxima vela (OS #004 - ETAPA 2)
function _evaluatePendingFactorSignals(data) {
    if (!window._factorAuditLog || window._factorAuditLog.length === 0 || !data || data.length < 2) return;
    let hasUpdates = false;

    for (let s = 0; s < window._factorAuditLog.length; s++) {
        const item = window._factorAuditLog[s];
        if (!item || item.result !== null) continue;

        const signalTime = item.signalCandleTime;
        if (!signalTime) continue;

        for (let i = 1; i < data.length; i++) {
            const cd = data[i];
            if (!cd || cd.time == null || cd.close == null) continue;

            if (cd.time > signalTime) {
                const closeNext = Number(cd.close);
                const entryPrice = item.currentClose;
                let outcome = 'DRAW';

                if (item.signalDirection === 'CALL') {
                    if (closeNext > entryPrice) outcome = 'WIN';
                    else if (closeNext < entryPrice) outcome = 'LOSS';
                    else outcome = 'DRAW';
                } else if (item.signalDirection === 'PUT') {
                    if (closeNext < entryPrice) outcome = 'WIN';
                    else if (closeNext > entryPrice) outcome = 'LOSS';
                    else outcome = 'DRAW';
                }

                item.result = outcome;
                item.closeNext = closeNext;
                hasUpdates = true;
                break;
            }
        }
    }

    if (hasUpdates) {
        _recalcFactorAudit();
    }
}

// Exportador global de Confluências e Eficiência (OS #004 - ETAPA 8)
window.exportFactorAudit = function() {
    _recalcFactorAudit();
    const resultado = {
        factorStats: window._factorStats,
        confluenceRanking: window._confluenceRanking,
        comboStats: window._comboStats,
        weightAudit: window._weightAudit,
        lastSignals: window._factorAuditLog.slice(-50)
    };
    console.log(JSON.stringify(resultado, null, 2));
    return resultado;
};

// =========================================================================
// // ORDEM DE SERVIÇO #005B: TIMING ENGINE AUDIT (SHADOW MODE) - ETAPAS 4, 6, 7, 8
// =========================================================================
// =========================================================================
// // ORDEM DE SERVIÇO #005B & #005C: TIMING INTELLIGENCE AUDIT V2 (ETAPAS 1 a 9)
// =========================================================================
function _recalcTimingAudit() {
    window._timingAudit = _createTimingBucket();
    const scoreBuckets = ['score70_79', 'score80_89', 'score90_94', 'score95_99'];
    window._scoreTimingStats = {
        score70_79: _createTimingBucket(),
        score80_89: _createTimingBucket(),
        score90_94: _createTimingBucket(),
        score95_99: _createTimingBucket()
    };
    window._scoreQualityAudit = {
        score70_79: { total: 0, wins: 0, losses: 0, wr: 0 },
        score80_89: { total: 0, wins: 0, losses: 0, wr: 0 },
        score90_94: { total: 0, wins: 0, losses: 0, wr: 0 },
        score95_99: { total: 0, wins: 0, losses: 0, wr: 0 }
    };
    const comboKeys = ['Stack+VWAP', 'Stack+Delta', 'TugOfWar', 'Iceberg', 'Trap', 'POC'];
    window._comboTimingAudit = {
        'Stack+VWAP': _createTimingBucket(),
        'Stack+Delta': _createTimingBucket(),
        'TugOfWar': _createTimingBucket(),
        'Iceberg': _createTimingBucket(),
        'Trap': _createTimingBucket(),
        'POC': _createTimingBucket()
    };
    window._noiseAudit = {
        totalLosses: 0,
        noiseLosses: 0,
        directionalLosses: 0,
        noiseLossPct: 0,
        score70_79: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 },
        score80_89: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 },
        score90_94: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 },
        score95_99: { totalLosses: 0, noiseLosses: 0, directionalLosses: 0, noiseLossPct: 0 }
    };

    const calcWR = (w, t) => t > 0 ? Number(((w / t) * 100).toFixed(1)) : 0;

    if (window._timingSignalLog) {
        for (let i = 0; i < window._timingSignalLog.length; i++) {
            const s = window._timingSignalLog[i];
            if (!s || s.result === null) continue;

            const k = 'sec' + s.entrySecond;
            const sb = s.scoreBucket || _getScoreBucket(s.signalScore);
            const isWin = (s.result === 'WIN');
            const isLoss = (s.result === 'LOSS');

            // 1. Timing Audit Global
            if (window._timingAudit[k]) {
                window._timingAudit[k].total++;
                if (isWin) window._timingAudit[k].wins++;
                else if (isLoss) window._timingAudit[k].losses++;
                window._timingAudit[k].wr = calcWR(window._timingAudit[k].wins, window._timingAudit[k].total);
            }

            // 2. Score Timing Stats (ETAPA 1 & 2)
            if (window._scoreTimingStats[sb] && window._scoreTimingStats[sb][k]) {
                window._scoreTimingStats[sb][k].total++;
                if (isWin) window._scoreTimingStats[sb][k].wins++;
                else if (isLoss) window._scoreTimingStats[sb][k].losses++;
                window._scoreTimingStats[sb][k].wr = calcWR(window._scoreTimingStats[sb][k].wins, window._scoreTimingStats[sb][k].total);
            }

            // 3. Score Quality Audit (ETAPA 4: Overfitting Audit)
            if (window._scoreQualityAudit[sb]) {
                window._scoreQualityAudit[sb].total++;
                if (isWin) window._scoreQualityAudit[sb].wins++;
                else if (isLoss) window._scoreQualityAudit[sb].losses++;
                window._scoreQualityAudit[sb].wr = calcWR(window._scoreQualityAudit[sb].wins, window._scoreQualityAudit[sb].total);
            }

            // 4. Combo Timing Audit (ETAPA 5)
            if (s.combos) {
                comboKeys.forEach(ck => {
                    if (s.combos[ck] && window._comboTimingAudit[ck] && window._comboTimingAudit[ck][k]) {
                        window._comboTimingAudit[ck][k].total++;
                        if (isWin) window._comboTimingAudit[ck][k].wins++;
                        else if (isLoss) window._comboTimingAudit[ck][k].losses++;
                        window._comboTimingAudit[ck][k].wr = calcWR(window._comboTimingAudit[ck][k].wins, window._comboTimingAudit[ck][k].total);
                    }
                });
            }

            // 5. Segmentação de Ruído por Score (ETAPA 3)
            if (isLoss) {
                window._noiseAudit.totalLosses++;
                if (s.lostByNoise) window._noiseAudit.noiseLosses++;
                else window._noiseAudit.directionalLosses++;

                if (window._noiseAudit[sb]) {
                    window._noiseAudit[sb].totalLosses++;
                    if (s.lostByNoise) window._noiseAudit[sb].noiseLosses++;
                    else window._noiseAudit[sb].directionalLosses++;
                    window._noiseAudit[sb].noiseLossPct = calcWR(window._noiseAudit[sb].noiseLosses, window._noiseAudit[sb].totalLosses);
                }
            }
        }
        window._noiseAudit.noiseLossPct = calcWR(window._noiseAudit.noiseLosses, window._noiseAudit.totalLosses);
    }

    // ETAPA 6 & 7: Simulação Shadow por Score e Winner Delta
    let total52 = 0, wins52 = 0;
    let tot53 = 0, wins53 = 0;
    let tot54 = 0, wins54 = 0;
    let tot55 = 0, wins55 = 0;
    let tot56 = 0, wins56 = 0;
    let tot57 = 0, wins57 = 0;

    const byScoreVirtual = {
        score70_79: { t52: 0, w52: 0, t55: 0, w55: 0, t56: 0, w56: 0 },
        score80_89: { t52: 0, w52: 0, t55: 0, w55: 0, t56: 0, w56: 0 },
        score90_94: { t52: 0, w52: 0, t55: 0, w55: 0, t56: 0, w56: 0 },
        score95_99: { t52: 0, w52: 0, t55: 0, w55: 0, t56: 0, w56: 0 }
    };

    if (window._virtualTimingAudit) {
        for (let v = 0; v < window._virtualTimingAudit.length; v++) {
            const vi = window._virtualTimingAudit[v];
            if (!vi || vi.virtual53 === null) continue;
            const sb = vi.scoreBucket || _getScoreBucket(vi.signalScore);

            if (vi.real52 !== null) {
                total52++;
                if (vi.real52 === 'WIN') wins52++;
                if (byScoreVirtual[sb]) {
                    byScoreVirtual[sb].t52++;
                    if (vi.real52 === 'WIN') byScoreVirtual[sb].w52++;
                }
            }
            if (vi.virtual53 !== null) { tot53++; if (vi.virtual53 === 'WIN') wins53++; }
            if (vi.virtual54 !== null) { tot54++; if (vi.virtual54 === 'WIN') wins54++; }
            if (vi.virtual55 !== null) {
                tot55++;
                if (vi.virtual55 === 'WIN') wins55++;
                if (byScoreVirtual[sb]) {
                    byScoreVirtual[sb].t55++;
                    if (vi.virtual55 === 'WIN') byScoreVirtual[sb].w55++;
                }
            }
            if (vi.virtual56 !== null) {
                tot56++;
                if (vi.virtual56 === 'WIN') wins56++;
                if (byScoreVirtual[sb]) {
                    byScoreVirtual[sb].t56++;
                    if (vi.virtual56 === 'WIN') byScoreVirtual[sb].w56++;
                }
            }
            if (vi.virtual57 !== null) { tot57++; if (vi.virtual57 === 'WIN') wins57++; }
        }
    }

    window._timingComparison = {
        real52WR: calcWR(wins52, total52),
        virtual53WR: calcWR(wins53, tot53),
        virtual54WR: calcWR(wins54, tot54),
        virtual55WR: calcWR(wins55, tot55),
        virtual56WR: calcWR(wins56, tot56),
        virtual57WR: calcWR(wins57, tot57)
    };

    const r52Global = window._timingComparison.real52WR;
    const v55Global = window._timingComparison.virtual55WR;
    const v56Global = window._timingComparison.virtual56WR;

    window._timingEdge = {
        global: {
            real52: r52Global,
            virtual55: v55Global,
            edge55: Number((v55Global - r52Global).toFixed(1)),
            virtual56: v56Global,
            edge56: Number((v56Global - r52Global).toFixed(1)),
            sampleCount: total52
        },
        byScore: {},
        approvalRecommendation: ''
    };

    let bestScoreBucket = null;
    let bestEdge = -999;
    let meetsApprovalCriteria = false;

    scoreBuckets.forEach(sb => {
        const bs = byScoreVirtual[sb];
        const r52 = calcWR(bs.w52, bs.t52);
        const v55 = calcWR(bs.w55, bs.t55);
        const v56 = calcWR(bs.w56, bs.t56);
        const e55 = Number((v55 - r52).toFixed(1));
        const e56 = Number((v56 - r52).toFixed(1));
        window._timingEdge.byScore[sb] = {
            real52: r52,
            virtual55: v55,
            edge55: e55,
            virtual56: v56,
            edge56: e56,
            sampleCount: bs.t52
        };

        const maxE = Math.max(e55, e56);
        if (bs.t52 >= 100 && maxE >= 5.0) {
            meetsApprovalCriteria = true;
            if (maxE > bestEdge) {
                bestEdge = maxE;
                bestScoreBucket = sb;
            }
        }
    });

    // ETAPA 8: Critério de Aprovação da OS #005C
    if (total52 < 100) {
        window._timingEdge.approvalRecommendation = `Aguardando amostragem mínima de 100 sinais no Shadow Mode (atual: ${total52}/100)`;
    } else if (meetsApprovalCriteria) {
        window._timingEdge.approvalRecommendation = `✓ RECOMENDADA APROVAÇÃO DA OS #006: Edge temporal de +${bestEdge}% comprovado na faixa ${bestScoreBucket} com amostra robusta (>=100 sinais)`;
    } else {
        window._timingEdge.approvalRecommendation = `REPROVADA: O ganho temporal não atingiu os 5 pontos percentuais dentro da mesma faixa de score`;
    }
}

// Avaliação automática de Sinais Reais e Virtuais na próxima vela (OS #005B - ETAPA 4)
function _evaluatePendingTimingSignals(data) {
    if (!data || data.length < 2) return;
    let hasUpdates = false;

    // Avaliação dos sinais reais registrados em window._timingSignalLog
    if (window._timingSignalLog && window._timingSignalLog.length > 0) {
        for (let s = 0; s < window._timingSignalLog.length; s++) {
            const item = window._timingSignalLog[s];
            if (!item || item.result !== null) continue;

            const signalTime = item.signalCandleTime;
            if (!signalTime) continue;

            for (let i = 1; i < data.length; i++) {
                const cd = data[i];
                if (!cd || cd.time == null || cd.close == null) continue;

                if (cd.time > signalTime) {
                    const closeNext = Number(cd.close);
                    const entryPrice = item.entryPrice;
                    let outcome = 'DRAW';

                    if (item.signalDirection === 'CALL') {
                        if (closeNext > entryPrice) outcome = 'WIN';
                        else if (closeNext < entryPrice) outcome = 'LOSS';
                        else outcome = 'DRAW';
                    } else if (item.signalDirection === 'PUT') {
                        if (closeNext < entryPrice) outcome = 'WIN';
                        else if (closeNext > entryPrice) outcome = 'LOSS';
                        else outcome = 'DRAW';
                    }

                    item.result = outcome;
                    item.closeNext = closeNext;
                    const mult = item.pipMultiplier || 100000;
                    const diff = Number(((closeNext - entryPrice) * mult).toFixed(2));
                    item.pipsDiff = diff;
                    item.lostByNoise = (outcome === 'LOSS' && Math.abs(diff) <= 0.05);
                    hasUpdates = true;
                    break;
                }
            }
        }
    }

    // Avaliação dos testes virtuais em shadow mode (53..57 vs 52)
    if (window._virtualTimingAudit && window._virtualTimingAudit.length > 0) {
        for (let v = 0; v < window._virtualTimingAudit.length; v++) {
            const vItem = window._virtualTimingAudit[v];
            if (!vItem || vItem.virtual53 !== null) continue;

            const signalTime = vItem.signalCandleTime;
            if (!signalTime) continue;

            for (let i = 1; i < data.length; i++) {
                const cd = data[i];
                if (!cd || cd.time == null || cd.close == null) continue;

                if (cd.time > signalTime) {
                    const closeNext = Number(cd.close);
                    const dir = vItem.signalDirection;

                    // Preenche lacunas de preços virtuais com o último preço conhecido
                    let lastP = vItem.entryPrice52 || (vItem.prices && vItem.prices[52]) || closeNext;
                    for (let sec = 53; sec <= 57; sec++) {
                        if (!vItem.prices[sec]) {
                            vItem.prices[sec] = lastP;
                        } else {
                            lastP = vItem.prices[sec];
                        }
                    }

                    // Resultado Real 52
                    const p52 = vItem.prices[52] || vItem.entryPrice52;
                    vItem.real52 = (dir === 'CALL') ? (closeNext > p52 ? 'WIN' : (closeNext < p52 ? 'LOSS' : 'DRAW'))
                                                    : (closeNext < p52 ? 'WIN' : (closeNext > p52 ? 'LOSS' : 'DRAW'));

                    // Resultados Virtuais 53..57
                    for (let sec = 53; sec <= 57; sec++) {
                        const pSec = vItem.prices[sec];
                        vItem['virtual' + sec] = (dir === 'CALL') ? (closeNext > pSec ? 'WIN' : (closeNext < pSec ? 'LOSS' : 'DRAW'))
                                                                  : (closeNext < pSec ? 'WIN' : (closeNext > pSec ? 'LOSS' : 'DRAW'));
                    }

                    hasUpdates = true;
                    break;
                }
            }
        }
    }

    if (hasUpdates) {
        _recalcTimingAudit();
    }
}

// =========================================================================
// // OS #006: PROTECTED ENTRY ENGINE - FUNÇÕES DO SHADOW MODE
// =========================================================================

/**
 * ETAPA 7: Desfecho de um cenário simulado (entrada -> fechamento da vela N+1).
 * Nunca executa ordem: apenas classifica WIN / LOSS / DRAW.
 */
function _protectedOutcome(direction, entryPrice, exitPrice) {
    if (entryPrice == null || exitPrice == null) return null;
    const entry = Number(entryPrice);
    const exit = Number(exitPrice);
    if (!isFinite(entry) || !isFinite(exit)) return null;
    if (exit === entry) return 'DRAW';
    if (direction === 'CALL') return exit > entry ? 'WIN' : 'LOSS';
    return exit < entry ? 'WIN' : 'LOSS';
}

/**
 * ETAPA 2: Snapshot do sinal original no instante do disparo.
 * Cria um candidato sombra; a operação real permanece 100% intocada.
 */
function _createProtectedCandidate(s) {
    const pocShift = (s.pocCurr !== null && s.pocPrev !== null)
        ? (s.pocCurr > s.pocPrev ? 'SHIFT_UP' : (s.pocCurr < s.pocPrev ? 'SHIFT_DOWN' : 'FLAT'))
        : 'UNKNOWN';

    const candidate = {
        signalId: 'PE-' + Date.now() + '-' + (++_protectedSignalSeq),
        timestamp: new Date().toISOString(),
        createdAtMs: Date.now(),
        direction: s.direction,
        score: s.score,
        signalPrice: s.price,
        candleNClose: s.price,
        candleNTime: s.candleId,
        candleNTimeRaw: s.candleTime,
        deltaN: s.delta,
        buyPctN: s.buyPct,
        sellPctN: s.sellPct,
        stackingBuyN: s.stackBuy,
        stackingSellN: s.stackSell,
        pocContext: s.pocZone + ' / ' + pocShift,
        pocZone: s.pocZone,
        vwapSide: s.vwapSide,
        vwapDistancePips: s.vwapDiffPips,
        pipMultiplier: s.pipMultiplier || 100000,
        combos: s.combos,
        status: 'WAITING_OPEN',
        observation: {
            candleTime: null,
            startMs: null,
            samples: 0,
            elapsedSec: 0,
            aligned: { delta: 0, stacking: 0, vwap: 0, dom: 0 },
            lastAligned: 0,
            lastOpposed: 0,
            minPrice: null,
            maxPrice: null,
            series: []
        },
        persistenceScore: null,
        persistenceClass: null,
        persistenceDetail: null,
        protectedPrice: null,
        entryAdvantage: null,
        entryAdvantagePips: null,
        resultOriginal: null,
        resultProtected: null,
        closeNext: null
    };

    window._protectedEntryAudit.push(candidate);
    if (window._protectedEntryAudit.length > PROTECTED_ENTRY_FIFO) {
        window._protectedEntryAudit.shift(); // FIFO 1000
    }
    return candidate;
}

/**
 * Tempo decorrido (s) desde a abertura da vela N+1.
 * Usa o relógio da vela quando disponível e cai para o relógio de parede.
 */
function _protectedElapsedSeconds(candidate, nowMs) {
    const t = candidate.observation.candleTime;
    if (typeof t === 'number' && isFinite(t)) {
        const openMs = t > 1e12 ? t : t * 1000; // aceita segundos ou milissegundos
        const diff = (nowMs - openMs) / 1000;
        if (diff >= -2 && diff <= 120) return Math.max(0, diff);
    }
    return Math.max(0, (nowMs - (candidate.observation.startMs || nowMs)) / 1000);
}

/**
 * ETAPA 3: Registro de uma amostra da janela (preço, delta, buyPct, stacking, VWAP, DOM).
 */
function _recordProtectedSample(candidate, s, elapsedSec) {
    const dir = candidate.direction;
    const obs = candidate.observation;

    const deltaAligned = dir === 'CALL' ? s.delta > 0 : s.delta < 0;
    const deltaOpposed = dir === 'CALL' ? s.delta < 0 : s.delta > 0;
    const stackAligned = dir === 'CALL' ? !!s.stackBuy : !!s.stackSell;
    const stackOpposed = dir === 'CALL' ? !!s.stackSell : !!s.stackBuy;
    const vwapAligned = dir === 'CALL' ? s.price > s.vwap : s.price < s.vwap;
    const vwapOpposed = dir === 'CALL' ? s.price < s.vwap : s.price > s.vwap;
    const domAligned = dir === 'CALL' ? s.buyPct > 50 : s.buyPct < 50;
    const domOpposed = dir === 'CALL' ? s.buyPct < 50 : s.buyPct > 50;

    obs.aligned.delta += deltaAligned ? 1 : 0;
    obs.aligned.stacking += stackAligned ? 1 : 0;
    obs.aligned.vwap += vwapAligned ? 1 : 0;
    obs.aligned.dom += domAligned ? 1 : 0;

    // "Direção não virou": última amostra ainda com mais fatores a favor do que contra
    obs.lastAligned = (deltaAligned ? 1 : 0) + (stackAligned ? 1 : 0) + (vwapAligned ? 1 : 0) + (domAligned ? 1 : 0);
    obs.lastOpposed = (deltaOpposed ? 1 : 0) + (stackOpposed ? 1 : 0) + (vwapOpposed ? 1 : 0) + (domOpposed ? 1 : 0);

    obs.samples++;
    obs.elapsedSec = elapsedSec;
    obs.minPrice = (obs.minPrice === null) ? s.price : Math.min(obs.minPrice, s.price);
    obs.maxPrice = (obs.maxPrice === null) ? s.price : Math.max(obs.maxPrice, s.price);

    // Série contínua (1 amostra/segundo, máximo 20) para auditoria posterior
    const last = obs.series[obs.series.length - 1];
    if (!last || (elapsedSec - last.s) >= 1) {
        if (obs.series.length < PROTECTED_ENTRY_WINDOW_SEC) {
            obs.series.push({
                s: +elapsedSec.toFixed(1),
                p: s.price,
                d: s.delta,
                b: s.buyPct,
                sb: s.stackBuy ? 1 : 0,
                ss: s.stackSell ? 1 : 0,
                v: vwapAligned ? 1 : 0
            });
        }
    }
}

/**
 * ETAPAS 4, 5, 6 e 9: Fecha a janela de 20s e consolida o candidato protegido.
 */
function _finalizeProtectedObservation(candidate) {
    const obs = candidate.observation;
    const n = obs.samples || 0;
    const ratio = (k) => (n > 0 ? obs.aligned[k] / n : 0);

    const rDelta = ratio('delta');
    const rStack = ratio('stacking');
    const rVwap = ratio('vwap');
    const rDom = ratio('dom');

    // ETAPA 4: Persistence Score (0 a 100)
    let score = 0;
    if (rDelta >= PROTECTED_PERSISTENCE_THRESHOLD) score += 25; // Delta persistiu
    if (rStack >= PROTECTED_PERSISTENCE_THRESHOLD) score += 25; // Stacking persistiu
    if (rVwap >= PROTECTED_PERSISTENCE_THRESHOLD) score += 20;  // VWAP persistiu
    if (rDom >= PROTECTED_PERSISTENCE_THRESHOLD) score += 20;   // DOM persistiu
    const directionNotFlipped = n > 0 && obs.lastAligned >= obs.lastOpposed;
    if (directionNotFlipped) score += 10;                        // Direção não virou

    candidate.persistenceScore = score;
    candidate.persistenceClass = _classifyProtectedPersistence(score);
    candidate.persistenceDetail = {
        samples: n,
        deltaPct: +(rDelta * 100).toFixed(1),
        stackingPct: +(rStack * 100).toFixed(1),
        vwapPct: +(rVwap * 100).toFixed(1),
        domPct: +(rDom * 100).toFixed(1),
        directionNotFlipped: directionNotFlipped,
        windowSec: +Number(obs.elapsedSec || 0).toFixed(1)
    };

    // ETAPAS 5 e 6: Taxa protegida e Entry Advantage
    if (n > 0 && obs.minPrice !== null && obs.maxPrice !== null) {
        candidate.protectedPrice = (candidate.direction === 'CALL') ? obs.minPrice : obs.maxPrice;
        const rawAdvantage = (candidate.direction === 'CALL')
            ? (candidate.signalPrice - candidate.protectedPrice)
            : (candidate.protectedPrice - candidate.signalPrice);
        candidate.entryAdvantage = +rawAdvantage.toFixed(6);
        candidate.entryAdvantagePips = +(rawAdvantage * (candidate.pipMultiplier || 100000)).toFixed(2);
    }

    candidate.status = 'AWAITING_CLOSE';
}

/**
 * ETAPA 3: Amostragem da janela protegida (0s..20s da vela N+1).
 * Chamada a cada render do HUD, sem nenhum efeito operacional.
 */
function _sampleProtectedEntryWindow(s) {
    const log = window._protectedEntryAudit;
    if (!log || log.length === 0) return;

    const nowMs = Date.now();
    const lookback = Math.min(log.length, 8);

    for (let i = log.length - 1; i >= log.length - lookback; i--) {
        const c = log[i];
        if (!c) continue;

        if (c.status === 'WAITING_OPEN') {
            // Anti-leak: candidato cuja vela N+1 nunca abriu é descartado após 3 minutos
            if (nowMs - c.createdAtMs > 180000) {
                c.status = 'EXPIRED';
                continue;
            }
            const opened = (s.candleTime != null && c.candleNTimeRaw != null && s.candleTime > c.candleNTimeRaw);
            if (!opened) continue;
            c.status = 'OBSERVING';
            c.observation.candleTime = s.candleTime;
            c.observation.startMs = nowMs;
            c.observation.samples = 0;
        }

        if (c.status !== 'OBSERVING') continue;

        // Vela N+1 fechou (ou o ativo mudou): finaliza com as amostras coletadas
        if (s.candleTime !== c.observation.candleTime) {
            _finalizeProtectedObservation(c);
            continue;
        }

        const elapsedSec = _protectedElapsedSeconds(c, nowMs);
        if (elapsedSec > PROTECTED_ENTRY_WINDOW_SEC) {
            _finalizeProtectedObservation(c);
            continue;
        }

        _recordProtectedSample(c, s, elapsedSec);
    }
}

/**
 * ETAPA 7: Simulação paralela. Compara entrada real (signalPrice)
 * contra entrada sombra (protectedPrice) no fechamento da vela N+1.
 */
function _evaluatePendingProtectedSignals(data) {
    if (!data || data.length < 2) return;
    const log = window._protectedEntryAudit;
    if (!log || log.length === 0) return;

    let hasUpdates = false;

    for (let k = 0; k < log.length; k++) {
        const c = log[k];
        if (!c || c.resultOriginal !== null) continue;
        if (c.status !== 'AWAITING_CLOSE') continue;

        const signalTime = c.candleNTimeRaw;
        if (signalTime == null) continue;

        for (let i = 1; i < data.length; i++) {
            const cd = data[i];
            if (!cd || cd.time == null || cd.close == null) continue;
            if (cd.time > signalTime) {
                const closeNext = Number(cd.close);
                c.closeNext = closeNext;
                c.resultOriginal = _protectedOutcome(c.direction, c.signalPrice, closeNext);
                c.resultProtected = _protectedOutcome(c.direction, c.protectedPrice, closeNext);
                c.status = 'EVALUATED';
                hasUpdates = true;
                break;
            }
        }
    }

    if (hasUpdates) {
        _recalcProtectedEntryAudit();
    }
}

/**
 * ETAPAS 8, 9 e 10: Consolida Tax Conversion, Persistence Classification e Combos.
 */
function _recalcProtectedEntryAudit() {
    const log = window._protectedEntryAudit || [];
    const tax = _createTaxConversionAudit();
    const combos = _createProtectedComboStats();
    const persist = _createPersistenceStats();

    let evaluated = 0;
    let originalWins = 0, originalLosses = 0, originalDraws = 0;
    let protectedWins = 0, protectedLosses = 0, protectedDraws = 0;
    let advantageSum = 0, advantageCount = 0;
    let persistenceSum = 0, persistenceCount = 0;

    for (let i = 0; i < log.length; i++) {
        const c = log[i];
        if (!c || !c.resultOriginal || !c.resultProtected) continue;
        evaluated++;

        if (c.resultOriginal === 'WIN') originalWins++;
        else if (c.resultOriginal === 'LOSS') originalLosses++;
        else originalDraws++;

        if (c.resultProtected === 'WIN') protectedWins++;
        else if (c.resultProtected === 'LOSS') protectedLosses++;
        else protectedDraws++;

        // ETAPA 8: Tax Conversion Audit
        if (c.resultOriginal === 'LOSS' && c.resultProtected === 'WIN') tax.lossesTurnedWins++;
        else if (c.resultOriginal === 'WIN' && c.resultProtected === 'LOSS') tax.winsTurnedLosses++;
        else if (c.resultOriginal === 'WIN' && c.resultProtected === 'WIN') tax.unchangedWins++;
        else if (c.resultOriginal === 'LOSS' && c.resultProtected === 'LOSS') tax.unchangedLosses++;
        else tax.unchangedDraws++;

        const adv = Number(c.entryAdvantage) || 0;
        advantageSum += adv;
        advantageCount++;

        const pScore = Number(c.persistenceScore);
        if (c.persistenceScore != null && isFinite(pScore)) {
            persistenceSum += pScore;
            persistenceCount++;
        }

        // ETAPA 9: Persistence Classification
        const cls = c.persistenceClass;
        if (cls && persist[cls]) {
            const b = persist[cls];
            b.total++;
            b.persistenceSum += isFinite(pScore) ? pScore : 0;
            b.advantageSum += adv;
            if (c.resultOriginal === 'WIN') b.originalWins++;
            if (c.resultOriginal === 'LOSS') b.originalLosses++;
            if (c.resultProtected === 'WIN') b.protectedWins++;
            if (c.resultOriginal === 'LOSS' && c.resultProtected === 'WIN') b.convertedLosses++;
        }

        // ETAPA 10: Auditoria por Confluência
        if (c.combos) {
            for (const key in combos) {
                if (!Object.prototype.hasOwnProperty.call(combos, key)) continue;
                if (!c.combos[key]) continue;
                const cb = combos[key];
                cb.total++;
                cb.persistenceSum += isFinite(pScore) ? pScore : 0;
                cb.advantageSum += adv;
                if (c.resultOriginal === 'LOSS') {
                    cb.originalLosses++;
                    if (c.resultProtected === 'WIN') cb.convertedLosses++;
                }
            }
        }
    }

    const pct = (a, b) => (b > 0 ? +((a / b) * 100).toFixed(1) : 0);

    tax.lossToWinConversionPct = pct(tax.lossesTurnedWins, originalLosses);
    tax.winToLossDegradationPct = pct(tax.winsTurnedLosses, originalWins);

    for (const key in combos) {
        const cb = combos[key];
        cb.avgPersistence = cb.total > 0 ? +(cb.persistenceSum / cb.total).toFixed(1) : 0;
        cb.avgAdvantage = cb.total > 0 ? +(cb.advantageSum / cb.total).toFixed(4) : 0;
        cb.conversionPct = pct(cb.convertedLosses, cb.originalLosses);
    }

    ['ELITE', 'FORTE', 'FRACA'].forEach((k) => {
        const b = persist[k];
        b.originalWR = pct(b.originalWins, b.total);
        b.protectedWR = pct(b.protectedWins, b.total);
        b.avgPersistence = b.total > 0 ? +(b.persistenceSum / b.total).toFixed(1) : 0;
        b.avgAdvantage = b.total > 0 ? +(b.advantageSum / b.total).toFixed(4) : 0;
    });

    persist.totalEvaluated = evaluated;
    persist.avgPersistence = persistenceCount > 0 ? +(persistenceSum / persistenceCount).toFixed(1) : 0;
    persist.avgAdvantage = advantageCount > 0 ? +(advantageSum / advantageCount).toFixed(4) : 0;
    persist.avgEntryAdvantage = persist.avgAdvantage;

    // Best / Worst combo: prioriza conversão de losses, desempata por persistência
    let bestCombo = null;
    let worstCombo = null;
    for (const key in combos) {
        const cb = combos[key];
        if (cb.total === 0) continue;
        if (!bestCombo
            || cb.conversionPct > bestCombo.conversionPct
            || (cb.conversionPct === bestCombo.conversionPct && cb.avgPersistence > bestCombo.avgPersistence)) {
            bestCombo = cb;
        }
        if (!worstCombo
            || cb.conversionPct < worstCombo.conversionPct
            || (cb.conversionPct === worstCombo.conversionPct && cb.avgPersistence < worstCombo.avgPersistence)) {
            worstCombo = cb;
        }
    }

    window._taxConversionAudit = tax;
    window._protectedComboStats = combos;
    window._persistenceStats = persist;

    // CRITÉRIO DE APROVAÇÃO DA OS #006
    const eliteEdgePp = +(persist.ELITE.protectedWR - persist.FRACA.protectedWR).toFixed(1);
    const criteria = {
        rule1_sample200: evaluated >= 200,
        rule2_conversion10: tax.lossToWinConversionPct >= 10,
        rule3_advantage005: persist.avgAdvantage > 0.05,
        rule4_persistence8pp: (persist.ELITE.total > 0 && persist.FRACA.total > 0) ? eliteEdgePp >= 8 : false
    };

    window._protectedEntrySummary = {
        evaluated: evaluated,
        originalWins: originalWins,
        originalLosses: originalLosses,
        originalDraws: originalDraws,
        protectedWins: protectedWins,
        protectedLosses: protectedLosses,
        protectedDraws: protectedDraws,
        originalWR: pct(originalWins, evaluated),
        protectedWR: pct(protectedWins, evaluated),
        avgPersistence: persist.avgPersistence,
        avgEntryAdvantage: persist.avgAdvantage,
        eliteEdgePp: eliteEdgePp,
        bestCombo: bestCombo ? bestCombo.combo : null,
        worstCombo: worstCombo ? worstCombo.combo : null,
        criteria: criteria,
        approved: criteria.rule1_sample200 && criteria.rule2_conversion10 && criteria.rule3_advantage005 && criteria.rule4_persistence8pp
    };

    // Espelho para o dashboard PROTECTED ENTRY LAB (backtest.html)
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem('vamod_protected_entry_audit', JSON.stringify({
                generatedAt: new Date().toISOString(),
                summary: window._protectedEntrySummary,
                taxConversionAudit: tax,
                protectedComboStats: combos,
                persistenceStats: persist,
                lastSignals: log.filter(x => x && x.resultOriginal).slice(-50)
            }));
        }
    } catch (e) {
        // Quota excedida: a auditoria em memória permanece válida
    }

    return window._protectedEntrySummary;
}

// ETAPA 12: Exportador oficial do Protected Entry Audit (OS #006)
window._recalcProtectedEntryAudit = _recalcProtectedEntryAudit;
window._evaluatePendingProtectedSignals = _evaluatePendingProtectedSignals;
window.exportProtectedEntryAudit = function () {
    _recalcProtectedEntryAudit();
    const resultado = {
        protectedEntryAudit: window._protectedEntryAudit,
        taxConversionAudit: window._taxConversionAudit,
        protectedComboStats: window._protectedComboStats,
        persistenceStats: window._persistenceStats,
        lastSignals: window._protectedEntryAudit ? window._protectedEntryAudit.slice(-50) : []
    };
    console.log(JSON.stringify(resultado, null, 2));
    return resultado;
};

// ETAPA 8: Exportador oficial do Timing Engine Audit (OS #005B)
window._recalcTimingAudit = _recalcTimingAudit;
window._evaluatePendingTimingSignals = _evaluatePendingTimingSignals;
window.exportTimingAudit = function() {
    _recalcTimingAudit();
    const resultado = {
        timingAudit: window._timingAudit,
        timingComparison: window._timingComparison,
        virtualTimingAudit: window._virtualTimingAudit,
        noiseAudit: window._noiseAudit,
        lastSignals: window._timingSignalLog ? window._timingSignalLog.slice(-50) : []
    };
    console.log(JSON.stringify(resultado, null, 2));
    return resultado;
};

// OS #005C: ETAPA 9 - Exportador Oficial do Timing Intelligence Audit V2
window.exportTimingIntelligence = function() {
    _recalcTimingAudit();
    const resultado = {
        timingAudit: window._timingAudit,
        scoreTimingStats: window._scoreTimingStats,
        scoreQualityAudit: window._scoreQualityAudit,
        comboTimingAudit: window._comboTimingAudit,
        timingEdge: window._timingEdge,
        noiseAudit: window._noiseAudit
    };
    console.log(JSON.stringify(resultado, null, 2));
    return resultado;
};

// Hidratação opcional assíncrona do histórico a partir do backend
if (typeof window !== 'undefined' && typeof fetch === 'function') {
    fetch('/api/simulations')
        .then(r => r.json())
        .then(data => {
            if (data && Array.isArray(data.history) && window._timingSignalLog.length === 0) {
                data.history.forEach(sim => {
                    if (sim.timing_sec != null && sim.result) {
                        const diff = typeof sim.pips_diff === 'number' ? sim.pips_diff : 0;
                        const reasonsStr = Array.isArray(sim.reasons) ? sim.reasons.join(' ') : '';
                        const combos = {
                            'Stack+VWAP': reasonsStr.includes('Stack+VWAP'),
                            'Stack+Delta': reasonsStr.includes('Stack+Delta'),
                            'TugOfWar': reasonsStr.includes('Tug-of-War'),
                            'Iceberg': reasonsStr.includes('Iceberg') || reasonsStr.includes('Absorção'),
                            'Trap': reasonsStr.includes('Trap'),
                            'POC': reasonsStr.includes('POC')
                        };
                        window._timingSignalLog.push({
                            timestamp: sim.timestamp ? new Date(sim.timestamp * 1000).toISOString() : new Date().toISOString(),
                            signalCandleTime: sim.candle_time,
                            signalDirection: sim.direction,
                            signalScore: sim.score,
                            scoreBucket: _getScoreBucket(sim.score),
                            combos: combos,
                            entrySecond: sim.timing_sec,
                            entryPrice: sim.entry_price,
                            result: sim.result,
                            pipsDiff: diff,
                            lostByNoise: (sim.result === 'LOSS' && Math.abs(diff) <= 0.05)
                        });
                    }
                });
                if (window._timingSignalLog.length > 1000) {
                    window._timingSignalLog = window._timingSignalLog.slice(-1000);
                }
                _recalcTimingAudit();
            }
        })
        .catch(() => {});
}
let _isAutoSniperOn = localStorage.getItem('vamod_auto_sniper') === '1';
let _sniperMode = localStorage.getItem('vamod_sniper_mode') || 'DEMO';
let _ultraSniperStrict = localStorage.getItem('vamod_ultra_sniper') !== '0'; // Ativo por padrão (Filtro estatístico rigoroso)
let _confluenceFilterOn = localStorage.getItem('vamod_confluence_filter') !== '0'; // Ativo por padrão (filtro de confluência obrigatório)

// Atalhos de teclado para controle instantâneo:
// A = Auto ON/OFF, M = Demo/Real, U = Ultra-Sniper Strict ON/OFF, ESC = Trava de Pânico
if (typeof window !== 'undefined' && !window._sniperKeysRegistered) {
    window._sniperKeysRegistered = true;
    window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        if (e.key === 'a' || e.key === 'A') {
            _isAutoSniperOn = !_isAutoSniperOn;
            localStorage.setItem('vamod_auto_sniper', _isAutoSniperOn ? '1' : '0');
            console.log(`[SNIPER HUD] Auto-Sniper: ${_isAutoSniperOn ? 'LIGADO' : 'DESLIGADO'}`);
        } else if (e.key === 'm' || e.key === 'M') {
            _sniperMode = (_sniperMode === 'DEMO') ? 'REAL' : 'DEMO';
            localStorage.setItem('vamod_sniper_mode', _sniperMode);
            console.log(`[SNIPER HUD] Modo de Operação: ${_sniperMode}`);
        } else if (e.key === 'u' || e.key === 'U') {
            _ultraSniperStrict = !_ultraSniperStrict;
            localStorage.setItem('vamod_ultra_sniper', _ultraSniperStrict ? '1' : '0');
            console.log(`[SNIPER HUD] Ultra-Sniper Strict (Horários Dourados + Timing 52s): ${_ultraSniperStrict ? 'ATIVADO' : 'DESATIVADO'}`);
        } else if (e.key === 'Escape') {
            _isAutoSniperOn = false;
            localStorage.setItem('vamod_auto_sniper', '0');
            console.warn('[SNIPER HUD] KILL SWITCH! Auto-Sniper DESLIGADO imediatamente.');
        }
    });
}

function getAudioContext() {
    if (!_audioCtx && (window.AudioContext || window.webkitAudioContext)) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        _audioCtx = new AudioCtor();
    }
    if (_audioCtx && _audioCtx.state === 'suspended') {
        // Tenta retomar; se falhar (sem gesto do usuario), o _unlockAudio cuida disso
        _audioCtx.resume().catch(() => {});
    }
    return _audioCtx;
}

/**
 * Toca um bip cibernético de confluência (uma vez por vela)
 */
function playSignalChime(direction) {
    try {
        const ctx = getAudioContext();
        if (!ctx) return;
        // Se ainda estiver suspenso, tenta retomar antes de tocar
        if (ctx.state === 'suspended') {
            ctx.resume().then(() => playSignalChime(direction)).catch(() => {});
            return;
        }

        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.connect(gain);
        gain.connect(ctx.destination);

        if (direction === 'CALL') {
            // Tom ascendente cristalino (880Hz -> 1320Hz)
            osc.frequency.setValueAtTime(880, now);
            osc.frequency.exponentialRampToValueAtTime(1320, now + 0.18);
        } else {
            // Tom descendente firme (660Hz -> 440Hz)
            osc.frequency.setValueAtTime(660, now);
            osc.frequency.exponentialRampToValueAtTime(440, now + 0.18);
        }

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.12, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

        osc.start(now);
        osc.stop(now + 0.30);
    } catch (e) {
        // Silencioso se o áudio do navegador estiver bloqueado
    }
}

/**
 * Renderiza o painel HUD de Sinais no Canvas
 */
function renderSignalHUD(ctx, canvas, data, candlesdata, odList, all_cd_info, domPanelX) {
    if (!data || !data[0] || !data[0].tick || data[0].tick.length === 0) return;

    // OS #002: Avalia automaticamente o resultado (WIN/LOSS/DRAW) de sinais em velas já fechadas
    _evaluatePendingVwapSignals(data);
    // OS #003: Avalia automaticamente o resultado de Icebergs em velas já fechadas
    _evaluatePendingIcebergSignals(data);
    // OS #004: Avalia automaticamente o resultado de Confluências em velas já fechadas
    _evaluatePendingFactorSignals(data);
    // OS #005B: Avalia automaticamente o resultado de Timing Real e Virtual (Shadow Mode)
    _evaluatePendingTimingSignals(data);
    // OS #006: Avalia automaticamente o resultado do cenário protegido (Shadow Mode)
    _evaluatePendingProtectedSignals(data);

    try {
        const currentClose = +data[0].tick[0].close;
        const currentOpen  = +data[0].open || currentClose;

        // 1. Cronômetro da Vela Atual e Horário UTC (Item 1 Corrigido)
        const now = new Date();
        const utcHour = now.getUTCHours();
        const isGoldenHour = [0, 1, 2, 16, 17, 18, 22].includes(utcHour);

        const currentSec = now.getSeconds();
        const isMicroTiming = (currentSec >= 55 && currentSec <= 57);
        const isEntryWindow = _ultraSniperStrict ? (isMicroTiming && isGoldenHour) : (currentSec >= 55 && currentSec <= 57);
        const isEarlyStage  = (currentSec < 55);
        const candleId = data[0].time || (now.getMinutes() + '_' + now.getHours());

        // 2. Análise dos Indicadores do DOM (odList)
        let buyVolTotal = 0;
        let sellVolTotal = 0;
        let hasIcebergBuy = false;
        let hasIcebergSell = false;
        let hasStackBuy = false;
        let hasStackSell = false;

        let hasManipBuy   = false; // MANIP▲ abaixo do preço (suporte oculto)
        let hasManipSell  = false; // MANIP▼ acima do preço (resistência oculta)
        let hasAbsBuy     = false; // ABS abaixo do preço (absorção compradora)
        let hasAbsSell    = false; // ABS acima do preço (absorção vendedora)
        let hasStackedBuyTag  = false; // STK▲ — stacked imbalance comprador
        let hasStackedSellTag = false; // STK▼ — stacked imbalance vendedor
        let hasPullNearPrice  = false; // PULL — cancelamento agressivo próximo ao preço

        if (odList && odList.length > 0) {
            for (const item of odList) {
                const b = Math.abs(item.buyVal || 0);
                const s = Math.abs(item.sellVal || 0);
                buyVolTotal += b;
                sellVolTotal += s;

                const lvPrice = parseFloat(item.price);
                if (item.isIceberg) {
                    if (lvPrice <= currentClose) hasIcebergBuy = true;
                    else hasIcebergSell = true;
                }
                if (item.deltaStack && item.deltaStack !== 0) {
                    if (item.deltaStack > 0 && lvPrice <= currentClose) hasStackBuy = true;
                    if (item.deltaStack < 0 && lvPrice >= currentClose) hasStackSell = true;
                }

                // === DOM EVENT TAGS — integração direta com o score ===
                // MANIP usa startsWith para capturar MANIP▲▲ e MANIP▲▲▲ (persistence scaling)
                const _itg = item.tag || '';
                if (_itg.startsWith('MANIP▲') && lvPrice <= currentClose) hasManipBuy   = true;
                if (_itg.startsWith('MANIP▼') && lvPrice >= currentClose) hasManipSell  = true;
                if (item.isAbs && lvPrice <  currentClose)                 hasAbsBuy     = true;
                if (item.isAbs && lvPrice >  currentClose)                 hasAbsSell    = true;
                if ((_itg === 'STK▲' || item.stackedBuy))                  hasStackedBuyTag  = true;
                if ((_itg === 'STK▼' || item.stackedSell))                 hasStackedSellTag = true;
                // UNI▲▼ — pressão unilateral: reforça o lado dominante
                if (_itg === 'UNI▲' && lvPrice <= currentClose) hasManipBuy  = true;
                if (_itg === 'UNI▼' && lvPrice >= currentClose) hasManipSell = true;
                if (item.tag === 'PULL') {
                    const _domStepRef = (window._vamod_dom_step > 0) ? window._vamod_dom_step : (currentClose * 0.0001);
                    const dist = typeof currentClose === 'number' ? Math.abs(lvPrice - currentClose) : Infinity;
                    if (dist <= _domStepRef * 3) {
                        hasPullNearPrice = true;
                    }
                }
            }
        }

        // Confluência direta com Footprint Stacked Imbalance (Pilar 1 - Opção A)
        if (all_cd_info && all_cd_info[0]) {
            if (all_cd_info[0].hasStackedBuy) hasStackBuy = true;
            if (all_cd_info[0].hasStackedSell) hasStackSell = true;
        }

        // Confluência direta com Trapped Traders no Footprint (Pilar 2)
        let hasTrappedBuyers = false;
        let hasTrappedSellers = false;
        if (all_cd_info && all_cd_info.length > 0) {
            if (all_cd_info[0].hasTrappedBuyers || (all_cd_info[1] && all_cd_info[1].hasTrappedBuyers)) hasTrappedBuyers = true;
            if (all_cd_info[0].hasTrappedSellers || (all_cd_info[1] && all_cd_info[1].hasTrappedSellers)) hasTrappedSellers = true;
        }

        const totalVol = buyVolTotal + sellVolTotal;
        const buyPct = totalVol > 0 ? Math.round((buyVolTotal / totalVol) * 100) : 50;
        const sellPct = 100 - buyPct;

        // =========================================================================
        // // VAMOD VWAP V2: Micro-VWAP Ponderado por Deslocamento de Ticks + Bias Institucional
        // Substitui a média simples por modelo ponderado pela intensidade do fluxo:
        // move-se lentamente em consolidação e responde fortemente a impulsões.
        // =========================================================================
        let weightedPV = 0;
        let weightedVol = 0;
        const ticks0 = data[0].tick || [];
        const numTicks = ticks0.length;

        for (let t = numTicks - 1; t >= 0; t--) {
            const price = +ticks0[t].close;
            let weight = 1;

            // // VAMOD VWAP V2: Deslocamento do tick em relação ao tick anterior cronológico
            if (t < numTicks - 1) {
                const prevPrice = +ticks0[t + 1].close;
                const priceChange = Math.abs(price - prevPrice);
                // Intensidade do deslocamento em escala de pips (fator de aceleração proporcional)
                const displacementPips = priceChange * 100000;
                weight += Math.min(10, displacementPips * 0.5);
            }

            weightedPV += price * weight;
            weightedVol += weight;
        }

        let microVWAP = weightedVol > 0 ? (weightedPV / weightedVol) : currentClose;

        // // VAMOD VWAP V2: Aplicação do Delta Bias Institucional via all_cd_info
        let institutionalVWAP = microVWAP;
        
        // Detecção de escala decimal dinâmica para ativos com alta precisão (Forex 5 decimais vs Cripto/Sintéticos 10 decimais)
        const closeStr = String(currentClose);
        const decPart = closeStr.split('.')[1] || '';
        const numDecimals = decPart.length;
        let pipMultiplier = 100000;
        if (numDecimals >= 9) pipMultiplier = 10000000;
        else if (numDecimals >= 7) pipMultiplier = 1000000;

        if (all_cd_info && all_cd_info.length > 0 && all_cd_info[0] && all_cd_info[0].totalVol > 0) {
            const cdTotalVol = all_cd_info[0].totalVol;
            const cdDelta = all_cd_info[0].delta || 0;
            const deltaBias = cdDelta / cdTotalVol; // Variação normalizada [-1, +1]

            // Bias leve institucional (deslocamento sutil em pipettes, adaptado à precisão do ativo)
            const pipScale = 1 / pipMultiplier;
            const biasOffset = deltaBias * (0.35 * pipScale);
            institutionalVWAP = microVWAP + biasOffset;
            microVWAP = institutionalVWAP;
        }

        const vwapDiffPips = (currentClose - microVWAP) * pipMultiplier;
        const isVwapOverstretchedBuy  = vwapDiffPips < -2.2; // Preço muito esticado abaixo da VWAP
        const isVwapOverstretchedSell = vwapDiffPips > 2.2;  // Preço muito esticado acima da VWAP

        // =========================================================================
        // // TELEMETRIA OS #001 - ETAPAS 2, 3 e 4: Coleta de Distância, Stretch e Cruzamentos
        // =========================================================================
        const vwapDist = Math.abs(currentClose - institutionalVWAP);
        if (_vwapLastCandleId !== candleId) {
            _vwapLastCandleId = candleId;
            window._vwapAuditStats.totalCandles++;
            _vwapDistanceSum += vwapDist;
            window._vwapAuditStats.avgDistance = _vwapDistanceSum / window._vwapAuditStats.totalCandles;

            // ETAPA 3: Incremento de Stretch
            if (isVwapOverstretchedBuy) {
                window._vwapAuditStats.stretchCallCount++;
            }
            if (isVwapOverstretchedSell) {
                window._vwapAuditStats.stretchPutCount++;
            }
        }
        if (vwapDist > window._vwapAuditStats.maxDistance) {
            window._vwapAuditStats.maxDistance = vwapDist;
        }

        // ETAPA 4: Monitorar cruzamentos Preço x VWAP
        const currentRelation = currentClose > institutionalVWAP ? 'above' : (currentClose < institutionalVWAP ? 'below' : _vwapLastCloseRelation);
        if (_vwapLastCloseRelation && currentRelation) {
            if (_vwapLastCloseRelation === 'below' && currentRelation === 'above') {
                window._vwapAuditStats.crossAboveCount++;
            } else if (_vwapLastCloseRelation === 'above' && currentRelation === 'below') {
                window._vwapAuditStats.crossBelowCount++;
            }
        }
        _vwapLastCloseRelation = currentRelation;

        // 4. Delta da barra atual (CD)
        let candleDelta = 0;
        if (all_cd_info && all_cd_info.length > 0) {
            candleDelta = all_cd_info[0].delta || 0;
        } else {
            candleDelta = buyVolTotal - sellVolTotal;
        }

        // Filtro Thin Book Shield (Item 2)
        const isThinBook = totalVol < 15;

        // =========================================================================
        // 4.5. ANÁLISE DE POINT OF CONTROL (POC) & ESTRUTURA QUANTITATIVA
        // =========================================================================
        function extractCandlePOC(cIdx) {
            if (!candlesdata || !candlesdata[cIdx]) return null;
            const lvls = candlesdata[cIdx];
            let maxV = 0, bestP = null;
            for (let l = 0; l < lvls.length; l++) {
                const v = Number(lvls[l][1]) || 0;
                if (v > maxV) { maxV = v; bestP = Number(lvls[l][0]); }
            }
            return bestP;
        }

        const pocCurr = extractCandlePOC(0);
        const pocPrev = extractCandlePOC(1);

        const cHigh = Number(data[0].high || data[0].max || currentClose);
        const cLow  = Number(data[0].low  || data[0].min  || currentClose);
        const cRng  = cHigh - cLow;
        let pocZone = 'MEIO';
        if (cRng > 0 && pocCurr !== null) {
            const relPos = (pocCurr - cLow) / cRng;
            if (relPos <= 0.35) pocZone = 'FUNDO';
            else if (relPos >= 0.65) pocZone = 'TOPO';
        }

        // Sequência de velas consecutivas da mesma direção (Regra R2)
        let consecCalls = 0;
        let consecPuts = 0;
        for (let c = 1; c <= 5; c++) {
            if (!data[c]) break;
            const op = Number(data[c].open || 0);
            const cl = Number(data[c].close || (data[c].tick && data[c].tick[0] ? data[c].tick[0].close : op));
            if (cl > op) {
                if (consecPuts === 0) consecCalls++; else break;
            } else if (cl < op) {
                if (consecCalls === 0) consecPuts++; else break;
            } else break;
        }

        // 5. CÁLCULO DE SCORE DE CONFLUÊNCIA HÍBRIDA (OS #005A - Rebalanceamento Conservador)
        let callScore = 0;
        let putScore = 0;
        let callReasons = [];
        let putReasons = [];
        let pocConfluences = [];

        // =====================================================
        // OS #005A - TUG OF WAR REBALANCE (Evidência: 70% WR)
        // =====================================================
        if (buyPct >= 65) {
            const pts = buyPct >= 75 ? 45 : 30;
            callScore += pts;
            callReasons.push(`Tug-of-War ${buyPct}% Compra`);
        } else if (sellPct >= 65) {
            const pts = sellPct >= 75 ? 45 : 30;
            putScore += pts;
            putReasons.push(`Tug-of-War ${sellPct}% Venda`);
        }

        // Confluência B: Micro-VWAP e Posicionamento Institucional
        if (currentClose > microVWAP) {
            callScore += 20;
            callReasons.push('Preço > Micro-VWAP');
        } else if (currentClose < microVWAP) {
            putScore += 20;
            putReasons.push('Preço < Micro-VWAP');
        }

        // Confluência B.2: Gatilho de Reversão à Micro-VWAP Esticada (Item 3)
        let isVwapReversalCall = false;
        let isVwapReversalPut = false;
        if (isVwapOverstretchedBuy && (pocZone === 'FUNDO' || candleDelta > 0 || hasIcebergBuy)) {
            isVwapReversalCall = true;
            callScore += 25;
            callReasons.unshift(`🎯 Reversão VWAP (${Math.abs(vwapDiffPips).toFixed(1)}p esticado)`);
            pocConfluences.push('VWAP_STRETCH_CALL');
        } else if (isVwapOverstretchedSell && (pocZone === 'TOPO' || candleDelta < 0 || hasIcebergSell)) {
            isVwapReversalPut = true;
            putScore += 25;
            putReasons.unshift(`🎯 Reversão VWAP (+${vwapDiffPips.toFixed(1)}p esticado)`);
            pocConfluences.push('VWAP_STRETCH_PUT');
        }

        // Confluência C: Delta da Vela
        if (candleDelta > 5) {
            callScore += 20;
            callReasons.push(`Delta (+${candleDelta})`);
        } else if (candleDelta < -5) {
            putScore += 20;
            putReasons.push(`Delta (${candleDelta})`);
        }

        // =====================================================
        // OS #005A - STACKING BUY / SELL & ICEBERG
        // Evidência: Stacking 62.7%~65% WR
        // =====================================================
        if (hasStackBuy) {
            callScore += 40;
            callReasons.push('▲ Stacking Comprador');
        }
        if (hasIcebergBuy) {
            callScore += 10;
            callReasons.push('⚡ Iceberg Compra');
        }

        if (hasStackSell) {
            putScore += 40;
            putReasons.push('▼ Stacking Vendedor');
        }
        if (hasIcebergSell) {
            putScore += 15;
            putReasons.push('⚡ Iceberg Venda');
        }

        // =====================================================
        // OS #005A - TRAPPED TRADERS (Trap só valida com Delta)
        // Evidência: 47.8% WR sem delta
        // =====================================================
        if (hasTrappedSellers && candleDelta > 5) {
            callScore += 10;
            callReasons.unshift('🪤 Trap + Delta');
            pocConfluences.push('TRAPPED_SELLERS');
        }
        if (hasTrappedBuyers && candleDelta < -5) {
            putScore += 10;
            putReasons.unshift('🪤 Trap + Delta');
            pocConfluences.push('TRAPPED_BUYERS');
        }

        // ── Confluência Institucional Avançada: Absorção Iceberg por Delta Divergente ──
        const isCandleBearish = currentClose < currentOpen;
        const isCandleBullish = currentClose > currentOpen;
        let isIcebergAbsorbCall = false;
        let isIcebergAbsorbPut = false;

        if (pocZone === 'FUNDO' && (hasIcebergBuy || hasStackBuy || (isCandleBearish && candleDelta > 8))) {
            isIcebergAbsorbCall = true;
            callScore += 10;
            callReasons.unshift('🧊 Absorção no Fundo');
            pocConfluences.push('ICE_ABSORB_CALL');
        }

        if (pocZone === 'TOPO' && (hasIcebergSell || hasStackSell || (isCandleBullish && candleDelta < -8))) {
            isIcebergAbsorbPut = true;
            putScore += 15;
            putReasons.unshift('🧊 Absorção no Topo');
            pocConfluences.push('ICE_ABSORB_PUT');
        }

        // ── Confluências de POC & Estrutura Estatística ──
        if (pocZone === 'FUNDO') {
            callScore += 15;
            callReasons.push('🎯 POC no Fundo (R7: 68% WR)');
            pocConfluences.push('R7_POC_FUNDO');
        } else if (pocZone === 'TOPO') {
            putScore += 15;
            putReasons.push('🎯 POC no Topo (Absorção)');
            pocConfluences.push('R7_POC_TOPO');
        }

        if (consecCalls >= 4) {
            callScore += 15;
            callReasons.push(`📈 Tendência ${consecCalls}x CALL (R2: 62% WR)`);
            pocConfluences.push('R2_CONSEC_CALL');
        } else if (consecPuts >= 4) {
            putScore += 15;
            putReasons.push(`📉 Tendência ${consecPuts}x PUT`);
            pocConfluences.push('R2_CONSEC_PUT');
        }

        // Confluência G: Regra R3 (Deslocamento de POC entre velas)
        if (pocCurr !== null && pocPrev !== null) {
            const allowR3 = !_ultraSniperStrict || isGoldenHour;
            if (allowR3) {
                if (pocCurr > pocPrev) {
                    callScore += 15;
                    callReasons.push('▲ POC Subiu (R3)');
                    pocConfluences.push('R3_SUBIU');
                }
                // OS #005A: pocCurr < pocPrev desabilitado por evidência (48.3% WR)
            }
        }

        // =====================================================
        // OS #005A - COMBOS ELITE (Amplificadores Estatísticos)
        // =====================================================
        if (hasStackBuy && currentClose > institutionalVWAP) {
            callScore += 10;
            callReasons.unshift('🚀 Combo Stack+VWAP');
        }
        if (hasStackSell && currentClose < institutionalVWAP) {
            putScore += 10;
            putReasons.unshift('🚀 Combo Stack+VWAP');
        }

        if (hasStackBuy && candleDelta > 5) {
            callScore += 10;
            callReasons.unshift('🚀 Combo Stack+Delta');
        }
        if (hasStackSell && candleDelta < -5) {
            putScore += 10;
            putReasons.unshift('🚀 Combo Stack+Delta');
        }

        // =====================================================
        // DOM EVENT TAGS — Score direto dos gatilhos do DOM
        // Integração: MANIP, ABS, STK, PULL, TAPE 15s, OFM, CVD, Confluence Verdict
        // =====================================================

        // MANIP▲ (suporte oculto abaixo) → forte viés comprador
        if (hasManipBuy) {
            callScore += 15;
            callReasons.unshift('🧱 MANIP▲ Suporte Oculto');
        }
        // MANIP▼ (resistência oculta acima) → forte viés vendedor
        if (hasManipSell) {
            putScore += 15;
            putReasons.unshift('🧱 MANIP▼ Resistência Oculta');
        }

        // ABS — absorção ativa no nível (passivo engolindo agressão)
        if (hasAbsBuy)  { callScore += 10; callReasons.push('🔵 ABS Compradora'); }
        if (hasAbsSell) { putScore  += 10; putReasons.push('🔴 ABS Vendedora'); }

        // STK▲▼ — stacked imbalance (3+ níveis empilhados)
        if (hasStackedBuyTag && !hasStackBuy) {
            callScore += 15;
            callReasons.push('⚡ STK▲ Stacked Comprador');
        }
        if (hasStackedSellTag && !hasStackSell) {
            putScore += 15;
            putReasons.push('⚡ STK▼ Stacked Vendedor');
        }

        // PULL próximo ao preço — player saindo, nível pode romper
        if (hasPullNearPrice) {
            callScore = Math.max(0, callScore - 8);
            putScore  = Math.max(0, putScore  - 8);
        }

        // TAPE 15s — pressão direcional dos últimos 15 segundos
        const _hudTape = window._vamod_dom_tape;
        if (_hudTape) {
            const _bp = _hudTape.buyPct15s || 50;
            if      (_bp >= 68) { callScore += 10; callReasons.push(`📈 TAPE↑ ${_bp}%`); }
            else if (_bp >= 55) { callScore +=  5; callReasons.push(`📈 tape↑ ${_bp}%`); }
            else if (_bp <= 32) { putScore  += 10; putReasons.push(`📉 TAPE↓ ${_bp}%`); }
            else if (_bp <= 45) { putScore  +=  5; putReasons.push(`📉 tape↓ ${_bp}%`); }

            // OFM — aceleração do fluxo nos últimos 5s
            const _ofm = _hudTape.ofm || 0;
            if      (_ofm >= 4)  { callScore += 8; callReasons.push(`🚀 OFM▲▲ +${_ofm}`); }
            else if (_ofm >= 1)  { callScore += 4; callReasons.push(`🚀 OFM▲ +${_ofm}`); }
            else if (_ofm <= -4) { putScore  += 8; putReasons.push(`🚀 OFM▼▼ ${_ofm}`); }
            else if (_ofm <= -1) { putScore  += 4; putReasons.push(`🚀 OFM▼ ${_ofm}`); }
        }

        // CVD 15s — tendência acumulada do delta (janela de 15 pontos)
        const _hudCvdH = window._vamod_dom_cvd_history;
        if (_hudCvdH && _hudCvdH.length >= 16) {
            const _cvdDelta = _hudCvdH[_hudCvdH.length - 1] - _hudCvdH[_hudCvdH.length - 16];
            if      (_cvdDelta >  3) { callScore += 5; callReasons.push('📊 CVD↑'); }
            else if (_cvdDelta < -3) { putScore  += 5; putReasons.push('📊 CVD↓'); }
        }

        // DOM Confluence Verdict — reforço cruzado do engine de confluência do DOM
        const _domCf = window._vamod_confluence;
        if (_domCf) {
            if      (_domCf.verdict === 'CALL')     { callScore += 10; callReasons.push('✅ DOM CALL'); }
            else if (_domCf.verdict === 'PUT')      { putScore  += 10; putReasons.push('✅ DOM PUT'); }
            else if (_domCf.verdict === 'ESTICADO') {
                // Exaustão detectada — penaliza o lado que estava dominando
                callScore = Math.max(0, callScore - 15);
                putScore  = Math.max(0, putScore  - 15);
                callReasons.push('🟠 DOM ESTICADO');
                putReasons.push('🟠 DOM ESTICADO');
            }
        }

        // Penalidade Thin Book Shield: se o livro tiver < 15 contratos totais, reduz pontuação por risco de slippage
        if (isThinBook) {
            callScore = Math.max(0, callScore - 12);
            putScore = Math.max(0, putScore - 12);
        }

        // Determinação do Sinal
        let signalDirection = 'NEUTRAL';
        let signalScore = 0;
        let activeReasons = [];
        let isHybrid = false;

        const minScoreThreshold = _ultraSniperStrict ? 80 : 70;

        if (callScore >= minScoreThreshold && callScore > putScore) {
            signalDirection = 'CALL';
            signalScore = Math.min(99, callScore);
            activeReasons = isThinBook ? ['💧 Alerta: Book Vazio (<15 contratos)', ...callReasons] : callReasons;
            isHybrid = pocConfluences.some(r => r.includes('CALL') || r.includes('FUNDO') || r.includes('SUBIU') || r === 'TRAPPED_SELLERS');
        } else if (putScore >= minScoreThreshold && putScore > callScore) {
            signalDirection = 'PUT';
            signalScore = Math.min(99, putScore);
            activeReasons = isThinBook ? ['💧 Alerta: Book Vazio (<15 contratos)', ...putReasons] : putReasons;
            isHybrid = pocConfluences.some(r => r.includes('PUT') || r.includes('TOPO') || r.includes('CAIU') || r === 'TRAPPED_BUYERS');
        } else {
            signalScore = Math.max(callScore, putScore);
            activeReasons = isThinBook ? ['💧 Book Vazio: Aguardando liquidez...'] : ['Aguardando confluência tripla...'];
        }

        // ── Ajuste Inteligente Ultra-Sniper Strict (Item 1) ──
        // No modo REAL: bloqueio estrito total fora de horário para blindagem de banca.
        // No modo DEMO: não cega o trader; exibe confluência com tag de risco educativo e registra no forward-testing!
        let ultraBlockedReason = null;
        let demoWarningReason = null;

        if (_ultraSniperStrict) {
            if (!isGoldenHour) {
                if (_sniperMode === 'REAL') {
                    ultraBlockedReason = '🌙 FORA DO DOURADO (REAL BLOQUEADO)';
                } else {
                    demoWarningReason = '⚠️ Fora da Janela Dourada (Modo Treino)';
                }
            } else if (signalDirection !== 'NEUTRAL' && !isHybrid) {
                if (_sniperMode === 'REAL') {
                    ultraBlockedReason = '⚠️ EXIGE CONFLUÊNCIA DE POC (FLUXO ISOLADO)';
                } else {
                    demoWarningReason = '⚠️ Fluxo Isolado sem POC (Modo Treino)';
                }
            }
        }
        const isOffGoldenWarning = Boolean(demoWarningReason);

        // Filtro de confluencia (live): so dispara/executa quando >=2 fatores reais concorrentes
        // (desligavel via _confluenceFilterOn; quando off, trata como confluente)
        const hasConfluenceHUD = !_confluenceFilterOn
            || (signalDirection === 'CALL' && callReasons.length >= 2)
            || (signalDirection === 'PUT' && putReasons.length >= 2);

        const isIcebergAbsorbed = (isIcebergAbsorbCall && signalDirection === 'CALL') || (isIcebergAbsorbPut && signalDirection === 'PUT');
        const effectiveReasons = demoWarningReason
            ? [demoWarningReason, ...activeReasons]
            : (ultraBlockedReason ? [ultraBlockedReason, ...activeReasons] : activeReasons);

        // =========================================================================
        // // TELEMETRIA OS #001 & #002 - ETAPA 1 & 5: Log de Sinais Ativos (FIFO 500 registros)
        // =========================================================================
        if (signalDirection !== 'NEUTRAL' && _vwapLastLoggedSignalCandleId !== candleId) {
            _vwapLastLoggedSignalCandleId = candleId;
            const pairName = (typeof $pair !== 'undefined' && $pair && $pair.getAttribute('data-val')) || 'ATIVO';
            window._vwapSignalLog.push({
                signalTimestamp: new Date().toISOString(),
                signalCandleTime: candleId,
                ativo: pairName,
                signalDirection: signalDirection,
                signalScore: signalScore,
                currentClose: currentClose,
                institutionalVWAP: institutionalVWAP,
                vwapDiffPips: vwapDiffPips,
                buyPct: buyPct,
                delta: candleDelta,
                pocZone: pocZone,
                isStretchCall: isVwapOverstretchedBuy,
                isStretchPut: isVwapOverstretchedSell,
                result: null,
                closeNext: null
            });
            if (window._vwapSignalLog.length > 500) {
                window._vwapSignalLog.shift(); // FIFO 500
            }
        }

        // =========================================================================
        // // TELEMETRIA OS #004 - ETAPA 1: Registro Completo dos Fatores de Confluência
        // =========================================================================
        if (signalDirection !== 'NEUTRAL' && _factorLastLoggedSignalCandleId !== candleId) {
            _factorLastLoggedSignalCandleId = candleId;
            window._factorAuditLog.push({
                timestamp: new Date().toISOString(),
                signalCandleTime: candleId,
                signalDirection: signalDirection,
                signalScore: signalScore,
                currentClose: currentClose,
                result: null,
                closeNext: null,
                factors: {
                    tugOfWar: (signalDirection === 'CALL' ? buyPct >= 65 : sellPct >= 65),
                    deltaPositive: candleDelta > 5,
                    deltaNegative: candleDelta < -5,
                    microVWAPBull: currentClose > microVWAP,
                    microVWAPBear: currentClose < microVWAP,
                    stackingBuy: hasStackBuy,
                    stackingSell: hasStackSell,
                    icebergBuy: hasIcebergBuy,
                    icebergSell: hasIcebergSell,
                    trappedBuyers: hasTrappedBuyers,
                    trappedSellers: hasTrappedSellers,
                    pocTop: pocZone === 'TOPO',
                    pocBottom: pocZone === 'FUNDO',
                    pocShiftUp: (pocCurr !== null && pocPrev !== null && pocCurr > pocPrev),
                    pocShiftDown: (pocCurr !== null && pocPrev !== null && pocCurr < pocPrev),
                    vwapStretchBuy: isVwapOverstretchedBuy,
                    vwapStretchSell: isVwapOverstretchedSell
                }
            });
            if (window._factorAuditLog.length > 1000) {
                window._factorAuditLog.shift(); // FIFO 1000
            }
        }

        // =========================================================================
        // // TELEMETRIA OS #005B & #005C - ETAPAS 2, 3, 5, 6: Timing Engine & Intelligence Audit
        // =========================================================================
        if (isMicroTiming && signalDirection !== 'NEUTRAL' && !ultraBlockedReason && _timingLastLoggedSignalCandleId !== candleId) {
            _timingLastLoggedSignalCandleId = candleId;
            const entrySecond = currentSec;
            const currentScoreBucket = _getScoreBucket(signalScore);

            const activeCombos = {
                'Stack+VWAP': (hasStackBuy && currentClose > microVWAP) || (hasStackSell && currentClose < microVWAP),
                'Stack+Delta': (hasStackBuy && candleDelta > 5) || (hasStackSell && candleDelta < -5),
                'TugOfWar': (signalDirection === 'CALL' ? buyPct >= 65 : sellPct >= 65),
                'Iceberg': Boolean(hasIcebergBuy || hasIcebergSell || (typeof isIcebergAbsorbed !== 'undefined' && isIcebergAbsorbed)),
                'Trap': Boolean(hasTrappedBuyers || hasTrappedSellers),
                'POC': Boolean(pocZone === 'TOPO' || pocZone === 'FUNDO' || (pocCurr !== null && pocPrev !== null && pocCurr !== pocPrev))
            };

            // ETAPA 3 & OS #005C: Registro real do sinal com scoreBucket e combos
            if (window._timingSignalLog) {
                window._timingSignalLog.push({
                    timestamp: new Date().toISOString(),
                    signalCandleTime: candleId,
                    signalDirection: signalDirection,
                    signalScore: signalScore,
                    scoreBucket: currentScoreBucket,
                    combos: activeCombos,
                    entrySecond: entrySecond,
                    entryPrice: currentClose,
                    pipMultiplier: pipMultiplier,
                    result: null,
                    pipsDiff: null,
                    lostByNoise: false
                });
                if (window._timingSignalLog.length > 1000) {
                    window._timingSignalLog.shift();
                }
            }

            // ETAPA 5 & OS #005C: Timing Virtual (Shadow Mode) para disparos aos 52 segundos
            if (entrySecond === 52 && window._virtualTimingAudit) {
                window._virtualTimingAudit.push({
                    timestamp: new Date().toISOString(),
                    signalCandleTime: candleId,
                    signalDirection: signalDirection,
                    signalScore: signalScore,
                    scoreBucket: currentScoreBucket,
                    originalSecond: 52,
                    entryPrice52: currentClose,
                    prices: {
                        52: currentClose,
                        53: null,
                        54: null,
                        55: null,
                        56: null,
                        57: null
                    },
                    virtual53: null,
                    virtual54: null,
                    virtual55: null,
                    virtual56: null,
                    virtual57: null,
                    real52: null
                });
                if (window._virtualTimingAudit.length > 1000) {
                    window._virtualTimingAudit.shift();
                }
            }
        }

        // Amostragem contínua dos preços virtuais de 53s a 57s para o sinal da vela atual
        if (window._virtualTimingAudit && window._virtualTimingAudit.length > 0) {
            const latestVItem = window._virtualTimingAudit[window._virtualTimingAudit.length - 1];
            if (latestVItem && latestVItem.signalCandleTime === candleId) {
                if (currentSec >= 53 && currentSec <= 57) {
                    if (latestVItem.prices && latestVItem.prices[currentSec] === null) {
                        latestVItem.prices[currentSec] = currentClose;
                    }
                }
            }
        }

        // =========================================================================
        // // TELEMETRIA OS #006: PROTECTED ENTRY ENGINE (SHADOW MODE)
        // ETAPA 2: Snapshot do sinal original (nenhuma ordem é executada)
        // =========================================================================
        if (isMicroTiming && signalDirection !== 'NEUTRAL' && !ultraBlockedReason && _protectedLastLoggedSignalCandleId !== candleId) {
            _protectedLastLoggedSignalCandleId = candleId;
            _createProtectedCandidate({
                candleId: candleId,
                candleTime: data[0].time,
                direction: signalDirection,
                score: signalScore,
                price: currentClose,
                delta: candleDelta,
                buyPct: buyPct,
                sellPct: sellPct,
                stackBuy: hasStackBuy,
                stackSell: hasStackSell,
                vwap: institutionalVWAP,
                vwapSide: currentClose > institutionalVWAP ? 'ABOVE' : (currentClose < institutionalVWAP ? 'BELOW' : 'AT'),
                vwapDiffPips: vwapDiffPips,
                pocZone: pocZone,
                pocCurr: pocCurr,
                pocPrev: pocPrev,
                pipMultiplier: pipMultiplier,
                combos: {
                    'Stack+VWAP': (hasStackBuy && currentClose > microVWAP) || (hasStackSell && currentClose < microVWAP),
                    'Stack+Delta': (hasStackBuy && candleDelta > 5) || (hasStackSell && candleDelta < -5),
                    'TugOfWar': (signalDirection === 'CALL' ? buyPct >= 65 : sellPct >= 65),
                    'POC': Boolean(pocZone === 'TOPO' || pocZone === 'FUNDO' || (pocCurr !== null && pocPrev !== null && pocCurr !== pocPrev)),
                    'Iceberg': Boolean(hasIcebergBuy || hasIcebergSell || isIcebergAbsorbed)
                }
            });
        }

        // ETAPAS 3, 4, 5 e 6: Janela de observação (0s..20s da vela N+1)
        _sampleProtectedEntryWindow({
            candleTime: data[0].time,
            price: currentClose,
            delta: candleDelta,
            buyPct: buyPct,
            sellPct: sellPct,
            stackBuy: hasStackBuy,
            stackSell: hasStackSell,
            vwap: institutionalVWAP
        });

        // =========================================================================
        // // TELEMETRIA OS #003 - ETAPAS 1 a 7: Auditoria Avançada do Motor Iceberg
        // =========================================================================
        if (Array.isArray(odList) && odList.length > 0) {
            let totalDomVol = 0;
            for (let d = 0; d < odList.length; d++) totalDomVol += (odList[d].totalVol || 0);
            const avgLvlVol = odList.length > 0 ? (totalDomVol / odList.length) : 0;

            for (let d = 0; d < odList.length; d++) {
                const item = odList[d];
                if (!item || !item.isIceberg) continue;

                const priceLevel = parseFloat(item.price);
                const levelVolume = Number(item.totalVol || 0);
                const averageLevelVolume = Number(avgLvlVol.toFixed(2));
                const volumeRatio = avgLvlVol > 0 ? Number((levelVolume / avgLvlVol).toFixed(2)) : (levelVolume >= 12 ? 2.0 : 1.0);
                const delta = Number(item.delta || 0);
                const deltaStack = Number(item.deltaStack || 0);
                const direction = (priceLevel <= currentClose) ? 'BUY' : 'SELL';

                // ETAPA 3: Classificação Experimental
                let icebergClass = 'ICEBERG_FRACO';
                if (volumeRatio >= 4.0) {
                    icebergClass = 'ICEBERG_FORTE';
                } else if (volumeRatio >= 2.5) {
                    icebergClass = 'ICEBERG_MEDIO';
                } else {
                    icebergClass = 'ICEBERG_FRACO';
                }

                // ETAPA 4: Persistência do Nível
                const priceKey = String(item.price);
                if (!_icebergPersistenceMap[priceKey]) {
                    _icebergPersistenceMap[priceKey] = { count: 1, lastCandle: candleId, lastSeenTime: Date.now() };
                } else {
                    if (_icebergPersistenceMap[priceKey].lastCandle === candleId) {
                        _icebergPersistenceMap[priceKey].count++;
                    } else {
                        _icebergPersistenceMap[priceKey].count++;
                        _icebergPersistenceMap[priceKey].lastCandle = candleId;
                    }
                    _icebergPersistenceMap[priceKey].lastSeenTime = Date.now();
                }
                const persistenceTicks = _icebergPersistenceMap[priceKey].count;

                // Deduplicação intra-vela para o log FIFO de 1000 registros
                const icebergCandleKey = candleId + '_' + item.price;
                let existing = null;
                for (let k = window._icebergSignalLog.length - 1; k >= 0 && k >= window._icebergSignalLog.length - 30; k--) {
                    if (window._icebergSignalLog[k].icebergCandleKey === icebergCandleKey) {
                        existing = window._icebergSignalLog[k];
                        break;
                    }
                }

                if (existing) {
                    // Atualiza métricas dinâmicas com o pico da vela
                    if (levelVolume > existing.levelVolume) {
                        existing.levelVolume = levelVolume;
                        existing.volumeRatio = volumeRatio;
                        existing.icebergClass = icebergClass;
                    }
                    existing.persistenceTicks = Math.max(existing.persistenceTicks, persistenceTicks);
                    existing.delta = delta;
                    existing.deltaStack = deltaStack;
                    existing.currentClose = currentClose;
                    existing.signalDirection = signalDirection;
                    existing.signalScore = signalScore;
                } else {
                    window._icebergSignalLog.push({
                        icebergCandleKey: icebergCandleKey,
                        candleTime: candleId,
                        timestamp: new Date().toISOString(),
                        direction: direction,
                        priceLevel: priceLevel,
                        currentClose: currentClose,
                        levelVolume: levelVolume,
                        averageLevelVolume: averageLevelVolume,
                        volumeRatio: volumeRatio,
                        delta: delta,
                        deltaStack: deltaStack,
                        buyPct: buyPct,
                        pocZone: pocZone,
                        signalDirection: signalDirection,
                        signalScore: signalScore,
                        result: null,
                        icebergClass: icebergClass,
                        persistenceTicks: persistenceTicks,
                        closeNext: null
                    });

                    if (window._icebergSignalLog.length > 1000) {
                        window._icebergSignalLog.shift(); // FIFO 1000 registros
                    }
                }
            }

            // Limpeza de cache de persistência para evitar memory leak
            const nowMs = Date.now();
            for (const pk in _icebergPersistenceMap) {
                if (nowMs - _icebergPersistenceMap[pk].lastSeenTime > 180000) {
                    delete _icebergPersistenceMap[pk];
                }
            }
        }

        // Exporta decisão para o Floating Chart e outros módulos
        window._lastSniperDecision = {
            action: ultraBlockedReason ? 'NEUTRAL' : signalDirection,
            direction: ultraBlockedReason ? 'NEUTRAL' : signalDirection,
            score: signalScore,
            callScore: callScore,
            putScore: putScore,
            reasons: effectiveReasons,
            buyPct: buyPct,
            isEntryWindow: isEntryWindow && !ultraBlockedReason,
            candleId: candleId,
            isHybrid: isHybrid,
            pocZone: pocZone,
            isGoldenHour: isGoldenHour,
            isMicroTiming: isMicroTiming,
            isUltraStrict: _ultraSniperStrict,
            ultraBlockedReason: ultraBlockedReason,
            isOffGoldenWarning: isOffGoldenWarning,
            isIcebergAbsorbed: isIcebergAbsorbed,
            hasConfluence: hasConfluenceHUD
        };

        // Disparo sonoro (apenas se sinal forte, janela estrita :52 - :58s, liberado e com confluencia)
        if (isMicroTiming && signalDirection !== 'NEUTRAL' && signalScore >= minScoreThreshold && !ultraBlockedReason && hasConfluenceHUD) {
            if (_lastSoundCandleId !== candleId) {
                _lastSoundCandleId = candleId;
                playSignalChime(signalDirection);
            }
        }

        // Disparo e Simulação Contínua para o Servidor Local (Janela de Entrada Cirúrgica: :52s a :58s, com confluencia)
        if (isMicroTiming && signalDirection !== 'NEUTRAL' && signalScore >= minScoreThreshold && !ultraBlockedReason && hasConfluenceHUD) {
            if (_lastDispatchedCandleId !== candleId) {
                _lastDispatchedCandleId = candleId;
                fetch('/api/signal', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'X-Vamod-Secret': (typeof VAMOD_WS_SECRET !== 'undefined' ? VAMOD_WS_SECRET : (window.VAMOD_WS_SECRET || '')) },
                    body: JSON.stringify({
                        pair: (typeof document !== 'undefined' && document.getElementById('pair')) ? (document.getElementById('pair').getAttribute('data-val') || '') : '',
                        direction: signalDirection,
                        score: signalScore,
                        mode: _sniperMode,
                        candleTime: candleId,
                        entryPrice: currentClose,
                        reasons: effectiveReasons,
                        buyPct: buyPct,
                        delta: candleDelta,
                        microVWAP: microVWAP,
                        is_hybrid: isHybrid,
                        poc_confluences: pocConfluences,
                        utc_hour: utcHour,
                        is_golden_hour: isGoldenHour,
                        is_ultra_strict: _ultraSniperStrict,
                        is_off_golden_warning: isOffGoldenWarning,
                        is_iceberg_absorbed: isIcebergAbsorbed,
                        has_confluence: hasConfluenceHUD,
                        timing_sec: currentSec,
                        auto_execute: _isAutoSniperOn && !ultraBlockedReason
                    })
                }).then(r => r.json()).then(res => {
                    const tag = isIcebergAbsorbed ? '[🧊 ICEBERG ABSORVIDO]' : (isHybrid ? '[⚡ ULTRA-SNIPER HÍBRIDO 55s]' : (_isAutoSniperOn ? '[SNIPER DISPARO]' : '[SIMULADOR LIVE]'));
                    console.log(`${tag} Sinal despachado para o servidor:`, res);
                }).catch(err => {
                    console.warn('[SNIPER/SIMULADOR] Falha ao despachar sinal:', err);
                });
            }
        }

        // =========================================================================
        // RENDERIZAÇÃO VISUAL DO HUD NO CANVAS
        // =========================================================================
        const HUD_W = 314;
        const HUD_H = 142;
        const viewW = (typeof window.vamodViewW === 'function') ? window.vamodViewW(canvas) : (canvas.clientWidth || canvas.width);
        const defaultDomX = viewW - 354 - 14;
        const refDomX = (typeof domPanelX === 'number' && domPanelX > 0) ? domPanelX : defaultDomX;
        const hudX = Math.max(10, refDomX - HUD_W - 12);
        const hudY = 44;

        ctx.save();

        // 1. Fundo Glassmorphism com Glow Sutil
        ctx.shadowColor = signalDirection === 'CALL'
            ? 'rgba(58,253,96,0.35)'
            : signalDirection === 'PUT'
                ? 'rgba(245,67,67,0.35)'
                : 'rgba(56,189,248,0.20)';
        ctx.shadowBlur = 16;
        ctx.fillStyle = 'rgba(6,10,24,0.92)';
        ctx.beginPath();
        ctx.roundRect(hudX, hudY, HUD_W, HUD_H, 8);
        ctx.fill();
        ctx.shadowBlur = 0;

        // 2. Borda Neon Reativa à Direção
        let strokeColor = 'rgba(56,189,248,0.50)';
        if (signalDirection === 'CALL') strokeColor = isMicroTiming ? '#3afd60' : 'rgba(58,253,96,0.60)';
        if (signalDirection === 'PUT')  strokeColor = isMicroTiming ? '#f54343' : 'rgba(245,67,67,0.60)';
        if (ultraBlockedReason) strokeColor = 'rgba(234,179,8,0.50)';

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = isMicroTiming && signalDirection !== 'NEUTRAL' && !ultraBlockedReason ? 2 : 1.2;
        ctx.beginPath();
        ctx.roundRect(hudX, hudY, HUD_W, HUD_H, 8);
        ctx.stroke();

        // 3. Barra Superior: Título & Badges Interativos (Auto, Modo, Ultra, UTC)
        ctx.font = 'bold 8.5px "Segoe UI", Arial';
        ctx.fillStyle = isHybrid ? '#3ad4fd' : '#94a3b8';
        ctx.textAlign = 'left';
        ctx.fillText(isHybrid ? '⚡ SUPER OF+POC' : 'SNIPER OF', hudX + 8, hudY + 16);

        // Badge Auto (A)
        const autoText = _isAutoSniperOn ? 'AUTO: ON' : 'AUTO: OFF';
        const autoColor = _isAutoSniperOn ? '#3afd60' : '#64748b';
        ctx.fillStyle = _isAutoSniperOn ? 'rgba(58,253,96,0.18)' : 'rgba(255,255,255,0.06)';
        ctx.beginPath();
        ctx.roundRect(hudX + 80, hudY + 6, 52, 14, 3);
        ctx.fill();
        ctx.fillStyle = autoColor;
        ctx.textAlign = 'center';
        ctx.fillText(autoText, hudX + 106, hudY + 16);

        // Badge Modo (M)
        const modeText = _sniperMode === 'REAL' ? 'REAL' : 'DEMO';
        const modeColor = _sniperMode === 'REAL' ? '#f59e0b' : '#38bdf8';
        ctx.fillStyle = _sniperMode === 'REAL' ? 'rgba(245,158,11,0.18)' : 'rgba(56,189,248,0.12)';
        ctx.beginPath();
        ctx.roundRect(hudX + 136, hudY + 6, 36, 14, 3);
        ctx.fill();
        ctx.fillStyle = modeColor;
        ctx.fillText(modeText, hudX + 154, hudY + 16);

        // Badge Ultra Strict (U)
        const ultraText = _ultraSniperStrict ? 'ULTRA: ON' : 'ULTRA: OFF';
        const ultraColor = _ultraSniperStrict ? '#38bdf8' : '#64748b';
        ctx.fillStyle = _ultraSniperStrict ? 'rgba(56,189,248,0.18)' : 'rgba(255,255,255,0.06)';
        ctx.beginPath();
        ctx.roundRect(hudX + 176, hudY + 6, 56, 14, 3);
        ctx.fill();
        ctx.fillStyle = ultraColor;
        ctx.fillText(ultraText, hudX + 204, hudY + 16);

        // Badge Janela UTC (Filtro Signal Logger)
        const utcBadgeText = isGoldenHour ? '⭐UTC' : '⚠️UTC';
        const utcBadgeColor = isGoldenHour ? '#3afd60' : '#eab308';
        ctx.fillStyle = isGoldenHour ? 'rgba(58,253,96,0.15)' : 'rgba(234,179,8,0.15)';
        ctx.beginPath();
        ctx.roundRect(hudX + 236, hudY + 6, 34, 14, 3);
        ctx.fill();
        ctx.fillStyle = utcBadgeColor;
        ctx.fillText(utcBadgeText, hudX + 253, hudY + 16);

        // Timer badge no canto
        const timerText = `${String(currentSec).padStart(2, '0')}s`;
        ctx.textAlign = 'right';
        ctx.fillStyle = isMicroTiming ? '#3afd60' : (currentSec > 57 ? '#ef4444' : '#38bdf8');
        ctx.fillText(timerText, hudX + HUD_W - 8, hudY + 16);
        ctx.textAlign = 'left';

        // Linha divisória fina
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.moveTo(hudX + 6, hudY + 24);
        ctx.lineTo(hudX + HUD_W - 6, hudY + 24);
        ctx.stroke();

        // 4. Bloco Central: Direção Grande com Destaque e Micro-Timing
        let badgeBg = 'rgba(255,255,255,0.04)';
        let badgeTextColor = '#94a3b8';
        let badgeText = '⚪ NEUTRO (OBSERVE)';

        if (ultraBlockedReason) {
            badgeBg = 'rgba(234,179,8,0.12)';
            badgeTextColor = '#eab308';
            badgeText = isGoldenHour ? '⚠️ EXIGE POC (FLUXO SÓ)' : '🌙 PAUSA: REAL PROTEGIDO';
        } else if (signalDirection === 'CALL') {
            if (isOffGoldenWarning) {
                badgeBg = 'rgba(245,158,11,0.18)';
                badgeTextColor = '#fbbf24';
                badgeText = isMicroTiming ? '🟡 DEMO: CALL ▲ (OFF-UTC)' : (currentSec < 55 ? `⏳ DEMO ARMA CALL (${55 - currentSec}s)` : '⛔ VELA EXPIRADA');
            } else {
                badgeBg = isMicroTiming ? (isIcebergAbsorbed ? 'rgba(56,189,248,0.30)' : 'rgba(58,253,96,0.25)') : 'rgba(58,253,96,0.12)';
                badgeTextColor = isIcebergAbsorbed ? '#38bdf8' : (isHybrid ? '#38bdf8' : '#3afd60');
                if (isMicroTiming) {
                    badgeText = isIcebergAbsorbed ? '🧊 ICEBERG: CALL ▲' : (isHybrid ? '⚡ DISPARO: CALL ▲' : '🟢 ENTRAR: CALL ▲');
                } else if (currentSec < 55) {
                    badgeText = isIcebergAbsorbed ? `🧊 ARMA ICEBERG (em ${55 - currentSec}s)` : (isHybrid ? `⏳ ARMA CALL (em ${55 - currentSec}s)` : `⏳ AGUARDE :55s`);
                } else {
                    badgeText = '⛔ VELA EXPIRADA';
                }
            }
        } else if (signalDirection === 'PUT') {
            if (isOffGoldenWarning) {
                badgeBg = 'rgba(245,158,11,0.18)';
                badgeTextColor = '#fbbf24';
                badgeText = isMicroTiming ? '🟡 DEMO: PUT ▼ (OFF-UTC)' : (currentSec < 55 ? `⏳ DEMO ARMA PUT (${55 - currentSec}s)` : '⛔ VELA EXPIRADA');
            } else {
                badgeBg = isMicroTiming ? (isIcebergAbsorbed ? 'rgba(244,114,182,0.30)' : 'rgba(245,67,67,0.25)') : 'rgba(245,67,67,0.12)';
                badgeTextColor = isIcebergAbsorbed ? '#f472b6' : (isHybrid ? '#f472b6' : '#f54343');
                if (isMicroTiming) {
                    badgeText = isIcebergAbsorbed ? '🧊 ICEBERG: PUT ▼' : (isHybrid ? '⚡ DISPARO: PUT ▼' : '🔴 ENTRAR: PUT ▼');
                } else if (currentSec < 55) {
                    badgeText = isIcebergAbsorbed ? `🧊 ARMA ICEBERG (em ${55 - currentSec}s)` : (isHybrid ? `⏳ ARMA PUT (em ${55 - currentSec}s)` : `⏳ AGUARDE :55s`);
                } else {
                    badgeText = '⛔ VELA EXPIRADA';
                }
            }
        }

        ctx.fillStyle = badgeBg;
        ctx.beginPath();
        ctx.roundRect(hudX + 8, hudY + 30, HUD_W - 16, 32, 5);
        ctx.fill();

        ctx.font = 'bolder 14px monospace';
        ctx.fillStyle = badgeTextColor;
        ctx.fillText(badgeText, hudX + 14, hudY + 52);

        // Score % no canto do badge
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'right';
        ctx.fillStyle = badgeTextColor;
        ctx.fillText(`${signalScore}%`, hudX + HUD_W - 14, hudY + 51);
        ctx.textAlign = 'left';

        // 5. Barra de Confluência Proporcional
        const barX = hudX + 8;
        const barY = hudY + 68;
        const barW = HUD_W - 16;
        const barH = 5;

        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        ctx.beginPath();
        ctx.roundRect(barX, barY, barW, barH, 2);
        ctx.fill();

        const fillW = Math.round((barW * signalScore) / 100);
        if (fillW > 0) {
            ctx.fillStyle = signalDirection === 'CALL'
                ? '#3afd60'
                : signalDirection === 'PUT'
                    ? '#f54343'
                    : '#38bdf8';
            ctx.beginPath();
            ctx.roundRect(barX, barY, fillW, barH, 2);
            ctx.fill();
        }

        // 6. Linha de Motivo / Gatilho Identificado
        ctx.font = 'bold 9px "Segoe UI", Arial';
        ctx.fillStyle = '#cbd5e1';
        const reasonText = activeReasons.slice(0, 2).join(' • ');
        ctx.fillText(reasonText, hudX + 10, hudY + 90);

        // 7. Rodapé de Status do Timing
        let timingMsg = '';
        let timingColor = '#64748b';

        if (isEntryWindow) {
            if (signalDirection !== 'NEUTRAL') {
                timingMsg = `⚡ ENTRADA PRÓX. VELA (${60 - currentSec}s) — CLIQUE!`;
                timingColor = '#facc15';
            } else {
                timingMsg = `⏱️ Janela aberta (${60 - currentSec}s) — Sem confluência`;
                timingColor = '#94a3b8';
            }
        } else if (isEarlyStage) {
            const targetSec = _ultraSniperStrict ? 55 : 50;
            timingMsg = `⏳ Acumulando fluxo... (${Math.max(0, targetSec - currentSec)}s p/ disparo)`;
            timingColor = '#64748b';
        } else {
            timingMsg = '⌛ Ordem enviada — Aguarde abertura';
            timingColor = '#38bdf8';
        }

        ctx.font = 'bold 10px "Segoe UI", Arial';
        ctx.fillStyle = timingColor;
        ctx.fillText(timingMsg, hudX + 10, hudY + 115);

        ctx.restore();
    } catch (err) {
        console.warn('[Signal HUD Error]', err);
    }
}

window.renderSignalHUD = renderSignalHUD;
