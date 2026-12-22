// The Zib app's map: the city's own streets and buildings in polished gold on plum, its stops as jewels cut to the map's
// marks, and the way there, gold where the cab has been. It draws only when
// something on it moved.
import { PALETTE, cityPlan, line, paintRoute } from './map-art.mjs';
import { MARK_SHAPES, path2d, symbol } from './map.mjs';

const PIN = { shape: 'pin', color: PALETTE.gold, glyph: [{ d: 'M16 12 A4 4 0 1 1 8 12 A4 4 0 1 1 16 12 Z', fill: true }] };   // (her own pin)
const TAP = 26;         // CSS px round a mark's middle that a tap picks it
const PAD = [30, 44, 30, 26];   // left, top, right, bottom: room for the marks, which stand up from their place
const markOf = (registry, name) => name === 'pin' || !name ? PIN : registry.getResource('map_ui:mark_' + name);

// ---- jewels: a mark as a cut stone in a gold setting, lit from the upper left ----
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const blend = (hex, to, k) => 'rgb(' + rgb(hex).map((v, i) => Math.round(v + (to[i] - v) * k)).join() + ')';
const stone = color => [[0, blend(color, [255, 255, 255], .45)], [.42, blend(color, [20, 4, 42], .3)], [1, blend(color, [14, 3, 30], .8)]];
const SETTING = [[0, '#fff6d2'], [.35, '#e9b454'], [.65, '#8c5a1f'], [1, '#ffe3a1']];
const SHINE = { pin: 'M10 17 A10.5 10.5 0 0 1 30 17 Q20 12 10 17 Z', diamond: 'M20 7 L31 18 Q20 13 9 18 Z', badge: 'M10.500 18 A9.800 9.800 0 0 1 29.500 18 Q20 13.500 10.500 18 Z' };
const shapeOf = mark => mark.shape in SHINE ? mark.shape : 'pin';
function jewel(ctx, mark, [x, y], height) {
    const name = shapeOf(mark), shape = MARK_SHAPES[name], k = height / 48, [gx, gy, gs] = shape.glyph, ramp = (stops, ...box) => { const g = ctx.createLinearGradient(...box); for (const [at, color] of stops) g.addColorStop(at, color); return g; };
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.translate(-shape.anchor[0], -shape.anchor[1]);
    ctx.shadowColor = 'rgba(3, 0, 10, .85)'; ctx.shadowBlur = 7 * k * (globalThis.devicePixelRatio || 1); ctx.shadowOffsetY = 3 * k;
    ctx.fillStyle = ramp(stone(mark.color), 10, 4, 28, 40); ctx.fill(path2d(shape.d));
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = ramp(SETTING, 6, 4, 34, 42); ctx.lineWidth = 2.2; ctx.stroke(path2d(shape.d));
    ctx.save(); ctx.translate(gx - 12 * gs, gy - 12 * gs); ctx.scale(gs, gs); ctx.fillStyle = ctx.strokeStyle = '#fffaf0'; ctx.lineCap = ctx.lineJoin = 'round';
    for (const step of mark.glyph) { if (step.fill) ctx.fill(path2d(step.d)); if (step.stroke) { ctx.lineWidth = step.stroke; ctx.stroke(path2d(step.d)); } }
    ctx.restore();
    ctx.fillStyle = 'rgba(255, 255, 255, .3)'; ctx.fill(path2d(SHINE[name]));
    ctx.restore();
}
function jewelSvg(mark) {
    const name = shapeOf(mark), shape = MARK_SHAPES[name], [gx, gy, gs] = shape.glyph, ramp = (id, stops) => `<linearGradient id="${id}" x1=".1" y1="0" x2=".9" y2="1">${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join('')}</linearGradient>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 48"><defs>${ramp('s', stone(mark.color))}${ramp('g', SETTING)}</defs><path d="${shape.d}" fill="url(#s)" stroke="url(#g)" stroke-width="2.2"/>` +
        `<g transform="translate(${gx - 12 * gs} ${gy - 12 * gs}) scale(${gs})" stroke-linecap="round" stroke-linejoin="round">${mark.glyph.map(step => `<path d="${step.d}" fill="${step.fill ? '#fffaf0' : 'none'}"${step.stroke ? ` stroke="#fffaf0" stroke-width="${step.stroke}"` : ''}/>`).join('')}</g><path d="${SHINE[name]}" fill="#fff" fill-opacity=".3"/></svg>`;
}

