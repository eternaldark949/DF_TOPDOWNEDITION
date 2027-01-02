// CROWDS: a venue's crowd, classic's venue-crowd.js and the three venues on it (club-life.js, cafe-life.js, lobby-life.js)
// as one mechanic and data. A map's `<map>:crowd` resource (kind `crowd`) says who comes, when, and what they do there:
//
//   size      guests at the busiest hour, by the Crowds setting: `{low, medium, high}`.
//   hours     `[{from, to, share}]` ("HH:MM", round midnight when `to` is earlier): the share of `size` wanted then (the first
//             span the clock is in; `quiet`, default 0, outside them all). `least` guests are always wanted.
//   prefill   the share of that already inside when the map is entered, each somewhere in a visit (seated, dancing).
//   pace      seconds between arrivals: `gap` [min, max], or `thin_gap` while fewer than `thin` of the wanted are in.
//   gates     the spots (or points) guests come in at and leave by.
//   wardrobe  what guests wear: a street wardrobe (`{wardrobe, extras}` of cosmetics catalog ids, street-wear.mjs).
//   pools     claimable places, one guest each: `{name: [{at, face, sit}]}` (`face` an angle or a point to face; `sit`
//             sits there), or `{grid: {x, y, w, h, step}, avoid: [points], clear}` (cells of an area, a dance floor, kept
//             `clear` of the points it avoids), or a line: `{line: [places], call: [min, max], by, sign}`, its front first.
//             Guests join at its tail, move up as it moves, and wait to be called: the front one every `call` seconds,
//             waved on by the staff member named `by` with the emote `sign`.
//   around    `{at, near, gone}`: a crowd out in a big map, there only while the view's middle is within `near` of `at`,
//             gone past `gone`. Without it the crowd is there as long as the map is.
//   acts      what a guest can do: `{pool | at, face, wait: [min, max] seconds, emote, sit, inside, else}`. `pool` claims a
//             place of a pool (full: the act named by `else`, or none); `at` is a spot, a point, or a list to pick from.
//             `emote` (an emote or dance id, or a list to pick from) plays there; `sit` sits. `inside: false` marks
//             something done on the way in (a queue at the counter, the coat check), which someone already inside has done.
//   visits    `[{share, steps}]`: a guest's evening, picked by share. A step is an act's name, `{pick, count: [min, max]}`
//             (that many of `pick`'s steps, a list or `{name: weight}`, each picked anew) or `{chance, step}`. After its steps a guest leaves by a gate.
//             A visit's own `from` and `to` (spots or points) are where its guests come in and leave, in place of the gates.
//             `party: [min, max]` is how many come together: they share each stop, standing round it facing each other, and
//             leave together; seats and lines each takes a place of their own.
//   staff     `[{name, at, face, wardrobe | cast, voice, watches, rounds}]`: people who work there all the time, going round `rounds` (steps),
//             dressed from a `wardrobe` or as a `cast` record (people.mjs) says, body and all (a hotel's robots).
//             `voice` names whose lines they speak in (speech.mjs `voices`), a bouncer's; else the cast record's, else the street's.
//             `watches` (`{at, reach}`) is a place they mind while standing at a stop: they turn to whoever came there last,
//             her too, until that one is gone, then to whoever is still there, then back the way they stood.
//
// Guests are the people mechanic's extras (people.mjs `extra`): real humanoids walking the map's routes round its furniture,
// shoved like anyone and walking back. A guest whose walk is blocked gives that stop up. Classic's glide onto seats, cups in
// hand, the restroom stalls, portal blooms and luggage are not here (see the README).

import { readTimeOfDay } from '../../engine/basement/timers/index.mjs';
import { readStreetWardrobe, streetLook, dressPerson } from './street-wear.mjs';

const isPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const SIZES = ['low', 'medium', 'high'];
const range = (v, where) => { if (!Array.isArray(v) || v.length !== 2 || !v.every(n => Number.isFinite(n) && n >= 0) || v[0] > v[1]) throw new TypeError(`${where} is [min, max], 0 or more`); return v; };
const only = (o, keys, where) => { if (!o || typeof o !== 'object' || Array.isArray(o)) throw new TypeError(`${where} is a record`); for (const k of Object.keys(o)) if (!keys.includes(k)) throw new TypeError(`Unknown ${where} field: ${k}`); return o; };

