// ROPE: something long and loose that a move swings (the Demoness's braid, Lilitu's nine tails): a line of points that keep
// their distance, carry on the way they were going, and can be held at the tip or led along a path while a blow is struck.
// Only drawn: who a blow lands on is its brain's say (hunters.mjs), so nothing here touches the world.
//
// `new swungRope(nodes, {passes, substeps, bend})`: `lay(points)` puts it down still, `points` is where it lies (root first),
// and `updateState(seconds, {root, tip, length, pull, drag, lead})` moves it a step: `root` where it is held, `tip` where its
// end is (or null, free), `length` root to tip, `pull` [x, y] units a second squared, `drag` how fast it slows (a second),
// `lead` `{path, weight}` points it is led to and how firmly (0 to 1).

const mix = (a, b, k) => a + (b - a) * k;

export class swungRope {
    #points = null; #last = null; #held = [0, 0]; #nodes; #passes; #substeps; #bend;
    constructor(nodes, { passes = 12, substeps = 2, bend = 1.75 } = {}) {
        if (!(Number.isInteger(nodes) && nodes > 2)) throw new TypeError('A rope has more than two points');
        this.#nodes = nodes; this.#passes = passes; this.#substeps = substeps; this.#bend = bend;
    }
    get points() { return this.#points; }
    get held() { return this.#held; }
    /** Its points along a line from `from`, `length` long. */
    line(from, angle, length) { return Array.from({ length: this.#nodes }, (_, i) => [from[0] + Math.cos(angle) * length * i / (this.#nodes - 1), from[1] + Math.sin(angle) * length * i / (this.#nodes - 1)]); }
    /** Its points along `path`, however many that has. */
    along(path) { return Array.from({ length: this.#nodes }, (_, i) => { const t = i / (this.#nodes - 1) * (path.length - 1), n = Math.min(path.length - 2, Math.floor(t)); return [mix(path[n][0], path[n + 1][0], t - n), mix(path[n][1], path[n + 1][1], t - n)]; }); }
    lay(points) { this.#points = points.map(p => [...p]); this.#last = points.map(p => [...p]); this.#held = [...points[0]]; }
    /** Moves it toward `points` by a share, without giving it any speed. */
    settle(points, share) { this.#points.forEach((p, i) => { for (const at of [0, 1]) { const by = (points[i][at] - p[at]) * share; p[at] += by; this.#last[i][at] += by; } }); }
    updateState(seconds, { root, tip = null, length, pull = [0, 0], drag = 0, lead = null }) {
        const S = this.#substeps, dt = seconds / S, end = this.#nodes - 1, each = length / end, slow = Math.exp(-drag * dt), line = this.#points;
        for (let s = 1; s <= S; s++) {
            const was = line.map(p => [...p]), last = this.#last;
            line.forEach((p, i) => { p[0] += (p[0] - last[i][0]) * slow + pull[0] * dt * dt; p[1] += (p[1] - last[i][1]) * slow + pull[1] * dt * dt; });
            if (lead?.weight > 0) line.forEach((p, i) => { const k = 1 / (S + 1 - s); for (const at of [0, 1]) p[at] = mix(p[at], mix(was[i][at], lead.path[i][at], k), lead.weight); });
            this.#last = was;
            const hold = () => { line[0] = [mix(this.#held[0], root[0], s / S), mix(this.#held[1], root[1], s / S)]; if (tip) line[end] = [mix(was[end][0], tip[0], 1 / (S + 1 - s)), mix(was[end][1], tip[1], 1 / (S + 1 - s))]; };
            for (let n = 0; n < this.#passes; n++) {
                hold();
                for (const [gap, least] of [[1, 1], [2, this.#bend]]) for (let i = 0; i + gap <= end; i++) {   // (its links keep their length; it bends, and never folds)
                    const a = line[i], b = line[i + gap], dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1e-6, want = each * least;
                    if (gap === 2 && d >= want) continue;
                    const k = (d - want) / d / 2, x = dx * k, y = dy * k;
                    a[0] += x; a[1] += y; b[0] -= x; b[1] -= y;
                }
            }
            hold();
        }
        this.#held = [...root];
    }
}

/** A line through `points` with its corners rounded off (each cut `times`). */
export function curved(points, times = 2) {
    for (let n = 0; n < times && points.length > 2; n++) points = [points[0], ...points.slice(1).flatMap((b, i) => { const a = points[i]; return [.25, .75].map(k => [mix(a[0], b[0], k), mix(a[1], b[1], k)]); }), points.at(-1)];
    return points;
}
