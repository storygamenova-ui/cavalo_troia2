/**
 * ========================================================================
 * VA MOD Garimpeiro FK Trader - Volume Analysis Indicator
 * ========================================================================
 * Versão Vanilla JS (sem jQuery) - javas_MOD_vanilla.js
 * 
 * Funcionalidade: Análise de volume de mercado (vertical e horizontal)
 * para plataformas de opções binárias (Binomo, Binary, OlympTrade).
 * 
 * Esta versão NÃO depende de jQuery ou jQuery UI.
 * ========================================================================
 */

// ========================================================================
// 1. CONFIGURAÇÕES GLOBAIS
// ========================================================================

let timer_glob_sec = 0;
let prohod = 0;
let timer_glob_sec_temp = 0;
let kotirovka = 0;
let onetiksec_on = 0;
let gorizontal_on = 0;
const VAMOD_PROXY_WS = 'ws://localhost:8889/ws';
// Segredo de sessão — obtido via POST /api/login (nunca hardcoded aqui).
// Preenchido pela tela de PIN antes de qualquer conexão WebSocket.
let VAMOD_WS_SECRET = '';

function vamodViewW(c) {
    if (!c) return 0;
    return c.clientWidth || (c.width / (window.devicePixelRatio || 1));
}
function vamodViewH(c) {
    if (!c) return 0;
    return c.clientHeight || (c.height / (window.devicePixelRatio || 1));
}
window.vamodViewW = vamodViewW;
window.vamodViewH = vamodViewH;

// Debug system
const VAMOD_DEBUG = localStorage.getItem('vamod_debug') === '1';
function debugLog(...args) {
    if (VAMOD_DEBUG) {
        console.log('[VAMOD]', ...args);
    }
}

const WS_STATE = {
    CONNECTING: 'CONNECTING',
    OPEN: 'OPEN',
    CLOSING: 'CLOSING',
    CLOSED: 'CLOSED',
    RECONNECTING: 'RECONNECTING'
};

let wsState = WS_STATE.CLOSED;
let reconnectAttempts = 0;
let reconnectTimer = null;

let gorizontmini;
let vremya_size;
let max_size;
let gis_size;
let ur_gist;
let ur_str_size;
let str_min_size;
let font_size;
let menuopen;
let color;
let timer;
let max_obj;
let max_obj_color;
let Strelki_On;
let strelki_procent;
let blok_shema;
let odinak;
let okrugl_on;
let poc;
let obrez;
let pair2;
let okr_get_elem;
let local_get_elem;
let okrugl;
let gorizontal;
let testgorizont;
let details;

// Footprint
let vol_spike_ratio = 1.5; // multiplica avgVol — destaque laranja acima desse threshold

// Institucional
let imbalance_on;
let imbalance_ratio = 3;
let imbalance_stack_min = 3;  // minimo de imbalances consecutivos para ser "stacked"
let va_on;
let va_ratio = 70;
let extreme_on;
let extreme_ratio = 2;
let extreme_levels = 3; // quantos níveis a partir do extremo considerar para absorção
let vwap_on;
let of_layer_on = 0; // Order Flow Intelligence Layer: Tail/LVN/POC Migration

// Odinak avançado
let odinak_min_delta_on = 0;
let odinak_min_delta = 0;
let odinak_active_on = 0;
let odinak_active_candles = 5;
let odinak_sort_delta = 0;
let odinak_show_count = 0;
let odinak_show_last = 0;
let odinak_show_bar = 0;
let odinak_gradient_color = 0;
let odinak_highlight_line = 0;
let odinak_alert_confluence = 0;

// Gravação de dados para backteste
let vamod_rec      = 0;    // 0=off 1=on (controlado pelo botão REC)
let assetPrecision = 8;    // precisão de exibição — atualizada pelo metadado "precision" da Binomo

// Controle de precisão de casas decimais (persistido no localStorage)
let pricePrecisionMode = localStorage.getItem('vamod_precision_mode') || '10';
let customPrecisionVal = parseInt(localStorage.getItem('vamod_custom_precision') || '9');

/**
 * Retorna o número efetivo de casas decimais a exibir
 */
function getEffectivePrecision() {
    if (pricePrecisionMode === 'auto') return assetPrecision;
    if (pricePrecisionMode === 'custom') return Math.max(1, Math.min(14, customPrecisionVal));
    const p = parseInt(pricePrecisionMode);
    return Number.isInteger(p) ? p : assetPrecision;
}

/**
 * Formata um preço numérico para exibição de acordo com o modo de precisão ativo.
 */
function fmtPrice(value) {
    if (value === null || value === undefined || value === '') return '';
    const num = Number(value);
    if (isNaN(num)) return String(value);
    return num.toFixed(getEffectivePrecision());
}
window.fmtPrice = fmtPrice;

// Granularidade das barras horizontais (footprint e profile lateral)
let barGranularityMode = localStorage.getItem('vamod_granularity_mode') || 'exact';
let customGranularityVal = parseInt(localStorage.getItem('vamod_custom_granularity') || '100');

// Altura das barras verticais e footprint (% do canvas, 10–95)
let candleHeightPct = parseFloat(localStorage.getItem('vamod_candle_height_pct') || '40');
// [P8] Opcional (DEFAULT OFF): barras verticais com high/low reais da grade.
// Liga em: localStorage.setItem('vamod_bars_price_scale','1')  + recarregar
const BARS_PRICE_SCALE = localStorage.getItem('vamod_bars_price_scale') === '1';

// Estilo visual do Footprint ('dual_tile' = Bid x Ask Pro, 'classic' = Cluster de Volume clássico)
let footprintStyle = localStorage.getItem('vamod_footprint_style') || 'dual_tile';
// Exibição de Clusters Laterais (Mini Volume Profile acoplado à direita de cada coluna do footprint)
let footprintSideProfile = localStorage.getItem('vamod_footprint_side_profile') !== null ? (localStorage.getItem('vamod_footprint_side_profile') === '1') : true;
let footprintSideProfilePct = parseInt(localStorage.getItem('vamod_footprint_side_profile_pct') || '40');
if (footprintSideProfilePct < 40) footprintSideProfilePct = 40; // Default mais largo solicitado pelo usuário
// Modo dos Clusters Laterais ('vol_delta' = Volume com Delta Color, 'delta_pure' = Delta Líquido, 'vol_va' = Volume + Value Area 70%)
let footprintClusterMode = localStorage.getItem('vamod_footprint_cluster_mode') || 'vol_delta';

// ========================================================================
// [OPTS] Objeto único de preferências do usuário (P1–P4)
// ------------------------------------------------------------------------
// Persistido como UM JSON em localStorage['vamod_opts'], de forma que as
// chaves de P2/P3/P4 possam ser adicionadas depois sem migração.
// Os defaults REPRODUZEM o comportamento legado, exceto P1 (correção de
// layout autorizada). P0 é sempre ligado e não tem chave aqui.
// ========================================================================
const vamodOpts = Object.assign({
    profileWidthPct:   15,     // P1 — largura máx. das barras do profile (% da viewport, 8–30)
    profileAutoMargin: true    // P1 — margem esquerda derivada do profile (false = 120px legado)
}, (function () {
    try { return JSON.parse(localStorage.getItem('vamod_opts') || '{}') || {}; }
    catch (e) { return {}; }
})());

function saveVamodOpts() {
    try { localStorage.setItem('vamod_opts', JSON.stringify(vamodOpts)); } catch (e) {}
}

/**
 * Geometria do profile esquerdo — FONTE ÚNICA de barUnit, labelMax e gutter.
 * barUnit  : px por 1% do volume (o que antes era o literal 15/10000 de W)
 * labelMax : borda direita dos triângulos + respiro (antes 0.22/0.25·W fixos)
 * gutter   : margem esquerda das colunas (antes 120px fixos)
 */
function vamodProfileGutter(viewW) {
    const pct = Math.max(8, Math.min(30, parseFloat(vamodOpts.profileWidthPct) || 15));
    const barUnit  = ((viewW / 100) * pct) / 100;
    const labelMax = Math.max(barUnit * 100, barUnit * 150) + 8;
    const autoGutter = Math.max(120, labelMax + 44);
    return { barUnit, labelMax, gutter: vamodOpts.profileAutoMargin ? autoGutter : 120 };
}
window.vamodOpts = vamodOpts;
window.saveVamodOpts = saveVamodOpts;
window.vamodProfileGutter = vamodProfileGutter;

/**
 * Retorna o número alvo de níveis para as barras horizontais:
 * 0        -> MODO EXATO: Cada tick real gera seu nível próprio (sem agregação em buckets)
 * 20, 40, 60, custom -> Agrega em N buckets proporcionais à amplitude
 */
function getTargetLevels() {
    if (barGranularityMode === 'exact') return 0;
    if (barGranularityMode === 'custom') return Math.max(5, Math.min(500, customGranularityVal));
    const n = parseInt(barGranularityMode);
    return Number.isInteger(n) ? n : 0;
}
// ========================================================================
// [GRID-1] Grade de preco GLOBAL - footprint, velas e overlay do DOM
// ========================================================================
// Antes: cada coluna do footprint usava (canvas.height * candleHeightPct%)/qnticks,
// ou seja, sua PROPRIA escala de preco. O mesmo preco caia em alturas diferentes em
// colunas vizinhas e a regua do DOM (candlesdata[0]) so batia com a coluna 0.
// Agora o mapa preco->Y e unico por frame e vive em window._vamod_price_grid.
function computePriceGrid(data, periodValue, detailsOn) {
    let gHigh = -Infinity, gLow = Infinity;
    const distinct = new Set();
    for (let i = 0; i < periodValue; i++) {
        const c = data[i];
        if (!c || !c.tick || c.tick.length === 0) break;
        for (let t = 0; t < c.tick.length; t++) {
            const p = Number(c.tick[t].close);
            if (!isFinite(p) || p <= 0) continue;
            if (p > gHigh) gHigh = p;
            if (p < gLow)  gLow  = p;
            distinct.add(fmtPrice(p));
        }
    }
    if (!isFinite(gHigh) || !isFinite(gLow)) return null;   // sem ticks

    const fixedH = vamodViewH(canvas) * (candleHeightPct / 100);
    const targetLevels = getTargetLevels();
    // Footprint ligado usa auto-cluster de 22 niveis (teto 36) para maior granularidade
    const target = (detailsOn && (targetLevels === 0 || targetLevels > 36)) ? 22 : targetLevels;
    const maxRowsByPixels = Math.max(10, Math.floor(fixedH / 2)); // >= 2px por linha
    const useExact = (target === 0) && distinct.size <= maxRowsByPixels;

    let step, decimals, rows;
    if (useExact) {
        rows = Math.max(2, distinct.size);
        step = rows > 1 ? (gHigh - gLow) / (rows - 1) : Math.max(gHigh * 1e-9, 1e-12);
        decimals = getEffectivePrecision();
    } else {
        rows = Math.max(5, Math.min(maxRowsByPixels, target || 22));
        const span = (gHigh - gLow) > 0 ? (gHigh - gLow) : gHigh * 0.0001;
        const raw = span / rows;
        const mag = Math.pow(10, Math.floor(Math.log10(raw)));
        step = Math.ceil(raw / mag) * mag;               // passo "redondo"
        const exp = parseInt(step.toExponential().split('e')[1] || '0', 10);
        decimals = Math.max(0, 1 - exp);
    }

    const minGrid = useExact ? gLow : Math.floor(gLow / step) * step;
    const maxGrid = useExact ? gHigh : Math.ceil(gHigh / step) * step;
    const rowsTotal = Math.max(1, Math.round((maxGrid - minGrid) / step) + 1);
    const rowH = fixedH / rowsTotal;

    const grid = {
        mode: useExact ? 'exact' : 'grid',
        min: minGrid, max: maxGrid, step, decimals, rows: rowsTotal, rowH, fixedH,
        bucket(price) {                                  // preco -> chave de nivel
            if (useExact) return Number(price);
            const k = Math.round(Number(price) / step) * step;
            return parseFloat(k.toFixed(decimals));
        },
        yOf(price) {                                     // preco -> Y do CENTRO da linha
            const idx = (Number(price) - minGrid) / step; // 0 = linha mais baixa
            return vamodViewH(canvas) - rowH * (idx + 0.5);
        }
    };
    window._vamod_price_grid = grid;
    debugLog('[GRID-1]', { mode: grid.mode, rows: grid.rows, step, rowH: +rowH.toFixed(2) });
    return grid;
}

let vamod_rec_last_ts = ''; // evita gravar o mesmo tick duas vezes
let vamod_rec_count = 0;    // contador de registros gravados na sessão

/**
 * Grava um snapshot JSON do candle atual no servidor.
 * Chamado uma vez por tick quando vamod_rec === 1.
 */
function vamodSaveSnapshot(snapshot) {
    fetch('/api/save-tick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Vamod-Secret': VAMOD_WS_SECRET || window.VAMOD_WS_SECRET || '' },
        body: JSON.stringify(snapshot)
    }).then(r => {
        if (r.ok) {
            vamod_rec_count++;
            const btn = document.getElementById('vamod_rec_btn');
            if (btn) btn.title = '⏺ REC ativo — ' + vamod_rec_count + ' registros gravados';
        }
    }).catch(() => {}); // falha silenciosa — não interrompe o render
}

// ========================================================================
// 2. REFERÊNCIAS DO DOM (Vanilla JS)
// ========================================================================

const canvas = document.getElementById('valx');
const ctx = canvas.getContext('2d');

const $preload = document.querySelector('.preload');
const $pair = document.getElementById('pair');
const $size = document.getElementById('size');
const $divscrol = document.querySelector('.divscrol');
const $period = document.getElementById('period');

// Funções auxiliares para substituir jQuery
function isVisible(el) {
    return el && el.offsetParent !== null;
}

function showElement(el, animation) {
    if (!el) return;
    el.style.display = 'block';
    if (animation === 'fade') {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.3s';
        requestAnimationFrame(() => { el.style.opacity = '1'; });
    }
}

function hideElement(el, animation) {
    if (!el) return;
    if (animation === 'fade') {
        el.style.opacity = '0';
        el.style.transition = 'opacity 0.3s';
        setTimeout(() => { el.style.display = 'none'; }, 300);
    } else if (animation === 'blind') {
        el.style.transition = 'height 0.3s';
        el.style.overflow = 'hidden';
        el.style.height = el.scrollHeight + 'px';
        requestAnimationFrame(() => {
            el.style.height = '0px';
            setTimeout(() => { el.style.display = 'none'; el.style.height = ''; }, 300);
        });
    } else {
        el.style.display = 'none';
    }
}

function blindToggle(el) {
    if (!el) return;
    if (el.style.display === 'none' || !el.style.display) {
        el.style.display = 'block';
        el.style.height = '0px';
        el.style.overflow = 'hidden';
        el.style.transition = 'height 0.3s';
        requestAnimationFrame(() => {
            el.style.height = el.scrollHeight + 'px';
            setTimeout(() => { el.style.height = ''; el.style.overflow = ''; }, 300);
        });
    } else {
        el.style.transition = 'height 0.3s';
        el.style.overflow = 'hidden';
        el.style.height = el.scrollHeight + 'px';
        requestAnimationFrame(() => {
            el.style.height = '0px';
            setTimeout(() => { el.style.display = 'none'; el.style.height = ''; el.style.overflow = ''; }, 300);
        });
    }
}

function bindOnce(element, eventName, handler, key) {
    const bindingKey = key || eventName;
    if (!element.dataset['vamod' + bindingKey]) {
        element.addEventListener(eventName, handler);
        element.dataset['vamod' + bindingKey] = 'true';
    }
}

// ========================================================================
// 3. FUNÇÕES UTILITÁRIAS
// ========================================================================

// ArrowDraw moved to js/modules/central_indicators.js

function initModalTabs() {
    bindOnce(document.querySelector('.modal-tabs'), 'click', function (e) {
        const tab = e.target.closest('.modal-tab');
        if (!tab) return;
        document.querySelectorAll('.modal-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.modal-tab-panel').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        const panel = document.getElementById(tab.dataset.tab);
        if (panel) panel.classList.add('active');
    }, 'modalTabs');
}

function openMenuModal() {
    document.getElementById('Menu').classList.add('is-open');
    document.getElementById('modal-overlay').style.display = 'block';
    localStorage.setItem('open_menu', 'true');
    initModalTabs();
    updateArrowSettings();
}

function closeMenuModal() {
    document.getElementById('Menu').classList.remove('is-open');
    document.getElementById('modal-overlay').style.display = 'none';
    localStorage.setItem('open_menu', 'false');
    updateArrowSettings();
}
window.closeMenuModal = closeMenuModal;

function OpenMenu() {
    const btn = document.getElementById('open_menu_btn');
    if (btn) {
        bindOnce(btn, 'click', function () {
            const isOpen = document.getElementById('Menu').classList.contains('is-open');
            if (isOpen) closeMenuModal();
            else openMenuModal();
        }, 'openMenu');
    }

    // Fechar com tecla ESC
    bindOnce(document.documentElement, 'keydown', function (e) {
        if (e.key === 'Escape') closeMenuModal();
    }, 'escClose');

    // Restaurar estado salvo
    if (localStorage.getItem('open_menu') === 'true') {
        openMenuModal();
        return 1;
    } else {
        return 0;
    }
}

function updateArrowSettings() {
    bindOnce(document.getElementById('strelki_check'), 'click', function () {
        if (this.checked) {
            if (localStorage.getItem('open_menu') === 'true') {
                localStorage.setItem('strelki_check', 'true');
                return 1;
            }
        } else {
            document.getElementById('Strelki_On').style.display = 'none';
            localStorage.setItem('strelki_check', 'false');
            return 0;
        }
    }, 'arrowSettings');

    if (localStorage.getItem('open_menu') === 'true') {
        if (localStorage.getItem('strelki_check') === 'true') {
            document.getElementById('strelki_check').setAttribute('checked', 'checked');
            return 1;
        } else {
            return 0;
        }
    } else {
        if (localStorage.getItem('strelki_check') === 'true') {
            document.getElementById('strelki_check').setAttribute('checked', 'checked');
            return 1;
        } else {
            return 0;
        }
    }
}

function handleCheckbox(elementId, onChange) {
    const el = document.getElementById(elementId);
    if (!el) return 0;
    bindOnce(el, 'change', function () {
        const val = this.checked ? 1 : 0;
        localStorage.setItem(elementId, this.checked ? 'true' : 'false');
        if (typeof onChange === 'function') onChange(val);
        if (window.main && typeof window.main.indi === 'function') {
            requestAnimationFrame(window.main.indi);
        }
    }, elementId);

    if (localStorage.getItem(elementId) === 'true') {
        el.setAttribute('checked', 'checked');
        el.checked = true;
        return 1;
    } else {
        el.removeAttribute('checked');
        el.checked = false;
        return 0;
    }
}

function setupFontSizes(elementId) {
    bindOnce(document.getElementById(elementId), 'click', function () {
        const fontSelect = document.getElementById('font');
        let selectedOption = fontSelect.options[fontSelect.selectedIndex].value;
        let targetId;

        switch (selectedOption) {
            case '0': targetId = 'vremya_size'; break;
            case '1': targetId = 'max_size'; break;
            case '2': targetId = 'gis_size'; break;
            case '3': targetId = 'ur_gist'; break;
            case '4': targetId = 'ur_str_size'; break;
            case '5': targetId = 'str_min_size'; break;
        }

        if (localStorage.getItem(targetId) >= 1) {
            let savedSize = localStorage.getItem(targetId);
            document.getElementById('font_size').setAttribute('value', savedSize);
        } else {
            document.getElementById('font_size').setAttribute('value', 14);
        }

        font_size = document.getElementById('font_size').value;
        localStorage.setItem(targetId, font_size);
        document.getElementById(elementId).setAttribute('value', font_size);
    }, elementId + 'Font');

    vremya_size = localStorage.getItem('vremya_size') >= 1 ? localStorage.getItem('vremya_size') : 14;
    max_size = localStorage.getItem('max_size') >= 1 ? localStorage.getItem('max_size') : 14;
    gis_size = localStorage.getItem('gis_size') >= 1 ? localStorage.getItem('gis_size') : 14;
    ur_gist = localStorage.getItem('ur_gist') >= 1 ? localStorage.getItem('ur_gist') : 14;
    ur_str_size = localStorage.getItem('ur_str_size') >= 1 ? localStorage.getItem('ur_str_size') : 14;
    str_min_size = localStorage.getItem('str_min_size') >= 1 ? localStorage.getItem('str_min_size') : 14;
}

function setupPatternImage(elementId) {
    bindOnce(document.getElementById(elementId), 'click', function () {
        if (this.checked) {
            localStorage.setItem(elementId, 'true');
            document.body.style.backgroundImage = "url('img/blok_shema_classic.png')";
            return 1;
        } else {
            localStorage.setItem(elementId, 'false');
            document.body.style.backgroundImage = 'none';
            return 0;
        }
    }, elementId + 'Pattern');

    if (localStorage.getItem(elementId) === 'true') {
        document.getElementById(elementId).setAttribute('checked', 'checked');
        document.body.style.backgroundImage = "url('img/blok_shema_classic.png')";
        return 1;
    } else {
        document.body.style.backgroundImage = 'none';
        return 0;
    }
}

function applyBackground(bgValue) {
    const colors = {
        '0': '#21252c', '1': '#000000', '2': '#00008b', '3': '#808080',
        '4': '#686c5e', '5': '#964b00', '6': '#ffd700', '7': '#6DB3F2', '8': 'transparent'
    };
    document.body.style.backgroundColor = colors[bgValue] || '#21252c';
}

// ========================================================================
// 4. MENU DE CONFIGURAÇÕES
// ========================================================================

