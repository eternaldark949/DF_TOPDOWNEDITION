// ===== LV0 BASEMENT =====
// CORNERS: how a driver takes a right turn in the car it has. A street network's turn is one line for every vehicle, the
// widest arc between two lanes; where the kerb's corner comes close to them a wide car on that line would mount it, and a
// long one cannot turn tight enough to go round it from the middle of its lane. So, as a driver does, it takes the
// widest arc that keeps its side clear of the corner, and where its steering is not tight enough for that it first keeps
// out toward the far side of its lane, turns, and comes back to the middle after. A car the line already fits keeps it.

/** The settings and their defaults (units). */
export const CORNERS = Object.freeze({
    room: 8,          // kept between a car's side and the kerb's corner
    lock: 1.12,       // the tightest arc driven, over the car's own tightest (so the wheel has something left to correct with)
    over: .16,        // how far over its lane's far line it may swing (a share of the lane's width) where another lane its way is beside it
    keep: 12,         // and how far inside that line it keeps its side where the traffic beside it comes the other way (its nose and tail reach out as it turns)
    ease: 1.15,       // how long it takes to move out and back, over the shortest its steering allows
    step: .12         // the most the arc bends between two points (radians)
});

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1], cross = (a, b) => a[0] * b[1] - a[1] * b[0], len = v => Math.hypot(v[0], v[1]), unit = v => mul(v, 1 / len(v));
const right = d => [-d[1], d[0]];
const measure = points => { const out = [0]; for (let i = 1; i < points.length; i++) out.push(out[i - 1] + len(sub(points[i], points[i - 1]))); return out; };
function pointAt(points, cum, s) {
    let i = 1; while (i < points.length - 1 && cum[i] < s) i++;
    const t = Math.max(0, Math.min(1, (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1))); return add(points[i - 1], mul(sub(points[i], points[i - 1]), t));
}
const between = (points, cum, a, b) => [pointAt(points, cum, a), ...points.filter((_, i) => cum[i] > a + 1e-3 && cum[i] < b - 1e-3), pointAt(points, cum, b)];
/** How far a way stays within a unit of the straight line through `from` along `way`, going `reach` along it from `s` (back when negative). */
function straightFor(points, cum, s, reach, from, way) {
    const step = Math.sign(reach) * 20; let d = 0;
    while (Math.abs(d + step) <= Math.abs(reach) && Math.abs(cross(way, sub(pointAt(points, cum, s + d + step), from))) < 1) d += step;
    return Math.abs(d);
}

/**
 * The arc a car of `half` width and tightest turn `radius` takes from the line through `p0` along `d0` onto the one
 * through `p2` along `d2`, round the kerb's corner `kerb` on its right, where the network's own arc has radius `wide`:
 * keeping out from each line by `swing` ([before, after]) at most:
 * `{centre, radius, out: [before, after]}` (how far it keeps out from each line), or null when the network's arc does.
 */
export function cornerArc({ p0, d0, p2, d2, kerb, wide, half, radius, swing = [0, 0], room = CORNERS.room }) {
    const n0 = right(d0), n2 = right(d2), den = cross(n0, n2); if (Math.abs(den) < 1e-3) return null;
    // the centre `r - out` in from each line
    const at = (r, out) => { const a = dot(p0, n0) + r - Math.min(out, swing[0]), b = dot(p2, n2) + r - Math.min(out, swing[1]); return [(a * n2[1] - b * n0[1]) / den, (b * n0[0] - a * n2[0]) / den]; };
    const clear = (r, out) => r - half - len(sub(at(r, out), kerb)) >= room;
    if (wide >= radius && clear(wide, 0)) return null;
    let r = radius, out = 0;
    if (clear(radius, 0)) { let hi = Math.max(wide, radius); if (clear(hi, 0)) r = hi; else for (let k = 0; k < 12; k++) { const mid = (r + hi) / 2; if (clear(mid, 0)) r = mid; else hi = mid; } }
    else for (const most = Math.max(...swing); out < most && !clear(r, out);) out = Math.min(most, out + 1);
    return { centre: at(r, out), radius: r, out: swing.map(s => Math.min(out, s)) };
}

/**
 * A route's way (`points`, over its lane `spans`) as a car of `half` width and tightest turn `radius` drives it: its
 * right turns round a kerb (`laneOf(id).corner`, the street network's) by `cornerArc`. Returns `{points, lengths}`, a length
 * along the new way for each span.
 */
