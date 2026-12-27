// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../physics/index.mjs';
import { streetNetwork, readDriveway } from '../../maps/index.mjs';
import { agentSystem } from '../index.mjs';

// One long road along x, its north lane running west past a lot: in by the driveway at 2600, out by the one at 1400.
const LOT = { to: 1400, by: [[2600, 560], [1400, 560]], stop: [2000, 560], stay: [3, 3], most: 1, chance: 1, turn: 120, speed: 110 };
const street = (through = LOT) => ({
    streets: { roads: [{ id: 'A', lanes: 1, lane_width: 100, thickness: 200, stops: [[0, 1000], [6000, 1000]] }], intersections: [] },
    pavements: [{ x: 0, y: 800, w: 6000, h: 100 }], driveways: [{ road: 'A', side: 'north', at: 2600, width: 150, through }, { road: 'A', side: 'north', at: 1400, width: 150 }]
});
// Its one car is made on the north lane within `far` of `x` (0: only one sent for is made), bound west past the lot.
function visitor(through, x = 4200, far = 200) {
    const physics = new physicsSystem(), network = streetNetwork(street(through)), cars = [], north = l => l.lane_id.endsWith('b0');
    const own = new agentSystem(physics, {
        network: { ...network, lanes: network.lanes.filter(l => north(l) || l.profiles.includes('foot')) }, profiles: { cars: { network: 'car', count: 1, speed: 200, spacing: 0 } }, near: 0, far, gone: 9000, trip: [100, 6000],
        spawn: (name, profile, { position, rotation }) => { if (cars.length) return null; const e = physics.elements.createEntity({ kind: 'vehicle', position, rotation, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [110, 48] }, vehicle_template: { max_speed: 260, wheel_base: 66 } }); cars.push(e); return e; }
    });
    return { physics, own, cars, network, run(seconds, each) { for (let t = 0; t < seconds; t += 1 / 30) { own.updateState(1 / 30, { focus: [x, 950] }); physics.updateState(1 / 30); if (each?.(t) === false) return t; } return seconds; } };
}

test('a driveway\'s through is checked, and is a lane off the road beside it and back onto it', () => {
    const { visits, lanes } = streetNetwork(street());
    assert.equal(visits.length, 1); const [v] = visits, on = lanes.find(l => l.lane_id === v.on);
    assert.ok(on.kind === 'road' && v.to > v.from, 'it leaves the lane and joins it again further on');
    assert.ok(!lanes.some(l => l.lane_id === v.lane.lane_id), 'no trip is found over it');
    const at = v.lane.points; assert.deepEqual([at[0], at.at(-1)], [[2720, 950], [1280, 950]]);
    assert.deepEqual(v.lane.stops.map(s => s.clear.area), [[2540, 800, 2660, 900], [1340, 800, 1460, 900]]);
    assert.deepEqual(streetNetwork({ ...street(), driveways: [] }).visits, []);
    for (const [bad, why] of [[{ ...LOT, to: 99 }, /no other driveway/], [{ ...LOT, stop: null }, /stop/], [{ ...LOT, chance: 2 }, /chance/], [{ ...LOT, stay: [4, 1] }, /stay/], [{ ...LOT, wait: 1 }, /Unknown/]]) assert.throws(() => streetNetwork(street(bad)), why);
    assert.throws(() => streetNetwork({ ...street(), driveways: [{ road: 'A', side: 'north', at: 2600 }, { road: 'A', side: 'north', at: 1400, through: { ...LOT, to: 2600 } }] }), /goes in there and out here/);
    assert.equal(readDriveway({ road: 'A', at: 1 }).through, null);
});

test('a car calls in at the lot, stands its while at the stop and drives on along the road', () => {
    const v = visitor(); let stood = 0, nearest = Infinity, back = false;
    v.run(70, () => {
        const c = v.cars[0]; if (!c || c.destroyed) return;
        if (v.own.agents[0]?.state === 'visiting') { stood += 1 / 30; nearest = Math.min(nearest, Math.hypot(c.position[0] - 2000, c.position[1] - 560)); }
        if (stood > 2 && c.position[0] < 1200 && Math.abs(c.position[1] - 950) < 12) { back = true; return false; }
    });
    assert.ok(stood > 2.8 && stood < 5, `stood ${stood.toFixed(1)} s`); assert.ok(nearest < 12, `at the stop (${nearest.toFixed(0)} off)`);
    assert.ok(back, `back on its lane (${v.cars[0].position.map(Math.round)}, ${v.own.agents[0]?.state})`); assert.equal(v.own.getStatistics().visits, 1);
    const none = visitor({ ...LOT, chance: 0 }); none.run(12, () => { assert.ok(!none.cars[0] || none.cars[0].destroyed || none.cars[0].position[1] > 900, 'none calls in with no chance of it'); });
    const sent = visitor({ ...LOT, chance: 0, every: 2 }, 4200, 0), at = sent.run(60, () => !sent.own.agents.some(a => a.state === 'visiting')); assert.ok(at < 60, 'but one is sent when nobody has called for a while');
});

