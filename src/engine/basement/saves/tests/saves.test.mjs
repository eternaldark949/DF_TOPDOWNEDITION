// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { saveSystem, memoryStorage, webStorage } from '../index.mjs';

/** A section over a plain object, so a test can see what was restored and reset. */
function kept(saves, name, initial, options = {}) {
    const box = { value: structuredClone(initial), resets: 0 };
    saves.section(name, { capture: () => box.value, restore: data => { box.value = data; }, reset: () => { box.value = structuredClone(initial); box.resets++; }, ...options });
    return box;
}

test('a save keeps every section and a load puts each back', () => {
    let clock = 1000;
    const saves = new saveSystem({ storage: memoryStorage(), now: () => clock });
    const wallet = kept(saves, 'wallet', { money: 100 }), place = kept(saves, 'place', { map: 'start', at: [0, 0] });
    wallet.value.money = 250; place.value = { map: 'city', at: [10, 20] };
    const written = saves.save('one', { label: 'City · 250', meta: { map: 'city' } });
    assert.equal(written.format, 'engine.save'); assert.equal(written.saved_at, 1000);
    assert.deepEqual(written.sections.wallet, { version: 1, data: { money: 250 } });
    wallet.value.money = 0; place.value = null;
    const loaded = saves.load('one');
    assert.deepEqual(wallet.value, { money: 250 }); assert.deepEqual(place.value, { map: 'city', at: [10, 20] });
    assert.equal(loaded.label, 'City · 250'); assert.equal(loaded.slot, 'one');
    clock = 2000; saves.save('two', { label: 'later' });
    assert.deepEqual(saves.list().map(s => [s.slot, s.label]), [['two', 'later'], ['one', 'City · 250']]);
    assert.equal(saves.load('empty'), null); assert.ok(saves.has('one')); saves.remove('one'); assert.ok(!saves.has('one'));
});

test('captured data is a copy: changing the game after a save does not change the save', () => {
    const saves = new saveSystem();
    const box = kept(saves, 'bag', { items: ['key'] });
    const envelope = saves.capture();
    box.value.items.push('card');
    assert.deepEqual(envelope.sections.bag.data.items, ['key']);
    saves.section('loop', { capture: () => { const a = {}; a.a = a; return a; }, restore() {}, reset() {} });
    assert.throws(() => saves.capture(), /section loop: is not JSON data/);
});

test('a new game resets every section, and a save without a section resets that one', () => {
    const saves = new saveSystem();
    const a = kept(saves, 'a', { n: 1 });
    a.value.n = 5; saves.save('old');
    const b = kept(saves, 'b', { n: 2 });   // a system added after the save was written
    b.value.n = 9; a.value.n = 7;
    saves.load('old');
    assert.deepEqual([a.value.n, b.value.n, b.resets], [5, 2, 1]);
    a.value.n = 3; saves.newGame(); assert.deepEqual([a.value.n, b.value.n], [1, 2]);
});

test('a bad save changes nothing: every check runs before any section restores', () => {
    const saves = new saveSystem();
    const first = kept(saves, 'first', { n: 1 }, { order: -1 });
    const second = kept(saves, 'second', { n: 1 }, { check: data => { if (data.n < 0) throw new TypeError('second: n is never negative'); } });
    second.value.n = -4; first.value.n = 8; saves.save('bad');
    first.value.n = 2; second.value.n = 2;
    assert.throws(() => saves.load('bad'), /never negative/);
    assert.deepEqual([first.value.n, second.value.n], [2, 2]);
});

test('older sections and saves are brought up to date by their migrations', () => {
    const storage = memoryStorage();
    const old = new saveSystem({ storage });
    const v1 = kept(old, 'bag', { coins: 3 });
    v1.value.coins = 40; old.save('slot');
    // The game has since renamed coins to money (section version 2) and moved labels into meta (save version 2).
    const saves = new saveSystem({ storage, version: 2, migrations: { 1: save => ({ ...save, meta: { ...save.meta, migrated: true } }) } });
    const bag = kept(saves, 'bag', { money: 0 }, { version: 2, migrations: { 1: data => ({ money: data.coins }) } });
    const save = saves.load('slot');
    assert.deepEqual(bag.value, { money: 40 }); assert.equal(save.version, 2); assert.equal(save.meta.migrated, true);
    const strict = new saveSystem({ storage, version: 3 });
    assert.throws(() => strict.read('slot'), /no migration from version 1/);
    const behind = new saveSystem({ storage: memoryStorage({ 'saves:x': JSON.stringify({ format: 'engine.save', version: 9, sections: {} }) }) });
    assert.throws(() => behind.read('x'), /newer than this game's 1/);
});

test('it refuses what it cannot keep, and lists an unreadable slot without failing', () => {
    const saves = new saveSystem({ storage: memoryStorage({ 'saves:broken': '{nope', 'other:thing': '{}' }) });
    assert.throws(() => saves.section('Bad Name', { capture() {}, restore() {}, reset() {} }), /lowercase name/);
    assert.throws(() => saves.section('a', { capture() {}, restore() {} }), /needs reset/);
    kept(saves, 'a', {}); assert.throws(() => kept(saves, 'a', {}), /already kept/);
    assert.throws(() => saves.save('../x'), /lowercase name/);
    assert.throws(() => saves.read('broken'), /not JSON/);
    assert.deepEqual(saves.list().map(s => [s.slot, !!s.error]), [['broken', true]]);
    assert.throws(() => new saveSystem({ storage: {} }), /storage needs read/);
});

test('it hears saves, loads, new games and removals, and a removed section is no longer kept', () => {
    const saves = new saveSystem(), heard = [];
    for (const event of ['saved', 'loaded', 'new_game', 'removed']) saves.on(event, () => heard.push(event));
    const drop = saves.section('x', { capture: () => 1, restore() {}, reset() {} });
    saves.save('s'); saves.load('s'); saves.newGame(); saves.remove('s');
    assert.deepEqual(heard, ['saved', 'loaded', 'new_game', 'removed']);
    drop(); assert.deepEqual(saves.sections, []); assert.deepEqual(saves.capture().sections, {});
});

test('webStorage reads and writes a Web Storage object', () => {
    const map = new Map();
    const local = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v), removeItem: k => map.delete(k), key: i => [...map.keys()][i] ?? null, get length() { return map.size; } };
    const saves = new saveSystem({ storage: webStorage(local), prefix: 'game' });
    kept(saves, 'a', { n: 1 }); saves.save('one');
    assert.ok(map.has('game:one')); assert.deepEqual(saves.list().map(s => s.slot), ['one']);
    assert.throws(() => webStorage({}), /Web Storage/);
});
