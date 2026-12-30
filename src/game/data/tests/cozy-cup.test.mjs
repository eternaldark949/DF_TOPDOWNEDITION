// The Cozy Cafe's roof sign (libraries/cozy-cup.json, written by tools/cozy-cup.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test("the cup in bed lies on the Cozy Cafe's roof, over the house and clear of its terrace's parasols", () => {
    const at = id => read('maps/sdc.json').resources.map.placements.filter(p => p.object === id).map(p => p.at), cafe = read('libraries/landmarks.json').templates.cozy_cafe, { sign } = read('libraries/cozy-cup.json').templates;
    assert.deepEqual(at('cozy_cup:sign'), at('landmarks:cozy_cafe'), 'one sign, where the house stands'); assert.equal(sign.look.lean, cafe.look.lean, 'they lean as one');
    const house = cafe.components.find(c => c.name === 'house').layers.at(-1), roof = house.height + house.thickness, points = sign.components.flatMap(c => c.layers.flatMap(l => l.steps.flatMap(s => s.points)));
    for (const c of sign.components) for (const l of c.layers) { assert.ok(l.height >= roof, `${c.name} is above the roof`); assert.equal(l.solid, false, 'scenery'); }
    const half = 175 * cafe.scale[0], parasols = Math.min(...cafe.components.filter(c => c.name.startsWith('parasol')).map(c => (c.at[1] - 25) * cafe.scale[1]));
    assert.ok(points.every(([x, y]) => Math.abs(x) < half && y > -half && y < parasols));
});
