// ===== LV3 PENTHOUSE =====
// A humanoid carries a thing on the engine alone: drawn from its place on the body and put back, held, stood
// behind, struck with, fired, and swung with the walk, every clip and place given as data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../basement/physics/index.mjs';
import { createEngineRegistry, validateCarry } from '../../directory/index.mjs';
import { humanoid, carrier } from '../index.mjs';

const ARMS = { shoulder_r: -.4, elbow_r: .6, hand_r: 0, shoulder_l: .4, elbow_l: -.6, hand_l: 0 };
const clip = (clip_id, joints, { duration = 1, loop = true, channel = 'rotation', keys } = {}) => ({ clip_id, duration, loop, tracks: Object.entries(joints).map(([joint, value]) => ({ joint, channel, keys: keys ? keys(value) : [{ time: 0, value }] })) });
const CLIPS = [
    clip('reach_hip', { ...ARMS, shoulder_r: .5 }), clip('hold', ARMS), clip('aim', { ...ARMS, shoulder_r: -.2 }),
    clip('wide', { pelvis: .4 }),
    clip('jab', { torso: .5 }, { duration: .2, loop: false, keys: v => [{ time: 0, value: 0 }, { time: .1, value: v }, { time: .2, value: 0 }] }),
    clip('jab_body', { pelvis: .3 }, { duration: .2, loop: false, keys: v => [{ time: 0, value: 0 }, { time: .1, value: v }, { time: .2, value: 0 }] }),
    clip('kick', { torso: [-3, 0] }, { duration: .3, loop: false, channel: 'position', keys: v => [{ time: 0, value: [0, 0] }, { time: .05, value: v }, { time: .3, value: [0, 0] }] }),
    clip('swing', { torso: .09 }, { keys: v => [{ time: 0, value: 0 }, { time: .25, value: -v }, { time: .5, value: 0 }, { time: .75, value: v }, { time: 1, value: 0 }] })
];
const KIT = { places: { hip: { hands: ['r'], spots: [{ rig_anchor: 'seat', at: [-2, 14], rotation: .2, elevation: -1.7 }], reach: 'reach_hip', reach_time: .14, draw_time: .2 } }, strike_body: '_body', kick: { clip: 'kick', full: 3 }, sway: { clip: 'swing', full_speed: 110, fade: .2, settle: .3 } };
const HANDLING = { holster: 'hip', hold_clip: 'hold', aim_clip: 'aim', stance: 'wide', kick: 1.5, sway: true };

function setup() {
    const physics = new physicsSystem({ asset_library: createEngineRegistry() }), person = new humanoid(physics, { position: [100, 100], rotation: 0 });
    for (const packet of CLIPS) person.rig.addClip(packet);
    const item = physics.elements.createEntity({ template: 'engine:decoration' });
    const hands = new carrier(physics, person, { kit: KIT });
    const step = (n = 1, move = [0, 0]) => { for (let i = 0; i < n; i++) { person.entity.motor.setMovement(move, { speed: 70 }); person.updateState(); physics.updateState(1 / 60); hands.update(1 / 60); } };
    return { physics, person, item, hands, step };
}

test('a carry kit is checked: a spot per hand, a reach clip and positive times', () => {
    assert.equal(validateCarry(KIT), KIT);
    assert.throws(() => validateCarry({ places: { hip: { ...KIT.places.hip, hands: ['r', 'l'] } } }), /spot/);
    assert.throws(() => validateCarry({ ...KIT, kick: { clip: 'kick', full: 0 } }), /kick/);
});

test('it carries a thing on the body, draws it into the hand and its hold and stance, aims, and puts it back', () => {
    const { physics, person, item, hands, step } = setup();
    assert.throws(() => hands.equip([item], { ...HANDLING, holster: 'back' }), /No carry place/);
    hands.equip([item], HANDLING);
    assert.equal(hands.stage, 'holstered'); assert.equal(physics.getAttachmentState(item).rig_anchor, 'seat');
    hands.draw(); const seen = new Set(); for (let i = 0; i < 40; i++) { step(); seen.add(hands.stage); }
    assert.ok(seen.has('reaching') && seen.has('drawing') && hands.ready, 'reached for, drawn, ready');
    assert.equal(physics.getAttachmentState(item).rig_anchor, 'hand_r', 'it is in the hand');
    assert.equal(person.rig.getClock('carry_hold').clip_id, 'hold'); assert.equal(person.stance, 'wide', 'the legs stand in its stance');
    hands.aim(true); step(); assert.equal(person.rig.getClock('carry_hold').clip_id, 'aim', 'aiming, it is held in its aim clip');
    hands.stow(); step(40);
    assert.equal(hands.stage, 'holstered'); assert.equal(physics.getAttachmentState(item).rig_anchor, 'seat', 'back on the body');
    assert.equal(person.rig.getClock('carry_hold'), null); assert.equal(person.stance, null);
    assert.deepEqual(hands.unequip(), [item]); assert.equal(item.parent, null); assert.equal(hands.stage, 'empty');
});

