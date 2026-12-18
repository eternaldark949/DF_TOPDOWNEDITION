// THE STAGE: the game's verbs for the engine's scene player (engine.scenes, basement/scenes). A scene is data in
// `game/data` (resources of kind `scene`, see src/game/data/README.md); this module is what its steps do here: people
// borrowed from the people framework walk, turn, sit and emote; the camera moves; the `scene` screen shows the lines,
// the choices, the title cards and the place marker; maps change. Classic's look (ui/cinematic-dialogue.js) and feel
// (story/scene-runner.js) are kept: subtitles over a soft scrim, the speaker's name in their colour, choices on the
// right, epigraphs on black, a tap to go on. It runs on the game's clock: every verb hands back a waitable the
// player steps, so a scene pauses with the game. While a scene plays the player's controls are the scene's.
import { scenesOf } from '../../engine/directory/index.mjs';

const DEG = Math.PI / 180;
const isPoint = p => Array.isArray(p) && p.length >= 2 && p.every(Number.isFinite);
const EASE = { linear: t => t, smooth: t => t * t * (3 - 2 * t), in_out: t => .5 - Math.cos(Math.PI * t) / 2, out: t => 1 - (1 - t) * (1 - t), in: t => t * t };
const DONE = Object.freeze({ done: () => true });
/** Classic's pace: 1.35 characters a tick (60 a second) typed, and an auto line held 50 ticks plus 1.6 a character. */
export const LINE_PACE = Object.freeze({ chars_per_second: 81, auto_hold: 50 / 60, auto_per_char: 1.6 / 60 });

/** A waitable that runs `seconds` of play, calling `at(k)` with its eased share (0 to 1) each step; `finish` lands it. */
function tween(seconds, at, ease = EASE.in_out) {
    let t = 0; const T = Math.max(0, seconds);
    at(T ? 0 : 1);
    return { done: () => t >= T, updateState(s) { if (t >= T) return; t = Math.min(T, t + s); at(ease(T ? t / T : 1)); }, finish() { t = T; at(1); } };
}

/**
 * Puts the game's verbs on `engine.scenes` and defines every scene of the registry.
 *   engine     the game engine
 *   folk       the people framework (people.mjs): who is on the map, borrowed for a scene
 *   her        the player's person (person.mjs): `entity`, `updateState()`
 *   travel     `(map) => Promise<boolean>`: loads a map, the way the game's own doors do
 *   zoom       `() => number`: the camera's zoom when a scene gives it back
 * Returns `{scenes, playing, holdsCamera, holdsControls, tap(), pick(i), skip(), list(), on(event, fn)}`: `on` hears the
 * game's own events a scene names (`{event: name, data}`), each once the scene has ended, with `{scene, data}`.
 */
