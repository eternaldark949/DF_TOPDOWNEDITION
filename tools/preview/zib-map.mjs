// The Zib app's map: the city's own streets in molten gold out of the dark (ETERNAL's map), its stops as stitched oxblood pins with
// the map's marks in their eyes, and the way there, gold where the cab has been. It draws only when
// something on it moved.
import { PALETTE, cityPlan, line, paintRoute } from './map-art.mjs';
import { MARK_SHAPES, path2d } from './map.mjs';

const HERS = { shape: 'pin', color: PALETTE.gold, glyph: [{ d: 'M16 12 A4 4 0 1 1 8 12 A4 4 0 1 1 16 12 Z', fill: true }] };   // (her own pin)
const TAP = 26;         // CSS px round a mark's middle that a tap picks it
const PAD = [30, 44, 30, 26];   // left, top, right, bottom: room for the marks, which stand up from their place
const markOf = (registry, name) => name === 'pin' || !name ? HERS : registry.getResource('map_ui:mark_' + name);

// ---- pins: oxblood leather, stitched round in cream, the mark lit in a dark eye ----
const PIN = MARK_SHAPES.pin, SEAM = 'M20 41.500 C17 37.500 9 27 9 19 A11 11 0 1 1 31 19 C31 27 23 37.500 20 41.500 Z', EYE = 7.6;
function pin(ctx, mark, [x, y], height) {
    const k = height / 48, gs = .5;
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.translate(-PIN.anchor[0], -PIN.anchor[1]);
    const hide = ctx.createLinearGradient(20, 4, 20, 46); hide.addColorStop(0, '#a30f1c'); hide.addColorStop(.6, '#6d0710'); hide.addColorStop(1, '#3a0208');
    ctx.shadowColor = 'rgba(214, 190, 255, .75)'; ctx.shadowBlur = 9 * k * (globalThis.devicePixelRatio || 1);
    ctx.fillStyle = hide; ctx.fill(path2d(PIN.d)); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = '#ffe9cf'; ctx.lineWidth = 1.2; ctx.setLineDash([2.6, 1.9]); ctx.stroke(path2d(SEAM)); ctx.setLineDash([]);
    ctx.beginPath(); ctx.arc(20, 19, EYE, 0, Math.PI * 2); ctx.fillStyle = '#0c0416'; ctx.fill(); ctx.strokeStyle = '#fff4e2'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.translate(20 - 12 * gs, 19 - 12 * gs); ctx.scale(gs, gs); ctx.fillStyle = ctx.strokeStyle = mark.color; ctx.lineCap = ctx.lineJoin = 'round';
    for (const step of mark.glyph) { if (step.fill) ctx.fill(path2d(step.d)); if (step.stroke) { ctx.lineWidth = step.stroke * 1.25; ctx.stroke(path2d(step.d)); } }
    ctx.restore();
}
function pinSvg(mark) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 48"><defs><linearGradient id="h" x2="0" y2="1"><stop stop-color="#a30f1c"/><stop offset=".6" stop-color="#6d0710"/><stop offset="1" stop-color="#3a0208"/></linearGradient></defs>` +
        `<path d="${PIN.d}" fill="url(#h)"/><path d="${SEAM}" fill="none" stroke="#ffe9cf" stroke-width="1.2" stroke-dasharray="2.6 1.9"/><circle cx="20" cy="19" r="${EYE}" fill="#0c0416" stroke="#fff4e2" stroke-width="1.3"/>` +
        `<g transform="translate(14 13) scale(.5)" stroke-linecap="round" stroke-linejoin="round">${mark.glyph.map(step => `<path d="${step.d}" fill="${step.fill ? mark.color : 'none'}"${step.stroke ? ` stroke="${mark.color}" stroke-width="${step.stroke * 1.25}"` : ''}/>`).join('')}</g></svg>`;
}

