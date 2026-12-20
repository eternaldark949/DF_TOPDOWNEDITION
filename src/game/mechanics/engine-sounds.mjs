// ENGINE SOUNDS: every running car hums, after classic's AudioSystem.engine (directory/game-sound.js), which only her
// own car had. A `driving` record's `engine_sound` group (`engine_sound` kind) holds the numbers; each brand's hum is a
// `hum` record (sounds.json) named by its `car_brands` entry.
//
//   which hum  a car's own `hum` property, else its brand's (`car_brands`: by the car's `brand`, else by the brand whose
//              models name its type), else the record's `hum`.
//   her car    at the wheel she hears hers beside the ear (dry, out of the room's reverb), at `cabin.volume`.
//   the street the `street.cars` nearest running cars within `street.range` of her hum where they are, heard from the
//              listener (quieter further off, to their side, muffled through walls), at `street.volume`.
//   the sound  one smooth glide with speed, no gears: pitch `1 + pitch_rise` times its root at top speed, its filters
//              opened by the throttle (or `open_speed` of the speed), the high whine coming in past half speed, and
//              louder with speed and throttle (`level`: `base`, `speed` and `throttle` shares).
//   engines    a car whose engine is off (engines.mjs: parked) or still starting is silent.

const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };
const clamp01 = v => Math.min(1, Math.max(0, v));

/** Checks a `driving` record's `engine_sound` group and returns it. */
export function readEngineSound(group, where = 'engine_sound') {
    if (!group || typeof group !== 'object') throw new TypeError(`${where} is missing`);
    if (typeof group.hum !== 'string') throw new TypeError(`${where}.hum names a hum`);
    for (const key of ['pitch_rise', 'open_speed', 'top_speed', 'throttle_rise']) number(group[key], `${where}.${key}`);
    for (const key of ['base', 'speed', 'throttle']) number(group.level?.[key], `${where}.level.${key}`);
    number(group.cabin?.volume, `${where}.cabin.volume`);
    number(group.street?.volume, `${where}.street.volume`); number(group.street?.range, `${where}.street.range`);
    if (!(Number.isInteger(group.street?.cars) && group.street.cars >= 0 && group.street.cars <= 16)) throw new TypeError(`${where}.street.cars is a whole number 0..16`);
    return group;
}

/**
 * The cars' engine sounds on `engine`, heard round `her` (the player's entity). `drive` is her driving (driving.mjs:
 * `car`), `engines` the cars' engines (engines.mjs), or null for every car running. Registers the system
 * `engine_sounds`. Returns `{humOf(car), heard()}`: the hum a car makes, and the cars heard now (`[{car, cabin}]`).
 */
export function engineSounds({ engine, her, drive = null, engines = null, record = 'driving:drive', brands = 'traffic:car_brands' }) {
    const registry = engine.directory.assets, R = readEngineSound(registry.getResource(record)?.engine_sound, `${record}.engine_sound`);
    const physics = engine.basement.physics, B = registry.getResource(brands)?.brands ?? {};
    const byType = new Map(), byName = new Map();
    for (const brand of Object.values(B)) {
        if (typeof brand.hum !== 'string') continue;
        byName.set(brand.name.toLowerCase(), brand.hum);
        for (const model of Object.values(brand.models ?? {})) byType.set(model.type, brand.hum);
    }
    const held = new Map();   // car -> {voice, cabin, speed}
    /** The hum `car` makes. */
    function humOf(car) {
        const own = car.get('hum'); if (typeof own === 'string') return own;
        const brand = car.get('brand');
        return (typeof brand === 'string' && byName.get(brand.toLowerCase())) || byType.get(car.template_id) || R.hum;
    }
    const running = car => !car.destroyed && (engines ? engines.running(car) : true);
    function stop(car) { held.get(car)?.voice.stop(); held.delete(car); }

    engine.registerSystem('engine_sounds', {
        levelLeaving() { for (const car of [...held.keys()]) stop(car); },
        afterPhysics(context, seconds) {
            const audio = engine.audio; if (!audio?.holdSound) return;
            const mine = drive?.car ?? null, want = new Map();
            if (mine && running(mine)) want.set(mine, true);
            if (R.street.cars > 0 && her && !her.destroyed) {
                const near = [];
                for (const hit of physics.peruseNearbyEntities(her, { near_range: R.street.range })) {
                    const car = physics.elements.getEntityForBody(hit.body);
                    if (!car || car === mine || car.kind !== 'vehicle' || !car.motor || !running(car) || want.has(car)) continue;
                    const d = Math.hypot(car.position[0] - her.position[0], car.position[1] - her.position[1]);
                    if (d <= R.street.range) near.push([d, car]);
                }
                near.sort((a, b) => a[0] - b[0]);
                for (const [, car] of near.slice(0, R.street.cars)) want.set(car, false);
            }
            for (const car of [...held.keys()]) if (!want.has(car) || held.get(car).cabin !== want.get(car)) stop(car);
            for (const [car, cabin] of want) {
                const motor = car.motor, top = motor.config?.max_speed ?? R.top_speed, speed = Math.abs(motor.getSpeed?.() ?? 0);
                const h = held.get(car), v = clamp01(speed / Math.max(1, top));
                // (the throttle: the pedal where the motor shows it, else how fast the car is gaining speed)
                const gaining = h && seconds > 0 ? (speed - h.speed) / seconds / R.throttle_rise : 0;
                const thr = clamp01(Math.max(Math.abs(motor.inputs?.throttle ?? 0), gaining));
                const sound = { pitch: 1 + R.pitch_rise * v, open: Math.max(thr, R.open_speed * v), lift: v,
                    volume: (R.level.base + R.level.speed * v + R.level.throttle * thr) * (cabin ? R.cabin.volume : R.street.volume) };
                if (h) { h.voice.set(cabin ? sound : { ...sound, at: car.position }); h.speed = speed; continue; }
                const voice = audio.holdSound(humOf(car), cabin ? { ...sound, dry: true } : { ...sound, at: car.position });
                held.set(car, { voice, cabin, speed });
            }
        }
    });
    return { humOf, heard: () => [...held].map(([car, h]) => ({ car, cabin: h.cabin })) };
}
