// The finisher on the engine with the game's own data: a boss's death and a stylish kill of hers ease time into
// slow motion, with a beat on the body then one on her; one with others still hunting her nearby does not; not again
// within the cooldown; a flit cuts it short; off is off.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { finisher, readFinisher } from '../finisher.mjs';
import { playerMoves } from '../moves.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena({ setting = 'full', weapon = null } = {}) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat', 'player'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, 0], data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 });
    const moves = playerMoves({ engine, entity: her });
    const fin = finisher({ engine, entity: her, forces, moves, weapon: () => weapon, setting: () => setting });
    const events = []; for (const e of ['finisher', 'burst', 'ended']) fin.on(e, p => events.push([e, p.reason, p.cut ?? null]));
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    const kill = (enemy, kind = 'shot', from = her) => engine.damage.damage(enemy.entity, { amount: 1e6, kind, from, grace: false });
    return { engine, her, forces, moves, fin, events, run, kill };
}

test('the record reads', () => { assert.ok(readFinisher(read('combat').resources.finisher)); assert.throws(() => readFinisher({ ...read('combat').resources.finisher, slow: 0 })); });

test('a warden\'s death: slow motion, a beat on the body, then on her, then time comes back', async () => {
    const { engine, forces, fin, events, run, kill } = await arena();
    const warden = forces.spawn('enemies:warden', [300, 0], { variant: 'vesper', dormant: true });
    kill(warden, 'shot', null);
    assert.deepEqual(events, [['finisher', 'boss', null]]);
    engine.lobby.clock.jacks.timeScale(150); assert.ok(Math.abs(engine.time_scale - .25) < 1e-9, 'slowed to a quarter');
    assert.equal(fin.view().on, 'body'); assert.equal(fin.view().zoom, 1.6);
    // (its beats are real time: at a quarter speed, 0.3 s of play is 1.2 s of it)
    run(.3); assert.equal(fin.view().on, 'her'); assert.deepEqual(events.at(-1), ['burst', 'boss', null]);
    run(.3); assert.equal(fin.view(), null); assert.deepEqual(events.at(-1), ['ended', 'boss', false]);
    engine.dispose();
});

test('a stylish kill of hers counts only as the last hunting her nearby; then not again within the cooldown', async () => {
    const { engine, forces, events, run, kill } = await arena();
    const a = forces.spawn('enemies:ganger', [100, 0]), b = forces.spawn('enemies:ganger', [200, 0]);
    a.brain.state = 'alert'; b.brain.state = 'alert';
    kill(a, 'blunt'); run(.1);
    assert.deepEqual(events, [], 'another still hunting her');
    kill(b, 'blunt'); run(.1);
    assert.deepEqual(events[0], ['finisher', 'punch', null], 'the last, by hand');
    run(3);
    const c = forces.spawn('enemies:ganger', [100, 0]); kill(c, 'blunt'); run(.1);
    assert.equal(events.filter(e => e[0] === 'finisher').length, 1, 'cooling down');
    engine.dispose();
});

test('a sniper\'s one shot, a kill within a second of a flit; not someone else\'s kill; off is off', async () => {
    let t = await arena({ weapon: 'sniper_sara' });
    { const g = t.forces.spawn('enemies:ganger', [100, 0]); t.kill(g); }
    assert.equal(t.events[0][1], 'one shot'); t.engine.dispose();
    t = await arena();
    t.moves.flit(Math.PI); t.run(.3);
    t.kill(t.forces.spawn('enemies:ganger', [100, 0]));
    assert.equal(t.events[0][1], 'flit');
    t.run(.3); t.moves.flit(0);
    assert.deepEqual(t.events.at(-1), ['ended', 'flit', true], 'a flit cuts it short');
    t.engine.dispose();
    t = await arena();
    t.kill(t.forces.spawn('enemies:ganger', [100, 0]), 'shot', null);
    assert.deepEqual(t.events, [], 'not hers'); t.engine.dispose();
    t = await arena({ setting: 'off' });
    t.kill(t.forces.spawn('enemies:warden', [300, 0], { variant: 'vesper', dormant: true }));
    assert.deepEqual(t.events, []); t.engine.dispose();
});
