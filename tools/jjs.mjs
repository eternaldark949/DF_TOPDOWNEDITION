// JJ's: writes src/game/data/libraries/jjs.json, the lemonade and coffee bar on Crimson Blvd, at real size against people
// (50 units a metre). Ours: classic only had its billboard ("JJ's / Stellar Lemonade", gold to orange with auburn letters:
// reference/classic/buildings/sky-layer.js), whose colours these are. A roadside bar of the seventies, read first from
// above: five stripes run in along the roof, round a lemon slice and out again, framing the name.
// Run: node tools/jjs.mjs
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { arc, circle, line, poly, random, rect } from './carving.mjs';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'src/game/data/libraries/jjs.json');
const tidy = v => typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)])) : v;

// ----- The plan: the origin is the middle of the house, its front to the south (+y) -----
const X = 500, Y = 325, R = 90, WALL = 240, ROOF = 262, CANOPY = 132, REACH = 412;
const VALUES = { wall: '#7a3218', wall_lo: '#4c1b0d', deep: '#3a140a', auburn: '#8a3a1a', rust: '#b9561c', amber: '#e58a1c', gold: '#f5b52e', honey: '#ffd766', cream: '#fff0cc', glass: '#3a2114' };
const STRIPES = ['$honey', '$gold', '$amber', '$rust', '$auburn'];
const glow = (strength, reach, color = '#ffc02a') => ({ emits: { strength, reach, color } });
const rounded = (inset = 0) => { const x = X - inset, y = Y - inset, r = R - inset, q = Math.PI / 2; return [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sy, k]) => arc(sx * (x - r), sy * (y - r), r, r, k * q, (k + 1) * q, 5)); };
const along = (a, b, step) => { const n = Math.max(1, Math.round((b - a) / step)); return Array.from({ length: n + 1 }, (_, i) => a + i * (b - a) / n); };

// ----- The lemon: a slice, its pips' place taken by a four-pointed star -----
const star = (r, waist, turn = 0) => Array.from({ length: 8 }, (_, i) => { const a = turn + i * Math.PI / 4, q = i % 2 ? waist : r; return [Math.cos(a) * q, Math.sin(a) * q]; });
function lemon(r, shine) {
    const n = 8, out = [circle(0, 0, r, '$amber'), circle(0, 0, r * .965, '$gold'), circle(0, 0, r * .87, '#ffe3a0')];
    for (let k = 0; k < n; k++) {
        const a = (k + .5) * Math.PI * 2 / n, w = Math.PI / n - .055, c = Math.cos(a) * r * .06, s = Math.sin(a) * r * .06;
        out.push(poly([[Math.cos(a) * r * .2, Math.sin(a) * r * .2], ...arc(c, s, r * .74, r * .74, a - w, a + w, 6)], k % 2 ? '#f7b91c' : '#ffc92e', shine));
        for (const [t, d] of [[.42, -.12], [.56, .1], [.64, -.06]]) out.push(line([[Math.cos(a + d) * r * t, Math.sin(a + d) * r * t], [Math.cos(a + d) * r * (t + .09), Math.sin(a + d) * r * (t + .09)]], 'rgba(255,250,214,0.75)', r * .018, { line_cap: 'round' }));
    }
    out.push(poly(star(r * .5, r * .13), '$honey'), poly(star(r * .45, r * .1), '$wall_lo'));
    return out;
}

// ----- The name, drawn: fat round strokes with a line down the middle -----
const fit = ([x, y]) => [(x + 236) * .92 - 220, y * .95];
const J = x => [[x + 88, -104], [x + 88, 48], ...arc(x + 34, 48, 54, 52, 0, Math.PI, 10)];
const S = x => [...arc(x, 4, 33, 30, -.5, -Math.PI * 1.5, 9), ...arc(x, 64, 35, 30, -Math.PI / 2, Math.PI * .84, 9)];
const NAME = [J(-440), J(-270), [[-110, -102], [-124, -60]], S(-44)].map(p => p.map(fit));
const letters = (width, stroke, more = {}, dx = 0, dy = 0) => NAME.map(p => line(p.map(([x, y]) => [x + dx, y + dy]), stroke, width, { line_cap: 'round', line_join: 'round', ...more }));

