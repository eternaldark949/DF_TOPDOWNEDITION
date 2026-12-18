// ===== LV3 PENTHOUSE =====
// The humanoid boots on the engine alone: a world, the engine's default registry, nothing from a game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../basement/physics/index.mjs';
import { createEngineRegistry } from '../../directory/index.mjs';
import { drawComponents } from '../../basement/rendering/index.mjs';
import { humanoid } from '../index.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const world = () => new physicsSystem({ asset_library: createEngineRegistry() });
const steps = (p, person, n) => { for (let i = 0; i < n; i++) { person?.updateState(); p.updateState(); } };
const gap = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('a humanoid boots on the engine defaults with a body, a rig and an idle pose', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100], name: 'test' });
    assert.equal(person.entity.template_id, 'engine:humanoid');
    assert.deepEqual(person.rig.getState().layer_order, ['base']);
    assert.equal(person.rig.getState().layers.base.clip_id, 'idle');
    p.updateState();
    assert.equal(person.entity.height, 87.5, 'it stands 1.75 m: the top of its hair');
    assert.deepEqual([...person.entity.body.getState().height_span], [0, 87.5], 'and its body reaches that high');
    const drawn = drawComponents(person.entity, p.elements.asset_library, 1, { joints: name => p.rigs.getPose(person.entity, { world_space: true }).joints[name] });
    assert.deepEqual(drawn.map(part => part.component).slice(0, 2), ['foot_l', 'foot_r'], 'drawn lowest first');
    const order = drawn.map(part => part.component);
    assert.deepEqual(order.slice(-2), ['head', 'crown'], 'the head, then the hair (its crown) over it, on top');
    assert.ok(order.indexOf('pelvis') < order.indexOf('torso') && order.indexOf('torso') < order.indexOf('shoulder_l'), 'the pelvis under the torso, the shoulder caps over it');
    for (const part of ['thigh_l', 'shin_r', 'pelvis', 'shoulder_r', 'upper_arm_l', 'forearm_r', 'hand_l']) assert.ok(order.includes(part), `it has a ${part}`);
    const head = drawn.find(part => part.component === 'head'), headJoint = p.rigs.getPose(person.entity, { world_space: true }).joints.head;
    assert.deepEqual(head.packets[0].matrix.slice(4), headJoint.position, 'the head rides its joint');
    const tall = new humanoid(p, { position: [300, 100], height: 2 });
    const big = drawComponents(tall.entity, p.elements.asset_library, 1, { joints: name => p.rigs.getPose(tall.entity, { world_space: true }).joints[name] }).find(part => part.component === 'head');
    const scale = m => Math.hypot(m[0], m[1]);
    assert.ok(Math.abs(scale(big.packets[0].matrix) - 2 * scale(head.packets[0].matrix)) < 1e-9, 'a taller rig draws its parts bigger');
    assert.throws(() => new humanoid(new physicsSystem(), {}), 'a world without the template refuses');
});

test('it walks when its body moves, stepping on distance, and stands again when it stops', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100] }), steps_heard = [];
    p.on('animationMarker', e => steps_heard.push(e.name));
    person.entity.motor.setMovement([1, 0]); steps(p, person, 90);
    assert.equal(person.rig.getState().layers.base.clip_id, 'walk');
    assert.ok(steps_heard.includes('footstep_l') && steps_heard.includes('footstep_r'), `footsteps (${steps_heard})`);
    person.entity.motor.setMovement([0, 0]); steps(p, person, 90);
    assert.equal(person.rig.getState().layers.base.clip_id, 'idle');
});

test('it reaches a world point with either hand, looks at one, and lets go', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100] });
    person.reachFor('r', [110, 108]).lookAt([100, 140]); steps(p, person, 1);
    const pose = p.rigs.getPose(person.entity, { world_space: true }).joints;
    assert.ok(gap(pose.hand_r.position, [110, 108]) < 1e-6, 'the hand is on the point');
    assert.ok(Math.abs(pose.head.rotation - 1.2) < .02, `the head turns as far as it may (${pose.head.rotation.toFixed(3)}; the breathing torso's scale skews it a little)`);
    person.release('r').stopLooking(); assert.deepEqual(Object.keys(person.rig.getIkGoals()).filter(goal => !goal.startsWith('plant_')), [], 'only the planted feet hold on');
    assert.throws(() => person.reachFor('x', [0, 0]));
});

