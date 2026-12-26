// DANCING: the dances (`dances:moves`, a `dance_moves` record, and their clips `dances:clips`) played on humanoids on the
// music's beat, and a map's dance floor filled with dancers. Classic's dancers swayed a little on the club's beat
// (ui/poses.js `dance`); these are big on purpose, made to read from above (tools/dance-clips.mjs writes the clips).
//
//   dancing     anyone may dance: `start(person, id)` plays the move's clip on the person (a Penthouse humanoid) as a
//               performance, kept each step on the beat: the beat of the music playing (`engine.audio.musicBeat()`, the
//               map's track and its `bpm`), else its own clock at the record's `tempo`. A clip's second is one beat, so
//               it plays at the song's tempo and its loop starts on a downbeat. `stop(person)` fades it out.
//   danceFloor  a map's `dance_floor` resource (`<map>:dance_floor`) fills an area with dancers once the map is entered,
//               dressed from its wardrobe lists, facing its `face` point, each on a move of its own that it changes now
//               and then; they go when the map is left.

import { makePerson } from './person.mjs';

const number = (value, where, low = 0) => { if (!(Number.isFinite(value) && value >= low)) throw new TypeError(`${where} is a number >= ${low}`); return value; };
const text = (value, where) => { if (typeof value !== 'string' || !value) throw new TypeError(`${where} is a name`); return value; };

/** Checks a `dance_moves` record and returns it. */
export function readDances(record, where = 'dance_moves') {
    if (!record || record.kind !== 'dance_moves') throw new TypeError(`${where} is not a dance_moves record`);
    number(record.tempo, `${where}.tempo`, 1); number(record.fade, `${where}.fade`); number(record.stop_fade, `${where}.stop_fade`);
    if (!Array.isArray(record.moves) || !record.moves.length) throw new TypeError(`${where}.moves lists the dances`);
    const ids = new Set();
    for (const [i, move] of record.moves.entries()) {
        for (const key of ['id', 'label', 'icon', 'clip', 'path']) text(move[key], `${where}.moves[${i}].${key}`);
        if (ids.has(move.id)) throw new TypeError(`${where}.moves has ${move.id} twice`);
        ids.add(move.id);
    }
    return record;
}

/** Checks a `dance_floor` record against the dances it may use and returns it. */
export function readDanceFloor(record, moves, where = 'dance_floor') {
    if (!record || record.kind !== 'dance_floor') throw new TypeError(`${where} is not a dance_floor record`);
    const { area, count, spacing, face, template, wardrobe = [], moves: picks = null, change = [8, 16] } = record;
    if (!area || !['x', 'y', 'w', 'h'].every(key => Number.isFinite(area[key])) || area.w <= 0 || area.h <= 0) throw new TypeError(`${where}.area is {x, y, w, h}`);
    if (!Number.isInteger(count) || count < 0 || count > 40) throw new TypeError(`${where}.count is a whole number up to 40`);
    number(spacing, `${where}.spacing`, 1); text(template, `${where}.template`);
    if (face != null && !(Array.isArray(face) && face.length === 2 && face.every(Number.isFinite))) throw new TypeError(`${where}.face is a point`);
    if (!Array.isArray(wardrobe) || wardrobe.some(group => !Array.isArray(group) || !group.length || group.some(id => typeof id !== 'string'))) throw new TypeError(`${where}.wardrobe is lists of catalog ids`);
    if (picks !== null && (!Array.isArray(picks) || !picks.length || picks.some(id => !moves.moves.some(move => move.id === id)))) throw new TypeError(`${where}.moves names dances of ${moves.library ?? 'the dances'}`);
    if (!Array.isArray(change) || change.length !== 2 || !(change[0] >= 1 && change[1] >= change[0])) throw new TypeError(`${where}.change is [fewest, most] beats`);
    return record;
}

