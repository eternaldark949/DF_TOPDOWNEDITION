// ===== LV0 BASEMENT =====
import { EPS, dot, sub, add, scale, unit, length } from '../core/values.mjs';

/** How near two shapes in a sweep must come to count as touching (world units). */
const TOUCH = 0.01;
/** A touching contact between two poses a hair apart (no contact manifold to read: the normal runs centre to centre). */
const near = (a, b, gap) => ({ normal: unit(sub(b.position, a.position)), penetration_depth: 0, separation: gap, world_point: add(a.position, scale(sub(b.position, a.position), .5)) });
import { pieces, shapeReach } from './shape.mjs';

// Each shape is broken into convex pieces once, in body space, with its edge normals worked out (an edge whose
// normal runs exactly opposite an earlier one adds no new test axis, so a box tests 2 axes, not 4). A pose then only
// turns and moves those numbers into two reusable buffers, one per side of a test, so the narrow phase makes no
// garbage and never takes a square root for an edge. Results match the plain separating-axis test.
const bodyPieces = new WeakMap();
function localPieces(shape) {
    const packet = shape.packet ?? shape;
    let cached = bodyPieces.get(packet);
    if (cached) return cached;
    let reach = 0;
    const list = pieces(packet, [0, 0], 0).map(p => {
        if (p.radius !== undefined) {
            reach = Math.max(reach, Math.hypot(p.center[0], p.center[1]) + p.radius);
            return { radius: p.radius, x: p.center[0], y: p.center[1], world: [{ radius: p.radius, cx: 0, cy: 0 }, { radius: p.radius, cx: 0, cy: 0 }] };
        }
        const n = p.points.length, xs = new Float64Array(n), ys = new Float64Array(n), ax = [], ay = [];
        for (let i = 0; i < n; i++) { xs[i] = p.points[i][0]; ys[i] = p.points[i][1]; reach = Math.max(reach, Math.hypot(xs[i], ys[i])); }
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n, dx = xs[j] - xs[i], dy = ys[j] - ys[i], l = Math.hypot(dx, dy), nx = -dy / l, ny = dx / l;
            if (!ax.some((x, k) => Math.abs(x + nx) <= 1e-12 && Math.abs(ay[k] + ny) <= 1e-12)) { ax.push(nx); ay.push(ny); }
        }
        const m = ax.length, buffer = () => ({ n, m, xs: new Float64Array(n), ys: new Float64Array(n), ax: new Float64Array(m), ay: new Float64Array(m) });
        return { n, m, xs, ys, ax: Float64Array.from(ax), ay: Float64Array.from(ay), world: [buffer(), buffer()] };
    });
    cached = { list, reach };
    // Only a frozen packet (every collisionShape's) is kept: a plain object could change under the cache.
    if (Object.isFrozen(packet)) bodyPieces.set(packet, cached);
    return cached;
}
/** The shape's pieces at a pose, in side `side`'s buffers (0 or 1): valid until that side is placed again. */
function placed(shape, pose, side) {
    const { list } = localPieces(shape), c = Math.cos(pose.rotation ?? 0), s = Math.sin(pose.rotation ?? 0), [px, py] = pose.position, out = [];
    for (const p of list) {
        const w = p.world[side];
        if (p.radius !== undefined) { w.cx = px + p.x * c - p.y * s; w.cy = py + p.x * s + p.y * c; out.push(w); continue; }
        for (let i = 0; i < p.n; i++) { const x = p.xs[i], y = p.ys[i]; w.xs[i] = px + x * c - y * s; w.ys[i] = py + x * s + y * c; }
        for (let i = 0; i < p.m; i++) { const x = p.ax[i], y = p.ay[i]; w.ax[i] = x * c - y * s; w.ay[i] = x * s + y * c; }
        out.push(w);
    }
    return out;
}
// Projection of a piece on an axis, written into lo/hi (no arrays).
let lo = 0, hi = 0;
function project(p, nx, ny) {
    if (p.radius !== undefined) { const c = p.cx * nx + p.cy * ny; lo = c - p.radius; hi = c + p.radius; return; }
    let a = Infinity, b = -Infinity;
    for (let i = 0; i < p.n; i++) { const d = p.xs[i] * nx + p.ys[i] * ny; if (d < a) a = d; if (d > b) b = d; }
    lo = a; hi = b;
}
function support(p, nx, ny) {
    if (p.radius !== undefined) return [p.cx + nx * p.radius, p.cy + ny * p.radius];
    let best = -Infinity, x = 0, y = 0, count = 0;
    for (let i = 0; i < p.n; i++) {
        const d = p.xs[i] * nx + p.ys[i] * ny;
        if (d > best + EPS) { best = d; x = p.xs[i]; y = p.ys[i]; count = 1; }
        else if (Math.abs(d - best) <= EPS) { x += p.xs[i]; y += p.ys[i]; count++; }
    }
    return [x / count, y / count];
}
// The last test's result, read by pieceContact's callers before the next test.
let depth = 0, normalX = 1, normalY = 0, gap = 0;
function testAxis(a, b, nx, ny) {
    project(a, nx, ny); const al = lo, ah = hi; project(b, nx, ny); const bl = lo, bh = hi;
    const g = Math.max(bl - ah, al - bh); if (g > gap) gap = g;
    const forward = ah - bl, backward = bh - al, penetration = forward < backward ? forward : backward;
    if (penetration < depth) { depth = penetration; if (forward <= backward) { normalX = nx; normalY = ny; } else { normalX = -nx; normalY = -ny; } }
}
function circleAxis(c, p, flip) {
    let best = Infinity, dx = 0, dy = 0;
    for (let i = 0; i < p.n; i++) { const x = p.xs[i] - c.cx, y = p.ys[i] - c.cy, q = x * x + y * y; if (q < best) { best = q; dx = x; dy = y; } }
    if (best > EPS * EPS && best !== Infinity) { const l = Math.sqrt(best); flip(dx / l, dy / l); }
}
/** Separating-axis test between two pieces: sets depth, gap and the normal (A toward B). */
function separate(a, b) {
    depth = Infinity; normalX = 1; normalY = 0; gap = -Infinity;
    if (a.m) for (let i = 0; i < a.m; i++) testAxis(a, b, a.ax[i], a.ay[i]);
    if (b.m) for (let i = 0; i < b.m; i++) testAxis(a, b, b.ax[i], b.ay[i]);
    if (a.radius !== undefined && b.radius !== undefined) { const dx = b.cx - a.cx, dy = b.cy - a.cy, l = Math.hypot(dx, dy); l > EPS ? testAxis(a, b, dx / l, dy / l) : testAxis(a, b, 1, 0); }
    else if (a.radius !== undefined && b.n) circleAxis(a, b, (x, y) => testAxis(a, b, x, y));
    else if (b.radius !== undefined && a.n) circleAxis(b, a, (x, y) => testAxis(a, b, x, y));
}
function pieceContact(a, b) {
    separate(a, b);
    const nx = normalX, ny = normalY, d = depth, g = gap, pa = support(a, nx, ny), pb = support(b, -nx, -ny);
    return { normal: [nx, ny], penetration_depth: Math.max(0, d), world_point: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2], separation: g };
}
function pieceGap(a, b) { separate(a, b); return gap; }
/** Two shapes whose reaches (from their body origins) cannot meet: no piece of one is within `margin` of the other. */
function apart(shape_a, pose_a, shape_b, pose_b, margin) {
    const reach = localPieces(shape_a).reach + localPieces(shape_b).reach + margin, dx = pose_b.position[0] - pose_a.position[0], dy = pose_b.position[1] - pose_a.position[1];
    return dx * dx + dy * dy > reach * reach;
}

