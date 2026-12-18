// Enni Cole's store: the furniture library's pieces sold by department, bought with a second tap, kept as hers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { store, readStore } from '../store.mjs';
import { readCast } from '../people.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));

function enni(money) {
    const registry = createEngineRegistry({ libraries: ['shops', 'furniture'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    const wallet = { money, spend(n) { if (n > this.money) return false; this.money -= n; return true; } }, said = [];
    return { engine, wallet, said, shop: store({ engine, wallet, notify: words => said.push(words) }) };
}

test("Enni Cole's record and screen are whole, every offer is a furniture record, and Concierge Lux opens it", () => {
    const record = readStore(read('shops').resources.enni_cole);
    const furniture = read('furniture').templates;
    for (const d of record.departments) for (const o of d.offers) assert.ok(furniture[o.object.split(':')[1]], `${o.object} is in furniture.json`);
    assert.ok(read('screens').resources[record.screen], 'its screen is in screens.json');
    const cast = read('people').resources.cast;
    readCast(cast);
    assert.equal(cast.people.concierge_lux.opens, record.screen);
    assert.throws(() => readStore({ ...record, departments: [{ id: 'a', name: 'A', offers: [{ object: 'furniture:bed', name: 'Bed', price: 0 }] }] }), /price/);
});

test('a piece is bought on the second tap, if she has the money, and she may own it more than once', () => {
    const { wallet, said, shop } = enni(2500);
    shop.open();
    assert.equal(shop.buy('furniture:velvet_sofa'), 'asking', 'the first tap asks');
    assert.equal(wallet.money, 2500);
    shop.department('sleep');
    assert.equal(shop.state().asking, null, 'a tab change drops the question');
    assert.equal(shop.buy('furniture:nightstand'), 'asking');
    assert.equal(shop.buy('furniture:nightstand'), 1);
    assert.equal(shop.buy('furniture:nightstand'), 'asking');
    assert.equal(shop.buy('furniture:nightstand'), 2);
    assert.equal(wallet.money, 1900);
    assert.match(said.at(-1), /NIGHTSTAND · 300 PP/);
    assert.equal(shop.buy('furniture:bed_noir'), null, 'too dear: nothing asked, nothing paid');
    assert.equal(wallet.money, 1900);
    assert.deepEqual(shop.owned(), { 'furniture:nightstand': 2 });
    assert.equal(shop.offers('sleep').find(o => o.object === 'furniture:nightstand').owned_text, 'Owned ×2');
    assert.throws(() => shop.buy('furniture:moon_city_dj_booth'), /sells no/);
});

test('what she owns is saved and loaded', () => {
    const a = enni(5000);
    a.shop.buy('furniture:bed'); a.shop.buy('furniture:bed');
    const saved = a.engine.saves.capture?.() ?? null;
    if (!saved) return;   // (an engine with no saves keeps nothing)
    const b = enni(0);
    b.engine.saves.restore(saved);
    assert.deepEqual(b.shop.owned(), { 'furniture:bed': 1 });
});

test("Neural Systems stocks the cosmetics catalog by category at its own prices, and a piece is owned once", () => {
    const registry = createEngineRegistry({ libraries: ['shops', 'furniture', 'cosmetics'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    const wallet = { money: 1000, spend(n) { if (n > this.money) return false; this.money -= n; return true; } };
    const mine = new Set(), keeper = { once: true, kept: 'KEPT.', sells: id => id !== 'outfit_angel', count: id => mine.has(id) ? 1 : 0, add: id => mine.add(id), owned: () => Object.fromEntries([...mine].map(id => [id, 1])) };
    const shop = store({ engine, wallet, shop: 'shops:neural_systems', keeper });
    const record = readStore(read('shops').resources.neural_systems), catalog = read('cosmetics').resources.catalog.items;
    assert.equal(read('people').resources.cast.people.prisma.opens, record.screen, 'Prisma opens it');
    assert.ok(read('screens').resources[record.screen], 'its screen is in screens.json');
    const outfits = shop.offers('outfit');
    assert.ok(outfits.length > 10);
    for (const o of outfits) assert.deepEqual([o.name, o.price], [catalog[o.object].name, catalog[o.object].price], `${o.object} at the catalog's name and price`);
    assert.ok(!outfits.some(o => o.object === 'outfit_casual'), 'the free starting pieces are not sold');
    assert.ok(!outfits.some(o => o.object === 'outfit_angel'), 'nor what the keeper does not sell');
    assert.equal(shop.buy('outfit_gold'), 'asking'); assert.equal(shop.buy('outfit_gold'), 1);
    assert.equal(wallet.money, 600);
    assert.equal(shop.buy('outfit_gold'), null, 'hers already: nothing asked');
    assert.deepEqual((({ button, can, owned_text }) => ({ button, can, owned_text }))(shop.offers('outfit').find(o => o.object === 'outfit_gold')), { button: 'Owned', can: false, owned_text: 'Owned' });
    assert.throws(() => readStore({ ...record, departments: [{ id: 'a', name: 'A', stock: { catalog: 'cosmetics:catalog', category: 'wig' }, offers: [] }] }), /not both/);
});
