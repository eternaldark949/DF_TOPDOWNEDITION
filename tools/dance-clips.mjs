// THE DANCES' CLIPS: writes the `clips` clip_set of src/game/data/libraries/dances.json from the poses below.
// Each dance is a function of the beat (a clip's second is one beat: the dancing mechanic plays it at the music's
// tempo), sampled `per_beat` times a beat into keyframes. They are made big on purpose, to read from above: arms
// far out and overhead, hips thrown a hand's width, the whole body spinning or bobbing (a bob is the root scaled up,
// nearer the camera). Run: node tools/dance-clips.mjs (it keeps the library's other resources as they are).
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), FILE = join(ROOT, 'src/game/data/libraries/dances.json');
const TAU = Math.PI * 2, DOWN = -Math.PI / 2;
const wave = (t, period, phase = 0) => Math.cos(TAU * (t / period - phase));   // 1 on the beat it starts, a full swing every `period` beats
const kick = t => { const u = t - Math.floor(t); return Math.pow(1 - u, 3); };   // a hit on every beat, dying away before the next
const ease = u => u < 0 ? 0 : u > 1 ? 1 : u * u * (3 - 2 * u);
const lerp = (a, b, u) => a + (b - a) * u;

// An arm by side, its turns given outward-positive (0 ahead, π/2 straight out to its side, π behind) and its pitches up-positive.
// `sr`/`sp` the upper arm, `er`/`ep` the forearm from the elbow, `hp` the hand.
function arm(side, { sr, sp, er = 0, ep = 0, hr = 0, hp = 0 }) {
    const k = side === 'l' ? -1 : 1;
    return { ['shoulder_' + side]: { rotation: k * sr, pitch: sp }, ['elbow_' + side]: { rotation: k * er, pitch: ep }, ['hand_' + side]: { rotation: k * hr, pitch: hp } };
}
// A leg: `out` turns it out to its side (rad), `lift` swings it forward (rad, from straight down), `bend` the knee.
function leg(side, { out = 0, lift = 0, bend = 0 }) {
    const k = side === 'l' ? -1 : 1;
    return { ['hip_' + side]: { rotation: k * out, pitch: DOWN + lift }, ['knee_' + side]: { pitch: -bend }, ['foot_' + side]: { pitch: -DOWN - lift + bend, rotation: -k * out } };
}
const ON_HIPS = { sr: 2.05, sp: -.8, er: -3, ep: 0, hp: 0 };   // a hand on the hip, the elbow thrown wide
const stance = (wide = .12, bend = .12) => ({ ...leg('l', { out: wide, bend }), ...leg('r', { out: wide, bend }) });
const body = ({ x = 0, y = 0, turn = 0, pelvis_y = 0, pelvis_x = 0, pelvis_turn = 0, head_turn = 0, head_x = 0, scale = 1, spin = 0 }) => ({
    root: { rotation: spin, scale: [scale, scale] },
    torso: { position: [x, y], rotation: turn },
    pelvis: { position: [-1 + pelvis_x, pelvis_y], rotation: pelvis_turn },
    head: { position: [1 + head_x, 0], rotation: head_turn }
});

