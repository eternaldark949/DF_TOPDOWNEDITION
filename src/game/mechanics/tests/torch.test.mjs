// The Luminary Torch, hot coffee's footing and strain, and Blood Pact against angels, with the game's own data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { torch, readTorch } from '../torch.mjs';
import { scorch } from '../scorch.mjs';
import { flares } from '../flares.mjs';
import { drift } from '../drift.mjs';
import { equipHands } from '../equip-hands.mjs';
import { stability } from '../stability.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena() {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [0, 0], collision_shape: { shape_type: 'circle', radius: 12 }, data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => null, random: () => .5 }), hand = { held: true, aim: null, lit: true };
    const light = torch({ engine, entity: her, record: registry.getResource('weapons:luminary'), forces: () => forces, inHand: () => hand.held, aim: () => hand.aim, flame: () => her.position, lit: () => hand.lit });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    const foe = (id, at, rotation) => { const enemy = forces.spawn('enemies:' + id, at, { rotation, health: 1000 });
        engine.registerSystem('hold_' + enemy.entity.entity_id, { beforePhysics() { if (!enemy.entity.destroyed) { enemy.entity.moveTo(at); enemy.entity.rotateTo(rotation); } } }); return enemy; };
    const lost = enemy => 1000 - enemy.entity.get('health');
    return { engine, registry, her, hand, light, run, foe, lost };
}