// ----- The roof: the stripes' long hairpin round the slice -----
const LEMON = [196, 0], LEMON_R = 150;
const hairpin = r => [[-X + 20, r], [LEMON[0], r], ...arc(...LEMON, r, r, Math.PI / 2, -Math.PI / 2, 24), [-X + 20, -r]];
const roof = () => [poly(rounded(), '$gold'), poly(rounded(7), '$wall_lo'), poly(rounded(18), '$deep'),
    circle(LEMON[0] + 8, 10, LEMON_R + 6, 'rgba(20,6,2,0.5)'), ...letters(66, 'rgba(18,5,2,0.6)', {}, 6, 9), ...letters(62, '$auburn')];
// What glows is drawn every frame, and its whole layer with it, so it is kept apart from the still art under it
const stripes = () => STRIPES.map((fill, i) => line(hairpin(174 + i * 24), fill, 22.5, glow(0, 30)));
const flat = (name, height, steps, more = {}) => ({ name, at: [0, 0], layers: [{ layer: 0, height, thickness: .5, solid: false, cover: false, steps, ...more }] });

// ----- The front: glass by the metre, stools at the counter inside under a row of lamps -----
function shopWindow(w, h, on) {
    const l = -w / 2, out = [rect(l - 7, -7, w + 14, h + 14, '$gold'), rect(l, 0, w, h, on ? { type: 'linear', from: [0, 0], to: [0, h], stops: [[0, '#ffd25a'], [.6, '#ffb638'], [1, '#d9761c']] } : '$glass')];
    if (on) for (const x of [-w * .28, 0, w * .28]) out.push(rect(x - .8, 0, 1.6, h * .2, '$deep'), poly([[x - 11, h * .31], [x + 11, h * .31], [x + 5, h * .19], [x - 5, h * .19]], '$rust'), circle(x, h * .34, 5, '#fff6d2'));
    for (const x of [-w * .28, 0, w * .28]) out.push(rect(x - 9, h * .76, 18, 5, on ? '#6b2a10' : '#5b2d18'), rect(x - 1.5, h * .8, 3, h * .2, on ? '#6b2a10' : '#5b2d18'));
    out.push(rect(l, h * .6, w, 5, on ? '#8a3a1a' : '#4c1b0d'));
    if (!on) out.push(poly([[l, 0], [l + w * .4, 0], [l, h * .8]], 'rgba(255,220,160,0.14)'));
    return [...out, rect(-2, 0, 4, h, '$gold')];
}
function door(on) {
    const w = 96, h = 138; return [rect(-w / 2 - 8, -8, w + 16, h + 8, '$honey'), rect(-w / 2, 0, w, h, '$auburn'), ...[-1, 1].flatMap(s => [rect(s * 24 - 17, 12, 34, h - 34, on ? '#ffc23c' : '$glass'), circle(s * 7, h * .56, 3.4, '$honey')]), rect(-1, 0, 2, h, '$deep')];
}
const SHINE = { ...glow(.14, 120, '#ffb52a'), lit: 1, lit_fill: '#ffc23c' };
const panel = (width, height, at, art, spots, more = {}) => ({ width, height, at, fill: '$glass', steps: art(false), lit_steps: art(true), ...SHINE, spots, ...more });
const facade = () => ({ bays: { width: 2000 }, storeys: { from: 0, height: WALL, count: 1 },
    bands: [{ from: 0, to: 18, fill: '$deep' }, ...[...STRIPES].reverse().map((fill, i) => ({ from: 178 + i * 10, to: 187 + i * 10, fill })), { from: 232, to: 236, fill: '#ffcf3a', lit: true }],
    panels: [panel(150, 128, 32, on => shopWindow(150, 128, on), [[-330, Y], [-160, Y], [160, Y], [330, Y], [X, -110], [X, 90], [-X, -110], [-X, 90]]), panel(96, 138, 0, door, [[0, Y]])] });