export function sceneStage({ engine, folk, her, travel, zoom = () => 1, ui = engine.ui, camera = engine.basement.camera }) {
    const scenes = engine.scenes, assets = engine.directory.assets;
    const borrowed = new Map(), brought = new Set();   // cast id → actor the scene holds; ids the scene brought onto the map
    let tapped = false, skipArmed = 0, hidden = false, line = null;
    const told = [], listeners = new Map();   // the events the scene names, told once it ends; who hears them
    const blank = () => ({ show: false, black: 0, bars: false, memory: 0, scrim: false, skip_text: 'SKIP', skip_armed: false,
        line: { show: false, narr: false, done: false, name: '', text: '', colour: '#e8c27a', initial: '', mood: '', side: 'right' },
        choices: [], choice_left: 0, choice_timer: false,
        card: { show: false, out: false, lines: [], sign: '', sign_on: false, hint: false },
        marker: { show: false, place: '', time: '' } });
    let view = blank();
    const set = (path, value) => ui.setValue(`scene.${path}`, value);
    ui.setValue('scene', view);

    // ── who and where ────────────────────────────────────────────────────────────────────────────────────────
    const playerId = () => assets.getResource('people:settings').player ?? 'player';
    const level = () => engine.active_level?.definition ?? null;
    /** The actor a step names: her (the settings' player id), or one of the cast, borrowed for the scene. */
    function who(id) {
        if (id === playerId()) return herActor;
        const actor = borrowed.get(id) ?? folk.find(id);
        if (!actor) throw new Error(`scene ${scenes.playing}: ${id} is not on this map (spawn them first)`);
        if (!borrowed.has(id)) { folk.borrow(actor, 'scene'); borrowed.set(id, actor); }
        return actor;
    }
    /** A place: a point, a spot of this map (people's spots), one of its landmarks, or someone on it. */
    function pointOf(place, offset = null) {
        let p = null;
        if (isPoint(place)) p = place;
        else if (typeof place === 'string') {
            p = folk.spots()[place]?.at ?? level()?.landmarks?.[place] ?? null;
            if (!p && (place === playerId() || borrowed.has(place) || folk.find(place))) p = (place === playerId() ? her.entity : (borrowed.get(place) ?? folk.find(place)).entity).position;
        }
        if (!p) throw new Error(`scene ${scenes.playing}: no place ${JSON.stringify(place)} here`);
        return offset ? [p[0] + offset[0], p[1] + offset[1]] : [p[0], p[1]];
    }
    /** An angle: degrees (0 east, 90 south, as classic's story data), or toward a place from `from`. */
    const angleOf = (face, from) => face === null || face === undefined ? null : Number.isFinite(face) ? face * DEG : (() => { const p = pointOf(face); return Math.atan2(p[1] - from[1], p[0] - from[0]); })();

    // Her, as an actor: the scene walks and turns her through her own motor (the walker gives her up while a scene plays).
    const herActor = {
        id: 'player',
        get entity() { return her.entity; },
        goTo(place, { run = false, face = null } = {}) {
            const to = pointOf(place), e = her.entity;
            e.motor?.moveTo?.(to, { speed: run ? 140 : 60, arrival_distance: 4, face_movement: true, turn_speed: 8 });
            let still = 0, last = [...e.position], state = 'moving';
            const end = outcome => { state = outcome; e.motor?.stopMovement?.(); if (outcome === 'arrived' && face !== null) herActor.face(face); };
            return {
                get state() { return state; },
                update(seconds) {
                    if (state !== 'moving') return;
                    if (Math.hypot(to[0] - e.position[0], to[1] - e.position[1]) <= 6) return end('arrived');
                    const moved = Math.hypot(e.position[0] - last[0], e.position[1] - last[1]); last = [...e.position];
                    still = moved < .05 ? still + seconds : 0; if (still > 3) end('blocked');
                }
            };
        },
        face(target) { const e = her.entity, a = Number.isFinite(target) ? target : Math.atan2(pointOf(target)[1] - e.position[1], pointOf(target)[0] - e.position[0]); e.motor?.lookInDirection?.([Math.cos(a), Math.sin(a)], { turn_speed: 8 }); return herActor; },
        place(at, face) { her.entity.moveTo(at); if (face !== null && face !== undefined) her.entity.rotateTo(face); }
    };
    const place = (actor, at, face) => { if (actor === herActor) return herActor.place(at, face); actor.entity.moveTo(at); if (face !== null && face !== undefined) actor.entity.rotateTo(face); };
    function showHer(on) {
        hidden = !on;
        const walk = entity => { const look = entity.get('look', {}); if ((look.visible !== false) !== on) entity.set('look', { ...look, visible: on }); for (const child of entity.children ?? []) walk(child); };
        walk(her.entity);
    }
    folk.on('removed', ({ actor }) => { if (borrowed.get(actor.id) === actor) borrowed.delete(actor.id); });

    // ── the camera ───────────────────────────────────────────────────────────────────────────────────────────
    let holding = false;
    function cameraTo(to, zoomTo, seconds, ease, instant) {
        holding = true; camera.stopFollowing();
        const from = camera.getView(), p0 = [...from.position], z0 = from.zoom, z1 = zoomTo ?? z0;
        const go = k => camera.setView({ position: [p0[0] + (to[0] - p0[0]) * k, p0[1] + (to[1] - p0[1]) * k], zoom: z0 + (z1 - z0) * k });
        if (instant) { go(1); return DONE; }
        return tween(seconds, go, EASE[ease] ?? EASE.in_out);
    }
    function zoomTo(z, seconds, instant) {
        const z0 = camera.getView().zoom; if (z === null || z === undefined || z === z0) return DONE;
        const go = k => camera.setView({ zoom: z0 + (z - z0) * k });
        if (instant) { go(1); return DONE; }
        return tween(seconds, go);
    }

    // ── the screen ───────────────────────────────────────────────────────────────────────────────────────────
    function speaker(id) {
        if (id === null || id === undefined) return { name: '', colour: '#e8c27a', initial: '' };
        const card = folk.cast[id] ? folk.portrait(id) : null;
        return card ? { name: card.name, colour: card.colour ?? '#e8c27a', initial: card.initial, mood: card.mood } : { name: String(id).toUpperCase(), colour: '#e8c27a', initial: String(id)[0]?.toUpperCase() ?? '' };
    }
    /** A line typed out: a tap fills it in, the next tap (or its reading time, with `auto`) moves on. */
    function say(id, text, { mood = null, auto = false, side = null, instant = false } = {}) {
        if (instant) { set('line.show', false); return DONE; }
        // `{flag:name}` in a line reads that story flag (Grum's "Your record: Wave {flag:gauntlet.best}.")
        const S = speaker(id), words = String(text).replace(/\{flag:([a-z0-9_.:-]+)\}/g, (_, name) => String(scenes.flags.get(name, '')));
        const moodNow = id !== null && folk.cast[id] ? (mood ?? folk.moodOf(words, id)) : '';
        if (id !== null && borrowed.get(id)) { try { borrowed.get(id).setExpression(moodNow); } catch { /* a mood the faces lack */ } }
        const leftSide = side ?? (id === '949' || id === playerId() ? 'left' : 'right');
        set('line', { show: true, narr: id === null, done: false, name: S.name, text: '', colour: S.colour, initial: S.initial, mood: moodNow, side: leftSide });
        set('scrim', true);
        tapped = false;
        const L = line = { shown: 0, hold: 0, done: false };
        const hold = typeof auto === 'number' ? auto : LINE_PACE.auto_hold + words.length * LINE_PACE.auto_per_char;
        return {
            done: () => L.done,
            updateState(seconds) {
                if (L.done) return;
                const tap = tapped; tapped = false;
                if (L.shown < words.length) {
                    L.shown = tap ? words.length : Math.min(words.length, L.shown + LINE_PACE.chars_per_second * seconds);
                    set('line.text', words.slice(0, Math.floor(L.shown)));
                    if (L.shown >= words.length) set('line.done', true);
                    return;
                }
                L.hold += seconds;
                if ((tap && L.hold > 3 / 60) || (auto && L.hold > hold)) L.done = true;
            },
            finish() { L.done = true; set('line.text', words); }
        };
    }

    // ── the verbs ────────────────────────────────────────────────────────────────────────────────────────────
    scenes.defineVerbs({
        /** `{spawn: id, at, face, keep}`: brings one of the cast onto this map (or moves them there) for the scene. */
        spawn(step) {
            const here = folk.find(step.spawn), at = pointOf(step.at);
            const actor = folk.spawn(step.spawn, at, { face: angleOf(step.face, at) ?? 0 });
            if (!here && !step.keep) brought.add(step.spawn);
            if (!borrowed.has(step.spawn)) { folk.borrow(actor, 'scene'); borrowed.set(step.spawn, actor); }
        },
        /** `{place: id, at, face}`: stands someone somewhere at once. */
        place(step) { const actor = who(step.place), at = pointOf(step.at, step.offset); place(actor, at, angleOf(step.face, at)); },
        /** `{move: id, to, run, face, offset}`: walks (or runs) them there round what is in the way; waits until they arrive. */
        move(step, run) {
            const actor = who(step.move), to = pointOf(step.to, step.offset), face = angleOf(step.face, to);
            if (run.instant) { place(actor, to, face ?? actor.entity.rotation); return; }
            const task = actor.goTo(to, { run: !!step.run, face });
            return { done: () => task.state !== 'moving', updateState(s) { task.update?.(s); }, finish() { if (task.state === 'moving') { actor.entity.motor?.stopMovement?.(); place(actor, to, face); } } };
        },
        /** `{face: id, to}`: turns them toward a place, or to an angle in degrees. */
        face(step) { const actor = who(step.face), a = angleOf(step.to, actor.entity.position); if (actor === herActor) herActor.face(a); else actor.face(a); },
        /** `{look: id, at}` (or `at: null`): turns their head toward a place, or back. */
        look(step) { const actor = who(step.look); if (actor === herActor) return; if (step.at === null) actor.stopLooking(); else actor.lookAt(pointOf(step.at)); },
        /** `{emote: id, play, wait}` or `{emote: id, stop: true}`: a dance or an emote (a wave, sitting); with `wait`, until a once-emote ends. */
        emote(step, run) {
            const actor = who(step.emote); if (actor === herActor) return;
            if (step.stop) { actor.stopEmote(); return; }
            actor.emote(step.play);
            if (!step.wait || run.instant) return;
            let over = false; const off = actor.on('emote_done', () => { over = true; off(); });
            return { done: () => over || actor.emoting !== step.play, finish() { actor.stopEmote(); } };
        },
        /** `{sit: id, at, face, from}`: walks them to a seat and sits them down; waits until they are seated. */
        sit(step, run) {
            const actor = who(step.sit), at = pointOf(step.at), face = angleOf(step.face, at);
            if (run.instant) { place(actor, step.from ? pointOf(step.from) : at, face); }
            const task = actor.sit(run.instant && !step.from ? actor.entity.position : at, { face, from: step.from ? pointOf(step.from) : null });
            return run.instant ? undefined : { done: () => task.state !== 'moving', finish() { if (task.state === 'moving') { actor.entity.motor?.stopMovement?.(); place(actor, at, face); actor.emote('sit'); } } };
        },
        /** `{stand: id}`: up off their seat. */
        stand(step) { who(step.stand).stand(); },
        /** `{expression: id, mood}`: the face they wear (and their portrait shows). */
        expression(step) { const actor = who(step.expression); if (actor !== herActor) actor.setExpression(step.mood); },
        /** `{player: 'hide' | 'show'}`, with `at` and `face` to stand her somewhere: she steps out of a scene that plays others. */
        player(step) {
            if (step.at !== undefined) { const at = pointOf(step.at); herActor.place(at, angleOf(step.face, at)); }
            if (step.player === 'hide') showHer(false); else if (step.player === 'show') showHer(true);
        },

        /** `{camera: 'move', to, zoom, seconds, ease, offset}`, `'cut'`, `'follow'` (`who`), `'zoom'`, `'shake'` (`amplitude`, `seconds`), `'player'`. */
        camera(step, run) {
            const seconds = step.seconds ?? 2, kind = step.camera;
            if (kind === 'move' || kind === 'cut') return cameraTo(pointOf(step.to, step.offset), step.zoom, seconds, step.ease, run.instant || kind === 'cut');
            if (kind === 'follow') { holding = true; camera.follow(who(step.who).entity, { smoothing: step.smoothing ?? .12, offset: step.offset ?? [0, 0] }); return zoomTo(step.zoom, seconds, run.instant); }
            if (kind === 'zoom') return zoomTo(step.zoom, seconds, run.instant);
            if (kind === 'shake') { if (!run.instant) camera.shake({ amplitude: step.amplitude ?? 3, duration: step.seconds ?? .4 }); return; }
            if (kind === 'player') { holding = false; camera.follow(her.entity, { smoothing: .12 }); return zoomTo(step.zoom ?? zoom(), seconds, run.instant); }
            throw new Error(`no camera move ${kind}`);
        },

        /** `{say: id, text, mood, auto, side}`: a line, with the speaker's name and colour and their portrait's mood. */
        say(step, run) { return say(step.say, step.text, { mood: step.mood ?? null, auto: step.auto ?? false, side: step.side ?? null, instant: run.instant }); },
        /** `{narrate: text, auto}`: the story's own voice, no name. */
        narrate(step, run) { return say(null, step.narrate, { auto: step.auto ?? false, instant: run.instant }); },
        /** `{clear: 'line' | 'marker' | 'all'}`: takes the line (and the scrim), or the place marker, off the screen. */
        clear(step) {
            if (step.clear === 'line' || step.clear === 'all') { set('line.show', false); set('scrim', false); }
            if (step.clear === 'marker' || step.clear === 'all') set('marker.show', false);
        },
        /** `{card: [lines], sign, every}`: lines on black one after another, then a tap and it fades (classic's epigraph). */
        card(step, run) {
            if (run.instant) { set('card', { show: false, out: false, lines: [], sign: '', sign_on: false, hint: false }); return; }
            const lines = step.card.map(text => ({ text, on: false, gap: text === '' }));
            set('card', { show: true, out: false, lines, sign: step.sign ?? '', sign_on: false, hint: false });
            tapped = false;
            const every = step.every ?? 70 / 60;
            let i = 0, t = 0, held = 0, out = -1;
            const reveal = () => { lines[i] = { ...lines[i], on: true }; i++; set('card.lines', lines.slice()); if (i >= lines.length) { set('card.sign_on', true); } };
            return {
                done: () => out >= .65,
                updateState(s) {
                    const tap = tapped; tapped = false;
                    if (out >= 0) { out += s; if (out >= .65) set('card', { ...ui.getValue('scene.card'), show: false }); return; }
                    if (i < lines.length) { t += s; while (i < lines.length && lines[i].gap) reveal(); if (i < lines.length && (t >= every || (tap && t > 8 / 60))) { reveal(); t = 0; } return; }
                    held += s; if (held > 1.2) set('card.hint', true);
                    if ((tap && held > 10 / 60) || (step.hold && held > step.hold)) { out = 0; set('card.out', true); }
                },
                finish() { out = .65; set('card', { ...ui.getValue('scene.card'), show: false }); }
            };
        },
        /** `{marker: place, time, seconds}`: the place-and-time marker, held `seconds` (6 by default); the scene goes straight on. */
        marker(step, run) {
            if (run.instant) { set('marker.show', false); markerOwner = null; return; }
            set('marker', { show: true, place: step.marker, time: step.time ?? '' });
            markerOwner = true; markerLeft = step.seconds ?? 6;
        },
        /** `{fade: 'out' | 'in', seconds}`: to black and back. */
        fade(step, run) {
            const to = step.fade === 'out' ? 1 : 0, from = view.black;
            const go = k => { view.black = from + (to - from) * k; set('black', view.black); };
            if (run.instant) { go(1); return; }
            return tween(step.seconds ?? 1, go, step.ease === 'out' ? EASE.out : EASE.linear);
        },
        /** `{bars: true | false}`: the letterbox. */
        bars(step) { set('bars', !!step.bars); },
        /** `{memory: 0..1, seconds}`: a flashback's look, a soft violet vignette (classic's memory). */
        memory(step, run) {
            const from = view.memory, to = step.memory;
            const go = k => { view.memory = from + (to - from) * k; set('memory', view.memory); };
            if (run.instant) { go(1); return; }
            return tween(step.seconds ?? 1, go, EASE.linear);
        },
        /** `{map: id, at, face}`: moves her (and the scene) to another map; waits until it has loaded. */
        map(step) {
            let over = false;
            const ready = Promise.resolve(travel(step.map)).then(ok => {
                if (ok === false) throw new Error(`scene ${scenes.playing}: map ${step.map} did not load`);
                for (const [id, actor] of borrowed) if (actor.entity.destroyed) borrowed.delete(id);
                if (step.at !== undefined) { const at = pointOf(step.at); herActor.place(at, angleOf(step.face, at)); }
                if (holding) camera.stopFollowing();
                over = true;
            });
            ready.catch(error => { over = true; console.error(error); });
            travelling = ready.catch(() => {});
            return { done: () => over, must_wait: true };
        },
        /** `{event: name, data}`: tells the game `name` (its `on`) once the scene has ended: a talk that opens a menu or starts a fight. */
        event(step) { told.push({ name: step.event, data: step.data ?? null }); },
        /** `{choose: [...], timer, default}` (the player's choose step): options on the right, picked with a tap; `timer` seconds picks `default`. */
        choose(step) {
            set('choices', step.choose.map((text, index) => ({ text, index, key: String(index + 1) })));
            set('choice_timer', !!step.timer); set('choice_left', 1);
            picked = null; tapped = false;
            try { ui.focus('choices.0'); } catch { /* the list draws on the next poll */ }
            let left = step.timer ?? 0, shown = true;
            // once picked (a tap, or the timer running out on `default`), the options go
            const over = () => { if (picked !== null && shown) { shown = false; set('choices', []); set('choice_timer', false); } return picked !== null; };
            return {
                done: over, get value() { return picked; },
                updateState(s) { if (over() || !step.timer) return; left -= s; set('choice_left', Math.max(0, left / step.timer)); if (left <= 0) { picked = step.default ?? 0; over(); } },
                finish() { if (picked === null) picked = step.default ?? 0; over(); }
            };
        }
    });
    let picked = null, markerOwner = null, markerLeft = 0;

    // The world a jump readies: a map, where she stands (or that she is not in it), the camera, who is there.
    scenes.setSetup((setup) => {
        let over = false;
        Promise.resolve(setup.map ? travel(setup.map) : true).then(ok => {
            if (ok === false) throw new Error(`scene setup: map ${setup.map} did not load`);
            if (setup.time) engine.time.setTime({ time: setup.time });
            if (setup.at !== undefined) { const at = pointOf(setup.at); herActor.place(at, angleOf(setup.face, at)); }
            if (setup.player === 'hide') showHer(false);
            // who the scene needs there, off shift or not
            for (const p of setup.people ?? []) { const at = pointOf(p.at); folk.spawn(p.cast, at, { face: angleOf(p.face, at) ?? 0 }); }
            over = true;
        }).catch(error => { over = true; console.error(error); });
        return { done: () => over, must_wait: true };
    });
    // A test conditions may name: `{map: id}`, she is on that map; `{near: place, within}`, she is within `within` of it.
    scenes.defineCondition('map', c => engine.active_level?.level_id === c.map);
    scenes.defineCondition('near', c => { if (!engine.active_level) return false; let p; try { p = pointOf(c.near); } catch { return false; } const [x, y] = her.entity.position; return Math.hypot(x - p[0], y - p[1]) <= (c.within ?? 40); });

    // Each step while a scene plays: the place marker's hold, the skip prompt's.
    engine.registerSystem('scene_stage', {
        beforePhysics(_context, seconds) {
            if (!scenes.playing) return;
            if (markerOwner && (markerLeft -= seconds) <= 0) { markerOwner = null; set('marker.show', false); }
            if (skipArmed > 0 && (skipArmed -= seconds) <= 0) { set('skip_armed', false); set('skip_text', 'SKIP'); }
        }
    });

    scenes.on('started', () => {
        told.length = 0;
        view = blank(); view.show = true; ui.setValue('scene', view);
        tapped = false; skipArmed = 0;
        travelling = null;
        home = { map: engine.active_level?.level_id, at: her.entity ? [...her.entity.position] : null };
        if (!ui.isOpen('scene')) ui.open('scene');
    });
    const wrapUp = () => {
        for (const [cast, actor] of borrowed) { if (actor.entity.destroyed) continue; if (brought.has(cast)) folk.dismiss(actor); else folk.release(actor, { post: 'keep' }); }
        borrowed.clear(); brought.clear();
        if (hidden) showHer(true);
        holding = false; camera.follow(her.entity, { smoothing: .12 }); camera.setView({ zoom: zoom() });
        view = blank(); ui.setValue('scene', view);
        if (ui.isOpen('scene')) ui.close('scene');
        line = null; picked = null; markerOwner = null;
    };
    // A scene that ends leaves her where it took her; one that is stopped part way takes her back to where it began.
    let home = null, travelling = null;
    scenes.on('ended', ({ id }) => {
        wrapUp();
        for (const { name, data } of told.splice(0)) for (const fn of [...(listeners.get(name) ?? [])]) fn({ scene: id, data });
    });
    scenes.on('stopped', () => {
        told.length = 0;
        wrapUp();
        const back = home; home = null;
        // A map the scene was still loading lands first, then she goes back.
        Promise.resolve(travelling).then(() => {
            if (!back?.map || engine.active_level?.level_id === back.map) return;
            return Promise.resolve(travel(back.map)).then(ok => { if (ok !== false && back.at) herActor.place(back.at, null); });
        }).catch(error => console.error(error));
    });

    // The screen's taps: a tap anywhere goes on; a choice is picked; Skip, tapped twice, skips.
    ui.on('scene_tap', () => { tapped = true; });
    ui.on('scene_pick', ({ data }) => { const i = Number(data?.index); if (Number.isInteger(i) && picked === null) picked = i; });
    ui.on('scene_skip', () => {
        if (!scenes.playing) return;
        if (skipArmed > 0) { skipArmed = 0; set('skip_armed', false); set('skip_text', 'SKIP'); scenes.skip(); return; }
        skipArmed = 2.5; set('skip_armed', true); set('skip_text', 'TAP AGAIN TO SKIP');
    });
    // The scene list (pause → Scenes): any scene, played from its start with its world readied.
    const showList = () => ui.setValue('scene_list', scenes.list().map(s => ({ ...s, mark: s.played ? 'seen' : '' })));
    ui.on('scene_jump', ({ data }) => { if (data?.id && !scenes.playing) { scenes.play(data.id, { jump: true }); } });
    ui.on('open', ({ screen }) => { if (screen === 'pause.scenes') showList(); });

    for (const [id, record] of scenesOf(assets)) scenes.define(id, record);
    const missing = scenes.missingVerbs();
    if (missing.length) throw new Error(`the scenes use verbs the stage lacks: ${missing.join(', ')}`);
    showList();

    return {
        scenes,
        get playing() { return scenes.playing; },
        /** While true the scene has the camera: the game's own camera work waits. */
        get holdsCamera() { return !!scenes.playing && holding; },
        /** While true the player's controls are the scene's: she does not walk by the stick. */
        get holdsControls() { return !!scenes.playing; },
        tap() { tapped = true; },
        pick(i) { if (picked === null) picked = i; },
        skip() { return scenes.skip(); },
        list: () => scenes.list(),
        on(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); return () => listeners.get(name).delete(fn); },
        get line() { return line; }
    };
}
