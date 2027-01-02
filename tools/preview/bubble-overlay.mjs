// The preview's speech bubbles (speech.mjs) on screen: page elements over the map, under the HUD, each over its
// speaker's head where the camera puts them, so they read over the night. Their looks are the `speech_looks` record's CSS;
// `look()` is the one the settings pick, and changing it restyles the bubbles already up. An element is made once when
// a bubble comes up and after that only moved, so with nobody talking it does nothing.

export function bubbleOverlay(engine, talk, looks, { view = () => document.getElementById('view'), look }) {
    const camera = engine.basement.camera, Z = talk.settings.size, up = new Map();
    const style = document.createElement('style'); style.textContent = looks.css.join('\n'); document.head.append(style);
    const layer = document.createElement('div'); layer.id = 'bubbles'; layer.setAttribute('aria-hidden', 'true');
    Object.assign(layer.style, { position: 'absolute', pointerEvents: 'none', overflow: 'hidden', display: 'none' });
    view().insertAdjacentElement('afterend', layer);
    let stopped = false;

    const part = (tag, name, text = '') => { const e = document.createElement(tag); e.className = name; e.textContent = text; return e; };
    function face(d, name) {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        svg.setAttribute('viewBox', '4 5 16 14'); svg.setAttribute('class', name); path.setAttribute('d', d); svg.append(path); return svg;
    }
    function make(b) {
        const root = part('div', `bb bb-${b.kind}`), body = part('div', 'bb-body');
        root.style.setProperty('--tone', b.color); root.style.setProperty('--halo', b.color + '59');
        if (b.emote) body.append(face(talk.path(b.emote), 'bb-face'), face(talk.path(b.emote), 'bb-face bb-mirror'));
        else {
            if (b.name) body.append(part('div', 'bb-name', b.name));
            const text = part('div', 'bb-text', b.text); text.dataset.text = b.text; body.append(text);
            // a long line wraps in two instead of stretching over the street
            if (b.text.length > 32) { root.classList.add('bb-long'); text.style.width = `${(b.text.length * .2725 + 2.5).toFixed(1)}em`; }
        }
        root.append(body, part('i', 'bb-tail')); layer.append(root); return root;
    }
    function frame() {
        if (stopped) return;
        requestAnimationFrame(frame);
        const now = talk.bubbles(), chosen = look();
        if (!now.length || chosen === 'off') { if (up.size) { up.clear(); layer.replaceChildren(); layer.style.display = 'none'; } return; }
        const canvas = view(), box = canvas.getBoundingClientRect(), host = canvas.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 };
        if (layer.previousElementSibling !== canvas && !layer.isConnected) canvas.insertAdjacentElement('afterend', layer);
        Object.assign(layer.style, { display: 'block', left: `${box.left - host.left}px`, top: `${box.top - host.top}px`, width: `${box.width}px`, height: `${box.height}px` });
        if (layer.className !== `bb-${chosen}`) layer.className = `bb-${chosen}`;
        const client = p => camera.worldToClient(p, box), a = client([0, 0]), b = client([1, 0]), unit = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const size = Math.min(Z.most, Math.max(Z.least, Z.text * unit));   // (it follows the zoom a little, never big)
        const seen = new Set(), placed = [];
        // Hers stays at her head; anyone whose words would lie over another's is lifted clear above it, and all keep inside the screen's sides.
        for (const bubble of now.sort((p, q) => !!q.emote - !!p.emote || p.id - q.id)) {
            seen.add(bubble.id);
            const root = up.get(bubble.id) ?? make(bubble); up.set(bubble.id, root);
            const measure = `${chosen} ${size.toFixed(2)}`;   // (measured only when it comes up, or its look or size changes)
            if (root.measured !== measure) { root.style.fontSize = `${size.toFixed(2)}px`; root.measured = measure; root.size = [root.offsetWidth, root.offsetHeight]; }
            const [w, h] = root.size, at = client(bubble.at);
            const x = w + 8 < box.width ? Math.min(box.width - w / 2 - 4, Math.max(w / 2 + 4, at[0] - box.left)) : at[0] - box.left;
            let y = at[1] - box.top - bubble.above * unit;
            for (let tries = 0; tries < placed.length; tries++) {
                const over = placed.find(q => Math.abs(q.x - x) < (q.w + w) / 2 && y > q.y - q.h - 2 && y - h < q.y + 2);
                if (!over) break; y = over.y - over.h - 3;
            }
            placed.push({ x, y, w, h });
            root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%) scale(${bubble.scale.toFixed(3)})`;
        }
        for (const [id, root] of up) if (!seen.has(id)) { root.remove(); up.delete(id); }
    }
    requestAnimationFrame(frame);
    return { layer, stop() { stopped = true; layer.remove(); style.remove(); } };
}
