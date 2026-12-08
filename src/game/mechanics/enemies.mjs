// ENEMIES: the people who fight back. An `enemy` record in the game's data (`enemies:*`) says what one is (its
// health, team, gun and senses) and which brain plays it; `enemyForces` spawns them on the engine and runs their
// brains every step. The one brain so far is classic's ganger (reference/classic/entities/enemies.js, `Ganger`), the
// `gunner`: it wanders, grows suspicious of what it half sees, turns on what it sees plainly and shoots with a lead
// after a short telegraph, keeps firing at where it lost sight of its target, then goes to look and gives up.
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

import { readComponents } from '../../engine/basement/physics/index.mjs';
import { droneBrain, readDrone } from './drones.mjs';
import { readWarden, wardenBrain } from './wardens.mjs';

/** The brains an enemy record can name: classic's ganger (`gunner`), its drones (`drone`, drones.mjs) and the Sanctum's wardens (`warden`, wardens.mjs). */
export const BRAINS = ['gunner', 'drone', 'warden'];
export const ENEMY_STATES = ['idle', 'suspicious', 'alert', 'suppressing', 'searching', 'dead'];
const TAU = Math.PI * 2;
const FALLBACK_SPEED = 780;   // (a round's speed when its template gives none)

const positive = (value, where) => { if (!(Number.isFinite(value) && value > 0)) throw new TypeError(`${where} is a number above 0`); return value; };
const atLeast0 = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks an `enemy` record and returns it: `{brain, team, health, radius, weapon, vision, speeds, ranges, gun, suspicion, looks?}`. */
export function readEnemy(record, where = 'enemy') {
    if (!record || record.kind !== 'enemy') throw new TypeError(`${where} is not an enemy record`);
    if (!BRAINS.includes(record.brain)) throw new TypeError(`${where}.brain: the brains are ${BRAINS.map(b => `'${b}'`).join(', ')}`);
    if (typeof record.team !== 'string' || !record.team) throw new TypeError(`${where}.team is a name`);
    positive(record.health, `${where}.health`); positive(record.radius, `${where}.radius`); atLeast0(record.hit_grace ?? 0, `${where}.hit_grace`);
    if (record.blood !== undefined && typeof record.blood !== 'string') throw new TypeError(`${where}.blood names a blood kind`);
    if (typeof record.weapon !== 'string') throw new TypeError(`${where}.weapon is a weapon template id`);
    if (record.brain === 'drone') return readDrone(record, where);
    if (record.brain === 'warden') return readWarden(record, where);
    const fields = { vision: ['range', 'fov', 'personal_space', 'touch'], speeds: ['wander', 'search', 'chase', 'back_off'], ranges: ['close_in', 'back_off', 'arrive', 'wander'],
        gun: ['interval', 'jitter', 'spread', 'telegraph', 'suppress_interval'], suspicion: ['close', 'sight', 'hold', 'bump_hold', 'drain', 'search_drain', 'suppress', 'look', 'give_up'] };
    for (const [group, names] of Object.entries(fields)) {
        if (!record[group] || typeof record[group] !== 'object') throw new TypeError(`${where}.${group} is missing`);
        for (const name of names) atLeast0(record[group][name], `${where}.${group}.${name}`);
    }
    if (record.gun?.burst !== undefined) { positive(record.gun.burst.count, `${where}.gun.burst.count`); positive(record.gun.burst.gap, `${where}.gun.burst.gap`); }
    if (record.looks !== undefined && !(Array.isArray(record.looks) && record.looks.every(l => l && typeof l === 'object'))) throw new TypeError(`${where}.looks is a list of look values`);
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
    const entity = engine.createEntity({ kind: 'character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: kind.radius } });
    return { entity, remove: () => entity.destroy() };
}

/**
 * Classic's ganger brain for one enemy. `think(seconds)` each step reads its target, moves its state and its
 * suspicion on, steers the body's motor and fires through `shoot(angle, {spread, at})`. Its fields are what a page
 * draws: `state`, `suspicion` (0..100), `telegraph` (`{angle, share}` while it lines up a shot, else null),
 * `investigate` (the last place it saw its target).
 */
export class gunnerBrain {
    state = 'idle'; suspicion = 0; telegraph = null; investigate = null;
    #k; #physics; #entity; #target; #shoot; #random; #turn;
    #hold = 0; #cooldown = 0; #suppress = 0; #look = 0; #bumped = false; #interrupt = 0; #resist = 0;
    #home; #wander = null; #wander_wait = 0; #flank = null; #progress = null; #aim = null; #burst = 0; #gap = 0; #blocks;

    constructor({ physics, entity, kind, target, shoot, random = Math.random, turn_speed = 8, blocks_sight = null }) {
        this.#blocks = blocks_sight; this.#k = kind; this.#physics = physics; this.#entity = entity; this.#target = target; this.#shoot = shoot; this.#random = random; this.#turn = turn_speed;
        this.#home = [...entity.position];
    }
    get entity() { return this.#entity; }
    get motor() { return this.#entity.motor; }

    /** A melee hit breaks its aim for a moment (not again within .65 s), as classic's `interruptMelee`. */
    interrupt() {
        if (this.#k.steady || this.#resist > 0 || this.state === 'dead') return false;
        this.#interrupt = .2; this.#resist = .65;
        this.#cooldown = Math.max(this.#cooldown, this.#k.gun.telegraph + .02); this.telegraph = null; this.#aim = null; this.#burst = 0;
        return true;
    }
    /** Hurt: it knows where the hurt came from, and fights. */
    struck(from) {
        if (this.state === 'dead') return;
        this.suspicion = 100; this.#hold = this.#k.suspicion.hold;
        if (from && !from.destroyed) this.investigate = [...from.position];
        this.state = 'alert';
    }
    /** A noise at `at` (0..1 `strength`): unless already fighting, it goes to look, as classic's `hearNoise`. */
    hear(at, strength = 1) {
        if (this.state === 'dead' || this.state === 'alert' || this.state === 'suppressing') return false;
        this.suspicion = Math.min(99, Math.max(this.suspicion, 45) + 35 * strength);
        this.#hold = this.#k.suspicion.bump_hold; this.investigate = [...at]; this.state = 'searching'; this.#progress = null; this.#look = 0;
        return true;
    }
    die() { this.state = 'dead'; this.telegraph = null; this.#burst = 0; this.motor?.stopMovement(); }

    think(seconds) {
        if (this.state === 'dead') return;
        const k = this.#k, me = this.#entity, target = this.#target();
        this.#interrupt = Math.max(0, this.#interrupt - seconds); this.#resist = Math.max(0, this.#resist - seconds);
        const interrupted = this.#interrupt > 0;
        let canSee = false, seen = null;
        if (target && !target.destroyed && !target.get('dead')) {
            const v = k.vision, range = v.range * (target.get('detection_range') ?? 1);
            seen = this.#physics.observeTarget(me, target, { near_range: range, fov: v.fov, personal_space: v.personal_space, touch_distance: v.touch });
            const visible = target.get('visible') !== false && !target.get('hidden'), visibility = target.get('visibility') ?? 1;
            const speed = Math.hypot(...(target.linear_velocity ?? [0, 0]));
            const sneaking = seen.behind && (target.get('sneaking') || target.get('hidden') || (speed < 50 && visibility < .75));
            // bumped into from any side, in any light: he startles round to face it
            if (seen.touching && visible && !this.#bumped) {
                this.#bumped = true; this.investigate = seen.position; this.suspicion = Math.max(this.suspicion, 70); this.#hold = k.suspicion.bump_hold;
                this.motor?.lookAtTarget(seen.position, { turn_speed: this.#turn * 2 });
            } else if (!seen.touching) this.#bumped = false;
            // smoke between (the game's `blocks_sight(from, to)`) hides her like a wall; revealed (a hymn), it sees her anywhere in range
            const clear = seen.line_clear && !this.#blocks?.(me.position, seen.position);
            if (seen.close && visible && !sneaking) { canSee = true; this.suspicion += k.suspicion.close * seconds; }
            else if (target.get('revealed') && seen.in_range) { canSee = true; this.suspicion = 100; this.#hold = k.suspicion.hold; }
            else if (visible && seen.in_range && seen.in_cone && clear) {
                canSee = true;
                const detect = Math.max(.1, (1 - seen.distance / range) * visibility * 2);
                this.suspicion += k.suspicion.sight * detect * seconds; this.#hold = k.suspicion.hold;
            }
            if (canSee) { this.investigate = seen.position; this.#flank = null; }
        }
        if (!canSee && this.state !== 'suppressing') {
            if (this.#hold > 0) this.#hold -= seconds;
            else this.suspicion -= (this.state === 'searching' ? k.suspicion.search_drain : k.suspicion.drain) * seconds;
        }
        this.suspicion = Math.min(100, Math.max(0, this.suspicion));

        const old = this.state;
        if (this.suspicion >= 100) { if ((this.state !== 'suppressing' && this.state !== 'searching') || canSee) this.state = 'alert'; }
        else if (this.suspicion > 0 && this.state !== 'searching' && this.state !== 'suppressing') this.state = 'suspicious';
        else if (this.state !== 'searching' && this.state !== 'suppressing') this.state = 'idle';
        if (old === 'alert' && !canSee && this.#hold > 0 && this.investigate) { this.state = 'suppressing'; this.#suppress = k.suspicion.suppress; this.#flank = null; }
        if (this.state === 'alert' && old !== 'alert') this.#cooldown = Math.max(this.#cooldown, k.gun.telegraph + .1);   // (classic fired the instant it turned: a first shot is telegraphed too)
        if (this.state !== old) { this.telegraph = null; this.#wander = null; this.#progress = null; this.#look = 0; }

        if (this.state === 'alert') this.#alert(seconds, seen, canSee, interrupted);
        else if (this.state === 'suppressing') this.#suppressing(seconds, interrupted);
        else if (this.state === 'searching') this.#searching(seconds);
        else if (this.state === 'suspicious') { this.motor?.stopMovement(); if (canSee) this.motor?.lookAtTarget(seen.position, { turn_speed: this.#turn * .25 }); }
        else this.#idle(seconds);
    }

    #alert(seconds, seen, canSee, interrupted) {
        const k = this.#k, me = this.#entity, motor = this.motor, target = this.#target();
        const at = seen?.position ?? this.investigate, d = distance(me.position, at);
        if (d > k.ranges.close_in) motor?.moveTo(at, { speed: k.speeds.chase, arrival_distance: k.ranges.close_in * .8 });
        else if (d < k.ranges.back_off) { const a = angleTo(at, me.position); motor?.setMovement([Math.cos(a), Math.sin(a)], { speed: k.speeds.back_off }); }
        else motor?.stopMovement();
        if (!interrupted) this.#cooldown -= seconds;
        // a burst (the Gatling Gunner's) runs its shots `burst.gap` apart on what it sees now, then reloads
        if (this.#burst > 0) {
            motor?.lookAtTarget(at, { turn_speed: this.#turn * 2 });
            if (!interrupted && (this.#gap -= seconds) <= 0) {
                this.#burst--; this.#gap += k.gun.burst.gap;
                this.#shoot(me.rotation, { spread: k.gun.spread, at });
            }
            return;
        }
        if (!interrupted && canSee && this.#cooldown > 0 && this.#cooldown <= k.gun.telegraph) {
            // the telegraph: it leads where she is going, and the body and gun swing to it before the shot
            const speed = this.projectile_speed;
            const lead = target && !target.destroyed ? this.#physics.predictTargetPosition(me, target, { projectile_speed: speed, max_seconds: 1 }).position : at;
            this.#aim = lead; this.telegraph = { angle: angleTo(me.position, lead), share: 1 - this.#cooldown / k.gun.telegraph };
        } else this.telegraph = null;
        motor?.lookAtTarget(this.telegraph ? this.#aim : at, { turn_speed: this.telegraph ? this.#turn * 4 : this.#turn });
        if (!interrupted && this.#cooldown <= 0 && canSee) {
            this.#cooldown = k.gun.interval + this.#random() * k.gun.jitter;
            const aim = this.#aim ?? at; this.telegraph = null; this.#aim = null;
            this.#shoot(angleTo(me.position, aim), { spread: k.gun.spread, at: aim });
            if (k.gun.burst) { this.#burst = k.gun.burst.count - 1; this.#gap = k.gun.burst.gap; }
        }
    }
    #suppressing(seconds, interrupted) {
        const k = this.#k, me = this.#entity, motor = this.motor, T = this.investigate;
        const clear = this.#physics.observeTarget(me, T, { near_range: k.vision.range }).line_clear;
        motor?.lookAtTarget(T, { turn_speed: this.#turn });
        if (clear) { this.#flank = null; motor?.stopMovement(); }
        else if (!this.#flank) {
            // no line to the spot: it looks for one, as classic's flank did
            const spot = this.#physics.findFiringPlacement?.(me, T, { near_range: Math.min(k.vision.range, 380), inner_range: 60, max_candidates: 12 });
            this.#flank = spot ? spot.position : 'none';
            if (spot) motor?.moveTo(spot.position, { speed: k.speeds.search });
        }
        if (!interrupted) this.#cooldown -= seconds;
        if (!interrupted && clear && this.#cooldown <= 0) { this.#cooldown = k.gun.suppress_interval; this.#shoot(angleTo(me.position, T), { spread: k.gun.spread * 2, at: T }); }
        this.#suppress -= seconds;
        if (this.#suppress <= 0) { this.state = 'searching'; this.#flank = null; this.#progress = null; }
    }
    #searching(seconds) {
        const k = this.#k, me = this.#entity, motor = this.motor, T = this.investigate;
        if (!T) { this.state = 'idle'; return; }
        const d = distance(me.position, T);
        // no headway for 5 s (a jam in a doorway): it gives up on the spot
        if (!this.#progress || d < this.#progress.best - 4) this.#progress = { best: d, since: 0 };
        else if ((this.#progress.since += seconds) > 5 && d > k.ranges.arrive) { this.state = 'idle'; this.investigate = null; motor?.stopMovement(); return; }
        if (d > k.ranges.arrive) { motor?.moveTo(T, { speed: k.speeds.search, face_movement: true, turn_speed: this.#turn }); return; }
        motor?.stopMovement();
        // nothing here: it looks round, and its suspicion runs out
        this.#look += seconds;
        motor?.setRotation(me.rotation + (this.#look < k.suspicion.look ? 3.6 : 3) * seconds);
        if (this.#look >= k.suspicion.look) {
            this.suspicion -= k.suspicion.give_up * seconds;
            if (this.suspicion <= 0) { this.suspicion = 0; this.state = 'idle'; this.investigate = null; }
        }
    }
    #idle(seconds) {
        const k = this.#k, me = this.#entity, motor = this.motor;
        this.#wander_wait -= seconds;
        if (this.#wander_wait <= 0) {
            this.#wander_wait = 2 + this.#random() * 3.33;
            const spot = this.#physics.findWanderPlacement(me, { origin: this.#home, near_range: k.ranges.wander, angle_sample: this.#random(), radius_sample: this.#random() });
            this.#wander = spot ? spot.position : null;
            if (this.#wander) motor?.moveTo(this.#wander, { speed: k.speeds.wander, face_movement: true, turn_speed: this.#turn * .5 });
        }
    }
    /** The speed of the rounds it fires (for the lead); the forces set it from its weapon. */
    projectile_speed = FALLBACK_SPEED;
    /** Seconds before its next shot. */
    get cooldown() { return this.#cooldown; }
}

/**
 * The game's enemies on `engine`, fighting `target()` (the player's entity). Registers the system `enemies`, which
 * runs every brain before physics and each body after it, and clears them when the level is left. `makeBody(kind,
 * at, rotation, look, weapon, variant)` makes a body (`{entity, remove, updateState?(seconds, enemy), muzzle?(), fired?(round)}`);
 * by default a character circle. Returns its calls: `spawn(id, at, {rotation, weapon, elite, variant, slot, dormant})`, `list()`, `hear(at,
 * {radius, strength})`, `clear()`, `on('spawned' | 'shot' | 'state' | 'death' | 'drone' | 'warden', fn)` (`drone`: `{enemy, event, ...}`,
 * a drone's `landed`, `lance`, `impaled`, `grapple`, `grappled`, `broke_free`, `beam` or `rose`; `warden`: a warden's
 * `woke`, `move` or `enraged`). `hazards` (a hazardField) is where the wardens lay their moves.
 */
export function enemyForces({ engine, target, makeBody = null, random = Math.random, corpse_seconds = 1.5, blocks_sight = null, elites = 'enemies:elites', hazards = null }) {
    const physics = engine.basement.physics, registry = engine.directory.assets, damage = engine.damage;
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

    // the wardens fight as one squad: in their slots' order, sharing who flanks
    const squadShared = { flanker: null };
    const squad = () => [...enemies].filter(e => e.kind.brain === 'warden' && e.brain.state !== 'dead').sort((a, b) => a.brain.slot - b.brain.slot).map(e => e.brain);

    function spawn(id, at, { rotation = random() * TAU, weapon = null, elite = null, variant = null, slot = null, dormant = false } = {}) {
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
        const body = (makeBody ?? ((k, a, r) => plainBody(engine, k, a, r)))(kind, at, rotation, look, weapon_id, chosen);
        const entity = body.entity;
        for (const [name, value] of Object.entries({ team: kind.team, max_health: kind.health, health: kind.health, hit_grace: kind.hit_grace ?? 0, blood: kind.blood ?? 'red', enemy: id })) entity.set(name, value);
        if (mark) {
            entity.set('elite', elite);
            if (mark.resist) entity.set('resist', { ...(entity.get('resist') ?? {}), ...mark.resist });   // armored: burns and bleeds do half
            if (mark.ward) { entity.set('ward', Math.round(kind.health * mark.ward)); entity.set('ward_max', Math.round(kind.health * mark.ward)); entity.set('ward_arc', eliteKinds.ward_arc); }
        }
        // its mark: a ring at its feet in the elite's colour, as classic drew it
        const ring = mark ? physics.createEntity({ kind: 'decoration', physics_type: 'static', collision_group: 0, collision_mask: 0, query_mask: 0, position: at, look: { layer: -30 },
            components: readComponents([{ name: 'elite', layers: [{ layer: 0, height: 0, thickness: 1, solid: false, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: kind.radius + 6, radius_y: kind.radius + 6, stroke: mark.color, line_width: 1.6, alpha: .8 }] }] }]) }) : null;
        if (ring) entity.attach(ring);
        const round = gun.projectile ? registry.getTemplate(gun.projectile) : null;
        const enemy = { id, kind, body, entity, weapon: weapon_id, gun, elite, ring, dead_for: 0, brain: null, stops: [] };
        const fire = (angle, options) => shoot(enemy, angle, options);
        enemy.variant = chosen;
        if (kind.brain === 'warden') {
            enemy.brain = new wardenBrain({ physics, entity, kind, variant: enemy.variant, slot: slot ?? squad().length, dormant, random, blocks_sight, hazards, squad, shared: squadShared, target: focus, shoot: fire,
                told: (event, packet) => emit('warden', { enemy, event, ...packet }) });
        } else if (kind.brain === 'drone') {
            enemy.brain = new droneBrain({ physics, damage, entity, kind, variant: enemy.variant, random, target: focus, shoot: fire, told: (event, packet) => emit('drone', { enemy, event, ...packet }) });
        } else enemy.brain = new gunnerBrain({ physics, entity, kind, random, blocks_sight, target: focus, turn_speed: body.turn_speed ?? 8, shoot: fire });
        byEntity.set(entity, enemy);
        enemy.brain.projectile_speed = round?.speed ?? FALLBACK_SPEED;
        enemy.stops.push(damage.on('hit', ({ target: hurt, from, kind: hurt_kind }) => {
            if (hurt !== entity) return;
            if (hurt_kind !== 'shot' && hurt_kind !== 'bleed' && hurt_kind !== 'burn') enemy.brain.interrupt();
            enemy.brain.struck(from);
        }));
        enemy.stops.push(damage.on('death', packet => {
            if (packet.target !== entity) return;
            enemy.brain.die(); body.die?.(packet); emit('death', { enemy, ...packet });
        }));
        enemies.add(enemy);
        emit('spawned', { enemy });
        return enemy;
    }

    function shoot(enemy, angle, { spread = 0, at = null } = {}) {
        const { body, entity, gun } = enemy;
        const fired = angle + (random() - .5) * spread, direction = [Math.cos(fired), Math.sin(fired)];
        const position = body.muzzle?.() ?? [entity.position[0] + direction[0] * (enemy.kind.radius + 6), entity.position[1] + direction[1] * (enemy.kind.radius + 6)];
        engine.audio?.playSound(gun.shot_sound ?? 'sounds:shoot', { at: position });
        if (!gun.projectile) return null;
        const round = engine.createEntity({
            template: gun.projectile, position, rotation: fired, owner_id: entity.entity_id, direction, look: { values: { color: gun.color, core: gun.core } },
            data: { damage: gun.damage ?? 0, team: enemy.kind.team, ...(gun.damage_kind ? { damage_kind: gun.damage_kind } : {}) }
        });
        body.fired?.(round, { angle: fired, at });
        emit('shot', { enemy, round, position, angle: fired, at });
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
            for (const enemy of enemies) {
                const was = enemy.brain.state;
                enemy.brain.think(seconds);
                if (enemy.brain.state !== was) emit('state', { enemy, from: was, to: enemy.brain.state });
            }
        },
        afterPhysics(context, seconds) {
            for (const enemy of [...enemies]) {
                if (enemy.entity.destroyed) { remove(enemy); continue; }
                enemy.body.updateState?.(seconds, enemy);
                if (enemy.brain.state === 'dead' && (enemy.dead_for += seconds) >= corpse_seconds) remove(enemy);
            }
        },
        levelLeaving() { clear(); }
    });

    function clear() { for (const enemy of [...enemies]) remove(enemy); }

    return {
        spawn, clear,
        /** The elites' marks (`enemies:elites`): `{label, color, ...}` by name. */
        elites: () => eliteKinds?.marks ?? {},
        dispose() { clear(); stopWard(); stopAdjust(); },
        list: () => [...enemies],
        /** Wakes every dormant warden (the Sanctum's intro): they move at once and open fire `hold` s later, staggered. */
        wake(hold) { for (const e of enemies) if (e.brain.state === 'dormant') e.brain.wake(hold); },
        /** A noise at `at` heard by every enemy within `radius`, louder nearer. */
        hear(at, { radius = 200, strength = 1 } = {}) {
            for (const enemy of enemies) { const d = distance(enemy.entity.position, at); if (d <= radius) enemy.brain.hear(at, strength * (1 - d / radius)); }
        },
        on(event, fn) { let set = listeners.get(event); if (!set) listeners.set(event, set = new Set()); set.add(fn); return () => set.delete(fn); }
    };
}

export { wrap as wrapAngle };
