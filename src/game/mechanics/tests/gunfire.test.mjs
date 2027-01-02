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

test('no street lamp\'s own post hides her from its light, wherever the camera is; a wall and a building\'s far side still do', async () => {
    const registry = createEngineRegistry({ libraries: ['player', 'time', 'surfaces', 'city'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('street', class extends gameLevel {}); await engine.loadLevel('street'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [5000, 5000] }), seen = stealth({ engine, entity: her }), level = engine.active_level;
    level.night = { tint: 'rgba(26,7,40,0.7)' }; level.night_on = true;
    // (the night's lamps lean with the camera: where each is drawn, as the city's view leans it)
    const leaning = (cx, cy) => ({ k: h => 1 + h / 1500, scaled: (x, y, k) => [cx + (x - cx) * k, cy + (y - cy) * k] });
    const views = [null, leaning(0, 0), leaning(120, 0), leaning(-120, 0), leaning(0, 120), leaning(0, -120)];
    const lamps = Object.keys(read('city').templates).filter(name => /^street_lamp/.test(name) && registry.getTemplate(`city:${name}`).lights);
    assert.ok(lamps.length >= 32, `every street lamp is asked (${lamps.length})`);
    for (const name of lamps) {
        const lamp = engine.createObject(`city:${name}`, [0, 0]);
        engine.updateState();
        for (const view of views) {
            const lights = entityLights(lamp, { view });
            assert.ok(lights.every(l => l.carrier === lamp.entity_id), 'a light names what carries it');
            for (let i = 0; i < 24; i++) for (const reach of [45, 80, 110]) {
                const a = i * Math.PI / 12; her.moveTo(Math.cos(a) * reach, Math.sin(a) * reach);
                seen.sense(lights); assert.ok(!seen.hidden, `${name}: seen ${reach} out at ${i * 15} degrees (${seen.visibility})`);
            }
        }
        assert.equal(entityLights(lamp)[0].shows, 1.9, 'every street lamp shows her up as much');
        // Its pool, as the city's night draws it: lit out to four and a half metres, her crouch hides her there, and past six it is dark.
        const pool = entityLights(lamp), [x, y] = pool[0].base;
        her.moveTo(x, y + 225); seen.sense(pool); assert.ok(!seen.hidden, `${name}: seen in its pool (${seen.visibility})`);
        her.set('visibility_scale', .75); seen.sense(pool); assert.ok(seen.hidden, `${name}: but not crouched at its edge`); her.set('visibility_scale', 1);
        her.moveTo(x, y + 300); seen.sense(pool); assert.ok(seen.hidden, `${name}: the dark past it hides her`);
        lamp.destroy();
    }
    // A wall between, and a lamp on a building's near face with her behind the building.
    const post = { shape: 'point', radius: 575, intensity: 1, position: [0, 0], base: [0, 0], carrier: -1 };
    const wall = engine.createEntity({ kind: 'static', position: [60, 0], collision_shape: { shape_type: 'box', dimensions: [10, 200] }, height_span: [0, 300] });
    engine.updateState(); her.moveTo(110, 0);
    seen.sense([post]); assert.ok(seen.hidden, 'a wall beside a lamp still throws its dark');
    wall.destroy();
    const house = engine.createEntity({ kind: 'static', position: [100, 0], collision_shape: { shape_type: 'box', dimensions: [190, 400] }, height_span: [0, 300] });
    engine.updateState();
    const sconce = { ...post, carrier: house.entity_id };
    her.moveTo(-60, 0); seen.sense([sconce]); assert.ok(!seen.hidden, 'in front of the house its lamp shows her');
    her.moveTo(215, 0); seen.sense([sconce]); assert.ok(seen.hidden, 'behind it, it does not');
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
