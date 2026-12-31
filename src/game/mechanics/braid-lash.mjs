// LASH: the Demoness's bladed braid, drawn while she swings it. Her hair is a cloth (her `demoness_hair` garment); as the
// lash winds up the braid is drawn here instead, pulled in close behind her with one small glint on its blade; then it
// flies out to its full reach and sweeps once right round her, and after it drags on the floor and draws back in, till
// the cloth takes over again where it left off.
//
// An enemy record's `lash` is `{wind, sweep, rest, inner, length}`: seconds it winds up, sweeps and drags (she stands still
// for all three: the drag is the opening), how near her its blade passes (closer in only the braid goes over: a miss), and
// how long the braid hangs. Its blade reaches the record's `whip.far`. The brain says where the blade is (hunters.mjs).
//
// `braidLash(record, reach)` follows it: `updateState(seconds, brain)` each step, `out` while the braid is out, and
// `steps(root, back, scale)` its drawing in world units from `root` (the back of her head), `back` the way her back faces.
// `showBraid(entity, out)` sets what the garment draws by: `braid_out`.

const PULL = .62, POINTS = 14, OUT = .22, LEAD = .55, TRAIL = 1.15, GLINT = [.42, .8];   // shares of its length and of a move, and radians
const ease = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;
const near = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;   // (the short way round)
const round = p => [+p[0].toFixed(2), +p[1].toFixed(2)];

export function readLash(record, where = 'lash') {
    for (const key of ['wind', 'sweep', 'rest', 'inner', 'length']) if (!(Number.isFinite(record?.[key]) && record[key] > 0)) throw new TypeError(`${where}.${key} is above 0`);
    return record;
}

export function braidLash(record, reach) {
    const lash = readLash(record); let now = null;   // {kind, share, angle, turn}
    return {
        get out() { return now !== null; },
        updateState(seconds, { tell, lash: swing, state }) {
            now = state === 'dead' ? null : tell?.kind === 'lash' ? { kind: 'wind', share: tell.share, angle: tell.angle, turn: tell.turn } : swing ? { ...swing } : null;
        },
        steps(body, root, back, scale = 1) {
            if (!now) return [];
            const { kind, share, turn } = now, hang = lash.length * scale, steps = [];
            // where its blade is, from her middle, and how far its root runs ahead of it
            const far = kind === 'wind' ? mix(hang, hang * PULL, ease(share * 1.6)) : kind === 'sweep' ? mix(hang * PULL, reach, ease(share / OUT)) : mix(reach, hang, ease((share - .35) / .65));
            const tip = kind === 'wind' ? back : kind === 'sweep' ? now.angle : near(now.angle, back, ease((share - .35) / .65));
            const lead = kind === 'sweep' ? LEAD * turn * Math.min(1, share / OUT) * (1 - ease((share - .8) / .2)) : 0;
            const from = [root[0] - body[0], root[1] - body[1]], end = [Math.cos(tip) * far, Math.sin(tip) * far];
            const spot = t => {
                // from the back of her head out to the blade, bowed the way it is pulled
                const r = Math.hypot(...from) + (far - Math.hypot(...from)) * t, a = near(Math.atan2(from[1], from[0]), tip + lead * (1 - t), ease(t * 2.2));
                const wave = kind === 'rest' ? Math.sin(t * 7) * 5 * t * (1 - t) * 4 * (1 - share) : kind === 'wind' ? Math.sin(t * Math.PI) * 9 * turn * ease(share) * scale : 0;
                return [Math.cos(a) * r - Math.sin(a) * wave - from[0], Math.sin(a) * r + Math.cos(a) * wave - from[1]];
            };
            const line = Array.from({ length: POINTS + 1 }, (_, i) => spot(i / POINTS)), sides = [[], []], cap = 5.2 * scale;
            const wide = t => mix(3.3, 1.9, t) * scale * (kind === 'sweep' ? .85 : 1);
            const way = i => { const p = line[Math.max(0, i - 1)], q = line[Math.min(POINTS, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
            line.forEach((p, i) => { const [ux, uy] = way(i), w = wide(i / POINTS); sides[0].push(round([p[0] - uy * w, p[1] + ux * w])); sides[1].push(round([p[0] + uy * w, p[1] - ux * w])); });
            const stroke = (points, colour, width, more) => ({ shape: 'line', points, stroke: colour, line_width: width, line_cap: 'round', line_join: 'round', ...more });
            // the cut its blade leaves in the air: thin, and gone as it passes
            if (kind === 'sweep') {
                const swept = Math.min(TRAIL, share * Math.PI * 2), cut = (r, share_of) => Array.from({ length: 15 }, (_, i) => { const a = tip - turn * swept * share_of * i / 14; return round([Math.cos(a) * r - from[0], Math.sin(a) * r - from[1]]); });
                steps.push(stroke(cut(reach, 1), 'rgba(150, 178, 232, .3)', 1.2), stroke(cut(reach, .5), 'rgba(206, 222, 255, .6)', 2, { emits: { strength: .3, reach: 1 } }));
            }
            steps.push({ shape: 'polygon', points: [...sides[0], ...sides[1].toReversed()], fill: '#0b080c', stroke: '#0b080c', line_width: .8, line_join: 'round' });
            for (let i = 0; i < POINTS; i++) steps.push(stroke([sides[0][i], round(line[i + 1]), sides[1][i]], '#5a5050', .6, { alpha: .8 }));
            // its blade
            const [ux, uy] = way(POINTS), p = line[POINTS], base = [p[0] - ux * cap, p[1] - uy * cap], w = 2.7 * scale, point = [end[0] - from[0] + ux * 2, end[1] - from[1] + uy * 2];
            steps.push({ shape: 'polygon', points: [[base[0] - uy * w, base[1] + ux * w], point, [base[0] + uy * w, base[1] - ux * w]].map(round), fill: '#86a6dc', stroke: '#2a2630', line_width: .4, emits: { strength: kind === 'sweep' ? .35 : .15, reach: 2 } });
            // one small glint on it, before it flies
            if (kind === 'wind' && share > GLINT[0] && share < GLINT[1]) {
                const k = Math.sin(Math.PI * (share - GLINT[0]) / (GLINT[1] - GLINT[0])), c = [(base[0] + point[0]) / 2, (base[1] + point[1]) / 2];
                for (const [a, r] of [[.4, 11], [.4 + Math.PI / 2, 7]]) steps.push(stroke([[c[0] - Math.cos(a) * r * k, c[1] - Math.sin(a) * r * k], [c[0] + Math.cos(a) * r * k, c[1] + Math.sin(a) * r * k]].map(round), '#f4f8ff', 1.3, { emits: { strength: .9, reach: 6 } }));
            }
            return steps;
        }
    };
}

/** What her hair draws by; written only as it changes. */
export function showBraid(entity, out) { if (!!entity.get('braid_out') !== out) entity.set('braid_out', out); }
