// The enemies on the engine with the game's own data: the ganger's brain sees, telegraphs and shoots with damage
// that lands, loses sight and suppresses, searches and gives up; hits alert it; a blade cuts and bleeds; deaths clear.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces, readEnemy } from '../enemies.mjs';
import { meleeStrike } from '../melee.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [200, 0]) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: at, data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, registry, her, forces, run };
}

test('every enemy record reads, and its weapon is a weapon with damage', () => {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons'].map(read) });
    for (const id of registry.listResources({ kind: 'enemy' })) { const k = readEnemy(registry.getResource(id), id); assert.ok(registry.getTemplate(k.weapon).data.damage > 0, id); }
    assert.throws(() => readEnemy({ kind: 'enemy', brain: 'dancer' }), /brains/);
});

test('a ganger that sees her turns, telegraphs, and its rounds take her health', async () => {
    const { engine, her, forces, run } = await arena(), states = [], shots = [];
    const ganger = forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    forces.on('state', ({ to }) => states.push(to)); forces.on('shot', s => shots.push(s));
    let telegraphed = false; engine.registerSystem('watch', { afterPhysics() { if (ganger.brain.telegraph && !shots.length) telegraphed = true; } });
    run(4);
    assert.deepEqual(states.slice(0, 2), ['suspicious', 'alert']);
    assert.ok(telegraphed, 'the first shot comes after a telegraph');
    assert.ok(shots.length >= 3 && shots.every(s => s.round.get('damage') === 10 && s.round.get('team') === 'hostile'));
    assert.ok(her.get('health') < 100, 'the rounds landed');
    engine.dispose();
});

test('its rounds knock her back along their flight, harder the more they hurt; a Gatling Gunner stands against shoves', async () => {
    const { engine, her, forces, run } = await arena([200, 0]);
    forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    let furthest = 200; engine.registerSystem('watch_knock', { afterPhysics() { furthest = Math.max(furthest, her.position[0]); } });
    const hits = []; engine.damage.on('hit', h => { if (h.target === her) hits.push(h); });
    run(4);
    assert.ok(hits.length >= 2, `hit (${hits.length})`);
    assert.ok(furthest - 200 > 15 * hits.length * .6, `knocked back about 24 a hit (${(furthest - 200).toFixed(1)} for ${hits.length})`);
    const gunner = forces.spawn('enemies:gatling_gunner', [0, 800], { rotation: 0 }), ganger = forces.spawn('enemies:ganger', [400, 800], { rotation: 0 });
    for (const e of [gunner, ganger]) engine.damage.damage(e.entity, { amount: 10, direction: [0, 1], push: 2400, grace: false });
    const speed = e => Math.hypot(...e.entity.motor.getKnock());
    assert.ok(Math.abs(speed(ganger) - 2400 / ganger.entity.mass) < 1e-6 && Math.abs(speed(gunner) - .2 * speed(ganger)) < 1e-6, 'poise .8 takes four fifths of the shove');
    engine.dispose();
});

test('out of sight it suppresses the last place it saw her, then searches and gives up', async () => {
    const { engine, her, forces, run } = await arena(), states = [];
    const ganger = forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    forces.on('state', ({ to }) => states.push(to));
    run(1.5); assert.equal(ganger.brain.state, 'alert');
    engine.basement.physics.updateBody(her, { position: [5000, 5000] });
    run(20);
    assert.deepEqual(states.slice(states.indexOf('suppressing')), ['suppressing', 'searching', 'idle']);
    engine.dispose();
});

test('a hit from behind alerts it; a blade cuts, bleeds and breaks its aim; the dead are cleared', async () => {
    const { engine, registry, her, forces, run } = await arena([25, 0]), deaths = [];
    const ganger = forces.spawn('enemies:ganger', [50, 0], { rotation: 0 });   // (its back to her)
    forces.on('death', d => deaths.push(d));
    engine.basement.physics.updateBody(her, { rotation: 0 }); run(.05);
    const hits = meleeStrike(engine, her, registry.getTemplate('weapons:maiden_kukri').data, { random: () => .9 });
    assert.deepEqual(hits.map(h => h.amount), [28]);
    assert.deepEqual(engine.damage.woundsOf(ganger.entity).map(w => w.kind), ['bleed']);
    assert.equal(ganger.brain.state, 'alert');
    assert.equal(meleeStrike(engine, her, registry.getTemplate('weapons:maiden_kukri').data).length, 0, 'inside its grace');
    run(3.5);
    assert.equal(deaths.length, 1, 'the bleed finished it');
    // the body lies (a ghost: walked over, shot past), fades after 12 s over 1.5 s, then is gone
    run(2); assert.equal(forces.list().length, 1); assert.ok(!ganger.entity.destroyed && ganger.entity.body.getState().ghost, 'it lies there');
    assert.equal(ganger.fading, 0);
    run(12.75 - ganger.dead_for); assert.ok(ganger.fading > .4 && ganger.fading < .6, `fading (${ganger.fading})`);
    run(1); assert.equal(forces.list().length, 0); assert.ok(ganger.entity.destroyed);
    engine.dispose();
});

