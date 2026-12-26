// The game's flow on the engine with no page: New Game, the save cards, Load and the autosave.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { gameFlow, AUTOSAVE, NEW_SAVE } from '../game-flow.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const libraries = ['items', 'status', 'player', 'freelancer-menu', 'radio', 'lists', 'screens'].map(name => read(`../../data/libraries/${name}.json`));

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

test('as many saves as the page holds: a new one takes the next number, any loads back, a delete asks twice', async () => {
    const { engine, entity, player, flow, page } = await boot();
    await flow.newGame();
    engine.basement.physics.updateBody(entity, { position: [120, 80] }); player.earn(40);
    for (let i = 0; i < 12; i++) assert.equal(flow.save(NEW_SAVE), `save_${i + 1}`);
    const write = engine.ui.getValue('saves.write_slots');
    assert.equal(write.length, 13); assert.equal(write[0].label, 'New Save');
    assert.match(write.at(-1).label, /^Save \d+ · apt_949 · 140 PP$/);
    await engine.loadLevel('sdc'); engine.basement.physics.updateBody(entity, { position: [5, 5] }); player.spend(140);
    assert.ok(await flow.load('save_7'));
    assert.equal(engine.active_level.level_id, 'apt_949'); assert.deepEqual([...entity.position], [120, 80]); assert.equal(player.money, 140);
    // Delete: the first press marks it, in place; the second takes it away. A new save after it still takes the next number.
    engine.ui.open('pause'); engine.ui.open('pause.saves');
    const list = engine.ui.getValue('saves.slots'), seven = list.findIndex(e => e.slot === 'save_7');
    engine.ui.press(`slots.${seven}.delete`);
    assert.equal(engine.ui.getValue('saves.slots'), list, 'the same list, marked'); assert.equal(list[seven].delete_text, 'Delete?'); assert.ok(engine.saves.has('save_7'));
    engine.ui.press(`slots.${seven}.delete`); assert.ok(!engine.saves.has('save_7'));
    assert.equal(flow.save(NEW_SAVE), 'save_13'); assert.equal(flow.save('save_3'), 'save_3', 'over an old one');
    // Saving over a save from the save page asks too: the first press marks it, the second writes over it.
    engine.ui.close('pause.saves'); engine.ui.open('pause.save');
    const over = engine.ui.getValue('saves.write_slots'), three = over.findIndex(e => e.slot === 'save_3'), before = engine.saves.read('save_3').saved_at;
    player.earn(1); engine.ui.press(`slots.${three}.pick`);
    assert.equal(engine.ui.getValue('saves.write_slots'), over, 'the same list, marked'); assert.equal(over[three].label, 'Overwrite Save 3?');
    assert.equal(engine.saves.read('save_3').sections['player.inventory'].data.items[0][1], 140, 'not written yet');
    engine.ui.press(`slots.${three}.pick`);
    assert.equal(engine.saves.read('save_3').sections['player.inventory'].data.items[0][1], 141); assert.ok(engine.saves.read('save_3').saved_at >= before);
    assert.ok(!engine.ui.isOpen('pause.save'), 'saved, the page closes');
    assert.throws(() => flow.save('auto'), /not a save slot/);
    page.visibilityState = 'hidden'; page.dispatchEvent(new Event('visibilitychange'));
    assert.ok(engine.saves.has(AUTOSAVE)); assert.ok(engine.ui.getValue('saves.slots').some(s => s.label.startsWith('Autosave · ')));
    assert.ok(!engine.ui.getValue('saves.write_slots').some(s => s.slot === AUTOSAVE), 'never written over by hand');
    assert.equal(await flow.load('save_99'), false, 'an empty slot loads nothing');
    flow.dispose(); engine.dispose();
});
