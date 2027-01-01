// The Sanctum's wardens on the engine with the game's own data: they kneel until woken, then stagger their first
// bursts after a long telegraph and only fire with a line on her; Vesper's censer, Matins' hymn and Compline's hook
// come after a wind-up; the hook drags her and a flit breaks it; a fallen warden makes the others fire faster; the
// one left alone circle-strafes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { hazardField } from '../hazards.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [0, 0]) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat', 'wardrobe'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: at, data: { team: 'player', health: 1e5, max_health: 1e5 } }, { lifetime: 'session' });
    const hazards = hazardField({ engine, random: () => .5 });
    const forces = enemyForces({ engine, target: () => her, random: () => .5, hazards });
    const told = [], shots = []; forces.on('warden', ({ enemy, event, move }) => told.push(`${enemy.variant}:${event}${move ? ':' + move : ''}`)); forces.on('shot', s => shots.push(s));
    const run = (seconds, until = null) => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); if (until?.()) return true; } return false; };
    return { engine, registry, her, forces, hazards, run, told, shots };
}
const three = forces => ['vesper', 'matins', 'compline'].map((variant, slot) => forces.spawn('enemies:warden', [Math.cos(slot * 2.1) * 280, Math.sin(slot * 2.1) * 280], { variant, slot, dormant: true }));

test('they kneel until woken, then telegraph and open fire one after another', async () => {
    const { forces, run, shots, told, engine } = await arena(), wardens = three(forces);
    run(2); assert.equal(shots.length, 0, 'dormant, they hold');
    assert.ok(wardens.every(w => w.brain.state === 'dormant'));
    let telegraphed = false; engine.registerSystem('watch', { afterPhysics() { if (wardens.some(w => w.brain.telegraph) && !shots.length) telegraphed = true; } });
    forces.wake(.5);
    assert.ok(run(4, () => shots.length > 0)); assert.ok(telegraphed, 'a burst starts after a telegraph');
    assert.equal(told.filter(t => t.endsWith(':woke')).length, 3);
    run(2);
    const first = new Map(); for (const s of shots) if (!first.has(s.enemy.variant)) first.set(s.enemy.variant, shots.indexOf(s));
    assert.deepEqual([...first.keys()], ['vesper', 'matins', 'compline'], 'staggered by their slots');
    assert.ok(shots.every(s => s.round.get('damage') === 7));
    engine.dispose();
});

test('behind a wall she is safe from the guns; Matins sings through it and reveals her, and they open on her', async () => {
    const { engine, her, forces, run, shots, told } = await arena([0, 0]);
    engine.createEntity({ kind: 'static', position: [120, 0], collision_shape: { shape_type: 'box', dimensions: [20, 900] } }, { lifetime: 'session' });
    const matins = forces.spawn('enemies:warden', [300, 0], { variant: 'matins', rotation: Math.PI });
    // (pinned in place: this is about the wall, not the walk round it)
    engine.registerSystem('pin', { beforePhysics() { matins.entity.motor.suspendMovement(1); engine.basement.physics.updateBody(her, { position: [0, 0] }); } });
    run(3); assert.equal(shots.length, 0, 'no line, no burst');
    assert.ok(run(10, () => told.includes('matins:move:hymn')));
    assert.ok(run(2, () => her.get('revealed')), 'the hymn found her');
    assert.ok(run(2, () => shots.length > 0), 'revealed, it fires through her cover');
    engine.dispose();
});

