// ==UserScript==
// @name         VAMOD Ghost Sniper (Binomo Stealth Clicker)
// @namespace    http://tampermonkey.net/
// @version      1.3.0
// @description  Execução física de ordens com simulação humana de mouse (Curvas de Bézier, Jitter e Eventos isTrusted)
// @author       Axion
// @match        https://binomo.com/*
// @match        https://*.binomo.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @connect      127.0.0.1
// @connect      localhost
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    console.log('%c[VAMOD GHOST SNIPER] Tampermonkey carregado na Binomo!', 'color: #3afd60; font-weight: bold; font-size: 14px; background: #061218; padding: 4px 8px; border-radius: 4px;');

    let currentMouseX = window.innerWidth / 2;
    let currentMouseY = window.innerHeight / 2;
    let lastExecutedSignalId = null;
    let isExecuting = false;
    let badgeEl = null;

    const EXECUTED_SIGNALS_KEY = 'vamod_executed_signals_v1';

    function wasSignalExecuted(signalId) {
        try {
            const executed = JSON.parse(localStorage.getItem(EXECUTED_SIGNALS_KEY) || '{}');
            return Boolean(executed[signalId]);
        } catch (e) {
            return false;
        }
    }

    function markSignalExecuted(signalId, status) {
        try {
            const executed = JSON.parse(localStorage.getItem(EXECUTED_SIGNALS_KEY) || '{}');
            executed[signalId] = {
                status: status,
                at: new Date().toISOString()
            };
            localStorage.setItem(EXECUTED_SIGNALS_KEY, JSON.stringify(executed));
        } catch (e) {}
    }

    // Rastreia o mouse real para trajetórias orgânicas
    window.addEventListener('mousemove', (e) => {
        currentMouseX = e.clientX;
        currentMouseY = e.clientY;
    }, { passive: true });

    // =========================================================================
    // BADGE VISUAL FLUTUANTE NA BINOMO
    // =========================================================================
    function createOrUpdateBadge(status, text) {
        if (!badgeEl) {
            badgeEl = document.getElementById('vamod-stealth-badge') || document.getElementById('vamod-badge');
            if (!badgeEl) {
                badgeEl = document.createElement('div');
                badgeEl.id = 'vamod-stealth-badge';
                badgeEl.style.position = 'fixed';
                badgeEl.style.bottom = '16px';
                badgeEl.style.left = '16px';
                badgeEl.style.zIndex = '999999999';
                badgeEl.style.padding = '8px 14px';
                badgeEl.style.borderRadius = '6px';
                badgeEl.style.fontFamily = 'monospace, sans-serif';
                badgeEl.style.fontSize = '12px';
                badgeEl.style.fontWeight = 'bold';
                badgeEl.style.boxShadow = '0 4px 16px rgba(0,0,0,0.6)';
                badgeEl.style.pointerEvents = 'none';
                badgeEl.style.transition = 'all 0.3s ease';
                document.body.appendChild(badgeEl);
            }
        }

        if (status === 'connected') {
            badgeEl.style.background = 'rgba(6, 24, 14, 0.95)';
            badgeEl.style.color = '#3afd60';
            badgeEl.style.border = '1.5px solid #3afd60';
            badgeEl.textContent = text || '🟢 VAMOD SNIPER ATIVO';
        } else if (status === 'connecting') {
            badgeEl.style.background = 'rgba(28, 24, 6, 0.95)';
            badgeEl.style.color = '#fbbf24';
            badgeEl.style.border = '1.5px solid #fbbf24';
            badgeEl.textContent = text || '🟡 VAMOD (CONECTANDO...)';
        } else {
            badgeEl.style.background = 'rgba(28, 6, 6, 0.95)';
            badgeEl.style.color = '#ef4444';
            badgeEl.style.border = '1.5px solid #ef4444';
            badgeEl.textContent = text || '🔴 VAMOD DESCONECTADO';
        }
    }

    createOrUpdateBadge('connecting', '🟡 VAMOD SNIPER (CONECTANDO)');

    // =========================================================================
    // SELETORES RESILIENTES E CIRÚRGICOS DOS BOTÕES DA BINOMO (vui-icon 2026)
    // =========================================================================
    function getCallButton() {
        // 1. O seletor definitivo da Binomo Angular 2026: vui-icon com name="up_filled"
        const icon = document.querySelector('vui-icon[name="up_filled"]') ||
                     document.querySelector('vui-icon[name*="up"]');
        if (icon) {
            const btn = icon.closest('button');
            if (btn) return btn;
        }

        // 2. Atributos data-qa / data-test legados
        let btn = document.querySelector('button[data-qa="deal-button-up"]') ||
                  document.querySelector('button.qa-DealButton-up') ||
                  document.querySelector('button[data-test="deal-button-up"]') ||
                  document.querySelector('button[class*="deal-button_up"]');
        if (btn) return btn;

        // 3. Fallback: Botão na lateral direita com cor verde esmeralda
        const allButtons = Array.from(document.querySelectorAll('button'));
        for (const b of allButtons) {
            const r = b.getBoundingClientRect();
            if (r.right > window.innerWidth - 250 && r.height >= 38 && r.height <= 70) {
                const bg = window.getComputedStyle(b).backgroundColor;
                if (bg.includes('0, 185') || bg.includes('38, 166') || bg.includes('18, 183') || bg.includes('34, 197')) return b;
            }
        }
        return null;
    }

    function getPutButton() {
        // 1. O seletor definitivo da Binomo Angular 2026: vui-icon com name="down_filled"
        const icon = document.querySelector('vui-icon[name="down_filled"]') ||
                     document.querySelector('vui-icon[name*="down"]');
        if (icon) {
            const btn = icon.closest('button');
            if (btn) return btn;
        }

        // 2. Atributos data-qa / data-test legados
        let btn = document.querySelector('button[data-qa="deal-button-down"]') ||
                  document.querySelector('button.qa-DealButton-down') ||
                  document.querySelector('button[data-test="deal-button-down"]') ||
                  document.querySelector('button[class*="deal-button_down"]');
        if (btn) return btn;

        // 3. Fallback: Botão na lateral direita com cor vermelha
        const allButtons = Array.from(document.querySelectorAll('button'));
        for (const b of allButtons) {
            const r = b.getBoundingClientRect();
            if (r.right > window.innerWidth - 250 && r.height >= 38 && r.height <= 70) {
                const bg = window.getComputedStyle(b).backgroundColor;
                if (bg.includes('242, 78') || bg.includes('239, 83') || bg.includes('220, 38') || bg.includes('239, 68')) return b;
            }
        }
        return null;
    }

    // =========================================================================
    // SIMULADOR HUMANO DE MOUSE
    // =========================================================================
    function simulateHumanClick(button, onComplete) {
        if (!button) {
            if (onComplete) onComplete(false);
            return;
        }

        const rect = button.getBoundingClientRect();
        const targetX = rect.left + 15 + Math.random() * Math.max(10, rect.width - 30);
        const targetY = rect.top + 10 + Math.random() * Math.max(10, rect.height - 20);

        const startX = currentMouseX;
        const startY = currentMouseY;

        const ctrlX = (startX + targetX) / 2 + (Math.random() - 0.5) * 80;
        const ctrlY = (startY + targetY) / 2 + (Math.random() - 0.5) * 80;

        const totalSteps = Math.floor(7 + Math.random() * 5);
        let currentStep = 0;

        function step() {
            currentStep++;
            const t = currentStep / totalSteps;

            const bx = Math.pow(1 - t, 2) * startX + 2 * (1 - t) * t * ctrlX + Math.pow(t, 2) * targetX;
            const by = Math.pow(1 - t, 2) * startY + 2 * (1 - t) * t * ctrlY + Math.pow(t, 2) * targetY;

            const x = bx + (Math.random() - 0.5) * 2;
            const y = by + (Math.random() - 0.5) * 2;

            currentMouseX = x;
            currentMouseY = y;

            const win = (typeof unsafeWindow !== 'undefined') ? unsafeWindow : window;
            try {
                win.dispatchEvent(new MouseEvent('mousemove', {
                    bubbles: true,
                    cancelable: true,
                    clientX: x,
                    clientY: y
                }));
            } catch (e) {}

            if (currentStep < totalSteps) {
                setTimeout(step, Math.floor(8 + Math.random() * 10));
            } else {
                triggerPhysicalClick(button, targetX, targetY, onComplete);
            }
        }

        step();
    }

    function triggerPhysicalClick(button, x, y, onComplete) {
        const mouseOpts = {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            button: 0
        };

        try {
            button.dispatchEvent(new PointerEvent('pointerover', mouseOpts));
            button.dispatchEvent(new PointerEvent('pointerenter', mouseOpts));
            button.dispatchEvent(new MouseEvent('mouseover', mouseOpts));

            button.dispatchEvent(new PointerEvent('pointerdown', mouseOpts));
            button.dispatchEvent(new MouseEvent('mousedown', mouseOpts));
        } catch (e) {}

        const holdTime = Math.floor(60 + Math.random() * 40);
        setTimeout(() => {
            try {
                button.dispatchEvent(new PointerEvent('pointerup', mouseOpts));
                button.dispatchEvent(new MouseEvent('mouseup', mouseOpts));
                button.dispatchEvent(new MouseEvent('click', mouseOpts));
            } catch (e) {
                try {
                    button.click();
                } catch (err) {}
            }

            console.log('%c[GHOST SNIPER] Clique disparado com sucesso na Binomo!', 'color: #3afd60; font-weight: bold;');
            if (onComplete) onComplete(true);
        }, holdTime);
    }

    // =========================================================================
    // COMUNICAÇÃO IMUNE A BLOQUEIOS (GM_xmlhttpRequest do Tampermonkey)
    // =========================================================================
    function _getGmRequest() {
        if (typeof GM_xmlhttpRequest !== 'undefined') return GM_xmlhttpRequest;
        if (typeof GM !== 'undefined' && GM.xmlHttpRequest) return GM.xmlHttpRequest;
        return null;
    }

    function httpGet(url, cbOk, cbErr) {
        const fn = _getGmRequest();

        if (fn) {
            fn({
                method: 'GET',
                url: url,
                headers: { 'Accept': 'application/json' },
                timeout: 1000,
                onload: function(r) {
                    try {
                        const json = JSON.parse(r.responseText);
                        cbOk(json);
                    } catch (e) {
                        cbErr(e);
                    }
                },
                onerror: cbErr,
                ontimeout: cbErr
            });
        } else {
            fetch(url).then(r => r.json()).then(cbOk).catch(cbErr);
        }
    }

    function httpPost(url, data) {
        const fn = _getGmRequest();

        if (fn) {
            fn({
                method: 'POST',
                url: url,
                headers: { 'Content-Type': 'application/json' },
                data: JSON.stringify(data),
                timeout: 2000
            });
        } else {
            fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(data)
            }).catch(() => {});
        }
    }

    // =========================================================================
    // AUTORIZAÇÃO DE EXECUÇÃO (Fase 1 — Segurança)
    // =========================================================================
    function authorizeSignal(sig, onAllowed, onBlocked) {
        httpGet(
            'http://127.0.0.1:8888/api/execution/authorize?signal_id=' +
            encodeURIComponent(sig.id) + '&t=' + Date.now(),
            function(res) {
                if (res && res.ok && res.allowed === true) {
                    onAllowed();
                } else {
                    const reason = (res && res.reason) || 'bloqueado_pelo_risco';
                    console.warn('[GHOST SNIPER] Execução bloqueada:', reason);
                    createOrUpdateBadge('disconnected', '⛔ BLOQUEADO: ' + reason);
                    httpPost('http://127.0.0.1:8888/api/signal/ack', {
                        signal_id: sig.id,
                        status: 'blocked',
                        reason: reason
                    });
                    if (onBlocked) onBlocked(reason);
                }
            },
            function() {
                createOrUpdateBadge('disconnected', '⛔ SEM AUTORIZAÇÃO');
                if (onBlocked) onBlocked('servidor_indisponivel');
            }
        );
    }

    function pollVamodSignal() {
        httpGet('http://127.0.0.1:8888/api/signal/latest?t=' + Date.now(), function(res) {
            createOrUpdateBadge('connected', '🟢 VAMOD SNIPER ATIVO');
            if (res && res.ok && res.signal) {
                const sig = res.signal;
                // Filtro de confluencia: ignora sinais solo (sem confluencia)
                if (sig.has_confluence === false) {
                    lastExecutedSignalId = sig.id;
                    return;
                }
                if (!wasSignalExecuted(sig.id) && !isExecuting) {
                    lastExecutedSignalId = sig.id;
                    markSignalExecuted(sig.id, 'authorizing');
                    authorizeSignal(sig, function() {
                        markSignalExecuted(sig.id, 'executing');
                        executeSignal(sig);
                    }, function(reason) {
                        markSignalExecuted(sig.id, 'blocked:' + reason);
                    });
                }
            }
        }, function(err) {
            createOrUpdateBadge('disconnected', '🔴 VAMOD DESCONECTADO');
        });
    }

    function executeSignal(sig) {
        isExecuting = true;
        const reactionJitter = Math.floor(180 + Math.random() * 150);
        console.log(`%c[GHOST SNIPER] DISPARO: ${sig.direction} (Score: ${sig.score}%). Reação: ${reactionJitter}ms`, 'color: #fbbf24; font-weight: bold;');

        createOrUpdateBadge('connected', `⚡ EXECUTANDO: ${sig.direction}...`);

        setTimeout(() => {
            const btn = sig.direction === 'CALL' ? getCallButton() : getPutButton();
            if (!btn) {
                console.warn('[GHOST SNIPER] Botão não encontrado:', sig.direction);
                isExecuting = false;
                createOrUpdateBadge('connected', '🟢 VAMOD SNIPER ATIVO');
                return;
            }

            simulateHumanClick(btn, (success) => {
                isExecuting = false;
                createOrUpdateBadge('connected', `✅ EXECUTADO: ${sig.direction}!`);
                setTimeout(() => {
                    createOrUpdateBadge('connected', '🟢 VAMOD SNIPER ATIVO');
                }, 3000);

                if (success) {
                    httpPost('http://127.0.0.1:8888/api/signal/ack', {
                        signal_id: sig.id,
                        status: 'click_sent',
                        delay_ms: reactionJitter
                    });
                }
            });
        }, reactionJitter);
    }

    // Polling contínuo e ultrarrápido (150ms) usando privilégios da extensão Tampermonkey
    setInterval(pollVamodSignal, 150);
    pollVamodSignal();
})();
