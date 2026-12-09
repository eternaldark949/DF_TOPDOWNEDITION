// The preview presents the game's map guidance in a Directory screen and a small HUD canvas.
// Both views draw a schematic from the authored map and the same saved pin.
import { rowPlacements } from '../../src/engine/basement/maps/index.mjs';

const PALETTE = {
    base: '#0a0414', block: '#1e0b37', room: '#22133a', wall: '#674875',
    road: '#744321', gold: '#ffbf3a', cream: '#fff3cf', lilac: '#d9ccff',
    route: '#b383ff', violet: '#602acc', crimson: '#9f1740'
};
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const inside = ([x, y], w, h, pad = 0) => x >= pad && y >= pad && x <= w - pad && y <= h - pad;
const cityPlans = new WeakMap();

function trace(ctx, points, close = false) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    if (close) ctx.closePath();
}

function rect(ctx, { x, y, w, h, width, height }) { ctx.rect(x, y, w ?? width, h ?? height); }

function cityPlan(map) {
    if (cityPlans.has(map)) return cityPlans.get(map);
    const blocks = new Path2D(), parks = new Path2D(), roofs = new Path2D(), roads = new Path2D(), lanes = new Path2D();
    for (const block of map.blocks ?? []) rect(block.type === 'PARK' ? parks : blocks, block);
    for (const placement of rowPlacements(map)) {
        const row = map.rows[placement.data.row];
        const size = (row.objects ?? row.pick).find(item => item.object === placement.object);
        const [w, h] = Math.abs(Math.cos(placement.rotation)) > .5 ? [size.width, size.depth] : [size.depth, size.width];
        roofs.rect(placement.at[0] - w / 2 + 5, placement.at[1] - h / 2 + 5, w - 10, h - 10);
    }
    for (const road of map.streets.roads) {
        if (road.outline?.length) {
            roads.moveTo(...road.outline[0]);
            for (const at of road.outline.slice(1)) roads.lineTo(...at);
            roads.closePath();
        } else rect(roads, road);
        if (road.stops?.length) {
            lanes.moveTo(...road.stops[0].slice(0, 2));
            for (const at of road.stops.slice(1)) lanes.lineTo(...at.slice(0, 2));
        }
    }
    const plan = { blocks, parks, roofs, roads, lanes };
    cityPlans.set(map, plan);
    return plan;
}

function chart(ctx, map, rooms) {
    const walls = map.walls ?? [];
    ctx.fillStyle = PALETTE.base;
    ctx.fillRect(0, 0, ...map.size);
    if (map.streets) {
        const plan = cityPlan(map);
        ctx.fillStyle = PALETTE.block; ctx.fill(plan.blocks);
        ctx.fillStyle = '#17162c'; ctx.fill(plan.parks);
        ctx.fillStyle = '#34204c'; ctx.fill(plan.roofs);
        ctx.strokeStyle = '#5e405c'; ctx.stroke(plan.roofs);
        ctx.fillStyle = PALETTE.road; ctx.fill(plan.roads);
        ctx.strokeStyle = '#ad692c'; ctx.stroke(plan.roads);
        ctx.strokeStyle = PALETTE.gold; ctx.stroke(plan.lanes);
    }
    ctx.save();
    if (Object.keys(map.rooms ?? {}).length) {
        ctx.beginPath();
        for (const id of rooms) {
            const room = map.rooms[id];
            for (const box of room.rects ?? [room]) rect(ctx, box);
        }
        ctx.fillStyle = PALETTE.room;
        ctx.fill();
        ctx.clip();
    }
    ctx.fillStyle = PALETTE.wall;
    for (const wall of walls) {
        // Walls meeting the edge of a charted room stay visible on its side of the boundary.
        ctx.fillRect(wall.x - 3, wall.y - 3, (wall.w ?? wall.width) + 6, (wall.h ?? wall.height) + 6);
    }
    ctx.fillStyle = PALETTE.gold;
    for (const door of map.doors ?? []) { ctx.beginPath(); rect(ctx, door); ctx.fill(); }
    ctx.restore();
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

function edgePoint([x, y], w, h) {
    const dx = x - w / 2, dy = y - h / 2;
    const factor = Math.min((w / 2 - 14) / Math.abs(dx), (h / 2 - 14) / Math.abs(dy));
    return [w / 2 + dx * factor, h / 2 + dy * factor];
}

export function mountMap({ engine, guidance, player }) {
    const { ui } = engine, { controls } = engine.basement;
    let full = null, mini = null, viewed = null, camera = null, state = null;
    let drawnRevision = -1, dirty = true, lastStick = 0, guideLabel = '';
    const mapScreen = 'pause.map';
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
        return { w, h, dpr, resized };
    }
    function projection(size, dims, cam, compact) {
        const { w, h } = dims;
        const k = compact ? w / (size[0] > 5000 ? 2200 : 900) : Math.min((w - 24) / size[0], (h - 24) / size[1]) * cam.zoom;
        const origin = [w / 2 - cam.at[0] * k, h / 2 - cam.at[1] * k];
        return { k, origin, screen: p => p.map((v, i) => v * k + origin[i]), world: p => p.map((v, i) => (v - origin[i]) / k) };
    }
    function draw(el, dims, id, cam, compact) {
        const map = guidance.map(id), { w, h, dpr } = dims;
        const framing = projection(map.size, dims, cam, compact);
        const { k, origin, screen } = framing;
        const ctx = el.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.fillStyle = PALETTE.base; ctx.fillRect(0, 0, w, h);
        ctx.save(); ctx.translate(...origin); ctx.scale(k, k); ctx.lineWidth = 1 / k;
        chart(ctx, map, guidance.rooms(id));
        ctx.restore();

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
                    if (inside(b, w, h, 12)) symbol(ctx, 'turn', b, out);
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
            if (inside(at, w, h, 8) && (next || guidance.isCharted(id, exit.at))) {
                symbol(ctx, 'exit', at, 0, compact ? .75 : 1);
                if (next && !compact) { ctx.fillStyle = PALETTE.cream; ctx.font = '11px sans-serif'; ctx.fillText(exit.label, at[0] + 12, at[1] + 4); }
            }
        }
        const target = guide?.at ?? (pin?.map === id ? pin.at : null);
        if (target) {
            const at = screen(target);
            if (inside(at, w, h, 13)) symbol(ctx, guide?.exit ? 'exit' : 'pin', at, 0, compact ? .8 : 1);
            else if (compact) symbol(ctx, guide?.exit ? 'exit' : 'edge', edgePoint(at, w, h));
        }
        if (here) symbol(ctx, 'you', screen(player.position), player.rotation, compact ? .8 : 1);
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
            if (active.delete(event.pointerId) && event.type === 'pointerup' && drag && !drag.moved && state) pinAt(state.world(at(event)));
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

    ui.provide('map_chart', () => ({
        title: guidance.map(viewed)?.label ?? '',
        detail: guidance.pin ? `Pinned · ${guidance.pin.label}` : 'Tap to pin · drag to pan',
        can_clear: !!guidance.pin, can_browse: guidance.known().length > 1,
        hint: guideLabel
    }));
    ui.on('open', ({ screen }) => {
        if (screen === 'hud') mini = canvas(node('hud', 'mini_map'), 'Nearby map');
        if (screen === mapScreen) {
            if (!view(guidance.current)) return;
            full = canvas(node(mapScreen, 'map_canvas'), 'Map. Tap to set a destination.');
            pointers(full);
        }
    });
    ui.on('close', ({ screen }) => { if (screen === mapScreen) { full = null; state = null; } });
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
