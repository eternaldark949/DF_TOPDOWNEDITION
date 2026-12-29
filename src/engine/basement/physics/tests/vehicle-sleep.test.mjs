// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../index.mjs';

const step = (p, n = 1) => { for (let i = 0; i < n; i++) p.updateState(); };
const box = { shape_type: 'box', dimensions: [80, 36] }, ball = radius => ({ shape_type: 'circle', radius });
const car = (p, position = [0, 0]) => p.createEntity({ kind: 'vehicle', position, mass: 900, collision_shape: box });
const asleep = e => e.body.getState().sleeping;

test('a car nothing drives sleeps, on its brakes or off them, and any control wakes it', () => {
    const p = new physicsSystem(), off = car(p), held = car(p, [0, 300]); held.motor.brakeVehicle(1);
    step(p, 60); assert.ok(asleep(off) && asleep(held));
    held.motor.brakeVehicle(0); held.motor.accelerateVehicle(1); step(p, 60);
    assert.ok(!asleep(held) && held.position[0] > 20, 'it drives off'); assert.ok(asleep(off));
    off.motor.followPath([[0, 0], [400, 0]], { speed: 120 }); step(p, 60); assert.ok(off.position[0] > 20, 'so does one given a way');
});

test('a car with its throttle held, a way to follow or its wheel still turning stays awake', () => {
    const p = new physicsSystem(), wall = car(p), turning = car(p, [0, 300]);
    p.createBody({ physics_type: 'static', position: [60, 0], collision_shape: { shape_type: 'box', dimensions: [40, 200] } });
    wall.motor.accelerateVehicle(1); step(p, 90); assert.ok(!asleep(wall), 'pushing on a wall');
    step(p, 60); turning.motor.steerVehicle(1); step(p, 1); assert.ok(!asleep(turning));
    step(p, 120); assert.ok(asleep(turning)); assert.ok(turning.motor.steering > .5, 'its wheel got to where it is held');
});

test('what runs into a sleeping car meets it and wakes it', () => {
    const p = new physicsSystem(), parked = car(p); step(p, 60); assert.ok(asleep(parked));
    let begun = 0; p.on('contactBegin', () => begun++);
    p.createBody({ position: [-120, 0], mass: 900, collision_shape: ball(16), linear_velocity: [400, 0] }); step(p, 20);
    assert.equal(begun, 1); assert.ok(parked.position[0] > 1, 'it is shoved');
});

test('sleepers cost no contact checks, yet notice scenery put on them and keep the sensors they lie in', () => {
    const p = new physicsSystem(), log = []; for (const name of ['contactBegin', 'contactStay', 'contactEnd']) p.on(name, () => log.push(name));
    for (let i = 0; i < 20; i++) car(p, [i * 81, 0]);
    const zone = p.createBody({ physics_type: 'static', ghost: true, position: [0, 60], collision_shape: ball(50) });
    step(p, 90); assert.ok(p.elements.getEntities().every(asleep)); assert.ok(!log.includes('contactEnd'), 'asleep in a sensor it is still in it');
    log.length = 0; step(p, 5); assert.deepEqual(log, Array(5).fill('contactStay'));
    p.removeBody(zone); step(p, 3); assert.equal(log.filter(n => n === 'contactEnd').length, 1);
    p.createBody({ position: [5000, 0], linear_velocity: [20, 0], collision_shape: ball(5) }); step(p, 3);   // (something moves far off, so pairs are gathered every step)
    const before = p.getStatistics(); step(p, 10); const after = p.getStatistics();
    assert.equal(after.narrow_checks - before.narrow_checks, 0); assert.ok(after.spatial.queries - before.spatial.queries <= 40, 'only the mover looks');
    const last = p.elements.getEntities().at(-1); p.createBody({ physics_type: 'static', position: [last.position[0] + 45, 0], collision_shape: ball(20) }); step(p, 2);
    assert.ok(!asleep(last), 'scenery put on it wakes it');
});
