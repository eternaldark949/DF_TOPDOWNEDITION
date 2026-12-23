import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { barrelHeat, overheat, moltenValues, readBarrelHeat, readOverheat, showHeat } from '../barrel-heat.mjs';

const weapons = JSON.parse(readFileSync(new URL('../../data/libraries/weapons.json', import.meta.url)));

test('a cold barrel draws no glow; classic\'s three strips climb from deep red to white-hot', () => {
    assert.deepEqual(moltenValues(0), { heat_0: 0, heat_1: 0, heat_2: 0, heat_glow: 0, heat_tip: 0 });
    const warm = moltenValues(.3), hot = moltenValues(.75), full = moltenValues(1);
    assert.ok(warm.heat_0 > 0 && warm.heat_2 === 0, 'warm: the deep red strip');
    assert.ok(hot.heat_1 > 0 && hot.heat_2 > 0 && hot.heat_0 === 0, 'hot: orange into white');
    assert.equal(full.heat_2, .85); assert.equal(full.heat_glow, .25); assert.equal(full.heat_tip, .16);
    assert.ok(moltenValues(.5).heat_glow < full.heat_glow, 'brighter by the square of the heat');
});

test('the Gatling Gunner\'s barrels heat at classic\'s rate while it fires and cool after', () => {
    const b = barrelHeat(weapons.templates.gatling_gunner.data.barrel_heat);
    for (let i = 0; i < 60; i++) b.update(1 / 60, true);
    assert.ok(Math.abs(b.heat - 1.11) < 1e-9 || b.heat === 1, 'a second of fire: full');
    assert.equal(b.heat, 1);
    b.update(1, false);
    assert.ok(Math.abs(b.heat - .58) < 1e-9);
    b.update(5, false); assert.equal(b.heat, 0);
    assert.throws(() => readBarrelHeat({ rise: 1 }), /cool/);
});

test('her gatling overheats when full, never fires then, and stays locked until it has cooled all the way', () => {
    const data = weapons.templates.gatling.data, h = overheat(data.overheat);
    let shots = 0;
    while (h.ready) { assert.equal(h.shot(), true); shots++; h.update(data.fire_interval); }
    assert.equal(h.heat, 1); assert.equal(h.overheated, true);
    assert.ok(shots > 20 && shots < 60, `a long burst before it locks (${shots} shots)`);
    assert.equal(h.shot(), false, 'never fires at 100%');
    h.update(1);
    assert.ok(h.heat < 1 && h.overheated && !h.ready && h.shot() === false, 'still locked as it cools');
    for (let t = 0; t < 4 && h.overheated; t += .1) h.update(.1);
    assert.equal(h.overheated, false); assert.equal(h.heat, 0); assert.equal(h.ready, true);
    h.shot(); h.update(.1); assert.equal(h.heat, data.overheat.per_shot, 'it waits its delay before cooling');
    assert.throws(() => readOverheat({ per_shot: .1, cool: .1, delay: 0, resume: 1 }), /resume/);
});

test('the drawing shows the heat only where it changed', () => {
    let sets = 0;
    const look = { layer: 5, values: { ...moltenValues(0) } };
    const item = { get: () => look, set: (_, next) => { sets++; Object.assign(look, next); } };
    showHeat([item], 0); assert.equal(sets, 0);
    showHeat([item], .8); assert.equal(sets, 1); assert.equal(look.values.heat_2 > 0, true); assert.equal(look.layer, 5);
    showHeat([item], .8); assert.equal(sets, 1);
});

test('her gatling is in the weapons catalog, her loadout and every save', () => {
    assert.ok(weapons.resources.catalog.entries.includes('gatling'));
    for (const id of ['gatling_gunner', 'warden_gatling', 'gatling']) assert.deepEqual(weapons.templates[id].look.values, moltenValues(0));
    const player = JSON.parse(readFileSync(new URL('../../data/libraries/player.json', import.meta.url)));
    assert.ok(player.resources.start.items.some(([id]) => id === 'items:gatling'));
    assert.deepEqual(player.resources.start.grants, [['items:gatling', 1]]);
});