test('a physical arm swings behind a turn, takes a hit, restores from a save, and goes with the body', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100] }).setPhysicalArm('r', true);
    assert.deepEqual(person.physical_arms, ['r']);
    steps(p, person, 30); const rest = p.rigs.getPose(person.entity, { world_space: true }).joints.hand_r.position;
    const chain = p.rigs.getPhysicalChains(person.entity)[0];
    p.fetchBody(chain.segments[1]).applyImpulse([0, 80]); steps(p, person, 2);
    const hit = p.rigs.getPose(person.entity, { world_space: true }).joints.hand_r.position;
    assert.ok(gap(hit, rest) > 1, `the hit moved the hand (${gap(hit, rest).toFixed(2)})`);
    steps(p, person, 120); const settled = p.rigs.getPose(person.entity, { world_space: true }).joints.hand_r.position;
    assert.ok(gap(settled, rest) < .5, 'and the arm comes back to its pose');
    const copy = world(); copy.loadPhysicsState(p.savePhysicsState());
    const again = new humanoid(copy, { entity: copy.elements.fetchEntity(person.entity.entity_id) });
    assert.deepEqual(again.physical_arms, ['r']);
    person.remove(); for (const id of chain.segments) assert.equal(p.fetchBody(id), null);
});

test('the Penthouse imports only the Basement and the Directory', () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const files = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.mjs') ? [join(dir, e.name)] : []);
    for (const file of files(root)) for (const [, path] of readFileSync(file, 'utf8').matchAll(/from\s+'([^']+)'/g))
        if (path.startsWith('.')) assert.ok(!/(lobby|game|legacy)\//.test(path), `${file} imports ${path}`);
});

test('a humanoid scales whole, Alice-style: its rig, its parts, its height and its hitbox grow together', () => {
    const p = world(), alice = new humanoid(p, { position: [0, 0] }), radius = alice.entity.collision_shape.radius;
    p.updateState();
    const joints = () => p.rigs.getPose(alice.entity, { world_space: true }).joints;
    const head = () => drawComponents(alice.entity, p.elements.asset_library, 1, { joints: name => joints()[name] }).find(part => part.component === 'head').packets[0].matrix;
    const span = () => { const j = joints(); return Math.hypot(j.shoulder_l.position[0] - j.shoulder_r.position[0], j.shoulder_l.position[1] - j.shoulder_r.position[1]); };
    const before = { head: head(), shoulders: span() };
    alice.entity.scaleTo(4); p.updateState();
    assert.equal(alice.entity.height, 350, 'she stands 7 m'); assert.deepEqual([...alice.entity.body.getState().height_span], [0, 350]);
    assert.equal(alice.entity.collision_shape.radius, radius * 4);
    const after = { head: head(), shoulders: span() };
    assert.ok(Math.abs(Math.hypot(after.head[0], after.head[1]) / Math.hypot(before.head[0], before.head[1]) - 4) < 0.01, 'her head draws four times the size');
    assert.ok(Math.abs(after.shoulders / before.shoulders - 4) < 0.01, 'her shoulders are four times as wide (give or take her breathing)');
    alice.entity.scaleTo(0.25); p.updateState(); assert.equal(alice.entity.height, 87.5 / 4, 'and shrinks as well');
});

test('a physical arm is rebuilt at the new size when its humanoid scales', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }).setPhysicalArm('r', true); steps(p, person, 5);
    const bones = () => p.rigs.getPhysicalChains(person.entity)[0].segments.map(id => p.fetchBody(id).getState().collision_shape);
    const before = bones(), length = shape => shape.points[1][0] - shape.points[0][0];
    person.entity.scaleTo(3); steps(p, person, 5);
    const after = bones();
    assert.deepEqual(person.physical_arms, ['r'], 'still the same arm');
    after.forEach((shape, i) => { assert.ok(Math.abs(shape.radius - 3 * before[i].radius) < 1e-9, 'three times as thick'); assert.ok(Math.abs(length(shape) / length(before[i]) - 3) < 0.02, 'and three times as long'); });
    const hand = p.rigs.getPose(person.entity, { world_space: true }).joints.hand_r.position, shoulder = p.rigs.getPose(person.entity, { world_space: true }).joints.shoulder_r.position;
    assert.ok(Math.hypot(hand[0] - shoulder[0], hand[1] - shoulder[1]) > 2 * 8, 'the arm reaches as far as a big arm does');
    person.setPhysicalArm('r', false); assert.deepEqual(person.physical_arms, []);
});

