// WIND-UP: a gun that must spin up before it fires (her gatling). From still, the trigger winds its barrels
// (barrel-heat.mjs's `barrel_spin`) while time slows for a moment, as it does down a sniper's scope; at `ready` of
// their full speed it fires and time eases back. Let go early and time eases back with no shot; a single press is
// kept, and fires its one round once wound. Still turning fast enough from the last burst, it fires at once, with no
// slow motion. A weapon template's `wind_up`:
//
//   {ready, slow, ramp_in, ramp_out, settle}   `ready` the share of the barrels' full speed it fires at; `slow` how
//       fast the game runs meanwhile, eased in and out over `ramp_in` and `ramp_out` real seconds; `settle` s the
//       body takes to come out of its brace

const FIELDS = ['ready', 'slow', 'ramp_in', 'ramp_out', 'settle'];

/** Checks a `wind_up` block and returns it. */
export function readWindUp(record, where = 'wind_up') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {${FIELDS.join(', ')}}`);
    for (const key of Object.keys(record)) if (!FIELDS.includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    for (const key of FIELDS) if (!(Number.isFinite(record[key]) && record[key] >= 0)) throw new TypeError(`${where}.${key} is a number >= 0`);
    if (!(record.ready > 0 && record.ready <= 1)) throw new TypeError(`${where}.ready is above 0, up to 1`);
    if (!(record.slow >= .05 && record.slow <= 1)) throw new TypeError(`${where}.slow is between 0.05 and 1`);
    if (!(record.settle > 0)) throw new TypeError(`${where}.settle is above 0`);
    return record;
}

/**
 * A gun's wind-up on `engine`, its barrels' `spin` a `barrelSpin` and `top` their full speed. Each step
 * `update(seconds, {trigger, press, able})`: the trigger held, just pressed, and whether it could fire at all (in hand,
 * not overheated); it returns whether the barrels should turn. `wound` is true once they are fast enough to fire,
 * `asked` while a single press waits for that, `winding` while they get there, `brace` how far the body leans into it
 * (0 to 1). `fired()` spends the press; `stop(ramp)` drops it all (put away, swapped, a level left).
 */
export function windUp({ engine, record, spin, top }) {
    const R = readWindUp(record);
    let asked = false, brace = 0, end = null;
    const share = () => Math.min(1, spin.speed / (top * R.ready));
    const release = ramp => { end?.(ramp); end = null; };
    return {
        get wound() { return share() >= 1 - 1e-9; },
        get winding() { return end !== null; },
        get asked() { return asked; },
        get brace() { return brace; },
        update(seconds, { trigger = false, press = false, able = true } = {}) {
            asked = able && (asked || press);
            const want = able && (trigger || asked), k = share();
            if (want && k < 1 - 1e-9) {
                end ??= engine.slowTime(R.slow, { ramp_in: R.ramp_in, ramp_out: R.ramp_out, slot: 'wind_up' });
                brace = Math.max(brace, k * k * (3 - 2 * k));
            } else { release(R.ramp_out); brace = Math.max(0, brace - seconds / R.settle); }
            return want;
        },
        fired() { asked = false; },
        stop(ramp = R.ramp_out) { asked = false; brace = 0; release(ramp); }
    };
}
