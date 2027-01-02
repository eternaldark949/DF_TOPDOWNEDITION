// ===== LV0 BASEMENT =====
// Cars leaving a light side by side: one changing lanes over the junction falls in beside the one that keeps its own, waits
// only a moment, and those waiting on a turn that crosses others' get their go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../physics/index.mjs';
import { streetNetwork } from '../../maps/index.mjs';
import { agentSystem } from '../index.mjs';

const lane = 150, half = 450, walk = 187;
const net = streetNetwork({ streets: { roads: [{ id: 'EW', lanes: 3, lane_width: lane, thickness: 900, stops: [[-4000, 0], [4000, 0]] }, { id: 'NS', lanes: 3, lane_width: lane, thickness: 900, stops: [[0, -4000], [0, 4000]] }], intersections: [{ id: 'X', x: -half, y: -half, w: 900, h: 900 }] },
    crosswalks: [{ x: -half, y: -half - walk, w: 900, h: walk, orientation: 'V' }, { x: -half, y: half, w: 900, h: walk, orientation: 'V' }, { x: -half - walk, y: -half, w: walk, h: 900, orientation: 'H' }, { x: half, y: -half, w: walk, h: 900, orientation: 'H' }] });
const by = new Map(net.lanes.map(l => [l.lane_id, l])), node = new Map(net.nodes.map(n => [n.node_id, n.position]));
const long = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
const changing = net.lanes.find(l => l.merges?.some(m => m.first === 1)), keeping = by.get(changing.merges.find(m => m.first === 1 && by.get(m.lane_id).to === changing.to).lane_id);

/** Cars standing in line on each of `ways` ({turn, count}), the light green from the start. */
function atTheLight(ways, seconds) {
    const physics = new physicsSystem(), cars = []; let bumps = 0; physics.on('contactBegin', () => bumps++);
    for (const { turn, count = 1 } of ways) {
        const a = net.lanes.find(l => l.kind === 'road' && l.to === turn.from), b = net.lanes.find(l => l.kind === 'road' && l.from === turn.to);
        const way = [a, turn, b], points = way.flatMap(l => [node.get(l.from), ...l.points, node.get(l.to)]).filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1e-3);
        const lengths = way.map(l => long([node.get(l.from), ...l.points, node.get(l.to)])), h = Math.atan2(points[1][1] - points[0][1], points[1][0] - points[0][0]);
        for (let k = 0; k < count; k++) {
            const id = `${turn.lane_id}:${k}`, back = 165 + 285 * k, at = [node.get(a.to)[0] - Math.cos(h) * back, node.get(a.to)[1] - Math.sin(h) * back];
            const car = physics.elements.createEntity({ kind: 'vehicle', position: at, rotation: h, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [240, 91] }, vehicle_template: { max_speed: 700, acceleration: 200, braking: 400, wheel_base: 144 } });
            physics.traffic.registerRoute(id, { points, speed_limit: 600, lanes: way.map((l, i) => ({ lane_id: l.lane_id, from: 0, to: lengths[i], ...(l.merges ? { merges: l.merges } : {}) })),
                stops: [{ distance: lengths[0], signal_id: 'light', conflict_id: id, clearance_distance: lengths[1], takes: turn.lane_id, ...(turn.box ? { box: turn.box } : {}) }] });
            physics.traffic.addVehicle(car, { route_id: id, following_distance: 40 }); cars.push({ id, car, line: lengths[0], done: lengths[0] + lengths[1], over: null, out: null });
        }
    }
    physics.traffic.setSignal('light', 'go');
    for (let t = 0; t < seconds; t += 1 / 60) { physics.updateState(1 / 60); for (const c of cars) { const p = physics.traffic.getState(c.car)?.progress ?? 0; if (c.over === null && p > c.line) c.over = t; if (c.out === null && p >= c.done - 1) c.out = t; } }
    return { bumps, cars };
}

test('the network says which ways over a junction merge: from beside, the one that keeps its lane first', () => {
    assert.equal(changing.turn, 'straight'); assert.equal(keeping.merges.find(m => m.lane_id === changing.lane_id).first, -1);
    assert.ok(!(changing.box ?? []).includes(keeping.lane_id), 'a merge is no reason to hold a whole lane at its line');
});