/** A pool's places: a list, or a grid's cells clear of its `avoid` points. */
function readPool(pool, where) {
    if (Array.isArray(pool)) {
        if (!pool.length) throw new TypeError(`${where} lists places`);
        return pool.map((p, i) => { only(p, ['at', 'face', 'sit', 'from'], `${where}[${i}]`); if (!isPoint(p.at)) throw new TypeError(`${where}[${i}].at is a point`);
            if (p.from !== undefined && !isPoint(p.from)) throw new TypeError(`${where}[${i}].from is a point`);
            if (p.face !== undefined && !Number.isFinite(p.face) && !isPoint(p.face)) throw new TypeError(`${where}[${i}].face is an angle or a point`);
            return { at: p.at, face: p.face ?? null, sit: !!p.sit, from: p.from ?? null }; });
    }
    if (pool?.line !== undefined) {
        only(pool, ['line', 'call', 'by', 'sign'], where);
        if (!Array.isArray(pool.line)) throw new TypeError(`${where}.line lists places`);
        for (const key of ['by', 'sign']) if (pool[key] !== undefined && (typeof pool[key] !== 'string' || !pool[key])) throw new TypeError(`${where}.${key} is a name`);
        if ((pool.by === undefined) !== (pool.sign === undefined)) throw new TypeError(`${where} names by and sign together`);
        return Object.assign(readPool(pool.line, `${where}.line`), { line: { call: range(pool.call, `${where}.call`), by: pool.by ?? null, sign: pool.sign ?? null } });
    }
    only(pool, ['grid', 'avoid', 'clear', 'face'], where);
    const g = only(pool.grid, ['x', 'y', 'w', 'h', 'step'], `${where}.grid`);
    if (!['x', 'y', 'w', 'h', 'step'].every(k => Number.isFinite(g[k])) || g.step <= 0) throw new TypeError(`${where}.grid is {x, y, w, h, step}`);
    const avoid = pool.avoid ?? [], clear = pool.clear ?? 0;
    if (!Array.isArray(avoid) || !avoid.every(isPoint)) throw new TypeError(`${where}.avoid lists points`);
    const cells = [];
    for (let x = g.x; x <= g.x + g.w; x += g.step) for (let y = g.y; y <= g.y + g.h; y += g.step)
        if (avoid.every(([ax, ay]) => Math.hypot(ax - x, ay - y) > clear)) cells.push({ at: [x, y], face: pool.face ?? null, sit: false, from: null });
    if (!cells.length) throw new TypeError(`${where} has no cell clear of what it avoids`);
    return cells;
}

