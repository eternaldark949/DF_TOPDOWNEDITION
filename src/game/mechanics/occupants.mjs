// OCCUPANTS: who is in the street's cars, and what becomes of them when she takes one. An `occupants` record
// (`driving:occupants`) holds the numbers.
//
//   who       every car the street life drives has a driver, and `passenger` of them someone beside the driver. A parked
//             car, her own and one already taken have nobody. Seen from above no one shows under a roof, so they are only
//             known, not made, until a door opens: a street full of cars costs nothing more.
//   people    whoever comes out is one of the street's own people (the map's `profile`, dressed as they are), and joins
//             the street life (agents.mjs `join`): they run for the pavement and are soon another passer-by.
//   pull      driving.mjs walks her to the driver's door and holds the car there; `pull.out_at` s on the driver comes
//             out past her, thrown (`thrown`) onto their back, and she gets in at `pull.seconds`.
//   ride      the passenger is still in the car, and rides along yelling (`ride.yell`) for `ride.least` s at least; once
//             the car then slows below `ride.speed` they are out of the door and away. When she gets out, so do they.
//   said      `on('said')` hears `{person, line}`: `pulled`, `ridden` or `freed`, lines of speech.mjs.

const number = (v, where, least = 0) => { if (!(Number.isFinite(v) && v >= least)) throw new TypeError(`${where} is a number of ${least} or more`); };
const pair = (v, where) => { if (!(Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && n >= 0) && v[0] <= v[1])) throw new TypeError(`${where} is [least, most]`); };

/** Checks an `occupants` record and returns it. */
export function readOccupants(record, where = 'occupants') {
    if (!record || record.kind !== 'occupants') throw new TypeError(`${where} is not an occupants record`);
    if (typeof record.profile !== 'string' || !record.profile) throw new TypeError(`${where}.profile names a street profile`);
    number(record.passenger, `${where}.passenger`); if (record.passenger > 1) throw new TypeError(`${where}.passenger is a share`);
    for (const [group, names] of Object.entries({ pull: ['seconds', 'out_at'], thrown: ['speed', 'down', 'fade', 'rise'], jump: ['speed', 'down'], run: ['speed', 'seconds'], ride: ['speed'] })) for (const name of names) number(record[group]?.[name], `${where}.${group}.${name}`);
    if (record.pull.out_at > record.pull.seconds) throw new TypeError(`${where}.pull.out_at comes before pull.seconds`);
    pair(record.ride.least, `${where}.ride.least`); pair(record.ride.yell, `${where}.ride.yell`);
    if (record.thrown.clip !== undefined && (typeof record.thrown.clip !== 'string' || typeof record.thrown.clips !== 'string')) throw new TypeError(`${where}.thrown.clip names a clip of the clip set thrown.clips`);
    return record;
}

/**
 * The people in the street's cars on `engine`. `agents()` is the street life of the map she is on, or null; `her()` her
 * entity. Hand it to `driving` as `aboard`: it asks `has(car)`, `hold(car)`, `pull(car, door)`, `guest(car)` and
 * `abandon(car, seat)`. Registers the system `occupants`; `on` hears `said` (`{person, line}`).
 */
