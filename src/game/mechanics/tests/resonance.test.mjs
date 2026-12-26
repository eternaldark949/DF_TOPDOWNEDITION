// Her Resonance with the game's own data: kills pay it unsettled, Dr. Yin tunes it into levels and points, points buy
// ranks whose status effects change her where the game reads them; a death scatters half; kept in a save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry, validateLibrary } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { playerMoves } from '../moves.mjs';
import { resonance, readResonance } from '../resonance.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const libraries = ['items', 'status', 'player', 'time', 'resonance', 'sounds'].map(read);
async function boot() {
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const entity = engine.createEntity({ kind: 'character', position: [0, 0], data: { team: 'player' } }, { lifetime: 'session' });
    const player = playerState({ engine, entity }), moves = playerMoves({ engine, entity, player });
    const said = [], res = resonance({ engine, entity, player, moves, notify: words => said.push(words) });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    const foe = (health = 40) => engine.createEntity({ kind: 'character', position: [300, 0], data: { team: 'hostile', health, max_health: health } });
    return { engine, entity, player, moves, res, said, run, foe };
}

test("classic's three trees of six nodes, three ranks each, every rank a status effect", () => {
    validateLibrary(read('resonance'));
    const R = readResonance(createEngineRegistry({ libraries }));
    assert.deepEqual(R.trees.map(t => t.name), ['Flit', 'Frame', 'Arms']);
    for (const t of R.trees) { assert.equal(t.nodes.length, 6); for (const n of t.nodes) assert.equal(n.ranks.length, 3); }
    assert.equal(R.trees[1].nodes[5].unlock_level, 30);
});

test('a kill pays unsettled Resonance; tuning makes levels and points; ranks change her', async () => {
    const { engine, entity, player, moves, res, run, foe } = await boot();
    run(.1);
    const kill = (f, opts = {}) => engine.damage.damage(f, { amount: 1e4, from: entity, kind: 'shot', grace: false, ...opts });
    kill(foe(40)); assert.equal(res.unsettled, 20, 'a 40 HP ganger pays 20');
    run(3); kill(foe(200), { kind: 'blunt' }); assert.equal(res.unsettled, 20 + 140, 'a 200 HP one, up close: 100 x 1.4');
    run(1); kill(foe(40)); assert.equal(res.unsettled, 160 + 25, 'a chain: x1.25');
    assert.equal(res.level, 0);
    res.earn(1000); res.tune();
    assert.deepEqual([res.level, res.points, res.unsettled], [4, 4, 0], '120 + 190 + 260 + 330 for four levels');
    assert.equal(res.raise('resonance:quick_return'), false, 'a node waits for the one above it');
    assert.equal(res.raise('reach'), true); assert.equal(res.raise('quick_return'), true);
    assert.equal(player.value('flit_distance', 120), 132); assert.equal(player.value('flit_cooldown', 40), 36);
    assert.equal(res.raise('steady'), false, 'Steady waits for a spread to steady');
    assert.equal(res.raise('quick_hands'), true, '... and the Arms tree opens without it');
    assert.equal(res.raise('reinforced'), true); run(.1);
    assert.equal(player.max_health, 110); assert.equal(player.health, 110, 'Reinforced: ten more, and ten more health');
    // a death scatters half of what is unsettled
    res.earn(101); engine.damage.damage(entity, { amount: 1e4, grace: false }); assert.equal(res.unsettled, 51);
    // a save keeps it; New Game clears it
    engine.damage.revive?.(entity); player.setHealth(50);
    const saved = engine.saves.capture();
    engine.saves.newGame(); run(.1); assert.deepEqual([res.level, player.max_health, player.value('flit_distance', 120)], [0, 100, 120]);
    engine.saves.restore(saved); run(.1);
    assert.deepEqual([res.level, res.unsettled, res.rank('reach'), player.max_health, player.value('fire_cooldown', 1)], [4, 51, 1, 110, .92]);
    // a respec gives the ranks back for money
    player.earn(500); assert.equal(res.respec(), 4); assert.equal(res.points, 4); run(.1); assert.equal(player.max_health, 100);
    engine.dispose();
});

test('Plating, Last Stand and Flit-Strike change hits', async () => {
    const { engine, entity, player, moves, res, run, foe } = await boot();
    res.earn(1e5); res.tune(); run(.1);
    for (const id of ['reinforced', 'plating', 'plating', 'plating', 'stim_potency', 'idle_mend', 'last_stand', 'reach', 'quick_return', 'flit_strike', 'flit_strike']) assert.equal(res.raise(id), true, id);
    run(.1); player.setHealth(110);
    engine.damage.damage(entity, { amount: 100, grace: false }); assert.equal(Math.round(player.health), 28, 'Plating 3: 18% off');
    engine.damage.damage(entity, { amount: 100, grace: false }); assert.equal(player.health, 1, 'Last Stand leaves her at 1 HP');
    engine.damage.damage(entity, { amount: 100, grace: false }); assert.equal(player.health, 0, '... once in 120 s');
    engine.damage.revive?.(entity); player.setHealth(100);
    const f = foe(1000); moves.flit(0); run(.1);
    engine.damage.damage(f, { amount: 100, from: entity, kind: 'shot', grace: false }); assert.equal(f.get('health'), 860, 'Flit-Strike 2: +40% just after a flit');
    run(2); engine.damage.damage(f, { amount: 100, from: entity, kind: 'shot', grace: false }); assert.equal(f.get('health'), 760);
    engine.dispose();
});
