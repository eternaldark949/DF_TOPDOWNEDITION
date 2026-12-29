// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { wetShine } from '../index.mjs';

const floor = [{ x: 0, y: 0, w: 400, h: 200 }], lamp = (more = {}) => ({ position: [100, 200], color: '#ffc896', reflect: 1, ...more }), at = { camera: [200, 100] };
test('a lamp shows in a wet floor only when it says so, the floor is wet and it stands by it', () => {
    assert.ok(wetShine([lamp()], floor, at).length > 0);
    assert.equal(wetShine([lamp({ reflect: undefined })], floor, at).length, 0); assert.equal(wetShine([lamp()], floor, { ...at, wet: 0 }).length, 0);
    assert.equal(wetShine([lamp({ position: [100, 260] })], floor, at).length, 0, 'one in the room behind'); assert.equal(wetShine([lamp()], [], at).length, 0);
    assert.ok(wetShine([lamp({ position: [100, 260], base: [100, 198] })], floor, at).length > 0, 'where it stands, not where it leans');
    for (const p of wetShine([lamp()], floor, at)) assert.equal(p.clips.length, 1, 'cut to the floor');
});
test('it is fainter by day, and holds still while time does', () => {
    const draw = more => JSON.stringify(wetShine([lamp()], floor, { ...at, time: 3, ...more }));
    assert.equal(draw(), draw()); assert.notEqual(draw(), draw({ time: 4 })); assert.notEqual(draw(), draw({ dark: 0 }));
});
