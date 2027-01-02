// The House of Death's rite (rite.mjs): the cult drains what it has caught, the circle can be broken, and what was held remembers who hurt it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';
import { enemyForces } from '../enemies.mjs';
import { hazardField } from '../hazards.mjs';
import { lightSwitches } from '../light-switches.mjs';
import { relight } from '../relight.mjs';
import { readRite, rite } from '../rite.mjs';
import { bossReplay, readGauntlet, waveEncounter, wavePlan } from '../waves.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const libraries = [read('../../../engine/penthouse/examples/bar-cart.json'), ...readdirSync(new URL('../../data/libraries/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(`../../data/libraries/${f}`)), read('../../data/maps/house_of_death.json')];
const CANDLE = 'house_of_death/furn_candelabra_', CHAPEL = 'house_of_death/chapel';

/** The house on its fifth wave, her out of sight in the courtyard; `alone`: the cult with no gangers and no guard. */
async function fifth({ alone = true, saved = null } = {}) {
    const registry = createEngineRegistry({ libraries }), engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('house_of_death', class extends mapLevel {
        mapDefinition() { return { definition: { ...mapDefinition(registry, 'house_of_death:map'), views: undefined }, map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; }
    });
    const her = engine.createEntity({ kind: 'character', position: [1690, 620], collision_shape: { shape_type: 'circle', radius: 12 }, data: { team: 'player', health: 1e6, max_health: 1e6, hidden: true, visibility: 0 } }, { lifetime: 'session' });
    const hazards = hazardField({ engine }), forces = enemyForces({ engine, target: () => her, hazards, random: () => .5 }), lamps = lightSwitches({ engine, entity: her }), said = [], heard = [];
    relight({ engine, forces, lamps });
    const waves = waveEncounter({ forces, place: () => true, notify: w => said.push(w), player: { entity: her, earn() {}, inventory: { add() {} } }, random: () => .5 });
    const ritual = rite({ engine, forces, lamps, record: () => waves.record?.rite ?? null, notify: w => said.push(w) });
    for (const event of ['began', 'drunk', 'broken', 'dry', 'went']) ritual.on(event, () => heard.push(event));
    engine.registerSystem('test_waves', { afterPhysics(_c, s) { waves.update(s); } });
    await engine.loadLevel('house_of_death'); engine.start();
    const record = structuredClone(registry.getResource('waves:house_of_death'));
    if (alone) record.groups = record.groups.map(g => ['enemies:ganger', 'enemies:gatling_gunner'].includes(g.enemy) ? { ...g, from: 99 } : g);
    waves.enter(record, 'house_of_death');
    waves.restore(saved ?? { run: { id: 'house_of_death', wave: 4, delay: .05, kills: 0, size: 0, members: [], pending: [] } });
    const run = (seconds, until = () => false) => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); if (until()) return i / 60; } return null; };
    run(.5);
    const of = id => forces.list().filter(e => e.id === `enemies:${id}` && e.brain.state !== 'dead'), kill = e => engine.damage.damage(e.entity, { amount: 1e5, kind: 'shot', grace: false });
    return { engine, her, forces, lamps, waves, ritual, said, heard, run, of, kill, captive: of('captive')[0], move: position => engine.basement.physics.updateBody(her, { position, linear_velocity: [0, 0] }) };
}

test('the circle chants by candlelight, blind and deaf to her, and nothing hurts what it holds', async () => {
    const { engine, her, ritual, captive, of, run, lamps, said, heard, move } = await fifth();
    assert.equal(of('cultist').length, 6); assert.equal(ritual.chanting, 6); assert.equal(ritual.lit, 4); assert.deepEqual(heard, ['began']);
    assert.match(said[0], /6 CHANTERS — THE CHAPEL IS CHANTING/); assert.equal(lamps.isOn(CHAPEL), false, 'only candles burn');
    her.set('hidden', false); her.set('visibility', 1); move([900, 385]); engine.damage.damage(of('cultist')[0].entity, { amount: 5, kind: 'shot', from: her, grace: false }); run(2);
    assert.equal(ritual.chanting, 6, 'not one turns round');
    assert.equal(engine.damage.damage(captive.entity, { amount: 500, kind: 'shot', from: her, grace: false }), null); assert.equal(captive.brain.kept.hers, 0);
});

test('each draining makes the house stronger and the captive weaker, and the third kills it', async () => {
    const { captive, forces, ritual, run, heard, said, of, lamps } = await fifth(), ganger = forces.spawn('enemies:ganger', [1690, 900]), most = captive.entity.get('max_health');
    forces.list(); ganger.entity.set('health', 10);
    const took = run(60, () => heard.includes('drunk')); assert.ok(took > 40 && took < 48, `a whole circle fills it in 45 s (${took})`);
    assert.equal(ganger.damage_scale, 1.2); assert.equal(ganger.entity.get('health'), 30); assert.ok(ganger.ring);
    assert.ok(Math.abs(captive.entity.get('health') - most * .66) < 1); assert.deepEqual(ritual.rows.map(r => r.name), ['The draining']);
    assert.ok(run(110, () => heard.includes('dry')) > 80); assert.ok(said.includes('THEY DRANK IT DRY')); run(.2);
    assert.equal(captive.brain.state, 'dead'); assert.ok(of('cultist').every(c => !c.brain.entranced), 'they have nothing left to chant to'); assert.ok(lamps.isOn(CHAPEL)); assert.deepEqual(ritual.rows, []);
});

