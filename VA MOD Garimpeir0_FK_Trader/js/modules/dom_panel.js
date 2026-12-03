/**
 * VA MOD Garimpeiro FK Trader - Módulo DOM Panel (Cyber Terminal 2026)
 * Responsável pela renderização do Ladder DOM 3 colunas, barra Tug-of-War,
 * Snap-to-Grid estável, Tape 15s, Depth Bars, POC e Configurações in-DOM.
 */

function _getDomConfig() {
    if (window._vamod_dom_cfg) return window._vamod_dom_cfg;
    const defaults = {
        levels: 50,
        minTicks: 0,
        icebergMin: 12,
        showDepthBars: true,
        showDeltaBars: true,
        showTape15s: true,
        showPocMarker: true,
        staticLock: true,
        showValueArea: true,
        showRecentPrints: true,
        showImbalance: true,
        showHeatmap: true,
        showOhlMarkers: true,
        showTimingBar: true,
        showInsideMarket: true,
        showAlertGlow: true,
        showCvdSparkline: true,
        priceCutDigits: 0,
        fullPrice: true,
        priceStep: 0,
        showSweepMarkers: true,
        showLvnGaps: true,
        showEventCol: true,
        showVLines: false,
        showHLines: false,
        gridOpacity: 'light'
    };
    try {
        const saved = JSON.parse(localStorage.getItem('vamod_dom_config') || 'null');
        window._vamod_dom_cfg = Object.assign({}, defaults, saved || {});
    } catch (e) {
        window._vamod_dom_cfg = defaults;
    }
    return window._vamod_dom_cfg;
}

function _saveDomConfig(cfg) {
    window._vamod_dom_cfg = cfg;
    try {
        localStorage.setItem('vamod_dom_config', JSON.stringify(cfg));
    } catch (e) {}
}

