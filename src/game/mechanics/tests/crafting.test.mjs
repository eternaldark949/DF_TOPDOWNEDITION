// The workbench on the engine with the game's own data: its recipes, paid in scrap, each made once on a second tap;
// Golden Retribution waiting on Lilitu beaten alone; the screen's values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { playerState } from '../player-state.mjs';
import { crafting, readCrafting } from '../crafting.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
function bench() {
    const registry = createEngineRegistry({ libraries: ['items', 'status', 'player', 'time', 'shops', 'cosmetics'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    const her = engine.createEntity({ kind: 'character', position: [0, 0] }, { lifetime: 'session' });
    const player = playerState({ engine, entity: her }), said = [];
    const flags = new Map(), story = { get: (k, d) => flags.has(k) ? flags.get(k) : d, set: (k, v) => flags.set(k, v) };
    const owned = new Set(), wardrobe = { count: id => owned.has(id) ? 1 : 0, add: id => owned.add(id) };
    const table = crafting({ engine, player, wardrobe, flags: story, notify: w => said.push(w) });
    return { engine, player, table, said, story, owned };
}

test('the workbench record reads: nine recipes, each makes a real item, wardrobe piece or flag, and a bad recipe says what is wrong', () => {
    const record = readCrafting(read('shops').resources.workbench);
    assert.deepEqual(record.recipes.map(r => [r.id, r.scrap]), [['laser_sight', 150], ['mirror_blade', 200], ['blood_muzzle', 275], ['crimson_edge', 300], ['vampiric_fists', 350], ['golden_child', 500], ['golden_retribution', 400], ['mirror_glass', 650], ['clothing_dyer', 1000]], "classic's prices");
    const items = read('items').resources, pieces = read('cosmetics').resources.catalog.items;
    for (const r of record.recipes) if (r.item) assert.equal(items[r.item.split(':')[1]]?.kind, 'item', r.id); else if (r.cosmetic) assert.ok(pieces[r.cosmetic]?.crafted, r.id); else assert.equal(r.flag, 'home.clothing_dyer');
    assert.ok(pieces[record.recipes.at(-2).requires], 'the Crystal Glass first');
    const bad = recipe => ({ ...record, recipes: [{ ...record.recipes[0], ...recipe }] });
    assert.throws(() => readCrafting(bad({ kind: 'pets' })), /kinds/);
    assert.throws(() => readCrafting(bad({ flag: 'x' })), /one thing/);
    assert.throws(() => readCrafting(bad({ scrap: 0 })), /price/);
});

test('a recipe is paid in scrap and made on the second tap, once; short of scrap, nothing is taken', () => {
    const { engine, player, table, said } = bench();
    assert.equal(table.craft('laser_sight'), null);
    assert.equal(said.at(-1), 'NOT ENOUGH SCRAP (150 NEEDED)');
    player.inventory.add('items:scrap', 400);
    assert.equal(table.craft('laser_sight'), 'asking');
    assert.equal(player.inventory.count('items:scrap'), 400, 'asked first');
    assert.equal(table.craft('laser_sight'), true);
    assert.deepEqual([player.inventory.count('items:scrap'), player.inventory.has('items:laser_sight'), said.at(-1)], [250, true, 'CRAFTED: LASER SIGHT']);
    assert.equal(table.owned('laser_sight'), true);
    assert.equal(table.craft('laser_sight'), null, 'made once');
    table.craft('blood_muzzle'); table.craft('crimson_edge');
    assert.equal(table.craft('crimson_edge'), null, 'a second recipe asked drops the first question, and 250 is short of 300');
    assert.equal(player.inventory.count('items:scrap'), 250);
    engine.dispose();
});

test('Golden Retribution waits on Lilitu beaten alone, and the first win says so', () => {
    const { engine, player, table, said, story } = bench();
    player.inventory.add('items:scrap', 1000);
    assert.equal(table.needs('golden_retribution'), 'Defeat Lilitu alone in the palace');
    assert.equal(table.craft('golden_retribution'), null);
    story.set('gauntlet.lilitu_alone', 1); table.announce('gauntlet.lilitu_alone');
    assert.equal(said.at(-1), 'SCHEMATIC UNLOCKED — GOLDEN RETRIBUTION');
    story.set('gauntlet.lilitu_alone', 2); table.announce('gauntlet.lilitu_alone');
    assert.equal(said.filter(w => w.startsWith('SCHEMATIC')).length, 1, 'the first time only');
    assert.equal(table.needs('golden_retribution'), null);
    table.craft('golden_retribution'); assert.equal(table.craft('golden_retribution'), true);
    assert.ok(player.inventory.has('items:golden_retribution'));
    engine.dispose();
});

test('the screen shows the kind\'s recipes: status, cost, whether it can be made, and the tally', () => {
    const { engine, player, table } = bench();
    player.inventory.add('items:scrap', 300);
    table.open();
    let v = engine.ui.getValue('craft');
    assert.deepEqual([v.name, v.scrap_text, v.made_text, v.worn_text], ['Workbench', '300 scrap', '0 of 9 crafted', 'Attachments 0 / 2 worn']);
    assert.deepEqual(v.kinds.map(k => [k.text, k.on]), [['Attachments 0/5', true], ['Weapons 0/2', false], ['Accessories 0/1', false], ['For the Apartment 0/1', false]]);
    assert.deepEqual(v.recipes.map(r => [r.id, r.status, r.can, r.state]), [['laser_sight', 'Attachment', true, 'ready'], ['mirror_blade', 'Attachment', true, 'ready'], ['blood_muzzle', 'Attachment', true, 'ready'], ['crimson_edge', 'Attachment', true, 'ready'], ['vampiric_fists', 'Attachment', false, 'short']]);
    assert.equal(v.recipes[2].chips_text, 'Bullets ×1.75');
    table.craft('laser_sight'); table.craft('laser_sight');
    v = engine.ui.getValue('craft');
    assert.deepEqual([v.recipes[0].status, v.recipes[0].button, v.recipes[0].cost_text, v.made_text, v.scrap_text], ['Crafted', 'Crafted', '', '1 of 9 crafted', '150 scrap']);
    table.kind('weapon');
    v = engine.ui.getValue('craft');
    assert.deepEqual(v.recipes.map(r => [r.id, r.status]), [['golden_child', 'Weapon'], ['golden_retribution', 'Defeat Lilitu alone in the palace']]);
    engine.dispose();
});

test('the Mirrored Glass needs the Crystal Glass first, and goes into her wardrobe', () => {
    const { engine, player, table, owned } = bench();
    player.inventory.add('items:scrap', 700);
    assert.equal(table.needs('mirror_glass'), 'Needs the Crystal Glass');
    owned.add('acc_glass');
    assert.equal(table.needs('mirror_glass'), null);
    table.craft('mirror_glass'); assert.equal(table.craft('mirror_glass'), true);
    assert.ok(owned.has('acc_mirror_glass'));
    assert.equal(player.inventory.count('items:scrap'), 50);
    assert.equal(table.owned('mirror_glass'), true);
    engine.dispose();
});

test('the Clothing Dyer is a story flag: made once, for the apartment', () => {
    const { engine, player, table, story } = bench(), made = [];
    table.on('crafted', ({ recipe }) => made.push(recipe.id));
    player.inventory.add('items:scrap', 1000);
    table.craft('clothing_dyer'); assert.equal(table.craft('clothing_dyer'), true);
    assert.deepEqual([story.get('home.clothing_dyer'), table.owned('clothing_dyer'), made, player.inventory.count('items:scrap')], [true, true, ['clothing_dyer'], 0]);
    engine.dispose();
});
