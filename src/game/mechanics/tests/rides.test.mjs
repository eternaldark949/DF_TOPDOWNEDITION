import { deliveryETA, deliveryDoors } from '../deliveries.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { agentSystem } from '../../../engine/basement/agents/index.mjs';
import { streetNetwork } from '../../../engine/basement/maps/index.mjs';
import { driving } from '../driving.mjs';
import { rideService, tripTime } from '../rides.mjs';

async function city() {
    const read = name => JSON.parse(readFileSync(new URL('../../data/' + name + '.json', import.meta.url)));
    const registry = createEngineRegistry({ libraries: ['traffic', 'rides', 'driving', 'sounds'].map(id => read('libraries/' + id)) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('sdc', class extends gameLevel {});
    await engine.loadLevel('sdc');
    engine.start();
    const map = read('maps/sdc').resources.map;
    engine.active_level.definition = map;
    engine.active_level.agents = new agentSystem(engine.basement.physics, { network: streetNetwork(map), spawn() {} });
    const entity = engine.createEntity({ kind: 'character', position: map.spawn, collision_shape: { shape_type: 'circle', radius: 12 } });
    const drive = driving({ engine, entity });
    const player = { entity, money: 100, earn(n) { this.money += n; }, spend(n) { this.money -= n; return true; } };
    const actions = {}, ui = { provide(name, fn) { actions[name] = fn; }, open(name) { actions.opened = name; }, on(name, fn) { actions[name] = fn; }, setValue() {}, isOpen() { return false; } };
    const guidance = { pin: null };
    const rides = rideService({ random: () => .45, guidance, engine, drive, player, ui, notify() {} });
    return { engine, drive, player, rides, actions, guidance };
}

test('Zib finds the inbound lanes to the Scrapyard and settles a skip once', async () => {
    const { engine, drive, player, rides, actions } = await city();
    assert.equal(rides.start('scrapyard'), false);
    assert.equal(player.money, 100);
    player.money = 2000;
    assert.equal(rides.start('scrapyard'), true);
    assert.equal(player.money, 1034);
    for (let i = 0; i < 150; i++) engine.updateState();
    assert.ok(rides.progress > 0);
    actions.ride_skip();
    actions.ride_skip();
    assert.equal(player.money, 1034);
    assert.equal(drive.driving, false);
    assert.deepEqual(player.entity.position, [30660, 26912.5]);
});

// (Dec 22: a knock in the same step left her getting out waiting its turn, and the drop-off moved her while still seated)
test('a drop-off on a step with commands still waiting sets her down once she is out', async () => {
    const { engine, drive, player, rides, actions } = await city(), { physics } = engine.basement;
    assert.ok(rides.start('silver_queen_door'));
    const car = drive.car, busy = [0, 1].map(i => engine.createEntity({ kind: 'character', position: [5000 + i * 400, 5000], collision_shape: { shape_type: 'circle', radius: 12 } }));
    physics.on('contactBegin', () => physics.updateBody(busy[1], { linear_velocity: [1, 0] }));   // (queued: events run after the step's commands)
    let done = false;
    engine.registerSystem('test_skip', { afterPhysics() { if (!done && physics._canReuseMotorRequest() === false) { done = true; actions.ride_skip(); assert.ok(physics.getAttachmentState(player.entity), 'still in her seat'); } } });
    for (let i = 0; i < 30; i++) engine.updateState();
    busy[0].moveTo([5380, 5000]);
    for (let i = 0; i < 5; i++) engine.updateState();
    assert.ok(done, 'the step was busy');
    assert.equal(drive.driving, false); assert.equal(car.destroyed, true); assert.equal(player.money, 15);
    assert.equal(physics.getAttachmentState(player.entity), null);
    assert.deepEqual(player.entity.position, [867.5, 2495]);
});

test('leaving early refunds unused distance and AutoDrive leaves the driver in control', async () => {
    const { engine, drive, player, rides, actions } = await city();
    assert.ok(rides.start('silver_queen_door'));
    assert.equal(actions.autodrive().visible, false);
    for (let i = 0; i < 120; i++) engine.updateState();
    const paid = Math.round(85 * rides.progress);
    assert.ok(paid > 0 && paid < 85);
    drive.exit();
    assert.equal(player.money, 100 - paid);
    const car = engine.createEntity({ template: 'traffic:sedan', position: [3075, 1375], rotation: Math.PI / 2 });
    drive.enter(car);
    assert.ok(rides.start('scrapyard'));
    assert.equal(actions.autodrive().label, 'CANCEL');
    assert.equal(actions.autodrive().engaged, true);
    actions.auto_drive();
    assert.equal(actions.autodrive().label, 'AUTO DRIVE');
    assert.equal(actions.autodrive().engaged, false);
    actions.auto_drive();
    assert.equal(actions.opened, undefined);
    assert.ok(rides.active);
    actions.auto_drive();
    assert.equal(drive.car, car);
    assert.equal(rides.active, false);
    assert.equal(player.money, 100 - paid);
});

test('a complete Silver Queen ride arrives without skipping', async () => {
    const { engine, drive, player, rides } = await city();
    assert.ok(rides.start('silver_queen_door'));
    for (let i = 0; i < 60 * 110 && rides.active; i++) {
        engine.active_level.agents.updateState(1 / 60, { focus: player.entity.position, refill: false });
        engine.updateState();
    }
    assert.equal(drive.driving, false);
    assert.equal(player.money, 15);
    assert.deepEqual(player.entity.position, [867.5, 2495]);
});

test('the long trip to the Scrapyard crosses the city under traffic control', async () => {
    const { engine, player, rides } = await city();
    player.money = 2000;
    assert.ok(rides.start('scrapyard'));
    for (let i = 0; i < 60 * 480 && rides.active; i++) {
        engine.active_level.agents.updateState(1 / 60, { focus: player.entity.position, refill: false });
        engine.updateState();
    }
    assert.deepEqual(player.entity.position, [30660, 26912.5]);
    assert.equal(player.money, 1034);
});

test('a lost route refunds the whole fare and releases the passenger', async () => {
    const { engine, player, rides, drive } = await city();
    assert.ok(rides.start('silver_queen_door'));
    drive.car.motor.stopVehicle();
    engine.updateState();
    assert.equal(player.money, 100);
    assert.equal(rides.active, false);
    assert.equal(drive.driving, false);
});

test('AutoDrive parks a personal car on the approach and charges nothing', async () => {
    const { engine, drive, player, rides, actions, guidance } = await city();
    const car = engine.createEntity({ template: 'traffic:sedan', position: [2925, 1700], rotation: Math.PI / 2 });
    drive.enter(car);
    guidance.pin = { map: 'sdc', label: 'My pin', at: [818.75, 2405.25] };
    actions.auto_drive();
    assert.ok(rides.active);
    for (let i = 0; i < 60 * 110 && rides.active; i++) {
        engine.active_level.agents.updateState(1 / 60, { focus: player.entity.position, refill: false });
        engine.updateState();
    }
    assert.equal(rides.active, false);
    assert.equal(drive.car, car);
    assert.ok(Math.hypot(car.position[0] - 818.75, car.position[1] - 3075) < 80);
    assert.equal(player.money, 100);
});

test('one tap cruises across legs, follows a moved pin and cruises again when cleared', async () => {
    const { engine, drive, player, rides, actions, guidance } = await city();
    const car = engine.createEntity({ template: 'traffic:sedan', position: [2925, 1700], rotation: Math.PI / 2 });
    drive.enter(car);
    const route = () => engine.basement.physics.traffic.getState(car)?.route_id;
    actions.auto_drive();
    const first = route();
    assert.ok(first);
    for (let i = 0; i < 60 * 150 && first === route(); i++) {
        engine.active_level.agents.updateState(1 / 60, { focus: player.entity.position, refill: false });
        engine.updateState();
    }
    assert.ok(route() && route() !== first);
    for (const pin of [{map:'sdc', at:[30660,26912.5], label:'South'}, {map:'sdc', at:[818,2405], label:'North'}, null]) {
        const before = route();
        guidance.pin = pin;
        engine.updateState();
        assert.ok(route() && route() !== before);
    }
    actions.auto_drive();
    assert.equal(rides.active, false);
    assert.equal(player.money, 100);
});

test('a cruise can choose different legal turns, and a Zib booking keeps its pin', async () => {
    const { engine, player, guidance, rides, actions } = await city();
    const roads = engine.basement.physics.navigation.roads;
    const start = roads.snapToLane([2925, 1700]);
    const turns = new Set();
    for (const value of [0, .25, .5, .75, .99]) {
        const route = roads.cruiseRoute(start, { random: () => value });
        assert.ok(route);
        const lanes = route.spans.map(s => roads.getLane(s.lane_id));
        for (let i = 1; i < lanes.length; i++) assert.equal(lanes[i - 1].to, lanes[i].from);
        turns.add(lanes.at(-1).lane_id);
    }
    assert.ok(turns.size > 1);
    guidance.pin = { map: 'sdc', at: [818.75, 2405.25], label: 'Apartment' };
    assert.ok(rides.start('map_pin'));
    guidance.pin = null;
    engine.updateState();
    actions.ride_skip();
    assert.deepEqual(player.entity.position, [818.75, 2405.25]);
    assert.equal(player.money, 15);
});

for (const target of [[12500,6000], [26000,24000]]) test('Amber allows for signals and handoff near ' + target, async () => {
    const { engine, drive, player, rides, actions, guidance } = await city();
    const folder = dir => readdirSync(new URL('../../data/' + dir, import.meta.url)).filter(f => f.endsWith('.json'))
        .map(f => JSON.parse(readFileSync(new URL('../../data/' + dir + '/' + f, import.meta.url))));
    const registry = createEngineRegistry({ libraries: [...folder('libraries'), ...folder('maps')] }), level = engine.active_level;
    const eta = registry.getResource('jobs:amber').eta, service = registry.getResource('rides:zib');
    const from = [2925, 1700];
    const car = engine.createEntity({ template: 'traffic:sedan', position: from, rotation: Math.PI / 2 });
    drive.enter(car);
    const doors = deliveryDoors(registry.getResource('sdc:map'), registry);
    const quote = express => deliveryETA(eta, level.agents, engine.basement.physics.navigation.roads, service, from, guidance.pin.at, express);
    const gap = d => Math.hypot(d.at[0] - target[0], d.at[1] - target[1]);
    const door = doors.sort((a,b) => gap(a) - gap(b))[0];
    guidance.pin = { map: 'sdc', label: door.kind, at: door.at };
    const standard = quote(false), express = quote(true);
    assert.ok(standard > express);
    actions.auto_drive();
    assert.ok(rides.active);
    let ticks = 0;
    while (rides.active && ticks < standard * 60) {
        level.agents.updateState(1 / 60, { focus: player.entity.position, refill: false });
        engine.updateState();
        ticks++;
    }
    assert.ok(ticks / 60 + 40 <= standard);
    assert.ok(Math.hypot(car.position[0] - door.at[0], car.position[1] - door.at[1]) < 1500);
    assert.ok(ticks / 60 + 30 <= express);
});

test('picking a stop quotes it and pays nothing; what she cannot afford cannot be picked', async () => {
    const { player, rides, guidance } = await city();
    assert.equal(rides.pick('scrapyard'), false); assert.equal(rides.view.chosen, null);
    assert.ok(rides.view.stops.find(s => s.id === 'scrapyard').short && !rides.view.stops.find(s => s.id === 'silver_queen_door').short);
    assert.ok(rides.pick('silver_queen_door'));
    assert.equal(rides.view.chosen, 'silver_queen_door'); assert.ok(rides.view.route.length > 1); assert.equal(player.money, 100);
    assert.ok(rides.start('silver_queen_door')); assert.equal(player.money, 15); assert.ok(rides.view.riding && rides.view.route.length > 1);
});

test('a trip time is said to the nearest five seconds', () => {
    assert.deepEqual([2, 47, 58, 60, 81, 118].map(tripTime), ['5 s', '45 s', '1 min', '1 min', '1 min 20 s', '2 min']);
});

test('the cab drives the way it was quoted on', async () => {
    const { player, rides } = await city(); player.money = 2000;
    assert.ok(rides.pick('cozy_cafe_door')); const shown = rides.view.route;
    assert.ok(rides.start('cozy_cafe_door')); assert.deepEqual(rides.view.route, shown);
});
