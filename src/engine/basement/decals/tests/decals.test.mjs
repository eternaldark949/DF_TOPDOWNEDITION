// ===== LV0 BASEMENT =====
// Decals: marks as still decorations that fade on the game's clock, the oldest going first past the cap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../physics/index.mjs';
import { decalSystem } from '../index.mjs';

const dot = [{ shape: 'ellipse', x: 0, y: 0, radius_x: 3, radius_y: 2, fill: 'rgb(110,6,8)' }];

test('a mark stays, fades over the last of its life and goes', () => {
    const physics = new physicsSystem(), decals = new decalSystem({ physics });
    const mark = decals.add({ position: [10, 20], steps: dot, seconds: 10, fade_start: .5 });
    physics.updateState(1 / 60);
    assert.equal(mark.get('look').values.fade, 1); assert.equal(mark.get('look').layer, -40);
    assert.ok(physics.queryEntitiesInBounds({ bounds: { left: 0, top: 10, right: 20, bottom: 30 } }).some(h => (h.entity ?? h) === mark), 'the grid finds it');
    decals.updateState(7.5); assert.ok(Math.abs(mark.get('look').values.fade - .5) < .06);
    decals.updateState(3); assert.ok(mark.destroyed); assert.equal(decals.count, 0);
});

test('past its cap the oldest mark goes; clear takes them all', () => {
    const physics = new physicsSystem(), decals = new decalSystem({ physics, max: 3 });
    const marks = [0, 1, 2, 3].map(i => decals.add({ position: [i * 10, 0], steps: dot }));
    assert.ok(marks[0].destroyed && !marks[3].destroyed); assert.equal(decals.count, 3);
    assert.throws(() => decals.add({ position: [0, 0], steps: [] }), /steps/);
    decals.clear(); assert.equal(decals.count, 0); assert.ok(marks[3].destroyed);
});
