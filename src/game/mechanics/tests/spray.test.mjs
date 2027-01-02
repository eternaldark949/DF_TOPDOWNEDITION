// Tyre spray on the engine with the game's own data: a car rolling on a wet road throws drops from its rear tyres,
// behind it and under the cars; a dry road, a slow car or a map without weather throws none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { driving } from '../driving.mjs';
import { tyreSpray, readTyreSpray } from '../spray.mjs';
import { particleLayer } from '../../../engine/basement/rendering/particles.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function road({ weathered = true, state = 'rain' } = {}) {
    const libraries = ['traffic', 'driving', 'sounds', 'weather'].map(read);
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('road', class extends gameLevel { constructor(...a) { super(...a); this.weathered = weathered; } });
    engine.weather.configure(libraries[3].resources.city_weather); engine.weather.set(state, 'normal', { fade: 0 });
    await engine.loadLevel('road'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, -100], collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const drive = driving({ engine, entity: her }), spray = tyreSpray({ engine });
    const car = engine.createEntity({ template: 'traffic:sedan', position: [0, 0], rotation: 0 });
    const run = (seconds, input) => { for (let i = 0; i < Math.round(seconds * 60); i++) { if (input) drive.drive(input); engine.basement.camera.setPosition?.(car.position); engine.updateState(); } };
    const drops = () => engine.basement.physics.readParticleSystems().filter(s => s.look?.layer === -10);
    return { engine, car, drive, spray, run, drops };
}

test('the record reads, and its drops are drawn under the cars', () => {
    const W = read('weather').resources;
    assert.equal(readTyreSpray(W.wet_tyres).kind, 'tyre_spray');
    assert.throws(() => readTyreSpray({ ...W.wet_tyres, full_speed: 10 }));
    for (const id of ['tyre_spray', 'tyre_spray_splash']) assert.ok(particleLayer(W[id].look) < read('traffic').templates.car.look.layer, `${id} under a car's look`);
});

test('a car rolling in the rain throws spray from behind its rear tyres; parked, it throws none', async () => {
    const { engine, car, drive, spray, run, drops } = await road();
    drive.enter(car); run(1);
    assert.equal(drops()[0]?.count ?? 0, 0, 'nothing thrown standing still');
    run(1.5, { move: [0, -1] });
    assert.ok(spray.wetness() >= 1, `the rain wets the road (${spray.wetness()})`);
    const [s] = drops(); assert.ok(s && s.count > 8, `drops in the air (${s?.count})`);
    let behind = 0; for (let i = 0; i < s.count; i++) if (car.toLocal([s.x[i], s.y[i]])[0] < -60) behind++;
    assert.ok(behind > s.count * .9, `they trail behind the car (${behind} of ${s.count})`);
    engine.dispose();
});

test('a dry road or a map without weather throws nothing', async () => {
    for (const options of [{ state: 'clear' }, { weathered: false }]) {
        const { engine, car, drive, spray, run } = await road(options);
        drive.enter(car); run(2, { move: [0, -1] });
        assert.equal(spray.wetness() >= .15, false, JSON.stringify(options)); assert.equal(spray.system(), null);
        engine.dispose();
    }
});

test('puddles the rain left keep the road wet after it stops', async () => {
    const { engine, car, drive, spray, run, drops } = await road({ state: 'clear' });
    engine.weather.setCover('rain', .8); drive.enter(car); run(2, { move: [0, -1] });
    assert.ok(drops()[0]?.count > 0, 'spray off the puddles');
    engine.dispose();
});
