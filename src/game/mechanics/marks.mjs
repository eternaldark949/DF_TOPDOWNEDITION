// MARKS: what a fight leaves on the world, after classic's combat-fx.js. A hit sprays blood in the colour of what
// was hit (its `blood` property: a kind in `combat:marks`, `red` when it says none, nothing for `none`) along the hit,
// a few droplets trailing; a bleed drips; a round that hits something with no health (a wall, a car) leaves a pock
// at its foot where it struck, chips scattered out from it, and kicks up a puff of dust (classic's createImpactDust:
// charcoal motes thrown back out of the wall, drifting and fading in about a second), the record's `dust` particle
// system. Every mark is an engine decal and fades as classic's did. Classic left no holes; they are new.
// A melee hit marks its own way (made up: classic sprayed every hit alike): a blade's cut (`cut`) leaves `slash`, long
// thin streaks across the body along the swing, tapering at the ends, and a line of cast-off drops flung on past it;
// a blow (`blunt`: fists, Golden Retribution) leaves `impact`, a burst of spikes thrown out from the hit, longest away
// from it. Every hit also throws blood through the air along the hit (`spray`, a particle burst in the blood's own
// colour, classic's spawnSpray: `count` from the damage, `melee` times more for a blade or a blow), and a melee hit
// flashes on the body for a moment (`flash`: a bright line across it for a cut, a ring for a blow).
// Hurt, every humanoid bleeds a trail (classic's update.js "blood trail", which was hers alone): under `trail.below` of
// its health a drop of its own blood every `every` units it moves (and one every `still_every` s standing), under
// `badly` every `badly_every` (`badly_still_every` s); the drops last `seconds`. A body with no rig (a drone) leaves none.
// In night vision blood glows (made up: classic's just went grey): every mark of it has a twin in `glow.color`, crisp
// and blurred `glow.soft`, shown as night vision comes in, and the spray flies in `glow.spray`.

import { BODY_GROUP, readComponents } from '../../engine/basement/physics/index.mjs';

const rgba = (rgb, a) => `rgba(${rgb}, ${+a.toFixed(3)})`;
const between = (random, [a, b]) => a + random() * (b - a);
// ("r, g, b" as "#rrggbb": a particle system's colour is hex)
const hex = rgb => '#' + rgb.split(',').map(c => Math.round(+c).toString(16).padStart(2, '0')).join('');

