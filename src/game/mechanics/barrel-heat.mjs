// BARREL HEAT: a gatling's barrels heat as it fires and glow molten, as classic's gatling-gunner.js drew them (its
// `_barrelHeat` rose 0.0185 a frame while it fired and fell 0.007 a frame after; drawHeat laid three strips of heat over
// the barrels, deep red to orange to white-hot as it climbed, under an orange glow, all brighter by the square of the
// heat). Two kinds, in a weapon template's data:
//
//   barrel_heat  {rise, cool}: a body's gun (the Gatling Gunner's): `rise` a second while it fires, `cool` a second
//                after (classic's 1.11 and 0.42)
//   overheat     {per_shot, cool, delay, resume}: her own gatling: each shot adds `per_shot`; `delay` s after the last
//                shot it cools at `cool` a second. Full (1), it is overheated and will not fire until it has cooled to
//                `resume` (0: all the way down); it never fires at 1.
//
// `barrel_spin` {speed, spin_up, spin_down}: its six barrels spin round the cylinder as classic's did (`_barrelSpeed`:
// 0.32 a frame firing, up 0.012 and down 0.004 a frame; here 19.2 rad/s, 43.2 and 14.4 rad/s²), winding up as it lines
// up a shot and running down slowly after. `barrel_whine` {hum, low, firing}: her gatling's barrels whine as they turn. `gunValues(heat, turn)` is what the gun's drawing reads, the barrels'
// places and shades and their heat strips' alphas.

const atLeast0 = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };
const positive = (value, where) => { if (!(Number.isFinite(value) && value > 0)) throw new TypeError(`${where} is a number above 0`); return value; };
const only = (record, names, where) => { for (const key of Object.keys(record)) if (!names.includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`); };

/** Checks a `barrel_heat` block and returns it. */
export function readBarrelHeat(record, where = 'barrel_heat') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {rise, cool}`);
    only(record, ['rise', 'cool'], where); positive(record.rise, `${where}.rise`); positive(record.cool, `${where}.cool`);
    return record;
}
/** Checks an `overheat` block and returns it. */
export function readOverheat(record, where = 'overheat') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {per_shot, cool, delay, resume}`);
    only(record, ['per_shot', 'cool', 'delay', 'resume'], where);
    positive(record.per_shot, `${where}.per_shot`); positive(record.cool, `${where}.cool`); atLeast0(record.delay, `${where}.delay`);
    if (!(record.resume >= 0 && record.resume < 1)) throw new TypeError(`${where}.resume is from 0 to below 1`);
    return record;
}

const clamp = v => Math.min(1, Math.max(0, v));
const round = v => Math.round(v * 100) / 100;
const STAGES = 3, SLOTS = 6, SIXTH = Math.PI / 3, RADIUS = 8, BARREL = 3.2;
// the six barrels round the cylinder, in the order they are drawn: position j sits at the turn plus j sixths, and these
// two at the back, then the two at the sides, then the two in front never cross each other in any sixth of a turn
const ORDER = [2, 3, 1, 4, 0, 5];
const shade = (hex, k) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

/**
 * The gun drawing's values for barrels this hot (0 to 1) and turned this far (radians), as classic drew them: each
 * of the six barrels in drawn order `s` at `barrel_y_s` (its top), `barrel_glint_s`, lit `barrel_lit_s` and
 * `barrel_body_s` by how near it faces; and its three heat strips' alphas `heat_s_0`, `heat_s_1`, `heat_s_2` (deep red
 * to orange to white-hot, by the square of the heat, brighter facing); `heat_glow`, `heat_radius` and `heat_tip`, the glows.
 */
export function gunValues(heat = 0, turn = 0) {
    const h = clamp(heat), k = h * h, stage = h * 2, lo = Math.min(2, Math.floor(stage)), hi = Math.min(2, lo + 1), blend = stage - lo;
    const p = ((turn % SIXTH) + SIXTH) % SIXTH, hot = h > .02, out = {};
    ORDER.forEach((j, slot) => {
        const a = p + j * SIXTH, depth = Math.cos(a), top = Math.round((Math.sin(a) * RADIUS - BARREL / 2) * 10) / 10, lit = .7 + .15 * (depth + 1);
        out[`barrel_y_${slot}`] = top; out[`barrel_end_${slot}`] = Math.round((top + BARREL) * 10) / 10; out[`barrel_glint_${slot}`] = Math.round((top + .4) * 10) / 10;
        out[`barrel_lit_${slot}`] = shade('#969ba4', lit); out[`barrel_body_${slot}`] = shade('#36363a', lit);
        const light = hot ? k * lit : 0;
        for (let n = 0; n < STAGES; n++) out[`heat_${slot}_${n}`] = round(n === lo ? light * (1 - blend) : n === hi ? light * blend : 0);
    });
    out.heat_glow = round(hot ? .25 * k : 0); out.heat_radius = Math.round((22 + 6 * h) * 10) / 10; out.heat_tip = round(hot ? .16 * k * h : 0);
    return out;
}

/**
 * A gatling's barrels spinning (classic's `_barrelSpeed`): `update(seconds, want)` brings them toward `want` (0 to 1)
 * of `speed` radians a second, up at `spin_up` and down at `spin_down` radians a second per second; `turn` how far round.
 */
export function readBarrelSpin(record, where = 'barrel_spin') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {speed, spin_up, spin_down}`);
    only(record, ['speed', 'spin_up', 'spin_down'], where);
    for (const key of ['speed', 'spin_up', 'spin_down']) positive(record[key], `${where}.${key}`);
    return record;
}
export function barrelSpin(record) {
    const R = readBarrelSpin(record);
    let turn = 0, speed = 0;
    return {
        get turn() { return turn; },
        get speed() { return speed; },
        update(seconds, want) {
            const target = clamp(want) * R.speed;
            speed = target > speed ? Math.min(target, speed + R.spin_up * seconds) : Math.max(target, speed - R.spin_down * seconds);
            turn = (turn + speed * seconds) % (Math.PI * 2);
            return turn;
        }
    };
}

