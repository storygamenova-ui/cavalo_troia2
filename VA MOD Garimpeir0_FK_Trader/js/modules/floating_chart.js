/**
 * VA MOD Garimpeiro FK Trader - Módulo Floating Candle Chart (Binomo Style HUD 2026)
 * Gráfico de Candles Flutuante interativo e 100% redimensionável via mouse,
 * com visual idêntico à plataforma Binomo (cores, grid, taxa viva, pulso e contagem regressiva)
 * integrado com os overlays analíticos do VAMOD (POC, Imbalance, Absorção, Delta e Sinais).
 * 
 * Inclui controle direto de precisão de casas decimais (10 casas decimais por padrão para Crypto IDX).
 */

(function (window) {
    'use strict';

    const STORAGE_KEY_POS = 'vamod_chart_window_pos';
    const STORAGE_KEY_CONFIG = 'vamod_chart_window_config';

    const defaultConfig = {
        visible: false,
        minimized: false,
        visibleCandles: 35,
        precision: '10', // Padrão solicitado: Máximo disponível (10 casas decimais)
        overlays: {
            poc: true,
            imbalance: true,
            absorption: true,
            delta: true,
            signals: true,
            vwap: true,
            nakedPoc: true,
            cdHist: true,
            sniperScore: true,
            tug: true,
            decay: true,
            entryWindow: true
        }
    };

    let config = Object.assign({}, defaultConfig);
    try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_CONFIG));
        if (saved) {
            config = Object.assign({}, defaultConfig, saved);
            config.overlays = Object.assign({}, defaultConfig.overlays, saved.overlays || {});
            if (!config.precision) config.precision = '10';
        }
    } catch (e) {
        config = Object.assign({}, defaultConfig);
    }

    let winEl = null;
    let canvasEl = null;
    let ctx = null;
    let cachedData = null;
    let cachedCandlesData = null;
    let cachedAllCdInfo = null;

    // Estados de Dragging
    let isDragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let winStartX = 0;
    let winStartY = 0;

    // Estados de Resizing pelo mouse
    let isResizing = false;
    let resizeType = null; // 'se', 'e', 's'
    let resizeStartX = 0;
    let resizeStartY = 0;
    let resizeStartW = 0;
    let resizeStartH = 0;

    let animFrameRequested = false;
    let pulsePhase = 0;

    // Helper para formatar a taxa com a precisão configurada (ex: 10 casas para Crypto IDX)
    function formatBinomoRate(val) {
        if (val === null || val === undefined || isNaN(val)) return '0.0000000000';
        const num = Number(val);
        const prec = config.precision || '10';

        if (prec === 'auto') {
            if (typeof window.fmtPrice === 'function') {
                return window.fmtPrice(val);
            }
            return num > 500 ? num.toFixed(10) : num.toFixed(5);
        }

        const p = parseInt(prec);
        return num.toFixed(Number.isInteger(p) ? p : 10);
    }

    const VamodFloatingChart = {
        init: function () {
            if (document.getElementById('vamod-chart-window')) return;
            this.buildDOM();
            this.bindEvents();
            this.applySavedState();

            // Sincroniza precisão de 10 casas com o VAMOD central logo na inicialização
            if (config.precision === '10' && localStorage.getItem('vamod_precision_mode') !== '10') {
                localStorage.setItem('vamod_precision_mode', '10');
            }

            // Loop de animação sutil para o pulso do tick da Binomo
            setInterval(() => {
                pulsePhase = (pulsePhase + 0.15) % (Math.PI * 2);
                if (config.visible && !config.minimized) {
                    this.requestRender();
                }
            }, 80);

            // Atalho de teclado 'C' para abrir/fechar (se não estiver digitando)
            window.addEventListener('keydown', function (e) {
                if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT') return;
                if (e.key === 'c' || e.key === 'C') {
                    VamodFloatingChart.toggle();
                }
            });
        },

        buildDOM: function () {
            const container = document.createElement('div');
            container.id = 'vamod-chart-window';
            container.style.cssText = `
                position: fixed;
                width: 640px;
                height: 420px;
                min-width: 360px;
                min-height: 220px;
                background: #0e1420;
                border: 1px solid rgba(56, 189, 248, 0.35);
                border-radius: 8px;
                box-shadow: 0 14px 40px rgba(0, 0, 0, 0.8), 0 0 18px rgba(0, 185, 119, 0.15);
                z-index: 10000;
                display: flex;
                flex-direction: column;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", monospace;
                color: #e2e8f0;
                user-select: none;
                overflow: hidden;
            `;

            container.innerHTML = `
                <!-- HEADER / TITLE BAR (BINOMO CYBER STYLE) -->
                <div id="vamod-chart-header" style="
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 8px 12px;
                    background: #141b2a;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
                    cursor: grab;
                    flex-shrink: 0;
                ">
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #00b977; box-shadow: 0 0 8px #00b977;"></span>
                        <span id="vamod-chart-pair-name" style="font-size: 13px; font-weight: 800; letter-spacing: 0.5px; color: #f8fafc;">BINOMO LIVE</span>
                        <span id="vamod-chart-badge" style="
                            font-size: 11px;
                            padding: 2px 7px;
                            border-radius: 4px;
                            background: rgba(0, 185, 119, 0.15);
                            color: #00b977;
                            font-weight: 700;
                            border: 1px solid rgba(0, 185, 119, 0.3);
                            font-family: monospace;
                        ">M1</span>
                        <!-- TAXA ATUAL PROMINENTE NO HEADER -->
                        <span id="vamod-chart-header-rate" style="
                            font-size: 13px;
                            font-weight: 800;
                            font-family: monospace;
                            color: #ffb800;
                            margin-left: 6px;
                            letter-spacing: 0.5px;
                        ">--</span>
                        <!-- TIMER DE EXPIRAÇÃO DA VELA (ESTILO BINOMO) -->
                        <span id="vamod-chart-countdown" style="
                            font-size: 10px;
                            padding: 2px 5px;
                            border-radius: 3px;
                            background: rgba(255, 255, 255, 0.06);
                            color: #94a3b8;
                            font-family: monospace;
                        ">⏱ --:--</span>
                    </div>

                    <div style="display: flex; align-items: center; gap: 6px;">
                        <button id="vamod-chart-btn-min" title="Minimizar / Expandir" style="
                            background: rgba(51, 65, 85, 0.6);
                            border: 1px solid rgba(148, 163, 184, 0.3);
                            color: #cbd5e1;
                            border-radius: 4px;
                            width: 24px;
                            height: 22px;
                            font-size: 12px;
                            cursor: pointer;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            line-height: 1;
                        ">_</button>
                        <button id="vamod-chart-btn-close" title="Fechar (Atalho: C)" style="
                            background: rgba(255, 51, 75, 0.2);
                            border: 1px solid rgba(255, 51, 75, 0.4);
                            color: #ff4d61;
                            border-radius: 4px;
                            width: 24px;
                            height: 22px;
                            font-size: 12px;
                            cursor: pointer;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            line-height: 1;
                        ">✕</button>
                    </div>
                </div>

                <!-- CONTROLS & OVERLAYS TOOLBAR -->
                <div id="vamod-chart-toolbar" style="
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    flex-wrap: wrap;
                    gap: 6px;
                    padding: 5px 10px;
                    background: #111724;
                    border-bottom: 1px solid rgba(255, 255, 255, 0.05);
                    font-size: 11px;
                    flex-shrink: 0;
                ">
                    <!-- CONTROLES DE VELAS E CASAS DECIMAIS -->
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <!-- SELETOR DE VELAS -->
                        <div style="display: flex; align-items: center; gap: 3px;">
                            <span style="color: #64748b; font-size: 10px; font-weight: 600;">VELAS:</span>
                            <select id="vamod-chart-candles-count" style="
                                background: #1a2233;
                                color: #e2e8f0;
                                border: 1px solid #2e3a52;
                                border-radius: 4px;
                                padding: 2px 4px;
                                font-size: 11px;
                                cursor: pointer;
                            ">
                                <option value="20">20</option>
                                <option value="35" selected>35</option>
                                <option value="50">50</option>
                                <option value="80">80</option>
                            </select>
                        </div>

                        <!-- SELETOR DE CASAS DECIMAIS (CONFIGURADOR DIRETO NO GRÁFICO) -->
                        <div style="display: flex; align-items: center; gap: 3px; border-left: 1px solid rgba(255,255,255,0.08); padding-left: 6px;">
                            <span style="color: #ffb800; font-size: 10px; font-weight: 700;">CASAS:</span>
                            <select id="vamod-chart-precision" style="
                                background: #1a2233;
                                color: #ffb800;
                                font-weight: 800;
                                border: 1px solid rgba(255, 184, 0, 0.4);
                                border-radius: 4px;
                                padding: 2px 5px;
                                font-size: 11px;
                                cursor: pointer;
                            " title="Quantidade de dígitos após o ponto (10 casas para Crypto IDX)">
                                <option value="10" ${config.precision === '10' ? 'selected' : ''}>10 casas (Máx)</option>
                                <option value="9" ${config.precision === '9' ? 'selected' : ''}>9 casas</option>
                                <option value="8" ${config.precision === '8' ? 'selected' : ''}>8 casas</option>
                                <option value="auto" ${config.precision === 'auto' ? 'selected' : ''}>Auto</option>
                                <option value="5" ${config.precision === '5' ? 'selected' : ''}>5 casas</option>
                            </select>
                        </div>
                    </div>

                    <!-- TOGGLES DE OVERLAYS -->
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Linhas de Preço do Volume Máximo (POC) por vela">
                            <input type="checkbox" id="vchk-poc" ${config.overlays.poc ? 'checked' : ''} style="cursor: pointer; accent-color: #f59e0b;">
                            <span style="color: #f59e0b; font-size: 10px; font-weight: 700;">POC</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Desequilíbrio de Volume e Stacked Imbalance">
                            <input type="checkbox" id="vchk-imb" ${config.overlays.imbalance ? 'checked' : ''} style="cursor: pointer; accent-color: #38bdf8;">
                            <span style="color: #38bdf8; font-size: 10px; font-weight: 700;">IMB</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Absorção Real vs Agressão nos extremos">
                            <input type="checkbox" id="vchk-abs" ${config.overlays.absorption ? 'checked' : ''} style="cursor: pointer; accent-color: #ec4899;">
                            <span style="color: #ec4899; font-size: 10px; font-weight: 700;">ABS</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Delta da Vela (Buy - Sell)">
                            <input type="checkbox" id="vchk-delta" ${config.overlays.delta ? 'checked' : ''} style="cursor: pointer; accent-color: #00b977;">
                            <span style="color: #00b977; font-size: 10px; font-weight: 700;">DELTA</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Sinais das Regras (R1..R9) e Sniper Confluence">
                            <input type="checkbox" id="vchk-sig" ${config.overlays.signals ? 'checked' : ''} style="cursor: pointer; accent-color: #ff334b;">
                            <span style="color: #ff334b; font-size: 10px; font-weight: 700;">SINAIS</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Micro-VWAP Institucional Ancorada Contínua">
                            <input type="checkbox" id="vchk-vwap" ${config.overlays.vwap ? 'checked' : ''} style="cursor: pointer; accent-color: #e040fb;">
                            <span style="color: #e040fb; font-size: 10px; font-weight: 700;">VWAP</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Naked POCs ativos não testados (Imbalance >= 65%)">
                            <input type="checkbox" id="vchk-npoc" ${config.overlays.nakedPoc ? 'checked' : ''} style="cursor: pointer; accent-color: #a855f7;">
                            <span style="color: #a855f7; font-size: 10px; font-weight: 700;">NPOC</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Histograma de Cumulative Delta (CD)">
                            <input type="checkbox" id="vchk-cdhist" ${config.overlays.cdHist ? 'checked' : ''} style="cursor: pointer; accent-color: #3afd60;">
                            <span style="color: #3afd60; font-size: 10px; font-weight: 700;">CD HIST</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Sniper Score (0-99%) no candle de entrada">
                            <input type="checkbox" id="vchk-score" ${config.overlays.sniperScore ? 'checked' : ''} style="cursor: pointer; accent-color: #facc15;">
                            <span style="color: #facc15; font-size: 10px; font-weight: 700;">SCORE</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Mini-barra Tug-of-War (Buy% vs Sell%) por vela">
                            <input type="checkbox" id="vchk-tug" ${config.overlays.tug ? 'checked' : ''} style="cursor: pointer; accent-color: #38bdf8;">
                            <span style="color: #38bdf8; font-size: 10px; font-weight: 700;">TUG</span>
                        </label>
                        <label style="cursor: pointer; display: flex; align-items: center; gap: 3px;" title="Delta Decay / Exaustão de Tendência (⏳)">
                            <input type="checkbox" id="vchk-decay" ${config.overlays.decay ? 'checked' : ''} style="cursor: pointer; accent-color: #ff9900;">
                            <span style="color: #ff9900; font-size: 10px; font-weight: 700;">EXH</span>
                        </label>
                    </div>
                </div>

                <!-- CANVAS CONTAINER -->
                <div id="vamod-chart-body" style="flex: 1; position: relative; width: 100%; height: 100%; min-height: 120px; background: #0e1420;">
                    <canvas id="vamod-candle-canvas" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; display: block;"></canvas>
                </div>

                <!-- HANDLES DE REDIMENSIONAMENTO VIA MOUSE -->
                <!-- Borda direita -->
                <div id="vamod-chart-resize-e" style="
                    position: absolute;
                    top: 36px;
                    right: 0;
                    width: 7px;
                    bottom: 18px;
                    cursor: ew-resize;
                    z-index: 100;
                "></div>
                <!-- Borda inferior -->
                <div id="vamod-chart-resize-s" style="
                    position: absolute;
                    bottom: 0;
                    left: 0;
                    height: 7px;
                    right: 18px;
                    cursor: ns-resize;
                    z-index: 100;
                "></div>
                <!-- Canto inferior direito (Grip Diagonal Visível) -->
                <div id="vamod-chart-resize-se" title="Arrastar com o mouse para redimensionar" style="
                    position: absolute;
                    bottom: 0;
                    right: 0;
                    width: 18px;
                    height: 18px;
                    cursor: nwse-resize;
                    z-index: 101;
                    display: flex;
                    align-items: flex-end;
                    justify-content: flex-end;
                    padding: 3px;
                ">
                    <svg width="10" height="10" viewBox="0 0 10 10" style="opacity: 0.6;">
                        <line x1="8" y1="2" x2="2" y2="8" stroke="#38bdf8" stroke-width="1.5" />
                        <line x1="8" y1="5" x2="5" y2="8" stroke="#38bdf8" stroke-width="1.5" />
                        <line x1="8" y1="8" x2="8" y2="8" stroke="#38bdf8" stroke-width="1.5" />
                    </svg>
                </div>
            `;

            document.body.appendChild(container);
            winEl = container;
            canvasEl = document.getElementById('vamod-candle-canvas');
            ctx = canvasEl.getContext('2d');
        },

        bindEvents: function () {
            const header = document.getElementById('vamod-chart-header');
            const btnClose = document.getElementById('vamod-chart-btn-close');
            const btnMin = document.getElementById('vamod-chart-btn-min');
            const selCandles = document.getElementById('vamod-chart-candles-count');
            const selPrecision = document.getElementById('vamod-chart-precision');

            btnClose.addEventListener('click', (e) => {
                e.stopPropagation();
                this.close();
            });

            btnMin.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleMinimize();
            });

            selCandles.addEventListener('change', (e) => {
                config.visibleCandles = parseInt(e.target.value) || 35;
                this.saveConfig();
                this.requestRender();
            });

            // Seletor de Casas Decimais: altera localmente e sincroniza com o VAMOD central
            if (selPrecision) {
                selPrecision.addEventListener('change', (e) => {
                    config.precision = e.target.value;
                    this.saveConfig();

                    // Sincroniza com a configuração central do VAMOD
                    try {
                        localStorage.setItem('vamod_precision_mode', config.precision);
                        const mainPrecSelect = document.getElementById('price_precision_mode');
                        if (mainPrecSelect) {
                            mainPrecSelect.value = config.precision;
                            mainPrecSelect.dispatchEvent(new Event('change'));
                        }
                    } catch (err) {}

                    this.resizeCanvas();
                    this.requestRender();
                });
            }

            // Checkboxes de Overlays
            const bindOverlay = (id, key) => {
                const el = document.getElementById(id);
                if (!el) return;
                el.addEventListener('change', (e) => {
                    config.overlays[key] = e.target.checked;
                    this.saveConfig();
                    this.requestRender();
                });
            };
            bindOverlay('vchk-poc', 'poc');
            bindOverlay('vchk-imb', 'imbalance');
            bindOverlay('vchk-abs', 'absorption');
            bindOverlay('vchk-delta', 'delta');
            bindOverlay('vchk-sig', 'signals');
            bindOverlay('vchk-vwap', 'vwap');
            bindOverlay('vchk-npoc', 'nakedPoc');
            bindOverlay('vchk-cdhist', 'cdHist');
            bindOverlay('vchk-score', 'sniperScore');
            bindOverlay('vchk-tug', 'tug');
            bindOverlay('vchk-decay', 'decay');

            // 1. DRAG AND DROP PELO HEADER
            header.addEventListener('mousedown', (e) => {
                if (e.target.tagName === 'BUTTON' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
                isDragging = true;
                header.style.cursor = 'grabbing';
                dragStartX = e.clientX;
                dragStartY = e.clientY;
                winStartX = winEl.offsetLeft;
                winStartY = winEl.offsetTop;
                e.preventDefault();
            });

            // 2. REDIMENSIONAMENTO VIA MOUSE (HANDLES)
            const handleSE = document.getElementById('vamod-chart-resize-se');
            const handleE = document.getElementById('vamod-chart-resize-e');
            const handleS = document.getElementById('vamod-chart-resize-s');

            const startResize = (type, e) => {
                isResizing = true;
                resizeType = type;
                resizeStartX = e.clientX;
                resizeStartY = e.clientY;
                resizeStartW = winEl.offsetWidth;
                resizeStartH = winEl.offsetHeight;
                e.preventDefault();
                e.stopPropagation();
            };

            if (handleSE) handleSE.addEventListener('mousedown', (e) => startResize('se', e));
            if (handleE) handleE.addEventListener('mousedown', (e) => startResize('e', e));
            if (handleS) handleS.addEventListener('mousedown', (e) => startResize('s', e));

            // Listeners globais de MouseMove e MouseUp para Drag e Resize
            window.addEventListener('mousemove', (e) => {
                // Arrastar Janela
                if (isDragging) {
                    const dx = e.clientX - dragStartX;
                    const dy = e.clientY - dragStartY;
                    let newX = Math.max(10, Math.min(window.innerWidth - 100, winStartX + dx));
                    let newY = Math.max(10, Math.min(window.innerHeight - 60, winStartY + dy));
                    winEl.style.left = newX + 'px';
                    winEl.style.top = newY + 'px';
                    winEl.style.right = 'auto';
                    winEl.style.bottom = 'auto';
                    return;
                }

                // Redimensionar Janela pelo Mouse
                if (isResizing) {
                    const dx = e.clientX - resizeStartX;
                    const dy = e.clientY - resizeStartY;

                    if (resizeType === 'se' || resizeType === 'e') {
                        const newW = Math.max(360, Math.min(window.innerWidth - winEl.offsetLeft - 10, resizeStartW + dx));
                        winEl.style.width = newW + 'px';
                    }

                    if (resizeType === 'se' || resizeType === 's') {
                        const newH = Math.max(220, Math.min(window.innerHeight - winEl.offsetTop - 10, resizeStartH + dy));
                        winEl.style.height = newH + 'px';
                    }

                    this.resizeCanvas();
                    this.requestRender();
                }
            });

            window.addEventListener('mouseup', () => {
                if (isDragging) {
                    isDragging = false;
                    header.style.cursor = 'grab';
                    this.savePosition();
                }
                if (isResizing) {
                    isResizing = false;
                    resizeType = null;
                    this.resizeCanvas();
                    this.requestRender();
                    this.savePosition();
                }
            });

            // Resize Observer nativo para manter nitidez Retina / DPR
            if (window.ResizeObserver) {
                const ro = new ResizeObserver(() => {
                    if (config.visible && !config.minimized) {
                        this.resizeCanvas();
                        this.requestRender();
                    }
                });
                ro.observe(winEl);
            }
        },

        savePosition: function () {
            if (!winEl) return;
            const pos = {
                left: winEl.style.left,
                top: winEl.style.top,
                width: winEl.style.width,
                height: winEl.style.height
            };
            localStorage.setItem(STORAGE_KEY_POS, JSON.stringify(pos));
        },

        saveConfig: function () {
            localStorage.setItem(STORAGE_KEY_CONFIG, JSON.stringify(config));
        },

        applySavedState: function () {
            try {
                const pos = JSON.parse(localStorage.getItem(STORAGE_KEY_POS));
                if (pos && pos.left && pos.top) {
                    winEl.style.left = pos.left;
                    winEl.style.top = pos.top;
                    if (pos.width) winEl.style.width = pos.width;
                    if (pos.height) winEl.style.height = pos.height;
                } else {
                    // Posição padrão inteligente: posicionado à esquerda do DOM e do HUD sem sobrepor
                    const defaultLeft = Math.max(20, window.innerWidth - 354 - 630);
                    winEl.style.left = defaultLeft + 'px';
                    winEl.style.top = '56px';
                }
            } catch (e) {
                winEl.style.left = '100px';
                winEl.style.top = '70px';
            }

            const selCandles = document.getElementById('vamod-chart-candles-count');
            if (selCandles) selCandles.value = config.visibleCandles || 35;

            const selPrecision = document.getElementById('vamod-chart-precision');
            if (selPrecision) selPrecision.value = config.precision || '10';

            if (config.visible) {
                this.open();
            } else {
                winEl.style.display = 'none';
            }

            if (config.minimized) {
                this.setMinimized(true);
            }
        },

        toggle: function () {
            if (config.visible) {
                this.close();
            } else {
                this.open();
            }
        },

        open: function () {
            config.visible = true;
            winEl.style.display = 'flex';
            this.saveConfig();
            this.updateButtonStates(true);
            this.resizeCanvas();
            this.requestRender();
        },

        close: function () {
            config.visible = false;
            winEl.style.display = 'none';
            this.saveConfig();
            this.updateButtonStates(false);
        },

        toggleMinimize: function () {
            this.setMinimized(!config.minimized);
        },

        setMinimized: function (min) {
            config.minimized = min;
            const body = document.getElementById('vamod-chart-body');
            const toolbar = document.getElementById('vamod-chart-toolbar');
            const btnMin = document.getElementById('vamod-chart-btn-min');
            const handleSE = document.getElementById('vamod-chart-resize-se');
            const handleE = document.getElementById('vamod-chart-resize-e');
            const handleS = document.getElementById('vamod-chart-resize-s');

            if (min) {
                body.style.display = 'none';
                toolbar.style.display = 'none';
                if (handleSE) handleSE.style.display = 'none';
                if (handleE) handleE.style.display = 'none';
                if (handleS) handleS.style.display = 'none';
                winEl.style.height = 'auto';
                btnMin.textContent = '□';
                btnMin.title = 'Restaurar';
            } else {
                body.style.display = 'block';
                toolbar.style.display = 'flex';
                if (handleSE) handleSE.style.display = 'flex';
                if (handleE) handleE.style.display = 'block';
                if (handleS) handleS.style.display = 'block';
                winEl.style.height = '420px';
                btnMin.textContent = '_';
                btnMin.title = 'Minimizar';
                this.resizeCanvas();
                this.requestRender();
            }
            this.saveConfig();
        },

        updateButtonStates: function (active) {
            const topBtn = document.getElementById('vamod_chart_toggle_btn');
            const bottomBtn = document.getElementById('vamod_chart_bottom_btn');

            if (topBtn) {
                if (active) {
                    topBtn.style.borderColor = '#00b977';
                    topBtn.style.background = 'rgba(0, 185, 119, 0.25)';
                    topBtn.style.boxShadow = '0 0 10px rgba(0, 185, 119, 0.5)';
                } else {
                    topBtn.style.borderColor = 'rgba(99,179,237,0.35)';
                    topBtn.style.background = '#2e3e52';
                    topBtn.style.boxShadow = 'none';
                }
            }

            if (bottomBtn) {
                if (active) {
                    bottomBtn.style.background = '#0a2318';
                    bottomBtn.style.borderColor = '#00b977';
                    bottomBtn.style.boxShadow = '0 0 14px rgba(0, 185, 119, 0.6)';
                } else {
                    bottomBtn.style.background = '#0b1926';
                    bottomBtn.style.borderColor = 'rgba(56, 189, 248, 0.4)';
                    bottomBtn.style.boxShadow = '0 0 8px rgba(56, 189, 248, 0.2)';
                }
            }
        },

        resizeCanvas: function () {
            if (!canvasEl) return;
            const dpr = window.devicePixelRatio || 1;
            const rect = canvasEl.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) return;

            canvasEl.width = Math.floor(rect.width * dpr);
            canvasEl.height = Math.floor(rect.height * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        },

        updateData: function (data, candlesdata, all_cd_info) {
            cachedData = data;
            cachedCandlesData = candlesdata;
            cachedAllCdInfo = all_cd_info;

            if (config.visible && !config.minimized) {
                this.requestRender();
            }
        },

        requestRender: function () {
            if (animFrameRequested) return;
            animFrameRequested = true;
            window.requestAnimationFrame(() => {
                animFrameRequested = false;
                this.draw();
            });
        },

        draw: function () {
            if (!config.visible || config.minimized || !ctx || !canvasEl) return;

            const rect = canvasEl.getBoundingClientRect();
            const w = rect.width;
            const h = rect.height;
            if (w < 50 || h < 50) return;

            // Cores autênticas da plataforma Binomo
            const BINOMO_BG = '#0e1420';
            const BINOMO_PANEL_BG = '#131b2c';
            const BINOMO_GREEN = '#00b977'; // Bull
            const BINOMO_RED = '#ff334b';   // Bear
            const BINOMO_GRID = 'rgba(255, 255, 255, 0.04)';

            ctx.clearRect(0, 0, w, h);
            ctx.fillStyle = BINOMO_BG;
            ctx.fillRect(0, 0, w, h);

            if (!cachedData || !cachedData.length) {
                ctx.fillStyle = '#64748b';
                ctx.font = '12px monospace';
                ctx.textAlign = 'center';
                ctx.fillText('Aguardando feed de velas da Binomo...', w / 2, h / 2);
                return;
            }

            // Informações do Par e Tempo Gráfico
            let pairName = 'BINOMO';
            let barsize = 60;
            if (window.vamodSign && window.vamodSign.data) {
                pairName = window.vamodSign.data.pair || 'BINOMO';
                barsize = parseInt(window.vamodSign.data.barsize) || 60;
            }

            // Atualiza Header
            const elPair = document.getElementById('vamod-chart-pair-name');
            const elBadge = document.getElementById('vamod-chart-badge');
            const elRate = document.getElementById('vamod-chart-header-rate');
            const elCountdown = document.getElementById('vamod-chart-countdown');

            if (elPair) elPair.textContent = pairName;
            if (elBadge) elBadge.textContent = barsize >= 60 ? 'M' + (barsize / 60) : barsize + 's';

            // Seleciona as últimas N velas (índices 0 até numCandles - 1)
            const numCandles = Math.min(config.visibleCandles || 35, cachedData.length);
            let validCandles = [];
            for (let i = 0; i < numCandles; i++) {
                const c = cachedData[i];
                if (c && c.open != null && c.close != null && c.high != null && c.low != null) {
                    validCandles.push({
                        origIndex: i,
                        open: Number(c.open),
                        high: Number(c.high),
                        low: Number(c.low),
                        close: Number(c.close),
                        time: c.time,
                        tickCount: (c.tick && c.tick.length) || 0
                    });
                }
            }

            if (validCandles.length === 0) return;

            // TAXA ATUAL (Último Tick da Vela 0)
            const liveRate = validCandles[0].close;
            const formattedLiveRate = formatBinomoRate(liveRate);

            if (elRate) {
                elRate.textContent = formattedLiveRate;
                const isBullTick = validCandles[0].close >= validCandles[0].open;
                elRate.style.color = isBullTick ? BINOMO_GREEN : BINOMO_RED;
            }

            // Timer de contagem regressiva da vela atual
            if (elCountdown && validCandles[0].time) {
                const candleStartTime = validCandles[0].time;
                const nowSec = Math.floor(Date.now() / 1000);
                const elapsed = Math.max(0, nowSec - candleStartTime);
                const remaining = Math.max(0, barsize - (elapsed % barsize));
                const mins = String(Math.floor(remaining / 60)).padStart(2, '0');
                const secs = String(remaining % 60).padStart(2, '0');
                elCountdown.textContent = `⏱ ${mins}:${secs}`;
            }

            // Escala de preços (Min e Max das velas visíveis com 9% de folga)
            let minP = Infinity;
            let maxP = -Infinity;
            for (let i = 0; i < validCandles.length; i++) {
                if (validCandles[i].low < minP) minP = validCandles[i].low;
                if (validCandles[i].high > maxP) maxP = validCandles[i].high;
            }

            if (minP === maxP) {
                minP -= 0.0001;
                maxP += 0.0001;
            }

            const range = maxP - minP;
            const pad = range * 0.09;
            const plotMin = minP - pad;
            const plotMax = maxP + pad;
            const plotRange = plotMax - plotMin;

            // Largura do eixo de preço: expandido para 98px para comportar com folga 10 casas decimais
            const pInt = parseInt(config.precision) || 10;
            const priceAxisWidth = pInt >= 9 ? 98 : (pInt >= 7 ? 86 : 74);

            // Sub-painel inferior: CD Histograma (45px se ativado) + Delta individual (16px se sem CD Hist)
            const cdHistHeight = config.overlays.cdHist ? 48 : 0;
            const deltaLabelHeight = (!config.overlays.cdHist && config.overlays.delta) ? 18 : (config.overlays.cdHist ? 0 : 12);
            const bottomAxisHeight = cdHistHeight + deltaLabelHeight;

            const chartW = w - priceAxisWidth;
            const chartH = h - bottomAxisHeight;

            const priceToY = (price) => {
                return chartH - ((price - plotMin) / plotRange) * chartH;
            };

            // Grade horizontal autêntica da Binomo
            ctx.strokeStyle = BINOMO_GRID;
            ctx.lineWidth = 1;
            ctx.fillStyle = '#64748b';
            ctx.font = '10px monospace';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';

            const numGridLines = 6;
            for (let g = 0; g <= numGridLines; g++) {
                const priceLevel = plotMin + (plotRange / numGridLines) * g;
                const gy = priceToY(priceLevel);

                ctx.beginPath();
                ctx.moveTo(0, gy);
                ctx.lineTo(chartW, gy);
                ctx.stroke();

                // Níveis de preço no eixo lateral formatados com precisão
                ctx.fillText(formatBinomoRate(priceLevel), chartW + 5, gy);
            }

            // Fundo e linha divisória do Eixo Lateral Direito
            ctx.fillStyle = BINOMO_PANEL_BG;
            ctx.fillRect(chartW, 0, priceAxisWidth, h);

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
            ctx.beginPath();
            ctx.moveTo(chartW, 0);
            ctx.lineTo(chartW, h);
            ctx.stroke();

            // Largura e espaçamento dos candles (estilo Binomo)
            const total = validCandles.length;
            const slotWidth = chartW / total;
            const candleBodyWidth = Math.max(3, Math.min(24, slotWidth * 0.72));

            // Desenhar candles da esquerda para a direita (cronológico: mais antigo -> vela 0 atual)
            for (let idx = 0; idx < total; idx++) {
                const c = validCandles[idx];
                const col = (total - 1) - idx;
                const cx = col * slotWidth + slotWidth / 2;

                const isBull = c.close >= c.open;
                const bodyTopPrice = Math.max(c.open, c.close);
                const bodyBottomPrice = Math.min(c.open, c.close);

                const yHigh = priceToY(c.high);
                const yLow = priceToY(c.low);
                const yBodyTop = priceToY(bodyTopPrice);
                const yBodyBottom = priceToY(bodyBottomPrice);
                const bodyH = Math.max(1.5, yBodyBottom - yBodyTop);

                const candleColor = isBull ? BINOMO_GREEN : BINOMO_RED;

                // 1. Pavio (Wick)
                ctx.strokeStyle = candleColor;
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.moveTo(cx, yHigh);
                ctx.lineTo(cx, yLow);
                ctx.stroke();

                // 2. Corpo do Candle
                ctx.fillStyle = candleColor;
                ctx.fillRect(cx - candleBodyWidth / 2, yBodyTop, candleBodyWidth, bodyH);

                // Destaque de Janela de Entrada (:55s - :56s) na vela atual (idx === 0)
                if (idx === 0 && config.overlays.entryWindow) {
                    const nowSec = Math.floor(Date.now() / 1000);
                    const elapsed = c.time ? (nowSec - c.time) : -1;
                    const inEntryWindow = (elapsed >= 55 && elapsed <= 56 && elapsed < barsize);

                    if (inEntryWindow) {
                        ctx.save();
                        ctx.strokeStyle = '#facc15';
                        ctx.lineWidth = 1.5;
                        ctx.shadowColor = '#facc15';
                        ctx.shadowBlur = 8;
                        ctx.strokeRect(cx - candleBodyWidth / 2 - 2, yBodyTop - 2, candleBodyWidth + 4, bodyH + 4);
                        ctx.restore();

                        // Badge "ENTRY" pulsante acima do candle
                        ctx.fillStyle = '#facc15';
                        ctx.font = 'bold 8px monospace';
                        ctx.textAlign = 'center';
                        ctx.fillText('ENTRY ⚡', cx, Math.min(yHigh, yBodyTop) - 6);
                    }
                }

                // ==============================================================
                // CAMADAS ANALÍTICAS DO VAMOD (OVERLAYS)
                // ==============================================================

                // --- OVERLAY 1: POC (POINT OF CONTROL) ---
                if (config.overlays.poc && cachedCandlesData && cachedCandlesData[c.origIndex]) {
                    const cLevels = cachedCandlesData[c.origIndex];
                    let maxVol = 0;
                    let pocPrice = null;

                    for (let l = 0; l < cLevels.length; l++) {
                        const levelVol = Number(cLevels[l][1]) || 0;
                        if (levelVol > maxVol) {
                            maxVol = levelVol;
                            pocPrice = Number(cLevels[l][0]);
                        }
                    }

                    if (pocPrice !== null && pocPrice >= plotMin && pocPrice <= plotMax) {
                        const yPoc = priceToY(pocPrice);
                        ctx.strokeStyle = '#f59e0b';
                        ctx.lineWidth = 1.5;
                        ctx.beginPath();
                        ctx.moveTo(cx - slotWidth * 0.45, yPoc);
                        ctx.lineTo(cx + slotWidth * 0.45, yPoc);
                        ctx.stroke();
                        ctx.fillStyle = '#f59e0b';
                        ctx.fillRect(cx - 2, yPoc - 2, 4, 4);
                    }
                }

                // --- OVERLAY 2: IMBALANCES & STACKED IMBALANCES ---
                if (config.overlays.imbalance && cachedCandlesData && cachedCandlesData[c.origIndex]) {
                    const cLevels = cachedCandlesData[c.origIndex];
                    for (let l = 0; l < cLevels.length; l++) {
                        const bVol = Number(cLevels[l][2]) || 0;
                        const sVol = Number(cLevels[l][3]) || 0;
                        const pLevel = Number(cLevels[l][0]);
                        if (pLevel < plotMin || pLevel > plotMax) continue;

                        if (bVol >= sVol * 3 && bVol >= 10) {
                            const yImb = priceToY(pLevel);
                            ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
                            ctx.fillRect(cx + candleBodyWidth / 2 + 1, yImb - 1.5, 3.5, 3);
                        } else if (sVol >= bVol * 3 && sVol >= 10) {
                            const yImb = priceToY(pLevel);
                            ctx.fillStyle = 'rgba(255, 51, 75, 0.85)';
                            ctx.fillRect(cx - candleBodyWidth / 2 - 4.5, yImb - 1.5, 3.5, 3);
                        }
                    }
                }

                // --- OVERLAY 3: ABSORÇÃO VS AGRESSÃO ---
                if (config.overlays.absorption && cachedCandlesData && cachedCandlesData[c.origIndex]) {
                    const cLevels = cachedCandlesData[c.origIndex];
                    if (cLevels.length >= 3) {
                        const topLevelVol = Number(cLevels[0][1]) || 0;
                        const botLevelVol = Number(cLevels[cLevels.length - 1][1]) || 0;

                        if (topLevelVol >= 25 && (c.high - bodyTopPrice) > (bodyH * 0.7)) {
                            ctx.fillStyle = '#ec4899';
                            ctx.beginPath();
                            ctx.arc(cx, yHigh - 4, 3.5, 0, Math.PI * 2);
                            ctx.fill();
                        }
                        if (botLevelVol >= 25 && (bodyBottomPrice - c.low) > (bodyH * 0.7)) {
                            ctx.fillStyle = '#38bdf8';
                            ctx.beginPath();
                            ctx.arc(cx, yLow + 4, 3.5, 0, Math.PI * 2);
                            ctx.fill();
                        }
                    }
                }

                // --- OVERLAY 4: DELTA DA VELA (RODAPÉ) ---
                if (config.overlays.delta) {
                    let candleDelta = 0;
                    if (cachedAllCdInfo && cachedAllCdInfo[c.origIndex] && cachedAllCdInfo[c.origIndex].delta != null) {
                        candleDelta = cachedAllCdInfo[c.origIndex].delta;
                    } else if (cachedCandlesData && cachedCandlesData[c.origIndex]) {
                        const cLevels = cachedCandlesData[c.origIndex];
                        for (let l = 0; l < cLevels.length; l++) {
                            const b = Number(cLevels[l][2]) || 0;
                            const s = Number(cLevels[l][3]) || 0;
                            candleDelta += (b - s);
                        }
                    }

                    ctx.fillStyle = candleDelta >= 0 ? BINOMO_GREEN : BINOMO_RED;
                    ctx.font = '9px monospace';
                    ctx.textAlign = 'center';
                    const deltaStr = candleDelta > 0 ? `+${candleDelta}` : `${candleDelta}`;
                    const deltaY = config.overlays.cdHist ? (chartH + 11) : (h - 4);
                    ctx.fillText(deltaStr, cx, deltaY);
                }

                // --- OVERLAY 5: SINAIS VAMOD & SNIPER SCORE (Item 4) ---
                if (idx === 0 && window._lastSniperDecision) {
                    const dec = window._lastSniperDecision;
                    const act = dec.direction || dec.action;

                    if (config.overlays.signals && act && act !== 'NEUTRAL') {
                        const isCall = (act === 'CALL');
                        const arrowColor = isCall ? BINOMO_GREEN : BINOMO_RED;
                        const isTiming = dec.isMicroTiming;

                        ctx.save();
                        if (isTiming) {
                            ctx.shadowColor = arrowColor;
                            ctx.shadowBlur = 10;
                        }

                        if (isCall) {
                            // Seta CALL ▲ apontando para cima na base da vela
                            ctx.fillStyle = arrowColor;
                            ctx.beginPath();
                            ctx.moveTo(cx, yLow + 6);
                            ctx.lineTo(cx - 7, yLow + 17);
                            ctx.lineTo(cx + 7, yLow + 17);
                            ctx.closePath();
                            ctx.fill();

                            // Efeito especial Iceberg / VWAP Stretch
                            if (dec.isIcebergAbsorbed) {
                                ctx.font = 'bold 8px monospace';
                                ctx.fillStyle = '#38bdf8';
                                ctx.textAlign = 'center';
                                ctx.fillText('🧊ICE', cx, yLow + 27);
                            }
                        } else {
                            // Seta PUT ▼ apontando para baixo no topo da vela
                            ctx.fillStyle = arrowColor;
                            ctx.beginPath();
                            ctx.moveTo(cx, yHigh - 6);
                            ctx.lineTo(cx - 7, yHigh - 17);
                            ctx.lineTo(cx + 7, yHigh - 17);
                            ctx.closePath();
                            ctx.fill();

                            // Efeito especial Iceberg / VWAP Stretch
                            if (dec.isIcebergAbsorbed) {
                                ctx.font = 'bold 8px monospace';
                                ctx.fillStyle = '#f472b6';
                                ctx.textAlign = 'center';
                                ctx.fillText('🧊ICE', cx, yHigh - 21);
                            }
                        }
                        ctx.restore();
                    }

                    // --- OVERLAY: SCORE SNIPER (0-99%) ---
                    if (config.overlays.sniperScore && dec.score && dec.score >= 50 && act && act !== 'NEUTRAL') {
                        const scoreColor = dec.score >= 70 ? (act === 'CALL' ? BINOMO_GREEN : BINOMO_RED) : '#facc15';
                        const scoreY = act === 'CALL' ? (yLow + (dec.isIcebergAbsorbed ? 37 : 27)) : (yHigh - (dec.isIcebergAbsorbed ? 31 : 21));
                        
                        ctx.fillStyle = 'rgba(15, 23, 42, 0.90)';
                        const txtScore = `${dec.score}%`;
                        ctx.font = 'bold 9px monospace';
                        const scoreTxtW = ctx.measureText(txtScore).width;
                        ctx.strokeStyle = scoreColor;
                        ctx.lineWidth = 0.8;
                        ctx.strokeRect(cx - scoreTxtW / 2 - 3, scoreY - 7, scoreTxtW + 6, 11);
                        ctx.fillRect(cx - scoreTxtW / 2 - 3, scoreY - 7, scoreTxtW + 6, 11);

                        ctx.fillStyle = scoreColor;
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(txtScore, cx, scoreY - 1);
                    }
                }

                // --- OVERLAY: MINI-BARRA TUG-OF-WAR (BUY% vs SELL%) ---
                if (config.overlays.tug) {
                    let totalBuy = 0;
                    let totalSell = 0;

                    if (cachedAllCdInfo && cachedAllCdInfo[c.origIndex]) {
                        totalBuy = cachedAllCdInfo[c.origIndex].buy || 0;
                        totalSell = cachedAllCdInfo[c.origIndex].sell || 0;
                    } else if (cachedCandlesData && cachedCandlesData[c.origIndex]) {
                        const cLevels = cachedCandlesData[c.origIndex];
                        for (let l = 0; l < cLevels.length; l++) {
                            totalBuy += Number(cLevels[l][2]) || 0;
                            totalSell += Number(cLevels[l][3]) || 0;
                        }
                    }

                    const sumVol = totalBuy + totalSell;
                    if (sumVol > 0) {
                        const buyPct = totalBuy / sumVol;
                        const tugBarW = 2.5;
                        const tugBarX = cx + candleBodyWidth / 2 + 2;
                        const tugH = Math.max(8, bodyH);
                        const buyH = tugH * buyPct;
                        const sellH = tugH - buyH;

                        // Barra Compradora (verde no topo)
                        ctx.fillStyle = 'rgba(0, 185, 119, 0.9)';
                        ctx.fillRect(tugBarX, yBodyTop, tugBarW, buyH);

                        // Barra Vendedora (vermelha abaixo)
                        ctx.fillStyle = 'rgba(255, 51, 75, 0.9)';
                        ctx.fillRect(tugBarX, yBodyTop + buyH, tugBarW, sellH);

                        // Destaque se houver domínio institucional absoluto (>= 80%)
                        if (buyPct >= 0.80) {
                            ctx.fillStyle = '#00b977';
                            ctx.fillRect(tugBarX + tugBarW + 1, yBodyTop, 2, 2);
                        } else if (buyPct <= 0.20) {
                            ctx.fillStyle = '#ff334b';
                            ctx.fillRect(tugBarX + tugBarW + 1, yBodyTop + tugH - 2, 2, 2);
                        }
                    }
                }

                // --- OVERLAY: DELTA DECAY / EXHAUSTION (⏳) ---
                if (config.overlays.decay && idx <= total - 3 && cachedAllCdInfo) {
                    const cCurr = cachedAllCdInfo[c.origIndex];
                    const cPrev1 = cachedAllCdInfo[c.origIndex + 1];
                    const cPrev2 = cachedAllCdInfo[c.origIndex + 2];

                    if (cCurr && cPrev1 && cPrev2) {
                        // Exaustão de Alta (3 altas consecutivas com delta enfraquecendo)
                        const isBullDecay = cCurr.isBullish && cPrev1.isBullish && cPrev2.isBullish &&
                                            cCurr.delta > 0 && cPrev1.delta > 0 && cPrev2.delta > 0 &&
                                            cCurr.delta < cPrev1.delta && cPrev1.delta < cPrev2.delta;

                        // Exaustão de Baixa (3 baixas consecutivas com delta negativo decaindo em intensidade)
                        const isBearDecay = cCurr.isBearish && cPrev1.isBearish && cPrev2.isBearish &&
                                            cCurr.delta < 0 && cPrev1.delta < 0 && cPrev2.delta < 0 &&
                                            cCurr.delta > cPrev1.delta && cPrev1.delta > cPrev2.delta;

                        if (isBullDecay || isBearDecay) {
                            ctx.font = '11px sans-serif';
                            ctx.textAlign = 'center';
                            ctx.textBaseline = 'middle';
                            const iconY = isBullDecay ? (yHigh - 8) : (yLow + 8);
                            ctx.fillText('⏳', cx, iconY);
                        }
                    }
                }
            }

            // ==============================================================
            // OVERLAY: LINHA CONTÍNUA DE MICRO-VWAP DINÂMICA (ROLLING 6 VELAS #e040fb)
            // ==============================================================
            if (config.overlays.vwap) {
                let vwapPoints = [];
                const ROLLING_WINDOW = 6; // Janela móvel de micro-ciclo institucional

                // Percorremos cronologicamente (da vela mais antiga idx = total - 1 até a mais recente idx = 0)
                for (let idx = total - 1; idx >= 0; idx--) {
                    const c = validCandles[idx];
                    const col = (total - 1) - idx;
                    const cx = col * slotWidth + slotWidth / 2;

                    let winVol = 0, winPV = 0;
                    const startIdx = Math.min(total - 1, idx + ROLLING_WINDOW - 1);

                    for (let w = startIdx; w >= idx; w--) {
                        const cw = validCandles[w];
                        if (cachedAllCdInfo && cachedAllCdInfo[cw.origIndex] && cachedAllCdInfo[cw.origIndex].levels) {
                            const lvs = cachedAllCdInfo[cw.origIndex].levels;
                            for (let l = 0; l < lvs.length; l++) {
                                const lv = lvs[l];
                                if (lv.vol > 0) {
                                    winVol += lv.vol;
                                    winPV += lv.price * lv.vol;
                                }
                            }
                        } else if (cachedCandlesData && cachedCandlesData[cw.origIndex]) {
                            const cLevels = cachedCandlesData[cw.origIndex];
                            for (let l = 0; l < cLevels.length; l++) {
                                const p = Number(cLevels[l][0]);
                                const v = Number(cLevels[l][1]) || 0;
                                if (v > 0) {
                                    winVol += v;
                                    winPV += p * v;
                                }
                            }
                        } else {
                            const typPrice = (cw.high + cw.low + cw.close) / 3;
                            const v = cw.tickCount || 1;
                            winVol += v;
                            winPV += typPrice * v;
                        }
                    }

                    if (winVol > 0) {
                        const vwapPrice = winPV / winVol;
                        const vy = priceToY(vwapPrice);
                        vwapPoints.push({ x: cx, y: vy, price: vwapPrice });
                    }
                }

                if (vwapPoints.length > 1) {
                    ctx.save();
                    ctx.strokeStyle = '#e040fb';
                    ctx.lineWidth = 2;
                    ctx.shadowColor = 'rgba(224, 64, 251, 0.4)';
                    ctx.shadowBlur = 6;
                    ctx.beginPath();
                    for (let p = 0; p < vwapPoints.length; p++) {
                        if (p === 0) ctx.moveTo(vwapPoints[p].x, vwapPoints[p].y);
                        else ctx.lineTo(vwapPoints[p].x, vwapPoints[p].y);
                    }
                    ctx.stroke();
                    ctx.restore();

                    // Etiqueta VWAP no último ponto da linha
                    const lastPt = vwapPoints[vwapPoints.length - 1];
                    ctx.fillStyle = '#e040fb';
                    ctx.font = 'bold 9px monospace';
                    ctx.textAlign = 'right';
                    ctx.fillText('VWAP', lastPt.x - 4, lastPt.y - 6);
                }
            }

            // ==============================================================
            // OVERLAY: NAKED POCS ATIVOS (S/R Magnético com Imbalance >= 65%)
            // ==============================================================
            if (config.overlays.nakedPoc) {
                let nakedPocList = [];

                // Detecta Naked POCs varrendo de trás pra frente cronologicamente
                for (let idx = total - 1; idx >= 0; idx--) {
                    const c = validCandles[idx];
                    const col = (total - 1) - idx;
                    const cx = col * slotWidth + slotWidth / 2;

                    // 1. Testa se candles posteriores tocaram/mitigaram os POCs abertos
                    for (let p = 0; p < nakedPocList.length; p++) {
                        const item = nakedPocList[p];
                        if (item.active) {
                            if (c.low <= item.price && c.high >= item.price) {
                                item.active = false;
                                item.endX = cx;
                            }
                        }
                    }

                    // 2. Extrai POC e Imbalance deste candle
                    let pocP = null;
                    let cDelta = 0;
                    let cTotVol = 0;

                    if (cachedAllCdInfo && cachedAllCdInfo[c.origIndex]) {
                        const info = cachedAllCdInfo[c.origIndex];
                        pocP = info.pocPrice;
                        cDelta = info.delta || 0;
                        cTotVol = info.totalVol || 0;
                    } else if (cachedCandlesData && cachedCandlesData[c.origIndex]) {
                        const cLevels = cachedCandlesData[c.origIndex];
                        let maxV = 0;
                        for (let l = 0; l < cLevels.length; l++) {
                            const p = Number(cLevels[l][0]);
                            const v = Number(cLevels[l][1]) || 0;
                            const b = Number(cLevels[l][2]) || 0;
                            const s = Number(cLevels[l][3]) || 0;
                            cTotVol += v;
                            cDelta += (b - s);
                            if (v > maxV) {
                                maxV = v;
                                pocP = p;
                            }
                        }
                    }

                    if (pocP !== null && cTotVol > 12) {
                        const imbRatio = Math.abs(cDelta) / cTotVol;
                        if (imbRatio >= 0.55) { // Imbalance qualificado
                            nakedPocList.push({
                                price: pocP,
                                startX: cx,
                                endX: chartW,
                                isBuy: cDelta > 0,
                                active: true,
                                origIndex: c.origIndex
                            });
                        }
                    }
                }

                // Renderiza as linhas dos Naked POCs ativos ou recentemente testados
                ctx.save();
                ctx.lineWidth = 1.3;
                ctx.setLineDash([3, 3]);

                for (let i = 0; i < nakedPocList.length; i++) {
                    const np = nakedPocList[i];
                    if (np.price < plotMin || np.price > plotMax) continue;

                    const npy = priceToY(np.price);
                    const color = np.active 
                        ? (np.isBuy ? '#00b977' : '#ff334b') 
                        : 'rgba(148, 163, 184, 0.4)';

                    ctx.strokeStyle = color;
                    ctx.beginPath();
                    ctx.moveTo(np.startX, npy);
                    ctx.lineTo(np.endX, npy);
                    ctx.stroke();

                    // Etiqueta de Naked POC ativo
                    if (np.active) {
                        ctx.fillStyle = color;
                        ctx.font = 'bold 8px monospace';
                        ctx.textAlign = 'left';
                        ctx.fillText('NPOC ' + (np.isBuy ? '▲' : '▼'), np.startX + 2, npy - 3);
                    }
                }
                ctx.restore();
            }

            // ==============================================================
            // OVERLAY: SUB-PAINEL HISTOGRAMA DE CUMULATIVE DELTA (CD)
            // ==============================================================
            if (config.overlays.cdHist) {
                const histTopY = chartH;
                const histH = cdHistHeight;

                // Fundo escuro sutil do subpainel de CD
                ctx.fillStyle = '#0a0e17';
                ctx.fillRect(0, histTopY, chartW, histH);

                // Linha divisória superior do painel de CD
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(0, histTopY);
                ctx.lineTo(chartW, histTopY);
                ctx.stroke();

                // Calcula running Cumulative Delta cronologicamente (da mais antiga à mais recente)
                let runningCdList = new Array(total);
                let currentRunningCd = 0;
                let maxAbsCd = 1;

                for (let idx = total - 1; idx >= 0; idx--) {
                    const c = validCandles[idx];
                    let d = 0;
                    if (cachedAllCdInfo && cachedAllCdInfo[c.origIndex] && cachedAllCdInfo[c.origIndex].delta != null) {
                        d = cachedAllCdInfo[c.origIndex].delta;
                    } else if (cachedCandlesData && cachedCandlesData[c.origIndex]) {
                        const cLevels = cachedCandlesData[c.origIndex];
                        for (let l = 0; l < cLevels.length; l++) {
                            const b = Number(cLevels[l][2]) || 0;
                            const s = Number(cLevels[l][3]) || 0;
                            d += (b - s);
                        }
                    }
                    currentRunningCd += d;
                    runningCdList[idx] = currentRunningCd;
                    if (Math.abs(currentRunningCd) > maxAbsCd) {
                        maxAbsCd = Math.abs(currentRunningCd);
                    }
                }

                // Linha de zero no centro do subpainel
                const zeroY = histTopY + histH / 2;
                ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(0, zeroY);
                ctx.lineTo(chartW, zeroY);
                ctx.stroke();

                // Desenha as barras do histograma de CD alinhadas com cada candle
                const barW = Math.max(2, candleBodyWidth * 0.7);
                const maxBarH = (histH / 2) - 4;

                for (let idx = 0; idx < total; idx++) {
                    const col = (total - 1) - idx;
                    const cx = col * slotWidth + slotWidth / 2;
                    const cdVal = runningCdList[idx] || 0;

                    const barH = (Math.abs(cdVal) / maxAbsCd) * maxBarH;
                    const barY = cdVal >= 0 ? (zeroY - barH) : zeroY;
                    const isPositive = cdVal >= 0;

                    ctx.fillStyle = isPositive ? 'rgba(0, 185, 119, 0.85)' : 'rgba(255, 51, 75, 0.85)';
                    ctx.fillRect(cx - barW / 2, barY, barW, Math.max(1.5, barH));
                }

                // Título e valor atual de Cumulative Delta no subpainel
                const liveCdVal = runningCdList[0] || 0;
                ctx.font = 'bold 9px monospace';
                ctx.textAlign = 'left';
                ctx.fillStyle = '#64748b';
                ctx.fillText('CD HIST', 5, histTopY + 11);

                ctx.textAlign = 'right';
                ctx.fillStyle = liveCdVal >= 0 ? BINOMO_GREEN : BINOMO_RED;
                const signStr = liveCdVal > 0 ? '+' : '';
                ctx.fillText(`CD: ${signStr}${liveCdVal}`, chartW - 5, histTopY + 11);
            }

            // ==============================================================
            // LINHA E BADGE DE TAXA EXATA DA PLATAFORMA BINOMO
            // ==============================================================
            if (liveRate >= plotMin && liveRate <= plotMax) {
                const liveY = priceToY(liveRate);
                const isBullLive = validCandles[0].close >= validCandles[0].open;
                const liveColor = isBullLive ? BINOMO_GREEN : BINOMO_RED;
                const liveX = (total - 1) * slotWidth + slotWidth / 2;

                // 1. Linha horizontal pontilhada cruzando toda a tela até a escala de preços
                ctx.strokeStyle = liveColor;
                ctx.lineWidth = 1.2;
                ctx.setLineDash([4, 4]);
                ctx.beginPath();
                ctx.moveTo(0, liveY);
                ctx.lineTo(chartW, liveY);
                ctx.stroke();
                ctx.setLineDash([]); // Restaura traço contínuo

                // 2. Pulso animado característico da Binomo sobre a vela corrente
                const pulseRadius = 3 + Math.sin(pulsePhase) * 3;
                ctx.fillStyle = `rgba(${isBullLive ? '0, 185, 119' : '255, 51, 75'}, 0.35)`;
                ctx.beginPath();
                ctx.arc(liveX, liveY, Math.max(3, pulseRadius), 0, Math.PI * 2);
                ctx.fill();

                // Ponto central sólido no tick exato
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(liveX, liveY, 2.5, 0, Math.PI * 2);
                ctx.fill();

                // 3. Badge / Tag com a MESMA TAXA da plataforma Binomo na régua lateral
                const badgeH = 18;
                const badgeW = priceAxisWidth - 6;
                const badgeX = chartW + 3;
                const badgeY = liveY - badgeH / 2;

                // Flechinha indicadora apontando para a esquerda (Binomo pointer)
                ctx.fillStyle = liveColor;
                ctx.beginPath();
                ctx.moveTo(chartW, liveY);
                ctx.lineTo(badgeX, liveY - 5);
                ctx.lineTo(badgeX, liveY + 5);
                ctx.closePath();
                ctx.fill();

                // Retângulo com cantos arredondados do badge de preço
                ctx.fillStyle = liveColor;
                if (ctx.roundRect) {
                    ctx.beginPath();
                    ctx.roundRect(badgeX, badgeY, badgeW, badgeH, 4);
                    ctx.fill();
                } else {
                    ctx.fillRect(badgeX, badgeY, badgeW, badgeH);
                }

                // Texto da taxa exata com todas as casas decimais
                ctx.fillStyle = '#ffffff';
                ctx.font = 'bold 10px monospace';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(formattedLiveRate, badgeX + badgeW / 2, liveY);
            }
        }
    };

    // Auto-inicialização quando o DOM estiver pronto
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () {
            VamodFloatingChart.init();
        });
    } else {
        VamodFloatingChart.init();
    }

    window.VamodFloatingChart = VamodFloatingChart;

})(window);
