// ===== LV3 PENTHOUSE =====
// The humanoid wears garments: Directory `garment` resources whose parts stand in for its own. Engine data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../basement/physics/index.mjs';
import { createEngineRegistry } from '../../directory/index.mjs';
import { humanoid } from '../index.mjs';
import { drawComponents } from '../../basement/rendering/index.mjs';

const limb = (name, joint, fill) => ({ name, joint, layers: [{ layer: 0, height: '-4 cm', thickness: '8 cm', steps: [{ shape: 'limb', from: [0, 0], to: [14, 0], radii: [3.8, 3.6, 2.75], belly_at: 0.35, fill }] }] });
const closet = {
    library_id: 'closet',
    resources: {
        sleeves: { kind: 'garment', slot: 'top', components: [limb('upper_arm_l', 'shoulder_l', '$top'), limb('upper_arm_r', 'shoulder_r', '$top')], values: { top: '#202040' } },
        vest: { kind: 'garment', slot: 'top', components: [{ name: 'torso', joint: 'torso', layers: [{ layer: 0, height: '-30 cm', thickness: '52 cm', steps: [{ shape: 'ellipse', radius_x: 7, radius_y: 12, fill: '$top' }] }] }], values: { top: '#604020' } },
        boots: { kind: 'garment', slot: 'shoes', components: [limb('foot_l', 'foot_l', '$shoes'), limb('foot_r', 'foot_r', '$shoes')] },
        scarf: { kind: 'garment', slot: 'neck', components: [limb('scarf', 'torso', '$scarf')], values: { scarf: '#aa2030' }, chain: { chain_id: 'scarf', joints: ['shoulder_l', 'elbow_l', 'hand_l'], radius: 1, mass: 0.05 } },
        tail: { kind: 'garment', slot: 'hair', components: [limb('tail', 'tail_0', '$hair')] },
        // a hood: a part of its own over the head, hiding the hair's crown
        hood: { kind: 'garment', slot: 'hat', components: [limb('hood', 'head', '$hat')], values: { hat: '#222222' }, hides: ['crown'] },
        // a train: two columns of cloth trailing 20 px behind the hips, drawn through the cloth
        train: { kind: 'garment', slot: 'bottom', values: { bottom: '#eeeeee' },
            components: [{ name: 'train', joint: 'pelvis', layers: [{ layer: 0, height: '-92 cm', thickness: '1 cm', steps: [
                { shape: 'polygon', points: [[-6, -4], [-6, 4], [-26, 4], [-26, -4]], mesh: { name: 'train', vertices: [0, 1, 3, 2] }, fill: '$bottom' }] }] }],
            cloth: { name: 'train', points: [[-6, -4], [-6, 4], [-26, -4], [-26, 4]], edges: [[0, 2], [1, 3], [2, 3], [0, 3], [1, 2]], anchors: [0, 1], settle: 5, slack: true, damping: 4, mass: 0.04 } },
        // hair on the head: a strand of cloth riding the head joint, a curl on its vertex, a plait between two, a fibre beside it
        locks: { kind: 'garment', slot: 'hair', values: { hair: '#302010' },
            components: [{ name: 'locks', joint: 'head', layers: [{ layer: 0, height: '-3 cm', thickness: '6 cm', steps: [
                { shape: 'ellipse', x: -8, y: 0, radius_x: 2, radius_y: 2, fill: '$hair', mesh: { name: 'locks', vertices: [1] } },
                { shape: 'group', x: -10, y: 0, rotation: Math.PI, mesh: { name: 'locks', vertices: [1, 2] }, steps: [{ shape: 'ellipse', radius_x: 2, radius_y: 1, rotation: .5, fill: '$hair' }] },
                { shape: 'line', points: [[-4, 0], [-8, 0], [-12, 0]], offset: [1, 0.5], stroke: '$hair', mesh: { name: 'locks', vertices: [0, 1, 2] } }] }] }],
            cloth: { name: 'locks', joint: 'head', points: [[-4, 0], [-8, 0], [-12, 0]], edges: [[0, 1], [1, 2]], anchors: [0], settle: 200, damping: 8, mass: 0.02 } },
        // the same, drawn where the test puts its cloth's points: what the live steps must match
        locks_placed: { kind: 'garment', slot: 'hair', values: { hair: '#302010' },
            components: [{ name: 'locks', joint: 'head', layers: [{ layer: 0, height: '-3 cm', thickness: '6 cm', steps: [
                { shape: 'ellipse', x: -7, y: 3, radius_x: 2, radius_y: 2, fill: '$hair' },
                { shape: 'group', x: -7, y: 5, rotation: Math.PI / 2, steps: [{ shape: 'ellipse', radius_x: 2, radius_y: 1, rotation: .5, fill: '$hair' }] },
                { shape: 'line', points: [[-4, 0], [-7, 3], [-7, 7]], offset: [1, 0.5], stroke: '$hair' }] }] }] },
        walled_train: { kind: 'garment', slot: 'bottom', components: [{ name: 'train', joint: 'pelvis', layers: [{ layer: 0, height: '-92 cm', thickness: '1 cm', steps: [{ shape: 'circle', radius: 1 }] }] }],
            cloth: { name: 'train', points: [[-6, -4], [-6, 4], [-26, -4], [-26, 4]], edges: [[0, 2], [1, 3], [2, 3]], anchors: [0, 1], settle: 5, slack: true, damping: 4, mass: 0.04, radius: 1, collide: true } }
    }
};
const world = () => new physicsSystem({ asset_library: createEngineRegistry({ libraries: [closet] }) });
const parts = person => Object.fromEntries(person.entity.get('components').map(c => [c.name, c]));
const steps = (p, person, n) => { for (let i = 0; i < n; i++) { person.updateState(); p.updateState(); } };
const walk = (p, person, n, speed, turn = 0) => { for (let i = 0; i < n; i++) { const r = person.entity.rotation; person.entity.body.setLinearVelocity([Math.cos(r) * speed, Math.sin(r) * speed]); person.entity.body.setAngularVelocity(turn); person.updateState(); p.updateState(); } };
// a point of the train in the body's own frame (+x ahead, +y to its left)
const behind = (p, person, i) => { const id = p.findCloth(person.entity, 'train'), [x, y] = p.getClothState(id)[i].position, [ex, ey] = person.entity.position, r = person.entity.rotation;
    return [(x - ex) * Math.cos(r) + (y - ey) * Math.sin(r), -(x - ex) * Math.sin(r) + (y - ey) * Math.cos(r)]; };

