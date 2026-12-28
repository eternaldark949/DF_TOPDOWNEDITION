// Placed things that move by themselves, on the engine with the game's own data: every `machine` in it reads and names
// real joints, and Biggs' Ferris wheel turns with its gondolas hanging level, and rests out of sight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { machines, readMachine } from '../machines.mjs';

const dir = new URL('../../data/libraries/', import.meta.url), read = name => JSON.parse(readFileSync(new URL(name, dir), 'utf8'));

test('every machine in the game data reads, and its components ride joints its skeleton has', () => {
    let seen = 0;
    for (const name of readdirSync(dir).filter(n => n.endsWith('.json'))) {
        const lib = read(name);
        for (const [id, t] of Object.entries(lib.templates ?? {})) if (t.data?.machine) {
            const m = readMachine(t.data.machine, `${name}:${id}`), own = ref => lib.resources[ref.split(':')[1]]; seen++;
            const joints = new Set(own(m.skeleton).joints.map(j => j.name));
            for (const c of t.components) if (c.joint) assert.ok(joints.has(c.joint), `${id}: ${c.name} rides ${c.joint}`);
            assert.ok(own(m.clips).clips.some(c => c.clip_id === m.clip), `${id} plays a clip it has`);
        }
    }
    assert.ok(seen >= 1);
    assert.throws(() => readMachine({ skeleton: 'a', clips: 'b', clip: 'c' }), /reach/);
});

test('Biggs\' wheel turns once in its clip, its gondolas level, clear of the ground and of its hub; out of sight it rests', async () => {
    const library = read('landmarks.json'), engine = new gameEngine({ asset_library: createEngineRegistry({ libraries: [library] }), schedule_frame: null, ui: false });
    engine.registerLevel('lot', gameLevel); await engine.loadLevel('lot'); engine.start(); machines({ engine });
    const wheel = engine.createEntity({ template: 'landmarks:biggs_wheel', position: [0, 0] }), { physics } = engine.basement;
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    engine.basement.camera.setView({ position: [0, 0] }); run(1);
    const rig = physics.rigs.getRig(wheel); assert.ok(rig, 'set going as it came near');
    const turn = library.resources.biggs_wheel_clips.clips[0].duration, car = () => rig.getJoint('gondola_0');
    let low = Infinity, high = -Infinity, wide = 0;
    for (let i = 0; i < turn; i++) {
        run(1); const g = car(); low = Math.min(low, g.height); high = Math.max(high, g.height); wide = Math.max(wide, Math.abs(g.position[0]));
        assert.ok(Math.abs(Math.sin(g.pitch)) < 1e-3 && Math.cos(g.pitch) > .999, 'the gondola hangs level');
    }
    const floor = Math.min(...wheel.components.find(c => c.name === 'gondola_0').layers.map(l => l.height));
    assert.ok(high - low > 1100 && wide > 550, 'it goes all the way round'); assert.ok(low + floor > 0, 'its floor clears the ground');
    const view = engine.basement.camera.getVisibleBounds({ margin: 0 }), half = (view.right - view.left) / 2, { reach } = library.templates.biggs_wheel.data.machine;
    engine.basement.camera.setView({ position: [half + 400, 0] }); run(.1);
    assert.equal(physics.rigs.isResting(wheel), false, 'its rim is still in sight, though its middle is not');
    engine.basement.camera.setView({ position: [half + reach + 2000, 0] }); run(.1);
    assert.equal(physics.rigs.isResting(wheel), true);
    engine.destroy?.();
});