// ---- the city: molten gold running out of the dark, every roof a grain of it, the picture fading to black all round ----
const OUT_OF_TOWN = 30000;   // (map units a road at the map's edge is drawn on, out of the picture)
function paintCity(ctx, map, assets, { w, h, k, origin }, free) {
    const plan = cityPlan(map, assets), px = 1 / k;
    ctx.fillStyle = '#070205'; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.translate(...origin); ctx.scale(k, k);
    ctx.fillStyle = 'rgba(120, 52, 14, .26)'; ctx.fill(plan.blocks);
    ctx.fillStyle = 'rgba(40, 46, 16, .5)'; ctx.fill(plan.parks);
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = 'rgba(255, 140, 34, .34)'; ctx.lineWidth = .8 * px; ctx.stroke(plan.roofs);
    ctx.strokeStyle = 'rgba(255, 190, 90, .55)'; ctx.stroke(plan.walks);
    ctx.fillStyle = 'rgba(255, 170, 60, .3)'; ctx.fill(plan.crowns);
    // Side streets first, then the boulevards over them.
    const out = (p, q) => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1, edge = p.some((v, i) => v <= 0 || v >= map.size[i]); return edge ? p.map((v, i) => v + (p[i] - q[i]) / d * OUT_OF_TOWN) : p; };
    const roads = map.streets.roads.filter(r => r.stops?.length > 1).map(r => { const pts = r.stops.map(p => p.slice(0, 2)), path = new Path2D(); line(path, [out(pts[0], pts[1]), ...pts.slice(1, -1), out(pts.at(-1), pts.at(-2))]); return { path, main: r.lanes > 2 }; });
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const main of [false, true]) for (const [color, width] of main ? [['rgba(255, 96, 0, .10)', 26], ['rgba(255, 128, 10, .20)', 13], ['rgba(255, 170, 50, .55)', 5.5], ['rgba(255, 236, 170, .95)', 2.2]] : [['rgba(255, 96, 0, .07)', 12], ['rgba(255, 128, 10, .15)', 5], ['rgba(255, 170, 54, .55)', 1.8], ['rgba(255, 224, 150, .5)', .7]]) {
        ctx.strokeStyle = color; ctx.lineWidth = width * px; for (const r of roads) if (r.main === main) ctx.stroke(r.path);
    }
    ctx.restore();
    // the dark closes in from the edges of what the app's panel leaves free
    ctx.save(); ctx.globalCompositeOperation = 'source-over';
    const dark = (x0, y0, x1, y1) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(5, 1, 8, 1)'); g.addColorStop(.45, 'rgba(5, 1, 8, .5)'); g.addColorStop(1, 'rgba(5, 1, 8, 0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h); };
    dark(0, 0, 54, 0); dark(free[2] + 40, 0, free[2] - 40, 0); dark(0, 0, 0, 44); dark(0, free[3] + 30, 0, free[3] - 40);
    ctx.restore();
}

/** `icon(mark)` for the ride list: the mark's picture as an image address. */
export function rideIcons(registry) {
    const made = new Map();
    return name => {
        if (!made.has(name)) made.set(name, 'data:image/svg+xml,' + encodeURIComponent(pinSvg(markOf(registry, name))));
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
        return { k, free, origin: [PAD[0] + (width - (r - l) * k) / 2 - l * k, PAD[1] + (height - (b - t) * k) / 2 - t * k] };
    }
    function draw(view) {
        const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
        const dpr = Math.min(2, globalThis.devicePixelRatio || 1), panel = node('frame'), map = guidance.map(guidance.current);
        const key = [w, h, dpr, panel.offsetLeft, panel.offsetTop, view.revision, view.share.toFixed(3), ...player.position.map(v => Math.round(v / 30))].join();
        if (key === drawn) return;
        const { k, origin, free } = place = framing(w, h, view.stops), city = [w, h, dpr, k, ...origin].join();
        const to = p => p.map((v, i) => v * k + origin[i]);
        if (city !== painted) {
            streets.width = canvas.width = Math.round(w * dpr); streets.height = canvas.height = Math.round(h * dpr);
            const c = streets.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
            paintCity(c, map, assets, { w, h, k, origin }, free);
            painted = city;
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(streets, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineJoin = ctx.lineCap = 'round';
        const target = view.stops.find(s => s.id === view.chosen);
        // The rest of the city steps back once she has somewhere to go.
        if (target) {
            ctx.fillStyle = 'rgba(8, 2, 18, .4)'; ctx.fillRect(0, 0, w, h);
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
            pin(ctx, markOf(assets, stop.mark), to(stop.at), 34);
        }
        ctx.globalAlpha = 1;
        if (target) pin(ctx, markOf(assets, target.mark), to(target.at), 50);
        // (her: the violet arrowhead of ETERNAL's map, all light and no outline)
        ctx.save(); ctx.translate(...to(player.position)); ctx.rotate(player.rotation);
        ctx.shadowColor = '#b58cff'; ctx.shadowBlur = 12 * dpr; ctx.fillStyle = '#8f4dff'; ctx.beginPath(); line(ctx, [[10, 0], [-7, 7.5], [-7, -7.5]], true); ctx.fill(); ctx.fill(); ctx.restore();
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