test('it waits for someone on the pavement it crosses, in and out', () => {
    const v = visitor(), person = v.physics.elements.createEntity({ kind: 'character', position: [2600, 850], rotation: 0, collision_shape: { shape_type: 'circle', radius: 8 }, movement: { max_speed: 90 } });
    v.run(14); const c = v.cars[0];
    assert.ok(c.position[1] + Math.sin(c.rotation) * 55 > 900, `its nose off the pavement (${c.position.map(Math.round)})`); assert.ok(c.position[0] < 2760, 'and it has come up to it');
    v.physics.updateBody(person, { position: [1400, 850] });
    v.run(20); assert.ok(c.position[0] < 1500 && c.position[1] < 800, `in, and held at the way out (${c.position.map(Math.round)})`);
    v.physics.updateBody(person, { position: [1400, 300] });
    v.run(12); assert.ok(c.destroyed || c.position[0] < 1200, `and out (${c.position.map(Math.round)})`);
});

test('it comes out into a gap: a car coming along the lane goes by first', () => {
    const v = visitor(); let least = Infinity, other = null, route = 0; const c = () => v.cars[0], lane = v.network.lanes.find(l => l.lane_id.endsWith('b0'));
    const send = () => {   // (a steady car every so often on the same lane)
        if (other && !other.destroyed) { v.physics.traffic.removeVehicle(other); other.destroy(); }
        other = v.physics.elements.createEntity({ kind: 'vehicle', position: [2150, 950], rotation: Math.PI, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [110, 48] }, vehicle_template: { max_speed: 260, wheel_base: 66 } });
        const from = 6000 - 2150; v.physics.updateBody(other, { linear_velocity: [-180, 0] });
        v.physics.traffic.registerRoute(`by${route}`, { points: [[2150, 950], [300, 950]], stops: [], speed_limit: 180, lanes: [{ lane_id: lane.lane_id, from, to: from + 1850 }] });
        v.physics.traffic.addVehicle(other, { route_id: `by${route++}` });
    };
    v.run(80, () => {
        const p = c().position, out = v.own.agents[0]?.state === 'driving' && p[1] < 800 && p[0] < 1560;
        if (out && !other) send();
        if (other && !other.destroyed) { least = Math.min(least, Math.hypot(p[0] - other.position[0], p[1] - other.position[1])); if (p[1] > 930 && p[0] < 1300) return false; }
    });
    assert.ok(other, 'one came by'); assert.ok(other.position[0] < c().position[0], 'the one on the lane is ahead'); assert.ok(least > 100, `never near it (${least.toFixed(0)})`);
});

test('kept waiting by a lane of cars nose to tail, it is let in by one of them', () => {
    const v = visitor(), lane = v.network.lanes.find(l => l.lane_id.endsWith('b0')), queue = []; let asked = null, out = null, least = Infinity;
    const join = () => {   // (the next in line, close behind the last, so there is never a gap to take)
        const e = v.physics.elements.createEntity({ kind: 'vehicle', position: [2900, 950], rotation: Math.PI, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [110, 48] }, vehicle_template: { max_speed: 260, wheel_base: 66 } });
        v.physics.updateBody(e, { linear_velocity: [-120, 0] }); const route_id = `line${queue.length}`;
        v.physics.traffic.registerRoute(route_id, { points: [[2900, 950], [100, 950]], stops: [], speed_limit: 120, lanes: [{ lane_id: lane.lane_id, from: 3100, to: 5900 }] });
        v.physics.traffic.addVehicle(e, { route_id }); queue.push(e);
    };
    v.run(120, t => {
        const c = v.cars[0], p = c?.position; if (!c || c.destroyed || p[0] > 2400 && !queue.length) return;
        if (p[1] < 800 && (!queue.length || queue.at(-1).position[0] < 2690)) join();
        if (asked === null && p[0] < 1560 && v.own.agents[0]?.state === 'driving') asked = t;
        for (const o of queue) if (o.position[0] > 200) least = Math.min(least, Math.hypot(p[0] - o.position[0], p[1] - o.position[1]));
        if (p[1] > 930 && p[0] < 1300) { out = t; return false; }
    });
    assert.ok(asked !== null, 'it came to the way out'); assert.ok(out !== null && out - asked < 30, `let in after ${out === null ? 'never' : (out - asked).toFixed(0) + ' s'}`); assert.ok(least > 80, `never touched (${least.toFixed(0)})`);
});
