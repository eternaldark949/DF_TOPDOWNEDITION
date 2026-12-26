// The Ashgrove on its plot (libraries/ashgrove.json, written by tools/ashgrove.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { physicsSystem } from '../../../engine/basement/physics/index.mjs';
import { rowPlacements } from '../../../engine/basement/maps/index.mjs';
import { createEngineRegistry, mapDefinition } from '../../../engine/directory/index.mjs';
import { createObject } from '../../../engine/penthouse/index.mjs';

const folder = name => readdirSync(new URL(`../${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(`../${name}/${f}`, import.meta.url), 'utf8')));
const libraries = [...folder('libraries'), ...folder('maps'), JSON.parse(readFileSync(new URL('../../../engine/penthouse/examples/bar-cart.json', import.meta.url), 'utf8'))];

test('the Ashgrove stands in its block, clear of the houses behind it, and the pavement under its canopy is walkable', () => {
    const p = new physicsSystem({ asset_library: createEngineRegistry({ libraries }) }), city = mapDefinition(p.elements.asset_library, 'sdc:map');
    const at = id => city.placements.find(o => o.object === id).at, [x, y] = at('ashgrove:building'), block = city.blocks.find(b => b.name === 'block_14_8');
    assert.deepEqual(at('ashgrove:grounds'), [x, y]);
    const walls = { left: x - 1025, right: x + 1025, top: y - 587, bottom: y + 462 };
    assert.ok(walls.left > block.x && walls.right < block.x + block.w && walls.top > block.y && walls.bottom < block.y + block.h);
    const behind = rowPlacements(city).filter(o => o.at[0] > block.x && o.at[0] < block.x + block.w && o.at[1] > block.y && o.at[1] < block.y + block.h);
    assert.ok(behind.length >= 3, 'a row of houses on Ashgrove St'); for (const house of behind) assert.ok(house.at[1] + 313 < walls.top, 'behind it, not in it');
    createObject(p.elements, 'ashgrove:building', [x, y]); createObject(p.elements, 'ashgrove:grounds', [x, y]);
    const hits = (px, py) => p.overlapShape({ collision_shape: { shape_type: 'circle', radius: 20 }, position: [px, py] }).length;
    for (let py = y + 490; py < y + 800; py += 10) assert.equal(hits(x, py), 0, `the way to its door is clear at ${py}`);
    for (const px of [x - 90, x + 90]) assert.equal(hits(px, y + 660), 0, 'under the canopy, between its posts'); assert.ok(hits(x + 114, y + 682) > 0, 'its post stands');
    for (const px of [x - 700, x + 700]) assert.ok(hits(px, y + 545) > 0, 'the hedges are hedges');
    assert.ok(hits(x, y + 440) > 0 && hits(x - 700, y) > 0 && hits(x + 700, y) > 0, 'its walls stop her');
});
