// Her driving on the engine with the game's own data: she gets into a car beside her and out of it, the keys and
// the stick drive it as classic's did, and a car taken off the street leaves its traffic. (Her own car, a car on its
// map like the rest: cars.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { humanoid } from '../../../engine/penthouse/index.mjs';
import { driving, readDriving } from '../driving.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function lot({ released = null, template = 'traffic:sedan' } = {}) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('lot', class extends gameLevel {});
    await engine.loadLevel('lot'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, -100], collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const drive = driving({ engine, entity: her, agents: () => ({ release: car => (released?.push(car), car) }) });
    const car = engine.createEntity({ template, position: [0, 0], rotation: 0 });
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

test('a stick behind a standing car backs it up, its tail toward the stick, without fishtailing', async () => {
    const { engine, car, drive, run } = await lot();
    drive.enter(car);
    const toward = Math.PI - .4;   // (behind the car and a little to one side, as off a kerb or a wall)
    let side = 0, flips = 0, last = 0;
    for (let i = 0; i < 4 * 60; i++) {
        drive.drive({ move: [Math.cos(toward), Math.sin(toward)], analog: true }); engine.updateState();
        const a = car.rotation, [vx, vy] = car.linear_velocity, w = car.angular_velocity ?? 0;
        side = Math.max(side, Math.abs(-vx * Math.sin(a) + vy * Math.cos(a)));
        if (Math.abs(w) > .3 && Math.sign(w) !== last) { if (last) flips++; last = Math.sign(w); }
    }
    assert.ok(side < 60 && flips === 0, `no fishtail (slid ${side} u/s sideways, ${flips} swings)`);
    assert.ok(car.motor.getSpeed() < -200, `backing up (${car.motor.getSpeed()})`);
    const tail = Math.atan2(Math.sin(car.rotation + Math.PI - toward), Math.cos(car.rotation + Math.PI - toward));
    assert.ok(Math.abs(tail) < .25, `its tail on the stick (${tail})`);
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

test('seats: two to a row, driver first on the left; each shoots out of its own side, eased into the end of its arc', async () => {
    const { seatLayout, seatAim, inArc } = await import('../seats.mjs');
    const S = read('driving').resources.drive.seating;
    const seats = seatLayout([100, 40], 4, S);
    assert.deepEqual(seats.map(s => s.side), [-1, 1, -1, 1]);
    assert.ok(seats[0].driver && seats[0].at[0] > 0 && seats[2].at[0] < 0 && seats[0].at[1] < 0);
    const ahead = 0, left = seats[0];
    assert.ok(!inArc(left, 0, ahead, S) && inArc(left, 0, -Math.PI / 2, S), 'straight ahead is outside the driver\'s window, out to the left is in');
    const hard = seatAim(left, 0, ahead, S);
    assert.ok(Math.abs(hard - (-Math.PI / 2 + S.arc_degrees * Math.PI / 180)) < 1e-9, `held at the arc's end (${hard})`);
    const soft = seatAim(left, 0, -Math.PI / 2 + 75 * Math.PI / 180, S, { soft: true });
    assert.ok(soft < -Math.PI / 2 + 75 * Math.PI / 180 && soft > -Math.PI / 2 + 65 * Math.PI / 180, 'a stick past the knee eases in');
});

test('aiming at the wheel leans her out of her window, turned inside her arc; she shoots once out; crew ride and get out with her', async () => {
    const { engine, her, car, drive, run } = await lot();
    drive.enter(car); run(.1);
    assert.equal(drive.aimFrom([0, 0]).join(), '0,0'); run(.2);
    assert.ok(!drive.leaning && !drive.ready && her.get('look')?.visible !== true, 'sat, out of sight');
    const sat = car.toLocal(her.position);
    const aim = () => drive.aimFrom([0, -1]);   // out to her left (up the screen)
    aim(); run(1 / 60);
    assert.ok(drive.leaning && !drive.ready, 'on her way out');
    for (let i = 0; i < 20; i++) { aim(); run(1 / 60); }
    assert.ok(drive.ready, 'out of the window');
    const out = car.toLocal(her.position);
    assert.ok(out[1] < sat[1] - 5, `further out than her seat (${out} from ${sat})`);
    assert.ok(Math.abs(her.rotation - (-Math.PI / 2)) < .05, `turned the way she aims (${her.rotation})`);
    const ahead = drive.aimFrom([1, 0]);
    assert.ok(Math.atan2(ahead[1], ahead[0]) < -.05 && drive.aim_limited, 'straight ahead is held at her arc\'s end');
    for (let i = 0; i < 30; i++) { drive.aimFrom([0, 0]); run(1 / 60); }
    assert.ok(!drive.leaning && Math.abs(car.toLocal(her.position)[1] - sat[1]) < 1, 'back in her seat');
    const mate = engine.createEntity({ kind: 'character', position: [0, 200], collision_shape: { shape_type: 'circle', radius: 12 } });
    assert.equal(drive.board(mate), 1, 'the seat beside her');
    run(.1);
    assert.ok(mate.parent === car && drive.crew.includes(mate));
    assert.ok(car.toLocal(mate.position)[1] > 0, 'on the right');
    assert.ok(drive.canShoot(mate, Math.PI / 2) && !drive.canShoot(mate, -Math.PI / 2), 'out of the right side only');
    for (let i = 0; i < 30; i++) { drive.aimCrew(mate, Math.PI / 2); run(1 / 60); }
    assert.ok(drive.aimCrew(mate, Math.PI / 2).ready, 'the crew lean out too');
    assert.ok(drive.exit()); run(.1);
    assert.ok(mate.parent === null && her.parent === null && drive.crew.length === 0, 'the crew get out with her');
    assert.ok(car.toLocal(mate.position)[1] > 0, 'on their own side');
    engine.dispose();
});

test('traffic keeps both beams and the same live glow through a stop', async () => {
    const { engine, car } = await lot();
    const { entityLights, lightGridSystem } = await import('../../../engine/basement/rendering/index.mjs');
    const grid = new lightGridSystem();
    for (const vehicle of [car, ...['suv', 'sports', 'lady_blackmark'].map(model => engine.createEntity({ template: 'traffic:' + model, position: [0, 0] }))]) {
        const beams = entityLights(vehicle).filter(light => light.shape === 'beam');
        assert.equal(beams.length, 2);
        assert.ok(beams.every(b => b.length >= 900 && !b.still && b.shadows === 'static'));
        assert.ok(beams[0].position[1] * beams[1].position[1] < 0);
        let glow;
        for (const speed of [100, 0, 100]) {
            vehicle.body.setLinearVelocity([speed, 0]);
            const movers = grid.moversOf([vehicle]);
            assert.equal(movers[0].live, true);
            grid.setMovers(movers);
            glow ??= grid.liveLights();
            assert.ok(glow.length);
            assert.deepEqual(grid.liveLights(), glow);
        }
    }
    engine.dispose();
});

test('the live rider holds the moving grips and pegs, then walks again', async () => {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds', 'wardrobe'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('lot', class extends gameLevel {});
    await engine.loadLevel('lot'); engine.start();
    const person = new humanoid(engine.basement.physics, { template: 'wardrobe:preview_walker', position: [0, -60] });
    const { entity, rig } = person;
    const drive = driving({ engine, entity, person });
    const bike = engine.createEntity({ template: 'traffic:vesper_01', position: [0, 0], rotation: .2 });
    person.updateState(); engine.updateState();
    assert.ok(drive.enter(bike));
    const check = (joint, point, z) => {
        const pose = engine.basement.physics.rigs.getPose(entity, { world_space: true }).joints[joint];
        const [x, y] = bike.toLocal(pose.position);
        assert.ok(Math.hypot(x - point[0], y - point[1], pose.height - z) < .1, joint);
    };
    engine.updateState();
    assert.notEqual(entity.get('look').visible, false);
    check('foot_l', [-10, -22], 2);
    person.wear('wardrobe:track_jacket');
    engine.updateState();
    assert.ok(entity.get('look').layer > bike.get('look').layer);
    const worn = person.wearing;
    for (let i = 0; i < 75; i++) {
        drive.drive({ move: [i > 50 ? 1 : 0, -1] });
        engine.updateState();
    }
    const bars = bike.getComponent('wheel_fr');
    bars.rotateTo(.4);
    engine.updateState();
    check('hand_l', bars.toEntity([-1, -15]), 51);
    check('hand_r', bars.toEntity([-1, 15]), 51);
    check('foot_r', [-9, 16], 14);
    check('foot_l', [-9, -16], 14);
    assert.ok(Math.abs(rig.getJoint('torso').position[1]) > .1);
    assert.ok(drive.exit());
    assert.deepEqual(person.wearing, worn);
    assert.equal(entity.get('look').layer ?? 0, 0);
    engine.basement.camera.setView({ position: entity.position });
    for (let i = 0; i < 30; i++) { person.updateState(); engine.updateState(); }
    assert.ok(Object.keys(rig.getIkGoals()).some(id => id.startsWith('plant_')));
    engine.dispose();
});

test('analog corrections ease in and unwind without taking away a deliberate turn', async () => {
    for (const template of ['traffic:sedan', 'traffic:vesper_01']) {
        const { engine, car, drive, run } = await lot({ template });
        drive.enter(car);
        const tick = (push, offset) => {
            const a = car.rotation + offset;
            drive.drive({ analog: true, move: [push * Math.cos(a), push * Math.sin(a)] });
            engine.updateState();
            return car.motor.steering;
        };
        run(1, { move: [1, 0], analog: true });
        const first = tick(.25, .2);
        assert.ok(first > 0 && first < (template === 'traffic:sedan' ? .045 : .025), template);
        const second = tick(.25, .2);
        assert.ok(second > first);
        const released = tick(0, 0);
        assert.ok(released > 0 && released < second);
        run(.5, { analog: true });
        assert.equal(car.motor.steering, 0);
        assert.ok(tick(1, .85) > .075, 'a hard turn still uses the full wheel rate');
        for (let i = 0; i < 10; i++) tick(1, .85);
        assert.ok(car.motor.steering > .75 * car.motor.lock, 'can still reach high lock');
        for (let i = 0; i < 9; i++) tick(1, -.85);
        assert.ok(car.motor.steering < 0, 'no stale input fighting a countersteer');
        engine.dispose();
    }
});

test('a key tap retains direct steering and releases even when the idle stick takes over', async () => {
    const { engine, car, drive } = await lot();
    drive.enter(car);
    drive.drive({ move: [1, -1] }); engine.updateState();
    assert.equal(car.motor.inputs.steer, 1);
    drive.drive({ analog: true });
    assert.equal(car.motor.inputs.steer, 0);
    engine.dispose();
});

// --- walking to a door, sliding across, and the engine ---
import { engines as carEngines } from '../engines.mjs';
const DOORS = read('driving').resources.drive.doors, ENGINE = read('driving').resources.drive.engine;
async function walkLot({ at = [0, -110], parked = false, engines = false, walls = [] } = {}) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('lot', class extends gameLevel {});
    await engine.loadLevel('lot'); engine.start();
    const motors = engines ? carEngines({ engine }) : null;
    const her = engine.createEntity({ kind: 'character', position: at, collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    for (const [x, y, w, h] of walls) engine.createEntity({ kind: 'static', position: [x, y], collision_shape: { shape_type: 'box', dimensions: [w, h] } }, { lifetime: 'session' });
    const drive = driving({ engine, entity: her, engines: motors, agents: () => ({ release: car => car }) });
    const car = engine.createEntity({ template: 'traffic:sedan', position: [0, 0], rotation: 0, ...(parked ? { data: { authored_id: 'prop_1' } } : {}) });
    engine.updateState();
    // (steps until she is in, or `seconds` run out; the least gap between her and the car's body on the way)
    const walk = (seconds = 4) => {
        let closest = Infinity;
        for (let i = 0; i < seconds * 60 && !drive.driving; i++) {
            engine.updateState();
            if (!drive.driving) { const [x, y] = car.toLocal(her.position); closest = Math.min(closest, Math.max(Math.abs(x) - 110, Math.abs(y) - 46)); }
        }
        return closest;
    };
    const run = (seconds, input) => { for (let i = 0; i < Math.round(seconds * 60); i++) { if (input) drive.drive(input); engine.updateState(); } };
    return { engine, her, car, drive, motors, walk, run };
}

test('the record\'s doors and engine are checked', () => {
    const { doors, engine, ...rest } = read('driving').resources.drive;
    assert.throws(() => readDriving({ ...rest, engine }), /doors/);
    assert.throws(() => readDriving({ ...rest, doors }), /engine/);
});

test('beside the driver\'s side she walks to the driver\'s door and gets in, driving at once', async () => {
    const { engine, her, car, drive, walk } = await walkLot({ at: [70, -110] });
    const heard = []; drive.on('approaching', e => heard.push(e));
    assert.ok(drive.approach(car));
    assert.ok(drive.approaching && !drive.driving, 'she walks first');
    assert.equal(heard[0].seat, 0);
    walk();
    assert.ok(drive.driving && her.parent === car, 'in');
    assert.ok(!drive.holding, 'no slide from the driver\'s door');
    engine.dispose();
});

test('on the passenger\'s side she takes the passenger\'s door and slides across before the car moves', async () => {
    const { engine, car, drive, walk, run } = await walkLot({ at: [20, 110] });
    const heard = []; drive.on('approaching', e => heard.push(e));
    drive.approach(car);
    assert.equal(heard[0].seat, 1, 'the near door');
    walk();
    assert.ok(drive.driving && drive.holding, 'sliding across');
    run(DOORS.slide_seconds * .5, { move: [0, -1] });
    assert.ok(Math.abs(car.motor.getSpeed()) < 1, 'the car waits while she slides');
    run(DOORS.slide_seconds, { move: [0, -1] });
    assert.ok(!drive.holding && car.motor.getSpeed() > 20, `then it drives (${car.motor.getSpeed()})`);
    engine.dispose();
});

test('from the far side she walks round an end, never through the car; a blocked door is passed over', async () => {
    {
        // (ahead of the nose, nearer the passenger's side, with that side walled off: round to the driver's door)
        const { engine, car, drive, walk } = await walkLot({ at: [150, 30], walls: [[0, 80, 260, 20]] });
        const heard = []; drive.on('approaching', e => heard.push(e));
        drive.approach(car);
        assert.equal(heard[0].seat, 0, 'the passenger\'s door is blocked');
        const closest = walk(5);
        assert.ok(drive.driving, 'in');
        assert.ok(closest > 0, `she kept clear of the body (${closest})`);
        engine.dispose();
    }
    {
        const { engine, car, drive, walk } = await walkLot({ at: [-60, 100], walls: [[0, -90, 260, 20]] });
        drive.approach(car); walk(5);
        assert.ok(drive.driving && drive.holding, 'the driver\'s side walled: in by the passenger\'s door, sliding across');
        engine.dispose();
    }
});

test('a move of the stick stops the walk', async () => {
    const { engine, her, car, drive, run } = await walkLot({ at: [70, -110] });
    drive.approach(car); run(.2);
    assert.ok(drive.cancel() && !drive.approaching);
    const was = [...her.position]; run(.5);
    assert.ok(!drive.driving && Math.hypot(her.position[0] - was[0], her.position[1] - was[1]) < 20, 'she stays out, where she stopped');
    engine.dispose();
});

test('a parked car stands dark with its engine off; getting in starts it and the lights come on; left, it runs a while', async () => {
    const { engine, car, drive, motors, run } = await walkLot({ at: [0, -100], parked: true, engines: true });
    assert.equal(motors.state(car), 'off');
    assert.equal(car.get('lights').length, 0, 'no beams, lamps or underglow');
    assert.ok(drive.enter(car));
    assert.equal(motors.state(car), 'starting');
    assert.ok(drive.holding, 'the engine is starting');
    run(ENGINE.start_seconds * .6, { move: [0, -1] });
    assert.ok(Math.abs(car.motor.getSpeed()) < 1, 'nothing moves until it runs');
    run(ENGINE.start_seconds, { move: [0, -1] });
    assert.ok(motors.running(car) && !drive.holding && car.get('lights').length > 0, 'running, lights on');
    assert.ok(car.motor.getSpeed() > 20, 'and it drives');
    run(2, { move: [0, 1] }); run(1);
    assert.ok(drive.exit());
    run(1); assert.ok(motors.running(car), 'left running');
    assert.ok(drive.enter(car) && !drive.holding, 'back in before it stops: no start-up');
    drive.exit(); run(ENGINE.keep_running_seconds + 1);
    assert.equal(motors.state(car), 'off', 'then it stops');
    assert.equal(car.get('lights').length, 0);
    engine.dispose();
});

test('a car out of the street\'s traffic comes running: no start-up', async () => {
    const { engine, car, drive, motors } = await walkLot({ engines: true });
    assert.ok(motors.running(car) && car.get('lights').length > 0);
    drive.enter(car);
    assert.ok(!drive.holding);
    engine.dispose();
});

test('a parked car is held on its brakes: someone walking into it does not roll it away, and she still drives it off', async () => {
    const { engine, her, car, drive, run } = await walkLot({ at: [-160, 0], parked: true, engines: true });
    const physics = engine.basement.physics, at = [...car.position];
    for (let i = 0; i < 300; i++) { physics.updateBody(her, { linear_velocity: [60, 0] }); engine.updateState(); }
    assert.ok(Math.hypot(car.position[0] - at[0], car.position[1] - at[1]) < 15, `held (${car.position})`);
    her.moveTo([0, -100]); run(.1);
    const from = [...car.position]; assert.ok(drive.enter(car));
    for (let i = 0; i < 360; i++) { drive.drive({ move: [0, -1] }); engine.updateState(); }
    assert.ok(Math.hypot(car.position[0] - from[0], car.position[1] - from[1]) > 200, 'and off it goes');
    engine.dispose();
});