test('it stands up from the ground: legs hang from the hips, a stride reaches forward, a crouch is shorter', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }); p.updateState();
    const pose = () => p.rigs.getPose(person.entity, { world_space: true }).joints;
    let j = pose();
    assert.ok(Math.abs(j.hip_l.height - 46) < 1e-6 && Math.abs(j.foot_l.height - 3) < 1e-6, 'the hip at 92 cm, the ankle just off the ground');
    assert.ok(Math.hypot(j.foot_l.position[0] - j.hip_l.position[0], j.foot_l.position[1] - j.hip_l.position[1]) < 0.01, 'standing, the foot is right under the hip');
    person.entity.motor.setMovement([1, 0]); let reach = 0;
    for (let i = 0; i < 60; i++) { person.updateState(); p.updateState(); j = pose(); reach = Math.max(reach, j.foot_l.position[0] - j.hip_l.position[0]); }
    assert.ok(reach > 8, `walking swings the leg's pitch and the foot reaches ahead (${reach.toFixed(1)})`);
    const still = world(), crouching = new humanoid(still, { position: [0, 0] }); still.updateState();
    const tall = crouching.entity.height;
    crouching.rig.setProceduralPose({ hip_l: { pitch: -0.3 }, hip_r: { pitch: -0.3 }, knee_l: { pitch: -2.4 }, knee_r: { pitch: -2.4 }, torso: { height: 40 }, pelvis: { height: 30 } });
    still.updateState();
    assert.ok(crouching.entity.height < tall - 15, 'a crouch is shorter');
    still.updateState();   // the body hears its new span when the step that posed it commits
    assert.ok(crouching.entity.body.getState().height_span[1] < tall - 15, 'and so is its body: it fits under what it could not');
});

test('the feet stride sideways, diagonally and backwards without rotating the aimed torso', () => {
    for (const direction of [[0, 1], [-1, -1], [-1, 0]]) {
        const p = world(), person = new humanoid(p);
        const length = Math.hypot(...direction), [x, y] = direction.map(n => n / length);
        person.entity.motor.setMovement(direction.map(n => n / length), { face_movement: false });
        const along = [0, 0];
        for (let i = 0; i < 80; i++) {
            steps(p, person, 1);
            if (i < 24) continue;
            const { joints } = p.rigs.getPose(person.entity, { world_space: true });
            assert.ok(Math.abs(person.entity.rotation) < 1e-5, 'movement leaves the facing alone');
            for (const side of ['l', 'r']) {
                const [dx, dy] = joints['foot_' + side].position.map((n, j) => n - joints['hip_' + side].position[j]);
                assert.ok(Math.abs(dx * y - dy * x) < 1, 'the leg travels along the movement axis (stepping sideways the hips stop turning with the stride, so the leg does not lean)');
                along[0] = Math.min(along[0], dx * x + dy * y);
                along[1] = Math.max(along[1], dx * x + dy * y);
            }
        }
        assert.ok(along[0] < -6 && along[1] > 6, 'the feet alternate forward and back along the actual stride');
    }
});

test('a humanoid on a raised floor stands on it, and what it holds is at its hand', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }), cup = p.elements.createEntity({ position: [0, 0], components: [{ name: 'cup', layers: [{ layer: 0, height: 0, thickness: 4, steps: [] }] }] });
    person.entity.setElevation(150); p.updateState();
    assert.equal(person.entity.world_elevation, 150);
    assert.deepEqual([...person.entity.body.getState().height_span], [0, 87.5], 'its own span counts from its base');
    assert.ok(!p.raycast({ from: [-50, 0], to: [50, 0], at_height: 40 }), 'a ray at knee height on the ground passes under it');
    assert.ok(p.raycast({ from: [-50, 0], to: [50, 0], at_height: 190 }), 'one at its chest up there meets it');
    person.entity.attach(cup, { rig_anchor: 'hand_r' }); p.updateState();
    const hand = p.rigs.getPose(person.entity, { world_space: true }).joints.hand_r.height;
    assert.ok(Math.abs(cup.world_elevation - hand) < 1e-6 && hand > 190, 'the cup is at the hand, a metre up from the raised floor');
});