/** Checks a `combat_marks` record and returns it. */
export function readMarks(record, where = 'combat_marks') {
    if (!record || record.kind !== 'combat_marks') throw new TypeError(`${where} is not a combat_marks record`);
    if (!record.blood?.red) throw new TypeError(`${where}.blood needs a red kind`);
    for (const [name, kind] of Object.entries(record.blood)) for (const field of ['drop', 'decal']) if (!/^\d+, \d+, \d+$/.test(kind[field] ?? '')) throw new TypeError(`${where}.blood.${name}.${field} is "r, g, b"`);
    for (const group of ['splash', 'drip', 'hole', 'slash', 'impact']) if (!record[group]) throw new TypeError(`${where}.${group} is missing`);
    if (record.spray !== undefined && typeof record.spray?.system !== 'string') throw new TypeError(`${where}.spray.system names a particle system`);
    if (record.trail !== undefined) for (const name of ['below', 'badly', 'every', 'badly_every', 'still_every', 'badly_still_every', 'seconds']) if (!(record.trail[name] > 0)) throw new TypeError(`${where}.trail.${name} is a number above 0`);
    if (record.glow !== undefined) {
        const g = record.glow;
        if (!/^\d+, \d+, \d+$/.test(g?.color ?? '')) throw new TypeError(`${where}.glow.color is "r, g, b"`);
        if (!(g.soft >= 0 && g.soft_alpha >= 0 && g.soft_alpha <= 1)) throw new TypeError(`${where}.glow has soft >= 0 and soft_alpha 0..1`);
        if (g.spray !== undefined && !/^#[0-9a-f]{6}$/i.test(g.spray)) throw new TypeError(`${where}.glow.spray is "#rrggbb"`);
    }
    if (record.dust !== undefined && !(typeof record.dust?.system === 'string' && Number.isInteger(record.dust.count) && record.dust.count >= 0)) throw new TypeError(`${where}.dust is {system, count}`);
    return record;
}

/** Leaves the marks of every hit on `engine` (through `engine.decals`), from the `marks` record, the trails of every hurt humanoid in view, and `bleeder()`'s (her entity, or null), wherever she is; blood glows by `glow()` (0..1: night vision's intensity). Returns `{stop}`. */
export function combatMarks({ engine, marks = 'combat:marks', random = Math.random, bleeder = () => null, glow = () => 0 }) {
    const m = readMarks(engine.directory.assets.getResource(marks), marks), physics = engine.basement.physics, decals = engine.decals;
    const life = { seconds: m.seconds, fade_start: m.fade_start };
    const bloodOf = target => { const name = target.get('blood') ?? 'red'; return name === 'none' ? null : m.blood[name] ?? m.blood.red; };
    const spot = (x, y, r, color) => ({ shape: 'ellipse', x, y, radius_x: r, radius_y: r * (.75 + random() * .25), fill: color });
    // blood's marks glow white in night vision (`glow`): each has a twin beside it, a copy of its shapes in the glow's
    // colour, crisp and soft, on the look layer over it, as see-through as night vision is weak and the mark has faded
    const G = m.glow ?? null, glowing = [];
    let lit = 0, tidy = 0;
    const recolor = paint => typeof paint === 'string' ? paint.replace(/rgba\(\d+, \d+, \d+,/, `rgba(${G.color},`) : paint;
    const whiten = step => ({ ...step, ...(step.fill !== undefined ? { fill: recolor(step.fill) } : {}), ...(step.stroke !== undefined ? { stroke: recolor(step.stroke) } : {}) });
    function bloodMark(mark) {
        const entity = decals.add(mark);
        if (!G) return entity;
        const white = mark.steps.map(whiten), soft = white.map(step => ({ ...step, blur: G.soft, alpha: G.soft_alpha }));
        const twin = physics.createEntity({ kind: 'decoration', physics_type: 'static', collision_group: 0, collision_mask: 0, query_mask: 0, collision_shape: { shape_type: 'circle', radius: 4 },
            position: [...mark.position], rotation: mark.rotation ?? 0, elevation: mark.elevation ?? 0,
            components: readComponents([{ name: 'glow', layers: [{ layer: 0, height: 0, thickness: 1, solid: false, steps: [...soft, ...white] }] }]),
            look: { layer: (entity.get('look')?.layer ?? -40) + .5, opacity: lit } });
        glowing.push({ mark: entity, twin, shown: lit });
        return entity;
    }
    // (each step: a twin follows night vision and its mark's fade, and goes with its mark)
    function shine(seconds) {
        if (!G) return;
        const k = Math.round(Math.min(1, Math.max(0, glow() || 0)) * 50) / 50, moved = k !== lit;
        lit = k;
        if (!moved && k === 0) { tidy += seconds; if (tidy >= 1) { tidy = 0; prune(); } return; }   // (unseen: the gone marks' twins go once a second)
        for (let i = glowing.length - 1; i >= 0; i--) {
            const g = glowing[i];
            if (g.mark.destroyed || g.twin.destroyed) { if (!g.twin.destroyed) g.twin.destroy(); glowing.splice(i, 1); continue; }
            const shown = Math.round(k * (g.mark.get('look')?.values?.fade ?? 1) * 50) / 50;
            if (shown !== g.shown) { g.shown = shown; g.twin.set('look', { ...g.twin.get('look'), opacity: shown }); }
        }
    }
    const prune = () => { for (let i = glowing.length - 1; i >= 0; i--) if (glowing[i].mark.destroyed) { if (!glowing[i].twin.destroyed) glowing[i].twin.destroy(); glowing.splice(i, 1); } };
    const clearGlow = () => { for (const g of glowing.splice(0)) if (!g.twin.destroyed) g.twin.destroy(); };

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
        bloodMark({ position: centre, rotation: dir, steps, ...life });
    }
    // a cut: streaks across the body, along the swing (across the hit), tapered, with cast-off drops flung on past them
    function slashMark(target, { direction, amount }) {
        const B = bloodOf(target); if (!B) return;
        const c = m.slash, dir = direction ? Math.atan2(direction[1], direction[0]) : random() * Math.PI * 2;
        const [x, y] = target.position, d = between(random, c.offset), centre = [x + Math.cos(dir) * d, y + Math.sin(dir) * d];
        const length = Math.min(c.length[1], c.length[0] + amount * c.per_damage), steps = [];
        const n = Math.round(between(random, c.streaks));
        for (let i = 0; i < n; i++) {
            // (in the mark's frame x runs along the swing: each streak a long thin lens, the first the widest and longest)
            const l = length * (1 - i * .22) * (.85 + random() * .3), w = between(random, c.width) * (1 - i * .25), off = (i - (n - 1) / 2) * c.gap, shift = (random() - .5) * 6;
            steps.push({ shape: 'polygon', points: [[-l / 2 + shift, off], [-l * .2 + shift, off - w * .5], [l * .25 + shift, off - w * .45], [l / 2 + shift, off + w * .1], [l * .2 + shift, off + w * .5], [-l * .25 + shift, off + w * .35]], fill: rgba(B.decal, .55 + random() * .35) });
        }
        const flung = Math.round(between(random, c.castoff)), side = random() < .5 ? -1 : 1;
        for (let k = 0; k < flung; k++) { const r = length / 2 + between(random, c.castoff_reach) * (k + 1) / flung; steps.push(spot(side * r, (random() - .5) * 3, between(random, c.castoff_size), rgba(B.decal, .4 + random() * .4))); }
        if (B.sheen) steps.push({ shape: 'polygon', points: [[-length * .3, -.4], [length * .3, -.6], [length * .25, .2], [-length * .25, .3]], fill: rgba(B.sheen, .25) });
        bloodMark({ position: centre, rotation: dir + Math.PI / 2, steps, ...life });
    }
    // a blow: a burst of spikes from the hit, longest thrown away from it
    function impactMark(target, { direction, amount }) {
        const B = bloodOf(target); if (!B) return;
        const c = m.impact, dir = direction ? Math.atan2(direction[1], direction[0]) : random() * Math.PI * 2;
        const [x, y] = target.position, d = between(random, c.offset), centre = [x + Math.cos(dir) * d, y + Math.sin(dir) * d];
        const size = c.size[0] + Math.min(c.size[1], amount * c.per_damage), steps = [spot(0, 0, size, rgba(B.decal, .55 + random() * .3))];
        const n = Math.round(between(random, c.spikes));
        for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + (random() - .5) * .5, ahead = Math.max(0, Math.cos(a)), l = size + between(random, c.spike_length) * (1 + c.forward * ahead) * (.6 + .4 * ahead);
            const w = c.spike_width * (.6 + random() * .6), ca = Math.cos(a), sa = Math.sin(a), px = -sa * w / 2, py = ca * w / 2;
            steps.push({ shape: 'polygon', points: [[ca * size * .6 + px, sa * size * .6 + py], [ca * l, sa * l], [ca * size * .6 - px, sa * size * .6 - py]], fill: rgba(B.decal, .45 + random() * .4) });
            if (random() < .5) steps.push(spot(ca * (l + 2 + random() * 4), sa * (l + 2 + random() * 4), .7 + random() * .9, rgba(B.decal, .4 + random() * .4)));
        }
        if (B.sheen) steps.push(spot(-size * .25, -size * .25, size * .4, rgba(B.sheen, .25)));
        bloodMark({ position: centre, rotation: dir, steps, ...life });
    }
    // blood through the air along the hit, in its own colour (one particle system for each kind of blood, made when first needed)
    const sprays = new Map();
    function spray(target, { direction, amount, kind }) {
        const S = m.spray, B = bloodOf(target); if (!S || !B || !direction) return;
        if (engine.basement.camera?.pointInView?.(target.position, { margin: 64 }) === false) return;
        // (in night vision the spray is the glow's colour too: one system for each colour, made when first needed)
        const color = G?.spray && lit >= .5 ? G.spray : hex(B.drop);
        let system = sprays.get(color);
        if (system === undefined) {
            const base = engine.directory.assets.getResource(S.system);
            sprays.set(color, system = physics.createParticleSystem({ ...base, look: { ...base.look, color } }));
        }
        const melee = kind === 'cut' || kind === 'blunt' ? S.melee : 1;
        const count = Math.round(Math.min(S.count[1], S.count[0] + amount * S.per_damage) * melee);
        physics.burstParticles(system, count, { at: [...target.position], turn: Math.atan2(direction[1], direction[0]) });
    }
    // the flash on the body: a bright line across it for a cut, a ring for a blow, gone in a moment
    const flashes = [];
    function flash(target, { direction, kind }) {
        const F = m.flash?.[kind]; if (!F) return;
        const dir = direction ? Math.atan2(direction[1], direction[0]) : 0, steps = kind === 'cut'
            ? [{ shape: 'line', points: [[0, -F.length / 2], [0, F.length / 2]], stroke: `rgba(${F.color}, 1)`, line_width: F.width, alpha: '$flash', blend: 'add' }]
            : [{ shape: 'ellipse', x: 0, y: 0, radius_x: F.radius, radius_y: F.radius, stroke: `rgba(${F.color}, 1)`, line_width: F.width, alpha: '$flash', blend: 'add' }];
        const entity = engine.createEntity({ template: 'engine:decoration', position: [...target.position], rotation: dir, elevation: (target.world_elevation ?? 0) + 40,
            components: readComponents([{ name: 'flash', layers: [{ layer: 0, solid: false, steps }] }]), look: { layer: 7, values: { flash: 1 } } });
        flashes.push({ entity, age: 0, seconds: F.seconds });
    }
    function drip(target) {
        const B = bloodOf(target); if (!B) return;
        const [x, y] = target.position, r = m.drip.spread;
        bloodMark({ position: [x + (random() - .5) * r, y + (random() - .5) * r], steps: [spot(0, 0, between(random, m.drip.size), rgba(B.decal, .4 + random() * .4))], ...life });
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
            if (packet.kind === 'bleed') { drip(packet.target); return; }
            if (packet.kind === 'cut') slashMark(packet.target, packet); else if (packet.kind === 'blunt') impactMark(packet.target, packet); else splash(packet.target, packet);
            if (packet.amount > 0) { spray(packet.target, packet); flash(packet.target, packet); }
        }),
        physics.on('projectileHit', event => {
            if (event.sensor_only || !event.projectile?.get || !(event.projectile.get('damage') > 0)) return;
            const target = physics.elements.getEntityForBody(event.target_body);
            if (target && Number.isFinite(target.get('health'))) return;   // (a hit on someone bleeds instead)
            hole(event);
        })
    ];
    // the trails: every hurt humanoid in view (a body with a rig and health, bleeding a kind that is not `none`) and
    // `bleeder()` drop their own blood by the distance they move, and now and then as they stand. Who is in view is the
    // spatial grid's answer, looked for every `LOOK` s; each one's walk so far is kept on its own (forgotten with it).
    const LOOK = .1;
    let walks = new WeakMap();
    let since = LOOK;
    function bleedOne(body, seconds) {
        const T = m.trail;
        let w = walks.get(body); if (!w) walks.set(body, w = { from: null, walked: 0, still: 0 });
        const hp = body.get('health'), max = body.get('max_health'), from = w.from;
        const at = [...body.position], moved = from ? Math.hypot(at[0] - from[0], at[1] - from[1]) : 0; w.from = at;
        if (!(hp > 0 && max > 0) || body.get('dead') || hp >= max * T.below || moved > 200) { w.walked = 0; w.still = 0; return; }   // (a jump: a door, a map)
        const badly = hp < max * T.badly, every = badly ? T.badly_every : T.every, still = badly ? T.badly_still_every : T.still_every;
        const B = bloodOf(body); if (!B) return;
        const drop = p => bloodMark({ position: [p[0] + (random() - .5) * 6, p[1] + (random() - .5) * 6], steps: [spot(0, 0, between(random, T.size), rgba(B.decal, .45 + random() * .4))], seconds: T.seconds, fade_start: m.fade_start });
        // a drop every `every` along the way walked since the last look (so a run leaves them spaced, not heaped). What
        // is owed is less than `every`: a body hurt worse spaces its drops closer (6 for 14), and the way it had walked
        // toward the wider spacing is not owed twice; standing, it walked nowhere, so no drop is asked of the way
        w.walked = Math.min(w.walked, every);
        if (moved > 0) for (let d = every - w.walked; d <= moved; d += every) { const k = d / moved; drop([from[0] + (at[0] - from[0]) * k, from[1] + (at[1] - from[1]) * k]); w.walked -= every; }
        w.walked += moved;
        w.still = moved > .5 ? 0 : w.still + seconds;
        if (w.still >= still) { w.still = 0; drop(at); }
    }
    function bleed(seconds) {
        if (!m.trail) return;
        since += seconds; if (since < LOOK) return;
        const dt = since; since = 0;
        const bodies = new Set(), her = bleeder?.();
        if (her && !her.destroyed) bodies.add(her);
        const view = engine.basement.camera?.getVisibleBounds?.({ margin: 64 });
        if (view) for (const hit of physics.queryEntitiesInBounds({ bounds: view, bounds_type: 'collision', include_groups: BODY_GROUP.CHARACTER, sort_by: 'none' })) {
            const e = hit.entity; if (e && !e.destroyed && Number.isFinite(e.get('health')) && physics.rigs.getRig(e)) bodies.add(e);
        }
        for (const body of bodies) bleedOne(body, dt);
    }
    // (the dust's particle system goes with the map it was made on)
    const clearFlashes = () => { for (const f of flashes.splice(0)) if (!f.entity.destroyed) f.entity.destroy(); };
    const clearSprays = () => { for (const system of sprays.values()) physics.removeParticleSystem(system); sprays.clear(); };
    function fade(seconds) {
        for (let i = flashes.length - 1; i >= 0; i--) {
            const f = flashes[i]; f.age += seconds;
            if (f.age >= f.seconds || f.entity.destroyed) { if (!f.entity.destroyed) f.entity.destroy(); flashes.splice(i, 1); continue; }
            const look = f.entity.get('look'); f.entity.set('look', { ...look, values: { flash: +(1 - f.age / f.seconds).toFixed(2) } });
        }
    }
    engine.registerSystem('combat_marks_dust', { afterPhysics(_context, seconds) { shine(seconds); bleed(seconds); fade(seconds); }, levelLeaving() { walks = new WeakMap(); clearGlow(); clearFlashes(); clearSprays(); if (dust !== null) physics.removeParticleSystem(dust); dust = null; } });
    return { stop() { for (const stop of stops) stop(); clearGlow(); clearFlashes(); clearSprays(); if (dust !== null) physics.removeParticleSystem(dust); dust = null; } };
}
