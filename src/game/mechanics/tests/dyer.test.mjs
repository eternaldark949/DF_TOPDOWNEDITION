// The Clothing Dyer on the engine with the game's own data: its rules, the colours an outfit can be dyed, a dye laid
// over a garment's values (its seam following), and the screen's flow: pick, preview on her, pay per piece, reset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { playerState } from '../player-state.mjs';
import { dyer, readDyer, dyedValues, dyeSlots } from '../dyer.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const rules = readDyer(read('shops').resources.clothing_dyer);
const catalog = read('cosmetics').resources.catalog.items;

test('the dyer record reads: classic\'s fee and its 24 colours, standing in her bedroom once the workbench makes it', () => {
    assert.deepEqual([rules.fee, rules.palette.length, rules.palette[0], rules.station.map, rules.flag], [20, 24, ['#0c0c0e', 'Onyx'], 'apt_949', 'home.clothing_dyer']);
    const recipe = read('shops').resources.workbench.recipes.find(r => r.id === 'clothing_dyer');
    assert.deepEqual([recipe.flag, recipe.scrap, recipe.kind], [rules.flag, 1000, 'home']);
    assert.throws(() => readDyer({ ...rules, fee: 0 }), /fee/);
    assert.throws(() => readDyer({ ...rules, keys: ['top', 'nope'] }), /label/);
});

test('an outfit\'s colours to dye, and a dye laid over a garment with its seam a step away as before', () => {
    assert.deepEqual(dyeSlots(catalog.outfit_casual, rules).map(s => [s.key, s.color]), [['top', '#111111'], ['bottom', '#e0e0e0'], ['shoes', '#ffffff']]);
    const own = { top: '#111111', top_seam: '#2f2a35' };
    assert.deepEqual(dyedValues(own, { top: '#8A2BE2' }, rules.companions), { top: '#8a2be2', top_seam: '#a844ff' });
    assert.deepEqual(own, { top: '#111111', top_seam: '#2f2a35' }, 'left alone');
    assert.equal(dyedValues(own, {}, rules.companions), own);
    assert.deepEqual(dyedValues(own, { bottom: '#ffffff' }, rules.companions), own, 'a dye for a piece it lacks changes nothing');
});

function bench() {
    const registry = createEngineRegistry({ libraries: ['items', 'status', 'player', 'time', 'shops'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    const her = engine.createEntity({ kind: 'character', position: [0, 0] }, { lifetime: 'session' });
    const player = playerState({ engine, entity: her }), said = [], dyes = new Map(), tried = [];
    let worn = 'outfit_casual';
    const wardrobe = {
        outfits: () => ['outfit_casual', 'outfit_crimson'].map(id => ({ id, name: catalog[id].name, item: catalog[id] })),
        outfit: () => worn, wearOutfit: id => { worn = id; },
        dyes: id => dyes.get(id) ?? null, setDyes: (id, d) => { if (Object.keys(d).length) dyes.set(id, d); else dyes.delete(id); },
        tryOn: (id, d) => tried.push(d)
    };
    return { engine, player, said, dyes, tried, worn: () => worn, d: dyer({ engine, player, wardrobe, notify: w => said.push(w) }) };
}

test('the dyer: she picks a piece and a colour and sees it on her, pays 20 scrap a piece to keep it, and goes back free', () => {
    const { engine, player, said, dyes, tried, d } = bench();
    d.open();
    let v = engine.ui.getValue('dye');
    assert.deepEqual([v.outfit, v.dyed_text, v.piece, v.apply_text, v.can_apply], ['Street Casual', 'Its own colours', 'Top', 'Dye', false]);
    d.color('#8a2be2'); d.piece('shoes'); d.color('#e8c27a');
    assert.deepEqual(tried.at(-1), { top: '#8a2be2', shoes: '#e8c27a' }, 'shown on her before it is paid for');
    v = engine.ui.getValue('dye');
    assert.deepEqual([v.apply_text, v.can_apply, v.pieces.filter(p => p.changed).map(p => p.key)], ['Dye 2 · 40 scrap', false, ['top', 'shoes']]);
    assert.equal(d.apply(), false); assert.equal(said.at(-1), 'NOT ENOUGH SCRAP (40 NEEDED)');
    player.inventory.add('items:scrap', 50);
    assert.equal(d.apply(), true);
    assert.deepEqual([dyes.get('outfit_casual'), player.inventory.count('items:scrap'), said.at(-1), tried.at(-1)], [{ top: '#8a2be2', shoes: '#e8c27a' }, 10, 'STREET CASUAL: DYED', null]);
    player.inventory.add('items:scrap', 20);
    d.piece('top'); d.color('#111111'); d.apply();   // (dyed back to its own colour: no dye on it, and it still costs a piece)
    assert.deepEqual(dyes.get('outfit_casual'), { shoes: '#e8c27a' });
    assert.equal(d.reset(), 'asking'); assert.equal(d.reset(), true);
    assert.equal(dyes.has('outfit_casual'), false, 'its own colours, free');
    assert.equal(player.inventory.count('items:scrap'), 10);
    engine.dispose();
});

test('picking another outfit puts it on and drops the choices not yet paid for', () => {
    const { engine, d, worn, tried } = bench();
    d.open(); d.color('#2a5cff');
    d.pick('outfit_crimson');
    assert.deepEqual([worn(), d.changes(), tried.at(-1)], ['outfit_crimson', [], null]);
    assert.equal(d.pick('outfit_nobody'), false);
    engine.dispose();
});
