// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem, BODY_GROUP } from '../index.mjs';
const step = (p, count = 1) => { for (let i = 0; i < count; i++) p.updateState(); };
const close = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} != ${b}`);

test('collision, render and light extents share registration but retain their distinct geometry', () => {
    const p = new physicsSystem({ cell_size: 10 });
    const lamp = p.elements.createEntity({ kind: 'decoration',  position: [100, 100], render_shape: { shape_type: 'box', dimensions: [10, 60] }, light_shape: { shape_type: 'circle', radius: 100 } });
    assert.equal(p.spatial_grid.getStatistics().instances, 1);
    const bounds = { left: 15, right: 20, top: 90, bottom: 110 };
    assert.equal(p.queryEntitiesInBounds({ bounds, bounds_type: 'light' })[0].entity, lamp);
    assert.equal(p.queryEntitiesInBounds({ bounds, bounds_type: 'render' }).length, 0);
    assert.equal(p.containsPoint(lamp, [100, 125], { bounds_type: 'render' }), true);
    assert.equal(p.containsPoint(lamp, [100, 125]), false);
    lamp.setPosition([300, 300]);
    assert.equal(p.queryEntitiesInBounds({ bounds, bounds_type: 'light' }).length, 0);
    assert.throws(() => p.getBodyBounds(lamp, { bounds_type: 'unknown' }));
});
test('large light extents never turn distant physical bodies into narrowphase pairs', () => {
    const p = new physicsSystem({ cell_size: 100 });
    for (let i = 0; i < 60; i++) p.elements.createEntity({ kind: 'prop',  position: [i * 10, 0], light_shape: { shape_type: 'circle', radius: 1000 } });
    step(p); assert.equal(p.getStatistics().candidate_pairs, 0); assert.equal(p.getStatistics().narrow_checks, 0);
});
test('contact priority makes companions yield and never overrules static scenery', () => {
    const p = new physicsSystem();
    const hero = p.createEntity({ kind: 'character',  contact_priority: 10 }), friend = p.createEntity({ kind: 'character',  position: [1, 0] });
    step(p); close(hero.position[0], 0); assert.ok(friend.position[0] >= 1.99);
    const q = new physicsSystem(), actor = q.createEntity({ kind: 'character',  contact_priority: 100 });
    q.elements.createEntity({ kind: 'static',  position: [1, 0] }); step(q); assert.ok(actor.position[0] < -0.99);
});
test('body exclusions apply consistently to contacts, projectile impacts and body clearance', () => {
    const p = new physicsSystem(), target = p.elements.createEntity({ kind: 'static',  position: [10, 0] });
    const b = p.createBody({ collision_exclusions: [target.body_id] });
    assert.equal(p.getPathClearance({ body: b, from: [0, 0], to: [20, 0] }).clear, true);
    let hits = 0; p.on('projectileHit', () => hits++);
    p.createEntity({ kind: 'projectile',  position: [3, 0], speed: 1000, collision_exclusions: [target.body_id], collision_shape: { shape_type: 'circle', radius: 0.1 } }); step(p);
    assert.equal(hits, 0); assert.throws(() => b.body_id = 123);
});
test('sliding door holds its rail and rotation, drives to limits and reverses', () => {
    const p = new physicsSystem(), door = p.elements.createEntity({ kind: 'prop',  position: [0, 4], rotation: 0.4, collision_mask: 0 });
    const c = door.createConstraint({ constraint_type: 'slider', local_axis: [1, 0], min_translation: 0, max_translation: 20, motor_speed: 10, max_force: 100 });
    step(p, 180); close(door.position[1], 0, 0.01); close(door.rotation, 0, 0.01); close(door.position[0], 20, 0.1);
    p.setConstraintMotor(c, { motor_speed: -10 }); step(p, 180); close(door.position[0], 0, 0.1);
    assert.throws(() => door.createConstraint({ constraint_type: 'slider', local_axis: [0, 0] }));
});
test('slider motor observes mass, axis locks and the shared break lifecycle', () => {
    const p = new physicsSystem(), b = p.elements.createEntity({ kind: 'prop',  axis_lock: { x: true }, collision_mask: 0 });
    b.createConstraint({ constraint_type: 'slider', motor_speed: 100, max_force: 100 }); step(p, 30); close(b.position[0], 0);
    const c = p.elements.createEntity({ kind: 'prop',  position: [0, 10], collision_mask: 0 }); let broken = 0;
    c.on('constraintBroken', () => broken++); c.createConstraint({ constraint_type: 'slider', break_impulse: 0.01 }); step(p);
    assert.equal(broken, 1);
});
test('scripted scenes use normal body CCD, not a second collision route', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character' });
    p.elements.createEntity({ kind: 'static',  position: [10, 0], collision_shape: { shape_type: 'box', dimensions: [1, 100] } });
    p.motion.moveBodyTo(actor, { position: [30, 0], duration: 0.1, easing: 'smooth' });
    step(p, 8); assert.ok(actor.position[0] <= 8.51); assert.equal(p.motion.getMotionState(actor), null);
});
test('orbit and scripted interpolation live in Basement, stop and save without replaying a client calculation', () => {
    const p = new physicsSystem(), gondola = p.elements.createEntity({ kind: 'decoration',  physics_type: 'kinematic', position: [10, 0] });
    p.motion.orbitBody(gondola, { center: [0, 0], angular_speed: Math.PI, rotate_body: false }); step(p, 30);
    close(gondola.position[0], 0); close(gondola.position[1], 10); close(gondola.rotation, 0);
    const state = p.savePhysicsState(), q = new physicsSystem(); q.loadPhysicsState(state); step(p, 10); step(q, 10);
    assert.deepEqual(q.fetchBody(gondola.body_id).position, gondola.position);
    p.motion.stopBodyMotion(gondola); const before = gondola.position; step(p, 3); assert.deepEqual(gondola.position, before);
});
test('cloth anchors follow their registered owner, use shared contacts, and clean up with the owner', () => {
    const p = new physicsSystem({ gravity: [0, 10] }), actor = p.createEntity({ kind: 'character',  position: [50, 50] });
    const cloth = p.createCloth({ owner: actor, points: [[0, 0], [0, 3], [3, 3]], anchors: [0], edges: [[0, 1], [1, 2], [0, 2]], collide: true, wind: [1, 0] });
    assert.equal(p.getStatistics().spatial.instances, 4);
    actor.setPosition([70, 80]); step(p); assert.deepEqual(p.getClothState(cloth)[0].position, actor.position);
    assert.equal(p.getClothState(cloth)[1].collision_group, BODY_GROUP.PARTICLE);
    const saved = p.savePhysicsState(), q = new physicsSystem({ gravity: [0, 10] }); q.loadPhysicsState(saved);
    step(p, 10); step(q, 10); assert.deepEqual(q.getClothState(cloth), p.getClothState(cloth));
    actor.destroy(); step(p, 2); assert.equal(p.getStatistics().bodies, 0); assert.equal(p.getStatistics().constraints, 0);
});
test('a named cloth is found on its owner; slack threads pull but never push; a settling cloth comes back to its rest shape', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character', position: [0, 0] });
    const rope = p.createCloth({ owner: actor, name: 'train', points: [[0, 0], [-10, 0]], anchors: [0], edges: [[0, 1]], slack: true, settle: 4 });
    assert.equal(p.findCloth(actor, 'train'), rope); assert.equal(p.findCloth(actor, 'veil'), null);
    assert.throws(() => p.createCloth({ owner: actor, name: 'train', points: [[0, 0]] }), /already has a cloth named train/);
    assert.throws(() => p.createCloth({ points: [[0, 0]], settle: 1 }), /settle needs an owner/);
    assert.throws(() => p.createCloth({ points: [[0, 0], [1, 0]], edges: [[0, 1]], slack: 'yes' }), /slack/);
    actor.setPosition([-6, 0]); step(p);   // the owner steps back onto its train: a slack thread folds instead of shoving it away
    close(p.getClothState(rope)[1].position[0], -10, 0.05);
    step(p, 240); close(p.getClothState(rope)[1].position[0], -16, 0.3);   // and it settles back 10 behind its owner
    const saved = p.savePhysicsState(), q = new physicsSystem(); q.loadPhysicsState(saved);
    assert.equal(q.findCloth(q.elements.fetchEntity(actor.entity_id), 'train'), rope, 'a saved cloth keeps its name');
});
test('a cloth grows with its owner: rest points, vertices, thread lengths and radius', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character', position: [0, 0] });
    const mesh = { owner: actor, points: [[0, 0], [-10, 0], [-10, 4]], anchors: [0], edges: [[0, 1], [1, 2]], settle: 4, radius: 0.5 };
    const plain = p.createCloth({ ...mesh, name: 'plain' }), cloth = p.createCloth({ ...mesh, name: 'bodies', collide: true });
    step(p, 5); actor.scaleTo([2, 3, 1]); step(p, 120);
    for (const id of [plain, cloth]) {   // plain points or bodies, it is the same cloth at the new size
        const [, tail, corner] = p.getClothState(id);
        close(tail.position[0], -20, 0.05); close(corner.position[1], 12, 0.05);
    }
    const [, tail] = p.getClothState(cloth);
    close(p.getBodyConstraints(p.fetchBody(tail.body_id)).map(c => c.getState().rest_length ?? c.getState().config?.rest_length).sort()[0], 12, 1e-9);
    assert.equal(p.fetchBody(tail.body_id).getState().collision_shape.radius, 1.25);
});
test('invalid cloth meshes leave no orphan bodies or constraints', () => {
    const p = new physicsSystem();
    for (const packet of [{ points: [[0, 0]], edges: [[0, 2]] }, { points: [[0, 0]], anchors: [0, 0] }, { points: [[0, 0]], mass: -1 }]) assert.throws(() => p.createCloth(packet));
    assert.equal(p.getStatistics().bodies, 0); assert.equal(p.getStatistics().constraints, 0);
});
test('two-axle tyre impulses turn a car and respect rotation locks and zero surface grip', () => {
    const p = new physicsSystem(), car = p.createEntity({ kind: 'vehicle',  mass: 1200, collision_shape: { shape_type: 'box', dimensions: [60, 30] }, vehicle_template: { tyre_model: 'two_axle' } });
    car.motor.accelerateVehicle(1); car.motor.steerVehicle(0.5); step(p, 120);
    assert.ok(car.rotation > 0.1); assert.ok(car.motor.getVehicleState().axles.front_slip !== 0);
    car.motor.setSurface({ grip: 0, wetness: 1 }); car.body.setAngularVelocity(0); const angle = car.rotation; step(p, 10); close(car.rotation, angle);
    car.updateBody({ axis_lock: { rotation: true } }); car.motor.setSurface({ grip: 1 }); step(p, 10); close(car.rotation, angle);
});
test('grip_lock keeps full lock at a crawl, narrows the wheel at speed, and 0 changes nothing', () => {
    const steerAt = (grip_lock, speed) => {
        const p = new physicsSystem(), car = p.createEntity({ kind: 'vehicle', mass: 1200, collision_shape: { shape_type: 'box', dimensions: [60, 30] }, linear_velocity: [speed, 0],
            vehicle_template: { tyre_model: 'two_axle', max_steering: 0.6, steering_rate: 100, wheel_base: 40, max_lateral_acceleration: 800, grip_lock } });
        car.motor.steerVehicle(1); step(p, 1); return car.motor.getVehicleState().steering;
    };
    close(steerAt(0, 1000), 0.6, 1e-9); close(steerAt(1.5, 1), 0.6, 1e-9);
    const fast = steerAt(1.5, 1000); close(fast, 1.5 * Math.atan(800 * 40 / (1000 * 1000)), 0.01); assert.ok(fast < 0.1);
});
test('traffic stops at a red signal and continues on a green without a traffic spatial index', () => {
    const p = new physicsSystem(), v = p.createEntity({ kind: 'vehicle',  vehicle_template: { max_speed: 40, wheel_base: 4, braking: 40 } });
    p.traffic.registerRoute('a', { points: [[0, 0], [100, 0]], speed_limit: 40, stops: [{ distance: 50, signal_id: 'light', clearance_distance: 5 }] });
    p.traffic.setSignal('light', 'stop'); p.traffic.addVehicle(v, { route_id: 'a', following_distance: 2 }); step(p, 180);
    assert.ok(v.position[0] < 49); assert.ok(v.position[0] > 30);
    p.traffic.setSignal('light', 'go'); step(p, 240); assert.ok(v.position[0] > 95);
    assert.equal(p.getStatistics().spatial.instances, 1);
});
test('crossing reservations serialize conflicting routes and survive save/load', () => {
    const p = new physicsSystem();
    const a = p.createEntity({ kind: 'vehicle',  position: [-30, 0], vehicle_template: { max_speed: 20, wheel_base: 4, braking: 40 } });
    const b = p.createEntity({ kind: 'vehicle',  position: [0, -30], rotation: Math.PI / 2, vehicle_template: { max_speed: 20, wheel_base: 4, braking: 40 } });
    for (const [id, points] of [['a', [[-30, 0], [30, 0]]], ['b', [[0, -30], [0, 30]]]]) p.traffic.registerRoute(id, { points, speed_limit: 20, stops: [{ distance: 25, conflict_id: 'crossing', clearance_distance: 15 }] });
    p.traffic.addVehicle(a, { route_id: 'a', following_distance: 2 }); p.traffic.addVehicle(b, { route_id: 'b', following_distance: 2 });
    step(p, 70); const state = p.savePhysicsState(), q = new physicsSystem(); q.loadPhysicsState(state);
    step(p, 250); step(q, 250); assert.deepEqual(q.fetchBody(a.body_id).position, a.position); assert.deepEqual(q.fetchBody(b.body_id).position, b.position);
    assert.ok(a.position[0] > 25); assert.ok(b.position[1] > 25);
});
test('drivers on the lanes are filed by lane, and follow the one ahead without a sweep', () => {
    const p = new physicsSystem(), r = p.navigation.roads;
    r.addNode('a', { position: [0, 0] }); r.addNode('b', { position: [200, 0] }); r.addNode('c', { position: [400, 0] });
    r.addLane('ab', { from: 'a', to: 'b' }); r.addLane('bc', { from: 'b', to: 'c' });
    const route = p.navigation.findRoute({ from: 'a', to: 'c' });
    assert.deepEqual(route.spans.map(s => [s.lane_id, s.from, Math.round(s.to)]), [['ab', 0, 200], ['bc', 0, 200]]);
    const template = { max_speed: 60, wheel_base: 10, braking: 80 };
    const car = position => p.createEntity({ kind: 'vehicle',  position, vehicle_template: template, collision_shape: { shape_type: 'box', dimensions: [30, 14] } });
    const lead = car([60, 0]), back = car([0, 0]);
    p.traffic.registerRoute('lead', { points: [[60, 0], [200, 0], [400, 0]], lanes: [{ lane_id: 'ab', from: 60, to: 200 }, { lane_id: 'bc', from: 0, to: 200 }], speed_limit: 60,
        stops: [{ distance: 200, signal_id: 'light', conflict_id: 'box', clearance_distance: 20 }] });
    p.traffic.registerRoute('back', { points: route.points, lanes: route.spans, speed_limit: 60 });
    p.traffic.setSignal('light', 'stop'); p.traffic.addVehicle(lead, { route_id: 'lead' }); p.traffic.addVehicle(back, { route_id: 'back' });
    step(p, 2);
    const filed = p.traffic.getLaneOccupancy('ab');
    assert.deepEqual(filed.map(o => o.body_id), [back.body_id, lead.body_id]); assert.ok(filed[1].along > 59);
    step(p, 600);
    assert.ok(lead.position[0] < 255 && lead.position[0] > 200, 'the lead waits at its light');
    assert.ok(back.position[0] < lead.position[0] - 35 && back.position[0] > lead.position[0] - 70, `the one behind queues behind it (${back.position[0]}, ${lead.position[0]})`);
    assert.throws(() => p.traffic.registerRoute('bad', { points: [[0, 0], [1, 0]], lanes: [] }), /lanes/);
    assert.throws(() => p.traffic.registerRoute('bad', { points: [[0, 0], [1, 0]], lanes: [{ from: 0, to: 1 }] }), /lane_id/);
});
test('a car on a green gives way to a car on a turn that crosses it, and one going in a gap to traffic coming the other way', () => {
    const p = new physicsSystem(), template = { max_speed: 120, acceleration: 400, wheel_base: 10, braking: 200 };
    const car = position => p.createEntity({ kind: 'vehicle', position, vehicle_template: template, collision_shape: { shape_type: 'box', dimensions: [30, 14] } });
    // (each on its own line, well apart, so only the stops tie them together)
    const lane = (id, y, to, stops = []) => p.traffic.registerRoute(id, { points: [[0, y], [to, y]], lanes: [{ lane_id: id, from: 0, to }], speed_limit: 120, stops });
    lane('cross', 300, 400, [{ distance: 300, signal_id: 'held' }]);
    lane('turn', 0, 400, [{ distance: 150, signal_id: 'mine', box: ['cross'] }]);
    p.traffic.setSignal('held', 'stop'); p.traffic.setSignal('mine', 'go');
    const other = car([0, 300]), me = car([0, 0]);
    p.traffic.addVehicle(other, { route_id: 'cross' }); p.traffic.addVehicle(me, { route_id: 'turn' });
    step(p, 180);
    assert.ok(me.position[0] < 150, `on its green, it waits while a car is on a turn that crosses it (${me.position[0]})`);
    p.traffic.removeVehicle(other); p.removeEntity?.(other); step(p, 120);
    assert.ok(me.position[0] > 160, `then goes (${me.position[0]})`);
    assert.throws(() => p.traffic.registerRoute('bad', { points: [[0, 0], [400, 0]], stops: [{ distance: 150, signal_id: 'x', box: [1] }] }), /box/);
    assert.throws(() => p.traffic.registerRoute('bad', { points: [[0, 0], [400, 0]], stops: [{ distance: 150, signal_id: 'x', gap: { signal_id: 'y', oncoming: [{ lane_id: 'on', length: 0 }] } }] }), /length|oncoming/);

    const q = new physicsSystem(), make = position => q.createEntity({ kind: 'vehicle', position, vehicle_template: template, collision_shape: { shape_type: 'box', dimensions: [30, 14] } });
    q.traffic.registerRoute('on', { points: [[600, 600], [2000, 600]], lanes: [{ lane_id: 'on', from: 600, to: 2000 }], speed_limit: 120 });
    q.traffic.registerRoute('left', { points: [[0, 0], [400, 0]], lanes: [{ lane_id: 'left', from: 0, to: 400 }], speed_limit: 120,
        stops: [{ distance: 150, signal_id: 'arrow', gap: { signal_id: 'ahead', box: [], oncoming: [{ lane_id: 'on', length: 1000 }] } }] });
    q.traffic.setSignal('arrow', 'stop'); q.traffic.setSignal('ahead', 'go');
    const coming = make([600, 600]), turner = make([0, 0]);
    q.traffic.addVehicle(coming, { route_id: 'on' }); q.traffic.addVehicle(turner, { route_id: 'left' });
    let held_while_near = true, went = false;
    for (let i = 0; i < 60 * 14; i++) {
        q.updateState(1 / 60);
        const near = coming.position[0] > 700 && coming.position[0] < 990;
        if (near && turner.position[0] > 160) held_while_near = false;
        if (coming.position[0] > 1100 && turner.position[0] > 160) went = true;
    }
    assert.ok(held_while_near, 'on the other green, in a gap only: not while a car coming the other way is about to reach the junction');
    assert.ok(went, `and once it has passed, it goes on its arrow's red (${turner.position[0]})`);
});
test('a lane span\'s speed_limit holds on it, and a driver slows for a slower one ahead in time', () => {
    const p = new physicsSystem(), template = { max_speed: 200, acceleration: 200, wheel_base: 10, braking: 200 };
    const car = p.createEntity({ kind: 'vehicle', position: [0, 0], vehicle_template: template, collision_shape: { shape_type: 'box', dimensions: [30, 14] } });
    p.traffic.registerRoute('mixed', { points: [[0, 0], [1600, 0]], speed_limit: 150,
        lanes: [{ lane_id: 'fast', from: 0, to: 800 }, { lane_id: 'slow', from: 0, to: 400, speed_limit: 40 }, { lane_id: 'open', from: 0, to: 400 }] });
    p.traffic.addVehicle(car, { route_id: 'mixed' });
    let fastest = 0, at_slow = null, on_slow = 0, last = 0;
    for (let i = 0; i < 60 * 30; i++) {
        p.updateState(1 / 60); const x = car.position[0], v = car.motor.getSpeed();
        if (x < 700) fastest = Math.max(fastest, v);
        if (at_slow === null && x + 15 >= 800) at_slow = v;
        if (x > 830 && x < 1180) on_slow = Math.max(on_slow, v);
        last = Math.max(last, x > 1250 ? v : 0);
    }
    assert.ok(fastest > 120, `the open lane is driven at the route's speed (${fastest})`);
    assert.ok(at_slow !== null && at_slow < 52, `the nose meets the slow lane near its limit (${at_slow})`);
    assert.ok(on_slow < 45, `and keeps to it (${on_slow})`);
    assert.ok(last > 90, `then speeds up again past it (${last})`);
    assert.throws(() => p.traffic.registerRoute('bad', { points: [[0, 0], [1, 0]], lanes: [{ lane_id: 'x', from: 0, to: 1, speed_limit: -1 }] }), /speed_limit/);
});
test('cars stop before a walkway while anyone is on it, and take a crossing only when the walkways in it are clear', () => {
    const p = new physicsSystem(), template = { max_speed: 60, wheel_base: 10, braking: 80 };
    const car = position => p.createEntity({ kind: 'vehicle',  position, vehicle_template: template, collision_shape: { shape_type: 'box', dimensions: [30, 14] } });
    const walker = p.createEntity({ kind: 'character',  position: [150, 200], collision_shape: { shape_type: 'circle', radius: 4 } });
    const lane = { lane_id: 'ab', from: 0, to: 400 };
    p.traffic.registerRoute('walk', { points: [[0, 0], [400, 0]], lanes: [lane], speed_limit: 60, stops: [{ distance: 150, walkway_id: 'zebra', clearance_distance: 40 }] });
    p.traffic.registerRoute('box', { points: [[0, 60], [400, 60]], lanes: [{ ...lane, lane_id: 'cd' }], speed_limit: 60,
        stops: [{ distance: 150, signal_id: 'light', conflict_id: 'box', clearance_distance: 80 }, { distance: 200, walkway_id: 'past', clearance_distance: 40 }] });
    const a = car([0, 0]), b = car([0, 60]);
    p.traffic.setSignal('light', 'go'); p.traffic.addVehicle(a, { route_id: 'walk' }); p.traffic.addVehicle(b, { route_id: 'box' });
    p.traffic.enterWalkway('zebra', walker); p.traffic.enterWalkway('past', walker);
    assert.deepEqual(p.traffic.getWalkway('zebra'), [walker.body_id]);
    step(p, 600);
    assert.ok(a.position[0] < 150 && a.position[0] > 100, `it waits before the walkway (${a.position[0]})`);
    assert.ok(b.position[0] < 150 && b.position[0] > 100, `it waits before the crossing, not in it (${b.position[0]})`);
    assert.ok(!p.traffic._saveState().reservations.length, 'and does not hold the crossing');
    p.traffic.leaveWalkway('zebra', walker); p.traffic.leaveWalkway('past', walker);
    assert.deepEqual(p.traffic.getWalkway('zebra'), []);
    step(p, 600);
    assert.ok(a.position[0] > 300 && b.position[0] > 300, `both go on once it is clear (${a.position[0]}, ${b.position[0]})`);
    assert.throws(() => p.traffic.registerRoute('bad', { points: [[0, 0], [1, 0]], stops: [{ distance: 0, walkway_id: '' }] }), /walkway_id|Stop/);
});
test('a car that crosses one stretch of a walkway waits only for walkers on it or heading into it', () => {
    const p = new physicsSystem(), template = { max_speed: 60, wheel_base: 10, braking: 80 };
    const walker = p.createEntity({ kind: 'character',  position: [150, 100], collision_shape: { shape_type: 'circle', radius: 4 } });
    const crosses = [[150, -20], [150, 20]];   // (the walkway runs along x = 150; the car's way over it is y -20 to 20)
    const held = (position, velocity) => { p.updateBody(walker, { position, linear_velocity: velocity }); return p.traffic.walkwayBlocked('zebra', crosses); };
    assert.equal(p.traffic.walkwayBlocked('zebra', crosses), false, 'nobody on it');
    p.traffic.enterWalkway('zebra', walker);
    assert.equal(held([150, 10], [0, 50]), true, 'on the stretch');
    assert.equal(held([150, 100], [0, 50]), false, 'past it, walking away');
    assert.equal(held([150, 100], [0, -50]), true, 'coming to it, there within the lead');
    assert.equal(held([150, 290], [0, -50]), false, 'coming to it, but far off');
    assert.equal(held([150, 100], [0, 0]), true, 'standing: may turn either way');
    assert.equal(p.traffic.walkwayBlocked('zebra'), true, 'with no stretch, anyone on it holds a car');
    assert.throws(() => p.traffic.registerRoute('bad', { points: [[0, 0], [400, 0]], stops: [{ distance: 150, walkway_id: 'zebra', crosses: [[1, 1], [1, 1]] }] }), /crosses/);
    const car = p.createEntity({ kind: 'vehicle',  position: [0, 0], vehicle_template: template, collision_shape: { shape_type: 'box', dimensions: [30, 14] } });
    p.traffic.registerRoute('walk', { points: [[0, 0], [400, 0]], speed_limit: 60, stops: [{ distance: 130, walkway_id: 'zebra', crosses, clearance_distance: 40 }] });
    p.traffic.addVehicle(car, { route_id: 'walk' });
    p.updateBody(walker, { position: [150, 60] });
    for (let i = 0; i < 600; i++) { p.updateBody(walker, { linear_velocity: [0, 40] }); step(p); }
    assert.ok(car.position[0] > 300, `it goes on while the walker is past its way and walking off (${car.position[0]})`);
    assert.deepEqual(p.traffic.getWalkway('zebra'), [walker.body_id], 'though the walker is still on the walkway');
});
test('Flit finds the furthest free interval even when a fixed sample scan would miss it', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character',  collision_shape: { shape_type: 'circle', radius: 0.01 } });
    p.elements.createEntity({ kind: 'static',  position: [99.95, 0], collision_shape: { shape_type: 'box', dimensions: [0.1, 1] } });
    p.elements.createEntity({ kind: 'static',  position: [49.93, 0], collision_shape: { shape_type: 'box', dimensions: [99.86, 1] } });
    const landing = p.findClearPlacement({ body: actor, to: [100, 0] });
    assert.ok(landing); assert.ok(landing.position[0] > 99.88 && landing.position[0] < 99.89, JSON.stringify(landing));
    assert.equal(p.isPlacementClear(actor, landing.position), true);
});
test('Flit unions compound blocker intervals and returns no occupied fallback', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character',  collision_shape: { shape_type: 'circle', radius: 0.1 } });
    p.elements.createEntity({ kind: 'static',  collision_shape: { shape_type: 'compound', children: [
        { shape_type: 'box', dimensions: [10, 2], local_position: [5, 0] },
        { shape_type: 'box', dimensions: [10, 2], local_position: [15, 0] },
    ] } });
    assert.equal(p.findClearPlacement({ body: actor, to: [20, 0] }), null);
});
test('passing routes are checked in the engine and manual control releases their reservation', () => {
    const p = new physicsSystem(), car = p.createEntity({ kind: 'vehicle',  vehicle_template: { wheel_base: 4 } });
    p.elements.createEntity({ kind: 'static',  position: [15, 0], collision_shape: { shape_type: 'box', dimensions: [4, 4] } });
    p.traffic.registerRoute('blocked', { points: [[0, 0], [30, 0]] });
    p.traffic.registerRoute('passing', { points: [[0, 0], [8, 10], [25, 10], [35, 0]] });
    assert.equal(p.traffic.requestPassingRoute(car, { route_id: 'blocked' }), false);
    assert.equal(p.traffic.requestPassingRoute(car, { route_id: 'passing' }), true);
    assert.equal(p.traffic.getState(car).route_id, 'passing');
    car.motor.steerVehicle(0.1); assert.equal(p.traffic.getState(car), null);
});
test('entity template joints use the spawn origin and roll back an invalid component atomically', () => {
    const p = new physicsSystem();
    const door = p.elements.createEntity({ kind: 'prop',  position: [100, 50], constraints: [{ constraint_type: 'slider', max_translation: 10, motor_speed: 10, max_force: 100 }] });
    step(p, 90); assert.ok(door.position[0] > 108); close(door.position[1], 50);
    assert.equal(p.getBodyConstraints(door).length, 1);
    const before = p.getStatistics();
    assert.throws(() => p.elements.createEntity({ kind: 'prop',  constraints: [{ constraint_type: 'slider' }, { constraint_type: 'unknown' }] }));
    assert.equal(p.getStatistics().bodies, before.bodies); assert.equal(p.getStatistics().constraints, before.constraints);
});
test('grazing circle sweeps resolve analytically instead of exhausting advancement iterations', () => {
    const p = new physicsSystem(), obstacle = p.elements.createEntity({ kind: 'static',  position: [50, 24.001], collision_shape: { shape_type: 'circle', radius: 12 } });
    const actor = p.createEntity({ kind: 'character',  collision_shape: { shape_type: 'circle', radius: 12 } });
    assert.equal(p.getPathClearance({ body: actor, from: [0, 0], to: [100, 0] }).clear, true);
    obstacle.setPosition([50, 24]);
    assert.equal(p.getPathClearance({ body: actor, from: [0, 0], to: [100, 0] }).clear, false);
});
test('following a physical target plans an approach outside its collision shape', () => {
    const p = new physicsSystem(), a = p.createEntity({ kind: 'character',  collision_shape: { shape_type: 'circle', radius: 12 } }), b = p.createEntity({ kind: 'character',  position: [100, 0], collision_shape: { shape_type: 'circle', radius: 12 } });
    a.motor.followTarget(b); step(p, 120); assert.ok(a.position[0] > 70 && a.position[0] < 76.01);
});
test('noncolliding cloth anchors do not become accidental static walls', () => {
    const p = new physicsSystem(); p.createCloth({ points: [[0, 0], [0, 1]], anchors: [0], edges: [[0, 1]] });
    const actor = p.createEntity({ kind: 'character',  position: [-3, 0] }); actor.motor.setMovement([1, 0]); step(p, 4);
    assert.equal(p.getStatistics().candidate_pairs, 0);
});
test('street pedestrian circle/car-corner sweep cannot stall on a near miss', () => {
    const p = new physicsSystem();
    p.elements.createEntity({ kind: 'static',  position: [680.7051690164839, 330], rotation: Math.PI, collision_shape: { shape_type: 'box', dimensions: [95, 44] } });
    assert.doesNotThrow(() => p.getPathClearance({ collision_shape: { shape_type: 'circle', radius: 12 }, from: [615.7645019878171, 351.5290039756343], to: [632.7350647362942, 368.49956672411145] }));
});
test('motor requests against an existing wall contact preserve tangential walking', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character',  friction: 0 });
    p.elements.createEntity({ kind: 'static',  position: [2, 0], friction: 0, collision_shape: { shape_type: 'box', dimensions: [2, 100] } });
    actor.motor.setMovement([1, 1], { speed: 60 }); step(p, 30);
    assert.ok(actor.position[0] <= 1e-5); assert.ok(actor.position[1] > 5);
});
test('default character contact slides along a stopped or moving car and can back away', () => {
    for (const linear_velocity of [[0, 0], [0, -20], [20, 0]]) {
        const p = new physicsSystem();
        const actor = p.createEntity({ kind: 'character', position: [0, -32], collision_shape: { shape_type: 'circle', radius: 12 }, mass: 15 });
        const car = p.createEntity({
            kind: 'vehicle', position: [0, 0], collision_shape: { shape_type: 'box', dimensions: [72, 40] }, mass: 1000, linear_velocity
        });
        actor.motor.setMovement([.22, 1], { speed: 180 });
        step(p, 60);
        assert.ok(actor.position[0] > 20, `walker should slide along the car: ${actor.position}`);
        assert.ok(actor.position[1] < car.position[1] - 25, 'walker should remain on the near side');
        const side = actor.position[1];
        actor.motor.setMovement([0, -1], { speed: 180 });
        step(p, 30);
        assert.ok(actor.position[1] < side - 30, 'walker should be able to back away');
    }
});
test('two simultaneous wall contacts block the corner without trapping a retreat', () => {
    const p = new physicsSystem();
    const actor = p.createEntity({ kind: 'character', position: [-20, -20], collision_shape: { shape_type: 'circle', radius: 2 } });
    for (const [position, dimensions] of [[[0, -30], [1, 100]], [[-30, 0], [100, 1]]]) {
        p.createBody({ physics_type: 'static', position, collision_shape: { shape_type: 'box', dimensions } });
    }
    actor.motor.setMovement([1, 1], { speed: 120 });
    step(p, 60);
    close(actor.position[0], -2.5);
    close(actor.position[1], -2.5);
    actor.motor.setMovement([-1, 0], { speed: 120 });
    step(p, 30);
    assert.ok(actor.position[0] < -40);
    close(actor.position[1], -2.5);
});
test('a one-trip route is released once no driver follows it', () => {
    const p = new physicsSystem(), v = p.createEntity({ kind: 'vehicle',  vehicle_template: { max_speed: 40, wheel_base: 4, braking: 40 } });
    p.traffic.registerRoute('trip', { points: [[0, 0], [100, 0]] }); p.traffic.addVehicle(v, { route_id: 'trip' });
    assert.equal(p.traffic.releaseRoute('trip'), false, 'a driver still follows it'); assert.equal(p.traffic.releaseRoute('nowhere'), false);
    p.traffic.removeVehicle(v); assert.equal(p.traffic.releaseRoute('trip'), true); assert.throws(() => p.traffic.getRouteStart('trip'), /Unknown route/);
});
test('a driver waits short of a crossing while the road past it is queued, then goes', () => {
    const p = new physicsSystem(), v = p.createEntity({ kind: 'vehicle',  vehicle_template: { max_speed: 40, wheel_base: 4, braking: 40 } });
    const queued = p.createEntity({ kind: 'vehicle',  position: [80, 0], vehicle_template: { wheel_base: 4 } });
    p.traffic.registerRoute('a', { points: [[0, 0], [120, 0]], speed_limit: 40, stops: [{ distance: 40, conflict_id: 'box', clearance_distance: 40 }] });
    p.traffic.addVehicle(v, { route_id: 'a', following_distance: 2 }); step(p, 240);
    assert.ok(v.position[0] < 40, `stopped short of the box at ${v.position[0]}`);
    p.removeBody(queued); step(p, 240); assert.ok(v.position[0] > 90, 'the box cleared, it went');
});
test('a sweep of two close shapes, one turning fast, ends in a contact or a clear path and never throws', () => {
    const p = new physicsSystem(), box = { shape_type: 'box', dimensions: [95, 44] };
    const a = p.createEntity({ kind: 'vehicle',  position: [0, 0], collision_shape: box, angular_velocity: 40, vehicle_template: { wheel_base: 40 } });
    const b = p.createEntity({ kind: 'vehicle',  position: [0, 44.02], collision_shape: box, linear_velocity: [300, 0], vehicle_template: { wheel_base: 40 } });
    let contact; assert.doesNotThrow(() => { contact = p.predictCollision({ body_a: a, body_b: b, seconds: 2 }); });
    assert.ok(contact && contact.seconds < .1, 'touching (a hair apart) counts from the start');
});
test('a cloth on a joint rides that joint: its anchors and rest shape turn with it, at its size when made, and a wiggle keeps it moving', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character', position: [10, 0] });
    const rig = p.rigs.createRig(actor, { definition: { rig_id: 'head_rig', joints: [{ name: 'root' }, { name: 'head', parent: 'root', position: [5, 0] }] } });
    const hair = p.createCloth({ owner: actor, joint: 'head', points: [[-2, 0], [-6, 0], [-10, 0]], anchors: [0], edges: [[0, 1], [1, 2]], settle: 200, damping: 8 });
    step(p, 60); let [root, , tip] = p.getClothState(hair);
    close(root.position[0], 13); close(tip.position[0], 5, 0.05);   // 5 ahead of the body, the strand hanging back 8 more
    rig.setProceduralPose({ head: { rotation: Math.PI / 2 } }); step(p, 120);
    [root, , tip] = p.getClothState(hair);
    close(root.position[0], 15); close(root.position[1], -2); close(tip.position[1], -10, 0.1);   // turned a quarter with the head
    rig.setProceduralPose({ head: { scale: [2, 2] } });   // made on a bigger head (a build), it is that much bigger
    const big = p.createCloth({ owner: actor, joint: 'head', points: [[-2, 0], [-6, 0]], anchors: [0], edges: [[0, 1]], settle: 200, damping: 8 });
    step(p, 120); close(p.getClothState(big)[1].position[0], 3, 0.05);
    assert.throws(() => p.createCloth({ points: [[0, 0]], joint: 'head' }), /joint/);
    assert.throws(() => p.createCloth({ owner: actor, points: [[0, 0], [1, 0]], edges: [[0, 1]], wiggle: { force: 1, speed: 2 } }), /wiggle/);
    const wiggly = p.createCloth({ owner: actor, joint: 'head', points: [[-2, 0], [-6, 0]], anchors: [0], edges: [[0, 1]], settle: 200, damping: 8, wiggle: { force: 300 } });
    const ys = []; for (let i = 0; i < 120; i++) { step(p); ys.push(p.getClothState(wiggly)[1].position[1]); }
    assert.ok(Math.max(...ys) - Math.min(...ys) > 0.5, 'it sways from side to side');
    const saved = p.savePhysicsState(), q = new physicsSystem(); q.loadPhysicsState(saved);
    step(p, 5); step(q, 5); assert.deepEqual(q.getClothState(hair), p.getClothState(hair));
});

