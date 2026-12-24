// Cartography shared by the full map and the phone-style minimap.
import { drivewayGround, rowPlacements } from '../../src/engine/basement/maps/index.mjs';
import { pieces } from '../../src/engine/basement/physics/collision/shape.mjs';
import { objectPacket } from '../../src/engine/penthouse/index.mjs';

export const PALETTE = {
    base: '#0a0414', ground: '#100420', block: '#160530', room: '#22133a', park: '#0d031e',
    building: '#24113f', landmark: '#3d205e', rim: 'rgba(255,185,93,.42)',
    gold: '#ffbf3a', cream: '#fff3cf', lilac: '#d9ccff', route: '#b383ff', violet: '#602acc', crimson: '#9f1740'
};
const plans = new WeakMap();
const rectangle = (path, { x, y, w, h, width, height }) => path.rect(x, y, w ?? width, h ?? height);

export function line(path, points, close = false) {
    path.moveTo(...points[0]);
    for (const point of points.slice(1)) path.lineTo(...point);
    if (close) path.closePath();
}

/**
 * The way there, on any map: one purple line with no edge to it, deep violet by her and paling toward the far end, and
 * faded out where it leaves her marker. `points` and `from` (her marker) are on the canvas, in CSS px.
 */
export function paintRoute(ctx, points, from, width, fade = [9, 64]) {
    const reach = Math.max(1, ...points.map(([x, y]) => Math.hypot(x - from[0], y - from[1]))), at = d => Math.min(1, d / reach);
    const paint = ctx.createRadialGradient(...from, 0, ...from, reach), start = Math.min(.2, at(fade[0])), full = Math.min(.6, at(fade[1]));
    for (const [stop, color] of [[0, 'rgba(118, 52, 255, 0)'], [start, 'rgba(118, 52, 255, 0)'], [full, 'rgb(128, 62, 255)'], [Math.max(full, .75), 'rgb(176, 104, 255)'], [1, 'rgb(222, 170, 255)']]) paint.addColorStop(stop, color);
    ctx.save(); ctx.beginPath(); line(ctx, points);
    ctx.lineJoin = ctx.lineCap = 'round'; ctx.lineWidth = width; ctx.strokeStyle = paint; ctx.stroke(); ctx.restore();
}

function disk(path, [x, y], radius) {
    path.moveTo(x + radius, y);
    path.arc(x, y, radius, 0, Math.PI * 2);
}

export function cityPlan(map, assets) {
    const saved = plans.get(map);
    if (saved) return saved;
    const blocks = new Path2D(), parks = new Path2D(), stone = new Path2D(), roofs = new Path2D(), crowns = new Path2D();
    const walks = new Path2D(), crossings = new Path2D(), lamps = new Path2D(), lampsHalo = new Path2D();
    const roadGroups = new Map(), labels = [];
    for (const block of map.blocks ?? []) {
        rectangle(block.type === 'PARK' ? parks : blocks, block);
        if (block.type !== 'PARK') continue;
        for (let y = block.y + 28; y < block.y + block.h - 16; y += 59) {
            for (let x = block.x + 20; x < block.x + block.w - 16; x += 71) {
                const jitter = Math.sin(x * 73 + y * 37);
                disk(stone, [x + 16 * jitter, y + 11 * Math.cos(x + y)], 5 + 3 * jitter);
            }
        }
    }
    for (const p of map.pavements ?? []) {
        if (p.poly?.length) line(walks, p.poly, true);
        else rectangle(walks, p);
    }
    for (const { x, y, w, h, orientation } of map.crosswalks ?? []) {
        const vertical = orientation === 'V';
        const count = Math.max(2, Math.floor((vertical ? w : h) / 30));
        const pitch = (vertical ? w : h) / count;
        for (let i = 0; i < count; i++) {
            if (vertical) crossings.rect(x + i * pitch, y, pitch * .46, h);
            else crossings.rect(x, y + i * pitch, w, pitch * .46);
        }
    }
    for (const placement of rowPlacements(map)) {
        const row = map.rows[placement.data.row];
        const size = (row.objects ?? row.pick).find(item => item.object === placement.object);
        const [w, h] = Math.abs(Math.cos(placement.rotation)) > .5 ? [size.width, size.depth] : [size.depth, size.width];
        roofs.rect(placement.at[0] - w / 2 + 5, placement.at[1] - h / 2 + 5, w - 10, h - 10);
    }
    // (what a placement is comes from its record, never its name: a building is tagged `building`, a lamp is in a light group)
    const records = new Map(), recordOf = id => { if (!records.has(id)) records.set(id, typeof id === 'string' ? assets.resolveTemplate(id) : null); return records.get(id); };
    for (const p of map.placements ?? []) {
        const record = recordOf(p.object);
        if (record?.tags?.includes('building')) {
            const shape = objectPacket(assets, p.object, p.at, p).collision_shape;
            if (shape) for (const piece of pieces(shape, p.at, p.rotation ?? 0)) {
                if (piece.points) line(crowns, piece.points, true);
                else disk(crowns, piece.center, piece.radius);
            }
        }
        if (record?.light_group) {
            disk(lampsHalo, p.at, 39);
            disk(lamps, p.at, 13);
        }
    }
    for (const road of map.streets.roads) {
        const points = (road.stops ?? []).map(p => p.slice(0, 2));
        if (points.length < 2) continue;
        const width = road.thickness ?? 200;
        if (!roadGroups.has(width)) roadGroups.set(width, new Path2D());
        line(roadGroups.get(width), points);
        const i = Math.floor((points.length - 1) / 2), a = points[i], b = points[i + 1];
        labels.push({ name: road.name, at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) });
    }
    drivewayGround(map).forEach((r, i) => {   // (the driveways, as short roads into their lots)
        const upright = ['north', 'south'].includes(map.driveways[i].side ?? 'north'), width = upright ? r.w : r.h;
        if (!roadGroups.has(width)) roadGroups.set(width, new Path2D());
        line(roadGroups.get(width), upright ? [[r.x + r.w / 2, r.y], [r.x + r.w / 2, r.y + r.h]] : [[r.x, r.y + r.h / 2], [r.x + r.w, r.y + r.h / 2]]);
    });
    const plan = { blocks, parks, stone, roofs, crowns, walks, crossings, lamps, lampsHalo, roadGroups, labels };
    plans.set(map, plan);
    return plan;
}