test('a strike adds its lower body and ends with its clip; a shot kicks and counts as attacking a moment', () => {
    const { person, item, hands, step } = setup();
    hands.equip([item], HANDLING).draw(); step(40);
    hands.strike('jab'); step();
    assert.ok(hands.striking && hands.attacking); assert.equal(person.rig.getClock('carry_body').clip_id, 'jab_body', 'its lower body plays with it');
    step(15); assert.ok(!hands.striking); assert.equal(person.rig.getClock('carry_strike'), null); assert.equal(person.rig.getClock('carry_body'), null);
    hands.strike('jab', { fade: .05, ease: .06 }); step(14); assert.ok(!hands.striking && person.rig.getClock('carry_strike'), 'with an ease it fades back out');
    step(6); assert.equal(person.rig.getClock('carry_strike'), null);
    const lasts = speed => { hands.strike('jab', { speed }); let n = 0; while (hands.striking && n < 99) { step(); n++; } return n; }, usual = lasts(1), quick = lasts(2);
    assert.ok(quick <= usual / 2 + 1, `at twice the speed it is over in half the time (${quick} of ${usual})`);
    hands.fired(); step(); assert.ok(hands.attacking); assert.equal(person.rig.getState().layers.carry_kick.weight, .5, 'kicked by its kick over the kit\'s full');
    step(30); assert.ok(!hands.attacking); assert.equal(person.rig.getClock('carry_kick'), null);
});

test('it braces as far as asked in its brace clip, only while drawn', () => {
    const { person, item, hands, step } = setup(), weight = () => person.rig.getState().layers.carry_brace?.weight ?? 0;
    hands.equip([item], { ...HANDLING, brace_clip: 'swing' }).brace(1); assert.equal(weight(), 0, 'not while it is on the body');
    hands.draw(); step(40); hands.brace(.4); step(); assert.equal(weight(), .4); hands.brace(2); assert.equal(weight(), 1);
    hands.brace(0); assert.equal(weight(), 0);
    hands.brace(1); hands.unequip(); assert.equal(weight(), 0, 'put down, it lets go');
});

test('draw and stow keep the same attachment even when there is no clear drop position', () => {
    const { physics, item, hands, step } = setup();
    hands.equip([item], HANDLING).draw();
    const id = physics.getAttachmentState(item).attachment_id;
    step(40);
    assert.equal(hands.stage, 'drawn');
    assert.equal(physics.getAttachmentState(item).rig_anchor, 'hand_r');
    // A drop can be blocked by scenery; a handoff stays attached and needs no drop.
    physics.isPlacementClear = () => false;
    hands.stow();
    step(40);
    assert.equal(hands.stage, 'holstered');
    const mount = physics.getAttachmentState(item);
    assert.equal(mount.rig_anchor, 'seat');
    assert.equal(mount.attachment_id, id);
    assert.ok(Math.abs(item.world_elevation - physics.rigs.getAnchor(item.parent, 'seat').height + 1.7) < 1e-6);
    hands.draw();
    step(40);
    assert.equal(hands.stage, 'drawn');
    assert.equal(physics.getAttachmentState(item).rig_anchor, 'hand_r');
});

test('carried at the ready it swings in step with the walk, and holds steady aiming or standing', () => {
    const { person, item, hands, step } = setup();
    hands.equip([item], HANDLING).draw(); step(40);
    step(30, [1, 0]);
    const sway = person.rig.getState().layers.carry_sway;
    assert.ok(sway?.weight > .5, 'walking, it swings'); assert.equal(sway.follow, 'base', 'on the walk\'s clock');
    const phase = layer => { const { time, clip_id } = person.rig.getClock(layer); const d = clip_id === 'swing' ? 1 : person.rig.getSnapshot().clips.find(c => c.clip_id === clip_id).duration; return (time % d) / d; };
    assert.ok(Math.abs(phase('carry_sway') - phase('base')) < 1e-6, 'in step with the walk');
    hands.aim(true); step(20, [1, 0]); assert.equal(person.rig.getClock('carry_sway'), null, 'aiming, it holds steady');
    hands.aim(false); step(20, [1, 0]); step(60); assert.equal(person.rig.getClock('carry_sway'), null, 'standing, it holds steady');
});

test('clear forgets what it carries without touching it, and lets go of every layer it played', () => {
    const { person, item, hands, step } = setup();
    hands.equip([item], HANDLING).draw(); step(40); hands.strike('jab'); hands.fired(); step();
    hands.clear();
    assert.equal(hands.stage, 'empty'); assert.equal(item.parent, person.entity, 'what it held is left as it was');
    assert.ok(Object.keys(person.rig.getState().layers).every(layer => !layer.startsWith('carry_')));
});
