// Gunfire, stealth and noise: a shot's flash lights the dark round the gun and throws her brass; the dark hides her,
// a lamp or a flash shows her up; what she does is heard, and her noise and theirs leave rings.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { entityLights } from '../../../engine/basement/rendering/index.mjs';
import { gunfire, readGunfire } from '../gunfire.mjs';
import { stealth, readStealth } from '../stealth.mjs';
import { noise, readSoundRings } from '../noise.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena() {
    const registry = createEngineRegistry({ libraries: ['combat', 'weapons', 'player', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    return { engine, registry, run: n => { for (let i = 0; i < n; i++) engine.updateState(); } };
}
const particles = (engine, source) => engine.basement.physics.readParticleSystems().find(s => s.source === source);

test('the records read', () => {
    readGunfire(read('weapons').resources.gunfire); readStealth(read('player').resources.stealth); readSoundRings(read('combat').resources.sound_rings);
    assert.throws(() => readGunfire({ kind: 'gunfire' }), /light_reach/);
    assert.throws(() => readStealth({ kind: 'stealth', dark: 1 }), /lamp/);
    assert.throws(() => readSoundRings({ ...read('combat').resources.sound_rings, step_shoe: 'clogs' }), /step_shoe/);
});

test('a shot flashes at the muzzle with a light as big as its flash, dims and goes; her brass flies, lands and stays', async () => {
    const { engine, registry, run } = await arena(), shots = gunfire({ engine });
    const fpx = registry.getTemplate('weapons:pistol_fpx').data, sniper = registry.getTemplate('weapons:sniper_sara').data;
    const flash = shots.shot(fpx, { at: [100, 100], rotation: 0, elevation: 40, casing: true });
    const [light] = entityLights(flash);
    assert.equal(light.radius, +(fpx.effect_scale * 272).toFixed(2), 'classic: 1.6 times the flash radius (50 for this pistol, 80 across)');
    assert.equal(light.color, fpx.color); assert.equal(light.still, 'stamp', 'stamped, never baked into the light tiles');
    run(1);
    assert.ok(flash.get('look').values.fade < 1, 'it dims'); assert.ok(entityLights(flash)[0].intensity < 1, 'and its light with it');
    run(4); assert.ok(flash.destroyed, 'gone in a twentieth of a second'); assert.equal(shots.flashes, 0);
    const brass = particles(engine, 'weapons:casing_pistol_fpx');
    assert.equal(brass.count, 1);
    assert.ok(brass.y[0] > 100, 'out to the right of the barrel'); assert.ok(brass.x[0] < 100, 'and back');
    run(40);
    const landed = particles(engine, 'weapons:casing_pistol_fpx');
    assert.equal(landed.z[0], 0, 'on the ground'); assert.ok(Math.hypot(landed.x[0] - 92, landed.y[0] - 100) < 25, 'a step from where she stood');
    assert.equal(particles(engine, 'weapons:casing_pistol_fpx_flecks').count, 2, 'two finer flecks as it lands');
    run(60 * 20); assert.equal(particles(engine, 'weapons:casing_pistol_fpx').count, 1, 'it lies there twenty seconds on');
    shots.shot(fpx, { at: [0, 0], rotation: 0 });
    assert.equal(particles(engine, 'weapons:casing_pistol_fpx').count, 1, 'no brass unless the shot asks (classic threw only hers)');
    for (let i = 0; i < 70; i++) shots.shot(sniper, { at: [0, 0], rotation: 0, casing: true });
    assert.equal(particles(engine, 'weapons:casing_sniper_sara').count, 60, 'sixty at most, the oldest giving way');
    assert.equal(shots.shot(registry.getTemplate('weapons:drone_bolt').data, { at: [0, 0] }), null, 'a gun with no flash shows none');
    engine.dispose();
});

test('the dark hides her; a lamp, a lamp behind a wall, a flash and her crouch each count as classic counted them', async () => {
    const { engine, run } = await arena();
    const her = engine.createEntity({ kind: 'character', position: [0, 0] });
    const seen = stealth({ engine, entity: her }), level = engine.active_level;
    let hidden = 0; seen.on('hidden', () => hidden++);
    seen.sense([]); assert.equal(seen.visibility, 1, 'by day she is seen'); assert.equal(her.get('hidden'), false);
    level.night = { tint: 'rgba(10,8,30,.86)' }; level.night_on = true;
    seen.sense([]); assert.equal(seen.visibility, 0, 'at night, out of any light'); assert.equal(her.get('hidden'), true); assert.equal(hidden, 1);
    const lamp = { shape: 'point', position: [100, 0], radius: 300, intensity: 1 };
    seen.sense([lamp]); assert.ok(seen.visibility > .3 && !seen.hidden, `under a lamp she shows (${seen.visibility})`);
    engine.createEntity({ kind: 'static', position: [50, 0], collision_shape: { shape_type: 'box', dimensions: [10, 200] }, height_span: [0, 300] });
    run(1);
    seen.sense([lamp]); assert.ok(seen.hidden, 'its light does not reach her past a wall');
    seen.sense([{ shape: 'point', position: [10, 0], radius: 80, intensity: 1, still: 'stamp' }]); assert.ok(!seen.hidden, 'a flash beside her shows her up');
    seen.sense([{ ...lamp, position: [0, 125] }]);
    const lit = seen.visibility; her.set('visibility_scale', .75); seen.sense([{ ...lamp, position: [0, 125] }]);
    assert.equal(seen.visibility, lit, 'her crouch is read where the guards look'); assert.ok(lit > .3 && seen.hidden, 'and tips her into hiding');
    seen.sense([]); assert.equal(her.get('visibility'), 0);
    level.night_on = false; seen.sense([]); assert.ok(!seen.hidden, 'the night lifts');
    engine.dispose();
});

test('her noises are heard and ring; a burst swells one ring; theirs ring only where they reach her; her steps are heard quietly', async () => {
    const { engine, run } = await arena(), physics = engine.basement.physics;
    const her = engine.createEntity({ kind: 'character', position: [0, 0], data: { step_noise: 1 } });
    const heard = []; let setting = 'mirage';
    const sound = noise({ engine, her: () => her, hear: (at, reach) => heard.push(reach), setting: () => setting });
    sound.emit([0, 0], 700);
    assert.deepEqual(heard, [700]); assert.equal(sound.rings.length, 1);
    sound.emit([0, 0], 800); assert.equal(sound.rings.length, 1, 'a shot just after swells the same ring');
    assert.ok(sound.rings[0].boost > 0 && sound.rings[0].reach === 800);
    sound.emit([400, 0], 800, { theirs: true, source: 'ganger' }); assert.equal(heard.length, 2, 'theirs are not told to the enemies here');
    assert.equal(sound.rings.filter(r => r.theirs).length, 1); assert.equal(sound.rings.find(r => r.theirs).reach, 260, 'an ember ring, kept small');
    sound.emit([2000, 0], 800, { theirs: true, source: 'far' }); assert.equal(sound.rings.filter(r => r.theirs).length, 1, 'out of her hearing, no ring');
    run(31); assert.equal(sound.rings.length, 0, 'gone in half a second');
    physics._emit('animationMarker', { body: her, name: 'footstep_l' }); run(1);
    assert.equal(sound.steps, 1); assert.equal(heard.at(-1), 45, 'soft shoes carry 45'); assert.equal(sound.rings.length, 0, 'a step leaves no ring');
    her.set('step_noise', .35); her.set('shoes', 'heels');
    physics._emit('animationMarker', { body: her, name: 'footstep_r' }); run(1);
    assert.ok(Math.abs(heard.at(-1) - 90 * .35) < 1e-9, 'heels carry 90, a sneak a third of it');
    setting = 'off'; sound.emit([0, 0], 160); assert.equal(sound.rings.length, 0, 'rings off: heard all the same'); assert.equal(heard.at(-1), 160);
    engine.dispose();
});