test('walking, the foot on the ground stays put: its walk is measured from its feet', () => {
    for (const height of [1.75, 2.1]) {
        const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0, height }), rows = [];
        for (let i = 0; i < 300; i++) {
            person.entity.motor.setMovement([1, 0], { speed: 55 }); person.updateState(); p.updateState();
            const joints = p.rigs.getPose(person.entity, { world_space: true }).joints;
            rows.push({ x: person.entity.position[0], l: [...joints.foot_l.position], r: [...joints.foot_r.position] });
        }
        let slid = 0, planted = 0;
        for (let i = 121; i < rows.length; i++) {
            const a = rows[i - 1], b = rows[i], back = side => (a[side][0] - a.x) - (b[side][0] - b.x), side = back('l') > back('r') ? 'l' : 'r';
            slid += gap(a[side], b[side]); planted++;
        }
        assert.ok(slid / planted < .1, `at ${height} m the planted foot slides ${(slid / planted).toFixed(3)} a step while the body goes ${(55 / 60).toFixed(2)}`);
    }
});

test('its walk grows with its speed: a longer stride, a wider arm swing and more twist, less hip sway, the planted foot still put', () => {
    const at = speed => {
        const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0 }), rows = [];
        for (let i = 0; i < 360; i++) {
            person.entity.motor.setMovement([1, 0], { speed }); person.updateState(); p.updateState();
            const { joints } = p.rigs.getPose(person.entity, { world_space: true }), local = person.rig.getPose();
            rows.push({ x: person.entity.position[0], l: [...joints.foot_l.position], r: [...joints.foot_r.position], hand: joints.hand_l.position[0] - person.entity.position[0], pelvis: local.pelvis.rotation, sway: local.pelvis.position[1], elbow: local.elbow_l.pitch });
        }
        const late = rows.slice(160), range = key => Math.max(...late.map(row => row[key])) - Math.min(...late.map(row => row[key]));
        let slid = 0;
        for (let i = 1; i < late.length; i++) { const a = late[i - 1], b = late[i], back = side => (a[side][0] - a.x) - (b[side][0] - b.x), side = back('l') > back('r') ? 'l' : 'r'; slid += gap(a[side], b[side]); }
        return { stride: Math.max(...late.map(row => row.l[0] - row.x)) - Math.min(...late.map(row => row.l[0] - row.x)), arms: range('hand'), twist: range('pelvis'), sway: range('sway'), slid: slid / (late.length - 1), elbow: late.reduce((a, row) => a + row.elbow, 0) / late.length, layers: person.rig.getState().layer_order };
    };
    const slow = at(30), normal = at(70), brisk = at(160);
    for (const [a, b, what] of [[slow, normal, 'slow to normal'], [normal, brisk, 'normal to brisk']]) {
        assert.ok(b.stride > a.stride * 1.1, `${what}: the stride lengthens (${a.stride.toFixed(1)} to ${b.stride.toFixed(1)})`);
        assert.ok(b.arms > a.arms * 1.5, `${what}: the arms swing wider (${a.arms.toFixed(1)} to ${b.arms.toFixed(1)})`);
        assert.ok(b.twist > a.twist * 1.4, `${what}: the hips turn more (${a.twist.toFixed(3)} to ${b.twist.toFixed(3)})`);
        assert.ok(b.sway < a.sway, `${what}: the hips sway less (${a.sway.toFixed(2)} to ${b.sway.toFixed(2)})`);
    }
    // past brisk, its run: a longer stride, more twist, the arms bent to pump, on a layer of its own over the brisk walk
    const running = at(350);
    assert.ok(running.layers.includes('pace_run') && !brisk.layers.includes('pace_run'), 'the run blends in only past the brisk walk');
    assert.ok(running.stride > brisk.stride * 1.2 && running.twist > brisk.twist && running.elbow > brisk.elbow + 1 && running.sway < brisk.sway, `brisk to run: stride ${brisk.stride.toFixed(1)} to ${running.stride.toFixed(1)}, elbows ${brisk.elbow.toFixed(2)} to ${running.elbow.toFixed(2)} rad`);
    for (const [run, speed] of [[slow, 30], [normal, 70], [brisk, 160], [running, 350]]) assert.ok(run.slid < .1, `at ${speed} px/s the planted foot slides ${run.slid.toFixed(3)} a step while the body goes ${(speed / 60).toFixed(2)}`);
    // a save keeps its pace: the copy walks on exactly as the original does
    const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0 }), walk = (who, world) => { who.entity.motor.setMovement([1, 0], { speed: 100 }); who.updateState(); world.updateState(); };
    for (let i = 0; i < 100; i++) walk(person, p);
    assert.ok(person.rig.getState().layer_order.includes('pace'), 'between its walk and brisk speeds the brisk walk blends in');
    const copy = world(); copy.loadPhysicsState(p.savePhysicsState());
    const again = new humanoid(copy, { entity: copy.elements.fetchEntity(person.entity.entity_id) });
    for (let i = 0; i < 30; i++) { walk(person, p); walk(again, copy); }
    const hand = (world, who) => world.rigs.getPose(who.entity, { world_space: true }).joints.hand_l.position;
    assert.ok(gap(hand(p, person), hand(copy, again)) < 1e-6, 'the restored walker swings its arm as the original does');
});

