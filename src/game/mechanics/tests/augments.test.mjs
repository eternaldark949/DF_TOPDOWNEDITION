// Her augments with the game's own data: bought once with her money, up to three fitted, each fitted one changing her
// properties through its status effect; kept in a save and cleared by New Game.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry, validateLibrary } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { playerMoves } from '../moves.mjs';
import { augments, readClinic } from '../augments.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const libraries = ['items', 'status', 'player', 'time', 'augments', 'sounds'].map(read);
async function boot() {
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const entity = engine.createEntity({ kind: 'character', position: [0, 0], data: { team: 'player' } }, { lifetime: 'session' });
    const player = playerState({ engine, entity }), moves = playerMoves({ engine, entity, player });
    const said = [], aug = augments({ engine, player, notify: words => said.push(words) });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, entity, player, moves, aug, said, run };
}

test("the clinic's catalog is classic's nine, each with a status effect that never ends", () => {
    validateLibrary(read('augments'));
    const C = readClinic(createEngineRegistry({ libraries }));
    assert.equal(C.max_equipped, 3);
    assert.deepEqual(C.augments.map(a => a.id.split(':')[1]), ['auto_aim', 'speed_boost', 'armor_plate', 'radar_ext', 'fast_reload', 'flit_ext', 'health_regen', 'scrap_magnet', 'vital_link']);
});

test('bought once with her money, three fitted at most, each changing what it should', async () => {
    const { engine, entity, player, moves, aug, said, run } = await boot();
    player.earn(2000);
    assert.equal(aug.buy('augments:armor_plate'), true); assert.equal(player.money, 1700);
    assert.equal(aug.buy('augments:armor_plate'), false, 'once');
    assert.equal(aug.fit('augments:armor_plate'), true); run(.1);
    assert.equal(entity.get('armor'), .2, 'Subdermal Mesh takes a fifth off every hit');
    engine.damage.damage(entity, { amount: 50, grace: false }); assert.equal(player.health, 60);
    for (const id of ['flit_ext', 'health_regen', 'vital_link']) aug.buy('augments:' + id);
    aug.fit('augments:flit_ext'); aug.fit('augments:health_regen');
    assert.equal(aug.fit('augments:vital_link'), false, 'a fourth waits for a free slot'); assert.match(said.at(-1), /MAX 3/);
    assert.equal(player.value('flit_cooldown', 40), 28); assert.equal(player.value('flit_distance', 120), 156);
    run(11); assert.equal(player.health, 70, 'Nanite Weave doubles the regen: 10 HP a second after the wait');
    aug.remove('augments:armor_plate'); aug.fit('augments:vital_link'); run(.1);
    assert.equal(entity.get('armor'), undefined, 'taken out, it leaves nothing behind');
    moves.refill(); assert.equal(moves.boosters, 6, 'Vital Link: two more stims');
    assert.equal(player.value('crew_aura', 1), 1.75);
    // a save keeps them; New Game takes them away
    const saved = engine.saves.capture();
    engine.saves.newGame(); assert.deepEqual([aug.owned, aug.equipped, player.value('regen', 5)], [[], [], 5]);
    engine.saves.restore(saved);
    assert.deepEqual(aug.equipped, ['augments:flit_ext', 'augments:health_regen', 'augments:vital_link']);
    assert.equal(player.value('regen', 5), 10, 'the fitted effects are back');
    engine.dispose();
});