test('changing clothes keeps held and stowed objects on their rig anchors', () => {
    const p = world(), person = new humanoid(p, { position: [100, 80], rotation: .4 });
    const { entity } = person;
    const anchors = ['hand_r', 'back'];
    const carried = anchors.map(rig_anchor => {
        const item = p.elements.createEntity({ kind: 'prop' });
        entity.attach(item, { rig_anchor, at: [2, 1], rotation: .3 });
        return item;
    });
    const state = () => carried.map(item => ({
        mount: p.getAttachmentState(item), pose: item.getRenderState(1)
    }));
    const before = state();
    for (const change of [() => person.wear('closet:sleeves'), () => person.wear('closet:vest'), () => person.takeOff('top')]) {
        change();
        assert.deepEqual(state(), before);
    }
});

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

test('a garment hides the parts it names while it is worn, whoever brought them, and they come back when it comes off', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }), own = parts(person);
    assert.ok(own.crown, 'the body\'s own hair is its crown');
    person.wear('closet:hood');
    assert.equal(parts(person).crown, undefined, 'the hood hides it');
    assert.ok(parts(person).hood && parts(person).head, 'and keeps the head');
    person.takeOff('hat');
    assert.deepEqual(parts(person), own, 'off again: the crown is back');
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

test('a garment with a cloth trails it behind the body: it drags on a walk, swings out on a turn, settles when they stop, and goes when it comes off', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }).wear('closet:train'), id = p.findCloth(person.entity, 'train');
    assert.notEqual(id, null, 'the train is a cloth the body carries, by its name');
    walk(p, person, 90, 70);
    const tail = behind(p, person, 2);
    assert.ok(tail[0] < -20, `walking, it trails behind (${tail[0].toFixed(1)})`);
    walk(p, person, 30, 70, -2);
    const swung = behind(p, person, 2)[1] + 4;
    assert.ok(Math.abs(swung) > 3, `turning, it swings out to the side, lagging the turn (${swung.toFixed(1)})`);
    walk(p, person, 240, 0);
    const back = behind(p, person, 2);
    assert.ok(Math.hypot(back[0] + 26, back[1] + 4) < 1.5, `stopped, it lies back where it rests (${back.map(v => v.toFixed(1))})`);
    person.takeOff('bottom');
    assert.equal(p.findCloth(person.entity, 'train'), null); assert.equal(p.getStatistics().constraints, 0);
});