test('side by side on a green, the one changing lanes falls in behind the one that keeps its own, touching nothing', () => {
    const { bumps, cars: [keeps, changes] } = atTheLight([{ turn: keeping }, { turn: changing }], 14);
    assert.equal(bumps, 0); assert.ok(keeps.out !== null && changes.out > keeps.out, `${keeps.out} then ${changes.out}`);
    assert.ok(changes.out - keeps.out < 4, 'it waits only a moment');
});

test('beside a whole queue going straight on, it is let in after a moment', () => {
    const { bumps, cars } = atTheLight([{ turn: keeping, count: 6 }, { turn: changing }], 24), queue = cars.slice(0, 6), changes = cars[6];
    assert.equal(bumps, 0); assert.ok(changes.over !== null && changes.over < queue[4].over, `over its line at ${changes.over}, the queue at ${queue.map(c => c.over?.toFixed(1))}`);
});

test('two cars on ways that cross never both set off at once, and neither queue keeps the other waiting for good', () => {
    // (two single roads coming out into one lane on one green, as at a skewed junction)
    const physics = new physicsSystem(), cars = []; let bumps = 0; physics.on('contactBegin', () => bumps++);
    const ways = { a: [[-3000, 0], [0, 0], [600, 0], [3000, 0]], b: [[-3000, 1600], [0, 300], [600, 0], [3000, 0]] };
    for (const [name, count] of [['a', 7], ['b', 1]]) for (let k = 0; k < count; k++) {
        const p = ways[name], id = name + k, l = [0, 1, 2].map(i => long(p.slice(i, i + 2))), h = Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]), back = 165 + 285 * k;
        const car = physics.elements.createEntity({ kind: 'vehicle', position: [p[1][0] - Math.cos(h) * back, p[1][1] - Math.sin(h) * back], rotation: h, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [240, 91] }, vehicle_template: { max_speed: 700, acceleration: 200, braking: 400, wheel_base: 144 } });
        physics.traffic.registerRoute(id, { points: p, speed_limit: 400, lanes: [{ lane_id: name, from: 0, to: l[0] }, { lane_id: `${name}>c`, from: 0, to: l[1] }, { lane_id: 'c', from: 0, to: l[2] }], stops: [{ distance: l[0], signal_id: 'light', conflict_id: id, clearance_distance: l[1], takes: `${name}>c`, box: [name === 'a' ? 'b>c' : 'a>c'] }] });
        physics.traffic.addVehicle(car, { route_id: id, following_distance: 40 }); cars.push({ name, car, line: l[0], over: null });
    }
    physics.traffic.setSignal('light', 'go');
    for (let t = 0; t < 40; t += 1 / 60) { physics.updateState(1 / 60); for (const c of cars) if (c.over === null && (physics.traffic.getState(c.car)?.progress ?? 0) > c.line) c.over = t; }
    const b = cars.find(c => c.name === 'b'), a = cars.filter(c => c.name === 'a');
    assert.equal(bumps, 0); assert.ok(cars.every(c => c.over !== null), 'all went'); assert.ok(b.over < a.at(-1).over, `b at ${b.over}, a at ${a.map(c => c.over?.toFixed(1))}`);
});

test('no car is made standing where one coming could not stop for it, and spares off the map never touch', () => {
    const physics = new physicsSystem(); let bumps = 0; physics.on('contactBegin', () => bumps++);
    const template = { max_speed: 700, acceleration: 200, braking: 400, wheel_base: 144 };
    const agents = new agentSystem(physics, { network: net, seed: 5, near: 500, far: 3500, gone: 3600, trip: [700, 7000], profiles: { cars: { network: 'car', count: 14, speed: 600, gap: 40, spacing: 252 } },
        spawn: (name, profile, { position, rotation }) => physics.elements.createEntity({ kind: 'vehicle', position, rotation, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [240, 91] }, vehicle_template: template }) });
    for (let k = 0; k < 60 * 60; k++) { const focus = [Math.sin(k / 600) * 2500, 0]; agents.updateState(1 / 60, { focus }); physics.updateState(1 / 60); }
    assert.ok(agents.getStatistics().reused > 0, 'cars were kept and used again'); assert.ok(bumps <= 1, `${bumps} bumps in a minute`);
});
