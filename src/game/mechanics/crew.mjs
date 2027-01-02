// HER CREW: classic's permanent teammates (GameEngine.teammates, entities/npc.js `updateCombat`, `updateVehicleCombat`,
// engine/update.js's formation, CONFIG.COMPANION). A `crew` record (`crew:crew`) holds who they are and the numbers.
//
//   recruit   `recruit(id)` brings one into her crew (classic's van scene); they come onto the map beside her.
//   follow    each has a slot on a ring `radius` behind her (spread over `arc_degrees` when there are more than one,
//             turning with her), and walks to it at her walk, at her run past `match_distance` and faster still past
//             `catch_up_distance`; further than `teleport` from her they are put back beside her.
//   fight     each shoots the nearest hostile within `range` they can see, in bursts of the member's `burst` shots
//             `burst_gap` apart, resting `fire_interval` times the burst (at least `rest_min_shots`) after, with the
//             weapon's spread times the member's `spread_share`. Rounds carry the crew's `team`: they never hurt her or
//             each other. The enemies go on hunting her alone, as classic's did.
//   heal      out of a fight (no hostile within `enemy_near`) for `regen_after` s they heal; under `stim_below` of their
//             health they take one of their `stims`; near her (`aura_reach`) they heal too.
//   down      a member beaten goes down, not dead: off the map until she is next home (`home`), then back at full health.
//   car       when she gets into a car they take its free seats (driving.mjs `board`), the rest left behind and told;
//             in their seat each leans out at the nearest hostile inside their side's arc and fires once out; they get
//             out with her.
//
// The body is the caller's (`makeBody(member, at, rotation)`): by default a plain character circle; the preview hands
// a dressed humanoid with the gun in hand.

import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';
import { knockbackOf, shotPush } from './knockback.mjs';
import { muzzleLine } from './muzzle-line.mjs';

const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };
const angleTo = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const SIGHT = BODY_GROUP.STATIC | BODY_GROUP.PROP;   // (seen past cars: from a seat, her own car is all round them)
const LOOK_EVERY = .1, NEAR_EVERY = .25;   // (with nothing to shoot they look again a tenth of a second later; whether a fight is near, four times a second)

/** Checks a `crew` record and returns it. */
export function readCrew(record, where = 'crew') {
    if (!record || record.kind !== 'crew') throw new TypeError(`${where} is not a crew record`);
    if (typeof record.team !== 'string' || typeof record.home !== 'string') throw new TypeError(`${where} needs a team and a home map`);
    const fields = {
        follow: ['radius', 'arc_degrees', 'cruise', 'match', 'catch_up', 'walk', 'match_distance', 'catch_up_distance', 'arrive', 'replan', 'teleport'],
        fight: ['range', 'rest_min_shots', 'spread', 'hold_facing', 'enemy_near'],
        health: ['health', 'radius', 'regen_after', 'regen_every', 'regen', 'stims', 'stim_below', 'stim_heal', 'stim_gap', 'aura_reach', 'aura_every', 'aura']
    };
    for (const [group, names] of Object.entries(fields)) {
        if (!record[group]) throw new TypeError(`${where}.${group} is missing`);
        for (const name of names) number(record[group][name], `${where}.${group}.${name}`);
    }
    if (!record.members || !Object.keys(record.members).length) throw new TypeError(`${where}.members is missing`);
    for (const [id, m] of Object.entries(record.members)) {
        const at = `${where}.members.${id}`;
        for (const name of ['name', 'label', 'weapon']) if (typeof m[name] !== 'string') throw new TypeError(`${at}.${name} is text`);
        number(m.burst, `${at}.burst`, 1); number(m.burst_gap, `${at}.burst_gap`); number(m.spread_share, `${at}.spread_share`);
        if (m.wear !== undefined && !Array.isArray(m.wear)) throw new TypeError(`${at}.wear is a list of garments`);
    }
    return record;
}

