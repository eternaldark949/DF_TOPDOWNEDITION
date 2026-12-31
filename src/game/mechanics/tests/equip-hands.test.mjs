// The equip panel's values (equip-hands.mjs), over every weapon she can own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { equipHands, handSlot } from '../equip-hands.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const registry = createEngineRegistry({ libraries: [read('weapons')] }), places = registry.getResource('weapons:carry').places;
const weapon = id => ({ id, data: registry.getTemplate('weapons:' + id).data }), pair = w => places[w.data.holster].hands.length > 1;

test('every weapon she can own shows in her hands: long guns in both, the knuckles one in each, the rest in the main hand', () => {
    const own = Object.entries(read('items').resources).filter(([, item]) => item.slot === 'weapon').map(([id]) => id), two = [], pairs = [];
    for (const id of own) {
        const w = weapon(id), h = equipHands({ weapon: w, pair: pair(w), picture: 'p' });
        assert.equal(h.main.name, w.data.label); assert.equal(h.main.count, w.data.projectile ? '∞' : '--'); assert.equal(h.main.steady, 1);
        if (h.both) two.push(id); if (h.support.held) pairs.push(id);
        assert.ok(!(h.both && h.support.held), 'one weapon in both hands leaves no second one');
    }
    assert.deepEqual(two.sort(), ['blood_pact', 'gatling', 'rifle_rb98', 'sniper_sara', 'sniper_sr86']);
    assert.deepEqual(pairs.sort(), ['golden_retribution', 'maiden_kukris']);
});

test('fists are two empty slots, and only a weapon can be put away', () => {
    const h = equipHands({ away: true });
    assert.deepEqual([h.main.count, h.support.count, h.main.held, h.both, h.away], ['--', '--', false, false, false]);
    assert.equal(equipHands({ weapon: weapon('pistol_fpx'), away: true }).away, true);
});

test('rounds, once a gun counts them, show as a number, a share and a warning; bad ones are refused', () => {
    const gun = weapon('pistol_fpx'), at = loaded => handSlot(gun, { rounds: { loaded, capacity: 250 } });
    assert.deepEqual([at(250).count, at(250).fill, at(250).low], ['250', 1, false]);
    assert.deepEqual([at(50).count, at(50).low], ['50', true]);
    assert.throws(() => at(251), /capacity/); assert.throws(() => handSlot(gun, { stability: { share: 2 } }), /share/);
});

test('hands that work together tire together; a one-handed weapon leaves the support hand steady', () => {
    const stability = { share: .4, state: 'tired' }, support = (id, more) => equipHands({ weapon: id && weapon(id), stability, ...more }).support.steady;
    assert.deepEqual([support('pistol_fpx'), support('blood_pact'), support('golden_retribution', { pair: true }), support(null)], [1, .4, .4, .4]);
    const twin = equipHands({ weapon: weapon('maiden_kukris'), pair: true, stability: { share: .4, state: 'tired', support: { share: .9, state: 'steady' } } });
    assert.deepEqual([twin.main.steady, twin.support.steady, twin.support.state], [.4, .9, 'steady'], 'a pair of blades tires a hand at a time');
});
