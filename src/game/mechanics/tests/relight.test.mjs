// Enemies and the lights (relight.mjs): they notice what she puts out and light it again, unless she gives them more to think of.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';
import { enemyForces, readEnemy } from '../enemies.mjs';
import { lightSwitches } from '../light-switches.mjs';
import { readRelight, relight } from '../relight.mjs';
import { stealth } from '../stealth.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const libraries = [read('../../../engine/penthouse/examples/bar-cart.json'), ...readdirSync(new URL('../../data/libraries/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(`../../data/libraries/${f}`)), read('../../data/maps/house_of_death.json')];
const def = libraries.at(-1).resources.map, M = 'house_of_death/';

async function house() {
    const registry = createEngineRegistry({ libraries }), engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('house_of_death', class extends mapLevel {
        mapDefinition() { return { definition: { ...mapDefinition(registry, 'house_of_death:map'), views: undefined }, map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; }
    });
    const her = engine.createEntity({ kind: 'character', position: [1500, 700], collision_shape: { shape_type: 'circle', radius: 12 }, data: { team: 'player', health: 1e6, max_health: 1e6, hidden: true, visibility: 0 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 }), lamps = lightSwitches({ engine, entity: her }), minds = relight({ engine, forces, lamps }), relit = [];
    minds.on('relit', e => relit.push(e));
    await engine.loadLevel('house_of_death'); engine.start();
    const run = (seconds, until = () => false) => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); if (until()) return i / 60; } return null; };
    const move = position => engine.basement.physics.updateBody(her, { position, linear_velocity: [0, 0] });
    run(.1); return { engine, registry, her, forces, lamps, minds, relit, run, move };
}

test('gangers mind the lights, and everyone made from one; night eyes, drones and wardens do not', () => {
    const registry = createEngineRegistry({ libraries }), minds = id => !!readEnemy(registry.getResource(id), id).relight;
    for (const id of ['ganger', 'gatling_gunner', 'bounty_mark', 'salvage_guard']) assert.ok(minds(`enemies:${id}`), id);
    for (const id of registry.listResources({ kind: 'enemy' })) assert.equal(minds(id), readEnemy(registry.getResource(id), id).brain === 'gunner', id);
    assert.throws(() => readRelight({ range: 1, notice: 1, work: 1 }), /retry/);
});

test('every light in the House of Death can be lit again by a ganger in its room', async () => {
    const { engine, her, forces, lamps, relit, run, minds } = await house(), { rooms } = engine.active_level.map, failed = [];
    const groups = new Set(def.placements.flatMap(p => p.data?.light_switch ? [p.data.light_switch.group] : p.data?.own_lights ? [p.data.light_group] : []));
    assert.ok(groups.size >= 18);
    for (const group of groups) {
        const thing = lamps.works(group), room = rooms.roomAt(thing.position)?.id ?? thing.get('light_switch').room, R = def.rooms[room], q = R.rects?.[0] ?? R;
        const clear = p => rooms.roomAt(p)?.id === room && engine.basement.physics.isPlacementClear(her, p), c = [q.x + q.w / 2, q.y + q.h / 2];
        const at = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(i => [0, 1, 2, 3, 4, 5, 6, 7].map(k => [c[0] + i * 30 * Math.cos(k * Math.PI / 4), c[1] + i * 30 * Math.sin(k * Math.PI / 4)])).find(p => clear(p) && (thing.get('light_switch')?.room || Math.hypot(p[0] - thing.position[0], p[1] - thing.position[1]) < 290)) ?? c;
        const [x, y] = thing.position, ganger = forces.spawn('enemies:ganger', at, { rotation: Math.atan2(y - at[1], x - at[0]) });
        lamps.set(group, false); const took = run(25, () => lamps.isOn(group));
        if (took === null) failed.push(`${group} (${ganger.brain.state} at ${ganger.entity.position.map(Math.round)}, told ${JSON.stringify(minds.out().map(o => !!o.taker))})`); lamps.set(group, true); forces.clear();
    }
    assert.deepEqual(failed, []); assert.equal(relit.length, groups.size);
});

test('he notices after a moment, stops, goes, and looks round; one goes, not all of them', async () => {
    const { forces, lamps, minds, relit, run } = await house(), noticed = []; minds.on('noticed', e => noticed.push(e.enemy));
    const [a, b] = [[760, 1250], [1050, 1150]].map(p => forces.spawn('enemies:ganger', p, { rotation: 0 }));
    lamps.set(M + 'foyer', false); run(.7); assert.equal(noticed.length, 0, 'not at once');
    run(.7); assert.equal(noticed.length, 2); assert.equal([a, b].filter(e => e.brain.busy).length, 1, 'one goes'); assert.equal([a, b].filter(e => e.brain.state === 'suspicious').length, 1, 'the other is wary');
    assert.ok(run(20, () => lamps.isOn(M + 'foyer')) > 1, 'it takes him a walk'); assert.equal(relit.length, 1);
    const who = relit[0].enemy; assert.equal(who.brain.state, 'searching'); run(6); assert.equal(who.brain.state, 'idle');
});

