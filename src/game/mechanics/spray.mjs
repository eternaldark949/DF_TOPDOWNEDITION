// TYRE SPRAY: on a wet road the rear tyres of a moving car throw water up behind it, as classic's spray trails did,
// with a fresher look: thin lit streaks drawn under the cars (their look's `layer`) that land in small rings. A
// `tyre_spray` record (`weather:wet_tyres`) holds the numbers; the drops are its `system`, a particle system.
//
//   wet    how wet the road is: the weather's `state` now (rain) or what it has left (its cover, the puddles),
//          whichever is more, on maps with the weather switch only. Under `wet_floor` nothing is thrown; the spray
//          grows to full at a wetness of 1 and on to `wet_most` in heavier rain.
//   cars   every car in the camera's view (widened by `reach`) rolling faster than `speed`; what it throws grows to
//          full at `full_speed`: `per_second` drops from each rear tyre at full speed on a wet road.
//   tyres  the rear tyres stand `axle_share` of the car's half length behind its middle and `inset` in from its sides
//          (driving's skid marks take the same places), read off each car's collision shape.
//   throw  each drop's velocity is its system's, in the car's own frame (x along the way it rolls, y across), turned
//          to the car, plus `carry` of the car's own velocity, so the spray trails behind and fans out.

const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };
const VEHICLE = 4;   // (the physics' vehicle body group)

/** Checks a `tyre_spray` record and returns it. */
export function readTyreSpray(record, where = 'tyre_spray') {
    if (!record || record.kind !== 'tyre_spray') throw new TypeError(`${where} is not a tyre_spray record`);
    if (typeof record.system !== 'string') throw new TypeError(`${where}.system names a particle system`);
    if (typeof record.state !== 'string') throw new TypeError(`${where}.state names a weather state`);
    for (const name of ['wet_floor', 'wet_most', 'speed', 'full_speed', 'per_second', 'carry', 'axle_share', 'inset', 'reach']) number(record[name], `${where}.${name}`);
    if (record.wet_floor >= 1 || record.wet_most < 1) throw new RangeError(`${where}: wet_floor is under 1 and wet_most 1 or more`);
    if (record.full_speed <= record.speed) throw new RangeError(`${where}.full_speed is more than speed`);
    return record;
}

/** A car's half length and half width, from its collision shape (as driving reads it). */
function size(car) {
    const shape = car.collision_shape;
    if (shape?.shape_type === 'box') return [shape.dimensions[0] / 2, shape.dimensions[1] / 2];
    if (shape?.points) { let l = 0, w = 0; for (const [x, y] of shape.points) { l = Math.max(l, Math.abs(x)); w = Math.max(w, Math.abs(y)); } return [l, w]; }
    return [shape?.radius ?? 20, shape?.radius ?? 20];
}

/**
 * Tyre spray on `engine`, from the `tyre_spray` record `record`. Registers the system `tyre_spray`, which makes the
 * record's particle system on a wet map and takes it away as the map is left. Returns `{wetness(), system()}`: how
 * wet the road is now (0 on a dry or weatherless map) and the particle system's id (null while none is made).
 */
export function tyreSpray({ engine, record = 'weather:wet_tyres' }) {
    const R = readTyreSpray(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    const owed = new WeakMap(), found = [];
    let system = null;
    const wetness = () => {
        if (!engine.active_level?.weathered || !engine.weather) return 0;
        return Math.max(engine.weather.amount(R.state), engine.weather.cover(R.state));
    };
    function spray(seconds) {
        const wet = wetness(); if (wet < R.wet_floor) return;
        const camera = engine.basement.camera; if (!camera) return;
        if (system === null) system = physics.createParticleSystem(R.system);
        const share = Math.min(R.wet_most, (wet - R.wet_floor) / (1 - R.wet_floor));
        const bounds = camera.getVisibleBounds({ margin: R.reach });
        physics.queryEntitiesInBounds({ bounds, include_groups: VEHICLE, bounds_type: 'collision', sort_by: 'none' }, found);
        for (const { entity: car } of found) {
            if (!car || car.destroyed || car.kind !== 'vehicle') continue;
            const v = car.linear_velocity, f = [Math.cos(car.rotation), Math.sin(car.rotation)], along = v[0] * f[0] + v[1] * f[1], speed = Math.abs(along);
            if (speed <= R.speed) { owed.delete(car); continue; }
            const want = R.per_second * seconds * share * Math.min(1, (speed - R.speed) / (R.full_speed - R.speed)) + (owed.get(car) ?? 0);
            const count = Math.floor(want); owed.set(car, want - count); if (!count) continue;
            const [hl, hw] = size(car), back = along >= 0 ? -1 : 1, x = back * hl * R.axle_share, y = car.get('single_track') ? 0 : Math.max(0, hw - R.inset);
            const options = { turn: car.rotation + (along >= 0 ? 0 : Math.PI), carry: [v[0] * R.carry, v[1] * R.carry] };
            physics.burstParticles(system, count, { ...options, at: car.toWorld([x, -y]) });
            if (y) physics.burstParticles(system, count, { ...options, at: car.toWorld([x, y]) });
        }
        found.length = 0;
    }
    engine.registerSystem('tyre_spray', {
        levelLeaving() { if (system !== null) physics.removeParticleSystem(system); system = null; },
        afterPhysics(context, seconds) { spray(seconds); }
    });
    return { wetness, system: () => system };
}
