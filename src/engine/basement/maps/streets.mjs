// ===== LV0 BASEMENT =====
// STREETS: a map's roads, junctions, pavements and crosswalks turned into one navigation network, as data. Roads are
// centrelines with a number of lanes each way; where a road passes through a junction (an authored one, or where its
// end meets another road) it is cut into arms, each arm a lane per lane each way, driven on the right. Through each
// junction the lanes join by turns (straight on in the same lane, right from the kerb lane, left from the inner lane),
// each turn a lane of its own, under a signal of its junction's phase. Pavements and crosswalks become lanes on foot;
// a crosswalk is a walkway the cars crossing it stop before while someone is on it, and those on foot cross it while
// the road it crosses has a red light. The result is plain data for a roadNetwork, a trafficController and agents.

import { drivewayWays } from './driveways.mjs';

/** The street network's settings and their defaults. */
export const STREETS = Object.freeze({
    lane_width: 60,            // across one lane, when a road does not say
    speed_limit: 180,          // along a road that does not give its own `speed_limit`, units a second
    turn_speed: 90,            // through a turn, when the map's `streets` do not give `turn_speed` (straight on: the slower of the two roads)
    turn_samples: 6,           // points along a turn's curve, at least (a wide turn gets one for every `turn_step` radians it turns)
    turn_step: .15,            // the most a turn's curve bends between two of its points (radians)
    crosswalk_reach: 40,       // a crosswalk across a road this near a junction (or overlapping it) belongs to the junction: its turns start before it and end past it
    straight_angle: .6,        // a turn within this many radians of straight on is straight on
    left_lanes: true,          // on a road with two lanes or more each way, the inside lane is for turning left where its junction has a left turn (cars bound left keep to it; going on, a car keeps out of it)
    opposite_together: true,   // the two ways in facing each other share a green (a left turn gives way to what comes the other way)
    left_in_gap: true,         // on a way in of one lane, a left turn may also go on the straight-on green when nothing comes the other way
    turn_room: .6,             // two turns closer than this many lane widths cross: a car does not go into one while another is on the other
    sharpest_turn: 2.2,        // no turn sharper than this many radians (about 126 degrees): a car cannot make it inside the junction without swinging into the oncoming lane
    join: 120,                 // a pavement end this near another foot end is joined to it
    stop_setback: 4,           // a car stops this far before a stop line or a crosswalk
    box_exit: 110,             // past a junction, how far a car must have room (and the crosswalk be clear) before it goes in
    bar_back: 8,               // a light's stop bar, this far behind its stop line
    bar_inset: 5,              // and this far in from the centre line and the kerb
    head_at: [6, 22],          // a light's head: this far on from its bar, and out past the kerb
    left_head: 24,             // a left-turn light's head, this much further on than its way's other
    strip_inset: [3, 7],       // a crossing's walk strips: in from its ends, and from its sides
    drive_room: 120,           // the room a car coming out of a lot, or turning into one, wants past the pavement it crosses
    car: 'car', foot: 'foot'   // the profiles on the lanes
});

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], add = (a, b) => [a[0] + b[0], a[1] + b[1]], mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1], len = v => Math.hypot(v[0], v[1]), unit = v => { const l = len(v) || 1; return [v[0] / l, v[1] / l]; }, cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const right = d => [-d[1], d[0]];   // the right hand of a heading, y down
const angleDelta = (a, b) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return d; };
const heading = d => Math.atan2(d[1], d[0]);
const round = p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];

function lengths(points) { const out = [0]; for (let i = 1; i < points.length; i++) out.push(out[i - 1] + len(sub(points[i], points[i - 1]))); return out; }
function at(points, cum, s) {
    s = Math.max(0, Math.min(cum.at(-1), s)); let i = 1; while (i < points.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1); return add(points[i - 1], mul(sub(points[i], points[i - 1]), t));
}
function slice(points, cum, a, b) { const out = [at(points, cum, a)]; for (let i = 1; i < points.length - 1; i++) if (cum[i] > a + 1e-6 && cum[i] < b - 1e-6) out.push(points[i]); out.push(at(points, cum, b)); return out; }
/** A polyline moved `d` to its right, each corner along the mean of its two segments' normals. */
function offset(points, d) {
    return points.map((p, i) => {
        const a = unit(sub(points[Math.min(i + 1, points.length - 1)], points[Math.max(i - 1, 0)]));
        return add(p, mul(right(a), d));
    });
}
/** The stretches [enter, leave] of a polyline inside a convex polygon, by distance along it. */
function clip(points, cum, poly) {
    const out = []; let inside = null;
    const contains = p => { let sign = 0; for (let i = 0; i < poly.length; i++) { const c = cross(sub(poly[(i + 1) % poly.length], poly[i]), sub(p, poly[i])); if (Math.abs(c) < 1e-9) continue; const s = Math.sign(c); if (sign && s !== sign) return false; sign = s; } return true; };
    for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i], d = sub(b, a); let t0 = 0, t1 = 1, ok = true;
        // Cyrus-Beck against each edge, whichever way the polygon winds.
        const centre = poly.reduce((s, p) => add(s, mul(p, 1 / poly.length)), [0, 0]);
        for (let k = 0; k < poly.length && ok; k++) {
            const p = poly[k], q = poly[(k + 1) % poly.length], e = sub(q, p); let n = right(e); if ((n[0] * (centre[0] - p[0]) + n[1] * (centre[1] - p[1])) < 0) n = mul(n, -1);
            const num = n[0] * (a[0] - p[0]) + n[1] * (a[1] - p[1]), den = n[0] * d[0] + n[1] * d[1];
            if (Math.abs(den) < 1e-12) { if (num < 0) ok = false; continue; }
            const t = -num / den; if (den > 0) t0 = Math.max(t0, t); else t1 = Math.min(t1, t);
            if (t0 > t1) ok = false;
        }
        if (!ok) { if (inside) { out.push(inside); inside = null; } continue; }
        const s0 = cum[i - 1] + t0 * (cum[i] - cum[i - 1]), s1 = cum[i - 1] + t1 * (cum[i] - cum[i - 1]);
        if (inside && Math.abs(inside[1] - s0) < 1e-6) inside[1] = s1; else { if (inside) out.push(inside); inside = [s0, s1]; }
        if (t1 < 1) { out.push(inside); inside = null; }
    }
    if (inside) out.push(inside);
    return out.filter(([a, b]) => b - a > 1e-6 || contains(at(points, cum, a)));
}
const rectPoly = r => r.poly ?? [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];
/** Where a lane's polyline first enters a convex polygon and leaves it again, by distance along it, or null. */
function through(points, poly) { const cum = lengths(points), parts = clip(points, cum, poly); return parts.length ? [parts[0][0], parts.at(-1)[1]] : null; }
function bezier(a, c, b, samples) { const out = []; for (let i = 1; i < samples; i++) { const t = i / samples, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]); } return out; }
/**
 * The widest circular arc from `p0` (heading `d0`) round to `p2` (heading `d2`) that keeps to both lanes: tangent to each
 * at the same distance from their corner `c`, straight on from the farther end to it. Its inner points (no ends), or null
 * where the corner is not ahead of `p0` and behind `p2`.
 */
