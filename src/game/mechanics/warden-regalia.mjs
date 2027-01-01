// WARDEN REGALIA: what moves on a warden's dress (the wardrobe's `warden_*` garments) as it fights, after classic's
// gatling-gunner.js `_drawWarden`: the slit in its hood flares as it lines up a burst or winds up its move, and the
// Choir's halo turns over its crown, faster as the hymn gathers, and backwards while the answer comes home.
//
//   wardenRegalia(entity)  `updateState(seconds, brain)` each step sets the look values its garments draw by:
//                          `eye_flare` (0 to 1), `lit` (its slit and halo: 1, going out over `OUT` s once it has fallen)
//                          and, on one that wears the halo, `halo_turn` (radians).
//                          Vesper's thurible is off its back (`carried` 0) while it swings it.
//   censerSwing(share, hand, here)  drawing steps, in world units from `here`, of the censer wheeling on its chain from `hand`
//                          as the swing winds up (`share` 0 to 1): wider and faster, its coals trailing.
// The values move in steps (the flare by tenths, the halo `TURN_STEP` at a time), so a body is redrawn only when it shows.

const REST = .3, TURN = .8, GATHER = 5, TURN_STEP = .07, EASE = 9, OUT = .9, SWUNG = 1.6, ANSWER = [1.2, 2.55];   // (s after the call: when its ring turns, and is home)
const TAU = Math.PI * 2;

export function wardenRegalia(entity) {
    let flare = REST, turn = 0, lit = 1, swung = 0, shown = '';
    return {
        updateState(seconds, brain) {
            const winding = brain.winding?.share ?? 0, want = brain.state !== 'fighting' ? 0 : Math.max(REST, brain.telegraph?.share ?? 0, winding, brain.firing ? .8 : 0);
            flare += (want - flare) * Math.min(1, seconds * EASE);
            const dead = brain.state === 'dead'; if (dead) lit = Math.max(0, lit - seconds / OUT);
            swung = brain.winding?.kind === 'ash' ? SWUNG : Math.max(0, swung - seconds);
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
