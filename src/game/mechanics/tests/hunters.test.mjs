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
import { tellMarks } from '../tells.mjs';
import { catWhip, showTools } from '../cat-whip.mjs';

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
    assert.equal(hunter.brain.strike.kind, 'claw');
    assert.ok(!told.includes('tell'), 'one with no `tells` strikes at once, as classic did');
    assert.ok(her.get('health') < 1e5);
    engine.dispose();
});

test("Lilitu lays sigils and fans ember bolts, then sheds her grace as she bleeds and brings her mirror", async () => {
    const { engine, her, forces, hazards, run, told, shots } = await arena([300, 0]);
    const laid = []; hazards.on('laid', ({ hazard }) => laid.push(hazard.id));
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 });
    assert.ok(run(8, () => told.includes('bolts') && laid.includes('combat:sigil')), told.join());
    const fan = shots.filter(s => s.round.get('damage') === 12);
    assert.equal(fan.length, shots.length, 'she carries no gun: her bolts are all she fires');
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

test("every dash, claw and whip of Lilitu's is shown first, one at a time, and misses her if she steps out of its way", async () => {
    const { engine, her, forces, run, told } = await arena([95, 0]);
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 }), brain = lilitu.brain, T = lilitu.kind.tells, seen = [];
    forces.on('hunter', e => { if (e.event === 'tell') { assert.equal(brain.telegraph, null, 'no shot lined up over it'); seen.push({ kind: e.kind, t: engine.clock?.time ?? 0 }); } });
    const hold = at => engine.basement.physics.updateBody(her, { position: at });
    // held in reach: it lands where it was shown
    let still = true; engine.registerSystem('hold', { beforePhysics() { if (still) hold([lilitu.entity.position[0] + 95, lilitu.entity.position[1]]); } });
    assert.ok(run(8, () => brain.tell?.kind === 'whip'), told.join());
    let steps = 0; const health = her.get('health');
    assert.ok(run(1, () => { steps++; return brain.strike?.age < .05; }), 'it cracks');
    assert.ok(Math.abs(steps / 60 - T.whip) < .06, `after ${T.whip} s of warning (${steps / 60})`);
    assert.ok(her.get('health') < health, 'stood still, she is caught');
    assert.equal(brain.pose, 'whip_go');
    // she steps aside as the next winds up
    assert.ok(run(8, () => brain.tell?.kind === 'whip'), told.join());
    still = false; const [x, y] = lilitu.entity.position, a = brain.tell.angle; hold([x + Math.cos(a) * 95 - Math.sin(a) * 60, y + Math.sin(a) * 95 + Math.cos(a) * 60]);
    const before = her.get('health'); run(T.whip + .05);
    assert.equal(brain.strike.kind, 'whip'); assert.equal(her.get('health'), before, 'stepped aside, it misses');
    // across the room: the ring shows where she will be
    hold([lilitu.entity.position[0] + 330, lilitu.entity.position[1]]);
    assert.ok(run(8, () => brain.tell?.kind === 'dash'), told.join());
    const to = brain.tell.to; assert.ok(run(1, () => brain.dash?.age < .05));
    assert.ok(Math.hypot(lilitu.entity.position[0] - to[0], lilitu.entity.position[1] - to[1]) < 21, 'and she lands on it');
    engine.dispose();
});

test('the marks are thin lines, never fills or glows, and there are none while nothing winds up', async () => {
    const { engine, forces } = await arena([200, 0]), { entity, kind } = forces.spawn('enemies:lilitu', [10, 20], { rotation: 0 });
    const marks = brain => tellMarks({ entity, tell: null, strike: null, dash: null, ...brain }, kind);
    assert.deepEqual(marks({}), []);
    for (const move of ['dash', 'step', 'claw', 'whip', 'bolts', 'gale']) for (const share of [0, .5, 1]) {
        const steps = marks({ tell: { kind: move, share, angle: 1, to: [80, 40] } });
        assert.ok(steps.length >= 2 && steps.length <= 6, `${move}: ${steps.length} lines`);
        for (const s of steps) assert.ok(s.shape === 'line' && !s.fill && !s.blend && s.line_width < 4, move);
    }
    assert.deepEqual(marks({ strike: { kind: 'whip', angle: 0, age: .3 }, dash: { from: [0, 0], to: [50, 0], age: .3 } }), [], 'and what a move leaves is soon gone');
    engine.dispose();
});

test("Lilitu's cat o' nine tails leaves her hip as its blow winds up, reaches as far as the blow does as it lands, and goes back", async () => {
    const { engine, forces } = await arena([200, 0]), { entity, kind } = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 });
    const reach = kind.whip.far, cat = catWhip(kind.cat, reach, kind.tells.whip), hand = [18, -14], step = 1 / 60;
    const tips = () => cat.steps([0, 0], hand).filter(s => s.shape === 'circle' && s.fill === '#f0c878').map(s => [s.x + hand[0], s.y + hand[1]]);
    cat.updateState(step, {}); assert.equal(cat.out, false); assert.deepEqual(cat.steps([0, 0], hand), []);
    for (let t = 0; t < kind.tells.whip * .6; t += step) cat.updateState(step, { tell: { kind: 'whip', share: t / kind.tells.whip, angle: 0 } });
    assert.equal(tips().length, 9, 'nine tails'); assert.ok(tips().every(([x]) => x < hand[0]), 'trailing behind her');
    for (let age = 0; age < .08; age += step) cat.updateState(step, { strike: { kind: 'whip', angle: 0, age } });
    assert.ok(Math.max(...tips().map(([x]) => x)) > reach * .95 && tips().every(([x, y]) => x < reach + 12 && Math.abs(y) < kind.tells.whip_width / 2 + 15), 'out as far as its blow, about as wide');
    showTools(entity, 'whip_go', cat.out); assert.equal(entity.get('whip_on_hip'), false);
    cat.updateState(step, { strike: { kind: 'whip', angle: 0, age: .5 } }); assert.equal(cat.out, false);
    showTools(entity, 'claw', cat.out); assert.ok(entity.get('whip_on_hip') && entity.get('claws_out'), 'at her hip, and her talons out for a claw');
    engine.dispose();
});
