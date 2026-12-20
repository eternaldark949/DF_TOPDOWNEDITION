// Every car under one id: her own car is a car on its map like the parked ones, every car type is a `traffic:car`,
// and a car she drives off its street stays with her and is found again where she left it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { objectPacket } from '../../../engine/penthouse/objects/objects.mjs';
import { cars } from '../cars.mjs';
import { driving } from '../driving.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const own = JSON.parse(readFileSync(new URL('../../data/maps/sdc.json', import.meta.url), 'utf8')).resources.map.placements.find(p => p.data?.car_id === 'blackmark');

// A long street: her car where the city parks it, and a sedan parked beside it.
const yard = { map_id: 'yard', kind: 'exterior', size: [9000, 2000], regions: { size: 1000, radius: 600, keep: 400 }, spawn: [own.at[0], own.at[1] - 200],
    placements: [{ ...own }, { object: 'traffic:sedan', at: [own.at[0] + 400, own.at[1]], rotation: 0 }] };

async function city() {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('lot', class extends gameLevel {});
    engine.registerLevel('yard', class extends mapLevel {
        mapDefinition({ assets }) { return { definition: yard, map_options: { make_object: (record, at, overrides) => objectPacket(assets, record, at, overrides) } }; }
    });
    const fleet = cars({ engine });
    await engine.loadLevel('yard'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: yard.spawn, collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const drive = driving({ engine, entity: her, cars: fleet });
    const run = (seconds, input) => { for (let i = 0; i < Math.round(seconds * 60); i++) { if (input) drive.drive(input); engine.updateState(); } };
    return { engine, fleet, drive, her, run };
}

test('every car type is a traffic:car: what all cars share is written once', () => {
    const registry = createEngineRegistry({ libraries: [read('traffic')] }), templates = read('traffic').templates;
    const types = Object.keys(templates).filter(id => id !== 'car' && registry.resolveTemplate(`traffic:${id}`).kind === 'vehicle');
    assert.deepEqual(types.sort(), ['lady_blackmark', 'luxure_bastion', 'luxure_sovereign', 'luxure_vandal', 'sedan', 'sports', 'suv', 'vesper_01', 'zenxera_apex', 'zenxera_bolt', 'zenxera_stratos']);
    for (const id of types) assert.equal(templates[id].extends, 'traffic:car', `${id} is a car`);
    for (const id of types) assert.deepEqual([registry.resolveTemplate(`traffic:${id}`).look.layer, registry.resolveTemplate(`traffic:${id}`).look.lean, registry.resolveTemplate(`traffic:${id}`).look.solid_body], [1, .6, true], `${id} takes the car's look`);
});

test('every car has an id: her own permanent, a parked one its map id, a passing one made up; each with its type and paint', async () => {
    const { engine, fleet, drive } = await city();
    engine.updateState();
    const mine = drive.own_car;
    assert.ok(mine, 'her car is on its map');
    assert.equal(fleet.idOf(mine), 'blackmark');
    assert.ok(fleet.permanent(mine));
    assert.equal(fleet.typeOf(mine), 'traffic:lady_blackmark');
    assert.equal(fleet.lookOf(mine).paint, '#17151b');
    const parked = engine.basement.physics.elements.getEntities({ kind: 'vehicle' }).find(car => car !== mine);
    assert.equal(fleet.idOf(parked), 'yard:prop_1');
    assert.ok(!fleet.permanent(parked));
    const passing = engine.createEntity({ template: 'traffic:suv', position: [5000, 1000] });
    engine.updateState();
    assert.match(fleet.idOf(passing), /^car_\d+$/);
    assert.equal(fleet.find(fleet.idOf(passing)), passing);
    assert.equal(fleet.typeOf(passing), 'traffic:suv');
    engine.dispose();
});

test('her car driven off its street stays with her, and waits where she left it after she leaves the map', async () => {
    const { engine, drive, her, run } = await city();
    run(.1);
    const mine = drive.own_car;
    assert.ok(drive.enter(mine)); run(.1);
    for (let x = own.at[0]; x <= own.at[0] + 4000; x += 250) { engine.basement.physics.updateBody(mine, { position: [x, own.at[1]], rotation: 0 }); run(.1); }
    assert.ok(!mine.destroyed && drive.car === mine, 'driven far from where it was parked, it is still there under her');
    assert.ok(drive.exit()); run(.2);
    const there = [...mine.position];
    await engine.loadLevel('lot');
    assert.equal(drive.own_car, null, 'not on another map');
    await engine.loadLevel('yard'); engine.basement.physics.updateBody(her, { position: [there[0], there[1] - 200] }); run(.2);
    const back = drive.own_car;
    assert.ok(back && Math.hypot(back.position[0] - there[0], back.position[1] - there[1]) < 5, 'back where she left it');
    await engine.loadLevel('lot'); await engine.loadLevel('yard'); engine.basement.physics.updateBody(her, { position: yard.spawn }); run(.2);
    assert.equal(drive.own_car, null, 'and not at its old spot');
    engine.dispose();
});

test("a car's own paint, headlights and underglow are kept by its id, worn wherever it appears, and saved", async () => {
    const { engine, fleet, drive } = await city();
    engine.updateState();
    const { entityLights } = await import('../../../engine/basement/rendering/index.mjs');
    const mine = drive.own_car;
    assert.deepEqual(fleet.styleOf('blackmark'), { paint: '#17151b', headlight: '#ffbd72', underglow: null });
    assert.equal(entityLights(mine).length, 6, 'no underglow: four front lights and two rear lamps');
    fleet.restyle('blackmark', { paint: '#8b0000', headlight: '#00f3ff', underglow: '#ff00aa' });
    const values = fleet.lookOf(mine);
    assert.equal(values.paint, '#8b0000');
    assert.ok(values.paint_hi > '#8b0000' && values.paint_lo < '#8b0000', 'shaded lighter and darker from her paint');
    const lights = entityLights(mine);
    assert.equal(lights.length, 7, 'front and rear lamps and her underglow');
    assert.deepEqual(lights.slice(0, 4).map(l => l.color), Array(4).fill('#00f3ff'), 'the beams and lamps take her headlight colour');
    assert.equal(lights[6].color, '#ff00aa'); assert.ok(lights[6].intensity > 0 && lights[6].glow > 0);
    // Saved with the game, and put back on the car as it was made when a new game starts.
    const saved = engine.saves.capture();
    fleet.restyle('blackmark', { underglow: null });
    assert.equal(entityLights(mine).length, 6, 'underglow taken off');
    engine.saves.restore(saved);
    assert.equal(fleet.styleOf('blackmark').underglow, '#ff00aa');
    engine.saves.newGame();
    assert.deepEqual(fleet.styleOf('blackmark'), { paint: '#17151b', headlight: '#ffbd72', underglow: null });
    assert.throws(() => fleet.restyle('blackmark', { paint: 'red' }), /colour/);
});

test('every car type lights with its look: headlights from $headlight, underglow off until a style turns it on', () => {
    const registry = createEngineRegistry({ libraries: [read('traffic')] });
    for (const type of ['sedan', 'suv', 'sports', 'lady_blackmark']) {
        const t = registry.resolveTemplate(`traffic:${type}`);
        assert.equal(t.lights.filter(l => l.color === '$headlight').length, 4, `${type}: four headlight lights`);
        const rear = t.lights.filter(l => l.color === '#ff163c');
        assert.equal(rear.length, 2, type);
        assert.equal(t.look.values.rear_glow, .39);
        assert.equal(t.look.values.rear_intensity, 0);
        assert.ok(rear.every(l => l.position[0] < 0 && l.reflect > 0 && l.glow === '$rear_glow' && l.intensity === '$rear_intensity'));
        assert.equal(t.lights.filter(l => l.color === '$underglow').length, 1, `${type}: one underglow`);
        assert.match(t.look.values.headlight, /^#[0-9a-f]{6}$/);
        assert.equal(t.look.values.underglow_strength, 0);
    }
});

test('Vesper 01 has one saddle, takes the wheel and releases its rider', async () => {
    const { engine, her, drive, run } = await city();
    const bike = engine.createEntity({ template: 'traffic:vesper_01', position: [her.position[0] + 50, her.position[1]] });
    run(.1);
    assert.equal(drive.near(), bike);
    assert.equal(drive.enter(bike, { passenger: true }), false);
    assert.ok(drive.enter());
    run(.1);
    assert.equal(bike.get('driver'), 'player');
    assert.deepEqual(bike.toLocal(her.position), [-10, 0]);
    assert.equal(drive.board(engine.createEntity({ kind: 'character', position: [100, 100] })), -1);
    assert.deepEqual(drive.aimFrom([0, 1]), [0, 0]);
    run(.5, { move: [0, -1] });
    assert.ok(bike.motor.getSpeed() > 250);
    run(.2, { move: [1, -1] });
    assert.ok(Math.abs(bike.rotation) > .01);
    assert.ok(drive.exit());
    assert.equal(bike.get('driver'), null);
    assert.equal(drive.driving, false);
    engine.dispose();
});

test('braking brightens both lamps and release restores the original glow without changing the paint', async () => {
    const { carWheels } = await import('../wheels.mjs');
    const { entityLights } = await import('../../../engine/basement/rendering/index.mjs');
    const { engine, drive, run } = await city();
    carWheels({ engine });
    run(.1);
    const car = drive.own_car;
    engine.basement.camera.setView({ position: car.position });
    const glow = () => entityLights(car).filter(l => l.color === '#ff163c').map(l => l.glow);
    const original = car.get('look').values;
    assert.deepEqual(glow(), [.39, .39]);
    assert.ok(drive.enter(car));
    run(.3, { move: [0, -1] });
    assert.deepEqual(glow(), [.39, .39]);
    run(1 / 60, { move: [0, 1] });
    assert.deepEqual(glow(), [1, 1]);
    run(.1, {});
    assert.deepEqual(car.get('look').values, original);
    run(.1, { handbrake: true });
    assert.deepEqual(glow(), [1, 1]);
    assert.ok(drive.exit());
    run(2);
    assert.deepEqual(glow(), [.39, .39]);
    engine.dispose();
});

test('a signal queue holds its brake lights until each car can move', async () => {
    const { carWheels } = await import('../wheels.mjs');
    const { engine, run } = await city();
    carWheels({ engine });
    const traffic = engine.basement.physics.traffic;
    engine.basement.camera.setView({ position: [1300, 1050], viewport: { width: 2000, height: 1000 } });
    const pair = [1100, 740].map(x => engine.createObject('traffic:sedan', [x, 1050]));
    traffic.registerRoute('queue', { points: [[600, 1050], [3000, 1050]], speed_limit: 200,
        stops: [{ distance: 1100, signal_id: 'light', clearance_distance: 100 }] });
    traffic.setSignal('light', 'stop');
    for (const car of pair) traffic.addVehicle(car, { route_id: 'queue', following_distance: 40 });
    run(6);
    for (let i = 0; i < 60; i++) {
        run(1 / 60);
        for (const car of pair) {
            assert.ok(Math.abs(car.motor.getSpeed()) < 1);
            assert.equal(car.get('look').values.rear_glow, 1);
        }
    }
    traffic.setSignal('light', 'go');
    run(1 / 60);
    assert.equal(pair[0].get('look').values.rear_glow, .39);
    assert.equal(pair[1].get('look').values.rear_glow, 1, 'the follower still has to wait');
    run(1);
    for (const car of pair) {
        assert.ok(car.motor.getSpeed() > 0);
        assert.equal(car.get('look').values.rear_glow, .39);
    }
    engine.dispose();
});
