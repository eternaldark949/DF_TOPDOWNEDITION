// LASH: the Demoness's bladed braid while she swings it, and how the swing runs through her: her arms go first, her
// shoulders after them, her hips, then her head whips round (its clips are `tell_lash_*` in `wardrobe:hunter_tells`), and
// the braid comes last. Her hair is a cloth (her `demoness_hair` garment); while the lash is on, the braid is a rope here
// instead. It coils in behind her with one small glint on its blade; the blade is flung once right round her while the
// rest of it trails after her head; then nothing holds the blade and it swings on past her, back, and to rest, as hair
// does, till the cloth takes over where the rope lies.
//
// An enemy record's `lash` is `{wind, sweep, rest, inner, length}`: seconds it winds up, sweeps and swings out (she stands
// still for all three: the last is the opening), how near her its blade passes (closer in only the braid goes over: a
// miss), and how long the braid hangs. Its blade reaches the record's `whip.far`.
//
// `lashFlow(kind, share)` is how far round her body and the blade are (radians, the way she turns) at a share of each
// part: the brain (hunters.mjs) turns her and cuts by it. `braidLash(record, reach)` follows the brain:
// `updateState(seconds, brain, {body, root, back, hang, scale})` each step (`root` the back of her head, `back` the way it
// faces, `hang` where her hair's own braid lies, root to tip), `out` while the braid is out, `steps()` its drawing in
// world units from `root`. `showBraid(entity, out)` sets what the garment draws by: `braid_out`; `layCloth` straightens her hair's own.

import { curved, swungRope } from './rope.mjs';

const TAU = Math.PI * 2, COIL = .5, CARRY = .45;   // radians she turns away first, and past where she began
const NODES = 15;
const PULL = .7, OUT = .4;                         // share of its length it is pulled in to, and of the sweep it takes to fly out
const FALL = 6500, DRAG = 3, HOME = .82;         // units a second squared it falls back behind her, how fast it slows, and the share of the rest after which it settles on the cloth
const TRAIL = .13, GLINT = [.42, .8];
const ease = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const round = p => [+p[0].toFixed(2), +p[1].toFixed(2)];

export function readLash(record, where = 'lash') {
    for (const key of ['wind', 'sweep', 'rest', 'inner', 'length']) if (!(Number.isFinite(record?.[key]) && record[key] > 0)) throw new TypeError(`${where}.${key} is above 0`);
    return record;
}

export function lashFlow(kind, share) {
    if (kind === 'wind') return { body: -COIL * ease(share), blade: 0 };
    if (kind === 'sweep') { const k = Math.max(0, (share - .1) / .9); return { body: mix(-COIL, TAU + CARRY, ease(share / .88)), blade: TAU * k * k * (2.2 - 1.2 * k) }; }   // (the blade sets off late, and is still flying as it comes round)
    return { body: TAU + CARRY * Math.exp(-4 * share) * Math.cos(6 * share), blade: TAU };
}

