// ===== LV0 BASEMENT =====
// AUDIO RECORDS: what a sound, a room's reverb, a footstep table and a map's audio look like as data, and the checks
// that read them. A sound is a list of steps (a tone, a burst of noise, a file) as a drawing is a list of shapes: no
// game writes Web Audio code to add a shot, a footstep or a door. The Directory checks library entries with these.

/** The mix's channels, each into the master: dialogue (voices, which lower the music), music, sfx (the world). */
export const CHANNELS = Object.freeze(['dialogue', 'music', 'sfx']);
export const WAVES = Object.freeze(['sine', 'square', 'sawtooth', 'triangle']);
export const NOISES = Object.freeze(['white', 'pink', 'brown']);
export const FILTERS = Object.freeze(['lowpass', 'highpass', 'bandpass', 'notch', 'allpass', 'peaking', 'lowshelf', 'highshelf']);

/**
 * A sound's fields and their defaults.
 * - channel: which channel it plays on.
 * - steps: what it is made of, each starting `at` seconds in:
 *   - `{shape: 'tone', wave, from (Hz), to? (Hz it glides to), glide? (s), filter?, amp, attack?, decay, at?}`
 *   - `{shape: 'noise', color, filter: [type, Hz, Q?, gain?], sweep?: [Hz, s] (the filter glides there), amp, attack?, decay, rate?, at?}`
 *   - `{shape: 'file', file, amp?, rate?, loop?, at?}`: a recorded sound, by the file name the game's loader knows.
 * - volume: its level (0..4).
 * - voices: how many may ring at once; another one asked for while they ring is not played.
 * - length: seconds one rings for the voice count (default: its longest step).
 * - reach: world units it carries when placed (`at`): full beside the listener, silent at `reach`.
 * - vary: how much each play's pitch and level wander (0..0.5): repeated steps and shots never sound looped.
 * - dry: true plays it beside the ear, out of the room's reverb (a menu blip, a phone).
 */
export const SOUND = Object.freeze({ channel: 'sfx', steps: Object.freeze([]), volume: 1, voices: 6, length: null, reach: 600, vary: 0, dry: false });
/** A reverb's fields: `decay` s to die away (60 dB), `predelay` ms before the tail, `damp` Hz the highs fall to, `wet` its level, and `echo` s between echoes off a far wall with their `feedback` and `echo_level`. */
export const REVERB = Object.freeze({ decay: 1, predelay: 10, damp: 6000, wet: .15, echo: 0, feedback: 0, echo_level: 0 });

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v), fail = (where, message) => { throw new TypeError(`${where}: ${message}`); };
const number = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const only = (record, keys, where) => { for (const k of Object.keys(record)) if (!keys.includes(k)) fail(where, `unknown field ${k} (one of ${keys.join(', ')})`); };
const STEP_FIELDS = { tone: ['shape', 'wave', 'from', 'to', 'glide', 'filter', 'amp', 'attack', 'decay', 'at'], noise: ['shape', 'color', 'filter', 'sweep', 'amp', 'attack', 'decay', 'rate', 'at'], file: ['shape', 'file', 'amp', 'rate', 'loop', 'at'] };

function readFilter(filter, where) {
    if (!Array.isArray(filter) || !FILTERS.includes(filter[0]) || !number(filter[1], 10, 24000) || filter.length > 4 || (filter[2] !== undefined && !number(filter[2], .0001, 100)) || (filter[3] !== undefined && !number(filter[3], -40, 40))) fail(where, `a filter is [${FILTERS.join(' | ')}, Hz, Q?, gain dB?]`);
    return Object.freeze([...filter]);
}
function readStep(step, where) {
    if (!plain(step) || !Object.hasOwn(STEP_FIELDS, step.shape)) fail(where, `a step is a tone, noise or file ({shape: ${Object.keys(STEP_FIELDS).join(' | ')}})`);
    only(step, STEP_FIELDS[step.shape], where);
    const out = { at: 0, ...step };
    if (!number(out.at, 0, 30)) fail(where, 'at is seconds (0..30)');
    if (step.shape === 'file') {
        if (typeof out.file !== 'string' || !out.file) fail(where, 'a file step names its file');
        out.amp ??= 1; out.rate ??= 1; out.loop = !!out.loop;
        if (!number(out.amp, 0, 4) || !number(out.rate, .05, 8)) fail(where, 'amp is 0..4 and rate .05..8');
        return Object.freeze(out);
    }
    if (!number(out.amp, 0, 4)) fail(where, 'amp is its peak level (0..4)');
    out.attack ??= .003;
    if (!number(out.attack, 0, 10) || !number(out.decay, .001, 30)) fail(where, 'attack and decay are seconds (decay from .001)');
    if (step.shape === 'tone') {
        if (!WAVES.includes(out.wave)) fail(where, `wave is one of ${WAVES.join(', ')}`);
        if (!number(out.from, 1, 24000) || (out.to !== undefined && !number(out.to, 1, 24000))) fail(where, 'from and to are Hz');
        out.glide ??= out.decay;
        if (out.filter !== undefined) out.filter = readFilter(out.filter, `${where}.filter`);
        if (!number(out.glide, 0, 30)) fail(where, 'glide is seconds');
        return Object.freeze(out);
    }
    if (!NOISES.includes(out.color)) fail(where, `color is one of ${NOISES.join(', ')}`);
    out.filter = readFilter(out.filter, `${where}.filter`);
    if (out.sweep !== undefined && !(Array.isArray(out.sweep) && out.sweep.length === 2 && number(out.sweep[0], 10, 24000) && number(out.sweep[1], .001, 30))) fail(where, 'sweep is [Hz, seconds]');
    out.rate ??= 1;
    if (!number(out.rate, .05, 8)) fail(where, 'rate is .05..8');
    return Object.freeze(out);
}
const stepLength = step => step.at + (step.shape === 'file' ? 0 : step.attack + step.decay);

