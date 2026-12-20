// KNOCKBACK: after classic's bullets (entities/actors.js `onProjectileHit`, enemies.js: every shot pushes what it hits
// back along its flight, harder the more it hurts). A round carries a `push` (an impulse: the engine's damage system
// knocks a character by it over its mass, less its `poise`), `per_damage` times its damage unless its gun names its own
// `push`. The numbers are a `knockback` record (`combat:knockback`); its `corpse` block says how the fallen lie
// (enemies.mjs: `lie` s on the floor, `fade` s to go, at most `most`, slid back `slide` along the killing hit, or
// `slide_heavy` from a hit of `heavy_damage` or more).

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks a `knockback` record and returns it. */
export function readKnockback(record, where = 'knockback') {
    if (!record || record.kind !== 'knockback') throw new TypeError(`${where} is not a knockback record`);
    number(record.per_damage, `${where}.per_damage`);
    if (!record.corpse) throw new TypeError(`${where}.corpse is missing`);
    for (const name of ['lie', 'fade', 'most', 'slide', 'slide_heavy', 'heavy_damage']) number(record.corpse[name], `${where}.corpse.${name}`);
    return record;
}

/** The knockback record on `engine` (`combat:knockback`), or null when its data has none. */
export function knockbackOf(engine, id = 'combat:knockback') {
    const assets = engine.directory.assets;
    return assets.listResources({ kind: 'knockback' }).includes(id) ? readKnockback(assets.getResource(id), id) : null;
}

/** The push a round of `gun` (a weapon's data) carries for `damage`: the gun's own `push`, else `per_damage` times the damage. */
export function shotPush(record, gun, damage) {
    if (Number.isFinite(gun?.push)) return gun.push;
    return record ? damage * record.per_damage : 0;
}