/** A plain body: a character circle. The preview hands a dressed humanoid instead. */
function plainBody(engine, R, at, rotation) {
    const entity = engine.createEntity({ template: 'engine:character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: R.health.radius } });   // (a person's body and mass)
    return { entity, remove: () => entity.destroy() };
}

/**
 * Her crew on `engine`, following and fighting beside `leader` (her entity). `drive` is her driving (driving.mjs), for
 * the seats; `aura()` scales how fast her nearness heals them (an augment's `crew_aura`, 1 by default). Registers the system `crew`. Returns `{recruit(id), dismiss(id), members(), of(entity), state(),
 * restore(state), check(state), on}`; `on` hears `recruited`, `downed`, `recovered`, `stim`, `left_behind` (`{ids}`),
 * `shot` (`{member, round, angle}`).
 */
export function crew({ engine, leader, drive = null, record = 'crew:crew', makeBody = null, random = Math.random, aura = () => 1 }) {
    const R = readCrew(engine.directory.assets.getResource(record), record), physics = engine.basement.physics, registry = engine.directory.assets;
    const F = R.follow, G = R.fight, H = R.health, knock = knockbackOf(engine.directory.assets);
    const listeners = new Map();
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const fresh = id => ({ id, M: R.members[id], recruited: false, downed: false, health: H.health, stims: H.stims });
    const members = new Map(Object.keys(R.members).map(id => [id, fresh(id)]));
    const byEntity = new Map();
    let level = null, stops = [];

    // ----- bodies -----
    function spawn(m) {
        const her = leader(), behind = her.rotation + Math.PI;
        const at = [her.position[0] + Math.cos(behind) * F.radius, her.position[1] + Math.sin(behind) * F.radius];
        const body = (makeBody ?? ((member, a, r) => plainBody(engine, R, a, r)))(m, at, her.rotation);
        const entity = body.entity;
        for (const [name, value] of Object.entries({ team: R.team, max_health: H.health, health: m.health, blood: 'red', crew: m.id, label: m.M.label })) entity.set(name, value);
        const free = physics.findNearbyPlacement(entity, { near_range: F.radius * 2, spacing: 8 });
        if (free?.position) entity.moveTo(free.position);
        Object.assign(m, { body, entity, gun: registry.getTemplate(m.M.weapon).data, cooldown: random() * .5, burst_left: m.M.burst, hold: 0, aim: null,
            plan: null, calm: H.regen_after, regen_t: 0, aura_t: 0, stim_cd: 0, look_t: 0, near_t: 0, near: false });
        byEntity.set(entity, m);
    }
    function despawn(m) {
        if (!m.body) return;
        byEntity.delete(m.entity);
        if (!m.entity.destroyed) { if (m.entity.parent) m.entity.parent.detach(m.entity, { exit_points: [[0, 0]] }); m.body.remove(); }
        m.body = null; m.entity = null;
    }

    // ----- who to shoot -----
    const hostile = e => e && !e.destroyed && Number.isFinite(e.get('health')) && e.get('health') > 0 && e.get('team') !== undefined && e.get('team') !== R.team && e.get('team') !== leader().get('team');
    /** The nearest hostile `m` can see within `range` (and, from a seat, inside its arc). */
    function targetFor(m, seated) {
        let best = null, closest = G.range;
        for (const hit of physics.peruseNearbyEntities(m.entity, { near_range: G.range })) {
            const e = physics.elements.getEntityForBody(hit.body); if (!hostile(e)) continue;
            const d = distance(m.entity.position, e.position); if (d >= closest) continue;
            if (seated && !drive.canShoot(m.entity, angleTo(m.entity.position, e.position))) continue;
            if (!physics.observeTarget(m.entity, e, { near_range: G.range, occlusion_groups: SIGHT }).line_clear) continue;
            best = e; closest = d;
        }
        return best;
    }
    function nearHostile(m) {
        for (const hit of physics.peruseNearbyEntities(m.entity, { near_range: G.enemy_near })) if (hostile(physics.elements.getEntityForBody(hit.body))) return true;
        return false;
    }
    function fire(m, angle, target) {
        const gun = m.gun, spread = (gun.spread ?? G.spread) * m.M.spread_share, went = angle + (random() - .5) * spread, muzzle = m.body.muzzle?.();
        const [position, fired] = muzzle ? muzzleLine(m.entity.position, went, muzzle, distance(m.entity.position, target.position))   // (a rifle at the hip is off their line)
            : [[m.entity.position[0] + Math.cos(went) * (H.radius + 6), m.entity.position[1] + Math.sin(went) * (H.radius + 6)], went], direction = [Math.cos(fired), Math.sin(fired)];
        engine.audio?.playSound(gun.shot_sound ?? 'sounds:shoot', { at: position });
        let round = null;
        if (gun.projectile) round = engine.createEntity({ template: gun.projectile, position, elevation: m.body.muzzleElevation?.() ?? 0, rotation: fired, owner_id: m.entity.entity_id, direction, look: { values: { color: gun.color, core: gun.core } },
            data: { damage: gun.damage ?? 0, push: shotPush(knock, gun, gun.damage ?? 0), team: R.team, ...(gun.damage_kind ? { damage_kind: gun.damage_kind } : {}) } });
        m.body.fired?.(round);
        // a burst: `burst` shots `burst_gap` apart, then a rest of the weapon's interval times the burst
        if (--m.burst_left > 0) m.cooldown = m.M.burst_gap;
        else { m.cooldown = (gun.fire_interval ?? .33) * Math.max(m.M.burst, G.rest_min_shots); m.burst_left = m.M.burst; }
        emit('shot', { member: m, round, angle: fired, position, gun, elevation: m.body.muzzleElevation?.() ?? 0 });
    }

    // ----- on foot -----
    function follow(m, slot, seconds) {
        const her = leader(), motor = m.entity.motor;
        if (distance(m.entity.position, her.position) > F.teleport) {
            m.entity.moveTo(slot); motor?.stopMovement?.(); m.plan = null;
            const free = physics.findNearbyPlacement(m.entity, { near_range: F.radius * 2, spacing: 8 }); if (free?.position) m.entity.moveTo(free.position);
            return;
        }
        const d = distance(m.entity.position, slot);
        if (d <= F.arrive) { if (m.plan) { motor?.stopMovement?.(); m.plan = null; } return; }
        const speed = F.walk * (d > F.catch_up_distance ? F.catch_up : d > F.match_distance ? F.match : F.cruise);
        m.plan_t = (m.plan_t ?? 0) + seconds;
        if (!m.plan || m.plan_t >= F.replan || distance(m.plan.at, slot) > F.arrive * 4 || m.plan.speed !== speed) {
            motor?.moveTo?.(slot, { speed, arrival_distance: F.arrive });
            m.plan = { at: [...slot], speed }; m.plan_t = 0;
        }
    }
    function fightOnFoot(m, seconds) {
        m.cooldown -= seconds; m.hold -= seconds;
        if (m.hold > 0 && m.aim !== null) m.entity.motor?.lookAtTarget?.([m.entity.position[0] + Math.cos(m.aim), m.entity.position[1] + Math.sin(m.aim)], { turn_speed: 12 });
        else if (m.aim !== null) { m.aim = null; m.body.aim?.(null); }
        if (m.cooldown > 0 || (m.look_t -= seconds) > 0) return;
        const target = targetFor(m, false); if (!target) { m.look_t = LOOK_EVERY; return; }
        m.aim = angleTo(m.entity.position, target.position); m.hold = G.hold_facing; m.body.aim?.(m.aim);
        fire(m, m.aim, target);
    }
    function fightFromSeat(m, seconds) {
        m.cooldown -= seconds; m.hold -= seconds;
        let target = null;
        if (m.cooldown <= m.M.burst_gap + .2 && (m.look_t -= seconds) <= 0) { target = targetFor(m, true); if (!target) m.look_t = LOOK_EVERY; }
        if (target) { m.aim = angleTo(m.entity.position, target.position); m.hold = G.hold_facing; }
        if (m.hold <= 0) { if (m.aim !== null) { drive.aimCrew(m.entity, null); m.body.aim?.(null); m.aim = null; } return; }
        const out = drive.aimCrew(m.entity, m.aim); m.body.aim?.(out.angle);
        if (target && out.ready && m.cooldown <= 0) fire(m, out.angle, target);
    }
    function heal(m, amount) {
        const h = Math.min(H.health, m.entity.get('health') + amount); m.entity.set('health', h); m.health = h;
    }
    function tend(m, seconds) {
        if ((m.near_t -= seconds) <= 0) { m.near_t = NEAR_EVERY; m.near = nearHostile(m); }
        m.calm = m.near ? 0 : m.calm + seconds; m.stim_cd -= seconds;
        const h = m.entity.get('health'); if (!(h > 0)) return;
        if (m.calm > H.regen_after && h < H.health && (m.regen_t += seconds) >= H.regen_every) { m.regen_t = 0; heal(m, H.regen); } else if (m.calm <= H.regen_after) m.regen_t = 0;
        if (h < H.health * H.stim_below && m.stims > 0 && m.stim_cd <= 0) { m.stims--; m.stim_cd = H.stim_gap; heal(m, H.stim_heal); emit('stim', { member: m }); }
        if (distance(m.entity.position, leader().position) < H.aura_reach && h < H.health) { if ((m.aura_t += seconds) >= H.aura_every / aura()) { m.aura_t = 0; heal(m, H.aura); } } else m.aura_t = 0;
    }

    function onDeath({ target }) {
        const m = byEntity.get(target); if (!m) return;
        m.downed = true; m.health = 0;
        emit('downed', { member: m });
        // (off the map at the step's end: a body mid-hit is left alone until then)
        m.gone = true;
    }

    engine.registerSystem('crew', {
        attach(context) {
            context.defer(engine.damage.on('death', onDeath));
            if (drive) {
                context.defer(drive.on('entered', () => {
                    const left = [];
                    for (const m of members.values()) if (m.body && !m.downed) { m.plan = null; m.entity.motor?.stopMovement?.(); if (drive.board(m.entity) < 0) left.push(m.id); }
                    if (left.length) emit('left_behind', { ids: left });
                }));
            }
        },
        levelEntered(context, entered) {
            level = entered?.level_id ?? null;
            if (level === R.home) for (const m of members.values()) if (m.recruited && m.downed) { m.downed = false; m.health = H.health; m.stims = H.stims; emit('recovered', { member: m }); }
        },
        levelLeaving() { for (const m of members.values()) despawn(m); },
        beforePhysics(context, seconds) {
            if (!level) return;
            const active = [...members.values()].filter(m => m.recruited && !m.downed);
            for (const m of active) if (!m.body) spawn(m);
            const car = drive?.car ?? null, her = leader();
            const walking = active.filter(m => m.body && !(car && m.entity.parent === car));
            // the ring behind her, turning with her, spread over `arc_degrees` when there are more than one
            const n = walking.length, arc = n <= 1 ? 0 : F.arc_degrees * Math.PI / 180, base = (car ?? her).rotation + Math.PI, at = (car ?? her).position;
            walking.forEach((m, i) => {
                const a = base + ((n <= 1 ? .5 : i / (n - 1)) - .5) * arc;
                follow(m, [at[0] + Math.cos(a) * F.radius, at[1] + Math.sin(a) * F.radius], seconds);
                fightOnFoot(m, seconds); tend(m, seconds);
            });
            for (const m of active) if (m.body && car && m.entity.parent === car) fightFromSeat(m, seconds);
        },
        afterPhysics(context, seconds) {
            for (const m of members.values()) {
                if (m.gone) { m.gone = false; despawn(m); continue; }
                if (m.body) { m.health = m.entity.get('health') ?? m.health; m.body.updateState?.(seconds, m); }
            }
        }
    });

    const view = m => ({ id: m.id, name: m.M.name, label: m.M.label, recruited: m.recruited, downed: m.downed, health: m.health, stims: m.stims, entity: m.entity ?? null });
    return {
        /** Into her crew; they come onto the map beside her at the next step. */
        recruit(id) { const m = members.get(id); if (!m) throw new TypeError(`No crew member ${id}`); if (m.recruited) return false; m.recruited = true; emit('recruited', { member: m }); return true; },
        /** Out of her crew, and off the map. */
        dismiss(id) { const m = members.get(id); if (!m?.recruited) return false; m.recruited = false; despawn(m); return true; },
        /** Restore active recruits at a stim station. Downed recruits recover at home. */
        refill() {
            for (const m of members.values()) if (m.recruited && !m.downed) {
                m.stims = H.stims;
                m.health = H.health;
                m.entity?.set('health', H.health);
            }
        },
        members: () => [...members.values()].map(view),
        /** The member whose body is `entity`, or null. */
        of: entity => { const m = byEntity.get(entity); return m ? view(m) : null; },
        /** What a save keeps: who is in her crew, who is down, their health and stims. */
        state: () => ({ members: Object.fromEntries([...members.values()].map(m => [m.id, { recruited: m.recruited, downed: m.downed, health: m.health, stims: m.stims }])) }),
        check(state) {
            if (!state || typeof state.members !== 'object') throw new TypeError('crew: members is missing');
            for (const [id, s] of Object.entries(state.members)) {
                if (!R.members[id]) throw new TypeError(`crew: no member ${id}`);
                if (typeof s.recruited !== 'boolean' || typeof s.downed !== 'boolean') throw new TypeError(`crew.${id}: recruited and downed are true or false`);
                number(s.health, `crew.${id}.health`); number(s.stims, `crew.${id}.stims`);
            }
        },
        /** Back to a saved state (null: nobody recruited, as a new game). */
        restore(state) {
            for (const m of members.values()) { despawn(m); Object.assign(m, fresh(m.id), state?.members?.[m.id] ?? {}); }
        },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
