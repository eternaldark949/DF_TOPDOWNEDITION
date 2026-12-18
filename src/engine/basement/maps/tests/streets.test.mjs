// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../physics/index.mjs';
import { streetNetwork } from '../streets.mjs';

// A crossroads: two roads, one lane each way, a junction where they cross, a crosswalk across each of its four
// arms and pavements running along the roads' sides.
const crossroads = {
    streets: {
        roads: [{ id: 'EW', lanes: 1, lane_width: 40, stops: [[0, 500], [1000, 500]] }, { id: 'NS', lanes: 1, lane_width: 40, stops: [[500, 0], [500, 1000]] }],
        intersections: [{ id: 'X', x: 450, y: 450, w: 100, h: 100 }]
    },
    crosswalks: [
        { x: 410, y: 450, w: 40, h: 100, orientation: 'V' }, { x: 550, y: 450, w: 40, h: 100, orientation: 'V' },
        { x: 450, y: 410, w: 100, h: 40, orientation: 'H' }, { x: 450, y: 550, w: 100, h: 40, orientation: 'H' }
    ],
    pavements: [{ x: 0, y: 410, w: 410, h: 40 }, { x: 590, y: 410, w: 410, h: 40 }, { x: 0, y: 550, w: 410, h: 40 }, { x: 590, y: 550, w: 410, h: 40 }]
};

test('roads become lanes each way on the right, joined through the junction by turns under its signals', () => {
    const net = streetNetwork(crossroads), kinds = {};
    for (const l of net.lanes) kinds[l.kind + (l.turn ? ':' + l.turn : '')] = (kinds[l.kind + (l.turn ? ':' + l.turn : '')] ?? 0) + 1;
    assert.equal(kinds.road, 8, 'four arms, a lane each way');
    assert.deepEqual([kinds['turn:straight'], kinds['turn:right'], kinds['turn:left']], [4, 4, 4], 'every arm goes on, right and left, and never back');
    const pos = new Map(net.nodes.map(n => [n.node_id, n.position]));
    const east = net.lanes.find(l => l.kind === 'road' && l.road === 'EW' && l.to_junction === 'X' && pos.get(l.to)[0] > pos.get(l.from)[0]);
    assert.equal(pos.get(east.from)[1], 520, 'eastbound keeps to the right of the centreline (y down)');
    assert.deepEqual(net.junctions[0].phases, [['X/0L', 'X/2L'], ['X/0', 'X/2'], ['X/1L', 'X/3L'], ['X/1', 'X/3']], 'the ways in facing each other together: their left turns, then straight on and right');
    assert.ok(east.stops.some(s => s.signal_id) && east.stops.some(s => s.walkway_id), 'a car stops for its light and for the crosswalk');
    const light = east.stops.find(s => s.signal_id), walk = east.stops.find(s => s.walkway_id);
    assert.ok(light.distance <= walk.distance + 1e-9, 'the stop line is before the crosswalk');
});

test('on a road of two lanes each way the inside lane only turns left; a one-lane way in turns left in a gap on its straight-on green', () => {
    // (EW has two lanes each way, NS one)
    const wide = { streets: { roads: [{ id: 'EW', lanes: 2, lane_width: 40, stops: [[0, 500], [1200, 500]] }, { id: 'NS', lanes: 1, lane_width: 40, stops: [[600, 0], [600, 1000]] }],
        intersections: [{ id: 'X', x: 550, y: 420, w: 100, h: 160 }] } };
    const net = streetNetwork(wide), lane = id => net.lanes.find(l => l.lane_id === id), turns = id => lane(id).stops.filter(s => s.turn).map(s => lane(s.turn));
    assert.deepEqual(turns('EW.0f0').map(t => t.turn), ['left'], 'the inside lane in turns left and only left');
    assert.deepEqual(turns('EW.0f1').filter(t => t.turn === 'straight').map(t => t.lane_id).sort(), ['EW.0f1>EW.1f0', 'EW.0f1>EW.1f1'], 'the lane beside it goes straight on into either lane past');
    assert.equal(lane('EW.0f0').stops.find(s => s.turn).signal_id, 'X/0L', 'under its own left light');
    assert.equal(net.signals.find(s => s.signal_id === 'X/0L').turn, 'left');
    const left = lane('NS.0f0').stops.find(s => s.turn === 'NS.0f0>EW.1f0');
    assert.equal(left.signal_id, 'X/1L');
    assert.equal(left.gap.signal_id, 'X/1', 'a one-lane way in turns left on its straight-on green too');
    assert.deepEqual(left.gap.oncoming.map(o => o.lane_id), ['NS.1b0'], 'giving way to the lane coming the other way');
    assert.ok(left.gap.oncoming[0].length > 0);
    assert.ok(left.gap.box.includes('NS.1b0>NS.0b0'), 'and to a car already on the straight on it crosses');
    const ahead = lane('NS.1b0').stops.find(s => s.turn === 'NS.1b0>NS.0b0');
    assert.ok(ahead.box.includes('NS.0f0>EW.1f0'), 'which in turn gives way to a car already turning left in front of it');
    assert.equal(lane('EW.0f0').stops.find(s => s.turn).gap, undefined, 'a way in with a left lane waits for its own light');
});

