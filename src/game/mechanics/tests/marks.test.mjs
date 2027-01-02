// Marks: a hit leaves blood in the colour of what was hit, a bleed drips, a round in a wall leaves a hole.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { combatMarks, readMarks } from '../marks.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(options = {}) {
    const registry = createEngineRegistry({ libraries: ['combat', 'weapons', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    combatMarks({ engine, random: () => .5, ...options });
    return { engine, registry, run: n => { for (let i = 0; i < n; i++) engine.updateState(); } };
}
const fills = entity => entity.get('components')[0].layers[0].steps.filter(s => s.shape !== 'group').map(s => s.fill);   // (the blood, not its glow)

test('the record reads', () => { readMarks(read('combat').resources.marks); assert.throws(() => readMarks({ kind: 'combat_marks', blood: {} }), /red/); });

test('a hit sprays blood of its kind; none bleeds nothing; a bleed drips; the marks fade and go', async () => {
    const { engine, run } = await arena();
    const her = engine.createEntity({ kind: 'character', position: [0, 0], data: { health: 100, blood: 'wine' } });
    const robot = engine.createEntity({ kind: 'character', position: [300, 0], data: { health: 100, blood: 'none' } });
    engine.damage.damage(her, { amount: 20, direction: [1, 0], grace: false });
    engine.damage.damage(robot, { amount: 20, grace: false });
    assert.equal(engine.decals.count, 1);
    const [mark] = engine.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'mark');
    assert.ok(fills(mark).every(f => f.startsWith('rgba(70, 10, 26') || f.startsWith('rgba(150, 40, 70')), 'wine');
    assert.ok(mark.position[0] > 5, 'along the hit');
    engine.damage.damage(her, { amount: 3, kind: 'bleed', grace: false }); assert.equal(engine.decals.count, 2);
    run(31 * 60); assert.equal(engine.decals.count, 0);
    engine.dispose();
});

test('a round into a wall leaves a pock at its foot, and a puff of dust', async () => {
    const { engine, run } = await arena();
    engine.createEntity({ kind: 'static', position: [100, 0], collision_shape: { shape_type: 'box', dimensions: [10, 200] } });
    engine.createEntity({ template: 'weapons:round', position: [0, 0], rotation: 0, direction: [1, 0], elevation: 30, data: { damage: 10 } });
    run(20);
    assert.equal(engine.decals.count, 1);
    const hole = engine.basement.elements.getEntities().find(e => e.get('components')?.[0]?.name === 'mark');
    assert.ok(hole.position[0] < 95 && hole.position[0] > 90, 'on this side of the wall');
    // and a puff of dust thrown back out of it, the way the round came (classic's impact dust), gone in a second or so
    const dust = () => engine.basement.physics.readParticleSystems().find(s => s.source === 'combat:impact_dust');
    assert.ok(dust().count > 0 && dust().count <= 16, `dust (${dust().count})`);
    assert.ok([...dust().x.subarray(0, dust().count)].every(x => x < 95), 'on her side of the wall');
    run(90); assert.equal(dust().count, 0);
    engine.dispose();
});

test('hurt under half her health she leaves a trail of her blood as she moves, thicker under a fifth, and a drop now and then standing', async () => {
    const registry = createEngineRegistry({ libraries: ['combat', 'weapons', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, 0], data: { health: 100, max_health: 100, blood: 'wine' } });
    combatMarks({ engine, random: () => .5, bleeder: () => her });
    const walk = (units, steps = 60) => { for (let i = 0; i < steps; i++) { engine.basement.physics.updateBody(her, { position: [her.position[0] + units / steps, 0] }); engine.updateState(); } };
    walk(140); assert.equal(engine.decals.count, 0, 'unhurt: no trail');
    her.set('health', 40); walk(140); const half = engine.decals.count;
    assert.ok(half >= 9 && half <= 10, `one drop every 14 units (${half})`);
    her.set('health', 15); walk(140); assert.ok(engine.decals.count - half >= 18, `thicker badly hurt (${engine.decals.count - half})`);
    const was = engine.decals.count; for (let i = 0; i < 180; i++) engine.updateState();
    assert.ok(engine.decals.count - was >= 2 && engine.decals.count - was <= 4, `standing, a drop a second (and the last of the walk, looked at every tenth of a second) (${engine.decals.count - was})`);
    const [drop] = engine.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'mark');
    assert.ok(fills(drop).every(f => f.startsWith('rgba(70, 10, 26')), 'her own wine');
    engine.dispose();
});

test('a body that stops and falls under a fifth of its health keeps bleeding where it stands: its trail never asks for a drop at no place', async () => {
    const registry = createEngineRegistry({ libraries: ['combat', 'weapons', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, 0], data: { health: 40, max_health: 100, blood: 'red' } });
    combatMarks({ engine, random: () => .5, bleeder: () => her });
    // walked 13 units at half health (a drop every 14: none yet), then stands and is hit under a fifth (a drop every 6)
    for (let i = 0; i < 6; i++) engine.updateState();
    for (let i = 0; i < 26; i++) { engine.basement.physics.updateBody(her, { position: [her.position[0] + .5, 0] }); engine.updateState(); }
    for (let i = 0; i < 6; i++) engine.updateState();
    her.set('health', 15);
    assert.doesNotThrow(() => { for (let i = 0; i < 120; i++) engine.updateState(); });
    const drops = engine.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'mark');
    assert.ok(drops.length >= 1 && drops.every(d => d.position.every(Number.isFinite)), `drops where she stands (${drops.map(d => d.position)})`);
    engine.dispose();
});

