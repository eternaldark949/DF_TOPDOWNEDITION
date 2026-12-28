// PEOPLE: the game's named people, classic's NPCs (entities/npc.js, engine/npc-posts.js, world/map-entities.js, ui/expressions.js).
// Who they are is data (`people:cast`, a `cast` record); who stands where on a map is its `<map>:people` resource (a
// `people` record of placements); a map's named spots are its `<map>:spots` resource, shared with the scenes.
//
//   cast      each person: `name`, `colour` (their subtitle's), `temperament` (their resting mood), and their body: `body`,
//             `build`, `skin`, `values` (look colours), `wear` (wardrobe garments with their values); its body is made by
//             person.mjs's `makePerson`, as everyone's is. The settings' `player` names her record. A crew member's record says `crew: <id>` and
//             its body comes from the crew's record (`crew:crew`), so a look is kept in one place.
//   actors    everyone on the current map is an actor a scene (or anything else) can drive: `goTo(place, {run, face})`
//             returns a task (`state` moving, arrived or blocked; `done()` a promise of the state it ends in), `face`,
//             `lookAt`, `stopLooking`, `pose(clip)`, `emote(id)`, `stopEmote()`, `sit(place, {face})`, `stand()`,
//             `setExpression(mood)`. An emote is a dance (`dancing`'s, kept on the beat) or one of `emotes:emotes`: a
//             `once` emote plays through and ends, a `hold` (arms crossed, leaning, sitting) lasts until stopped or
//             until they walk. A walk that arrives makes where it ends their post. Each says `arrived`, `blocked`, `emote_done` and `expression` through `on`.
//   posts     a person keeps a post: where they were placed and the way they faced. Shoved off it (bumped, pushed
//             through, a stray round) they wait until no one pushes them for `settle` s, walk back round the furniture
//             and turn the way they faced (classic's npc-posts.js); a way back that is blocked is tried again `retry` s later.
//   hours     a placement with `hours: [from, to]` ("HH:MM", round midnight when `to` is earlier) is a shift: the person is
//             there only then, on the world's clock. One person may have several placements on a map, each its own shift
//             (the barista at the counter by day, at a table after closing). A shift that starts while the map is open
//             brings them in at the map's `arrive` spot (or their post) and walks them to it; one that ends walks them to
//             the `leave` spot and takes them away there (or at once, with none). A borrowed person keeps their shift.
//   borrow    `borrow(actor, owner)` hands an actor to its owner (a scene): its post stops pulling it back until
//             `release(actor, {post})`, which keeps where the owner left it as the new post (`keep`, classic's rule) or
//             walks it back to the old one (`restore`); someone on a shift goes back to where their shift puts them now
//             either way, and someone whose shift ended while borrowed leaves.
//   faces     `expression(mood)` is a mood's full set of numbers (`people:expressions`, classic's 13), `blendExpression(a, b, t)`
//             mixes two; `moodOf(text, id)` picks a mood for a line that names none, from its wording (`people:moods`)
//             and then the speaker's temperament. `portrait(id, {mood, talk, size})` is a placeholder card for the
//             dialogue box (the painted portraits are to be redone): `{name, initial, colour, mood, expression, talk, size}`.
//   extras    `extra(at, {face, name, dress, cast, voice})` brings on someone of no cast (a venue's crowd, crowds.mjs): an actor like
//             any other (posts, tasks, emotes), dressed by `dress(body)` or with the body and clothes of the `cast` record named, speaking in `voice` if given (speech.mjs), found by no cast id, never talkable; `dismiss`
//             takes one away, and they go with the map.
//   talk      `talkable(entity)` is the nearest person with `talk: true` within `talk_reach` of `entity` (a cast record's own, for one behind a counter), asked of the world's
//             grid; `talk(actor)` says `talk` (`{actor}`), which the scenes hear to start a conversation. One whose cast
//             record `says` something says it over their head (speech.mjs `tell`); one whose cast
//             record `opens` a screen (Torque: `car_shop`, his shop) has it opened by whoever hears `talk` (the game's boot).

import { castRecord, makePerson } from './person.mjs';
import { readTimeOfDay } from '../../engine/basement/timers/index.mjs';