/**
 * The dances on `engine`. Registers the system `dancing` (each dancer kept on the beat before physics) and provides
 * the UI value `dancing` for the player's picker: `{moves: [{id, label, icon, on}], on, open}` once `player(person)`
 * names her. Returns `{moves, start(person, id, {beat_offset}), stop(person, {fade}), toggle(person, id), of(person),
 * beat(), bpm(), player(person), open(on?), open_now, on}`; `on` hears `start` and `stop` (`{person, id}`).
 */
export function dancing({ engine, moves = 'dances:moves', clips = 'dances:clips' }) {
    const assets = engine.directory.assets, M = readDances(assets.getResource(moves), moves), C = assets.getResource(clips).clips;
    const byId = new Map(M.moves.map(move => [move.id, move])), durations = new Map(C.map(clip => [clip.clip_id, clip.duration]));
    for (const move of M.moves) if (!durations.has(move.clip)) throw new TypeError(`Dance ${move.id} plays ${move.clip}, which ${clips} lacks`);
    const dancers = new Map();   // person → {id, offset}
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    let own = 0, her = null, open = false;

    /** The beat now: the music's, while a track with a bpm plays; else the dancers' own clock at the record's tempo. */
    const beat = () => engine.audio?.musicBeat?.() ?? own;
    const bpm = () => (engine.audio?.musicBeat?.() != null ? engine.audio.playing?.bpm : null) ?? M.tempo;
    const taught = new WeakSet();
    const teach = person => { if (taught.has(person)) return; taught.add(person); const known = new Set(person.rig.getSnapshot().clips.map(clip => clip.clip_id)); for (const clip of C) if (!known.has(clip.clip_id)) person.rig.addClip(clip); };
    const place = (person, move, offset) => {
        const span = durations.get(move.clip), at = beat() + offset;
        person.perform(move.clip, { fade: M.fade, speed: bpm() / 60, time: ((at % span) + span) % span });
    };

    /** Dances `id` on `person`; `beat_offset` (whole beats keep it on the beat) starts it further into its loop. */
    function start(person, id, { beat_offset = 0 } = {}) {
        const move = byId.get(id); if (!move) throw new TypeError(`Unknown dance ${id}`);
        teach(person);
        dancers.set(person, { id, offset: beat_offset });
        place(person, move, beat_offset);
        emit('start', { person, id });
        return person;
    }
    function stop(person, { fade = M.stop_fade } = {}) {
        if (!dancers.has(person)) return false;
        const { id } = dancers.get(person);
        dancers.delete(person);
        person.stopPerforming({ fade });
        emit('stop', { person, id });
        return true;
    }
    /** Starts `id`, or stops it when the person dances it already. */
    const toggle = (person, id) => dancers.get(person)?.id === id ? (stop(person), null) : (start(person, id), id);
    const of = person => dancers.get(person)?.id ?? null;

    // The player's picker: the moves with the one she dances marked, and whether the picker is open.
    const picker = M.moves.map(move => ({ id: move.id, label: move.label, icon: move.icon, on: false }));
    engine.ui?.provide('dancing', () => {
        const now = her ? of(her) : null;
        for (const entry of picker) entry.on = entry.id === now;
        return { moves: picker, on: !!now, open };
    });

    engine.registerSystem('dancing', {
        beforePhysics(_context, seconds) {
            own += seconds * M.tempo / 60;
            for (const [person, { id, offset }] of dancers) {
                if (person.entity.destroyed) { dancers.delete(person); continue; }   // (removed with its map)
                place(person, byId.get(id), offset);
            }
        }
    });

    return {
        moves: M.moves, start, stop, toggle, of, beat, bpm,
        /** Names the player, whose dance the picker shows. */
        player(person) { her = person; },
        /** Opens or closes the player's picker (toggles with no argument); returns whether it is open. */
        open(on = !open) { open = !!on; return open; },
        /** Whether the player's picker is open. */
        get open_now() { return open; },
        get dancers() { return [...dancers.keys()]; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}

/**
 * Fills a map's dance floor with dancers, for `dances` (a `dancing`). Each map entered is asked for its
 * `<map>:dance_floor` resource; with one, its `count` dancers are made at the next step on spots `spacing` apart
 * across its `area` (each moved off whatever stands there: the spatial grid's nearest clear spot), facing `face`
 * give or take a little, dressed with one catalog item of each `wardrobe` list (`catalog`, the cosmetics), each
 * dancing a move of the record's `moves` (all of them by default), on the beat but a beat or more apart, changing to
 * another every `change` [fewest, most] beats. They are removed when the map is left. `random` is the dice.
 * Returns `{list(), clear()}`.
 */
export function danceFloor({ engine, dances, catalog = 'cosmetics:catalog', random = Math.random }) {
    const assets = engine.directory.assets, physics = engine.basement.physics, M = readDances(assets.getResource('dances:moves'));
    const crowd = [];   // {person, next}
    let pending = null;

    function clear() { for (const { person } of crowd.splice(0)) { dances.stop(person, { fade: 0 }); person.remove(); } pending = null; }
    const pick = list => list[Math.floor(random() * list.length) % list.length];

    function fill(F) {
        const items = F.wardrobe?.length ? assets.getResource(catalog).items : {}, ids = F.moves ?? M.moves.map(move => move.id);
        // the spots: a grid `spacing` apart across the area, each nudged, taken in a shuffled order
        const { x, y, w, h } = F.area, cols = Math.max(1, Math.floor(w / F.spacing)), rows = Math.max(1, Math.floor(h / F.spacing)), spots = [];
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) spots.push([x + (c + .5) * w / cols + (random() - .5) * F.spacing * .4, y + (r + .5) * h / rows + (random() - .5) * F.spacing * .4]);
        for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
        for (const at of spots.slice(0, F.count)) {
            const toward = F.face ? Math.atan2(F.face[1] - at[1], F.face[0] - at[0]) : random() * Math.PI * 2;
            const person = makePerson(engine, { template: F.template, at, face: toward + (random() - .5) * 1.2, name: 'dancer', dress: body => {
                for (const group of F.wardrobe ?? []) {
                    const item = items[pick(group)]; if (!item) continue;
                    for (const { garment, values } of item.wear ?? []) body.wear(garment, { values });
                    if (item.look) body.setLook(item.look);
                }
            } });
            // off a pole or a neighbour: the grid's nearest clear spot near where it was put
            const free = physics.findNearbyPlacement(person.entity, { near_range: F.spacing, spacing: 6 });
            if (free?.position) person.entity.moveTo(free.position);
            const offset = Math.floor(random() * 4);
            dances.start(person, pick(ids), { beat_offset: offset });
            crowd.push({ person, ids, next: dances.beat() + F.change[0] + random() * (F.change[1] - F.change[0]), change: F.change, offset });
        }
    }

    engine.registerSystem('dance_floor', {
        levelEntered(_context, level) {
            clear();
            const id = `${level?.level_id}:dance_floor`;
            if (level?.level_id && assets.listResources({ kind: 'dance_floor' }).includes(id)) pending = readDanceFloor(assets.getResource(id), M, id);
        },
        beforePhysics() {
            if (pending) { const F = pending; pending = null; fill(F); }
            const now = dances.beat();
            for (const dancer of crowd) {
                // now and then another move, on a downbeat
                if (now >= dancer.next) {
                    const others = dancer.ids.filter(id => id !== dances.of(dancer.person));
                    if (others.length) dances.start(dancer.person, pick(others), { beat_offset: dancer.offset });
                    dancer.next = Math.ceil(now) + dancer.change[0] + random() * (dancer.change[1] - dancer.change[0]);
                }
                dancer.person.updateState();
            }
        },
        levelLeaving() { clear(); }
    });
    return { list: () => crowd.map(({ person }) => person), clear };
}
