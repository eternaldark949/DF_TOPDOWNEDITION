// The Zib app's map: the city's own streets (map-art.mjs, as the minimap draws them), its stops as the map's marks, and
// the way there, gold where the cab has been. It draws only when
// something on it moved.
import { PALETTE, line, paintChart } from './map-art.mjs';
import { markIcon, markSvg, symbol } from './map.mjs';

const PIN = { shape: 'pin', color: PALETTE.gold, glyph: [{ d: 'M16 12 A4 4 0 1 1 8 12 A4 4 0 1 1 16 12 Z', fill: true }] };   // (her own pin)
const TAP = 26;         // CSS px round a mark's middle that a tap picks it
const PAD = [30, 44, 30, 26];   // left, top, right, bottom: room for the marks, which stand up from their place
const markOf = (registry, name) => name === 'pin' || !name ? PIN : registry.getResource('map_ui:mark_' + name);

/** `icon(mark)` for the ride list: the mark's picture as an image address. */
export function rideIcons(registry) {
    const made = new Map();
    return name => {
        if (!made.has(name)) made.set(name, 'data:image/svg+xml,' + encodeURIComponent(markSvg(markOf(registry, name)).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')));
        return made.get(name);
    };
}

/** The part of `points` up to `share` of its length. */
export function travelled(points, share) {
    const lengths = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
    let left = lengths.reduce((a, b) => a + b, 0) * share; const out = [points[0]];
    for (let i = 0; i < lengths.length; i++) {
        if (left <= lengths[i]) { const k = lengths[i] ? left / lengths[i] : 0; out.push(points[i].map((v, a) => v + (points[i + 1][a] - v) * k)); break; }
        out.push(points[i + 1]); left -= lengths[i];
    }
    return out;
}

export function mountZibMap({ engine, guidance, rides, player }) {
    const { ui } = engine, assets = engine.directory.assets, screen = 'phone.zib';
    const streets = globalThis.document.createElement('canvas');   // (the city, drawn once for a size)
    let canvas = null, drawn = '', painted = '', place = null, bounds = null, step = '';
    const node = id => ui.root.querySelector(`[data-ui="${screen}"] [data-ui-item="${id}"]`);

    // The stops and her, framed in what the app's panel leaves of the screen (beside it, or above it on a tall one).
    function framing(w, h, stops) {
        const box = canvas.getBoundingClientRect(), panel = node('frame').getBoundingClientRect(), beside = panel.width < box.width * .7;
        const k0 = w / box.width || 1;   // (the app may be mid-way through opening, drawn smaller than it will be)
        const free = beside ? [0, 0, Math.max(80, (panel.left - box.left) * k0), h] : [0, 0, w, Math.max(80, (panel.top - box.top) * k0)];
        // (what it frames is settled as it opens, so the map holds still while she rides across it)
        if (!bounds) { const at = [...stops.map(s => s.at), [...player.position]], xs = at.map(p => p[0]), ys = at.map(p => p[1]); bounds = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]; }
        const [l, r, t, b] = bounds;
        const width = free[2] - PAD[0] - PAD[2], height = free[3] - PAD[1] - PAD[3], k = Math.min(width / (r - l), height / (b - t));
        return { k, origin: [PAD[0] + (width - (r - l) * k) / 2 - l * k, PAD[1] + (height - (b - t) * k) / 2 - t * k] };
    }
    function draw(view) {
        const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
        const dpr = Math.min(2, globalThis.devicePixelRatio || 1), panel = node('frame'), map = guidance.map(guidance.current);
        const key = [w, h, dpr, panel.offsetLeft, panel.offsetTop, view.revision, view.share.toFixed(3), ...player.position.map(v => Math.round(v / 30))].join();
        if (key === drawn) return;
        const { k, origin } = place = framing(w, h, view.stops), city = [w, h, dpr, k, ...origin].join();
        const to = p => p.map((v, i) => v * k + origin[i]);
        if (city !== painted) {
            streets.width = canvas.width = Math.round(w * dpr); streets.height = canvas.height = Math.round(h * dpr);
            const c = streets.getContext('2d'); c.scale(dpr, dpr); c.fillStyle = PALETTE.base; c.fillRect(0, 0, w, h);
            c.translate(...origin); c.scale(k, k);
            paintChart(c, map, [], { assets, unit: 1 / k, compact: true });
            painted = city;
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(streets, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineJoin = ctx.lineCap = 'round';
        const target = view.stops.find(s => s.id === view.chosen);
        // The rest of the city steps back once she has somewhere to go.
        if (target) {
            ctx.fillStyle = 'rgba(10, 4, 20, .5)'; ctx.fillRect(0, 0, w, h);
            const [x, y] = to(target.at), glow = ctx.createRadialGradient(x, y, 0, x, y, 110);
            glow.addColorStop(0, 'rgba(139, 61, 255, .55)'); glow.addColorStop(1, 'rgba(74, 26, 138, 0)');
            ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
        }
        const way = (points, color, width) => { ctx.beginPath(); line(ctx, points.map(to)); ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(); };
        if (view.route?.length > 1) {
            way(view.route, PALETTE.base, 10); way(view.route, '#9a55f5', 6);
            if (view.riding && view.share > 0) { const past = travelled(view.route, view.share); way(past, '#ffb525', 6); way(past, '#fff5ac', 2.2); }
        }
        for (const stop of view.stops) {
            if (stop === target) continue;
            ctx.globalAlpha = target ? .45 : stop.short ? .4 : 1;
            markIcon(ctx, markOf(assets, stop.mark), to(stop.at));
        }
        ctx.globalAlpha = 1;
        if (target) markIcon(ctx, markOf(assets, target.mark), to(target.at), 46);
        symbol(ctx, 'you', to(player.position), player.rotation, 1.2);
        drawn = key;
    }
    globalThis.previewZibMap = { at: p => place && p.map((v, i) => v * place.k + place.origin[i]) };   // (where a place is on it, for the preview's tests)
    ui.on('open', ({ screen: name }) => {
        if (name !== screen) return;
        canvas = globalThis.document.createElement('canvas'); canvas.setAttribute('aria-label', 'Map of the stops'); node('map').append(canvas); drawn = painted = ''; bounds = null; step = '';
        canvas.addEventListener('click', event => {
            const view = rides.view; if (view.riding || !place) return;
            const box = canvas.getBoundingClientRect(), p = [event.clientX - box.left, event.clientY - box.top];
            // (a mark stands above its place: its middle is some 18 px up)
            const near = view.stops.map(s => { const [x, y] = previewZibMap.at(s.at); return { s, d: Math.hypot(x - p[0], y - 18 - p[1]) }; }).filter(n => n.d < TAP).sort((a, b) => a.d - b.d)[0];
            if (near) rides.pick(near.s.id);
        });
    });
    ui.on('close', ({ screen: name }) => { if (name === screen) canvas = null; });
    engine.registerSystem('zib_map', { render() {
        if (!canvas || !guidance.current) return;
        const view = rides.view;
        // Each page starts on the thing it is for (its rows are on the screen a frame after the page changes).
        const first = view.riding ? (node('skip')?.hidden ? 'leave' : 'skip') : view.chosen ? 'go' : 'stops.0';
        if (first !== step && node(first) && ui.focus(first, screen)) step = first;
        if (view.map_open && view.stops.length) draw(view);
    } });
}