test('a snuffed candle slows them and calls one out to light it; with every candle out nothing is drained', async () => {
    const { captive, lamps, ritual, run } = await fifth();
    lamps.set(CANDLE + 8, false); const at = captive.brain.kept.drawn; run(.9); assert.ok(Math.abs((captive.brain.kept.drawn - at) * 45 / .9 - .75) < .03, 'three candles of four');
    assert.ok(run(4, () => ritual.chanting === 5) !== null, 'one leaves the circle'); assert.ok(run(25, () => lamps.isOn(CANDLE + 8)) !== null, 'and lights it'); assert.ok(run(15, () => ritual.chanting === 6) !== null, 'and comes back');
    for (const n of [3, 4, 8, 9]) lamps.set(CANDLE + n, false); run(.05); const still = captive.brain.kept.drawn; run(.8); assert.equal(captive.brain.kept.drawn, still);
});

test('the circle broken, it goes for the cult, and with no quarrel with her it looks at her and goes: the wave is won', async () => {
    const { her, captive, of, kill, run, heard, waves, lamps, move } = await fifth();
    move([900, 720]); for (const c of of('cultist').slice(0, 3)) kill(c); run(.2); assert.deepEqual(heard, ['began'], 'three still hold it');
    kill(of('cultist')[0]); run(.1); assert.ok(heard.includes('broken') && captive.brain.loose && lamps.isOn(CHAPEL));
    assert.ok(run(40, () => !of('cultist').length) !== null, 'it takes the last of them itself');
    assert.ok(run(12, () => heard.includes('went')) !== null); run(.3); assert.equal(her.get('health'), 1e6, 'it never touched her'); assert.ok(waves.remaining === 0 && waves.view().between); assert.equal(waves.kills, 6);
});

test('hurt by her it comes for her; the gangers fight it too, and it them', async () => {
    const { engine, her, captive, of, kill, run, move, forces } = await fifth(); move([900, 720]);
    for (const c of of('cultist')) kill(c); run(1.6); assert.equal(captive.brain.state, 'leaving', 'nobody left');
    const two = await fifth(); two.move([900, 720]); for (const c of two.of('cultist').slice(0, 4)) two.kill(c); run(.1); two.run(1.5);
    const ganger = two.forces.spawn('enemies:ganger', [900, 395], { rotation: -Math.PI / 2 }); const was = two.captive.entity.get('health');
    assert.ok(two.run(12, () => two.captive.entity.get('health') < was) !== null, 'they shoot it'); assert.ok(two.run(40, () => ganger.brain.state === 'dead') !== null, 'and it takes him');
    const three = await fifth(); three.move([900, 560]); for (const c of three.of('cultist')) three.kill(c); three.run(.1); three.engine.damage.damage(three.captive.entity, { amount: 80, kind: 'shot', from: three.her, grace: false });
    assert.ok(three.captive.brain.wronged); assert.ok(three.run(20, () => three.her.get('health') < 1e6) !== null, 'through the door after her');
    three.kill(three.captive); three.run(.2); assert.equal(three.waves.remaining, 0);
});

test('a save in the middle of it goes on from there; a loose one stays loose', async () => {
    const a = await fifth(); a.run(10); const mid = JSON.parse(JSON.stringify(a.waves.state())), b = await fifth({ saved: mid });
    assert.ok(Math.abs(b.captive.brain.kept.drawn - a.captive.brain.kept.drawn) < .02); assert.equal(b.ritual.chanting, 6);
    for (const c of b.of('cultist').slice(0, 4)) b.kill(c); b.run(2); const c = await fifth({ saved: JSON.parse(JSON.stringify(b.waves.state())) });
    assert.ok(c.captive.brain.loose); assert.ok(c.of('cultist').every(e => !e.brain.entranced)); assert.deepEqual(c.ritual.rows, []);
});

test('a rite\'s record is checked', () => { assert.throws(() => readRite({ chanter: 'a:b', captive: 'a:c', lights: 'm/x', candles: [] }), /candles/); });

test('Grum can send her back to the rite alone: the circle and what it holds, as strong as the wave she names', () => {
    const { resources } = libraries.find(l => l.library_id === 'waves'), boss = readGauntlet(resources.gauntlet).bosses.find(b => b.id === 'captive_replay'), again = bossReplay(boss, resources.house_of_death), plan = wavePlan(again, 1, () => .5, 10);
    assert.deepEqual(plan.map(p => p.id).sort(), ['enemies:captive', ...Array(6).fill('enemies:cultist')]); assert.equal(plan.at(-1).options.health, 1500); assert.ok(again.rite && !again.reward && again.last_wave === 1);
});
