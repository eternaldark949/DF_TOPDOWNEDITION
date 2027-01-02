// ===== LV0 BASEMENT =====
// Off-screen cosmetic cloth, contact pass reuse and waking at the owner's live pose.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem, BODY_GROUP } from '../index.mjs';

const away = { left: 100, top: 100, right: 200, bottom: 200 };
const mesh = { points: [[0, 0], [4, 0], [8, 0]], anchors: [0], edges: [[0, 1], [1, 2]], wind: [0, 1] };
function scene(options = {}) {
    const p = new physicsSystem();
    const owner = p.createEntity({ kind: 'character', position: [0, 0] });
    p.rigs.createRig(owner, { definition: { rig_id: 'actor', joints: [{ name: 'root' }, { name: 'head', parent: 'root', position: [2, 0] }] } });
    const id = p.createCloth({ owner, joint: 'head', ...mesh, ...options });
    return { p, owner, id };
}

test('off-screen cloth rests, survives a save, then follows a teleport with no stretch in the blend', () => {
    const { p, id } = scene();
    p.rigs.setView(away);
    for (let i = 0; i < 10; i++) p.updateState();
    assert.equal(p.isClothResting(id), true);
    assert.equal(p.getStatistics().active_movers, 1);
    const saved = p.savePhysicsState();
    assert.ok(saved.particles.cloths[0].resting);
    p.loadPhysicsState(saved);
    p.rigs.setView(away);
    const owner = saved.particles.cloths[0].owner_id;
    // Carried whole while away: every blend draws it at the owner's new place.
    p.updateBody(owner, { position: [1000, 1000] });
    p.updateState();
    assert.equal(p.isClothResting(id), true);
    for (const blend of [0, .5, 1]) assert.ok(Math.hypot(p.getClothState(id, [], blend)[0].position[0] - 1002, p.getClothState(id, [], blend)[0].position[1] - 1000) < .01);
    // Into view, turned: it wakes there, and no blend spans the jump.
    p.updateBody(owner, { position: [150, 140], rotation: Math.PI / 2 });
    p.updateState();
    assert.equal(p.isClothResting(id), false);
    for (const blend of [0, .5, 1]) {
        const [base, , tip] = p.getClothState(id, [], blend);
        assert.ok(Math.hypot(base.position[0] - 150, base.position[1] - 142) < .01);
        assert.ok(Math.hypot(tip.position[0] - 150, tip.position[1] - 150) < .1);
    }
    p.updateState();
    // A cloth that never collides is plain points, not movers: only its owner moves in the world.
    assert.equal(p.getStatistics().active_movers, 1);
});

test('a resting cloth blends with its walking owner and goes when its owner does', () => {
    const { p, owner, id } = scene({ wind: [0, 0] });
    p.rigs.setView(away);
    for (let i = 0; i < 10; i++) p.updateState();
    assert.equal(p.isClothResting(id), true);
    p.updateBody(owner, { linear_velocity: [30, 0] });
    p.updateState();
    const [before] = p.getClothState(id, [], 0), [after] = p.getClothState(id, [], 1), [mid] = p.getClothState(id, [], .5);
    assert.ok(after.position[0] > before.position[0]);
    assert.ok(Math.abs(mid.position[0] - (before.position[0] + after.position[0]) / 2) < 1e-9);
    assert.equal(p.isClothResting(id), true);
    p.removeBody(owner);
    p.updateState();
    assert.equal(p.getStatistics().constraints, 0);
});

test('visible cloth matches always-active cloth, and plain cloth leaves the grid and collision pairs alone', () => {
    const a = scene(), b = scene({ rest: false });
    a.p.rigs.setView({ left: -20, top: -20, right: 20, bottom: 20 });
    a.p.updateState(); b.p.updateState();
    const start = a.p.getStatistics();
    for (let i = 0; i < 30; i++) {
        a.p.updateState(); b.p.updateState();
        assert.deepEqual(a.p.getClothState(a.id), b.p.getClothState(b.id));
    }
    const end = a.p.getStatistics();
    assert.equal(end.broadphase_builds, start.broadphase_builds);
    assert.equal(end.broadphase_reuses - start.broadphase_reuses, 60);
    assert.equal(end.spatial.updates, start.spatial.updates);
});

