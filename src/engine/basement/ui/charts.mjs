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

// Keep each disclosure with its data id when live values change the ranking.
// The browser owns open/closed state, keyboard activation and accessibility.
export function drawBars(el, rows) {
    const previous = new Map(Array.from(el.children, item => [item.dataset.row, item]));
    const count = Array.isArray(rows) ? rows.length : 0;
    for (let i = 0; i < count; i++) {
        const { id, group = '', label = '', text, value, children } = rows[i];
        const nested = Array.isArray(children) && children.length > 0;
        const key = String(id ?? i);
        let item = previous.get(key);
        if (item && (item.tagName === 'DETAILS') !== nested) {
            item.remove();
            item = null;
        }
        previous.delete(key);
        if (!item) {
            const doc = el.ownerDocument;
            item = doc.createElement(nested ? 'details' : 'div');
            item.dataset.row = key;
            if (nested) item.append(doc.createElement('summary'), doc.createElement('div'));
            const row = nested ? item.firstElementChild : item;
            row.className = 'ui-chart-row';
            row.innerHTML = '<span><span class="ui-chart-group"></span> <span class="ui-chart-label"></span></span>'
                + '<span class="ui-chart-value"></span><span class="ui-bar"><span class="ui-fill"></span></span>';
        }
        if (item !== el.children[i]) {
            const before = el.children[i] ?? null;
            if (el.moveBefore && item.parentNode) el.moveBefore(item, before);
            else el.insertBefore(item, before);
        }
        const row = nested ? item.firstElementChild : item;
        const [name, amount, bar] = row.children;
        if (name.firstElementChild.textContent !== group) name.firstElementChild.textContent = group;
        if (name.lastElementChild.textContent !== label) name.lastElementChild.textContent = label;
        const shown = String(text ?? value);
        if (amount.textContent !== shown) amount.textContent = shown;
        bar.firstElementChild.style.width = Math.min(1, Math.max(0, Number(value) || 0)) * 100 + '%';
        if (nested) drawBars(item.lastElementChild, children);
    }
    for (const item of previous.values()) item.remove();
}