/** A sound record checked and filled in from SOUND's defaults. Unknown fields are refused. */
export function readSound(record, where = 'sound') {
    if (!plain(record)) fail(where, `a sound is {${Object.keys(SOUND).join(', ')}}`);
    const { kind, ...fields } = record;
    only(fields, Object.keys(SOUND), where);
    const out = { ...SOUND, ...fields };
    if (!CHANNELS.includes(out.channel)) fail(where, `channel is one of ${CHANNELS.join(', ')}`);
    if (!Array.isArray(out.steps) || !out.steps.length) fail(where, 'a sound has steps');
    const steps = Object.freeze(out.steps.map((s, i) => readStep(s, `${where}.steps[${i}]`)));
    if (!number(out.volume, 0, 4) || !(Number.isInteger(out.voices) && out.voices >= 1 && out.voices <= 64)) fail(where, 'volume is 0..4 and voices a whole number 1..64');
    if (out.length !== null && !number(out.length, .001, 600)) fail(where, 'length is seconds');
    if (!number(out.reach, 1, 1e6) || !number(out.vary, 0, .5) || typeof out.dry !== 'boolean') fail(where, 'reach is world units, vary 0..0.5 and dry true or false');
    const loops = steps.some(s => s.shape === 'file' && s.loop);
    return Object.freeze({ ...out, steps, length: out.length ?? (loops ? Infinity : Math.max(...steps.map(stepLength))) });
}

/**
 * A hum's fields and their defaults: a sound held for as long as it is wanted (a motor, a machine, the wind), whose
 * pitch, level and brightness change while it plays (audioSystem.holdSound).
 * - channel, volume, reach, dry: as a sound's.
 * - root: its pitch in Hz at `pitch` 1; every voice sounds at a ratio of it.
 * - filter: [type, Hz, Q?, gain?] over the whole bank (null for none).
 * - glide: seconds a change of pitch or brightness takes to settle (about a third of the way in `glide`).
 * - swell / fade: seconds it takes to come in when it starts, and to die away when it stops.
 * - voices: what it is made of, each `{wave, ratio, amp, detune? (cents), wobble? [Hz, cents] (a slow chorus on the
 *   pitch), filter? [type, Hz, Q?], open? (Hz the filter opens by at `open` 1), from? (0..1: silent until `lift`
 *   reaches it, then rising to `amp` at `lift` 1), judder? [Hz, 0..1] (it catches and lets go: its level shakes that
 *   often, by that share, faster as the pitch rises)}`. A `wave` of white, pink or brown is noise, played at `ratio`
 *   times its own speed (a scrape, the wind).
 */
