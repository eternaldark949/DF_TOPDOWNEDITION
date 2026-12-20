// MARKS: what a fight leaves on the world, after classic's combat-fx.js. A hit sprays blood in the colour of what
// was hit (its `blood` property: a kind in `combat:marks`, `red` when it says none, nothing for `none`) along the hit,
// a few droplets trailing; a bleed drips; a round that hits something with no health (a wall, a car) leaves a pock
// at its foot where it struck, chips scattered out from it, and kicks up a puff of dust (classic's createImpactDust:
// charcoal motes thrown back out of the wall, drifting and fading in about a second), the record's `dust` particle
// system. Every mark is an engine decal and fades as classic's did. Classic left no holes; they are new.
// Hurt, she bleeds a trail (classic's update.js "blood trail"): under `trail.below` of her health a drop of her own
// blood every `every` units she moves (and one every `still_every` s standing), under `badly` every `badly_every`
// (`badly_still_every` s); the drops last `seconds`.

const rgba = (rgb, a) => `rgba(${rgb}, ${+a.toFixed(3)})`;
const between = (random, [a, b]) => a + random() * (b - a);

/** Checks a `combat_marks` record and returns it. */
export function readMarks(record, where = 'combat_marks') {
    if (!record || record.kind !== 'combat_marks') throw new TypeError(`${where} is not a combat_marks record`);
    if (!record.blood?.red) throw new TypeError(`${where}.blood needs a red kind`);
    for (const [name, kind] of Object.entries(record.blood)) for (const field of ['drop', 'decal']) if (!/^\d+, \d+, \d+$/.test(kind[field] ?? '')) throw new TypeError(`${where}.blood.${name}.${field} is "r, g, b"`);
    for (const group of ['splash', 'drip', 'hole']) if (!record[group]) throw new TypeError(`${where}.${group} is missing`);
    if (record.trail !== undefined) for (const name of ['below', 'badly', 'every', 'badly_every', 'still_every', 'badly_still_every', 'seconds']) if (!(record.trail[name] > 0)) throw new TypeError(`${where}.trail.${name} is a number above 0`);
    if (record.dust !== undefined && !(typeof record.dust?.system === 'string' && Number.isInteger(record.dust.count) && record.dust.count >= 0)) throw new TypeError(`${where}.dust is {system, count}`);
    return record;
}