function arc(p0, d0, c, p2, d2, samples, step) {
    const t0 = dot(sub(c, p0), d0), t2 = dot(sub(p2, c), d2);
    if (!(t0 > 1e-6 && t2 > 1e-6)) return null;
    const turn = angleDelta(heading(d0), heading(d2)), half = Math.abs(turn) / 2, T = Math.min(t0, t2), radius = T / Math.tan(half);
    const a = sub(c, mul(d0, T)), b = add(c, mul(d2, T)), side = Math.sign(turn), n = mul(right(d0), side), centre = add(a, mul(n, radius));
    const from = heading(sub(a, centre)), count = Math.max(samples, Math.ceil(Math.abs(turn) / step)), out = [];
    if (t0 - T > 1) out.push(a);
    for (let i = 1; i < count; i++) { const h = from + turn * i / count; out.push(add(centre, [Math.cos(h) * radius, Math.sin(h) * radius])); }
    if (t2 - T > 1) out.push(b);
    return out;
}
/**
 * The kerb a right turn goes round, for a driver to fit its own car to: `{from, to, headings: [in, out], kerb, radius, lanes:
 * [{width, beside}, {width, beside}]}`: the turn's two ends and the ways through them, the corner where the two roads' kerbs meet, the radius of
 * the turn's own arc, and for the lane in and the lane out its width and whether another lane the same way is beside it. Null when the kerbs never meet.
 */
function kerbCorner(a, b, p0, d0, p2, d2, c, roads) {
    const edge = l => { const r = roads.find(x => x.id === l.road); return r.thickness / 2 - (l.k + .5) * r.lane_width; };
    const kerb = meet(add(p0, mul(right(d0), edge(a))), d0, add(p2, mul(right(d2), edge(b))), d2); if (!kerb || !c) return null;
    const T = Math.min(dot(sub(c, p0), d0), dot(sub(p2, c), d2)), half = Math.abs(angleDelta(heading(d0), heading(d2))) / 2;
    return { from: [...p0], to: [...p2], headings: [d0, d2], kerb: round(kerb), radius: Math.max(0, Math.round(T / Math.tan(half))), lanes: [a, b].map(l => ({ width: roads.find(x => x.id === l.road).lane_width, beside: l.per_side > 1 })) };
}
/** A polyline's length. */
const spread = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
/** The least distance between two polylines. */
function apart(p, q) {
    const seg = (a, b, c) => { const d = sub(b, a), l = dot(d, d), t = l ? Math.max(0, Math.min(1, dot(sub(c, a), d) / l)) : 0; return len(sub(c, add(a, mul(d, t)))); };
    const crosses = (a, b, c, e) => { const d1 = cross(sub(b, a), sub(c, a)), d2 = cross(sub(b, a), sub(e, a)), d3 = cross(sub(e, c), sub(a, c)), d4 = cross(sub(e, c), sub(b, c)); return d1 * d2 < 0 && d3 * d4 < 0; };
    let best = Infinity;
    for (let i = 1; i < p.length; i++) for (let k = 1; k < q.length; k++) {
        if (crosses(p[i - 1], p[i], q[k - 1], q[k])) return 0;
        best = Math.min(best, seg(p[i - 1], p[i], q[k - 1]), seg(p[i - 1], p[i], q[k]), seg(q[k - 1], q[k], p[i - 1]), seg(q[k - 1], q[k], p[i]));
    }
    return best;
}
const box = ps => { const b = [Infinity, Infinity, -Infinity, -Infinity]; for (const p of ps) { b[0] = Math.min(b[0], p[0]); b[1] = Math.min(b[1], p[1]); b[2] = Math.max(b[2], p[0]); b[3] = Math.max(b[3], p[1]); } return b; };
const overlaps = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
function meet(p, d, q, e) { const den = cross(d, e); if (Math.abs(den) < 1e-6) return null; const t = cross(sub(q, p), e) / den; return add(p, mul(d, t)); }

