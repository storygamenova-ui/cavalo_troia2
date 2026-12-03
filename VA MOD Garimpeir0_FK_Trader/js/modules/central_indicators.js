/**
 * VA MOD Garimpeiro FK Trader - Módulo de Indicadores Centrais
 * Responsável por: Desenho geométrico das setas direcionais (ArrowDraw),
 * setas grandes centrais, taxa ao vivo com formatação dinâmica e mini-barra Press5 (OF-4).
 */

function ArrowDraw(context, direction, startX, startY, width, height, color, lineWidth, style) {
    let directionMultiplier;
    if (direction === 'up') directionMultiplier = 1;
    if (direction === 'down') directionMultiplier = -1;

    let fillMode;
    if (style === 'str') fillMode = 1;
    if (style === 'fill') fillMode = 2;

    context.beginPath();
    context.strokeStyle = color;
    context.fillStyle = color;
    context.lineWidth = lineWidth;

    let offsetX, offsetY;
    startX += width / 2;
    context.moveTo(startX, startY);

    offsetX = width / 2;
    offsetY = directionMultiplier * height / 2;
    context.lineTo(startX + offsetX, startY + offsetY);

    offsetX = width / 5;
    offsetY = directionMultiplier * height / 2;
    context.lineTo(startX + offsetX, startY + offsetY);

    offsetX = width / 5;
    offsetY = directionMultiplier * height;
    context.lineTo(startX + offsetX, startY + offsetY);

    offsetX = -width / 5;
    offsetY = directionMultiplier * height;
    context.lineTo(startX + offsetX, startY + offsetY);

    offsetX = -width / 5;
    offsetY = directionMultiplier * height / 2;
    context.lineTo(startX + offsetX, startY + offsetY);

    offsetX = -width / 2;
    offsetY = directionMultiplier * height / 2;
    context.lineTo(startX + offsetX, startY + offsetY);

    context.closePath();
    context.stroke();
    if (fillMode === 2) context.fill();
}

/**
 * Renderiza as Setas Grandes Centrais, a Taxa ao Vivo e a Mini-Barra Press5 (OF-4)
 */
function renderCentralIndicators(ctx, canvas, data, candleClose, color_text, strelki_procent, rash_up, rash_down, po_up) {
    const viewW = (typeof window.vamodViewW === 'function') ? window.vamodViewW(canvas) : (canvas.clientWidth || canvas.width);
    const viewH = (typeof window.vamodViewH === 'function') ? window.vamodViewH(canvas) : (canvas.clientHeight || canvas.height);
    const centerX = (viewW / 2);
    const centerY = (viewH / 10);
    const arrow_down_x = centerX;
    const arrow_down_y = centerY + 330;
    ctx.font = (window.ur_str_size || 14) + 'px Verdana';

    const liveClose = data[0].tick && data[0].tick.length > 0
        ? data[0].tick[0].close
        : candleClose;
    const closeFmt = typeof window.fmtPrice === 'function' ? window.fmtPrice(liveClose) : String(liveClose);

    // OF-4: Press5 — pressão dos últimos 5 ticks em tempo real
    let press5val = 0;
    if (data[0].tick && data[0].tick.length >= 2) {
        const last5 = data[0].tick.slice(0, Math.min(5, data[0].tick.length));
        for (let p = 0; p < last5.length - 1; p++) {
            if (last5[p].close > last5[p+1].close)      press5val++;
            else if (last5[p].close < last5[p+1].close) press5val--;
        }
    }

    // Mini barra de pressão: segmentos coloridos abaixo do preço
    {
        const barBaseX = centerX + 30;
        const barBaseY = arrow_down_y / 1.6 + 18;
        const segW = 10, segH = 6, segGap = 2;
        const totalSegs = 4; // range -4 a +4
        for (let s = -totalSegs; s <= totalSegs; s++) {
            const sx = barBaseX + (s + totalSegs) * (segW + segGap);
            const active = press5val >= 0 ? (s >= 0 && s <= press5val)
                                          : (s <= 0 && s >= press5val);
            ctx.fillStyle = active
                ? (press5val > 0 ? 'rgba(58,253,96,0.85)' : 'rgba(245,67,67,0.85)')
                : 'rgba(255,255,255,0.15)';
            ctx.fillRect(sx, barBaseY, segW, segH);
        }
        ctx.font = 'bold 10px Verdana';
        ctx.fillStyle = press5val > 0 ? '#3afd60' : press5val < 0 ? '#f54343' : '#ffffff';
        ctx.fillText((press5val > 0 ? '+' : '') + press5val,
            barBaseX + (totalSegs * 2 + 1) * (segW + segGap) + 4,
            barBaseY + segH);
    }

    if (color_text === '#d75c48') {
        ArrowDraw(ctx, 'up', centerX, centerY, 150, 150, 'green', 1, 'str');
        ArrowDraw(ctx, 'down', arrow_down_x, arrow_down_y, 150, 150, 'red', 1, 'fill');
        ctx.fillText(closeFmt, centerX + 30, arrow_down_y / 1.6);
        if (strelki_procent === 1) {
            ctx.fillStyle = '#fff';
            ctx.fillText(rash_down + '%', centerX + 50, arrow_down_y / po_up * 1.5);
            ctx.fillText(rash_up + '%', centerX + 50, arrow_down_y / po_up);
        }
    } else if (color_text === '#008f1d') {
        ArrowDraw(ctx, 'up', centerX, centerY, 150, 150, 'green', 1, 'fill');
        ArrowDraw(ctx, 'down', arrow_down_x, arrow_down_y, 150, 150, 'red', 1, 'str');
        ctx.fillText(closeFmt, centerX + 30, arrow_down_y / 1.6);
        if (strelki_procent === 1) {
            ctx.fillStyle = '#fff';
            ctx.fillText(rash_down + '%', centerX + 50, arrow_down_y / po_up * 1.5);
            ctx.fillText(rash_up + '%', centerX + 50, arrow_down_y / po_up);
        }
    } else if (color_text === '#ffffff') {
        ArrowDraw(ctx, 'up', centerX, centerY, 150, 150, 'green', 1, 'str');
        ArrowDraw(ctx, 'down', arrow_down_x, arrow_down_y, 150, 150, 'red', 1, 'str');
        ctx.fillText((closeFmt + ' fechou no vol. máx.'), centerX + 30, arrow_down_y / 1.6);
        if (strelki_procent === 1) {
            ctx.fillStyle = '#fff';
            ctx.fillText(rash_down + '%', centerX + 50, arrow_down_y / po_up * 1.5);
            ctx.fillText(rash_up + '%', centerX + 50, arrow_down_y / po_up);
        }
    }
}

window.ArrowDraw = ArrowDraw;
window.renderCentralIndicators = renderCentralIndicators;
