/*
 * FASE 1 — ABSORÇÃO ORIENTADA A RESULTADO (SHADOW MODE)
 * Regra: totalVol >= ratio*avgVol(20) E |high-low| <= maxRangePips*pip
 * Direção: delta<0 = compradores absorvendo (CALL), delta>0 = vendedores absorvendo (PUT)
 * Shadow mode puro: não altera score, timing ou execução.
 */

// Configurações (localStorage)
const ABS_VOL_RATIO = parseFloat(localStorage.getItem('vamod_absorption_vol_ratio') || '1.5');
const ABS_MAX_RANGE_PIPS = parseFloat(localStorage.getItem('vamod_absorption_max_range_pips') || '2');
const PIP = 1e-5;

// Telemetria global
if (!window._absorptionAudit) {
    window._absorptionAudit = {
        totalAbsorptions: 0,
        absorptionCalls: 0,
        absorptionPuts: 0,
        wins: 0,
        losses: 0,
        winRate: '0.0%'
    };
}
if (!window._absorptionSignalLog) {
    window._absorptionSignalLog = [];
}

// Função de cálculo (chamada após delta = buymaxall - sellmaxall)
function _calcAbsorptionResult(candle, delta, avgVol) {
    const totalVol = candle.totalVol || 0;
    const range = Math.abs(candle.highPrice - candle.lowPrice);
    const isHighVol = totalVol >= ABS_VOL_RATIO * avgVol;
    const isNarrowRange = range <= ABS_MAX_RANGE_PIPS * PIP;
    if (!isHighVol || !isNarrowRange || delta === 0) return { result: false, direction: null };
    const direction = delta < 0 ? 'CALL' : 'PUT';
    return { result: true, direction };
}

// Integração no loop principal (após delta = buymaxall - sellmaxall, linha ~1917)
// avgVol = média de totalVol das últimas 20 velas (calculada antes do loop)
// Exemplo de uso dentro do loop:
// const abs = _calcAbsorptionResult(currentCandle, delta, avgVol);
// currentCandle.absorptionResult = abs.result;
// currentCandle.absorptionDirection = abs.direction;

// Push em all_cd_info (linha ~2764) — adicionar campos:
// absorptionResult: currentCandle.absorptionResult || false,
// absorptionDirection: currentCandle.absorptionDirection || null

// Flag visual no HUD (após render do delta):
// if (currentCandle.absorptionResult) {
//     ctx.fillStyle = currentCandle.absorptionDirection === 'CALL' ? '#00ffb2' : '#ff4d4d';
//     ctx.fillText(currentCandle.absorptionDirection === 'CALL' ? 'ABS↑' : 'ABS↓', currentCandle.candleX, currentCandle.y - 60);
// }

// Exportador global
window.exportAbsorptionAudit = function() {
    const a = window._absorptionAudit;
    const total = a.absorptionCalls + a.absorptionPuts;
    a.winRate = total > 0 ? ((a.wins / total) * 100).toFixed(1) + '%' : '0.0%';
    console.log(JSON.stringify({ audit: a, lastSignals: window._absorptionSignalLog.slice(-50) }, null, 2));
    return { audit: a, lastSignals: window._absorptionSignalLog.slice(-50) };
};
