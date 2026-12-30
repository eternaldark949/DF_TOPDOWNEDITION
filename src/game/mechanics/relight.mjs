// RELIGHT: enemies who mind the lights. When she puts one out (light-switches.mjs), those whose record has a `relight`
// notice it: whoever stands in the room gone dark, whoever is within `range` of a lamp snuffed in its room, and from any
// other room whoever faces the switch or lamp within `range` with nothing between. One that notices grows suspicious, and
// the nearest free one goes to the switch and turns it back on, then looks round. That is an errand of its brain (gunner.mjs): the moment it sees, hears or is hurt by her it is dropped, and taken up again `retry` s later.
//
//   relight   `{range, notice, work, retry}`: how far off it notices, the seconds the dark must last for it to notice,
//             the seconds it takes at the switch, and the seconds before anyone tries again after a dropped errand.
//   minds     only what went off while she was here, and only while the map's night is on: a lamp left off at home, or
//             by day, is nothing to them. One at a time goes to a light. Night eyes (the hunters) have no `relight`.
//
// Asked every `EVERY` s, not each step: nobody notices a dark room within a hundredth of a second.

const EVERY = .2, STAND = 10;

/** Checks an enemy's `relight` and returns it. */
export function readRelight(record, where = 'relight') {
    if (!record || typeof record !== 'object') throw new TypeError(`${where} is {range, notice, work, retry}`);
    for (const name of ['range', 'notice', 'work', 'retry']) if (!(Number.isFinite(record[name]) && record[name] >= 0)) throw new TypeError(`${where}.${name} is a number >= 0`);
    return record;
}

/**
 * Enemies who turn the lights back on, on `engine`: `forces` (enemies.mjs) and `lamps` (light-switches.mjs). Registers the
 * system `relight`. Returns `{out(), on(event, fn), dispose()}`: `out()` lists what is off and who is seeing to it
 * (`[{group, taker}]`), and `on` hears `noticed` and `relit`, each `{enemy, group}`.
 */
export function relight({ engine, forces, lamps }) {
    const { physics } = engine.basement, dark = new Map(), listeners = new Map();   // (group → {thing, room, seen, told, taker, wait})
    const emit = (event, packet) => { for (const fn of listeners.get(event) ?? []) fn(packet); };
    let since = 0;
    const stop = lamps.on('switched', ({ group, on, by }) => {
        if (on) { dark.delete(group); return; }
        const thing = lamps.works(group); if (!thing || forces.of(by)) return;
        dark.set(group, { thing, room: thing.get('light_switch')?.room ?? null, seen: new Map(), told: new Set(), taker: null, wait: 0 });
    });
    const roomAt = p => engine.active_level?.map?.rooms.roomAt(p)?.id ?? null;
    /** Whether the map is dark without its lamps now. */
    const night = () => { const level = engine.active_level; return !!level?.night && !!level.night_on && (!level.day_night || level.night_amount > .3); };

    /** Where `enemy` would stand to work `thing`: clear of it and of what is by it, on the side nearest to it, in its room. */
    function spotBy(thing, room, enemy) {
        const b = physics.getBodyBounds(thing), gap = enemy.kind.radius + STAND, me = enemy.entity.position, [x, y] = [(b.left + b.right) / 2, (b.top + b.bottom) / 2];
        const w = (b.right - b.left) / 2 + gap, h = (b.bottom - b.top) / 2 + gap, home = room ?? roomAt(thing.position), spots = [];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            const at = [x + dx * w, y + dy * h];
            if (roomAt(at) === home && physics.isPlacementClear(enemy.entity, at)) spots.push(at);
        }
        const far = p => Math.hypot(p[0] - me[0], p[1] - me[1]);
        return spots.sort((p, q) => far(p) - far(q))[0] ?? null;
    }
    function notices(enemy, d) {
        const me = enemy.entity, at = d.thing.position, { range } = enemy.kind.relight, here = roomAt(me.position);
        if (d.room && here === d.room) return true;
        if (Math.hypot(at[0] - me.position[0], at[1] - me.position[1]) > range) return false;
        if (!d.room && here !== null && here === roomAt(at)) return true;   // (the light round him changes, whichever way he looks)
        const seen = physics.observeTarget(me, d.thing, { near_range: range, fov: enemy.kind.vision.fov });
        return seen.in_cone && seen.line_clear;
    }

    engine.registerSystem('relight', {
        beforePhysics(context, seconds) {
            if (!dark.size || (since += seconds) < EVERY) return;
            const passed = since; since = 0; if (!night()) return;
            const minding = forces.list().filter(e => e.kind.relight && e.brain.state !== 'dead' && !e.entity.destroyed);
            for (const [group, d] of dark) {
                if (d.thing.destroyed) { dark.delete(group); continue; }
                if (d.taker && !(minding.includes(d.taker) && d.taker.brain.busy)) { d.wait = d.taker.kind.relight.retry; d.taker = null; }
                d.wait = Math.max(0, d.wait - passed);
                for (const enemy of minding) {
                    if (d.told.has(enemy) || !enemy.brain.free || !notices(enemy, d)) continue;
                    const t = (d.seen.get(enemy) ?? 0) + passed; d.seen.set(enemy, t);
                    if (t < enemy.kind.relight.notice) continue;
                    d.told.add(enemy); enemy.brain.wary(); emit('noticed', { enemy, group });
                }
                if (d.taker || d.wait > 0) continue;
                const [x, y] = d.thing.position, far = e => Math.hypot(e.entity.position[0] - x, e.entity.position[1] - y);
                const next = [...d.told].filter(e => minding.includes(e) && e.brain.free).sort((a, b) => far(a) - far(b))[0], at = next && spotBy(d.thing, d.room, next);
                if (!next) continue;
                if (at && next.brain.errand({ at, face: d.thing.position, seconds: next.kind.relight.work,
                    done() { if (lamps.set(group, true, { by: next.entity, position: [...d.thing.position] })) emit('relit', { enemy: next, group }); } })) d.taker = next;
                else d.wait = next.kind.relight.retry;   // (no room to stand by it: later)
            }
        },
        levelLeaving() { dark.clear(); since = 0; }
    });
    return {
        out: () => [...dark].map(([group, d]) => ({ group, taker: d.taker })),
        on(event, fn) { if (!['noticed', 'relit'].includes(event)) throw new TypeError(`Relight has no ${event} event`); if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); },
        dispose() { stop(); dark.clear(); }
    };
}