test("Vesper's censer lands where she stands, and Compline's hook drags her until a flit breaks it", async () => {
    const { engine, her, forces, hazards, run, told } = await arena([0, 0]);
    const laid = []; hazards.on('laid', ({ hazard }) => laid.push(hazard.id));
    forces.spawn('enemies:warden', [300, 0], { variant: 'vesper', slot: 0 });
    assert.ok(run(10, () => laid.includes('combat:censer')), told.join());
    engine.dispose();

    const second = await arena([0, 0]), caught = [];
    second.hazards.on('caught', c => caught.push(c));
    const compline = second.forces.spawn('enemies:warden', [300, 0], { variant: 'compline' });
    assert.ok(second.run(12, () => caught.length > 0), second.told.join());
    const was = Math.hypot(second.her.position[0] - compline.entity.position[0], second.her.position[1] - compline.entity.position[1]);
    second.run(.25);
    const now = Math.hypot(second.her.position[0] - compline.entity.position[0], second.her.position[1] - compline.entity.position[1]);
    assert.ok(now < was - 30, `dragged: ${was.toFixed(0)} -> ${now.toFixed(0)}`);
    second.her.set('dodging', true); second.run(.1); second.her.set('dodging', false);
    assert.ok(second.hazards.list().every(h => h.state !== 'caught'), 'a flit broke the chain');
    second.engine.dispose();
});

test('a fallen warden makes the others fire faster; the one left alone circles her', async () => {
    const { engine, forces, run, told } = await arena(), wardens = three(forces);
    forces.wake(0); run(.5);
    engine.damage.damage(wardens[0].entity, { amount: 5000, grace: false });
    assert.deepEqual(told.filter(t => t.endsWith('enraged')).sort(), ['compline:enraged', 'matins:enraged']);
    engine.damage.damage(wardens[1].entity, { amount: 5000, grace: false });
    assert.equal(wardens[2].brain.rage, 2);
    run(2);
    const start = [...wardens[2].entity.position]; run(2);
    assert.ok(Math.hypot(wardens[2].entity.position[0] - start[0], wardens[2].entity.position[1] - start[1]) > 60, 'it keeps moving round her');
    engine.dispose();
});

test('their rounds reach her: held at their hip twice her height up, they come in at her shoulders and along their aim', async () => {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [0, 0], height_span: [1.7, 87.5], components: [{ name: 'body', layers: [{ layer: 0, height: 1.7, thickness: 85.8, solid: false, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: 10, radius_y: 10, fill: '#000000' }] }] }], data: { team: 'player', health: 1e5, max_health: 1e5 } }, { lifetime: 'session' });
    // (a body as tall as the game's: its gun's end 40 before it, 21 to its right and 97 up, as measured in the built game)
    const makeBody = (kind, at, rotation) => {
        const entity = engine.createEntity({ template: 'engine:character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: kind.radius } });
        return { entity, muzzle: () => entity.toWorld([40, 21]), muzzleElevation: () => 97, remove: () => entity.destroy() };
    };
    const forces = enemyForces({ engine, target: () => her, random: () => .5, makeBody }), shots = [];
    forces.on('shot', s => shots.push({ up: s.round.world_elevation, flash: s.elevation }));
    let hits = 0; engine.damage.on('hit', ({ target, kind }) => { if (target === her && kind === 'shot') hits++; });
    forces.spawn('enemies:warden', [280, 0], { variant: 'vesper', slot: 0, rotation: Math.PI });
    for (let i = 0; i < 360; i++) engine.updateState();
    assert.ok(shots.length >= 10);
    assert.ok(shots.every(s => s.up < 87.5 && s.flash === 97), 'the round under her height, its flash at the gun');
    assert.ok(hits >= shots.length * .5, `${hits} of ${shots.length} landed`);
    engine.dispose();
});

