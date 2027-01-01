import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { barrelHeat, barrelSpin, barrelWhine, readBarrelWhine, overheat, gunValues, readBarrelHeat, readBarrelSpin, readOverheat, showHeat } from '../barrel-heat.mjs';

const weapons = JSON.parse(readFileSync(new URL('../../data/libraries/weapons.json', import.meta.url)));
// (the three gatlings share `gatling_body`: a template's data over its parents', as the registry reads it)
const family = id => { const t = weapons.templates[id]; return t ? [...family(t.extends?.split(':')[1]), id] : []; };
const gunData = id => Object.assign({}, ...family(id).map(name => weapons.templates[name].data));

test('a cold barrel draws no glow; classic\'s three strips climb from deep red to white-hot', () => {
    const cold = gunValues(0), strips = (v, n) => Math.max(...[0, 1, 2, 3, 4, 5].map(s => v[`heat_${s}_${n}`]));
    for (let n = 0; n < 3; n++) assert.equal(strips(cold, n), 0);
    assert.equal(cold.heat_glow, 0); assert.equal(cold.heat_tip, 0);
    const warm = gunValues(.3), hot = gunValues(.75), full = gunValues(1);
    assert.ok(strips(warm, 0) > 0 && strips(warm, 2) === 0, 'warm: the deep red strip');
    assert.ok(strips(hot, 1) > 0 && strips(hot, 2) > 0 && strips(hot, 0) === 0, 'hot: orange into white');
    assert.equal(strips(full, 2), 1, 'white-hot, the barrel facing us brightest');
    assert.equal(full.heat_glow, .25); assert.equal(full.heat_tip, .16); assert.equal(full.heat_radius, 28);
    assert.ok(gunValues(.5).heat_glow < full.heat_glow, 'brighter by the square of the heat');
});

test('the six barrels turn round the cylinder as classic\'s did: back ones drawn first, the near ones lit', () => {
    const at = turn => gunValues(0, turn), ys = v => [0, 1, 2, 3, 4, 5].map(s => v[`barrel_y_${s}`]);
    assert.notDeepEqual(ys(at(0)), ys(at(.4)), 'turning moves them');
    assert.deepEqual(ys(at(.2)), ys(at(.2 + Math.PI / 3)), 'a sixth of a turn later the six are where they were');
    for (const turn of [0, .3, .9]) {
        const v = at(turn), front = v.barrel_body_5, back = v.barrel_body_0;
        assert.ok(parseInt(front.slice(1, 3), 16) > parseInt(back.slice(1, 3), 16), `the near barrel lit brighter than the far one at ${turn}`);
        assert.ok(ys(v).every(y => y >= -9.6 && y <= 6.4), `within the cylinder (${ys(v)})`);
    }
});

test('the barrels spin up to classic\'s speed, and run down slowly after', () => {
    const spin = barrelSpin(gunData('gatling_gunner').barrel_spin);
    spin.update(.2, 1); assert.ok(spin.speed > 8 && spin.speed < 19.2, 'winding up');
    for (let i = 0; i < 60; i++) spin.update(1 / 60, 1);
    assert.equal(spin.speed, 19.2);
    spin.update(.5, 0); assert.ok(spin.speed > 10, 'still running down half a second later');
    spin.update(2, 0); assert.equal(spin.speed, 0);
    assert.throws(() => readBarrelSpin({ speed: 1, spin_up: 1 }), /spin_down/);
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
    const look = { layer: 5, values: { ...gunValues(0) } };
    const item = { get: () => look, set: (_, next) => { sets++; Object.assign(look, next); } };
    showHeat([item], 0); assert.equal(sets, 0);
    showHeat([item], .8); assert.equal(sets, 1); assert.equal(look.values.heat_5_2 > 0, true); assert.equal(look.layer, 5);
    showHeat([item], .8); assert.equal(sets, 1);
    showHeat([item], .8, 1); assert.equal(sets, 2, 'turned, it is drawn again');
});

test('her gatling is in the weapons catalog, her loadout and every save', () => {
    assert.ok(weapons.resources.catalog.entries.includes('gatling'));
    assert.deepEqual(weapons.templates.gatling_body.look.values, gunValues(0));
    // one gun three ways: what they share is the base's alone, so the wardens' turns and glows as the Gunner's does
    const shared = Object.keys(weapons.templates.gatling_body.data);
    for (const id of ['gatling_gunner', 'warden_gatling', 'gatling']) {
        assert.ok(family(id).includes('gatling_body'), id);
        assert.ok(shared.every(name => gunData(id)[name] !== undefined));
        assert.deepEqual(readBarrelSpin(gunData(id).barrel_spin), weapons.templates.gatling_body.data.barrel_spin, `${id}'s barrels turn`);
    }
    assert.deepEqual(readBarrelHeat(gunData('warden_gatling').barrel_heat), gunData('gatling_gunner').barrel_heat);
    const player = JSON.parse(readFileSync(new URL('../../data/libraries/player.json', import.meta.url)));
    assert.ok(player.resources.start.items.some(([id]) => id === 'items:gatling'));
    assert.ok(player.resources.start.grants.some(([id]) => id === 'items:gatling'));
});

test('her gatling\'s barrels whine higher and louder as they wind up, quieter under the shots, and lower as they run down to silence', () => {
    const data = gunData('gatling'), sounds = JSON.parse(readFileSync(new URL('../../data/libraries/sounds.json', import.meta.url)));
    assert.equal(sounds.resources[data.barrel_whine.hum.split(':')[1]].kind, 'hum');
    let now = null, held = 0, stopped = 0;
    const audio = { holdSound: (hum, sound) => { held++; now = sound; return { set: s => { now = s; }, stop: () => { stopped++; now = null; } }; } };
    const spin = barrelSpin(data.barrel_spin), whine = barrelWhine({ audio, record: data.barrel_whine, spin, top: data.barrel_spin.speed });
    whine.update({ at: [0, 0] }); assert.equal(held, 0, 'still, silent');
    let pitch = 0, volume = 0;
    for (let i = 0; i < 27; i++) { spin.update(1 / 60, 1); whine.update({ at: [0, 0] }); assert.ok(now.pitch >= pitch && now.volume >= volume); pitch = now.pitch; volume = now.volume; }
    assert.ok(pitch > .99 && volume > .99 && held === 1, `one voice, up to full (${pitch})`);
    whine.update({ at: [0, 0], firing: true }); assert.equal(now.volume, data.barrel_whine.firing);
    spin.update(.5, 0); whine.update({ at: [0, 0] }); assert.ok(now.pitch < pitch && now.pitch > data.barrel_whine.low);
    whine.update({ at: [0, 0], in_hand: false }); assert.equal(stopped, 1, 'put away, silent');
    whine.update({ at: [0, 0] }); spin.update(5, 0); whine.update({ at: [0, 0] }); assert.equal(stopped, 2); assert.equal(whine.sounding, false);
    assert.throws(() => readBarrelWhine({ ...data.barrel_whine, low: 0 }), /low/); assert.throws(() => readBarrelWhine({ ...data.barrel_whine, pitch: 1 }), /Unknown/);
});
