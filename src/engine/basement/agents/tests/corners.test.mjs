// ===== LV0 BASEMENT =====
// A right turn round a kerb, driven: no car's body goes over the corner, whatever its length, and it keeps out of oncoming traffic.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../physics/index.mjs';
import { streetNetwork } from '../../maps/index.mjs';
import { cornerArc, fitCorners } from '../index.mjs';

// Two boulevards of `lanes` each way, 150 wide, crossing at 0, 0, with crosswalks: their kerbs meet in a square corner.
function crossing(lanes) {
    const h = lanes * 150, w = 187;
    return streetNetwork({ streets: { roads: [{ id: 'EW', lanes, lane_width: 150, thickness: 2 * h, stops: [[-3000, 0], [3000, 0]] }, { id: 'NS', lanes, lane_width: 150, thickness: 2 * h, stops: [[0, -3000], [0, 3000]] }], intersections: [{ id: 'X', x: -h, y: -h, w: 2 * h, h: 2 * h }], turn_speed: 200 },
        crosswalks: [{ x: -h, y: -h - w, w: 2 * h, h: w, orientation: 'V' }, { x: -h, y: h, w: 2 * h, h: w, orientation: 'V' }, { x: -h - w, y: -h, w, h: 2 * h, orientation: 'H' }, { x: h, y: -h, w, h: 2 * h, orientation: 'H' }] });
}
function turnRight(lanes, [long, wide], wheel_base, fit = true) {
    const net = crossing(lanes), by = new Map(net.lanes.map(l => [l.lane_id, l])), node = new Map(net.nodes.map(n => [n.node_id, n.position])), h = lanes * 150;
    const turn = net.lanes.find(l => l.turn === 'right'), way = [net.lanes.find(l => l.to === turn.from), turn, net.lanes.find(l => l.from === turn.to)];
    const plain = [], spans = way.map(l => { const p = [node.get(l.from), ...l.points, node.get(l.to)]; for (const q of p) if (!plain.length || Math.hypot(q[0] - plain.at(-1)[0], q[1] - plain.at(-1)[1]) > 1e-3) plain.push(q); return { lane_id: l.lane_id, from: 0, to: p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0) }; });
    const { points, lengths } = fit ? fitCorners(plain, spans, id => by.get(id), { half: wide / 2, radius: wheel_base / Math.tan(.6) }) : { points: plain, lengths: spans.map(s => s.to) };
    const physics = new physicsSystem(), car = physics.elements.createEntity({ kind: 'vehicle', position: points[0], rotation: Math.atan2(points[1][1] - points[0][1], points[1][0] - points[0][0]), mass: 1000, collision_shape: { shape_type: 'box', dimensions: [long, wide] }, vehicle_template: { max_speed: 700, acceleration: 200, wheel_base } });
    physics.traffic.registerRoute('r', { points, speed_limit: 600, lanes: spans.map((s, i) => ({ ...s, length: lengths[i], speed_limit: by.get(s.lane_id).speed_limit })) }); physics.traffic.addVehicle(car, { route_id: 'r' });
    let over = 0, oncoming = 0;   // (how far a corner of it gets into the pavement, or across the middle of the road it is on)
    for (let t = 0; t < 30 && !physics.traffic.getState(car)?.finished; t += 1 / 60) {
        physics.updateState(1 / 60); const c = Math.cos(car.rotation), s = Math.sin(car.rotation);
        for (const [x, y] of [[long / 2, wide / 2], [long / 2, -wide / 2], [-long / 2, wide / 2], [-long / 2, -wide / 2]]) {
            const p = [car.position[0] + c * x - s * y, car.position[1] + s * x + c * y];
            over = Math.max(over, Math.min(Math.abs(p[0]), Math.abs(p[1])) - h);
            // before the junction and past it, on which side of the road's middle
            const [d0, d2] = turn.corner.headings, side = d => d[0] * p[1] - d[1] * p[0];
            for (const d of [d0, d2]) if (Math.abs(p[0] * d[0] + p[1] * d[1]) > h + 187) if (Math.abs(side(d)) < h + 50 && Math.abs(c * d[0] + s * d[1]) > .7) oncoming = Math.max(oncoming, -side(d));
        }
    }
    return { over, oncoming, end: car.position, points, lengths, length: points.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - points[i][0], q[1] - points[i][1]), 0) };
}

test('a car turning right keeps off the pavement: a long saloon, a longer limousine and a motorbike', () => {
    for (const [size, base] of [[[240, 91], 144], [[262, 100], 160], [[104, 36], 72]]) {
        const { over, end } = turnRight(3, size, base);
        assert.ok(over < 1, `${size}: ${over.toFixed(1)} over the kerb`); assert.ok(Math.max(Math.abs(end[0]), Math.abs(end[1])) > 2500, `${size} drove on (${end})`);
    }
    assert.ok(turnRight(3, [240, 91], 144, false).over > 5, 'on the network\'s own line it would mount it');
});

test('on a road of one lane each way it keeps off the pavement and out of the way of a car coming the other way', () => {
    const { over, oncoming } = turnRight(1, [240, 91], 144);
    assert.ok(over < 3, `${over.toFixed(1)} over the kerb`);
    assert.ok(oncoming < 20, `${oncoming.toFixed(1)} over the middle line, where a car the other way keeps 29 clear of it`);
});

test('its spans are as long as the way it drives over them, and a car that fits the network\'s arc keeps it', () => {
    const { lengths, length } = turnRight(3, [240, 91], 144);
    assert.ok(Math.abs(lengths.reduce((a, b) => a + b, 0) - length) < .01);
    const way = { p0: [0, 0], d0: [1, 0], p2: [300, 300], d2: [0, 1], wide: 300 };
    assert.equal(cornerArc({ ...way, kerb: [75, 225], half: 20, radius: 50 }), null, 'room to spare');
    const tight = cornerArc({ ...way, kerb: [225, 75], half: 45, radius: 100 });
    assert.ok(tight.radius < 300 && tight.out[0] === 0, 'a tighter arc before any swing');
    assert.ok(cornerArc({ ...way, kerb: [225, 75], half: 45, radius: 210, swing: [50, 50] }).out[0] > 10, 'and a swing where it cannot turn tight enough');
});
