// MIRROR GLASS: what shows of the Mirrored Glass (gear.mjs), which is not there to be seen until something touches it.
//
//   hit      the ring lights on the side it was struck from and fades; hairline cracks show in that light, more the
//            less charge is left; a blow it blunted throws three splinters back the way it came
//   broke    the ring flies apart in shards: she is open
//   whole    a silver line draws itself round her, as a finger round the rim of a glass; as its ends meet it flashes once,
//            sparkles run along it, and it is gone. It is what says the glass is back after breaking
//   topped   a faint light runs once round: it was only worn, and is full again
//
// `glassShow(color)` keeps the latest of those: `show(what, {angle, worn, blow})` starts one (`angle` toward what struck
// it, `worn` 0 full to 1 spent), `updateState(seconds)` moves it on (true as the line of `whole` closes), `showing` is what shows, and `steps()` its drawing in world
// units round her.

const LASTS = { hit: .34, broke: .5, whole: .85, topped: .5 }, RADIUS = 25, ROUND = .36, CRACKS = 9, SHARDS = 11, TAU = Math.PI * 2;
const DARK = '8, 10, 20';
const at = (a, r) => [+(Math.cos(a) * r).toFixed(2), +(Math.sin(a) * r).toFixed(2)];
const arc = (from, to, r) => { const n = Math.max(2, Math.ceil(Math.abs(to - from) * 5)); return Array.from({ length: n + 1 }, (_, i) => at(from + (to - from) * i / n, r)); };
const odd = i => (i * .618034) % 1;   // (scattered, and the same every time)