test('a person dressed while the world hands out its events (a death in a hit, the next to come in) wears its cloths too, on its joints as well, and grows with them', () => {
    // made in a contact's handler, the body joins the world only once the events are handed out: its cloth waits for it
    const p = world();
    p.createBody({ position: [0, 0], collision_shape: { shape_type: 'circle', radius: 5 } });
    p.createBody({ position: [4, 0], collision_shape: { shape_type: 'circle', radius: 5 } });
    let made = null, error = null;
    p.on('contactBegin', () => { if (made || error) return; try { made = new humanoid(p, { position: [100, 0] }).wear('closet:train').wear('closet:locks').wear('closet:scarf'); made.entity.scaleTo(1.5); } catch (e) { error = e; } });
    p.updateState();
    assert.equal(error, null, `dressed in the handler (${error?.message})`);
    assert.ok(made, 'a contact was handed out');
    steps(p, made, 2);
    assert.notEqual(p.findCloth(made.entity, 'train'), null, 'its train is a cloth it carries');
    assert.notEqual(p.findCloth(made.entity, 'locks'), null, 'and its hair, a cloth on its head joint');
    walk(p, made, 60, 70);
    assert.ok(behind(p, made, 2)[0] < -20, 'and trails behind it on a walk');
});

test('a train that collides piles against a wall it backs up to, and grows with its person', () => {
    const p = world(), garment = p.elements.asset_library.getResource('closet:train');
    const person = new humanoid(p, { position: [0, -60], rotation: -Math.PI / 2 }).wear('closet:walled_train'), id = p.findCloth(person.entity, 'train');
    p.elements.createEntity({ kind: 'static', position: [0, 40], collision_shape: { shape_type: 'box', dimensions: [200, 20] } });   // its face at y = 30
    for (let k = 0; k < 240; k++) { if (k < 120) person.entity.body.setPosition([0, -60 + (k + 1) * 70 / 120]); person.updateState(); p.updateState(); }
    const deepest = Math.max(...p.getClothState(id).map(s => s.position[1]));
    assert.ok(deepest < 30, `its train stops at the wall (${deepest.toFixed(2)})`);
    assert.ok(garment.cloth.collide === undefined, 'a cloth collides only when it says so');
    const grown = world(), big = new humanoid(grown, { position: [0, 0] }).wear('closet:train'); steps(grown, big, 2);
    big.entity.scaleTo(2); steps(grown, big, 240);
    const tail = behind(grown, big, 2);
    assert.ok(Math.hypot(tail[0] + 52, tail[1] + 8) < 2, `scaled twice as big, its train lies twice as far back (${tail.map(v => v.toFixed(1))})`);
});