// ----- The awning over the front: bulbs run round its edge, turn about -----
function canopy() {
    const l = -425, w = 850, y0 = Y - 4, low = REACH - 12;
    // each colour's stripes, scallops and all, are one outline: a comb down from the wall
    const comb = k => [[l, y0], ...Array.from({ length: 17 }, (_, i) => { const x = l + (i * 2 + k) * 25; return [[x, y0], [x, low], ...arc(x + 12.5, low, 12.5, 12.5, Math.PI, 0, 6), [x + 25, y0]]; }).flat()];
    const cloth = [poly(comb(1), '$rust'), poly(comb(0), '$gold')];
    const text = (words, x) => ({ shape: 'text', text: words, x, y: y0 + 41, size: 29, weight: 800, family: 'Montserrat, sans-serif', align: 'center', baseline: 'middle', fill: '#ffdf70', ...glow(.03, 60) });
    const bulbs = along(l + 12.5, l + w - 12.5, 50).map(x => circle(x, REACH - 9, 4.2, '#fff0b0', glow(.05, 46)));
    const run = (name, k) => flat(name, CANOPY + 13, bulbs.filter((_, i) => i % 2 === k), { pulse: { period: 1.4, low: .3, on: k ? [.5, 1] : [0, .5] } });
    return [
        ...[-1, 1].map((s, i) => ({ name: `post_${i}`, at: [s * 402, REACH - 22], layers: [{ layer: 0, height: 0, thickness: CANOPY, cover: false, sides: '$gold', steps: [circle(0, 0, 5, '$honey')] }] })),
        { name: 'canopy', at: [0, 0], layers: [{ layer: 0, height: CANOPY, thickness: 12, solid: false, sides: '$rust', steps: [...cloth, rect(-372, y0 + 20, 744, 42, '$deep', { radius: 21, stroke: '$honey', line_width: 3 })] }] },
        flat('words', CANOPY + 12, [text('STELLAR LEMONADE', -160), poly(star(15, 4).map(([x, y]) => [x + 44, y + y0 + 41]), '#fffbe6', glow(.03, 40, '#ffe08a')), text('HOT COFFEE', 212)]),
        run('bulbs_a', 0), run('bulbs_b', 1)
    ];
}

// ----- The terrace on its east side: tables under slices of lemon -----
const TABLES = [[640, -70], [820, 60], [650, 210]];
const table = ([x, y], i) => ({ name: `table_${i}`, at: [x, y], layers: [
    { layer: 0, height: 0, thickness: 37, cover: false, sides: '$auburn', steps: [circle(0, 0, 26, '$honey'), circle(0, 0, 21, '$gold')] },
    { layer: 1, height: 37, thickness: 74, solid: false, cover: false, sides: '$cream', steps: [circle(0, 0, 2.6, '$cream')] },
    { layer: 2, height: 111, thickness: 7, solid: false, sides: '$amber', steps: [circle(0, 0, 66, '$gold'), circle(0, 0, 58, '$cream')] }, { layer: 3, height: 118.5, thickness: .5, solid: false, cover: false, steps: [poly(Array.from({ length: 8 }, (_, k) => { const a = (k + .5) * Math.PI / 4, w = Math.PI / 8 - .055; return [[Math.cos(a) * 5, Math.sin(a) * 5], ...arc(0, 0, 50, 50, a - w, a + w, 5), [Math.cos(a) * 5, Math.sin(a) * 5]]; }).flat(), '#ffd02e', glow(.02, 70)), circle(0, 0, 6, '$rust')] }] });
const stools = ([x, y], i) => ({ name: `stools_${i}`, at: [x, y], layers: [{ layer: 0, height: 0, thickness: 23, solid: false, cover: false, sides: '$wall_lo', steps: [0, 1, 2, 3].map(k => { const a = (k + .5 + i * .3) * Math.PI / 2; return circle(Math.cos(a) * 56, Math.sin(a) * 56, 12, '$rust', { stroke: '$honey', line_width: 2.5 }); }) }] });