function Menu() {
    menuopen = OpenMenu();
    color = handleCheckbox('color', v => { color = v; });
    timer = handleCheckbox('timer', v => { timer = v; });
    max_obj = handleCheckbox('max_obj', v => { max_obj = v; });
    max_obj_color = handleCheckbox('max_obj_color', v => { max_obj_color = v; });
    Strelki_On = updateArrowSettings();
    strelki_procent = handleCheckbox('strelki_procent', v => { strelki_procent = v; });
    font_size = setupFontSizes('font_size');
    blok_shema = setupPatternImage('blok_shema');
    odinak = handleCheckbox('odinak', v => { odinak = v; });
    okrugl_on = handleCheckbox('okrugl_on', v => { okrugl_on = v; });
    onetiksec_on = handleCheckbox('onetiksec_on', v => { onetiksec_on = v; });
    gorizontal_on = handleCheckbox('gorizontal_on', v => { gorizontal_on = v; });
    poc = handleCheckbox('poc', v => { poc = v; });
    details = handleCheckbox('fotoprint', v => { details = v; });
    imbalance_on = handleCheckbox('imbalance_on', v => { imbalance_on = v; });
    va_on = handleCheckbox('va_on', v => { va_on = v; });
    extreme_on = handleCheckbox('extreme_on', v => { extreme_on = v; });
    vwap_on = handleCheckbox('vwap_on', v => { vwap_on = v; });
    of_layer_on = handleCheckbox('of_layer_on', v => { of_layer_on = v; });

    // Footprint — vol spike ratio
    bindOnce(document.getElementById('vol_spike_ratio'), 'change', function () {
        vol_spike_ratio = parseFloat(this.value) || 1.5;
        this.setAttribute('value', vol_spike_ratio);
        localStorage.setItem('vol_spike_ratio', vol_spike_ratio);
        requestAnimationFrame(main.indi);
    }, 'vol_spike_ratio');
    if (localStorage.getItem('vol_spike_ratio') !== null) {
        vol_spike_ratio = parseFloat(localStorage.getItem('vol_spike_ratio')) || 1.5;
        document.getElementById('vol_spike_ratio').value = vol_spike_ratio;
        document.getElementById('vol_spike_ratio').setAttribute('value', vol_spike_ratio);
    }

    // Odinak avançado — checkboxes
    odinak_min_delta_on     = handleCheckbox('odinak_min_delta_on', v => { odinak_min_delta_on = v; });
    odinak_active_on        = handleCheckbox('odinak_active_on', v => { odinak_active_on = v; });
    odinak_sort_delta       = handleCheckbox('odinak_sort_delta', v => { odinak_sort_delta = v; });
    odinak_show_count       = handleCheckbox('odinak_show_count', v => { odinak_show_count = v; });
    odinak_show_last        = handleCheckbox('odinak_show_last', v => { odinak_show_last = v; });
    odinak_show_bar         = handleCheckbox('odinak_show_bar', v => { odinak_show_bar = v; });
    odinak_gradient_color   = handleCheckbox('odinak_gradient_color', v => { odinak_gradient_color = v; });
    odinak_highlight_line   = handleCheckbox('odinak_highlight_line', v => { odinak_highlight_line = v; });
    odinak_alert_confluence = handleCheckbox('odinak_alert_confluence', v => { odinak_alert_confluence = v; });

    // Odinak avançado — numéricos
    bindOnce(document.getElementById('odinak_min_delta'), 'change', function () {
        odinak_min_delta = parseInt(this.value) || 0;
        localStorage.setItem('odinak_min_delta', odinak_min_delta);
        requestAnimationFrame(main.indi);
    }, 'odinak_min_delta');
    if (localStorage.getItem('odinak_min_delta') !== null) {
        odinak_min_delta = parseInt(localStorage.getItem('odinak_min_delta')) || 0;
        document.getElementById('odinak_min_delta').value = odinak_min_delta;
    }

    bindOnce(document.getElementById('odinak_active_candles'), 'change', function () {
        odinak_active_candles = parseInt(this.value) || 5;
        localStorage.setItem('odinak_active_candles', odinak_active_candles);
        requestAnimationFrame(main.indi);
    }, 'odinak_active_candles');
    if (localStorage.getItem('odinak_active_candles') !== null) {
        odinak_active_candles = parseInt(localStorage.getItem('odinak_active_candles')) || 5;
        document.getElementById('odinak_active_candles').value = odinak_active_candles;
    }

    bindOnce(document.getElementById('background'), 'change', function () {
        var bgSelect = document.getElementById('background');
        var bgValue = bgSelect.options[bgSelect.selectedIndex].value;
        applyBackground(bgValue);
        localStorage.setItem('background', bgValue);
    }, 'background');

    if (localStorage.getItem('background') > '0') {
        const bgSelect = document.querySelector('#background');
        const savedBg = localStorage.getItem('background');
        applyBackground(savedBg);
        document.getElementById('background').setAttribute('background', savedBg);
        bgSelect.value = savedBg;
    }

    bindOnce(document.getElementById('imbalance_ratio'), 'change', function () {
        imbalance_ratio = parseFloat(this.value);
        this.setAttribute('value', imbalance_ratio);
        localStorage.setItem('imbalance_ratio', imbalance_ratio);
        requestAnimationFrame(main.indi);
    }, 'imbalance_ratio');

    if (localStorage.getItem('imbalance_ratio')) {
        imbalance_ratio = parseFloat(localStorage.getItem('imbalance_ratio'));
        document.getElementById('imbalance_ratio').value = imbalance_ratio;
        document.getElementById('imbalance_ratio').setAttribute('value', imbalance_ratio);
    } else {
        imbalance_ratio = 3;
    }

    bindOnce(document.getElementById('va_ratio'), 'change', function () {
        va_ratio = parseInt(this.value);
        this.setAttribute('value', va_ratio);
        localStorage.setItem('va_ratio', va_ratio);
        requestAnimationFrame(main.indi);
    }, 'va_ratio');

    if (localStorage.getItem('va_ratio')) {
        va_ratio = parseInt(localStorage.getItem('va_ratio'));
        document.getElementById('va_ratio').value = va_ratio;
        document.getElementById('va_ratio').setAttribute('value', va_ratio);
    } else {
        va_ratio = 70;
    }

    bindOnce(document.getElementById('extreme_ratio'), 'change', function () {
        extreme_ratio = parseFloat(this.value);
        this.setAttribute('value', extreme_ratio);
        localStorage.setItem('extreme_ratio', extreme_ratio);
        requestAnimationFrame(main.indi);
    }, 'extreme_ratio');

    if (localStorage.getItem('extreme_ratio')) {
        extreme_ratio = parseFloat(localStorage.getItem('extreme_ratio'));
        document.getElementById('extreme_ratio').value = extreme_ratio;
        document.getElementById('extreme_ratio').setAttribute('value', extreme_ratio);
    } else {
        extreme_ratio = 2;
    }

    bindOnce(document.getElementById('extreme_levels'), 'change', function () {
        extreme_levels = parseInt(this.value) || 3;
        this.setAttribute('value', extreme_levels);
        localStorage.setItem('extreme_levels', extreme_levels);
        requestAnimationFrame(main.indi);
    }, 'extreme_levels');
    if (localStorage.getItem('extreme_levels')) {
        extreme_levels = parseInt(localStorage.getItem('extreme_levels'));
        document.getElementById('extreme_levels').value = extreme_levels;
        document.getElementById('extreme_levels').setAttribute('value', extreme_levels);
    } else {
        extreme_levels = 3;
    }

    bindOnce(document.getElementById('obrez'), 'change', function () {
        obrez = this.value;
        this.setAttribute('value', obrez);
        localStorage.setItem('obrez', obrez);
    }, 'obrez');

    if (isNaN(obrez)) obrez = 0;

    if (localStorage.getItem('obrez') !== document.getElementById('obrez').value) {
        document.getElementById('obrez').value = localStorage.getItem('obrez');
        obrez = localStorage.getItem('obrez');
        if (!obrez) {
            obrez = 0;
            localStorage.setItem('obrez', obrez);
        }
    } else {
        localStorage.setItem('obrez', obrez);
    }

    // Precisão da Taxa
    const precSelect = document.getElementById('price_precision_mode');
    const customPrecInput = document.getElementById('custom_precision');
    if (precSelect) {
        precSelect.value = pricePrecisionMode;
        if (customPrecInput) {
            customPrecInput.value = customPrecisionVal;
            customPrecInput.style.display = pricePrecisionMode === 'custom' ? 'inline-block' : 'none';
        }
        bindOnce(precSelect, 'change', function () {
            pricePrecisionMode = this.value;
            localStorage.setItem('vamod_precision_mode', pricePrecisionMode);
            if (customPrecInput) {
                customPrecInput.style.display = pricePrecisionMode === 'custom' ? 'inline-block' : 'none';
            }
            requestAnimationFrame(main.indi);
        }, 'price_precision_mode');
    }
    if (customPrecInput) {
        bindOnce(customPrecInput, 'change', function () {
            customPrecisionVal = Math.max(1, Math.min(14, parseInt(this.value) || 9));
            this.value = customPrecisionVal;
            localStorage.setItem('vamod_custom_precision', customPrecisionVal);
            requestAnimationFrame(main.indi);
        }, 'custom_precision');
    }

    // Granularidade das barras horizontais
    const granSelect = document.getElementById('bar_granularity_mode');
    const customGranInput = document.getElementById('custom_granularity');
    if (granSelect) {
        granSelect.value = barGranularityMode;
        if (customGranInput) {
            customGranInput.value = customGranularityVal;
            customGranInput.style.display = barGranularityMode === 'custom' ? 'inline-block' : 'none';
        }
        bindOnce(granSelect, 'change', function () {
            barGranularityMode = this.value;
            localStorage.setItem('vamod_granularity_mode', barGranularityMode);
            if (customGranInput) {
                customGranInput.style.display = barGranularityMode === 'custom' ? 'inline-block' : 'none';
            }
            requestAnimationFrame(main.indi);
        }, 'bar_granularity_mode');
    }
    if (customGranInput) {
        bindOnce(customGranInput, 'change', function () {
            customGranularityVal = Math.max(5, Math.min(500, parseInt(this.value) || 100));
            this.value = customGranularityVal;
            localStorage.setItem('vamod_custom_granularity', customGranularityVal);
            requestAnimationFrame(main.indi);
        }, 'custom_granularity');
    }

    // Altura das barras verticais e footprint — ajustável no terminal
    const candleHeightInput = document.getElementById('candle_height_pct');
    if (candleHeightInput) {
        candleHeightInput.value = candleHeightPct;
        bindOnce(candleHeightInput, 'change', function () {
            candleHeightPct = Math.max(10, Math.min(95, parseFloat(this.value) || 40));
            this.value = candleHeightPct;
            localStorage.setItem('vamod_candle_height_pct', candleHeightPct);
            requestAnimationFrame(main.indi);
        }, 'candle_height_pct');
    }

    // [OPTS] P1 — Largura do profile e margem automática
    const profileWidthInput = document.getElementById('profile_width_pct');
    if (profileWidthInput) {
        profileWidthInput.value = vamodOpts.profileWidthPct;
        bindOnce(profileWidthInput, 'change', function () {
            vamodOpts.profileWidthPct = Math.max(8, Math.min(30, parseFloat(this.value) || 15));
            this.value = vamodOpts.profileWidthPct;
            saveVamodOpts();
            requestAnimationFrame(main.indi);
        }, 'profile_width_pct');
    }
    const profileAutoMarginInput = document.getElementById('profile_auto_margin');
    if (profileAutoMarginInput) {
        profileAutoMarginInput.checked = !!vamodOpts.profileAutoMargin;
        bindOnce(profileAutoMarginInput, 'change', function () {
            vamodOpts.profileAutoMargin = !!this.checked;
            saveVamodOpts();
            requestAnimationFrame(main.indi);
        }, 'profile_auto_margin');
    }

    // Seletor de Estilo do Footprint (Dual-Tile Pro vs Cluster Clássico)
    const footprintStyleSelect = document.getElementById('footprint_style');
    if (footprintStyleSelect) {
        footprintStyleSelect.value = footprintStyle;
        bindOnce(footprintStyleSelect, 'change', function () {
            footprintStyle = this.value;
            localStorage.setItem('vamod_footprint_style', footprintStyle);
            requestAnimationFrame(main.indi);
        }, 'footprint_style');
    }

    // Toggle de Clusters Laterais (Mini Profile Acoplado)
    const footprintSideProfileToggle = document.getElementById('footprint_side_profile');
    if (footprintSideProfileToggle) {
        footprintSideProfileToggle.checked = footprintSideProfile;
        bindOnce(footprintSideProfileToggle, 'change', function () {
            footprintSideProfile = this.checked;
            localStorage.setItem('vamod_footprint_side_profile', footprintSideProfile ? '1' : '0');
            requestAnimationFrame(main.indi);
        }, 'footprint_side_profile');
    }

    // Largura % do Cluster Lateral Acoplado
    const footprintSideProfilePctInput = document.getElementById('footprint_side_profile_pct');
    if (footprintSideProfilePctInput) {
        footprintSideProfilePctInput.value = footprintSideProfilePct;
        const updateProfPct = function () {
            const val = parseInt(this.value, 10);
            if (!isNaN(val) && val >= 15 && val <= 65) {
                footprintSideProfilePct = val;
                localStorage.setItem('vamod_footprint_side_profile_pct', String(val));
                requestAnimationFrame(main.indi);
            }
        };
        bindOnce(footprintSideProfilePctInput, 'change', updateProfPct, 'prof_pct_c');
        bindOnce(footprintSideProfilePctInput, 'input', updateProfPct, 'prof_pct_i');
    }

    // Seletor de Modo dos Clusters Laterais (Volume Delta / Delta Puro / Volume + VA)
    const footprintClusterModeSelect = document.getElementById('footprint_cluster_mode');
    if (footprintClusterModeSelect) {
        footprintClusterModeSelect.value = footprintClusterMode;
        bindOnce(footprintClusterModeSelect, 'change', function () {
            footprintClusterMode = this.value;
            localStorage.setItem('vamod_footprint_cluster_mode', footprintClusterMode);
            requestAnimationFrame(main.indi);
        }, 'footprint_cluster_mode');
    }

    pair2 = $pair.getAttribute('data-val');

    bindOnce(document.getElementById('okrugl'), 'change', function () {
        okrugl = this.value;
        this.setAttribute('value', okrugl);
        localStorage.setItem('okrugl' + pair2, okrugl);
    }, 'okrugl');

    okr_get_elem = document.getElementById('okrugl').value;
    local_get_elem = localStorage.getItem('okrugl' + pair2);
    if (!local_get_elem) {
        if (okr_get_elem) {
            okrugl = okr_get_elem;
            localStorage.setItem('okrugl' + pair2, okr_get_elem);
        }
    } else {
        okrugl = localStorage.getItem('okrugl' + pair2);
        document.getElementById('okrugl').setAttribute('value', okrugl);
    }

    bindOnce(document.getElementById('gorizontal'), 'change', function () {
        gorizontal = this.value;
        this.setAttribute('value', gorizontal);
        localStorage.setItem('gorizontal' + pair2, gorizontal);
    }, 'gorizontal');

    okr_get_elem = document.getElementById('gorizontal').value;
    local_get_elem = localStorage.getItem('gorizontal' + pair2);
    if (!local_get_elem) {
        if (okr_get_elem) {
            gorizontal = okr_get_elem;
            localStorage.setItem('gorizontal' + pair2, okr_get_elem);
        }
    } else {
        gorizontal = localStorage.getItem('gorizontal' + pair2);
        document.getElementById('gorizontal').setAttribute('value', gorizontal);
    }
}

// ========================================================================
// 5. APLICAÇÃO PRINCIPAL (Classe Sign)
// ========================================================================

