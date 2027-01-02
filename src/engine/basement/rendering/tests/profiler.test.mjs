// ===== LV0 BASEMENT =====
// Profiling a visible drawing and a layered mesh must leave the submitted frame unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frameProfiler } from '../../profiler/index.mjs';
import { physicsSystem } from '../../physics/index.mjs';
import { cameraSystem, recordingRenderer, renderSystem } from '../index.mjs';

test('Looks partitions the draw into exclusive timings and respects operation filters', async () => {
    let clock = 0;
    const profiler = new frameProfiler({}, () => ++clock);
    const resources = {
        'test:dot': { kind: 'drawing', steps: [{ shape: 'circle', radius: 2, material: 'red' }] },
        'test:red': { kind: 'material', fill: '#a22' }
    };
    const world = new physicsSystem({ profiler, asset_library: {
        resolveTemplate: (_, packet) => structuredClone(packet), getResource: id => resources[id]
    } });
    const camera = new cameraSystem({ position: [50, 50], viewport: { width: 200, height: 200 } });
    const render = new renderSystem({ physics_system: world, camera });
    render.registerRenderer('recording', recordingRenderer);
    await render.setRenderer('recording', { surface: null });
    render.setHeightView({ eye: 400 });
    render.setStillPictures(false);
    world.elements.createEntity({ kind: 'static', position: [40, 50], assets: { drawing: 'test:dot' }, look: { halo: true } });
    world.elements.createEntity({ kind: 'static', position: [60, 50], components: [
        { name: 'top', layers: [{ layer: 0, height: 0, thickness: 12, sides: '#777', steps: [
            { shape: 'polygon', points: [[0, 0], [5, 0], [5, 5]], fill: '#fee', mesh: { name: 'cloth', vertices: [0, 1, 2] } }
        ] }] }
    ] });
    world.updateState(1 / 60);
    const draw = () => profiler.frame(() => {
        render.beginFrame();
        profiler.measure('rendering.looks', () => render.drawLooks(1, { covers: 10 }));
        render.endFrame();
        return render.getFrameSnapshot();
    });
    const baseline = draw();
    assert.equal(clock, 0);
    profiler.configure({ enabled: true });
    assert.deepEqual(draw(), baseline);
    const { operations } = profiler.history()[0];
    const parent = operations['rendering.looks'];
    let sum = parent.self_ms;
    for (const part of ['visibility', 'artwork', 'components', 'materials', 'projection', 'meshes', 'effects', 'submission']) {
        const row = operations['rendering.looks.' + part];
        assert.ok(row?.self_ms > 0, part);
        sum += row.self_ms;
    }
    assert.equal(sum, parent.total_ms);
    profiler.configure({ operations: { 'rendering.looks.*': true, 'rendering.looks.meshes': false } });
    assert.deepEqual(draw(), baseline);
    const filtered = profiler.history().at(-1).operations;
    assert.ok(filtered['rendering.looks.components']);
    assert.equal(filtered['rendering.looks.meshes'], undefined);
    assert.equal(filtered['rendering.looks'], undefined);
    render.dispose();
});