/** Checks a `barrel_whine` block and returns it. */
export function readBarrelWhine(record, where = 'barrel_whine') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {hum, low, firing}`);
    only(record, ['hum', 'low', 'firing'], where);
    if (typeof record.hum !== 'string' || !record.hum) throw new TypeError(`${where}.hum names a hum`);
    positive(record.low, `${where}.low`); atLeast0(record.firing, `${where}.firing`);
    for (const key of ['low', 'firing']) if (record[key] > 1) throw new TypeError(`${where}.${key} is at most 1`);
    return record;
}
/**
 * The whine of turning barrels on the `audio` system, its pitch, level and brightness their `spin`'s speed out of `top`:
 * from `low` of the hum's pitch at a crawl to all of it at full speed, falling as they run down; at `firing` of its level
 * under the shots. Each step `update({at, in_hand, firing})`; silent once they stand still or are put away. `stop(fade)`.
 */
export function barrelWhine({ audio, record, spin, top }) {
    const R = readBarrelWhine(record);
    let voice = null;
    const stop = fade => { voice?.stop(fade); voice = null; };
    return {
        get sounding() { return voice !== null; },
        update({ at, in_hand = true, firing = false }) {
            const k = clamp(spin.speed / top);
            if (!in_hand || k <= 0) return stop();
            const sound = { at, pitch: R.low + (1 - R.low) * k, open: k, lift: k, volume: Math.sqrt(k) * (firing ? R.firing : 1) };   // (the root: heard early in the wind-up)
            if (voice) voice.set(sound); else voice = audio.holdSound(R.hum, sound);
        },
        stop
    };
}

/** A body's gun: `update(seconds, firing)` heats it while it fires and cools it after; `heat` is 0 to 1. */
export function barrelHeat(record) {
    const R = readBarrelHeat(record);
    let heat = 0;
    return {
        get heat() { return heat; },
        update(seconds, firing) { heat = clamp(heat + (firing ? R.rise : -R.cool) * seconds); return heat; }
    };
}

/**
 * Her gatling's overheat: `ready` while it may fire (never when full, nor overheated until it has cooled to `resume`);
 * `shot()` a shot fired; `update(seconds)` cools it once `delay` has passed since the last. `heat` 0 to 1, `overheated`.
 */
export function overheat(record) {
    const R = readOverheat(record);
    let heat = 0, overheated = false, since = Infinity;
    return {
        get heat() { return heat; },
        get overheated() { return overheated; },
        get ready() { return !overheated && heat < 1; },
        shot() {
            if (overheated || heat >= 1) return false;
            heat = clamp(heat + R.per_shot); since = 0;
            if (heat >= 1 - 1e-9) { heat = 1; overheated = true; }
            return true;
        },
        update(seconds) {
            since += seconds;
            if (since >= R.delay) heat = clamp(heat - R.cool * seconds);
            if (overheated && heat <= R.resume + 1e-9) overheated = false;
            return heat;
        },
        reset() { heat = 0; overheated = false; since = Infinity; }
    };
}

/** Gives `entities` (a gun's items) the drawing values of barrels this hot and turned this far, where they differ. */
export function showHeat(entities, heat, turn = 0) {
    const next = gunValues(heat, turn);
    for (const entity of entities) {
        const look = entity.get('look') ?? {}, values = look.values ?? {};
        if (Object.keys(next).some(key => values[key] !== next[key])) entity.set('look', { ...look, values: { ...values, ...next } });
    }
}