export function fitCorners(points, spans, laneOf, { half, radius }) {
    const cum = measure(points), marks = [0]; for (const s of spans) marks.push(marks.at(-1) + s.to - s.from);
    const same = { points, lengths: spans.map(s => s.to - s.from) };
    if (Math.abs(marks.at(-1) - cum.at(-1)) > 1) return same;   // (not a way along its spans)
    const tight = radius * CORNERS.lock, windows = [];
    spans.forEach((span, i) => {
        const corner = laneOf(span.lane_id)?.corner;
        if (!corner || !i || i === spans.length - 1 || span.from > 1) return;
        const { from: p0, to: p2, headings: [d0, d2] } = corner;
        const c = cornerArc({ p0, d0, p2, d2, kerb: corner.kerb, wide: corner.radius, half, radius: tight, swing: corner.lanes.map(({ width, beside }) => Math.max(0, width / 2 - half + (beside ? CORNERS.over * width : -CORNERS.keep))) });
        if (!c) return;
        const A = sub(c.centre, mul(right(d0), c.radius)), B = sub(c.centre, mul(right(d2), c.radius)), a = dot(sub(A, p0), d0), b = dot(sub(B, p2), d2);
        // the straight there is before and after, half of a road between two corners for each
        const before = straightFor(points, cum, marks[i], -(marks[i] - marks[i - 1]) * (i > 1 ? .5 : 1), p0, d0), after = straightFor(points, cum, marks[i + 1], (marks[i + 2] - marks[i + 1]) * (i < spans.length - 2 ? .5 : 1), p2, d2);
        const ease = [Math.min(before + a, Math.sqrt(6 * c.out[0] * tight) * CORNERS.ease), Math.min(after - b, Math.sqrt(6 * c.out[1] * tight) * CORNERS.ease)];
        if (ease[0] < 0 || ease[1] < 0) return;   // (no road to do it on)
        const way = [], smooth = t => t * t * (3 - 2 * t), n0 = right(d0), n2 = right(d2);
        // (from the turn's end at the latest: past it the network's own arc would lead the car off its line)
        const out_at = a - ease[0], in_at = b + ease[1], start = Math.min(0, out_at), end = Math.max(0, in_at), eases = 8;
        if (start < out_at) way.push([...p0]);
        for (let k = 0; k < eases && ease[0] > 1; k++) way.push(add(add(p0, mul(d0, out_at + ease[0] * k / eases)), mul(n0, -c.out[0] * smooth(k / eases))));
        const from = Math.atan2(-n0[1], -n0[0]), turn = Math.atan2(cross(d0, d2), dot(d0, d2)), count = Math.ceil(Math.abs(turn) / CORNERS.step);
        for (let k = 0; k <= count; k++) { const h = from + turn * k / count; way.push(add(c.centre, [Math.cos(h) * c.radius, Math.sin(h) * c.radius])); }
        for (let k = 1; k <= eases && ease[1] > 1; k++) way.push(add(add(p2, mul(d2, b + ease[1] * k / eases)), mul(n2, -c.out[1] * (1 - smooth(k / eases)))));
        if (end > in_at) way.push([...p2]);
        // where the new way crosses the turn's two ends (its lines on the road)
        const w = measure(way), crossing = (p, d) => { for (let k = 1; k < way.length; k++) { const s = dot(sub(way[k - 1], p), d), e = dot(sub(way[k], p), d); if (s <= 0 && e > 0) return w[k - 1] + (w[k] - w[k - 1]) * -s / (e - s); } return null; };
        const first = start === 0 ? 0 : crossing(p0, d0), last = end === 0 ? w.at(-1) : crossing(p2, d2);
        if (first === null || last === null || !(last > first)) return;
        windows.push({ i, from: marks[i] + start, to: marks[i + 1] + end, way, first, last });
    });
    if (!windows.length) return same;
    const out = [], moved = [...marks]; let cursor = 0, walked = 0, next = 0;
    const push = p => { const last = out.at(-1); if (!last || len(sub(p, last)) > 1e-3) { if (last) walked += len(sub(p, last)); out.push(p); } };
    const keep = to => { const base = walked - cursor; for (; next < marks.length && marks[next] <= to + 1e-6; next++) moved[next] = base + marks[next]; for (const p of between(points, cum, cursor, to)) push(p); };
    for (const w of windows) {
        if (w.from < cursor) continue;
        keep(w.from); const base = walked;
        for (const p of w.way) push(p);
        moved[w.i] = base + w.first; moved[w.i + 1] = base + w.last; next = Math.max(next, w.i + 2); cursor = w.to;
    }
    keep(cum.at(-1)); moved[marks.length - 1] = walked;
    return { points: out, lengths: spans.map((_, i) => moved[i + 1] - moved[i]) };
}