test('a noise, a hit or the sight of her comes first, and the light is seen to later; the dead light nothing', async () => {
    const { engine, her, forces, lamps, run, move } = await house();
    const g = forces.spawn('enemies:ganger', [700, 1100], { rotation: 0 }), dark = () => { lamps.set(M + 'foyer', true); lamps.set(M + 'foyer', false); assert.notEqual(run(5, () => g.brain.busy), null); };
    dark(); forces.hear([700, 1400], { radius: 900 }); assert.ok(!g.brain.busy); assert.deepEqual(g.brain.investigate, [700, 1400]);
    assert.notEqual(run(30, () => lamps.isOn(M + 'foyer')), null, 'he remembers the light');
    dark(); her.set('hidden', false); her.set('visibility', 1); move([g.entity.position[0], g.entity.position[1] - 42]);
    assert.notEqual(run(2, () => g.brain.state === 'alert'), null); assert.ok(!g.brain.busy && !lamps.isOn(M + 'foyer'));
    engine.damage.damage(g.entity, { amount: 1000, grace: false }); run(12); assert.ok(!lamps.isOn(M + 'foyer'));
});

test('nobody minds a light out of sight in another room, nor a hunter any; what was put out is forgotten on leaving', async () => {
    const { engine, forces, lamps, minds, run } = await house();
    forces.spawn('enemies:ganger', [300, 1300], { rotation: Math.PI }); lamps.set(M + 'bath', false); run(6); assert.ok(!lamps.isOn(M + 'bath'));
    forces.clear(); forces.spawn('enemies:hunter', [1680, 200], { rotation: 0 }); run(8); assert.ok(!lamps.isOn(M + 'bath'));
    assert.equal(minds.out().length, 1); engine.unloadLevel(); assert.equal(minds.out().length, 0);
});

test('the meter says HIDDEN only when nothing near sees in the dark: DIM by a hunter, nothing by a drone', async () => {
    const { engine, her, forces, run } = await house(), said = []; Object.defineProperty(engine, 'ui', { value: { provide: (name, read) => { said[name] = read; } } });
    const seen = stealth({ engine, entity: her, eyes: () => forces.eyes(her) }); seen.useLight(() => 0); her.set('visibility_scale', 0);
    const meter = () => { seen.sense([]); return said.stealth(); };
    assert.equal(seen.hidden, false); assert.deepEqual([meter().hidden, meter().word, meter().percent], [true, 'HIDDEN', '100%']);
    const [x, y] = her.position; forces.spawn('enemies:ganger', [x - 100, y]); assert.equal(meter().word, 'HIDDEN', 'a ganger needs light');
    const hunter = forces.spawn('enemies:hunter', [x - 200, y]); assert.deepEqual([meter().word, meter().percent], ['DIM', '45%']);
    engine.basement.physics.updateBody(hunter.entity, { position: [x - 600, y] }); assert.equal(meter().word, 'HIDDEN', 'out of its sight\'s range');
    forces.spawn('enemies:drone', [x - 200, y]); assert.equal(meter().hidden, false); assert.ok(seen.hidden, 'the dark itself is unchanged');
    forces.clear(); run(.1); assert.equal(meter().word, 'HIDDEN');
});

test('spotted: nobody has her until one sees her; a hunter does in the dark, a ganger does not, a drone by a clear line', async () => {
    const { engine, her, forces, run } = await house(), [x, y] = her.position, back = () => { forces.clear(); engine.basement.physics.updateBody(her, { position: [x, y], linear_velocity: [0, 0] }); };
    assert.equal(forces.spotted(), false);
    forces.spawn('enemies:ganger', [x - 120, y], { rotation: 0 }); assert.equal(run(2, () => forces.spotted()), null, 'she is hidden from him');
    back(); forces.spawn('enemies:hunter', [x - 120, y], { rotation: 0 }); assert.notEqual(run(1, () => forces.spotted()), null);
    back(); assert.equal(forces.spotted(), false); const drone = forces.spawn('enemies:drone', [x - 120, y]); assert.equal(forces.spotted(), false, 'not while it comes down');
    assert.notEqual(run(4, () => forces.spotted()), null); drone.brain.state = 'dead'; assert.equal(forces.spotted(), false);
});