test('a cloth step draws through the cloth where it lies, and its own rest points where there is none', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }).wear('closet:train'), id = p.findCloth(person.entity, 'train');
    walk(p, person, 40, 70, 1.5);
    const pose = p.rigs.getPose(person.entity, { world_space: true }).joints, joints = name => pose[name];
    const corners = part => part.packets[0].commands ?? part.packets[0];
    const live = drawComponents(person.entity, p.elements.asset_library, 1, { joints, meshes: name => name === 'train' ? p.getClothState(id).map(s => s.position) : null }).find(part => part.component === 'train');
    const rest = drawComponents(person.entity, p.elements.asset_library, 1, { joints }).find(part => part.component === 'train');
    assert.notDeepEqual(corners(live), corners(rest), 'the swinging train draws where the cloth is, not at rest');
    assert.throws(() => drawComponents(person.entity, p.elements.asset_library, 1, { joints, meshes: () => [[0, 0]] }), /no vertex/);
});

test('a saved person comes back dressed, and can change again', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }).setLook({ skin: '#4a2c1d' }).wear('closet:vest').wear('closet:scarf');
    steps(p, person, 5);
    const copy = world(); copy.loadPhysicsState(p.savePhysicsState());
    const again = new humanoid(copy, { entity: copy.elements.fetchEntity(person.entity.entity_id) });
    assert.deepEqual(again.wearing, { top: 'closet:vest', neck: 'closet:scarf' });
    assert.deepEqual(parts(again), parts(person));
    assert.equal(copy.rigs.getPhysicalChains(again.entity).length, 1, 'its scarf still swings');
    again.wear('closet:train'); steps(copy, again, 3);
    const third = world(); third.loadPhysicsState(copy.savePhysicsState());
    const trained = new humanoid(third, { entity: third.elements.fetchEntity(person.entity.entity_id) });
    assert.notEqual(third.findCloth(trained.entity, 'train'), null, 'a saved train comes back, once');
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

test('hair rides the head: its cloth turns with the head, a curl sits on its vertex, a plait lies between two, and a fibre runs beside its lock', () => {
    const p = world(), person = new humanoid(p, { position: [0, 0] }).wear('closet:locks'), id = p.findCloth(person.entity, 'locks');
    steps(p, person, 30);
    const pose = p.rigs.getPose(person.entity, { world_space: true }).joints, head = pose.head, joints = name => pose[name];
    const [x, y] = p.getClothState(id)[0].position, [a, b] = [Math.cos(head.rotation), Math.sin(head.rotation)];
    assert.ok(Math.hypot(x - (head.position[0] - 4 * a * head.scale[0]), y - (head.position[1] - 4 * b * head.scale[0])) < .05, 'its root is on the head');
    // live points chosen in the head's own frame, so each step is drawn where it says
    const on = ([u, v]) => { const m = head.matrix; return [m[0] * u + m[2] * v + m[4], m[1] * u + m[3] * v + m[5]]; };
    const draw = points => drawComponents(person.entity, p.elements.asset_library, 1, { joints, meshes: name => name === 'locks' ? points.map(on) : null }).find(part => part.component === 'locks').packets;
    const placed = draw([[-4, 0], [-7, 3], [-7, 7]]);
    person.wear('closet:locks_placed');
    const expected = drawComponents(person.entity, p.elements.asset_library, 1, { joints }).find(part => part.component === 'locks').packets;
    const near = (u, v) => { if (typeof u === 'number') return assert.ok(Math.abs(u - v) < 1e-9, `${u} != ${v}`); if (u && typeof u === 'object') for (const k of Object.keys(u)) near(u[k], v[k]); else assert.equal(u, v); };
    near(placed, expected);
});

test('a humanoid resting out of view rests its garments, cosmetic or colliding, and wakes them in view', () => {
    for (const garment of ['train', 'walled_train']) {
        const p = world(), person = new humanoid(p, { position: [0, 0] }).wear('closet:' + garment);
        p.rigs.setView({ left: 200, top: 200, right: 400, bottom: 400 });
        steps(p, person, 2);
        assert.equal(p.rigs.isResting(person.entity), true);
        const cloth = () => p.savePhysicsState().particles.cloths.find(c => c.name === 'train');
        assert.equal(!!cloth().resting, true);
        // In view, a still garment may stay at rest; once its wearer walks, it hangs and swings again.
        p.rigs.setView(null);
        walk(p, person, 2, 40);
        assert.ok(!cloth().resting);
    }
});
