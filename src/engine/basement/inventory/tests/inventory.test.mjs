// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { inventory, readItem, ITEM } from '../index.mjs';

const CATALOG = {
    coin: { kind: 'item', name: 'Coin', category: 'currency', stack: null },
    pistol: { kind: 'item', name: 'Pistol', category: 'weapon', slot: 'weapon', damage: 35 },
    blade: { kind: 'item', name: 'Blade', category: 'weapon', slot: 'weapon' },
    tea: { kind: 'item', name: 'Tea', category: 'consumable', stack: 3, price: 30, status: 'rush' }
};
const bag = () => new inventory({ items: id => CATALOG[id] ?? null });

test('an item record is read with its defaults, keeps fields others read, and refuses bad ones', () => {
    const pistol = readItem(CATALOG.pistol);
    assert.deepEqual([pistol.stack, pistol.slot, pistol.damage, pistol.tags], [1, 'weapon', 35, []]);
    assert.equal(ITEM.stack, 1);
    assert.throws(() => readItem({ name: 'x', stack: 0 }), /stack is a whole number/);
    assert.throws(() => readItem({ name: 'x', slot: 'Hand' }), /slot is a lowercase name/);
    assert.throws(() => readItem({ category: 'x' }), /name is text/);
});

test('it holds counts within each stack, money without a limit, in the order picked up', () => {
    const b = bag();
    assert.equal(b.add('tea', 5), 3); assert.equal(b.add('tea'), 0); assert.equal(b.room('tea'), 0);
    assert.equal(b.add('coin', 100), 100); b.add('coin', 1e6); assert.equal(b.count('coin'), 1000100); assert.equal(b.room('coin'), Infinity);
    b.add('pistol'); assert.equal(b.add('pistol'), 0, 'one pistol at a time');
    assert.deepEqual(b.entries().map(e => [e.id, e.count]), [['tea', 3], ['coin', 1000100], ['pistol', 1]]);
    assert.deepEqual(b.entries({ category: 'weapon' }).map(e => e.id), ['pistol']);
    assert.equal(b.spend('coin', 2000000), false, 'cannot spend more than it holds'); assert.equal(b.count('coin'), 1000100);
    assert.equal(b.spend('coin', 100), true); assert.equal(b.count('coin'), 1000000);
    assert.throws(() => b.add('ghost'), /unknown item ghost/); assert.throws(() => b.add('tea', 1.5), /whole number/);
});

test('equipping puts a held item in its slot, and taking the last one away unequips it', () => {
    const b = bag(), heard = []; b.on('change', c => heard.push(c));
    b.add('pistol'); b.add('blade');
    assert.equal(b.equip('pistol'), 'weapon'); assert.equal(b.equipped('weapon'), 'pistol');
    b.equip('blade'); assert.deepEqual(b.slots(), { weapon: 'blade' }, 'one item a slot');
    assert.throws(() => b.equip('tea'), /no slot/); assert.throws(() => bag().equip('pistol'), /not held/);
    b.remove('blade'); assert.equal(b.equipped('weapon'), null);
    assert.deepEqual(heard.map(c => c.equipped ?? c.change), [1, 1, true, true, -1]);
});

test('its state is plain data: a save puts it back, and a bad one is refused before anything changes', () => {
    const b = bag(); b.add('coin', 250); b.add('pistol'); b.equip('pistol');
    const saved = JSON.parse(JSON.stringify(b.state()));
    assert.deepEqual(saved, { items: [['coin', 250], ['pistol', 1]], equipped: { weapon: 'pistol' } });
    const c = bag().restore(saved); assert.deepEqual([c.count('coin'), c.equipped('weapon')], [250, 'pistol']);
    assert.throws(() => c.restore({ items: [['tea', 9]], equipped: {} }), /does not fit/);
    assert.throws(() => c.restore({ items: [['ghost', 1]], equipped: {} }), /unknown item/);
    assert.throws(() => c.restore({ items: [['coin', 1]], equipped: { weapon: 'pistol' } }), /not held/);
    assert.equal(c.count('coin'), 250, 'unchanged by the refused saves');
    c.restore(null); assert.deepEqual(c.entries(), []);
});
