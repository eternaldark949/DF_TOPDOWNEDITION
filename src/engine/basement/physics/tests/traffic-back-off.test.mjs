// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../index.mjs';

const car = (physics, position, rotation) => physics.elements.createEntity({ kind: 'vehicle', position, rotation, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [230, 90] }, vehicle_template: { max_speed: 300, wheel_base: 146 } });
const drive = (physics, entity, id, points) => { physics.traffic.registerRoute(id, { points, speed_limit: 200 }); physics.traffic.addVehicle(entity, { route_id: id, following_distance: 45, prediction_seconds: 0 }); };
// Two cars that met in the middle of a junction, each with the other's nose across its way (as traced in the city).
function knot() {
    const physics = new physicsSystem(), a = car(physics, [0, 0], .03), b = car(physics, [230, -81], 2.58);
    drive(physics, a, 'a', [[0, 0], [1200, 0]]); drive(physics, b, 'b', [[230, -81], [150, -10], [80, 150], [80, 1000]]);
    return { physics, a, b };
}
const run = (physics, seconds, each = () => {}) => { for (let t = 0; t < seconds; t += 1 / 60) { physics.updateState(1 / 60); each(t); } };

test('two cars pinned across each other back off, one at a time, and both drive on', () => {
    const { physics, a, b } = knot(); let backed = 0, both = 0, slowest = 0;
    run(physics, 60, () => {
        const on = [a, b].map(e => !!physics.traffic.getState(e)?.backing); if (on[0] || on[1]) backed++; if (on[0] && on[1]) both++;
        slowest = Math.min(slowest, a.motor.getSpeed(), b.motor.getSpeed());
    });
    assert.ok(backed > 0, 'one backed off'); assert.equal(both, 0, 'never both at once'); assert.ok(slowest > -100, `slowly (${slowest})`);
    assert.ok(a.position[0] > 1000, `the first got through (${a.position})`); assert.ok(b.position[1] > 800, `and the second (${b.position})`);
});

test('a pinned car does not back into what stands behind it', () => {
    const { physics, a, b } = knot(), walls = [];
    // a wall close behind each
    for (const e of [a, b]) { const u = [Math.cos(e.rotation), Math.sin(e.rotation)]; walls.push(physics.elements.createEntity({ kind: 'static', position: [e.position[0] - u[0] * 135, e.position[1] - u[1] * 135], rotation: e.rotation, collision_shape: { shape_type: 'box', dimensions: [20, 120] } })); }
    let backed = 0; run(physics, 12, () => { for (const e of [a, b]) if (physics.traffic.getState(e)?.backing) backed++; });
    assert.equal(backed, 0);
});

test('a car behind one going its way waits: a queue never backs up', () => {
    const physics = new physicsSystem(), ahead = car(physics, [300, 0], 0), behind = car(physics, [0, 0], 0);
    drive(physics, behind, 'behind', [[0, 0], [1200, 0]]);
    let backed = 0; run(physics, 15, () => { if (physics.traffic.getState(behind)?.backing) backed++; });
    assert.equal(backed, 0); assert.ok(ahead.position[0] > 290 && behind.position[0] < 60);
});

test('a car backing off is saved and carries on', () => {
    const { physics, a, b } = knot(); let saved = null;
    run(physics, 8, () => { if (!saved && [a, b].some(e => physics.traffic.getState(e)?.backing)) saved = physics._exportState?.() ?? null; });
    assert.ok(saved, 'one was backing off'); assert.ok(saved.traffic.drivers.some(([, d]) => d.backing), 'and its state is in the save');
    assert.doesNotThrow(() => JSON.stringify(saved.traffic));
});