export function glassShow(color) {
    let what = null, age = 0, angle = 0, worn = 0, blow = false;
    const line = (points, alpha, width, glow = 0) => ({ shape: 'line', points, stroke: `rgba(${color}, ${Math.max(0, alpha).toFixed(2)})`, line_width: +width.toFixed(2), line_cap: 'round', line_join: 'round', ...(glow ? { emits: { strength: +(glow * alpha).toFixed(2), reach: 5 } } : {}) });
    // (a dark hair beside it, so silver reads on a pale floor too)
    const edge = (points, alpha, width) => ({ shape: 'line', points, stroke: `rgba(${DARK}, ${(alpha * .5).toFixed(2)})`, line_width: +(width + 1.6).toFixed(2), line_cap: 'round', line_join: 'round' });
    // a twinkle: four fine points, long up and down, pinched to nothing between them
    const star = (a, r, size, alpha) => {
        const [x, y] = at(a, r), points = Array.from({ length: 8 }, (_, i) => { const long = i % 2 ? size * .16 : i % 4 ? size * 1.25 : size * .8, t = i * Math.PI / 4; return [+(x + Math.cos(t) * long).toFixed(2), +(y + Math.sin(t) * long).toFixed(2)]; });
        return [{ shape: 'ellipse', x, y, radius_x: +(size * .5).toFixed(2), radius_y: +(size * .5).toFixed(2), fill: `rgba(${color}, ${(.28 * alpha).toFixed(2)})` }, { shape: 'polygon', points, fill: `rgba(255, 255, 255, ${alpha.toFixed(2)})`, emits: { strength: +(.8 * alpha).toFixed(2), reach: 5 } }];
    };
    return {
        get showing() { return what; },
        show(next, { angle: from = 0, worn: used = 0, blow: melee = false } = {}) {
            if (!(next in LASTS)) throw new TypeError(`The glass shows ${Object.keys(LASTS).join(', ')}`);
            what = next; age = 0; angle = from; worn = used; blow = melee;
        },
        clear() { what = null; },
        updateState(seconds) {
            const before = age; if (what) age += seconds;
            const closed = what === 'whole' && before < ROUND && age >= ROUND;   // (true the step its line's ends meet: the clink's moment)
            if (what && age >= LASTS[what]) what = null;
            return closed;
        },
        steps() {
            if (!what) return [];
            const k = age / LASTS[what], fade = 1 - k, steps = [];
            if (what === 'hit') {
                const r = RADIUS + 2.5 * Math.sin(k * Math.PI);
                steps.push(line(arc(0, TAU, r), .22 * fade, 1.2));
                for (const [half, alpha, width] of [[1.15, .3, 2], [.75, .5, 2.6], [.38, .95, 3.4]]) steps.push(line(arc(angle - half, angle + half, r), alpha * fade, width, .5));
                // cracks, from where it was struck outward round the ring: the more, the less is left
                for (let i = 0; i < Math.round(worn * CRACKS); i++) {
                    const a = angle + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .42 + (odd(i + 2) - .5) * .2, deep = 6 + 6 * odd(i + 5), bend = (odd(i + 9) - .5) * .5;
                    steps.push(line([at(a, r), at(a + bend * .4, r - deep * .45), at(a - bend * .3, r - deep * .7), at(a + bend * .5, r - deep)], .85 * fade, .9));
                }
                if (blow) for (const s of [-.35, .05, .4]) { const go = 1 - (1 - k) ** 2, from = r + 4 + 20 * go; steps.push(line([at(angle + s * (1 + go * .3), from), at(angle + s * (1 + go * .3), from + 9 * fade)], .9 * fade, 1.6, .5)); }
            } else if (what === 'broke') {
                const go = 1 - (1 - k) ** 3;
                for (let i = 0; i < SHARDS; i++) {
                    const a = i / SHARDS * TAU + (odd(i) - .5) * .3, r = RADIUS + (16 + 22 * odd(i + 3)) * go, turn = a + Math.PI / 2 + (odd(i + 7) - .5) * 5 * go, long = 3.2 + 3 * odd(i + 1), [x, y] = at(a, r), [dx, dy] = at(turn, long), [nx, ny] = at(turn + Math.PI / 2, 1.3 + odd(i + 4) * 1.6);
                    steps.push({ shape: 'polygon', points: [[x - dx, y - dy], [x + nx, y + ny], [x + dx, y + dy], [x - nx * .4, y - ny * .4]].map(p => p.map(v => +v.toFixed(2))), fill: `rgba(${color}, ${(.85 * fade).toFixed(2)})`, emits: { strength: +(.4 * fade).toFixed(2), reach: 4 } });
                }
                if (k < .3) steps.push(line(arc(0, TAU, RADIUS + 10 * go), .5 * (1 - k / .3), 1.4));
            } else if (what === 'whole') {
                const from = -Math.PI / 2, drawn = Math.min(1, age / ROUND), head = from + TAU * drawn * (2 - drawn), after = Math.max(0, (age - ROUND) / (LASTS.whole - ROUND)), ring = arc(from, Math.min(head, from + TAU), RADIUS);
                const flash = age < ROUND ? 0 : (1 - after) ** 3;
                steps.push(edge(ring, .8 * (1 - after), 1.6), line(ring, .85 * (1 - after), 1.5 + 2.6 * flash, .35 + .6 * flash));
                if (flash > .02) steps.push(line(ring, .35 * flash, 9 * flash + 1, .3));
                if (drawn < 1) steps.push(...star(head, RADIUS, 5, 1));
                // sparkles where the line has passed, each its own moment
                for (let i = 0; i < 8; i++) { const a = from + TAU * (i + .5 * odd(i)) / 8, lit = (age - ROUND * .8 - odd(i + 2) * .16) / .26; if (lit > 0 && lit < 1) steps.push(...star(a, RADIUS + (odd(i + 6) - .4) * 5, 1.5 + 4 * Math.sin(Math.PI * lit), Math.sin(Math.PI * lit))); }
            } else {
                const head = -Math.PI / 2 + TAU * k, glow = Math.sin(Math.PI * k);
                for (const [long, alpha] of [[1.5, .16], [.8, .25], [.3, .4]]) steps.push(line(arc(head - long, head, RADIUS), alpha * glow, 1.5));
            }
            return steps;
        }
    };
}
