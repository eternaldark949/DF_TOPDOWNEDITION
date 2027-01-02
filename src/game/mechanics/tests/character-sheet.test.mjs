// Her Character page with the game's own data: her stats beside what they start from, her timed effects as buffs, her gear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry, validateLibrary } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { playerMoves } from '../moves.mjs';
import { augments } from '../augments.mjs';
import { characterSheet, readSheet } from '../character-sheet.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const libraries = ['items', 'status', 'player', 'time', 'augments', 'sounds', 'character', 'cosmetics'].map(read);
async function boot() {
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const entity = engine.createEntity({ kind: 'character', position: [0, 0], data: { team: 'player' } }, { lifetime: 'session' });
    const player = playerState({ engine, entity }), on = { worn: {}, weapon: null };
    playerMoves({ engine, entity, player });
    characterSheet({ engine, player, bases: { walk: 70 }, worn: () => on.worn, weapon: () => on.weapon });
    const page = () => engine.ui.getValue('character');
    return { engine, player, on, page, stat: id => page().stats.find(s => s.id === id), gear: id => page().gear.find(g => g.id === id).value };
}

test('the sheet is well formed: its clothes are wardrobe tabs and its bases are the game\'s own', () => {
    validateLibrary(read('character'));
    const registry = createEngineRegistry({ libraries }), sheet = readSheet(registry, 'character:sheet', { walk: 70 });
    const tabs = registry.listResources({ kind: 'cosmetic_tabs' }).flatMap(id => registry.getResource(id).tabs.map(t => t.category));
    for (const { category } of sheet.wears) assert.ok(tabs.includes(category), category);
    assert.equal(sheet.stats.find(s => s.property === 'flit_cooldown').base, registry.getResource('player:moves').flit.cost);
    assert.throws(() => readSheet(registry, 'character:sheet'), /base/, 'a base the game did not give');
});

test('a stat shows what it starts from and what it is now, and whether that helps her', async () => {
    const { player, stat } = await boot();
    assert.deepEqual([stat('speed').value, stat('speed').changed], ['1.4', false]);
    player.status.apply('player', 'status:neon_rush'); player.status.apply('player', 'status:jean_charm');
    assert.deepEqual([stat('speed').was, stat('speed').value, stat('speed').tone], ['1.4', '1.68', 'good']);
    assert.deepEqual([stat('detection_range').value, stat('detection_range').tone], ['0.6', 'good'], 'harder to spot is good');
});

test('every timed effect is a buff, and one with no end is not', async () => {
    const { player, page } = await boot();
    player.status.apply('player', 'augments:flit_ext_fitted'); assert.equal(page().buffs.length, 0);
    player.status.apply('player', 'status:adrenaline'); player.status.apply('player', 'status:adrenaline');
    const [buff] = page().buffs;
    assert.deepEqual([buff.name, buff.left], ['Adrenaline ×2', '1h 30m left']);
    assert.deepEqual(buff.chips.map(c => [c.text, c.tone]), [['▲ Speed ×1.21', 'good'], ['▼ Attack wait ×0.88', 'good'], ['▲ Weapon strain ×1.56', 'bad'], ['▲ Slide +0.14', 'bad']]);
    assert.equal(page().buffs, page().buffs, 'the same list while the same effects are on her');
});

test('every property a timed effect of the game changes has words on the page', () => {
    const registry = createEngineRegistry({ libraries }), { properties } = registry.getResource('character:sheet');
    for (const id of registry.listResources({ kind: 'status_effect' })) {
        const effect = registry.getResource(id); if (effect.seconds == null) continue;
        for (const m of effect.modifiers) assert.ok(properties[m.property], `${id} changes ${m.property}`);
    }
});

test('what she wears and holds is named', async () => {
    const { player, on, page, gear } = await boot(), wears = id => page().wears.find(w => w.id === id).value;
    assert.equal(wears('outfit'), 'Own clothes'); assert.equal(gear('weapon'), 'Unarmed'); assert.equal(gear('attachments'), 'None');
    on.worn = { outfit: ['Periwinkle Silk'], jewelry: ['A', 'B'] }; on.weapon = 'RB-98'; player.inventory.add('items:scrap', 1200);
    assert.deepEqual([wears('outfit'), wears('jewelry'), gear('weapon'), gear('scrap')], ['Periwinkle Silk', 'A, B', 'RB-98', '1,200']);
});

test('the page shows each place she has for an augment, the open ones last', async () => {
    const { engine, player } = await boot(), fitted = augments({ engine, player }), slots = () => engine.ui.getValue('augments').slots;
    assert.deepEqual(slots().map(s => s.name), ['Empty', 'Empty', 'Empty']);
    player.earn(3000); fitted.buy('augments:flit_ext'); fitted.fit('augments:flit_ext');
    assert.deepEqual(slots().map(s => [s.name, s.fitted]), [['PHASE WIRE', true], ['Empty', false], ['Empty', false]]);
    assert.equal(slots(), slots(), 'the same list while the same ones are fitted');
});
