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
// `moltenValues(heat)` is what the gun's drawing reads for its glow (`heat_0`, `heat_1`, `heat_2`: each strip's alpha,
// `heat_glow` and `heat_tip`: the glows'), all 0 when it is cold.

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
const STRIP_LIGHT = .85;   // classic lit each barrel's strip 0.70 to 1.00 by how it faced; these barrels lie flat, at the middle

/** The drawing's values for a barrel this hot (0 to 1). */
export function moltenValues(heat) {
    const h = clamp(heat), k = h * h, stage = h * 2, lo = Math.min(2, Math.floor(stage)), hi = Math.min(2, lo + 1), blend = stage - lo;
    const strips = [0, 0, 0];
    if (h > .02) { strips[lo] += k * STRIP_LIGHT * (1 - blend); if (blend > 0) strips[hi] += k * STRIP_LIGHT * blend; }
    return { heat_0: round(strips[0]), heat_1: round(strips[1]), heat_2: round(strips[2]), heat_glow: round(h > .02 ? .25 * k : 0), heat_tip: round(h > .02 ? .16 * k * h : 0) };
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

/** Gives `entities` (a gun's items) the drawing values of a barrel this hot, where they differ from what they show. */
export function showHeat(entities, heat) {
    const next = moltenValues(heat);
    for (const entity of entities) {
        const look = entity.get('look') ?? {}, values = look.values ?? {};
        if (Object.keys(next).some(key => values[key] !== next[key])) entity.set('look', { ...look, values: { ...values, ...next } });
    }
}
