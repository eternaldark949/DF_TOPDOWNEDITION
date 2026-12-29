// ===== LV0 BASEMENT =====
// WEATHER SOUND: what a state of the weather sounds like, as data beside the particles it brings: a held hum (the bed
// of rain, the wind), louder and brighter the more of the state there is, whose level and brightness wander a little so
// it never sounds like one noise going round, and single sounds (drops) that land at chance moments round the listener.
// It makes no noise and keeps no clock: whoever has the audio system and the weather (a map level) steps it.

/**
 * A state's sound and its defaults.
 * - hum: the hum held while the state lasts (a `hum` record's id), or null for none.
 * - level: its level at the normal intensity (0..4); it goes with the square root of the weather's amount, so three
 *   times the rain is not three times as loud.
 * - open: how far its filters stand open at the normal intensity (0..1), wider as it comes down harder.
 * - drift: `{every: [s, s], level: 0..1, open: 0..1}`: every so many seconds it glides to a new level and brightness,
 *   each up to that share either side of its own.
 * - drops: `[{sound, rate, scatter}]`: a `sound` played `rate` times a second at the normal intensity (more as there is
 *   more of the state), at chance moments, each within `scatter` world units of the listener.
 * - indoors: what it sounds like from under a roof, through the windows: the same fields (its `drops` land on the glass),
 *   and `far` (0..1: the share of it heard in a room with a window but away from the glass) and `reach` (world units from
 *   the glass over which it rises from that to all of it). Null: not heard indoors.
 */
export const WEATHER_SOUND = Object.freeze({ hum: null, level: 1, open: .5, drift: Object.freeze({ every: Object.freeze([3, 7]), level: 0, open: 0 }), drops: Object.freeze([]), indoors: null });
/** What `indoors` has beside a sound's own fields, and their defaults. */
export const INDOORS = Object.freeze({ far: .4, reach: 420 });

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v), fail = (where, message) => { throw new TypeError(`${where}: ${message}`); };
const number = (v, min, max) => Number.isFinite(v) && v >= min && v <= max, id = v => typeof v === 'string' && !!v;
const only = (record, keys, where) => { if (!plain(record)) fail(where, `is {${keys.join(', ')}}`); for (const k of Object.keys(record)) if (!keys.includes(k)) fail(where, `unknown field ${k} (one of ${keys.join(', ')})`); };
/** A state's sound checked and filled in from the defaults. Unknown fields are refused. */
export function readWeatherSound(record, where = 'sound') {
    only(record, Object.keys(WEATHER_SOUND), where);
    const out = { ...WEATHER_SOUND, ...record };
    if (out.hum !== null && !id(out.hum)) fail(where, 'hum names a hum');
    if (!number(out.level, 0, 4) || !number(out.open, 0, 1)) fail(where, 'level is 0..4 and open 0..1');
    only(out.drift, ['every', 'level', 'open'], `${where}.drift`);
    const drift = { ...WEATHER_SOUND.drift, ...out.drift };
    if (!Array.isArray(drift.every) || drift.every.length !== 2 || !number(drift.every[0], .1, 600) || !number(drift.every[1], drift.every[0], 600)) fail(`${where}.drift`, 'every is [least, most] seconds (from .1)');
    if (!number(drift.level, 0, 1) || !number(drift.open, 0, 1)) fail(`${where}.drift`, 'level and open are 0..1');
    if (!Array.isArray(out.drops)) fail(where, 'drops is a list of {sound, rate, scatter?}');
    const drops = out.drops.map((d, i) => {
        const at = `${where}.drops[${i}]`; only(d, ['sound', 'rate', 'scatter'], at);
        const drop = { scatter: 300, ...d };
        if (!id(drop.sound)) fail(at, 'sound names a sound');
        if (!number(drop.rate, 0, 60) || !number(drop.scatter, 0, 1e5)) fail(at, 'rate is drops a second (0..60) and scatter world units');
        return Object.freeze(drop);
    });
    if (out.indoors !== null) {
        if (!plain(out.indoors)) fail(where, 'indoors is a sound of its own, with far and reach');
        const { far = INDOORS.far, reach = INDOORS.reach, ...rest } = out.indoors;
        if (Object.hasOwn(rest, 'indoors')) fail(`${where}.indoors`, 'has no indoors of its own');
        if (!number(far, 0, 1) || !number(reach, 1, 1e5)) fail(`${where}.indoors`, 'far is 0..1 and reach world units');
        out.indoors = Object.freeze({ ...readWeatherSound(rest, `${where}.indoors`), far, reach });
    }
    return Object.freeze({ ...out, drift: Object.freeze({ ...drift, every: Object.freeze([...drift.every]) }), drops: Object.freeze(drops) });
}

