// ===== LV0 BASEMENT =====
// SCENES: a story's scenes as data, played one fixed step at a time on the game's clock.
// A scene is a record with a list of steps. A step is either one of the player's own (wait, branch, choose, jump,
// set a flag, run steps side by side) or a verb the game defines by name (say a line, walk someone somewhere, move
// the camera). A verb hands back a waitable, `{done(), value?, updateState?(seconds), finish?()}`, and the scene
// waits on it; the Lobby steps the player, so a scene pauses with the game and plays the same every time.
// Skipping runs what is left of the scene at once, every verb told to leave its end state, and stops at a choice,
// so a skipped scene leaves the story exactly where playing it would. Nothing here names a game or a verb of one.
import { storyFlags, flagName } from './flags.mjs';

/** The player's own step keys. Any other first key of a step names a verb. */
export const SCENE_CONTROLS = Object.freeze(['wait', 'wait_until', 'together', 'if', 'choose', 'label', 'go', 'set', 'add', 'play', 'end']);
/** Keys any step may carry besides its verb: `when` (run it only if true), `background` (do not wait for it), `note`. */
export const SCENE_MODIFIERS = Object.freeze(['when', 'background', 'note']);
export const SCENE_STATE = Object.freeze({ IDLE: 'idle', SETTING_UP: 'setting_up', PLAYING: 'playing', SKIPPING: 'skipping' });
/** The most steps one thread may take in one fixed step without waiting (a `go` round a loop with no wait in it). */
export const SCENE_STEP_LIMIT = 10000;

const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const fail = (where, text) => { throw new TypeError(`${where}: ${text}`); };
const verbOf = step => Object.keys(step).find(key => !SCENE_MODIFIERS.includes(key));

/** Throws unless `condition` is one: a flag's name (`"met_client"`, `"!met_client"`), `{flag, is | at_least | below | set}`,
 *  `{not}`, `{all: [...]}`, `{any: [...]}`, or a test the game names (its first key). Returns it. */
export function readCondition(condition, where = 'condition') {
    if (typeof condition === 'string') { flagName(condition.replace(/^!/, ''), where); return condition; }
    if (typeof condition === 'boolean') return condition;
    if (!plain(condition)) fail(where, 'a condition is a flag\'s name or an object');
    if ('flag' in condition) {
        flagName(condition.flag, where);
        for (const key of Object.keys(condition)) if (!['flag', 'is', 'at_least', 'below', 'set'].includes(key)) fail(where, `a flag test takes is, at_least, below or set, not ${key}`);
        for (const key of ['at_least', 'below']) if (key in condition && typeof condition[key] !== 'number') fail(where, `${key} is a number`);
        return condition;
    }
    if ('not' in condition) return readCondition(condition.not, `${where}.not`), condition;
    for (const key of ['all', 'any']) if (key in condition) {
        if (!Array.isArray(condition[key])) fail(where, `${key} is a list of conditions`);
        condition[key].forEach((c, i) => readCondition(c, `${where}.${key}[${i}]`));
        return condition;
    }
    if (!Object.keys(condition).length) fail(where, 'an empty condition');
    return condition;
}

function readSteps(steps, where) {
    if (!Array.isArray(steps)) fail(where, 'steps are a list');
    steps.forEach((step, i) => readStep(step, `${where}[${i}]`));
    return steps;
}
function readStep(step, where) {
    if (!plain(step)) fail(where, 'a step is an object');
    const verb = verbOf(step);
    if (verb === undefined) { if (Object.keys(step).length === 1 && typeof step.note === 'string') return step; fail(where, 'a step names what it does'); }
    if ('when' in step) readCondition(step.when, `${where}.when`);
    if ('background' in step && typeof step.background !== 'boolean') fail(where, 'background is true or false');
    switch (verb) {
        case 'wait': if (!(typeof step.wait === 'number' && step.wait >= 0)) fail(where, 'wait is a number of seconds'); break;
        case 'wait_until': readCondition(step.wait_until, `${where}.wait_until`); break;
        case 'together': if (!Array.isArray(step.together)) fail(where, 'together is a list of steps or of lists of steps');
            step.together.forEach((track, i) => Array.isArray(track) ? readSteps(track, `${where}.together[${i}]`) : readStep(track, `${where}.together[${i}]`)); break;
        case 'if': readCondition(step.if, `${where}.if`); readSteps(step.then ?? [], `${where}.then`); readSteps(step.else ?? [], `${where}.else`); break;
        case 'choose': if (!Array.isArray(step.choose) || !step.choose.length) fail(where, 'choose is a list of options');
            step.choose.forEach((option, i) => {
                if (!plain(option) || typeof option.text !== 'string') fail(`${where}.choose[${i}]`, 'an option has its text');
                if ('when' in option) readCondition(option.when, `${where}.choose[${i}].when`);
                readSteps(option.then ?? [], `${where}.choose[${i}].then`);
            }); break;
        case 'label': case 'go': case 'play': if (typeof step[verb] !== 'string' || !step[verb]) fail(where, `${verb} names a ${verb === 'play' ? 'scene' : 'label'}`); break;
        case 'set': case 'add': if (!plain(step[verb])) fail(where, `${verb} is an object of flags`);
            for (const [name, value] of Object.entries(step[verb])) { flagName(name, `${where}.${verb}`); if (verb === 'add' && typeof value !== 'number') fail(where, 'add takes numbers'); } break;
        case 'end': break;
        default: if (!/^[a-z][a-z0-9_]*$/.test(verb)) fail(where, `a verb is named in lowercase, not ${verb}`);
    }
    return step;
}

