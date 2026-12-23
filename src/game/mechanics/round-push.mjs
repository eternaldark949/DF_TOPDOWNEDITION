// ROUND PUSH: classic's rounds shove what they hit (entities/actors.js ProjectileEntity.onHit, vehicles-minigames.js
// onProjectileHit: "All projectiles can push vehicles now: damage determines how much"). A round that lands on a
// thing that moves, a car or a loose prop, pushes it at the point it struck (so a hit off its middle turns it too)
// with an impulse `per` times the round's damage times its speed: classic's damage × speed × 0.02 over mass × 0.01, a
// car of classic's mass 1000 moving 2 × damage × speed / 1000 faster, heavier ones less. A car struck throws `count`
// sparks (classic's spawnSparks, 8). People and doors are pushed already (the damage system's knock, the doors'
// strikes), so they are left to those. One `round_push` record (`combat:round_push`): `per`, `sparks` (a particle
// system's id) and `count`.

/** Checks a `round_push` record and returns it. */
export function readRoundPush(record, where = 'round_push') {
    if (!record || record.kind !== 'round_push') throw new TypeError(`${where} is not a round_push record`);
    for (const key of Object.keys(record)) if (!['kind', 'per', 'sparks', 'count'].includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    if (!(Number.isFinite(record.per) && record.per >= 0)) throw new TypeError(`${where}.per is a number >= 0`);
    if (typeof record.sparks !== 'string') throw new TypeError(`${where}.sparks is a particle system's id`);
    if (!Number.isInteger(record.count) || record.count < 0) throw new TypeError(`${where}.count is a whole number >= 0`);
    return record;
}

const DOORS = ['door', 'door_panel'];

/** The push a round of `damage` at `speed` gives (an impulse). */
export const pushOf = (record, damage, speed) => record.per * damage * speed;

/** Rounds on `engine` push what they hit. Returns `{stop()}`. */
export function roundPush({ engine, record = 'combat:round_push' }) {
    const assets = engine.directory.assets, physics = engine.basement.physics;
    const R = readRoundPush(assets.getResource(record), record);
    let sparks = null;
    const stop = physics.on('projectileHit', ({ projectile, target_body, world_point, incoming_direction, sensor_only }) => {
        if (sensor_only || !incoming_direction || !projectile?.get) return;
        const damage = projectile.get('damage'); if (!(damage > 0)) return;
        const target = physics.elements.getEntityForBody(target_body);
        if (!target || target.destroyed || Number.isFinite(target.get('health')) || DOORS.includes(target.get('role'))) return;
        if (target.physics_type === 'static' || target.physics_type === 'kinematic') return;
        const speed = Math.hypot(...(projectile.body?.linear_velocity ?? [0, 0]));
        const push = pushOf(R, damage, speed), [dx, dy] = [-incoming_direction[0], -incoming_direction[1]];
        if (push > 0) try { target.body.applyImpulse([dx * push, dy * push], { world_point }); } catch { /* a body that takes no impulse is not pushed */ }
        if (target.kind === 'vehicle' && R.count && engine.basement.camera?.pointInView?.(world_point, { margin: 64 }) !== false) {
            sparks ??= physics.createParticleSystem(assets.getResource(R.sparks));
            physics.burstParticles(sparks, R.count, { at: [world_point[0], world_point[1]], turn: Math.atan2(-dy, -dx) });
        }
    });
    return { stop };
}
