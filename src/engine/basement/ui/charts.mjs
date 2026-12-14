// ===== LV0 BASEMENT =====
// One column per sample, newest on the right. The caller chooses units and colours.
export function drawSparkline(canvas, def, samples) {
    const ctx = canvas.getContext('2d'), { width, height } = canvas;
    const min = def.min ?? 0, scale = height / (def.max - min);
    ctx.clearRect(0, 0, width, height);
    if (!Array.isArray(samples)) return;
    let x = width;
    for (let i = samples.length - 1; i >= 0 && x > 0; i--) {
        const sample = samples[i], value = sample?.value ?? sample;
        x -= 2;
        if (!Number.isFinite(value)) continue;
        ctx.fillStyle = sample.color ?? '#fff';
        ctx.fillRect(x, height, 2, -Math.max(1, Math.round((value - min) * scale)));
    }
}

// The columns are display data, not interactive items. Reuse each row when a
// value changes or the order shifts, preserving the scroll position.
export function drawBars(el, rows) {
    const count = Array.isArray(rows) ? rows.length : 0;
    while (el.children.length > count) el.lastElementChild.remove();
    for (let i = 0; i < count; i++) {
        const { group = '', label = '', text, value } = rows[i];
        let row = el.children[i];
        if (!row) {
            row = el.ownerDocument.createElement('div');
            row.className = 'ui-chart-row';
            row.innerHTML = '<span><span class="ui-chart-group"></span> <span class="ui-chart-label"></span></span>'
                + '<span class="ui-chart-value"></span><span class="ui-bar"><span class="ui-fill"></span></span>';
            el.append(row);
        }
        const [name, amount, bar] = row.children;
        if (name.firstElementChild.textContent !== group) name.firstElementChild.textContent = group;
        if (name.lastElementChild.textContent !== label) name.lastElementChild.textContent = label;
        const shown = String(text ?? value);
        if (amount.textContent !== shown) amount.textContent = shown;
        bar.firstElementChild.style.width = Math.min(1, Math.max(0, Number(value) || 0)) * 100 + '%';
    }
}
