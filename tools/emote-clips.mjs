// THE EMOTES' CLIPS: writes src/game/data/libraries/emotes.json, the people's short emotes (a wave, a nod, a shrug...)
// and the poses they hold (arms crossed, hands on hips, leaning, sitting), from the poses below. Each is a function of
// time in seconds, sampled `per_second` times a second into keyframes, made big enough to read from above, as the
// dances are (tools/dance-clips.mjs, whose joint helpers these copy). A `once` emote plays through and ends; a `hold`
// loops, breathing a little, until it is stopped. Run: node tools/emote-clips.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), FILE = join(ROOT, 'src/game/data/libraries/emotes.json');
const TAU = Math.PI * 2, DOWN = -Math.PI / 2;
const ease = u => u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;
/** 0 → 1 → 0 over a clip of `d` seconds: in over `inn`, held, out over `out`. */
const env = (t, d, inn = .25, out = .3) => ease(t / inn) * ease((d - t) / out);

function arm(side, { sr, sp, er = 0, ep = 0, hr = 0, hp = 0 }) {
    const k = side === 'l' ? -1 : 1;
    return { ['shoulder_' + side]: { rotation: k * sr, pitch: sp }, ['elbow_' + side]: { rotation: k * er, pitch: ep }, ['hand_' + side]: { rotation: k * hr, pitch: hp } };
}
function leg(side, { out = 0, lift = 0, bend = 0 }) {
    const k = side === 'l' ? -1 : 1;
    return { ['hip_' + side]: { rotation: k * out, pitch: DOWN + lift }, ['knee_' + side]: { pitch: -bend }, ['foot_' + side]: { pitch: -DOWN - lift + bend, rotation: -k * out } };
}
const REST = { sr: .12, sp: -1.35, er: 0, ep: .1 };   // an arm hanging at the side
const ON_HIPS = { sr: 2.05, sp: -.8, er: -3, ep: 0, hp: 0 };
const CROSSED = { sr: .35, sp: -.5, er: -1.9, ep: .55, hp: .1 };
const stance = (wide = .1, bend = .06) => ({ ...leg('l', { out: wide, bend }), ...leg('r', { out: wide, bend }) });
const body = ({ x = 0, y = 0, turn = 0, pelvis_y = 0, pelvis_x = 0, pelvis_turn = 0, head_turn = 0, head_x = 0, scale = 1 }) => ({
    root: { rotation: 0, scale: [scale, scale] },
    torso: { position: [x, y], rotation: turn },
    pelvis: { position: [-1 + pelvis_x, pelvis_y], rotation: pelvis_turn },
    head: { position: [1 + head_x, 0], rotation: head_turn }
});
const mix = (a, b, u) => Object.fromEntries(Object.keys(a).map(k => [k, lerp(a[k], b[k] ?? 0, u)]));
const breathe = t => 1 + .012 * Math.sin(TAU * t / 2);