test('every hurt humanoid in view drips its own blood, spaced along the way it runs; a body with no rig (a drone) drips nothing', async () => {
    const { readdirSync } = await import('node:fs');
    const { makePerson } = await import('../person.mjs');
    const libraries = readdirSync(new URL('../../data/libraries/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(f.replace('.json', '')));
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    combatMarks({ engine, random: () => .5 });
    const ganger = makePerson(engine, { at: [0, 0] }).entity;
    for (const [k, v] of Object.entries({ health: 6, max_health: 40, blood: 'red' })) ganger.set(k, v);
    const drone = engine.createEntity({ kind: 'character', position: [0, 80], data: { health: 5, max_health: 110, blood: 'oil' } });
    engine.basement.camera.setView?.({ position: [0, 0] });
    const drops = () => engine.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'mark');
    for (let i = 0; i < 60; i++) { engine.basement.physics.updateBody(ganger, { position: [ganger.position[0] + 3, 0] }); engine.basement.physics.updateBody(drone, { position: [drone.position[0] + 3, 80] }); engine.updateState(); }
    const mine = drops();
    assert.ok(mine.length >= 25, `badly hurt, a drop every 6 of the 180 run (${mine.length})`);
    assert.ok(mine.every(d => Math.abs(d.position[1]) < 4), 'all along the ganger, none from the drone');
    assert.ok(mine.every(d => d.get('components')[0].layers[0].steps.filter(s => s.shape !== 'group').every(s => s.fill.startsWith('rgba(110, 6, 8'))), 'its own red');
    const xs = mine.map(d => d.position[0]).sort((a, b) => a - b);
    assert.ok(xs.slice(1).every((x, i) => x - xs[i] < 12), 'spaced along the way, not heaped');
    engine.dispose();
});

test('a blade\'s cut leaves streaks across the hit, a blow a burst of spikes; both throw blood through the air and flash on the body', async () => {
    const { engine, run } = await arena();
    const foe = engine.createEntity({ template: 'engine:character', position: [0, 0], data: { health: 500, max_health: 500, blood: 'red' } });
    const marks = () => engine.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'mark');
    const flashes = () => engine.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === 'flash');
    engine.damage.damage(foe, { amount: 28, kind: 'cut', direction: [1, 0], grace: false });
    const [cut] = marks(), cutSteps = cut.get('components')[0].layers[0].steps;
    assert.ok(Math.abs(cut.rotation - Math.PI / 2) < 1e-9, 'laid across the hit, along the swing');
    assert.ok(cutSteps.filter(s => s.shape === 'polygon').length >= 1 && cutSteps.some(s => s.shape === 'ellipse'), 'streaks and cast-off drops');
    assert.ok(cutSteps.filter(s => s.shape === 'polygon').every(s => Math.max(...s.points.map(p => Math.abs(p[0]))) > 3 * Math.max(...s.points.map(p => Math.abs(p[1])))), 'long and thin');
    assert.equal(flashes().length, 1, 'a flash on the body');
    run(12); assert.equal(flashes().length, 0, 'gone in a moment');
    engine.damage.damage(foe, { amount: 16, kind: 'blunt', direction: [0, 1], grace: false });
    const blow = marks().find(e => e !== cut), spikes = blow.get('components')[0].layers[0].steps.filter(s => s.shape === 'polygon');
    assert.ok(spikes.length >= 5 && Math.abs(blow.rotation - Math.PI / 2) < 1e-9, `a burst of spikes along the blow (${spikes.length})`);
    const born = engine.basement.physics.readParticleSystems().filter(p => p.look?.color === '#960a0e');
    assert.equal(born.length, 1, 'the spray, one system for red blood');
    engine.dispose();
});

test('in night vision blood glows white: every mark of it has a white twin shown as night vision comes in, and the spray flies white', async () => {
    let k = 0;
    const { engine, run } = await arena({ glow: () => k });
    const foe = engine.createEntity({ template: 'engine:character', position: [0, 0], data: { health: 500, max_health: 500, blood: 'red' } });
    const named = name => engine.basement.elements.getEntities().filter(e => e.get('components')?.[0]?.name === name);
    engine.damage.damage(foe, { amount: 20, direction: [1, 0], grace: false });
    const [mark] = named('mark'), [twin] = named('glow');
    assert.deepEqual(twin.position, mark.position, 'over its mark');
    assert.ok(twin.get('look').layer > mark.get('look').layer, 'drawn over it');
    const steps = twin.get('components')[0].layers[0].steps;
    assert.ok(steps.every(s => s.fill.startsWith('rgba(255, 255, 255,')), 'white');
    assert.ok(steps.some(s => s.blur > 0), 'with a soft copy round it');
    assert.equal(twin.get('look').opacity, 0, 'unseen while night vision is off');
    k = 1; run(1);
    assert.equal(twin.get('look').opacity, 1, 'shown when it is on');
    engine.damage.damage(foe, { amount: 20, direction: [1, 0], grace: false }); run(1);
    assert.ok(named('glow').length === 2 && named('glow').every(e => e.get('look').opacity === 1), 'and a new mark\'s twin is born shown');
    assert.ok(engine.basement.physics.readParticleSystems().some(p => p.look?.color === '#ffffff'), 'the spray flies white');
    k = 0; run(1);
    assert.ok(named('glow').every(e => e.get('look').opacity === 0), 'and goes dark with it');
    run(31 * 60); assert.equal(named('glow').length + named('mark').length, 0, 'a twin goes with its mark');
    engine.dispose();
});