test('a cloth that falls comes to lie behind its owner, whichever way it faces', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character', position: [0, 0], rotation: Math.PI / 2 });
    // laid out to its owner's side, nothing holding it there: it swings round behind (-x its owner's way, -y here)
    const hair = p.createCloth({ owner: actor, points: [[0, 0], [0, 4], [0, 8]], anchors: [0], edges: [[0, 1], [1, 2]], damping: 6, fall: [-300, 0] });
    step(p, 240); let tip = p.getClothState(hair)[2].position;
    close(tip[0], 0, 0.1); close(tip[1], -8, 0.1);
    const settled = p.createCloth({ owner: actor, points: [[0, 0], [0, 4]], anchors: [0], edges: [[0, 1]], damping: 6, settle: 300, fall: [-300, 0] });
    step(p, 240); tip = p.getClothState(settled)[1].position;
    assert.ok(tip[0] < -3 && tip[1] < -0.5, 'a settle holds it near its rest shape, pulled the way it falls');
    assert.throws(() => p.createCloth({ owner: actor, points: [[0, 0], [1, 0]], edges: [[0, 1]], fall: [1] }), /vector|2/i);
    const saved = p.savePhysicsState(), q = new physicsSystem(); q.loadPhysicsState(saved);
    p.updateEntity?.(actor, { rotation: 0 }); step(p, 5); step(q, 5);
    assert.deepEqual(q.getClothState(hair).map(b => b.position), p.getClothState(hair).map(b => b.position));
});
test('walking along a wall of pieces never snags on a seam, even one a hair proud of its neighbour', () => {
    for (const proud of [0, 1e-4, 0.01, 0.1]) {
        const p = new physicsSystem(), actor = p.createEntity({ kind: 'character', collision_shape: { shape_type: 'circle', radius: 12 }, mass: 15 });
        for (let i = 0; i < 40; i++) p.createBody({ physics_type: 'static', position: [i * 32 + 16, 22 + (i % 2) * proud], collision_shape: { shape_type: 'box', dimensions: [32, 20] } });
        let previous = 0, slowest = Infinity;
        for (let i = 0; i < 300; i++) {
            actor.motor.setMovement([1, .4], { speed: 126 }); step(p);
            if (i > 20) slowest = Math.min(slowest, actor.position[0] - previous);
            previous = actor.position[0];
        }
        assert.ok(slowest > 1.8, `seam ${proud}: a step fell to ${slowest}`);
    }
});
test('walking round a round pillar made of straight pieces slides all the way round', () => {
    for (const piece of [8, 16, 40]) {
        // a round pillar of boxes, walked round from outside while pressing into it
        const p = new physicsSystem(), radius = 60, n = Math.ceil(2 * Math.PI * radius / piece), apothem = radius * Math.cos(Math.PI / n), side = 2 * radius * Math.sin(Math.PI / n);
        for (let i = 0; i < n; i++) { const a = (i + .5) / n * 2 * Math.PI; p.createBody({ physics_type: 'static', position: [Math.cos(a) * (apothem - 10), Math.sin(a) * (apothem - 10)], rotation: a, collision_shape: { shape_type: 'box', dimensions: [20, side + .3] } }); }
        const actor = p.createEntity({ kind: 'character', position: [radius + 12.5, 0], collision_shape: { shape_type: 'circle', radius: 12 }, mass: 15 });
        let turned = 0, last = 0, slowest = Infinity, before = [...actor.position];
        for (let i = 0; i < 300; i++) {
            const a = Math.atan2(actor.position[1], actor.position[0]);
            actor.motor.setMovement([-Math.cos(a) * .5 - Math.sin(a), -Math.sin(a) * .5 + Math.cos(a)], { speed: 126 }); step(p);
            const now = Math.atan2(actor.position[1], actor.position[0]); turned += Math.atan2(Math.sin(now - last), Math.cos(now - last)); last = now;
            if (i > 20) slowest = Math.min(slowest, Math.hypot(actor.position[0] - before[0], actor.position[1] - before[1]));
            before = [...actor.position];
        }
        assert.ok(slowest > 1, `pieces of ${piece}: a step fell to ${slowest}`);
        assert.ok(turned > Math.PI * 2, `pieces of ${piece}: went round ${turned} rad`);
    }
});
test('a still cloth rests, carried whole on its owner, and wakes when its owner moves, it is struck or wind reaches it', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character', position: [0, 0] });
    const cloth = p.createCloth({ owner: actor, points: [[0, 0], [-10, 0], [-20, 0]], anchors: [0], edges: [[0, 1], [1, 2]], settle: 4 });
    const fixed = p.createCloth({ owner: actor, name: 'flag', points: [[0, 0], [-10, 0]], anchors: [0], edges: [[0, 1]], settle: 4, rest: false });
    assert.throws(() => p.createCloth({ points: [[0, 0]], rest: { speed: 1 } }), /rest needs an owner/);
    assert.throws(() => p.createCloth({ owner: actor, name: 'x', points: [[0, 0]], rest: { slow: 1 } }), /rest is false or/);
    step(p, 10); assert.equal(p.isClothResting(cloth), false, 'it does not rest at once');
    step(p, 60); assert.equal(p.isClothResting(cloth), true, 'still for half a second, it rests');
    assert.equal(p.isClothResting(fixed), false, 'rest: false keeps it simulated');
    const joints = p.getStatistics().active_movers; step(p);
    assert.ok(p.getStatistics().active_movers <= joints, 'its points are out of the step');
    actor.setRotation(Math.PI / 2); step(p);   // turned in place: carried whole, it turns with its owner
    assert.equal(p.isClothResting(cloth), true); close(p.getClothState(cloth)[2].position[1], -20, 1e-6);
    actor.setPosition([30, 0]); step(p);   // its anchor goes faster than its rest speed: it wakes, from where it was carried
    assert.equal(p.isClothResting(cloth), false); close(p.getClothState(cloth)[2].position[0], 30, 0.5);
    step(p, 120); assert.equal(p.isClothResting(cloth), true); close(p.getClothState(cloth)[2].position[1], -20, 0.3);
    // A cloth that collides is bodies, and one of them can be struck.
    const hit = p.createCloth({ owner: actor, name: 'hit', points: [[0, 0], [-10, 0], [-20, 0]], anchors: [0], edges: [[0, 1], [1, 2]], settle: 4, collide: true });
    step(p, 120); assert.equal(p.isClothResting(hit), true);
    p.fetchBody(p.getClothState(hit)[2].body_id).applyImpulse([0.5, 0]); step(p, 2);
    assert.equal(p.isClothResting(hit), false, 'struck, it wakes');
    step(p, 120); assert.equal(p.isClothResting(hit), true);
    const copy = new physicsSystem(); copy.loadPhysicsState(p.savePhysicsState());
    assert.equal(copy.isClothResting(cloth), true, 'it saves resting');
    p.setClothWind(cloth, [5, 0]); step(p); assert.equal(p.isClothResting(cloth), false, 'wind wakes it');
});
test('a cloth on someone out of view rests at once, wiggle and all, and wakes back in view', () => {
    const p = new physicsSystem(), actor = p.createEntity({ kind: 'character', position: [0, 0] });
    p.rigs.createRig(actor, { definition: { rig_id: 'one', joints: [{ name: 'root' }] } });
    const cloth = p.createCloth({ owner: actor, points: [[0, 0], [-10, 0]], anchors: [0], edges: [[0, 1]], wiggle: { force: 50 } });
    step(p, 120); assert.equal(p.isClothResting(cloth), false, 'a wiggling cloth never rests in view');
    p.rigs.setView({ left: 100, top: 100, right: 200, bottom: 200 }); step(p);
    assert.equal(p.isClothResting(cloth), true, 'out of view it rests');
    const before = p.getClothState(cloth)[1].position; actor.setPosition([40, 0]); step(p); const after = p.getClothState(cloth)[1].position;
    close(after[0] - before[0], 40, 1e-6); close(after[1], before[1], 1e-6); assert.equal(p.isClothResting(cloth), true, 'and is carried whole as its owner goes');
    p.rigs.setView(null); step(p); assert.equal(p.isClothResting(cloth), false, 'back in view it wakes');
});
