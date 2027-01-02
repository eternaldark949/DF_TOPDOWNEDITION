import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { barrelSpin } from '../barrel-heat.mjs';
import { readWindUp, windUp } from '../wind-up.mjs';

const lib = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url)));
const guns = lib('weapons').templates, data = { ...guns.gatling_body.data, ...guns.gatling.data }, STEP = 1 / 60;
function gun() {
    const slows = [], engine = { slowTime: (scale, options) => { const slow = { scale, ...options, ended: null }; slows.push(slow); return ramp => { slow.ended ??= ramp; }; } };
    const spin = barrelSpin(data.barrel_spin), wind = windUp({ engine, record: data.wind_up, spin, top: data.barrel_spin.speed });
    const step = how => { const turning = wind.update(STEP, how); spin.update(STEP, turning ? 1 : 0); return turning; };
    return { slows, spin, wind, step };
}

test('held from still, her gatling winds up in slow motion like the scope\'s, then may fire as time eases back', () => {
    const { slows, wind, step } = gun();
    assert.equal(slows.length, 0); assert.equal(wind.wound, false);
    let steps = 0, brace = 0; while (!wind.wound && steps < 120) { step({ trigger: true }); assert.ok(wind.brace >= brace); brace = wind.brace; steps++; }
    assert.ok(steps * STEP > .2 && steps * STEP < .4, `a moment (${(steps * STEP).toFixed(2)} s of the game)`);
    assert.equal(slows.length, 1, 'one slow motion for it'); assert.equal(slows[0].slot, 'wind_up');
    assert.equal(slows[0].scale, lib('combat').resources.scope.slow, 'as slow as the scope'); assert.equal(slows[0].ended, null);
    assert.ok(brace > .8, 'braced as it comes up to speed');
    step({ trigger: true }); assert.equal(slows[0].ended, data.wind_up.ramp_out); assert.equal(wind.winding, false);
    for (let i = 0; i < 12; i++) step({ trigger: true });
    assert.equal(wind.brace, 0, 'out of the brace'); assert.equal(slows.length, 1, 'not slowed again while it fires');
});

test('still turning from the last burst it is ready at once; run down, it winds up again', () => {
    const { slows, wind, step } = gun();
    for (let i = 0; i < 60; i++) step({ trigger: true });
    for (let i = 0; i < 12; i++) step();
    assert.ok(wind.wound); step({ trigger: true }); assert.equal(slows.length, 1);
    for (let i = 0; i < 120; i++) step();
    step({ trigger: true }); assert.equal(slows.length, 2);
});

test('let go early, time eases back with no shot due; a single press is kept until it is wound', () => {
    const held = gun(); for (let i = 0; i < 5; i++) held.step({ trigger: true });
    held.step(); assert.ok(held.slows[0].ended !== null); assert.equal(held.wind.asked, false);
    const tapped = gun(); tapped.step({ press: true });
    for (let i = 0; i < 40 && !tapped.wind.wound; i++) tapped.step();
    assert.ok(tapped.wind.wound && tapped.wind.asked); tapped.wind.fired(); assert.equal(tapped.step(), false);
});

test('overheated or put away nothing winds, and stopping gives time back', () => {
    const { slows, wind, step } = gun();
    assert.equal(step({ trigger: true, press: true, able: false }), false); assert.equal(slows.length, 0); assert.equal(wind.asked, false);
    step({ trigger: true }); wind.stop(0); assert.equal(slows[0].ended, 0); assert.equal(wind.brace, 0);
    assert.throws(() => readWindUp({ ...data.wind_up, slow: 0 }), /slow/); assert.throws(() => readWindUp({ ...data.wind_up, spin: 1 }), /Unknown/);
    assert.ok(lib('wardrobe').resources.preview_combat_clips.clips.some(c => c.clip_id === data.brace_clip), 'its brace is one of her clips');
});
