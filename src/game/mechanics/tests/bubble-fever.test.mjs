// Bubble Fever with the game's own data: the slick, bubble gut and the shield, and the pick a drink offers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { bubbleFever, readBubbleFever } from '../bubble-fever.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(on) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [0, 200], collision_shape: { shape_type: 'circle', radius: 12 }, data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => null, random: () => .5 }), heard = {}, said = []; let flit = null;
    const fever = bubbleFever({ engine, entity: her, value: (property, base) => on.has(property) ? 1 : base, moves: { on: (_e, fn) => { flit = fn; return () => {}; } }, forces: () => forces, record: registry.getResource('combat:bubble_fever') });
    for (const e of ['trail', 'gut', 'cramp', 'slip', 'hit', 'burst', 'lost', 'whole']) fever.on(e, p => { said.push(e); heard[e] = p; });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, registry, her, forces, fever, said, run, flit: (from, to) => flit({ from, to }), foe: (id, at) => forces.spawn('enemies:' + id, at, { rotation: 0, health: 1000 }),
        hurt: (amount, kind = 'shot', from = null) => engine.damage.damage(her, { amount, kind, from, grace: false }) };
}

test('a flit leaves a slick: whoever it passed through gets bubble gut and slips, one beside it does not, and both pass', async () => {
    const { engine, flit, foe, run, said, fever, registry } = await arena(new Set(['bubble_trail'])), R = registry.getResource('combat:bubble_fever');
    const hit = foe('hunter', [60, 0]), beside = foe('hunter', [60, 90]), late = foe('hunter', [60, 160]);
    flit([0, 0], [200, 0]); assert.ok(hit.gut && !beside.gut); run(.1);
    assert.ok(hit.slipping > 0 && !(beside.slipping > 0)); assert.ok(hit.brain.staggered > 0, 'the cramp has it'); assert.equal(hit.entity.motor.pace, R.gut.pace);
    run(.5); const v = hit.entity.linear_velocity; assert.ok(Math.abs(Math.hypot(v[0], v[1]) - R.trail.drift) < 3, 'it drifts, whatever it wants');
    late.entity.moveTo([150, 0]); run(.2); assert.ok(late.slipping > 0 && !late.gut, 'one that steps on the slick later slips too');
    run(R.trail.life); assert.equal(fever.trails.length, 0); assert.ok(said.filter(e => e === 'cramp').length >= 3); run(1);
    assert.ok(!hit.gut && hit.entity.motor.pace === 1 && !(hit.slipping > 0)); engine.dispose();
});
test('a boss never slips or doubles over, it is only slowed', async () => {
    const { engine, flit, foe, run, registry } = await arena(new Set(['bubble_trail'])), boss = foe('demoness', [60, 0]);
    flit([0, 0], [200, 0]); run(.3); assert.ok(!(boss.slipping > 0) && !(boss.brain.staggered > 0)); assert.equal(boss.entity.motor.pace, registry.getResource('combat:bubble_fever').gut.boss_pace); engine.dispose();
});
test('without the trail a flit leaves nothing', async () => {
    const { engine, flit, foe, fever } = await arena(new Set()), near = foe('hunter', [60, 0]); flit([0, 0], [200, 0]); assert.ok(!near.gut && !fever.trails.length); engine.dispose();
});
test('the shield takes 30, lets through only what was left of the blow that bursts it, and gives back three quarters while she is not hit', async () => {
    const { engine, her, run, hurt, fever, said } = await arena(new Set(['bubble_shield']));
    hurt(18); assert.equal(her.get('health'), 100); hurt(20); assert.equal(her.get('health'), 92); assert.ok(fever.shield().spent); assert.deepEqual(said, ['hit', 'burst']);
    her.set('health', 40); run(5); assert.ok(her.get('health') > 48 && her.get('health') < 54, `half of it by half way (${her.get('health')})`);
    run(5.2); assert.ok(Math.abs(her.get('health') - 62.5) < .1, `75% of 30 (${her.get('health')})`); assert.ok(!fever.shield().spent && fever.shield().charge === 30 && said.includes('whole')); engine.dispose();
});
test('a hit while it comes back lands whole and loses the healing left', async () => {
    const { engine, her, run, hurt, fever, said } = await arena(new Set(['bubble_shield']));
    hurt(30); her.set('health', 40); run(2); const before = her.get('health'); hurt(5); assert.ok(Math.abs(her.get('health') - (before - 5)) < .01); assert.equal(fever.shield().healing, 0); assert.ok(said.includes('lost'));
    run(4); assert.ok(Math.abs(her.get('health') - (before - 5)) < .01, 'and no more comes'); engine.dispose();
});
test('a worn shield left alone mends, giving back its share, and one blow touching her step after step strikes it once', async () => {
    const { engine, her, run, hurt, fever, foe } = await arena(new Set(['bubble_shield'])), claws = foe('hunter', [300, 300]).entity;
    for (let i = 0; i < 5; i++) { hurt(6, 'hit', claws); run(1 / 60); } assert.equal(fever.shield().charge, 24);
    her.set('health', 40); run(3.5); assert.equal(her.get('health'), 40); run(4); assert.equal(fever.shield().charge, 30); assert.ok(Math.abs(her.get('health') - 44.5) < .1); engine.dispose();
});
test('a bubble_fever record is checked', () => assert.throws(() => readBubbleFever({ kind: 'bubble_fever', trail: {} }), /trail.width/));