/** A way of straight lines with its corners rounded by `radius`, or less where a line between two corners is too short for it. */
function rounded(points, radius) {
    const out = [points[0]];
    for (let i = 1; i < points.length - 1; i++) {
        const p = points[i], a = sub(p, points[i - 1]), b = sub(points[i + 1], p), da = unit(a), db = unit(b), turn = angleDelta(heading(da), heading(db)); if (Math.abs(turn) < .02) { out.push(p); continue; }
        const half = Math.tan(Math.abs(turn) / 2), room = Math.min(len(a) * (i > 1 ? .5 : 1), len(b) * (i < points.length - 2 ? .5 : 1)), r = Math.min(radius, room / half), t = r * half;
        const from = sub(p, mul(da, t)), centre = add(from, mul(right(da), Math.sign(turn) * r)), n = Math.max(2, Math.ceil(Math.abs(turn) / .12)), h = heading(sub(from, centre));
        for (let k = 0; k <= n; k++) out.push(add(centre, [Math.cos(h + turn * k / n) * r, Math.sin(h + turn * k / n) * r]));
    }
    out.push(points.at(-1));
    return out.filter((p, i) => !i || len(sub(p, out[i - 1])) > .5);
}
// A way through a lot as a lane: off the road's lane beside it, over the pavement, past its stop and back out onto the same lane. A car
// crosses the pavement once nobody is on it there or about to be, and comes out into a gap in the lane.
function wayThrough(w, lanes, S) {
    const k = w.along ? 0 : 1, t = w.through, side = p => w.way * (p[1 - k] - w.edge);   // (across the road's edge: above 0 in the lot)
    const holds = l => { const u = l.all.map(p => p[k]); return [w.enter.at, w.leave.at].every(v => v > Math.min(...u) && v < Math.max(...u)); };
    const on = lanes.filter(l => l.kind === 'road' && l.road === w.road && holds(l)).sort((a, b) => Math.abs(side(a.all[0])) - Math.abs(side(b.all[0])))[0];
    if (!on) throw new TypeError(`${w.id}: no lane of road ${w.road} runs past both ${w.enter.at} and ${w.leave.at}`);
    const cum = lengths(on.all), sign = Math.sign(on.all.at(-1)[k] - on.all[0][k]), s = v => (v - on.all[0][k]) * sign, a = s(w.enter.at), b = s(w.leave.at);
    if (!(b > a)) throw new TypeError(`${w.id}: the lane beside it runs from ${w.leave.at} to ${w.enter.at}, so it goes in there and out here`);
    const from = Math.max(0, a - t.turn), to = Math.min(cum.at(-1), b + t.turn);
    const all = rounded([at(on.all, cum, from), at(on.all, cum, a), ...t.by, at(on.all, cum, b), at(on.all, cum, to)], t.turn).map(round), along = lengths(all), length = along.at(-1);
    let stop = 0, best = Infinity; for (let x = 0; x <= length; x += 4) { const d = len(sub(at(all, along, x), t.stop)); if (d < best) { best = d; stop = x; } }
    const over = (v, first, step) => { for (let x = first; x >= 0 && x <= length; x += step) if (side(at(all, along, x)) >= v) return Math.round(x); return Math.round(first); };
    const into = over(0, 0, 2), out = over(w.leave.depth, length, -2);
    const stops = [
        { distance: into, yields: `${w.id}:in`, clearance: w.enter.depth + S.drive_room, clear: { area: w.enter.area.map(v => Math.round(v)) } },
        { distance: out, yields: `${w.id}:out`, clearance: Math.round(length - out), clear: { area: w.leave.area.map(v => Math.round(v)) }, joins: [{ lane_id: on.lane_id, from: Math.round(Math.max(0, b - S.drive_room / 2)), to: Math.round(to) }] }
    ];
    return { visit_id: w.id, on: on.lane_id, from, to, stop, stay: [...t.stay], most: t.most, chance: t.chance, every: t.every,
        lane: { lane_id: w.id, points: all, length, speed_limit: t.speed, kind: 'visit', stops } };
}

/**
 * The street network of a map's `streets` (`{roads: [{id, lanes, lane_width, thickness, speed_limit?, stops: [[x, y, ...]]}],
 * intersections: [{id, x, y, w, h, poly?}], turn_speed?}`), `pavements` ([{x, y, w, h}]) and `crosswalks` ([{x, y, w, h,
 * orientation: 'H' | 'V' | 'D', poly?, axis?}]): `{nodes: [{node_id, position}], lanes: [{lane_id, from, to, points,
 * speed_limit, profiles, kind, ...}], junctions: [{junction_id, position, phases: [[signal_id]]}] (a phase for each way in, round the junction), crossings:
 * [{walkway_id, lane_id, width, waits_for: [signal_id], walks_with: [signal_id], area, outline}]}` (a junction also has its `area` and
 * `outline`; a crossing walks with the greens in `walks_with`, which bring no car straight over it, else in the walk). A car lane's `stops` are `[{distance, signal_id | walkway_id}]`
 * along it, ready for a traffic route. `kind` is `road` (an arm's lane), `turn` (through a junction), `pavement` or
 * `crossing`. `visits` are the ways through a lot (`driveways` with a `through`): `[{visit_id, lane, on, from, to, stop, stay, most,
 * chance, every}]`, a `lane` that leaves the road lane `on` at `from` along it and joins it again at `to`. They are no part of the lanes: only a car calling in takes one.
 */
