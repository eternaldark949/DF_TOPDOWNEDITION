// Golden Retribution's punches and the executions, on the engine with the game's own data: every third punch is a
// haymaker that staggers (a boss less, and not again at once) and slams into a wall; a punch steps her in; from
// behind, quietly, she takes an unaware ganger in one blow and gets some health back, and is heard close by.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { knuckles, readKnuckles } from '../knuckles.mjs';
import { executions, readExecution } from '../executions.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [0, 0]) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: at, collision_shape: { shape_type: 'circle', radius: 12 }, data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 });
    const heard = [];
    const noise = (spot, radius) => { heard.push(radius); forces.hear(spot, { radius }); };
    const fists = knuckles({ engine, entity: her, forces, noise });
    const takes = executions({ engine, entity: her, forces, noise });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    const weapon = registry.getTemplate('weapons:golden_retribution').data;
    // (an enemy held where it stands, facing `rotation`: this is about her blows, not its wandering)
    const hold = (enemy, at, rotation) => engine.registerSystem('hold_' + enemy.entity.entity_id, { beforePhysics() { if (enemy.entity.destroyed || !engine.damage.alive(enemy.entity)) return; enemy.entity.motor.suspendMovement(1); engine.basement.physics.updateBody(enemy.entity, at ? { rotation, position: at } : { rotation }); } });
    return { engine, registry, her, forces, fists, takes, run, heard, weapon, hold };
}

test('the records read', async () => {
    const { engine, weapon } = await arena();
    assert.ok(readKnuckles(weapon.knuckles));
    engine.dispose();
    assert.ok(readExecution(read('combat').resources.execution));
    assert.throws(() => readExecution({ ...read('combat').resources.execution, strike: 9 }));
});

test('every third punch is a haymaker: it staggers a ganger, losing its shot; the count starts again after a pause', async () => {
    const { engine, her, forces, fists, run, weapon, hold } = await arena([0, 0]);
    const ganger = forces.spawn('enemies:ganger', [40, 0], { rotation: Math.PI, health: 1000 });
    hold(ganger, null, Math.PI);
    const hays = [];
    for (let i = 0; i < 3; i++) { const { haymaker } = fists.punch(weapon, 0); hays.push(haymaker); fists.land(weapon, { facing: 0, haymaker }); run(.3); }
    assert.deepEqual(hays, [false, false, true]);
    fists.punch(weapon, 0); run(1.5);
    assert.equal(fists.punch(weapon, 0).haymaker, false, 'started again');
    assert.equal(fists.count, 1);
    // a haymaker on a ganger lining up a shot
    run(.5); fists.punch(weapon, 0); fists.punch(weapon, 0);
    const before = ganger.entity.get('health');
    const hits = fists.land(weapon, { facing: 0, haymaker: true });
    assert.equal(hits.length, 1); assert.ok(before - ganger.entity.get('health') >= 16 * 2.5 - 1e-6, 'two and a half times the blow');
    assert.ok(ganger.brain.staggered > .4 && ganger.brain.telegraph === null);
    engine.dispose();
});

test('a boss is staggered less, and not again within its resist; a haymaker into a wall slams', async () => {
    const { engine, her, forces, fists, run, weapon, hold } = await arena([0, 0]);
    her.set('poise', 1);   // (her ground held against Lilitu's bolts, which would knock her out of reach)
    const lilitu = forces.spawn('enemies:lilitu', [40, 0], { rotation: Math.PI });
    hold(lilitu, [40, 0], Math.PI);
    const staggers = []; fists.on('stagger', p => staggers.push(p.boss));
    fists.land(weapon, { facing: 0, haymaker: true });
    assert.ok(Math.abs(lilitu.brain.staggered - .3) < 1e-6, 'a boss staggers 0.3 s');
    run(.5); fists.land(weapon, { facing: 0, haymaker: true });
    assert.equal(staggers.length, 1, 'not again within 1.5 s');
    run(1.2); fists.land(weapon, { facing: 0, haymaker: true });
    assert.equal(staggers.length, 2);
    forces.clear(); run(.1);
    // a wall just behind a ganger: the shove drives it in, and it takes half the hit again
    engine.createEntity({ kind: 'static', position: [70, 0], collision_shape: { shape_type: 'box', dimensions: [10, 300] } }, { lifetime: 'session' });
    const ganger = forces.spawn('enemies:ganger', [40, 0], { rotation: Math.PI, health: 1000 });
    const slams = []; fists.on('slam', p => slams.push(p.amount));
    run(.5);
    fists.land(weapon, { facing: 0, haymaker: true }); run(.5);
    assert.deepEqual(slams, [20], 'half of the 40');
    assert.equal(ganger.entity.get('health'), 1000 - 40 - 20);
    engine.dispose();
});

test('a punch steps her in toward someone just out of reach ahead, never through them', async () => {
    const { engine, her, forces, fists, weapon } = await arena([0, 0]);
    forces.spawn('enemies:ganger', [70, 0], { rotation: Math.PI });
    const { stepped } = fists.punch(weapon, 0);
    assert.ok(stepped > 10 && stepped <= 16 + 1e-6, `stepped ${stepped}`);
    assert.equal(fists.punch(weapon, Math.PI).stepped, 0, 'nobody that way');
    engine.dispose();
});

test('from behind, quietly, she takes an unaware ganger: one blow, health back, heard close by; not from the front, nor a boss', async () => {
    const { engine, her, forces, takes, run, heard, hold } = await arena([-45, 0]);
    engine.damage.damage(her, { amount: 40 });
    const ganger = forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    hold(ganger, [0, 0], 0);
    her.set('sneaking', true);
    run(.2);
    assert.equal(takes.target(), ganger, 'at its back');
    her.set('sneaking', false); her.set('visibility', 1);
    assert.equal(takes.target(), null, 'not walking up in the light');
    her.set('sneaking', true);
    const events = []; takes.on('execution', p => events.push(p));
    assert.ok(takes.execute(takes.target())); assert.ok(takes.busy);
    run(.5);
    assert.equal(events.length, 1); assert.ok(events[0].killed);
    assert.equal(events[0].healed, 15, '15% of her health back');
    assert.equal(her.get('health'), 75);
    assert.ok(heard.includes(70), 'heard within 70');
    assert.ok(Math.hypot(her.position[0] + 24, her.position[1]) < 3, `she stepped in to its back: ${her.position}`);
    // from the front: no
    const facing = forces.spawn('enemies:ganger', [200, 0], { rotation: Math.PI });
    hold(facing, [200, 0], Math.PI);
    engine.basement.physics.updateBody(her, { position: [155, 0] }); run(.1);
    assert.equal(takes.target(), null, 'it faces her');
    // a boss: no
    const boss = forces.spawn('enemies:lilitu', [400, 0], { rotation: 0 }); hold(boss, [400, 0], 0);
    engine.basement.physics.updateBody(her, { position: [355, 0] }); run(.1);
    assert.equal(takes.target(), null, 'bosses cannot be taken');
    engine.dispose();
});