export function occupants({ engine, agents = () => null, her = () => null, record = 'driving:occupants', random = Math.random }) {
    const O = readOccupants(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const guests = new WeakMap();   // car → whether someone sits beside its driver, settled the first time it is asked
    const down = [], leaving = [], riding = new Map();   // those lying where they were thrown; the passengers riding along: entity → {handle, car, t, least, yell}
    let drive = null;
    const between = ([low, high]) => low + random() * (high - low);
    const entityOf = handle => handle.entity ?? handle;
    const removeOf = handle => { if (handle.remove) handle.remove(); else entityOf(handle).destroy?.(); };

    /** The fall, taught to a street body the first time (the street's own clips lack it). */
    const teach = (body, set, clip) => { if (!body.rig.getSnapshot().clips.some(c => c.clip_id === clip)) body.rig.addClip(engine.directory.assets.getResource(set).clips.find(c => c.clip_id === clip)); };
    /** Someone comes out at the first of `places` with room (points in the car's frame), thrown the way `[x, y]` (its frame too), and joins the street. */
    function out(car, handle, places, way, { speed, down: seconds, clip = null, clips = null, fade = 0, rise = 0 }) {
        const street = agents(), person = entityOf(handle), n = Math.hypot(...way) || 1, c = Math.cos(car.rotation), s = Math.sin(car.rotation);
        const [x, y] = [way[0] / n, way[1] / n], to = [x * c - y * s, x * s + y * c];
        const spot = places.map(p => car.toWorld(p)).find(p => physics.isPlacementClear(person.body, p, { include_ghosts: false })) ?? car.toWorld(places[0]);
        // (facing what threw them, so a fall is onto their back)
        physics.updateBody(person, { position: spot, rotation: Math.atan2(-to[1], -to[0]), linear_velocity: [0, 0] });
        const joined = street?.join(O.profile, handle, { wait: seconds, speed: O.run.speed, seconds: O.run.seconds, from: her()?.position ?? car.position });
        if (!joined) { removeOf(handle); return null; }   // (no pavement leads anywhere from here)
        person.motor?.knock?.([to[0] * speed, to[1] * speed]);
        if (clip && handle.body?.perform) { teach(handle.body, clips, clip); handle.body.perform(clip, { fade }); down.push({ body: handle.body, person, left: Math.max(0, seconds - rise), rise }); }
        return person;
    }
    /** Those just out of their seat, off as soon as the engine has let them down (a seat is left between two steps). */
    function step() {
        for (let i = leaving.length - 1; i >= 0; i--) {
            const { car, person, handle } = leaving[i];
            if (!person.destroyed && (person.parent || physics.getAttachmentState(person))) continue;
            leaving.splice(i, 1); if (person.destroyed) continue;
            if (car.destroyed) { removeOf(handle); continue; }
            const local = car.toLocal(person.position);
            if (out(car, handle, [local], [-.4, Math.sign(local[1]) || 1], O.jump)) emit('said', { person, line: 'freed' });
        }
    }
    const make = car => agents()?.create(O.profile, { position: [...car.position], rotation: car.rotation }) ?? null;

    const api = {
        settings: O,
        /** driving.mjs hands itself over: its seats are what a passenger rides in. */
        attach(driving) {
            drive = driving;
            drive.on('alighted', ({ car, person }) => {
                const r = riding.get(person); if (!r) return;
                riding.delete(person); leaving.push({ car, person, handle: r.handle }); step();
            });
        },
        /** Whether someone is at the wheel of `car`: the street life drives it. */
        has: car => !!agents()?.has?.(car),
        /** Whether the driver of `car` has someone beside them. */
        beside(car) { if (!guests.has(car)) guests.set(car, random() < O.passenger); return guests.get(car); },
        /** Keeps the car where it is a moment longer: she is at its door. */
        hold: car => !!agents()?.hold?.(car, .25),
        /** The driver out of the door at `door` (the car's frame) on `side`: the car leaves the traffic, nobody at its wheel. */
        pull(car, door, side) {
            api.beside(car);
            const handle = make(car); agents()?.release(car);
            const [x, y] = door, inside = y - side * 6;
            const person = handle && out(car, handle, [[x - 36, inside], [x + 36, inside], [x - 70, y + side * 10], [x + 70, y + side * 10], [x, -y], [x - 36, -y]], [-1, side * .7], O.thrown);
            if (person) emit('said', { person, line: 'pulled' });
            return person;
        },
        /** Whoever still sits beside the empty wheel, to ride along: their entity, once, or null. */
        guest(car) {
            if (!guests.get(car)) return null;
            guests.set(car, false);
            const handle = make(car); if (!handle) return null;
            const person = entityOf(handle);
            riding.set(person, { handle, car, t: 0, least: between(O.ride.least), yell: .5 });
            return person;
        },
        /** She thought better of it with the driver out already: whoever sat beside them gets out too, at `door` on `side`. */
        abandon(car, door, side) {
            if (!guests.get(car)) return null;
            guests.set(car, false);
            const handle = make(car); return handle && out(car, handle, [door, [door[0] - 40, door[1]], [door[0], -door[1]]], [-.4, side], O.jump);
        },
        /** The passengers riding along with her now. */
        get riding() { return [...riding.keys()]; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };

    engine.registerSystem('occupants', {
        afterPhysics(context, seconds) {
            step();
            for (let i = down.length - 1; i >= 0; i--) { const d = down[i]; if ((d.left -= seconds) > 0 && !d.person.destroyed) continue; down.splice(i, 1); if (!d.person.destroyed) d.body.stopPerforming({ fade: d.rise }); }
            for (const [person, r] of riding) {
                if (person.destroyed || r.car.destroyed) { riding.delete(person); if (!person.destroyed) removeOf(r.handle); continue; }
                r.t += seconds;
                if ((r.yell -= seconds) <= 0) { r.yell = between(O.ride.yell); emit('said', { person, line: 'ridden' }); }
                if (r.t >= r.least && Math.abs(r.car.motor?.getSpeed() ?? 0) < O.ride.speed) drive?.alight(person);
            }
        },
        levelLeaving() { for (const [person, r] of riding) if (!person.destroyed) removeOf(r.handle); for (const l of leaving) if (!l.person.destroyed) removeOf(l.handle); riding.clear(); leaving.length = down.length = 0; }
    });
    return api;
}
