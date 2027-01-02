// The player's state on the engine with the game's own data: new game, money, items, status effects, saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry, validateLibrary } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const libraries = ['items', 'status', 'player', 'time'].map(name => read(`../../data/libraries/${name}.json`));
const boot = () => {
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    const entity = engine.createEntity({ kind: 'character', position: [0, 0] }, { lifetime: 'session' });
    return { engine, player: playerState({ engine, entity }) };
};

test('the libraries validate, and every item names an effect the data has', () => {
    for (const library of libraries) validateLibrary(library);
    const registry = createEngineRegistry({ libraries });
    for (const id of registry.listResources({ kind: 'item' })) { const { status } = registry.getResource(id); if (status) assert.equal(registry.getResource(status).kind, 'status_effect', id); }
    for (const [id] of registry.getResource('player:start').items) assert.equal(registry.getResource(id).kind, 'item', id);
});

test('a new game starts as classic did: full health, 100 PP and the loadout', () => {
    const { engine, player } = boot();
    assert.deepEqual([player.health, player.max_health, player.money], [100, 100, 100]);
    assert.deepEqual(player.inventory.entries({ category: 'weapon' }).map(e => e.id), ['items:pistol_fpx', 'items:sniper_sara', 'items:rifle_rb98', 'items:pistol_anavia', 'items:sniper_sr86', 'items:maiden_kukri', 'items:blood_pact', 'items:gatling', 'items:luminary_torch']);
    const shown = engine.ui.getValue('player');
    assert.deepEqual({ ...shown, items: shown.items.length }, { health: 100, max_health: 100, health_share: 1, money: 100, pp: 100, effects: [], items: 9 });
    assert.deepEqual(shown.items[0], { id: 'items:pistol_fpx', icon: '🔫', name: 'FP-X', category: 'weapon', description: 'The Freelancer experimental pistol. Packs quite a punch.', count: 1, count_text: '', note: ' · equip', equipped: false, usable: true, slot_item: true });
    assert.equal(player.toggleEquipment('items:pistol_fpx'), true);
    assert.equal(engine.ui.getValue('player').items[0].equipped, true);
    assert.equal(player.toggleEquipment('items:pistol_fpx'), false);
    assert.equal(engine.ui.getValue('player').items[0].equipped, false);
    assert.equal(player.inventory.count('items:pistol_fpx'), 1);
    engine.dispose();
});

test('she wears two attachments at once, as classic did', () => {
    const { engine, player } = boot();
    for (const id of ['items:laser_sight', 'items:blood_muzzle', 'items:crimson_edge']) player.inventory.add(id);
    assert.equal(player.max_attachments, 2);
    assert.equal(player.toggleEquipment('items:laser_sight'), true);
    assert.equal(player.toggleEquipment('items:blood_muzzle'), true);
    assert.equal(player.full('items:crimson_edge'), true);
    assert.equal(player.toggleEquipment('items:crimson_edge'), false, 'a third stays off');
    assert.equal(player.full('items:laser_sight'), false, 'one worn can come off');
    assert.deepEqual(player.attachments(), ['items:laser_sight', 'items:blood_muzzle']);
    player.toggleEquipment('items:laser_sight');
    assert.equal(player.toggleEquipment('items:crimson_edge'), true);
    assert.equal(player.full('items:pistol_fpx'), false, 'a weapon is not an attachment');
    engine.dispose();
});

test('money buys a drink, and the drink is a status effect that runs on the world clock and then ends', async () => {
    const { engine, player } = boot(), ended = [];
    player.on('status_ended', e => ended.push(e.id));
    assert.ok(player.buy('items:bubble_tea')); assert.equal(player.money, 70);
    assert.ok(player.use('items:bubble_tea')); assert.equal(player.inventory.count('items:bubble_tea'), 0);
    assert.ok(Math.abs(player.value('speed', 70) - 84) < 1e-9, 'Bubble Fever: 1.2 times as fast');
    assert.deepEqual(engine.ui.getValue('player').effects.map(e => [e.label, e.left]), [['BUBBLE FEVER', '2h 00m']]);
    // It lasts two hours of the world's clock: with the clock run at an hour a second of play, two seconds of steps.
    engine.registerLevel('room', gameLevel); await engine.loadLevel('room'); engine.start(); engine.time.setSpeed(3600);
    const steps = seconds => { for (let i = 0; i < Math.round(seconds / engine.basement.physics.config.fixed_step); i++) engine.updateState(); };
    steps(1.9); assert.ok(player.status.has('player', 'status:neon_rush'));
    steps(0.2);
    assert.deepEqual(ended, ['status:neon_rush']); assert.equal(player.value('speed', 70), 70);
    player.spend(70); assert.equal(player.buy('items:bubble_tea'), false, 'no money, no tea'); assert.equal(player.money, 0);
    engine.dispose();
});

