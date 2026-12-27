// Night vision, the scope and the quick draw on the engine with the game's own data: night vision eases the dark away
// and greys the picture in a slot of its own; the scope eases in, sways then steadies, slows time while her focus
// lasts and gives it back; a quick draw fires a moment after the release, drops a release while recovering, and
// holsters again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { nightVision, scope } from '../sights.mjs';
import { quickDraw } from '../quick-draw.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena() {
    const registry = createEngineRegistry({ libraries: ['time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    class Night extends gameLevel { night_scale = 1; look_scale = 1; setLookScale(context, amount) { assert.ok(context.basement); this.look_scale = amount; } }
    engine.registerLevel('arena', Night); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, 0] }, { lifetime: 'session' });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    const frames = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.lobby.clock.jacks.timeScale(1000 / 60); engine.updateState(); } };
    return { engine, her, run, frames };
}

test('night vision eases the dark and the map\'s own look away, lays its own, and back', async () => {
    const { engine, run } = await arena();
    const nv = nightVision({ engine });
    nv.toggle(true); run(.2);
    assert.ok(nv.intensity > .5 && nv.intensity < 1, `easing in: ${nv.intensity}`);
    run(1.5);
    assert.equal(nv.intensity, 1); assert.equal(engine.active_level.night_scale, 0, 'the dark lifted');
    assert.equal(engine.active_level.look_scale, 0, 'the map\'s own grade is out from under it');
    const grade = engine.basement.render?.getEffects().frame.find(e => e.type === 'grade');
    if (engine.basement.render) assert.equal(grade.saturation, 0);
    nv.toggle(); run(2);
    assert.equal(nv.intensity, 0); assert.equal(engine.active_level.night_scale, 1); assert.equal(engine.active_level.look_scale, 1);
    engine.dispose();
});

test("Ms. Jean's soda turns night vision rosy pink and plain sight a little warmer, and it wears off", async () => {
    const { engine, run } = await arena(), laid = {};
    let jean = false;
    engine.basement.render.setEffects = (effects, { amount, slot }) => { laid[slot] = effects && { ...effects.find(e => e.type === 'grade'), amount }; };
    const nv = nightVision({ engine, has: id => id === 'status:jean_charm' && jean });
    nv.toggle(true); run(2);
    const { hue, saturation } = laid.night_vision; assert.equal(saturation, 0, 'one silver tone without it'); assert.ok(!laid.rosy);
    jean = true; run(2);
    assert.equal(nv.rosy, 1); assert.ok(laid.night_vision.hue_amount > .4); assert.ok(laid.night_vision.saturation > 0); assert.notEqual(laid.night_vision.hue, hue, 'pink');
    nv.toggle(false); run(2);
    assert.equal(laid.night_vision, null); assert.ok(laid.rosy.hue_amount > 0 && laid.rosy.hue_amount < .15, 'a faint warmth');
    jean = false; run(2); assert.equal(laid.rosy, null);
    engine.dispose();
});

test('the scope eases in, sways then steadies, slows time while her focus lasts, then gives it back', async () => {
    const { engine, her, frames } = await arena();
    let up = false;
    const sight = scope({ engine, entity: her, scoping: () => up, shot: () => ({ from: [0, 0], angle: 0 }) });
    engine.createEntity({ kind: 'static', position: [400, 0], collision_shape: { shape_type: 'box', dimensions: [10, 200] } }, { lifetime: 'session' });
    assert.equal(sight.view(), null);
    up = true; frames(.5);
    const v = sight.view();
    assert.ok(v.k > .9, 'in'); assert.ok(Math.abs(v.far - 395) < 2, `the lane stops at the wall: ${v.far}`);
    assert.ok(engine.time_scale < .5, `slowed: ${engine.time_scale}`);
    frames(.4); assert.equal(sight.view().steady, 1, 'steady after 0.6 s');
    frames(3); assert.equal(engine.time_scale, 1, 'her focus ran out: time is back');
    up = false; frames(1); assert.equal(sight.view(), null);
    assert.ok(sight.focus > .1 && sight.focus < 1, 'it refills');
    engine.dispose();
});

test('a quick draw fires a moment after the release, drops a release while recovering, and holsters again', async () => {
    const { engine, run } = await arena();
    const log = [];
    const q = quickDraw({ engine, draw: a => log.push(['draw', a]), fire: a => log.push(['fire', a]), holster: () => log.push(['holster']) });
    assert.equal(q.request(0), false, 'not armed');
    q.arm(); assert.deepEqual(log, [['holster']]);
    assert.ok(q.request(1)); run(.05); assert.equal(log.filter(l => l[0] === 'fire').length, 0);
    run(.1); assert.deepEqual(log.at(-1), ['fire', 1]);
    run(.2); assert.equal(q.phase, 'ready'); assert.deepEqual(log.at(-1), ['holster']);
    assert.equal(q.request(2), false, 'recovering: dropped');
    run(.4); assert.ok(q.request(2));
    q.cancel(); assert.equal(q.armed, false);
    engine.dispose();
});
