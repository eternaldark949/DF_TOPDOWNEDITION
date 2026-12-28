// SITTING: on the furniture. Anyone sits the same way (`sitOn`: people.mjs's guests do), and she sits where she likes.
//
//   seats       a template that can be sat on says where: `data.sit_spots`, a list of `{at: [x, y], face}` in its own space, as
//               it is drawn before it is turned (`face` in radians; without one, a stool's, whoever sits goes on facing the
//               way they stepped up to it). Every template whose `data.behaviour` is `sit` has them.
//   sitOn       puts a body on a seat: what it would overlap there no longer keeps it off, and it is drawn on what it sits
//               on, not under it (`rests_on`).
//   her         `near()` is the free seat by her: of the furniture within `seat_reach` of her (people:settings, asked of the
//               world's grid), the nearest seat nobody is on and whose back is not to her, one she faces before one she does not. `sit()` takes it and `stand()`
//               leaves it, each a move of `seat_seconds`; standing, she is back where she stepped up to it from. Shoved or
//               sent well off it, she is simply up again.

const TAKEN = 14;       // world units: someone this near a seat's point is on it
const BEHIND = 8;       // how far behind a seat's point she may stand and still take it (she does not climb over its back)
const OFF = 20;         // this far off her seat she is no longer on it
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = t => t * t * (3 - 2 * t);

/** Checks a template's `data.sit_spots` and returns it. */
export function readSeats(seats, where = 'data.sit_spots') {
    if (!Array.isArray(seats) || !seats.length) throw new TypeError(`${where} is a list of seats`);
    seats.forEach((s, i) => {
        if (!s || Object.keys(s).some(k => !['at', 'face'].includes(k))) throw new TypeError(`${where}[${i}] is {at, face}`);
        if (!(Array.isArray(s.at) && s.at.length === 2 && s.at.every(Number.isFinite))) throw new TypeError(`${where}[${i}].at is [x, y]`);
        if (s.face !== undefined && !Number.isFinite(s.face)) throw new TypeError(`${where}[${i}].face is radians`);
    });
    return seats;
}

/** An entity's seats where it stands now: `[{at, face}]` in the world, `face` null where the seat has none. */
export function seatsOf(entity) {
    const [x, y] = entity.position, a = entity.rotation, c = Math.cos(a), s = Math.sin(a);
    return (entity.get('sit_spots') ?? []).map(({ at: [u, v], face }) => ({ at: [x + u * c - v * s, y + u * s + v * c], face: face === undefined ? null : wrap(face + a) }));
}

/** Whether somebody but `self` is on the seat at `at`. */
export function seatTaken(physics, at, self) {
    const bounds = { left: at[0] - TAKEN, top: at[1] - TAKEN, right: at[0] + TAKEN, bottom: at[1] + TAKEN };
    return physics.queryEntitiesInBounds({ bounds, bounds_type: 'collision', sort_by: 'none' })
        .some(({ entity: e }) => e && e !== self && e.kind === 'character' && !e.destroyed && Math.hypot(e.position[0] - at[0], e.position[1] - at[1]) < TAKEN);
}

/**
 * Makes `entity` at home on the seat at `at`, stepped up to `from`: what stands there no longer keeps it off, and it is
 * drawn on it. Returns `leave()`, which undoes both. Moving it there and back is the caller's.
 */
export function sitOn(physics, entity, { at, from }) {
    // everything its body would overlap there and on the way (the seat, the table it pulls up to)
    const reach = physics.getBodyBounds(entity.body, { bounds_type: 'collision' }), r = Math.max(reach.right - reach.left, reach.bottom - reach.top) / 2 + 2;
    const bounds = { left: Math.min(at[0], from[0]) - r, top: Math.min(at[1], from[1]) - r, right: Math.max(at[0], from[0]) + r, bottom: Math.max(at[1], from[1]) + r };
    const hits = physics.queryEntitiesInBounds({ bounds, bounds_type: 'collision' }).filter(h => h.body_id !== entity.body.body_id);
    const own = physics.fetchBody(entity.body.body_id).getState().collision_exclusions ?? [];
    // what they sit on (its bounds hold the seat's point), so they are drawn on it and not under it
    const under = hits.filter(({ entity: e, bounds: b }) => e && e.kind !== 'trigger' && at[0] >= b.left && at[0] <= b.right && at[1] >= b.top && at[1] <= b.bottom);
    entity.set('rests_on', under.length ? under.map(h => h.entity.entity_id) : null);
    if (hits.length) entity.updateBody({ collision_exclusions: [...new Set([...own, ...hits.map(h => h.body_id)])] });
    entity.motor?.stopMovement?.();   // (one who stood there already still has the walk to it to finish, which would take them off again)
    return () => { entity.set('rests_on', null); entity.updateBody({ collision_exclusions: own }); };
}

