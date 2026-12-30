// The hunters on the engine with the game's own data: night vision finds her in the dark where a ganger does not; a
// hunter dashes in and claws; Lilitu's duel lays sigils and fans ember bolts, sheds phases as she bleeds, brings two
// decoys that vanish, throws her with the Wing Gale; a stagger stops her and loses her wind-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { hazardField } from '../hazards.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [200, 0]) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: at, data: { team: 'player', health: 1e5, max_health: 1e5 } }, { lifetime: 'session' });
    const hazards = hazardField({ engine, random: () => .5 });
    const forces = enemyForces({ engine, target: () => her, random: () => .5, hazards });
    const told = [], shots = []; forces.on('hunter', ({ event }) => told.push(event)); forces.on('shot', s => shots.push(s));
    const run = (seconds, until = null) => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); if (until?.()) return true; } return false; };
    return { engine, registry, her, forces, hazards, run, told, shots };
}

test('in the dark a hunter still picks her out, where a ganger does not', async () => {
    const { engine, her, forces, run } = await arena([200, 0]);
    her.set('hidden', true); her.set('visibility', .1);
    const ganger = forces.spawn('enemies:ganger', [0, 60], { rotation: 0 }), hunter = forces.spawn('enemies:hunter', [0, -60], { rotation: 0 });
    run(2);
    assert.equal(ganger.brain.state, 'idle');
    assert.equal(hunter.brain.state, 'alert');
    engine.dispose();
});

test('a hunter dashes across the room at her and claws up close', async () => {
    const { engine, her, forces, run, told } = await arena([330, 0]);
    const hunter = forces.spawn('enemies:hunter', [0, 0], { rotation: 0 });
    assert.ok(run(6, () => told.includes('dash')), told.join());
    assert.ok(Math.hypot(her.position[0] - hunter.entity.position[0], her.position[1] - hunter.entity.position[1]) < 120, 'it landed near her');
    // (it keeps its distance like a ganger: the claw is for when she comes close)
    const at = hunter.entity.position;
    engine.registerSystem('close', { beforePhysics() { engine.basement.physics.updateBody(her, { position: [at[0] + 40, at[1]] }); } });
    assert.ok(run(4, () => told.includes('claw')), told.join());
    assert.ok(hunter.brain.attacking && hunter.brain.strike.kind === 'claw', 'attacking, as it strikes');
    assert.ok(her.get('health') < 1e5);
    engine.dispose();
});

test("Lilitu lays sigils and fans ember bolts, then sheds her grace as she bleeds and brings her mirror", async () => {
    const { engine, her, forces, hazards, run, told, shots } = await arena([300, 0]);
    const laid = []; hazards.on('laid', ({ hazard }) => laid.push(hazard.id));
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 });
    assert.ok(run(8, () => told.includes('bolts') && laid.includes('combat:sigil')), told.join());
    const fan = shots.filter(s => s.round.get('damage') === 12);
    assert.ok(fan.length >= 3, 'a fan of three ember bolts');
    engine.damage.damage(lilitu.entity, { amount: 1100, grace: false });
    assert.ok(run(.2, () => told.includes('phase')) && lilitu.brain.phase === 2);
    let vanished = 0; forces.on('vanished', () => vanished++);
    assert.ok(run(4, () => told.includes('mirror')), told.join());
    const decoys = forces.list().filter(e => e.id === 'enemies:lilitu_mirror');
    assert.equal(decoys.length, 2);
    assert.ok(engine.damage.damage(decoys[0].entity, { amount: 1, kind: 'shot', grace: false }).killed, 'a decoy falls to one hit');
    run(10); assert.equal(vanished, 1, 'the other is gone when its time is up');
    engine.damage.damage(lilitu.entity, { amount: 1000, grace: false });
    assert.ok(run(3, () => laid.includes('combat:rite')) && lilitu.brain.phase === 3);
    engine.dispose();
});

test('the Wing Gale throws her back; a stagger stops Lilitu and loses her wind-up', async () => {
    const { engine, her, forces, run, told } = await arena([110, 0]);
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 });
    engine.damage.damage(lilitu.entity, { amount: 1100, grace: false });
    assert.ok(run(6, () => lilitu.brain.tell?.kind === 'gale'), told.join());
    lilitu.brain.stagger(1); assert.equal(lilitu.brain.tell, null);
    run(.9); assert.ok(!told.includes('gale'), 'nothing while staggered');
    engine.basement.physics.updateBody(her, { position: [110, 0] });
    assert.ok(run(10, () => told.includes('guard_broken')), told.join());
    engine.dispose();
});
