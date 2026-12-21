// Her moves on the engine with the game's own data: a sneak's crouch hides her from a ganger she would otherwise be
// seen by; a flit blinks her, costs attunement that refills, leaves her dodging a moment, puts out a burn and is
// heard; a booster heals from a small supply.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { playerMoves } from '../moves.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [0, 0]) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'player'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: at, data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 });
    const heard = [];
    const moves = playerMoves({ engine, entity: her, noise: (spot, radius) => { heard.push(radius); forces.hear(spot, { radius }); } });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, her, forces, moves, run, heard };
}

test('sneaking behind a ganger in half light, she is not seen; standing up, she is', async () => {
    const { engine, her, forces, moves, run } = await arena([-42, 0]);   // (inside its personal space, not touching)
    her.set('visibility', .9);
    const ganger = forces.spawn('enemies:ganger', [0, 0], { rotation: 0 });
    // (held with its back to her: this is about what it notices, not its wandering)
    engine.registerSystem('hold', { beforePhysics() { ganger.entity.motor.suspendMovement(1); engine.basement.physics.updateBody(ganger.entity, { rotation: 0, position: [0, 0] }); } });
    moves.sneak(true); run(1.5);
    assert.equal(ganger.brain.state, 'idle', 'unaware of her');
    assert.ok(her.get('sneaking') && her.get('visibility_scale') === .75 && moves.pace() === .55);
    moves.sneak(false); run(1.5);
    assert.notEqual(ganger.brain.state, 'idle', 'standing up behind it in that light, she gives herself away');
    engine.dispose();
});

test('a sprint runs at five times her walk with louder steps, ends a sneak, and a sneak ends it', async () => {
    const { engine, her, moves } = await arena();
    const told = []; moves.on('sprint', ({ on }) => told.push(on));
    moves.sneak(true);
    assert.equal(moves.sprint(true), true);
    assert.ok(moves.sprinting && !moves.sneaking && moves.pace() === 5 && her.get('step_noise') === 1.6, 'running, loud, no longer crouched');
    moves.sneak(true);
    assert.ok(!moves.sprinting && moves.sneaking && moves.pace() === .55 && her.get('step_noise') === .35, 'a crouch ends the run');
    moves.sneak(false); moves.sprint(true); moves.sprint(false);
    assert.ok(moves.pace() === 1 && her.get('step_noise') === 1, 'back to her walk');
    assert.deepEqual(told, [true, false, true, false]);
    engine.dispose();
});

test('a flit blinks her, costs attunement that refills, leaves her dodging a moment, puts out a burn and is heard', async () => {
    const { engine, her, moves, run, heard } = await arena([0, 0]);
    engine.damage.afflict(her, { kind: 'burn', dps: 5, seconds: 5 });
    assert.ok(moves.flit(0));
    assert.ok(Math.abs(her.position[0] - 120) < 2, `120 ahead: ${her.position[0]}`);
    assert.equal(moves.attunement, 80); assert.ok(her.get('dodging'));
    assert.deepEqual(engine.damage.woundsOf(her), [], 'the burn is out');
    assert.deepEqual(heard, [160]);
    assert.ok(moves.flit(0) && moves.flit(0)); assert.equal(moves.flit(0), false, 'the pool is spent');
    run(.3); assert.equal(her.get('dodging'), false);
    run(1.7); assert.ok(Math.abs(moves.attunement - 40) < 1e-6, `one flit back in two seconds: ${moves.attunement}`);
    run(4.5); assert.equal(moves.attunement, 120, 'full again, and no more');
    engine.dispose();
});

test('a flit blinks through a thin wall, as classic\'s did, but never lands in one', async () => {
    const { engine, her, moves } = await arena([0, 0]);
    engine.createEntity({ kind: 'static', position: [60, 0], collision_shape: { shape_type: 'box', dimensions: [10, 400] } }, { lifetime: 'session' });
    engine.createEntity({ kind: 'static', position: [300, 0], collision_shape: { shape_type: 'box', dimensions: [40, 400] } }, { lifetime: 'session' });
    assert.ok(moves.flit(0)); assert.ok(Math.abs(her.position[0] - 120) < 2, `past the thin wall: ${her.position[0]}`);
    assert.ok(moves.flit(0)); assert.ok(her.position[0] < 280 || her.position[0] > 320, `clear of the thick one: ${her.position[0]}`);
    engine.dispose();
});

test('a booster heals 50 from a supply of four, not when she is whole', async () => {
    const { engine, her, moves } = await arena();
    assert.equal(moves.booster(), 0, 'whole: nothing used');
    her.set('health', 20);
    assert.equal(moves.booster(), 50); assert.equal(her.get('health'), 70); assert.equal(moves.boosters, 3);
    for (let i = 0; i < 3; i++) { her.set('health', 10); moves.booster(); }
    her.set('health', 10); assert.equal(moves.booster(), 0, 'none left');
    assert.equal(moves.addBooster(), true); assert.equal(moves.boosters, 1);
    moves.refill(); assert.equal(moves.boosters, 4);
    assert.equal(moves.addBooster(), false); assert.equal(moves.boosters, 4);
    engine.dispose();
});