export const HUM = Object.freeze({ channel: 'sfx', root: 60, volume: 1, reach: 600, dry: false, filter: null, glide: .12, swell: .2, fade: .27, voices: Object.freeze([]) });
const HUM_VOICE = ['wave', 'ratio', 'amp', 'detune', 'wobble', 'filter', 'open', 'from', 'judder'];
const HUM_NOISE = ['white', 'pink', 'brown'];
/** A hum record checked and filled in from HUM's defaults. Unknown fields are refused. */
export function readHum(record, where = 'hum') {
    if (!plain(record)) fail(where, `a hum is {${Object.keys(HUM).join(', ')}}`);
    const { kind, ...fields } = record;
    only(fields, Object.keys(HUM), where);
    const out = { ...HUM, ...fields };
    if (!CHANNELS.includes(out.channel)) fail(where, `channel is one of ${CHANNELS.join(', ')}`);
    if (!number(out.root, 1, 24000) || !number(out.volume, 0, 4) || !number(out.reach, 1, 1e6) || typeof out.dry !== 'boolean') fail(where, 'root is Hz, volume 0..4, reach world units and dry true or false');
    if (!number(out.glide, 0, 10) || !number(out.swell, 0, 10) || !number(out.fade, 0, 10)) fail(where, 'glide, swell and fade are seconds (0..10)');
    const filter = out.filter === null ? null : readFilter(out.filter, `${where}.filter`);
    if (!Array.isArray(out.voices) || !out.voices.length || out.voices.length > 16) fail(where, 'a hum has 1..16 voices');
    const voices = Object.freeze(out.voices.map((v, i) => {
        const at = `${where}.voices[${i}]`;
        if (!plain(v)) fail(at, `a voice is {${HUM_VOICE.join(', ')}}`);
        only(v, HUM_VOICE, at);
        if (!WAVES.includes(v.wave) && !HUM_NOISE.includes(v.wave)) fail(at, `wave is one of ${[...WAVES, ...HUM_NOISE].join(', ')}`);
        if (!number(v.ratio, .01, 64) || !number(v.amp, 0, 4)) fail(at, 'ratio is .01..64 of the root and amp 0..4');
        const voice = { detune: 0, wobble: null, filter: null, open: 0, from: null, judder: null, ...v };
        if (!number(voice.detune, -1200, 1200) || !number(voice.open, 0, 24000) || (voice.from !== null && !number(voice.from, 0, .999))) fail(at, 'detune is cents, open Hz and from 0..0.999');
        if (voice.wobble !== null && !(Array.isArray(voice.wobble) && voice.wobble.length === 2 && number(voice.wobble[0], .001, 40) && number(voice.wobble[1], 0, 1200))) fail(at, 'wobble is [Hz, cents]');
        if (voice.judder !== null && !(Array.isArray(voice.judder) && voice.judder.length === 2 && number(voice.judder[0], .01, 200) && number(voice.judder[1], 0, 1))) fail(at, 'judder is [Hz, 0..1]');
        if (voice.filter !== null) voice.filter = readFilter(voice.filter, `${at}.filter`);
        return Object.freeze(voice);
    }));
    return Object.freeze({ ...out, filter, voices });
}
/** How loud a hum's voice is at `lift` (0..1): its amp, or, with a `from`, nothing until `lift` reaches it, then rising to its amp at 1. */
export const humVoiceLevel = (voice, lift) => voice.from === null ? voice.amp : voice.amp * Math.min(1, Math.max(0, (lift - voice.from) / (1 - voice.from)));

/** A reverb record checked and filled in from REVERB's defaults. */
export function readReverb(record, where = 'reverb') {
    if (!plain(record)) fail(where, `a reverb is {${Object.keys(REVERB).join(', ')}}`);
    const { kind, ...fields } = record;
    only(fields, Object.keys(REVERB), where);
    const out = { ...REVERB, ...fields };
    if (!number(out.decay, .05, 12) || !number(out.predelay, 0, 2000) || !number(out.damp, 100, 20000) || !number(out.wet, 0, 2)) fail(where, 'decay is .05..12 s, predelay 0..2000 ms, damp 100..20000 Hz, wet 0..2');
    if (!number(out.echo, 0, 4) || !number(out.feedback, 0, .9) || !number(out.echo_level, 0, 2)) fail(where, 'echo is 0..4 s, feedback 0..0.9, echo_level 0..2');
    return Object.freeze(out);
}

/**
 * A footstep table: which sound each floor makes, and each shoe on it.
 * `{floors: {<floor>: {sound, soft?}}, shoes?: {<shoe>: sound}, shoe?: <shoe worn when a walker names none>, volume?}`.
 * `soft` (0..1, default 1) is how much of a shoe's own sound a floor lets through (carpet hushes a heel's click).
 */
export function readFootsteps(record, where = 'footsteps') {
    if (!plain(record)) fail(where, 'a footstep table is {floors, shoes?, shoe?, volume?}');
    const { kind, ...fields } = record;
    only(fields, ['floors', 'shoes', 'shoe', 'volume'], where);
    if (!plain(fields.floors) || !Object.keys(fields.floors).length) fail(where, 'floors is {<floor>: {sound, soft?}}');
    const floors = Object.fromEntries(Object.entries(fields.floors).map(([name, f]) => {
        if (!plain(f) || typeof f.sound !== 'string' || (f.soft !== undefined && !number(f.soft, 0, 1))) fail(`${where}.floors.${name}`, 'is {sound, soft? (0..1)}');
        only(f, ['sound', 'soft'], `${where}.floors.${name}`);
        return [name, Object.freeze({ sound: f.sound, soft: f.soft ?? 1 })];
    }));
    const shoes = fields.shoes ?? {};
    if (!plain(shoes) || Object.values(shoes).some(s => typeof s !== 'string')) fail(where, 'shoes is {<shoe>: sound}');
    if (fields.shoe !== undefined && !Object.hasOwn(shoes, fields.shoe)) fail(where, 'shoe names one of the shoes');
    const volume = fields.volume ?? 1;
    if (!number(volume, 0, 4)) fail(where, 'volume is 0..4');
    return Object.freeze({ floors: Object.freeze(floors), shoes: Object.freeze({ ...shoes }), shoe: fields.shoe ?? null, volume });
}