// Fixed-orientation sweeps have exact translation intervals. Circle/polygon
// boundaries comprise offset edge segments and circular vertex caps.
function circleTime(offset, velocity, radius) {
    const c = dot(offset, offset) - radius * radius, a = dot(velocity, velocity), b = 2 * dot(offset, velocity);
    if (c <= 0) return 0;
    const discriminant = b * b - 4 * a * c;
    if (a <= EPS * EPS || b >= 0 || discriminant < 0) return null;
    const t = 2 * c / (-b + Math.sqrt(discriminant)); return t <= 1 ? t : null;
}
function translationFraction(a, da, b, db) {
    if (pieceGap(a, b) <= EPS) return 0;
    const vx = da[0] - db[0], vy = da[1] - db[1], v = [vx, vy];
    if (a.radius !== undefined && b.radius !== undefined) return circleTime([a.cx - b.cx, a.cy - b.cy], v, a.radius + b.radius + EPS);
    if (a.n && b.radius !== undefined) return translationFraction(b, db, a, da);
    if (a.radius !== undefined) {
        const radius = a.radius + EPS; let first = Infinity;
        for (let i = 0; i < b.n; i++) {
            const j = (i + 1) % b.n, fx = b.xs[i], fy = b.ys[i], ex = b.xs[j] - fx, ey = b.ys[j] - fy, size2 = ex * ex + ey * ey, size = Math.sqrt(size2);
            const nx = -ey / size, ny = ex / size, ox = a.cx - fx, oy = a.cy - fy, rate = vx * nx + vy * ny, distance = ox * nx + oy * ny;
            if (Math.abs(rate) > EPS) for (let side = -1; side <= 1; side += 2) {
                const t = (side * radius - distance) / rate;
                if (t < 0 || t > 1 || t >= first) continue;
                const along = ((ox + vx * t) * ex + (oy + vy * t) * ey) / size2;
                if (along >= 0 && along <= 1) first = t;
            }
            const vertex = circleTime([ox, oy], v, radius); if (vertex !== null) first = Math.min(first, vertex);
        }
        return first === Infinity ? null : first;
    }
    let enter = 0, leave = 1;
    const axis = (nx, ny) => {
        project(a, nx, ny); const al = lo, ah = hi; project(b, nx, ny); const bl = lo, bh = hi; const speed = vx * nx + vy * ny;
        if (Math.abs(speed) <= EPS) return !(bl - ah > EPS || al - bh > EPS);
        const x = (bl - ah - EPS) / speed, y = (bh - al + EPS) / speed;
        enter = Math.max(enter, Math.min(x, y)); leave = Math.min(leave, Math.max(x, y));
        return enter <= leave;
    };
    for (let i = 0; i < a.m; i++) if (!axis(a.ax[i], a.ay[i])) return null;
    for (let i = 0; i < b.m; i++) if (!axis(b.ax[i], b.ay[i])) return null;
    return enter <= 1 && leave >= 0 ? Math.max(0, enter) : null;
}

