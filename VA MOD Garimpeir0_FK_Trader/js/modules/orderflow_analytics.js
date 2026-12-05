/**
 * VA MOD Garimpeiro FK Trader - Módulo de Analíticos de Order Flow
 * Responsável por: Cumulative Delta (CD), Delta Decay (Exhaustion),
 * Bid/Ask VWAP, Naked POCs com tracking em tempo real e Micro-VWAP Ancorada institucional.
 */

/**
 * Converte preço real -> coordenada Y pixel do footprint
 * Usa candleRowHeight e qnticks armazenados em cada cd_info
 */
function priceToY(price, c, canvasHeight) {
    // [FOOTPRINT-1] escala da coluna (mesma dos tijolos)
    if (!c.levels || c.levels.length < 2) return c.y;
    const high = c.highPrice;
    const low  = c.lowPrice;
    if (high === low) return canvasHeight - c.candleRowHeight;
    const p = Math.max(low, Math.min(high, price));
    const yTop    = canvasHeight - c.candleRowHeight * c.qnticks;
    const yBottom = canvasHeight - c.candleRowHeight;
    const ratio   = (high - p) / (high - low);
    return yTop + ratio * (yBottom - yTop);
}

/**
 * Renderiza Indicadores Analíticos de Order Flow (Cumulative Delta, Delta Decay, Bid/Ask VWAP, Naked POCs, Micro-VWAP Ancorada)
 */
