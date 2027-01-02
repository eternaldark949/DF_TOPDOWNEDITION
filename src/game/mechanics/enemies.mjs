// ENEMIES: the people who fight back. An `enemy` record in the game's data (`enemies:*`) says what one is (its
// health, team, gun and senses) and which brain plays it; `enemyForces` spawns them on the engine and runs their
// brains every step. The brains: classic's ganger, the `gunner` (gunner.mjs): it wanders, grows suspicious of what it
// half sees, turns on what it sees plainly and shoots with a lead after a short telegraph, keeps firing at where it lost
// sight of its target, then goes to look and gives up; the `hunter` (hunters.mjs), a gunner made for the dark, with
// the Demoness and Lilitu's duel; the `drone` (drones.mjs); and the Sanctum's `warden` (wardens.mjs).
//
//          sees something                       suspicion full
//   idle ────────────────────► suspicious ─────────────────────► alert ──► fires, leads, closes in
//     ▲  suspicion drains          │                                │ loses sight
//     │                            ▼                                ▼
//     └──────────────────────── searching ◄─────────────────── suppressing (fires at the last place seen)
//
// Hits go through the engine's damage system: rounds carry `damage` and `team`, and an enemy's health is its entity's
// `health`. The body is the caller's (`makeBody`): by default a plain character circle, in the preview a humanoid with
// the gun in its hand.

import { muzzleLine } from './muzzle-line.mjs';
import { BODY_GROUP, readComponents } from '../../engine/basement/physics/index.mjs';
import { droneBrain, readDrone } from './drones.mjs';
import { readWarden, wardenBrain } from './wardens.mjs';
import { ENEMY_STATES, FALLBACK_SPEED, gunnerBrain } from './gunner.mjs';
import { hunterBrain, readHunter } from './hunters.mjs';
import { carries } from './noise.mjs';
import { knockbackOf, shotPush } from './knockback.mjs';
import { readEnemyDress } from './enemy-wear.mjs';
import { readRelight } from './relight.mjs';
import { captiveBrain, chanterBrain, readCaptive } from './rite.mjs';
import { readWings } from './wings.mjs';
import { readCat } from './cat-whip.mjs';

export { ENEMY_STATES, gunnerBrain };

/** The brains an enemy record can name: classic's ganger (`gunner`), its hunters (`hunter`, hunters.mjs), its drones (`drone`, drones.mjs) the Sanctum's wardens (`warden`, wardens.mjs), and the House of Death's `captive` (rite.mjs; its chanters are gunners with `chants`). */
export const BRAINS = ['gunner', 'hunter', 'drone', 'warden', 'captive'];
const SHOULDERS = .85;   // where a round that would pass over the head of whoever they fire at comes in instead, a share of its height
const TAU = Math.PI * 2;