/** The deepest touching pair of pieces at two poses (null when none touch); `probed` holds the least separation. */
let probed = Infinity;
function probe(shape_a, pose_a, shape_b, pose_b) {
    let best = null, bestDepth = -Infinity, at_a = null, at_b = null, separation = Infinity;
    const A = placed(shape_a, pose_a, 0), B = placed(shape_b, pose_b, 1);
    for (const a of A) for (const b of B) {
        separate(a, b); if (gap < separation) separation = gap;
        if (gap <= EPS && (!best || Math.max(0, depth) > bestDepth)) { best = [normalX, normalY, depth, gap]; bestDepth = Math.max(0, depth); at_a = a; at_b = b; }
    }
    probed = separation;
    if (!best) return null;
    const [nx, ny, d] = best, pa = support(at_a, nx, ny), pb = support(at_b, -nx, -ny);
    return { normal: [nx, ny], penetration_depth: Math.max(0, d), world_point: [(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2], separation };
}

/** Geometry only. Normals point from A toward B. */
export class collisionDetector {
    static contact(shape_a, pose_a, shape_b, pose_b) {
        // Shapes whose reaches cannot meet cannot touch: skip the piece tests (most pairs a broad phase hands over).
        if (apart(shape_a, pose_a, shape_b, pose_b, TOUCH)) return null;
        return probe(shape_a, pose_a, shape_b, pose_b);
    }
    static separation(shape_a, pose_a, shape_b, pose_b) {
        let separation = Infinity;
        const A = placed(shape_a, pose_a, 0), B = placed(shape_b, pose_b, 1);
        for (const a of A) for (const b of B) { const g = pieceGap(a, b); if (g < separation) separation = g; }
        return separation;
    }
    /** Conservative advancement bounds translational AND rotational motion. No sampled tunnelling. */
    static sweep(shape_a, from_a, to_a, shape_b, from_b, to_b = from_b) {
        const circle_a = shape_a.packet ?? shape_a, circle_b = shape_b.packet ?? shape_b;
        const linearCenter = (shape, from, to) => from.rotation === to.rotation || !(shape.local_position?.[0] || shape.local_position?.[1]);
        if (circle_a.shape_type === 'circle' && circle_b.shape_type === 'circle' && linearCenter(circle_a, from_a, to_a) && linearCenter(circle_b, from_b, to_b)) {
            const ca = pieces(shape_a, from_a.position, from_a.rotation)[0], cb = pieces(shape_b, from_b.position, from_b.rotation)[0];
            const ea = pieces(shape_a, to_a.position, to_a.rotation)[0], eb = pieces(shape_b, to_b.position, to_b.rotation)[0];
            const offset = sub(cb.center, ca.center), travel = sub(sub(eb.center, cb.center), sub(ea.center, ca.center));
            const radius = ca.radius + cb.radius + EPS, c = dot(offset, offset) - radius * radius;
            const qa = dot(travel, travel), qb = 2 * dot(offset, travel);
            let fraction = 0;
            if (c > 0) {
                const disc = qb * qb - 4 * qa * c;
                if (qa <= EPS * EPS || qb >= 0 || disc < 0) return null;
                // This root form avoids cancellation when a small gap precedes a long sweep.
                fraction = 2 * c / (-qb + Math.sqrt(disc));
                if (fraction > 1) return null;
            }
            const a = { position: add(from_a.position, scale(sub(to_a.position, from_a.position), fraction)), rotation: from_a.rotation + (to_a.rotation - from_a.rotation) * fraction };
            const b = { position: add(from_b.position, scale(sub(to_b.position, from_b.position), fraction)), rotation: from_b.rotation + (to_b.rotation - from_b.rotation) * fraction };
            const at_a = add(ca.center, scale(sub(ea.center, ca.center), fraction)), at_b = add(cb.center, scale(sub(eb.center, cb.center), fraction)), normal = unit(sub(at_b, at_a));
            return { ...(this.contact(shape_a, a, shape_b, b) ?? { normal, penetration_depth: 0, separation: EPS, world_point: add(at_a, scale(normal, ca.radius)) }), fraction };
        }
        if (from_a.rotation === to_a.rotation && from_b.rotation === to_b.rotation) {
            const da = sub(to_a.position, from_a.position), db = sub(to_b.position, from_b.position); let first = Infinity;
            const A = placed(shape_a, from_a, 0), B = placed(shape_b, from_b, 1);
            for (const a of A) for (const b of B) { const t = translationFraction(a, da, b, db); if (t !== null) first = Math.min(first, t); }
            if (first === Infinity) return null;
            const pa = { position: add(from_a.position, scale(da, first)), rotation: from_a.rotation }, pb = { position: add(from_b.position, scale(db, first)), rotation: from_b.rotation };
            let contact = probe(shape_a, pa, shape_b, pb);
            if (!contact) {
                const A = placed(shape_a, pa, 0), B = placed(shape_b, pb, 1);
                for (const a of A) for (const b of B) { const candidate = pieceContact(a, b); if (!contact || candidate.separation < contact.separation) contact = candidate; }
            }
            return { ...contact, fraction: first };
        }
        const da = sub(to_a.position, from_a.position), db = sub(to_b.position, from_b.position);
        const ra = to_a.rotation - from_a.rotation, rb = to_b.rotation - from_b.rotation;
        const rate = length(sub(da, db)) + Math.abs(ra) * shapeReach(shape_a) + Math.abs(rb) * shapeReach(shape_b);
        const at = (from, d, r, t) => ({ position: add(from.position, scale(d, t)), rotation: from.rotation + r * t });
        let t = 0;
        for (let i = 0; i < 256; i++) {
            const a = at(from_a, da, ra, t), b = at(from_b, db, rb, t);
            const c = probe(shape_a, a, shape_b, b);
            if (c) return { ...c, fraction: t };
            if (rate <= EPS) return null;
            const gap = probed;
            // Within a hair of touching counts as touching: a grazing pair would otherwise creep on by EPS for ever.
            if (gap <= TOUCH) return { ...near(a, b, gap), fraction: t };
            t += Math.max(EPS / rate, gap / rate * 0.95);
            if (t > 1) return null;
        }
        // Two shapes that stay close while one turns fast advance by tiny steps and the budget runs out: they
        // are as good as touching where it stalled, so say so (never claim the rest of the motion is clear).
        const a = at(from_a, da, ra, t), b = at(from_b, db, rb, t);
        return { ...near(a, b, this.separation(shape_a, a, shape_b, b)), fraction: t, stalled: true };
    }
}