/** Throws unless `record` is a scene: `{name?, group?, steps, flag?, start_when?, once?, skippable?, setup?}`. Returns it. */
export function readScene(record, where = 'scene') {
    if (!plain(record)) fail(where, 'a scene is an object');
    readSteps(record.steps, `${where}.steps`);
    for (const key of ['name', 'group']) if (key in record && typeof record[key] !== 'string') fail(where, `${key} is a text`);
    if ('flag' in record) flagName(record.flag, `${where}.flag`);
    if ('start_when' in record) readCondition(record.start_when, `${where}.start_when`);
    for (const key of ['once', 'skippable']) if (key in record && typeof record[key] !== 'boolean') fail(where, `${key} is true or false`);
    if ('setup' in record) {
        if (!plain(record.setup)) fail(where, 'setup is an object');
        if ('flags' in record.setup) { if (!plain(record.setup.flags)) fail(where, 'setup.flags is an object of flags'); for (const name of Object.keys(record.setup.flags)) flagName(name, `${where}.setup.flags`); }
    }
    const labels = record.steps.filter(s => verbOf(s) === 'label').map(s => s.label);
    if (new Set(labels).size !== labels.length) fail(where, 'a label is used twice');
    const jumps = []; const walk = steps => { for (const s of steps ?? []) { if (!plain(s)) continue; if (verbOf(s) === 'go') jumps.push(s.go); walk(s.then); walk(s.else); for (const o of s.choose ?? []) walk(o.then); for (const t of s.together ?? []) walk(Array.isArray(t) ? t : [t]); } };
    walk(record.steps);
    for (const label of jumps) if (!labels.includes(label)) fail(where, `go names the label ${label}, which is not among the scene's own steps`);
    return record;
}

/** Every verb a scene's steps use (with the scenes it plays), so a game can check it defines them all. */
export function sceneVerbs(record) {
    const verbs = new Set();
    const walk = steps => { for (const s of steps ?? []) { const v = verbOf(s); if (v !== undefined && !SCENE_CONTROLS.includes(v)) verbs.add(v); walk(s.then); walk(s.else); for (const o of s.choose ?? []) walk(o.then); for (const t of s.together ?? []) walk(Array.isArray(t) ? t : [t]); } };
    walk(record.steps);
    return [...verbs];
}

const DONE = Object.freeze({ done: () => true });

/**
 * The scene player. The engine holds one as `engine.scenes` and steps it before physics each fixed step.
 *   define(id, record), defineVerb(name, fn), defineCondition(name, fn), setSetup(fn), play(id, {jump, data}), skip(), stop()
 * A verb is `fn(step, run)`: `step` is the step's record, `run` is `{instant, scene, data, flags, time}`. It returns nothing
 * (done at once) or a waitable. Asked with `instant` (a skip) it leaves its end state at once; a waitable that cannot be
 * hurried (a map loading) says `must_wait: true`, and a skip waits for it.
 */
export class sceneSystem {
    #scenes = new Map(); #verbs = new Map(); #conditions = new Map(); #listeners = new Map();
    #setup = null; #flags; #trigger_every; #since_trigger = 0; #time = 0;
    #current = null;   // {id, record, data, threads: [], main, snapshot, state, jump}

