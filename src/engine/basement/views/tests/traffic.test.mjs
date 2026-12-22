// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { VIEW_TRAFFIC, viewLanes, carKinds, viewTraffic } from '../index.mjs';

// A crossroads: a road along x with one lane each way, a road along y, and their junction.
const streets = {
    roads: [{ id: 'A', lanes: 1, lane_width: 100, stops: [[0, 500], [4000, 500]] }, { id: 'B', lanes: 1, lane_width: 100, stops: [[2000, 0], [2000, 2000]] }],
    intersections: [{ id: 'X', x: 1850, y: 350, w: 300, h: 300 }]
};

test('a view\'s lanes: each way on the right hand of its heading, cut to the box, with where it stops for its junction', () => {
    const lanes = viewLanes(streets, [1000, 0, 3000, 1000]);
    assert.deepEqual(lanes.map(l => [l.a, l.b, l.axis]), [
        [[1000, 550], [3000, 550], 0], [[3000, 450], [1000, 450], 0],
        [[1950, 0], [1950, 1000], 1], [[2050, 1000], [2050, 0], 1]
    ]);
    assert.deepEqual(lanes.map(l => l.stop), [1850 - 1000 - VIEW_TRAFFIC.setback, 3000 - 2150 - VIEW_TRAFFIC.setback, 350 - VIEW_TRAFFIC.setback, 1000 - 650 - VIEW_TRAFFIC.setback]);
    assert.deepEqual(viewLanes(streets, [3000, 1500, 3500, 1800]), [], 'none where no road runs');
});

test('the kinds of car are the car profiles\' looks, the busiest profile first', () => {
    const agents = { profiles: { few: { count: 1, template: 't:sport', speed: 700, looks: [{ paint: 'red' }] }, many: { count: 9, template: 't:sedan', speed: 500, spacing: 260, looks: [{ paint: 'white' }, { paint: 'grey' }] }, walkers: { network: 'foot', template: 't:person' } } };
    assert.deepEqual(carKinds(agents).map(k => [k.template, k.values.paint, k.speed]), [['t:sedan', 'white', 500], ['t:sport', 'red', 700], ['t:sedan', 'grey', 500]]);
    assert.equal(carKinds(agents, { kinds: 1 }).length, 1); assert.deepEqual(carKinds(null), []);
});

test('cars keep apart, stop at the junction while the other way has the green, and come round again', () => {
    const lanes = viewLanes(streets, [1000, 0, 3000, 1000]), kinds = [{ template: 't', values: {}, speed: 500, spacing: 250 }];
    const traffic = new viewTraffic({ lanes, kinds, settings: { every: 400, green: 4, clear: 1 } });
    assert.ok(traffic.green(0) && !traffic.green(1), 'the road along x has the first green');
    const along = lanes[2];   // (along y: red first)
    for (let i = 0; i < 3 * 60; i++) traffic.step(1 / 60);
    assert.ok(along.cars.every(c => c.s <= along.stop + 1e-6 || c.s > along.stop + 300), 'held at the stop line, or already past it');
    for (const lane of lanes) for (let i = 1; i < lane.cars.length; i++) if (lane.cars[i].s > 0) assert.ok(lane.cars[i - 1].s - lane.cars[i].s >= 250 + VIEW_TRAFFIC.gap - 1e-6, 'kept apart');
    const first = lanes[0].cars.length;
    for (let i = 0; i < 20 * 60; i++) traffic.step(1 / 60);
    assert.equal(lanes[0].cars.length, first, 'a car past the far end comes round again');
    const seen = traffic.where(.5);
    assert.ok(seen.length > 0 && seen.every(c => c.position[0] >= 1000 && c.position[0] <= 3000), 'only the cars on the lanes in the box');
    assert.ok(seen.some(c => c.heading === 0) && seen.some(c => Math.abs(c.heading - Math.PI / 2) < 1e-9));
});
