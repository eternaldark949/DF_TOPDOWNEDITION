// Her gear on the engine with the game's own data: attachments that make her shots and cuts harder, a blade's wounds
// stacking, Vampiric Fists drinking from her punches, the laser's line from her drawn gun, Golden Child's stuck orbs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { gear, readAttachment } from '../gear.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena({ aim = () => null } = {}) {
    const registry = createEngineRegistry({ libraries: ['items', 'status', 'player', 'time', 'weapons'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [0, 0], data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const player = playerState({ engine, entity: her });
    const kit = gear({ engine, player, aim });
    const wear = (...ids) => { for (const id of ids) { player.inventory.add(`items:${id}`); assert.ok(player.toggleEquipment(`items:${id}`)); } };
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, registry, her, player, kit, wear, run };
}
const foe = (engine, at = [100, 0], health = 400) => engine.createEntity({ template: 'engine:character', position: at, data: { team: 'hostile', health, max_health: health } });

test('every attachment the data has reads, and a bad block says what is wrong', () => {
    const items = read('items').resources;
    const worn = Object.entries(items).filter(([, item]) => item.category === 'attachment');
    assert.deepEqual(worn.map(([id]) => id), ['laser_sight', 'blood_muzzle', 'crimson_edge', 'vampiric_fists']);
    for (const [id, item] of worn) readAttachment(item.attachment, id);
    assert.throws(() => readAttachment({ gun_damage: 0 }), /multiplier/);
    assert.throws(() => readAttachment({ lifesteal: 2 }), /share/);
    assert.throws(() => readAttachment({ laser: { reach: 300, width: 1, alpha: .5, color: 'red' } }), /r, g, b/);
});

test('the muzzle makes her rounds hit 75% harder and the edge her cuts 50%: hers, and only while worn', async () => {
    const { engine, her, kit, wear, player } = await arena(), ganger = foe(engine);
    const hit = (kind, from = her) => engine.damage.damage(ganger, { amount: 20, kind, from, grace: false }).amount;
    assert.deepEqual([hit('shot'), hit('cut')], [20, 20]);
    wear('blood_muzzle', 'crimson_edge');
    assert.deepEqual([hit('shot'), hit('cut'), hit('blunt'), hit('shot', ganger)], [35, 30, 20, 20]);
    assert.equal(kit.value('gun_damage'), 1.75);
    player.toggleEquipment('items:blood_muzzle');
    assert.equal(hit('shot'), 20, 'taken off');
    engine.dispose();
});

test('with the Crimson Edge her blade\'s wounds stack five deep; without it they do not stack', async () => {
    const { engine, her, kit, wear } = await arena(), ganger = foe(engine);
    const kukri = engine.directory.assets.getTemplate('weapons:maiden_kukri').data;
    const cut = () => kit.strike(kukri, {}, weapon => { engine.damage.damage(ganger, { amount: 1, kind: 'cut', from: her, grace: false }); engine.damage.afflict(ganger, { ...weapon.wound, from: her }); return weapon; });
    assert.equal(cut().wound.stack, undefined);
    cut(); assert.equal(engine.damage.woundsOf(ganger)[0].stacks, 1, 'a plain kukri keeps one wound');
    wear('crimson_edge');
    for (let i = 0; i < 6; i++) cut();
    const [bleed] = engine.damage.woundsOf(ganger);
    assert.deepEqual([bleed.stacks, bleed.dps], [5, 30], 'five deep, 6 a second each');
    const fists = kit.strike({ damage: 15, damage_kind: 'blunt' }, {}, weapon => weapon);
    assert.equal(fists.wound, undefined, 'a punch is left as it is');
    engine.dispose();
});

test('Vampiric Fists: her punches heal 15% of what they deal, a haymaker 30% and opens a bleed; only her punches', async () => {
    const { engine, her, kit, wear } = await arena(), ganger = foe(engine);
    her.set('health', 50);
    const punch = (haymaker, kind = 'blunt') => kit.strike({ damage: 20, damage_kind: kind }, { haymaker }, () => engine.damage.damage(ganger, { amount: 20, kind, from: her, grace: false }));
    punch(false); assert.equal(her.get('health'), 50, 'not worn');
    wear('vampiric_fists');
    punch(false); assert.equal(her.get('health'), 53);
    punch(true); assert.equal(her.get('health'), 59);
    assert.deepEqual(engine.damage.woundsOf(ganger).map(w => [w.kind, w.dps]), [['bleed', 5]]);
    punch(false, 'cut'); assert.equal(her.get('health'), 59, 'a cut drinks nothing');
    engine.damage.damage(ganger, { amount: 20, kind: 'blunt', from: her, grace: false });
    assert.equal(her.get('health'), 59, 'a blow outside her strike (a slam) drinks nothing');
    engine.dispose();
});

test('the Laser Sight draws a line from her drawn gun to the first wall, or its reach', async () => {
    let aim = null;
    const { engine, kit, wear, run } = await arena({ aim: () => aim });
    aim = { from: [10, 0], angle: 0 };
    assert.equal(kit.laser(), null, 'not worn');
    wear('laser_sight');
    const line = kit.laser();
    assert.deepEqual([line.from, line.angle, line.far, line.laser.color], [[10, 0], 0, 300, '255, 40, 50']);
    engine.createEntity({ kind: 'static', position: [130, 0], collision_shape: { shape_type: 'box', dimensions: [20, 60] } }, { lifetime: 'session' });
    run(1 / 30);
    assert.ok(Math.abs(kit.laser().far - 110) < 2, `to the wall (${kit.laser().far})`);
    aim = null; assert.equal(kit.laser(), null, 'no gun drawn');
    engine.dispose();
});

test('Golden Child\'s rounds stick: an orb for each, burning as long as their wound, up to four', async () => {
    const { engine, her, kit, run } = await arena(), ganger = foe(engine, [120, 0], 2000);
    const data = engine.directory.assets.getTemplate('weapons:golden_child').data;
    assert.deepEqual([data.wound.kind, data.wound.stack, data.sticks], ['burn', 4, true]);
    const fire = () => { engine.createEntity({ kind: 'projectile', position: [20, 0], direction: [1, 0], speed: 900, lifetime: 1, owner_id: her.entity_id, collision_shape: { shape_type: 'circle', radius: 1 },
        data: { damage: 18, team: 'player', wound: data.wound, sticks: true } }); run(.25); };
    fire();
    assert.deepEqual(kit.orbs().map(o => o.count), [1]);
    for (let i = 0; i < 4; i++) fire();
    assert.deepEqual(kit.orbs().map(o => o.count), [4], 'four at most');
    assert.ok(ganger.get('health') < 2000 - 5 * 18, 'and they burn');
    run(2.5);
    assert.deepEqual(kit.orbs(), [], 'gone with the burn');
    engine.dispose();
});
