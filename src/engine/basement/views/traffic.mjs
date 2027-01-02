// ===== LV0 BASEMENT =====
// A VIEW'S TRAFFIC: cars driving along the streets a map view shows, in the other map's own car looks. Each kind of car
// (a profile's template in one of its looks) is drawn once for each way the view's lanes run, and the cars are moved
// along their lanes on the view's own clock: kept apart in a lane, stopping at a junction while the other way has its
// green, and coming round again past the stretch's far end. It is a picture of traffic, not traffic: nobody else in
// either map sees these cars, and they stop for nothing but each other and the lights.

/** Traffic's defaults: a car every 1500 units of lane, at most 8 kinds of car, the lights' green and clear seconds. */
export const VIEW_TRAFFIC = Object.freeze({ every: 1500, kinds: 8, green: 8, clear: 1.5, setback: 60, gap: 80, reach: 600 });

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
/** Where the line a + t (b - a) is inside the box [l, t, r, b]: [t0, t1], or null. */
function clipLine(a, b, [l, t, r, bt]) {
    let t0 = 0, t1 = 1; const d = sub(b, a);
    for (const [p, q] of [[-d[0], a[0] - l], [d[0], r - a[0]], [-d[1], a[1] - t], [d[1], bt - a[1]]]) {
        if (Math.abs(p) < 1e-9) { if (q < 0) return null; continue; }
        const k = q / p; if (p < 0) t0 = Math.max(t0, k); else t1 = Math.min(t1, k);
        if (t0 > t1) return null;
    }
    return [t0, t1];
}
const seeded = seed => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/**
 * The lanes a map's streets run through `box` ([left, top, right, bottom]), each way on the right hand of its heading:
 * `{a, b, length, heading, axis, stop}` from where it comes into the box to where it leaves, `axis` 0 for a lane running
 * more across than down, and `stop` how far along it a car stops for its junction's light (null with none ahead).
 */
export function viewLanes(streets, box, { setback = VIEW_TRAFFIC.setback } = {}) {
    const lanes = [], junctions = (streets?.intersections ?? []).map(j => [j.x, j.y, j.x + j.w, j.y + j.h]);
    for (const road of streets?.roads ?? []) {
        const stops = (road.stops ?? []).map(s => [s[0], s[1]]), width = road.lane_width ?? 60, per = Math.max(1, road.lanes | 0);
        for (let i = 1; i < stops.length; i++) for (const [p, q] of [[stops[i - 1], stops[i]], [stops[i], stops[i - 1]]]) {
            const d = sub(q, p), long = Math.hypot(...d); if (long < 1) continue;
            const u = [d[0] / long, d[1] / long], right = [-u[1], u[0]];
            for (let k = 0; k < per; k++) {
                const off = (k + .5) * width, a0 = [p[0] + right[0] * off, p[1] + right[1] * off], b0 = [q[0] + right[0] * off, q[1] + right[1] * off];
                const cut = clipLine(a0, b0, box); if (!cut || (cut[1] - cut[0]) * long < 200) continue;
                const a = [a0[0] + (b0[0] - a0[0]) * cut[0], a0[1] + (b0[1] - a0[1]) * cut[0]], b = [a0[0] + (b0[0] - a0[0]) * cut[1], a0[1] + (b0[1] - a0[1]) * cut[1]], length = Math.hypot(...sub(b, a));
                let stop = null;
                for (const j of junctions) { const c = clipLine(a, b, j); if (c && c[0] > 0) { const s = c[0] * length - setback; if (s > 0 && (stop === null || s < stop)) stop = s; } }
                lanes.push({ a, b, u, length, heading: Math.atan2(u[1], u[0]), axis: Math.abs(u[0]) >= Math.abs(u[1]) ? 0 : 1, stop });
            }
        }
    }
    return lanes;
}

/** The kinds of car a map's street life drives: `{template, values, speed, spacing}` for each car profile's looks, the busiest first. */
export function carKinds(agents, { kinds = VIEW_TRAFFIC.kinds } = {}) {
    const profiles = Object.values(agents?.profiles ?? {}).filter(p => (p.network ?? 'car') === 'car' && typeof p.template === 'string').sort((a, b) => (b.count ?? 1) - (a.count ?? 1));
    const out = [];
    for (let round = 0; out.length < kinds && profiles.some(p => (p.looks?.length ?? 1) > round); round++)
        for (const p of profiles) if (out.length < kinds && (round < (p.looks?.length ?? 1)))
            out.push({ template: p.template, values: p.looks?.[round] ?? {}, speed: Array.isArray(p.speed) ? (p.speed[0] + p.speed[1]) / 2 : p.speed ?? 400, spacing: p.spacing ?? 250 });
    return out;
}

/**
 * The cars on a view's lanes, moved by `step(seconds)`. `lanes` from viewLanes, `kinds` from carKinds, each with its
 * `sprites` (by heading: the way it was drawn) filled in by whoever draws them. `where(blend)` gives every car's
 * `{kind, heading, position}` between its last two steps.
 */
export class viewTraffic {
    #t = 0;
    constructor({ lanes, kinds, settings = {}, seed = 949 }) {
        this.settings = { ...VIEW_TRAFFIC, ...settings }; this.lanes = lanes; this.kinds = kinds;
        const rnd = seeded(seed), S = this.settings;
        for (const lane of lanes) {
            const count = kinds.length ? Math.max(1, Math.floor(lane.length / S.every)) : 0;
            lane.cars = [];
            for (let i = 0; i < count; i++) {
                const kind = Math.floor(rnd() * kinds.length), s = (i + rnd() * .5) * lane.length / count;
                lane.cars.push({ kind, s, was: s, speed: kinds[kind].speed * (.85 + rnd() * .3) });
            }
            lane.cars.sort((a, b) => b.s - a.s);
        }
    }
    /** Whether a lane running along `axis` has the green now. */
    green(axis) { const { green, clear } = this.settings, t = this.#t % (2 * (green + clear)); return axis === 0 ? t < green : t >= green + clear && t < 2 * green + clear; }
    step(seconds) {
        this.#t += seconds;
        for (const lane of this.lanes) {
            const red = lane.stop !== null && !this.green(lane.axis);
            let ahead = Infinity;
            for (const car of lane.cars) {   // (front first)
                car.was = car.s;
                const room = this.kinds[car.kind].spacing + this.settings.gap;
                let limit = ahead - room;
                if (red && car.s <= lane.stop + 1) limit = Math.min(limit, lane.stop);
                car.s = Math.max(car.s, Math.min(car.s + car.speed * seconds, limit));
                ahead = car.s;
            }
            // past the far end, a car comes round again behind the last, out of sight
            const front = lane.cars[0];
            if (front && front.s > lane.length) {
                lane.cars.shift();
                const last = lane.cars.at(-1), back = Math.min(0, (last?.s ?? lane.length) - this.kinds[front.kind].spacing - this.settings.gap) - this.settings.reach;
                front.s = front.was = back; lane.cars.push(front);
            }
        }
    }
    where(blend = 1) {
        const out = [];
        for (const lane of this.lanes) for (const car of lane.cars) {
            const s = car.was + (car.s - car.was) * blend; if (s < 0 || s > lane.length) continue;
            out.push({ kind: car.kind, heading: lane.heading, position: [lane.a[0] + lane.u[0] * s, lane.a[1] + lane.u[1] * s] });
        }
        return out;
    }
}
