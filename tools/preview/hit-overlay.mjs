// The preview's hit feedback on screen: the game's floating numbers and foes' health bars (hit-feedback.mjs) drawn on a
// canvas of their own over the map's, each frame, where the camera puts them, so they read over the night as classic's
// did (it drew them after its darkness). Sizes are world units, so they grow and shrink with the zoom as the map does.

export function hitOverlay(engine, feedback, { view = () => document.getElementById('view'), font = 'Orbitron, sans-serif' } = {}) {
    const camera = engine.basement.camera;
    const canvas = document.createElement('canvas');
    canvas.id = 'hits'; canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { position: 'absolute', pointerEvents: 'none', left: '0', top: '0', display: 'none' });   // (shown while it has something to draw)
    view().insertAdjacentElement('afterend', canvas);
    const ctx = canvas.getContext('2d');
    let stopped = false, drawn = false;

    function frame() {
        if (stopped) return;
        requestAnimationFrame(frame);
        const numbers = feedback.numbers(), bars = feedback.bars();
        if (!numbers.length && !bars.length) { if (drawn) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); canvas.style.display = 'none'; drawn = false; } return; }
        // (laid exactly over the map's canvas, at the screen's pixel ratio; looked up each time, as a switch of renderer puts a new one on the page)
        const map = view(), box = map.getBoundingClientRect(), host = map.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 }, ratio = devicePixelRatio || 1;
        const w = Math.round(box.width * ratio), h = Math.round(box.height * ratio);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        Object.assign(canvas.style, { display: 'block', left: `${box.left - host.left}px`, top: `${box.top - host.top}px`, width: `${box.width}px`, height: `${box.height}px` });
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
        const client = p => camera.worldToClient(p, box), origin = client([0, 0]), unit = Math.hypot(client([1, 0])[0] - origin[0], client([1, 0])[1] - origin[1]);
        ctx.setTransform(ratio, 0, 0, ratio, -box.left * ratio, -box.top * ratio);
        for (const bar of bars) {
            const [x, y] = client(bar.at), bw = bar.width * unit, bh = bar.height * unit;
            ctx.globalAlpha = bar.alpha;
            ctx.fillStyle = bar.back; ctx.fillRect(x, y, bw, bh);
            ctx.fillStyle = bar.color; ctx.fillRect(x, y, bw * bar.share, bh);
            if (bar.name) {
                ctx.font = `italic ${Math.max(7, 9 * unit)}px Georgia, serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
                ctx.fillStyle = 'rgba(0, 0, 0, 0.7)'; ctx.fillText(bar.name, x + bw / 2 + .5 * unit, y - 4.5 * unit);
                ctx.fillStyle = bar.name_color; ctx.fillText(bar.name, x + bw / 2, y - 5 * unit);
            }
        }
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
        for (const n of numbers) {
            const [x, y] = client(n.at), size = Math.max(6, n.size * unit);
            ctx.globalAlpha = Math.max(0, n.alpha);
            ctx.font = `bold ${size.toFixed(1)}px ${font}`;
            ctx.lineWidth = (n.crit ? 4 : 3) * Math.min(1.5, unit); ctx.strokeStyle = n.outline; ctx.strokeText(n.text, x, y);
            ctx.fillStyle = n.color; ctx.fillText(n.text, x, y);
        }
        ctx.globalAlpha = 1;
        drawn = true;
    }
    requestAnimationFrame(frame);
    return { canvas, stop() { stopped = true; canvas.remove(); } };
}
