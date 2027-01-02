// STEERED WHEELS AND DRIFT SMOKE: what classic drew round a car's tyres (traffic/car-art.js drawCarFrontTyres,
// basement/vehicle-kit.js's drift smoke), for every car in the camera's view.
//
//   wheels  a car's wheels that steer are named in its `data.steers`: `{component: share}`, each a component of the
//           car turned by its motor's steering angle times `share` (a negative share turns the other way: a car
//           that steers with its back wheels, or all four). No wheel is assumed: a car names its own. The turn is
//           kept to steps of `step` radians, so a wheel held still costs nothing and a car is redrawn only as its
//           wheels move a step.
//   smoke   a car sliding sideways faster than `slide` (or locked on the handbrake above `handbrake_speed`) puffs
//           smoke from the wheels its engine drives (`data.drivetrain.drives`: their component names, the
//           drivetrain a part: `traffic:fwd`, `rwd` or `awd`; none named, none smoke), more as it slides harder (full at `full_slide`): `per_second` puffs from each, the puffs a
//           particle system (`system`) thrown back with `carry` of the car's velocity.
// The `steered_wheels` and `tyre_smoke` records hold the numbers (traffic.json).

const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };
const VEHICLE = 4;   // (the physics' vehicle body group)

/** Checks a `steered_wheels` record and returns it. */
export function readSteeredWheels(record, where = 'steered_wheels') {
    if (!record || record.kind !== 'steered_wheels') throw new TypeError(`${where} is not a steered_wheels record`);
    number(record.step, `${where}.step`, 1e-4); number(record.reach, `${where}.reach`);
    return record;
}

/** Checks a `tyre_smoke` record and returns it. */
export function readTyreSmoke(record, where = 'tyre_smoke') {
    if (!record || record.kind !== 'tyre_smoke') throw new TypeError(`${where} is not a tyre_smoke record`);
    if (typeof record.system !== 'string') throw new TypeError(`${where}.system names a particle system`);
    for (const name of ['slide', 'full_slide', 'handbrake_speed', 'per_second', 'carry', 'reach']) number(record[name], `${where}.${name}`);
    if (record.full_slide <= record.slide) throw new RangeError(`${where}.full_slide is more than slide`);
    return record;
}

/** A car's steering wheels (`data.steers`), checked: `[[component, share], ...]`, or none. */
export function steers(car) {
    const named = car.get('steers'); if (named === undefined || named === null) return [];
    if (typeof named !== 'object' || Array.isArray(named)) throw new TypeError('data.steers is {component: share}');
    return Object.entries(named).map(([name, share]) => [name, number(Math.abs(share), `data.steers.${name}`) * Math.sign(share)]);
}

/** The wheels a car's engine drives (`data.drivetrain.drives`), checked: component names, or none. */
export function drives(car) {
    const named = car.get('drivetrain')?.drives; if (named === undefined || named === null) return [];
    if (!Array.isArray(named) || named.some(name => typeof name !== 'string')) throw new TypeError('data.drivetrain.drives is a list of component names');
    return named;
}

/**
 * Steered wheels and drift smoke on `engine`. Registers the system `wheels`. Returns `{system()}`: the smoke's
 * particle system id (null while none is made).
 */
export function carWheels({ engine, wheels = 'traffic:steered_wheels', smoke = 'traffic:tyre_smoke' }) {
    const assets = engine.directory.assets, physics = engine.basement.physics;
    const W = readSteeredWheels(assets.getResource(wheels), wheels), S = readTyreSmoke(assets.getResource(smoke), smoke);
    const turned = new WeakMap(), named = new WeakMap(), driven = new WeakMap(), owed = new WeakMap(), found = [];
    let system = null;
    const steering = car => { let list = named.get(car); if (!list) named.set(car, list = steers(car)); return list; };
    function turn(car) {
        const list = steering(car); if (!list.length || !car.motor) return;
        const angle = Math.round((car.motor.steering ?? 0) / W.step) * W.step;
        if (turned.get(car) === angle) return;
        turned.set(car, angle);
        for (const [name, share] of list) car.getComponent(name)?.rotateTo(angle * share);
    }
    const runningLights = new WeakMap();
    function brakeLights(car) {
        const lamps = car.get('brake_lights');
        if (!lamps || !car.motor) return;
        // Exiting leaves a small stopping force on a parked car. Only show it while rolling.
        const on = car.motor.braking && (!!car.get('driver') || !!car.motor.path_controller.path || Math.abs(car.motor.getSpeed()) > 1);
        const saved = runningLights.get(car);
        if (on === !!saved) return;
        const look = car.get('look'), values = look.values;
        if (on) runningLights.set(car, Object.fromEntries(Object.keys(lamps).map(key => [key, values[key]])));
        else runningLights.delete(car);
        car.set('look', { ...look, values: { ...values, ...(on ? lamps : saved) } });
    }
    function puff(car, seconds) {
        const v = car.linear_velocity, f = [Math.cos(car.rotation), Math.sin(car.rotation)];
        const along = v[0] * f[0] + v[1] * f[1], slide = Math.abs(car.motor?.axles?.rear_slip ?? (-v[0] * f[1] + v[1] * f[0]));
        const locked = (car.motor?.inputs?.handbrake ?? 0) > 0 && Math.abs(along) > S.handbrake_speed;
        const level = Math.max(slide > S.slide ? Math.min(1, (slide - S.slide) / (S.full_slide - S.slide)) : 0, locked ? .5 : 0);
        if (!level) { owed.delete(car); return; }
        const want = S.per_second * seconds * level + (owed.get(car) ?? 0), count = Math.floor(want);
        owed.set(car, want - count); if (!count) return;
        if (system === null) system = physics.createParticleSystem(S.system);
        let wheels = driven.get(car); if (!wheels) driven.set(car, wheels = drives(car));
        const options = { turn: car.rotation, carry: [v[0] * S.carry, v[1] * S.carry] };
        for (const name of wheels) { const wheel = car.getComponent(name); if (wheel) physics.burstParticles(system, count, { ...options, at: car.toWorld(wheel.at) }); }
    }
    function step(seconds) {
        const camera = engine.basement.camera; if (!camera) return;
        const bounds = camera.getVisibleBounds({ margin: Math.max(W.reach, S.reach) });
        physics.queryEntitiesInBounds({ bounds, include_groups: VEHICLE, bounds_type: 'collision', sort_by: 'none' }, found);
        for (const { entity: car } of found) {
            if (!car || car.destroyed || car.kind !== 'vehicle') continue;
            brakeLights(car); turn(car); puff(car, seconds);
        }
        found.length = 0;
    }
    engine.registerSystem('wheels', {
        levelLeaving() { if (system !== null) physics.removeParticleSystem(system); system = null; },
        afterPhysics(context, seconds) { step(seconds); }
    });
    return { system: () => system };
}
