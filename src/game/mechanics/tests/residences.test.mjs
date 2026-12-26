// Whose unit it is, and the ways a door offers her (residences.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { residences, readResidences } from '../residences.mjs';

const read = file => JSON.parse(readFileSync(new URL(`../../data/${file}`, import.meta.url), 'utf8')).resources;
const record = read('libraries/home.json').residences;
const make = () => { const kept = {}; return { kept, units: residences({ engine: { directory: { assets: { getResource: () => record } }, saves: { section: (name, section) => { kept[name] = section; } } } }) }; };

test('anyone may use a building; the way up to a unit is for whoever has it', () => {
    const { units, kept } = make(), lift = { target: 'apt_949', label: 'Lift · Apartment 949', unit: 'apt_949', also: null };
    const door = { target: 'silver_queen_lobby', label: 'Enter the Silver Queen', unit: null, also: { target: 'apt_949', label: 'Home · 949', unit: 'apt_949' } };
    assert.deepEqual(units.ways(door).main, { target: 'silver_queen_lobby', label: 'Enter the Silver Queen', open: true });
    assert.equal(units.ways(door).also.target, 'apt_949'); assert.ok(units.ways(lift).main.open);
    units.revoke('apt_949');
    assert.ok(units.ways(door).main.open, 'the lobby is anyone\'s'); assert.equal(units.ways(door).also, null, 'no short way home');
    assert.deepEqual(units.ways(lift).main, { target: 'apt_949', label: record.refused, open: false });
    const saved = kept['home.units'].capture(); assert.deepEqual(saved, []);
    assert.equal(units.grant('ashgrove_unit'), true); assert.equal(units.grant('ashgrove_unit'), false); assert.deepEqual(units.units, ['ashgrove_unit']);
    kept['home.units'].restore(saved); assert.ok(!units.has('ashgrove_unit'));
    kept['home.units'].reset(); assert.ok(units.has('apt_949'), 'a new game starts with hers');
    assert.throws(() => kept['home.units'].check({}), /list/); assert.throws(() => readResidences({ kind: 'residences', start: [] }), /refused/);
});

// (the Ashgrove's lift names its unit before the home is built: nobody has it, so it only ever says who it is for)
test('every unit named by a way in is a home, and every home can be left for the street', () => {
    const maps = Object.fromEntries(['apt_949', 'silver_queen_lobby', 'ashgrove_lobby', 'sdc'].map(id => [id, read(`maps/${id}.json`).map]));
    const ways = map => (map.triggers ?? []).filter(t => t.role === 'transition').flatMap(t => [t.data, t.data.also].filter(Boolean));
    for (const [id, map] of Object.entries(maps)) for (const way of ways(map)) if (way.unit && way.unit !== 'ashgrove_unit') assert.ok(maps[way.unit].home, `${id}: ${way.label}`);
    assert.ok(!maps.ashgrove_unit && !record.start.includes('ashgrove_unit'));
    for (const unit of record.start) assert.ok(ways(maps[unit]).some(w => w.target === 'sdc'));
});