// ---- the city: plum velvet, its blocks and roofs barely raised, its streets inlaid in gold ----
const METAL = [[0, '#fff3cc'], [.18, '#f2be5e'], [.36, '#a8692a'], [.52, '#ffe2a0'], [.7, '#d2933c'], [.86, '#fff0c4'], [1, '#b9782f']];
const OUT_OF_TOWN = 30000;   // (map units a road at the map's edge is drawn on, out of the picture)
function paintCity(ctx, map, assets, { w, h, k, origin }) {
    const plan = cityPlan(map, assets), px = 1 / k, velvet = ctx.createRadialGradient(w * .32, h * .3, 0, w * .4, h * .45, Math.max(w, h) * .8);
    velvet.addColorStop(0, '#2c1150'); velvet.addColorStop(.5, '#170829'); velvet.addColorStop(1, '#07030f');
    ctx.fillStyle = velvet; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.translate(...origin); ctx.scale(k, k);
    ctx.fillStyle = 'rgba(150, 96, 230, .10)'; ctx.fill(plan.blocks);
    ctx.fillStyle = 'rgba(60, 190, 150, .09)'; ctx.fill(plan.parks);
    ctx.fillStyle = 'rgba(190, 140, 255, .13)'; ctx.fill(plan.roofs);
    ctx.fillStyle = 'rgba(255, 205, 120, .34)'; ctx.fill(plan.crowns);
    const metal = ctx.createLinearGradient(0, 0, map.size[0], map.size[1] * .8); for (const [at, color] of METAL) metal.addColorStop(at, color);
    // Side streets first, then the boulevards over them.
    const out = (p, q) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, edge = p.some((v, i) => v <= 0 || v >= map.size[i]); return edge ? p.map((v, i) => v + (p[i] - q[i]) / d * OUT_OF_TOWN) : p; };
    const roads = map.streets.roads.filter(r => r.stops?.length > 1).map(r => { const pts = r.stops.map(p => p.slice(0, 2)), path = new Path2D(); line(path, [out(pts[0], pts[1]), ...pts.slice(1, -1), out(pts.at(-1), pts.at(-2))]); return { path, main: r.lanes > 2 }; });
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const main of [false, true]) {
        const these = roads.filter(r => r.main === main), each = (color, width, alpha = 1) => { ctx.strokeStyle = color; ctx.lineWidth = width * px; ctx.globalAlpha = alpha; for (const r of these) ctx.stroke(r.path); ctx.globalAlpha = 1; };
        each('rgba(255, 150, 40, .10)', main ? 18 : 9); each('rgba(255, 175, 80, .16)', main ? 10 : 5);
        each('#12061f', main ? 5.4 : 2.8);
        each(metal, main ? 3.6 : 1.7, main ? 1 : .85);
        if (main) each('rgba(60, 24, 92, .9)', 1);
    }
    ctx.restore();
    const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .35, w / 2, h / 2, Math.hypot(w, h) * .56);
    edge.addColorStop(0, 'rgba(5, 1, 12, 0)'); edge.addColorStop(1, 'rgba(5, 1, 12, .7)'); ctx.fillStyle = edge; ctx.fillRect(0, 0, w, h);
}

/** `icon(mark)` for the ride list: the mark's picture as an image address. */
export function rideIcons(registry) {
    const made = new Map();
    return name => {
        if (!made.has(name)) made.set(name, 'data:image/svg+xml,' + encodeURIComponent(jewelSvg(markOf(registry, name))));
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
            const c = streets.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
            paintCity(c, map, assets, { w, h, k, origin });
            painted = city;
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(streets, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineJoin = ctx.lineCap = 'round';
        const target = view.stops.find(s => s.id === view.chosen);
        // The rest of the city steps back once she has somewhere to go.
        if (target) {
            ctx.fillStyle = 'rgba(8, 2, 18, .26)'; ctx.fillRect(0, 0, w, h);
            const [x, y] = to(target.at), glow = ctx.createRadialGradient(x, y, 0, x, y, 110);
            glow.addColorStop(0, 'rgba(139, 61, 255, .55)'); glow.addColorStop(1, 'rgba(74, 26, 138, 0)');
            ctx.fillStyle = glow; ctx.fillRect(0, 0, w, h);
        }
        if (view.route?.length > 1) {
            const points = view.route.map(to), her = to(player.position);
            // What is left of the way is the maps' purple line; what the cab has driven is polished gold.
            paintRoute(ctx, points, her, 6);
            if (view.riding && view.share > 0) {
                const past = travelled(view.route, view.share).map(to), gold = ctx.createLinearGradient(...past[0], ...past.at(-1));
                gold.addColorStop(0, 'rgba(255, 190, 80, .25)'); gold.addColorStop(.6, '#f2b84e'); gold.addColorStop(1, '#fff0bd');
                ctx.beginPath(); line(ctx, past); ctx.strokeStyle = gold; ctx.lineWidth = 6; ctx.stroke();
            }
        }
        for (const stop of view.stops) {
            if (stop === target) continue;
            ctx.globalAlpha = target ? .45 : stop.short ? .4 : 1;
            jewel(ctx, markOf(assets, stop.mark), to(stop.at), 32);
        }
        ctx.globalAlpha = 1;
        if (target) jewel(ctx, markOf(assets, target.mark), to(target.at), 50);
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
