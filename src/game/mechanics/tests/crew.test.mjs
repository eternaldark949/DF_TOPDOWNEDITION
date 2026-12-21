// Her crew on the engine with the game's own data: recruited they come beside her and keep their slots behind her,
// shoot the hostile they can see and never her, go down and are back at full health once she is home, ride in the
// free seats of her car, shooting out of the windows, and are kept in a save.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { crew, readCrew } from '../crew.mjs';
import { driving } from '../driving.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function field({ withDrive = false } = {}) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds', 'weapons', 'crew'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    for (const id of ['lot', 'apt_949', 'sdc']) engine.registerLevel(id, class extends gameLevel {});
    await engine.loadLevel('lot'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, 0], collision_shape: { shape_type: 'circle', radius: 12 }, data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const drive = withDrive ? driving({ engine, entity: her }) : null;
    const team = crew({ engine, leader: () => her, drive, random: () => .5 });
    const run = (seconds, each) => { for (let i = 0; i < Math.round(seconds * 60); i++) { each?.(); engine.updateState(); } };
    const body = id => team.members().find(m => m.id === id).entity;
    return { engine, her, drive, team, run, body };
}

test('the record reads: the five from classic', () => {
    const R = readCrew(read('crew').resources.crew);
    assert.deepEqual(Object.keys(R.members), ['victoria', 'yenna', 'sabrina', 'max', 'josh']);
    assert.throws(() => readCrew({ kind: 'crew' }));
});

test('recruited, they come beside her and follow her in their slots, never across her way', async () => {
    const { engine, her, team, run, body } = await field();
    team.recruit('victoria'); team.recruit('yenna');
    run(.2);
    for (const id of ['victoria', 'yenna']) assert.ok(body(id) && body(id).distanceTo(her) < 160, `${id} beside her`);
    // she walks east: they come after her, behind
    for (let i = 0; i < 300; i++) { engine.basement.physics.updateBody(her, { position: [i * 1.5, 0], rotation: 0 }); engine.updateState(); }
    run(2);
    for (const id of ['victoria', 'yenna']) {
        const at = her.toLocal(body(id).position);
        // (classic's ring: two spread 240 degrees round her back, each 60 degrees off her nose to a side)
        assert.ok(Math.abs(Math.atan2(at[1], at[0])) > Math.PI / 4 && Math.abs(Math.hypot(...at) - 65) < 25, `${id} in a slot to her side (${at.map(Math.round)})`);
    }
    // left far behind, they are put back beside her
    engine.basement.physics.updateBody(her, { position: [2000, 0] }); run(.2);
    assert.ok(body('victoria').distanceTo(her) < 160, 'caught up');
    engine.dispose();
});

test('they shoot the hostile they can see, never her; beaten they go down and are back once she is home', async () => {
    const { engine, her, team, run, body } = await field();
    const shots = []; team.on('shot', s => shots.push(s));
    team.recruit('sabrina'); run(.2);
    const ganger = engine.createEntity({ kind: 'character', position: [-250, 40], collision_shape: { shape_type: 'circle', radius: 15 }, data: { team: 'hostile', health: 40, max_health: 40 } });
    run(3);
    assert.ok(shots.length >= 2, `she fired (${shots.length})`);
    assert.ok(ganger.destroyed || ganger.get('health') < 40, `the ganger was hit (${ganger.get('health')})`);
    assert.equal(her.get('health'), 100, 'never her');
    // beaten: down, off the map, until home
    const downed = []; team.on('downed', d => downed.push(d.member.id));
    engine.damage.damage(body('sabrina'), { amount: 500, kind: 'shot' });
    run(.2);
    assert.deepEqual(downed, ['sabrina']);
    assert.ok(!body('sabrina') && team.members().find(m => m.id === 'sabrina').downed);
    await engine.loadLevel('apt_949'); run(.2);
    const back = team.members().find(m => m.id === 'sabrina');
    assert.ok(!back.downed && back.health === 100 && body('sabrina'), 'back at home, at full health');
    engine.dispose();
});

test('they heal: a stim when low, then slowly out of a fight', async () => {
    const { engine, team, run, body } = await field();
    const stims = []; team.on('stim', s => stims.push(s.member.id));
    team.recruit('max'); run(.2);
    const full = team.of(body('max')).stims;
    body('max').set('health', 20); run(.1);
    assert.deepEqual(stims, ['max']);
    const after = body('max').get('health'); assert.ok(after >= 70, `a stim (${after})`);
    run(5);
    assert.ok(body('max').get('health') > after, 'healing near her');
    team.refill();
    assert.equal(team.of(body('max')).stims, full);
    assert.equal(body('max').get('health'), 100);
    engine.dispose();
});

test('in her car they take the free seats, the rest left behind; they lean out at a hostile in their arc and get out with her', async () => {
    const { engine, her, drive, team, run, body } = await field({ withDrive: true });
    const left = []; team.on('left_behind', l => left.push(...l.ids));
    for (const id of ['victoria', 'yenna', 'sabrina', 'max']) team.recruit(id);
    run(.3);
    const car = engine.createEntity({ template: 'traffic:sedan', position: [0, 60], rotation: 0 });
    run(.1);
    assert.ok(drive.enter(car)); run(.1);
    assert.equal(drive.crew.length, 3, 'three seats besides hers');
    assert.equal(left.length, 1, 'one left behind');
    const shots = []; team.on('shot', s => shots.push(s));
    const rider = drive.crew.find(e => car.toLocal(e.position)[1] > 0);   // (on the right)
    engine.createEntity({ kind: 'character', position: [0, 360], collision_shape: { shape_type: 'circle', radius: 15 }, data: { team: 'hostile', health: 400, max_health: 400 } });
    run(2);
    assert.ok(shots.some(s => s.member.entity === rider), 'the right-hand rider fired out of the window');
    assert.ok(drive.exit()); run(.1);
    assert.equal(drive.crew.length, 0);
    for (const m of team.members().filter(m => m.recruited)) assert.ok(m.entity && m.entity.parent === null, `${m.id} on foot`);
    engine.dispose();
});

test('a save keeps who is in her crew, who is down and their health', async () => {
    const { engine, team, run } = await field();
    team.recruit('josh'); run(.2);
    const saved = team.state(); team.check(saved);
    assert.deepEqual(saved.members.josh, { recruited: true, downed: false, health: 100, stims: 3 });
    team.restore(null); run(.1);
    assert.ok(team.members().every(m => !m.recruited && !m.entity));
    team.restore(saved); run(.1);
    assert.ok(team.members().find(m => m.id === 'josh').entity, 'back beside her');
    assert.throws(() => team.check({ members: { nobody: {} } }));
    engine.dispose();
});