test('the network drives and walks: a car turns through the junction, someone on foot crosses the road', () => {
    const net = streetNetwork(crossroads), roads = new physicsSystem().navigation.roads;
    for (const n of net.nodes) roads.addNode(n.node_id, n);
    for (const l of net.lanes) roads.addLane(l.lane_id, l);
    const drive = roads.findRoute({ from: [100, 520], to: [520, 900], profile: 'car' });
    assert.ok(drive && drive.lanes.some(id => id.includes('>')), 'west arm to south arm by a turn');
    assert.ok(drive.points.every(p => p[0] <= 541 && p[1] >= 499), 'a right turn, kept to its side');
    const walk = roads.findRoute({ from: [100, 430], to: [100, 570], profile: 'foot', near_range: 30 });
    assert.ok(walk && walk.lanes.some(id => id.startsWith('cross')), 'across by a crosswalk');
    const crossing = net.crossings.find(c => walk.lanes.includes(c.lane_id));
    assert.ok(crossing.waits_for.length > 0, 'and it waits for the lights of the road it crosses');
});

test('a crossing walks with the greens that send no car straight over it: across an arm, the other road\'s greens', () => {
    const net = streetNetwork(crossroads);
    const across = (left, top) => net.crossings.find(c => c.area.left === left && c.area.top === top);
    // The west arm's crossing: cars in from the west and straight on from the east go over it; those from the north
    // and south go straight past it, and any of theirs turning into the west arm gives way to those walking.
    // (a left turn from the east goes south, nowhere near it, so it walks with that one too)
    assert.deepEqual(across(410, 450).walks_with.sort(), ['X/1', 'X/1L', 'X/2L', 'X/3', 'X/3L']);
    assert.deepEqual(across(450, 410).walks_with.sort(), ['X/0', 'X/0L', 'X/2', 'X/2L', 'X/3L'], 'and the north arm\'s, with the east and west greens');
    for (const c of net.crossings) assert.ok(c.walks_with.every(id => c.waits_for.includes(id)), 'only lights it waits for');
});

test('a light\'s stop bar stands before the crosswalk across its way in, however wide the crosswalk', () => {
    // a big junction with crosswalks 190 wide (as on the city's boulevards): the crossing starts well back from the junction
    const h = 150, w = 190, c = 1200;
    const roads = [{ id: 'H', lanes: 1, lane_width: 40, stops: [[0, c], [2 * c, c]] }, { id: 'V', lanes: 1, lane_width: 40, stops: [[c, 0], [c, 2 * c]] }];
    const crosswalks = [{ x: c - h - w, y: c - h, w, h: 2 * h, orientation: 'V' }, { x: c + h, y: c - h, w, h: 2 * h, orientation: 'V' }, { x: c - h, y: c - h - w, w: 2 * h, h: w, orientation: 'H' }, { x: c - h, y: c + h, w: 2 * h, h: w, orientation: 'H' }];
    const net = streetNetwork({ streets: { roads, intersections: [{ id: 'X', x: c - h, y: c - h, w: 2 * h, h: 2 * h }] }, crosswalks, pavements: [] });
    assert.equal(net.signals.length, 8, 'a light for each way in, and one for its left turns');
    for (const s of net.signals) {
        const u = [Math.cos(s.rotation), Math.sin(s.rotation)], mid = [(s.bar[0][0] + s.bar[1][0]) / 2, (s.bar[0][1] + s.bar[1][1]) / 2];
        // how far before the junction's middle the bar stands, along its way in: beyond the crosswalk's far edge from it
        const back = (c - mid[0]) * u[0] + (c - mid[1]) * u[1];
        assert.ok(back > h + w, `${s.signal_id}'s bar is ${back} before the middle, the crosswalk starts ${h + w} before it`);
    }
});

test('a turn is a wide arc a car can follow: it starts at the stop line on its lane\'s heading and takes in the crosswalks', () => {
    const net = streetNetwork(crossroads), pos = new Map(net.nodes.map(n => [n.node_id, n.position]));
    const radius = (a, b, c) => { const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1]), cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])); return cross < 1e-9 ? Infinity : ab * bc * ca / (2 * cross); };
    const tightest = { right: Infinity, left: Infinity };
    for (const t of net.lanes.filter(l => l.kind === 'turn' && l.turn !== 'straight')) {
        const way = [pos.get(t.from), ...t.points, pos.get(t.to)];
        for (let i = 2; i < way.length; i++) tightest[t.turn] = Math.min(tightest[t.turn], radius(way[i - 2], way[i - 1], way[i]));
        const into = net.lanes.find(l => l.kind === 'road' && l.to === t.from), come = [pos.get(into.from), pos.get(into.to)];
        const h = p => Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]), off = Math.abs(Math.atan2(Math.sin(h(come) - h(way)), Math.cos(h(come) - h(way))));
        assert.ok(off < .2, `${t.lane_id} sets off the way its lane comes in (${off.toFixed(2)} rad off)`);
    }
    // the arm ends at its crosswalk (x 410 on the west arm), so a right turn sweeps 70 units round, a left 110 (rounded to whole units)
    assert.ok(tightest.right > 60, `a right turn is no tighter than its corner allows (${tightest.right.toFixed(0)})`);
    assert.ok(tightest.left > 95, `nor a left (${tightest.left.toFixed(0)})`);
    const east = net.lanes.find(l => l.kind === 'road' && l.road === 'EW' && l.to_junction === 'X' && pos.get(l.to)[0] > pos.get(l.from)[0]);
    assert.equal(pos.get(east.to)[0], 410, 'the west arm ends where its crosswalk begins');
});