test('walking, the head keeps facing ahead while the shoulders swing under it', () => {
    for (const speed of [30, 70, 160]) {
        const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0, body: 'engine:body_male' }), torso = [], head = [];
        for (let i = 0; i < 240; i++) {
            person.entity.motor.setMovement([1, 0], { speed }); person.updateState(); p.updateState();
            if (i < 120) continue;
            const { joints } = p.rigs.getPose(person.entity, { world_space: true }); torso.push(joints.torso.rotation); head.push(joints.head.rotation);
        }
        const swing = list => Math.max(...list) - Math.min(...list);
        assert.ok(swing(torso) > .3, `at ${speed} px/s the shoulders swing (${swing(torso).toFixed(3)} rad)`);
        assert.ok(swing(head) < .01, `and the head stays facing ahead (${swing(head).toFixed(4)} rad)`);
    }
});

test('turning, planted feet hold their spots: walking a curve, and on the spot until it steps them round', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0 }), feet = () => { const j = p.rigs.getPose(person.entity, { world_space: true }).joints; return [[...j.foot_l.position], [...j.foot_r.position]]; };
    let rows = [];
    for (let i = 0; i < 300; i++) {
        const r = person.entity.rotation; person.entity.motor.setMovement([Math.cos(r), Math.sin(r)], { speed: 55 }); person.entity.body.setAngularVelocity(1.2);
        person.updateState(); p.updateState(); rows.push({ x: [...person.entity.position], r: person.entity.rotation, f: feet() });
    }
    let slid = 0, planted = 0;
    for (let i = 121; i < rows.length; i++) {
        const a = rows[i - 1], b = rows[i], along = (row, k) => (row.f[k][0] - row.x[0]) * Math.cos(row.r) + (row.f[k][1] - row.x[1]) * Math.sin(row.r);
        const k = along(a, 0) - along(b, 0) > along(a, 1) - along(b, 1) ? 0 : 1; slid += gap(a.f[k], b.f[k]); planted++;
    }
    assert.ok(slid / planted < .05, `walking a curve the planted foot slides ${(slid / planted).toFixed(3)} a step`);
    person.entity.motor.setMovement([0, 0]); person.entity.body.setAngularVelocity(0); steps(p, person, 60);
    let still = 0, last = feet(), turned = 0; const start = person.entity.rotation;
    for (let i = 0; i < 180; i++) {
        person.entity.body.setAngularVelocity(1.2); person.updateState(); p.updateState();
        const now = feet(); for (let k = 0; k < 2; k++) if (gap(now[k], last[k]) < .01) still++; last = now;
    }
    turned = person.entity.rotation - start;
    assert.ok(turned > 3, `it turned round (${turned.toFixed(2)} rad)`);
    assert.ok(still / 360 > .5, `on the spot each foot holds still most of the time (${(still / 360).toFixed(2)}) and steps the rest`);
    const goals = person.rig.getIkGoals();
    assert.ok(Object.keys(goals).every(goal => goal.startsWith('plant_')) && Object.values(goals).every(goal => goal.solver === 'plant'), 'the holds are plant goals on the legs');
});

