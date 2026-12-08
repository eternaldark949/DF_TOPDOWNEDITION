// The game's flow on the engine with no page: New Game, the save cards, Load and the autosave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { gameFlow, SAVE_SLOTS, AUTOSAVE } from '../game-flow.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const libraries = ['items', 'status', 'player', 'screens'].map(name => read(`../../data/libraries/${name}.json`));

async function boot() {
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.ui.define(...registry.listResources({ kind: 'screen' }).map(id => { const { kind, ...screen } = registry.getResource(id); return screen; }));
    for (const id of ['apt_949', 'sdc']) engine.registerLevel(id, gameLevel);
    const entity = engine.createEntity({ kind: 'character', position: [0, 0] }, { lifetime: 'session' });
    const player = playerState({ engine, entity });
    const page = Object.assign(new EventTarget(), { visibilityState: 'visible' }), said = [];
    const travelled = [];
    const flow = gameFlow({ engine, entity, maps: ['apt_949', 'sdc'], page, notify: words => said.push(words), label: () => `${engine.active_level?.level_id} · ${player.money} PP`,
        travel: async (level, save) => { travelled.push(level); await engine.loadLevel(level); if (save) engine.saves.restore(save); return true; } });
    engine.start();
    return { engine, entity, player, flow, page, said, travelled };
}
const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('the title opens the story list; 949 starts a new game in her apartment, 747 is locked', async () => {
    const { engine, player, flow, travelled } = await boot();
    engine.ui.open('main'); engine.ui.press('new_game'); assert.ok(engine.ui.isOpen('main.story'));
    engine.ui.press('story_747'); assert.equal(engine.ui.getValue('title.notice'), 'TIMELINE 747 LOCKED.');
    player.earn(500);
    engine.ui.press('story_949'); await settle(); while (flow.busy) await settle();
    assert.deepEqual(travelled, ['apt_949']); assert.equal(engine.active_level.level_id, 'apt_949');
    assert.ok(!engine.ui.isOpen('main') && !engine.ui.isOpen('main.story'));
    assert.equal(player.money, 100, 'a new game starts from the start record');
    engine.dispose();
});

test('three cards to save to, a load brings back the map and her place, and the autosave is its own card', async () => {
    const { engine, entity, player, flow, page } = await boot();
    await flow.newGame();
    engine.basement.physics.updateBody(entity, { position: [120, 80] }); player.earn(40);
    assert.ok(flow.save(SAVE_SLOTS[2])); assert.deepEqual(engine.ui.getValue('saves.write_slots').map(s => s.label), ['Imprint I · Empty', 'Imprint II · Empty', 'Imprint III · apt_949 · 140 PP']);
    await engine.loadLevel('sdc'); engine.basement.physics.updateBody(entity, { position: [5, 5] }); player.spend(140);
    assert.ok(await flow.load(SAVE_SLOTS[2]));
    assert.equal(engine.active_level.level_id, 'apt_949'); assert.deepEqual([...entity.position], [120, 80]); assert.equal(player.money, 140);
    page.visibilityState = 'hidden'; page.dispatchEvent(new Event('visibilitychange'));
    assert.ok(engine.saves.has(AUTOSAVE)); assert.deepEqual(engine.ui.getValue('saves.slots').map(s => s.label.split(' · ')[0]).sort(), ['Autosave', 'Imprint III']);
    assert.equal(await flow.load('slot_1'), false, 'an empty card loads nothing');
    flow.dispose(); engine.dispose();
});