const positive = (value, where) => { if (!(Number.isFinite(value) && value > 0)) throw new TypeError(`${where} is a number above 0`); return value; };
const atLeast0 = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks an `enemy` record and returns it: `{brain, team, health, radius, weapon, vision, speeds, ranges, gun, suspicion, looks?, dress?}`. */
export function readEnemy(record, where = 'enemy') {
    if (!record || record.kind !== 'enemy') throw new TypeError(`${where} is not an enemy record`);
    if (!BRAINS.includes(record.brain)) throw new TypeError(`${where}.brain: the brains are ${BRAINS.map(b => `'${b}'`).join(', ')}`);
    if (typeof record.team !== 'string' || !record.team) throw new TypeError(`${where}.team is a name`);
    positive(record.health, `${where}.health`); positive(record.radius, `${where}.radius`); atLeast0(record.hit_grace ?? 0, `${where}.hit_grace`);
    if (record.glare !== undefined && !(Number.isFinite(record.glare) && record.glare > 0)) throw new TypeError(`${where}.glare is a number > 0`);
    if (record.nature !== undefined && !(typeof record.nature === 'string' && record.nature)) throw new TypeError(`${where}.nature is what it is by nature (demon), a weapon's bane`);
    if (record.poise !== undefined && !(record.poise >= 0 && record.poise <= 1)) throw new TypeError(`${where}.poise is between 0 and 1`);
    if (record.blood !== undefined && typeof record.blood !== 'string') throw new TypeError(`${where}.blood names a blood kind`);
    if (typeof record.weapon !== 'string') throw new TypeError(`${where}.weapon is a weapon template id`);
    for (const flag of ['boss', 'boss_when_last', 'no_execute', 'chants']) if (record[flag] !== undefined && typeof record[flag] !== 'boolean') throw new TypeError(`${where}.${flag} is true or false`);
    if (record.body !== undefined && (typeof record.body !== 'string' || !record.body)) throw new TypeError(`${where}.body names the body drawn for it`);
    if (record.body_scale !== undefined) positive(record.body_scale, `${where}.body_scale`);
    if (record.brain === 'drone') return readDrone(record, where);
    if (record.brain === 'warden') return readWarden(record, where);
    if (record.brain === 'captive') return readCaptive(record, where);
    const fields = { vision: ['range', 'fov', 'personal_space', 'touch'], speeds: ['wander', 'search', 'chase', 'back_off'], ranges: ['close_in', 'back_off', 'arrive', 'wander'],
        gun: ['interval', 'jitter', 'spread', 'telegraph', 'suppress_interval'], suspicion: ['close', 'sight', 'hold', 'bump_hold', 'drain', 'search_drain', 'suppress', 'look', 'give_up'] };   // (and `listen`, optional)
    for (const [group, names] of Object.entries(fields)) {
        if (!record[group] || typeof record[group] !== 'object') throw new TypeError(`${where}.${group} is missing`);
        for (const name of names) atLeast0(record[group][name], `${where}.${group}.${name}`);
    }
    atLeast0(record.suspicion.listen ?? 0, `${where}.suspicion.listen`);
    if (record.gun?.burst !== undefined) { positive(record.gun.burst.count, `${where}.gun.burst.count`); positive(record.gun.burst.gap, `${where}.gun.burst.gap`); }
    if (record.brain === 'hunter') readHunter(record, where);
    if (record.relight != null) readRelight(record.relight, `${where}.relight`);   // it minds the lights (relight.mjs); without it, or null, the dark is nothing to it
    if (record.looks !== undefined && !(Array.isArray(record.looks) && record.looks.every(l => l && typeof l === 'object'))) throw new TypeError(`${where}.looks is a list of look values`);
    if (record.wings != null) readWings(record.wings, `${where}.wings`);   // it opens its wings for its moves (wings.mjs)
    if (record.cat != null) { readCat(record.cat, `${where}.cat`); if (!record.whip || !record.tells) throw new TypeError(`${where}.cat needs a whip and tells`); }   // the whip its `whip` cracks (cat-whip.mjs)
    if (record.unarmed !== undefined && typeof record.unarmed !== 'boolean') throw new TypeError(`${where}.unarmed is true or false`);   // it carries no gun and fires no shots of its own (Lilitu: only her bolts)
    if (record.noise_shot !== undefined) atLeast0(record.noise_shot, `${where}.noise_shot`);   // how far its shots' sound ring reaches, for one whose moves show themselves
    if (record.dress != null) readEnemyDress(record.dress, `${where}.dress`);   // what it wears (enemy-wear.mjs); null: none
    return record;
}

/** Checks an `enemy_elites` record: `{marks: {<name>: {label, color, speed?, resist?, ward?}}, ward_arc}`. */
export function readElites(record, where = 'enemy_elites') {
    if (!record || record.kind !== 'enemy_elites' || !record.marks) throw new TypeError(`${where} is not an enemy_elites record`);
    positive(record.ward_arc, `${where}.ward_arc`);
    for (const [name, mark] of Object.entries(record.marks)) {
        if (typeof mark.label !== 'string' || typeof mark.color !== 'string') throw new TypeError(`${where}.marks.${name} has a label and a color`);
        if (mark.speed !== undefined) positive(mark.speed, `${where}.marks.${name}.speed`);
        if (mark.ward !== undefined) positive(mark.ward, `${where}.marks.${name}.ward`);
    }
    return record;
}

