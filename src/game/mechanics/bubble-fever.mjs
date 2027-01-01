// BUBBLE FEVER (ETERNAL's design): what bubble tea lets her do beyond its speed and its long flit. She picks one as she
// drinks (player-state.mjs `choices`), and her status effects switch it on here; the tapioca pearls her guns fire are
// the weapons' (`pearls`, preview weapons.mjs).
//
//   bubble_trail    a flit leaves a slick of bubbles along its way. An enemy on it loses its footing and drifts; one the flit
//                   passed through has BUBBLE GUT: slowed, and doubled over by a cramp every so often. A boss never slips or
//                   doubles over, it is only slowed a little.
//   bubble_shield   a bubble round her takes hits until it bursts. While it comes back it gives her, as health, a share of all it
//                   took; a hit that reaches her meanwhile loses what was left of that.
//
//   record `bubble_fever`   trail {width, life, slip, drift, spin, again}: how wide and for how long it lies; seconds an enemy
//                           slips, how fast it drifts (px/s) and turns (rad/s), and seconds before it can slip again
//                           gut {seconds, pace, boss_pace, every, cramp, width}: how long, the share of its speed left to it, a
//                           cramp of `cramp` s each `every` s, and how near the flit's line catches it
//                           shield {most, recharge, delay, heals, grace}: what it takes, s to come back from nothing, s untouched
//                           before a worn one starts to, the share given back, and s the same blow cannot strike it twice
const SHAPE = { trail: ['width', 'life', 'slip', 'drift', 'spin', 'again'], gut: ['seconds', 'pace', 'boss_pace', 'every', 'cramp', 'width'], shield: ['most', 'recharge', 'delay', 'heals', 'grace'] };

/** Checks a `bubble_fever` record and returns it. */
export function readBubbleFever(record, where = 'bubble_fever') {
    if (record?.kind !== 'bubble_fever') throw new TypeError(`${where} is not a bubble_fever record`);
    for (const [part, names] of Object.entries(SHAPE)) for (const name of names) if (!(Number.isFinite(record[part]?.[name]) && record[part][name] >= 0)) throw new TypeError(`${where}.${part}.${name} is a number >= 0`);
    if (!(record.shield.most > 0) || !(record.shield.recharge > 0) || !(record.trail.life > 0)) throw new TypeError(`${where}: shield.most, shield.recharge and trail.life are above 0`);
    return record;
}

/** How far `p` is from the line from `a` to `b`. */
function toLine(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(p[0] - a[0] - dx * k, p[1] - a[1] - dy * k);
}

/**
 * Bubble Fever on `engine`, for the player `entity`. `value(property, base)` is her status effects' say (playerState's),
 * `moves` her moves (their `flit`), `forces()` the enemies (enemyForces, or null). Registers the system `bubble_fever`.
 * An enemy it has is marked `gut: {left, cramp}` and `slipping` (seconds), for its body to show. Returns `{trails, shield(), on}`; `on` hears
 * `trail` (`{from, to}`), `gut` and `cramp` and `slip` (`{enemy}`), and the shield's `hit` (`{amount, angle}`), `burst`, `lost` (its
 * healing) and `whole`.
 */