test('walking, each hand swings about as far forward of its shoulder as behind it, in a straight line', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0 });
    let back = 0, ahead = 0, aside = 0;
    for (let i = 0; i < 240; i++) {
        person.entity.motor.setMovement([1, 0], { speed: 55 }); person.updateState(); p.updateState();
        if (i < 90) continue;
        const joints = p.rigs.getPose(person.entity, { relative_to: 'root' }).joints;
        for (const side of ['l', 'r']) { const d = joints['hand_' + side].position[0] - joints['shoulder_' + side].position[0]; back = Math.max(back, -d); ahead = Math.max(ahead, d); aside = Math.max(aside, Math.abs(joints['hand_' + side].position[1] - joints['shoulder_' + side].position[1])); }
    }
    assert.ok(Math.abs(ahead - back) < .15 * back, `forward ${ahead.toFixed(1)} against back ${back.toFixed(1)}`);
    assert.ok(aside < .1 * (ahead + back), `each hand keeps to its shoulder's line (${aside.toFixed(1)} px aside over a ${(ahead + back).toFixed(1)} px swing)`);
});

test('walking, the hips turn with the forward leg and the shoulders the other way, each body by its own numbers', () => {
    const twist = body => {
        const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0, body });
        let hips = 0, shoulders = 0, opposite = 0;
        for (let i = 0; i < 240; i++) {
            person.entity.motor.setMovement([1, 0], { speed: 55 }); person.updateState(); p.updateState();
            if (i < 90) continue;
            const j = p.rigs.getPose(person.entity, { relative_to: 'root' }).joints, turn = (a, b) => Math.atan2(j[b].position[0] - j[a].position[0], j[a].position[1] - j[b].position[1]);   // the left side ahead of the right is positive
            const hip = turn('hip_r', 'hip_l'), shoulder = turn('shoulder_r', 'shoulder_l'), lead = j.foot_l.position[0] - j.foot_r.position[0];
            hips = Math.max(hips, Math.abs(hip)); shoulders = Math.max(shoulders, Math.abs(shoulder));
            if (Math.abs(lead) > 20) opposite += Math.sign(hip) === Math.sign(lead) && Math.sign(shoulder) === -Math.sign(lead) ? 1 : -1;
        }
        return { hips, shoulders, opposite };
    };
    const her = twist('engine:body_female'), him = twist('engine:body_male');
    assert.ok(her.opposite > 0 && him.opposite > 0, 'the hip goes forward with its leg, the shoulder on that side back');
    assert.ok(her.hips > him.hips && her.shoulders < him.shoulders, `hers: hips ${her.hips.toFixed(3)}, shoulders ${her.shoulders.toFixed(3)}; his: hips ${him.hips.toFixed(3)}, shoulders ${him.shoulders.toFixed(3)}`);
});

