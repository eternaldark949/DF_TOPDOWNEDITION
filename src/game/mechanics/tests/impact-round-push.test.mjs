// Classic's bullet impacts (impact-bursts.mjs, round-push.mjs): a burst of dots in the round's own colour wherever a
// round lands, and a push on the cars and loose things it strikes, damage times speed, heavier ones less, sparks off cars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { impactBursts, readImpactBurst } from '../impact-bursts.mjs';
import { roundPush, readRoundPush, pushOf } from '../round-push.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const combat = read('combat').resources;

async function arena() {
    const registry = createEngineRegistry({ libraries: ['combat', 'weapons', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    return engine;
}
const shoot = (engine, { damage = 35, color = '#ff0055', y = 0 } = {}) => engine.createEntity({ template: 'weapons:round', position: [-60, y], rotation: 0, direction: [1, 0], look: { values: { color, core: '#ffffff' } }, data: { damage, push: 0, team: 'player' } });
const run = (engine, n) => { for (let i = 0; i < n; i++) engine.updateState(); };
const dots = (engine, color) => engine.basement.physics.readParticleSystems().filter(s => s.look?.color === color).reduce((n, s) => n + s.count, 0);

test("the records read: classic's 15 dots, and its push of damage times speed times 2", () => {
    assert.equal(readImpactBurst(combat.impact_burst).count, 15);
    assert.equal(readRoundPush(combat.round_push).per, 2);
    assert.equal(pushOf(combat.round_push, 35, 780), 54600, 'an FP-X round: a car of 1000 moves 55 a second faster');
    assert.throws(() => readImpactBurst({ ...combat.impact_burst, count: 0 }), /count/);
    assert.throws(() => readRoundPush({ ...combat.round_push, mass: 1 }), /Unknown/);
});

test('a round that hits a car bursts in its own colour, pushes the car along its flight, and throws sparks', async () => {
    const engine = await arena();
    impactBursts({ engine }); roundPush({ engine });
    const car = engine.createEntity({ template: 'engine:vehicle', position: [40, 0], rotation: Math.PI / 2 });
    run(engine, 2);
    shoot(engine);
    let moved = 0;
    for (let i = 0; i < 20 && !moved; i++) { run(engine, 1); moved = car.linear_velocity[0]; }
    assert.ok(moved > 20, `pushed along the round's flight (${moved})`);
    assert.ok(Math.abs(car.linear_velocity[1]) < moved, 'mostly the way it flew');
    assert.equal(dots(engine, '#ff0055'), 15, 'a burst of 15 in the round\'s colour');
    assert.ok(dots(engine, '#ffdc64') > 0, 'sparks off the car');
    engine.dispose();
});

test('a heavier car moves less; a person is left to the knock of the damage system', async () => {
    const engine = await arena();
    roundPush({ engine });
    const light = engine.createEntity({ template: 'engine:vehicle', position: [40, 0], rotation: Math.PI / 2 });
    const heavy = engine.createEntity({ template: 'engine:vehicle', position: [40, 200], rotation: Math.PI / 2, mass: 4000 });
    const person = engine.createEntity({ kind: 'character', position: [40, 400], collision_shape: { shape_type: 'circle', radius: 10 }, data: { health: 500, max_health: 500 } });
    run(engine, 2);
    shoot(engine, { y: 0 }); shoot(engine, { y: 200 }); shoot(engine, { y: 400 });
    run(engine, 20);
    assert.ok(light.linear_velocity[0] > 3 * heavy.linear_velocity[0] && heavy.linear_velocity[0] > 0, `${light.linear_velocity[0]} against ${heavy.linear_velocity[0]}`);
    assert.ok(Math.abs(person.linear_velocity[0]) < 1, 'no push of its own on someone with health (its gun gives none here)');
    engine.dispose();
});