/** Leaves the marks of every hit on `engine` (through `engine.decals`), from the `marks` record, and `bleeder()`'s trail (her entity, or null). Returns `{stop}`. */
export function combatMarks({ engine, marks = 'combat:marks', random = Math.random, bleeder = () => null }) {
    const m = readMarks(engine.directory.assets.getResource(marks), marks), physics = engine.basement.physics, decals = engine.decals;
    const life = { seconds: m.seconds, fade_start: m.fade_start };
    const bloodOf = target => { const name = target.get('blood') ?? 'red'; return name === 'none' ? null : m.blood[name] ?? m.blood.red; };
    const spot = (x, y, r, color) => ({ shape: 'ellipse', x, y, radius_x: r, radius_y: r * (.75 + random() * .25), fill: color });

    function splash(target, { at, direction, amount }) {
        const B = bloodOf(target); if (!B) return;
        const s = m.splash, dir = direction ? Math.atan2(direction[1], direction[0]) : random() * Math.PI * 2;
        const size = s.size[0] + Math.min(s.size[1], amount * s.per_damage), d = between(random, s.distance);
        const [x, y] = target.position, centre = [x + Math.cos(dir) * d, y + Math.sin(dir) * d];
        // one mark holds the pool, its droplets trailing along the hit and now and then a second splatter
        const steps = [spot(0, 0, size, rgba(B.decal, .4 + random() * .4))];
        const n = Math.round(between(random, s.droplets));
        for (let k = 1; k <= n; k++) {
            const r = size * (1.2 + k * 1.1) + random() * 3, a = (random() - .5) * s.spread;
            steps.push(spot(Math.cos(a) * r, Math.sin(a) * r, Math.max(.6, size * (.55 - k * .1)), rgba(B.decal, .35 + random() * .35)));
        }
        if (random() < s.splatter_chance) steps.push(spot((random() - .5) * 12, (random() - .5) * 12, size * .6, rgba(B.decal, .3 + random() * .3)));
        if (B.sheen) steps.push(spot(-size * .25, -size * .25, size * .35, rgba(B.sheen, .25)));
        decals.add({ position: centre, rotation: dir, steps, ...life });
    }
    function drip(target) {
        const B = bloodOf(target); if (!B) return;
        const [x, y] = target.position, r = m.drip.spread;
        decals.add({ position: [x + (random() - .5) * r, y + (random() - .5) * r], steps: [spot(0, 0, between(random, m.drip.size), rgba(B.decal, .4 + random() * .4))], ...life });
    }
    function hole({ world_point, incoming_direction, normal }) {
        // (`incoming_direction` points back the way the round came: out of the wall, on the shooter's side)
        // from above a wall shows its top: the round's mark is at its foot, a pock in a ring of chipped plaster with chips scattered out
        const h = m.hole, n = incoming_direction ?? (normal ? [-normal[0], -normal[1]] : [0, 0]), steps = [spot(0, 0, h.radius * 2.2, rgba(h.rim, .35)), spot(0, 0, h.radius, rgba(h.color, .85))];
        for (let i = 0; i < h.debris; i++) {
            const a = Math.atan2(n[1], n[0]) + (random() - .5) * 2.4, d = h.radius * 2 + random() * h.debris_spread, w = .9 + random() * 1.3;
            steps.push({ shape: 'rectangle', x: Math.cos(a) * d - w / 2, y: Math.sin(a) * d - w / 2, width: w, height: w, fill: rgba(h.debris_color, .6 + random() * .4) });
        }
        decals.add({ position: [world_point[0] + n[0] * (h.radius + .5), world_point[1] + n[1] * (h.radius + .5)], steps, seconds: h.seconds, fade_start: m.fade_start });
        // the dust: thrown back out of the wall, the way the round came (one particle system for every hit, made when first needed)
        if (m.dust?.count && engine.basement.camera?.pointInView?.(world_point, { margin: 64 }) !== false) {
            dust ??= physics.createParticleSystem(m.dust.system);
            physics.burstParticles(dust, m.dust.count, { at: [world_point[0] + n[0], world_point[1] + n[1]], turn: Math.atan2(n[1], n[0]) });
        }
    }
    let dust = null;

    const stops = [
        engine.damage.on('hit', packet => {
            if (packet.kind === 'burn') return;
            if (packet.kind === 'bleed') drip(packet.target); else splash(packet.target, packet);
        }),
        physics.on('projectileHit', event => {
            if (event.sensor_only || !event.projectile?.get || !(event.projectile.get('damage') > 0)) return;
            const target = physics.elements.getEntityForBody(event.target_body);
            if (target && Number.isFinite(target.get('health'))) return;   // (a hit on someone bleeds instead)
            hole(event);
        })
    ];
    // her trail: drops by the distance she moves, and now and then as she stands
    const trail = { from: null, walked: 0, still: 0 };
    function bleed(seconds) {
        const T = m.trail, her = bleeder?.(); if (!T || !her || her.destroyed || her.get('dead')) { trail.from = null; return; }
        const hp = her.get('health'), max = her.get('max_health');
        const at = [...her.position], moved = trail.from ? Math.hypot(at[0] - trail.from[0], at[1] - trail.from[1]) : 0; trail.from = at;
        if (!(hp > 0 && max > 0) || hp >= max * T.below || moved > 200) { trail.walked = 0; trail.still = 0; return; }   // (a jump: a door, a map)
        const badly = hp < max * T.badly, every = badly ? T.badly_every : T.every, still = badly ? T.badly_still_every : T.still_every;
        trail.walked += moved; trail.still = moved > .5 ? 0 : trail.still + seconds;
        if (trail.walked < every && trail.still < still) return;
        trail.walked = 0; trail.still = 0;
        const B = bloodOf(her); if (!B) return;
        decals.add({ position: [at[0] + (random() - .5) * 6, at[1] + (random() - .5) * 6], steps: [spot(0, 0, between(random, T.size), rgba(B.decal, .45 + random() * .4))], seconds: T.seconds, fade_start: m.fade_start });
    }
    // (the dust's particle system goes with the map it was made on)
    engine.registerSystem('combat_marks_dust', { afterPhysics(_context, seconds) { bleed(seconds); }, levelLeaving() { trail.from = null; if (dust !== null) physics.removeParticleSystem(dust); dust = null; } });
    return { stop() { for (const stop of stops) stop(); if (dust !== null) physics.removeParticleSystem(dust); dust = null; } };
}
