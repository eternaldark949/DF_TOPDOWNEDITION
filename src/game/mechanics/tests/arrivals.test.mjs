// Visitors: a car calls in at a lot, whoever is in it steps out on the door's side, is welcomed and goes in, and it drives on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { streetNetwork } from '../../../engine/basement/maps/index.mjs';
import { agentSystem } from '../../../engine/basement/agents/index.mjs';
import { dancing } from '../dancing.mjs';
import { people } from '../people.mjs';
import { occupants } from '../occupants.mjs';
import { arrivals, readArrivals } from '../arrivals.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const LIBRARIES = ['people', 'emotes', 'crew', 'dances', 'wardrobe', 'cosmetics', 'time', 'traffic', 'driving', 'sounds'].map(name => read(`libraries/${name}`));
const RECORD = { kind: 'arrivals', party: [2, 2], out: { first: .5, next: .6, after: 1.5 }, tries: 2, signs: ['wave'], wardrobe: { wardrobe: [['outfit_casual'], ['wig_short_black'], ['skin_caramel']] },
    lots: [{ visit: 'drive0', doors: [{ at: [3300, 260], by: 'doorman_one', reach: 170 }] }] };

/** A road with a lot north of it (its stop at 3300, 500), one car bound past it that always calls in, and a doorman by the door. */
async function lot(record = RECORD) {
    const room = { library_id: 'room', resources: { arrivals: record, people: { kind: 'people', placements: [{ cast: 'doorman_one', at: [3230, 240], face: 1.2 }] } } };
    const registry = createEngineRegistry({ libraries: [...LIBRARIES, room] });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false }), physics = engine.basement.physics;
    engine.registerLevel('room', class extends gameLevel {});
    const folk = people({ engine, dances: dancing({ engine }) }), greeted = [], cars = [];
    let life = null;
    const aboard = occupants({ engine, agents: () => life });
    const come = arrivals({ engine, folk, aboard, agents: () => life, greet: e => greeted.push(e) });
    await engine.loadLevel('room'); engine.start(); engine.updateState();
    const network = streetNetwork({ streets: { roads: [{ id: 'A', lanes: 1, lane_width: 150, thickness: 300, stops: [[0, 1000], [6000, 1000]] }], intersections: [] }, pavements: [{ x: 0, y: 750, w: 6000, h: 100 }, { x: 0, y: 1150, w: 6000, h: 100 }],
        driveways: [{ road: 'A', side: 'north', at: 3700, width: 190, through: { to: 2900, by: [[3700, 500], [2900, 500]], stop: [3300, 500], chance: 1 } }, { road: 'A', side: 'north', at: 2900, width: 190 }] });
    // (only the lane bound past the lot)
    network.lanes = network.lanes.filter(l => l.profiles.includes('foot') || l.lane_id.endsWith('b0'));
    life = new agentSystem(physics, { network, near: 0, far: 200, gone: 9000, trip: [2500, 5000], profiles: { sedans: { network: 'car', count: 1, speed: 300 }, people: { network: 'foot', count: 0, speed: 70 } },
        spawn(name, profile, { position, rotation }) { if (cars.length || name !== 'sedans') return null; const car = engine.createEntity({ template: 'traffic:sedan', position, rotation }); cars.push(car); return car; } });
    const run = (seconds, each) => { for (let i = 0; i < Math.round(seconds * 60); i++) { life.updateState(1 / 60, { focus: [4600, 925] }); if (each?.(i / 60) === false) return i / 60; engine.updateState(); } return null; };
    return { engine, folk, aboard, come, cars, greeted, run, get life() { return life; } };
}

test('the city\'s arrivals read: its lots are ways through, its hosts are placed there and have a welcome, and what is wrong is said', () => {
    const { map, people: cast, arrivals: raw } = read('maps/sdc').resources, registry = createEngineRegistry({ libraries: [...LIBRARIES, read('maps/sdc')] }), R = readArrivals(registry.getResource('sdc:arrivals'));
    const visits = streetNetwork(map).visits.map(v => v.visit_id), voices = read('libraries/speech').resources.speech.voices, known = read('libraries/people').resources;
    for (const l of R.lots) { assert.ok(visits.includes(l.visit), l.visit); for (const d of l.doors) { assert.ok(cast.placements.some(p => p.cast === d.by), d.by); assert.ok(voices[JSON.stringify(known).match(new RegExp(`"${d.by}":\\{"name":"[^"]*","voice":"([^"]*)"`))[1]].greet.length, `${d.by} has a welcome`); } }
    assert.equal(raw.lots.length, visits.length, 'every lot traffic calls in at has its visitors');
    for (const [bad, why] of [[{ party: [0, 1] }, /party/], [{ out: {} }, /out.first/], [{ signs: [] }, /signs/], [{ lots: [{ visit: 'a', doors: [] }] }, /doors/]]) assert.throws(() => readArrivals({ ...RECORD, ...bad }), why);
});

test('two step out by the door\'s side, the doorman welcomes them, they go in, and the car drives on', async () => {
    const s = await lot(), doorman = s.folk.find('doorman_one'), face = doorman.entity.rotation;
    assert.ok(s.run(60, () => !s.life.visiting.length) !== null, 'a car calls in'); const car = s.cars[0]; s.run(.2);
    assert.ok(s.aboard.beside(car), 'someone is beside its driver');
    assert.ok(s.run(5, () => s.come.guests.length < 2) !== null, 'both out'); assert.ok(!s.aboard.beside(car));
    for (const g of s.come.guests) assert.ok(car.toLocal(g.position)[1] > 48 && g.position[1] < 500, 'on the side of the door');
    const guests = s.come.guests; assert.ok(s.life.visiting.length, 'the car waits for them');
    let turned = 0; assert.ok(s.run(12, () => { turned = Math.max(turned, Math.abs(doorman.entity.rotation - face)); return s.come.guests.length > 0; }) !== null, 'both in');
    assert.deepEqual(s.greeted, [doorman.entity]); assert.ok(turned > .1, 'he turned to them'); assert.ok(guests.every(g => g.destroyed));
    s.run(3); assert.ok(Math.abs(doorman.entity.rotation - face) < .1, 'and back to his post');
    assert.ok(s.run(25, () => car.position[1] < 900) !== null, 'the car is back on the road'); s.engine.dispose();
});

test('taken before they are out, the car still has its passenger, and nobody steps out', async () => {
    const s = await lot(); s.run(60, () => !s.life.visiting.length); s.run(.2); const car = s.cars[0];
    s.life.release(car); s.run(3); assert.equal(s.come.guests.length, 0); assert.ok(s.aboard.beside(car), 'still aboard'); s.engine.dispose();
});