test("Vesper swings its censer round her: a wall of fire with one way out, its gun quiet while it winds up", async () => {
    const { engine, her, forces, hazards, run, told, shots } = await arena([0, 0]);
    const vesper = forces.spawn('enemies:warden', [0, -250], { variant: 'vesper', slot: 0, rotation: Math.PI / 2 }), arms = new Set();
    engine.registerSystem('watch', { afterPhysics() { if (vesper.brain.arms) arms.add(vesper.brain.arms); } });
    assert.ok(run(12, () => vesper.brain.winding?.kind === 'ash'), 'it winds up');
    const fired = shots.length; assert.ok(run(2, () => told.includes('vesper:move:ash'))); assert.equal(shots.length, fired, 'both hands on the chain');
    const wall = hazards.list().find(h => h.id === 'combat:ash_wall');
    assert.ok(wall && Math.hypot(wall.at[0] - her.position[0], wall.at[1] - her.position[1]) < 20, 'round where she stands');
    const way = Math.atan2(wall.at[1] - vesper.entity.position[1], wall.at[0] - vesper.entity.position[0]), off = Math.abs(Math.atan2(Math.sin(wall.angle - way), Math.cos(wall.angle - way)));
    assert.ok(off > 1 && off < 2.1, `the way out is to one side of her (${off.toFixed(2)})`);
    run(.3); assert.ok(arms.has('ash') && arms.has('ash_go'), [...arms].join());
    engine.dispose();
});

test('the three leave her a lull: all quiet at once again and again, and none fires again sooner than its reload', async () => {
    const { engine, run, shots, forces } = await arena([0, 0]), wardens = three(forces); forces.wake(0);
    let t = 0, last = null; const lulls = [], own = new Map(), rests = [];
    engine.registerSystem('clock', { afterPhysics(context, seconds) { t += seconds; } });
    forces.on('shot', ({ enemy }) => {
        if (last !== null && t - last > .5) lulls.push(t - last);
        const mine = own.get(enemy); if (mine !== undefined && t - mine > .5) rests.push(t - mine);
        last = t; own.set(enemy, t);
    });
    run(40);
    assert.ok(shots.length > 100 && wardens.every(w => own.has(w)));
    assert.ok(lulls.length >= 6, `${lulls.length} lulls in 40 s`); assert.ok(Math.min(...rests) > 2.5, `${Math.min(...rests).toFixed(2)} s`);
    engine.dispose();
});

test('Matins calls, and the answer comes home to where it called from, its gun quiet as it draws breath; its body plays both moves', async () => {
    const { engine, forces, hazards, run, told, shots, registry } = await arena([0, 0]), arms = new Set(), rings = new Set();
    const matins = forces.spawn('enemies:warden', [0, -300], { variant: 'matins', slot: 1, rotation: Math.PI / 2 });
    engine.registerSystem('watch', { afterPhysics() { if (matins.brain.arms) arms.add(matins.brain.arms); for (const h of hazards.list()) rings.add(h.id); } });
    assert.ok(run(20, () => matins.brain.winding?.kind === 'response')); const fired = shots.length;
    assert.ok(run(2, () => told.includes('matins:move:response'))); assert.equal(shots.length, fired);
    assert.equal(matins.brain.made.move, 'response'); run(.5);
    assert.deepEqual([...rings].sort(), ['combat:hymn', 'combat:response']);
    const clips = registry.getResource(matins.kind.warden.clips).clips.map(c => c.clip_id);
    for (const arm of ['hymn', 'hymn_go', 'response', 'response_go']) { assert.ok(arms.has(arm), arm); assert.ok(clips.includes('tell_' + arm), arm); }
    engine.dispose();
});

