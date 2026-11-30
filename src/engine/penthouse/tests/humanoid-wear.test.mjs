// ===== LV3 PENTHOUSE =====
// The humanoid wears garments: Directory `garment` resources whose parts stand in for its own. Engine data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../basement/physics/index.mjs';
import { createEngineRegistry } from '../../directory/index.mjs';
import { humanoid } from '../index.mjs';

const limb = (name, joint, fill) => ({ name, joint, layers: [{ layer: 0, height: '-4 cm', thickness: '8 cm', steps: [{ shape: 'limb', from: [0, 0], to: [14, 0], radii: [3.8, 3.6, 2.75], belly_at: 0.35, fill }] }] });
const closet = {
    library_id: 'closet',
    resources: {
        sleeves: { kind: 'garment', slot: 'top', components: [limb('upper_arm_l', 'shoulder_l', '$top'), limb('upper_arm_r', 'shoulder_r', '$top')], values: { top: '#202040' } },
        vest: { kind: 'garment', slot: 'top', components: [{ name: 'torso', joint: 'torso', layers: [{ layer: 0, height: '-30 cm', thickness: '52 cm', steps: [{ shape: 'ellipse', radius_x: 7, radius_y: 12, fill: '$top' }] }] }], values: { top: '#604020' } },
        boots: { kind: 'garment', slot: 'shoes', components: [limb('foot_l', 'foot_l', '$shoes'), limb('foot_r', 'foot_r', '$shoes')] },
        scarf: { kind: 'garment', slot: 'neck', components: [limb('scarf', 'torso', '$scarf')], values: { scarf: '#aa2030' }, chain: { chain_id: 'scarf', joints: ['shoulder_l', 'elbow_l', 'hand_l'], radius: 1, mass: 0.05 } },
        tail: { kind: 'garment', slot: 'hair', components: [limb('tail', 'tail_0', '$hair')] }
    }
};
const world = () => new physicsSystem({ asset_library: createEngineRegistry({ libraries: [closet] }) });
const parts = person => Object.fromEntries(person.entity.get('components').map(c => [c.name, c]));
const steps = (p, person, n) => { for (let i = 0; i < n; i++) { person.updateState(); p.updateState(); } };

test('a garment stands in for the body parts it names, coloured by its values over its defaults', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }), own = parts(person);
    assert.deepEqual(person.wearing, {});
    person.wear('closet:sleeves');
    assert.deepEqual(person.wearing, { top: 'closet:sleeves' });
    assert.equal(parts(person).upper_arm_l.layers[0].steps[0].fill, '$top', 'the sleeve took the upper arm\'s place');
    assert.deepEqual(parts(person).torso, own.torso, 'the rest of the body is its own');
    assert.equal(person.entity.get('look').values.top, '#202040', 'the garment\'s default colour');
    person.wear('closet:boots', { values: { shoes: '#111111' } });
    assert.equal(person.entity.get('look').values.shoes, '#111111', 'values colour it');
    assert.equal(person.entity.get('look').values.skin, own && createEngineRegistry().getTemplate('engine:humanoid').look.values.skin, 'its own values stay under it');
});

test('one garment fills a slot: a new top takes the old one off and puts the body back where only the old one reached', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }), own = parts(person);
    person.wear('closet:sleeves').wear('closet:vest', { values: { top: '#ffffff' } });
    assert.deepEqual(person.wearing, { top: 'closet:vest' });
    assert.deepEqual(parts(person).upper_arm_l, own.upper_arm_l, 'the sleeves came off');
    assert.equal(parts(person).torso.layers[0].steps[0].shape, 'ellipse');
    person.takeOff('top').takeOff('top');
    assert.deepEqual(person.wearing, {});
    assert.deepEqual(parts(person), own, 'bare again: every part its own');
    assert.equal(person.entity.get('look').values.top, undefined, 'and its colours go with it');
});

test('its own look sits under what it wears', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] });
    person.setLook({ skin: '#4a2c1d', top: '#000000' }).wear('closet:vest');
    assert.equal(person.entity.get('look').values.skin, '#4a2c1d');
    assert.equal(person.entity.get('look').values.top, '#604020', 'the garment wins over its own value');
    person.takeOff('top');
    assert.equal(person.entity.get('look').values.top, '#000000', 'which comes back when it is off');
});

test('a garment with a chain swings it, and taking it off removes it', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }).wear('closet:scarf');
    assert.deepEqual(p.rigs.getPhysicalChains(person.entity).map(c => c.chain_id), ['scarf']);
    assert.ok(person.entity.hasComponent('scarf'), 'a part the body lacks is added');
    steps(p, person, 10);
    person.takeOff('neck');
    assert.deepEqual(p.rigs.getPhysicalChains(person.entity), []);
    assert.ok(!person.entity.hasComponent('scarf'));
});

test('a saved person comes back dressed, and can change again', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }).setLook({ skin: '#4a2c1d' }).wear('closet:vest').wear('closet:scarf');
    steps(p, person, 5);
    const copy = world(); copy.loadPhysicsState(p.savePhysicsState());
    const again = new humanoid(copy, { entity: copy.elements.fetchEntity(person.entity.entity_id) });
    assert.deepEqual(again.wearing, { top: 'closet:vest', neck: 'closet:scarf' });
    assert.deepEqual(parts(again), parts(person));
    assert.equal(copy.rigs.getPhysicalChains(again.entity).length, 1, 'its scarf still swings');
    again.takeOff('top');
    assert.equal(again.entity.get('look').values.skin, '#4a2c1d', 'its own look came back with it');
    assert.equal(parts(again).torso.layers[0].steps[0].shape, 'curve', 'and its own torso');
});

test('it refuses what it cannot wear', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] });
    assert.throws(() => person.wear('closet:nothing'), /Unknown/);
    assert.throws(() => person.wear('engine:humanoid_skeleton'), /not a garment/);
    assert.throws(() => person.wear('closet:tail'), /joint the skeleton lacks: tail_0/);
    assert.throws(() => person.wear('closet:vest', { values: { top: 3 } }), /colour/);
    assert.deepEqual(person.wearing, {}, 'and nothing was put on');
});
