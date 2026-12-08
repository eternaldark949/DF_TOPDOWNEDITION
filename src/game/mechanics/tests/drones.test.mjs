// The drones on the engine with the game's own data: one drops in untouchable and lands; its shell turns most of a
// shot and its eye takes more; the lancer dives through her and burns; the grappler's tether catches and drags her
// until a flit breaks it; the seer's beam goes through a wall; lost too long, a drone rises and drops in by her.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [200, 0]) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: at, data: { team: 'player', health: 1000, max_health: 1000 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 });
    const told = []; forces.on('drone', ({ event }) => told.push(event));
    const run = (seconds, until = null) => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); if (until?.()) return true; } return false; };
    return { engine, registry, her, forces, run, told };
}
const wall = (engine, x, y, width, height) => engine.createEntity({ kind: 'static', position: [x, y], collision_shape: { shape_type: 'box', dimensions: [width, height] } }, { lifetime: 'session' });

test('a drone drops in untouchable, lands, and then its shell turns most of a shot while its eye takes more', async () => {
    const { engine, forces, run, told } = await arena([400, 0]);
    const drone = forces.spawn('enemies:drone', [0, 0], { rotation: 0, variant: 'seer' });
    assert.equal(drone.brain.state, 'descend');
    assert.equal(engine.damage.damage(drone.entity, { amount: 50, kind: 'shot', grace: false }), null, 'up there, nothing reaches it');
    run(1); assert.equal(drone.brain.state, 'hover'); assert.ok(told.includes('landed'));
    const shell = engine.damage.damage(drone.entity, { amount: 10, kind: 'shot', at: [-20, 0], grace: false });
    const eye = engine.damage.damage(drone.entity, { amount: 10, kind: 'shot', at: drone.brain.eye(), grace: false });
    assert.ok(Math.abs(shell.amount - 3) < 1e-9 && Math.abs(eye.amount - 18) < 1e-9, `${shell.amount} ${eye.amount}`);
    engine.dispose();
});

test('the lancer locks a line, dives through her, impales and burns, then lies open', async () => {
    const { engine, her, forces, run, told } = await arena([250, 0]);
    const drone = forces.spawn('enemies:drone', [0, 0], { rotation: 0, variant: 'lancer' });
    let telegraphed = false; engine.registerSystem('watch', { afterPhysics() { if (drone.brain.telegraph?.kind === 'lance') telegraphed = true; } });
    assert.ok(run(8, () => told.includes('impaled')), told.join());
    assert.ok(telegraphed, 'the dive comes after its wind-up');
    assert.ok(her.get('health') < 1000 - 17);
    assert.deepEqual(engine.damage.woundsOf(her).map(w => w.kind), ['burn']);
    assert.ok(run(1, () => drone.brain.state === 'recover'));
    assert.equal(drone.brain.adjust({ at: [-999, 0], kind: 'shot' }), .7, 'the shell is open after a dive');
    engine.dispose();
});

test('the grappler catches her and drags her in until a flit breaks free', async () => {
    const { engine, her, forces, run, told } = await arena([260, 0]);
    const drone = forces.spawn('enemies:drone', [0, 0], { rotation: 0, variant: 'grappler' });
    assert.ok(run(8, () => told.includes('grappled')), told.join());
    const was = Math.hypot(her.position[0] - drone.entity.position[0], her.position[1] - drone.entity.position[1]);
    run(.5);
    const now = Math.hypot(her.position[0] - drone.entity.position[0], her.position[1] - drone.entity.position[1]);
    assert.ok(now < was - 20, `dragged in: ${was} -> ${now}`);
    her.set('dodging', true); run(.1); her.set('dodging', false);
    assert.ok(told.includes('broke_free') && drone.brain.tether?.state !== 'held');
    engine.dispose();
});

test('the seer fires its beam through a wall; a drone that has lost her rises and drops in by her', async () => {
    const { engine, her, forces, run, told } = await arena([300, 0]);
    wall(engine, 150, 0, 20, 400);
    const drone = forces.spawn('enemies:drone', [0, 0], { rotation: 0, variant: 'seer' });
    assert.ok(run(8, () => told.includes('beam')), told.join());
    assert.ok(her.get('health') <= 1000 - 22, 'the beam went through the wall');
    assert.ok(run(10, () => told.includes('rose')), 'it lost her behind the wall and went up');
    run(1.2);
    const d = Math.hypot(her.position[0] - drone.entity.position[0], her.position[1] - drone.entity.position[1]);
    assert.ok(d >= 100 && d <= 260, `it came down near her: ${d}`);
    engine.dispose();
});