function _toggleDomSettingsModal(anchorX, anchorY) {
    let modal = document.getElementById('vamod-dom-settings-modal');
    if (modal) {
        modal.remove();
        return;
    }
    const cfg = _getDomConfig();
    modal = document.createElement('div');
    modal.id = 'vamod-dom-settings-modal';
    modal.style.cssText = `
        position: fixed;
        right: 22px;
        top: ${Math.max(50, Math.min(window.innerHeight - 320, (anchorY || 70) + 12))}px;
        width: 265px;
        background: rgba(6, 10, 24, 0.97);
        border: 1px solid #38bdf8;
        border-radius: 8px;
        padding: 12px 14px;
        color: #e2e8f0;
        font-family: "Segoe UI", Arial, sans-serif;
        font-size: 12px;
        z-index: 99999;
        box-shadow: 0 0 22px rgba(56, 189, 248, 0.35);
    `;
    modal.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid rgba(56,189,248,0.25);padding-bottom:6px">
            <strong style="color:#38bdf8;font-size:12px">⚙️ CONFIGURAÇÃO DO DOM</strong>
            <span id="vdom-cfg-close" style="cursor:pointer;color:#94a3b8;font-weight:bold;padding:0 4px">✕</span>
        </div>
        <div style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center">
            <label>Níveis do Ladder:</label>
            <select id="vdom-cfg-levels" style="background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:2px 6px">
                <option value="25" ${cfg.levels == 25 ? 'selected' : ''}>25</option>
                <option value="35" ${cfg.levels == 35 ? 'selected' : ''}>35</option>
                <option value="50" ${cfg.levels == 50 ? 'selected' : ''}>50</option>
            </select>
        </div>
        <div style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center">
            <label title="Quantos dígitos do início da taxa esconder (estilo Quantower/Bookmap)">Cortar Dígitos Taxa:</label>
            <select id="vdom-cfg-cut" style="background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:2px 6px">
                <option value="0" ${cfg.priceCutDigits == 0 ? 'selected' : ''}>0 (Completa)</option>
                <option value="3" ${cfg.priceCutDigits == 3 ? 'selected' : ''}>3 dígitos</option>
                <option value="5" ${cfg.priceCutDigits == 5 ? 'selected' : ''}>5 dígitos</option>
                <option value="7" ${cfg.priceCutDigits == 7 ? 'selected' : ''}>7 dígitos</option>
                <option value="8" ${cfg.priceCutDigits == 8 ? 'selected' : ''}>8 dígitos (Quantower)</option>
                <option value="9" ${cfg.priceCutDigits == 9 ? 'selected' : ''}>9 dígitos</option>
                <option value="10" ${cfg.priceCutDigits == 10 ? 'selected' : ''}>10 dígitos</option>
            </select>
        </div>
        <div style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:6px">
            <label title="Distância exata entre cada linha do DOM (0 = Auto)">Passo da Taxa (Step):</label>
            <input id="vdom-cfg-step" type="number" step="any" min="0" value="${cfg.priceStep || 0}" placeholder="0 = Auto" style="width:105px;background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:2px 6px;font-family:monospace">
        </div>
        <div style="margin-bottom:8px;font-size:11px">
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-fullprice" ${cfg.fullPrice !== false ? 'checked' : ''}> Taxa Absoluta (preço completo)
            </label>
        </div>
        <div style="margin-bottom:8px;display:flex;justify-content:space-between;align-items:center">
            <label title="Oculta níveis com ticks acumulados abaixo do mínimo (reduz ruído)">Filtro de Ruído (min ticks):</label>
            <select id="vdom-cfg-minticks" style="background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:2px 6px">
                <option value="0"  ${(cfg.minTicks||0) == 0  ? 'selected' : ''}>0 (Sem Filtro)</option>
                <option value="2"  ${(cfg.minTicks||0) == 2  ? 'selected' : ''}>2 ticks</option>
                <option value="5"  ${(cfg.minTicks||0) == 5  ? 'selected' : ''}>5 ticks</option>
                <option value="10" ${(cfg.minTicks||0) == 10 ? 'selected' : ''}>10 ticks</option>
                <option value="20" ${(cfg.minTicks||0) == 20 ? 'selected' : ''}>20 ticks</option>
            </select>
        </div>
        <div style="margin-bottom:10px;display:flex;justify-content:space-between;align-items:center">
            <label>Mín. Iceberg:</label>
            <select id="vdom-cfg-ice" style="background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:2px 6px">
                <option value="8" ${cfg.icebergMin == 8 ? 'selected' : ''}>8 ctrs</option>
                <option value="12" ${cfg.icebergMin == 12 ? 'selected' : ''}>12 ctrs</option>
                <option value="20" ${cfg.icebergMin == 20 ? 'selected' : ''}>20 ctrs</option>
            </select>
        </div>
        <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:10px;font-size:11px">
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-bars" ${cfg.showDepthBars ? 'checked' : ''}> Barras de Liquidez BID/ASK
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-deltabars" ${cfg.showDeltaBars !== false ? 'checked' : ''}> Barras Coloridas na Coluna DELTA
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-tape" ${cfg.showTape15s ? 'checked' : ''}> Barra Tape 15s (Velocidade/Delta)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-poc" ${cfg.showPocMarker ? 'checked' : ''}> Destacar POC da Vela no DOM
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-lock" ${cfg.staticLock !== false ? 'checked' : ''}> Trava de Escada (Jigsaw Static Lock)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-va" ${cfg.showValueArea !== false ? 'checked' : ''}> Session Profile & Value Area (VAH/VAL)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-prints" ${cfg.showRecentPrints !== false ? 'checked' : ''}> Prints 5s & Absorção (ABS)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-imb" ${cfg.showImbalance !== false ? 'checked' : ''}> Imbalance Diagonal (3x)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-heat" ${cfg.showHeatmap !== false ? 'checked' : ''}> Heatmap Histórico (Bookmap)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-ohl" ${cfg.showOhlMarkers !== false ? 'checked' : ''}> Marcadores O / H / L da Vela
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-sweep" ${cfg.showSweepMarkers !== false ? 'checked' : ''}> Marcadores Sweep (PH / PL / SWP)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-lvn" ${cfg.showLvnGaps !== false ? 'checked' : ''}> Vácuo de Liquidez (Micro-FVG / GAP)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-eventcol" ${cfg.showEventCol !== false ? 'checked' : ''}> Coluna de Eventos (EVENT / ABS / MANIP)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-timing" ${cfg.showTimingBar !== false ? 'checked' : ''}> Régua de Timing :55s (Janela de Ouro)
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-inside" ${cfg.showInsideMarket !== false ? 'checked' : ''}> Inside Market & Spread
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-glow" ${cfg.showAlertGlow !== false ? 'checked' : ''}> Alerta Glow em ABS/MANIP
            </label>
            <label style="cursor:pointer;display:flex;align-items:center;gap:6px">
                <input type="checkbox" id="vdom-cfg-cvd" ${cfg.showCvdSparkline !== false ? 'checked' : ''}> CVD Sparkline (Rodapé)
            </label>
        </div>
        <div style="border-top:1px solid rgba(56,189,248,0.15);padding-top:8px;margin-bottom:8px">
            <div style="color:#38bdf8;font-size:10px;font-weight:bold;margin-bottom:6px;letter-spacing:0.5px">▦ GRADE DO LADDER</div>
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px">
                <label style="cursor:pointer;display:flex;align-items:center;gap:5px;flex:1">
                    <input type="checkbox" id="vdom-cfg-vlines" ${cfg.showVLines ? 'checked' : ''}> Linhas Verticais
                </label>
                <label style="cursor:pointer;display:flex;align-items:center;gap:5px;flex:1">
                    <input type="checkbox" id="vdom-cfg-hlines" ${cfg.showHLines ? 'checked' : ''}> Linhas Horizontais
                </label>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center">
                <label>Opacidade:</label>
                <select id="vdom-cfg-gridopacity" style="background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:4px;padding:2px 6px">
                    <option value="light"  ${(cfg.gridOpacity||'light') === 'light'  ? 'selected' : ''}>Discreta</option>
                    <option value="medium" ${(cfg.gridOpacity||'light') === 'medium' ? 'selected' : ''}>Média</option>
                    <option value="strong" ${(cfg.gridOpacity||'light') === 'strong' ? 'selected' : ''}>Visível</option>
                </select>
            </div>
        </div>
        <button id="vdom-cfg-reset" style="width:100%;padding:6px;background:rgba(239,68,68,0.18);border:1px solid #ef4444;color:#f87171;border-radius:4px;cursor:pointer;font-weight:bold;font-size:11px">
            🗑️ ZERAR ACUMULADO DO DOM
        </button>
    `;
    document.body.appendChild(modal);

    const sync = () => {
        const next = {
            levels: Number(document.getElementById('vdom-cfg-levels').value) || 50,
            minTicks: Number(document.getElementById('vdom-cfg-minticks').value) || 0,
            icebergMin: Number(document.getElementById('vdom-cfg-ice').value) || 12,
            showDepthBars: document.getElementById('vdom-cfg-bars').checked,
            showDeltaBars: document.getElementById('vdom-cfg-deltabars').checked,
            showTape15s: document.getElementById('vdom-cfg-tape').checked,
            showPocMarker: document.getElementById('vdom-cfg-poc').checked,
            staticLock: document.getElementById('vdom-cfg-lock').checked,
            showValueArea: document.getElementById('vdom-cfg-va').checked,
            showRecentPrints: document.getElementById('vdom-cfg-prints').checked,
            showImbalance: document.getElementById('vdom-cfg-imb').checked,
            showHeatmap: document.getElementById('vdom-cfg-heat').checked,
            showOhlMarkers: document.getElementById('vdom-cfg-ohl').checked,
            showSweepMarkers: document.getElementById('vdom-cfg-sweep').checked,
            showLvnGaps: document.getElementById('vdom-cfg-lvn').checked,
            showEventCol: document.getElementById('vdom-cfg-eventcol').checked,
            showTimingBar: document.getElementById('vdom-cfg-timing').checked,
            showInsideMarket: document.getElementById('vdom-cfg-inside').checked,
            showAlertGlow: document.getElementById('vdom-cfg-glow').checked,
            showCvdSparkline: document.getElementById('vdom-cfg-cvd').checked,
            priceCutDigits: Number(document.getElementById('vdom-cfg-cut').value) || 0,
            fullPrice: document.getElementById('vdom-cfg-fullprice').checked,
            priceStep: Math.max(0, Number(document.getElementById('vdom-cfg-step').value) || 0),
            showVLines: document.getElementById('vdom-cfg-vlines').checked,
            showHLines: document.getElementById('vdom-cfg-hlines').checked,
            gridOpacity: document.getElementById('vdom-cfg-gridopacity').value
        };
        _saveDomConfig(next);
        window._vamod_dom_step = next.priceStep > 0 ? next.priceStep : null;
        window._vamod_dom_locked_center = null;
    };
    ['vdom-cfg-levels', 'vdom-cfg-minticks', 'vdom-cfg-ice', 'vdom-cfg-bars', 'vdom-cfg-deltabars', 'vdom-cfg-tape', 'vdom-cfg-poc',
     'vdom-cfg-lock', 'vdom-cfg-va', 'vdom-cfg-prints', 'vdom-cfg-imb', 'vdom-cfg-heat', 'vdom-cfg-ohl',
     'vdom-cfg-timing', 'vdom-cfg-inside', 'vdom-cfg-glow', 'vdom-cfg-cvd', 'vdom-cfg-cut', 'vdom-cfg-step', 'vdom-cfg-fullprice', 'vdom-cfg-sweep', 'vdom-cfg-lvn', 'vdom-cfg-eventcol',
     'vdom-cfg-vlines', 'vdom-cfg-hlines', 'vdom-cfg-gridopacity'].forEach(id => {
        document.getElementById(id).addEventListener('change', sync);
    });
    document.getElementById('vdom-cfg-close').addEventListener('click', () => modal.remove());
    document.getElementById('vdom-cfg-reset').addEventListener('click', () => {
        if (window._vamod_dom_accum) window._vamod_dom_accum.clear();
        if (window._vamod_dom_current_snapshot) window._vamod_dom_current_snapshot.clear();
        if (window._vamod_dom_session_vp) window._vamod_dom_session_vp.clear();
        if (window._vamod_dom_heatmap) window._vamod_dom_heatmap.clear();
        if (window._vamod_dom_pres_acum) window._vamod_dom_pres_acum.clear();
        if (window._vamod_dom_abs_count) window._vamod_dom_abs_count.clear();
        if (window._vamod_dom_abs_prev) window._vamod_dom_abs_prev.clear();
        if (window._vamod_dom_manip_frames) window._vamod_dom_manip_frames.clear();
        window._vamod_dom_hist = {};
        window._vamod_dom_step = null;
        window._vamod_dom_locked_center = null;
        modal.remove();
    });
}

function renderDOMPanel(ctx, canvas, tickszero, zeroticksell, candlesdata, data, obrez, candleHeightPct) {
    let odList = [];
    const domCfg = _getDomConfig();
    const viewW = (typeof window.vamodViewW === 'function') ? window.vamodViewW(canvas) : (canvas.clientWidth || canvas.width);
    const viewH = (typeof window.vamodViewH === 'function') ? window.vamodViewH(canvas) : (canvas.clientHeight || canvas.height);
    if (canvas && !canvas._vamodDomClickBound) {
        canvas._vamodDomClickBound = true;
        canvas.addEventListener('click', (ev) => {
            const rect = canvas.getBoundingClientRect();
            const cx = ev.clientX - rect.left;
            const cy = ev.clientY - rect.top;

            // Botão [C] (Clear Acumulado do DOM)
            const clearBox = window._vamod_dom_clear_box;
            if (clearBox && cx >= clearBox.x && cx <= clearBox.x + clearBox.w && cy >= clearBox.y && cy <= clearBox.y + clearBox.h) {
                if (window._vamod_dom_accum) window._vamod_dom_accum.clear();
                if (window._vamod_dom_current_snapshot) window._vamod_dom_current_snapshot.clear();
                if (window._vamod_dom_session_vp) window._vamod_dom_session_vp.clear();
                if (window._vamod_dom_heatmap) window._vamod_dom_heatmap.clear();
                if (window._vamod_dom_pres_acum) window._vamod_dom_pres_acum.clear();
                if (window._vamod_dom_abs_count) window._vamod_dom_abs_count.clear();
                if (window._vamod_dom_abs_prev) window._vamod_dom_abs_prev.clear();
                if (window._vamod_dom_manip_frames) window._vamod_dom_manip_frames.clear();
                window._vamod_dom_hist = {};
                window._vamod_dom_step = null;
                window._vamod_dom_locked_center = null;
                return;
            }
            // Botão [🎯] (Recenter Imediato no Preço Atual)
            const recenterBox = window._vamod_dom_recenter_box;
            if (recenterBox && cx >= recenterBox.x && cx <= recenterBox.x + recenterBox.w && cy >= recenterBox.y && cy <= recenterBox.y + recenterBox.h) {
                window._vamod_dom_force_recenter = true;
                return;
            }
            // Botão [⚙] (Configurações)
            const box = window._vamod_dom_gear_box;
            if (box && cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h) {
                _toggleDomSettingsModal(ev.clientX, ev.clientY);
            }
        });
    }
    try {
        // =========================================================================
        // MOTOR PRIMÁRIO DO DOM: TAPE & ORDER FLOW DA BARRA ATUAL (data[0].tick)
        // Processa cada tick em tempo real com algoritmo de Agressão (Lee-Ready)
        // =========================================================================
        let liveLevelsMap = new Map();
        let currentLevelsMap = new Map();

        if (data && data[0] && data[0].tick && data[0].tick.length > 0) {
            const ticks0 = data[0].tick; // [0] = mais recente, [len-1] = mais antigo
            let ticksToProcess = [];

            // Adiciona ticks do candle 0 em ordem cronológica (antigo -> novo)
            for (let i = ticks0.length - 1; i >= 0; i--) {
                ticksToProcess.push({ tick: ticks0[i], isCurrent: true });
            }

            // Se o candle atual acabou de abrir (< 15 ticks), completa com os ticks finais do candle 1
            if (ticks0.length < 15 && data[1] && data[1].tick && data[1].tick.length > 0) {
                const ticks1 = data[1].tick;
                const takeFrom1 = Math.min(30, ticks1.length);
                const prepend = [];
                for (let i = takeFrom1 - 1; i >= 0; i--) {
                    prepend.push({ tick: ticks1[i], isCurrent: false });
                }
                ticksToProcess = prepend.concat(ticksToProcess);
            }

            // Algoritmo de Tick Rule (Agressão Compradora vs Vendedora)
            let barOpen = (+data[0].open) || (+ticksToProcess[0].tick.close);
            let lastDir = +ticksToProcess[0].tick.close >= barOpen ? 'B' : 'S';

            for (let k = 0; k < ticksToProcess.length; k++) {
                const item = ticksToProcess[k];
                const currP = +item.tick.close;

                if (k > 0) {
                    const prevP = +ticksToProcess[k - 1].tick.close;
                    if (currP > prevP) {
                        lastDir = 'B';
                    } else if (currP < prevP) {
                        lastDir = 'S';
                    }
                }

                // Vincula o tick ao nível correspondente no gráfico (candlesdata[0]) se houver
                let pKey = '';
                if (candlesdata && candlesdata[0] && candlesdata[0].length > 0) {
                    let minDiff = Infinity;
                    for (let c = 0; c < candlesdata[0].length; c++) {
                        const diff = Math.abs(Number(candlesdata[0][c][0]) - currP);
                        if (diff < minDiff) {
                            minDiff = diff;
                            pKey = candlesdata[0][c][0];
                        }
                    }
                }
                if (!pKey) {
                    pKey = window.fmtPrice ? window.fmtPrice(currP) : String(currP);
                }

                let lvl = liveLevelsMap.get(pKey);
                if (!lvl) {
                    lvl = {
                        price: pKey,
                        buyVal: 0,
                        sellVal: 0,
                        totalVol: 0,
                        delta: 0,
                        count: 1,
                        lastSeen: item.isCurrent ? 0 : 1,
                        isCoincident: false
                    };
                    liveLevelsMap.set(pKey, lvl);
                }

                if (lastDir === 'B') {
                    lvl.buyVal += 1;
                } else {
                    lvl.sellVal -= 1; // mantendo convenção negativa para sell
                }
                lvl.totalVol += 1;
                lvl.delta = lvl.buyVal + lvl.sellVal;

                if (item.isCurrent) {
                    let cLvl = currentLevelsMap.get(pKey);
                    if (!cLvl) {
                        cLvl = {
                            price: pKey, buyVal: 0, sellVal: 0, totalVol: 0, delta: 0,
                            count: 1, lastSeen: 0, isCoincident: false
                        };
                        currentLevelsMap.set(pKey, cLvl);
                    }
                    if (lastDir === 'B') {
                        cLvl.buyVal += 1;
                    } else {
                        cLvl.sellVal -= 1;
                    }
                    cLvl.totalVol += 1;
                    cLvl.delta = cLvl.buyVal + cLvl.sellVal;
                }
            }
        }

        // Garante que todos os níveis de candlesdata[0] estejam no map
        if (candlesdata && candlesdata[0]) {
            const activeClose = (data[0] && data[0].tick && data[0].tick[0]) ? +data[0].tick[0].close : 0;
            for (let c = 0; c < candlesdata[0].length; c++) {
                const pKey = candlesdata[0][c][0];
                if (!liveLevelsMap.has(pKey)) {
                    const cVol = candlesdata[0][c][1];
                    const isBuy = Number(pKey) <= activeClose;
                    liveLevelsMap.set(pKey, {
                        price: pKey,
                        buyVal: isBuy ? cVol : 0,
                        sellVal: isBuy ? 0 : -cVol,
                        totalVol: cVol,
                        delta: isBuy ? cVol : -cVol,
                        count: 1,
                        lastSeen: 0,
                        isCoincident: false
                    });
                }
            }
        }

        // Mescla histórico de níveis coincidentes de tickszero se disponível
        if (tickszero && tickszero.length > 0) {
            for (let z = 0; z < tickszero.length; z++) {
                if (!tickszero[z]) continue;
                const tzPrice = tickszero[z][0];
                const tzLvl = liveLevelsMap.get(tzPrice);
                if (tzLvl) {
                    tzLvl.isCoincident = tickszero[z][2] > 0;
                    if (tickszero[z][4]) tzLvl.count = Math.max(tzLvl.count, tickszero[z][4]);
                } else if (zeroticksell && zeroticksell[z] && zeroticksell[z].total > 0) {
                    liveLevelsMap.set(tzPrice, {
                        price: tzPrice,
                        buyVal: zeroticksell[z].b,
                        sellVal: zeroticksell[z].s,
                        totalVol: zeroticksell[z].total,
                        delta: zeroticksell[z].b + zeroticksell[z].s,
                        count: tickszero[z][4] || 1,
                        lastSeen: tickszero[z][5] || 0,
                        isCoincident: tickszero[z][2] > 0
                    });
                }
            }
        }

        // =========================================================================
        // FASE 1: DOM independente da vela — ladder contínuo de 50 níveis
        // Acumula por preço ao longo dos candles (uma vez por vela nova) e gera
        // 50 níveis de preço centrados no preço atual, mesmo com volume 0.
        // =========================================================================
        if (!window._vamod_dom_accum)    window._vamod_dom_accum    = new Map();
        if (!window._vamod_dom_pres_acum) window._vamod_dom_pres_acum = new Map();

        // Identifica a vela pelo seu tempo de abertura (muda só quando a vela vira),
        // evitando dupla contagem a cada tick/frame.
        const candleKey = (data && data[0] && data[0].time !== undefined)
            ? String(data[0].time)
            : ((data && data[0] && data[0].tick && data[0].tick[0])
                ? (data[0].tick[0].provider_time || data[0].tick[0].created_at || null)
                : null);

        // Acumula por preço de forma incremental (sem dupla contagem):
        // armazena snapshot do candle atual e adiciona apenas o delta de cada frame.
        if (!window._vamod_dom_current_snapshot) window._vamod_dom_current_snapshot = new Map();
        const snap = window._vamod_dom_current_snapshot;

        if (candleKey && candleKey !== window._vamod_dom_last_candle_key) {
            // Captura delta incremental da vela que está fechando (Multi-TF Delta context)
            // Usa o acumulador running da vela atual — independente do histórico de sessão.
            if (!window._vamod_dom_candle_deltas) window._vamod_dom_candle_deltas = [];
            if (window._vamod_dom_last_candle_key) {
                const closingDelta = window._vamod_dom_candle_delta_running || 0;
                window._vamod_dom_candle_deltas.unshift(Math.round(closingDelta));
                if (window._vamod_dom_candle_deltas.length > 5) window._vamod_dom_candle_deltas.pop();
            }
            // Reseta o acumulador de delta da nova vela
            window._vamod_dom_candle_delta_running = 0;
            // Acumulação pura e persistente — sem decay entre candles.
            // Cada nível de preço mantém seus dados intactos enquanto o preço não retorna.
            // Quando o preço volta e toca o nível, novos trades somam por cima (via incremento snap).
            // Reset manual disponível via botão [C] ou modal ⚙️ → ZERAR ACUMULADO.
            snap.clear();
            // Mantém a memória de taxas institucionais intacta entre as velas M1
            window._vamod_dom_last_candle_key = candleKey;
        }

        // =========================================================================
        // TAPE REAL-TIME 15s + PRINTS 5s (Absorção)
        // =========================================================================
        if (!window._vamod_dom_session_vp)   window._vamod_dom_session_vp   = new Map();
        if (!window._vamod_dom_heatmap)       window._vamod_dom_heatmap       = new Map();
        if (!window._vamod_dom_abs_count)     window._vamod_dom_abs_count     = new Map(); // ABS×N visit counter
        if (!window._vamod_dom_abs_prev)      window._vamod_dom_abs_prev      = new Map(); // estado ABS frame anterior
        if (!window._vamod_dom_manip_frames)  window._vamod_dom_manip_frames  = new Map(); // MANIP persistence

        let tapeBuy15 = 0, tapeSell15 = 0, tapeCount15 = 0;
        const recent5sTicks = [];
        if (data && data[0] && data[0].tick && data[0].tick.length > 1) {
            const ticks0 = data[0].tick;
            const latestMs = Date.parse(ticks0[0].provider_time || ticks0[0].created_at || '') || Date.now();
            const cutoffMs = latestMs - 15000;
            const cutoff5s = latestMs - 5000;
            const chrono15 = [];
            for (let i = 0; i < ticks0.length; i++) {
                const tMs = Date.parse(ticks0[i].provider_time || ticks0[i].created_at || '');
                if (tMs && tMs < cutoffMs) break;
                chrono15.push({ price: +ticks0[i].close, ms: tMs || latestMs });
            }
            chrono15.reverse();
            // Persiste chrono15 com direção e peso (runs) para o Tape Scanner do rodapé (dentro do if onde chrono15 existe)
            {
                const labeled = [];
                let _d15 = chrono15.length > 1 && chrono15[1].price < chrono15[0].price ? 'S' : 'B';
                for (let _i = 1; _i < chrono15.length; _i++) {
                    if (chrono15[_i].price > chrono15[_i - 1].price) _d15 = 'B';
                    else if (chrono15[_i].price < chrono15[_i - 1].price) _d15 = 'S';
                    // Agrupa runs consecutivos na mesma direção → prints gordos
                    if (labeled.length > 0 && labeled[labeled.length - 1].dir === _d15) {
                        labeled[labeled.length - 1].w += 1; // peso cresce
                    } else {
                        labeled.push({ price: chrono15[_i].price, dir: _d15, w: 1 });
                    }
                }
                window._vamod_dom_last_chrono15 = labeled;
            }
            let dir15 = chrono15.length > 1 && chrono15[1].price < chrono15[0].price ? 'S' : 'B';
            for (let i = 1; i < chrono15.length; i++) {
                if (chrono15[i].price > chrono15[i - 1].price) dir15 = 'B';
                else if (chrono15[i].price < chrono15[i - 1].price) dir15 = 'S';
                if (dir15 === 'B') tapeBuy15++;
                else tapeSell15++;
                tapeCount15++;
                if (chrono15[i].ms >= cutoff5s) {
                    recent5sTicks.push({ price: chrono15[i].price, dir: dir15 });
                }
            }
        }
        const tapeTotal15 = tapeBuy15 + tapeSell15;
        const cHighNow = (data && data[0]) ? Number(data[0].high || data[0].max || 0) : 0;
        const cLowNow = (data && data[0]) ? Number(data[0].low || data[0].min || 0) : 0;
        window._vamod_dom_tape = {
            delta15s: tapeBuy15 - tapeSell15,
            buyPct15s: tapeTotal15 > 0 ? Math.round((tapeBuy15 / tapeTotal15) * 100) : 50,
            tapeSpeed: Number((tapeCount15 / 15).toFixed(2)),
            ticks15s: tapeCount15,
            candleRange: Math.max(0, cHighNow - cLowNow)
        };

        // === ORDER FLOW MOMENTUM (OFM) ===
        // Mede a ACELERAÇÃO do delta — taxa de mudança do fluxo nos últimos 5s
        // OFM > 0 = compradores acelerando | OFM < 0 = vendedores acelerando
        {
            if (!window._vamod_dom_ofm_hist) window._vamod_dom_ofm_hist = [];
            const ofmNow  = Date.now();
            const ofmSnap = tapeBuy15 - tapeSell15; // delta15s atual
            if (!window._vamod_dom_last_ofm_ms || ofmNow - window._vamod_dom_last_ofm_ms >= 900) {
                window._vamod_dom_last_ofm_ms = ofmNow;
                window._vamod_dom_ofm_hist.push({ d: ofmSnap, t: ofmNow });
                if (window._vamod_dom_ofm_hist.length > 15) window._vamod_dom_ofm_hist.shift();
            }
            // OFM = delta_now - delta_5s_atrás
            let ofmVal = 0;
            if (window._vamod_dom_ofm_hist.length >= 2) {
                const oh = window._vamod_dom_ofm_hist;
                const ofmCurrent = oh[oh.length - 1].d;
                const target5s   = ofmNow - 5000;
                let ofmPast = oh[0].d;
                for (let _oi = oh.length - 1; _oi >= 0; _oi--) {
                    if (oh[_oi].t <= target5s) { ofmPast = oh[_oi].d; break; }
                }
                ofmVal = ofmCurrent - ofmPast;
            }
            window._vamod_dom_tape.ofm = ofmVal;
        }
        for (const [pKey, lvl] of currentLevelsMap) {
            const prev = snap.get(pKey) || { buyVal: 0, sellVal: 0, totalVol: 0, count: 0, lastSeen: 0, isCoincident: false };
            const dB = (lvl.buyVal || 0) - (prev.buyVal || 0);
            const dS = (lvl.sellVal || 0) - (prev.sellVal || 0);
            const dT = (lvl.totalVol || 0) - (prev.totalVol || 0);
            if (dB !== 0 || dS !== 0 || dT !== 0) {
                const acc = window._vamod_dom_accum.get(pKey) || {
                    price: pKey, buyVal: 0, sellVal: 0, totalVol: 0, delta: 0,
                    count: 0, lastSeen: (lvl.lastSeen !== undefined ? lvl.lastSeen : 0), isCoincident: false
                };
                acc.buyVal += dB;
                acc.sellVal += dS;
                acc.totalVol += dT;
                acc.delta = acc.buyVal + acc.sellVal;
                acc.count = Math.max(acc.count || 0, lvl.count || 1);
                if (lvl.lastSeen !== undefined) acc.lastSeen = lvl.lastSeen;
                acc.isCoincident = acc.isCoincident || !!lvl.isCoincident;
                window._vamod_dom_accum.set(pKey, acc);

                // Acumula delta incremental da vela atual para Multi-TF Delta
                if (dB !== 0 || dS !== 0) {
                    if (!window._vamod_dom_candle_delta_running) window._vamod_dom_candle_delta_running = 0;
                    window._vamod_dom_candle_delta_running += (dB + dS);
                }

                if (dT > 0) {
                    const prevVp = window._vamod_dom_session_vp.get(pKey) || 0;
                    window._vamod_dom_session_vp.set(pKey, prevVp + dT);
                    const prevHeat = window._vamod_dom_heatmap.get(pKey) || 0;
                    window._vamod_dom_heatmap.set(pKey, Math.max(prevHeat, acc.totalVol));
                }
            }
            snap.set(pKey, {
                buyVal: (lvl.buyVal || 0),
                sellVal: (lvl.sellVal || 0),
                totalVol: (lvl.totalVol || 0),
                count: (lvl.count || 1),
                lastSeen: (lvl.lastSeen !== undefined ? lvl.lastSeen : 0),
                isCoincident: !!lvl.isCoincident
            });
        }

        let currentCloseLive = 0;
        if (data && data[0]) {
            if (data[0].tick && data[0].tick[0] && data[0].tick[0].close !== undefined) currentCloseLive = +data[0].tick[0].close;
            else if (data[0].close !== undefined) currentCloseLive = +data[0].close;
            else if (data[0].open !== undefined) currentCloseLive = +data[0].open;
        }
        if (currentCloseLive > 0) window._vamod_dom_last_close = currentCloseLive;
        else if (window._vamod_dom_last_close) currentCloseLive = window._vamod_dom_last_close;

        // Sem poda automática — acumulação pura de sessão. Reset apenas via botão [C].

        // Passo de preço estável (evita pisca-pisca de mudança de escala a cada tick)
        let rawStep = currentCloseLive > 0 ? currentCloseLive * 0.0001 : 1;
        if (candlesdata && candlesdata[0] && candlesdata[0].length > 1) {
            const ps = candlesdata[0].map(r => +r[0]).sort((a, b) => a - b);
            const ds = [];
            for (let i = 1; i < ps.length; i++) if (ps[i] - ps[i - 1] > 0) ds.push(ps[i] - ps[i - 1]);
            ds.sort((a, b) => a - b);
            if (ds.length) rawStep = ds[Math.floor(ds.length / 2)] || rawStep;
        } else if (window._vamod_dom_accum.size > 1) {
            const ps = Array.from(window._vamod_dom_accum.keys()).map(Number).sort((a, b) => a - b);
            const ds = [];
            for (let i = 1; i < ps.length; i++) if (ps[i] - ps[i - 1] > 0) ds.push(ps[i] - ps[i - 1]);
            ds.sort((a, b) => a - b);
            if (ds.length) rawStep = ds[Math.floor(ds.length / 2)] || rawStep;
        }
        if (!rawStep || rawStep <= 0) rawStep = currentCloseLive > 0 ? currentCloseLive * 0.0001 : 1;

        // Trava o domStep na sessão do ativo (só recalcula se trocar de ativo ou variar >35%)
        const customStep = Number(domCfg.priceStep || 0);
        if (customStep > 0) {
            window._vamod_dom_step = customStep;
        } else {
            if (!window._vamod_dom_step || Math.abs(rawStep - window._vamod_dom_step) / window._vamod_dom_step > 0.35) {
                window._vamod_dom_step = rawStep;
            }
        }
        const domStep = window._vamod_dom_step;

        const fmt = window.fmtPrice ? window.fmtPrice : (v => String(v));
        const TARGET_LEVELS = domCfg.levels || 50;

        // Snap-to-Grid + Static Price Lock (Trava de Escada estilo Jigsaw)
        if (window._vamod_dom_force_recenter) {
            delete window._vamod_dom_force_recenter;
            window._vamod_dom_locked_center = null;
        }
        let rawCenter = currentCloseLive > 0
            ? currentCloseLive
            : (window._vamod_dom_accum.size > 0
                ? (Array.from(window._vamod_dom_accum.keys()).map(Number).reduce((a, b) => a + b, 0) / window._vamod_dom_accum.size)
                : 0);
        let centerPrice = Math.round(rawCenter / domStep) * domStep;
        if (domCfg.staticLock !== false && currentCloseLive > 0) {
            const edgeThreshold = Math.max(4, Math.floor(TARGET_LEVELS * 0.36));
            if (!window._vamod_dom_locked_center || Math.abs(currentCloseLive - window._vamod_dom_locked_center) / domStep >= edgeThreshold) {
                window._vamod_dom_locked_center = centerPrice;
            } else {
                centerPrice = window._vamod_dom_locked_center;
            }
        }
        let startPrice = centerPrice - Math.floor(TARGET_LEVELS / 2) * domStep;
        const generatedKeys = [];
        const seenKeys = new Set();
        let guard = 0;
        while (generatedKeys.length < TARGET_LEVELS && guard < TARGET_LEVELS * 10) {
            guard++;
            const p = startPrice + generatedKeys.length * domStep;
            const key = fmt(p);
            if (!seenKeys.has(key)) {
                seenKeys.add(key);
                generatedKeys.push(key);
            } else {
                startPrice += domStep * 0.5;
            }
        }

        // Mapeia acumulado ao grid fixo por proximidade (<= 0.55 * domStep) para nunca perder volume ao dar snap
        const gridAccum = [];
        for (const [ak, av] of window._vamod_dom_accum) {
            gridAccum.push({ num: Number(ak), acc: av });
        }

        odList = [];
        for (const key of generatedKeys) {
            const exact = window._vamod_dom_accum.get(key);
            if (exact) {
                odList.push({
                    price: key,
                    buyVal: exact.buyVal,
                    sellVal: exact.sellVal,
                    totalVol: exact.totalVol,
                    delta: exact.delta,
                    count: exact.count || 1,
                    lastSeen: (exact.lastSeen !== undefined ? exact.lastSeen : 0),
                    isCoincident: !!exact.isCoincident
                });
            } else {
                const kNum = Number(key);
                let bSum = 0, sSum = 0, tSum = 0, cMax = 0, lMin = 99, coinc = false;
                for (let g = 0; g < gridAccum.length; g++) {
                    if (Math.abs(gridAccum[g].num - kNum) <= domStep * 0.52) {
                        bSum += gridAccum[g].acc.buyVal || 0;
                        sSum += gridAccum[g].acc.sellVal || 0;
                        tSum += gridAccum[g].acc.totalVol || 0;
                        cMax = Math.max(cMax, gridAccum[g].acc.count || 1);
                        lMin = Math.min(lMin, gridAccum[g].acc.lastSeen || 0);
                        coinc = coinc || !!gridAccum[g].acc.isCoincident;
                    }
                }
                odList.push({
                    price: key,
                    buyVal: Math.round(bSum),
                    sellVal: Math.round(sSum),
                    totalVol: Math.round(tSum),
                    delta: Math.round(bSum + sSum),
                    count: cMax,
                    lastSeen: tSum > 0 ? lMin : 99,
                    isCoincident: coinc
                });
            }
        }

        // Filtro de Ruído: oculta níveis com ticks acumulados abaixo do mínimo configurado.
        // Protege o nível mais próximo do preço atual para não desaparecer do ladder.
        const minTicksFilter = domCfg.minTicks || 0;
        if (minTicksFilter > 0) {
            const currentCloseTmp = (data && data[0] && data[0].tick && data[0].tick[0]) ? +data[0].tick[0].close : 0;
            const safeRadius = currentCloseTmp > 0 ? currentCloseTmp * 0.0003 : 0;
            odList = odList.filter(e => {
                if (currentCloseTmp > 0 && Math.abs(Number(e.price) - currentCloseTmp) <= safeRadius) return true;
                return (e.totalVol || 0) >= minTicksFilter;
            });
        }

        // Mantém ordenação por preço (maior -> menor) para render/auto-centering
        odList.sort((a, b) => Number(b.price) - Number(a.price));

        // 4. Pulling & Stacking History Tracker com TTL de 2 segundos (elimina pisca-pisca de 1 frame)
        if (!window._vamod_dom_hist) window._vamod_dom_hist = {};
        const nowStackMs = Date.now();
        for (let e of odList) {
            let prev = window._vamod_dom_hist[e.price];
            if (prev !== undefined) {
                const diffVol = Math.round(e.totalVol - prev.vol);
                if (Math.abs(diffVol) >= 2) {
                    // Nova mudança significativa — atualiza CHG e acumula em Pres Acum
                    e.deltaStack = diffVol;
                    window._vamod_dom_hist[e.price] = { vol: e.totalVol, time: nowStackMs, holdVal: diffVol };
                    // Pres Acum: soma acumulada de todas as mudanças (signed)
                    const prevPres = window._vamod_dom_pres_acum.get(e.price) || 0;
                    window._vamod_dom_pres_acum.set(e.price, prevPres + diffVol);
                } else {
                    // Sem nova mudança — CHG mantém último valor visível (sem timeout)
                    e.deltaStack = prev.holdVal || 0;
                    window._vamod_dom_hist[e.price].vol = e.totalVol;
                }
            } else {
                e.deltaStack = 0;
                window._vamod_dom_hist[e.price] = { vol: e.totalVol, time: nowStackMs, holdVal: 0 };
            }
        }

        // 5. Iceberg / Extreme Absorption Detection & Thin Book Shield (Item 2)
        let totalDomVol = 0;
        let activeLevels = 0;
        let maxSideVol = 1;
        let maxTotalVol = 1;
        let maxDeltaVol = 1;
        let maxStackVol = 1; // máximo |deltaStack| da sessão — base para normalizar a barra CHG
        let pocDomPrice = null;
        let pocDomMaxVol = 0;
        for (let e of odList) {
            totalDomVol += e.totalVol;
            if (e.totalVol > 0) activeLevels++;
            maxSideVol = Math.max(maxSideVol, Math.abs(e.buyVal || 0), Math.abs(e.sellVal || 0));
            maxTotalVol = Math.max(maxTotalVol, e.totalVol || 0);
            maxDeltaVol = Math.max(maxDeltaVol, Math.abs(e.delta || 0));
            maxStackVol = Math.max(maxStackVol, Math.abs(e.deltaStack || 0));
            if (e.totalVol > pocDomMaxVol) {
                pocDomMaxVol = e.totalVol;
                pocDomPrice = e.price;
            }
        }
        let avgLvlVol = activeLevels > 0 ? (totalDomVol / activeLevels) : 0;
        const isThinBook = totalDomVol < 15;
        window._vamod_dom_liquidity = {
            totalVol: totalDomVol,
            isThin: isThinBook,
            status: isThinBook ? 'THIN' : 'HEALTHY'
        };

        // Mapeia prints dos últimos 5s para o grid do DOM
        const prints5Map = new Map();
        if (domCfg.showRecentPrints !== false && recent5sTicks.length > 0 && odList.length > 0) {
            for (let t = 0; t < recent5sTicks.length; t++) {
                const tk = recent5sTicks[t];
                let bestKey = null, bestDiff = Infinity;
                for (let i = 0; i < odList.length; i++) {
                    const diff = Math.abs(Number(odList[i].price) - tk.price);
                    if (diff < bestDiff) { bestDiff = diff; bestKey = odList[i].price; }
                }
                if (bestKey && bestDiff <= domStep * 0.8) {
                    const cur = prints5Map.get(bestKey) || { b: 0, s: 0 };
                    if (tk.dir === 'B') cur.b++;
                    else cur.s++;
                    prints5Map.set(bestKey, cur);
                }
            }
        }

        // Session Volume Profile (POC da Sessão + Value Area 70%)
        let sessionTotalVol = 0;
        let sessionPocKey = null, sessionPocVol = 0;
        const svpEntries = [];
        for (const [sk, sv] of window._vamod_dom_session_vp) {
            if (sv > 0) {
                sessionTotalVol += sv;
                svpEntries.push({ price: sk, num: Number(sk), vol: sv });
                if (sv > sessionPocVol) { sessionPocVol = sv; sessionPocKey = sk; }
            }
        }
        let sessionVahNum = null, sessionValNum = null;
        if (domCfg.showValueArea !== false && svpEntries.length >= 3 && sessionTotalVol > 0) {
            svpEntries.sort((a, b) => a.num - b.num);
            const pocIdx = svpEntries.findIndex(x => x.price === sessionPocKey);
            if (pocIdx >= 0) {
                let accVa = svpEntries[pocIdx].vol;
                let lo = pocIdx, hi = pocIdx;
                const targetVa = sessionTotalVol * 0.70;
                while (accVa < targetVa && (lo > 0 || hi < svpEntries.length - 1)) {
                    const vDown = lo > 0 ? svpEntries[lo - 1].vol : -1;
                    const vUp = hi < svpEntries.length - 1 ? svpEntries[hi + 1].vol : -1;
                    if (vUp >= vDown) { hi++; accVa += svpEntries[hi].vol; }
                    else { lo--; accVa += svpEntries[lo].vol; }
                }
                sessionValNum = svpEntries[lo].num;
                sessionVahNum = svpEntries[hi].num;
            }
        }

        // Heatmap máximo
        let maxHeatVol = 1;
        for (const [, hv] of window._vamod_dom_heatmap) {
            if (hv > maxHeatVol) maxHeatVol = hv;
        }

        const minIce = domCfg.icebergMin || 12;
        const liveClose = (data && data[0] && data[0].tick && data[0].tick[0]) ? +data[0].tick[0].close : 0;
        for (let i = 0; i < odList.length; i++) {
            const e = odList[i];
            const tv = e.totalVol || 0;
            const dv = Math.abs(e.delta || 0);
            const ratio = tv > 0 ? dv / tv : 0;
            const pNum = Number(e.price);

            // Heatmap (Bookmap memory)
            e.heat = window._vamod_dom_heatmap.get(e.price) || 0;
            // Prints 5s & Absorção (ABS)
            const p5 = prints5Map.get(e.price);
            e.recent5Buy = p5 ? p5.b : 0;
            e.recent5Sell = p5 ? p5.s : 0;
            e.isAbs = (domCfg.showRecentPrints !== false && (e.recent5Buy + e.recent5Sell) >= 6);

            // Session Value Area flags
            e.isSessionPoc = (domCfg.showValueArea !== false && sessionPocKey === e.price && sessionPocVol > 0);
            e.inVA = (domCfg.showValueArea !== false && sessionValNum !== null && sessionVahNum !== null && pNum >= sessionValNum - domStep * 0.2 && pNum <= sessionVahNum + domStep * 0.2);
            e.isVah = (domCfg.showValueArea !== false && sessionVahNum !== null && Math.abs(pNum - sessionVahNum) <= domStep * 0.52);
            e.isVal = (domCfg.showValueArea !== false && sessionValNum !== null && Math.abs(pNum - sessionValNum) <= domStep * 0.52);

            const prevTv = (i > 0) ? (odList[i - 1].totalVol || 0) : 0;
            const nextTv = (i < odList.length - 1) ? (odList[i + 1].totalVol || 0) : 0;
            const neighborAvg = (prevTv + nextTv) / 2;
            const isIsolatedWall = (tv >= Math.max(minIce * 1.8, avgLvlVol * 3.2) && tv >= neighborAvg * 1.5 && ratio < 0.35);
            const isActiveTrap = (tv >= minIce && ratio < 0.25 && ((e.recent5Buy + e.recent5Sell) >= 5 || Math.abs(e.deltaStack || 0) >= 15));
            e.isIceberg = (isIsolatedWall || isActiveTrap);
            e.isPoc = (domCfg.showPocMarker && pocDomPrice !== null && e.price === pocDomPrice && tv > 0);
            if (e.isIceberg) {
                const isAbove = pNum > liveClose;
                const isBelow = pNum < liveClose;
                if (isAbove) {
                    e.tag = 'MANIP▼'; // Teto oculto / Resistência vendedora
                } else if (isBelow) {
                    e.tag = 'MANIP▲'; // Chão oculto / Suporte comprador
                } else {
                    e.tag = (Math.abs(e.buyVal || 0) >= Math.abs(e.sellVal || 0)) ? 'MANIP▲' : 'MANIP▼';
                }
            } else if (e.isAbs) {
                // ABS Visit Counter — conta eventos únicos de absorção por nível
                const wasAbs = window._vamod_dom_abs_prev.get(e.price) || false;
                if (!wasAbs) {
                    // transição false→true: nova absorção detectada → incrementa
                    const prevCnt = window._vamod_dom_abs_count.get(e.price) || 0;
                    window._vamod_dom_abs_count.set(e.price, prevCnt + 1);
                }
                window._vamod_dom_abs_prev.set(e.price, true);
                const absN = window._vamod_dom_abs_count.get(e.price) || 1;
                e.tag = absN >= 2 ? `ABS×${absN}` : 'ABS';
            } else {
                // ABS terminou neste nível — reset do estado para detectar próxima transição
                window._vamod_dom_abs_prev.set(e.price, false);

                if (tv >= Math.max(8, avgLvlVol * 1.5) && ratio < 0.35) {
                    e.tag = 'ACUM';
                } else if (tv >= Math.max(6, avgLvlVol * 0.8) && ratio >= 0.6) {
                    e.tag = 'PROT';
                } else {
                    // UNI▲▼ — pressão unilateral: um lado ≥ 3× o outro com volume relevante
                    const accEntry = window._vamod_dom_accum.get(e.price);
                    if (accEntry && accEntry.totalVol >= Math.max(15, avgLvlVol * 1.2)) {
                        const bv = Math.abs(accEntry.buyVal || 0);
                        const sv = Math.abs(accEntry.sellVal || 0);
                        if      (bv >= sv * 3 && sv > 0) e.tag = 'UNI▲';
                        else if (sv >= bv * 3 && bv > 0) e.tag = 'UNI▼';
                        else e.tag = null;
                    } else {
                        e.tag = null;
                    }
                }
            }

            // MANIP Persistence — conta frames consecutivos com mesmo MANIP tag
            // Usa baseTag (MANIP▲ ou MANIP▼) para comparação, independente do scaling.
            if (e.isIceberg) {
                const baseTag = e.tag; // e.tag é sempre MANIP▲ ou MANIP▼ aqui (antes do scaling)
                const prev = window._vamod_dom_manip_frames.get(e.price);
                const sameDir = prev && prev.baseTag === baseTag;
                const frames = sameDir ? prev.frames + 1 : 1;
                window._vamod_dom_manip_frames.set(e.price, { baseTag, frames });
                // Escala o tag visível: ▲ → ▲▲ (15+ frames) → ▲▲▲ (40+ frames)
                if (baseTag === 'MANIP▲') {
                    if      (frames >= 40) e.tag = 'MANIP▲▲▲';
                    else if (frames >= 15) e.tag = 'MANIP▲▲';
                } else if (baseTag === 'MANIP▼') {
                    if      (frames >= 40) e.tag = 'MANIP▼▼▼';
                    else if (frames >= 15) e.tag = 'MANIP▼▼';
                }
                e.manipFrames = frames;
            } else {
                window._vamod_dom_manip_frames.delete(e.price);
                e.manipFrames = 0;
            }
        }

        // Imbalance Diagonal 3x (ATAS / Quantower)
        if (domCfg.showImbalance !== false) {
            for (let i = 0; i < odList.length; i++) {
                const curB = Math.round(Math.abs(odList[i].buyVal || 0));
                const curS = Math.round(Math.abs(odList[i].sellVal || 0));
                const upS = (i > 0) ? Math.round(Math.abs(odList[i - 1].sellVal || 0)) : 0;
                const dnB = (i < odList.length - 1) ? Math.round(Math.abs(odList[i + 1].buyVal || 0)) : 0;
                odList[i].buyImb = (curB >= 4 && curB >= Math.max(1, upS) * 3);
                odList[i].sellImb = (curS >= 4 && curS >= Math.max(1, dnB) * 3);
            }
        }

        // Memória de Persistência de Agregação e Imbalance da Vela
        if (!window._vamod_dom_imb_memory) window._vamod_dom_imb_memory = new Map();
        const imbMem = window._vamod_dom_imb_memory;

        for (let i = 0; i < odList.length; i++) {
            const item = odList[i];
            const pNum = Number(item.price);
            const existing = imbMem.get(item.price);

            // Reseta se o preço atual voltou exatamente e consumiu o nível
            if (existing && liveClose > 0 && domStep > 0 && Math.abs(liveClose - pNum) <= domStep * 0.45) {
                imbMem.delete(item.price);
            } else if (existing && item.deltaStack <= -4) {
                // Cancelamento de ordens (Pulling expressivo pelo player)
                imbMem.delete(item.price);
            } else {
                if (item.buyImb && item.deltaStack > 0) {
                    const prevVal = existing && existing.isBuy ? existing.val : 0;
                    imbMem.set(item.price, { isBuy: true, val: Math.max(prevVal, Math.round(item.deltaStack)) });
                } else if (item.sellImb && item.deltaStack > 0) {
                    const prevVal = existing && existing.isSell ? existing.val : 0;
                    imbMem.set(item.price, { isSell: true, val: Math.max(prevVal, Math.round(item.deltaStack)) });
                }
            }
        }

        // Stacked Imbalance Detector (3+ imbalances consecutivos na mesma direção)
        // Inclui imbalances ativos da memória (imbMem) + os do frame atual
        if (domCfg.showImbalance !== false) {
            let runDir = null, runCount = 0, runStart = -1;
            for (let i = 0; i < odList.length; i++) {
                const mem = imbMem.get(odList[i].price);
                const isBuy  = odList[i].buyImb  || (mem && mem.isBuy);
                const isSell = odList[i].sellImb || (mem && mem.isSell);
                const curDir = isBuy ? 'B' : (isSell ? 'S' : null);
                if (curDir && curDir === runDir) {
                    runCount++;
                } else {
                    // fecha run anterior se atingiu threshold
                    if (runCount >= 3 && runStart >= 0) {
                        for (let j = runStart; j < i; j++) {
                            if (runDir === 'B') odList[j].stackedBuy  = true;
                            else                odList[j].stackedSell = true;
                        }
                    }
                    runDir   = curDir;
                    runCount = curDir ? 1 : 0;
                    runStart = curDir ? i : -1;
                }
            }
            // fecha run que termina no fim da lista
            if (runCount >= 3 && runStart >= 0) {
                for (let j = runStart; j < odList.length; j++) {
                    if (runDir === 'B') odList[j].stackedBuy  = true;
                    else                odList[j].stackedSell = true;
                }
            }
            // aplica tag STK nos níveis sem tag mais forte
            for (let i = 0; i < odList.length; i++) {
                if (odList[i].stackedBuy && !odList[i].tag) {
                    odList[i].tag = 'STK▲';
                } else if (odList[i].stackedSell && !odList[i].tag) {
                    odList[i].tag = 'STK▼';
                }
            }

            // Pulling Rate Alert — cancelamento agressivo de ordens sem tag mais forte
            // deltaStack <= -6 = player sumindo com posição (sinal de manipulação ou esgotamento)
            for (let i = 0; i < odList.length; i++) {
                const _e = odList[i];
                if (!_e.tag && (_e.deltaStack || 0) <= -6 && (_e.totalVol || 0) >= Math.max(3, avgLvlVol * 0.5)) {
                    _e.tag = 'PULL';
                }
            }
        }

        // Cálculo de Vácuo de Liquidez (LVN / Micro-FVG)
        if (domCfg.showLvnGaps !== false && odList.length >= 5) {
            for (let i = 1; i < odList.length - 1; i++) {
                const curV = Math.round(odList[i].totalVol || 0);
                if (curV <= 1) {
                    let hasHighAbove = false, hasHighBelow = false;
                    for (let up = Math.max(0, i - 3); up < i; up++) {
                        if (Math.round(odList[up].totalVol || 0) >= 6) { hasHighAbove = true; break; }
                    }
                    for (let dn = i + 1; dn <= Math.min(odList.length - 1, i + 3); dn++) {
                        if (Math.round(odList[dn].totalVol || 0) >= 6) { hasHighBelow = true; break; }
                    }
                    odList[i].isLvnGap = (hasHighAbove && hasHighBelow);
                } else {
                    odList[i].isLvnGap = false;
                }
            }
        }

        // Inside Market (Melhor Bid vs Melhor Ask) & Spread
        let bestBidIdx = -1, bestAskIdx = -1;
        for (let i = 0; i < odList.length; i++) {
            if (Math.round(Math.abs(odList[i].buyVal || 0)) > 0 && bestBidIdx === -1) bestBidIdx = i;
        }
        for (let i = odList.length - 1; i >= 0; i--) {
            if (Math.round(Math.abs(odList[i].sellVal || 0)) > 0 && bestAskIdx === -1) bestAskIdx = i;
        }
        let spreadLabel = '';
        if (bestBidIdx !== -1 && bestAskIdx !== -1) {
            const bP = Number(odList[bestBidIdx].price);
            const aP = Number(odList[bestAskIdx].price);
            const spdDiff = Math.max(0, aP - bP);
            const spdPips = domStep > 0 ? (spdDiff / domStep).toFixed(1) : '0.0';
            spreadLabel = `SPD ${spdPips}p`;
        }

        // Alerta de confluência
        if (window.odinak_alert_confluence === 1 && odList.length > 0 && data[0] && data[0].tick && data[0].tick[0]) {
            let currentClose = +data[0].tick[0].close;
            const domCut = domCfg.fullPrice !== false
                ? 0
                : ((domCfg.priceCutDigits !== undefined && domCfg.priceCutDigits !== null && Number(domCfg.priceCutDigits) > 0)
                    ? Number(domCfg.priceCutDigits)
                    : (Number(obrez) || 0));
            const _fmtDomPrice = (p) => {
                if (!p) return '';
                const s = String(p);
                return (domCut > 0 && s.length > domCut) ? s.slice(domCut) : s;
            };

            for (let e of odList) {
                let lvPrice = parseFloat(e.price);
                let dist = Math.abs(currentClose - lvPrice) / (lvPrice || 1);
                if (dist < 0.0005 && Math.abs(e.delta) >= 3) {
                    ctx.font = 'bolder 12px Verdana';
                    ctx.fillStyle = e.delta < 0 ? '#f54343' : '#3afd60';
                    ctx.fillText('⚠ Confluência ' + _fmtDomPrice(e.price), viewW - 290, 22);
                    break;
                }
            }
        }

        // --- Renderização Visual do Painel DOM Permanente ---
        if (odList.length > 0) {
            const domCut = domCfg.fullPrice !== false
                ? 0
                : ((domCfg.priceCutDigits !== undefined && domCfg.priceCutDigits !== null && Number(domCfg.priceCutDigits) > 0)
                    ? Number(domCfg.priceCutDigits)
                    : (Number(obrez) || 0));
            const _fmtDomPrice = (p) => {
                if (!p) return '';
                const s = String(p);
                return (domCut > 0 && s.length > domCut) ? s.slice(domCut) : s;
            };

            const ROW_H     = 18;
            const COL_ROW   = 20;
            const TUG_BAR_H = 16;
            const PAD_X     = 12;
            const PAD_TOP   = 8;
            const HEADER    = 25;
            const DATA_FONT = '11px monospace';

            let domTotalBuy = 0;
            let domTotalSell = 0;
            for (const e of odList) {
                domTotalBuy  += Math.abs(e.buyVal || 0);
                domTotalSell += Math.abs(e.sellVal || 0);
            }
            const domTotalFlow = domTotalBuy + domTotalSell;
            const buyPct  = domTotalFlow > 0 ? Math.round((domTotalBuy / domTotalFlow) * 100) : 50;
            const sellPct = 100 - buyPct;

            ctx.save();
            ctx.font = DATA_FONT;
            let maxPriceW = 30;
            for (const e of odList) {
                const w = ctx.measureText(_fmtDomPrice(e.price)).width;
                if (w > maxPriceW) maxPriceW = w;
            }
            ctx.restore();

            const GAP         = 6;
            const COL_VOL_W   = 44;
            const COL_BID_W   = 54;
            const COL_PRICE_W = Math.max(maxPriceW + 24, 58);
            const COL_ASK_W   = 54;
            const COL_STACK_W = 68;
            const COL_DELTA_W = 44;
            const COL_PRES_W  = 54; // Pressão Acumulada por Nível
            const hasEventCol = domCfg.showEventCol !== false;
            const COL_EVENT_W = hasEventCol ? 48 : 0;

            const COL_VOL_X   = 0;
            const COL_BID_X   = COL_VOL_X + COL_VOL_W + GAP;
            const COL_PRICE_X = COL_BID_X + COL_BID_W + GAP;
            const COL_ASK_X   = COL_PRICE_X + COL_PRICE_W + GAP;
            const COL_STACK_X = COL_ASK_X + COL_ASK_W + GAP;
            const COL_DELTA_X = COL_STACK_X + COL_STACK_W + GAP;
            const COL_PRES_X  = COL_DELTA_X + COL_DELTA_W + GAP;
            const COL_EVENT_X = COL_PRES_X + COL_PRES_W + (hasEventCol ? GAP : 0);

            const PANEL_W = PAD_X * 2 + (hasEventCol ? (COL_EVENT_X + COL_EVENT_W) : (COL_PRES_X + COL_PRES_W));
            const panelX  = Math.max(8, viewW - PANEL_W - 14);
            window._vamod_dom_panel_x = panelX;
            const panelY0 = 46;

            // Destaque de linhas no footprint (odinak_highlight_line)
            if (window.odinak_highlight_line === 1 && candlesdata[0] && candlesdata[0].length > 0) {
                const c0RowH = (viewH * (candleHeightPct / 100)) / candlesdata[0].length; // fallback legado
                // [GRID-1] regua pela grade global: alinha com TODAS as colunas, nao so a 0
                const _pg = window._vamod_price_grid;
                for (let e of odList) {
                    if (Math.abs(e.delta) < 3) continue;
                    if (_pg) {
                        const _gy = _pg.yOf(Number(e.price));
                        ctx.beginPath();
                        ctx.strokeStyle = e.delta < 0 ? 'rgba(245,67,67,0.45)' : 'rgba(58,253,96,0.45)';
                        ctx.lineWidth = 1;
                        ctx.setLineDash([3, 4]);
                        ctx.moveTo(0, _gy);
                        ctx.lineTo(panelX - 4, _gy);
                        ctx.stroke();
                        ctx.setLineDash([]);
                        continue;
                    }
                    for (let lv = 0; lv < candlesdata[0].length; lv++) {
                        if (candlesdata[0][lv][0] === e.price) {
                            let lineY = viewH - (c0RowH * (candlesdata[0].length - lv)) + c0RowH / 2;
                            ctx.beginPath();
                            ctx.strokeStyle = e.delta < 0 ? 'rgba(245,67,67,0.45)' : 'rgba(58,253,96,0.45)';
                            ctx.lineWidth = 1;
                            ctx.setLineDash([3, 4]);
                            ctx.moveTo(0, lineY);
                            ctx.lineTo(panelX - 4, lineY);
                            ctx.stroke();
                            ctx.setLineDash([]);
                            break;
                        }
                    }
                }
            }

            const hdrY = panelY0 + PAD_TOP;
            const tugY = hdrY + HEADER;
            const tapeBarH = domCfg.showTape15s ? 16 : 0;
            const tapeY = tugY + TUG_BAR_H + 4;
            const timingBarH = domCfg.showTimingBar !== false ? 15 : 0;
            const timingY = tapeY + tapeBarH + (tapeBarH > 0 ? 3 : 0);
            const confluenceBarH = 20;
            const confluenceY = timingY + timingBarH + (timingBarH > 0 ? 3 : 0);
            const sepY = tugY + TUG_BAR_H + 6 + tapeBarH + timingBarH + confluenceBarH + 3;
            const headerBottomY = sepY + COL_ROW + 2;
            const dataY0 = headerBottomY + 3;
            const sparkH = domCfg.showCvdSparkline !== false ? 18 : 0;
            const tapeScanH = 15; // Aggressive Tape Scanner strip
            const totalRowH = 21;
            const footerH = totalRowH + 8 + tapeScanH + 3 + sparkH;

            const currentCloseLive = (data[0] && data[0].tick && data[0].tick[0]) ? +data[0].tick[0].close : 0;
            let closestIdx = -1;
            let minPriceDiff = Infinity;
            if (currentCloseLive > 0) {
                for (let i = 0; i < odList.length; i++) {
                    const diff = Math.abs(parseFloat(odList[i].price) - currentCloseLive);
                    if (diff < minPriceDiff) {
                        minPriceDiff = diff;
                        closestIdx = i;
                    }
                }
            }

            const availRowsH = Math.max(ROW_H * 6, (viewH - 10) - dataY0 - footerH);
            const maxVisibleRows = Math.max(6, Math.min(odList.length, Math.floor(availRowsH / ROW_H)));
            let visStart = 0;
            if (odList.length > maxVisibleRows) {
                const anchor = closestIdx >= 0 ? closestIdx : Math.floor(odList.length / 2);
                visStart = Math.max(0, Math.min(odList.length - maxVisibleRows, anchor - Math.floor(maxVisibleRows / 2)));
            }
            const visEnd = visStart + maxVisibleRows;
            const panelH = (dataY0 + maxVisibleRows * ROW_H + footerH) - panelY0;

            // Atualiza histórico CVD rolling 60s
            const cumDeltaNow = Math.round(odList.reduce((acc, e) => acc + e.delta, 0));
            if (!window._vamod_dom_cvd_history) window._vamod_dom_cvd_history = [];
            const nowCvdMs = Date.now();
            if (!window._vamod_dom_last_cvd_ms || nowCvdMs - window._vamod_dom_last_cvd_ms >= 1000) {
                window._vamod_dom_last_cvd_ms = nowCvdMs;
                window._vamod_dom_cvd_history.push(cumDeltaNow);
                if (window._vamod_dom_cvd_history.length > 60) window._vamod_dom_cvd_history.shift();
            }

            ctx.save();
            ctx.shadowColor = 'rgba(15,23,42,0.6)';
            ctx.shadowBlur  = 18;
            ctx.fillStyle   = 'rgba(15,23,42,0.96)';
            ctx.beginPath();
            ctx.roundRect(panelX, panelY0, PANEL_W, panelH, 6);
            ctx.fill();
            ctx.shadowBlur = 0;

            // Borda estilo terminal slate
            ctx.strokeStyle = 'rgba(51,65,85,0.85)';
            ctx.lineWidth   = 1.5;
            ctx.beginPath();
            ctx.roundRect(panelX, panelY0, PANEL_W, panelH, 6);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(56,189,248,0.7)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(panelX + 8, panelY0 + 1);
            ctx.lineTo(panelX + PANEL_W - 8, panelY0 + 1);
            ctx.stroke();

            ctx.fillStyle = '#ffe000';
            ctx.beginPath();
            ctx.arc(panelX + PAD_X + 4, hdrY + 7, 3.5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#e2e8f0';
            ctx.font = 'bold 13px "Segoe UI", Arial';
            ctx.textAlign = 'left';
            ctx.fillText('JIGSAW DEPTH & SALES', panelX + PAD_X + 16, hdrY + 13);

            // Multi-TF Delta — contexto dos últimos 3 candles M1 fechados
            if (window._vamod_dom_candle_deltas && window._vamod_dom_candle_deltas.length > 0) {
                const mtfDeltas = window._vamod_dom_candle_deltas;
                ctx.font = 'bold 9px monospace';
                let mtfX = panelX + PAD_X + 16;
                const mtfY = hdrY + 24;
                for (let mi = 0; mi < Math.min(3, mtfDeltas.length); mi++) {
                    const md = mtfDeltas[mi];
                    const mdStr = (mi + 1) + 'M:' + (md > 0 ? '▲+' : '▼') + md;
                    ctx.fillStyle = md > 0 ? '#3afd60' : '#f54343';
                    ctx.fillText(mdStr, mtfX, mtfY);
                    mtfX += ctx.measureText(mdStr).width + 5;
                }
            }

            const cumDelta = Math.round(odList.reduce((acc, e) => acc + e.delta, 0));
            const trendStr = (cumDelta > 0 ? '▲ +' : '▼ ') + cumDelta;
            const trendColor = cumDelta > 0 ? '#3afd60' : '#f54343';

            // Botões de Ação Jigsaw no Cabeçalho: [C] [🎯] [⚙]
            const gearX = panelX + PANEL_W - PAD_X - 16;
            const gearY = hdrY + 1;
            window._vamod_dom_gear_box = { x: gearX - 4, y: gearY - 2, w: 22, h: 18 };
            ctx.fillStyle = 'rgba(56,189,248,0.12)';
            ctx.beginPath();
            ctx.roundRect(gearX - 2, gearY, 18, 14, 3);
            ctx.fill();
            ctx.strokeStyle = 'rgba(56,189,248,0.4)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.font = '10px "Segoe UI", Arial';
            ctx.fillStyle = '#38bdf8';
            ctx.textAlign = 'center';
            ctx.fillText('⚙', gearX + 7, hdrY + 11);

            const recX = gearX - 22;
            window._vamod_dom_recenter_box = { x: recX - 2, y: gearY - 2, w: 20, h: 18 };
            ctx.fillStyle = 'rgba(56,189,248,0.12)';
            ctx.beginPath();
            ctx.roundRect(recX, gearY, 18, 14, 3);
            ctx.fill();
            ctx.strokeStyle = 'rgba(56,189,248,0.4)';
            ctx.stroke();
            ctx.font = 'bold 9px monospace';
            ctx.fillStyle = '#38bdf8';
            ctx.fillText('🎯', recX + 9, hdrY + 11);

            const clrX = recX - 22;
            window._vamod_dom_clear_box = { x: clrX - 2, y: gearY - 2, w: 20, h: 18 };
            ctx.fillStyle = 'rgba(239,68,68,0.12)';
            ctx.beginPath();
            ctx.roundRect(clrX, gearY, 18, 14, 3);
            ctx.fill();
            ctx.strokeStyle = 'rgba(239,68,68,0.4)';
            ctx.stroke();
            ctx.font = 'bold 9px monospace';
            ctx.fillStyle = '#f87171';
            ctx.fillText('C', clrX + 9, hdrY + 11);

            ctx.font = 'bold 11px monospace';
            ctx.fillStyle = trendColor;
            ctx.textAlign = 'right';
            ctx.fillText(trendStr, clrX - 8, hdrY + 13);

            // Indicador Thin Book Shield + Spread
            let metaHeaderX = clrX - ctx.measureText(trendStr).width - 14;
            if (spreadLabel && domCfg.showInsideMarket !== false) {
                const spdVal = parseFloat(spreadLabel.replace(/[^0-9.]/g, '')) || 0;
                ctx.font = 'bold 10px monospace';
                ctx.fillStyle = spdVal > 2.5 ? '#f87171' : '#38bdf8';
                ctx.textAlign = 'right';
                ctx.fillText(spreadLabel, metaHeaderX, hdrY + 13);
                metaHeaderX -= ctx.measureText(spreadLabel).width + 8;
            }
            if (isThinBook) {
                ctx.font = 'bold 10px "Segoe UI", Arial';
                ctx.fillStyle = '#f59e0b';
                ctx.textAlign = 'right';
                ctx.fillText(`💧 ${Math.round(totalDomVol)}`, metaHeaderX, hdrY + 13);
            }
            ctx.textAlign = 'left';

            const tugBarW = PANEL_W - PAD_X * 2;
            const tugBuyW = Math.round((tugBarW * buyPct) / 100);
            const tugSellW = tugBarW - tugBuyW;

            // ── Dominant Side Indicator ──────────────────────────────────────
            // Agrega Pres Acum de toda a sessão para determinar qual lado
            // tem mais pressão institucional acumulada (BUY vs SELL).
            if (window._vamod_dom_pres_acum && window._vamod_dom_pres_acum.size > 0) {
                let _domBuyPres = 0, _domSellPres = 0;
                for (const [, v] of window._vamod_dom_pres_acum) {
                    if (v > 0) _domBuyPres  += v;
                    else       _domSellPres += Math.abs(v);
                }
                const _domTotal = _domBuyPres + _domSellPres;
                if (_domTotal > 0) {
                    const _domBull     = _domBuyPres >= _domSellPres;
                    const _domConf     = Math.round(Math.max(_domBuyPres, _domSellPres) / _domTotal * 100);
                    const _domStr      = _domBull ? `🔵 BUY ${_domConf}%` : `🔴 SELL ${_domConf}%`;
                    const _domCol      = _domBull ? '#38bdf8' : '#f87171';
                    const _domBg       = _domBull ? 'rgba(56,189,248,0.12)' : 'rgba(245,67,67,0.12)';
                    const _domStrW     = ctx.measureText(_domStr).width;
                    // posiciona no centro do header, linha 2 (hdrY + 24)
                    ctx.font = 'bold 9px monospace';
                    const _domX = panelX + PAD_X + tugBarW / 2 - _domStrW / 2;
                    ctx.fillStyle = _domBg;
                    ctx.fillRect(_domX - 4, hdrY + 15, _domStrW + 8, 11);
                    ctx.fillStyle = _domCol;
                    ctx.textAlign = 'left';
                    ctx.fillText(_domStr, _domX, hdrY + 24);
                }
            }

            ctx.fillStyle = 'rgba(255,255,255,0.06)';
            ctx.beginPath();
            ctx.roundRect(panelX + PAD_X, tugY, tugBarW, TUG_BAR_H, 3);
            ctx.fill();

            if (tugBuyW > 0) {
                ctx.fillStyle = 'rgba(58,253,96,0.70)';
                ctx.fillRect(panelX + PAD_X, tugY, tugBuyW, TUG_BAR_H);
            }
            if (tugSellW > 0) {
                ctx.fillStyle = 'rgba(245,67,67,0.70)';
                ctx.fillRect(panelX + PAD_X + tugBuyW, tugY, tugSellW, TUG_BAR_H);
            }

            ctx.font = 'bold 12px "Segoe UI", Arial';
            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'left';
            ctx.fillText(`${buyPct}% COMPRA`, panelX + PAD_X + 6, tugY + TUG_BAR_H - 2);
            const sellText = `${sellPct}% VENDA`;
            ctx.textAlign = 'right';
            ctx.fillText(sellText, panelX + PAD_X + tugBarW - 6, tugY + TUG_BAR_H - 2);
            ctx.textAlign = 'left';

            // Barra TAPE 15s (Velocidade da Fita + Delta Recente)
            if (domCfg.showTape15s && window._vamod_dom_tape) {
                const tp = window._vamod_dom_tape;
                const tpBull = tp.delta15s >= 0;
                ctx.fillStyle = 'rgba(15,23,42,0.85)';
                ctx.beginPath();
                ctx.roundRect(panelX + PAD_X, tapeY, tugBarW, 13, 3);
                ctx.fill();
                ctx.strokeStyle = tpBull ? 'rgba(58,253,96,0.35)' : 'rgba(245,67,67,0.35)';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.font = 'bold 10.5px monospace';
                ctx.fillStyle = tpBull ? '#3afd60' : '#f54343';
                ctx.textAlign = 'left';
                const d15Str = (tp.delta15s > 0 ? '+' : '') + tp.delta15s;
                ctx.fillText(`TAPE 15s: ${tp.buyPct15s}% (${d15Str})`, panelX + PAD_X + 6, tapeY + 11);

                ctx.fillStyle = '#38bdf8';
                ctx.textAlign = 'right';
                ctx.fillText(`⚡ ${tp.tapeSpeed.toFixed(1)} t/s`, panelX + PAD_X + tugBarW - 6, tapeY + 11);

                // OFM — Order Flow Momentum (aceleração do delta nos últimos 5s)
                const ofmV = tp.ofm || 0;
                if (ofmV !== 0) {
                    const ofmStr  = (ofmV > 0 ? '▲+' : '▼') + ofmV;
                    const ofmCol  = ofmV >= 4 ? '#3afd60' : ofmV >= 1 ? '#86efac'
                                  : ofmV <= -4 ? '#f54343' : '#fca5a5';
                    const spWidth = ctx.measureText(`⚡ ${tp.tapeSpeed.toFixed(1)} t/s`).width + 8;
                    ctx.font = 'bold 10px monospace';
                    ctx.fillStyle = ofmCol;
                    ctx.textAlign = 'right';
                    ctx.fillText(`OFM:${ofmStr}`, panelX + PAD_X + tugBarW - spWidth - 4, tapeY + 11);
                }
                ctx.textAlign = 'left';
            }

            // === CONFLUENCE ENGINE — Veredito CALL / PUT / NEUTRO / ESTICADO ===
            // Cruza: TAPE 15s · CVD 60s · VA Position · Eventos Ativos (MANIP/ABS/STK/SWP)
            {
                const cfLtp      = liveClose; // usa outer-scope liveClose (evita TDZ do inner const)
                const cfPrevHigh = (data && data[1]) ? Number(data[1].high || data[1].max || 0) : 0;
                const cfPrevLow  = (data && data[1]) ? Number(data[1].low  || data[1].min  || 0) : 0;
                const cfCandHigh = (data && data[0]) ? Number(data[0].high || data[0].max || 0) : 0;
                const cfCandLow  = (data && data[0]) ? Number(data[0].low  || data[0].min  || 0) : 0;

                if (cfLtp > 0 && domStep > 0) {
                    let cfScore = 0;
                    const cfSigs = []; // { s: label, c: cor }

                    // 1. TAPE 15s — velocidade e direção do fluxo recente
                    const cfTp = window._vamod_dom_tape;
                    if (cfTp) {
                        if      (cfTp.buyPct15s >= 68) { cfScore += 2; cfSigs.push({ s: 'TAPE↑', c: '#3afd60' }); }
                        else if (cfTp.buyPct15s >= 55) { cfScore += 1; cfSigs.push({ s: 'tape↑', c: '#86efac' }); }
                        else if (cfTp.buyPct15s <= 32) { cfScore -= 2; cfSigs.push({ s: 'TAPE↓', c: '#f54343' }); }
                        else if (cfTp.buyPct15s <= 45) { cfScore -= 1; cfSigs.push({ s: 'tape↓', c: '#fca5a5' }); }
                    }

                    // 2. CVD 60s — tendência acumulada recente (últimos 15 pontos)
                    // Janela de 15s elimina spikes momentâneos que distorciam o sinal.
                    const cfCvdH = window._vamod_dom_cvd_history;
                    if (cfCvdH && cfCvdH.length >= 16) {
                        const cfCvdDelta = cfCvdH[cfCvdH.length - 1] - cfCvdH[cfCvdH.length - 16];
                        if      (cfCvdDelta >  3) { cfScore += 1; cfSigs.push({ s: 'CVD↑', c: '#3afd60' }); }
                        else if (cfCvdDelta < -3) { cfScore -= 1; cfSigs.push({ s: 'CVD↓', c: '#f54343' }); }
                    }

                    // 3. VA Position — posição do preço vs Value Area da sessão
                    let cfIsAboveVah = false, cfIsBelowVal = false;
                    let cfLevAboveVah = 0, cfLevBelowVal = 0;
                    if (sessionVahNum !== null && sessionValNum !== null) {
                        if (cfLtp > sessionVahNum + domStep * 0.5) {
                            cfIsAboveVah   = true;
                            cfLevAboveVah  = Math.round((cfLtp - sessionVahNum) / domStep);
                            cfScore -= 1;
                            cfSigs.push({ s: '↑VAH', c: '#f59e0b' });
                        } else if (cfLtp < sessionValNum - domStep * 0.5) {
                            cfIsBelowVal  = true;
                            cfLevBelowVal = Math.round((sessionValNum - cfLtp) / domStep);
                            cfScore += 1;
                            cfSigs.push({ s: '↓VAL', c: '#f59e0b' });
                        } else if (Math.abs(cfLtp - sessionVahNum) <= domStep * 1.5) {
                            cfScore -= 1; cfSigs.push({ s: '~VAH', c: '#fbbf24' });
                        } else if (Math.abs(cfLtp - sessionValNum) <= domStep * 1.5) {
                            cfScore += 1; cfSigs.push({ s: '~VAL', c: '#38bdf8' });
                        }
                    }

                    // 4. Sweep markers — armadilha = sinal de reversão
                    if (cfPrevHigh > 0 && cfCandHigh > cfPrevHigh && Math.abs(cfLtp - cfPrevHigh) <= domStep * 4) {
                        cfScore -= 2; cfSigs.push({ s: 'SWP▲', c: '#f59e0b' }); // trap de alta → PUT
                    } else if (cfPrevLow > 0 && cfCandLow > 0 && cfCandLow < cfPrevLow && Math.abs(cfLtp - cfPrevLow) <= domStep * 4) {
                        cfScore += 2; cfSigs.push({ s: 'SWP▼', c: '#ec4899' }); // trap de baixa → CALL
                    }

                    // 5. Eventos institucionais ativos próximos ao LTP (≤4.5 níveis)
                    let cfManipFloor = false, cfManipCeil = false;
                    let cfAbsFloor   = false, cfAbsCeil   = false;
                    let cfStkBull    = false, cfStkBear   = false;
                    // Raio reduzido para 2.5 domStep: evita capturar eventos distantes
                    // que não têm relevância imediata para a entrada atual.
                    for (let _i = 0; _i < odList.length; _i++) {
                        const _e = odList[_i];
                        const _pN = Number(_e.price);
                        if (Math.abs(_pN - cfLtp) > domStep * 2.5) continue;
                        if (_e.tag && _e.tag.startsWith('MANIP▲'))     cfManipFloor = true;
                        if (_e.tag && _e.tag.startsWith('MANIP▼'))     cfManipCeil  = true;
                        if (_e.isAbs && _pN < cfLtp)                   cfAbsFloor   = true;
                        if (_e.isAbs && _pN > cfLtp)                   cfAbsCeil    = true;
                        if (_e.tag === 'STK▲' || _e.stackedBuy)       cfStkBull    = true;
                        if (_e.tag === 'STK▼' || _e.stackedSell)      cfStkBear    = true;
                    }
                    if (cfManipFloor) { cfScore += 2; cfSigs.push({ s: 'MAN▲', c: '#4ade80' }); }
                    if (cfManipCeil)  { cfScore -= 2; cfSigs.push({ s: 'MAN▼', c: '#f87171' }); }
                    if (cfAbsFloor)   { cfScore += 1; cfSigs.push({ s: 'ABS↑', c: '#f472b6' }); }
                    if (cfAbsCeil)    { cfScore -= 1; cfSigs.push({ s: 'ABS↓', c: '#f472b6' }); }
                    if (cfStkBull)    { cfScore += 2; cfSigs.push({ s: 'STK▲', c: '#2dd4bf' }); }
                    if (cfStkBear)    { cfScore -= 2; cfSigs.push({ s: 'STK▼', c: '#fb923c' }); }

                    // 5c. Order Flow Momentum — aceleração do delta (OFM)
                    const cfOfm = (window._vamod_dom_tape && window._vamod_dom_tape.ofm) || 0;
                    if      (cfOfm >= 4)  { cfScore += 2; cfSigs.push({ s: 'OFM▲▲', c: '#3afd60' }); }
                    else if (cfOfm >= 1)  { cfScore += 1; cfSigs.push({ s: 'OFM▲',  c: '#86efac' }); }
                    else if (cfOfm <= -4) { cfScore -= 2; cfSigs.push({ s: 'OFM▼▼', c: '#f54343' }); }
                    else if (cfOfm <= -1) { cfScore -= 1; cfSigs.push({ s: 'OFM▼',  c: '#fca5a5' }); }

                    // 5b. Flip Detection — mudança rápida de controle no nível do preço atual
                    if (!window._vamod_dom_flip) window._vamod_dom_flip = { dir: null, time: 0, active: false, flipDir: null };
                    const cfFlip = window._vamod_dom_flip;
                    const cfLtpEntry = odList.find(_fe => Math.abs(Number(_fe.price) - cfLtp) <= domStep * 0.52);
                    if (cfLtpEntry) {
                        const cfLtpD   = cfLtpEntry.delta || 0;
                        const cfLtpDir = cfLtpD >= 2 ? 'B' : cfLtpD <= -2 ? 'S' : null;
                        if (cfLtpDir && cfFlip.dir && cfLtpDir !== cfFlip.dir) {
                            cfFlip.active  = true;
                            cfFlip.time    = Date.now();
                            cfFlip.flipDir = cfLtpDir; // direção DEPOIS do flip
                        }
                        if (cfLtpDir) cfFlip.dir = cfLtpDir;
                    }
                    if (cfFlip.active && Date.now() - cfFlip.time > 5000) cfFlip.active = false;
                    if (cfFlip.active) {
                        const cfFlipUp = cfFlip.flipDir === 'B';
                        cfScore += cfFlipUp ? 1 : -1;
                        cfSigs.push({ s: cfFlipUp ? 'FLIP↑' : 'FLIP↓', c: '#c084fc' });
                    }

                    // 6. Exhaustion — preço esticado fora da VA com evento institucional segurando extremo
                    const cfExhausted =
                        (cfIsAboveVah && cfLevAboveVah >= 5 && (cfManipCeil || cfAbsCeil)) ||
                        (cfIsBelowVal && cfLevBelowVal >= 5 && (cfManipFloor || cfAbsFloor));

                    // Veredito final
                    // Gate 1: âncora institucional obrigatória — CALL/PUT exigem ao menos
                    // um evento ativo (MANIP/ABS/STK) próximo ao preço. Sem isso, o sinal
                    // é só momentum sem memória de liquidez — falso positivo clássico.
                    const cfHasInstitutional = cfManipFloor || cfManipCeil || cfAbsFloor || cfAbsCeil || cfStkBull || cfStkBear;
                    // Gate 2: timing — CALL/PUT só emitem na janela de entrada (:50s-:00s).
                    // Fora da janela, o veredito é AGUARDA independente do score.
                    const cfNowSec    = new Date().getSeconds();
                    const cfInWindow  = (cfNowSec >= 50 || cfNowSec <= 2);
                    let cfVerdict, cfVColor, cfVBg;
                    if (cfExhausted) {
                        cfVerdict = 'ESTICADO'; cfVColor = '#f59e0b'; cfVBg = 'rgba(245,158,11,0.20)';
                    } else if (cfScore >= 4 && cfHasInstitutional && cfInWindow) {
                        cfVerdict = 'CALL';     cfVColor = '#3afd60'; cfVBg = 'rgba(58,253,96,0.16)';
                    } else if (cfScore <= -4 && cfHasInstitutional && cfInWindow) {
                        cfVerdict = 'PUT';      cfVColor = '#f54343'; cfVBg = 'rgba(245,67,67,0.16)';
                    } else if ((cfScore >= 4 || cfScore <= -4) && !cfInWindow) {
                        cfVerdict = 'AGUARDA';  cfVColor = '#94a3b8'; cfVBg = 'rgba(148,163,184,0.10)';
                    } else {
                        cfVerdict = 'NEUTRO';   cfVColor = '#facc15'; cfVBg = 'rgba(250,204,21,0.10)';
                    }
                    window._vamod_confluence = { verdict: cfVerdict, score: cfScore, color: cfVColor, bg: cfVBg, signals: cfSigs };
                }
            }

            // Barra de Timing de Entrada (:50s - :57s Janela de Ouro)
            if (domCfg.showTimingBar !== false) {
                const nowSec = new Date().getSeconds();
                const inEntry = (nowSec >= 50 && nowSec <= 57);
                ctx.fillStyle = inEntry ? 'rgba(250, 204, 21, 0.22)' : 'rgba(15, 23, 42, 0.85)';
                ctx.beginPath();
                ctx.roundRect(panelX + PAD_X, timingY, tugBarW, 12, 3);
                ctx.fill();
                ctx.strokeStyle = inEntry ? '#facc15' : 'rgba(99, 179, 237, 0.25)';
                ctx.lineWidth = inEntry ? 1.5 : 1;
                ctx.stroke();

                const progW = Math.round((tugBarW * (nowSec % 60)) / 59);
                if (progW > 0 && !inEntry) {
                    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
                    ctx.fillRect(panelX + PAD_X, timingY, progW, 12);
                }

                ctx.font = 'bold 10px monospace';
                ctx.textAlign = 'center';
                if (inEntry) {
                    ctx.fillStyle = '#facc15';
                    ctx.fillText(`⚡ JANELA DE OURO :55s (${nowSec}s) • EXPIRAÇÃO`, panelX + PAD_X + tugBarW / 2, timingY + 10);
                } else {
                    ctx.fillStyle = '#94a3b8';
                    const leftSec = nowSec < 50 ? 50 - nowSec : 60 - nowSec + 50;
                    ctx.fillText(`⏱️ TEMPO: :${nowSec < 10 ? '0' : ''}${nowSec}s (Entrada em ${leftSec}s)`, panelX + PAD_X + tugBarW / 2, timingY + 10);
                }
                ctx.textAlign = 'left';
            }

            // Barra de Confluência — Veredito CALL / PUT / NEUTRO / ESTICADO
            if (window._vamod_confluence) {
                const cf = window._vamod_confluence;
                ctx.fillStyle = cf.bg;
                ctx.beginPath();
                ctx.roundRect(panelX + PAD_X, confluenceY, tugBarW, confluenceBarH - 2, 3);
                ctx.fill();
                ctx.strokeStyle = cf.color;
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // Ícone + veredito principal
                const cfIcon = cf.verdict === 'CALL' ? '🟢' : cf.verdict === 'PUT' ? '🔴'
                             : cf.verdict === 'ESTICADO' ? '🟠' : '🟡';
                ctx.font = 'bold 11.5px "Segoe UI", Arial';
                ctx.fillStyle = cf.color;
                ctx.textAlign = 'left';
                ctx.fillText(`${cfIcon} ${cf.verdict}`, panelX + PAD_X + 5, confluenceY + 14);

                // Score numérico
                const cfScoreStr = (cf.score > 0 ? '+' : '') + cf.score;
                ctx.font = 'bold 10.5px monospace';
                ctx.fillStyle = cf.color;
                ctx.textAlign = 'left';
                ctx.fillText(cfScoreStr, panelX + PAD_X + 78, confluenceY + 14);

                // Sinais individuais à direita (do mais importante ao menos)
                let cfSigX = panelX + PAD_X + tugBarW - 4;
                ctx.font = 'bold 9px monospace';
                for (let si = cf.signals.length - 1; si >= 0; si--) {
                    const sw = ctx.measureText(cf.signals[si].s).width;
                    if (cfSigX - sw < panelX + PAD_X + 95) break;
                    ctx.fillStyle = cf.signals[si].c;
                    ctx.textAlign = 'right';
                    ctx.fillText(cf.signals[si].s, cfSigX, confluenceY + 13);
                    cfSigX -= sw + 5;
                }
                ctx.textAlign = 'left';
            }

            ctx.strokeStyle = 'rgba(99,179,237,0.22)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(panelX + 4, sepY);
            ctx.lineTo(panelX + PANEL_W - 4, sepY);
            ctx.stroke();

            ctx.fillStyle = 'rgba(99,179,237,0.08)';
            ctx.fillRect(panelX + 2, sepY + 1, PANEL_W - 4, COL_ROW);

            ctx.fillStyle = 'rgba(148,163,184,0.90)';
            ctx.font = 'bold 10px "Segoe UI", Arial';
            const colLabelY = sepY + COL_ROW - 4;
            ctx.textAlign = 'center';
            ctx.fillText('VOL',   panelX + PAD_X + COL_VOL_X + COL_VOL_W / 2, colLabelY);
            ctx.fillText('BID',   panelX + PAD_X + COL_BID_X + COL_BID_W / 2, colLabelY);
            ctx.fillText('PREÇO', panelX + PAD_X + COL_PRICE_X + COL_PRICE_W / 2, colLabelY);
            ctx.fillText('ASK',   panelX + PAD_X + COL_ASK_X + COL_ASK_W / 2, colLabelY);
            ctx.fillText('CHG', panelX + PAD_X + COL_STACK_X + COL_STACK_W / 2, colLabelY);
            ctx.fillText('DELTA',    panelX + PAD_X + COL_DELTA_X + COL_DELTA_W / 2, colLabelY);
            ctx.fillText('Pres Acum', panelX + PAD_X + COL_PRES_X + COL_PRES_W / 2, colLabelY);
            if (hasEventCol) {
                ctx.fillText('EVENT', panelX + PAD_X + COL_EVENT_X + COL_EVENT_W / 2, colLabelY);
            }
            ctx.textAlign = 'left';

            ctx.strokeStyle = 'rgba(99,179,237,0.22)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(panelX + 4, headerBottomY);
            ctx.lineTo(panelX + PANEL_W - 4, headerBottomY);
            ctx.stroke();

            const candleOpenPrice = (data && data[0]) ? Number(data[0].open || 0) : 0;
            const candleHighPrice = (data && data[0]) ? Number(data[0].high || data[0].max || 0) : 0;
            const candleLowPrice  = (data && data[0]) ? Number(data[0].low || data[0].min || 0) : 0;
            const prevHighPrice   = (data && data[1]) ? Number(data[1].high || data[1].max || 0) : 0;
            const prevLowPrice    = (data && data[1]) ? Number(data[1].low || data[1].min || 0) : 0;

            // Opacidade da grade (pré-calculada uma vez)
            const _gridAlpha = domCfg.gridOpacity === 'strong' ? 0.22 : domCfg.gridOpacity === 'medium' ? 0.13 : 0.07;

            // presMax pré-computado fora do loop de render (performance: evita 50 spreads por frame)
            let _presMaxGlobal = 10;
            if (window._vamod_dom_pres_acum && window._vamod_dom_pres_acum.size > 0) {
                for (const v of window._vamod_dom_pres_acum.values()) {
                    const av = Math.abs(v);
                    if (av > _presMaxGlobal) _presMaxGlobal = av;
                }
            }
            // Posições das linhas verticais (bordas direitas de cada coluna)
            const _vLinePositions = [
                COL_BID_X + COL_BID_W,
                COL_PRICE_X + COL_PRICE_W,
                COL_ASK_X + COL_ASK_W,
                COL_STACK_X + COL_STACK_W,
                COL_DELTA_X + COL_DELTA_W,
                COL_PRES_X + COL_PRES_W,
                ...(hasEventCol ? [COL_EVENT_X + COL_EVENT_W] : [])
            ];

            for (let idx = visStart; idx < visEnd; idx++) {
                const e  = odList[idx];
                const visRow = idx - visStart;
                const rowTop = dataY0 + visRow * ROW_H;
                const textY  = rowTop + ROW_H - 5;
                const isCurrentLevel = (idx === closestIdx);
                const pNum = Number(e.price);

                // Grade — linhas horizontais e verticais discretas
                if (domCfg.showHLines) {
                    ctx.strokeStyle = `rgba(99,179,237,${_gridAlpha})`;
                    ctx.lineWidth = 0.5;
                    ctx.beginPath();
                    ctx.moveTo(panelX + 2, rowTop);
                    ctx.lineTo(panelX + PANEL_W - 2, rowTop);
                    ctx.stroke();
                }
                if (domCfg.showVLines) {
                    ctx.strokeStyle = `rgba(99,179,237,${_gridAlpha})`;
                    ctx.lineWidth = 0.5;
                    for (const vx of _vLinePositions) {
                        ctx.beginPath();
                        ctx.moveTo(panelX + PAD_X + vx, rowTop + 1);
                        ctx.lineTo(panelX + PAD_X + vx, rowTop + ROW_H - 1);
                        ctx.stroke();
                    }
                }

                if (idx % 2 === 0 && !isCurrentLevel && !e.isIceberg) {
                    ctx.fillStyle = 'rgba(255,255,255,0.02)';
                    ctx.fillRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);
                }

                // Heatmap Histórico Bookmap (rastro térmico de liquidez)
                if (domCfg.showHeatmap !== false && e.heat > 0 && maxHeatVol > 0 && !isCurrentLevel) {
                    const heatRatio = Math.min(1, e.heat / maxHeatVol);
                    if (heatRatio >= 0.25) {
                        const alpha = (heatRatio * 0.18).toFixed(3);
                        ctx.fillStyle = heatRatio >= 0.75 ? `rgba(249, 115, 22, ${alpha})` : `rgba(56, 189, 248, ${alpha})`;
                        ctx.fillRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);
                    }
                }

                // Value Area 70% (linha lateral ciano na borda esquerda do painel)
                if (domCfg.showValueArea !== false && e.inVA) {
                    ctx.fillStyle = e.isSessionPoc ? 'rgba(168, 85, 247, 0.95)' : 'rgba(56, 189, 248, 0.55)';
                    ctx.fillRect(panelX + 2, rowTop, 2.5, ROW_H);
                }

                if (isCurrentLevel) {
                    // Jigsaw Trading Style: Faixa sutil amarela e contorno amarelo (#ffe000) no nível atual
                    ctx.fillStyle = 'rgba(255, 224, 0, 0.16)';
                    ctx.fillRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);
                    ctx.strokeStyle = '#ffe000';
                    ctx.lineWidth = 1.5;
                    ctx.strokeRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);

                    // Alerta Glow pulsante em Absorção (ABS) ou Iceberg (MANIP) no preço atual
                    if (domCfg.showAlertGlow !== false && (e.isAbs || (e.tag && e.tag.startsWith('MANIP')))) {
                        ctx.save();
                        const isManipBuy = e.tag && e.tag.startsWith('MANIP▲');
                        ctx.shadowColor = e.isAbs ? '#ec4899' : (isManipBuy ? '#22c55e' : '#ef4444');
                        ctx.shadowBlur = 14;
                        ctx.strokeStyle = e.isAbs ? '#f472b6' : (isManipBuy ? '#4ade80' : '#f87171');
                        ctx.lineWidth = 2;
                        ctx.strokeRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);
                        ctx.restore();
                    }

                    // Ponteiro Jigsaw amarelo
                    ctx.fillStyle = '#ffe000';
                    ctx.font = 'bold 11px monospace';
                    ctx.fillText('►', panelX + 3, textY);
                }

                // Inside Market (Borda Best Bid / Best Ask)
                if (domCfg.showInsideMarket !== false && !isCurrentLevel) {
                    if (idx === bestBidIdx) {
                        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
                        ctx.lineWidth = 1.2;
                        ctx.beginPath();
                        ctx.moveTo(panelX + 2, rowTop);
                        ctx.lineTo(panelX + PANEL_W - 2, rowTop);
                        ctx.stroke();
                    }
                    if (idx === bestAskIdx) {
                        ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
                        ctx.lineWidth = 1.2;
                        ctx.beginPath();
                        ctx.moveTo(panelX + 2, rowTop + ROW_H);
                        ctx.lineTo(panelX + PANEL_W - 2, rowTop + ROW_H);
                        ctx.stroke();
                    }
                }

                if (e.isIceberg && !isCurrentLevel) {
                    ctx.fillStyle = 'rgba(245,158,11,0.18)';
                    ctx.fillRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);
                    ctx.strokeStyle = 'rgba(245,158,11,0.9)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);
                }

                if (e.isPoc && !isCurrentLevel) {
                    ctx.strokeStyle = 'rgba(168,85,247,0.9)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(panelX + 2, rowTop, PANEL_W - 4, ROW_H);
                }

                // 1. VOL (Volume Total do Preço - Jigsaw Volume Profile + VAH/VAL tags)
                const totV = Math.round(e.totalVol || 0);
                if (domCfg.showDepthBars && totV > 0) {
                    const vBarW = Math.min(COL_VOL_W - 4, Math.max(2, Math.round((totV / maxTotalVol) * (COL_VOL_W - 4))));
                    ctx.fillStyle = e.isSessionPoc ? 'rgba(168, 85, 247, 0.35)' : 'rgba(148, 163, 184, 0.16)';
                    ctx.fillRect(panelX + PAD_X + COL_VOL_X + 2, rowTop + 2, vBarW, ROW_H - 4);
                }
                ctx.font = '10px monospace';
                if (e.isVah) {
                    ctx.fillStyle = '#38bdf8';
                    ctx.font = 'bold 8.5px "Segoe UI", Arial';
                    ctx.textAlign = 'left';
                    ctx.fillText('VAH', panelX + PAD_X + COL_VOL_X + 2, textY);
                    ctx.font = '9.5px monospace';
                    ctx.textAlign = 'right';
                    ctx.fillText(String(totV), panelX + PAD_X + COL_VOL_X + COL_VOL_W - 2, textY);
                } else if (e.isVal) {
                    ctx.fillStyle = '#38bdf8';
                    ctx.font = 'bold 8.5px "Segoe UI", Arial';
                    ctx.textAlign = 'left';
                    ctx.fillText('VAL', panelX + PAD_X + COL_VOL_X + 2, textY);
                    ctx.font = '9.5px monospace';
                    ctx.textAlign = 'right';
                    ctx.fillText(String(totV), panelX + PAD_X + COL_VOL_X + COL_VOL_W - 2, textY);
                } else if (e.isLvnGap && domCfg.showLvnGaps !== false) {
                    ctx.fillStyle = 'rgba(245, 158, 11, 0.15)';
                    ctx.fillRect(panelX + PAD_X + COL_VOL_X + 2, rowTop + 2, COL_VOL_W - 4, ROW_H - 4);
                    ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(panelX + PAD_X + COL_VOL_X + 2, rowTop + 2, COL_VOL_W - 4, ROW_H - 4);
                    ctx.fillStyle = '#f59e0b';
                    ctx.font = 'bold 8px monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText('GAP', panelX + PAD_X + COL_VOL_X + COL_VOL_W / 2, textY);
                } else if (totV > 0) {
                    ctx.fillStyle = e.isSessionPoc ? '#c084fc' : '#94a3b8';
                    ctx.textAlign = 'right';
                    ctx.fillText(String(totV), panelX + PAD_X + COL_VOL_X + COL_VOL_W - 4, textY);
                } else {
                    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
                    ctx.textAlign = 'center';
                    ctx.fillText('-', panelX + PAD_X + COL_VOL_X + COL_VOL_W / 2, textY);
                }

                // 2. BID (Profundidade Compra - Azul Jigsaw #38bdf8 + Imbalance Diagonal)
                const bVal = Math.round(Math.abs(e.buyVal || 0));
                if (domCfg.showDepthBars && bVal > 0) {
                    const bBarW = Math.min(COL_BID_W - 4, Math.max(3, Math.round((bVal / maxSideVol) * (COL_BID_W - 4))));
                    const bRatio = maxSideVol > 0 ? bVal / maxSideVol : 0;
                    // VCI — Volume Cluster Intensity: gradiente suave (não ofusca texto)
                    const bBg = bRatio >= 0.72
                        ? (e.buyImb ? 'rgba(56,189,248,0.38)' : 'rgba(56,189,248,0.28)')
                        : bRatio >= 0.42
                        ? (e.buyImb ? 'rgba(56,189,248,0.24)' : 'rgba(56,189,248,0.16)')
                        : (e.buyImb ? 'rgba(14,165,233,0.16)' : 'rgba(14,165,233,0.08)');
                    ctx.fillStyle = bBg;
                    ctx.fillRect(panelX + PAD_X + COL_BID_X + COL_BID_W - bBarW - 2, rowTop + 2, bBarW, ROW_H - 4);
                }
                const bMem = imbMem.get(e.price);
                const hasBuyImb = e.buyImb || (bMem && bMem.isBuy);
                ctx.font = (isCurrentLevel || hasBuyImb) ? 'bold 11px monospace' : DATA_FONT;
                if (bVal > 0) {
                    ctx.fillStyle = hasBuyImb ? '#facc15' : '#38bdf8';
                    ctx.textAlign = 'right';
                    const bStackNum = (bMem && bMem.val) ? bMem.val : (e.deltaStack > 0 ? Math.round(e.deltaStack) : 0);
                    const bStackStr = bStackNum > 0 ? `+${bStackNum} ` : '';
                    const bText = (hasBuyImb ? `⚡${bStackStr}` : '') + String(bVal);
                    ctx.fillText(bText, panelX + PAD_X + COL_BID_X + COL_BID_W - 4, textY);
                } else {
                    ctx.fillStyle = 'rgba(148,163,184,0.25)';
                    ctx.textAlign = 'center';
                    ctx.fillText('-', panelX + PAD_X + COL_BID_X + COL_BID_W / 2, textY);
                }

                // 3. PREÇO (LTP Amarelo Sólido Jigsaw com texto escuro + Marcadores O / H / L)
                const priceCellX = panelX + PAD_X + COL_PRICE_X;
                if (isCurrentLevel) {
                    ctx.fillStyle = '#ffe000';
                    ctx.beginPath();
                    ctx.roundRect(priceCellX + 1, rowTop + 1, COL_PRICE_W - 2, ROW_H - 2, 2);
                    ctx.fill();
                    ctx.textAlign = 'center';
                    ctx.fillStyle = '#060a18';
                    ctx.font = 'bold 11px monospace';
                    ctx.fillText(_fmtDomPrice(e.price), priceCellX + (COL_PRICE_W - 10) / 2, textY);
                } else {
                    ctx.textAlign = 'center';
                    ctx.fillStyle = e.isPoc ? '#c084fc' : (e.isSessionPoc ? '#a855f7' : '#e2e8f0');
                    ctx.font = (e.isPoc || e.isSessionPoc) ? 'bold 11px monospace' : DATA_FONT;
                    ctx.fillText(_fmtDomPrice(e.price), priceCellX + (COL_PRICE_W - 10) / 2, textY);
                }

                // Marcadores O / H / L da vela atual na borda direita da coluna PREÇO + Sweep (PH/PL/SWP)
                if (domStep > 0) {
                    let ohlTag = null, ohlColor = '#94a3b8';
                    if (domCfg.showOhlMarkers !== false && candleHighPrice > 0 && Math.abs(pNum - candleHighPrice) <= domStep * 0.52) {
                        ohlTag = 'H'; ohlColor = '#3afd60';
                    } else if (domCfg.showOhlMarkers !== false && candleLowPrice > 0 && Math.abs(pNum - candleLowPrice) <= domStep * 0.52) {
                        ohlTag = 'L'; ohlColor = '#f54343';
                    } else if (domCfg.showOhlMarkers !== false && candleOpenPrice > 0 && Math.abs(pNum - candleOpenPrice) <= domStep * 0.52) {
                        ohlTag = 'O'; ohlColor = '#facc15';
                    } else if (domCfg.showSweepMarkers !== false && prevHighPrice > 0 && Math.abs(pNum - prevHighPrice) <= domStep * 0.52) {
                        const isSwept = candleHighPrice > prevHighPrice;
                        ohlTag = isSwept ? 'SWP▲' : 'PH';
                        ohlColor = isSwept ? '#f59e0b' : '#38bdf8';
                    } else if (domCfg.showSweepMarkers !== false && prevLowPrice > 0 && Math.abs(pNum - prevLowPrice) <= domStep * 0.52) {
                        const isSwept = candleLowPrice < prevLowPrice && candleLowPrice > 0;
                        ohlTag = isSwept ? 'SWP▼' : 'PL';
                        ohlColor = isSwept ? '#ec4899' : '#a855f7';
                    }
                    if (ohlTag) {
                        ctx.fillStyle = ohlColor;
                        ctx.font = 'bold 8px monospace';
                        ctx.textAlign = 'right';
                        ctx.fillText(ohlTag, priceCellX + COL_PRICE_W - 2, textY);
                    }
                }

                // 4. ASK (Profundidade Venda - Vermelho Jigsaw #ef4444 + Imbalance Diagonal)
                const sVal = Math.round(Math.abs(e.sellVal || 0));
                if (domCfg.showDepthBars && sVal > 0) {
                    const sBarW = Math.min(COL_ASK_W - 4, Math.max(3, Math.round((sVal / maxSideVol) * (COL_ASK_W - 4))));
                    const sRatio = maxSideVol > 0 ? sVal / maxSideVol : 0;
                    // VCI — Volume Cluster Intensity: gradiente suave (não ofusca texto)
                    const sBg = sRatio >= 0.72
                        ? (e.sellImb ? 'rgba(239,68,68,0.38)' : 'rgba(239,68,68,0.28)')
                        : sRatio >= 0.42
                        ? (e.sellImb ? 'rgba(239,68,68,0.24)' : 'rgba(239,68,68,0.16)')
                        : (e.sellImb ? 'rgba(239,68,68,0.16)' : 'rgba(239,68,68,0.08)');
                    ctx.fillStyle = sBg;
                    ctx.fillRect(panelX + PAD_X + COL_ASK_X + 2, rowTop + 2, sBarW, ROW_H - 4);
                }
                const sMem = imbMem.get(e.price);
                const hasSellImb = e.sellImb || (sMem && sMem.isSell);
                ctx.font = (isCurrentLevel || hasSellImb) ? 'bold 11px monospace' : DATA_FONT;
                if (sVal > 0) {
                    ctx.fillStyle = hasSellImb ? '#fb923c' : '#ef4444';
                    ctx.textAlign = 'left';
                    const sStackNum = (sMem && sMem.val) ? sMem.val : (e.deltaStack > 0 ? Math.round(e.deltaStack) : 0);
                    const sStackStr = sStackNum > 0 ? `+${sStackNum}` : '';
                    const sText = String(sVal) + (hasSellImb ? ` ⚡${sStackStr}` : '');
                    ctx.fillText(sText, panelX + PAD_X + COL_ASK_X + 4, textY);
                } else {
                    ctx.fillStyle = 'rgba(148,163,184,0.25)';
                    ctx.textAlign = 'center';
                    ctx.fillText('-', panelX + PAD_X + COL_ASK_X + COL_ASK_W / 2, textY);
                }

                // 5. CHG — cluster bar + número (esquerda) | BxS prints 5s (direita)
                const stVal  = Math.round(e.deltaStack || 0);
                const has5s  = (e.recent5Buy > 0 || e.recent5Sell > 0) && domCfg.showRecentPrints !== false;
                const chgCellX = panelX + PAD_X + COL_STACK_X;
                const chgHalfW = COL_STACK_W / 2;   // 34px cada lado
                const chgDivX  = chgCellX + chgHalfW;

                // --- Lado esquerdo: cluster bar proporcional + número ---
                if (stVal !== 0) {
                    const isPlus   = stVal > 0;
                    const absVal   = Math.abs(stVal);
                    // ratio 0..1 normalizado pelo máximo da sessão (mínimo 4 para não ficar 100% sempre)
                    const ratio    = Math.min(1, absVal / Math.max(maxStackVol, 4));
                    // Intensidade de cor: escala de 0.25 (fraco) a 1.0 (máximo)
                    const intensity = 0.25 + ratio * 0.75;
                    // Largura da barra cluster: ocupa a metade esquerda proporcional
                    const barW     = Math.max(3, Math.round((chgHalfW - 4) * ratio));

                    // Barra cluster (cresce da esquerda para dentro)
                    const r = isPlus ? 56  : 251;
                    const g = isPlus ? 189 : 146;
                    const b = isPlus ? 248 : 60;
                    ctx.fillStyle = `rgba(${r},${g},${b},${(0.15 + ratio * 0.35).toFixed(2)})`;
                    ctx.fillRect(chgCellX + 2, rowTop + 2, barW, ROW_H - 4);

                    // Borda da barra (viva conforme intensidade)
                    ctx.strokeStyle = `rgba(${r},${g},${b},${intensity.toFixed(2)})`;
                    ctx.lineWidth = 1;
                    ctx.strokeRect(chgCellX + 2, rowTop + 2, barW, ROW_H - 4);

                    // Número — cor mais viva quanto maior o valor
                    const textCol = isPlus
                        ? `rgba(56,${Math.round(140 + ratio * 115)},248,1)`   // azul: 56,140→255,248
                        : `rgba(251,${Math.round(80 + ratio * 90)},${Math.round(10 + ratio * 50)},1)`; // laranja→vermelho
                    ctx.textAlign = 'center';
                    ctx.fillStyle = textCol;
                    ctx.font = `bold 10.5px monospace`;
                    ctx.fillText((isPlus ? '+' : '') + stVal, chgCellX + chgHalfW / 2, textY);
                } else {
                    ctx.textAlign = 'center';
                    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
                    ctx.font = '9px monospace';
                    ctx.fillText('·', chgCellX + chgHalfW / 2, textY);
                }

                // Divisor vertical central (só quando ambos os lados têm dado)
                if (stVal !== 0 && has5s) {
                    ctx.strokeStyle = 'rgba(99, 179, 237, 0.22)';
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(chgDivX, rowTop + 3);
                    ctx.lineTo(chgDivX, rowTop + ROW_H - 3);
                    ctx.stroke();
                }

                // --- Lado direito: BxS prints 5s ---
                if (has5s) {
                    const bsTotal  = e.recent5Buy + e.recent5Sell;
                    const bsRatio  = bsTotal > 0 ? Math.max(e.recent5Buy, e.recent5Sell) / bsTotal : 0.5;
                    const bsBull   = e.recent5Buy >= e.recent5Sell;
                    // Cor mais viva quanto mais desequilibrado o BxS
                    const bsAlpha  = (0.5 + bsRatio * 0.5).toFixed(2);
                    const bsCol    = bsBull ? `rgba(56,189,248,${bsAlpha})` : `rgba(248,113,113,${bsAlpha})`;
                    ctx.textAlign  = 'center';
                    ctx.fillStyle  = bsCol;
                    ctx.font       = 'bold 10px monospace';
                    ctx.fillText(`${e.recent5Buy}×${e.recent5Sell}`, chgDivX + chgHalfW / 2, textY);
                } else {
                    ctx.textAlign = 'center';
                    ctx.fillStyle = 'rgba(148, 163, 184, 0.18)';
                    ctx.font = '9px monospace';
                    ctx.fillText('·', chgDivX + chgHalfW / 2, textY);
                }

                // 6. DELTA (Saldo Líquido Sempre Visível e Limpo) + B×S Footprint Quality
                ctx.textAlign = 'center';
                const deltaCellX = panelX + PAD_X + COL_DELTA_X;
                const dInt = Math.round(e.delta || 0);
                const fpB = Math.round(Math.abs(e.buyVal || 0));
                const fpS = Math.round(Math.abs(e.sellVal || 0));
                if (dInt !== 0) {
                    const isBear = dInt < 0;
                    const dStr = (dInt > 0 ? '+' : '') + dInt;
                    const absD = Math.abs(dInt);
                    const barScale = domCfg.showDeltaBars !== false
                        ? Math.min(COL_DELTA_W - 4, Math.max(6, Math.round((absD / maxDeltaVol) * (COL_DELTA_W - 4))))
                        : COL_DELTA_W - 4;

                    // Barra colorida de delta proporcional
                    ctx.fillStyle = isBear ? 'rgba(239, 68, 68, 0.35)' : 'rgba(34, 197, 94, 0.35)';
                    ctx.fillRect(deltaCellX + 2, rowTop + 2, barScale, ROW_H - 4);
                    ctx.strokeStyle = isBear ? 'rgba(239, 68, 68, 0.65)' : 'rgba(34, 197, 94, 0.65)';
                    ctx.lineWidth = 1;
                    ctx.strokeRect(deltaCellX + 2, rowTop + 2, barScale, ROW_H - 4);

                    // Numeração sobre o valor do delta centralizada
                    ctx.fillStyle = isBear ? '#ff6b6b' : '#4ade80';
                    ctx.font = 'bold 9.5px monospace';
                    ctx.fillText(dStr, deltaCellX + COL_DELTA_W / 2, textY - 3);

                    // B×S Footprint — qualidade do delta (somente ±4 níveis do LTP)
                    if (fpB + fpS > 0 && Math.abs(idx - closestIdx) <= 4) {
                        ctx.font = '7px monospace';
                        ctx.fillStyle = fpB > fpS ? 'rgba(74,222,128,0.72)'
                                      : fpS > fpB ? 'rgba(248,113,113,0.72)'
                                      : 'rgba(148,163,184,0.50)';
                        ctx.fillText(`${fpB}×${fpS}`, deltaCellX + COL_DELTA_W / 2, textY + 6);
                    }
                } else {
                    ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
                    ctx.font = DATA_FONT;
                    ctx.fillText('-', deltaCellX + COL_DELTA_W / 2, textY);
                }

                // 7. PRES ACUM — Pressão Acumulada por Nível (soma signed de todas as mudanças)
                {
                    const presVal  = window._vamod_dom_pres_acum.get(e.price) || 0;
                    const presCellX = panelX + PAD_X + COL_PRES_X;
                    if (presVal !== 0) {
                        const presAbs   = Math.abs(presVal);
                        const presPlus  = presVal > 0;
                        // Normaliza pelo máximo da sessão (mínimo 10 para evitar 100% prematuramente)
                        const presMax   = _presMaxGlobal;
                        const presRatio = Math.min(1, presAbs / presMax);
                        // Barra horizontal proporcional
                        const presBarW  = Math.max(3, Math.round((COL_PRES_W - 4) * presRatio));
                        const pr = presPlus ? 34  : 239;
                        const pg = presPlus ? 197 : 68;
                        const pb = presPlus ? 94  : 68;
                        ctx.fillStyle = `rgba(${pr},${pg},${pb},${(0.12 + presRatio * 0.38).toFixed(2)})`;
                        ctx.fillRect(presCellX + 2, rowTop + 2, presBarW, ROW_H - 4);
                        ctx.strokeStyle = `rgba(${pr},${pg},${pb},${(0.3 + presRatio * 0.7).toFixed(2)})`;
                        ctx.lineWidth = 1;
                        ctx.strokeRect(presCellX + 2, rowTop + 2, presBarW, ROW_H - 4);
                        // Número — verde para positivo, vermelho para negativo, mais vivo quanto maior
                        const presTextAlpha = (0.5 + presRatio * 0.5).toFixed(2);
                        ctx.fillStyle = presPlus
                            ? `rgba(74,222,128,${presTextAlpha})`
                            : `rgba(248,113,113,${presTextAlpha})`;
                        ctx.textAlign = 'center';
                        ctx.font = `bold 10px monospace`;
                        ctx.fillText((presPlus ? '+' : '') + presVal, presCellX + COL_PRES_W / 2, textY);
                    } else {
                        ctx.textAlign = 'center';
                        ctx.fillStyle = 'rgba(148,163,184,0.15)';
                        ctx.font = '9px monospace';
                        ctx.fillText('·', presCellX + COL_PRES_W / 2, textY);
                    }
                }

                // 8. EVENT (Coluna Dedicada para Alertas e Ações Institucionais)
                if (hasEventCol) {
                    const eventCellX = panelX + PAD_X + COL_EVENT_X;
                    if (e.tag) {
                        // Detecta família do tag para coloração (MANIP▲▲▲, ABS×N, etc.)
                        const _tg = e.tag || '';
                        const _isManipBull  = _tg.startsWith('MANIP▲');
                        const _isManipBear  = _tg.startsWith('MANIP▼');
                        // MANIP persistence: intensidade cresce com nível ▲▲▲
                        const _manipLevel   = (_tg.match(/▲/g) || _tg.match(/▼/g) || []).length;
                        const _manipAlpha   = Math.min(0.65, 0.28 + _manipLevel * 0.12);
                        // ABS×N: intensidade cresce com N
                        const _isAbsMulti   = _tg.startsWith('ABS');
                        const _absN         = _isAbsMulti ? (parseInt(_tg.replace('ABS×','')) || 1) : 1;
                        const _absAlpha     = Math.min(0.70, 0.32 + (_absN - 1) * 0.08);
                        const badgeColor = _isManipBull  ? { bg: `rgba(34,197,94,${_manipAlpha})`,  fg: _manipLevel >= 3 ? '#ffffff' : _manipLevel >= 2 ? '#86efac' : '#4ade80' }
                                         : _isManipBear  ? { bg: `rgba(239,68,68,${_manipAlpha})`,  fg: _manipLevel >= 3 ? '#ffffff' : _manipLevel >= 2 ? '#fca5a5' : '#f87171' }
                                         : e.tag === 'MANIP'  ? { bg: 'rgba(249,115,22,0.28)', fg: '#fb923c' }
                                         : _isAbsMulti   ? { bg: `rgba(236,72,153,${_absAlpha})`,   fg: _absN >= 5 ? '#ffffff' : _absN >= 3 ? '#f9a8d4' : '#f472b6' }
                                         : e.tag === 'ACUM'   ? { bg: 'rgba(56,189,248,0.28)',  fg: '#38bdf8' }
                                         : e.tag === 'STK▲'   ? { bg: 'rgba(45,212,191,0.28)',  fg: '#2dd4bf' }
                                         : e.tag === 'STK▼'   ? { bg: 'rgba(251,146,60,0.28)',  fg: '#fb923c' }
                                         : e.tag === 'PULL'   ? { bg: 'rgba(239,68,68,0.40)',   fg: '#ff4444' }
                                         : e.tag === 'UNI▲'   ? { bg: 'rgba(56,189,248,0.38)',  fg: '#38bdf8' }
                                         : e.tag === 'UNI▼'   ? { bg: 'rgba(192,38,211,0.38)', fg: '#e879f9' }
                                         : { bg: 'rgba(58,253,96,0.28)', fg: '#3afd60' };
                        ctx.fillStyle = badgeColor.bg;
                        ctx.beginPath();
                        ctx.roundRect(eventCellX + 2, rowTop + 2, COL_EVENT_W - 4, ROW_H - 4, 3);
                        ctx.fill();
                        ctx.fillStyle = badgeColor.fg;
                        ctx.font = 'bold 9.5px "Segoe UI", Arial';
                        ctx.fillText(e.tag, eventCellX + COL_EVENT_W / 2, textY);
                    } else if (e.isIceberg) {
                        ctx.fillStyle = 'rgba(245,158,11,0.28)';
                        ctx.beginPath();
                        ctx.roundRect(eventCellX + 2, rowTop + 2, COL_EVENT_W - 4, ROW_H - 4, 3);
                        ctx.fill();
                        ctx.fillStyle = '#fbbf24';
                        ctx.font = 'bold 9.5px "Segoe UI", Arial';
                        ctx.fillText('⚡ICE', eventCellX + COL_EVENT_W / 2, textY);
                    } else {
                        ctx.fillStyle = 'rgba(148, 163, 184, 0.2)';
                        ctx.font = '9px monospace';
                        ctx.fillText('·', eventCellX + COL_EVENT_W / 2, textY);
                    }
                }
                ctx.textAlign = 'left';
            }

            // Linha dedicada de TOTAIS das colunas (abaixo do último nível de preço)
            {
                const totY = dataY0 + maxVisibleRows * ROW_H + 2;
                const totTextY = totY + totalRowH - 6;
                ctx.fillStyle = 'rgba(30, 41, 59, 0.92)';
                ctx.fillRect(panelX + 2, totY, PANEL_W - 4, totalRowH - 1);
                ctx.strokeStyle = 'rgba(99,179,237,0.35)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(panelX + 2, totY);
                ctx.lineTo(panelX + PANEL_W - 2, totY);
                ctx.stroke();

                ctx.font = 'bold 12px monospace';
                ctx.textAlign = 'center';
                ctx.fillStyle = '#cbd5e1';
                ctx.fillText(String(Math.round(domTotalFlow)), panelX + PAD_X + COL_VOL_X + COL_VOL_W / 2, totTextY);
                ctx.fillStyle = '#38bdf8';
                ctx.fillText(String(Math.round(domTotalBuy)), panelX + PAD_X + COL_BID_X + COL_BID_W / 2, totTextY);
                ctx.fillStyle = '#94a3b8';
                ctx.font = 'bold 10.5px "Segoe UI", Arial';
                ctx.fillText('TOTAL', panelX + PAD_X + COL_PRICE_X + COL_PRICE_W / 2, totTextY);
                ctx.font = 'bold 12px monospace';
                ctx.fillStyle = '#f87171';
                ctx.fillText(String(Math.round(domTotalSell)), panelX + PAD_X + COL_ASK_X + COL_ASK_W / 2, totTextY);

                let totChg = 0, tot5B = 0, tot5S = 0;
                for (const _te of odList) {
                    totChg += Math.round(_te.deltaStack || 0);
                    tot5B  += Math.round(_te.recent5Buy || 0);
                    tot5S  += Math.round(_te.recent5Sell || 0);
                }
                const totChgX = panelX + PAD_X + COL_STACK_X;
                const totChgHalf = COL_STACK_W / 2;
                const totChgDivX = totChgX + totChgHalf;
                ctx.font = 'bold 11px monospace';
                ctx.fillStyle = totChg > 0 ? '#38bdf8' : (totChg < 0 ? '#fb923c' : '#64748b');
                ctx.fillText((totChg > 0 ? '+' : '') + totChg, totChgX + totChgHalf / 2, totTextY);
                ctx.strokeStyle = 'rgba(99, 179, 237, 0.25)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(totChgDivX, totY + 3);
                ctx.lineTo(totChgDivX, totY + totalRowH - 4);
                ctx.stroke();
                ctx.fillStyle = tot5B > tot5S ? '#38bdf8' : (tot5S > tot5B ? '#f87171' : '#94a3b8');
                ctx.fillText(`${tot5B}×${tot5S}`, totChgDivX + totChgHalf / 2, totTextY);
                ctx.font = 'bold 12px monospace';

                ctx.fillStyle = cumDelta >= 0 ? '#3afd60' : '#f54343';
                ctx.fillText((cumDelta > 0 ? '+' : '') + cumDelta, panelX + PAD_X + COL_DELTA_X + COL_DELTA_W / 2, totTextY);
                ctx.textAlign = 'left';
            }

            // Aggressive Tape Scanner — fita de prints individuais com tamanho proporcional (últimos 18 runs)
            {
                const tapeTicks = window._vamod_dom_last_chrono15 || [];
                const scanY = dataY0 + maxVisibleRows * ROW_H + totalRowH + 5;
                const scanW = PANEL_W - PAD_X * 2;
                // Fundo da strip
                ctx.fillStyle = 'rgba(15,23,42,0.88)';
                ctx.beginPath();
                ctx.roundRect(panelX + PAD_X, scanY, scanW, tapeScanH - 2, 3);
                ctx.fill();
                ctx.strokeStyle = 'rgba(99,179,237,0.18)';
                ctx.lineWidth = 1;
                ctx.stroke();
                // Label
                ctx.font = 'bold 7.5px monospace';
                ctx.fillStyle = '#475569';
                ctx.textAlign = 'left';
                ctx.fillText('TAPE', panelX + PAD_X + 3, scanY + 10);
                // Dots proporcionais — tamanho varia com o peso (runs consecutivos = prints gordos)
                const show = tapeTicks.slice(-18);
                let maxW = 1;
                for (let td = 0; td < show.length; td++) { if ((show[td].w || 1) > maxW) maxW = show[td].w || 1; }
                const dotMinR = 2, dotMaxR = 5.5; // raio mínimo e máximo dos círculos
                const dotGap = 2;
                // Calcular largura total para alinhar à direita
                const dotWidths = [];
                for (let td = 0; td < show.length; td++) {
                    const wNorm = (show[td].w || 1) / Math.max(maxW, 2);
                    const r = dotMinR + wNorm * (dotMaxR - dotMinR);
                    dotWidths.push(r * 2);
                }
                let totalDotsW = 0;
                for (let td = 0; td < dotWidths.length; td++) totalDotsW += dotWidths[td] + dotGap;
                let dotX = panelX + PAD_X + scanW - totalDotsW - 2;
                const dotCY = scanY + (tapeScanH - 2) / 2; // centro vertical
                for (let td = 0; td < show.length; td++) {
                    const alpha = 0.4 + 0.6 * (td / Math.max(1, show.length - 1)); // mais vivo à direita
                    const r = dotWidths[td] / 2;
                    const cx = dotX + r;
                    ctx.beginPath();
                    ctx.arc(cx, dotCY, r, 0, Math.PI * 2);
                    ctx.fillStyle = show[td].dir === 'B'
                        ? `rgba(58,253,96,${alpha.toFixed(2)})`
                        : `rgba(245,67,67,${alpha.toFixed(2)})`;
                    ctx.fill();
                    // Outline sutil para prints gordos (w >= 3)
                    if ((show[td].w || 1) >= 3) {
                        ctx.strokeStyle = show[td].dir === 'B'
                            ? `rgba(58,253,96,${(alpha * 0.7).toFixed(2)})`
                            : `rgba(245,67,67,${(alpha * 0.7).toFixed(2)})`;
                        ctx.lineWidth = 0.8;
                        ctx.stroke();
                    }
                    dotX += dotWidths[td] + dotGap;
                }
            }

            // CVD (Cumulative Volume Delta) Mini Sparkline no rodapé do DOM
            if (domCfg.showCvdSparkline !== false && window._vamod_dom_cvd_history && window._vamod_dom_cvd_history.length > 2) {
                const cvdHist = window._vamod_dom_cvd_history;
                const spkY = dataY0 + maxVisibleRows * ROW_H + totalRowH + 5 + tapeScanH + 3;
                const spkW = PANEL_W - PAD_X * 2;
                const spkH = 14;

                ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
                ctx.beginPath();
                ctx.roundRect(panelX + PAD_X, spkY, spkW, spkH, 3);
                ctx.fill();
                ctx.strokeStyle = 'rgba(99, 179, 237, 0.2)';
                ctx.lineWidth = 1;
                ctx.stroke();

                let minCvd = Infinity, maxCvd = -Infinity;
                for (let c = 0; c < cvdHist.length; c++) {
                    if (cvdHist[c] < minCvd) minCvd = cvdHist[c];
                    if (cvdHist[c] > maxCvd) maxCvd = cvdHist[c];
                }
                const rangeCvd = maxCvd - minCvd || 1;
                const lastCvd = cvdHist[cvdHist.length - 1];
                const firstCvd = cvdHist[0];
                const isCvdUp = lastCvd >= firstCvd;

                ctx.beginPath();
                ctx.strokeStyle = isCvdUp ? '#3afd60' : '#f54343';
                ctx.lineWidth = 1.2;
                const stepX = (spkW - 52) / Math.max(1, cvdHist.length - 1);
                for (let c = 0; c < cvdHist.length; c++) {
                    const normY = (cvdHist[c] - minCvd) / rangeCvd;
                    const px = panelX + PAD_X + 46 + c * stepX;
                    const py = spkY + spkH - 3 - normY * (spkH - 6);
                    if (c === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.stroke();

                ctx.font = 'bold 9.5px monospace';
                ctx.fillStyle = isCvdUp ? '#3afd60' : '#f54343';
                ctx.textAlign = 'left';
                ctx.fillText('CVD 60s', panelX + PAD_X + 4, spkY + 10);
            }

            ctx.strokeStyle = 'rgba(99,179,237,0.15)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(panelX + 8, panelY0 + panelH - 1);
            ctx.lineTo(panelX + PANEL_W - 8, panelY0 + panelH - 1);
            ctx.stroke();

            ctx.restore();
        }
    } catch(domErr) { console.warn('[DOM Panel Error]', domErr); }
    return odList;
}

window.renderDOMPanel = renderDOMPanel;