test('Compline stands and sweeps its chain across the floor before it, facing one way, its gun quiet; she flits over it', async () => {
    const { engine, her, forces, hazards, run, told, shots, registry } = await arena([0, 0]), arms = new Set();
    const compline = forces.spawn('enemies:warden', [0, -250], { variant: 'compline', slot: 2, rotation: Math.PI / 2 });
    engine.registerSystem('watch', { afterPhysics() { if (compline.brain.arms) arms.add(compline.brain.arms); } });
    assert.ok(run(20, () => compline.brain.winding?.kind === 'penance')); run(.7);
    const at = [...compline.entity.position], fired = shots.length;
    assert.ok(run(2, () => told.includes('compline:move:penance')));
    const sweep = hazards.list().find(h => h.id === 'combat:penance'), cuts = []; engine.damage.on('hit', ({ target, kind }) => { if (target === her && kind === 'blast') cuts.push(kind); });
    her.set('dodging', true); run(1.7);
    assert.deepEqual([shots.length, cuts.length], [fired, 0]); assert.ok(Math.hypot(compline.entity.position[0] - at[0], compline.entity.position[1] - at[1]) < 12, 'it stood');
    assert.ok(Math.abs(Math.atan2(Math.sin(compline.entity.rotation - sweep.angle), Math.cos(compline.entity.rotation - sweep.angle))) < .1, 'facing the middle of it');
    const way = sweep.side > 0 ? 'r' : 'l', clips = registry.getResource(compline.kind.warden.clips).clips.map(c => c.clip_id);
    assert.ok(arms.has(`penance_${way}`) && arms.has(`penance_${way}_go`), [...arms].join()); for (const w of ['r', 'l']) for (const end of ['', '_go']) assert.ok(clips.includes(`tell_penance_${w}${end}`));
    her.set('dodging', false); const moved = [...compline.entity.position]; run(2); assert.ok(Math.hypot(compline.entity.position[0] - moved[0], compline.entity.position[1] - moved[1]) > 20, 'then it moves again');
    engine.dispose();
});

test('Last Rites: the last of the three stands while the others\' light comes to it, then makes their moves too, weaker; a lone one from the start does not', async () => {
    const { engine, her, forces, hazards, run, told, shots, registry } = await arena([0, 0]), wardens = three(forces), R = registry.getResource('enemies:warden').warden.last_rites, laid = new Map(), arms = new Set();
    hazards.on('laid', ({ hazard }) => laid.set(hazard.id, hazard.power)); forces.wake(0); run(3);
    const fell = w => engine.damage.damage(w.entity, { amount: 1e6, grace: false }), [vesper, matins, compline] = wardens;
    fell(vesper); run(.5); assert.ok(!told.some(t => t.endsWith('last_rites')), 'two still stand');
    fell(compline); const fired = shots.length; run(.3);
    assert.ok(told.includes('matins:last_rites')); assert.equal(matins.brain.arms, 'rites');
    assert.deepEqual(matins.brain.rites.fallen.map(f => [f.variant, f.at.length]), [['vesper', 2], ['compline', 2]]);
    run(R.stand - .4); assert.equal(shots.length, fired, 'it holds its fire for them'); run(.3); assert.equal(matins.brain.rites, null);
    // (she keeps within its reach: a round's shove would carry her off)
    engine.registerSystem('near', { beforePhysics() { const w = forces.list().find(e => e.brain.state === 'fighting'); if (w) engine.basement.physics.updateBody(her, { position: [w.entity.position[0] + 240, w.entity.position[1]] }); } });
    laid.clear(); run(45);
    assert.equal(laid.get('combat:ash_wall'), R.power); assert.equal(laid.get('combat:penance'), R.power); assert.equal(laid.get('combat:response'), 1, 'its own as strong as ever');
    assert.ok(!laid.has('combat:censer') && !laid.has('combat:hook'), 'not the moves they had first');
    assert.equal(told.filter(t => t.endsWith('last_rites')).length, 1); assert.ok(registry.getResource('wardrobe:warden_tells').clips.some(c => c.clip_id === 'tell_rites'));
    // one brought back by a save had taken them up already: no second rites, and as quick as it was; a fresh one alone has no one to follow
    assert.deepEqual(matins.brain.fallen, ['vesper', 'compline']); forces.clear(); told.length = 0; laid.clear();
    const back = forces.spawn('enemies:warden', [0, -280], { variant: 'matins', slot: 1, fallen: ['vesper', 'compline'] }); assert.equal(back.brain.rage, 2); run(30);
    assert.ok(laid.has('combat:ash_wall') && !told.some(t => t.endsWith('last_rites')));
    forces.clear(); laid.clear(); const alone = forces.spawn('enemies:warden', [0, -280], { variant: 'matins', slot: 1 }); run(30);
    assert.equal(alone.brain.rage, 0); assert.deepEqual([...laid.keys()].sort(), ['combat:hymn', 'combat:response']);
    engine.dispose();
});
