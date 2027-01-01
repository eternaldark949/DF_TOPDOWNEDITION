// WARDEN REGALIA: what moves on a warden's dress (the wardrobe's `warden_*` garments) as it fights, after classic's
// gatling-gunner.js `_drawWarden`: the slit in its hood flares as it lines up a burst or winds up its move, and the
// Choir's halo turns over its crown, faster as the hymn gathers, and backwards while the answer comes home.
//
//   wardenRegalia(entity)  `updateState(seconds, brain)` each step sets the look values its garments draw by:
//                          `eye_flare` (0 to 1), `lit` (its slit and halo: 1, going out over `OUT` s once it has fallen)
//                          and, on one that wears the halo, `halo_turn` (radians).
//                          Vesper's thurible and Compline's hook are off their backs (`carried` 0) while they swing or throw them.
//   chainLaid(winding, record, here, at)  Compline's chain let out along the floor to where its sweep begins, and the edge of what it
//                          will cross, faint and then plain (`record` the sweep's hazard, `at` its owner).
//   ritesLight(rites, here, at, radius)  the light of the fallen coming to the last of them, each in its own colour, and the ring
//                          it closes round it (`rites` the brain's).
//   censerSwing(share, hand, here)  drawing steps, in world units from `here`, of the censer wheeling on its chain from `hand`
//                          as the swing winds up (`share` 0 to 1): wider and faster, its coals trailing.
// The values move in steps (the flare by tenths, the halo `TURN_STEP` at a time), so a body is redrawn only when it shows.

import { chainSteps } from './hazards.mjs';

const REST = .3, TURN = .8, GATHER = 5, TURN_STEP = .07, EASE = 9, OUT = .9, SWUNG = { ash: 1.6, hook: 1.2, penance: 1.9 }, ANSWER = [1.2, 2.55];   // (s after the call: when its ring turns, and is home)
const TAU = Math.PI * 2;

export function wardenRegalia(entity) {
    let flare = REST, turn = 0, lit = 1, swung = 0, shown = '';
    return {
        updateState(seconds, brain) {
            const winding = brain.winding?.share ?? 0, want = brain.state !== 'fighting' ? 0 : Math.max(REST, brain.telegraph?.share ?? 0, brain.rites?.share ?? 0, winding, brain.firing ? .8 : 0);
            flare += (want - flare) * Math.min(1, seconds * EASE);
            const dead = brain.state === 'dead'; if (dead) lit = Math.max(0, lit - seconds / OUT);
            swung = SWUNG[brain.winding?.kind] ?? Math.max(0, swung - seconds);
            const look = entity.get('look'), halo = look.values?.halo_turn !== undefined;
            const made = brain.made, answering = made?.move === 'response' && made.t < ANSWER[1];
            if (halo && !dead) turn = (turn + seconds * (answering ? (made.t < ANSWER[0] ? 1 : -1) * (TURN + GATHER * .6) : brain.move === 'hymn' ? TURN + GATHER * winding : TURN) + TAU) % TAU;
            const values = { eye_flare: +flare.toFixed(1), lit: +lit.toFixed(1), ...(look.values?.carried !== undefined ? { carried: swung > 0 ? 0 : 1 } : {}), ...(halo ? { halo_turn: +(Math.round(turn / TURN_STEP) * TURN_STEP).toFixed(3) } : {}) }, key = `${values.eye_flare} ${values.lit} ${values.carried} ${values.halo_turn}`;
            if (key === shown) return;
            shown = key; entity.set('look', { ...look, values: { ...look.values, ...values } });
        }
    };
}

export function censerSwing(share, hand, here) {
    const o = [hand[0] - here[0], hand[1] - here[1]], long = 16 + 44 * share, spin = k => -TAU * 1.9 * k * k, steps = [];
    const at = k => { const a = spin(k); return [o[0] + Math.cos(a) * long, o[1] + Math.sin(a) * long]; };
    for (let i = 7; i > 0; i--) { const k = Math.max(0, share - i * .018), p = at(k); steps.push({ shape: 'ellipse', x: p[0], y: p[1], radius_x: 9 - i * .8, radius_y: 9 - i * .8, fill: `rgba(255, 120, 40, ${(.34 * share * (1 - i / 8)).toFixed(2)})`, blend: 'add' }); }
    const p = at(share), n = Math.max(3, Math.round(long / 7));
    steps.push({ shape: 'line', points: [o, p], stroke: '#6a4f22', line_width: 1.6 });
    for (let i = 1; i < n; i++) steps.push({ shape: 'ellipse', x: o[0] + (p[0] - o[0]) * i / n, y: o[1] + (p[1] - o[1]) * i / n, radius_x: 1.8, radius_y: 1.8, stroke: '#e8c27a', line_width: 1 });
    steps.push({ shape: 'ellipse', x: p[0], y: p[1], radius_x: 20, radius_y: 20, fill: `rgba(255, 110, 36, ${(.15 + .35 * share).toFixed(2)})`, blend: 'add' },
        { shape: 'ellipse', x: p[0], y: p[1], radius_x: 9, radius_y: 9, fill: '#e8c27a', stroke: '#4a3514', line_width: 1.2 },
        { shape: 'ellipse', x: p[0], y: p[1], radius_x: 5.5, radius_y: 5.5, fill: '#ffb060', emits: { strength: .8, reach: 26, color: '#ff7a30' } });
    return steps;
}

