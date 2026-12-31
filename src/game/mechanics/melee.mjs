// MELEE: a swing or a punch landing, after classic's melee arc (engine/combat.js): everyone with health within the
// weapon's `reach` of the attacker's edge and inside its `arc` ahead, with no wall between, takes the hit through the
// engine's damage system (graced, unless `grace: false`: her own swings each land once by themselves, and a quick
// blade's next one is not lost to the last one's grace, as every second Kukri cut was), a crit now and then, and a wound when the weapon leaves
// one. Who is near is the spatial grid's answer.

/**
 * Strikes from `attacker` (an entity) toward `facing` (radians; its rotation by default) with `weapon` (a weapon
 * template's data: `damage`, `damage_kind` (default 'blunt'), `reach` (30), `arc` (1.2 rad), `crit_chance`, `wound`
 * `{kind, dps, seconds}`, `push`). `multiplier` scales the damage (a haymaker). Returns the hits: `[{target, amount, killed}]`.
 */
export function meleeStrike(engine, attacker, weapon, { facing = attacker.rotation, multiplier = 1, random = Math.random, grace = true } = {}) {
    const physics = engine.basement.physics, damage = engine.damage;
    const reach = weapon.reach ?? 30, arc = weapon.arc ?? 1.2, body_reach = 16;
    const hits = [], seen = new Set();
    for (const near of physics.peruseNearbyEntities(attacker, { near_range: reach + body_reach * 2 })) {
        const target = near.entity;
        if (!target || target === attacker || seen.has(target) || !damage.alive(target)) continue;
        seen.add(target);
        const bearing = Math.atan2(near.direction[1], near.direction[0]);
        let off = Math.abs(bearing - facing) % (Math.PI * 2); if (off > Math.PI) off = Math.PI * 2 - off;
        if (off > arc / 2 || near.distance > reach + body_reach * 2) continue;
        if (!physics.observeTarget(attacker, target, { near_range: reach + body_reach * 2 }).line_clear) continue;
        const crit = weapon.crit_chance && random() < weapon.crit_chance ? 2 : 1;
        const result = damage.damage(target, { amount: (weapon.damage ?? 0) * multiplier, kind: weapon.damage_kind ?? 'blunt', from: attacker, at: target.position, direction: near.direction, push: weapon.push ?? 40, crit, grace });
        if (!result) continue;
        if (weapon.wound && !result.killed) damage.afflict(target, { ...weapon.wound, from: attacker });
        hits.push({ target, ...result });
    }
    return hits;
}