/** Checks a `crowd` record and returns it, its pools laid out. */
export function readCrowd(record, where = 'crowd') {
    only(record, ['kind', 'size', 'hours', 'quiet', 'least', 'prefill', 'pace', 'around', 'gates', 'wardrobe', 'pools', 'acts', 'visits', 'staff'], where);
    const size = only(record.size, SIZES, `${where}.size`);
    for (const k of SIZES) if (!Number.isInteger(size[k]) || size[k] < 0) throw new TypeError(`${where}.size.${k} is a count`);
    const hours = (record.hours ?? []).map((h, i) => { only(h, ['from', 'to', 'share'], `${where}.hours[${i}]`); readTimeOfDay(h.from); readTimeOfDay(h.to);
        if (!(h.share >= 0 && h.share <= 1)) throw new TypeError(`${where}.hours[${i}].share is 0 to 1`); return h; });
    const share = (v, name, fallback) => { const x = v ?? fallback; if (!(x >= 0 && x <= 1)) throw new TypeError(`${where}.${name} is 0 to 1`); return x; };
    const pace = only(record.pace ?? {}, ['gap', 'thin_gap', 'thin'], `${where}.pace`);
    if (!Array.isArray(record.gates) || !record.gates.length || !record.gates.every(g => isPoint(g) || (typeof g === 'string' && g))) throw new TypeError(`${where}.gates lists spots or points`);
    const around = record.around === undefined ? null : only(record.around, ['at', 'near', 'gone'], `${where}.around`);
    if (around && !(isPoint(around.at) && around.near > 0 && around.gone >= around.near)) throw new TypeError(`${where}.around is {at, near, gone}, gone no nearer than near`);
    const pools = {};
    for (const [name, pool] of Object.entries(record.pools ?? {})) pools[name] = readPool(pool, `${where}.pools.${name}`);
    const acts = {};
    for (const [name, a] of Object.entries(record.acts ?? {})) {
        const at = `${where}.acts.${name}`;
        only(a, ['pool', 'at', 'face', 'wait', 'emote', 'sit', 'inside', 'else'], at);
        if ((a.pool === undefined) === (a.at === undefined)) throw new TypeError(`${at} names a pool or an at`);
        if (a.pool !== undefined && !pools[a.pool]) throw new TypeError(`${at}.pool names no pool of ${where}`);
        const places = a.at === undefined ? null : (isPoint(a.at) || typeof a.at === 'string' ? [a.at] : a.at);
        if (places && (!Array.isArray(places) || !places.length || !places.every(p => isPoint(p) || (typeof p === 'string' && p)))) throw new TypeError(`${at}.at is a spot, a point or a list of them`);
        if (a.face !== undefined && !Number.isFinite(a.face) && !isPoint(a.face)) throw new TypeError(`${at}.face is an angle or a point`);
        const emote = a.emote === undefined ? [] : Array.isArray(a.emote) ? a.emote : [a.emote];
        if (!emote.every(e => typeof e === 'string' && e)) throw new TypeError(`${at}.emote names emotes`);
        acts[name] = { pool: a.pool ?? null, at: places, face: a.face ?? null, wait: range(a.wait ?? [0, 0], `${at}.wait`), emote, sit: !!a.sit, inside: a.inside ?? true, else: a.else ?? null };
    }
    for (const [name, a] of Object.entries(acts)) if (a.else !== null && !acts[a.else]) throw new TypeError(`${where}.acts.${name}.else names no act`);
    const step = (s, at) => {
        if (typeof s === 'string') { if (!acts[s]) throw new TypeError(`${at} names no act of ${where}`); return s; }
        if (s && s.pick !== undefined) {
            only(s, ['pick', 'count'], at);
            // a list (each as likely) or {name: weight}
            const weights = Array.isArray(s.pick) ? s.pick.map(n => [n, 1]) : Object.entries(only(s.pick, Object.keys(s.pick), `${at}.pick`));
            if (!weights.length || weights.some(([, w]) => !(w > 0))) throw new TypeError(`${at}.pick lists steps, or weighs them above 0`);
            return { pick: weights.map(([n, w], i) => [step(n, `${at}.pick[${i}]`), w]), count: range(s.count ?? [1, 1], `${at}.count`) };
        }
        only(s, ['chance', 'step'], at); if (!(s.chance >= 0 && s.chance <= 1)) throw new TypeError(`${at}.chance is 0 to 1`);
        return { chance: s.chance, step: step(s.step, `${at}.step`) };
    };
    const visits = (record.visits ?? []).map((v, i) => { only(v, ['share', 'steps', 'from', 'to', 'party'], `${where}.visits[${i}]`);
        for (const key of ['from', 'to']) if (v[key] !== undefined && !isPoint(v[key]) && (typeof v[key] !== 'string' || !v[key])) throw new TypeError(`${where}.visits[${i}].${key} is a spot or a point`);
        if (!(v.share > 0)) throw new TypeError(`${where}.visits[${i}].share is more than 0`);
        const party = range(v.party ?? [1, 1], `${where}.visits[${i}].party`); if (!party.every(n => Number.isInteger(n) && n >= 1)) throw new TypeError(`${where}.visits[${i}].party counts people, 1 or more`);
        if (!Array.isArray(v.steps)) throw new TypeError(`${where}.visits[${i}].steps is a list`);
        return { share: v.share, from: v.from ?? null, to: v.to ?? null, party, steps: v.steps.map((s, k) => step(s, `${where}.visits[${i}].steps[${k}]`)) }; });
    if (!visits.length) throw new TypeError(`${where}.visits lists at least one visit`);
    const staff = (record.staff ?? []).map((m, i) => { only(m, ['name', 'at', 'face', 'wardrobe', 'cast', 'voice', 'watches', 'rounds'], `${where}.staff[${i}]`);
        if (m.watches !== undefined && !(isPoint(only(m.watches, ['at', 'reach'], `${where}.staff[${i}].watches`).at) && m.watches.reach > 0)) throw new TypeError(`${where}.staff[${i}].watches is {at, reach}`);
        if (m.cast !== undefined && (typeof m.cast !== 'string' || !m.cast || m.wardrobe !== undefined)) throw new TypeError(`${where}.staff[${i}].cast names a cast record, in place of a wardrobe`);
        if (m.voice !== undefined && (typeof m.voice !== 'string' || !m.voice)) throw new TypeError(`${where}.staff[${i}].voice names a voice`);
        if (!isPoint(m.at) && typeof m.at !== 'string') throw new TypeError(`${where}.staff[${i}].at is a spot or a point`);
        if (!Array.isArray(m.rounds) || !m.rounds.length) throw new TypeError(`${where}.staff[${i}].rounds lists steps`);
        return { name: m.name ?? 'Staff', at: m.at, face: m.face ?? null, cast: m.cast ?? null, voice: m.voice ?? null, watches: m.watches ?? null, wardrobe: m.wardrobe ? readStreetWardrobe(m.wardrobe, `${where}.staff[${i}].wardrobe`) : null,
            rounds: m.rounds.map((s, k) => step(s, `${where}.staff[${i}].rounds[${k}]`)) }; });
    for (const [name, p] of Object.entries(pools)) if (p.line?.by && !staff.some(m => m.name === p.line.by)) throw new TypeError(`${where}.pools.${name}.by names none of its staff`);
    return { size, hours, around, quiet: share(record.quiet, 'quiet', 0), least: record.least ?? 0, prefill: share(record.prefill, 'prefill', 0.75),
        pace: { gap: range(pace.gap ?? [1.5, 2.8], `${where}.pace.gap`), thin_gap: range(pace.thin_gap ?? [0.7, 2], `${where}.pace.thin_gap`), thin: share(pace.thin, 'pace.thin', 0.7) },
        gates: record.gates, wardrobe: readStreetWardrobe(record.wardrobe, `${where}.wardrobe`), pools, acts, visits, staff };
}

