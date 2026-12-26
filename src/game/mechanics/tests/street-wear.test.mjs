import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readStreetWardrobe, streetLook, dressPerson } from '../street-wear.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url)));
// the city's street wardrobe as the game reads it: registered, so the part it `use`s is filled in
const streetWardrobe = createEngineRegistry({ libraries: ['libraries/wardrobe', 'maps/sdc'].map(read) }).getResource('sdc:street_wardrobe');
const catalog = JSON.parse(readFileSync(new URL('../../data/libraries/cosmetics.json', import.meta.url))).resources.catalog.items;

test('the city dresses its people from the catalog: one of each list, extras by their share', () => {
    const record = readStreetWardrobe(streetWardrobe);
    for (const list of record.wardrobe) for (const id of list) assert.ok(catalog[id], `${id} is in the catalog`);
    for (const { items } of record.extras) for (const id of items) assert.ok(catalog[id], `${id} is in the catalog`);
    let n = 0; const dice = () => (n = (n * 9301 + 49297) % 233280) / 233280;
    const looks = Array.from({ length: 200 }, () => streetLook(record, dice));
    assert.ok(looks.every(l => l.length >= record.wardrobe.length));
    assert.ok(new Set(looks.map(l => l[0])).size > 6, 'many outfits');
    const worn = [], set = [];
    dressPerson({ wear: (g, o) => worn.push([g, o.values]), setLook: v => set.push(v) }, ['outfit_casual', 'skin_deep', 'nope'], catalog);
    assert.equal(worn.length, catalog.outfit_casual.wear.length); assert.deepEqual(set, [catalog.skin_deep.look]);
    assert.throws(() => readStreetWardrobe({ wardrobe: [[]] })); assert.throws(() => readStreetWardrobe({ extras: [{ share: 2, items: ['a'] }] })); assert.throws(() => readStreetWardrobe({ wear: [] }));
});