// Each dance: beats a loop, samples a beat, and its pose at beat t.
const DANCES = {
    // Hands on hips, the hips thrown to one side on each beat, a dip between, the shoulders and head against them.
    hip_wiggle: {
        beats: 2, per_beat: 12, pose: t => {
            const s = wave(t, 2), dip = 1 - kick(t);
            return { ...body({ pelvis_y: 9 * s, pelvis_turn: .55 * s, y: -4 * s, turn: -.25 * s, head_turn: .3 * s, scale: 1 - .025 * dip }),
                ...arm('l', ON_HIPS), ...arm('r', ON_HIPS), ...leg('l', { out: .14 - .08 * s, bend: .1 + .18 * Math.max(0, s) }), ...leg('r', { out: .14 + .08 * s, bend: .1 + .18 * Math.max(0, -s) }) };
        }
    },
    // Both fists pumped high in turn, a punch at the ceiling each beat, the body bouncing up into it.
    fist_pump: {
        beats: 2, per_beat: 12, pose: t => {
            const side = Math.floor(t) % 2 ? 'r' : 'l', other = side === 'l' ? 'r' : 'l', hit = kick(t);
            const up = { sr: lerp(.4, .7, hit), sp: lerp(.15, .8, hit), er: 0, ep: lerp(1.3, .05, hit), hp: .3 };
            const down = { sr: .45, sp: -.45, er: -.5, ep: 1.7 };
            const k = side === 'l' ? -1 : 1;
            return { ...body({ turn: .3 * k * hit, head_x: 1.6 * hit, scale: 1 + .06 * hit, x: 1.5 * hit }), ...arm(side, up), ...arm(other, down), ...stance(.16, .25 - .15 * hit) };
        }
    },
    // Both fists up by the face, shaken side to side twice a beat, the shoulders shaking with them.
    fist_shake: {
        beats: 2, per_beat: 16, pose: t => {
            const shake = wave(t, .5), hit = kick(t);
            const fist = s => ({ sr: .5 + .5 * s, sp: .45, er: -.6, ep: 1.35 + .1 * hit });
            return { ...body({ turn: .38 * shake, pelvis_turn: -.15 * shake, head_turn: -.2 * shake, head_x: 1.2 * hit, scale: 1 + .04 * hit }),
                ...arm('l', fist(-shake)), ...arm('r', fist(shake)), ...stance(.18, .2) };
        }
    },
    // A full turn on the spot over two beats, one arm over her head and the other flung out; then two beats posed in a V, hips popping.
    twirl: {
        beats: 4, per_beat: 16, pose: t => {
            if (t < 2) {
                const u = ease(t / 2), lift = Math.sin(Math.PI * Math.min(1, t / 2));
                return { ...body({ spin: TAU * u, scale: 1 + .05 * lift, head_turn: -.3 * lift }),
                    ...arm('l', { sr: 1.1, sp: lerp(-.4, .85, lift), er: -.4 * lift, ep: .3 * lift }), ...arm('r', { sr: lerp(.3, 1.55, lift), sp: lerp(-1.3, .15, lift), er: .2, ep: .1 }),
                    ...leg('l', { out: .05, bend: .15 * lift }), ...leg('r', { out: .05, lift: .5 * lift, bend: .9 * lift }) };
            }
            const s = wave(t - 2, 2), hit = kick(t);
            return { ...body({ pelvis_y: 5 * s, pelvis_turn: .35 * s, y: -2 * s, scale: 1 + .04 * hit }),
                ...arm('l', { sr: 1.05, sp: .6 + .2 * hit, er: .1, ep: .1 }), ...arm('r', { sr: 1.05, sp: .6 + .2 * hit, er: .1, ep: .1 }), ...stance(.2, .12) };
        }
    },
    // Both arms up, palms pushing at the ceiling on every beat, swaying side to side overhead.
    raise_roof: {
        beats: 2, per_beat: 12, pose: t => {
            const hit = kick(t), s = wave(t, 2);
            const push = side => ({ sr: 1 + .25 * s * (side === 'l' ? -1 : 1), sp: lerp(.3, .75, hit), er: -.2, ep: lerp(1.2, .15, hit), hp: .8 });
            return { ...body({ turn: .2 * s, y: 2.5 * s, head_x: -1.5 * hit, scale: 1 + .07 * hit, pelvis_turn: -.2 * s }), ...arm('l', push('l')), ...arm('r', push('r')), ...stance(.2, .3 - .2 * hit) };
        }
    },
    // Disco: the right arm points high across her on one beat and low across on the next, the other hand on her hip.
    disco_point: {
        beats: 2, per_beat: 12, pose: t => {
            const hi = Math.floor(t) % 2 === 0, hit = kick(t), u = ease(Math.min(1, (t - Math.floor(t)) * 4));
            const from = hi ? { sr: -.35, sp: -.7 } : { sr: .85, sp: .75 }, to = hi ? { sr: .85, sp: .75 } : { sr: -.35, sp: -.7 };
            const point = { sr: lerp(from.sr, to.sr, u), sp: lerp(from.sp, to.sp, u), er: 0, ep: 0, hp: 0 };
            const s = hi ? 1 : -1;
            return { ...body({ turn: -.35 * s * u, pelvis_y: -4 * s * u, pelvis_turn: .3 * s * u, head_turn: .45 * s * u, scale: 1 + .04 * hit }),
                ...arm('r', point), ...arm('l', ON_HIPS), ...leg('l', { out: .3, bend: .15 }), ...leg('r', { out: .1, lift: hi ? .25 * u : 0, bend: .25 }) };
        }
    },
    // A shimmy: the shoulders thrown forward and back in turn twice a beat, arms wide and bent, sinking low.
    shimmy: {
        beats: 2, per_beat: 16, pose: t => {
            const s = wave(t, .5), sink = .5 + .5 * wave(t, 2);
            const wide = { sr: 1.35, sp: -.25, er: -1.1, ep: .6, hp: .2 };
            return { ...body({ turn: .5 * s, pelvis_turn: -.12 * s, head_turn: -.25 * s, scale: 1 - .05 * sink, y: 1.5 * s }),
                ...arm('l', wide), ...arm('r', wide), ...stance(.28, .2 + .35 * sink) };
        }
    },
    // Kicks out to the side, left then right on the beats, the arms swinging the other way.
    side_kick: {
        beats: 2, per_beat: 12, pose: t => {
            const right = Math.floor(t) % 2 === 1, hit = Math.sin(Math.PI * Math.min(1, (t - Math.floor(t)) * 1.6)), k = right ? 1 : -1;
            const kicker = right ? 'r' : 'l', other = right ? 'l' : 'r';
            const swing = s => ({ sr: 1.3 + .3 * s, sp: .1 + .5 * s, er: -.4, ep: .5 });
            return { ...body({ turn: -.25 * k * hit, pelvis_y: -3 * k * hit, head_turn: .3 * k * hit, scale: 1 + .05 * hit }),
                ...leg(kicker, { out: .3 + 1 * hit, lift: 1.15 * hit, bend: .15 * (1 - hit) }), ...leg(other, { out: .1, bend: .2 + .1 * hit }),
                ...arm(other, swing(hit)), ...arm(kicker, swing(-.6 * hit)) };
        }
    }
};

