// ===== LV0 BASEMENT =====
// Rain on a pane of glass: drops worked out from the time alone, that keep to their pane and dry when the weather does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dropShapes, readDrops, DROPS, drawComponents, heightView } from '../index.mjs';
import { readComponents } from '../../physics/index.mjs';

const drops = readDrops({}), count = s => s.fill.length;

test('a window\'s drops: every field has a default, and a wrong one is refused', () => {
    assert.deepEqual(readDrops({}), { ...DROPS });
    assert.equal(readDrops({ density: 3 }).density, 3);
    assert.throws(() => readDrops({ colour: 'red' }), /unknown field colour/);
    assert.throws(() => readDrops({ size: [2, 1] }), /size is/);
    assert.throws(() => readDrops({ panes: [[0, 0, 0, 4]] }), /panes is/);
    assert.throws(() => readDrops({ arch: [0, 1] }), /arch is/);
});
test('the same moment draws the same glass, and it moves on', () => {
    const at = time => dropShapes(40, 60, drops, { time, seed: 5 });
    assert.deepEqual(at(12.5), at(12.5)); assert.notDeepEqual(at(12.5), at(12.6));
});
test('dry glass has none, wetter glass has more, and only falling rain runs', () => {
    const at = (wet, falling) => dropShapes(60, 60, drops, { time: 30, seed: 2, wet, falling });
    assert.equal(count(at(0, 0)), 0); assert.ok(count(at(.3, 0)) > 0 && count(at(1, 0)) > count(at(.3, 0)));
    assert.equal(at(1, 0).trail.length, 0, 'what is left sits still'); assert.ok(at(1, 1.8).trail.length > 0);
});
test('no drop leaves its pane, nor crosses a round head', () => {
    const arched = readDrops({ arch: [0, 30, 30] });
    for (let i = 0; i < 400; i++) {
        const shapes = dropShapes(60, 70, arched, { time: i * .37, falling: 1.8, seed: i % 5, at: [-30, 0] });
        for (const points of Object.values(shapes).flat()) for (const [x, y] of points) {
            assert.ok(x > -.8 && x < 60.8 && y > -.5 && y < 70.8, `${x}, ${y}`);
            if (y < 28) assert.ok(Math.hypot(x - 30, y - 30) < 31, `over the arch at ${x}, ${y}`);
        }
    }
});
test('a run never climbs', () => {
    const lone = readDrops({ density: 0, runners: 1, fall: [6, 6] }), low = time => Math.max(0, ...dropShapes(30, 60, lone, { time, seed: 1 }).glint.flat().map(p => p[1]));
    let last = 0, falls = 0; for (let t = 0; t < 40; t += 1 / 60) { const y = low(t); if (y < last - 1) falls++; else assert.ok(y >= last - .6, `${last} to ${y}`); last = y; }
    assert.ok(falls <= 8, 'it starts again at the top a few times and no more');
});
test('a facade panel with drops wears them over its walls only while there is weather', () => {
    const components = readComponents([{ name: 'wall', layers: [{ layer: 0, height: 0, thickness: 100, solid: false, sides: '#222', steps: [{ shape: 'rectangle', x: -60, y: -4, width: 120, height: 8, fill: '#444' }],
        facade: { bays: { width: 120 }, panels: [{ width: 100, height: 80, at: 10, fill: '#113', faces: ['south'], bars: 1, bar_width: 2, bar_fill: '#fff', drops: {} }] } }] }]);
    const thing = { entity_id: 'w', template_id: 'w', world_scale: [1, 1, 1], get: (k, f) => k === 'components' ? components : k === 'look' ? {} : f, getRenderState: () => ({ position: [0, 0], rotation: 0, elevation: 0 }) };
    const view = new heightView({ camera: [0, 300], eye: 600, lean: 1 }), draw = glass => drawComponents(thing, { getResource: () => null }, 1, { view, glass, time: 9 }).reduce((n, p) => n + (p.sides?.length ?? 0), 0);
    const dry = draw(null); assert.ok(dry > 0); assert.equal(draw({ left: {}, falling: {} }), dry); assert.equal(draw({ left: { snow: 1 }, falling: {} }), dry);
    assert.ok(draw({ left: { rain: 1 }, falling: { rain: 1 } }) >= dry + 6, 'two panes of drops');
});