function fill(ctx, path, color) { ctx.fillStyle = color; ctx.fill(path); }
function stroke(ctx, path, color, width) { ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(path); }

function city(ctx, map, assets, unit, compact) {
    const plan = cityPlan(map, assets);
    if (!compact) {
        fill(ctx, plan.blocks, PALETTE.block);
        fill(ctx, plan.parks, PALETTE.park);
        fill(ctx, plan.stone, 'rgba(162,123,211,.22)');
        stroke(ctx, plan.parks, 'rgba(162,123,211,.30)', .65 * unit);
        fill(ctx, plan.walks, 'rgba(255,145,30,.12)');
        fill(ctx, plan.roofs, PALETTE.building);
        stroke(ctx, plan.roofs, PALETTE.rim, .65 * unit);
        fill(ctx, plan.crowns, PALETTE.landmark);
        stroke(ctx, plan.crowns, PALETTE.rim, 1.1 * unit);
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalCompositeOperation = 'lighter';
    const weight = compact ? .66 : 1;
    for (const [width, path] of plan.roadGroups) stroke(ctx, path, 'rgba(255,110,0,.09)', width * weight * 1.35);
    for (const [width, path] of plan.roadGroups) stroke(ctx, path, 'rgba(255,135,10,.16)', width * weight * .82);
    for (const [width, path] of plan.roadGroups) stroke(ctx, path, 'rgba(255,158,18,.78)', Math.max(width * weight * .19, 1.65 * unit));
    for (const [width, path] of plan.roadGroups) stroke(ctx, path, 'rgba(255,211,110,.75)', Math.max(width * weight * .048, .65 * unit));
    if (!compact) {
        fill(ctx, plan.crossings, 'rgba(255,196,90,.24)');
        fill(ctx, plan.lampsHalo, 'rgba(255,165,45,.085)');
        fill(ctx, plan.lamps, 'rgba(255,197,108,.51)');
    }
    ctx.globalCompositeOperation = 'source-over';
    return compact ? [] : plan.labels;
}

function interior(ctx, map, rooms, unit, compact) {
    const floor = new Path2D(), walls = new Path2D(), doors = new Path2D();
    for (const id of rooms) {
        const room = map.rooms[id];
        for (const box of room.rects ?? [room]) rectangle(floor, box);
    }
    ctx.save();
    if (Object.keys(map.rooms ?? {}).length) {
        if (!compact) fill(ctx, floor, PALETTE.room);
        ctx.clip(floor);
    }
    if (!compact) {
        const grid = new Path2D(), [w, h] = map.size;
        for (let x = 0; x < w; x += 50) line(grid, [[x, 0], [x, h]]);
        for (let y = 0; y < h; y += 50) line(grid, [[0, y], [w, y]]);
        stroke(ctx, grid, 'rgba(217,204,255,.09)', .7 * unit);
    }
    for (const wall of map.walls ?? []) rectangle(walls, wall);
    for (const door of map.doors ?? []) rectangle(doors, door);
    stroke(ctx, walls, 'rgba(184,138,255,.16)', 5 * unit);
    fill(ctx, walls, '#080412');
    stroke(ctx, walls, compact ? '#8d6cb1' : '#c0a5df', .85 * unit);
    fill(ctx, doors, PALETTE.gold);
    ctx.restore();
    return [];
}

export function paintChart(ctx, map, rooms, { assets, unit, compact }) {
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, ...map.size); ctx.clip();
    ctx.fillStyle = PALETTE.ground; ctx.fillRect(0, 0, ...map.size);
    const labels = map.streets ? city(ctx, map, assets, unit, compact) : interior(ctx, map, rooms, unit, compact);
    ctx.restore();
    return labels;
}