test('a demon with the beam in its eyes flinches and burns harder the longer; one turned away, out of the beam or no demon is safe', async () => {
    const { engine, hand, light, run, foe, lost } = await arena(), flinched = [];
    light.on('flinch', ({ target }) => flinched.push(target));
    const facing = foe('hunter', [150, 0], Math.PI), away = foe('hunter', [200, 25], 0), beside = foe('hunter', [0, 150], -Math.PI / 2), human = foe('ganger', [120, -20], Math.PI);
    run(1); assert.equal(light.beaming, false); assert.equal(lost(facing), 0, 'only carried, it hurts nobody');
    hand.aim = 0; run(1.3); const first = lost(facing);
    assert.ok(first > 0 && flinched[0] === facing.entity); run(1.3);
    assert.ok(lost(facing) - first > first * 1.5, 'it burns harder the longer it looks');
    assert.deepEqual([away, beside, human].map(lost), [0, 0, 0]);
    engine.dispose();
});
test('an alpha stands it longer than a hunter, and a boss longest and with less of the burn', async () => {
    const { engine, hand, light, run, foe, lost } = await arena(), first = new Map(); let clock = 0;
    const all = [foe('hunter', [120, 0], Math.PI), foe('hunter_alpha', [170, 20], Math.PI), foe('demoness', [230, -30], Math.PI)];
    light.on('flinch', ({ target }) => { if (!first.has(target)) first.set(target, clock); });
    hand.aim = 0; for (; clock < 3; clock += .1) run(.1);
    const [hunter, alpha, boss] = all.map(e => first.get(e.entity)); assert.ok(hunter < alpha && alpha < boss, `${hunter} ${alpha} ${boss}`);
    assert.ok(lost(all[2]) < lost(all[0]) * .5); engine.dispose();
});
test('the beam burns its fuel, goes out dry until a fifth is back, and a lit brazier refills it but an unlit one does not', async () => {
    const { engine, hand, light, run } = await arena();
    hand.aim = 0; run(3); assert.ok(light.beaming && light.fuel < .65); run(6); assert.ok(light.dry && !light.beaming);
    engine.createEntity({ template: 'engine:decoration', position: [40, 0], collision_shape: { shape_type: 'circle', radius: 10 }, physics_type: 'static', data: { kindles: true } });
    hand.aim = null; hand.lit = false; const low = light.fuel; run(1); assert.ok(light.fuel - low < .05);
    hand.lit = true; run(1.5); assert.ok(light.fuel > .6 && !light.dry);
    hand.held = false; run(.1); assert.equal(light.held, false); engine.dispose();
});
test('a demon covers its eyes as it flinches, burns hotter the longer it looks, and lowers its arm once it cools', async () => {
    const { engine, registry, her, hand, run, foe } = await arena(), forces_of = foe('hunter', [150, 0], Math.PI);
    const eyes = scorch({ engine, record: registry.getResource('combat:eye_scorch') }); engine.unregisterSystem?.('torch');
    eyes.dazzle(forces_of, .5, her.position); eyes.sear(forces_of, .4); run(.1); const early = forces_of.eyes.heat; assert.ok(forces_of.eyes.cover > 0 && early > 0 && early < .4);
    eyes.sear(forces_of, 1); assert.equal(forces_of.eyes.heat, 1); hand.aim = null; run(2); assert.deepEqual([forces_of.eyes.cover, forces_of.eyes.heat], [0, 0]); engine.dispose();
});
test('snuffed, the torch gives no light and no beam until she brings it to a brazier that burns', async () => {
    const { engine, hand, light, run } = await arena(), said = []; for (const e of ['snuffed', 'relit']) light.on(e, () => said.push(e));
    hand.aim = 0; run(.2); assert.ok(light.beaming && light.snuff() && !light.snuff()); run(1); assert.ok(light.out && !light.beaming);
    engine.createEntity({ template: 'engine:decoration', position: [40, 0], collision_shape: { shape_type: 'circle', radius: 10 }, physics_type: 'static', data: { kindles: true } });
    hand.lit = false; run(.5); assert.ok(light.out, 'a cold one does not light it'); hand.lit = true; run(.2); assert.ok(!light.out && light.beaming); assert.deepEqual(said, ['snuffed', 'relit']); engine.dispose();
});
test('a brazier flares once: every demon near with a clear line is blinded, even with its back to it, then it is out and too cold to light', async () => {
    const { engine, registry, her, light, run, foe, lost } = await arena(), group = 'palace/brazier', on = { lit: true };
    const source = engine.createEntity({ template: 'engine:decoration', position: [30, 0], collision_shape: { shape_type: 'circle', radius: 10 }, physics_type: 'static', data: { kindles: true, switch_words: { name: 'Brazier' } } });
    const lamps = { near: { entity: source, group }, isOn: () => on.lit, set: (_g, lit) => { on.lit = lit; } }, forces = new Map(), record = registry.getResource('combat:flare');
    const turned = foe('hunter', [160, 30], 0), far = foe('hunter', [500, 0], Math.PI), walled = foe('hunter', [30, 150], 0), alpha = foe('hunter_alpha', [120, -90], 0);
    for (const e of [turned, far, walled, alpha]) forces.set(e.entity, e);
    engine.createEntity({ kind: 'prop', position: [30, 80], collision_shape: { shape_type: 'box', dimensions: [80, 10] }, physics_type: 'static', height_span: [0, 200] });
    const fire = flares({ engine, entity: her, record, lamps, forces: () => ({ of: e => forces.get(e) }), torch: light }); run(.1);
    assert.equal(fire.label, 'Brazier · Flare'); assert.ok(fire.press());
    assert.ok(turned.brain.staggered > alpha.brain.staggered && alpha.brain.staggered > 0); assert.ok(lost(turned) > 0); assert.deepEqual([far, walled].map(lost), [0, 0]);
    assert.ok(!on.lit && fire.label === 'Brazier · Too cold to light' && fire.press()); assert.ok(!on.lit, 'pressing it cold does nothing');
    run(record.cold + .1); assert.equal(fire.label, '', 'then it is a lamp again, to be lit'); assert.equal(fire.press(), false); engine.dispose();
});
test('the beam passes over a table and not through a pillar', async () => {
    const { engine, hand, run, foe, lost } = await arena(), demon = foe('hunter', [160, 0], Math.PI);
    const stand = height => engine.createEntity({ kind: 'prop', position: [80, 0], collision_shape: { shape_type: 'circle', radius: 15 }, physics_type: 'static', height_span: [0, height] });
    const pillar = stand(200); hand.aim = 0; run(1.2); assert.equal(lost(demon), 0);
    pillar.destroy(); stand(20); run(1.2); assert.ok(lost(demon) > 0); engine.dispose();
});
test('a torch shows in the support hand only beside a one-handed weapon', () => {
    const registry = createEngineRegistry({ libraries: [read('weapons')] }), carried = { id: 'luminary_torch', name: 'Luminary Torch', count: '100', fill: 1, rounds: true };
    const support = (id, pair = false) => equipHands({ weapon: id && { id, data: registry.getTemplate('weapons:' + id).data }, pair, carried }).support.id;
    assert.deepEqual([support('pistol_fpx'), support('maiden_kukri'), support(null)], Array(3).fill('luminary_torch'));
    for (const id of ['rifle_rb98', 'blood_pact']) assert.notEqual(support(id), 'luminary_torch'); assert.equal(support('maiden_kukris', true), 'maiden_kukris');
    assert.throws(() => readTorch({ kind: 'torch' }), /torch.carry/);
});
test('coffee: her steps lag behind and run on, and her hands tire faster; without it she moves as asked', () => {
    const steps = drift(); assert.deepEqual(steps.move([1, 0], 0, 1 / 60), [1, 0]);
    let way; for (let i = 0; i < 6; i++) way = steps.move([0, 0], .35, 1 / 60); assert.ok(way[0] > .6, 'still going a tenth of a second after she lets go');
    for (let i = 0; i < 120; i++) way = steps.move([0, 0], .35, 1 / 60); assert.deepEqual(way, [0, 0], 'and she does stop');
    const kinds = read('weapons').resources.stability.kinds, calm = stability(kinds.pistol), wired = stability(kinds.pistol);
    for (let i = 0; i < 4; i++) { calm.use(); wired.use(2); } assert.ok(wired.share < calm.share);
    const { stacking, max_stacks } = read('status').resources.adrenaline; assert.deepEqual([stacking, max_stacks], ['stack', 5]);
});
test('demon steel is an angel\'s bane, as the maiden\'s is a demon\'s', () => {
    const data = createEngineRegistry({ libraries: [read('weapons')] }).getTemplate('weapons:blood_pact').data; assert.ok(data.bane.angel > 1);
});
