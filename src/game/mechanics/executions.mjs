// EXECUTIONS: after classic's executions.js. Come up behind someone who has not noticed her, quietly (sneaking, or
// slow and out of the light), and she can take them: she steps in to its back, it freezes, and it is over, a strike
// to the neck bare-handed or a draw-cut with a blade. The body falls forward. She gets a share of her health back.
// It is quiet, not silent: whoever is close enough hears it and comes to look. Bosses, drones, wardens and whatever
// is marked `no_execute` cannot be taken. The numbers are an `execution` record (`combat:execution`).

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };
const FIELDS = ['reach', 'blade_reach', 'behind', 'step', 'blade_step', 'step_seconds', 'strike', 'done', 'heal', 'noise', 'blade_noise', 'quiet_speed', 'quiet_visibility', 'fall_push'];
const TAKEN = ['gunner', 'hunter'];   // (classic's: a Ganger, which its hunters are)

/** Checks an `execution` record and returns it. */
export function readExecution(record, where = 'execution') {
    if (!record || record.kind !== 'execution') throw new TypeError(`${where} is not an execution record`);
    for (const name of FIELDS) number(record[name], `${where}.${name}`);
    if (record.strike > record.done || record.step_seconds > record.strike) throw new TypeError(`${where}: step_seconds <= strike <= done`);
    return record;
}

const turn = a => { a %= Math.PI * 2; if (a > Math.PI) a -= Math.PI * 2; if (a < -Math.PI) a += Math.PI * 2; return a; };

/**
 * Executions on `engine` for the player `entity` against `forces` (the enemyForces). `noise(at, radius)` is how one is
 * heard. Registers the system `executions` (the step in, the strike). Returns:
 *   target({blade})       whoever she could take right now (the nearest enemy record), or null
 *   execute(enemy, {blade}) begins one: true when it began
 *   busy                  one under way (her own moves wait)
 *   on('execution', fn)   `{enemy, blade, killed, healed}` at the strike
 */
export function executions({ engine, entity, forces, noise = null, execution = 'combat:execution' }) {
    const X = readExecution(engine.directory.assets.getResource(execution), execution);
    const physics = engine.basement.physics, damage = engine.damage;
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    let run = null;

    /** She has to come quietly: sneaking, or creeping slowly out of the bright light. */
    function quiet() {
        if (entity.get('sneaking')) return true;
        const v = entity.linear_velocity ?? [0, 0], visibility = (entity.get('visibility') ?? 1) * (entity.get('visibility_scale') ?? 1);
        return Math.hypot(v[0], v[1]) < X.quiet_speed && visibility < X.quiet_visibility;
    }
    function takeable(enemy) {
        const kind = enemy.kind, brain = enemy.brain;
        return TAKEN.includes(kind.brain) && !kind.boss && !kind.no_execute && brain.state !== 'dead' && damage.alive(enemy.entity);
    }

    function target({ blade = false } = {}) {
        if (run || !forces || entity.get('dead') || !quiet()) return null;
        const reach = blade ? X.blade_reach : X.reach;
        let best = null, nearest = Infinity;
        for (const near of physics.peruseNearbyEntities(entity, { near_range: reach })) {
            const enemy = forces.of(near.entity);
            if (!enemy || near.distance > reach || near.distance >= nearest || !takeable(enemy)) continue;
            // unaware of her: not in a fight, and not seeing her now
            const brain = enemy.brain;
            if (brain.state === 'alert' || brain.state === 'suppressing' || brain.seeing) continue;
            // at its back: within `behind` of straight behind it
            const to_her = Math.atan2(entity.position[1] - near.entity.position[1], entity.position[0] - near.entity.position[0]);
            if (Math.abs(turn(to_her - near.entity.rotation)) < Math.PI - X.behind) continue;
            if (!physics.observeTarget(entity, near.entity, { near_range: reach }).line_clear) continue;
            best = enemy; nearest = near.distance;
        }
        return best;
    }

    function execute(enemy, { blade = false } = {}) {
        if (run || !enemy || !takeable(enemy)) return false;
        const body = enemy.entity, back = blade ? X.blade_step : X.step, facing = body.rotation;
        run = { enemy, blade, age: 0, struck: false, from: [...entity.position], to: [body.position[0] - Math.cos(facing) * back, body.position[1] - Math.sin(facing) * back] };
        // it freezes where it stands (held past the strike)
        enemy.brain.stagger?.(X.done + .1);
        entity.motor?.suspendMovement?.(X.done);
        return true;
    }

    function step(seconds) {
        const r = run; r.age += seconds;
        const body = r.enemy.entity;
        if (body.destroyed) { run = null; return; }
        // the step in: eased over step_seconds, then she faces it
        const k = Math.min(1, r.age / X.step_seconds), ease = 1 - (1 - k) ** 3;
        if (!r.struck) {
            entity.body.setPosition([r.from[0] + (r.to[0] - r.from[0]) * ease, r.from[1] + (r.to[1] - r.from[1]) * ease]);
            entity.body.setLinearVelocity([0, 0]);
            entity.motor?.lookAtTarget?.(body.position, { turn_speed: 60 });
        }
        if (!r.struck && r.age >= X.strike) {
            r.struck = true;
            const facing = body.rotation, health = body.get('health') ?? 0;
            // it falls forward, the way it was facing
            const result = damage.damage(body, { amount: health + 1, kind: r.blade ? 'cut' : 'blunt', from: entity, at: body.position, direction: [Math.cos(facing), Math.sin(facing)], push: X.fall_push, grace: false });
            let healed = 0;
            if (result?.killed) {
                const max = entity.get('max_health') ?? 0, now = entity.get('health') ?? 0;
                const missing = Math.max(0, max - now);
                if (missing > 0) healed = damage.heal(entity, Math.min(max * X.heal, missing)) || 0;
            }
            noise?.(body.position, r.blade ? X.blade_noise : X.noise);
            emit('execution', { enemy: r.enemy, blade: r.blade, killed: !!result?.killed, healed });
        }
        if (r.age >= X.done) run = null;
    }

    engine.registerSystem('executions', {
        beforePhysics(context, seconds) { if (run) step(seconds); },
        levelLeaving() { run = null; }
    });

    return {
        target, execute,
        get busy() { return !!run; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
