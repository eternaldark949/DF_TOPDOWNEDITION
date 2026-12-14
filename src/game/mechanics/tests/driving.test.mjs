// Her driving on the engine with the game's own data: she gets into a car beside her and out of it, the keys and
// the stick drive it as classic's did, a car taken off the street leaves its traffic, and her own car waits on its
// map where she left it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { driving, readDriving } from '../driving.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function lot({ released = null } = {}) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('lot', class extends gameLevel {}); engine.registerLevel('sdc', class extends gameLevel {});
    await engine.loadLevel('lot'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, -100], collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const drive = driving({ engine, entity: her, agents: () => ({ release: car => (released?.push(car), car) }) });
    const car = engine.createEntity({ template: 'traffic:sedan', position: [0, 0], rotation: 0 });
    const run = (seconds, input) => { for (let i = 0; i < Math.round(seconds * 60); i++) { if (input) drive.drive(input); engine.updateState(); } };
    return { engine, her, car, drive, run };
}

test('the record reads', () => { assert.equal(readDriving(read('driving').resources.drive).kind, 'driving'); assert.throws(() => readDriving({ kind: 'driving' })); });

test('beside a car she gets in, rides it hidden, and steps out of the driver\'s side', async () => {
    const released = [];
    const { engine, her, car, drive, run } = await lot({ released });
    run(.1);
    assert.equal(drive.near(), car, 'the sedan is in reach');
    assert.ok(drive.enter()); run(.1);
    assert.ok(drive.driving && her.parent === car && her.get('look')?.visible !== true);
    assert.deepEqual(released, [car], 'a street car leaves its traffic');
    assert.equal(drive.near(), null, 'nothing to get into while driving');
    run(2, { move: [0, -1] });   // (keys: up is the throttle)
    assert.ok(car.position[0] > 200, `it drove ahead (${car.position[0]})`);
    assert.ok(Math.hypot(her.position[0] - car.position[0], her.position[1] - car.position[1]) < 120, 'she rides along');
    run(3, { move: [0, 1] });    // (down: the brake, then reverse)
    assert.ok(car.motor.getSpeed() < 0, 'backing up once stopped');
    run(1.5, { move: [0, 0] });
    assert.ok(drive.exit()); run(.1);
    assert.ok(!drive.driving && her.parent === null);
    const side = car.toLocal(her.position);
    assert.ok(side[1] < 0, `out the driver's (left) side ${side}`);
    run(3);
    assert.ok(Math.abs(car.motor.getSpeed()) < 5, 'left alone it comes to a stop');
    engine.dispose();
});

test('the stick points where the car should go: it turns that way, and hauled back while rolling it brakes', async () => {
    const { engine, car, drive, run } = await lot();
    drive.enter(car);
    run(1.5, { move: [1, 0], analog: true });
    const fast = car.motor.getSpeed();
    assert.ok(fast > 300, `ahead (${fast})`);
    run(1, { move: [0, 1], analog: true });   // (down the screen: a right turn, y grows downward)
    assert.ok(car.rotation > .4, `turned toward the stick (${car.rotation})`);
    const before = car.rotation;
    run(.5, { move: [-Math.cos(before), -Math.sin(before)], analog: true });
    assert.ok(car.motor.getSpeed() < fast && Math.abs(car.rotation - before) < .5, 'braking, not spinning');
    assert.ok(drive.view().zoom < 1, 'the camera draws back at speed');
    engine.dispose();
});

test('her own car waits on its map, where she left it', async () => {
    const { engine, drive } = await lot();
    await engine.loadLevel('sdc');
    const own = drive.own_car;
    assert.ok(own && own.get('own_car'));
    assert.deepEqual(own.position, read('driving').resources.drive.own_car.at);
    drive.enter(own); drive.drive({ move: [0, -1] });
    for (let i = 0; i < 60; i++) { drive.drive({ move: [0, -1] }); engine.updateState(); }
    const there = [...own.position];
    await engine.loadLevel('lot');
    assert.ok(!drive.driving, 'a map left ends the drive');
    await engine.loadLevel('sdc');
    assert.ok(Math.hypot(drive.own_car.position[0] - there[0], drive.own_car.position[1] - there[1]) < 60, 'back where she left it');
    engine.dispose();
});

test('a handbrake turn at speed slides the tail out and marks the road', async () => {
    const { engine, car, drive, run } = await lot();
    drive.enter(car);
    run(2, { move: [0, -1] });
    assert.equal(engine.decals.count, 0, 'a clean line leaves no marks');
    run(1, { move: [1, 0], handbrake: true });
    assert.ok(Math.abs(car.angular_velocity) > 1.5 || Math.abs(car.rotation) > 1, `the tail came round (${car.rotation})`);
    assert.ok(engine.decals.count >= 4, `tyre marks (${engine.decals.count})`);
    engine.dispose();
});

test('crashes: a wall crunches and shakes, someone with health is hurt, a passer-by is knocked aside', async () => {
    const { engine, car, drive, run } = await lot();
    const crashes = [], hits = [], knocks = [];
    drive.on('crash', c => crashes.push(c)); drive.on('hit', h => hits.push(h)); drive.on('knocked', k => knocks.push(k));
    const ganger = engine.createEntity({ kind: 'character', position: [700, 0], collision_shape: { shape_type: 'circle', radius: 14 }, data: { health: 100, max_health: 100 } });
    const walker = engine.createEntity({ kind: 'character', position: [1500, 20], collision_shape: { shape_type: 'circle', radius: 14 } });
    engine.createEntity({ kind: 'static', position: [2600, 0], collision_shape: { shape_type: 'box', dimensions: [60, 800] } });
    drive.enter(car);
    run(4.5, { move: [0, -1] });
    assert.ok(hits.length >= 1 && ganger.get('health') < 100, `the ganger was hurt (${ganger.get('health')})`);
    assert.ok(knocks.length >= 1 || Math.hypot(walker.position[0] - 1500, walker.position[1] - 20) > 40, 'the passer-by was knocked aside');
    assert.ok(crashes.some(c => c.shake >= 2 && c.strength > 150), `a crunch with a shake (${crashes.map(c => Math.round(c.strength))})`);
    engine.dispose();
});
