// ===== LV3 PENTHOUSE =====
// What a humanoid costs per step, kept in check: a crowd walking, standing in a stance and carrying, struck with
// and fired. A step must not copy a whole rig (a snapshot is for saves and setup), and the crowd must stay under a
// ceiling a few times what it costs today, so a slip that makes it many times dearer fails here, not in the game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../basement/physics/index.mjs';
import { createEngineRegistry } from '../../directory/index.mjs';
import { humanoid, carrier } from '../index.mjs';

const CROWD = 20, STEPS = 240, BATCH = 30;
// ms per humanoid per step, a few times its cost on a laptop today (about 0.1 to 0.2 ms); CI's shared runners
// read anywhere from 0.21 to 0.43 ms for the same code, so the ceiling sits above that noise
const CEILING = .6;
const clip = (clip_id, joints, extra = {}) => ({ clip_id, duration: 1, loop: true, tracks: Object.entries(joints).map(([joint, value]) => ({ joint, channel: 'rotation', keys: [{ time: 0, value }] })), ...extra });
const CLIPS = [
    clip('reach', { shoulder_r: .5 }), clip('hold', { shoulder_r: -.4, shoulder_l: .4, torso: .3 }), clip('wide', { pelvis: .4 }), clip('swing', { torso: .05 }),
    { clip_id: 'jab', duration: .2, loop: false, tracks: [{ joint: 'torso', channel: 'rotation', keys: [{ time: 0, value: 0 }, { time: .1, value: .5 }, { time: .2, value: 0 }] }] },
    { clip_id: 'jab_body', duration: .2, loop: false, tracks: [{ joint: 'pelvis', channel: 'rotation', keys: [{ time: 0, value: 0 }, { time: .1, value: .3 }, { time: .2, value: 0 }] }] },
    { clip_id: 'kick', duration: .3, loop: false, tracks: [{ joint: 'torso', channel: 'position', keys: [{ time: 0, value: [0, 0] }, { time: .05, value: [-3, 0] }, { time: .3, value: [0, 0] }] }] }
];
const KIT = { places: { hip: { hands: ['r'], spots: [{ rig_anchor: 'seat', at: [-2, 14], rotation: 0, elevation: 0 }], reach: 'reach', reach_time: .1, draw_time: .1 } }, strike_body: '_body', kick: { clip: 'kick', full: 3 }, sway: { clip: 'swing', full_speed: 110, fade: .2, settle: .3 } };

test(`a crowd of ${CROWD} humanoids walking, standing in stances, striking and firing stays cheap, and no step copies a rig`, () => {
    const physics = new physicsSystem({ asset_library: createEngineRegistry() }), crowd = [];
    for (let i = 0; i < CROWD; i++) {
        const person = new humanoid(physics, { position: [i * 60, 100], rotation: 0 });
        for (const packet of CLIPS) person.rig.addClip(packet);
        const hands = new carrier(physics, person, { kit: KIT });
        hands.equip([physics.elements.createEntity({ template: 'engine:decoration' })], { holster: 'hip', hold_clip: 'hold', stance: 'wide', kick: 1.5, sway: true }).draw();
        crowd.push({ person, hands, walks: i % 2 === 0 });
    }
    const step = k => {
        for (const [i, { person, hands, walks }] of crowd.entries()) {
            person.entity.motor.setMovement(walks ? [Math.cos(k / 90), Math.sin(k / 90)] : [0, 0], { speed: 70 + 50 * Math.sin(k / 40 + i), face_movement: true, turn_speed: person.turn_speed });
            if ((k + i) % 50 === 0) hands.strike('jab');
            if ((k + i) % 70 === 0) hands.fired();
            person.updateState();
        }
        physics.updateState(1 / 60);
        for (const { hands } of crowd) hands.update(1 / 60);
    };
    for (let k = 0; k < 60; k++) step(k);   // (drawn, standing in their stances, walking)
    let copies = 0;
    for (const { person } of crowd) { const snapshot = person.rig.getSnapshot.bind(person.rig); person.rig.getSnapshot = (...args) => { copies++; return snapshot(...args); }; }
    // timed in batches, keeping the quickest: the test runner runs other files beside this one, and a batch that waited
    // for a core they held is slower for their sake, not the crowd's, while no batch can be quicker than the steps cost
    let each = Infinity;
    for (let k = 60; k < 60 + STEPS; k += BATCH) {
        const start = performance.now();
        for (let j = k; j < k + BATCH; j++) step(j);
        each = Math.min(each, (performance.now() - start) / BATCH / CROWD);
    }
    assert.equal(copies, 0, `a step copied a whole rig ${copies} times (getSnapshot is for saves and setup)`);
    assert.ok(each < CEILING, `a humanoid costs ${each.toFixed(3)} ms a step, over the ${CEILING} ms ceiling`);
    console.log(`# a humanoid costs ${each.toFixed(3)} ms a step (ceiling ${CEILING})`);
});