const isPoint = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const number = (value, where, low = 0) => { if (!(Number.isFinite(value) && value >= low)) throw new TypeError(`${where} is a number >= ${low}`); return value; };
const text = (value, where) => { if (typeof value !== 'string' || !value) throw new TypeError(`${where} is a name`); return value; };
const colour = (value, where) => { if (!/^#[0-9a-f]{6}$/i.test(value ?? '')) throw new TypeError(`${where} is a #rrggbb colour`); return value; };
const FACE_PARTS = { brow: ['lift', 'tilt', 'arch', 'raise'], lids: ['top', 'bottom'], gaze: ['x', 'y'], mouth: ['curve', 'open', 'width', 'smirk'] };

/** Checks a `cast` record (and the moods its temperaments name, when `moods` is given) and returns it. */
export function readCast(record, { moods = null, where = 'cast' } = {}) {
    if (!record || record.kind !== 'cast') throw new TypeError(`${where} is not a cast record`);
    if (!record.people || !Object.keys(record.people).length) throw new TypeError(`${where}.people lists the cast`);
    for (const [id, p] of Object.entries(record.people)) if (p.talk_reach !== undefined && !(Number.isFinite(p.talk_reach) && p.talk_reach > 0)) throw new TypeError(`${where}.people.${id}.talk_reach is world units`);
    for (const [id, p] of Object.entries(record.people)) {
        const at = `${where}.people.${id}`;
        text(p.name, `${at}.name`); colour(p.colour, `${at}.colour`); text(p.temperament, `${at}.temperament`);
        if (moods && !(p.temperament in moods)) throw new TypeError(`${at}.temperament names a mood ${where} lacks: ${p.temperament}`);
        if (p.crew !== undefined) { text(p.crew, `${at}.crew`); continue; }
        if (p.wear !== undefined && (!Array.isArray(p.wear) || p.wear.some(w => typeof w?.garment !== 'string'))) throw new TypeError(`${at}.wear is a list of garments`);
        if (p.skin !== undefined) colour(p.skin, `${at}.skin`);
        if (p.values !== undefined) { if (!p.values || typeof p.values !== 'object' || Array.isArray(p.values)) throw new TypeError(`${at}.values names look colours`); for (const [k, v] of Object.entries(p.values)) colour(v, `${at}.values.${k}`); }
        for (const key of ['body', 'build']) if (p[key] !== undefined) text(p[key], `${at}.${key}`);
        if (p.talk !== undefined && typeof p.talk !== 'boolean') throw new TypeError(`${at}.talk is true or false`);
        if (p.opens !== undefined) { text(p.opens, `${at}.opens`); if (!p.talk) throw new TypeError(`${at}.opens a screen when talked to, so talks (talk: true)`); }
        if (p.voice !== undefined) text(p.voice, `${at}.voice`);
        if (p.says !== undefined) { if (!p.talk) throw new TypeError(`${at}.says when talked to, so talks (talk: true)`); if (!Array.isArray(p.says) || !p.says.length) throw new TypeError(`${at}.says lists talks`); for (const [i, t] of p.says.entries()) { const beats = [t].flat(); if (!beats.length) throw new TypeError(`${at}.says[${i}] is a line or a list of beats`); for (const b of beats) text(b, `${at}.says[${i}]`); } }
        if (p.scene !== undefined) { text(p.scene, `${at}.scene`); if (!p.talk) throw new TypeError(`${at}.scene plays when talked to, so talks (talk: true)`); }
    }
    return record;
}

/** Checks a map's `people` record (its placements) against the cast and returns it. */
export function readPlacements(record, cast, where = 'people') {
    if (!record || record.kind !== 'people') throw new TypeError(`${where} is not a people record`);
    if (!Array.isArray(record.placements)) throw new TypeError(`${where}.placements is a list`);
    const seen = new Map();
    for (const [i, p] of record.placements.entries()) {
        const at = `${where}.placements[${i}]`;
        if (!cast.people[p.cast]) throw new TypeError(`${at}.cast names no one in the cast: ${p.cast}`);
        if (cast.people[p.cast].crew) throw new TypeError(`${at}.cast is crew: ${p.cast} comes with her, not with a map`);
        if (p.hours !== undefined) {
            if (!Array.isArray(p.hours) || p.hours.length !== 2) throw new TypeError(`${at}.hours is [from, to]`);
            p.hours.forEach((h, k) => readTimeOfDay(h, `${at}.hours[${k}]`));
        }
        const shifts = seen.get(p.cast) ?? []; seen.set(p.cast, [...shifts, p]);
        if (shifts.some(q => overlap(q.hours, p.hours))) throw new TypeError(`${where} places ${p.cast} twice at the same hour`);
        if (!isPoint(p.at)) throw new TypeError(`${at}.at is a point`);
        if (!Number.isFinite(p.face)) throw new TypeError(`${at}.face is an angle`);
        if (p.emote !== undefined) text(p.emote, `${at}.emote`);
    }
    for (const key of ['arrive', 'leave']) if (record[key] !== undefined) text(record[key], `${where}.${key}`);
    return record;
}

/** The seconds of a day a shift covers, as one or two spans; `null` is all day. */
const spans = hours => {
    if (!hours) return [[0, 86400]];
    const [a, b] = hours.map(h => readTimeOfDay(h));
    return a <= b ? [[a, b]] : [[a, 86400], [0, b]];
};
const overlap = (x, y) => spans(x).some(([a, b]) => spans(y).some(([c, d]) => a < d && c < b));
/** Whether `seconds` into the day falls in a shift. */
export const onShift = (hours, seconds) => spans(hours).some(([a, b]) => seconds >= a && seconds < b);

/** Checks a map's `spots` record (its named places: `{at, face}`) and returns it. */
export function readSpots(record, where = 'spots') {
    if (!record || record.kind !== 'spots' || !record.spots) throw new TypeError(`${where} is not a spots record`);
    for (const [id, s] of Object.entries(record.spots)) {
        if (!isPoint(s.at)) throw new TypeError(`${where}.spots.${id}.at is a point`);
        if (s.face !== undefined && !Number.isFinite(s.face)) throw new TypeError(`${where}.spots.${id}.face is an angle`);
    }
    return record;
}

/** Checks an `expressions` record (each mood a handful of numbers, all 0 for the neutral face) and returns it. */
export function readExpressions(record, where = 'expressions') {
    if (!record || record.kind !== 'expressions' || !record.moods?.neutral) throw new TypeError(`${where} is not an expressions record with a neutral mood`);
    for (const [mood, face] of Object.entries(record.moods)) {
        for (const [part, value] of Object.entries(face)) {
            if (part === 'blush') { number(value, `${where}.moods.${mood}.blush`); continue; }
            if (!FACE_PARTS[part]) throw new TypeError(`${where}.moods.${mood} has no part ${part}`);
            for (const [k, v] of Object.entries(value)) if (!FACE_PARTS[part].includes(k) || !Number.isFinite(v)) throw new TypeError(`${where}.moods.${mood}.${part}.${k} is not a face number`);
        }
    }
    return record;
}

/** Checks a `mood_rules` record and returns it. A rule's tests all hold for it to pick its `mood`. */
export function readMoodRules(record, moods, where = 'moods') {
    if (!record || record.kind !== 'mood_rules' || !Array.isArray(record.rules)) throw new TypeError(`${where} is not a mood_rules record`);
    const tests = ['words', 'ends', 'has', 'starts', 'max_words'];
    for (const [i, rule] of record.rules.entries()) {
        if (!(rule.mood in moods)) throw new TypeError(`${where}.rules[${i}].mood names no mood: ${rule.mood}`);
        if (!tests.some(t => t in rule)) throw new TypeError(`${where}.rules[${i}] tests nothing`);
        for (const key of Object.keys(rule)) if (key !== 'mood' && !tests.includes(key)) throw new TypeError(`${where}.rules[${i}] has an unknown test ${key}`);
    }
    return record;
}

/** Checks an `emote_set` record and returns it. */
export function readEmotes(record, where = 'emotes') {
    if (!record || record.kind !== 'emote_set' || !Array.isArray(record.emotes)) throw new TypeError(`${where} is not an emote_set record`);
    number(record.fade, `${where}.fade`);
    const ids = new Set();
    for (const [i, e] of record.emotes.entries()) {
        for (const key of ['id', 'label', 'icon', 'clip']) text(e[key], `${where}.emotes[${i}].${key}`);
        if (!['once', 'hold'].includes(e.kind)) throw new TypeError(`${where}.emotes[${i}].kind is once or hold`);
        if (ids.has(e.id)) throw new TypeError(`${where} has ${e.id} twice`);
        ids.add(e.id);
    }
    return record;
}

/** Checks a `people_settings` record and returns it. */
export function readPeopleSettings(record, where = 'settings') {
    if (!record || record.kind !== 'people_settings') throw new TypeError(`${where} is not a people_settings record`);
    for (const key of ['drift', 'settle', 'retry', 'walk', 'run', 'arrive', 'turn_speed', 'stuck', 'talk_reach', 'fade']) if (key !== 'fade' || record.fade !== undefined) number(record[key], `${where}.${key}`);
    text(record.template, `${where}.template`);
    if (record.player !== undefined) text(record.player, `${where}.player`);
    if (record.extra_pose_picture !== undefined) {
        const pp = record.extra_pose_picture;
        if (!pp || typeof pp !== 'object' || Array.isArray(pp) || Object.keys(pp).some(k => !['radius', 'near', 'zoom', 'rate'].includes(k))) throw new TypeError(`${where}.extra_pose_picture is {radius, near, zoom, rate}`);
        for (const key of ['radius', 'near', 'zoom', 'rate']) number(pp[key], `${where}.extra_pose_picture.${key}`);
    }
    return record;
}

/** A mood's whole face: every number present, 0 where the mood leaves it out. `mood` is a name or a face. */
export function expressionOf(moods, mood) {
    const src = typeof mood === 'string' ? (moods[mood] ?? moods.neutral) : (mood ?? moods.neutral), out = { blush: src.blush ?? 0 };
    for (const [part, keys] of Object.entries(FACE_PARTS)) { out[part] = {}; for (const k of keys) out[part][k] = src[part]?.[k] ?? 0; }
    return out;
}

/** Two moods mixed: `t` 0 is `a`, 1 is `b`. */
export function blendExpression(moods, a, b, t) {
    const A = expressionOf(moods, a), B = expressionOf(moods, b), out = { blush: A.blush + (B.blush - A.blush) * t };
    for (const [part, keys] of Object.entries(FACE_PARTS)) { out[part] = {}; for (const k of keys) out[part][k] = A[part][k] + (B[part][k] - A[part][k]) * t; }
    return out;
}

/** The mood a line reads as: the first rule whose tests all hold, else `temperament`. */
export function moodFor(rules, line, temperament = 'neutral') {
    const t = String(line ?? '').trim(), lower = t.toLowerCase(), words = t ? t.split(/\s+/) : [];
    const bare = words.map(w => w.toLowerCase().replace(/[^a-z]/g, ''));
    const either = (value, fn) => (Array.isArray(value) ? value : [value]).some(fn);
    for (const rule of rules) {
        if (rule.words && !rule.words.some(w => bare.includes(w))) continue;
        if (rule.ends !== undefined && !either(rule.ends, e => t.endsWith(e))) continue;
        if (rule.starts !== undefined && !either(rule.starts, s => t.startsWith(s))) continue;
        if (rule.has !== undefined && !either(rule.has, h => lower.includes(h))) continue;
        if (rule.max_words !== undefined && !(words.length && words.length <= rule.max_words)) continue;
        return rule.mood;
    }
    return temperament;
}

/**
 * The people on `engine`. `dances` (a `dancing`, dancing.mjs) plays their emotes. Registers the system `people`:
 * each map entered places its `<map>:people`, each actor is kept on its task or its post before physics, and they go
 * when the map is left. Returns `{cast, find(id), spawn(id, at, {face}), actors(), borrow(actor, owner),
 * release(actor, {post}), spots(), spot(id), expression(mood), blendExpression(a, b, t), moodOf(line, id),
 * portrait(id, {mood, talk, size}), talkable(entity), talk(actor), on}`; `on` hears `spawned`, `removed` and `talk`.
 */
export function people({ engine, dances = null, emotes = 'emotes:emotes', emote_clips = 'emotes:clips', record = 'people:cast', expressions = 'people:expressions', moods = 'people:moods', settings = 'people:settings', crew = 'crew:crew' }) {
    const assets = engine.directory.assets, physics = engine.basement.physics;
    const E = readExpressions(assets.getResource(expressions), expressions).moods;
    const C = readCast(assets.getResource(record), { moods: E, where: record });
    const rules = readMoodRules(assets.getResource(moods), E, moods).rules;
    const S = readPeopleSettings(assets.getResource(settings), settings);
    const farthest = Math.max(S.talk_reach, ...Object.values(C.people).map(p => p.talk_reach ?? 0));
    const hasResource = (id, kind) => assets.listResources({ kind }).includes(id);
    const EM = hasResource(emotes, 'emote_set') ? readEmotes(assets.getResource(emotes), emotes) : { fade: .25, emotes: [] };
    const emoteClips = EM.emotes.length ? assets.getResource(emote_clips).clips : [];
    const emoteById = new Map(EM.emotes.map(e => [e.id, { ...e, duration: emoteClips.find(c => c.clip_id === e.clip)?.duration }]));
    for (const e of emoteById.values()) if (!e.duration) throw new TypeError(`Emote ${e.id} plays ${e.clip}, which ${emote_clips} lacks`);
    const taught = new WeakSet();
    const teach = body => { if (taught.has(body)) return; taught.add(body); const known = new Set(body.rig.getSnapshot().clips.map(c => c.clip_id)); for (const c of emoteClips) if (!known.has(c.clip_id)) body.rig.addClip(c); };
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const on = (map, event, fn) => { if (!map.has(event)) map.set(event, new Set()); map.get(event).add(fn); return () => map.get(event).delete(fn); };
    const cast = new Map();      // id → actor, on this map
    const extras = new Map();    // id → actor, for extras (a venue's crowd): no cast record, no talk
    const byEntity = new Map();  // entity → actor
    let next_extra = 1;
    let level = null, pending = null, placements = null, spotsOf = null, clock = 0, rosterIn = 0;

    /** An actor: one of the cast (`id`), or an extra (no cast record: `extra` gives its name and `dress(body)`). */
    function makeActor(id, at, face, extra = null) {
        const R = extra ? { ...(extra.cast ? castRecord(assets, extra.cast, { cast: record, crew }) : { temperament: 'neutral' }), ...(extra.name || !extra.cast ? { name: extra.name ?? 'Someone' } : {}), ...(extra.voice ? { voice: extra.voice } : {}), talk: undefined, extra: true } : { ...castRecord(assets, id, { cast: record, crew }) };
        const body = makePerson(engine, { template: S.template, at, face, name: R.name, record: R,
            look: extra && S.extra_pose_picture ? { pose_picture: S.extra_pose_picture } : {}, dress: extra?.dress });
        const entity = body.entity;
        if (!extra) entity.set('cast_id', id);
        if (R.voice) entity.set('voice', R.voice);   // (whose lines they speak in: speech.mjs `voices`)
        // off a wall, a prop or someone already there: the grid's nearest clear spot near where it was put
        const free = physics.findNearbyPlacement(entity, { near_range: 40, spacing: 4 });
        if (free?.position) { entity.moveTo(free.position); at = free.position; }
        const own = new Map(), say = (event, packet) => { for (const fn of [...(own.get(event) ?? [])]) fn({ actor, ...packet }); };
        const state = { post: { at: [...at], face }, owner: null, task: null, emote: null, expression: R.temperament,
            last: [...at], still: 0, retry: 0, returning: false, moved: 0, shift: null, leaving: false, emote_left: null, dance: false, seat: null };

        /** The point a place names: a point, a spot of this map, or another actor. */
        const pointOf = place => isPoint(place) ? place : typeof place === 'string' ? spot(place).at : place?.entity ? place.entity.position : isPoint(place?.position) ? place.position : null;   // (a point, a spot, an actor or an entity)
        function settle(task, outcome) {
            if (state.task !== task || task.state !== 'moving') return;
            task.state = outcome; state.task = null;
            if (outcome === 'arrived' && task.face !== null) turn(task.face);
            // a deliberate walk (not the way back) leaves them at their new post, as classic's did
            if (outcome === 'arrived' && task.then) task.then();
            // back at a shift's post, they take up its emote again (the bartender's polishing)
            if (outcome === 'arrived' && task.back && state.shift?.emote && !state.owner && !state.leaving) actor.emote(state.shift.emote);
            if (outcome === 'arrived' && !task.back && !state.owner && !state.seat) state.post = { at: [...entity.position], face: task.face ?? entity.rotation };
            task.resolve(outcome);
            say(outcome, { task });
        }
        /** Onto a seat: what stands there no longer keeps them off it. */
        function seat(at, from, face) {
            // everything its body would overlap there (the seat, the table it pulls up to)
            const reach = physics.getBodyBounds(entity.body, { bounds_type: 'collision' }), r = Math.max(reach.right - reach.left, reach.bottom - reach.top) / 2 + 2;
            const hits = physics.queryEntitiesInBounds({ bounds: { left: at[0] - r, top: at[1] - r, right: at[0] + r, bottom: at[1] + r }, bounds_type: 'collision' });
            const ids = hits.map(h => h.body_id).filter(id => id !== entity.body.body_id);
            const own = physics.fetchBody(entity.body.body_id).getState().collision_exclusions ?? [];
            state.seat = { from: [...from], exclusions: own };
            // what they sit on (its bounds hold the seat's point), so they are drawn on it and not under it
const under = hits.filter(({ entity: e, bounds: b }) => e && e !== entity && e.kind !== 'trigger' && at[0] >= b.left && at[0] <= b.right && at[1] >= b.top && at[1] <= b.bottom).map(h => h.entity);
            entity.set('rests_on', under.length ? under.map(e => e.entity_id) : null);
            if (ids.length) entity.updateBody({ collision_exclusions: [...new Set([...own, ...ids])] });
            entity.motor?.stopMovement?.();   // (one who stood there already still has the walk to it to finish, which would take them off again)
            entity.moveTo(at); if (face !== null) entity.rotateTo(face);
            state.post = { at: [...at], face: face ?? entity.rotation };
        }
        /** Off it again, back where they stepped up to it from. */
        function unseat() {
            const s = state.seat; if (!s) return; state.seat = null; entity.set('rests_on', null);
            entity.moveTo(s.from); entity.updateBody({ collision_exclusions: s.exclusions });
            state.post = { at: [...s.from], face: entity.rotation };
        }
        function turn(angle) { entity.motor?.lookInDirection?.([Math.cos(angle), Math.sin(angle)], { turn_speed: S.turn_speed }); }

        const actor = {
            id, record: R, body, entity,
            get position() { return entity.position; }, get rotation() { return entity.rotation; },
            get owner() { return state.owner; }, get post() { return { at: [...state.post.at], face: state.post.face }; },
            get busy() { return !!state.task || !!state.emote; }, get emoting() { return state.emote; }, get expression() { return state.expression; },
            /** Walks (or runs) to a point, a spot of this map or another actor, round what is in the way; `face` turns it once there. */
            goTo(place, { run = false, face = null, speed = null, _back = false } = {}) {
                const to = pointOf(place); if (!to) throw new TypeError(`${id} cannot go to ${JSON.stringify(place)}`);
                const facing = face ?? (typeof place === 'string' ? spot(place).face ?? null : null);
                if (state.task) settle(state.task, 'blocked');
                if (state.emote) actor.stopEmote();
                unseat();
                let resolve; const promise = new Promise(r => { resolve = r; });
                const task = { state: 'moving', back: _back, to: [...to], face: Number.isFinite(facing) ? facing : null, resolve, done: () => promise, since: 0 };
                state.task = task; state.moved = 0;
                entity.motor?.clearFacing?.();
                // facing the way they go, turning as a person does, as street walkers do (agents.mjs)
                entity.motor?.moveTo?.(to, { speed: speed ?? (run ? S.run : S.walk), arrival_distance: S.arrive, face_movement: true, turn_speed: S.turn_speed });
                if (Math.hypot(to[0] - entity.position[0], to[1] - entity.position[1]) <= S.arrive) settle(task, 'arrived');
                return task;
            },
            /** Turns to an angle, a point or another actor. */
            face(target) {
                const to = Number.isFinite(target) ? null : pointOf(target);
                turn(to ? Math.atan2(to[1] - entity.position[1], to[0] - entity.position[0]) : target);
                return actor;
            },
            lookAt(target, options) { const to = pointOf(target); if (!to) throw new TypeError(`${id} cannot look at that`); body.lookAt(to, options); return actor; },
            stopLooking() { body.stopLooking(); return actor; },
            /** Holds a clip its rig knows (a stance, a lean). */
            pose(clip, options) {
                if (!body.rig.getSnapshot().clips.some(c => c.clip_id === clip)) throw new TypeError(`${id} knows no clip ${clip}`);
                actor.stopEmote(); body.perform(clip, options); return actor;
            },
            endPose(options) { body.stopPerforming(options); return actor; },
            /** Plays an emote: a dance (on the beat) or one of the emotes (`once` ends by itself, `hold` lasts). */
            emote(emote) {
                const e = emoteById.get(emote), dance = dances?.moves.some(m => m.id === emote);
                if (!e && !dance) throw new TypeError(`No emote ${emote}`);
                if (state.emote) actor.stopEmote({ quiet: true });
                if (dance) dances.start(body, emote, { beat_offset: Math.floor(clock * 7) % 4 });
                else { teach(body); body.perform(e.clip, { fade: EM.fade, time: 0 }); }
                state.emote = emote; state.emote_left = e?.kind === 'once' ? e.duration : null; state.dance = !!dance && !e;
                return actor;
            },
            stopEmote({ quiet = false } = {}) {
                if (!state.emote) return actor;
                const was = state.emote; state.emote = null; state.emote_left = null;
                if (state.dance) dances?.stop(body); else if (!quiet) body.stopPerforming({ fade: EM.fade });
                say('emote_done', { emote: was });
                return actor;
            },
            /**
             * Walks to a place (a seat's spot) and sits there, facing `face` or the spot's way. With `from` (a point beside
             * the seat) it walks there and then sits down onto the place itself, passing into what stands there (a stool, a
             * booth's bench), and stands back up to `from` again. Returns the walk's task.
             */
            sit(place, { face = null, from = null } = {}) {
                const task = actor.goTo(from ?? place, { face });
                const down = () => { if (from) seat(pointOf(place), from, task.face); actor.emote('sit'); };
                if (task.state === 'arrived') down(); else task.then = down;
                return task;
            },
            stand() { if (state.emote === 'sit') actor.stopEmote(); unseat(); return actor; },
            /** The face the portrait shows now: a mood of `people:expressions`. */
            setExpression(mood) { if (!(mood in E)) throw new TypeError(`No mood ${mood}`); state.expression = mood; say('expression', { mood }); return actor; },
            on(event, fn) { return on(own, event, fn); },
            /** (the people system's) */
            _state: state, _settle: settle,
            _remove() { if (state.task) settle(state.task, 'blocked'); if (state.emote && state.dance) dances?.stop(body, { fade: 0 }); body.remove(); }
        };
        (extra ? extras : cast).set(id, actor); byEntity.set(entity, actor);
        emit('spawned', { actor });
        return actor;
    }

    function remove(actor) { (actor.record.extra ? extras : cast).delete(actor.id); byEntity.delete(actor.entity); actor._remove(); emit('removed', { actor }); }
    function clear() { for (const actor of [...cast.values(), ...extras.values()]) remove(actor); pending = null; }

    function spot(id) {
        const s = spotsOf?.spots?.[id]; if (!s) throw new TypeError(`${level ?? 'This map'} has no spot ${id}`);
        return s;
    }

    /** Before physics: tasks that stall become blocked; a person off their post goes back once no one pushes them. */
    function keep(actor, seconds) {
        const s = actor._state, e = actor.entity, [x, y] = e.position;
        const step = Math.hypot(x - s.last[0], y - s.last[1]); s.last = [x, y];
        if (s.emote_left !== null && s.emote_left !== undefined && (s.emote_left -= seconds) <= 0) actor.stopEmote();
        if (s.task) {
            s.task.since += seconds; s.moved += step;
            if (s.task.since >= S.stuck) { if (s.moved < S.arrive) { e.motor?.stopMovement?.(); actor._settle(s.task, 'blocked'); } s.task.since = 0; s.moved = 0; }
            return;
        }
        if (s.returning) { s.returning = false; s.still = 0; }
        if (s.owner) return;
        // still being shoved? (it moved since last step)
        if (step > .05) { s.still = 0; return; }
        s.still += seconds;
        const off = Math.hypot(x - s.post.at[0], y - s.post.at[1]);
        if (off <= S.drift || s.still < S.settle || clock < s.retry) return;
        const task = actor.goTo(s.post.at, { face: s.post.face, _back: true });
        s.returning = true;
        task.done().then(outcome => { if (outcome === 'blocked') s.retry = clock + S.retry; });
    }

    const dayNow = () => engine.time?.state?.().time_of_day ?? 0;
    /** Puts a person on a shift: its post, its emote. */
    function take(actor, p, { walk = false } = {}) {
        const s = actor._state; s.shift = p; s.post = { at: [...p.at], face: p.face };
        if (walk) actor.goTo(p.at, { face: p.face, _back: true });   // (its emote once there)
        else if (p.emote && !s.owner) actor.emote(p.emote);
    }
    /** Their shift is over: to the map's `leave` spot and away (at once with none, or once a scene gives them back). */
    function leave(actor) {
        const s = actor._state; if (s.leaving) return;
        s.leaving = true; s.shift = null; actor.stopEmote();
        if (s.owner) return;
        if (!placements?.leave) { remove(actor); return; }
        const task = actor.goTo(placements.leave, { _back: true });
        const gone = ({ task: t }) => { if (t === task && cast.get(actor.id) === actor) remove(actor); };   // (at once, in the step it ends)
        actor.on('arrived', gone); actor.on('blocked', gone);
    }
    /** Who should be here now: shifts that start bring people in, shifts that end take them away, a change of shift moves them. */
    function roster({ arriving }) {
        const now = dayNow();
        for (const p of placements.placements) {
            const due = onShift(p.hours, now), here = cast.get(p.cast);
            // (a shift ending as their next on this map begins is a move to its post, below, not a leaving)
            if (here && here._state.shift === p) { if (!due && !placements.placements.some(q => q.cast === p.cast && q !== p && onShift(q.hours, now))) leave(here); continue; }
            if (!due) continue;
            if (!here) {
                const enter = arriving && placements.arrive ? spot(placements.arrive) : null;
                const actor = makeActor(p.cast, enter ? enter.at : p.at, enter ? enter.face ?? p.face : p.face);
                take(actor, p, { walk: !!enter });
            } else if (!here._state.owner && !here._state.leaving) {
                take(here, p, { walk: true });
            }
        }
    }

    engine.registerSystem('people', {
        attach(context) {
            const arrived = ({ body }) => { const a = byEntity.get(physics.elements.getEntityForBody(body)); if (a?._state.task) a._settle(a._state.task, 'arrived'); };
            const blocked = ({ body }) => { const a = byEntity.get(physics.elements.getEntityForBody(body)); if (a?._state.task) a._settle(a._state.task, 'blocked'); };
            context.defer(physics.on('destinationReached', arrived));
            context.defer(physics.on('movementBlocked', blocked));
        },
        levelEntered(_context, entered) {
            clear(); level = entered?.level_id ?? null; spotsOf = null; placements = null;
            if (!level) return;
            const has = kind => assets.listResources({ kind }).includes(`${level}:${kind === 'people' ? 'people' : 'spots'}`);
            if (has('spots')) spotsOf = readSpots(assets.getResource(`${level}:spots`), `${level}:spots`);
            if (has('people')) pending = readPlacements(assets.getResource(`${level}:people`), C, `${level}:people`);
        },
        beforePhysics(_context, seconds) {
            clock += seconds;
            if (pending) { placements = pending; pending = null; roster({ arriving: false }); rosterIn = 1; }
            else if (placements && (rosterIn -= seconds) <= 0) { roster({ arriving: true }); rosterIn = 1; }   // (once a second: a shift is minutes long)
            for (const actor of [...cast.values(), ...extras.values()]) {
                if (actor.entity.destroyed) { (actor.record.extra ? extras : cast).delete(actor.id); byEntity.delete(actor.entity); continue; }
                keep(actor, seconds);
                actor.body.updateState();
            }
        },
        levelLeaving() { clear(); level = null; spotsOf = null; placements = null; }
    });

    return {
        cast: C.people,
        /** The actor for a cast id on this map, or null. */
        find: id => cast.get(id) ?? null,
        /** Brings `id` onto this map at `at` (a point or a spot), facing `face`; an actor already here is moved there. */
        spawn(id, at, { face = null } = {}) {
            const point = isPoint(at) ? at : spot(at).at, angle = face ?? (isPoint(at) ? 0 : spot(at).face ?? 0);
            const here = cast.get(id);
            if (here) { here.entity.moveTo(point); here.entity.rotateTo(angle); here._state.post = { at: [...point], face: angle }; return here; }
            return makeActor(id, point, angle);
        },
        actors: () => [...cast.values()],
        /**
         * Brings an extra onto this map: someone of no cast (a venue's crowd), an actor like any other but found by no
         * cast id and never talkable. `dress(body)` dresses its humanoid; `name` names it, `voice` is whose lines it speaks in. Gone with the map, or `dismiss`.
         */
        extra(at, { face = 0, name = null, dress = null, cast = null, voice = null } = {}) {
            const point = isPoint(at) ? at : spot(at).at;
            return makeActor(`extra_${next_extra++}`, point, face, { name, dress, cast, voice });
        },
        extras: () => [...extras.values()],
        /** Takes an extra (or anyone) off this map: no longer an actor at once, and in view their body fades out (fading.mjs). */
        dismiss(actor) { if (byEntity.get(actor.entity) === actor) remove(actor); },
        of: entity => byEntity.get(entity) ?? null,
        /** Hands `actor` to `owner` (a scene): its post no longer pulls it back. Refused while another owner has it. */
        borrow(actor, owner) {
            if (!owner) throw new TypeError('borrow names its owner');
            if (actor._state.owner && actor._state.owner !== owner) throw new TypeError(`${actor.id} is borrowed already`);
            const s = actor._state; s.owner = owner;
            if (s.returning && s.task) actor._settle(s.task, 'blocked');
            return actor;
        },
        /** Gives `actor` back: `post: 'keep'` makes where it stands its post, `'restore'` walks it back to the old one. */
        release(actor, { post = 'keep' } = {}) {
            const s = actor._state; s.owner = null;
            if (!['keep', 'restore'].includes(post)) throw new TypeError(`release's post is keep or restore, not ${post}`);
            if (s.leaving) { s.leaving = false; leave(actor); return actor; }
            if (s.shift?.hours) { s.post = { at: [...s.shift.at], face: s.shift.face }; s.still = S.settle; return actor; }
            if (post === 'keep') s.post = { at: [...actor.entity.position], face: actor.entity.rotation };
            else if (post === 'restore') { s.still = S.settle; }
            else throw new TypeError(`release's post is keep or restore, not ${post}`);
            return actor;
        },
        spots: () => spotsOf?.spots ?? {},
        spot,
        expression: mood => expressionOf(E, mood),
        blendExpression: (a, b, t) => blendExpression(E, a, b, t),
        moods: Object.keys(E),
        /** The mood of a line `id` says that names none: its wording first, then their temperament. */
        moodOf(line, id) { return moodFor(rules, line, C.people[id]?.temperament ?? 'neutral'); },
        /** A placeholder card for the dialogue box, until the portraits are redone. */
        portrait(id, { mood = null, expression = null, talk = false, size = 128 } = {}) {
            const R = C.people[id]; if (!R) throw new TypeError(`No one in the cast is ${id}`);
            const chosen = mood ?? expression ?? cast.get(id)?.expression ?? R.temperament;
            return { kind: 'placeholder', id, name: R.name, initial: [...R.name][0].toUpperCase(), colour: R.colour, mood: chosen, expression: expressionOf(E, chosen), talk: !!talk, size };
        },
        /** The nearest person on this map who will talk, within reach of `entity` (asked of the world's grid). */
        talkable(entity) {
            let best = null, distance = Infinity;
            for (const hit of physics.peruseNearbyEntities(entity, { near_range: farthest })) {
                const a = byEntity.get(physics.elements.getEntityForBody(hit.body));
                if (!a || !a.record.talk || a.owner) continue;
                const d = Math.hypot(a.position[0] - entity.position[0], a.position[1] - entity.position[1]);
                if (d <= (a.record.talk_reach ?? S.talk_reach) && d < distance) { best = a; distance = d; }
            }
            return best;
        },
        talk(actor) { emit('talk', { actor }); },
        on: (event, fn) => on(listeners, event, fn)
    };
}

