// PENETRATION: classic's penetrating rounds (directory/collision-system.js: `stats.penetrating`, Sara's and the
// SR-86's): a round from such a gun goes on through what it strikes, walls, doors and bodies, hitting each once, and
// leaves half its damage at every door it goes through (classic's `p.damage *= 0.5`), none at a wall or a body. A gun's
// data names it: `penetrating` `{count, door_loss}`, `count` the most things one round goes through (classic's had no
// limit but its range) and `door_loss` the share a door takes. The engine's physics carries the round on
// (`penetration_count`) and asks this what each contact costs (`onProjectileContact`); its damage system hits for what
// the round kept.

const DOORS = ['door', 'door_panel'];

/** Checks a gun's `penetrating` block and returns it. */
export function readPenetrating(record, where = 'penetrating') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {count, door_loss}`);
    for (const key of Object.keys(record)) if (!['count', 'door_loss'].includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    if (!Number.isInteger(record.count) || record.count < 1) throw new TypeError(`${where}.count is a whole number above 0`);
    if (!(record.door_loss >= 0 && record.door_loss <= 1)) throw new TypeError(`${where}.door_loss is from 0 to 1`);
    return record;
}

/** What a round of `gun` (a weapon's data) is made with: its `penetration_count` and the `penetrating` it carries, or nothing. */
export function penetratingRound(gun) {
    if (!gun?.penetrating) return { packet: {}, data: {} };
    const P = readPenetrating(gun.penetrating);
    return { packet: { penetration_count: P.count }, data: { penetrating: { count: P.count, door_loss: P.door_loss } } };
}

/** On `engine`'s physics: what a penetrating round's contact costs it (a door its `door_loss`, anything else nothing). Returns the call that stops it. */
export function penetration({ engine }) {
    const physics = engine.basement.physics;
    return physics.onProjectileContact(({ projectile, target_entity }) => {
        const P = projectile?.get?.('penetrating'); if (!P) return null;
        return { action: 'hit', penetration_loss: DOORS.includes(target_entity?.get?.('role')) ? P.door_loss : 0 };
    });
}