// Each emote: `kind` once or hold, its length in seconds, keys a second, its label and icon, and its pose at time t.
const EMOTES = {
    // The right hand up by her head, waved side to side three times, the head tipped toward it.
    wave: { kind: 'once', seconds: 1.8, per_second: 20, label: 'Wave', icon: '👋', pose: t => {
        const u = env(t, 1.8), s = Math.sin(TAU * 2 * t);
        return { ...body({ head_turn: .15 * u, turn: -.1 * u }), ...arm('r', mix(REST, { sr: 1.1 + .35 * s, sp: .55, er: .2 * s, ep: 1.1, hp: .3 }, u)), ...arm('l', REST), ...stance() };
    } },
    // Two nods: the head forward and back.
    nod: { kind: 'once', seconds: 1.2, per_second: 20, label: 'Nod', icon: '🙂', pose: t => {
        const u = env(t, 1.2, .1, .15), s = Math.max(0, Math.sin(TAU * t / .55));
        return { ...body({ head_x: 2.2 * s * u, scale: 1 - .01 * s * u }), ...arm('l', REST), ...arm('r', REST), ...stance() };
    } },
    // Palms out and up at her sides, the shoulders lifted (the body drawn a little nearer) and the head tipped.
    shrug: { kind: 'once', seconds: 1.4, per_second: 20, label: 'Shrug', icon: '🤷', pose: t => {
        const u = env(t, 1.4, .3, .35), palms = { sr: .95, sp: -.65, er: .9, ep: .9, hp: .5 };
        return { ...body({ head_turn: .25 * u, head_x: -.8 * u, scale: 1 + .03 * u }), ...arm('l', mix(REST, palms, u)), ...arm('r', mix(REST, palms, u)), ...stance() };
    } },
    // Thrown back laughing: a hand on her middle, the other flung out, the body shaking with it.
    laugh: { kind: 'once', seconds: 2, per_second: 24, label: 'Laugh', icon: '😂', pose: t => {
        const u = env(t, 2, .2, .4), shake = Math.sin(TAU * 5 * t);
        return { ...body({ head_x: -2 * u, x: -1.5 * u, turn: .08 * shake * u, scale: 1 + .02 * u + .012 * shake * u }),
            ...arm('l', mix(REST, { sr: .35, sp: -.6, er: -1.9, ep: .4 }, u)), ...arm('r', mix(REST, { sr: 1.2, sp: .1 + .1 * shake, er: .3, ep: .6 }, u)), ...stance(.12, .1 * u) };
    } },
    // The right arm out straight ahead, pointing, held, then down.
    point: { kind: 'once', seconds: 1.6, per_second: 20, label: 'Point', icon: '👉', pose: t => {
        const u = env(t, 1.6, .2, .3);
        return { ...body({ turn: -.25 * u, head_turn: .1 * u }), ...arm('r', mix(REST, { sr: -.05, sp: .25, er: 0, ep: 0, hp: 0 }, u)), ...arm('l', REST), ...stance(.12) };
    } },
    // Hands clapped together in front of her, four times.
    clap: { kind: 'once', seconds: 1.8, per_second: 24, label: 'Clap', icon: '👏', pose: t => {
        const u = env(t, 1.8, .2, .3), s = .5 + .5 * Math.cos(TAU * 2.4 * t);
        const hand = { sr: lerp(-.05, .55, s), sp: .05, er: -1.25 + .4 * s, ep: .5, hp: 0 };
        return { ...body({ scale: 1 + .015 * (1 - s) * u }), ...arm('l', mix(REST, hand, u)), ...arm('r', mix(REST, hand, u)), ...stance() };
    } },
    // Held poses: classic's arms_crossed, hands_on_hips, lean_rail, polish (a glass wiped behind a bar) and sitting.
    arms_crossed: { kind: 'hold', seconds: 4, per_second: 8, label: 'Arms crossed', icon: '🙅', pose: t => ({ ...body({ scale: breathe(t) }), ...arm('l', CROSSED), ...arm('r', { ...CROSSED, sp: -.2 }), ...stance(.13) }) },
    hands_on_hips: { kind: 'hold', seconds: 4, per_second: 8, label: 'Hands on hips', icon: '💁', pose: t => ({ ...body({ scale: breathe(t) }), ...arm('l', ON_HIPS), ...arm('r', ON_HIPS), ...stance(.18) }) },
    lean: { kind: 'hold', seconds: 4, per_second: 8, label: 'Lean', icon: '🧍', pose: t => ({ ...body({ x: 3.5, head_x: 1, scale: breathe(t) }),
        ...arm('l', { sr: .35, sp: -.15, er: -.9, ep: .2 }), ...arm('r', { sr: .35, sp: -.15, er: -.9, ep: .2 }), ...leg('l', { out: .05 }), ...leg('r', { out: .2, lift: -.15, bend: .2 }) }) },
    polish: { kind: 'hold', seconds: 2, per_second: 16, label: 'Polish', icon: '🍸', pose: t => {
        const c = Math.cos(TAU * t / 1), s = Math.sin(TAU * t / 1);
        return { ...body({ head_x: .8, scale: breathe(t) }), ...arm('l', { sr: .15, sp: -.25, er: -1.1, ep: .4 }), ...arm('r', { sr: .3 + .12 * c, sp: -.2 + .1 * s, er: -1.25, ep: .45 }), ...stance() };
    } },
    // Seated: thighs straight ahead, shins down, hands in the lap.
    sit: { kind: 'hold', seconds: 4, per_second: 8, label: 'Sit', icon: '🪑', pose: t => ({ ...body({ x: -1, scale: breathe(t) }),
        ...arm('l', { sr: .25, sp: -.9, er: -.6, ep: .5 }), ...arm('r', { sr: .25, sp: -.9, er: -.6, ep: .5 }), ...leg('l', { out: .12, lift: 1.5, bend: 1.5 }), ...leg('r', { out: .12, lift: 1.5, bend: 1.5 }) }) }
};

const round = v => Math.round(v * 1e3) / 1e3 || 0;
function clip(id, { kind, seconds, per_second, pose }) {
    const tracks = new Map(), count = Math.round(seconds * per_second);
    for (let i = 0; i <= count; i++) {
        const time = i / per_second, at = pose(kind === 'hold' && i === count ? 0 : Math.min(time, seconds));   // a hold's last key is its first, so it loops clean
        for (const [joint, channels] of Object.entries(at)) for (const [channel, value] of Object.entries(channels)) {
            const key = joint + '/' + channel;
            if (!tracks.has(key)) tracks.set(key, { joint, channel, keys: [] });
            tracks.get(key).keys.push({ time: Math.round(time * 1e4) / 1e4, value: Array.isArray(value) ? value.map(round) : round(value) });
        }
    }
    for (const track of tracks.values()) if (track.keys.every(k => JSON.stringify(k.value) === JSON.stringify(track.keys[0].value))) track.keys = [{ time: 0, value: track.keys[0].value }];
    return { clip_id: 'emote_' + id, duration: seconds, tracks: [...tracks.values()] };
}

const library = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : {
    library_id: 'emotes',
    description: "The people's emotes besides the dances: short ones played once (wave, nod, shrug, laugh, point, clap) and poses held until stopped (classic's arms_crossed, hands_on_hips, lean_rail and polish, and sitting). Written by tools/emote-clips.mjs; read by src/game/mechanics/people.mjs.",
    resources: {}
};
library.resources.emotes = { kind: 'emote_set', fade: .25, emotes: Object.entries(EMOTES).map(([id, e]) => ({ id, label: e.label, icon: e.icon, kind: e.kind, clip: 'emote_' + id })) };
library.resources.clips = { kind: 'clip_set', clips: Object.entries(EMOTES).map(([id, e]) => clip(id, e)) };
const text = JSON.stringify(library, (key, value) => key === 'keys' ? '\u0000' + JSON.stringify(value) : value, 1)
    .replace(/"\\u0000((?:[^"\\]|\\.)*)"/g, (_, inner) => JSON.parse(`"${inner}"`));
writeFileSync(FILE, text + '\n');
console.log(`${FILE}: ${library.resources.emotes.emotes.length} emotes`);
