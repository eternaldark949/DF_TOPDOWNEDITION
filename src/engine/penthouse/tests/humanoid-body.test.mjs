// ===== LV3 PENTHOUSE =====
// The humanoid's shape is a body changed by a build (Directory data), and at rest its arms hang at its sides.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../basement/physics/index.mjs';
import { createEngineRegistry } from '../../directory/index.mjs';
import { drawComponents } from '../../basement/rendering/index.mjs';
import { humanoid, bodyValues } from '../index.mjs';

const world = () => new physicsSystem({ asset_library: createEngineRegistry() });
const steps = (p, person, n) => { for (let i = 0; i < n; i++) { person.updateState(); p.updateState(); } };
const at = (p, person, joint) => p.rigs.getPose(person.entity).joints[joint].position;
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-6, `${why}: ${a} != ${b}`);

test('a body places the shoulders and thighs and gives its drawing its numbers', () => {
    const p = world(), registry = p.elements.asset_library;
    const her = new humanoid(p, { position: [0, 0], body: 'engine:body_female' }), him = new humanoid(p, { position: [100, 0], body: 'engine:body_male' });
    const plain = new humanoid(p, { position: [200, 0] });
    assert.deepEqual(her.body, { body: 'engine:body_female', build: null });
    assert.deepEqual(plain.body, { body: 'engine:body_androgynous', build: null }, 'the template names the body it has by default');
    near(at(p, her, 'shoulder_r')[1], 10.5, 'her shoulders at ±10.5'); near(at(p, him, 'shoulder_r')[1], 12.5, 'his at ±12.5');
    near(at(p, her, 'hip_l')[1] - at(p, her, 'pelvis')[1], -5.4, 'her thighs hang at ±5.4');
    const values = her.entity.get('look').values;
    assert.deepEqual(values.thigh, [4.7, 4.5, 3.3]); assert.equal(values.thigh_belly, .28); assert.equal(values.hip_width, 12);
    assert.deepEqual(values.torso[0], [7.0335, 0], 'with a bust the torso outline starts at the notch between its lobes');
    assert.ok(Math.max(...values.torso.map(p => p[0])) > 9, 'and its lobes reach ahead of the chest');
    assert.deepEqual(him.entity.get('look').values.torso[0], [6.6, 0], 'without one, at the chest front');
    assert.deepEqual(him.entity.get('look').values.cleavage, [[0, 0], [0, 0]]);
    const across = points => Math.max(...points.map(p => p[1]));
    assert.deepEqual([values.torso_straps, values.torso_band, values.torso_strapless].map(across), [8, 9, 10], 'a top kept to a band reaches 7.5, 8.5 or 9.5 tenths of the way out to the shoulders (rounded to quarters)');
    assert.ok(across(values.torso_padded) > across(values.torso) + .7 && values.torso_padded.length === values.torso.length, 'and a padded one stands out all round');
    assert.ok(across(values.pelvis_skirt) > across(values.pelvis) + .4 && across(values.pelvis_gown) > across(values.pelvis) + 1.7, 'the hips grow out under a skirt and more under a long one');
    assert.ok(values.thigh_gown[0] > values.leg && values.thigh_gown[2] === values.calf_gown[0] && values.calf_gown[2] > values.calf[2], 'a long gown over the legs meets in the middle at the hip, is one fall at the knee and stands out from the ankle');
    assert.equal(values.bust_radius, 5.3); assert.equal(him.entity.get('look').values.bust_radius, 0, 'a body without a bust has none');
    assert.deepEqual(bodyValues(registry.getResource('engine:body_female')), Object.fromEntries(Object.entries(values).filter(([k]) => k in bodyValues(registry.getResource('engine:body_female')))));
    for (const person of [her, him, plain]) {
        const drawn = drawComponents(person.entity, registry, 1, { joints: name => p.rigs.getPose(person.entity, { world_space: true }).joints[name] });
        assert.ok(drawn.length > 10, 'and it draws');
    }
});

test('a build scales the body across and front to back, keeps the head, and changes single numbers', () => {
    const p = world(), registry = p.elements.asset_library;
    const curvy = new humanoid(p, { position: [0, 0], body: 'engine:body_female', build: 'engine:build_curvy' });
    const values = curvy.entity.get('look').values;
    near(values.hip_width, 15, 'curvy hips: 12 × 1.25'); near(values.leg, 5.4 * 1.125, 'the thighs set wider');
    const broad = new humanoid(p, { position: [100, 0], body: 'engine:body_male', build: 'engine:build_broad', height: 1.1 });
    near(at(p, broad, 'shoulder_r')[1], 12.5 * 1.1 * 1.15 * 1.1, 'shoulders: the body × its build, then across × height');
    const head = p.rigs.getPose(broad.entity, { world_space: true }).joints.head;
    assert.ok(Math.abs(Math.hypot(...head.matrix.slice(2, 4)) - 1.1 * 1.02) < .03, 'the head keeps its own size');
    assert.throws(() => new humanoid(p, { body: 'engine:build_broad' }), /not a body/);
    assert.throws(() => new humanoid(p, { body: 'engine:body_male', build: 'engine:body_female' }), /not a body build/);
});

test('at rest its arms hang at its sides; to reach or swing they lift, and drop again after', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0], body: 'engine:body_female' });
    steps(p, person, 5);
    for (const side of ['l', 'r']) {
        const shoulder = at(p, person, 'shoulder_' + side), hand = at(p, person, 'hand_' + side);
        assert.ok(hand[0] < shoulder[0] && shoulder[0] - hand[0] < 3, 'the hand just behind the shoulder');
        assert.ok(Math.abs(hand[1]) > Math.abs(shoulder[1]) && Math.abs(hand[1] - shoulder[1]) < 2, 'and just outside it');
    }
    person.reachFor('r', [8, 16]); steps(p, person, 1);
    assert.ok(Math.hypot(...at(p, person, 'hand_r').map((v, i) => v - [8, 16][i])) < 1e-6, 'a reach lifts the arm to the point');
    person.release('r'); steps(p, person, 1);
    const shoulder = at(p, person, 'shoulder_r'), hand = at(p, person, 'hand_r');
    assert.ok(Math.hypot(hand[0] - shoulder[0], hand[1] - shoulder[1]) < 3, 'let go, it hangs again');
    person.setPhysicalArm('l', true); assert.ok(person.rig.getState().layer_order.includes('arm_up_l'), 'a physical arm is lifted');
    person.setPhysicalArm('l', false); assert.ok(!person.rig.getState().layer_order.includes('arm_up_l'));
});

test('a restored humanoid keeps its body', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0], body: 'engine:body_male', build: 'engine:build_heavy' });
    const copy = world(); copy.loadPhysicsState(p.savePhysicsState());
    const again = new humanoid(copy, { entity: copy.elements.fetchEntity(person.entity.entity_id) });
    assert.deepEqual(again.body, { body: 'engine:body_male', build: 'engine:build_heavy' });
    assert.deepEqual(again.entity.get('look').values, person.entity.get('look').values);
    near(copy.rigs.getPose(again.entity).joints.shoulder_r.position[1], p.rigs.getPose(person.entity).joints.shoulder_r.position[1], 'its shoulders where they were');
});
