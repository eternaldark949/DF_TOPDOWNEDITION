// KNUCKLES: Golden Retribution's punches, after classic's knuckles.js, and the step in that her melee takes. Every
// `haymaker_every`-th punch (the count starts again after `combo_reset` s without one) is a haymaker: `haymaker`
// times the damage, `haymaker_push` times the shove, and a stagger that loses an enemy's shot or wind-up (a ganger's
// telegraph, a hunter's dash and claw, the Demoness's whip): `stagger` s, `boss_stagger` on a boss and not again on
// it for `boss_resist` s. Driven into a wall or a prop within `slam_seconds`, a haymaker's target takes `slam` more
// of the hit. A punch steps her in (`step_max` px at most) toward someone just out of reach ahead (`step_reach` px
// past both bodies). The numbers are the weapon's (`knuckles` in its template's data).

import { meleeStrike } from './melee.mjs';
import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };
const STEP_ARC = .6;   // rad either side of her facing, as classic's

/** Checks a weapon's `knuckles` block (`{haymaker_push, stagger, boss_stagger, boss_resist, slam, slam_seconds, step_reach, step_max}`) and returns it. */
export function readKnuckles(block, where = 'knuckles') {
    if (!block || typeof block !== 'object') throw new TypeError(`${where} is missing`);
    for (const name of ['haymaker_push', 'stagger', 'boss_stagger', 'boss_resist', 'slam', 'slam_seconds', 'step_reach', 'step_max']) number(block[name], `${where}.${name}`);
    return block;
}

/**
 * Her punches on `engine`, for the player `entity`, against `forces` (the enemyForces: who is staggered, and who is a
 * boss). `noise(at, radius)` is how a punch is heard (classic's 90). Registers the system `knuckles` (the count's
 * clock, and the slams). Returns:
 *   punch(weapon, facing)            a punch thrown: the step in, and whether it is a haymaker (`{haymaker, stepped}`)
 *   land(weapon, {facing, haymaker}) it lands: the hits (meleeStrike's), each haymaker hit staggered and watched for a slam
 *   on('haymaker' | 'stagger' | 'slam', fn)
 */
export function knuckles({ engine, entity, forces = null, noise = null, punch_noise = 90 }) {
    const physics = engine.basement.physics, damage = engine.damage;
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    let clock = 0, last = -Infinity, count = 0;
    const resist = new Map(), slams = new Map();

    /** Someone alive just out of reach ahead, with nothing between: how far she steps (0 for none). */
    function stepGap(reach, facing, max) {
        let gap = Infinity;
        for (const near of physics.peruseNearbyEntities(entity, { near_range: reach + 64 })) {
            const target = near.entity;
            if (!target || target === entity || !damage.alive(target) || !forces?.of(target)) continue;
            const between = near.distance - radiusOf(entity) - radiusOf(target);
            let off = Math.abs(Math.atan2(near.direction[1], near.direction[0]) - facing) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off;
            if (between > reach || off >= STEP_ARC) continue;
            if (!physics.observeTarget(entity, target, { near_range: reach + 64 }).line_clear) continue;
            gap = Math.min(gap, between);
        }
        return Number.isFinite(gap) ? Math.max(0, Math.min(max, gap)) : 0;
    }
    function radiusOf(body) { return body.collision_shape?.radius ?? 14; }

    function punch(weapon, facing = entity.rotation) {
        const k = weapon.knuckles ? readKnuckles(weapon.knuckles, 'weapon.knuckles') : null;
        if (clock - last > (weapon.combo_reset ?? 1.2)) count = 0;
        last = clock; count++;
        const haymaker = !!(weapon.haymaker_every && count % weapon.haymaker_every === 0);
        if (haymaker) count = 0;
        let stepped = 0;
        if (k) {
            const gap = stepGap(k.step_reach, facing, k.step_max);
            if (gap > .5) {
                const before = [...entity.position];
                entity.motor?.teleportInDirection(undefined, { angle: facing, distance: gap, placement_mode: 'clear', min_distance: 0 });
                stepped = Math.hypot(entity.position[0] - before[0], entity.position[1] - before[1]);
            }
        }
        noise?.(entity.position, punch_noise);
        if (haymaker) emit('haymaker', { stepped });
        return { haymaker, stepped };
    }

    function land(weapon, { facing = entity.rotation, haymaker = false } = {}) {
        const k = weapon.knuckles ? readKnuckles(weapon.knuckles, 'weapon.knuckles') : null;
        const push = (weapon.push ?? 40) * (haymaker && k ? k.haymaker_push : 1);
        // (a haymaker's shove is driven below, as a slam: the hit itself knocks nothing, or it would shove twice)
        const hits = meleeStrike(engine, entity, { ...weapon, push: haymaker && k ? 0 : push }, { facing, multiplier: haymaker ? weapon.haymaker ?? 1 : 1, grace: false });
        if (!haymaker || !k) return hits;
        for (const hit of hits) {
            if (hit.killed) continue;
            const enemy = forces?.of(hit.target), boss = !!enemy?.kind.boss;
            if (enemy?.brain.stagger && !(boss && clock < (resist.get(hit.target) ?? -Infinity))) {
                enemy.brain.stagger(boss ? k.boss_stagger : k.stagger);
                if (boss) resist.set(hit.target, clock + k.boss_resist);
                emit('stagger', { target: hit.target, enemy, boss });
            }
            // (the shove is driven here: a character's motor would eat an impulse; it eases off over slam_seconds)
            const d = [hit.target.position[0] - entity.position[0], hit.target.position[1] - entity.position[1]], length = Math.hypot(d[0], d[1]) || 1;
            slams.set(hit.target, { age: 0, seconds: k.slam_seconds, speed: push, direction: [d[0] / length, d[1] / length], amount: Math.round(hit.amount * k.slam) });
        }
        return hits;
    }

    // (a body a haymaker drove into a wall or a prop: it takes the slam, as classic's updateKnuckleSlams)
    function slam(target, s) {
        const reach = radiusOf(target) + 3, from = target.position, v = s.direction;
        const to = [from[0] + v[0] * reach, from[1] + v[1] * reach];
        const hit = physics.raycast({ from, to, include_groups: BODY_GROUP.STATIC | BODY_GROUP.PROP, include_ghosts: false });
        if (!hit || hit.entity === target) return false;
        const result = damage.damage(target, { amount: s.amount, kind: 'blunt', from: entity, at: target.position, grace: false });
        try { target.body.setLinearVelocity([0, 0]); } catch { /* a body that is not moved by velocity */ }
        emit('slam', { target, at: [...target.position], amount: s.amount, killed: !!result?.killed });
        return true;
    }

    engine.registerSystem('knuckles', {
        beforePhysics() {
            for (const [target, s] of slams) {
                if (target.destroyed || !damage.alive(target)) { slams.delete(target); continue; }
                const speed = s.speed * Math.max(0, 1 - s.age / s.seconds);
                try { target.motor?.suspendMovement(1 / 30); target.body.setLinearVelocity([s.direction[0] * speed, s.direction[1] * speed]); } catch { slams.delete(target); }
            }
        },
        afterPhysics(context, seconds) {
            clock += seconds;
            for (const [target, s] of slams) {
                s.age += seconds;
                if (target.destroyed || !damage.alive(target) || slam(target, s) || s.age >= s.seconds) slams.delete(target);
            }
        },
        levelLeaving() { slams.clear(); resist.clear(); count = 0; }
    });

    return {
        punch, land,
        /** Punches thrown since the last haymaker. */
        get count() { return count; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