const Sign = function () {
    let selectedPrice = 0;
    // P3: mainpocmaxall era inicializado mas nunca lido externamente — removido
    let X_price, Y_price, candleColors, openPrices;
    let open = [];   // P3: era window.open[] (conflito com função nativa do browser)

    let main = this,
        websocket,
        isConnected = false,
        lastBarTime = 0,
        serverErrorCount = 0,
        currentHostname = window.location.hostname,
        mousePosition = { x: 0, y: 0 },
        currentPlatform = 'Binomo',
        lastQuote = 0,
        duplicateCount = 0,
        buyErrorCount = 0,
        sub_bin,
        sub_uid,
        binomoSubscribedPair = null,
        isCollecting = false,
        glob_hour,
        glob_min,
        glob_sec;

    let color_text;
    let savedSettings = [];

    // Configurar canvas
    function resizeCanvas() {
        const dpr = window.devicePixelRatio || 1;
        canvas.width = window.innerWidth * dpr;
        canvas.height = window.innerHeight * dpr;
        canvas.style.width = window.innerWidth + 'px';
        canvas.style.height = window.innerHeight + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // Scale context to match DPR
        
        if (typeof main !== 'undefined' && main.indi) {
            requestAnimationFrame(main.indi);
        }
    }
    resizeCanvas();

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', resizeCanvas);

    canvas.addEventListener('mousemove', function (event) {
        mousePosition.x = event.pageX;
        mousePosition.y = event.pageY;

        const _pg = vamodProfileGutter(vamodViewW(canvas));
        const volumeBarWidth = _pg.barUnit;
        const chartHeight = vamodViewH(canvas) - ((vamodViewH(canvas) / 100) * 20);

        if (mousePosition.x < _pg.labelMax && mousePosition.y < chartHeight) {
            requestAnimationFrame(main.indi);
        }
        if (mousePosition.y > chartHeight) {
            requestAnimationFrame(main.indi);
        }
    });

    this.hitTest = function (area) {
        if (area.hp < mousePosition.y && mousePosition.y < (area.hp + area.hh) && mousePosition.x < area.ww) {
            return true;
        }
        return area.hp < mousePosition.y && mousePosition.y < (area.hp + area.hh) &&
               mousePosition.x > area.wp && mousePosition.x < (area.wp + area.ww);
    };

    this.drawVerticalVolume = function (priceData, maxVolume) {
        let index;
        const dataLength = priceData.length;
        const viewW = vamodViewW(canvas);
        const viewH = vamodViewH(canvas);
        let rowHeight = (viewH - ((viewH / 100) * 20)) / dataLength;
        let barWidth, volumeScale = maxVolume / 100;
        const _pg = vamodProfileGutter(viewW);
        let volumeBarWidth = _pg.barUnit;

        if (window.location.hostname.length !== currentHostname.length) return;

        const hitArea = [];
        let cena_gist = 0;
        let maxLength = 0, minLength = 0;

        for (index = 0; index < dataLength; index++) {
            const len = priceData[index][0].length;
            if (len > maxLength) maxLength = len;
            if (!minLength || len < minLength) minLength = len;
        }

        let vertikal, vertik, temp, temp_2;
        let tim, hour, plus, minut, sec;

        // ── Triângulo zona de compra — zona FIXA no canto inferior esquerdo ──────
        {
            let profileH = viewH - ((viewH / 100) * 20);
            let triTopY  = profileH * 0.72;
            let triBotY  = profileH;
            let triW     = volumeBarWidth * 150;
            ctx.beginPath();
            ctx.moveTo(0,     triTopY);
            ctx.lineTo(triW,  triTopY);
            ctx.lineTo(0,     triBotY);
            ctx.closePath();
            ctx.fillStyle = 'rgba(0, 220, 80, 0.10)';
            ctx.fill();
        }

        // ── Triângulo zona de venda — zona FIXA no canto superior esquerdo ───────
        // Espelho invertido do triângulo de compra: base no topo, vértice à direita no fundo da base
        {
            let profileH = viewH - ((viewH / 100) * 20);
            let triTopY  = 0;                  // topo da base = topo do profile
            let triBotY  = profileH * 0.28;   // fundo da base = 28% da altura do profile
            let triW     = volumeBarWidth * 150;

            // Triângulo: (0,triBotY) → (triW,triBotY) → (0,triTopY)
            ctx.beginPath();
            ctx.moveTo(0,     triBotY);  // canto inferior esquerdo da base
            ctx.lineTo(triW,  triBotY);  // vértice à direita
            ctx.lineTo(0,     triTopY);  // canto superior esquerdo da base
            ctx.closePath();
            ctx.fillStyle = 'rgba(220, 50, 50, 0.10)';
            ctx.fill();
        }
        // ─────────────────────────────────────────────────────────────────────────

        // === LABEL ADAPTATIVO ===
        // Quando rowHeight < 8px (muitos níveis), renderizar texto em TODOS causa colisão.
        // Estratégia: exibir só os 10 mais volumosos + POC + close level.
        // Quando rowHeight >= 8px, exibir todos normalmente.
        const _MIN_LABEL_H = 8;
        const _labelSet = new Set();
        if (rowHeight < _MIN_LABEL_H) {
            // top 10 por volume
            Array.from({ length: dataLength }, (_, k) => k)
                .sort((a, b) => priceData[b][1] - priceData[a][1])
                .slice(0, 10)
                .forEach(k => _labelSet.add(k));
            // close level (sempre visível)
            const _closeStr = fmtPrice(Number(main.data.data[0] && main.data.data[0].close ? main.data.data[0].close : 0));
            for (let _k = 0; _k < dataLength; _k++) {
                if (priceData[_k][0] === _closeStr) { _labelSet.add(_k); break; }
            }
        } else {
            for (let _k = 0; _k < dataLength; _k++) _labelSet.add(_k);
        }

        // [PROFILE P1] HVN / LVN — média de volume por nível
        let _pvTotalVol = 0;
        for (let _pi = 0; _pi < dataLength; _pi++) _pvTotalVol += priceData[_pi][1];
        const _pvAvgVol = dataLength > 0 ? _pvTotalVol / dataLength : 1;
        const _pvHvnThresh = _pvAvgVol * 1.8;
        const _pvLvnThresh = _pvAvgVol * 0.3;

        // [PROFILE P2] Value Area real — VA High + VA Low sobre o perfil acumulado
        const _vaTarget = _pvTotalVol * ((va_ratio > 0 ? va_ratio : 70) / 100);
        let _vaAcc = 0;
        let _vaHighIdx = -1, _vaLowIdx = -1;
        let _pocIdx = 0;
        for (let _pi = 0; _pi < dataLength; _pi++) {
            if (priceData[_pi][1] === maxVolume) { _pocIdx = _pi; break; }
        }
        let _vaUp = _pocIdx, _vaDown = _pocIdx;
        _vaAcc = priceData[_pocIdx][1];
        while (_vaAcc < _vaTarget && (_vaUp > 0 || _vaDown < dataLength - 1)) {
            const upVol   = _vaUp   > 0              ? priceData[_vaUp   - 1][1] : -1;
            const downVol = _vaDown < dataLength - 1 ? priceData[_vaDown + 1][1] : -1;
            if (upVol === -1 && downVol === -1) break;
            if (upVol >= downVol) { _vaUp--;   _vaAcc += upVol; }
            else                  { _vaDown++; _vaAcc += downVol; }
        }
        _vaHighIdx = _vaUp;
        _vaLowIdx  = _vaDown;

        for (index = 0; index < dataLength; index++) {
            testgorizont = priceData[index][0].split('.')[1];

            if (gorizontal_on === 1) {
                if (priceData[index][0].length < maxLength) {
                    let padding = '';
                    let diff = maxLength - priceData[index][0].length;
                    if (diff === 1) padding = '0';
                    else if (diff === 2) padding = '00';
                    else if (diff === 3) padding = '000';
                    else if (diff === 4) padding = '0000';
                    else if (diff === 5) padding = '00000';
                    gorizontmini = priceData[index][0].split('.')[1] + padding;
                    if (!(gorizontmini % gorizontal)) {
                        ctx.beginPath();
                        ctx.strokeStyle = 'grey';
                        ctx.moveTo(0, (rowHeight * index + rowHeight / 2));
                        ctx.lineTo((viewW / 2), (rowHeight * index + rowHeight / 2));
                        ctx.stroke();
                        if (Number(priceData[index][0]) > Number(main.data.data[0].close)) ctx.fillStyle = 'rgba(210, 59, 59, 1)';
                        ctx.font = ur_gist + 'px Verdana';
                        ctx.fillText(gorizontmini, ((viewW / 2) + 90) - (priceData[index][0].length * 8), (rowHeight * index) + rowHeight / 2 + 5);
                    }
                } else if (priceData[index][0].length > minLength) {
                    if (!(testgorizont % gorizontal)) {
                        ctx.beginPath();
                        ctx.strokeStyle = 'grey';
                        ctx.moveTo(0, (rowHeight * index + rowHeight / 2));
                        ctx.lineTo((viewW / 2), (rowHeight * index + rowHeight / 2));
                        ctx.stroke();
                        if (Number(priceData[index][0]) > Number(main.data.data[0].close)) ctx.fillStyle = 'rgba(210, 59, 59, 1)';
                        else ctx.fillStyle = '#fff';
                        ctx.font = ur_gist + 'px Verdana';
                        ctx.fillText(testgorizont, ((viewW / 2) + 100) - (priceData[index][0].length * 8), (rowHeight * index) + rowHeight / 2 + 5);
                    }
                }
            }

            if ((priceData[index][1] > 6) && (poc === 1)) {
                if (priceData[index][1] === maxVolume) {
                    ctx.beginPath();
                    ctx.strokeStyle = 'grey';
                    ctx.moveTo(0, (rowHeight * index + rowHeight / 2));
                    ctx.lineTo((viewW / 80) * 50, (rowHeight * index + rowHeight / 2));
                    ctx.stroke();
                    ctx.fillStyle = 'rgba(0, 33, 56, 0.61)';
                    ctx.fillRect((_pg.labelMax + 30) - (priceData[index][0].length * 8), (rowHeight * index + (rowHeight / 2)) - 25, String(priceData[index][0]).length * 10, 20);
                    ctx.fillStyle = 'rgba(210, 59, 59, 1)';
                    if (priceData[index][0] <= main.data.data[0].close) ctx.fillStyle = 'rgba(86, 176, 104, 1)';
                    ctx.fillRect(_pg.labelMax - (priceData[index][0].length * 8), (rowHeight * index + (rowHeight / 2)) - 25, String(priceData[index][1]).length * 10, 20);
                    ctx.fillStyle = '#fff';
                    ctx.font = ur_gist + 'px Verdana';
                    ctx.fillText('POC ' + priceData[index][0], (_pg.labelMax + 30) - (priceData[index][0].length * 8), (rowHeight * index + rowHeight / 2) - 10);
                    ctx.fillText(maxVolume, _pg.labelMax - (priceData[index][0].length * 8), (rowHeight * index + rowHeight / 2) - 10);
                }
            }

            barWidth = priceData[index][1];

            // [OF-6] CVD por nível no Profile Lateral — gradiente proporcional ao Delta
            const buyV  = priceData[index][2] || 0;
            const sellV = priceData[index][3] || 0;
            const delta = buyV - sellV;
            const totalLevelVol = priceData[index][1] || 1;
            const buyRatio = totalLevelVol > 0 ? buyV / totalLevelVol : 0.5;

            if (buyRatio > 0.55) {
                // Dominância compradora: verde com intensidade proporcional
                const intensity = Math.min(1.0, 0.4 + (buyRatio - 0.5) * 1.2);
                ctx.fillStyle = `rgba(58, 253, 96, ${intensity.toFixed(2)})`;
            } else if (buyRatio < 0.45) {
                // Dominância vendedora: vermelho com intensidade proporcional
                const intensity = Math.min(1.0, 0.4 + (0.5 - buyRatio) * 1.2);
                ctx.fillStyle = `rgba(245, 67, 67, ${intensity.toFixed(2)})`;
            } else {
                // Equilíbrio / neutro
                ctx.fillStyle = 'rgba(128, 128, 128, 0.6)';
            }
            if (priceData[index][1] == 1) ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';

            ctx.fillRect(0, rowHeight * index, (barWidth / volumeScale) * volumeBarWidth, rowHeight - (rowHeight / 100));

            // [PROFILE P1] HVN — borda dourada; LVN — overlay azul escuro
            if (barWidth >= _pvHvnThresh) {
                ctx.save();
                ctx.strokeStyle = 'rgba(255, 200, 0, 0.75)';
                ctx.lineWidth = 1.5;
                ctx.strokeRect(0, rowHeight * index, (barWidth / volumeScale) * volumeBarWidth, rowHeight - (rowHeight / 100));
                ctx.restore();
            } else if (barWidth <= _pvLvnThresh) {
                ctx.save();
                ctx.fillStyle = 'rgba(30, 80, 160, 0.35)';
                ctx.fillRect(0, rowHeight * index, _pg.labelMax, rowHeight - (rowHeight / 100));
                ctx.restore();
            }

            // Volume, delta buy/sell e preco absoluto permanentes a direita de cada barra
            const barEndX = (barWidth / volumeScale) * volumeBarWidth;
            const priceAbs = fmtPrice(priceData[index][0]);
            const dStr  = (delta >= 0 ? '+' : '') + delta;
            if (_labelSet.has(index)) {
                ctx.fillStyle = delta > 0
                    ? 'rgba(58,253,96,0.75)'
                    : delta < 0
                        ? 'rgba(245,67,67,0.75)'
                        : 'rgba(255,255,255,0.55)';
                ctx.font = '9px Verdana';
                ctx.fillText(priceData[index][1] + ' ' + dStr + '  ' + priceAbs, barEndX + 4, rowHeight * index + rowHeight * 0.72);
            }

            if (priceData[index][0] === fmtPrice(Number(main.data.data[0].close))) {
                cena_gist = (rowHeight * index);
                ctx.beginPath();
                ctx.strokeStyle = '#49bde8';
                ctx.moveTo(0, rowHeight * index);
                ctx.lineTo((viewW / 100) * 30, rowHeight * index);
                ctx.stroke();
                ctx.fillStyle = '#49bde8';
                ctx.font = gis_size + 'px Verdana';
                vertikal = (viewH / 2 - 100);
                vertik = Math.round(rowHeight * index);
                if (vertik > vertikal) { temp = -15; temp_2 = -45; }
                else { temp = 14; temp_2 = 60; }
                tim = new Date();
                hour = tim.getHours();
                if (timer === 1) {
                    plus = (currentPlatform === 'Binomo') ? 1 : 0;
                    minut = plus + tim.getMinutes();
                    sec = 60 - glob_sec + plus;
                } else {
                    plus = 0;
                    minut = tim.getMinutes();
                    sec = glob_sec - plus;
                }
                if (minut > 59) { minut = 0; hour = hour + plus; }
                if (hour < 10) hour = '0' + hour;
                if (minut < 10) minut = '0' + minut;
                if (sec < 10) sec = ':' + '0' + sec;
                else if (sec < 0) sec = 0;
                // P1: comparação numérica — sec pode ser string após concatenação ':0'+sec
                let secNum = parseInt(sec) || 0;
                if (timer === 1) {
                    if (secNum <= 45 && secNum > 35) ctx.fillStyle = '#ffff00';
                    if (secNum <= 35 && secNum > 30) ctx.fillStyle = '#ff0000';
                } else {
                    if (secNum >= 15 && secNum < 25) ctx.fillStyle = '#ffff00';
                    if (secNum >= 25 && secNum < 30) ctx.fillStyle = '#ff0000';
                }
                ctx.fillText(priceData[index][0], ((viewW / 100) * 20) - (priceData[index][0].length * 8), (rowHeight * index) + temp);
            }

            hitArea.hp = rowHeight * index;
            hitArea.hh = rowHeight - (rowHeight / 100);
            hitArea.ww = volumeBarWidth * 100;

            if (main.hitTest(hitArea) || (selectedPrice === priceData[index][0])) {
                ctx.fillStyle = 'rgba(0, 33, 56, 0.61)';
                ctx.fillRect(_pg.labelMax, (rowHeight * index + (rowHeight / 2)), String(priceData[index][0]).length * 10, 20);
                ctx.fillStyle = 'rgba(210, 59, 59, 1)';
                if (priceData[index][0] <= main.data.data[0].close) ctx.fillStyle = 'rgba(86, 176, 104, 1)';
                ctx.fillRect(_pg.labelMax, (rowHeight * index + (rowHeight / 2)) - 20, String(priceData[index][1]).length * 20, 20);
                ctx.beginPath();
                ctx.strokeStyle = '#fff';
                ctx.moveTo(0, rowHeight * index + (rowHeight / 2));
                ctx.lineTo(_pg.labelMax, rowHeight * index + (rowHeight / 2));
                ctx.stroke();
                ctx.fillStyle = '#fff';
                ctx.font = gis_size + 'px Verdana';
                if (odinak > 0) selectedPrice = priceData[index][0];
                const hoverPriceAbs = parseFloat(priceData[index][0]).toString();
                ctx.fillText(hoverPriceAbs, _pg.labelMax + 2, (rowHeight * index + (rowHeight / 2)) + 14);
                ctx.fillText(priceData[index][1], _pg.labelMax + 2, (rowHeight * index + (rowHeight / 2)) - 5);
            }

            // [DESATIVADO] Linha amarela do meio do perfil
            // let middleIndex = (dataLength - 1) / 2;
            // if (index === Math.round(middleIndex)) {
            //     ctx.beginPath();
            //     ctx.lineWidth = 4;
            //     ctx.strokeStyle = '#ffe000';
            //     ctx.moveTo(0, rowHeight * index + ((Number.isInteger((dataLength - 1) / 2)) ? rowHeight / 2 : rowHeight - rowHeight));
            //     ctx.lineTo(viewW / 100 * 30.2, rowHeight * index + ((Number.isInteger((dataLength - 1) / 2)) ? rowHeight / 2 : rowHeight - rowHeight));
            //     ctx.stroke();
            //     ctx.lineWidth = 1;
            // }
        }

        // [PROFILE P2] Linhas de VA High e VA Low
        if (poc === 1 && _vaHighIdx >= 0 && _vaLowIdx >= 0) {
            const _vaLineW = _pg.labelMax * 0.85;
            const _vaHY = rowHeight * _vaHighIdx + rowHeight / 2;
            ctx.save();
            ctx.strokeStyle = 'rgba(73, 189, 232, 0.90)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 3]);
            ctx.beginPath(); ctx.moveTo(0, _vaHY); ctx.lineTo(_vaLineW, _vaHY); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(73, 189, 232, 0.90)';
            ctx.font = 'bold 9px Verdana';
            ctx.fillText('VAH ' + priceData[_vaHighIdx][0], _vaLineW + 3, _vaHY + 4);
            ctx.restore();
            const _vaLY = rowHeight * _vaLowIdx + rowHeight / 2;
            ctx.save();
            ctx.strokeStyle = 'rgba(220, 80, 220, 0.90)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([6, 3]);
            ctx.beginPath(); ctx.moveTo(0, _vaLY); ctx.lineTo(_vaLineW, _vaLY); ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(220, 80, 220, 0.90)';
            ctx.font = 'bold 9px Verdana';
            ctx.fillText('VAL ' + priceData[_vaLowIdx][0], _vaLineW + 3, _vaLY + 4);
            ctx.restore();
        }
    };

    this.drawCandles = function (candleData) {
        let index;
        candleColors = [];
        X_price = [];
        Y_price = [];
        openPrices = [];

        if (window.location.hostname.length !== currentHostname.length) return;

        let periodValue = $period.value;
        let maxTicks = 0;

        for (index = 0; index < periodValue; index++) {
            if (!candleData[index].tick) break;
            if (candleData[index].tick.length > maxTicks) maxTicks = candleData[index].tick.length;
        }

        const tickScale = maxTicks / 100;
        const viewW = vamodViewW(canvas);
        const viewH = vamodViewH(canvas);
        const candleRight = (window._vamod_dom_panel_x ? window._vamod_dom_panel_x - 12 : viewW - 390);
        const leftMargin = 6;
        const candleWidth = Math.max(28, (candleRight - leftMargin) / periodValue);
        // Altura do candle vertical — controlada pelo terminal (candleHeightPct%)
        const tickHeight = (viewH * (candleHeightPct / 100)) / 100;

        let dataticks = 0, hour, minute, clockStr;
        let plus;

        for (index = 0; index < periodValue; index++) {
            if (!candleData[index].tick) break;
            if (candleData[index].tick) dataticks = candleData[index].tick.length;
            if (dataticks === 0) continue; // sem dados — não desenhar barra cinza vazia
            openPrices[index] = candleData[index].open;

            if (candleData[index].close < candleData[index].open) {
                ctx.fillStyle = '#d75c48';
                candleColors[index] = 'red';
            } else if (candleData[index].close > candleData[index].open) {
                ctx.fillStyle = '#53a15f';
                candleColors[index] = 'green';
            } else {
                ctx.fillStyle = '#808080';
                candleColors[index] = 'grey';
            }

            // Candle vertical com altura FIXA (mesma % do footprint) — não cresce tick a tick
            // No modo Dual-Tile com cluster lateral, o fundo colorido da vela cobre apenas o tijolo Bid x Ask, deixando a área do cluster lateral limpa
            const candleFixedH = viewH * (candleHeightPct / 100);
            const colTotalW = candleWidth - (candleWidth / 100);
            const profRatio = Math.max(0.15, Math.min(0.55, footprintSideProfilePct / 100));
            const fillW = (footprintSideProfile && details === 1 && footprintStyle === 'dual_tile' && colTotalW >= 36)
                ? Math.round(colTotalW * (1 - profRatio)) - 2
                : colTotalW;
            const colX = candleRight - (index + 1) * candleWidth;
            // [P8] com a flag ligada, a barra vertical cobre so o range real (high->low) da grade
            const _gBars = window._vamod_price_grid;
            if (details !== 1) {
                if (BARS_PRICE_SCALE && _gBars && isFinite(candleData[index].high) && isFinite(candleData[index].low)) {
                    const _yTop = _gBars.yOf(candleData[index].high);
                    const _yBot = _gBars.yOf(candleData[index].low);
                    ctx.fillRect(colX, _yTop, fillW, Math.max(1, _yBot - _yTop));
                } else {
                    ctx.fillRect(colX, viewH, fillW, -candleFixedH);
                }
            }

            ctx.fillStyle = '#fff';
            ctx.font = vremya_size + 'px Verdana';

            let candleTime = new Date(candleData[index].time * 1000);
            hour = candleTime.getHours();

            let sec_0;
            if (currentPlatform === 'Binomo') { plus = 1; sec_0 = 59; }
            else { plus = 0; sec_0 = 60; }

            if (timer === 1) {
                minute = (candleTime.getMinutes() + plus);
                if (index < 1) {
                    clockStr = sec_0 - glob_sec + plus;
                    if (clockStr < -1) clockStr = 59;
                    if (clockStr < -2) clockStr = 58;
                    if (clockStr < 10) clockStr = '0' + clockStr;
                } else {
                    clockStr = '';
                    ctx.font = vremya_size + 'px Verdana';
                }
                if (minute < 10) minute = '0' + minute;
                if (minute > 59) { minute = '00'; hour = (parseInt(hour) + 1); }
                if (hour < 10) hour = '0' + hour; // P3: era '0'+plus (exibia hora errada)
                if (clockStr > 59) clockStr = '00';
                // P1: comparação numérica
                let csNum1 = parseInt(clockStr) || 0;
                if (csNum1 <= 45 && csNum1 > 35) ctx.fillStyle = '#ffff00';
                if (csNum1 <= 35 && csNum1 > 30) ctx.fillStyle = '#ff0000';
            } else {
                minute = (candleTime.getMinutes() + plus);
                if (index < 1) {
                    minute = candleTime.getMinutes();
                    hour = candleTime.getHours();
                    clockStr = glob_sec - plus;
                    if (clockStr < 10) clockStr = '0' + clockStr;
                } else {
                    clockStr = '';
                    ctx.font = vremya_size + 'px Verdana';
                }
                if (minute < 10) minute = '0' + minute;
                if (minute > 59) { minute = '00'; hour = (parseInt(hour) + plus); }
                if (hour < 10) hour = '0' + hour;
                if (clockStr > 59) clockStr = '00';
                // P1: comparação numérica
                let csNum2 = parseInt(clockStr) || 0;
                if (csNum2 >= 15 && csNum2 < 25) ctx.fillStyle = '#ffff00';
                if (csNum2 >= 25 && csNum2 < 30) ctx.fillStyle = '#ff0000';
            }

            if (index < 1) {
                clockStr = ':' + clockStr;
            }

            // Timestamp posicionado de forma limpa acima do cluster da vela (evita colisão com o pill)
            const timeY = viewH - (viewH * (candleHeightPct / 100)) - 4;
            ctx.font = 'bold 10px "Segoe UI", Verdana, sans-serif';
            ctx.fillText(hour + ':' + minute + clockStr, colX, timeY);

            X_price[index] = colX;
            Y_price[index] = viewH - (viewH * (candleHeightPct / 100));
            dataticks = 0;
        }
    };

    // =========================================================================
    // === VAMOD NORMALIZATION LAYER — ATR-BIN + VOLUME RELATIVO ===
    // Fundação para Tail/Excess, LVN, POC Migration e demais detectores.
    // NOTA: upTicks/downTicks são tick-rule proxy (uptick/downtick), NÃO
    // agressão real de bid/ask. Acurácia estimada 72-78%; cai em laterais.
    // =========================================================================
    function computeVamodNorm(data, candleVols) {
        // 1. precision — derivado do close atual, congelado por barra
        const closeVal = data[0] && data[0].tick && data[0].tick[0] ? data[0].tick[0].close : 1;
        const closeStr = String(closeVal);
        const dotIdx = closeStr.indexOf('.');
        const precision = dotIdx >= 0 ? closeStr.length - dotIdx - 1 : 0;
        const scale = Math.pow(10, Math.min(precision, 15)); // cap 15 — evita overflow em crypto

        // 2. ATR10 — somente barras fechadas (i=1 a 10), close anterior = data[i+1]
        const trValues = [];
        for (let i = 1; i <= 10 && i + 1 < data.length; i++) {
            if (data[i].high === undefined || data[i].low === undefined) continue;
            const prevClose = data[i + 1] ? data[i + 1].close || (data[i + 1].tick && data[i + 1].tick[0] ? data[i + 1].tick[0].close : data[i].close) : data[i].close;
            const tr = Math.max(
                data[i].high - data[i].low,
                Math.abs(data[i].high - prevClose),
                Math.abs(data[i].low  - prevClose)
            );
            if (tr > 0) trValues.push(tr);
        }
        const atr10 = trValues.length > 0
            ? trValues.reduce((a, b) => a + b, 0) / trValues.length
            : closeVal * 0.001; // fallback: 0.1% do preço

        // 3. tickMinRes via P20 — evita que micro-tick único defina binSize
        const diffs = [];
        for (let i = 1; i < Math.min(21, data.length); i++) {
            const ticks = data[i] && data[i].tick ? data[i].tick : [];
            for (let t = 1; t < ticks.length; t++) {
                const d = Math.abs(ticks[t].close - ticks[t - 1].close);
                if (d > 0) diffs.push(d);
            }
        }
        const sortedDiffs = diffs.slice().sort((a, b) => a - b);
        const p20idx = Math.floor(sortedDiffs.length * 0.20);
        const p20 = sortedDiffs.length > 0 ? sortedDiffs[p20idx] : 0;
        const tickMinRes = Math.max(p20, atr10 * 0.0025); // piso relativo: 0,25% do ATR

        // 4. binSize — congelado (não usa barra viva); arredondado para múltiplo de tickMinRes
        const rawBin = atr10 / 4;
        const binSizeRaw = Math.max(rawBin, tickMinRes);
        // trabalha em inteiros escalados para evitar erro de ponto flutuante
        const binSizeScaled = Math.max(1, Math.round(binSizeRaw * scale));
        const binSize = binSizeScaled / scale; // valor real do bin

        // 5. volMA20 e minVolume — somente barras fechadas, mínimo 5 amostras
        const volsLast20 = candleVols.slice(1, 21);
        const nVols = volsLast20.length;
        if (nVols < 5) {
            return {
                precision, scale, atr10, tickMinRes, binSize, binSizeScaled,
                volMA20: candleVols[0] || 1, minVolume: 1,
                volumeRelativoOK: false, USE_TICK_CARRY: false
            };
        }
        const volMA20 = volsLast20.reduce((a, b) => a + b, 0) / nVols;
        const volStd20 = Math.sqrt(
            volsLast20.map(v => (v - volMA20) ** 2).reduce((a, b) => a + b, 0) / nVols
        );
        const minVolume = Math.max(volMA20 * 0.25, 1); // piso proporcional ≈ P25

        return {
            precision, scale, atr10, tickMinRes,
            binSize, binSizeScaled,
            volMA20, volStd20, minVolume,
            volumeRelativoOK: true,
            USE_TICK_CARRY: false // v1: carry desativado; habilitar após A/B nos snapshots
        };
    }

    this.drawHorizontalVolume = function (data) {
        if (window.location.hostname.length !== currentHostname.length) return;

        let rash_up = 0, price = 0, totalTicks = 0, ticksmax = 0;
        let avgdelta = 0, cumulativedelta = 0, all_cd_info = [];

        let arrowDirection, tickScale, dataticks, raplength;
        let convertedData = [], rapconverted, rateandpoc = [], candlesdata = [], hitArea = [];

        let periodValue = $period.value;

        // Inicializar contadores de ticks zero
        let zeroticksell = Array.from({length: 51}, () => ({ total: 0, b: 0, s: 0 }));

        for (let j = 0; j < periodValue; j++) {
            if (!data[j].tick) break;
            dataticks = data[j].tick.length;
            if (dataticks > ticksmax) ticksmax = dataticks;

            // === AGREGAÇÃO ADAPTATIVA DE NÍVEIS ===
            // Para Z-CRYPTO IDX com precision=10, cada tick é único (200-300 níveis/min).
            // Profile fica ilegível. Solução: agregar ticks em buckets baseados na
            // amplitude real da barra (high - low).
            //
            // Estratégia:
            // 1. Calcular amplitude da barra (spread entre high e low)
            // 2. Definir tamanho de bucket para ~15-25 níveis visíveis
            // 3. Arredondar cada tick para o bucket mais próximo
            // 4. Somar volumes dos ticks no mesmo bucket
            
            // Encontrar high e low da barra atual
            let tickPrices = data[j].tick.map(t => t.close);
            let barHigh = Math.max(...tickPrices);
            let barLow = Math.min(...tickPrices);
            let amplitude = barHigh - barLow;
            
            // Evitar divisão por zero para barras planas
            if (amplitude === 0) amplitude = barHigh * 0.0001; // 0.01% do preço
            
            const targetLevels = getTargetLevels();
            // [GRID-1] grade global do frame (calculada em indi() antes dos desenhos)
            const grid = window._vamod_price_grid;
            // Auto-Cluster Mínimo para Footprint:
            // Quando Footprint está ativo (details === 1), agrupa em ~12 a 16 níveis limpos
            // para evitar que 50-60 micro-ticks de precisão decimal alta se sobreponham em linhas de 2px.
            // [AGG-1] o usuario escolhe os niveis; o limite e' de PIXEL, nao um numero fixo
            let effectiveTargetLevels = targetLevels;
            if (details === 1) {
                const rowMin = 9;    // px minimos por linha para o texto caber
                const maxLevels = Math.max(5, Math.floor((vamodViewH(canvas) * (candleHeightPct / 100)) / rowMin));
                if (effectiveTargetLevels === 0) effectiveTargetLevels = 22;   // 'exato' continua no auto-cluster
                effectiveTargetLevels = Math.max(5, Math.min(maxLevels, effectiveTargetLevels));
            }
            if (grid) effectiveTargetLevels = grid.mode === 'exact' ? 0 : effectiveTargetLevels;

            convertedData = {};
            // Tick Rule (Lee-Ready): classifica ticks em agressão de Compra (Ask) ou Venda (Bid)
            // data[j].tick[0] é o mais recente, dataticks - 1 é o mais antigo.
            // Percorremos cronologicamente do mais antigo para o mais novo.
            let lastTradeDir = 'buy';
            let prevTickPrice = null;

            if (effectiveTargetLevels === 0) {
                // === MODO EXATO: TICK REAL SEM ARREDONDAMENTO ARTIFICIAL ===
                for (let i = dataticks - 1; i >= 0; i--) {
                    let rawPrice = data[j].tick[i].close;
                    let bucketKey = fmtPrice(grid ? grid.bucket(rawPrice) : rawPrice);   // [GRID-1]
                    if (!convertedData[bucketKey]) convertedData[bucketKey] = { total: 0, buy: 0, sell: 0, up: 0, down: 0, neutral: 0 };

                    let isBuyTrade = true;
                    if (prevTickPrice !== null) {
                        if (rawPrice > prevTickPrice) { isBuyTrade = true; lastTradeDir = 'buy'; }
                        else if (rawPrice < prevTickPrice) { isBuyTrade = false; lastTradeDir = 'sell'; }
                        else { isBuyTrade = (lastTradeDir === 'buy'); }
                    } else {
                        isBuyTrade = rawPrice >= (data[j].open !== undefined ? data[j].open : rawPrice);
                        lastTradeDir = isBuyTrade ? 'buy' : 'sell';
                    }

                    // tick-rule proxy (NÃO é agressão real — uptick/downtick por movimento)
                    if (prevTickPrice !== null) {
                        if (rawPrice > prevTickPrice)      convertedData[bucketKey].up++;
                        else if (rawPrice < prevTickPrice) convertedData[bucketKey].down++;
                        else                               convertedData[bucketKey].neutral++;
                    }
                    prevTickPrice = rawPrice;

                    convertedData[bucketKey].total++;
                    if (isBuyTrade) convertedData[bucketKey].buy++;
                    else convertedData[bucketKey].sell++;
                }
            } else {
                // === MODO BUCKETS ADAPTATIVOS (AUTO-CLUSTER) ===
                let bucketSize, decimalPlaces;
                {                                         // [FOOTPRINT-1] buckets POR COLUNA (~14 niveis/barra)
                    bucketSize = amplitude / effectiveTargetLevels;
                    let magnitude = Math.pow(10, Math.floor(Math.log10(bucketSize)));
                    bucketSize = Math.ceil(bucketSize / magnitude) * magnitude;
                    const bsStr = bucketSize.toExponential();
                    const bsExp = parseInt(bsStr.split('e')[1] || '0');
                    decimalPlaces = Math.max(0, -bsExp + 1);
                }

                for (let i = dataticks - 1; i >= 0; i--) {
                    let rawPrice = data[j].tick[i].close;
                    let bucketNum = parseFloat((Math.round(rawPrice / bucketSize) * bucketSize).toFixed(decimalPlaces));
                    let bucketKey = fmtPrice(bucketNum);
                    if (!convertedData[bucketKey]) convertedData[bucketKey] = { total: 0, buy: 0, sell: 0, up: 0, down: 0, neutral: 0 };

                    let isBuyTrade = true;
                    if (prevTickPrice !== null) {
                        if (rawPrice > prevTickPrice) { isBuyTrade = true; lastTradeDir = 'buy'; }
                        else if (rawPrice < prevTickPrice) { isBuyTrade = false; lastTradeDir = 'sell'; }
                        else { isBuyTrade = (lastTradeDir === 'buy'); }
                    } else {
                        isBuyTrade = rawPrice >= (data[j].open !== undefined ? data[j].open : rawPrice);
                        lastTradeDir = isBuyTrade ? 'buy' : 'sell';
                    }

                    // tick-rule proxy (NÃO é agressão real — uptick/downtick por movimento)
                    if (prevTickPrice !== null) {
                        if (rawPrice > prevTickPrice)      convertedData[bucketKey].up++;
                        else if (rawPrice < prevTickPrice) convertedData[bucketKey].down++;
                        else                               convertedData[bucketKey].neutral++;
                    }
                    prevTickPrice = rawPrice;

                    convertedData[bucketKey].total++;
                    if (isBuyTrade) convertedData[bucketKey].buy++;
                    else convertedData[bucketKey].sell++;
                }
            }

            rateandpoc = [];
            for (const p in convertedData) {
                const b = convertedData[p];
                // [0]=preço [1]=total [2]=buy [3]=sell [4]=up [5]=down [6]=neutral
                rateandpoc.push([p, b.total, b.buy, b.sell, b.up || 0, b.down || 0, b.neutral || 0]);
            }

            // Ordenação nativa O(n log n) — substitui selection sort O(n²)
            rapconverted = rateandpoc
                .filter(item => Number(item[0]) > 0)
                .sort((a, b) => Number(b[0]) - Number(a[0]));

            // deltaScore [7] e volRelativo [8] por nível — usa norm se disponível
            {
                const _n = window._vamod_norm;
                const _denom = _n && _n.volumeRelativoOK ? Math.max(_n.volMA20, _n.minVolume) : null;
                for (let _r = 0; _r < rapconverted.length; _r++) {
                    const _total = rapconverted[_r][1];
                    const _up    = rapconverted[_r][4];
                    const _down  = rapconverted[_r][5];
                    const _dt    = _up - _down;
                    const _dpct  = _total > 0 ? (_dt / _total) * 100 : 0;
                    // [7] deltaScore: simétrico, combina magnitude + proporção + log de volume
                    rapconverted[_r][7] = Math.sign(_dt) * Math.abs(_dpct) * Math.log1p(_total);
                    // [8] volRelativo: ticks deste nível vs média histórica de ticks por barra
                    rapconverted[_r][8] = _denom ? _total / _denom : 1;
                }
            }

            candlesdata.push(rapconverted);
            
            // DEBUG: primeira barra — log de diagnóstico do footprint
            if (j === 0) {
                console.log('[Profile Agregação j=0]', {
                    dataticks,
                    niveis_exatos: rapconverted.length,
                    modo: effectiveTargetLevels === 0 ? 'EXATO' : 'BUCKET-' + effectiveTargetLevels,
                    primeiros_3: rapconverted.slice(0, 3).map(r => r[0] + ':' + r[1])
                });
            }
        }

        let qntcandles = candlesdata.length;
        tickScale = ticksmax / 100;
        const viewW = vamodViewW(canvas);
        const viewH = vamodViewH(canvas);
        const candleRight = (window._vamod_dom_panel_x ? window._vamod_dom_panel_x - 12 : viewW - 390);
        const leftMargin = 6;
        const candleWidth = Math.max(28, (candleRight - leftMargin) / periodValue);
        let rowHeight = ((viewH / 100) * 20) / 100;

        let candleLow = 0, candleHigh = 0, max_p_find = 0;
        let candleRowHeight = 0, candleWidthCalc = 0, candleClose = 0;

        let difpoc, difprice, pocnextmax, pricenextmax, pricemax, pricemaxx;
        let pocmax, pocmaxx, lengthmax;
        let ticksofsell, ticksofbuy, negticksell, negticksbuy, zerocountbuy;
        let buymaxall, sellmaxall, ticks, delta, buyticks, sellticks;
        let odList = []; // Odinak list — acessível fora do bloco i===qntcandles-1
        let ladderbuyverify, laddersellverify;
        let pocprevmax2, pricenextmax2, middle, colorstyle;
        let lentghzero, zeroSellCount, buyarrow, sellarrow, indecisionarrow, ia;
        let po_up, procent_rassh, rash_down, arrow_down_x, arrow_down_y;
        let x, y;

        let color_trend = [], arrow_trend = [], color_poc = [], arrow_poc = [];
        let color_rate = [], arrow_rate = [], color_density = [], arrow_density = [];
        let color_maxx = [], arrow_maxx = [], color_candle = [], arrow_candle = [];
        let pocmaxall = [], tick_color = [];

        let color_buy = "", color_sell = 'rgba(210, 59, 59, 1)';
        let color_indecision = 'rgba(255,255,255, 1)', color_default = "";
        let tickszero = [];

        // Pré-calcula o VOL de cada candle e a média para destacar candles acima da média
        let candleVols = [];
        for (let i = 0; i < qntcandles; i++) {
            let vol = 0;
            for (let j = 0; j < candlesdata[i].length; j++) vol += candlesdata[i][j][1];
            candleVols[i] = vol;
        }
        let avgVol = qntcandles > 0 ? candleVols.reduce((a, b) => a + b, 0) / qntcandles : 0;

        // === NORMALIZAÇÃO: computa uma vez, persiste globalmente para os detectores ===
        window._vamod_norm = computeVamodNorm(data, candleVols);

        for (let i = 0; i < qntcandles; i++) {
            // P3: 'teste = []' era variável órfã nunca lida — removida
            let qnticks = candlesdata[i].length;
            if (qnticks === 0) continue; // Skip candles sem níveis de preço
            const colX = candleRight - (i + 1) * candleWidth;
            let candleAbsorptionType = 'NONE';
            
            // Altura do nível proporcional à % configurada (mantém sincronia exata com o topo da vela Y_price)
            // [FOOTPRINT-1] altura da linha vem da CONTAGEM de niveis da coluna
            candleRowHeight = (viewH * (candleHeightPct / 100)) / qnticks;
            
            // Usar o tick mais antigo como close de referência para classificação Buy/Sell.
            // tick[0] é o mais recente (inserido por unshift), o último elemento é o mais antigo.
            // Para a vela atual (i===0) usamos o close real (último tick recebido = tick[0]).
            // Para velas fechadas usamos o close definitivo (tick[0], que já não muda).
            // IMPORTANTE: Não arredondar — preservar TODAS as casas decimais da Binomo
            candleClose = data[i].tick[0].close;

            open[i] = openPrices[i]; // 'open' agora declarado como let no topo de Sign()
            candleHigh = candlesdata[i][0][0];
            candleLow = candlesdata[i][qnticks - 1][0];

            pocnextmax = 0; pricenextmax = 0;
            pocprevmax2 = 0; pricenextmax2 = 0;
            pocmax = 0; pocmaxx = 0;
            pricemax = 0; pricemaxx = 0;
            ticksofsell = 0; ticksofbuy = 0;
            negticksell = 0; negticksbuy = 0;
            zerocountbuy = 0;
            buymaxall = 0; sellmaxall = 0;
            zeroSellCount = 0;
            ticks = 0; delta = 0;
            buyticks = 0; sellticks = 0;
            ladderbuyverify = false; laddersellverify = false;

            if (qntcandles > 1) {
                let nextIndex = i > 0 ? (i === qntcandles - 1 ? i : (i + 1)) : (i + 1);
                let nextlength = candlesdata[nextIndex].length;
                for (let length = 0; length < nextlength; length++) {
                    if (candlesdata[nextIndex][length][1] >= pocnextmax) {
                        pocnextmax = candlesdata[nextIndex][length][1];
                        pricenextmax = candlesdata[nextIndex][length][0];
                    }
                }
            }

            if (qntcandles > 1) {
                if (i <= 1) {
                    let prevIndex = i > 0 ? (i === 1 ? (i - 1) : (i + 1)) : (i + 1);
                    let prevlength = candlesdata[prevIndex].length;
                    for (let length = 0; length < prevlength; length++) {
                        if (candlesdata[prevIndex][length][1] >= pocprevmax2) {
                            pocprevmax2 = candlesdata[prevIndex][length][1];
                            pricenextmax2 = candlesdata[prevIndex][length][0];
                        }
                    }
                }
            }

            for (let j = 0; j < qnticks; j++) {
                if (candlesdata[i][j][1] > pocmaxx) {
                    pocmaxx = candlesdata[i][j][1];
                    pricemaxx = candlesdata[i][j][0];
                    lengthmax = j;
                }
                if (i === 0) {
                    let color_tickszerp = '#3afd60';
                    if (candlesdata[i][j][0] <= candleClose) color_tickszerp = '#f54343';
                    // [0]=preço [1]=vol [2]=lastCandle [3]=cor [4]=count [5]=lastSeen
                    tickszero[j] = [candlesdata[i][j][0], candlesdata[i][j][1], 0, color_tickszerp, 0, 0];
                }
            }

            pocmaxall[i] = [pricemaxx, lengthmax];

            // [CÁLCULOS MULTI-MODO DE CLUSTER - ATAS/VOLFIX STANDARD]
            let cUpperVA = lengthmax;
            let cLowerVA = lengthmax;
            let totalCandleVolume = 0;
            let maxCandleDelta = 1;
            let maxCandleBuy = 1;
            let maxCandleSell = 1;
            for (let j = 0; j < qnticks; j++) {
                totalCandleVolume += candlesdata[i][j][1];
                const jBuy = candlesdata[i][j][2] || 0;
                const jSell = candlesdata[i][j][3] || 0;
                if (jBuy > maxCandleBuy) maxCandleBuy = jBuy;
                if (jSell > maxCandleSell) maxCandleSell = jSell;
                const d = Math.abs(jBuy - jSell);
                if (d > maxCandleDelta) maxCandleDelta = d;
            }
            let targetVA = totalCandleVolume * 0.70;
            let accVAVol = candlesdata[i][lengthmax][1];
            while (accVAVol < targetVA) {
                let upVol = (cUpperVA > 0) ? candlesdata[i][cUpperVA - 1][1] : -1;
                let downVol = (cLowerVA < qnticks - 1) ? candlesdata[i][cLowerVA + 1][1] : -1;
                if (upVol === -1 && downVol === -1) break;
                if (upVol >= downVol) {
                    cUpperVA--;
                    accVAVol += upVol;
                } else {
                    cLowerVA++;
                    accVAVol += downVol;
                }
            }

            // [FASE 2] Value Area (fundo azul)
            if (va_on === 1) {
                let yVA_top = viewH - (candleRowHeight * (qnticks - cUpperVA));
                let yVA_bottom = viewH - (candleRowHeight * (qnticks - cLowerVA)) + candleRowHeight;
                ctx.fillStyle = 'rgba(73, 189, 232, 0.12)'; // Azul institucional bem suave
                ctx.fillRect(colX, yVA_top, candleWidth - (candleWidth / 100), yVA_bottom - yVA_top);
            }

            // [OF-2] DIAGONAL IMBALANCE (Pilar 1 - Opção A)
            // Compara Ask no nível n com Bid no nível n+1 (diagonal institucional)
            const isBuyImbalance = new Array(qnticks).fill(false);
            const isSellImbalance = new Array(qnticks).fill(false);
            const buyStackCount = new Array(qnticks).fill(0);
            const sellStackCount = new Array(qnticks).fill(0);
            const minImbVol = 3; // Volume mínimo no lado agressivo para evitar ruído de 1x0

            if (imbalance_on === 1 && qnticks > 1) {
                for (let n = 0; n < qnticks - 1; n++) {
                    const buy_high = candlesdata[i][n][2] !== undefined ? candlesdata[i][n][2] : 0;
                    const sell_low = candlesdata[i][n + 1][3] !== undefined ? candlesdata[i][n + 1][3] : 0;

                    // Diagonal Buying Imbalance (Ask no preço superior vs Bid no preço inferior)
                    if (buy_high >= minImbVol) {
                        if (sell_low === 0 || (buy_high / sell_low) >= imbalance_ratio) {
                            isBuyImbalance[n] = true;
                        }
                    }

                    // Diagonal Selling Imbalance (Bid no preço inferior vs Ask no preço superior)
                    if (sell_low >= minImbVol) {
                        if (buy_high === 0 || (sell_low / buy_high) >= imbalance_ratio) {
                            isSellImbalance[n + 1] = true;
                        }
                    }
                }

                // Detecção de Stacked Imbalances (3 ou mais consecutivos)
                let cBuyStack = 0;
                for (let n = 0; n < qnticks; n++) {
                    if (isBuyImbalance[n]) {
                        cBuyStack++;
                    } else {
                        if (cBuyStack >= imbalance_stack_min) {
                            for (let k = n - cBuyStack; k < n; k++) buyStackCount[k] = cBuyStack;
                        }
                        cBuyStack = 0;
                    }
                }
                if (cBuyStack >= imbalance_stack_min) {
                    for (let k = qnticks - cBuyStack; k < qnticks; k++) buyStackCount[k] = cBuyStack;
                }

                let cSellStack = 0;
                for (let n = 0; n < qnticks; n++) {
                    if (isSellImbalance[n]) {
                        cSellStack++;
                    } else {
                        if (cSellStack >= imbalance_stack_min) {
                            for (let k = n - cSellStack; k < n; k++) sellStackCount[k] = cSellStack;
                        }
                        cSellStack = 0;
                    }
                }
                if (cSellStack >= imbalance_stack_min) {
                    for (let k = qnticks - cSellStack; k < qnticks; k++) sellStackCount[k] = cSellStack;
                }
            }

            // [TRAPPED TRADERS DETECTION - Pilar 2]
            // Compradores Presos (Trapped Buyers): Alta agressão compradora no topo da vela (níveis 0 e 1),
            // porém o preço é rejeitado para baixo (fechamento fraco ou vela de baixa).
            // Vendedores Presos (Trapped Sellers): Alta agressão vendedora no fundo da vela (últimos 2 níveis),
            // porém o preço é rejeitado para cima (fechamento forte ou vela de alta).
            let hasTrappedBuyers = false;
            let hasTrappedSellers = false;
            if (qnticks >= 3) {
                const topBuy = (candlesdata[i][0][2] || 0) + (candlesdata[i][1] ? (candlesdata[i][1][2] || 0) : 0);
                const topSell = (candlesdata[i][0][3] || 0) + (candlesdata[i][1] ? (candlesdata[i][1][3] || 0) : 0);
                const botBuy = (candlesdata[i][qnticks - 1][2] || 0) + (candlesdata[i][qnticks - 2] ? (candlesdata[i][qnticks - 2][2] || 0) : 0);
                const botSell = (candlesdata[i][qnticks - 1][3] || 0) + (candlesdata[i][qnticks - 2] ? (candlesdata[i][qnticks - 2][3] || 0) : 0);
                const highP = parseFloat(candlesdata[i][0][0]);
                const lowP = parseFloat(candlesdata[i][qnticks - 1][0]);
                const cAmp = Math.abs(highP - lowP) || 0.0001;
                const cClosePct = (candleClose - lowP) / cAmp;

                hasTrappedBuyers = (topBuy >= 4 && topBuy >= topSell * 1.5) && (candleClose < openPrices[i] || cClosePct < 0.45);
                hasTrappedSellers = (botSell >= 4 && botSell >= botBuy * 1.5) && (candleClose > openPrices[i] || cClosePct > 0.55);
            }

            for (let length = qnticks - 1; length >= 0; length--) {
                if (candlesdata[i][length][1] - candlesdata[i][length === 0 ? length : length - 1][1] > 0 && candlesdata[i][length][0] < candleClose) negticksbuy++;
                if (candlesdata[i][length][0] < candleClose) {
                    // Fix P3: era "x - x >= 0" (sempre true). Agora compara com nível adjacente.
                    let diffBuy = length === 0 ? 0 : candlesdata[i][length][1] - candlesdata[i][length - 1][1];
                    if (diffBuy >= 0 && negticksbuy <= 0) {
                        if (diffBuy <= 30) {
                            if (zerocountbuy === 0) {
                                ticksofbuy++;
                                if (ticksofbuy > 2) ladderbuyverify = true;
                                if (diffBuy === 0) zerocountbuy++;
                            }
                        }
                    }
                }
            }

            for (let length = 0; length < qnticks; length++) {
                if (length > 0) {
                    if (candlesdata[i][length][1] - candlesdata[i][length - 1][1] < 0 && Number(candlesdata[i][length][0]) > Number(candleClose)) negticksell++;
                    if (Number(candlesdata[i][length][0]) <= Number(candleClose)) {
                    } else {
                        // Fix P3: era "x - x >= 0" (sempre true). Agora compara com nível adjacente.
                        let diffSell = candlesdata[i][length][1] - candlesdata[i][length - 1][1];
                        if (diffSell >= 0 && negticksell <= 0) {
                            if (diffSell <= 30) {
                                if (zeroSellCount === 0) {
                                    ticksofsell++;
                                    if (ticksofsell > 2) laddersellverify = true;
                                    if (diffSell === 0) zeroSellCount++;
                                }
                            }
                        }
                    }
                }

                if (candlesdata[i][length][1] >= pocmax) {
                    pocmax = candlesdata[i][length][1];
                    totalTicks = qnticks;
                    max_p_find = length;
                    pricemax = candlesdata[i][length][0];
                    // REGRA ÚNICA: POC acima do close = vermelho (vendedor), abaixo/igual = verde (comprador)
                    if (Number(pricemax) > candleClose) color_text = '#d75c48';
                    else color_text = '#008f1d';
                }

                // Contadores de tick/buy/sell/delta acumulam com dados reais de Bid/Ask (Opção A)
                ticks += 1;
                const hasRealBidAsk = (candlesdata[i][length][2] !== undefined && candlesdata[i][length][3] !== undefined);
                let lvlBuy = 0, lvlSell = 0;

                if (hasRealBidAsk) {
                    lvlBuy = candlesdata[i][length][2];
                    lvlSell = candlesdata[i][length][3];
                    buymaxall += lvlBuy;
                    sellmaxall += lvlSell;
                    if (lvlBuy > 0) buyticks += 1;
                    if (lvlSell > 0) sellticks += 1;

                    const lvlDelta = lvlBuy - lvlSell;
                    if (lvlDelta > 0) {
                        tick_color[length] = 'green';
                    } else if (lvlDelta < 0) {
                        tick_color[length] = 'red';
                    } else {
                        tick_color[length] = Number(candlesdata[i][length][0]) <= Number(candleClose) ? 'green' : 'red';
                    }
                } else {
                    // Fallback para histórico sem decomposição Bid/Ask
                    if (Number(candlesdata[i][length][0]) > Number(candleClose)) {
                        lvlSell = candlesdata[i][length][1];
                        sellmaxall += lvlSell;
                        sellticks += 1;
                        tick_color[length] = 'red';
                    } else {
                        lvlBuy = candlesdata[i][length][1];
                        buymaxall += lvlBuy;
                        buyticks += 1;
                        tick_color[length] = 'green';
                    }
                }
                delta = buymaxall - sellmaxall;

                // REGRA ÚNICA: preço > close = VERMELHO (vendedor), preço <= close = VERDE (comprador)
                ctx.fillStyle = '#930000';
                if (Number(candlesdata[i][length][0]) <= Number(candleClose)) ctx.fillStyle = '#005811';
                if (color === 1) {
                    if (Number(candlesdata[i][length][0]) <= Number(candleClose)) {
                        if (candlesdata[i][length][1] >= 6) ctx.fillStyle = '#002908';
                        if (candlesdata[i][length][1] >= 4 && candlesdata[i][length][1] < 6) ctx.fillStyle = '#0a4500';
                    } else {
                        if (candlesdata[i][length][1] >= 6) ctx.fillStyle = '#2e0000';
                        if (candlesdata[i][length][1] >= 4 && candlesdata[i][length][1] < 6) ctx.fillStyle = '#610000';
                    }
                    if (candlesdata[i][length][1] == 1) ctx.fillStyle = '#ffffff';
                }

                if (candlesdata[i][length][1] == 1) ctx.fillStyle = '#ffffff';

                const colW = Math.max(26, candleWidth - 3);
                // [FOOTPRINT-1] Y do nivel por INDICE na propria coluna
                const cellY = viewH - (candleRowHeight * (qnticks - length));
                const cellH = Math.max(0.5, candleRowHeight - 1);

                // Largura do Tijolo Bid x Ask e do Mini Perfil Lateral acoplado à direita
                const hasSideProfile = (footprintSideProfile && details === 1 && footprintStyle === 'dual_tile' && colW >= 36);
                const profRatio = Math.max(0.15, Math.min(0.55, footprintSideProfilePct / 100));
                const profileW = hasSideProfile ? Math.max(14, Math.round(colW * profRatio)) : 0;
                const brickW = colW - profileW - (hasSideProfile ? 2 : 0);
                const halfW = Math.floor(brickW / 2);
                const centerX = colX + halfW;
                const profX = colX + brickW + 2;

                const isSellStacked = sellStackCount[length] >= imbalance_stack_min;
                const isBuyStacked  = buyStackCount[length] >= imbalance_stack_min;
                const hasSellImb    = isSellImbalance[length];
                const hasBuyImb     = isBuyImbalance[length];
                const isPOCLevel    = (length === max_p_find);

                if (details === 1 && footprintStyle === 'dual_tile') {
                    // =========================================================================
                    // [OF-PROFESSIONAL] DUAL-TILE BRICK FOOTPRINT (ATAS / NINJATRADER / VOLFIX)
                    // =========================================================================
                    
                    // 1. Fundo base dual (vermelho suave à esquerda para Bid, verde suave à direita para Ask)
                    ctx.fillStyle = 'rgba(215, 45, 45, 0.12)';
                    ctx.fillRect(colX, cellY, halfW, cellH);
                    ctx.fillStyle = 'rgba(40, 195, 80, 0.12)';
                    ctx.fillRect(centerX, cellY, brickW - halfW, cellH);

                    // 2. Histograma proporcional de volume interno partindo da linha central (com gradiente)
                    const maxV = pocmaxx || 1;
                    if (lvlSell > 0) {
                        const sRatio = Math.min(1, lvlSell / maxCandleSell);
                        const sW = Math.max(2, Math.round((halfW - 2) * sRatio));
                        const sGrad = ctx.createLinearGradient(centerX, 0, centerX - sW, 0);
                        if (sRatio >= 0.99 && qnticks > 1) {
                            sGrad.addColorStop(0, 'rgba(220, 40, 40, 0.28)');
                            sGrad.addColorStop(1, 'rgba(255, 75, 45, 0.92)');
                        } else if (isSellStacked) {
                            sGrad.addColorStop(0, 'rgba(255, 40, 40, 0.18)');
                            sGrad.addColorStop(1, 'rgba(255, 61, 0, 0.65)');
                        } else {
                            sGrad.addColorStop(0, 'rgba(220, 50, 50, 0.10)');
                            sGrad.addColorStop(1, hasSellImb ? 'rgba(255, 150, 0, 0.50)' : 'rgba(225, 55, 55, 0.42)');
                        }
                        ctx.fillStyle = sGrad;
                        ctx.fillRect(centerX - sW, cellY + 1, sW, cellH - 2);
                    }
                    if (lvlBuy > 0) {
                        const bRatio = Math.min(1, lvlBuy / maxCandleBuy);
                        const bW = Math.max(2, Math.round((brickW - halfW - 2) * bRatio));
                        const bGrad = ctx.createLinearGradient(centerX, 0, centerX + bW, 0);
                        if (bRatio >= 0.99 && qnticks > 1) {
                            bGrad.addColorStop(0, 'rgba(25, 195, 95, 0.28)');
                            bGrad.addColorStop(1, 'rgba(0, 255, 165, 0.90)');
                        } else if (isBuyStacked) {
                            bGrad.addColorStop(0, 'rgba(0, 230, 255, 0.18)');
                            bGrad.addColorStop(1, 'rgba(0, 229, 255, 0.65)');
                        } else {
                            bGrad.addColorStop(0, 'rgba(40, 200, 80, 0.10)');
                            bGrad.addColorStop(1, hasBuyImb ? 'rgba(255, 230, 0, 0.50)' : 'rgba(40, 210, 95, 0.42)');
                        }
                        ctx.fillStyle = bGrad;
                        ctx.fillRect(centerX, cellY + 1, bW, cellH - 2);
                    }

                    // 3. Divisória central vertical e divisória horizontal entre níveis
                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
                    ctx.beginPath();
                    ctx.moveTo(centerX, cellY);
                    ctx.lineTo(centerX, cellY + cellH);
                    ctx.stroke();

                    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
                    ctx.beginPath();
                    ctx.moveTo(colX, cellY + cellH);
                    ctx.lineTo(colX + brickW, cellY + cellH);
                    ctx.stroke();

                    // 4. Tipografia tabular centralizada com contraste profissional
                    ctx.font = cellH >= 15 ? 'bold 9px "Segoe UI", Verdana, sans-serif' : (cellH >= 11 ? 'bold 8px "Segoe UI", Verdana, sans-serif' : 'bold 7px "Segoe UI", Verdana, sans-serif');
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    const midY = cellY + Math.floor(cellH / 2);

                    // --- BID TEXT (Vendedores Agressivos - Lado Esquerdo) ---
                    if (isSellStacked) {
                        ctx.fillStyle = '#ff2222';
                    } else if (hasSellImb) {
                        ctx.fillStyle = '#ff9900';
                    } else if (lvlSell === 0) {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
                    } else {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
                    }
                    ctx.fillText(String(lvlSell), colX + Math.floor(halfW / 2), midY);

                    // --- ASK TEXT (Compradores Agressivos - Lado Direito) ---
                    if (isBuyStacked) {
                        ctx.fillStyle = '#00ffff';
                    } else if (hasBuyImb) {
                        ctx.fillStyle = '#ffff00';
                    } else if (lvlBuy === 0) {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
                    } else {
                        ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
                    }
                    ctx.fillText(String(lvlBuy), centerX + Math.floor((brickW - halfW) / 2), midY);

                    // Reset alinhamento padrão
                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'alphabetic';

                    // 5. Moldura Dourada do POC (Point of Control)
                    if (isPOCLevel) {
                        ctx.strokeStyle = '#ffd700';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(colX, cellY, brickW, cellH);
                        ctx.lineWidth = 1;
                    }

                    // 6. Moldura de Stacked Imbalances e Imbalances Diagonais
                    if (imbalance_on === 1) {
                        if (isBuyStacked || isSellStacked) {
                            ctx.strokeStyle = isBuyStacked ? '#00e5ff' : '#ff3d00';
                            ctx.lineWidth = 2.5;
                            ctx.strokeRect(colX, cellY, brickW, cellH);
                            ctx.lineWidth = 1;

                            if (brickW >= 24) {
                                ctx.font = 'bold 7px Verdana';
                                ctx.fillStyle = isBuyStacked ? '#00e5ff' : '#ff3d00';
                                const badge = (isBuyStacked ? buyStackCount[length] : sellStackCount[length]) + 'S';
                                ctx.fillText(badge, colX + halfW - 5, cellY + cellH - 2);
                            }
                        } else if (hasBuyImb || hasSellImb) {
                            ctx.strokeStyle = hasBuyImb ? 'rgba(0, 229, 255, 0.70)' : 'rgba(255, 140, 0, 0.70)';
                            ctx.lineWidth = 1.2;
                            ctx.strokeRect(colX, cellY, brickW, cellH);
                            ctx.lineWidth = 1;
                        }
                    }

                    // 7. Moldura e Destaque de Trapped Traders (Pilar 2)
                    if (length === 0 && hasTrappedBuyers) {
                        ctx.strokeStyle = '#e040fb';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(colX, cellY, brickW, cellH);
                        ctx.lineWidth = 1;
                        if (brickW >= 24) {
                            ctx.font = 'bold 7px Verdana';
                            ctx.fillStyle = '#e040fb';
                            ctx.fillText('🪤TRAP', colX + 2, cellY + 7);
                        }
                    } else if (length === qnticks - 1 && hasTrappedSellers) {
                        ctx.strokeStyle = '#e040fb';
                        ctx.lineWidth = 2;
                        ctx.strokeRect(colX, cellY, brickW, cellH);
                        ctx.lineWidth = 1;
                        if (brickW >= 24) {
                            ctx.font = 'bold 7px Verdana';
                            ctx.fillStyle = '#e040fb';
                            ctx.fillText('🪤TRAP', colX + 2, cellY + cellH - 2);
                        }
                    }

                    // 8. Mini Perfil Lateral Acoplado (Clusters de Volume à Direita - Multi-Modo ATAS/VolFix)
                    if (profileW > 0) {
                        // Limpa qualquer cor de fundo residual na coluna do cluster lateral
                        ctx.clearRect(profX, cellY, profileW + 2, cellH);
                        const _drawProfileGradBar = (barW, alphaBase, isBuyDom, isSellDom) => {
                            if (barW <= 0) return;
                            const pGrad = ctx.createLinearGradient(profX, 0, profX + barW, 0);
                            if (isPOCLevel) {
                                pGrad.addColorStop(0, isBuyDom ? 'rgba(0, 230, 118, 0.35)' : (isSellDom ? 'rgba(255, 23, 68, 0.35)' : 'rgba(180, 180, 180, 0.35)'));
                                pGrad.addColorStop(1, 'rgba(255, 215, 0, 0.95)');
                            } else if (isBuyDom) {
                                const endColor = isBuyStacked ? '#00e5ff' : `rgba(0, 230, 118, ${alphaBase})`;
                                pGrad.addColorStop(0, `rgba(0, 230, 118, ${(alphaBase * 0.28).toFixed(2)})`);
                                pGrad.addColorStop(1, endColor);
                            } else if (isSellDom) {
                                const endColor = isSellStacked ? '#ff3d00' : `rgba(255, 23, 68, ${alphaBase})`;
                                pGrad.addColorStop(0, `rgba(255, 23, 68, ${(alphaBase * 0.28).toFixed(2)})`);
                                pGrad.addColorStop(1, endColor);
                            } else {
                                pGrad.addColorStop(0, `rgba(160, 175, 195, ${(alphaBase * 0.2).toFixed(2)})`);
                                pGrad.addColorStop(1, `rgba(160, 175, 195, ${(alphaBase * 0.65).toFixed(2)})`);
                            }
                            ctx.fillStyle = pGrad;
                            ctx.fillRect(profX, cellY + 1, barW, Math.max(2, cellH - 1));
                        };

                        if (footprintClusterMode === 'delta_pure') {
                            // MODO 1: DELTA PURO (|Ask - Bid|)
                            const lvlDelta = Math.abs((lvlBuy || 0) - (lvlSell || 0));
                            const bRatio = lvlDelta / (maxCandleDelta || 1);
                            const barW = lvlDelta > 0 ? Math.max(2, Math.round(profileW * bRatio)) : 0;
                            _drawProfileGradBar(barW, 0.92, lvlBuy > lvlSell, lvlSell > lvlBuy);
                        } else if (footprintClusterMode === 'vol_va') {
                            // MODO 2: VOLUME + VALUE AREA (70% em destaque, caudas translúcidas)
                            const lvlTotal = (lvlBuy || 0) + (lvlSell || 0);
                            const bRatio = Math.min(1, lvlTotal / maxV);
                            const barW = Math.max(2, Math.round(profileW * bRatio));
                            const isInsideVA = (length >= cUpperVA && length <= cLowerVA);
                            const alpha = isInsideVA ? 0.92 : 0.30;
                            _drawProfileGradBar(barW, alpha, lvlBuy > lvlSell, lvlSell > lvlBuy);
                        } else {
                            // MODO 3 (PADRÃO): VOLUME COM DELTA COLORIDO
                            const lvlTotal = (lvlBuy || 0) + (lvlSell || 0);
                            const bRatio = Math.min(1, lvlTotal / maxV);
                            const barW = Math.max(2, Math.round(profileW * bRatio));
                            _drawProfileGradBar(barW, 0.90, lvlBuy > lvlSell, lvlSell > lvlBuy);
                        }
                    }

                    hitArea.hp = cellY;
                    hitArea.hh = cellH;
                    hitArea.wp = colX;
                    hitArea.ww = colW;
                } else if (details === 1) {
                    // =========================================================================
                    // MODO CLÁSSICO: CLUSTER DE VOLUME COM BARRAS PROPORCIONAIS (COMO ERA ANTES)
                    // =========================================================================
                    candleWidthCalc = (candleWidth / 100) * (candlesdata[i][length][1] / (pocmaxx / 100));
                    const barW = Math.max(2, candleWidthCalc - ((candleWidthCalc / 100) * 10));
                    ctx.fillRect(colX, cellY, barW, cellH);

                    // Se details===1 no modo Clássico, renderiza números nas pontas da barra
                    if (details === 1 && cellH >= 5) {
                        ctx.font = cellH >= 8 ? 'bold 8px Verdana' : 'bold 7px Verdana';
                        ctx.fillStyle = isSellStacked ? '#ff2222' : (hasSellImb ? '#ff9900' : 'rgba(245,67,67,0.92)');
                        ctx.fillText(String(lvlSell), colX + 2, cellY + cellH * 0.70);
                        ctx.fillStyle = isBuyStacked ? '#00ffff' : (hasBuyImb ? '#ffff00' : 'rgba(58,253,96,0.92)');
                        const bLabel = String(lvlBuy);
                        ctx.fillText(bLabel, colX + barW - (bLabel.length * 5) - 2, cellY + cellH * 0.70);
                    }

                    if (imbalance_on === 1) {
                        if (isBuyStacked || isSellStacked) {
                            ctx.strokeStyle = isBuyStacked ? '#00e5ff' : '#ff3d00';
                            ctx.lineWidth = 2.2;
                            ctx.strokeRect(colX, cellY, barW, cellH);
                            ctx.lineWidth = 1;
                        } else if (hasBuyImb || hasSellImb) {
                            ctx.strokeStyle = hasBuyImb ? 'rgba(0, 229, 255, 0.70)' : 'rgba(255, 140, 0, 0.70)';
                            ctx.lineWidth = 1.2;
                            ctx.strokeRect(colX, cellY, barW, cellH);
                            ctx.lineWidth = 1;
                        }
                    }

                    hitArea.hp = cellY;
                    hitArea.hh = cellH;
                    hitArea.wp = colX;
                    hitArea.ww = barW;
                }

                if (details === 1 && (main.hitTest(hitArea) || (Number(selectedPrice) === Number(candlesdata[i][length][0])))) {
                    const priceStr = candlesdata[i][length][0];
                    ctx.fillStyle = 'rgba(0, 33, 56, 0.61)';
                    ctx.fillRect(colX + hitArea.ww - 1, hitArea.hp + (hitArea.hh / 2) - 20, priceStr.slice(obrez).length * 10, 20);
                    ctx.fillStyle = 'rgba(210, 59, 59, 1)';
                    if (Number(candlesdata[i][length][0]) <= Number(candleClose)) ctx.fillStyle = 'rgba(86, 176, 104, 1)';
                    ctx.fillRect(colX + hitArea.ww - 1, hitArea.hp + (hitArea.hh / 2) - 40, String(candlesdata[i][length][1]).length * 15, 20);
                    ctx.beginPath();
                    ctx.strokeStyle = '#fff';
                    ctx.moveTo(hitArea.wp, hitArea.hp + (candleRowHeight / 2));
                    ctx.lineTo(hitArea.wp + hitArea.ww, hitArea.hp + (candleRowHeight / 2));
                    ctx.stroke();
                    ctx.fillStyle = '#fff';
                    ctx.font = '14px Verdana';
                    if (odinak > 0) selectedPrice = priceStr;
                    ctx.fillText(priceStr.slice(obrez), colX + hitArea.ww, hitArea.hp + (hitArea.hh / 2) - 5);
                    ctx.fillText(candlesdata[i][length][1], colX + hitArea.ww, hitArea.hp + (hitArea.hh / 2) - 25);
                }

                let div = (qnticks - 1) / 2;
                if (details === 1 && length === Math.round(div)) {
                    ctx.beginPath();
                    ctx.strokeStyle = '#ffe000';
                    ctx.moveTo(hitArea.wp, hitArea.hp + ((Number.isInteger((qnticks - 1) / 2)) ? candleRowHeight / 2 : candleRowHeight - candleRowHeight));
                    ctx.lineTo(hitArea.wp + hitArea.ww, hitArea.hp + ((Number.isInteger((qnticks - 1) / 2)) ? candleRowHeight / 2 : candleRowHeight - candleRowHeight));
                    ctx.stroke();
                }

                // Processar contadores de ticks zero
                for (let z = 0; z <= 20; z++) {
                    if (tickszero[z] !== undefined) {
                        if (tickszero[z][0] === candlesdata[i][length][0]) {
                            zeroticksell[z].total += candlesdata[i][length][1];
                            if (tick_color[length] === 'red') zeroticksell[z].s -= candlesdata[i][length][1];
                            if (tick_color[length] === 'green') zeroticksell[z].b += candlesdata[i][length][1];
                            // Só conta 1x por vela (evita contar múltiplos levels)
                            if (tickszero[z][2] !== i) {
                                tickszero[z][4] += 1;          // count de velas distintas
                            }
                            tickszero[z][2] = i;               // última vela onde apareceu
                            tickszero[z][5] = i;               // lastSeen (índice)
                        }
                    }
                }
            }

            // [FASE 3 + PILAR 4] Absorção de Extremidade e Tail/Excess fora do loop de ticks
            // para garantir delta total da vela e coordenadas corretas de topo e fundo.
            const candleTopY = viewH - (candleRowHeight * qnticks);
            const candleBotY = viewH;

            if (extreme_on === 1 && qnticks > 2) {
                let totalCandleVolume = 0;
                for (let j = 0; j < qnticks; j++) totalCandleVolume += candlesdata[i][j][1];

                const internalAvg = (totalCandleVolume / qnticks) || 1;
                const histAvg = candleVols.length > 1
                    ? candleVols.slice(1).reduce((a, b) => a + b, 0) / (candleVols.length - 1)
                    : internalAvg;
                const minVol = Math.max(5, Math.round(histAvg * 0.02));
                const cx = colX + (candleWidth / 2);

                const topN = Math.min(extreme_levels, qnticks);
                let topNVol = 0;
                for (let n = 0; n < topN; n++) topNVol += candlesdata[i][n][1];
                const topAvgN = topNVol / topN;
                const deltaConfirmsTop = delta <= 0;

                if (topAvgN >= (internalAvg * extreme_ratio)
                    && topNVol >= minVol
                    && deltaConfirmsTop) {
                    const intensity = Math.min(topAvgN / (internalAvg * extreme_ratio), 2);
                    const alpha = Math.min(0.5 + intensity * 0.3, 1.0).toFixed(2);
                    const amp10 = (Number(candleHigh) - Number(candleLow)) * 0.10;
                    const isTopAbsorption = candleClose <= (Number(candleHigh) - amp10);
                    if (isTopAbsorption) {
                        candleAbsorptionType = 'TOP_ABSORPTION';
                        ctx.fillStyle = `rgba(255,${Math.round(50 * (2 - intensity))},50,${alpha})`;
                        ctx.font = 'bolder 20px Verdana';
                        ctx.fillText('\u2b4d', cx - 10, candleTopY - 10);
                        ctx.font = 'bold 9px Verdana';
                        ctx.fillStyle = '#ff9999';
                        ctx.fillText('ABS', cx - 10, candleTopY - 26);
                    } else {
                        candleAbsorptionType = 'TOP_AGGRESSION';
                        ctx.fillStyle = `rgba(255,165,0,${alpha})`;
                        ctx.font = 'bolder 20px Verdana';
                        ctx.fillText('\u2b4d', cx - 10, candleTopY - 10);
                        ctx.font = 'bold 9px Verdana';
                        ctx.fillStyle = '#ffaa44';
                        ctx.fillText('AGR', cx - 10, candleTopY - 26);
                    }
                }

                const botN = Math.min(extreme_levels, qnticks);
                let botNVol = 0;
                for (let n = 0; n < botN; n++) botNVol += candlesdata[i][qnticks - 1 - n][1];
                const botAvgN = botNVol / botN;
                const deltaConfirmsBot = delta >= 0;

                if (botAvgN >= (internalAvg * extreme_ratio)
                    && botNVol >= minVol
                    && deltaConfirmsBot) {
                    const intensity = Math.min(botAvgN / (internalAvg * extreme_ratio), 2);
                    const alpha = Math.min(0.5 + intensity * 0.3, 1.0).toFixed(2);
                    const amp10b = (Number(candleHigh) - Number(candleLow)) * 0.10;
                    const isBotAbsorption = candleClose >= (Number(candleLow) + amp10b);
                    if (isBotAbsorption) {
                        candleAbsorptionType = 'BOT_ABSORPTION';
                        ctx.fillStyle = `rgba(50,${Math.round(200 + 55 * Math.min(intensity, 1))},50,${alpha})`;
                        ctx.font = 'bolder 20px Verdana';
                        ctx.fillText('\u2b4f', cx - 10, candleBotY + 20);
                        ctx.font = 'bold 9px Verdana';
                        ctx.fillStyle = '#99ff99';
                        ctx.fillText('ABS', cx - 10, candleBotY + 34);
                    } else {
                        candleAbsorptionType = 'BOT_AGGRESSION';
                        ctx.fillStyle = `rgba(255,165,0,${alpha})`;
                        ctx.font = 'bolder 20px Verdana';
                        ctx.fillText('\u2b4f', cx - 10, candleBotY + 20);
                        ctx.font = 'bold 9px Verdana';
                        ctx.fillStyle = '#ffaa44';
                        ctx.fillText('AGR', cx - 10, candleBotY + 34);
                    }
                }
            }

            if (of_layer_on === 1 && qnticks >= 3) {
                const _tn  = window._vamod_norm;
                const _amp = Math.abs(Number(candleHigh) - Number(candleLow));
                if (_amp > 0 && _tn) {
                    const barTotalTicks = candleVols[i] || 0;
                    const barVolRel = _tn.volumeRelativoOK
                        ? barTotalTicks / Math.max(_tn.volMA20, _tn.minVolume)
                        : 1;

                    if (barVolRel >= 0.5) {
                        const _high  = Number(candleHigh);
                        const _low   = Number(candleLow);
                        const _open  = openPrices[i];
                        const _close = candleClose;
                        const bodyTop = Math.max(_open, _close);
                        const bodyBot = Math.min(_open, _close);
                        const wickTop = _high - bodyTop;
                        const wickBot = bodyBot - _low;
                        const wickThreshold = _amp * 0.30;
                        const volThreshold  = 0.15;

                        const topN = Math.min(2, qnticks);
                        let topVol = 0;
                        for (let _n = 0; _n < topN; _n++) topVol += candlesdata[i][_n][1];
                        const topVolPct = barTotalTicks > 0 ? topVol / barTotalTicks : 1;
                        const topDeltaScore = (candlesdata[i][0][7] !== undefined) ? candlesdata[i][0][7] : 0;

                        const botN = Math.min(2, qnticks);
                        let botVol = 0;
                        for (let _n = 0; _n < botN; _n++) botVol += candlesdata[i][qnticks - 1 - _n][1];
                        const botVolPct = barTotalTicks > 0 ? botVol / barTotalTicks : 1;
                        const botDeltaScore = (candlesdata[i][qnticks - 1][7] !== undefined) ? candlesdata[i][qnticks - 1][7] : 0;

                        const _cx = colX + candleWidth / 2;

                        const isTopTail = wickTop >= wickThreshold
                            && topVolPct <= volThreshold
                            && topDeltaScore < 0;

                        const isBotTail = wickBot >= wickThreshold
                            && botVolPct <= volThreshold
                            && botDeltaScore > 0;

                        if (isTopTail) {
                            ctx.fillStyle = 'rgba(180, 190, 210, 0.92)';
                            ctx.font = 'bolder 16px Verdana';
                            ctx.textAlign = 'center';
                            ctx.fillText('\u25bc', _cx, candleTopY - 8);
                            ctx.font = 'bold 8px "Segoe UI", Verdana';
                            ctx.fillStyle = '#c8d4e8';
                            ctx.fillText('TAIL\u2191', _cx, candleTopY - 22);
                            ctx.textAlign = 'left';
                        }

                        if (isBotTail) {
                            ctx.fillStyle = 'rgba(180, 215, 195, 0.92)';
                            ctx.font = 'bolder 16px Verdana';
                            ctx.textAlign = 'center';
                            ctx.fillText('\u25b2', _cx, candleBotY + 18);
                            ctx.font = 'bold 8px "Segoe UI", Verdana';
                            ctx.fillStyle = '#c8e8d4';
                            ctx.fillText('TAIL\u2193', _cx, candleBotY + 30);
                            ctx.textAlign = 'left';
                        }
                    }
                }
            }

            ia = 0;
            // (DOM block moved outside candle loop to guarantee execution)

            avgdelta += delta > 0 ? delta : delta * -1;
            // cumulativedelta é calculado no final para seguir a ordem cronológica

            // === GRAVAÇÃO PARA BACKTESTE (vela i=0 = mais recente) ===
            if (vamod_rec === 1 && i === 0 && data[0] && data[0].tick && data[0].tick[0]) {
                const ts = data[0].tick[0].provider_time || data[0].tick[0].created_at || '';
                if (ts !== vamod_rec_last_ts) {
                    vamod_rec_last_ts = ts;
                    const snap = {
                        ts,
                        pair:       $pair.getAttribute('data-val'),
                        tf:         $size.value,
                        close:      data[0].tick[0].close,
                        open:       data[0].open,
                        high:       +candleHigh,
                        low:        +candleLow,
                        poc_price:  +pricemaxx,
                        poc_vol:    pocmaxx,
                        total_vol:  candleVols[0] || 0,
                        delta,
                        buy_vol:    buymaxall,
                        sell_vol:   sellmaxall,
                        ticks,
                        absorption_type: candleAbsorptionType,
                        // Odinak levels snapshot
                        odinak: odList ? odList.map(e => ({
                            price:   e.price,
                            buy:     e.buyVal,
                            sell:    e.sellVal,
                            delta:   e.delta,
                            count:   e.count,
                            last:    e.lastSeen
                        })) : []
                    };
                    vamodSaveSnapshot(snap);
                }
            }

            x = X_price[i];
            y = Y_price[i];
            difpoc = pocmax - pocnextmax;

            if (i <= 1) {
                buyarrow = "⭡";
                sellarrow = "⭣";
                indecisionarrow = "⭥";

                let p1 = +pricemax;
                let p2 = +pricenextmax2;
                
                if (p1 === 0 || p2 === 0) {
                    difprice = p1 === 0 ? 0 : p1; // Fallback behavior for initial state
                } else {
                    let decimals = Math.max(
                        (p1.toString().split('.')[1] || '').length,
                        (p2.toString().split('.')[1] || '').length
                    );
                    let multiplier = Math.pow(10, decimals);
                    let points1 = Math.round(p1 * multiplier);
                    let points2 = Math.round(p2 * multiplier);
                    
                    switch (i) {
                        case 0: difprice = points1 - points2; break;
                        case 1: difprice = points2 - points1; break;
                    }
                }

                // Cores de tendência
                switch (true) {
                    case qntcandles === 1:
                        color_trend[i] = 'rgb(155,159,155)';
                        arrow_trend[i] = indecisionarrow;
                        arrow_rate[i] = indecisionarrow;
                        break;
                    case difprice > 0:
                        color_trend[i] = 'rgba(86, 176, 104, 1)';
                        arrow_trend[i] = buyarrow;
                        arrow_rate[i] = buyarrow;
                        if (difprice <= 3) color_rate[i] = 'rgb(4,246,255)';
                        else if (difprice > 3) color_rate[i] = 'rgb(255,224,0)';
                        break;
                    case difprice < 0:
                        color_trend[i] = 'rgba(210, 59, 59, 1)';
                        arrow_trend[i] = sellarrow;
                        arrow_rate[i] = sellarrow;
                        if (difprice >= -3) color_rate[i] = 'rgb(4,246,255)';
                        else if (difprice < -3) color_rate[i] = 'rgb(255,224,0)';
                        break;
                    case difprice === 0:
                        color_trend[i] = 'rgb(255,255,255)';
                        color_rate[i] = 'rgb(255,255,255)';
                        arrow_trend[i] = indecisionarrow;
                        arrow_rate[i] = indecisionarrow;
                        break;
                }

                // Cores POC
                switch (true) {
                    case qntcandles === 1:
                        color_poc[i] = 'rgb(155,159,155)';
                        arrow_poc[i] = indecisionarrow;
                        break;
                    case difpoc > 0:
                        if (difpoc <= 3) {
                            if (color_trend[i] === 'rgba(86, 176, 104, 1)') arrow_poc[i] = buyarrow;
                            else if (color_trend[i] === 'rgba(210, 59, 59, 1)') arrow_poc[i] = sellarrow;
                            else arrow_poc[i] = indecisionarrow;
                            color_poc[i] = 'rgb(4,246,255)';
                        } else if (difpoc > 3) {
                            if (color_trend[i] === 'rgba(86, 176, 104, 1)') arrow_poc[i] = buyarrow;
                            else if (color_trend[i] === 'rgba(210, 59, 59, 1)') arrow_poc[i] = sellarrow;
                            else arrow_poc[i] = indecisionarrow;
                            color_poc[i] = 'rgb(255,224,0)';
                        }
                        break;
                    case difpoc < 0:
                        color_poc[i] = 'rgb(155,159,155)';
                        arrow_poc[i] = indecisionarrow;
                        break;
                    case difpoc === 0:
                        color_poc[i] = 'rgb(255,255,255)';
                        arrow_poc[i] = indecisionarrow;
                        break;
                    default:
                        color_poc[i] = 'rgb(155,159,155)';
                        break;
                }

                // Cores de densidade
                switch (true) {
                    case qntcandles === 1:
                        color_density[i] = 'rgb(155,159,155)';
                        arrow_density[i] = indecisionarrow;
                        break;
                    case ladderbuyverify === true && laddersellverify === true:
                        color_density[i] = 'rgb(255,224,0)';
                        arrow_density[i] = indecisionarrow;
                        break;
                    case ladderbuyverify === true && color_trend[i] === 'rgba(210, 59, 59, 1)':
                        arrow_density[i] = buyarrow;
                        color_density[i] = 'rgb(255,224,0)';
                        break;
                    case laddersellverify === true && color_trend[i] === 'rgba(86, 176, 104, 1)':
                        arrow_density[i] = sellarrow;
                        color_density[i] = 'rgb(255,224,0)';
                        break;
                    case ladderbuyverify === true && color_trend[i] === 'rgba(86, 176, 104, 1)':
                        arrow_density[i] = buyarrow;
                        color_density[i] = 'rgb(4,246,255)';
                        break;
                    case laddersellverify === true && color_trend[i] === 'rgba(210, 59, 59, 1)':
                        arrow_density[i] = sellarrow;
                        color_density[i] = 'rgb(4,246,255)';
                        break;
                    case ladderbuyverify === true && color_trend[i] === 'rgb(255,255,255)':
                        arrow_density[i] = buyarrow;
                        color_density[i] = 'rgba(255,255,255)';
                        break;
                    case laddersellverify === true && color_trend[i] === 'rgb(255,255,255)':
                        arrow_density[i] = sellarrow;
                        color_density[i] = 'rgba(255,255,255)';
                        break;
                    default:
                        color_density[i] = 'rgb(155,159,155)';
                        arrow_density[i] = indecisionarrow;
                        break;
                }

                // Cores máximo
                middle = (qnticks / 2) - 0.5;
                switch (true) {
                    case qntcandles === 1:
                        color_maxx[i] = 'rgb(155,159,155)';
                        arrow_maxx[i] = indecisionarrow;
                        break;
                    case lengthmax > middle && color_trend[i] === 'rgba(210, 59, 59, 1)':
                        arrow_maxx[i] = buyarrow;
                        color_maxx[i] = 'rgb(255,224,0)';
                        break;
                    case lengthmax < middle && color_trend[i] === 'rgba(86, 176, 104, 1)':
                        arrow_maxx[i] = sellarrow;
                        color_maxx[i] = 'rgb(255,224,0)';
                        break;
                    case lengthmax > middle && color_trend[i] === 'rgba(86, 176, 104, 1)':
                        arrow_maxx[i] = buyarrow;
                        color_maxx[i] = 'rgb(4,246,255)';
                        break;
                    case lengthmax < middle && color_trend[i] === 'rgba(210, 59, 59, 1)':
                        arrow_maxx[i] = sellarrow;
                        color_maxx[i] = 'rgb(4,246,255)';
                        break;
                    case lengthmax > middle && color_trend[i] === 'rgb(255,255,255)':
                        arrow_maxx[i] = buyarrow;
                        color_maxx[i] = 'rgb(255,255,255)';
                        break;
                    case lengthmax < middle && color_trend[i] === 'rgb(255,255,255)':
                        arrow_maxx[i] = sellarrow;
                        color_maxx[i] = 'rgb(255,255,255)';
                        break;
                    case lengthmax === middle:
                        arrow_maxx[i] = indecisionarrow;
                        color_maxx[i] = 'rgb(255,255,255)';
                        break;
                }

                // Cores vela
                switch (true) {
                    case qntcandles === 1:
                        color_candle[i] = 'rgb(155,159,155)';
                        arrow_candle[i] = indecisionarrow;
                        break;
                    case candleColors[i] === 'green' && color_trend[i] === 'rgba(210, 59, 59, 1)':
                        arrow_candle[i] = buyarrow;
                        color_candle[i] = 'rgb(255,224,0)';
                        break;
                    case candleColors[i] === 'red' && color_trend[i] === 'rgba(86, 176, 104, 1)':
                        arrow_candle[i] = sellarrow;
                        color_candle[i] = 'rgb(255,224,0)';
                        break;
                    case candleColors[i] === 'green' && color_trend[i] === 'rgba(86, 176, 104, 1)':
                        arrow_candle[i] = buyarrow;
                        color_candle[i] = 'rgb(4,246,255)';
                        break;
                    case candleColors[i] === 'red' && color_trend[i] === 'rgba(210, 59, 59, 1)':
                        arrow_candle[i] = sellarrow;
                        color_candle[i] = 'rgb(4,246,255)';
                        break;
                    case candleColors[i] === 'green' && color_trend[i] === 'rgb(255,255,255)':
                        arrow_candle[i] = buyarrow;
                        color_candle[i] = 'rgb(255,225,255)';
                        break;
                    case candleColors[i] === 'red' && color_trend[i] === 'rgb(255,255,255)':
                        arrow_candle[i] = sellarrow;
                        color_candle[i] = 'rgb(255,225,255)';
                        break;
                    case candleColors[i] === 'grey' && color_trend[i] === 'rgb(255,225,255)':
                        arrow_candle[i] = indecisionarrow;
                        color_candle[i] = 'rgb(255,225,255)';
                        break;
                    case candleColors[i] === 'grey':
                        color_candle[i] = 'rgb(255,225,255)';
                        arrow_candle[i] = indecisionarrow;
                        break;
                    default:
                        color_candle[i] = 'rgb(155,159,155)';
                        arrow_candle[i] = indecisionarrow;
                        break;
                }

                // Desenhar setas
                switch (i) {
                    case 0:
                        ctx.beginPath();
                        ctx.font = 'bold 24px Verdana';
                        ctx.fillStyle = color_trend[i];
                        ctx.fillText(arrow_trend[i], (viewW / 2) + ((viewW / 2) - 508), (viewH / 2) - ((viewH / 2) - 52));
                        ctx.fillStyle = color_poc[i];
                        ctx.fillText(arrow_poc[i], (viewW / 2) + ((viewW / 2) - 488), (viewH / 2) - ((viewH / 2) - 52));
                        ctx.fillStyle = color_rate[i];
                        ctx.fillText(arrow_rate[i], (viewW / 2) + ((viewW / 2) - 468), (viewH / 2) - ((viewH / 2) - 52));
                        ctx.fillStyle = color_density[i];
                        ctx.fillText(arrow_density[i], (viewW / 2) + ((viewW / 2) - 448), (viewH / 2) - ((viewH / 2) - 52));
                        ctx.fillStyle = color_maxx[i];
                        ctx.fillText(arrow_maxx[i], (viewW / 2) + ((viewW / 2) - 428), (viewH / 2) - ((viewH / 2) - 52));
                        ctx.fillStyle = color_candle[i];
                        ctx.fillText(arrow_candle[i], (viewW / 2) + ((viewW / 2) - 408), (viewH / 2) - ((viewH / 2) - 52));
                        break;
                    case 1:
                        ctx.font = 'bold 24px Verdana';
                        ctx.fillStyle = color_density[i];
                        ctx.fillText(arrow_density[i], (viewW / 2) + ((viewW / 2) - 448), (viewH / 2) - ((viewH / 2) - 74));
                        ctx.fillStyle = color_maxx[i];
                        ctx.fillText(arrow_maxx[i], (viewW / 2) + ((viewW / 2) - 428), (viewH / 2) - ((viewH / 2) - 74));
                        ctx.fillStyle = color_candle[i];
                        ctx.fillText(arrow_candle[i], (viewW / 2) + ((viewW / 2) - 408), (viewH / 2) - ((viewH / 2) - 74));
                        break;
                }
            }

            // Resumo de Topo de Vela: Mini-Dashboard Pro ou Clássico
            if (details === 1) {
                if (footprintStyle === 'dual_tile') {
                    // === MINI-DASHBOARD TABULAR PRO (DUAL-TILE) ===
                    const candleTopY = window._vamod_price_grid
                        ? viewH - window._vamod_price_grid.fixedH
                        : viewH - (candleRowHeight * qnticks);
                    const pillX = colX;
                    const pillW = Math.max(30, candleWidth - 3);
                    const pillH = 34;
                    const pillY = Math.max(10, candleTopY - pillH - 18);
                    const midPillX = pillX + Math.floor(pillW / 2);

                    let isBullish = candleClose > openPrices[i];
                    let isBearish = candleClose < openPrices[i];
                    let isDivergence = (isBullish && delta < 0) || (isBearish && delta > 0);
                    let totalVol = sellmaxall + buymaxall;
                    let isHighVol = avgVol > 0 && totalVol >= avgVol * vol_spike_ratio;

                    // 1. Card com Fundo Escuro Semi-Translúcido
                    ctx.fillStyle = isDivergence ? 'rgba(255, 170, 0, 0.16)' : (isHighVol ? 'rgba(255, 120, 0, 0.14)' : 'rgba(15, 20, 32, 0.88)');
                    ctx.fillRect(pillX, pillY, pillW, pillH);
                    ctx.strokeStyle = isDivergence ? 'rgba(255, 180, 0, 0.55)' : (isHighVol ? 'rgba(255, 140, 0, 0.45)' : 'rgba(255, 255, 255, 0.12)');
                    ctx.lineWidth = 1;
                    ctx.strokeRect(pillX, pillY, pillW, pillH);

                    // 2. Linha 1: Delta da Barra
                    ctx.textAlign = 'center';
                    ctx.textBaseline = 'middle';
                    ctx.font = 'bold 9px "Segoe UI", Verdana, sans-serif';

                    if (isDivergence) {
                        ctx.fillStyle = '#ffcc00';
                        ctx.fillText('⚠️Δ' + (delta > 0 ? '+' : '') + delta, midPillX, pillY + 9);
                    } else {
                        ctx.fillStyle = delta > 0 ? '#00ffb2' : (delta < 0 ? '#ff4d4d' : '#ffffff');
                        ctx.fillText('Δ' + (delta > 0 ? '+' : '') + delta, midPillX, pillY + 9);
                    }

                    // 3. Linha 2: Volume Total
                    ctx.font = '8px "Segoe UI", Verdana, sans-serif';
                    ctx.fillStyle = isHighVol ? '#ffaa00' : '#8fa0b5';
                    ctx.fillText('V:' + totalVol, midPillX, pillY + 20);

                    // 4. Linha 3: Mini Barra Horizontal de Delta (Buy / Sell Ratio)
                    const pad = 2;
                    const barW = pillW - (pad * 2);
                    const barH = 3;
                    const barY = pillY + pillH - barH - 2;

                    if (totalVol > 0 && barW > 6) {
                        const buyPct = Math.max(0, Math.min(1, buymaxall / totalVol));
                        const buyW = Math.round(barW * buyPct);
                        ctx.fillStyle = '#00e676';
                        ctx.fillRect(pillX + pad, barY, buyW, barH);
                        ctx.fillStyle = '#ff1744';
                        ctx.fillRect(pillX + pad + buyW, barY, barW - buyW, barH);
                    }

                    ctx.textAlign = 'left';
                    ctx.textBaseline = 'alphabetic';
                } else {
                    // === RESUMO CLÁSSICO EM LINHAS DE TEXTO (COMO ERA ANTES) ===
                    ctx.font = '14px Verdana';
                    ctx.fillStyle = '#00ffb2';
                    ctx.fillText("C:" + (buymaxall + " - " + buyticks), x, y - (vremya_size * 4.6));
                    ctx.fillStyle = '#f54343';
                    ctx.fillText("V:" + (sellmaxall + " - " + sellticks), x, y - (vremya_size * 5.6));
                    let totalVol = sellmaxall + buymaxall;
                    let isHighVol = avgVol > 0 && totalVol >= avgVol * vol_spike_ratio;
                    if (isHighVol) {
                        ctx.fillStyle = 'rgba(255, 140, 0, 0.85)';
                        ctx.fillRect(x - 2, y - (vremya_size * 6.6) - 12, 80, 16);
                        ctx.fillStyle = '#000000';
                        ctx.font = 'bold 14px Verdana';
                        ctx.fillText("VOL:" + totalVol, x, y - (vremya_size * 6.6));
                        ctx.font = '14px Verdana';
                    } else {
                        ctx.fillStyle = '#ddff00';
                        ctx.fillText("VOL:" + totalVol, x, y - (vremya_size * 6.6));
                    }
                    let isBullish = candleClose > openPrices[i];
                    let isBearish = candleClose < openPrices[i];
                    let isDivergence = (isBullish && delta < 0) || (isBearish && delta > 0);
                    if (isDivergence) {
                        ctx.fillStyle = '#ffcc00';
                        ctx.fillRect(x - 2, y - (vremya_size * 7.6) - 12, 70, 16);
                        ctx.fillStyle = '#000000';
                        ctx.font = 'bold 13px Verdana';
                        ctx.fillText("⚠️ D:" + delta, x, y - (vremya_size * 7.6));
                        ctx.font = '14px Verdana';
                    } else {
                        if (delta > 0) ctx.fillStyle = '#00ffb2';
                        else if (delta < 0) ctx.fillStyle = '#f54343';
                        else ctx.fillStyle = '#ffffff';
                        ctx.fillText("D:" + delta, x, y - (vremya_size * 7.6));
                    }
                    ctx.fillStyle = '#ffffff';
                    ctx.fillText("T:" + ticks, x, y - (vremya_size * 8.6));
                }
            }

            // all_cd_info populado sempre que details=1 OU vwap_on=1 OU of_layer_on=1
            // (desacoplado do bloco de desenho do footprint)
            if (details === 1 || vwap_on === 1 || of_layer_on === 1) {
                // [FOOTPRINT-1] centro da linha do POC, mesma origem do cellY
                let poc_y = viewH - (candleRowHeight * (qnticks - max_p_find)) + (candleRowHeight / 2);
                let candle_x = colX + (candleWidth / 2);
                let highPrice = parseFloat(candlesdata[i][0][0]);
                let lowPrice = parseFloat(candlesdata[i][qnticks - 1][0]);

                // [FASE 1] Absorção Orientada a Resultado (shadow mode)
                const _absTotalVol = buymaxall + sellmaxall;
                const _absAvgVol = avgVol > 0 ? avgVol : _absTotalVol;

                const _absVolRatio = parseFloat(localStorage.getItem('vamod_absorption_vol_ratio') || '1.5');
                const _absMaxRange = parseFloat(localStorage.getItem('vamod_absorption_max_range_pips') || '2') * 1e-5;
                const _absRange = Math.abs(highPrice - lowPrice);

                let absorptionResult = false;
                let absorptionDirection = null;
                if (_absTotalVol >= _absVolRatio * _absAvgVol && _absRange <= _absMaxRange && delta !== 0) {
                    absorptionResult = true;
                    absorptionDirection = delta < 0 ? 'CALL' : 'PUT';
                }

                // [FASE 2] Divergência Delta × Preço (shadow mode)
                let divergenceResult = false;
                let divergenceType = null;
                const _divLookback = 3;
                if (all_cd_info.length >= _divLookback) {
                    const _divPrev1 = all_cd_info[all_cd_info.length - 1];
                    const _divPrev2 = all_cd_info[all_cd_info.length - 2];
                    const _divPrevHigh = Math.max(_divPrev1.highPrice, _divPrev2.highPrice);
                    const _divPrevLow = Math.min(_divPrev1.lowPrice, _divPrev2.lowPrice);

                    // Bearish: novo topo mas delta não confirma
                    if (highPrice > _divPrevHigh && delta < _divPrev1.delta) {
                        divergenceResult = true;
                        divergenceType = 'BEARISH';
                    }
                    // Bullish: novo fundo mas delta não confirma
                    else if (lowPrice < _divPrevLow && delta > _divPrev1.delta) {
                        divergenceResult = true;
                        divergenceType = 'BULLISH';
                    }
                }

                all_cd_info.push({
                    delta: delta,
                    x: x,
                    y: y,
                    vremya_size: vremya_size,
                    buy: buymaxall,
                    sell: sellmaxall,
                    close: candleClose,
                    open: openPrices[i],
                    isBullish: candleClose > openPrices[i],
                    isBearish: candleClose < openPrices[i],
                    pocY: poc_y,
                    pocPrice: parseFloat(pricemax),
                    highPrice: highPrice,
                    lowPrice: lowPrice,
                    pocVol: pocmax,
                    totalVol: buymaxall + sellmaxall,
                    candleX: candle_x,
                    candleRowHeight: candleRowHeight,
                    qnticks: qnticks,
                    hasTrappedBuyers: hasTrappedBuyers,
                    hasTrappedSellers: hasTrappedSellers,
                    hasStackedBuy: buyStackCount.some(c => c >= imbalance_stack_min),
                    hasStackedSell: sellStackCount.some(c => c >= imbalance_stack_min),
                    maxBuyStack: Math.max(0, ...buyStackCount),
                    maxSellStack: Math.max(0, ...sellStackCount),
                    levels: candlesdata[i].map((lv, idx) => {
                        const lBuy = lv[2] !== undefined ? lv[2] : (tick_color[idx] === 'green' ? lv[1] : 0);
                        const lSell = lv[3] !== undefined ? lv[3] : (tick_color[idx] === 'green' ? 0 : lv[1]);
                        return {
                            price: parseFloat(lv[0]),
                            vol:   lv[1],
                            buy:   lBuy,
                            sell:  lSell,
                            delta: lBuy - lSell,
                            isBuy: tick_color[idx] === 'green',
                            isBuyImbalance: isBuyImbalance[idx] || false,
                            isSellImbalance: isSellImbalance[idx] || false,
                            buyStack: buyStackCount[idx] || 0,
                            sellStack: sellStackCount[idx] || 0
                        };
                    }),
                    absorptionResult: absorptionResult,
                    ...(absorptionResult ? { absorptionDirection: absorptionDirection } : {}),
                    ...(divergenceResult ? { divergenceResult: divergenceResult, divergenceType: divergenceType } : {}),
                });

                // [FASE 1 & 2] Visualização de Absorção e Divergência acima das barras verticais
                if (absorptionResult || divergenceResult) {
                    const _barW = Math.max(30, candleWidth - 3);
                    const _badgeCX = colX + Math.floor(_barW / 2);
                    const _barTopY = window._vamod_price_grid
                        ? viewH - window._vamod_price_grid.fixedH
                        : viewH - (candleRowHeight * qnticks);
                    let _anchorTopY = _barTopY - 4;
                    if (details === 1) {
                        _anchorTopY = (footprintStyle === 'dual_tile')
                            ? Math.min(_barTopY - 52, y - 74)
                            : (y - (vremya_size * 9.6) - 16);
                    }
                    let _nextBadgeY = Math.max(12, _anchorTopY - 8);

                    const _drawTopBadge = (text, color, centerY) => {
                        ctx.font = 'bold 9px "Segoe UI", Verdana, sans-serif';
                        const tw = ctx.measureText(text).width;
                        const bw = Math.max(tw + 10, Math.min(_barW, 56));
                        const bh = 15;
                        const bx = _badgeCX - Math.floor(bw / 2);
                        const by = centerY - Math.floor(bh / 2);
                        ctx.fillStyle = 'rgba(15, 20, 32, 0.92)';
                        ctx.fillRect(bx, by, bw, bh);
                        ctx.strokeStyle = color;
                        ctx.lineWidth = 1;
                        ctx.strokeRect(bx, by, bw, bh);
                        ctx.fillStyle = color;
                        ctx.textAlign = 'center';
                        ctx.textBaseline = 'middle';
                        ctx.fillText(text, _badgeCX, centerY);
                    };

                    ctx.save();
                    if (absorptionResult) {
                        const _absColor = absorptionDirection === 'CALL' ? '#00ffb2' : '#ff4d4d';
                        const _absText = absorptionDirection === 'CALL' ? '⚡ABS↑' : '⚡ABS↓';
                        _drawTopBadge(_absText, _absColor, _nextBadgeY);
                        _nextBadgeY = Math.max(10, _nextBadgeY - 17);
                    }
                    if (divergenceResult) {
                        const _divColor = divergenceType === 'BEARISH' ? '#ff9900' : '#49bde8';
                        const _divText = divergenceType === 'BEARISH' ? '⚠DIV↓' : '⚠DIV↑';
                        _drawTopBadge(_divText, _divColor, _nextBadgeY);
                    }
                    ctx.restore();
                }
            }

            // Volume máximo (suprimido no modo Dual-Tile Pro para eliminar poluição e sobreposição no cabeçalho)
            if (max_obj === 1 && (details !== 1 || footprintStyle !== 'dual_tile')) {
                if (max_obj_color === 1) ctx.fillStyle = color_text;
                else ctx.fillStyle = '#ffffff';
                pricemax = pricemax.slice(obrez);
                ctx.font = max_size + 'px Verdana';
                ctx.fillText(pricemax, x, y - (vremya_size * 2.2));
                ctx.font = "bolder " + max_size + 'px Verdana';
                ctx.fillText(pocmax, x, y - (vremya_size * 3.4));
            }

            // Setas de porcentagem (suprimidas no modo Dual-Tile Pro)
            if (strelki_procent === 1 && (details !== 1 || footprintStyle !== 'dual_tile')) {
                ctx.fillStyle = color_text;
                const arrowUp = '⬈', arrowDown = '⬊', arrowNeutral = '⬍';
                procent_rassh = (max_p_find * 100 / totalTicks);
                procent_rassh = parseFloat(procent_rassh.toFixed());
                ctx.font = str_min_size + 'px Verdana';

                if (candleColors[i] === 'red') {
                    arrowDirection = 'down';
                    procent_rassh = 100 - procent_rassh;
                }
                if (candleColors[i] === 'green') arrowDirection = 'up';
                if (candleColors[i] === 'grey') arrowDirection = '0';

                if (arrowDirection === 'up') {
                    ctx.fillText(arrowUp + procent_rassh, x + (hitArea.ww / 4), y - (parseFloat(max_size) + parseFloat(vremya_size) + parseFloat(max_size) * 2.4));
                    rash_up = procent_rassh;
                    rash_down = 100 - procent_rassh;
                } else if (arrowDirection === 'down') {
                    ctx.fillText(arrowDown + procent_rassh, x + (hitArea.ww / 4), y - (parseFloat(max_size) + parseFloat(vremya_size) + parseFloat(max_size) * 2.4));
                    rash_up = 100 - procent_rassh;
                    rash_down = procent_rassh;
                } else {
                    ctx.fillText(arrowNeutral + procent_rassh, x + (hitArea.ww / 4), y - (parseFloat(max_size) + parseFloat(vremya_size) + parseFloat(max_size) * 2.4));
                    rash_up = procent_rassh;
                    rash_down = procent_rassh;
                }
                po_up = 2;
            }

            // Setas grandes centrais e Press5 — taxa em tempo real (vela atual i===0)
            if (Strelki_On === 1 && i === 0) {
                renderCentralIndicators(ctx, canvas, data, candleClose, color_text, strelki_procent, rash_up, rash_down, po_up);
            }
        }

        // =========================================================================
        // [LVN — LOW VOLUME NODES COM MITIGAÇÃO AUTOMÁTICA]
        // Níveis com volume abaixo do limiar interno da barra = zonas de atração.
        // Mitigado automaticamente quando uma barra futura negocia no nível.
        // Renderiza linha tracejada por coluna de barra (Y-sistema do footprint).
        // =========================================================================
        if (of_layer_on === 1) {
            const LVN_VOL_THRESHOLD = 0.25; // vol < 25% da média interna = candidato LVN
            const _lvnNorm = window._vamod_norm;

            if (_lvnNorm) {
                const _lvnMap = new Map(); // key = binIndex inteiro, val = objeto LVN

                // 1. DETECÇÃO — somente barras fechadas (i >= 1), excluindo extremos de barra
                for (let i = 1; i < qntcandles; i++) {
                    const qnt = candlesdata[i].length;
                    if (qnt < 3) continue;
                    const barAvg = (candleVols[i] || 0) / qnt;
                    if (barAvg < 1) continue;

                    for (let len = 1; len < qnt - 1; len++) { // pula nível 0 e nível qnt-1 (extremos)
                        const lvlVol = candlesdata[i][len][1];
                        if (lvlVol > barAvg * LVN_VOL_THRESHOLD) continue;

                        // confirma: pelo menos um nível adjacente está acima da média
                        // (nó realmente fino entre regiões densas)
                        const adjUp   = candlesdata[i][len - 1][1];
                        const adjDown = candlesdata[i][len + 1][1];
                        if (adjUp < barAvg && adjDown < barAvg) continue;

                        const lvnPrice = Number(candlesdata[i][len][0]);
                        const binKey   = Math.floor(
                            Math.round(lvnPrice * _lvnNorm.scale) / _lvnNorm.binSizeScaled
                        );

                        // 2. MITIGAÇÃO — se barra mais nova (j < i) negociou no nível, descarta
                        let isMitigated = false;
                        for (let j = 0; j < i && !isMitigated; j++) {
                            const qntJ = candlesdata[j].length;
                            for (let lenJ = 0; lenJ < qntJ; lenJ++) {
                                if (Math.abs(Number(candlesdata[j][lenJ][0]) - lvnPrice) <= _lvnNorm.binSize * 0.5
                                    && candlesdata[j][lenJ][1] > 0) {
                                    isMitigated = true;
                                    break;
                                }
                            }
                        }

                        if (!isMitigated && !_lvnMap.has(binKey)) {
                            _lvnMap.set(binKey, {
                                price:      lvnPrice,
                                barI:       i,
                                volPct:     lvlVol / barAvg,
                                deltaScore: candlesdata[i][len][7] !== undefined ? candlesdata[i][len][7] : 0
                            });
                        }
                    }
                }

                // 3. RENDERIZAÇÃO — linha tracejada por coluna, Y calculado no sistema do footprint
                if (_lvnMap.size > 0) {
                    ctx.save();
                    ctx.setLineDash([3, 4]);
                    ctx.lineWidth = 1;
                    ctx.font = 'bold 7px "Segoe UI", Verdana';

                    for (const [, lvn] of _lvnMap) {
                        const lvnP = lvn.price;

                        // cor baseada no deltaScore: bias comprador/vendedor/neutro
                        const lvnColor = lvn.deltaScore > 0
                            ? 'rgba(100, 220, 160, 0.55)'   // verde suave — comprador
                            : (lvn.deltaScore < 0
                                ? 'rgba(220, 100, 100, 0.55)' // vermelho suave — vendedor
                                : 'rgba(255, 210, 80, 0.50)'); // âmbar — neutro

                        ctx.strokeStyle = lvnColor;

                        for (let i = 0; i < qntcandles; i++) {
                            const qnt = candlesdata[i].length;
                            if (qnt < 2) continue;
                            const barHighP = Number(candlesdata[i][0][0]);
                            const barLowP  = Number(candlesdata[i][qnt - 1][0]);
                            if (lvnP < barLowP || lvnP > barHighP) continue;

                            // Y no sistema do footprint desta barra
                            const cRH    = (viewH * (candleHeightPct / 100)) / qnt;
                            const colXi  = candleRight - (i + 1) * candleWidth;
                            const pRange = barHighP - barLowP;
                            const lvnY   = pRange > 0
                                ? viewH - ((lvnP - barLowP) / pRange) * (cRH * qnt)
                                : viewH - (cRH * qnt) / 2;

                            ctx.beginPath();
                            ctx.moveTo(colXi, lvnY);
                            ctx.lineTo(colXi + candleWidth - 2, lvnY);
                            ctx.stroke();
                        }

                        // label na barra mais recente (i=0) se LVN está no range visível
                        const qnt0 = candlesdata[0] ? candlesdata[0].length : 0;
                        if (qnt0 > 1) {
                            const bHigh0 = Number(candlesdata[0][0][0]);
                            const bLow0  = Number(candlesdata[0][qnt0 - 1][0]);
                            if (lvnP >= bLow0 && lvnP <= bHigh0) {
                                const cRH0   = (viewH * (candleHeightPct / 100)) / qnt0;
                                const pRng0  = bHigh0 - bLow0;
                                const lvnY0  = pRng0 > 0
                                    ? viewH - ((lvnP - bLow0) / pRng0) * (cRH0 * qnt0)
                                    : viewH - (cRH0 * qnt0) / 2;
                                const lx0 = candleRight - 1 * candleWidth;
                                ctx.setLineDash([]);
                                ctx.fillStyle = lvnColor.replace('0.5', '0.85').replace('0.55', '0.90');
                                ctx.fillText('LVN', lx0 + candleWidth + 2, lvnY0 + 3);
                                ctx.setLineDash([3, 4]);
                            }
                        }
                    }

                    ctx.setLineDash([]);
                    ctx.lineWidth = 1;
                    ctx.restore();
                }
            }
        }

        // =========================================================================
        // [POC MIGRATION — CONTEXTUAL (3 CASOS)]
        // Classifica o comportamento do POC entre barras consecutivas.
        // Requer all_cd_info com close/open/pocPrice/highPrice/lowPrice.
        // Usa _vamod_norm.binSize como limiar de migração real (evita ruído de bin).
        // =========================================================================
        if (of_layer_on === 1 && all_cd_info.length >= 3 && window._vamod_norm) {
            const _pn      = window._vamod_norm;
            const halfBin  = _pn.binSize * 0.5;
            const nBars    = Math.min(all_cd_info.length - 2, 5); // analisa até 5 barras

            for (let i = 0; i < nBars; i++) {
                const cd0 = all_cd_info[i];       // barra atual (ou recente)
                const cd1 = all_cd_info[i + 1];   // barra anterior
                const cd2 = all_cd_info[i + 2];   // barra anterior a anterior

                if (!cd0.pocPrice || !cd1.pocPrice || !cd2.pocPrice) continue;
                const amp0 = cd0.highPrice - cd0.lowPrice;
                const amp1 = cd1.highPrice - cd1.lowPrice;
                const amp2 = cd2.highPrice - cd2.lowPrice;
                if (amp0 <= 0) continue;

                // posição relativa do POC na barra: 0 = fundo, 1 = topo
                const pocRelPos0 = (cd0.pocPrice - cd0.lowPrice) / amp0;

                // migração real = diferença > halfBin (evita alternância por ruído)
                const poc01Up     = cd0.pocPrice > cd1.pocPrice + halfBin;
                const poc01Down   = cd0.pocPrice < cd1.pocPrice - halfBin;
                const poc01Static = Math.abs(cd0.pocPrice - cd1.pocPrice) <= halfBin;
                const poc12Up     = cd1.pocPrice > cd2.pocPrice + halfBin;
                const poc12Down   = cd1.pocPrice < cd2.pocPrice - halfBin;
                const poc12Static = Math.abs(cd1.pocPrice - cd2.pocPrice) <= halfBin;

                // =====================================================================
                // CASO A — COMPRADORES PRESOS NO TOPO
                // POC no terço superior da barra + close abaixo do POC + vela vermelha
                // + POC estava subindo → compradores aceitaram preços altos e estão presos
                // Interpretação: favorece CONTINUAÇÃO DE QUEDA
                // =====================================================================
                const isTrappedBuyers = pocRelPos0 > 0.67
                    && cd0.close < cd0.pocPrice
                    && cd0.isBearish
                    && poc01Up;

                // =====================================================================
                // CASO B — MERCADO ACEITANDO PREÇOS MAIS ALTOS (tendência confirmada)
                // POC subiu 2 barras consecutivas (além do ruído) + close acima do POC
                // Interpretação: compradores em controle real, não distribuição
                // =====================================================================
                const isAcceptingUp = poc01Up && poc12Up
                    && cd0.close > cd0.pocPrice;

                // =====================================================================
                // CASO B negativo — MERCADO ACEITANDO PREÇOS MAIS BAIXOS
                // POC caiu 2 barras consecutivas + close abaixo do POC
                // =====================================================================
                const isAcceptingDown = poc01Down && poc12Down
                    && cd0.close < cd0.pocPrice;

                // =====================================================================
                // CASO C — CONSOLIDAÇÃO
                // POC estático por 3 barras (0+1+2) + range contraindo consecutivamente
                // Interpretação: aguardar expansão de range + volumeRelativo > 1.5
                // =====================================================================
                const isConsolidating = poc01Static && poc12Static
                    && amp0 < amp1 && amp1 < amp2;

                // --- RENDER ---
                const _x  = cd0.candleX;
                const _y  = cd0.y;
                const _vt = cd0.vremya_size || 10;
                const _yBase = _y - (_vt * 10.5); // posição acima do bloco de sumário existente

                ctx.save();
                ctx.textAlign = 'center';
                ctx.font = 'bold 8px "Segoe UI", Verdana';

                if (isTrappedBuyers) {
                    // âmbar — alerta de armadilha, continuação de queda provável
                    ctx.fillStyle = 'rgba(255, 180, 0, 0.90)';
                    ctx.fillRect(_x - 18, _yBase - 11, 36, 13);
                    ctx.fillStyle = '#1a1200';
                    ctx.fillText('🔒BUY', _x, _yBase);
                } else if (isAcceptingUp) {
                    // ciano — tendência compradora confirmada
                    ctx.fillStyle = 'rgba(0, 230, 200, 0.85)';
                    ctx.fillRect(_x - 20, _yBase - 11, 40, 13);
                    ctx.fillStyle = '#001a18';
                    ctx.fillText('\u2191CONF', _x, _yBase);
                } else if (isAcceptingDown) {
                    // vermelho-neon — tendência vendedora confirmada
                    ctx.fillStyle = 'rgba(255, 60, 60, 0.85)';
                    ctx.fillRect(_x - 20, _yBase - 11, 40, 13);
                    ctx.fillStyle = '#1a0000';
                    ctx.fillText('\u2193CONF', _x, _yBase);
                } else if (isConsolidating) {
                    // branco translúcido — consolidação, sem direção definida
                    ctx.fillStyle = 'rgba(220, 225, 235, 0.70)';
                    ctx.fillRect(_x - 18, _yBase - 11, 36, 13);
                    ctx.fillStyle = '#0d0f14';
                    ctx.fillText('CONS', _x, _yBase);
                }

                ctx.textAlign = 'left';
                ctx.restore();
            }
        }

        // [NOVOS ANALÍTICOS DE ORDER FLOW (CD, VWAP, Naked POCs)]
        renderOrderFlowAnalytics(ctx, canvas, all_cd_info, details, vwap_on);

        // =====================================================================
        // === PAINEL DOM PERMANENTE & ODINAK (CYBER TERMINAL 2026 - ELITE) ===
        // Executado sempre após o término do processamento de todas as velas
        // =====================================================================
        odList = renderDOMPanel(ctx, canvas, tickszero, zeroticksell, candlesdata, data, obrez, candleHeightPct);

        // [SNIPER ORDER FLOW - HUD DE SINAIS DE ALTA CONFLUÊNCIA]
        if (typeof renderSignalHUD === 'function') {
            renderSignalHUD(ctx, canvas, data, candlesdata, odList, all_cd_info, window._vamod_dom_panel_x);
        }

        // [GRÁFICO DE CANDLES FLUTUANTE COM OVERLAYS DO VAMOD]
        if (window.VamodFloatingChart && typeof window.VamodFloatingChart.updateData === 'function') {
            window.VamodFloatingChart.updateData(data, candlesdata, all_cd_info);
        }

        if (isVisible($preload)) {
            console.log('Carregamento concluído');
            hideElement($preload, 'fade');
        }
    };

    // Módulos especializados extraídos para js/modules/:
    // - js/modules/dom_panel.js (renderDOMPanel)
    // - js/modules/orderflow_analytics.js (priceToY, renderOrderFlowAnalytics)
    // - js/modules/central_indicators.js (ArrowDraw, renderCentralIndicators)

    this.connectWebSocket = function (pairName = 'EURUSD', barSize = 60) {
        if (!VAMOD_WS_SECRET) {
            // Secret ainda não foi obtido via PIN — aguardar login
            return;
        }
        if (window.location.hostname.length !== currentHostname.length) return;

        console.log('Carregando dados...');
        showElement($preload, 'fade');

        const selectedValue = $pair.getAttribute('data-val');
        const selectedElement = document.getElementById(selectedValue.replace(/[/]/g, '_')) ||
            document.querySelector('.sels[data-val="' + selectedValue + '"]');
        if (!selectedElement) {
            console.error('Ativo não encontrado:', selectedValue);
            hideElement($preload, 'fade');
            return;
        }
        let selectedPlatform = selectedElement.getAttribute('data-platform');

        if (selectedPlatform !== currentPlatform || !websocket) {
            currentPlatform = selectedPlatform;
            if (websocket) websocket.close();

            updateWsStatus('connecting');

            if (currentPlatform === 'OlympTrade') {
                console.log('OlympTrade');
                websocket = new WebSocket('wss://olymptrade.com/ds/v4');
            }
            if (currentPlatform === 'Binary') {
                console.log('Binary');
                websocket = new WebSocket('wss://blue.binaryws.com/websockets/v3?app_id=1&l=RU');
            }
            if (currentPlatform === 'Binomo') {
                console.log('Binomo via proxy');
                websocket = new WebSocket(VAMOD_PROXY_WS);
            }

            websocket.onopen = function () {
                updateWsStatus('connected');
                main.reconnectDelay = 1000;
                if (currentPlatform === 'OlympTrade') {
                    let sendMsg = '[{"t":2,"e":4,"d":[{"p":"' + pairName + '","tf":' + barSize + '}]}]';
                    websocket.send(sendMsg);
                }
                if (currentPlatform === 'Binary') {
                    websocket.send('{"ticks_history":"' + pairName + '","style":"ticks","end":"latest","count":20,"subscribe":1,"req_id":1,"passthrough":{}}');
                }
                if (currentPlatform === 'Binomo') {
                    // Passo 1: autenticar sessão local
                    websocket.send(JSON.stringify({ type: 'session', secret: VAMOD_WS_SECRET }));
                    // Passo 2: enviar credenciais Binomo (proxy usará as do .env se vazias)
                    websocket.send(JSON.stringify({ type: 'auth', token: '', deviceId: '' }));
                }
            };

            websocket.onclose = function () {
                if (currentPlatform === 'Binomo') binomoSubscribedPair = null;
                updateWsStatus('error');
                main.reconnectDelay = Math.min((main.reconnectDelay || 1000) * 2, 30000);
                console.log(`Conexão fechada... Reconectando em ${main.reconnectDelay / 1000}s`);
                // Não reconectar se há coleta ativa (modo headless)
                if (!main.isCollecting) {
                    setTimeout(() => {
                        main.connectWebSocket($pair.getAttribute('data-val'), $size.value);
                    }, main.reconnectDelay);
                } else {
                    console.log('Não reconectando: coleta ativa em andamento');
                }
            };

            websocket.onmessage = function (event) {
                let parsed = JSON.parse(event.data);
                let timer_temp, timer_test;
                let temp_data_t0, temp_data_t1;

                if (currentPlatform === 'Binomo') {
                    if (parsed.type === 'auth_ok') {
                        websocket.send('subscribe:' + pairName);
                        binomoSubscribedPair = pairName;
                        console.log('Proxy autenticado; subscribe:' + pairName);
                        return;
                    }
                    if (parsed.type === 'auth_error') {
                        updateWsStatus('error');
                        console.log('Proxy falhou a autenticação:', parsed.message);
                        return;
                    }
                    // Tratamento de erro collector_busy - outra pagina conectada
                    if (parsed.errors && parsed.errors[0] && parsed.errors[0].includes('collector_busy')) {
                        console.log('Erro collector_busy detectado: outra página ou modo headless ativo');
                        updateWsStatus('error');
                        main.isCollecting = true; // Impedir reconexão automática
                        return;
                    }
                    if (!parsed.data || !parsed.data[0] || !parsed.data[0].assets) return;
                    if (parsed.data[0].assets && parsed.data[0].assets[0].provider_time) {
                        const asset = parsed.data[0].assets[0];
                        const rate = asset.rate;
                        
                        // Atualiza a precisão global com o metadado da Binomo
                        if (asset.precision && Number.isInteger(asset.precision) && asset.precision > 0) {
                            assetPrecision = asset.precision; // ex: 10 para Z-CRYPTO IDX
                        }
                        
                        // Log de debug para verificar precisão (5% dos ticks)
                        if (Math.random() < 0.05) {
                            const rateStr = rate.toPrecision(16); // Mostra até 16 dígitos significativos
                            const decimals = String(rate).includes('.') ? String(rate).split('.')[1].length : 0;
                            console.log('[Tick Binomo]', {
                                rate: rateStr,
                                rate_float: rate,
                                decimals_js: decimals,
                                precision_metadata: asset.precision,
                                bid: asset.bid,
                                ask: asset.ask
                            });
                        }
                        
                        hideElement($preload, 'fade');
                        // Usar provider_time (timestamp real do gerador) em vez de created_at
                        // (created_at é sempre ceil(provider_time) truncado ao segundo — inútil para timing)
                        timer_temp = parsed.data[0].assets[0].provider_time;
                        timer_test = new Date(timer_temp);
                        timer_glob_sec = timer_test.getSeconds();
                        kotirovka = parsed.data[0].assets[0].rate;

                        if (onetiksec_on === 1) {
                            if (prohod === 0) { prohod = 1; temp_data_t0 = event.data; }
                            else { prohod = 0; temp_data_t1 = event.data; }
                            if (timer_glob_sec_temp !== timer_test.getSeconds()) {
                                timer_glob_sec_temp = timer_test.getSeconds();
                                if (prohod === 1) main.preprocessData(temp_data_t0);
                                else if (prohod === 0) main.preprocessData(temp_data_t1);
                            }
                        } else {
                            try {
                                main.preprocessData(event.data);
                            } catch (error) {
                                console.error('Erro ao processar tick Binomo:', error);
                                hideElement($preload, 'fade');
                            }
                        }
                    }
                } else if (currentPlatform === 'Binary') {
                    if (parsed.tick && parsed.tick.quote) {
                        timer_temp = (parsed.tick.epoch * 1000);
                        timer_test = new Date(timer_temp);
                        timer_glob_sec = timer_test.getSeconds();
                        kotirovka = parsed.tick.quote;

                        if (onetiksec_on === 1) {
                            if (prohod === 0) { prohod = 1; temp_data_t0 = event.data; }
                            else { prohod = 0; temp_data_t1 = event.data; }
                            if (timer_glob_sec_temp !== timer_test.getSeconds()) {
                                timer_glob_sec_temp = timer_test.getSeconds();
                                if (prohod === 1) main.preprocessData(temp_data_t0);
                                else if (prohod === 0) main.preprocessData(temp_data_t1);
                            }
                        } else {
                            main.preprocessData(event.data);
                        }
                    }
                }

                document.getElementById('tik').setAttribute('value', kotirovka);
            };
        } else {
            if (currentPlatform === 'OlympTrade' && websocket) {
                if (!uuid) uuid = (Date.now().toString(36) + Math.random().toString(36).substr(2, 12)).toUpperCase();
                if (sub_uid === 'undefined') {
                    if (websocket.readyState === WebSocket.OPEN) {
                        websocket.close();
                        websocket = new WebSocket('wss://olymptrade.com/ds/v4');
                    }
                    websocket.onopen = function () {
                        let sendMsg = '[{"t":2,"e":4,"d":[{"p":"' + pairName + '","tf":' + barSize + '}]}]';
                        websocket.send(sendMsg);
                    };
                } else {
                    let sendSubUid = '[{"t":2,"e":5,"uuid":"' + uuid + '","d":[{"sub_uid":"' + sub_uid + '"}]}]';
                    websocket.send(sendSubUid);
                    let sendMsg = '[{"t":2,"e":4,"uuid":"' + uuid + '","d":[{"p":"' + pairName + '","tf":' + barSize + '}]}]';
                    websocket.send(sendMsg);
                }
            }
            if (currentPlatform === 'Binary') {
                websocket.send('{"forget_all":["ticks","candles"],"passthrough":{}}');
                websocket.send('{"ticks_history":"' + pairName + '","style":"ticks","end":"latest","count":20,"subscribe":1,"req_id":1,"passthrough":{}}');
            }
            if (currentPlatform === 'Binomo') {
                // O proxy repassa "unsubscribe:"/"subscribe:" crus para a Binomo e
                // nao confirma o cancelamento: reenviar subscribe no mesmo socket
                // deixava duas assinaturas ativas e cada tick chegava em dobro.
                // Agora a assinatura e unica por socket: mesmo par reaproveita a
                // assinatura atual; par diferente reabre o socket do zero (com
                // todos os handlers, inclusive o onmessage).
                const socketAberto = websocket && websocket.readyState === WebSocket.OPEN;
                if (socketAberto && binomoSubscribedPair === pairName) {
                    console.log('Binomo: par ja assinado (' + pairName + '); socket mantido');
                } else {
                    console.log('Binomo: reabrindo socket para assinar ' + pairName);
                    if (websocket) {
                        // Sem handlers antigos: o onclose nao pode agendar uma
                        // reconexao paralela enquanto o novo socket abre.
                        websocket.onopen = null;
                        websocket.onmessage = null;
                        websocket.onclose = null;
                        try { websocket.close(); } catch (e) { /* ja fechado */ }
                    }
                    websocket = null;
                    sub_bin = 'undefined';
                    main.connectWebSocket(pairName, barSize);
                }
            }
            duplicateCount = 0;
        }
    };

    this.preprocessData = function (rawData) {
        let newCandle;
        let index;
        let arrayprice = JSON.parse(rawData);
        let test_time;

        if (currentPlatform === 'OlympTrade') {
            sub_bin = 'undefined';
            newCandle = {};
            let timestamp;

            if (lastQuote === 0 && arrayprice[5]) {
                if (lastQuote === 0 && arrayprice[5].e === 4) sub_uid = arrayprice[5].d[0].sub_uid;
            } else {
                if (arrayprice[0].d[0].sub_uid) sub_uid = arrayprice[0].d[0].sub_uid;
                else if (arrayprice[5]) {
                    if (arrayprice[5].e === 4) {
                        if (arrayprice[5].d[0]) sub_uid = arrayprice[5].d[0].sub_uid;
                    }
                }
            }

            if (lastQuote === 0 && arrayprice[0].e === 1) lastQuote = arrayprice[0].d[0].q;
            if (arrayprice[0].d && arrayprice[0].d[0]) {
                if (lastQuote === arrayprice[0].d[0].close) {
                    duplicateCount++;
                } else {
                    lastQuote = arrayprice[0].d[0].close;
                    duplicateCount = 0;
                }
            }

            if (arrayprice[0].e === 1) {
                arrayprice = arrayprice[0].d[0];
                timestamp = arrayprice.t;
                test_time = new Date(timestamp * 1000);

                if (isConnected === true) {
                    newCandle.pair = arrayprice.p;
                    newCandle.time = +timestamp;
                    newCandle.open = +arrayprice.q;
                    newCandle.low = +arrayprice.q;
                    newCandle.high = +arrayprice.q;
                    newCandle.close = +arrayprice.q;
                } else if (isConnected === false) {
                    newCandle.barsize = +$size.value;
                    newCandle.data = [];
                    newCandle.pair = arrayprice.p;
                    let baseTime = timestamp - (timestamp % $size.value);
                    let basePrice = +arrayprice.q;
                    for (index = 0; index < 72; index++) {
                        newCandle.data.push({
                            pair: arrayprice.p,
                            time: baseTime - (index * $size.value),
                            open: basePrice,
                            low: basePrice,
                            high: basePrice,
                            close: basePrice,
                            tick: []
                        });
                    }
                }
            }
            main.processCandle(newCandle);
        }

        if (currentPlatform === 'Binary') {
            sub_bin = 'undefined';
            newCandle = {};
            let timestamp;

            if (lastQuote === 0 && arrayprice.tick) lastQuote = arrayprice.tick.quote;
            if (arrayprice.tick) {
                if (lastQuote === arrayprice.tick.quote) {
                    duplicateCount++;
                } else {
                    lastQuote = arrayprice.tick.quote;
                    duplicateCount = 0;
                }
            }

            if (arrayprice.tick) {
                arrayprice = arrayprice.tick;
                timestamp = arrayprice.epoch;

                if (okrugl_on === 1) {
                    let num = arrayprice.quote;
                    let KF = Math.pow(10, okrugl);
                    arrayprice.quote = Math.trunc(num * KF) / KF;
                }

                test_time = new Date(timestamp * 1000);
                glob_hour = test_time.getHours();
                glob_min = test_time.getMinutes();
                glob_sec = test_time.getSeconds();

                if (isConnected === true) {
                    newCandle.pair = arrayprice.symbol;
                    newCandle.time = +timestamp;
                    newCandle.open = +arrayprice.quote;
                    newCandle.low = +arrayprice.quote;
                    newCandle.high = +arrayprice.quote;
                    newCandle.close = +arrayprice.quote;
                } else if (isConnected === false) {
                    newCandle.barsize = +$size.value;
                    newCandle.data = [];
                    newCandle.pair = arrayprice.symbol;
                    let baseTime = timestamp - (timestamp % $size.value);
                    let basePrice = +arrayprice.quote;
                    for (index = 0; index < 72; index++) {
                        newCandle.data.push({
                            pair: arrayprice.symbol,
                            time: baseTime - (index * $size.value),
                            open: basePrice,
                            low: basePrice,
                            high: basePrice,
                            close: basePrice,
                            tick: []
                        });
                    }
                }
            }
            main.processCandle(newCandle);
        }

        if (currentPlatform === 'Binomo') {
            sub_uid = 'undefined';
            sub_bin = 0;
            newCandle = {};
            let timestamp;

            const binData0 = Array.isArray(arrayprice.data) && arrayprice.data[0] ? arrayprice.data[0] : null;
            if (lastQuote === 0 && binData0 && binData0.action) {
                if (binData0.action === 'subscribe') sub_bin = 123;
            }
            if (lastQuote === 0 && binData0 && Array.isArray(binData0.assets) && binData0.assets[0]) {
                lastQuote = binData0.assets[0].rate;
            }
            if (binData0 && Array.isArray(binData0.assets) && binData0.assets[0]) {
                if (lastQuote === binData0.assets[0].rate) {
                    duplicateCount++;
                } else {
                    lastQuote = binData0.assets[0].rate;
                    duplicateCount = 0;
                }
            }

            if (Array.isArray(arrayprice.errors) && arrayprice.errors[0]) {
                newCandle = { "servertime": 1234567890 };
            } else if (binData0 && Array.isArray(binData0.assets) && binData0.assets[0]) {
                arrayprice = binData0.assets[0];

                if (okrugl_on === 1) {
                    let num = arrayprice.rate;
                    let KF = Math.pow(10, okrugl);
                    arrayprice.rate = Math.trunc(num * KF) / KF;
                } else {
                    // SEM arredondamento automático — mantém valores ABSOLUTOS da Binomo.
                    // O rate vem como número float64 do JSON (15-17 dígitos de precisão).
                    // JavaScript preserva essa precisão em operações aritméticas.
                    // O profile usa agregação adaptativa por amplitude para criar níveis
                    // visualmente úteis (~20 níveis) sem perder informação crítica.
                    // Se o usuário quiser arredondar manualmente, deve ligar okrugl_on.
                }

                // provider_time: timestamp real do gerador Binomo (granularidade 200ms).
                // created_at era ceil(provider_time) ao segundo — causava viés de +0 a +1s
                // no agrupamento de candles e no cronômetro descendente.
                timestamp = String(Date.parse(arrayprice.provider_time));
                let tim_00 = Date.parse(arrayprice.provider_time);
                test_time = new Date(tim_00);
                glob_sec = test_time.getSeconds();
                glob_min = test_time.getMinutes();
                glob_hour = test_time.getHours();
                timestamp = Number(timestamp.substring(0, timestamp.length - 3));

                if (isConnected === true) {
                    newCandle.pair = arrayprice.ric;
                    newCandle.time = +timestamp;
                    newCandle.open = +arrayprice.rate;
                    newCandle.low = +arrayprice.rate;
                    newCandle.high = +arrayprice.rate;
                    newCandle.close = +arrayprice.rate;
                } else if (isConnected === false) {
                    newCandle.barsize = +$size.value;
                    newCandle.data = [];
                    newCandle.pair = arrayprice.ric;
                    let baseTime = timestamp - (timestamp % $size.value);
                    let basePrice = +arrayprice.rate;
                    for (index = 0; index < 72; index++) {
                        newCandle.data.push({
                            pair: arrayprice.ric,
                            time: baseTime - (index * $size.value),
                            open: basePrice,
                            low: basePrice,
                            high: basePrice,
                            close: basePrice,
                            tick: [] // Array vazio único para cada candle
                        });
                    }
                }
            }
            main.processCandle(newCandle);
        }
    };

    this.indi = function () {
        let length, i;
        if (!main.data) return;
        if (window.location.hostname.length !== currentHostname.length) return;

        const data = main.data.data;
        if (!data[0].tick) return;

        let periodValue = $period.value;
        // Profile lateral usa o mesmo bucket aggregation do footprint
        // para garantir que quando ha 1 vela os dois displays sejam identicos.
        // Calcula amplitude global (high/low de todos os ticks do periodo),
        // define bucketSize por TARGET_LEVELS=20 e agrupa os ticks.
        let priceList = [], maxCount = 0;
        {
            // 1. Coletar todos os ticks do periodo
            let allPrices = [];
            for (i = 0; i < periodValue; i++) {
                if (!data[i].tick) break;
                for (length = 0; length < data[i].tick.length; length++) {
                    allPrices.push(data[i].tick[length].close);
                }
            }
            if (allPrices.length > 0) {
                const tLevels = getTargetLevels();
                let buckets = {};

                if (tLevels === 0) {
                    // === MODO EXATO: TICK REAL SEM BUCKETS ===
                    let lastDirProfile = 'buy';
                    for (let k = 0; k < allPrices.length; k++) {
                        let p = allPrices[k];
                        let key = fmtPrice(p);
                        if (!buckets[key]) buckets[key] = { total: 0, buy: 0, sell: 0 };
                        buckets[key].total++;
                        if (k < allPrices.length - 1) {
                            // allPrices vai do mais novo para o mais antigo: k+1 é o tick anterior
                            if (p > allPrices[k + 1])      { buckets[key].buy++;  lastDirProfile = 'buy'; }
                            else if (p < allPrices[k + 1]) { buckets[key].sell++; lastDirProfile = 'sell'; }
                            else { if (lastDirProfile === 'buy') buckets[key].buy++; else buckets[key].sell++; } // Lee-Ready carry
                        }
                    }
                } else {
                    // === MODO BUCKETS PROPORCIONAIS ===
                    let gHigh = allPrices.reduce((a, b) => a > b ? a : b, allPrices[0]);
                    let gLow  = allPrices.reduce((a, b) => a < b ? a : b, allPrices[0]);
                    let amp   = gHigh - gLow || gHigh * 0.0001;
                    let bSize = amp / tLevels;
                    let mag   = Math.pow(10, Math.floor(Math.log10(bSize)));
                    bSize = Math.ceil(bSize / mag) * mag;
                    const bsExp = parseInt(bSize.toExponential().split('e')[1] || '0');
                    const dp    = Math.max(0, -bsExp + 1);

                    let lastDirProfileB = 'buy';
                    for (let k = 0; k < allPrices.length; k++) {
                        let p   = allPrices[k];
                        let bn  = parseFloat((Math.round(p / bSize) * bSize).toFixed(dp));
                        let key = fmtPrice(bn);
                        if (!buckets[key]) buckets[key] = { total: 0, buy: 0, sell: 0 };
                        buckets[key].total++;
                        if (k < allPrices.length - 1) {
                            // allPrices vai do mais novo para o mais antigo: k+1 é o tick anterior
                            if (p > allPrices[k + 1])      { buckets[key].buy++;  lastDirProfileB = 'buy'; }
                            else if (p < allPrices[k + 1]) { buckets[key].sell++; lastDirProfileB = 'sell'; }
                            else { if (lastDirProfileB === 'buy') buckets[key].buy++; else buckets[key].sell++; } // Lee-Ready carry
                        }
                    }
                }
                // 4. Montar priceList: [key, total, buy, sell]
                for (const [key, v] of Object.entries(buckets)) {
                    if (v.total > maxCount) maxCount = v.total;
                    priceList.push([key, v.total, v.buy, v.sell]);
                }
            }
        }

        let sortedData = priceList.filter(item => Number(item[0]) > 0).sort((a, b) => Number(b[0]) - Number(a[0]));

        ctx.clearRect(0, 0, vamodViewW(canvas), vamodViewH(canvas));
        // [GRID-1] uma grade so para footprint + velas + regua do DOM + overlay
        computePriceGrid(data, periodValue, details === 1);
        main.drawVerticalVolume(sortedData, maxCount);
        main.drawCandles(data);
        main.drawHorizontalVolume(data);
    };

    this.processCandle = function (candleData) {
        selectedPrice = 0;

        if (candleData.servertime) serverErrorCount++;

        if (candleData.time) {
            serverErrorCount = 0;
            const barSize = Math.max(1, Number(main.data.barsize) || 60);
            const currBucket = Math.floor(candleData.time / barSize);
            const headBucket = (main.data.data[0] && main.data.data[0].time)
                ? Math.floor(main.data.data[0].time / barSize)
                : -1;

            if (currBucket > headBucket && candleData.time > lastBarTime) {
                lastBarTime = currBucket * barSize;
                candleData.tick = [Object.assign({}, candleData)];
                main.data.data.unshift(candleData);
                // P2: limita array a 200 velas para evitar crescimento ilimitado em memória
                if (main.data.data.length > 200) main.data.data.length = 200;
                // P3: chave inclui par+barsize para evitar colisão com outros indicadores
                let lsKey = 'vamod_data_' + main.data.pair + '_' + main.data.barsize;
                try {
                    localStorage.setItem(lsKey, JSON.stringify(main.data));
                } catch (e) {
                    // Quota estourada: segue sem persistir; o tick não pode parar por isso.
                    console.warn('[VAMOD] localStorage cheio; snapshot não persistido.', e);
                }
            } else if (main.data.data[0]) {
                if (candleData.close) {
                    serverErrorCount = 0;
                    if (main.data.data[0].high < candleData.high) main.data.data[0].high = candleData.high;
                    if (main.data.data[0].low > candleData.low) main.data.data[0].low = candleData.low;
                    main.data.data[0].close = candleData.close;
                    document.getElementById('tikokrugl').setAttribute('value', main.data.data[0].close);
                    // Sempre adiciona o tick ao array — independente de o preço ter mudado.
                    // A condição anterior (close !== candleData.close) bloqueava ativos com
                    // ticks de preço repetido (ex: Z-CRYPTO IDX), impedindo a formação de barras.
                    if (!main.data.data[0].tick) {
                        main.data.data[0].tick = [];
                        main.data.data[0].tick.push(candleData);
                    } else {
                        main.data.data[0].tick.unshift(candleData);
                    }
                }
            }
            requestAnimationFrame(main.indi);
        } else {
            if (candleData.data) {
                if (!isConnected) {
                    // P3: chave inclui par+barsize (alinhado com o setItem acima)
                    let lsKey = 'vamod_data_' + candleData.pair + '_' + candleData.barsize;
                    const savedData = JSON.parse(localStorage.getItem(lsKey));
                    if (savedData) {
                        if (savedData.pair === candleData.pair && savedData.barsize === candleData.barsize) {
                            // Validação: dados salvos devem ter ticks para serem usáveis.
                            // Sem ticks, o indi() retorna imediatamente e o gráfico não aparece.
                            const hasUsableTicks = savedData.data && savedData.data[0] && savedData.data[0].tick && savedData.data[0].tick.length > 0;
                            main.data = hasUsableTicks ? savedData : candleData;
                        } else {
                            main.data = candleData;
                        }
                    } else {
                        main.data = candleData;
                    }
                    isConnected = true;
                }
            }
        }

        if (serverErrorCount > 2 || duplicateCount > 300) {
            const canvasHeight = vamodViewH(canvas);
            const canvasWidth = vamodViewW(canvas);
            ctx.clearRect(0, 0, canvasWidth, canvasHeight);
            ctx.strokeStyle = '#fff';
            ctx.font = ((canvasWidth / 100) * 4) + 'px Verdana';
            const msg = 'Cotações ' + $pair.textContent + ' indisponíveis';
            ctx.strokeText(msg, (canvasWidth / msg.length) * 4, canvasHeight / 2);
            lastQuote = 0;
            duplicateCount = 0;
            if (isVisible($preload)) {
                console.log('preload4');
                hideElement($preload, 'fade');
            }
        }
    };

    this.changePair = function () {
        isConnected = false;
        lastBarTime = 0;
        lastQuote = 0;
        duplicateCount = 0;
        if (window._vamod_dom_accum) window._vamod_dom_accum.clear();
        if (window._vamod_dom_current_snapshot) window._vamod_dom_current_snapshot.clear();
        if (window._vamod_dom_session_vp) window._vamod_dom_session_vp.clear();
        if (window._vamod_dom_heatmap) window._vamod_dom_heatmap.clear();
        if (window._vamod_dom_pres_acum) window._vamod_dom_pres_acum.clear();
        if (window._vamod_dom_abs_count) window._vamod_dom_abs_count.clear();
        if (window._vamod_dom_abs_prev) window._vamod_dom_abs_prev.clear();
        if (window._vamod_dom_manip_frames) window._vamod_dom_manip_frames.clear();
        if (window._vamod_dom_imb_memory) window._vamod_dom_imb_memory.clear();
        window._vamod_dom_hist = {};
        window._vamod_dom_step = null;
        window._vamod_dom_locked_center = null;
        window._vamod_dom_last_candle_key = null;
        let affValue = 0;
        if (savedSettings.aff) affValue = savedSettings.aff;

        const settings = {
            aff: affValue,
            pair: $pair.getAttribute('data-val'),
            period: $period.value,
            size: $size.value,
            date: savedSettings.date
        };

        serverErrorCount = 0;
        localStorage.setItem('dsav', JSON.stringify(settings));
        main.connectWebSocket($pair.getAttribute('data-val'), $size.value);
    };

    // Event listeners (Vanilla JS)
    $size.addEventListener('change', function () { main.changePair(); });

    $pair.addEventListener('click', function () {
        if ($divscrol.style.display === 'none' || !$divscrol.style.display) {
            blindToggle($divscrol);
        } else {
            blindToggle($divscrol);
        }
    });

    canvas.addEventListener('click', function () {
        if ($divscrol.style.display !== 'none' && $divscrol.style.display) {
            blindToggle($divscrol);
        }
    });

    document.querySelectorAll('.sels').forEach(function (el) {
        el.setAttribute('role', 'button');
        el.setAttribute('tabindex', '0');
        el.addEventListener('click', function (event) {
            event.stopPropagation();
            if (this.getAttribute('data-val') !== $pair.getAttribute('data-val')) {
                $pair.setAttribute('data-val', this.getAttribute('data-val'));
                $pair.innerHTML = this.innerHTML;
                main.changePair();
            }
            blindToggle($divscrol);
        });
        el.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                this.click();
            }
        });
    });

    $pair.setAttribute('role', 'button');
    $pair.setAttribute('tabindex', '0');
    $pair.setAttribute('aria-haspopup', 'listbox');
    $divscrol.setAttribute('role', 'listbox');
    $pair.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            blindToggle($divscrol);
        }
    });

    const menuLabels = {
        background: 'Fundo', color: 'Cores de Valorização',
        timer: 'Cronômetro Descendente', max_obj: 'Volume Máximo', poc: 'POC',
        strelki_check: 'Mostrar Setas', strelki_procent: 'Mostrar Pequenas Setas',
        blok_shema: 'Imagem de Padrões', max_obj_color: 'Cores no Volume Máximo',
        odinak: 'Buscar os Mesmos Valores', onetiksec_on: 'Um Tick por Segundo',
        fotoprint: 'Footprint', gorizontal: 'Período das Linhas', gorizontal_on: 'Linhas',
        okrugl: 'Casas Decimais', okrugl_on: 'Arredondar', obrez: 'Cortar Início',
        font: 'Fonte', font_size: 'Tamanho da Fonte', period: 'Período', size: 'Intervalo'
    };
    Object.entries(menuLabels).forEach(function ([elementId, label]) {
        const element = document.getElementById(elementId);
        if (element) element.setAttribute('aria-label', label);
    });

    $period.addEventListener('change', function () {
        if (this.value < 2) this.value = 2;
        if (this.value > 72) this.value = 72;

        let affValue = 0;
        if (savedSettings.aff) affValue = savedSettings.aff;

        const settings = {
            aff: affValue,
            pair: $pair.getAttribute('data-val'),
            period: $period.value,
            size: $size.value,
            date: savedSettings.date
        };
        localStorage.setItem('dsav', JSON.stringify(settings));
    });

    // Restaurar configurações salvas
    savedSettings = JSON.parse(localStorage.getItem('dsav'));
    let currentDate = new Date();
    currentDate = currentDate.getTime();

    if (savedSettings) {
        if (savedSettings.pair) {
            const savedPairElement = document.getElementById(savedSettings.pair.replace(/[/]/g, '_')) ||
                document.querySelector('.sels[data-val="' + savedSettings.pair + '"]');
            if (savedPairElement) {
                $pair.setAttribute('data-val', savedSettings.pair);
                $pair.innerHTML = savedPairElement.innerHTML;
            }
        }
        if (savedSettings.period) $period.value = savedSettings.period;
        if (savedSettings.size) {
            $size.options[2].removeAttribute('selected');
            document.getElementById(savedSettings.size).setAttribute('selected', 'selected');
        }
    } else {
        const defaultSettings = {
            aff: 'null',
            pair: $pair.value,
            period: $period.value,
            size: $size.value,
            date: currentDate
        };
        localStorage.setItem('dsav', JSON.stringify(defaultSettings));
        savedSettings = defaultSettings;
    }

    // Limpa chave legada 'data' de versões anteriores a 0.0.3.6 (sem limite de 200 velas)
    // evita QuotaExceededError em browsers com cache antigo
    try { localStorage.removeItem('data'); } catch (e) {}

    // Inicializar Menu uma vez e escutar mudanças
    Menu();
    document.getElementById('Menu').addEventListener('change', Menu);

    // Criar indicador de status WS visual
    const wsStatus = document.createElement('div');
    wsStatus.id = 'ws-status';
    wsStatus.title = 'Status da Conexão';
    wsStatus.style.cssText = 'position:absolute; right:520px; top:12px; width:10px; height:10px; border-radius:50%; background:#f54343; box-shadow:0 0 5px #f54343; z-index:100; transition:background 0.3s, box-shadow 0.3s;';
    document.querySelector('.divinp').appendChild(wsStatus);
    
    function updateWsStatus(status) {
        if (!document.getElementById('ws-status')) return;
        let color = '#f54343'; // vermelho (erro/fechado)
        if (status === 'connected') color = '#3afd60'; // verde
        if (status === 'connecting') color = '#ddff00'; // amarelo
        document.getElementById('ws-status').style.background = color;
        document.getElementById('ws-status').style.boxShadow = `0 0 5px ${color}`;
    }
    // Tornar função global para que `main.connectWebSocket` consiga acessá-la
    window.updateWsStatus = updateWsStatus;

    // Conectar ao WebSocket — só executado APÓS o login PIN (VAMOD_WS_SECRET preenchido).
    // Se o secret já estiver disponível (ex.: recarga com login anterior), conecta imediatamente.
    // Caso contrário, o script de login em Vamod_Garimpeiro_FK_trader.html dispara a conexão.
    if (VAMOD_WS_SECRET) {
        main.connectWebSocket(document.getElementById('pair').getAttribute('data-val'), document.getElementById('size').value);
    }

    // Expõe instância para o script de login (inline no HTML) disparar connectWebSocket após PIN
    window.vamodSign = main;
};

window.onload = function () {
    Sign();
};