function renderOrderFlowAnalytics(ctx, canvas, all_cd_info, details, vwap_on) {
    if (details !== 1 || all_cd_info.length === 0) return;
    const viewW = (typeof window.vamodViewW === 'function') ? window.vamodViewW(canvas) : (canvas.clientWidth || canvas.width);
    const viewH = (typeof window.vamodViewH === 'function') ? window.vamodViewH(canvas) : (canvas.clientHeight || canvas.height);

    let running_cd = 0;
    let cumBuyVol = 0, cumBuyPV = 0;
    let cumSellVol = 0, cumSellPV = 0;
    let buyVwapPath = [], sellVwapPath = [];
    let nakedPOCs = [];

    // Varremos de trás pra frente (mais velha -> mais nova)
    for (let k = all_cd_info.length - 1; k >= 0; k--) {
        let current = all_cd_info[k];
        
        // --- 1. Cumulative Delta ---
        running_cd += current.delta;

        // --- [OF-A5] POC direction vs close (POC↑ / POC↓) ---
        {
            if (current.pocPrice && current.close) {
                const _pocAbove = current.pocPrice > current.close;
                ctx.fillStyle = _pocAbove ? '#f54343' : '#3afd60';
                const _pocStr  = _pocAbove ? 'POC↑' : 'POC↓';
                if (typeof footprintStyle !== 'undefined' && footprintStyle === 'dual_tile' && details === 1) {
                    ctx.font = 'bold 11px "Segoe UI", Verdana, sans-serif';
                    ctx.fillText(_pocStr, current.x, current.y - 128);
                } else {
                    ctx.font = '13px Verdana';
                    ctx.fillText(_pocStr, current.x, current.y - (current.vremya_size * 17.6));
                }
            }
        }

        // --- [OF-A4] Volume Spike (🔥 SPK) ---
        {
            const _spkLookback = 10;
            const _spkRatio = (typeof vol_spike_ratio !== 'undefined' ? vol_spike_ratio : 1.5);
            let _spkSum = 0, _spkCount = 0;
            for (let _si = k + 1; _si < Math.min(k + 1 + _spkLookback, all_cd_info.length); _si++) {
                _spkSum += (all_cd_info[_si].buy || 0) + (all_cd_info[_si].sell || 0) || all_cd_info[_si].totalVol || 0;
                _spkCount++;
            }
            if (_spkCount > 0) {
                const _spkAvg = _spkSum / _spkCount;
                const _curVol = (current.buy || 0) + (current.sell || 0) || current.totalVol || 0;
                if (_curVol >= _spkAvg * _spkRatio) {
                    ctx.fillStyle = '#ff9900';
                    if (typeof footprintStyle !== 'undefined' && footprintStyle === 'dual_tile' && details === 1) {
                        ctx.font = 'bold 11px "Segoe UI", Verdana, sans-serif';
                        ctx.fillText('🔥SPK', current.x, current.y - 114);
                    } else {
                        ctx.font = '13px Verdana';
                        ctx.fillText('🔥SPK', current.x, current.y - (current.vremya_size * 16.0));
                    }
                }
            }
        }

        // --- [OF-A3] Volume total da vela (VOL) ---
        {
            const _vol = (current.buy || 0) + (current.sell || 0) || current.totalVol || 0;
            ctx.fillStyle = 'rgba(255,255,255,0.65)';
            if (typeof footprintStyle !== 'undefined' && footprintStyle === 'dual_tile' && details === 1) {
                ctx.font = '10px "Segoe UI", Verdana, sans-serif';
                ctx.fillText('V' + _vol, current.x, current.y - 100);
            } else {
                ctx.font = '13px Verdana';
                ctx.fillText('V' + _vol, current.x, current.y - (current.vremya_size * 14.4));
            }
        }

        // --- [OF-A2] Ratio Buy/Sell (B/S) ---
        {
            const _buy  = current.buy  || 0;
            const _sell = current.sell || 0;
            const _tot  = _buy + _sell || 1;
            const _bPct = Math.round((_buy  / _tot) * 100);
            const _sPct = 100 - _bPct;
            ctx.fillStyle = _bPct > 55 ? '#3afd60' : _bPct < 45 ? '#f54343' : '#a0a0a0';
            if (typeof footprintStyle !== 'undefined' && footprintStyle === 'dual_tile' && details === 1) {
                ctx.font = 'bold 11px "Segoe UI", Verdana, sans-serif';
                ctx.fillText(_bPct + '/' + _sPct, current.x, current.y - 86);
            } else {
                ctx.font = '14px Verdana';
                ctx.fillText(_bPct + '/' + _sPct, current.x, current.y - (current.vremya_size * 12.8));
            }
        }

        // --- [OF-A1] Delta da vela (Δ) ---
        {
            const _d = current.delta;
            ctx.fillStyle = _d > 0 ? '#3afd60' : _d < 0 ? '#f54343' : '#ffffff';
            if (typeof footprintStyle !== 'undefined' && footprintStyle === 'dual_tile' && details === 1) {
                ctx.font = 'bold 11px "Segoe UI", Verdana, sans-serif';
                ctx.fillText('Δ' + (_d > 0 ? '+' : '') + _d, current.x, current.y - 72);
            } else {
                ctx.font = '14px Verdana';
                ctx.fillText('Δ' + (_d > 0 ? '+' : '') + _d, current.x, current.y - (current.vremya_size * 11.2));
            }
        }

        ctx.fillStyle = running_cd > 0 ? '#3afd60' : running_cd < 0 ? '#f54343' : '#ffffff';
        if (typeof footprintStyle !== 'undefined' && footprintStyle === 'dual_tile' && details === 1) {
            ctx.font = 'bold 11px "Segoe UI", Verdana, sans-serif';
            ctx.fillText("CD:" + (running_cd > 0 ? '+' : '') + running_cd, current.x, current.y - 58);
        } else {
            ctx.font = '14px Verdana';
            ctx.fillText("CD:" + (running_cd > 0 ? '+' : '') + running_cd, current.x, current.y - (current.vremya_size * 9.6));
        }

        // --- 2. Delta Decay (Exhaustion) ---
        if (k <= all_cd_info.length - 3) {
            let prev1 = all_cd_info[k + 1];
            let prev2 = all_cd_info[k + 2];
            
            if (current.isBullish && prev1.isBullish && prev2.isBullish) {
                if (current.delta > 0 && prev1.delta > 0 && prev2.delta > 0) {
                    if (current.delta < prev1.delta && prev1.delta < prev2.delta) {
                        ctx.font = '18px Verdana';
                        ctx.fillStyle = '#ff9900';
                        ctx.fillText("⏳", current.candleX - 10, current.y - (current.vremya_size * 10.6));
                    }
                }
            }
            if (current.isBearish && prev1.isBearish && prev2.isBearish) {
                if (current.delta < 0 && prev1.delta < 0 && prev2.delta < 0) {
                    if (current.delta > prev1.delta && prev1.delta > prev2.delta) {
                        ctx.font = '18px Verdana';
                        ctx.fillStyle = '#ff9900';
                        ctx.fillText("⏳", current.candleX - 10, current.y - (current.vremya_size * 10.6));
                    }
                }
            }
        }

        // --- 3. Bid/Ask VWAP — volume real ponderado por nível (Opção A) ---
        if (vwap_on === 1 && current.levels) {
            for (const lv of current.levels) {
                if (lv.vol <= 0) continue;
                const bVol = lv.buy !== undefined ? lv.buy : (lv.isBuy ? lv.vol : 0);
                const sVol = lv.sell !== undefined ? lv.sell : (lv.isBuy ? 0 : lv.vol);
                if (bVol > 0) {
                    cumBuyVol += bVol;
                    cumBuyPV  += lv.price * bVol;
                }
                if (sVol > 0) {
                    cumSellVol += sVol;
                    cumSellPV  += lv.price * sVol;
                }
            }
            if (cumBuyVol > 0) {
                const buyVwapPrice = cumBuyPV / cumBuyVol;
                buyVwapPath.push({ x: current.candleX, y: priceToY(buyVwapPrice, current, viewH) });
            }
            if (cumSellVol > 0) {
                const sellVwapPrice = cumSellPV / cumSellVol;
                sellVwapPath.push({ x: current.candleX, y: priceToY(sellVwapPrice, current, viewH) });
            }
        }

        // --- 4. Naked POCs ---
        for (let p = nakedPOCs.length - 1; p >= 0; p--) {
            let poc = nakedPOCs[p];
            if (poc.active) {
                let cHigh = Math.max(current.highPrice, current.lowPrice);
                let cLow = Math.min(current.highPrice, current.lowPrice);
                if (poc.price >= cLow && poc.price <= cHigh) {
                    poc.active = false;
                    poc.endX = current.candleX;
                }
            }
        }

        let imbalance = Math.abs(current.delta) / current.totalVol;
        if (imbalance >= 0.65 && current.totalVol > 15) {
            nakedPOCs.push({
                price: current.pocPrice,
                startX: current.candleX,
                endX: viewW,
                isBuy: current.delta > 0,
                active: true
            });
        }
    }

    // --- Desenhar Bid/Ask VWAP ---
    if (vwap_on === 1) {
        if (buyVwapPath.length > 1) {
            ctx.beginPath();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = '#00ff00';
            ctx.lineWidth = 1.5;
            ctx.moveTo(buyVwapPath[0].x, buyVwapPath[0].y);
            for (let n = 1; n < buyVwapPath.length; n++) ctx.lineTo(buyVwapPath[n].x, buyVwapPath[n].y);
            ctx.stroke();
        }
        if (sellVwapPath.length > 1) {
            ctx.beginPath();
            ctx.setLineDash([4, 4]);
            ctx.strokeStyle = '#ff0000';
            ctx.lineWidth = 1.5;
            ctx.moveTo(sellVwapPath[0].x, sellVwapPath[0].y);
            for (let n = 1; n < sellVwapPath.length; n++) ctx.lineTo(sellVwapPath[n].x, sellVwapPath[n].y);
            ctx.stroke();
        }
        ctx.setLineDash([]);
    }

    // --- Desenhar Naked POCs ---
    const pocRef = all_cd_info.length > 0 ? all_cd_info[0] : null;
    ctx.setLineDash([2, 2]);
    ctx.lineWidth = 1.5;
    for (let poc of nakedPOCs) {
        if (!pocRef) continue;
        const pocY = priceToY(poc.price, pocRef, viewH);
        ctx.beginPath();
        ctx.strokeStyle = poc.isBuy ? '#00ff00' : '#ff0000';
        let finalX = poc.active ? viewW : poc.endX;
        ctx.moveTo(poc.startX, pocY);
        ctx.lineTo(finalX, pocY);
        ctx.stroke();
    }
    ctx.setLineDash([]);

    // Micro-VWAP Dinâmica (Rolling 6 Velas)
    if (vwap_on === 1) {
        let vwapPath = [];
        const ROLLING_WINDOW = 6;

        for (let k = all_cd_info.length - 1; k >= 0; k--) {
            let winVol = 0, winPV = 0;
            const startIdx = Math.min(all_cd_info.length - 1, k + ROLLING_WINDOW - 1);

            for (let w = startIdx; w >= k; w--) {
                const c = all_cd_info[w];
                if (!c.levels) continue;
                for (const lv of c.levels) {
                    if (lv.vol > 0) {
                        winVol += lv.vol;
                        winPV  += lv.price * lv.vol;
                    }
                }
            }

            if (winVol > 0) {
                const vwapPrice = winPV / winVol;
                vwapPath.push({ x: all_cd_info[k].candleX, y: priceToY(vwapPrice, all_cd_info[k], viewH) });
            }
        }
        if (vwapPath.length > 1) {
            ctx.beginPath();
            ctx.strokeStyle = '#e040fb';
            ctx.lineWidth = 2;
            for (let k = 0; k < vwapPath.length; k++) {
                if (k === 0) ctx.moveTo(vwapPath[k].x, vwapPath[k].y);
                else ctx.lineTo(vwapPath[k].x, vwapPath[k].y);
            }
            ctx.stroke();
            ctx.lineWidth = 1;
        }
    }
}

window.priceToY = priceToY;
window.renderOrderFlowAnalytics = renderOrderFlowAnalytics;
