// ARRIVALS: who steps out of a car that calls in at a lot (a driveway's `through`), and who welcomes them. A map's
// `<map>:arrivals` record says it:
//
//   party     how many step out: [least, most]. The car a visitor comes in always has somebody beside its driver.
//   out       seconds after it stops that the first is out (`first`), the next one behind (`next`), and the car waits on (`after`).
//   wardrobe  what they wear: a street wardrobe (street-wear.mjs), as a crowd's guests.
//   lots      `[{visit, doors: [{at, by, reach}]}]`: at the lot whose way through is `visit` (`drive<i>`, the i-th driveway), they go
//             in at one of `doors`: to `at`, welcomed by the cast member `by` once they are within `reach` of them, who turns to
//             them with one of `signs` (emotes) and a `greet` line of their own voice (speech.mjs), and then back to their post.
//
// They leave by the car's door on the side of the place they go to, walk round what is in the way and are in; one who
// cannot get there (`tries` goes) is gone once out of sight. Taken off its driver before they are out, the car still has one aboard.

import { readStreetWardrobe, streetLook, dressPerson } from './street-wear.mjs';
import { whole } from './fading.mjs';

const point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const AGAIN = 1.5;   // seconds before one who was stopped sets off again

/** Checks an `arrivals` record and returns it. */
export function readArrivals(record, where = 'arrivals') {
    if (!record || record.kind !== 'arrivals') throw new TypeError(`${where} is not an arrivals record`);
    if (!Array.isArray(record.party) || record.party.length !== 2 || !record.party.every(n => Number.isInteger(n) && n >= 1) || record.party[0] > record.party[1]) throw new TypeError(`${where}.party is [least, most], 1 or more`);
    for (const key of ['first', 'next', 'after']) if (!(Number.isFinite(record.out?.[key]) && record.out[key] >= 0)) throw new TypeError(`${where}.out.${key} is seconds, 0 or more`);
    if (!(Number.isInteger(record.tries) && record.tries >= 1)) throw new TypeError(`${where}.tries is a whole number, 1 or more`);
    if (!Array.isArray(record.signs) || !record.signs.length) throw new TypeError(`${where}.signs lists emotes`);
    const seen = new Set();
    const lots = (record.lots ?? []).map((lot, i) => {
        if (typeof lot.visit !== 'string' || seen.has(lot.visit)) throw new TypeError(`${where}.lots[${i}].visit names a way through, once`); seen.add(lot.visit);
        if (!Array.isArray(lot.doors) || !lot.doors.length) throw new TypeError(`${where}.lots[${i}].doors lists doors`);
        for (const [k, door] of lot.doors.entries()) if (!point(door.at) || typeof door.by !== 'string' || !(door.reach > 0)) throw new TypeError(`${where}.lots[${i}].doors[${k}] is {at, by, reach}`);
        return lot;
    });
    return { ...record, wardrobe: readStreetWardrobe(record.wardrobe, `${where}.wardrobe`), lots };
}

/**
 * Arrivals on `engine`. `folk` is its people (people.mjs), `aboard` its occupants (occupants.mjs), `agents()` the street life
 * of the map she is on; `greet(entity)` has someone say their welcome. Registers the system `arrivals`; the returned
 * `guests` are those on their way in.
 */