const AREA = v => plain(v) && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(v[k])) && v.w > 0 && v.h > 0;
/**
 * A map's audio, its `audio` section: `{reverb?, rooms?: {<room>: {reverb?, floor?}}, floor?, floors?: [{x, y, w, h, floor}],
 * footsteps?, doors?: {<door type>: {open, shut}}, music?: [{track, room?, area?, fade?, volume?, lowpass?, bpm?, beat0?}]}`.
 * `doors` names the sounds the map's doors of each type (`sliding`, `plain`) make as they start to open and to shut.
 * Reverbs, the footstep table, sounds and tracks are names the game's data knows (a resource id, a file). A track with no `area` plays over the whole map;
 * one with an `area` rises over `fade` world units as the listener comes up to it. A track's `room` is where its
 * speakers are: from anywhere else it is heard through the doors between.
 */
export function readMapAudio(record, where = 'audio') {
    if (!plain(record)) fail(where, 'a map\'s audio is {reverb?, rooms?, floor?, floors?, footsteps?, doors?, music?, roof?}');
    if (record.roof !== undefined && !number(record.roof, 0, 1)) fail(where, 'roof is how much the weather drums on it (0..1)');
    only(record, ['reverb', 'rooms', 'floor', 'floors', 'footsteps', 'doors', 'music', 'roof'], where);
    const text = (v, w) => { if (v !== undefined && (typeof v !== 'string' || !v)) fail(w, 'is a name'); return v ?? null; };
    const rooms = record.rooms ?? {};
    if (!plain(rooms)) fail(where, 'rooms is {<room>: {reverb?, floor?}}');
    for (const [id, r] of Object.entries(rooms)) { if (!plain(r)) fail(`${where}.rooms.${id}`, 'is {reverb?, floor?}'); only(r, ['reverb', 'floor'], `${where}.rooms.${id}`); text(r.reverb, `${where}.rooms.${id}.reverb`); text(r.floor, `${where}.rooms.${id}.floor`); }
    const floors = record.floors ?? [];
    if (!Array.isArray(floors)) fail(where, 'floors is [{x, y, w, h, floor}]');
    floors.forEach((f, i) => { if (!AREA(f) || typeof f.floor !== 'string') fail(`${where}.floors[${i}]`, 'is {x, y, w, h, floor}'); only(f, ['x', 'y', 'w', 'h', 'floor'], `${where}.floors[${i}]`); });
    const doors = record.doors ?? {};
    if (!plain(doors)) fail(where, 'doors is {<door type>: {open, shut}}');
    for (const [type, d] of Object.entries(doors)) { if (!plain(d) || !['open', 'shut'].every(k => typeof d[k] === 'string' && d[k])) fail(`${where}.doors.${type}`, 'is {open, shut}, each a sound'); only(d, ['open', 'shut'], `${where}.doors.${type}`); }
    const music = record.music ?? [];
    if (!Array.isArray(music)) fail(where, 'music is a list of tracks');
    const tracks = music.map((m, i) => {
        const at = `${where}.music[${i}]`;
        if (!plain(m) || typeof m.track !== 'string' || !m.track) fail(at, 'names its track');
        only(m, ['track', 'room', 'area', 'fade', 'volume', 'lowpass', 'bpm', 'beat0'], at);
        if (m.area !== undefined && !AREA(m.area)) fail(at, 'area is {x, y, w, h}');
        const out = { room: null, area: null, fade: 500, volume: .5, lowpass: null, bpm: null, beat0: 0, ...m };
        if (!number(out.fade, 1, 1e6) || !number(out.volume, 0, 4) || (out.lowpass !== null && !number(out.lowpass, 20, 24000)) || (out.bpm !== null && !number(out.bpm, 1, 999)) || !number(out.beat0, 0, 600)) fail(at, 'fade is world units, volume 0..4, lowpass Hz, bpm and beat0 numbers');
        return Object.freeze(out);
    });
    return Object.freeze({ reverb: text(record.reverb, `${where}.reverb`), rooms: Object.freeze(structuredClone(rooms)), floor: text(record.floor, `${where}.floor`),
        floors: Object.freeze(floors.map(f => Object.freeze({ ...f }))), footsteps: text(record.footsteps, `${where}.footsteps`), doors: Object.freeze(structuredClone(doors)), music: Object.freeze(tracks), roof: record.roof ?? 0 });
}
