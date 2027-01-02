// IMPACT BURSTS: classic's bullet impacts (entities/actors.js ProjectileEntity.onHit, world/weather.js spawnExplosion):
// wherever a round lands, on a wall, a car or a body, a burst of dots in the round's own colour flies out all round
// and fades, as the holes, dust and blood already there do their part. One `impact_burst` record (`combat:impact_burst`):
//
//   system   the particle system the dots are (one made for each round colour, the first time it is needed)
//   count    dots in a burst (classic's 15)
//   reach    world units from the camera's view a burst is still made in
//
// Rounds with no colour of their own burst in `color`. The system's velocity is one dot's, straight ahead (its `vx`: classic's
// 0 to 6 a frame), and each dot of a burst is turned its own way round.
const positive = (value, where) => { if (!(Number.isFinite(value) && value > 0)) throw new TypeError(`${where} is a number above 0`); return value; };

/** Checks an `impact_burst` record and returns it. */
export function readImpactBurst(record, where = 'impact_burst') {
    if (!record || record.kind !== 'impact_burst') throw new TypeError(`${where} is not an impact_burst record`);
    for (const key of Object.keys(record)) if (!['kind', 'system', 'count', 'reach', 'color'].includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    if (typeof record.system !== 'string') throw new TypeError(`${where}.system is a particle system's id`);
    if (!Number.isInteger(record.count) || record.count < 1) throw new TypeError(`${where}.count is a whole number above 0`);
    positive(record.reach, `${where}.reach`);
    if (!/^#[0-9a-f]{6}$/i.test(record.color ?? '')) throw new TypeError(`${where}.color is '#rrggbb'`);
    return record;
}

const hex = color => {
    if (typeof color !== 'string') return null;
    if (/^#[0-9a-f]{6}$/i.test(color)) return color.toLowerCase();
    const m = color.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    return m ? '#' + m.slice(1, 4).map(v => Math.min(255, +v).toString(16).padStart(2, '0')).join('') : null;
};

/**
 * Bursts on `engine` at every round's landing. `random` picks each dot's way and speed. Returns `{burst(at, color), stop()}`.
 */
export function impactBursts({ engine, record = 'combat:impact_burst', random = Math.random }) {
    const assets = engine.directory.assets, physics = engine.basement.physics;
    const R = readImpactBurst(assets.getResource(record), record), base = assets.getResource(R.system);
    const systems = new Map();
    const systemOf = color => {
        let system = systems.get(color);
        if (system === undefined) systems.set(color, system = physics.createParticleSystem({ ...base, look: { ...base.look, color } }));
        return system;
    };
    function burst(at, color = R.color) {
        if (engine.basement.camera?.pointInView?.(at, { margin: R.reach }) === false) return 0;
        const system = systemOf(hex(color) ?? R.color);
        // (each dot its own way round: classic's spawnExplosion, not a cone)
        for (let i = 0; i < R.count; i++) physics.burstParticles(system, 1, { at: [at[0], at[1]], turn: random() * Math.PI * 2 });
        return R.count;
    }
    const stop = physics.on('projectileHit', ({ projectile, world_point, sensor_only }) => {
        if (sensor_only || !world_point || !projectile?.get || !(projectile.get('damage') > 0)) return;
        burst(world_point, projectile.get('look')?.values?.color);
    });
    return { burst, stop };
}
