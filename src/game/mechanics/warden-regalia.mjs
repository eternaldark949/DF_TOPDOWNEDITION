// WARDEN REGALIA: what moves on a warden's dress (the wardrobe's `warden_*` garments) as it fights, after classic's
// gatling-gunner.js `_drawWarden`: the slit in its hood flares as it lines up a burst or winds up its move, and the
// Choir's halo turns over its crown, faster as the hymn gathers.
//
//   wardenRegalia(entity)  `updateState(seconds, brain)` each step sets the look values its garments draw by:
//                          `eye_flare` (0 to 1) and, on one that wears the halo, `halo_turn` (radians).
// The values move in steps (the flare by tenths, the halo `TURN_STEP` at a time), so a body is redrawn only when it shows.

const REST = .3, TURN = .8, GATHER = 5, TURN_STEP = .07, EASE = 9;
const TAU = Math.PI * 2;

export function wardenRegalia(entity) {
    let flare = REST, turn = 0, shown = '';
    return {
        updateState(seconds, brain) {
            const winding = brain.winding?.share ?? 0, want = brain.state !== 'fighting' ? 0 : Math.max(REST, brain.telegraph?.share ?? 0, winding, brain.firing ? .8 : 0);
            flare += (want - flare) * Math.min(1, seconds * EASE);
            const look = entity.get('look'), halo = look.values?.halo_turn !== undefined;
            if (halo) turn = (turn + seconds * (brain.move === 'hymn' ? TURN + GATHER * winding : TURN)) % TAU;
            const values = { eye_flare: +flare.toFixed(1), ...(halo ? { halo_turn: +(Math.round(turn / TURN_STEP) * TURN_STEP).toFixed(3) } : {}) }, key = `${values.eye_flare} ${values.halo_turn}`;
            if (key === shown) return;
            shown = key; entity.set('look', { ...look, values: { ...look.values, ...values } });
        }
    };
}