export function braidLash(record, reach) {
    const lash = readLash(record); let now = null, rope = null, trail = [], size = 1;
    // where it hangs: the cloth's braid, root to tip, or straight down her back
    const lie = (hang, root, back, length) => hang ? rope.along(hang) : rope.line(root, back, length);
    return {
        get out() { return now !== null; },
        /** Where it lies now, root to tip, in the world. */
        get points() { return now ? rope.points.map(p => [...p]) : []; },
        updateState(seconds, { tell, lash: swing, state }, { body, root, back, hang = null, scale = 1 } = {}) {
            now = state === 'dead' ? null : tell?.kind === 'lash' ? { kind: 'wind', share: tell.share, turn: tell.turn } : swing ? { ...swing } : null;
            if (!now) { rope = null; trail = []; return; }
            const { kind, share, turn } = now, length = lash.length * scale; size = scale;
            if (!rope) { rope = new swungRope(NODES); rope.lay(lie(hang, root, back, length)); }
            if (kind === 'wind') {
                const k = ease(share * 1.3), a = back - turn * .5 * k, far = length * mix(1, PULL, k);
                rope.updateState(seconds, { root, tip: [root[0] + Math.cos(a) * far, root[1] + Math.sin(a) * far], length: length * mix(1, PULL * 1.15, k), drag: 9 });
            } else if (kind === 'sweep') {
                const far = mix(length * PULL, reach, ease(share / OUT)), tip = [body[0] + Math.cos(now.angle) * far, body[1] + Math.sin(now.angle) * far];
                rope.updateState(seconds, { root, tip, length: Math.max(length * PULL, Math.hypot(tip[0] - root[0], tip[1] - root[1]) * 1.1), drag: 9 });
            } else {
                rope.updateState(seconds, { root, length: mix(reach * .92, length, ease((share - .1) / .8)), pull: [Math.cos(back) * FALL, Math.sin(back) * FALL], drag: DRAG });
                const home = ease((share - HOME) / (1 - HOME));
                if (home > 0) rope.settle(lie(hang, root, back, length), home);
            }
            for (const t of trail) t.age += seconds;
            trail = trail.filter(t => t.age < TRAIL);
            if (kind === 'sweep' && share > .16) trail.push({ age: 0, at: [...rope.points.at(-1)] });   // (only while it cuts)
        },
        steps() {
            if (!now) return [];
            const { kind, share } = now, origin = rope.held, local = p => [p[0] - origin[0], p[1] - origin[1]], line = rope.points.map(local), end = NODES - 1, steps = [];
            const stroke = (points, colour, width, more) => ({ shape: 'line', points: points.map(round), stroke: colour, line_width: width, line_cap: 'round', line_join: 'round', ...more });
            const way = i => { const p = line[Math.max(0, i - 1)], q = line[Math.min(end, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
            // the cut its blade leaves in the air: thin, and gone as it passes
            for (const [age, colour, width, more] of [[TRAIL, 'rgba(150, 178, 232, .35)', 1.3], [TRAIL / 2, 'rgba(214, 228, 255, .7)', 2.2, { emits: { strength: .3, reach: 1 } }]]) { const cut = curved(trail.filter(t => t.age < age).map(t => local(t.at))); if (cut.length > 1) steps.push(stroke(cut, colour, width, more)); }
            const wide = i => mix(3.4, 1.9, i / end) * size;
            for (let i = 0; i < end; i++) steps.push(stroke([line[i], line[i + 1]], '#0b080c', wide(i) * 2));
            for (let i = 0; i < end; i++) { const [ux, uy] = way(i), p = line[i], w = wide(i) * .85; steps.push(stroke([[p[0] - uy * w, p[1] + ux * w], line[i + 1], [p[0] + uy * w, p[1] - ux * w]], '#6a5c60', .6, { alpha: .85 })); }
            { const [ux, uy] = way(2), p = line[2], w = wide(2); steps.push(stroke([[p[0] - uy * w, p[1] + ux * w], [p[0] + uy * w, p[1] - ux * w]], '#86a6dc', 1.2 * size)); }   // (the silver band round its top)
            // its blade
            const [ux, uy] = way(end), p = line[end], cap = 6 * size, w = 2.9 * size, base = [p[0] - ux * cap, p[1] - uy * cap], point = [p[0] + ux * 2.5, p[1] + uy * 2.5];
            steps.push({ shape: 'polygon', points: [[base[0] - uy * w, base[1] + ux * w], point, [base[0] + uy * w, base[1] - ux * w]].map(round), fill: '#86a6dc', stroke: '#2a2630', line_width: .4, emits: { strength: kind === 'sweep' ? .4 : .15, reach: 2 } });
            // one small glint on it, before it flies
            if (kind === 'wind' && share > GLINT[0] && share < GLINT[1]) {
                const k = Math.sin(Math.PI * (share - GLINT[0]) / (GLINT[1] - GLINT[0])), c = [(base[0] + point[0]) / 2, (base[1] + point[1]) / 2];
                for (const [a, r] of [[.4, 11], [.4 + Math.PI / 2, 7]]) steps.push(stroke([[c[0] - Math.cos(a) * r * k, c[1] - Math.sin(a) * r * k], [c[0] + Math.cos(a) * r * k, c[1] + Math.sin(a) * r * k]], '#f4f8ff', 1.3, { emits: { strength: .9, reach: 6 } }));
            }
            return steps;
        }
    };
}

/** Lays a garment's `cloth` out afresh behind its wearer: a spin as fast as the lash knots a braid, unseen, under the rope, and
 * one who steps out of the air facing another way would wear her hair and train down her front. */
export function layCloth(physics, entity, cloth) {
    const knotted = physics.findCloth(entity, cloth.name);
    if (knotted !== null) physics.removeCloth(knotted);
    return physics.createCloth({ ...structuredClone(cloth), owner: entity });
}

/** What her hair draws by; written only as it changes. */
export function showBraid(entity, out) { if (!!entity.get('braid_out') !== out) entity.set('braid_out', out); }