export function streetNetwork({ streets = null, pavements = [], crosswalks = [], driveways = [], size = null } = {}, settings = {}) {
    const S = { ...STREETS, ...settings }, nodes = new Map(), lanes = [], turn_speed = streets?.turn_speed ?? S.turn_speed;
    const node = (id, p) => { if (!nodes.has(id)) nodes.set(id, { node_id: id, position: round(p) }); return id; };
    const roads = (streets?.roads ?? []).filter(r => Array.isArray(r.stops) && r.stops.length >= 2).map(r => {
        const points = r.stops.map(s => [s[0], s[1]]).filter((p, i, a) => !i || len(sub(p, a[i - 1])) > 1e-6), cum = lengths(points);
        return { id: String(r.id), name: r.name ?? null, speed_limit: r.speed_limit ?? S.speed_limit, per_side: Math.max(1, r.lanes | 0), lane_width: r.lane_width ?? S.lane_width, thickness: r.thickness ?? 2 * Math.max(1, r.lanes | 0) * (r.lane_width ?? S.lane_width), points, cum };
    });
    // Junctions: the authored ones, and one where a road ends on another road's carriageway.
    const junctions = (streets?.intersections ?? []).map(j => ({ id: String(j.id), poly: rectPoly(j) }));
    for (const r of roads) for (const [end, s] of [['start', 0], ['end', r.cum.at(-1)]]) {
        const p = at(r.points, r.cum, s);
        if (junctions.some(j => clip([p, add(p, [1e-3, 0])], [0, 1e-3], j.poly).length)) continue;
        const host = roads.find(o => o !== r && (() => { let best = Infinity; for (let i = 1; i < o.points.length; i++) { const a = o.points[i - 1], b = o.points[i], d = sub(b, a), t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]))); best = Math.min(best, len(sub(p, add(a, mul(d, t))))); } return best < o.thickness / 2; })());
        if (!host) continue;
        const h = Math.max(host.thickness, r.thickness) / 2;
        junctions.push({ id: `${r.id}:${end}`, poly: [[p[0] - h, p[1] - h], [p[0] + h, p[1] - h], [p[0] + h, p[1] + h], [p[0] - h, p[1] + h]] });
    }
    for (const j of junctions) j.centre = j.poly.reduce((s, p) => add(s, mul(p, 1 / j.poly.length)), [0, 0]);
    // Each road cut into arms between the junctions it passes through; each arm a lane per lane each way.
    const arms = [];
    for (const r of roads) {
        const cuts = []; for (const j of junctions) for (const [a, b] of clip(r.points, r.cum, j.poly)) cuts.push({ j, a, b });
        // A junction's crosswalks are part of it: its arms end before them, so its turns have the room to curve.
        const walks = crosswalks.flatMap(x => clip(r.points, r.cum, rectPoly(x)));
        for (const c of cuts) for (const [a, b] of walks) {
            if (a < c.a && b > c.a - S.crosswalk_reach) c.a = Math.min(c.a, a);
            if (b > c.b && a < c.b + S.crosswalk_reach) c.b = Math.max(c.b, b);
        }
        cuts.sort((x, y) => x.a - y.a);
        let from = 0, from_j = null, n = 0;
        const arm = (a, b, ja, jb) => {
            if (b - a < 1) return;
            const centre = slice(r.points, r.cum, a, b), id = `${r.id}.${n++}`, rec = { id, road: r, from: ja, to: jb, lanes: [] };
            for (const [dir, line, start_j, end_j] of [['f', centre, ja, jb], ['b', [...centre].reverse(), jb, ja]]) for (let k = 0; k < r.per_side; k++) {
                const points = offset(line, (k + .5) * r.lane_width).map(round), lane_id = `${id}${dir}${k}`;
                const lane = { lane_id, from: node(`${lane_id}:in`, points[0]), to: node(`${lane_id}:out`, points.at(-1)), points: points.slice(1, -1), all: points, speed_limit: r.speed_limit, profiles: [S.car], kind: 'road', road: r.id, name: r.name, arm: id, k, per_side: r.per_side, from_junction: start_j?.id ?? null, to_junction: end_j?.id ?? null, stops: [] };
                lanes.push(lane); rec.lanes.push(lane);
            }
            arms.push(rec);
        };
        for (const c of cuts) { arm(from, c.a, from_j, c.j); from = c.b; from_j = c.j; }
        arm(from, r.cum.at(-1), from_j, null);
    }
    // Through each junction: the turns, each under its phase's signal.
    const out_junctions = [];
    for (const j of junctions) {
        const ins = lanes.filter(l => l.kind === 'road' && l.to_junction === j.id), outs = lanes.filter(l => l.kind === 'road' && l.from_junction === j.id);
        if (!ins.length || !outs.length) continue;
        const end_heading = l => unit(sub(l.all.at(-1), l.all.at(-2))), start_heading = l => unit(sub(l.all[1], l.all[0]));
        // A phase for each way in, in turn round the junction (straight on, right and left together), the two ways in
        // facing each other together where `opposite_together`: then a left turn gives way to what comes the other way,
        // and no car goes into a turn while another is on one that crosses it.
        const axis = heading(end_heading(ins[0])), phase = l => (Math.round(angleDelta(axis, heading(end_heading(l))) / (Math.PI / 2)) + 4) % 4;
        // (only where that leaves two greens or more: two ways in facing each other and nothing else keep a light each)
        const quads = new Set(ins.map(phase)), pairs = S.opposite_together && new Set([...quads].map(q => quads.has((q + 2) % 4) ? q % 2 : q)).size > 1;
        const group = q => pairs && quads.has((q + 2) % 4) ? q % 2 : q, signalled = quads.size > 1, used = new Set(), turns = [], cands = [];
        for (const a of ins) for (const b of outs) {
            if (a.arm === b.arm) continue;   // (no U-turns)
            const ha = end_heading(a), hb = start_heading(b), turn = angleDelta(heading(ha), heading(hb));
            const kind = Math.abs(turn) < S.straight_angle ? 'straight' : Math.abs(turn) > S.sharpest_turn ? null : turn > 0 ? 'right' : 'left';
            if (kind) cands.push({ a, b, ha, hb, kind });
        }
        // (a way in's inside lane is for its left turns, where it has any and another lane to go on in)
        const lefty = new Set(cands.filter(c => c.kind === 'left').map(c => c.a.lane_id)), left_only = a => S.left_lanes && a.per_side > 1 && a.k === 0 && lefty.has(a.lane_id);
        for (const { a, b, ha, hb, kind } of cands) {
            // Straight on in the same lane; from a middle lane (no turns of its own) also into the lanes either side; and
            // from the lane next to a left-turn lane into the next arm's (to turn left at the next junction).
            const middle = a.k > 0 && a.k < a.per_side - 1;
            if (kind === 'straight' && (left_only(a) || !(a.k === b.k || (a.k >= b.per_side && b.k === b.per_side - 1) || (middle && Math.abs(a.k - b.k) === 1) || (S.left_lanes && a.k === 1 && b.k === 0 && b.per_side > 1)))) continue;
            if (kind === 'right' && !(a.k === a.per_side - 1 && b.k === b.per_side - 1)) continue;
            // left from the inside lane, into the inside lane or (to go on at the next junction) the one beside it
            if (kind === 'left' && !(a.k === 0 && (b.k === 0 || (S.left_lanes && b.per_side > 1 && b.k === 1)))) continue;
            const p0 = a.all.at(-1), p2 = b.all[0], c = kind === 'straight' ? null : meet(p0, ha, p2, hb);
            const points = (c ? arc(p0, ha, c, p2, hb, S.turn_samples, S.turn_step) ?? bezier(p0, c, p2, S.turn_samples) : []).map(round);
            // (a way in facing another turns left on a green of its own: both ways' left turns together, then their straight on and right)
            const paired = pairs && quads.has((phase(a) + 2) % 4), signal_id = signalled ? `${j.id}/${phase(a)}${paired && kind === 'left' ? 'L' : ''}` : null;
            if (signal_id) used.add(signal_id);
            const t = { lane_id: `${a.lane_id}>${b.lane_id}`, from: a.to, to: b.from, points, all: [p0, ...points, p2], speed_limit: kind === 'straight' ? Math.min(a.speed_limit, b.speed_limit) : turn_speed, profiles: [S.car], kind: 'turn', turn: kind, junction: j.id, signal_id, stops: [] };
            if (kind === 'right') { const corner = kerbCorner(a, b, p0, ha, p2, hb, c, roads); if (corner) t.corner = corner; }
            lanes.push(t); turns.push({ t, a, b, quad: phase(a), room: S.turn_room * Math.min(a.road ? roads.find(r => r.id === a.road)?.lane_width ?? S.lane_width : S.lane_width, b.road ? roads.find(r => r.id === b.road)?.lane_width ?? S.lane_width : S.lane_width) });
        }
        // Turns green at once that cross (or come out into one lane): a car waits at its line while one is on the other.
        // A left turn also gives way to cars coming the other way into one it crosses.
        // The greens round the junction: for two ways in facing each other, their left turns, then their straight on and right.
        const phases = [];
        for (const q of [0, 1, 2, 3]) {
            if (group(q) !== q) continue;
            const mine = [q, (q + 2) % 4].filter((x, i) => (!i || group(x) === q) && quads.has(x));
            for (const ids of [mine.map(x => `${j.id}/${x}L`), mine.map(x => `${j.id}/${x}`)]) { const live = ids.filter(id => used.has(id)); if (live.length) phases.push(live); }
        }
        const phase_of = new Map(phases.flatMap((ids, k) => ids.map(id => [id, k])));
        // Turns green at once that cross (or come out into one lane): a car waits at its line while one is on the other.
        if (signalled) for (const u of turns) for (const v of turns) {
            if (u === v || u.a === v.a || phase_of.get(u.t.signal_id) !== phase_of.get(v.t.signal_id)) continue;
            if (u.t.to !== v.t.to && apart(u.t.all, v.t.all) >= Math.min(u.room, v.room)) continue;
            // (two lanes of one way in go on their green side by side: where one changes lanes into the other's way, one falls
            // in behind the other as they go, the one that keeps its lane first)
            if (u.a.arm === v.a.arm) { const shift = x => Math.abs(x.t.turn === 'straight' ? x.a.k - x.b.k : 0); (u.t.merges ??= []).push({ lane_id: v.t.lane_id, length: spread(v.t.all), from: v.a.lane_id, from_length: spread(v.a.all), first: Math.sign(shift(u) - shift(v)) }); continue; }
            (u.t.box ??= []).push(v.t.lane_id);
        }
        // On a way in of one lane, a left turn may also go on its way's straight-on green, in a gap: while no car is on a
        // turn green then that crosses it, and none coming the other way will be at its line within a few seconds.
        if (signalled && S.left_in_gap) for (const u of turns) {
            if (u.t.turn !== 'left' || !u.t.signal_id.endsWith('L') || u.a.per_side !== 1) continue;
            const signal_id = u.t.signal_id.slice(0, -1), k = phase_of.get(signal_id); if (k === undefined) continue;
            const gap = { signal_id, box: [], oncoming: [] };
            for (const v of turns) {
                if (v === u || v.a === u.a || phase_of.get(v.t.signal_id) !== k) continue;
                if (u.t.to !== v.t.to && apart(u.t.all, v.t.all) >= Math.min(u.room, v.room)) continue;
                gap.box.push(v.t.lane_id); (v.t.box ??= []).push(u.t.lane_id);   // (and that turn waits while this one is on its way through)
                if (v.quad !== u.quad && !gap.oncoming.includes(v.a)) gap.oncoming.push(v.a);
            }
            u.t.gap = gap;
        }
        const [l, t, r, b] = box(j.poly);
        out_junctions.push({ junction_id: j.id, position: round(j.centre), phases, area: { left: l, top: t, right: r, bottom: b }, outline: j.poly.map(round) });
    }
    // On foot: each pavement along its length, each crosswalk across its road, joined end to end.
    const foot = [];
    pavements.forEach((p, i) => {
        const along = p.w >= p.h, c = along ? [[p.x, p.y + p.h / 2], [p.x + p.w, p.y + p.h / 2]] : [[p.x + p.w / 2, p.y], [p.x + p.w / 2, p.y + p.h]];
        foot.push({ lane_id: `pave${i}`, ends: c, kind: 'pavement' });
    });
    crosswalks.forEach((x, i) => {
        let ends, width;   // (the walk across, from kerb to kerb, and how wide the crossing is)
        if (x.orientation === 'D' && x.axis) { const { ux, uy, nx, ny, ox, oy, a0 = 0, a1 = 0, hT } = x.axis, c = [ox + ux * (a0 + a1) / 2, oy + uy * (a0 + a1) / 2]; ends = [add(c, mul([nx, ny], -hT)), add(c, mul([nx, ny], hT))]; width = Math.abs(a1 - a0); }
        else { const along = x.w >= x.h; ends = along ? [[x.x, x.y + x.h / 2], [x.x + x.w, x.y + x.h / 2]] : [[x.x + x.w / 2, x.y], [x.x + x.w / 2, x.y + x.h]]; width = Math.min(x.w, x.h); }
        foot.push({ lane_id: `cross${i}`, ends, width, kind: 'crossing', walkway_id: `cross${i}`, poly: rectPoly(x) });
    });
    // Ends that touch are one node; a loose end is joined to the nearest other end within `join`.
    const ends = foot.flatMap(f => f.ends.map((p, e) => ({ f, e, p, id: null })));
    const near = (a, b) => len(sub(a.p, b.p));
    for (const a of ends) if (!a.id) { a.id = `${a.f.lane_id}:${a.e ? 'b' : 'a'}`; for (const b of ends) if (!b.id && b.f !== a.f && near(a, b) < 14) b.id = a.id; }
    for (const a of ends) node(a.id, a.p);
    // Pavements meet side on (one runs into the side of another, or two cross): each is cut where another's end
    // reaches it, or where they cross, and joined there. Crosswalks are never cut: each stays one walkway.
    const cuts = new Map(foot.map(f => [f, []])), joins = [];
    const reach = S.join / 3;
    for (const f of foot) if (f.kind === 'pavement') {
        const [p, q] = f.ends, d = sub(q, p), L2 = d[0] * d[0] + d[1] * d[1], L = Math.sqrt(L2);
        for (const e of ends) {
            if (e.f === f) continue;
            const t = ((e.p[0] - p[0]) * d[0] + (e.p[1] - p[1]) * d[1]) / L2; if (t * L < 14 || (1 - t) * L < 14) continue;
            const c = add(p, mul(d, t)); if (len(sub(c, e.p)) > reach) continue;
            if (!cuts.get(f).some(k => Math.abs(k.t - t) * L < 14)) cuts.get(f).push({ t, id: `${f.lane_id}@${cuts.get(f).length}`, p: c });
            joins.push([e, cuts.get(f).find(k => Math.abs(k.t - t) * L < 14)]);
        }
        for (const g of foot) if (g !== f && g.kind === 'pavement' && g.lane_id > f.lane_id) {
            const [r, w] = g.ends, e = sub(w, r), den = cross(d, e); if (Math.abs(den) < 1e-9) continue;
            const t = cross(sub(r, p), e) / den, u = cross(sub(r, p), d) / den, Lg = len(e);
            if (t * L < 14 || (1 - t) * L < 14 || u * Lg < 14 || (1 - u) * Lg < 14) continue;
            const c = add(p, mul(d, t)), have_f = cuts.get(f).find(k => Math.abs(k.t - t) * L < 14), have_g = cuts.get(g).find(k => Math.abs(k.t - u) * Lg < 14);
            const id = have_f?.id ?? have_g?.id ?? `${f.lane_id}x${g.lane_id}`;
            if (!have_f) cuts.get(f).push({ t, id, p: have_g?.p ?? c }); if (!have_g) cuts.get(g).push({ t: u, id, p: have_f?.p ?? c });
            if (have_f && have_g && have_f.id !== have_g.id) joins.push([{ id: have_f.id, p: have_f.p }, have_g]);
        }
    }
    for (const f of foot) {
        const [a, b] = ends.filter(x => x.f === f), stops = [{ t: 0, id: a.id, p: a.p }, ...cuts.get(f).sort((x, y) => x.t - y.t), { t: 1, id: b.id, p: b.p }];
        for (const k of stops) node(k.id, k.p);
        for (let i = 1; i < stops.length; i++) lanes.push({ lane_id: stops.length > 2 ? `${f.lane_id}.${i - 1}` : f.lane_id, from: stops[i - 1].id, to: stops[i].id, points: [], all: [stops[i - 1].p, stops[i].p].map(round), speed_limit: 60, profiles: [S.foot], two_way: true, kind: f.kind, ...(f.walkway_id ? { walkway_id: f.walkway_id } : {}) });
    }
    const joined = new Set();
    for (const [e, k] of joins) { const key = [e.id, k.id].sort().join('~'); if (e.id === k.id || joined.has(key)) continue; joined.add(key); lanes.push({ lane_id: `link:${key}`, from: e.id, to: k.id, points: [], all: [e.p, k.p].map(round), speed_limit: 60, profiles: [S.foot], two_way: true, kind: 'link' }); }
    const degree = new Map(); for (const l of lanes) if (l.profiles.includes(S.foot)) for (const n of [l.from, l.to]) degree.set(n, (degree.get(n) ?? 0) + 1);
    const ids = [...new Set(ends.map(e => e.id))].map(id => nodes.get(id)), linked = joined;
    for (const a of ids) if (degree.get(a.node_id) === 1) {
        const others = ids.filter(b => b !== a && len(sub(a.position, b.position)) < S.join).sort((x, y) => len(sub(a.position, x.position)) - len(sub(a.position, y.position)));
        for (const b of others.slice(0, 2)) {
            const key = [a.node_id, b.node_id].sort().join('~'); if (linked.has(key)) continue; linked.add(key);
            lanes.push({ lane_id: `link:${key}`, from: a.node_id, to: b.node_id, points: [], all: [a.position, b.position], speed_limit: 60, profiles: [S.foot], two_way: true, kind: 'link' });
        }
    }
    // Foot nodes at one spot are one node (a pavement's cut where another's end already is): their links go.
    const same = new Map(), alias = new Map();
    for (const l of lanes) if (l.profiles.includes(S.foot)) for (const id of [l.from, l.to]) {
        const p = nodes.get(id).position, key = `${Math.round(p[0])},${Math.round(p[1])}`;
        if (!same.has(key)) same.set(key, id); else if (same.get(key) !== id) alias.set(id, same.get(key));
    }
    if (alias.size) {
        for (const l of lanes) { l.from = alias.get(l.from) ?? l.from; l.to = alias.get(l.to) ?? l.to; }
        for (const id of alias.keys()) nodes.delete(id);
        for (let i = lanes.length - 1; i >= 0; i--) if (lanes[i].from === lanes[i].to) lanes.splice(i, 1);
    }
    // Where the cars cross a crosswalk they stop before it while someone is on it; those on foot wait for the red.
    const crossings = [], by_junction = new Map();
    for (const t of lanes) if (t.kind === 'turn' && t.signal_id) { if (!by_junction.has(t.junction)) by_junction.set(t.junction, []); by_junction.get(t.junction).push(t); }
    for (const f of foot) if (f.walkway_id) f.box = box(f.poly);
    for (const f of foot) if (f.walkway_id) {
        const waits = new Set(), at_junctions = new Set(), crossed = new Map();
        for (const l of lanes) if (l.profiles.includes(S.car)) {
            if (!overlaps(box(l.all), f.box)) continue;
            const span = through(l.all, f.poly); if (!span) continue;
            l.stops.push({ distance: Math.max(0, span[0] - S.stop_setback), walkway_id: f.walkway_id });
            crossed.set(l.lane_id, span);
            // (the junction it is at: a turn's own; of the two an arm runs between, the nearer: its cars come through that one's lights)
            const centre = [(f.box[0] + f.box[2]) / 2, (f.box[1] + f.box[3]) / 2], near = id => { const jj = junctions.find(x => x.id === id); return jj ? len(sub(jj.centre, centre)) : Infinity; };
            const j = l.kind === 'road' ? [l.to_junction, l.from_junction].filter(Boolean).sort((a, b) => near(a) - near(b))[0] ?? null : l.kind === 'turn' ? l.junction : null;
            if (j && by_junction.has(j)) { at_junctions.add(j); for (const t of by_junction.get(j)) waits.add(t.signal_id); }
        }
        // At a junction those on foot cross with a green that sends no car straight over them and brings none in over
        // them: only cars turning off it cross them, and those give way (they stop before a walkway in use). A crossing
        // no green leaves free waits for the walk, when every way in is red.
        const conflicts = new Set(), road_in = t => lanes.find(l => l.kind === 'road' && l.to === t.from), road_out = t => lanes.find(l => l.kind === 'road' && l.from === t.to);
        // (a turn crosses it on the way in, before its junction: every car of that light goes straight over it)
        const on_way_in = t => { const span = crossed.get(t.lane_id), box_in = span && through(t.all, junctions.find(x => x.id === t.junction).poly); return !!span && (!box_in || span[0] < box_in[0]); };
        for (const j of at_junctions) for (const t of by_junction.get(j)) {
            const a = road_in(t), b = road_out(t);
            if (crossed.has(a?.lane_id) || on_way_in(t) || (t.turn === 'straight' && (crossed.has(t.lane_id) || crossed.has(b?.lane_id)))) conflicts.add(t.signal_id);
        }
        const walks_with = [...waits].filter(id => !conflicts.has(id));
        // Its area (what those on foot look over for cars before stepping off) and a strip along each kerb it meets,
        // a little in from its ends and its sides (where a walk light is drawn).
        const [p, q] = f.ends, d = unit(sub(q, p)), n = right(d), half = Math.max(0, f.width / 2 - S.strip_inset[1]);
        const strip = e => [round(add(e, mul(n, -half))), round(add(e, mul(n, half)))];
        crossings.push({ walkway_id: f.walkway_id, lane_id: f.lane_id, width: f.width, waits_for: [...waits], walks_with, junctions: [...at_junctions], area: { left: f.box[0], top: f.box[1], right: f.box[2], bottom: f.box[3] }, outline: f.poly.map(round), strips: [strip(add(p, mul(d, S.strip_inset[0]))), strip(add(q, mul(d, -S.strip_inset[0])))] });
    }
    // A signal's stop line: before the turn, or before the crosswalk across its way in at that junction.
    const at_crossing = new Map(crossings.map(c => [c.walkway_id, c.junctions]));
    const ways = new Map();   // signal_id: the lanes in under it, each with where its line is
    for (const t of lanes) if (t.kind === 'turn' && t.signal_id) {
        const a = lanes.find(l => l.kind === 'road' && l.to === t.from), last = a.stops.filter(s => s.walkway_id && at_crossing.get(s.walkway_id)?.includes(t.junction)).map(s => s.distance);
        const distance = Math.max(0, (last.length ? Math.min(...last) : lengths(a.all).at(-1) - S.stop_setback));
        a.stops.push({ distance, signal_id: t.signal_id, turn: t.lane_id, clearance: Math.round(lengths(a.all).at(-1) - (last.length ? Math.min(...last) : lengths(a.all).at(-1)) + lengths(t.all).at(-1) + S.box_exit), ...(t.box ? { box: t.box } : {}), ...(t.gap ? { gap: { signal_id: t.gap.signal_id, box: t.gap.box, oncoming: t.gap.oncoming.map(o => ({ lane_id: o.lane_id, length: Math.round(lengths(o.all).at(-1)) })) } } : {}) });
        if (!ways.has(t.signal_id)) ways.set(t.signal_id, { junction_id: t.junction, lanes: new Map() });
        ways.get(t.signal_id).lanes.set(a.lane_id, { lane: a, distance });
    }
    // How each light looks where it stands: a stop bar across its way in on the line, from the centre line to the
    // kerb, and its head on the kerb beside the line, turned the way the cars come in.
    const signals = [];
    for (const [signal_id, { junction_id, lanes: way }] of ways) {
        const ins = [...way.values()], { lane: first, distance } = ins[0], cum = lengths(first.all), at_line = at(first.all, cum, distance);
        const ahead = unit(sub(at(first.all, cum, Math.min(cum.at(-1), distance + 1)), at(first.all, cum, Math.max(0, distance - 1)))), side = right(ahead), w = first.road ? (roads.find(r => r.id === first.road)?.lane_width ?? S.lane_width) : S.lane_width;
        // across the way in: each lane's line, measured to the right of the first's
        let lo = Infinity, hi = -Infinity;
        for (const { lane, distance: dd } of ins) { const o = dot(sub(at(lane.all, lengths(lane.all), dd), at_line), side); lo = Math.min(lo, o - w / 2); hi = Math.max(hi, o + w / 2); }
        // (a left-turn light stands on the same kerb as its way's other light, a head further on)
        const left = signal_id.endsWith('L'), kerb = left ? Math.max(hi, ...[...(ways.get(signal_id.slice(0, -1))?.lanes.values() ?? [])].map(({ lane, distance: dd }) => dot(sub(at(lane.all, lengths(lane.all), dd), at_line), side) + w / 2)) : hi;
        const back = -S.bar_back, place = (along, across) => round(add(add(at_line, mul(ahead, along)), mul(side, across)));
        signals.push({ signal_id, junction_id, bar: [place(back, lo + S.bar_inset), place(back, hi - S.bar_inset)], head: place(back + S.head_at[0] + (left ? S.left_head : 0), kerb + S.head_at[1]), rotation: Math.round(heading(ahead) * 1e4) / 1e4, ...(left ? { turn: 'left' } : {}) });
    }
    const visits = drivewayWays({ streets, pavements, driveways }).map(w => wayThrough(w, lanes, S));
    for (const l of lanes) { l.stops?.sort((a, b) => a.distance - b.distance); delete l.all; delete l.box; delete l.gap; }
    return { nodes: [...nodes.values()], lanes, junctions: out_junctions, crossings, signals, visits, size };
}
