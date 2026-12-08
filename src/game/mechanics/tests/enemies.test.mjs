// The enemies on the engine with the game's own data: the ganger's brain sees, telegraphs and shoots with damage
// that lands, loses sight and suppresses, searches and gives up; hits alert it; a blade cuts and bleeds; deaths clear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces, readEnemy } from '../enemies.mjs';
import { meleeStrike } from '../melee.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [200, 0]) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: at, data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, registry, her, forces, run };
}

test('every enemy record reads, and its weapon is a weapon with damage', () => {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons'].map(read) });
    for (const id of registry.listResources({ kind: 'enemy' })) { const k = readEnemy(registry.getResource(id), id); assert.ok(registry.getTemplate(k.weapon).data.damage > 0, id); }
    assert.throws(() => readEnemy({ kind: 'enemy', brain: 'dancer' }), /brains/);
});

test('a ganger that sees her turns, telegraphs, and its rounds take her health', async () => {
    const { engine, her, forces, run } = await arena(), states = [], shots = [];
    const ganger = forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    forces.on('state', ({ to }) => states.push(to)); forces.on('shot', s => shots.push(s));
    let telegraphed = false; engine.registerSystem('watch', { afterPhysics() { if (ganger.brain.telegraph && !shots.length) telegraphed = true; } });
    run(4);
    assert.deepEqual(states.slice(0, 2), ['suspicious', 'alert']);
    assert.ok(telegraphed, 'the first shot comes after a telegraph');
    assert.ok(shots.length >= 3 && shots.every(s => s.round.get('damage') === 10 && s.round.get('team') === 'hostile'));
    assert.ok(her.get('health') < 100, 'the rounds landed');
    engine.dispose();
});

test('out of sight it suppresses the last place it saw her, then searches and gives up', async () => {
    const { engine, her, forces, run } = await arena(), states = [];
    const ganger = forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    forces.on('state', ({ to }) => states.push(to));
    run(1.5); assert.equal(ganger.brain.state, 'alert');
    engine.basement.physics.updateBody(her, { position: [5000, 5000] });
    run(20);
    assert.deepEqual(states.slice(states.indexOf('suppressing')), ['suppressing', 'searching', 'idle']);
    engine.dispose();
});

test('a hit from behind alerts it; a blade cuts, bleeds and breaks its aim; the dead are cleared', async () => {
    const { engine, registry, her, forces, run } = await arena([25, 0]), deaths = [];
    const ganger = forces.spawn('enemies:ganger', [50, 0], { rotation: 0 });   // (its back to her)
    forces.on('death', d => deaths.push(d));
    engine.basement.physics.updateBody(her, { rotation: 0 }); run(.05);
    const hits = meleeStrike(engine, her, registry.getTemplate('weapons:maiden_kukri').data, { random: () => .9 });
    assert.deepEqual(hits.map(h => h.amount), [28]);
    assert.deepEqual(engine.damage.woundsOf(ganger.entity).map(w => w.kind), ['bleed']);
    assert.equal(ganger.brain.state, 'alert');
    assert.equal(meleeStrike(engine, her, registry.getTemplate('weapons:maiden_kukri').data).length, 0, 'inside its grace');
    run(3.5);
    assert.equal(deaths.length, 1, 'the bleed finished it');
    run(2); assert.equal(forces.list().length, 0); assert.ok(ganger.entity.destroyed);
    engine.dispose();
});

test('a noise sends a calm ganger to look', async () => {
    const { engine, forces, run } = await arena([5000, 0]);
    const ganger = forces.spawn('enemies:ganger', [0, 0]);
    forces.hear([100, 0], { radius: 300 });
    assert.equal(ganger.brain.state, 'searching'); run(.5);
    assert.ok(ganger.entity.position[0] > 5);
    engine.dispose();
});