/** The share of a crowd's size wanted `seconds` into the day. */
export function crowdShare(C, seconds) {
    for (const { from, to, share } of C.hours) {
        const a = readTimeOfDay(from), b = readTimeOfDay(to);
        if (a <= b ? seconds >= a && seconds < b : seconds >= a || seconds < b) return share;
    }
    return C.quiet;
}
/** How many guests a crowd wants: its size at the setting, by the hour, never fewer than `least`. */
export const crowdTarget = (C, setting, seconds) => setting === 'off' ? 0 : Math.max(C.least, Math.round((C.size[setting] ?? C.size.medium) * crowdShare(C, seconds)));

/**
 * The crowds on `engine`, of `folk` (a `people`, people.mjs). `setting()` says the Crowds setting (off, low, medium or high;
 * off: no one, staff included, from the next map entered).
 * Registers the system `crowds`: each map entered with a `<map>:crowd` fills, keeps and empties it. Returns
 * `{guests(), staff(), target(), stats(), line(pool), members()}` for tests and the test page.
 */
export function crowds({ engine, folk, setting = () => 'medium', random = Math.random, catalog = 'cosmetics:catalog' }) {
    const assets = engine.directory.assets;
    const items = () => { try { return assets.getResource(catalog).items ?? {}; } catch { return {}; } };
    let C = null, pending = null, members = [], clock = 0, next_arrival = 0;
    let here = false, to_fill = 0, fill_at = 0, entered = 0, look_at = 0;   // (a crowd `around` a place: there now, how many still to put in, when the map was entered, when the next goes in, when it looks again)
    const lines = new Map();   // a line pool's name → {queue: [members], next: when its front is called}
    const TRIES = 2, NEAR = 20, JOIN = 45, LOOK = .25, FILL = .1, ARRIVING = 2, GOING = 24, ROUND = 22, ABREAST = 16, stats = { arrived: 0, gave_up: 0, came: 0, left: 0, called: 0 };
    const pick = list => list[Math.floor(random() * list.length) % list.length];
    const between = ([a, b]) => a + random() * (b - a);
    const weighed = list => { let r = random() * list.reduce((t, [, w]) => t + w, 0); for (const [n, w] of list) if ((r -= w) <= 0) return n; return list.at(-1)[0]; };
    const now = () => engine.time?.state?.().time_of_day ?? 0;
    const pointOf = p => isPoint(p) ? p : folk.spot(p).at;

    /** A free place of `pool` (one no one's stop holds), or -1. */
    function claim(pool) {
        const held = new Set(members.map(m => m.stop?.claim).filter(c => c?.pool === pool).map(c => c.i));
        const free = C.pools[pool].map((_, i) => i).filter(i => !held.has(i));
        return free.length ? pick(free) : -1;
    }
    /** `at`, for one of a party of `n`: their place on a circle of `radius` round it. */
    const round = (at, { i, n }, radius) => n < 2 ? at : [at[0] + Math.cos(i * 2 * Math.PI / n) * radius, at[1] + Math.sin(i * 2 * Math.PI / n) * radius];
    /** A party's stop as `member`'s own: beside the others, facing them where they stay a while. */
    function beside(s, member) {
        const stays = s.wait > 0, at = round(s.at, member, stays ? ROUND : ABREAST), a = C.acts[s.act];
        return { ...s, at, face: stays ? Math.atan2(s.at[1] - at[1], s.at[0] - at[0]) : s.face, emote: a.emote.length ? pick(a.emote) : null };
    }
    const lineOf = pool => { let l = lines.get(pool); if (!l) lines.set(pool, l = { queue: [], next: clock + between(C.pools[pool].line.call) }); return l; };
    /** Puts `member`'s stop at place `i` of its line. */
    function placeInLine(member, i) { const p = C.pools[member.stop.line][i]; member.stop.at = p.at; member.stop.face = faceAt(p.at, p.face); member.stop.index = i; }
    const faceAt = (at, face) => face === null ? null : isPoint(face) ? Math.atan2(face[1] - at[1], face[0] - at[0]) : face;
    /** Out of the line it stands in; everyone behind moves up. */
    function outOfLine(member) {
        const l = member.stop?.joined && lines.get(member.stop.line), i = l ? l.queue.indexOf(member) : -1;
        if (i < 0) return;
        l.queue.splice(i, 1);
        for (let k = i; k < l.queue.length; k++) { placeInLine(l.queue[k], k); begin(l.queue[k], l.queue[k].stop); }
    }
    /** On the way to a line: to its tail, wherever that is by now, and into it once there; a full one is come back to. */
    function toLine(member) {
        const s = member.stop, l = lineOf(s.line), places = C.pools[s.line], tail = Math.min(l.queue.length, places.length - 1);
        const [x, y] = member.actor.position;
        if (Math.hypot(places[tail].at[0] - x, places[tail].at[1] - y) <= JOIN || member.task.state === 'arrived') {
            if (l.queue.length >= places.length) { member.steps.unshift(s.name); finish(member); return; }
            l.queue.push(member); s.joined = true; placeInLine(member, l.queue.length - 1); begin(member, s);
        } else if (s.index !== tail) { placeInLine(member, tail); begin(member, s); }
        else if (member.task.state === 'blocked' && !blocked(member)) { stats.gave_up++; finish(member); }
    }
    /** Each line's front one is called on in its turn, once standing there, with a sign from whoever minds it. */
    function callLines() {
        for (const [pool, l] of lines) {
            const front = l.queue[0]; if (clock < l.next || front?.phase !== 'waiting') continue;
            const { call, by, sign } = C.pools[pool].line, minder = by && members.find(m => !m.guest && m.name === by);
            if (minder?.phase === 'waiting') { minder.actor.emote(sign); minder.signing = true; }
            stats.called++; finish(front); l.next = clock + between(call);
        }
    }

    /** One of the staff at a stop minds the place they watch: turned to whoever came there last, else as the stop has them. */
    function watch(member) {
        const { at, reach } = member.watches, self = member.actor.entity;
        if (clock >= member.watch_at) {
            member.watch_at = clock + LOOK;
            const physics = engine.basement.physics, found = new Set();
            for (const { entity, body } of physics.peruseNearbyEntities(at, { near_range: reach })) {
                const e = entity ?? physics.elements.getEntityForBody(body);
                if (e && e !== self && !e.destroyed && e.kind === 'character' && e.visible !== false && Math.hypot(e.position[0] - at[0], e.position[1] - at[1]) <= reach && !members.some(m => !m.guest && m.actor.entity === e)) found.add(e);
            }
            member.there = [...member.there.filter(e => found.has(e)), ...[...found].filter(e => !member.there.includes(e))];   // (in the order they came)
        }
        const last = member.there.at(-1);
        if (last && !last.destroyed) { member.actor.face(last.position); member.turned = true; }
        else if (member.turned) { member.turned = false; if (member.stop.face !== null) member.actor.face(member.stop.face); }
    }

    /** A visit's steps as act names: picks made, chances taken. */
    function expand(steps) {
        const out = [];
        for (const s of steps) {
            if (typeof s === 'string') out.push(s);
            else if (s.pick) { const n = Math.round(between(s.count)); for (let k = 0; k < n; k++) out.push(...expand([weighed(s.pick)])); }
            else if (random() < s.chance) out.push(...expand([s.step]));
        }
        return out;
    }
    /** An act made a stop: where, facing what, how long, doing what; claims its pool's place. Null when there is none. */
    function stop(member, name, depth = 0) {
        const a = C.acts[name]; if (!a || depth > 3) return null;
        let at, face = a.face, sit = a.sit, from = null, held = null;
        // (a party's first to get here picks for them all; `steps` left tells one stop of their visit from the next)
        const key = member.party && `${member.steps.length}:${name}`, made = key && member.party.get(key);
        if (made) return beside(made, member);
        if (a.pool && C.pools[a.pool].line) {
            const l = lineOf(a.pool), n = C.pools[a.pool].length;
            if (l.queue.length >= n) { const other = a.else ? stop(member, a.else, depth + 1) : null; if (other) member.steps.unshift(name); return other; }   // (full: something else, then back to it)
            const p = C.pools[a.pool][l.queue.length];
            return { line: a.pool, index: l.queue.length, joined: false, at: p.at, from: null, face: faceAt(p.at, p.face), sit: false, wait: 1e9, emote: a.emote.length ? pick(a.emote) : null, name };
        }
        if (a.pool) {
            const i = claim(a.pool);
            if (i < 0) return a.else ? stop(member, a.else, depth + 1) : null;
            const place = C.pools[a.pool][i]; at = place.at; face = place.face ?? face; sit = sit || place.sit; from = place.from; held = { pool: a.pool, i };
        } else at = pointOf(pick(a.at));
        const s = { at, from, face: faceAt(at, face), sit, wait: between(a.wait), emote: a.emote.length ? pick(a.emote) : null, name, act: name, claim: held };
        if (!key || sit) return s;
        member.party.set(key, s); return beside(s, member);
    }

    function dress(wardrobe) { return body => dressPerson(body, streetLook(wardrobe, random), items()); }
    /** One visit begun, by as many as come together and there is `room` for; returns how many. */
    function guests({ inside, room }) {
        const visit = (() => { let r = random() * C.visits.reduce((t, v) => t + v.share, 0); for (const v of C.visits) if ((r -= v.share) <= 0) return v; return C.visits.at(-1); })();
        const n = Math.max(1, Math.min(room, Math.round(between(visit.party)))), party = n > 1 ? new Map() : null;
        let steps = expand(visit.steps);
        // somewhere in the evening already: at one of its stops, part way through it
        if (inside) { steps = steps.filter(s => C.acts[s].inside); steps = steps.slice(Math.floor(random() * steps.length)); }
        const gate = pointOf(visit.from ?? pick(C.gates)), partial = random();
        for (let i = 0; i < n; i++) guest({ inside, steps: [...steps], to: visit.to, gate, partial, party, i, n });
        return n;
    }
    function guest({ inside, steps, to, gate, partial, party, i, n }) {
        if (!inside) stats.came++;
        const member = { guest: true, steps, stop: null, phase: 'next', left: 0, actor: null, to, party, i, n };
        let first = null;
        if (inside) {
            while (member.steps.length && !(first = stop(member, member.steps[0]))) member.steps.shift();
            if (first) member.steps.shift();
        }
        member.actor = folk.extra(first ? first.from ?? first.at : round(gate, member, ABREAST), { face: first?.face ?? 0, name: 'Guest', dress: dress(C.wardrobe) });
        // (out in a big map a glowing dress is a light of its own: baked, each stop and start would bake the street's light again)
        if (C.around) member.actor.entity.set('live_emission', true);
        // (part way through its first stop: it walks the step it stands on, sits if it is a seat, and waits what is left)
        if (first) { member.stop = first; member.partial = first.line ? 1 : partial; if (first.line) { lineOf(first.line).queue.push(member); first.joined = true; } begin(member, first); }
        members.push(member);
        return member;
    }
    function hire(m) {
        const at = pointOf(m.at), face = m.face ?? (typeof m.at === 'string' ? folk.spot(m.at).face ?? 0 : 0);
        const member = { guest: false, name: m.name, watches: m.watches, there: [], turned: false, watch_at: 0, rounds: m.rounds, steps: [], stop: null, phase: 'next', left: 0,
            actor: folk.extra(at, { face, name: m.name, voice: m.voice, ...(m.cast ? { cast: m.cast } : { dress: dress(m.wardrobe ?? C.wardrobe) }) }) };
        members.push(member);
    }
    /** At a stop: sit or play its emote, for its wait. `there` puts them straight into it (a guest already inside). */
    function begin(member, s, there = false) {
        const actor = member.actor;
        if (!there) { member.task = s.sit ? actor.sit(s.at, { face: s.face, from: s.from }) : actor.goTo(s.at, { face: s.face }); member.phase = 'walking'; return; }
        if (s.face !== null) actor.face(s.face);
        if (s.sit) { if (actor.emoting !== 'sit') actor.emote('sit'); } else if (s.emote) actor.emote(s.emote);
        member.phase = 'waiting'; member.left = s.wait * (member.partial ?? 1); member.partial = null;
    }
    function finish(member) {
        const actor = member.actor;
        if (actor.emoting === 'sit') actor.stand(); else if (actor.emoting) actor.stopEmote();
        outOfLine(member); member.stop = null; member.phase = 'next';
    }
    function leave(member) {
        member.phase = 'leaving';
        member.gate = pointOf(member.to ?? pick(C.gates)); member.task = member.actor.goTo(member.gate);
    }
    /** A walk that is blocked (someone in the way, no way round just now) is tried again a second later, twice; then given up. */
    function blocked(member) {
        if ((member.tries = (member.tries ?? 0) + 1) > TRIES) { member.tries = 0; return false; }
        member.again = member.phase; member.phase = 'retry'; member.retry_at = clock + 1;
        return true;
    }
    function think(member, seconds) {
        if (member.phase === 'retry') {
            if (clock < member.retry_at) return;
            if (member.again === 'leaving') leave(member); else begin(member, member.stop);
            return;
        }
        if (member.phase === 'walking' && member.stop.line && !member.stop.joined) { toLine(member); return; }
        if (member.phase === 'walking') {
            const state = member.task.state;
            // blocked within a step or two of it (someone stands on it, its chair's edge) is there
            const near = state === 'blocked' && Math.hypot(member.actor.position[0] - (member.stop.from ?? member.stop.at)[0], member.actor.position[1] - (member.stop.from ?? member.stop.at)[1]) <= NEAR;
            if (state === 'arrived' || near) { member.tries = 0; stats.arrived++; if (near && member.stop.sit) member.actor.sit(member.stop.at, { face: member.stop.face, from: member.actor.position }); if (member.stop.sit && member.actor.emoting !== 'sit') finish(member); /* (someone has their seat: on to the next) */ else begin(member, member.stop, true); }
            else if (state === 'blocked' && !blocked(member)) { stats.gave_up++; finish(member); }   // given up: on to the next
            return;
        }
        if (member.phase === 'waiting' && member.signing && !member.actor.busy) { member.signing = false; if (member.stop.emote) member.actor.emote(member.stop.emote); }   // (back to how they stood)
        if (member.phase === 'waiting' && member.watches) watch(member);
        if (member.phase === 'waiting') { if ((member.left -= seconds) <= 0) finish(member); return; }
        if (member.phase === 'leaving') {
            const state = member.task.state, [gx, gy] = member.gate, [x, y] = member.actor.position;
            // out by the gate, going from the last step before it so they fade as they walk through (or, after the tries, wherever they gave up: rare, and better than standing there all night)
            if (state === 'arrived' || Math.hypot(gx - x, gy - y) <= GOING || (state === 'blocked' && !blocked(member))) { stats.left++; folk.dismiss(member.actor); member.gone = true; }
            return;
        }
        // next: the next step, or (staff) another round, or (a guest done) away
        if (!member.steps.length && !member.guest) member.steps = expand(member.rounds);
        while (member.steps.length) {
            const s = stop(member, member.steps.shift());
            if (s) { member.stop = s; begin(member, s); return; }
        }
        if (member.guest) leave(member);
    }

    /** Everyone in: staff, and the share of the wanted that is there already (`at_once`, or one by one). */
    function fill(at_once) {
        here = true; lines.clear();
        if (setting() !== 'off') for (const m of C.staff) hire(m);
        to_fill = Math.round(crowdTarget(C, setting(), now()) * C.prefill);
        if (at_once) while (to_fill > 0) to_fill -= guests({ inside: true, room: to_fill });
        next_arrival = clock + between(C.pace.gap);
    }
    /** Everyone off the map at once (a crowd out of sight). */
    function empty() { here = false; to_fill = 0; for (const m of members) if (!m.actor.entity.destroyed) folk.dismiss(m.actor); members = []; lines.clear(); }
    /** How far the middle of the view is from what the crowd is `around`. */
    function away() { const v = engine.basement.camera.getVisibleBounds(); return Math.hypot((v.left + v.right) / 2 - C.around.at[0], (v.top + v.bottom) / 2 - C.around.at[1]); }

    function clear() { members = []; lines.clear(); C = null; here = false; to_fill = 0; Object.assign(stats, { arrived: 0, gave_up: 0, came: 0, left: 0, called: 0 }); }
    engine.registerSystem('crowds', {
        levelEntered(_context, level) {
            clear();
            const id = `${level?.level_id}:crowd`;
            if (level?.level_id && assets.listResources({ kind: 'crowd' }).includes(id)) pending = readCrowd(assets.getResource(id), id);
        },
        beforePhysics(_context, seconds) {
            clock += seconds;
            if (pending) {
                C = pending; pending = null; entered = clock; look_at = 0;
                if (!C.around) fill(true);
            }
            if (!C) return;
            if (C.around && clock >= look_at) {
                look_at = clock + LOOK; const d = away();
                // (out of sight they are put in one by one, so no step makes them all; just come onto the map there, all at once)
                if (!here && d <= C.around.near) fill(clock - entered < ARRIVING); else if (here && d > C.around.gone) empty();
            }
            if (!here) return;
            if (to_fill > 0 && clock >= fill_at) { fill_at = clock + FILL; to_fill -= guests({ inside: true, room: to_fill }); }
            for (const member of members) if (!member.actor.entity.destroyed) think(member, seconds); else member.gone = true;
            if (members.some(m => m.gone)) { for (const m of members) if (m.gone) outOfLine(m); members = members.filter(m => !m.gone); }
            callLines();
            const target = crowdTarget(C, setting(), now()), in_now = members.filter(m => m.guest && m.phase !== 'leaving').length;
            if (clock >= next_arrival && to_fill === 0 && in_now < target) {
                guests({ inside: false, room: target - in_now });
                next_arrival = clock + between(in_now < target * C.pace.thin ? C.pace.thin_gap : C.pace.gap);
            }
            // too many for the hour (or the setting turned down): the longest here start home first
            if (in_now > target) { const m = members.find(x => x.guest && x.phase !== 'leaving'); if (m) { finish(m); leave(m); } }
        },
        levelLeaving() { clear(); pending = null; }
    });
    return {
        guests: () => members.filter(m => m.guest).map(m => m.actor),
        staff: () => members.filter(m => !m.guest).map(m => m.actor),
        target: () => C ? crowdTarget(C, setting(), now()) : 0,
        /** Since the map was entered: stops reached, stops given up (blocked), guests come in, gone out, and called from a line. */
        /** A line's guests, its front first. */
        line: pool => (lines.get(pool)?.queue ?? []).map(m => m.actor),
        stats: () => ({ ...stats }),
        members: () => members.map(m => ({ actor: m.actor, guest: m.guest, phase: m.phase, act: m.stop?.name ?? null, steps: [...m.steps] }))
    };
}