test('a save keeps health, money, items and effects; New Game puts the start back', () => {
    const { engine, player } = boot();
    player.setHealth(35); player.earn(240); player.buy('items:stellar_lemonade'); player.use('items:stellar_lemonade'); player.toggleEquipment('items:maiden_kukri');
    engine.saves.save('slot_1');
    engine.saves.newGame();
    assert.deepEqual([player.health, player.money, player.inventory.equipped('weapon'), player.status.active('player').length], [100, 100, null, 0]);
    engine.saves.load('slot_1');
    assert.deepEqual([player.health, player.money, player.inventory.equipped('weapon')], [35, 265, 'items:maiden_kukri']);
    assert.ok(player.status.has('player', 'status:stellar_rush'));
    const bad = engine.saves.capture(); bad.sections['player.vitals'].data.health = 500; bad.sections['player.inventory'].data.items.push(['items:nothing', 1]);
    assert.throws(() => engine.saves.restore(bad), /player\.vitals/); assert.equal(player.health, 35, 'a bad save changes nothing');
    engine.dispose();
});

test('a save from before her gatling is given it on load (the start record\'s grants), and keeps what it had', () => {
    const { engine, player } = boot();
    player.inventory.remove('items:gatling');
    const old = engine.saves.capture();
    assert.ok(!old.sections['player.inventory'].data.items.some(([id]) => id === 'items:gatling'));
    engine.saves.newGame(); player.earn(5);
    engine.saves.restore(old);
    assert.equal(player.inventory.count('items:gatling'), 1);
    assert.equal(player.money, 100);
    engine.saves.restore(engine.saves.capture());
    assert.equal(player.inventory.count('items:gatling'), 1, 'given once, not again on every load');
    engine.dispose();
});

test("her health comes back by itself as classic's did: 5 HP a second, once 10 s have passed since her last hit", async () => {
    const { engine, player } = boot();
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    engine.damage.damage(player.entity, { amount: 40, grace: false });
    assert.equal(player.health, 60);
    run(9.5); assert.equal(player.health, 60, 'nothing before 10 s');
    run(2.6); assert.equal(player.health, 70, 'two ticks after it');
    engine.damage.damage(player.entity, { amount: 10, grace: false }); run(9.5);
    assert.equal(player.health, 60, 'a hit starts the wait again');
    run(20); assert.equal(player.health, 100, 'never past her max');
    engine.dispose();
});

test('coffee: each cup quickens her hands and feet, and a sixth is refused and kept', () => {
    const { engine, player } = boot(), full = [], coffee = 'items:hot_coffee'; player.on('status_full', ({ effect }) => full.push(effect.full));
    player.inventory.add(coffee, 6); let wait = 1, speed = 1;
    for (let cup = 1; cup <= 5; cup++) { assert.ok(player.use(coffee)); const now = [player.value('fire_cooldown', 1), player.value('speed', 1)]; assert.ok(now[0] < wait && now[1] > speed, `cup ${cup}`); [wait, speed] = now; }
    assert.equal(player.use(coffee), null); assert.equal(player.inventory.count(coffee), 1); assert.equal(full.length, 1); assert.equal(player.value('fire_cooldown', 1), wait);
    engine.dispose();
});

test('bubble tea lets her pick one of two, which holds until the fever ends, is refreshed by another cup, and is remembered', () => {
    const { engine, player, steps } = boot(), tea = 'items:bubble_tea'; player.inventory.add(tea, 3);
    assert.deepEqual(player.choices(tea).map(c => c.id), ['trail', 'shield']); assert.equal(player.choices('items:jean_soda'), null);
    player.use(tea, 'shield'); assert.deepEqual([player.value('pearls', 0), player.value('bubble_shield', 0), player.value('bubble_trail', 0)], [1, 1, 0]);
    assert.equal(player.choices(tea), null, 'nothing to pick while it holds'); player.use(tea, 'trail'); assert.deepEqual([player.value('bubble_shield', 0), player.value('bubble_trail', 0)], [1, 0]);
    assert.match(engine.ui.getValue('player').effects[0].label, /BUBBLE SHIELD/);
    const saved = engine.saves.capture(); player.status.clear('player'); assert.deepEqual(player.choices(tea).map(c => c.last), [false, true]); assert.ok(saved.sections['player.choices']);
    engine.dispose();
});

test('equipping another weapon keeps the one she had as her second, a swap trades them, and the save keeps both', () => {
    const { engine, player } = boot(), [a, b, c] = ['items:pistol_anavia', 'items:rifle_rb98', 'items:maiden_kukri'], now = () => [player.inventory.equipped('weapon'), player.second];
    assert.equal(player.swap(), null); player.toggleEquipment(a); assert.deepEqual(now(), [a, null]); player.toggleEquipment(b); assert.deepEqual(now(), [b, a]);
    assert.equal(player.swap(), a); assert.deepEqual(now(), [a, b]); player.toggleEquipment(c); assert.deepEqual(now(), [c, a]);
    assert.equal(engine.ui.getValue('player').items.find(i => i.id === a).tag, 'SECOND');
    const saved = engine.saves.capture(); player.toggleEquipment(c); assert.deepEqual(now(), [null, a], 'her hands empty, her second stays'); player.swap(); assert.deepEqual(now(), [a, null]);
    engine.saves.restore(saved); assert.deepEqual(now(), [c, a]); player.inventory.remove(a); assert.deepEqual(now(), [c, null], 'one she no longer has is no second');
    const old = structuredClone(saved); delete old.sections['player.second']; engine.saves.restore(old); assert.deepEqual(now(), [c, null], 'a save from before there was one'); engine.dispose();
});