test('steering: she turns round at her turn speed with her shoulders leading, and stepping sideways her arms swing out to the side', () => {
    const p = world(), her = new humanoid(p, { position: [0, 0], rotation: 0 }), dt = p.config.fixed_step;
    assert.equal(her.turn_speed, 7, 'the locomotion\'s steer.turn_speed');
    const go = (n, direction, face = null, each = () => {}) => { for (let i = 0; i < n; i++) {
        her.entity.motor.setMovement(direction, { speed: 55, face_movement: !face, turn_speed: her.turn_speed });
        if (face) her.entity.motor.lookInDirection(face, { turn_speed: 60 }); else if (her.entity.motor.facing) her.entity.motor.clearFacing();
        her.updateState(); p.updateState(); each(i); } };
    go(90, [1, 0]);
    // turning round: never faster than 7 rad/s, and the torso turns ahead into the turn while it does
    let before = her.entity.rotation, fastest = 0, lead = 0;
    go(24, [-1, 0], null, () => { const r = her.entity.rotation; fastest = Math.max(fastest, Math.abs(Math.atan2(Math.sin(r - before), Math.cos(r - before))) / dt); before = r;
        lead = Math.max(lead, Math.abs(her.rig.getPose().torso.rotation)); });
    assert.ok(fastest <= 7 + 1e-9, `turns at most 7 rad/s (${fastest.toFixed(2)})`);
    assert.ok(lead > .2, `the shoulders lead the turn (${lead.toFixed(2)} rad)`);
    go(60, [-1, 0]); assert.ok(Math.abs(Math.abs(her.entity.rotation) - Math.PI) < 1e-6, 'and finishes facing the way she walks');
    assert.ok(Math.abs(her.rig.getPose().torso.rotation) < .12, 'the lead settles once she walks straight');
    // the hand's swing along the body, walking and then stepping sideways while facing the same way
    const swing = (direction, face) => { const xs = []; go(150, direction, face, i => { if (i >= 60) xs.push(p.rigs.getPose(her.entity, { relative_to: 'root' }).joints.hand_l.position[0]); }); return Math.max(...xs) - Math.min(...xs); };
    const forward = swing([-1, 0], null), sideways = swing([0, 1], [-1, 0]);
    assert.ok(sideways < forward * .45, `sideways the arms swing less forward and back (${sideways.toFixed(1)} against ${forward.toFixed(1)})`);
    // and out to the side instead, each hand out from where it hangs and never in past it (across the waist)
    const across = []; go(120, [0, 1], [-1, 0], i => { if (i >= 40) across.push(p.rigs.getPose(her.entity, { relative_to: 'root' }).joints.hand_l.position[1]); });
    const hang = p.rigs.getPose(her.entity, { relative_to: 'root' }).joints.shoulder_l.position[1];
    assert.ok(Math.max(...across) - Math.min(...across) > 6, `the left hand swings out and back (${(Math.max(...across) - Math.min(...across)).toFixed(1)} px)`);
    assert.ok(Math.max(...across) <= hang + .5, `and never in past its shoulder (${Math.max(...across).toFixed(1)} against ${hang.toFixed(1)})`);
    // a save keeps the layers
    const copy = world(); copy.loadPhysicsState(p.savePhysicsState());
    const again = new humanoid(copy, { entity: copy.elements.fetchEntity(her.entity.entity_id) }); again.updateState();
});

test('a stance: standing still the feet step into it one at a time, walking it fades out, and given null they step back', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100], rotation: 0 });
    const at = { l: [6, -6], r: [-7, 7] };
    // a wide stance: the hips turned, the left foot ahead, the right behind (fitted angles for the default body)
    person.rig.addClip({ clip_id: 'test_stance', duration: 1, tracks: Object.entries({ pelvis: { rotation: .45, position: [-1.5, 0] }, hip_l: { rotation: -.667, pitch: -1.325 }, knee_l: { pitch: -.25 }, foot_l: { pitch: 1.575, rotation: .067 }, hip_r: { rotation: -1.046, pitch: -1.538 }, knee_r: { pitch: -.25 }, foot_r: { pitch: 1.788, rotation: 1.346 } }).flatMap(([joint, channels]) => Object.entries(channels).map(([channel, value]) => ({ joint, channel, keys: [{ time: 0, value }] }))) });
    const feet = () => { const j = p.rigs.getPose(person.entity, { relative_to: 'root' }).joints; return { l: j.foot_l.position, r: j.foot_r.position }; };
    steps(p, person, 60);
    const rest = feet(), moved = [];
    assert.throws(() => person.stand('no_such_clip'), /Unknown stance/);
    person.stand('test_stance'); assert.equal(person.stance, 'test_stance');
    for (let i = 0; i < 60; i++) { steps(p, person, 1); const now = feet(); moved.push(['l', 'r'].map(s => gap(now[s], rest[s]) > .5)); }
    const first = moved.findIndex(([l]) => l), second = moved.findIndex(([, r]) => r);
    assert.ok(first > 0 && second > first + 5, `the left foot steps first (step ${first}), the right after it (step ${second})`);
    const stood = feet();
    for (const s of ['l', 'r']) assert.ok(gap(stood[s], at[s]) < 1.5, `the ${s} foot stands in the stance (${stood[s].map(v => v.toFixed(1))})`);
    person.entity.motor.setMovement([1, 0], { speed: 70 }); steps(p, person, 40);
    assert.equal(person.rig.getClock('stance'), null, 'walking, the stance fades out');
    person.entity.motor.setMovement([0, 0]); steps(p, person, 90);
    assert.ok(gap(feet().l, stood.l) < 1.5 && gap(feet().r, stood.r) < 1.5, 'stopping again, it stands back in it');
    person.stand(null); steps(p, person, 90);
    assert.ok(gap(feet().l, rest.l) < .5 && gap(feet().r, rest.r) < .5 && person.rig.getClock('stance') === null, 'given null, the feet step back to rest');
});

