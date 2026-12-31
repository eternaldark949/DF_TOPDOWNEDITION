// Her gear on the engine with the game's own data: attachments that make her shots and cuts harder, a blade's wounds
// stacking, Vampiric Fists drinking from her punches, the laser's line from her drawn gun, Golden Child's stuck orbs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { gear, readAttachment, readMirror } from '../gear.mjs';
import { glassShow } from '../mirror-glass.mjs';
import { meleeStrike } from '../melee.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena({ aim = () => null, ...options } = {}) {
    const registry = createEngineRegistry({ libraries: ['items', 'status', 'player', 'time', 'weapons', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [0, 0], data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const player = playerState({ engine, entity: her });
    const kit = gear({ engine, player, aim, ...options });
    const wear = (...ids) => { for (const id of ids) { player.inventory.add(`items:${id}`); assert.ok(player.toggleEquipment(`items:${id}`)); } };
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, registry, her, player, kit, wear, run };
}
const foe = (engine, at = [100, 0], health = 400) => engine.createEntity({ template: 'engine:character', position: at, data: { team: 'hostile', health, max_health: health } });

test('every attachment the data has reads, and a bad block says what is wrong', () => {
    const items = read('items').resources;
    const worn = Object.entries(items).filter(([, item]) => item.category === 'attachment');
    assert.deepEqual(worn.map(([id]) => id), ['laser_sight', 'mirror_blade', 'blood_muzzle', 'crimson_edge', 'vampiric_fists']);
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

const shoot = (engine, from, to, data = {}) => {
    const [dx, dy] = [to[0] - from.position[0], to[1] - from.position[1]], d = Math.hypot(dx, dy);
    return engine.createEntity({ template: 'weapons:round', position: [from.position[0] + dx / d * 20, from.position[1] + dy / d * 20], rotation: Math.atan2(dy, dx), direction: [dx / d, dy / d],
        owner_id: from.entity_id, look: { values: { color: '#ff3355', core: '#ffffff' } }, data: { damage: 40, team: 'hostile', ...data } });
};

test('the Mirrored Glass: all she deals is 35% harder, and its shield turns 90 of shots back at the shooter, then recharges', async () => {
    let glass = false;
    const said = [], turned = [];
    const { engine, her, kit, run } = await arena({ mirrored: () => glass, notify: w => said.push(w) }), ganger = foe(engine, [200, 0]);
    kit.on('deflected', e => turned.push(e.by));
    assert.equal(engine.damage.damage(ganger, { amount: 20, kind: 'cut', from: her, grace: false }).amount, 20);
    glass = true;
    assert.equal(engine.damage.damage(ganger, { amount: 20, kind: 'cut', from: her, grace: false }).amount, 27);
    const before = ganger.get('health');
    shoot(engine, ganger, her.position); run(.8);
    assert.deepEqual([her.get('health'), turned, kit.shield().charge], [100, ['glass'], 50], 'turned, 40 of its 90 spent');
    assert.ok(ganger.get('health') < before - 40, `back at the ganger (${before} to ${ganger.get('health')})`);
    shoot(engine, ganger, her.position); shoot(engine, ganger, [her.position[0], her.position[1] + 4]); run(.4);
    assert.ok(kit.shield().spent && said.includes('MIRRORED GLASS — RECHARGING'), 'the shot that spends it is still turned');
    assert.equal(her.get('health'), 100);
    shoot(engine, ganger, her.position); run(.5);
    assert.equal(her.get('health'), 60, 'spent, a shot reaches her');
    run(3);
    assert.deepEqual([kit.shield().spent, kit.shield().charge, said.at(-1)], [false, 90, 'MIRRORED GLASS — RESTORED']);
    engine.dispose();
});

test('the Mirrored Glass blunts a blow by hand: 40% stopped and given back, out of the same shield, until it breaks', async () => {
    const heard = [];
    const { engine, her, kit, run } = await arena({ mirrored: () => true }), hunter = foe(engine, [40, 0], 2000), far = foe(engine, [400, 0]);
    her.set('max_health', 5000); her.set('health', 5000); kit.on('glass', e => heard.push(e.what));
    const blow = (from, more = {}) => engine.damage.damage(her, { amount: 50, kind: 'cut', from, direction: [-1, 0], grace: false, ...more }).amount;
    assert.equal(blow(hunter), 30, '40% stopped');
    assert.equal(Math.round(hunter.get('health')), 1980, 'and given back, no harder for her +35%');
    assert.deepEqual([kit.shield().charge, kit.shield().showing, heard], [70, 'hit', ['blow']]);
    assert.equal(blow(hunter, { kind: 'blunt' }), 30, 'blunt blows too');
    assert.equal(blow(far), 50, 'not a claim from across the room');
    assert.equal(blow(hunter, { kind: 'burn' }), 50, 'nor a burn'); assert.equal(blow(null), 50, 'nor a hit from nobody');
    assert.equal(kit.shield().charge, 50);
    blow(hunter); blow(hunter); assert.equal(blow(hunter), 30, 'the blow that breaks it is still blunted');
    assert.deepEqual([kit.shield().spent, kit.shield().showing, heard.at(-1)], [true, 'broke', 'broke']);
    const left = hunter.get('health'); assert.equal(blow(hunter), 50, 'broken, it lands whole'); assert.equal(hunter.get('health'), left);
    run(3.1); assert.deepEqual([kit.shield().spent, kit.shield().showing, heard.at(-1)], [false, 'whole', 'broke'], 'whole again: its line is being drawn');
    run(.4); assert.deepEqual([kit.shield().showing, heard.at(-1)], ['whole', 'whole'], 'and it clinks as the ends meet');
    run(1); assert.equal(kit.shield().showing, null, 'then nothing shows');
    blow(hunter); run(1.8); assert.deepEqual([kit.shield().charge, kit.shield().showing, heard.at(-1)], [90, 'topped', 'blow'], 'only worn: a quiet light, no clink');
    // a blow whose answer kills whoever struck
    const weak = foe(engine, [30, 0], 5); blow(weak); assert.ok(weak.destroyed || weak.get('dead') || weak.get('health') <= 0);
    engine.dispose();
});

test('the glass shows each thing for a moment, more cracks the more it is worn, then nothing', () => {
    const show = glassShow('220, 240, 255');
    assert.deepEqual(show.steps(), []);
    const drawn = (what, how) => { show.show(what, how); show.updateState(.1); return show.steps().length; };
    assert.ok(drawn('hit', { worn: .9 }) > drawn('hit', { worn: .1 }));
    for (const what of ['hit', 'broke', 'whole', 'topped']) { assert.ok(drawn(what) > 0, what); show.updateState(1); assert.deepEqual([show.showing, show.steps()], [null, []]); }
    assert.throws(() => show.show('smoke'), /The glass shows/);
    assert.throws(() => readMirror({ kind: 'mirror', glass: { damage: 1, shield: 1, recharge: 1, delay: 0, melee: 1, near: 1 } }), /melee/);
});

test('the Mirror Blade turns a round her cut meets back at whoever fired it; without a cut it lands', async () => {
    let swing = null;
    const turned = [];
    const { engine, her, kit, wear, run } = await arena({ cut: () => swing }), ganger = foe(engine, [300, 0]);
    kit.on('deflected', e => turned.push([e.by, e.shooter === ganger]));
    wear('mirror_blade');
    swing = { facing: 0, reach: 38, arc: 1.5 };
    const round = shoot(engine, ganger, her.position); run(1.2);
    assert.ok(round.destroyed);
    assert.deepEqual([her.get('health'), turned], [100, [['blade', true]]]);
    assert.ok(ganger.get('health') <= 400 - 40, 'it hits the ganger');
    swing = { facing: Math.PI, reach: 38, arc: 1.5 };
    shoot(engine, ganger, her.position); run(1);
    assert.equal(her.get('health'), 60, 'a cut the other way meets nothing');
    engine.dispose();
});

test('every cut of a quick blade lands on a hunter, inside the last one\'s grace too; a swarm\'s blows on her still wait for hers', async () => {
    const { engine, her, run } = await arena(), hunter = foe(engine, [30, 0], 4000), grace = read('enemies').resources.hunter.hit_grace;
    for (const id of ['maiden_kukri', 'maiden_kukris', 'golden_retribution']) {
        const weapon = engine.directory.assets.getTemplate('weapons:' + id).data; assert.ok(weapon.fire_interval < grace, `${id} is quicker than the grace`);
        hunter.set('hit_grace', grace); let landed = 0;
        for (let i = 0; i < 6; i++) { landed += meleeStrike(engine, her, { ...weapon, push: 0 }, { facing: 0, grace: false }).length; run(weapon.fire_interval); }
        assert.equal(landed, 6, id);
    }
    her.set('hit_grace', .5); const claw = { damage: 5, reach: 40, push: 0 };
    assert.deepEqual([meleeStrike(engine, hunter, claw, { facing: Math.PI }).length, meleeStrike(engine, hunter, claw, { facing: Math.PI }).length], [1, 0]);
    engine.dispose();
});

test('a maiden\'s blade cuts demons 40% harder and her blades drink from their cuts; punches and bleeds do neither', async () => {
    const { engine, her, kit } = await arena(), demon = foe(engine), ganger = foe(engine); demon.set('nature', 'demon');
    const weapon = id => engine.directory.assets.getTemplate('weapons:' + id).data;
    const land = (id, target) => { her.set('health', 50); let amount; kit.strike(weapon(id), {}, w => { amount = engine.damage.damage(target, { amount: w.damage, kind: w.damage_kind, from: her, grace: false }).amount; }); return [amount, her.get('health') - 50]; };
    assert.deepEqual([land('maiden_kukri', ganger), land('maiden_kukri', demon)].map(([a, h]) => [Math.round(a * 10) / 10, h]), [[28, 2], [39.2, 2]]);
    assert.deepEqual(land('maiden_kukris', ganger), [28, 1]); assert.deepEqual(land('blood_pact', demon), [45, 5]); assert.deepEqual(land('golden_retribution', demon), [16, 0]);
    her.set('health', 50); engine.damage.damage(demon, { amount: 20, kind: 'cut', from: her, grace: false }); assert.equal(her.get('health'), 50, 'only a strike of hers drinks');
    const enemies = read('enemies').resources; assert.equal(enemies.hunter.nature, 'demon');
    engine.dispose();
});