test('a zero mask keeps the grid current and enabling collisions invalidates cached pairs', () => {
    const p = new physicsSystem();
    const ball = { collision_shape: { shape_type: 'circle', radius: 2 } };
    const a = p.createBody({ ...ball, position: [30, 0], collision_mask: 0, ghost: true });
    p.createBody({ ...ball, physics_type: 'static', position: [0, 0] });
    let hits = 0;
    p.on('contactBegin', () => hits++);
    p.updateState();
    const start = p.getStatistics();
    a.setPosition([0, 0]);
    p.updateState();
    assert.equal(p.getStatistics().broadphase_builds, start.broadphase_builds);
    assert.equal(hits, 0);
    p.updateBody(a, { collision_mask: BODY_GROUP.ALL });
    p.updateState();
    assert.equal(hits, 1);
});

test('a joint can create a new contact after a clear first collision pass', () => {
    const p = new physicsSystem();
    const shape = { shape_type: 'circle', radius: 1 };
    const body = p.createBody({ position: [0, 0], collision_shape: shape });
    p.createBody({ position: [5, 0], physics_type: 'static', ghost: true, collision_shape: shape });
    p.createConstraint({ body_a: body, world_target: [5, 0], rest_length: 0 });
    let hits = 0;
    p.on('contactBegin', () => hits++);
    p.updateState();
    assert.equal(hits, 1);
});

test('put somewhere else at once, a body takes its awake hair along as it hangs: nothing swings, nothing streaks', () => {
    for (const collide of [false, true]) for (const put of [(p, o, at, r) => p.updateBody(o, { position: at, rotation: r, linear_velocity: [0, 0] }), (p, o, at, r) => { o.body.setRotation(r); o.moveTo(at); }]) {
        const { p, owner, id } = scene({ wind: [0, 0], fall: [-200, 0], collide });
        owner.body.setLinearVelocity([90, 0]);
        for (let i = 0; i < 30; i++) p.updateState();
        const reach = () => Math.max(...p.getClothState(id).map(v => Math.hypot(v.position[0] - owner.position[0], v.position[1] - owner.position[1]))), before = reach();
        put(p, owner, [9000, -4000], Math.PI / 2);
        for (let i = 0; i < 20; i++) {
            p.updateState();
            assert.ok(reach() < before + 4, `it stays on its owner (${reach()})`);
            for (const blend of [0, .5]) for (const v of p.getClothState(id, [], blend)) assert.ok(Math.hypot(v.position[0] - 9000, v.position[1] + 4000) < 60, 'no blend spans the jump');
        }
    }
});

test('a hop too short to be a teleport is trailed by the hair, as a step is', () => {
    const { p, owner, id } = scene({ wind: [0, 0] }); for (let i = 0; i < 5; i++) p.updateState();
    const tip = p.getClothState(id)[2].position[0]; owner.moveTo([20, 0]); p.commitCommands();
    assert.ok(p.getClothState(id)[2].position[0] - tip < 20);
});

test('put somewhere else at once, a body takes its physical chains along: a ponytail is not dragged over from the old map', () => {
    for (const put of [(p, o, at, r) => p.updateBody(o, { position: at, rotation: r, linear_velocity: [0, 0] }), (p, o, at, r) => { o.body.setRotation(r); o.moveTo(at); }]) for (const still of [false, true]) {
        const p = new physicsSystem(), owner = p.createEntity({ kind: 'character', position: [0, 0] });
        p.rigs.createRig(owner, { definition: { rig_id: 'actor', joints: [{ name: 'root' }, { name: 't0', parent: 'root', position: [-8, 0] }, { name: 't1', parent: 't0', position: [-8, 0] }, { name: 't2', parent: 't1', position: [-8, 0] }] } });
        p.rigs.createPhysicalChain(owner, { chain_id: 'tail', joints: ['t0', 't1', 't2'], reaction: false });
        if (!still) owner.body.setLinearVelocity([90, 0]);
        for (let i = 0; i < 60; i++) p.updateState();
        put(p, owner, [9000, -4000], Math.PI / 2);
        const segments = p.rigs.getPhysicalChains(owner)[0].segments;
        for (let i = 0; i < 30; i++) {
            p.updateState();
            for (const id of segments) for (const blend of [0, .5, 1]) { const at = p.fetchBody(id).getRenderState(blend).position; assert.ok(Math.hypot(at[0] - 9000, at[1] + 4000) < 30, `on her (${at})`); }
        }
    }
});
