// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMapPackets, drivewayGround, drivewayPlan, readDriveway, rowPlacements } from '../index.mjs';

// A road along x, 100 wide, a pavement 40 deep and a kerb step on each side; and one along y.
const kerb = y => ({ shape: 'polygon', points: [[0, y], [1000, y], [1000, y + 5], [0, y + 5]], fill: '#abc', thickness: 5 });
const town = (driveways, more = {}) => ({
    size: [1000, 1000],
    streets: { roads: [{ id: 'A', thickness: 100, stops: [[0, 500], [1000, 500]] }, { id: 'B', thickness: 60, stops: [[800, 0], [800, 440]] }, { id: 'bent', thickness: 60, stops: [[0, 0], [100, 50]] }] },
    pavements: [{ x: 0, y: 410, w: 1000, h: 40 }, { x: 0, y: 550, w: 1000, h: 40 }],
    floors: [{ shape: 'rectangle', x: 0, y: 0, width: 1000, height: 1000, fill: '#000' }, kerb(445), kerb(550)], driveways, ...more
});
const spans = steps => steps.map(s => { const x = s.points.map(p => p[0]); return [Math.min(...x), Math.max(...x)]; });

test('a driveway opens only the kerb on its side, between its corners', () => {
    const plan = drivewayPlan(town([{ road: 'A', side: 'north', at: 300, width: 100, flare: 20 }]));
    assert.deepEqual([...plan.cut.keys()], [1], 'the far kerb and the ground are whole');
    assert.deepEqual(spans(plan.cut.get(1)), [[0, 230], [370, 1000]]);
    assert.ok(plan.cut.get(1).every(p => p.fill === '#abc' && p.thickness === 5), 'in the kerb\'s own paint');
    assert.equal(plan.floors.length, 3, 'its ground and a kerb along each side');
    assert.equal(plan.floors[1].fill, '#abc', 'which match the one opened');
    assert.equal(drivewayPlan(town([])), null); assert.equal(drivewayPlan({}), null);
});
test('two driveways open one kerb twice', () => {
    const plan = drivewayPlan(town([{ road: 'A', at: 200, width: 100, flare: 0 }, { road: 'A', at: 600, width: 100, flare: 0 }]));
    assert.deepEqual(spans(plan.cut.get(1)), [[0, 150], [250, 550], [650, 1000]]);
});
test('its ground runs from the road over the pavement and into the lot, on any side', () => {
    assert.deepEqual(drivewayGround(town([{ road: 'A', side: 'north', at: 300, width: 100, depth: 60 }])), [{ x: 250, y: 350, w: 100, h: 100 }]);
    assert.deepEqual(drivewayGround(town([{ road: 'A', side: 'south', at: 300, width: 100, depth: 60 }])), [{ x: 250, y: 550, w: 100, h: 100 }]);
    assert.deepEqual(drivewayGround(town([{ road: 'B', side: 'east', at: 200, width: 80, depth: 50 }])), [{ x: 830, y: 160, w: 50, h: 80 }]);
    assert.deepEqual(drivewayGround(town([{ road: 'B', side: 'west', at: 200, width: 80, depth: 50 }])), [{ x: 720, y: 160, w: 50, h: 80 }]);
});
test('what stands in its way is left out of the map, and the rest keep their ids', () => {
    const at = [[300, 430], [300, 460], [100, 430], [300, 540], [900, 430]], drive = [{ road: 'A', at: 300, width: 100, margin: 10, mouth: 30, turn: 20 }];
    const build = driveways => buildMapPackets(town(driveways, { placements: at.map(p => ({ object: 'tree', at: p })) }), { make_object: (record, position, o) => ({ kind: 'static', position, ...o }) }).entries;
    const ids = driveways => build(driveways).filter(e => e.section === 'placements').map(e => e.packet.data.authored_id);
    assert.equal(ids(undefined).length, 5); assert.deepEqual(ids(drive), ['prop_2', 'prop_3', 'prop_4'], 'the tree on the pavement and the car in the mouth go');
    const floors = driveways => build(driveways).filter(e => e.section === 'floors').map(e => e.packet.data.authored_id);
    assert.deepEqual(floors(undefined), ['floor_0', 'floor_1', 'floor_2']); assert.equal(new Set(floors(drive)).size, 7);
});
test('no row lays a building on one', () => {
    const rows = [{ margin: 0, rect: { x: 200, y: 200, w: 200, h: 200 }, objects: [{ object: 'shop', width: 150, depth: 100 }] }];
    assert.equal(rowPlacements(town([], { rows })).length, 1); assert.equal(rowPlacements(town([{ road: 'A', at: 300, width: 60, depth: 80 }], { rows })).length, 0);
});
test('a driveway that cannot be laid is refused, saying why', () => {
    assert.throws(() => readDriveway({ road: 'A', at: 1, wide: 3 }), /Unknown driveway field: wide/); assert.throws(() => readDriveway({ road: 'A' }), /at is its middle/);
    assert.throws(() => readDriveway({ road: 'A', at: 1, side: 'up' }), /side is one of/); assert.throws(() => readDriveway({ road: 'A', at: 1, width: 0 }), /width/);
    assert.throws(() => drivewayPlan(town([{ road: 'Z', at: 1 }])), /road Z/); assert.throws(() => drivewayPlan(town([{ road: 'bent', at: 1 }])), /straight along x/);
    assert.throws(() => drivewayPlan(town([{ road: 'A', side: 'east', at: 1 }])), /straight along y/);
});