const angleTo = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };

/** A plain body: a character circle of the record's radius. The preview hands a humanoid instead. */
function plainBody(engine, kind, at, rotation) {
    const entity = engine.createEntity({ template: 'engine:character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: kind.radius } });   // (a person's body and mass)
    return { entity, remove: () => entity.destroy() };
}


/** How far `eyes` asks the grid (the Demoness sees farthest, 640), and how far the machines' eyes count: a drone's bolt. */
const EYES_REACH = 700, MACHINE_SIGHT = 500;

/**
 * The game's enemies on `engine`, fighting `target()` (the player's entity). Registers the system `enemies`, which
 * runs every brain before physics and each body after it, and clears them when the level is left. `makeBody(kind,
 * at, rotation, look, weapon, variant)` makes a body (`{entity, remove, updateState?(seconds, enemy), muzzle?(), fired?(round)}`);
 * by default a character circle. A fallen one lies a while (`enemy.fading`, 0 to 1, as it goes: the body fades by it), a ghost on the floor. Returns its calls: `spawn(id, at, {rotation, weapon, elite, variant, slot, dormant, health, fallen})`, `list()`, `hear(at,
 * {radius, strength})`, `clear()`, `on('spawned' | 'shot' | 'state' | 'death' | 'vanished' | 'hunter' | 'drone' | 'warden', fn)` (`drone`: `{enemy, event, ...}`,
 * a drone's `landed`, `lance`, `impaled`, `grapple`, `grappled`, `broke_free`, `beam` or `rose`; `warden`: a warden's
 * `woke`, `winding` (a move begins its wind-up), `move`, `enraged` or `last_rites`; `hunter`: a hunter's `dash`, `claw`, `whip`, and Lilitu's `phase`, `sigils`, `bolts`, `step`,
 * `gale`, `mirror`, `rite`; `vanished`: a mirror decoy's time ran out, or the captive went; `captive`: the captive's `rising`, `hunting`, `lash`, `grasp`, `leaving`). `hazards` (a hazardField) is where the wardens lay their moves; `flame()` whether the light she carries burns (Lilitu snuffs it).
 */
export function enemyForces({ engine, target, makeBody = null, random = Math.random, corpse_seconds = null, blocks_sight = null, elites = 'enemies:elites', hazards = null, flame = () => false }) {
    const physics = engine.basement.physics, registry = engine.directory.assets, damage = engine.damage, knock = knockbackOf(registry);
    // the fallen lie `lie` s, then fade over `fade` s (the knockback record's `corpse`), at most `most` at once; `corpse_seconds` given: gone after that, unfaded
    const C = corpse_seconds === null ? knock?.corpse ?? null : null;
    const lie = corpse_seconds ?? C?.lie ?? 1.5, fadeFor = C?.fade ?? 0, most = C?.most ?? Infinity;
    const enemies = new Set(), listeners = new Map();
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const focus = typeof target === 'function' ? target : () => target;

    function kindOf(id) { return readEnemy(registry.getResource(id), id); }

    const eliteKinds = registry.listResources({ kind: 'enemy_elites' }).includes(elites) ? readElites(registry.getResource(elites), elites) : null;
    // a warded elite's ward turns shots from in front of it until it has taken its share of the elite's health
    const byEntity = new Map();
    const stopWard = damage.guard(hit => {
        if (byEntity.get(hit.target)?.brain.guard?.(hit)) return true;   // (a drone still up there)
        const { target: hurt, amount, kind, direction } = hit;
        const ward = hurt.get('ward'); if (!(ward > 0) || kind !== 'shot' || !direction) return false;
        const from = Math.atan2(-direction[1], -direction[0]); let off = Math.abs(from - hurt.rotation) % TAU; if (off > Math.PI) off = TAU - off;
        if (off > hurt.get('ward_arc')) return false;
        hurt.set('ward', Math.max(0, ward - amount)); return true;
    });

    // a brain's own say in a hit on it (a drone's shell and eye)
    const stopAdjust = damage.adjust(hit => byEntity.get(hit.target)?.brain.adjust?.(hit));

    // the wardens fight as one squad: in their slots' order, sharing who flanks and who has fallen
    const squadShared = { flanker: null, fallen: [] };
    const squad = () => [...enemies].filter(e => e.kind.brain === 'warden' && e.brain.state !== 'dead').sort((a, b) => a.brain.slot - b.brain.slot).map(e => e.brain);

    /** A ring at its feet in `color`, as classic marked its elites. */
    function markRing(entity, kind, color) {
        const ring = physics.createEntity({ kind: 'decoration', physics_type: 'static', collision_group: 0, collision_mask: 0, query_mask: 0, position: [...entity.position], look: { layer: -30 },
            components: readComponents([{ name: 'elite', layers: [{ layer: 0, height: 0, thickness: 1, solid: false, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: kind.radius + 6, radius_y: kind.radius + 6, stroke: color, line_width: 1.6, alpha: .8 }] }] }]) });
        entity.attach(ring); return ring;
    }
    // one that fights everyone (the captive, loose: a brain that is `loose`): a gunner aims at whichever is nearer, it or her
    let rogue = null;
    const aimOf = enemy => {
        const her = focus(); if (!rogue || rogue === enemy || rogue.entity.destroyed) return her;
        const at = enemy.entity.position; return !her || distance(at, rogue.entity.position) < distance(at, her.position) ? rogue.entity : her;
    };

    function spawn(id, at, { rotation = random() * TAU, weapon = null, elite = null, variant = null, slot = null, dormant = false, damage_scale = 1, health = null, fallen = null, kept = null } = {}) {
        // (`damage_scale` is on its body, for all it does to read: its rounds, its blows, the hazards it lays, the burns they leave)
        let kind = kindOf(id);
        const mark = elite ? eliteKinds?.marks[elite] : null;
        if (elite && !mark) throw new TypeError(`No elite ${elite}`);
        // swift: quicker on its feet
        if (mark?.speed) kind = { ...kind, speeds: Object.fromEntries(Object.entries(kind.speeds).map(([name, v]) => [name, v * mark.speed])) };
        const weapon_id = weapon ?? kind.weapon, gun = registry.getTemplate(weapon_id).data;
        const look = kind.looks?.length ? kind.looks[Math.floor(random() * kind.looks.length)] : null;
        // a drone's or a warden's kind among its record's `variants` (one at random unless named)
        let chosen = null;
        if (kind.variants) {
            const kinds = Object.keys(kind.variants);
            if (variant !== null && !kinds.includes(variant)) throw new TypeError(`${id} has no variant ${variant}`);
            chosen = variant ?? kinds[Math.floor(random() * kinds.length)];
        }
        // (a variant's own `look` over the record's: a warden's mantle and trim)
        const values = chosen && kind.variants[chosen].look ? { ...(look ?? {}), ...kind.variants[chosen].look } : look;
        const body = (makeBody ?? ((k, a, r) => plainBody(engine, k, a, r)))(kind, at, rotation, values, weapon_id, chosen);
        const entity = body.entity;
        for (const [name, value] of Object.entries({ team: kind.team, max_health: health ?? kind.health, health: health ?? kind.health, hit_grace: kind.hit_grace ?? 0, nature: kind.nature ?? 'mortal', blood: kind.blood ?? 'red', enemy: id, poise: kind.poise ?? 0, damage_scale })) entity.set(name, value);
        if (mark) {
            entity.set('elite', elite);
            if (mark.resist) entity.set('resist', { ...(entity.get('resist') ?? {}), ...mark.resist });   // armored: burns and bleeds do half
            if (mark.poise !== undefined) entity.set('poise', Math.max(entity.get('poise') ?? 0, mark.poise));   // armored: shrugs off shoves
            if (mark.ward) { entity.set('ward', Math.round((health ?? kind.health) * mark.ward)); entity.set('ward_max', Math.round((health ?? kind.health) * mark.ward)); entity.set('ward_arc', eliteKinds.ward_arc); }
        }
        // its mark: a ring at its feet in the elite's colour, as classic drew it
        const ring = mark ? markRing(entity, kind, mark.color) : null;
        const round = gun.projectile ? registry.getTemplate(gun.projectile) : null;
        const enemy = { id, kind, variant: chosen, body, entity, damage_scale, weapon: weapon_id, gun, elite, ring, dead_for: 0, fading: 0, brain: null, stops: [] }, aim = () => aimOf(enemy);
        const fire = (angle, options) => shoot(enemy, angle, options);
        enemy.variant = chosen;
        if (kind.brain === 'warden') {
            // (a squad begins with its first: none of it has fallen, but those a save says had, `fallen` by variant)
            if (!squad().length) { squadShared.flanker = null; squadShared.fallen = (fallen ?? []).map(name => ({ variant: name, at: null })); }
            enemy.brain = new wardenBrain({ physics, entity, kind, variant: enemy.variant, slot: slot ?? squad().length, dormant, random, blocks_sight, hazards, squad, shared: squadShared, target: focus, shoot: fire,
                told: (event, packet) => emit('warden', { enemy, event, ...packet }) });
        } else if (kind.brain === 'drone') {
            enemy.brain = new droneBrain({ physics, damage, entity, kind, variant: enemy.variant, random, target: focus, shoot: fire, told: (event, packet) => emit('drone', { enemy, event, ...packet }) });
        } else if (kind.brain === 'hunter') {
            enemy.brain = new hunterBrain({ physics, damage, entity, kind, random, blocks_sight, hazards, flame, target: focus, turn_speed: body.turn_speed ?? 8, shoot: fire,
                spawn: (decoy, spot, options) => spawn(decoy, spot, { damage_scale, ...options }), noise: (spot, radius) => hear(spot, { radius, except: enemy }),
                told: (event, packet) => emit('hunter', { enemy, event, ...packet }) });
        } else if (kind.brain === 'captive') {
            enemy.brain = new captiveBrain({ physics, damage, entity, kind, hazards, kept, target: focus, others: () => [...enemies].filter(e => e !== enemy && e.brain.state !== 'dead').map(e => e.entity), told: (event, packet) => emit('captive', { enemy, event, ...packet }) });
        } else enemy.brain = new (kind.chants ? chanterBrain : gunnerBrain)({ physics, entity, kind, random, blocks_sight, kept, target: aim, turn_speed: body.turn_speed ?? 8, shoot: fire });
        byEntity.set(entity, enemy);
        enemy.brain.projectile_speed = round?.speed ?? FALLBACK_SPEED;
        enemy.stops.push(damage.on('hit', ({ target: hurt, from, kind: hurt_kind }) => {
            if (hurt !== entity) return;
            if (hurt_kind !== 'shot' && hurt_kind !== 'bleed' && hurt_kind !== 'burn') enemy.brain.interrupt();
            enemy.brain.struck(from);
        }));
        enemy.stops.push(damage.on('death', packet => {
            if (packet.target !== entity) return;
            enemy.brain.die();
            // a body on the floor: walked over and shot past, as classic's corpses (the oldest goes when there are too many)
            try { entity.updateBody({ ghost: true }); } catch { /* a body that cannot be a ghost stays solid */ }
            const fallen = [...enemies].filter(e => e !== enemy && e.brain.state === 'dead').sort((a, b) => b.dead_for - a.dead_for);
            while (fallen.length >= most) remove(fallen.shift());
            body.die?.(packet); emit('death', { enemy, ...packet });
        }));
        enemies.add(enemy);
        emit('spawned', { enemy });
        return enemy;
    }

    // (`weapon` fires another weapon's rounds than its own: Lilitu's ember bolts)
    function shoot(enemy, angle, { spread = 0, at = null, weapon = null } = {}) {
        const { body, entity } = enemy, gun = weapon ? registry.getTemplate(weapon).data : enemy.gun;
        const fired = angle + (random() - .5) * spread;
        // (a gun held off its line of aim, a gatling at the hip, still sends its rounds where it aims: muzzle-line.mjs)
        const her = enemy.kind.brain === 'gunner' ? aimOf(enemy) : focus(), held = body.muzzle?.() ?? null;
        const [position, went] = held ? muzzleLine(entity.position, fired, held, () => { const to = at ?? her?.position; return to ? distance(entity.position, to) : 300; })
            : [[entity.position[0] + Math.cos(fired) * (enemy.kind.radius + 6), entity.position[1] + Math.sin(fired) * (enemy.kind.radius + 6)], fired];
        const direction = [Math.cos(went), Math.sin(went)];
        engine.audio?.playSound(gun.shot_sound ?? 'sounds:shoot', { at: position });
        if (!gun.projectile) return null;
        // (the round flies at the muzzle's height: one at the floor's would pass under anyone whose body starts above it, her in heels;
        // one that would pass over her head, a warden's held twice as high, comes in at her shoulders)
        const muzzle_height = body.muzzleElevation?.() ?? 0, stands = her?.world_elevation ?? 0, top = her?.height > 0 ? stands + her.height : Infinity;
        const round = engine.createEntity({
            template: gun.projectile, position, elevation: muzzle_height < top ? muzzle_height : stands + her.height * SHOULDERS, rotation: went, owner_id: entity.entity_id, direction, look: { values: { color: gun.color, core: gun.core } },
            data: { damage: (gun.damage ?? 0) * enemy.damage_scale, push: shotPush(knock, gun, (gun.damage ?? 0) * enemy.damage_scale), team: enemy.kind.team, ...(gun.damage_kind ? { damage_kind: gun.damage_kind } : {}) }
        });
        body.fired?.(round, { angle: went, at });
        emit('shot', { enemy, round, position, angle: went, at, gun, elevation: muzzle_height });
        return round;
    }

    function remove(enemy) {
        for (const stop of enemy.stops) stop();
        if (enemy.ring && !enemy.ring.destroyed) enemy.ring.destroy();
        if (enemy.brain.state !== 'dead' && !enemy.entity.destroyed) enemy.brain.die();   // (a drone lets go of whoever it held)
        if (!enemy.entity.destroyed) enemy.body.remove();
        enemies.delete(enemy); byEntity.delete(enemy.entity);
    }

    engine.registerSystem('enemies', {
        beforePhysics(context, seconds) {
            rogue = null; for (const enemy of enemies) if (enemy.brain.loose) rogue = enemy;
            for (const enemy of enemies) {
                const was = enemy.brain.state;
                enemy.brain.think(seconds);
                if (enemy.brain.state !== was) emit('state', { enemy, from: was, to: enemy.brain.state });
            }
        },
        afterPhysics(context, seconds) {
            for (const enemy of [...enemies]) {
                if (enemy.entity.destroyed) { remove(enemy); continue; }
                // (a Blood Mirror decoy whose time is up: gone, as classic's puff of crimson)
                if (enemy.brain.expired) { emit('vanished', { enemy }); remove(enemy); continue; }
                enemy.body.updateState?.(seconds, enemy);
                if (enemy.brain.state === 'dead') {
                    enemy.dead_for += seconds;
                    enemy.fading = fadeFor > 0 ? Math.min(1, Math.max(0, (enemy.dead_for - lie) / fadeFor)) : 0;
                    if (enemy.dead_for >= lie + fadeFor) remove(enemy);
                }
            }
        },
        levelLeaving() { clear(); }
    });

    /** Makes `enemy` stronger: `damage` added to what its hits do (a share of its base), `mend` the share of its health it gets back, and a ring at its feet in `color` to show it. */
    function strengthen(enemy, { damage: more = 0, mend = 0, color = '#b070ff' } = {}) {
        enemy.damage_scale += more; enemy.entity.set('damage_scale', enemy.damage_scale);
        if (mend) damage.heal(enemy.entity, enemy.entity.get('max_health') * mend);
        enemy.ring ??= markRing(enemy.entity, enemy.kind, color);
    }
    function clear() { for (const enemy of [...enemies]) remove(enemy); }
    // (the share of a noise's reach that gets through a wall or a shut door: noise.mjs; 1 where the game has no such record)
    const [rings] = registry.listResources({ kind: 'sound_rings' }), walls = rings ? registry.getResource(rings).walls : 1;
    /** A noise at `at` heard by every enemy within `radius` (but `except`), louder nearer, and less far through walls and shut doors. */
    function hear(at, { radius = 200, strength = 1, except = null } = {}) {
        const share = carries(engine, at, walls);
        for (const enemy of enemies) { if (enemy === except) continue; const d = distance(enemy.entity.position, at); if (d > radius) continue; const reach = radius * share(enemy.entity.position); if (d <= reach) enemy.brain.hear(at, strength * (1 - d / reach)); }
    }

    return {
        spawn, clear, strengthen,
        /** The elites' marks (`enemies:elites`): `{label, color, ...}` by name. */
        elites: () => eliteKinds?.marks ?? {},
        dispose() { clear(); stopWard(); stopAdjust(); },
        list: () => [...enemies],
        /** The enemy whose body is `entity`, or null. */
        of: entity => byEntity.get(entity) ?? null,
        /**
         * How well the best eyes near `target` make it out in the dark, 0 to 1: a hunter's `vision.night` within its sight's range,
         * 1 for the machines, whose sight asks nothing of the light (within `MACHINE_SIGHT`). Through walls: it is what is about, not what sees it.
         */
        eyes(target) {
            const [x, y] = target.position, more = target.get('detection_range') ?? 1, r = EYES_REACH * more; let best = 0;
            for (const { entity } of physics.queryEntitiesInBounds({ bounds: { left: x - r, right: x + r, top: y - r, bottom: y + r }, bounds_type: 'collision', include_groups: BODY_GROUP.CHARACTER, sort_by: 'none' })) {
                const enemy = byEntity.get(entity); if (!enemy || ['dead', 'dormant'].includes(enemy.brain.state)) continue;
                const v = enemy.kind.vision, sees = v ? v.night ?? 0 : 1;
                if (sees > best && distance(entity.position, target.position) <= (v?.range ?? MACHINE_SIGHT) * more) best = sees;
            }
            return best;
        },
        /** Whether any of them has her: sees her this step, is alert to her, or (the machines) has a line on her. */
        spotted: () => [...enemies].some(e => e.brain.state !== 'dead' && (((e.brain.state === 'alert' || !!e.brain.seeing) && !(rogue && e.kind.brain === 'gunner' && aimOf(e) === rogue.entity)) || !!e.brain.on_her)),
        /** Wakes every dormant warden (the Sanctum's intro): they move at once and open fire `hold` s later, staggered. */
        wake(hold) { for (const e of enemies) if (e.brain.state === 'dormant') e.brain.wake(hold); },
        /** A noise at `at` heard by every enemy within `radius`, louder nearer, and less far through walls and shut doors. */
        hear,
        on(event, fn) { let set = listeners.get(event); if (!set) listeners.set(event, set = new Set()); set.add(fn); return () => set.delete(fn); }
    };
}

/** A boss's name (a warden's own, else its record's label), or null for any other enemy. */
export const bossName = enemy => !enemy?.kind?.boss ? null : enemy.kind.variants?.[enemy.variant]?.name ?? enemy.kind.label ?? null;
export { wrap as wrapAngle };
