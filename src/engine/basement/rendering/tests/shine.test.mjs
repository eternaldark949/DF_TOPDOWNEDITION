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

test('in the open a lamp needs no floor, and hangs higher to show longer', () => {
    const reach = height => Math.max(...wetShine([lamp({ height })], null, at).flatMap(p => p.geometry.commands.filter(c => c[0] === 'ellipse').map(c => p.matrix[3] * c[2] + p.matrix[1] * c[1] + p.matrix[5])));
    assert.ok(reach(250) > reach(72) + 30, `${reach(250)} and ${reach(72)}`);
});
test('a sign shines out from its wall, on the side the camera is', () => {
    const sign = { position: [200, 300], bounds: [150, 299, 250, 301], color: '#ff2f8e', height: 100, reflect: .5 }, mid = camera => { const p = wetShine([], null, { camera, signs: [sign] })[0]; return p.matrix[5]; };
    assert.ok(mid([200, 600]) > 300); assert.ok(mid([200, 0]) < 300);
    const reach = w => Math.hypot(...wetShine([], null, { ...at, signs: [{ ...sign, bounds: [200 - w, 299, 200 + w, 301] }] })[0].matrix.slice(0, 2)); assert.ok(reach(300) > reach(20) * 1.5, 'a wide sign reaches further');
    const cuts = wetShine([], null, { ...at, signs: [sign], cuts: true }); assert.equal(cuts.length, 1); assert.equal(cuts[0].blend, 'normal');
    assert.equal(wetShine([lamp()], null, { ...at, cuts: true }).length, 0, 'a lamp has light of its own');
});
