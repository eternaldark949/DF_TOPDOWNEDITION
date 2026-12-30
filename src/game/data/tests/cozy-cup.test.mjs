// The Cozy Cafe's roof sign (libraries/cozy-cup.json, written by tools/cozy-cup.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test("the cup in bed lies on the Cozy Cafe's roof, over the house and clear of its terrace's parasols", () => {
    const at = id => read('maps/sdc.json').resources.map.placements.filter(p => p.object === id).map(p => p.at), cafe = read('libraries/landmarks.json').templates.cozy_cafe, { sign } = read('libraries/cozy-cup.json').templates;
    assert.deepEqual(at('cozy_cup:sign'), at('landmarks:cozy_cafe'), 'one sign, where the house stands'); assert.equal(sign.look.lean, cafe.look.lean, 'they lean as one');
    const house = cafe.components.find(c => c.name === 'house').layers.at(-1), roof = house.height + house.thickness, points = sign.components.flatMap(c => c.layers.flatMap(l => l.steps.flatMap(s => s.points.map(([x, y]) => [x + c.at[0], y + c.at[1]]))));
    for (const c of sign.components) for (const l of c.layers) { assert.ok(l.height >= roof - .5, `${c.name} is above the roof`); assert.equal(l.solid, false, 'scenery'); }
    const half = 175 * cafe.scale[0], parasols = Math.min(...cafe.components.filter(c => c.name.startsWith('parasol')).map(c => (c.at[1] - 25) * cafe.scale[1]));
    assert.ok(points.every(([x, y]) => Math.abs(x) < half && y > -half && y < parasols));
});

test('the cup is a solid: its staves turn round it, each in its own tilted plane, and it narrows from lid to foot', () => {
    const { sign } = read('libraries/cozy-cup.json').templates, staves = sign.components.filter(c => c.name.startsWith('cup_')).map(c => c.layers[0]), wide = name => { const all = sign.components.filter(c => c.name.startsWith(name)).flatMap(c => c.layers[0].steps.flatMap(s => s.points.map(([x, y]) => (x + c.at[0]) * .9 - (y + c.at[1]) * .435))); return Math.max(...all) - Math.min(...all); };
    assert.ok(staves.length > 30 && new Set(staves.map(l => l.slope.join())).size > 30, 'no two staves lie alike'); assert.ok(wide('rim_') > wide('cup_'), 'the lid is wider than the cup');
    for (const c of sign.components) for (const l of c.layers) if (l.slope) assert.ok(l.slope.every(v => Math.abs(v) <= 10) && l.thickness > 0, c.name);
});

test('it is painted as the game is: few flat tones, no gradients, and at night only its lines and letters are lit', () => {
    const { sign } = read('libraries/cozy-cup.json').templates, steps = sign.components.flatMap(c => c.layers.flatMap(l => l.steps.map(s => [c.name.split('_')[0], s])));
    assert.ok(steps.every(([, s]) => typeof s.fill === 'string')); for (const part of ['cup', 'pillow']) assert.ok(new Set(steps.filter(([p]) => p === part).map(([, s]) => s.fill)).size <= 4, part);
    assert.deepEqual([...new Set(steps.filter(([, s]) => s.emits).map(([p]) => p))].sort(), ['face', 'hem', 'ink']); assert.equal(sign.components.find(c => c.name === 'bed').layers[0].cover, true);
});