export function arrivals({ engine, folk, aboard, agents = () => null, greet = () => {}, random = Math.random }) {
    const assets = engine.directory.assets, listeners = new Set();
    let R = null, cars = new Map(), guests = [], hosts = new Map(), clock = 0;
    const items = () => { try { return assets.getResource('cosmetics:catalog').items ?? {}; } catch { return {}; } };
    const lookOf = () => body => dressPerson(body, streetLook(R.wardrobe, random), items());
    const clear = () => { R = null; cars = new Map(); guests = []; hosts = new Map(); };

    /** One of them out of `car` at the `k`-th door on the side of `door`, and on their way to it. */
    function stepOut(car, door, k) {
        const side = Math.sign(car.toLocal(door.at)[1]) || 1;
        const at = car.toWorld(aboard.doorOf(car, k, side));
        const actor = folk.extra(at, { face: Math.atan2(door.at[1] - at[1], door.at[0] - at[0]), name: 'Guest', dress: lookOf() });
        whole(engine, actor.entity);   // (they were in the car all along: no fading in)
        actor.entity.set('live_emission', true);   // (a glowing dress is a light of its own out here, as a crowd's)
        const guest = { actor, door, tries: 0, task: null, again: 0, met: false };
        guest.task = actor.goTo(door.at); guests.push(guest);
        for (const fn of listeners) fn({ car, person: actor.entity });
        return guest;
    }
    /** The one who minds a door turns to a guest, with a sign and a word. */
    function welcome(guest) {
        guest.met = true;
        const host = folk.find(guest.door.by); if (!host || host.owner || host.entity.destroyed) return;
        const now = hosts.get(host);
        hosts.set(host, { guest, face: now?.face ?? host.post.face });
        if (now) return;   // (already with their party)
        host.face(guest.actor.position); host.emote(R.signs[Math.floor(random() * R.signs.length)]); greet(host.entity);
    }

    engine.registerSystem('arrivals', {
        levelEntered(_context, level) {
            clear(); const id = `${level?.level_id}:arrivals`;
            if (level?.level_id && assets.listResources({ kind: 'arrivals' }).includes(id)) R = readArrivals(assets.getResource(id), id);
        },
        beforePhysics(_context, seconds) {
            if (!R) return;
            clock += seconds;
            const street = agents();
            for (const { visit_id, entity } of street?.visiting ?? []) {
                const lot = R.lots.find(l => l.visit === visit_id); if (!lot || cars.has(entity)) continue;
                const [least, most] = R.party;
                cars.set(entity, { door: lot.doors[Math.floor(random() * lot.doors.length)], left: least + Math.floor(random() * (most - least + 1)), out: 0, at: clock + R.out.first });
                aboard.seat(entity, true);
            }
            for (const [car, c] of cars) {
                if (car.destroyed || !street?.has(car)) { cars.delete(car); continue; }   // (gone, or she has it: whoever is still in it is hers to deal with)
                if (c.left <= 0) { if (!street.visiting.some(v => v.entity === car)) cars.delete(car); continue; }
                street.hold(car, R.out.after);
                if (clock < c.at) continue;
                if (c.left === 1) aboard.seat(car, false);
                stepOut(car, c.door, c.out++); c.left--; c.at = clock + R.out.next;
            }
            for (let i = guests.length - 1; i >= 0; i--) {
                const g = guests[i], { entity } = g.actor;
                if (entity.destroyed) { guests.splice(i, 1); continue; }
                const host = !g.met && folk.find(g.door.by);
                if (host && Math.hypot(host.position[0] - entity.position[0], host.position[1] - entity.position[1]) <= g.door.reach) welcome(g);
                if (g.task.state === 'arrived') { guests.splice(i, 1); folk.dismiss(g.actor); continue; }
                if (g.task.state !== 'blocked') { g.again = clock + AGAIN; continue; }
                if (g.tries < R.tries) { if (clock >= g.again) { g.tries++; g.task = g.actor.goTo(g.door.at); g.again = clock + AGAIN; } continue; }
                const v = engine.basement.camera.getVisibleBounds(), [x, y] = entity.position;
                if (x < v.left || x > v.right || y < v.top || y > v.bottom) { guests.splice(i, 1); folk.dismiss(g.actor); }
            }
            for (const [host, h] of hosts) {
                if (host.entity.destroyed) { hosts.delete(host); continue; }
                if (guests.includes(h.guest) && Math.hypot(host.position[0] - h.guest.actor.position[0], host.position[1] - h.guest.actor.position[1]) <= h.guest.door.reach * 1.3) host.face(h.guest.actor.position);
                else { hosts.delete(host); if (Number.isFinite(h.face)) host.face(h.face); }
            }
        },
        levelLeaving: clear
    });
    return {
        /** Those out of their car and on their way in. */
        get guests() { return guests.map(g => g.actor.entity); },
        /** Hears `{car, person}` as each steps out; returns its undo. */
        onOut(fn) { listeners.add(fn); return () => listeners.delete(fn); }
    };
}