export function chainLaid({ share, angle, side, }, record, here, at) {
    const o = [at[0] - here[0], at[1] - here[1]], start = angle - side * record.arc / 2, r = record.radius, out = Math.min(1, share / .8), ease = out * out * (3 - 2 * out), long = 30 + (r - 30) * ease;
    const point = (a, d) => [+(o[0] + Math.cos(a) * d).toFixed(1), +(o[1] + Math.sin(a) * d).toFixed(1)], faint = `rgba(${record.color}, ${(.12 + .5 * share).toFixed(2)})`, steps = [];
    steps.push({ shape: 'line', points: Array.from({ length: 41 }, (_, i) => point(start + side * record.arc * share * i / 40, r)), stroke: faint, line_width: 1.6, line_cap: 'round' });
    if (share > .97) steps.push({ shape: 'line', points: [point(start + side * record.arc, 60), point(start + side * record.arc, r)], stroke: faint, line_width: 1.4, line_cap: 'round' });
    // (it snakes as it is paid out, and is pulled straight)
    const points = Array.from({ length: 15 }, (_, i) => { const d = 26 + (long - 26) * i / 14; return point(start + Math.sin(i * .9 + share * 9) * .09 * (1 - share) * (i / 14), d); });
    return [...steps, ...chainSteps(points, record.color)];
}

export function ritesLight({ share, fallen }, here, at, radius) {
    const steps = [], ease = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
    const local = p => [p[0] - here[0], p[1] - here[1]], home = local(at), fade = Math.min(1, (1 - share) * 6);
    fallen.forEach((f, n) => {
        if (!f.at) return;
        const from = local(f.at), dx = home[0] - from[0], dy = home[1] - from[1], d = Math.hypot(dx, dy) || 1, bow = (n % 2 ? -1 : 1) * Math.min(90, d * .3);
        const point = k => { const b = Math.sin(Math.PI * k) * bow + Math.sin(k * 9 + share * 14) * 5; return [+(from[0] + dx * k - dy / d * b).toFixed(1), +(from[1] + dy * k + dx / d * b).toFixed(1)]; };
        // three strands, one behind another: each leaves the body, then draws in after its head
        for (let s = 0; s < 3; s++) {
            const head = ease((share - s * .07) / .6), tail = ease((share - .3 - s * .07) / .6); if (head - tail < .02) continue;
            const points = Array.from({ length: 19 }, (_, i) => point(tail + (head - tail) * i / 18)), hex = '#' + f.eye.split(', ').map(c => (+c).toString(16).padStart(2, '0')).join('');
            steps.push({ shape: 'line', points, stroke: `rgba(${f.eye}, ${(.28 * fade).toFixed(2)})`, line_width: 13 - s * 3, line_cap: 'round', line_join: 'round', blend: 'add' },
                { shape: 'line', points, stroke: `rgba(${f.eye}, ${(.9 * fade).toFixed(2)})`, line_width: 3.2 - s * .8, line_cap: 'round', line_join: 'round', emits: { strength: .6, reach: 22, color: hex } });
        }
        // where it lay, its light going out; and its half of the ring that closes round the last
        const glow = (1 - ease(share / .5)) * .5; if (glow > .02) steps.push({ shape: 'ellipse', x: from[0], y: from[1], radius_x: 46, radius_y: 46, fill: `rgba(${f.eye}, ${glow.toFixed(2)})`, blend: 'add' });
        const closed = ease((share - .45) / .45), a = n * Math.PI * 2 / fallen.length + share * 2, wide = Math.PI * 2 / fallen.length * closed, r = radius * (3.6 - 1.1 * closed);
        if (closed > .03) steps.push({ shape: 'line', points: Array.from({ length: 21 }, (_, i) => { const t = a + wide * i / 20; return [home[0] + Math.cos(t) * r, home[1] + Math.sin(t) * r]; }), stroke: `rgba(${f.eye}, ${(.95 * fade).toFixed(2)})`, line_width: 5, line_cap: 'round', blend: 'add', emits: { strength: .5, reach: 18 } });
    });
    return steps;
}
