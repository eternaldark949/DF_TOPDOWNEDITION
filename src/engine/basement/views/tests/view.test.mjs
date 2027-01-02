// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAP_VIEW, readMapView, mapView } from '../index.mjs';

// A street seen through a window: two floor strips (a road, a pavement), a lamp, and a night of its own.
const street = {
    map_id: 'street', kind: 'exterior', size: [2000, 1000],
    floors: [{ shape: 'rectangle', x: 0, y: 400, width: 2000, height: 200, fill: '#222' }, { shape: 'rectangle', x: 0, y: 600, width: 2000, height: 60, fill: '#666' }],
    lights: [{ position: [1000, 630], radius: 200, color: '#ffcc88' }, { position: [1900, 980], radius: 200 }],
    night: { tint: 'rgba(10,8,30,0.7)' }
};
const record = { map: 'street', from: [500, 300, 1000, 400], eye: [1000, 380], at: [400, 0], scale: .5, turn: 180, window: [100, -150, 600, 150], parallax: .4 };
const built = view => { let calls = 0; while (!view.updateState({ budget_ms: 1 })) if (++calls > 1000) throw new Error('never ready'); return calls + 1; };

test('a view record: where it looks, where it lands, how it turns and slides', () => {
    const v = readMapView(record);
    assert.deepEqual([v.layer, v.max_density, v.turn, v.parallax], [MAP_VIEW.layer, MAP_VIEW.max_density, 180, .4]);
    assert.deepEqual(readMapView({ ...record, eye: undefined }).eye, [1000, 500], 'the eye is the middle of the stretch unless it says');
    assert.throws(() => readMapView({ ...record, map: '' }), /map is/);
    assert.throws(() => readMapView({ ...record, from: [0, 0, 0, 10] }), /from is/);
    assert.throws(() => readMapView({ ...record, window: undefined }), /window is/);
    assert.throws(() => readMapView({ ...record, scale: 0 }), /scale is/);
    assert.throws(() => readMapView({ ...record, parallax: 2 }), /parallax is/);
});

test('a view draws the other map once, a share at a time, and keeps it as data', () => {
    const view = new mapView({ view: record, definition: street });
    assert.equal(view.ready, false); assert.equal(view.picture([400, 0]), null, 'nothing to show until it is drawn');
    view.prepare();
    const calls = built(view);
    assert.ok(calls > 1, 'its things are drawn over several calls');
    assert.equal(view.ready, true); assert.equal(view.progress, 1);
    assert.ok(view.day.length >= 2, 'the road and the pavement');
    assert.ok(view.day.every(p => p.type === 'shape'), 'packets, not pictures: it was drawn with no renderer');
    assert.deepEqual(view.day.map(p => p.material.fill), ['#222', '#666'], 'in the order a frame draws them');
    // the eye lands at `at`, turned half round and halved: what lay down the street lies up the window
    const m = view.matrix(), at = (p, q = m) => [q[0] * p[0] + q[2] * p[1] + q[4], q[1] * p[0] + q[3] * p[1] + q[5]].map(v => Math.round(v * 1e6) / 1e6);
    assert.deepEqual(at([1000, 380]), [400, 0]); assert.deepEqual(at([1000, 580]), [400, -100]); assert.deepEqual(at([1200, 380]), [300, 0]);
    // sliding with the camera, a share of its way, never past the stretch's edges
    assert.deepEqual(at([1000, 380], view.matrix([400, 20])), [400, 8], 'the camera below the eye: the stretch slides down by parallax of its way');
    assert.deepEqual(at([1000, 380], view.matrix([400, 100])), [400, 10], 'no further than its far edge still covers the window');
    assert.deepEqual(at([1000, 380], view.matrix([600, 0])), [450, 0], 'a stretch narrower than the window slides only while it stays inside it');
    const picture = view.picture([400, 50], { resolve: packets => packets.map(p => ({ ...p, resolved: true })) });
    assert.equal(picture.type, 'picture'); assert.equal(picture.layer, MAP_VIEW.layer);
    assert.deepEqual(picture.picture.bounds, record.from); assert.equal(picture.picture.eager, true); assert.equal(picture.picture.max_density, MAP_VIEW.max_density);
    assert.deepEqual(picture.clips[0], { geometry: { type: 'rect', size: [600, 150] }, transform: [1, 0, 0, 1, 400, -75] }, 'cut to the window');
    assert.ok(picture.picture.build().every(p => p.resolved), 'its paints resolved by whoever shows it');
    assert.equal(view.picture([400, 50], { part: 'night' }), null, 'no lit windows in a street of floors');
});

test('at night its lamps light this map as big as the view makes them, and its window is as dark as its own night', () => {
    const view = new mapView({ view: record, definition: street }); built(view);
    const lights = view.lights([400, 0]);
    assert.equal(lights.length, 1, 'the lamp inside the window; the one outside the stretch is not kept');
    assert.deepEqual(lights[0].position.map(Math.round), [400, -125]); assert.equal(lights[0].radius, 100); assert.equal(lights[0].still, 'stamp', 'stamped: it slides with the camera');
    assert.equal(view.darkness, .7);
    assert.deepEqual(view.nightArea('rgba(0,0,0,0.95)', 0), { rects: [{ x: 100, y: -150, w: 600, h: 150 }], cut: 1 }, 'by day the window is clear');
    assert.equal(view.nightArea('rgba(0,0,0,0.95)', 1).cut, Math.round((1 - .7 / .95) * 64) / 64, 'at night it keeps the street\'s own dark');
    assert.equal(view.nightArea('rgba(0,0,0,0.5)', 1), null, 'never lighter than its own night');
});

test('where this map\'s floor stands over the window, no lamp from below shows and the night is this map\'s', () => {
    const over = new mapView({ view: { ...record, covered: [[350, -150, 100, 50]] }, definition: street }); built(over);
    assert.equal(over.lights([400, 0]).length, 0, 'the lamp under the floor');
    const beside = new mapView({ view: { ...record, covered: [[100, -50, 100, 50]] }, definition: street }); built(beside);
    assert.equal(beside.lights([400, 0]).length, 1);
    assert.deepEqual(beside.nightArea('rgba(0,0,0,0.95)', 0).rects, [{ x: 100, y: -150, w: 600, h: 100 }, { x: 200, y: -50, w: 500, h: 50 }]);
    assert.deepEqual(beside.open, [[100, -150, 600, 100], [200, -50, 500, 50]]);
    assert.deepEqual(beside.picture([400, 0], { window: beside.open[1] }).clips[0], { geometry: { type: 'rect', size: [500, 50] }, transform: [1, 0, 0, 1, 450, -25] });
    assert.throws(() => readMapView({ ...record, covered: [1, 2] }), /covered/);
});

test('a view let go before it is drawn leaves nothing behind', () => {
    const view = new mapView({ view: record, definition: street }).prepare();
    view.dispose();
    assert.equal(view.ready, false); assert.throws(() => new mapView({ view: record }), /definition/);
});
