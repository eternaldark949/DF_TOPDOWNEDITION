// JJ's on its lot (libraries/jjs.json, written by tools/jjs.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { physicsSystem } from '../../../engine/basement/physics/index.mjs';
import { createEngineRegistry, mapDefinition } from '../../../engine/directory/index.mjs';
import { createObject } from '../../../engine/penthouse/index.mjs';

const folder = name => readdirSync(new URL(`../${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(`../${name}/${f}`, import.meta.url), 'utf8')));
const libraries = [...folder('libraries'), ...folder('maps'), JSON.parse(readFileSync(new URL('../../../engine/penthouse/examples/bar-cart.json', import.meta.url), 'utf8'))];

test("JJ's stands between the Cozy Cafe and Torque Auto, off the pavement, and she can walk up to its door and among its tables", () => {
    const p = new physicsSystem({ asset_library: createEngineRegistry({ libraries }) }), city = mapDefinition(p.elements.asset_library, 'sdc:map');
    const at = id => city.placements.find(o => o.object === id).at, [x, y] = at('jjs:building'), block = city.blocks.find(b => b.name === 'block_2_6');
    assert.deepEqual(at('jjs:grounds'), [x, y]);
    assert.ok(x - 540 > at('landmarks:cozy_cafe')[0] + 437.5 && x + 960 < at('landmarks:torque_auto')[0] - 875, 'clear of both its neighbours');
    assert.ok(y - 355 > block.y && y + 537 <= block.y + block.h, 'its terrace ends where the pavement starts');
    createObject(p.elements, 'jjs:building', [x, y]); createObject(p.elements, 'jjs:grounds', [x, y]);
    const hits = (px, py) => p.overlapShape({ collision_shape: { shape_type: 'circle', radius: 20 }, position: [px, py] }).length;
    for (let py = y + 350; py < y + 600; py += 10) assert.equal(hits(x, py), 0, `the way to its door is clear at ${py}`);
    for (let py = y - 300; py < y + 460; py += 10) assert.equal(hits(x + 560, py), 0, `and the way between the wall and the tables at ${py}`);
    assert.ok(hits(x, y + 310) > 0 && hits(x + 490, y) > 0 && hits(x - 490, y) > 0, 'its walls stop her'); assert.ok(hits(x + 640, y - 70) > 0 && hits(x - 330, y + 500) > 0, 'so do a table and a planter');
});