test('at most 24 lie at once: the oldest goes first', async () => {
    const { engine, forces, run } = await arena([5000, 5000]);
    const fallen = Array.from({ length: 26 }, (_, i) => forces.spawn('enemies:ganger', [i * 60, 0], { rotation: 0 }));
    for (const e of fallen) { engine.damage.damage(e.entity, { amount: 100, grace: false }); run(.02); }
    assert.equal(forces.list().length, 24); assert.ok(fallen[0].entity.destroyed && fallen[1].entity.destroyed && !fallen[2].entity.destroyed);
    engine.dispose();
});

test('a noise sends a calm ganger to look', async () => {
    const { engine, forces, run } = await arena([5000, 0]);
    const ganger = forces.spawn('enemies:ganger', [0, 0]);
    forces.hear([100, 0], { radius: 300 });
    assert.equal(ganger.brain.state, 'searching'); run(1.2);   // (he listens first)
    assert.ok(ganger.entity.position[0] > 5);
    engine.dispose();
});

test('the Gatling Gunner telegraphs, then fires a burst of ten and reloads; a blade does not break its aim', async () => {
    const { engine, registry, her, forces, run } = await arena([260, 0]), shots = [];
    const gunner = forces.spawn('enemies:gatling_gunner', [0, 0], { rotation: 0 });
    her.set('max_health', 1000); her.set('health', 1000); forces.on('shot', s => shots.push(s));
    run(3);
    assert.equal(shots.length, 10, 'one burst');
    assert.ok(shots.every(s => s.round.get('damage') === 8));
    run(3.6); assert.equal(shots.length, 20, 'reloaded, a second burst');
    assert.equal(gunner.brain.interrupt(), false, 'steady');
    engine.dispose();
});

test('elites: armored halves bleeds, swift is quicker, a warded one turns shots from the front only', async () => {
    const { engine, her, forces } = await arena([5000, 0]);
    const armored = forces.spawn('enemies:ganger', [0, 0], { elite: 'armored' }), swift = forces.spawn('enemies:ganger', [0, 200], { elite: 'swift' });
    assert.deepEqual(armored.entity.get('resist'), { bleed: .5, burn: .5 });
    assert.ok(Math.abs(swift.brain.entity && swift.kind.speeds.chase - 105 * 1.3) < 1e-9);
    assert.ok(armored.ring && !armored.ring.destroyed, 'it wears its mark');
    const warded = forces.spawn('enemies:ganger', [0, 400], { elite: 'warded', rotation: 0 });
    assert.equal(warded.entity.get('ward'), 24);
    assert.equal(engine.damage.damage(warded.entity, { amount: 10, kind: 'shot', direction: [-1, 0], from: her, grace: false }), null, 'from the front: turned');
    assert.equal(warded.entity.get('ward'), 14);
    assert.ok(engine.damage.damage(warded.entity, { amount: 10, kind: 'shot', direction: [1, 0], from: her, grace: false }), 'from behind: lands');
    assert.ok(engine.damage.damage(warded.entity, { amount: 5, kind: 'cut', direction: [-1, 0], from: her, grace: false }), 'a blade goes through');
    assert.throws(() => forces.spawn('enemies:ganger', [0, 0], { elite: 'golden' }), /elite/);
    engine.dispose();
});

test('its rounds fly at its muzzle\'s height, so they meet a body that stands above the floor (her in heels)', async () => {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [200, 0], height_span: [1.7, 87.5], data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const makeBody = (kind, at, rotation) => {
        const entity = engine.createEntity({ template: 'engine:character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: kind.radius } });
        return { entity, muzzleElevation: () => 52, remove: () => entity.destroy() };
    };
    const forces = enemyForces({ engine, target: () => her, random: () => .5, makeBody }), rounds = [];
    forces.on('shot', s => rounds.push(s.round.world_elevation));
    forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    for (let i = 0; i < 240; i++) engine.updateState();
    assert.ok(rounds.length >= 2 && rounds.every(z => z === 52), `at the muzzle (${rounds})`);
    assert.ok(her.get('health') < 100, 'they landed');
    engine.dispose();
});