/**
 * Her sitting on `engine`. `person` is her humanoid, `folk` the people (people.mjs: their settings, and `pose` plays the sit).
 * `free()` says whether she may sit down now. Registers the system `sitting`. Returns `{active, from, near(), sit(), stand(),
 * leave()}`: `active` from the moment she steps to the seat until she is up again, `from` where she will stand (null when up);
 * `leave()` has her up at once, where she is.
 */
export function sitting({ engine, person, folk, free = () => true }) {
    const { physics } = engine.basement, entity = person.entity, { seat_reach: reach, seat_seconds: seconds_of } = folk.settings;
    let on = null;   // {at, face, from, leave, phase: 'down' | 'seated' | 'up', t, start, turn}

    function near() {
        if (on || !free()) return null;
        const [x, y] = entity.position, bounds = { left: x - reach, top: y - reach, right: x + reach, bottom: y + reach };
        const found = [];
        for (const { entity: e, bounds: b } of physics.queryEntitiesInBounds({ bounds, bounds_type: 'collision', sort_by: 'none' })) {
            if (!e?.get('sit_spots') || Math.hypot(Math.max(0, b.left - x, x - b.right), Math.max(0, b.top - y, y - b.bottom)) > reach) continue;
            for (const s of seatsOf(e)) {
                const dx = x - s.at[0], dy = y - s.at[1];
                if (s.face === null || dx * Math.cos(s.face) + dy * Math.sin(s.face) >= -BEHIND) {
                    // (the nearest, those she faces first: one straight ahead counts as half as far as one at her side)
                    const gap = Math.hypot(dx, dy), toward = gap ? -(dx * Math.cos(entity.rotation) + dy * Math.sin(entity.rotation)) / gap : 1;
                    found.push({ ...s, gap: gap * (2 - toward) });
                }
            }
        }
        return found.sort((a, b) => a.gap - b.gap).find(s => !seatTaken(physics, s.at, entity)) ?? null;
    }
    function begin(phase, to, face) {
        Object.assign(on, { phase, t: 0, start: [...entity.position], to, angle: entity.rotation, turn: wrap(face - entity.rotation) });
    }
    function sit(seat = near()) {
        if (on || !seat) return false;
        const from = [...entity.position], face = seat.face ?? Math.atan2(seat.at[1] - from[1], seat.at[0] - from[0]);
        on = { at: seat.at, from, leave: sitOn(physics, entity, { at: seat.at, from }) };
        begin('down', seat.at, face);
        folk.pose(person, 'sit');
        return true;
    }
    function up() { const { leave } = on; on = null; leave(); }
    function stand() {
        if (!on || on.phase === 'up') return false;
        person.stopPerforming({ fade: seconds_of });
        begin('up', on.from, entity.rotation);
        return true;
    }
    function leave() { if (!on) return; if (on.phase !== 'up') person.stopPerforming({ fade: 0 }); up(); }

    engine.registerSystem('sitting', {
        beforePhysics(_context, seconds) {
            if (!on) return;
            if (on.phase === 'seated') { if (Math.hypot(entity.position[0] - on.at[0], entity.position[1] - on.at[1]) > OFF) leave(); return; }
            on.t = Math.min(1, on.t + seconds / seconds_of);
            const k = ease(on.t);
            entity.moveTo([on.start[0] + (on.to[0] - on.start[0]) * k, on.start[1] + (on.to[1] - on.start[1]) * k]);
            entity.rotateTo(on.angle + on.turn * k);
            if (on.t < 1) return;
            if (on.phase === 'down') { on.phase = 'seated'; return; }
            up();
            // (someone may have stepped into the place she left: the grid's nearest clear spot to it)
            const clear = physics.findNearbyPlacement(entity, { near_range: 40, spacing: 4 });
            if (clear?.position) entity.moveTo(clear.position);
        },
        levelLeaving() { leave(); }
    });
    return { near, sit, stand, leave, get active() { return !!on; }, get from() { return on ? [...on.from] : null; } };
}