    constructor({ flags = new storyFlags(), trigger_every = .25 } = {}) {
        this.#flags = flags; this.#trigger_every = trigger_every;
    }
    /** The story's flags (`storyFlags`). */
    get flags() { return this.#flags; }
    /** The scene playing (its id), or null. */
    get playing() { return this.#current?.id ?? null; }
    get state() { return this.#current?.state ?? SCENE_STATE.IDLE; }
    /** Seconds of play the player has been stepped for. */
    get time() { return this.#time; }

    /** Adds (or replaces) a scene from its record, checked by `readScene`. */
    define(id, record) { if (typeof id !== 'string' || !id) throw new TypeError('a scene has an id'); this.#scenes.set(id, readScene(record, `scene ${id}`)); return this; }
    /** The scenes, `[{id, name, group, flag, played}]` in the order they were defined. */
    list() { return [...this.#scenes].map(([id, r]) => ({ id, name: r.name ?? id, group: r.group ?? null, flag: this.#doneFlag(id), played: this.#flags.is(this.#doneFlag(id)) })); }
    get(id) { return this.#scenes.get(id) ?? null; }
    has(id) { return this.#scenes.has(id); }
    /** Every verb the defined scenes use that has no definition. */
    missingVerbs() { const out = new Set(); for (const r of this.#scenes.values()) for (const v of sceneVerbs(r)) if (!this.#verbs.has(v)) out.add(v); return [...out]; }

    defineVerb(name, fn) { if (!/^[a-z][a-z0-9_]*$/.test(name) || (SCENE_CONTROLS.includes(name) && name !== 'choose') || SCENE_MODIFIERS.includes(name)) throw new TypeError(`a verb cannot be named ${name}`); if (typeof fn !== 'function') throw new TypeError(`verb ${name} is a function`); this.#verbs.set(name, fn); return this; }
    /** Several verbs at once: `{say(step, run) {...}, move(step, run) {...}}`. */
    defineVerbs(verbs) { for (const [name, fn] of Object.entries(verbs)) this.defineVerb(name, fn); return this; }
    /** A test conditions may name: `{near: {...}}` runs `fn(condition, run)`, which says true or false. */
    defineCondition(name, fn) { if (['flag', 'not', 'all', 'any'].includes(name)) throw new TypeError(`${name} is the player's own test`); this.#conditions.set(name, fn); return this; }
    /** What readies the world for a scene played with `jump` (its `setup`: a map, who stands where): `fn(setup, run)` returns a waitable. */
    setSetup(fn) { this.#setup = fn; return this; }

    /** Whether `condition` holds now. */
    test(condition, run = null) {
        if (typeof condition === 'boolean') return condition;
        if (typeof condition === 'string') return condition[0] === '!' ? !this.#flags.is(condition.slice(1)) : this.#flags.is(condition);
        if ('flag' in condition) {
            const v = this.#flags.get(condition.flag);
            if ('set' in condition) return (v !== undefined) === !!condition.set;
            if ('is' in condition) return v === condition.is;
            if ('at_least' in condition) return (typeof v === 'number' ? v : 0) >= condition.at_least;
            if ('below' in condition) return (typeof v === 'number' ? v : 0) < condition.below;
            return !!v;
        }
        if ('not' in condition) return !this.test(condition.not, run);
        if ('all' in condition) return condition.all.every(c => this.test(c, run));
        if ('any' in condition) return condition.any.some(c => this.test(c, run));
        const name = Object.keys(condition)[0], fn = this.#conditions.get(name);
        if (!fn) throw new Error(`a scene asks the test ${name}, which the game has not defined`);
        return !!fn(condition, run ?? this.#run(null));
    }

    /**
     * Plays a scene. `jump: true` readies the world first (the scene's `setup`, through `setSetup`), for a scene list
     * that plays any scene; `data` reaches every verb as `run.data` (who started it). Returns false while another plays.
     */
    play(id, { jump = false, data = null } = {}) {
        const record = this.#scenes.get(id);
        if (!record) throw new Error(`there is no scene ${id}`);
        if (this.#current) return false;
        const scene = this.#current = { id, record, data, threads: [], main: null, snapshot: this.#flags.all(), state: SCENE_STATE.PLAYING, jump, skipping: false };
        if (jump && record.setup?.flags) for (const [name, value] of Object.entries(record.setup.flags)) this.#flags.set(name, value);
        scene.main = this.#thread(record.steps, null);
        if (jump && record.setup) {
            if (!this.#setup) throw new Error('a scene with a setup was played with jump, but the game gave no setup');
            scene.state = SCENE_STATE.SETTING_UP;
            scene.main.wait = this.#setup(record.setup, this.#run(scene)) ?? DONE;
        }
        this.#emit('started', { id, record, jump, data });
        return true;
    }
    /** Runs what is left of the scene at once, as playing it would leave things, up to its next choice. False when it cannot be skipped. */
    skip() {
        const scene = this.#current;
        if (!scene || scene.record.skippable === false || scene.state === SCENE_STATE.SETTING_UP) return false;
        scene.skipping = true; scene.skipped = true; scene.state = SCENE_STATE.SKIPPING;
        this.#advanceAll(scene, 0);
        return true;
    }
    /** Abandons the scene where it is: no end state, its flag left unset. */
    stop() {
        const scene = this.#current; if (!scene) return false;
        this.#current = null;
        for (const t of scene.threads) t.wait?.cancel?.();
        this.#emit('stopped', { id: scene.id });
        return true;
    }

    /** The Lobby's call, before physics each fixed step. */
    updateState(seconds) {
        this.#time += seconds;
        const scene = this.#current;
        if (!scene) {
            this.#since_trigger += seconds;
            if (this.#since_trigger >= this.#trigger_every) { this.#since_trigger = 0; this.#trigger(); }
            return;
        }
        for (const t of [...scene.threads]) t.wait?.updateState?.(seconds);
        this.#advanceAll(scene, seconds);
    }

    /** The save's view of the flags: while a scene plays, the flags as they were when it began (it plays again from its start). */
    capture() { return this.#current ? { ...this.#current.snapshot } : this.#flags.all(); }
    /** Puts back saved flags, abandoning any scene that plays. */
    restore(flags) { this.stop(); this.#flags.restore(flags ?? {}); }

    on(event, fn) { if (!this.#listeners.has(event)) this.#listeners.set(event, new Set()); this.#listeners.get(event).add(fn); return () => this.#listeners.get(event)?.delete(fn); }

    #emit(event, payload) { for (const fn of [...(this.#listeners.get(event) ?? [])]) fn(payload); }
    #doneFlag(id) { return this.#scenes.get(id)?.flag ?? `seen.${id.toLowerCase().replace(/[^a-z0-9_.:-]/g, '_')}`; }
    #trigger() {
        for (const [id, record] of this.#scenes) {
            if (!record.start_when) continue;
            if (record.once !== false && this.#flags.is(this.#doneFlag(id))) continue;
            if (this.test(record.start_when)) { this.play(id); return; }
        }
    }
    #run(scene) {
        const player = this;
        return { get instant() { return !!scene?.skipping; }, scene: scene?.id ?? null, data: scene?.data ?? null, flags: this.#flags, get time() { return player.#time; }, test: c => this.test(c) };
    }
    #thread(steps, parent) {
        const t = { frames: [{ steps, i: 0, root: true }], wait: null, ended: false, parent, value: undefined };
        this.#current.threads.push(t);
        return t;
    }
    #advanceAll(scene, seconds) {
        // Each thread runs until it waits. A thread made this step (side by side, or in the background) runs too.
        let guard = 0;
        for (;;) {
            if (this.#current !== scene) return;
            let moved = false;
            for (const t of [...scene.threads]) { if (t.ended) continue; if (this.#advance(scene, t)) moved = true; }
            scene.threads = scene.threads.filter(t => !t.ended);
            if (scene.main.ended) return this.#finish(scene);
            if (!moved || ++guard > 64) return;
        }
    }
    /** Runs one thread until it waits or ends; true when it moved. */
    #advance(scene, t) {
        let moved = false;
        for (let n = 0; n < SCENE_STEP_LIMIT; n++) {
            if (this.#current !== scene) return moved;
            if (t.wait) {
                if (scene.skipping && !t.wait.done()) t.wait.finish?.();
                // A wait that cannot be hurried (a map loading) holds even a skip; the skip goes on once it is over.
                if (!t.wait.done() && (!scene.skipping || t.wait.must_wait)) return moved;
                t.value = t.wait.value; t.wait = null;
                if (scene.state === SCENE_STATE.SETTING_UP) scene.state = scene.skipping ? SCENE_STATE.SKIPPING : SCENE_STATE.PLAYING;
                if (t.after) { const after = t.after; t.after = null; after(t.value); }
                moved = true;
            }
            const frame = t.frames[t.frames.length - 1];
            if (!frame) { t.ended = true; return true; }
            if (frame.i >= frame.steps.length) { t.frames.pop(); frame.on_end?.(); moved = true; continue; }
            const step = frame.steps[frame.i++];
            moved = true;
            this.#step(scene, t, step);
        }
        throw new Error(`scene ${scene.id} took ${SCENE_STEP_LIMIT} steps without waiting (a go round a loop with no wait?)`);
    }
    #step(scene, t, step) {
        const run = this.#run(scene);
        if ('when' in step && !this.test(step.when, run)) return;
        if (step.background) { const { background, ...rest } = step; const child = this.#thread([rest], t); child.background = true; this.#advance(scene, child); return; }
        const verb = verbOf(step);
        if (verb === undefined) return;   // a note alone: what the scene's writer meant there
        switch (verb) {
            case 'wait': { const end = this.#time + step.wait; t.wait = scene.skipping ? DONE : { done: () => this.#time >= end - 1e-9 }; return; }
            case 'wait_until': t.wait = { done: () => this.test(step.wait_until, run) }; return;
            case 'together': {
                const kids = step.together.map(track => this.#thread(Array.isArray(track) ? track : [track], t));
                for (const kid of kids) this.#advance(scene, kid);
                t.wait = { done: () => kids.every(k => k.ended) }; return;
            }
            case 'if': t.frames.push({ steps: this.test(step.if, run) ? (step.then ?? []) : (step.else ?? []), i: 0 }); return;
            case 'choose': {
                const options = step.choose.filter(o => !('when' in o) || this.test(o.when, run));
                if (!options.length) return;
                // A skip stops at a choice: the player makes it, and the scene plays on from there.
                if (scene.skipping) { scene.skipping = false; scene.state = SCENE_STATE.PLAYING; }
                const fn = this.#verbs.get('choose');
                if (!fn) throw new Error('a scene offers a choice, but the game has not defined the verb choose');
                const { choose, when, ...rest } = step;
                t.wait = fn({ ...rest, choose: options.map(o => o.text), options }, this.#run(scene)) ?? { done: () => true, value: step.default ?? 0 };
                t.after = picked => { const option = options[Math.max(0, Math.min(options.length - 1, picked ?? step.default ?? 0))]; t.frames.push({ steps: option.then ?? [], i: 0 }); };
                return;
            }
            case 'label': return;
            case 'go': {
                const root = t.frames[0], at = root.steps.findIndex(s => verbOf(s) === 'label' && s.label === step.go);
                if (at < 0) throw new Error(`scene ${scene.id}: no label ${step.go} where this go runs`);
                t.frames.length = 1; root.i = at + 1; return;
            }
            case 'set': for (const [name, value] of Object.entries(step.set)) this.#flags.set(name, value); return;
            case 'add': for (const [name, value] of Object.entries(step.add)) this.#flags.add(name, value); return;
            case 'play': {
                const record = this.#scenes.get(step.play);
                if (!record) throw new Error(`scene ${scene.id} plays ${step.play}, which is not defined`);
                t.frames.push({ steps: record.steps, i: 0, on_end: () => this.#flags.set(this.#doneFlag(step.play), true) }); return;
            }
            case 'end': t.frames.length = 0; if (t !== scene.main) { scene.main.frames.length = 0; scene.main.wait = null; } return;
            default: {
                const fn = this.#verbs.get(verb);
                if (!fn) throw new Error(`scene ${scene.id} uses the verb ${verb}, which the game has not defined`);
                const wait = fn(step, run);
                if (wait && typeof wait.done === 'function') t.wait = wait;
            }
        }
    }
    #finish(scene) {
        // What runs in the background is finished too, at once, so the scene always leaves its end state.
        scene.skipping = true;
        for (let n = 0; n < 64 && scene.threads.some(t => !t.ended); n++) for (const t of [...scene.threads]) if (!t.ended) this.#advance(scene, t);
        this.#flags.set(this.#doneFlag(scene.id), true);
        this.#current = null;
        this.#emit('ended', { id: scene.id, skipped: !!scene.skipped, data: scene.data });
    }
}