const round = v => Math.round(v * 1e3) / 1e3 || 0;
function clip(id, { beats, per_beat, pose }) {
    const tracks = new Map(), count = beats * per_beat;
    for (let i = 0; i <= count; i++) {
        const time = i / per_beat, at = pose(i === count ? 0 : time);   // the last key is the first again, so it loops clean
        for (const [joint, channels] of Object.entries(at)) for (const [channel, value] of Object.entries(channels)) {
            const key = joint + '/' + channel;
            if (!tracks.has(key)) tracks.set(key, { joint, channel, keys: [] });
            let v = Array.isArray(value) ? value.map(round) : round(value);
            tracks.get(key).keys.push({ time: Math.round(time * 1e4) / 1e4, value: v });
        }
    }
    // a track that never changes keeps one key
    for (const track of tracks.values()) if (track.keys.every(k => JSON.stringify(k.value) === JSON.stringify(track.keys[0].value))) track.keys = [{ time: 0, value: track.keys[0].value }];
    return { clip_id: 'dance_' + id, duration: beats, tracks: [...tracks.values()] };
}

const library = JSON.parse(readFileSync(FILE, 'utf8'));
library.resources.clips = { kind: 'clip_set', clips: Object.entries(DANCES).map(([id, dance]) => clip(id, dance)) };
// (each track's keys on one line: the file stays readable and a tenth the size)
const text = JSON.stringify(library, (key, value) => key === 'keys' ? '\u0000' + JSON.stringify(value) : value, 1)
    .replace(/"\\u0000((?:[^"\\]|\\.)*)"/g, (_, inner) => JSON.parse(`"${inner}"`));
writeFileSync(FILE, text + '\n');
console.log(`${FILE}: ${library.resources.clips.clips.length} dances`);