export function bubbleFever({ engine, entity, value, moves, forces, record }) {
    const R = readBubbleFever(record), { physics } = engine.basement, damage = engine.damage, trails = [], sick = new Set(), slid = new Map();
    const listeners = new Map(), emit = (event, packet = {}) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const bubble = { charge: R.shield.most, spent: false, since: Infinity, taken: 0, heal: 0, rate: 0, blows: new Map() }, up = () => value('bubble_shield', 0) > 0;

    /** The living enemies within `width` of the line from `a` to `b`, off the spatial grid. */
    function along(a, b, width) {
        const found = [], all = forces(); if (!all) return found;
        for (const hit of physics.queryEntitiesInBounds({ bounds: { left: Math.min(a[0], b[0]) - width, right: Math.max(a[0], b[0]) + width, top: Math.min(a[1], b[1]) - width, bottom: Math.max(a[1], b[1]) + width }, bounds_type: 'collision', sort_by: 'none' })) {
            const foe = hit.entity ?? hit, enemy = foe?.get ? all.of(foe) : null;
            if (enemy && damage.alive(foe) && !(enemy.brain.altitude > .15) && toLine(foe.position, a, b) <= width) found.push(enemy);
        }
        return found;
    }
    const stopFlit = moves.on('flit', ({ from, to }) => {
        if (!(value('bubble_trail', 0) > 0)) return;
        trails.push({ from, to, left: R.trail.life }); emit('trail', { from, to });
        for (const enemy of along(from, to, R.gut.width)) { enemy.gut = { left: R.gut.seconds, next: 0, cramp: 0 }; sick.add(enemy); emit('gut', { enemy }); }
    });

    // The shield: a hit it has the strength for is stopped whole, and the one that bursts it lands for what was left over.
    const stopGuard = damage.guard(({ target, amount, kind, from, direction }) => {
        if (target !== entity || !up() || bubble.spent || !(amount > 0)) return false;
        const same = kind === 'shot' ? null : `${kind} ${from?.entity_id ?? ''}`;   // (a blow that touches her step after step strikes it once)
        if (same && bubble.blows.has(same)) return true;
        if (amount >= bubble.charge) return false;
        bubble.charge -= amount; bubble.taken += amount; bubble.since = 0; bubble.heal = 0;
        if (same) bubble.blows.set(same, R.shield.grace);
        emit('hit', { amount, angle: direction ? Math.atan2(-direction[1], -direction[0]) : from ? Math.atan2(from.position[1] - entity.position[1], from.position[0] - entity.position[0]) : 0 });
        return true;
    });
    const stopAdjust = damage.adjust(({ target, amount }) => {
        if (target !== entity || !up() || !(amount > 0)) return 1;
        if (bubble.spent) { if (bubble.heal > 0) { bubble.heal = 0; emit('lost'); } return 1; }
        const through = (amount - bubble.charge) / amount; bubble.taken += bubble.charge; bubble.charge = 0; bubble.spent = true; mend(); emit('burst');
        return Math.max(0, through);
    });
    /** What it took starts coming back to her as health, over as long as it takes to be whole. */
    function mend() { bubble.heal = bubble.taken * R.shield.heals; bubble.rate = bubble.heal / (R.shield.recharge * (1 - bubble.charge / R.shield.most) || 1); bubble.taken = 0; }

    function slip(enemy, seconds) {
        const e = enemy.entity; let s = slid.get(enemy);
        if (!s) {
            const v = e.linear_velocity ?? [0, 0], a = Math.hypot(v[0], v[1]) > 8 ? Math.atan2(v[1], v[0]) : e.rotation;
            slid.set(enemy, s = { left: R.trail.slip, again: R.trail.again, angle: a, side: e.entity_id % 2 ? 1 : -1 }); emit('slip', { enemy });
        }
        if (s.left <= 0) return;
        s.left -= seconds; enemy.slipping = Math.max(0, s.left); s.on = true; s.angle += s.side * seconds * .7;
        e.motor?.suspendMovement(.12); e.body.setLinearVelocity([Math.cos(s.angle) * R.trail.drift, Math.sin(s.angle) * R.trail.drift]);
        e.rotateTo(e.rotation + s.side * R.trail.spin * seconds);
    }
    const well = enemy => { enemy.entity.destroyed || enemy.entity.motor?.setPace?.(1); enemy.gut = null; sick.delete(enemy); };

    engine.registerSystem('bubble_fever', {
        beforePhysics(_context, step) {
            const seconds = Number.isFinite(step) ? step : 1 / 60;
            for (const s of slid.values()) s.on = false;
            for (const t of trails) for (const enemy of along(t.from, t.to, R.trail.width)) if (!enemy.kind.boss && !slid.get(enemy)?.on) slip(enemy, seconds);
            for (const [enemy, s] of slid) if (!s.on) { enemy.slipping = 0; if ((s.again -= seconds) <= 0 || enemy.entity.destroyed) slid.delete(enemy); }
        },
        afterPhysics(_context, seconds) {
            for (let i = trails.length - 1; i >= 0; i--) if ((trails[i].left -= seconds) <= 0) trails.splice(i, 1);
            for (const enemy of sick) {
                const g = enemy.gut, boss = enemy.kind.boss;
                if (enemy.entity.destroyed || !damage.alive(enemy.entity) || (g.left -= seconds) <= 0) { well(enemy); continue; }
                enemy.entity.motor?.setPace?.(boss ? R.gut.boss_pace : R.gut.pace); g.cramp = Math.max(0, g.cramp - seconds);
                if ((g.next -= seconds) > 0) continue;
                g.next = R.gut.every; if (!boss) { g.cramp = R.gut.cramp; enemy.brain.stagger?.(R.gut.cramp); } emit('cramp', { enemy });
            }
            for (const [blow, left] of bubble.blows) if (left <= seconds) bubble.blows.delete(blow); else bubble.blows.set(blow, left - seconds);
            if (!up()) { Object.assign(bubble, { charge: R.shield.most, spent: false, since: Infinity, taken: 0, heal: 0 }); return; }
            bubble.since += seconds;
            if (entity.get('dead') || bubble.charge >= R.shield.most || (!bubble.spent && bubble.since < R.shield.delay)) return;
            if (bubble.taken > 0 && !bubble.spent) mend();
            bubble.charge = Math.min(R.shield.most, bubble.charge + R.shield.most / R.shield.recharge * seconds);
            if (bubble.heal > 0) { const now = Math.min(bubble.heal, bubble.rate * seconds); bubble.heal -= now; damage.heal(entity, now); }
            if (bubble.charge >= R.shield.most) { const was = bubble.spent; bubble.spent = false; if (bubble.heal > 0) damage.heal(entity, bubble.heal); bubble.heal = 0; if (was) emit('whole'); }
        },
        levelLeaving() { trails.length = 0; for (const enemy of [...sick]) well(enemy); slid.clear(); bubble.blows.clear(); },
        detach() { stopFlit(); stopGuard(); stopAdjust(); }
    });
    return {
        /** The slicks on the floor: `[{from, to, left}]`. */
        get trails() { return trails; },
        /** Her bubble: `{on, charge, most, spent, healing}` (`healing`: what it has still to give back). */
        shield: () => ({ on: up(), charge: bubble.charge, most: R.shield.most, spent: bubble.spent, healing: bubble.heal }),
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
