// The preview presents the game's map guidance in a Directory screen and a small HUD canvas.
// Both views draw a schematic from the authored map and the same saved pin.
import { PALETTE, line, paintChart } from './map-art.mjs';

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// The minimap is round, so what is on it is what lies within its circle; the full map is a rectangle.
const inside = ([x, y], w, h, pad = 0, round = false) => round
    ? Math.hypot(x - w / 2, y - h / 2) <= Math.min(w, h) / 2 - pad
    : x >= pad && y >= pad && x <= w - pad && y <= h - pad;
// The minimap is 69% of the width it had, and it keeps the scale it had: the world it shows shrinks with it, nearer
// round her, so roads, walls and markers read at the same size instead of shrinking.
const MINI_SPAN = { city: 5500 * .69, interior: 900 * .69 };   // (world units across the minimap)
const MINI_MARK = .7;   // (her arrow and the minimap's markers, against the full map's 1)

function trace(ctx, points, close = false) {
    ctx.beginPath();
    line(ctx, points, close);
}

function streetNames(ctx, streets, screen, w, h) {
    const drawn = [];
    ctx.font = '600 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = PALETTE.ground;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#ffe0a5';
    for (const { name, at, angle } of streets) {
        if (!name) continue;
        const center = screen(at), half = ctx.measureText(name).width / 2 + 5;
        const upright = Math.cos(angle) < 0 ? angle + Math.PI : angle;
        const dx = Math.abs(Math.cos(upright)) * half + 6, dy = Math.abs(Math.sin(upright)) * half + 6;
        const [x, y] = center;
        if (x < dx || x > w - dx || y < dy || y > h - dy) continue;
        if (drawn.some(label => Math.abs(x - label.x) < dx + label.dx && Math.abs(y - label.y) < dy + label.dy)) continue;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(upright);
        ctx.strokeText(name, 0, 0);
        ctx.fillText(name, 0, 0);
        ctx.restore();
        drawn.push({ x, y, dx, dy });
    }
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
}

function symbol(ctx, kind, [x, y], angle = 0, scale = 1) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(scale, scale);
    ctx.lineWidth = 1.6; ctx.lineJoin = 'round'; ctx.strokeStyle = PALETTE.cream;
    if (kind === 'you') {
        trace(ctx, [[10, 0], [-7, 6], [-4, 0], [-7, -6]], true);
        ctx.fillStyle = PALETTE.violet; ctx.fill(); ctx.stroke();
    } else if (kind === 'exit') {
        ctx.strokeStyle = PALETTE.lilac;
        trace(ctx, [[-7, 6], [-7, -7], [5, -7], [5, -3]]); ctx.stroke();
        trace(ctx, [[-2, 1], [8, 1], [5, -2], [8, 1], [5, 4]]); ctx.stroke();
    } else if (kind === 'turn') {
        ctx.strokeStyle = PALETTE.cream;
        trace(ctx, [[-4, -4], [2, 0], [-4, 4]]); ctx.stroke();
    } else {
        ctx.strokeStyle = PALETTE.gold;
        ctx.fillStyle = PALETTE.crimson;
        if (kind === 'edge') {
            trace(ctx, [[0, -11], [11, 0], [0, 11], [-11, 0]], true);
        } else {
            ctx.beginPath(); ctx.ellipse(0, 0, 5, 2, 0, 0, Math.PI * 2); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(0, -1); ctx.bezierCurveTo(-23, -27, 23, -27, 0, -1); ctx.closePath();
        }
        ctx.fill(); ctx.stroke();
        const top = kind === 'edge' ? -5 : -16;
        trace(ctx, [[-3, top + 10], [-3, top], [5, top + 1], [3, top + 4], [-3, top + 4]]); ctx.stroke();
    }
    ctx.restore();
}

// Where an off-map target is pointed to: on the minimap's rim, in its direction.
function edgePoint([x, y], w, h, pad) {
    const dx = x - w / 2, dy = y - h / 2, factor = (Math.min(w, h) / 2 - pad) / Math.hypot(dx, dy);
    return [w / 2 + dx * factor, h / 2 + dy * factor];
}