/** How many drops one step may play, so a slow frame never lands a handful at once. */
const MOST_AT_ONCE = 3;

/**
 * How much of what is outside the windows is heard at a point, and through which of them: `{share, panes: [{pane, weight}]}`.
 * `glass` is a map's windows (mapGlass), `openness(room)` how open the way is from the listener's room to that one (0 shut,
 * 1 open or the same room). The best window counts, not their sum: a room of many is no louder than beside one of them.
 */
export function heardThrough(glass, at, { far = INDOORS.far, reach = INDOORS.reach, openness = () => 1 } = {}) {
    let share = 0; const panes = [];
    for (const pane of glass) {
        const way = openness(pane.room); if (!(way > 0)) continue;
        const near = Math.max(0, 1 - Math.hypot(Math.max(pane.x - at[0], 0, at[0] - pane.x - pane.w), Math.max(pane.y - at[1], 0, at[1] - pane.y - pane.h)) / reach);
        share = Math.max(share, way * (far + (1 - far) * near * near));
        if (near > 0) panes.push({ pane, weight: way * near * Math.max(pane.w, pane.h) });
    }
    return { share, panes };
}

/** One state's sound as it plays, through `audio` (an audioSystem: holdSound and playSound). */
export class weatherSound {
    #audio; #record; #voice = null; #sent = 0; #share = 0; #level = 0; #open = 0; #turn = 0; #next; #seed;
    /** `seed` starts its own run of chance, so what it plays never shifts the game's. */
    constructor(audio, record, { seed = 987654321 } = {}) { this.#audio = audio; this.#record = record; this.#seed = seed; this.#next = record.drops.map(() => this.#gap()); }
    #random() { this.#seed = (this.#seed * 16807) % 2147483647; return this.#seed / 2147483647; }
    /** The wait for the next drop, in drops' worth of rain (1 on average): chance moments, never a beat. */
    #gap() { return -Math.log(Math.max(1e-6, this.#random())); }
    /** Whether its hum is held now. */
    get playing() { return !!this.#voice; }
    /**
     * Moves it on `seconds` with `amount` of its state (weather.amount) and the listener at `at`. `share` (0..1) is how much
     * of it is heard there: quieter and duller with less, and fewer drops. `panes` (heardThrough's) are the windows its
     * drops land on, in place of the ground round the listener.
     */
    updateState(seconds, { amount, at, share = 1, panes = null }) {
        const { hum, level, open, drift, drops } = this.#record;
        if (!(amount > .001 && share > .01)) return this.stop();
        if (hum) {
            this.#turn -= seconds;
            const turned = this.#turn <= 0;
            if (turned) {
                this.#turn = drift.every[0] + this.#random() * (drift.every[1] - drift.every[0]);
                this.#level = (this.#random() * 2 - 1) * drift.level; this.#open = (this.#random() * 2 - 1) * drift.open;
            }
            // (told only on a new turn or a change of weather: between them the hum glides by itself)
            if (!this.#voice || turned || Math.abs(amount - this.#sent) > .02 || Math.abs(share - this.#share) > .02) {
                const loud = Math.sqrt(amount), set = { volume: level * loud * share * (1 + this.#level), open: Math.min(1, open * loud * share * (1 + this.#open)) };
                this.#sent = amount; this.#share = share;
                if (this.#voice) this.#voice.set(set); else this.#voice = this.#audio.holdSound(hum, set);
            }
        }
        drops.forEach((drop, i) => {
            if (panes && !panes.length) return;
            this.#next[i] -= seconds * drop.rate * amount * share;
            for (let n = 0; this.#next[i] <= 0; n++) {
                if (n >= MOST_AT_ONCE) { this.#next[i] = this.#gap(); break; }
                this.#next[i] += this.#gap();
                if (panes) { this.#audio.playSound(drop.sound, { at: this.#onGlass(panes) }); continue; }
                const turn = this.#random() * Math.PI * 2, far = Math.sqrt(this.#random()) * drop.scatter;
                this.#audio.playSound(drop.sound, { at: [at[0] + Math.cos(turn) * far, at[1] + Math.sin(turn) * far] });
            }
        });
        return this;
    }
    /** A point on one of the panes, the nearer and wider ones more often. */
    #onGlass(panes) {
        let left = this.#random() * panes.reduce((sum, p) => sum + p.weight, 0), pick = panes[0].pane;
        for (const { pane, weight } of panes) { pick = pane; left -= weight; if (left <= 0) break; }
        return [pick.x + this.#random() * pick.w, pick.y + this.#random() * pick.h];
    }
    /** Lets the hum die away (over its own fade). */
    stop() { this.#voice?.stop(); this.#voice = null; this.#turn = 0; return this; }
}