// ----- The ground: warm terrazzo, the roof's stripes running from the door to the pavement -----
function grounds() {
    const r = random(77), x0 = -X - 40, x1 = 960, y1 = 537, chips = ['#e0a04a', '#b9561c', '#f3d79a', '#7a3218'], steps = [rect(x0, -Y - 30, x1 - x0, Y + 30 + y1, '#94733c', { radius: 26, stroke: '#5f3a1a', line_width: 6 })];
    for (let x = x0 + 100; x < x1 - 20; x += 100) steps.push(line([[x, -Y - 26], [x, y1 - 4]], 'rgba(255,205,120,0.28)', 2)); for (let y = -Y + 60; y < y1 - 10; y += 100) steps.push(line([[x0 + 4, y], [x1 - 4, y]], 'rgba(255,205,120,0.28)', 2));
    for (let i = 0; i < 620; i++) { const x = x0 + 12 + r() * (x1 - x0 - 24), y = -Y - 16 + r() * (Y + y1 + 4); if (Math.abs(x) > X + 4 || y > Y + 4) steps.push(circle(x, y, 1.6 + r() * 2.6, chips[Math.floor(r() * 4)])); }
    STRIPES.forEach((fill, i) => { for (const s of i ? [-1, 1] : [0]) steps.push(rect(s * i * 21 - 10.5, Y, 21, y1 - Y - 3, fill)); });
    const box = (x, y, w, i) => ({ name: `planter_${i}`, at: [x, y], layers: [
        { layer: 0, height: 0, thickness: 30, cover: false, sides: '$wall_lo', steps: [rect(-w / 2, -15, w, 30, '$auburn', { radius: 6, stroke: '$honey', line_width: 2 })] },
        { layer: 1, height: 30, thickness: 12, solid: false, cover: false, steps: Array.from({ length: Math.round(w / 3.2) }, () => circle((r() - .5) * (w - 14), (r() - .5) * 20, 4 + r() * 3.5, ['#4c6b2c', '#5f7f35', '$gold', '$amber'][Math.floor(r() * 4)])) }] });
    return { extends: 'engine:building', data: { label: "JJ's terrace" }, look: { layer: -60, use: 'jjs:colours' }, components: [{ name: 'ground', at: [0, 0], layers: [{ layer: 0, height: 0, thickness: .2, solid: false, cover: false, steps }] }, box(-330, 500, 260, 0), box(330, 500, 260, 1), box(800, 500, 240, 2)] };
}

const light = (x, y, radius, intensity, color = '#ffe04a') => ({ shape: 'point', position: [x, y], radius, color, intensity, glow: .3 });
const library = {
    library_id: 'jjs',
    description: "JJ's, the lemonade and coffee bar on Crimson Blvd, ours. Written by tools/jjs.mjs: change it there, never here.",
    resources: { colours: { kind: 'part', values: VALUES } },
    templates: {
        building: { extends: 'engine:building', blocks_light: true, data: { label: "JJ's", map_mark: 'map_ui:mark_restaurants' },
            lights: [light(-240, 455, 300, .5), light(240, 455, 300, .5), light(710, 70, 320, .7)],
            components: [
                { name: 'house', at: [0, 0], layers: [{ layer: 0, height: 0, thickness: WALL, sides: '$wall', facade: facade(), steps: [poly(rounded(), '$wall')] }, { layer: 1, height: WALL, thickness: ROOF - WALL, solid: false, sides: '$gold', steps: roof() }] },
                flat('stripes', ROOF, stripes()), flat('name', ROOF + 1, [...letters(48, '#ffd23e', glow(.05, 90)), ...letters(11, '$rust')]),
                { name: 'lemon', at: LEMON, layers: [{ layer: 0, height: ROOF, thickness: 40, solid: false, sides: '$amber', steps: lemon(LEMON_R, glow(.03, 110)) }] },
                ...canopy(), ...TABLES.map(stools), ...TABLES.map(table)],
            look: { layer: 1, lean: 1.6, use: 'jjs:colours' } },
        grounds: grounds()
    }
};
writeFileSync(FILE, JSON.stringify(tidy(library)) + '\n');
console.log(`jjs.json: ${Math.round(JSON.stringify(tidy(library)).length / 1024)} KB, ${library.templates.building.components.length} parts`);