export function mountMap({ engine, guidance, player }) {
    const { ui } = engine, { controls } = engine.basement;
    let full = null, mini = null, viewed = null, camera = null, state = null;
    let drawnRevision = -1, dirty = true, lastStick = 0, guideLabel = '';
    // The golden map (the pause menu's) and the phone's UMaps: one chart, drawn in whichever is open.
    const mapScreens = new Set(['pause.map', 'phone.maps']);
    const node = (screen, id) => ui.root.querySelector(`[data-ui="${screen}"] [data-ui-item="${id}"]`);
    const canvas = (host, label) => {
        const el = host.ownerDocument.createElement('canvas');
        el.setAttribute('aria-label', label);
        host.append(el);
        return el;
    };

    const view = id => {
        const map = guidance.map(id);
        if (!map) return false;
        viewed = id;
        camera = { at: map.size.map(v => v / 2), zoom: 1 };
        dirty = true;
        return true;
    };
    const choose = step => {
        const list = guidance.known(), index = list.findIndex(({ id }) => id === viewed);
        if (list.length) view(list[(index + step + list.length) % list.length].id);
    };
    function fit(el) {
        const w = el.clientWidth, h = el.clientHeight;
        if (!w || !h) return null;
        const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
        const resized = el.width !== Math.round(w * dpr) || el.height !== Math.round(h * dpr);
        if (resized) { el.width = Math.round(w * dpr); el.height = Math.round(h * dpr); }
        return { w, h, dpr, resized, inset: clear(el) };
    }
    // The golden map lies full-bleed under its sidebars, heading and buttons (classic's): it is framed in what they leave.
    function clear(el) {
        const box = el.getBoundingClientRect(), screen = el.closest('[data-ui]'), cover = [0, 0, 0, 0];
        if (!screen?.querySelector('.fl-sidebar-left')) return cover;
        for (const [cls, side] of [['.fl-sidebar-left', 0], ['.fl-sidebar-right', 1], ['.map-heading', 2], ['.map-buttons', 3]]) {
            const r = screen.querySelector(cls)?.getBoundingClientRect();
            if (!r?.width || r.right <= box.left || r.left >= box.right) continue;
            cover[side] = [r.right - box.left, box.right - r.left, r.bottom - box.top, box.bottom - r.top][side];
        }
        return cover;
    }
    function projection(size, dims, cam, compact) {
        const { w, h } = dims, [l, r, t, b] = dims.inset ?? [0, 0, 0, 0];
        const k = compact ? w / (size[0] > 5000 ? MINI_SPAN.city : MINI_SPAN.interior) : Math.min((w - l - r - 24) / size[0], (h - t - b - 24) / size[1]) * cam.zoom;
        const origin = [l + (w - l - r) / 2 - cam.at[0] * k, t + (h - t - b) / 2 - cam.at[1] * k];
        return { k, origin, screen: p => p.map((v, i) => v * k + origin[i]), world: p => p.map((v, i) => (v - origin[i]) / k) };
    }
    function draw(el, dims, id, cam, compact) {
        const map = guidance.map(id), { w, h, dpr } = dims;
        const framing = projection(map.size, dims, cam, compact);
        const { k, origin, screen } = framing;
        const ctx = el.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = PALETTE.base; ctx.fillRect(0, 0, w, h);
        ctx.save(); ctx.translate(...origin); ctx.scale(k, k);
        const streets = paintChart(ctx, map, guidance.rooms(id), { assets: engine.directory.assets, unit: 1 / k, compact });
        ctx.restore();
        if (streets.length) streetNames(ctx, streets, screen, w, h);

        const here = id === guidance.current, guide = here ? guidance.guide : null, pin = guidance.pin;
        if (guide?.points.length > 1) {
            trace(ctx, guide.points.map(screen));
            ctx.strokeStyle = PALETTE.violet; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke();
            ctx.strokeStyle = PALETTE.route; ctx.lineWidth = 2; ctx.stroke();
            if (compact) {
                const points = guide.points.map(screen);
                for (let i = 1; i < points.length - 1; i++) {
                    const [a, b, c] = points.slice(i - 1, i + 2);
                    const out = Math.atan2(c[1] - b[1], c[0] - b[0]), into = Math.atan2(b[1] - a[1], b[0] - a[0]);
                    if (Math.cos(out - into) > .88) continue;
                    if (inside(b, w, h, 6, true)) symbol(ctx, 'turn', b, out, MINI_MARK);
                    break;
                }
            }
        }
        if (!compact) {
            ctx.fillStyle = PALETTE.lilac; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
            for (const roomId of guidance.rooms(id)) {
                const room = map.rooms[roomId], box = room.rects?.[0] ?? room;
                if (room.label && box.w * k >= 65) ctx.fillText(room.label, ...screen([box.x + box.w / 2, box.y + box.h / 2]), box.w * k - 6);
            }
            ctx.textAlign = 'start';
        }
        for (const exit of guidance.exits(id)) {
            const at = screen(exit.at), next = guide?.exit === exit;
            if (inside(at, w, h, compact ? 4 : 8, compact) && (next || guidance.isCharted(id, exit.at))) {
                symbol(ctx, 'exit', at, 0, compact ? MINI_MARK : 1);
                if (next && !compact) { ctx.fillStyle = PALETTE.cream; ctx.font = '11px sans-serif'; ctx.fillText(exit.label, at[0] + 12, at[1] + 4); }
            }
        }
        const target = guide?.at ?? (pin?.map === id ? pin.at : null);
        if (target) {
            const at = screen(target);
            if (inside(at, w, h, compact ? 6 : 13, compact)) symbol(ctx, guide?.exit ? 'exit' : 'pin', at, 0, compact ? MINI_MARK : 1);
            else if (compact) symbol(ctx, guide?.exit ? 'exit' : 'edge', edgePoint(at, w, h, 8), 0, MINI_MARK);
        }
        if (here) symbol(ctx, 'you', screen(player.position), player.rotation, compact ? MINI_MARK : 1);
        return framing;
    }
    function zoom(factor, around = null) {
        if (!camera) return;
        const old = camera.zoom;
        camera.zoom = clamp(old * factor, 1, 12);
        if (around) camera.at = camera.at.map((v, i) => around[i] - (around[i] - v) * old / camera.zoom);
        dirty = true;
    }
    function pinAt(at) {
        const exit = guidance.exits(viewed).find(exit => dist(exit.at, at) <= 12 / state.k && guidance.isCharted(viewed, exit.at));
        if (exit) guidance.setPin(viewed, exit.at, exit.label);
        else if (guidance.isCharted(viewed, at)) guidance.setPin(viewed, at);
    }
    function pointers(el) {
        const active = new Map();
        let drag = null;
        const at = event => { const box = el.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
        el.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            const point = at(event);
            active.set(event.pointerId, point);
            drag = active.size === 1 ? { start: point, moved: false } : null;
            el.setPointerCapture(event.pointerId);
        });
        el.addEventListener('pointermove', event => {
            if (!active.has(event.pointerId) || !state) return;
            const point = at(event), previous = active.get(event.pointerId);
            const other = [...active].find(([id]) => id !== event.pointerId)?.[1];
            if (other) {
                const before = dist(previous, other), now = dist(point, other);
                if (before > 0 && now > 0) zoom(now / before, state.world(point.map((v, i) => (v + other[i]) / 2)));
            } else if (drag) {
                drag.moved ||= dist(point, drag.start) > 6;
                if (drag.moved) { camera.at = camera.at.map((v, i) => v - (point[i] - previous[i]) / state.k); dirty = true; }
            }
            active.set(event.pointerId, point);
        });
        const finish = event => {
            if (active.delete(event.pointerId) && event.type === 'pointerup' && drag && !drag.moved && state) {
                // A tap beside an open sidebar puts it away, as a drawer does, before it pins anything.
                if (panels.nav || panels.filters) panels.nav = panels.filters = false;
                else pinAt(state.world(at(event)));
            }
            drag = null;
        };
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, finish);
        el.addEventListener('wheel', event => {
            if (!state) return;
            event.preventDefault();
            zoom(event.deltaY < 0 ? 1.25 : .8, state.world(at(event)));
        }, { passive: false });
        el.tabIndex = 0;
        el.addEventListener('keydown', event => {
            const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
            if (!state || !direction) return;
            event.preventDefault();
            event.stopPropagation();
            camera.at = camera.at.map((v, i) => v + direction[i] * 48 / state.k);
            dirty = true;
        });
    }

    globalThis.previewMap = { at: point => state?.screen(point) ?? null };   // (where a world point is on the open chart, for the preview's tests)
    ui.provide('map_chart', () => ({
        title: guidance.map(viewed)?.label ?? '',
        detail: guidance.pin
            ? ['Pinned', guidance.pin.label, guideLabel !== guidance.pin.label && guideLabel].filter(Boolean).join(' · ')
            : 'Tap to pin · drag to pan',
        can_clear: !!guidance.pin, can_browse: guidance.known().length > 1,
        nav_open: panels.nav, filters_open: panels.filters   // (the golden map's sidebars, on a small screen)
    }));
    // Classic's Filter sidebar: what the chart marks, Missions alone at first. The game has none of those places on its
    // maps yet, so for now it keeps the choice and marks nothing.
    const FILTERS = ['missions', 'restaurants', 'workshops', 'homebases', 'pawnshops', 'clients', 'attractions', 'events', 'danger'];
    const filter = { on: true, ...Object.fromEntries(FILTERS.map(id => [id, id === 'missions'])) }, panels = { nav: false, filters: false };
    ui.provide('map_filter', () => filter);
    ui.on('map_filter', ({ data }) => { if (FILTERS.includes(data?.id)) filter[data.id] = !filter[data.id]; });
    ui.on('map_filter_all', () => { filter.on = !filter.on; });
    ui.on('map_nav_toggle', () => { panels.nav = !panels.nav; panels.filters = false; });
    ui.on('map_filters_toggle', () => { panels.filters = !panels.filters; panels.nav = false; });
    ui.on('open', ({ screen }) => {
        if (screen === 'hud') mini = canvas(node('hud', 'mini_map'), 'Nearby map');
        if (mapScreens.has(screen)) {
            if (!view(guidance.current)) return;
            // The phone's map opens on her, as classic's UMaps did ("You are here"); the golden map on the whole map.
            if (screen === 'phone.maps') { camera.at = [...player.position]; camera.zoom = clamp(Math.max(...guidance.map(viewed).size) / 3000, 1, 12); }
            full = canvas(node(screen, 'map_canvas'), 'Map. Tap to set a destination.');
            pointers(full);
        }
    });
    ui.on('close', ({ screen }) => { if (mapScreens.has(screen)) { full = null; state = null; panels.nav = panels.filters = false; } });
    ui.on('map_prev', () => choose(-1));
    ui.on('map_next', () => choose(1));
    ui.on('map_here', () => view(guidance.current));
    ui.on('map_zoom_in', () => zoom(1.35));
    ui.on('map_zoom_out', () => zoom(1 / 1.35));
    ui.on('map_pin', () => { if (state) pinAt(camera.at); });
    ui.on('map_clear', () => guidance.clearPin());

    engine.registerSystem('preview_map', {
        render() {
            const id = guidance.current;
            if (!id) return;
            const guide = guidance.guide;
            const metres = Number.isFinite(guide?.metres) ? `${guide.approximate ? '~' : ''}${guide.metres} m` : '';
            guideLabel = guide?.status === 'arrived' ? 'Arrived' : guide?.exit ? `${guide.exit.label} · ${metres}` :
                metres ? metres :
                guide?.status === 'unreachable' ? 'No known connection' : guidance.pin ? guidance.pin.label : '';
            if (full) {
                const dims = fit(full);
                if (!dims) return;
                const stick = controls.gamepad.stick('right', .2);
                const now = performance.now(), seconds = Math.min(.05, (now - lastStick) / 1000);
                lastStick = now;
                if (state && stick.m) { camera.at = [camera.at[0] + stick.x * 220 * seconds / state.k, camera.at[1] + stick.y * 220 * seconds / state.k]; dirty = true; }
                const map = guidance.map(viewed);
                camera.at = camera.at.map((v, i) => clamp(v, 0, map.size[i]));
                if (dirty || dims.resized || drawnRevision !== guidance.revision) {
                    state = draw(full, dims, viewed, camera, false);
                    drawnRevision = guidance.revision; dirty = false;
                }
            } else if (mini && ui.stack.at(-1) === 'hud') {
                const dims = fit(mini);
                if (dims) draw(mini, dims, id, { at: player.position, zoom: 1 }, true);
            }
        }
    });
}