test('out of sight its rig rests: its feet let go, its clips wait, and back in sight it plants again', () => {
    const p = world(), person = new humanoid(p, { position: [100, 100], name: 'test' });
    steps(p, person, 30);
    const planted = () => Object.keys(person.rig.getIkGoals()).filter(goal => goal.startsWith('plant_'));
    assert.equal(planted().length, 2, 'standing, both feet hold');
    p.rigs.setView({ left: 1000, top: 1000, right: 1200, bottom: 1200 });
    const clock = person.rig.getClock().time;
    steps(p, person, 30);
    assert.deepEqual(planted(), [], 'resting, its feet let go');
    assert.equal(person.rig.getClock().time, clock, 'and its clip waits');
    p.rigs.setView({ left: 0, top: 0, right: 200, bottom: 200 });
    steps(p, person, 30);
    assert.equal(planted().length, 2, 'back in sight, it stands on both feet again');
    assert.ok(person.rig.getClock().time > clock, 'and its clip runs on');
});

test('it performs a whole-body clip over its own layers, its feet free, on a clock the caller keeps, and fades it out', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] });
    // a spin on the spot through the root joint, with a kick of the right leg: a dance any game could hand it
    person.rig.addClip({ clip_id: 'spin', duration: 2, tracks: [
        { joint: 'root', channel: 'rotation', keys: [{ time: 0, value: 0 }, { time: .5, value: 1.5708 }, { time: 1, value: 3.1416 }, { time: 1.5, value: 4.7124 }, { time: 2, value: 6.2832 }] },
        { joint: 'hip_r', channel: 'pitch', keys: [{ time: 0, value: -1.5708 }, { time: 1, value: -.6 }, { time: 2, value: -1.5708 }] }
    ] });
    steps(p, person, 40);
    assert.ok(person.rig.getIkGoals().plant_foot_r, 'standing, its feet are planted');
    person.perform('spin', { time: .5, fade: 0 });
    steps(p, person, 1);
    assert.equal(person.performance, 'spin');
    assert.equal(person.rig.getIkGoals().plant_foot_r, undefined, 'performing, its feet are free');
    assert.deepEqual(person.rig.getState().layers.perform.mask.sort(), ['hip_r', 'root']);
    // the caller's clock: handed a time each step, it plays there
    person.perform('spin', { time: 1 }); steps(p, person, 1);
    assert.ok(Math.abs(person.rig.getClock('perform').time - (1 + 1 / 60)) < 1e-9);
    const torso = person.rig.getJoint('torso').rotation;
    assert.ok(Math.abs(Math.abs(torso) - Math.PI) < .15, `half way round, the whole body faces back (${torso})`);
    const foot = person.rig.getJoint('foot_r').position, rest = person.rig.getJoint('foot_l').position;
    assert.ok(gap(foot, [0, 0]) > gap(rest, [0, 0]) + 10, 'the kick carries the foot out, unheld');
    assert.equal(person.rig.getState().layers.perform.order, -5, 'over its own layers, under a game layer at 0');
    assert.throws(() => person.perform('nothing'), /Unknown performance clip/);
    person.stopPerforming({ fade: .2 });
    steps(p, person, 6);
    assert.equal(person.performance, 'spin', 'fading out');
    assert.ok(person.rig.getState().layers.perform.weight < 1);
    steps(p, person, 20);
    assert.equal(person.performance, null);
    assert.equal(person.rig.getState().layers.perform, undefined);
    steps(p, person, 30);
    assert.ok(person.rig.getIkGoals().plant_foot_r, 'its feet plant again where they are');
});
