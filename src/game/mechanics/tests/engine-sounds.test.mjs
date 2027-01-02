// Every running car hums (engine-sounds.mjs), as classic's driven car did: hers beside the ear, the nearest on the
// street where they are; each brand its own hum, Luxure's new; parked engines and ones still starting are silent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { driving } from '../driving.mjs';
import { engines as carEngines } from '../engines.mjs';
import { engineSounds, readEngineSound } from '../engine-sounds.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const ENGINE = read('driving').resources.drive.engine;
async function street({ cars = [] } = {}) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('lot', class extends gameLevel {});
    await engine.loadLevel('lot'); engine.start();
    const motors = carEngines({ engine });
    const her = engine.createEntity({ kind: 'character', position: [0, -100], collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const drive = driving({ engine, entity: her, engines: motors, agents: () => ({ release: car => car }) });
    const sounds = engineSounds({ engine, her, drive, engines: motors });
    const made = cars.map(([template, x, y, parked]) => engine.createEntity({ template, position: [x, y], rotation: 0, ...(parked ? { data: { authored_id: `prop_${x}` } } : {}) }));
    const run = (seconds, input) => { for (let i = 0; i < Math.round(seconds * 60); i++) { if (input) drive.drive(input); engine.updateState(); } };
    const held = () => engine.audio.backend.holding();
    return { engine, her, drive, motors, sounds, cars: made, run, held };
}

test('the record reads', () => {
    assert.equal(readEngineSound(read('driving').resources.drive.engine_sound).street.cars, 4);
    assert.throws(() => readEngineSound({ hum: 'x' }));
});

test('each brand hums its own: Lady, Zenxera, Gelfash (its models too) and a new, smooth Luxure', async () => {
    const { engine, sounds, cars } = await street({ cars: [['traffic:lady_blackmark', 0, 0], ['traffic:zenxera_bolt', 300, 0], ['traffic:sedan', 600, 0], ['traffic:luxure_vandal', 900, 0], ['traffic:vesper_01', 1200, 0]] });
    assert.deepEqual(cars.map(car => sounds.humOf(car)), ['sounds:hum_lady', 'sounds:hum_zenxera', 'sounds:hum_gelfash', 'sounds:hum_luxure', 'sounds:hum_gelfash']);
    const lux = engine.directory.assets.getResource('sounds:hum_luxure'), gel = engine.directory.assets.getResource('sounds:hum_gelfash');
    assert.ok(lux.root < gel.root && lux.filter[1] < gel.filter[1], 'Luxure sits lower and darker');
    engine.dispose();
});

test('at the wheel she hears her car beside the ear; it rises with speed; out, it hums on in the street', async () => {
    const { engine, drive, cars: [car], run, held } = await street({ cars: [['traffic:luxure_vandal', 0, 0]] });
    run(.1);
    assert.equal(held().length, 1, 'a running street car beside her hums');
    assert.ok(held()[0].hum.root === 48 && !held()[0].dry, 'placed in the street');
    drive.enter(car); run(.1);
    const [cabin] = held();
    assert.ok(cabin.dry && held().length === 1, 'hers, beside the ear');
    const idle = cabin.pitch, quiet = cabin.level;
    run(2, { move: [0, -1] });
    assert.ok(cabin.pitch > idle * 1.3, `it rises with speed (${idle} → ${cabin.pitch})`);
    assert.ok(quiet < cabin.level * .7, `idling it is quieter (${quiet} against ${cabin.level})`);
    run(3, { move: [0, 1] }); run(1);
    drive.exit(); run(.1);
    assert.ok(cabin.stopped, 'out of the car, the cabin hum goes');
    assert.equal(held().length, 1); assert.equal(held()[0].dry, false, 'left running, it hums on where it stands');
    engine.dispose();
});

test('a parked car is silent until its engine runs; the street holds only the nearest running cars', async () => {
    const parked = await street({ cars: [['traffic:sedan', 0, 0, true]] });
    parked.run(.1);
    assert.equal(parked.held().length, 0, 'engine off: silent');
    parked.drive.enter(parked.cars[0]); parked.run(ENGINE.start_seconds * .5);
    assert.equal(parked.held().length, 0, 'still starting: the start-up sound alone');
    parked.run(ENGINE.start_seconds);
    assert.equal(parked.held().length, 1, 'running: it hums');
    parked.engine.dispose();
    const busy = await street({ cars: [0, 1, 2, 3, 4, 5].map(i => ['traffic:sedan', 140 + i * 90, 0]).concat([['traffic:sedan', 0, 1600]]) });
    busy.run(.1);
    assert.equal(busy.held().length, 4, 'four at most');
    const xs = busy.held().map(e => e.pan);
    assert.ok(xs.every(p => p > 0), 'all to her right, where they are');
    busy.engine.dispose();
});
