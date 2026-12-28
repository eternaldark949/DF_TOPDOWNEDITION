// Who is in the street's cars: she stops one, pulls its driver out and drives off, with whoever sat beside them still in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { streetNetwork } from '../../../engine/basement/maps/index.mjs';
import { agentSystem } from '../../../engine/basement/agents/index.mjs';
import { driving } from '../driving.mjs';
import { occupants, readOccupants } from '../occupants.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
/** One long road, one car on it, and her on the pavement; `passenger` whether someone sits beside the driver. */
async function street({ passenger = false, temper = 'run' } = {}) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'driving', 'sounds'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false }), physics = engine.basement.physics;
    engine.registerLevel('street', class extends gameLevel {}); await engine.loadLevel('street'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [10000, 720], collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const network = streetNetwork({ streets: { roads: [{ id: 'A', lanes: 1, lane_width: 150, thickness: 300, stops: [[0, 1000], [20000, 1000]] }], intersections: [] }, pavements: [{ x: 0, y: 650, w: 20000, h: 200 }, { x: 0, y: 1150, w: 20000, h: 200 }] });
    const removed = [], cars = [], people = [];
    const life = new agentSystem(physics, { network, near: 0, far: 400, gone: 5000, trip: [700, 5000], profiles: { sedans: { network: 'car', count: 1, speed: 300 }, people: { network: 'foot', count: 0, speed: 70 } },
        spawn(name, profile, { position, rotation }) {
            if (name === 'people') { const entity = engine.createEntity({ kind: 'character', position, rotation, collision_shape: { shape_type: 'circle', radius: 10 } }); people.push(entity); return { entity, remove() { removed.push(entity); entity.destroy(); } }; }
            if (cars.length) return null;
            const car = engine.createEntity({ template: 'traffic:sedan', position, rotation }); cars.push(car); return car;
        } });
    her.set('health', 100); her.set('max_health', 100); her.set('team', 'player');
    const said = [], aboard = occupants({ engine, agents: () => life, her: () => her, random: () => passenger ? 0 : .99 });
    aboard.on('said', ({ line }) => said.push(line));
    const settle = aboard.temper; aboard.temper = car => (settle(car), temper);   // (whoever drives here takes it like this)
    const drive = driving({ engine, entity: her, agents: () => life, aboard });
    const run = (seconds, each) => { for (let i = 0; i < Math.round(seconds * 60); i++) { life.updateState(1 / 60, { focus: her.position }); if (each?.(i / 60) === false) return true; engine.updateState(); } return false; };
    run(1.5); const car = cars[0];
    // (beside its driver's door, a couple of steps off)
    const beside = () => physics.updateBody(her, { position: car.toWorld([30, -(48 + 60)]) });
    return { engine, physics, her, life, drive, aboard, car, people, removed, said, run, beside };
}

test('the record reads, and says what is wrong', () => {
    const good = read('driving').resources.occupants; assert.equal(readOccupants(good).kind, 'occupants');
    for (const [bad, why] of [[{ passenger: 2 }, /share/], [{ pull: { seconds: 1, out_at: 2 } }, /out_at/], [{ ride: { ...good.ride, least: [5, 1] } }, /least/], [{ profile: '' }, /profile/]]) assert.throws(() => readOccupants({ ...good, ...bad }), why);
});

test('the fall it names is one there is, and the street has the people it names', () => {
    const { thrown, profile } = read('driving').resources.occupants, set = read('wardrobe').resources[thrown.clips.split(':')[1]];
    assert.ok(set.clips.some(c => c.clip_id === thrown.clip));
    const city = JSON.parse(readFileSync(new URL('../../data/maps/sdc.json', import.meta.url), 'utf8')).resources.map; assert.equal(city.agents.profiles[profile].network, 'foot');
});

test('a car in traffic stops for her; she pulls its driver out, who runs off as one of the street, and she drives it', async () => {
    const s = await street(); assert.ok(s.aboard.has(s.car), 'someone drives it');
    s.beside(); s.run(.05); assert.ok(s.drive.approach(), 'she sets off for the door');
    let pulled = null; s.drive.on('pulled', p => pulled = p);
    s.run(.4, () => { if (s.drive.pulling) return false; }); s.run(.3);
    assert.ok(s.drive.approaching && !s.drive.driving && !s.people.length, 'at the door, nobody out yet');
    assert.ok(s.run(5, () => { if (s.drive.driving) return false; }), 'she gets in');
    assert.ok(pulled?.person === s.people[0] && s.people.length === 1, 'one driver came out');
    assert.deepEqual(s.said, ['pulled']); assert.ok(!s.aboard.has(s.car), 'the car is out of the traffic');
    const at = [...s.people[0].position], off = s.car.toLocal(at); assert.ok(Math.abs(off[1]) > 48 || Math.abs(off[0]) > 100, `clear of the car (${off.map(Math.round)})`);
    s.run(1.4, () => { s.drive.drive({ move: [0, -1] }); });
    assert.ok(s.car.motor.getSpeed() > 150, `it drives (${s.car.motor.getSpeed()})`);
    const brake = () => { s.drive.drive({ move: [0, s.car.motor.getSpeed() > 5 ? 1 : 0] }); };
    let fast = 0; s.run(4, () => { brake(); fast = Math.max(fast, Math.hypot(...s.people[0].linear_velocity)); }); assert.ok(fast > 150, `the driver ran (${fast})`);
    s.run(16, brake); assert.ok(s.life.has(s.people[0]) && Math.hypot(...s.people[0].linear_velocity) < 90, 'and walks on as anyone does');
    const y = s.people[0].position[1]; assert.ok(y < 860 || y > 1140, `on the pavement (${y})`);
    s.engine.dispose();
});

test('whoever sat beside the driver rides along yelling, and is out once she slows down after a while', async () => {
    const s = await street({ passenger: true });
    s.beside(); s.run(.05); s.drive.approach(); s.run(5, () => { if (s.drive.driving) return false; });
    assert.equal(s.aboard.riding.length, 1); const guest = s.aboard.riding[0];
    assert.ok(guest.parent === s.car && s.drive.crew.length === 0, 'in the car, and none of her crew');
    s.run(7, () => { s.drive.drive({ move: [0, -1] }); });
    assert.ok(guest.parent === s.car && s.said.filter(l => l === 'ridden').length >= 2, `still in, yelling (${s.said})`);
    assert.ok(s.run(8, () => { s.drive.drive({ move: [0, s.car.motor.getSpeed() > 5 ? 1 : 0] }); if (!s.aboard.riding.length) return false; }), 'out as she slows');
    assert.ok(s.drive.driving && guest.parent === null && s.said.at(-1) === 'freed'); s.run(1.5);
    assert.ok(s.life.has(guest), 'and off down the street');
    s.engine.dispose();
});

test('she leaves the door again: with the driver still in, they drive on; with them out, the passenger gets out too', async () => {
    const a = await street(); a.beside(); a.run(.05); a.drive.approach(); a.run(2, () => { if (a.drive.pulling) return false; }); a.run(.1);
    assert.ok(a.drive.cancel()); a.physics.updateBody(a.her, { position: [10000, 720] }); a.run(2.5);
    assert.ok(a.aboard.has(a.car) && !a.people.length && a.car.motor.getSpeed() > 60, `it drives on (${a.car.motor.getSpeed()})`); a.engine.dispose();
    const b = await street({ passenger: true }); b.beside(); b.run(.05); b.drive.approach(); b.run(3, () => { if (b.people.length) return false; });
    assert.ok(b.drive.cancel()); b.run(.5); assert.ok(!b.drive.driving && b.people.length === 2 && b.people.every(p => b.life.has(p)), 'both on their feet'); b.engine.dispose();
});

test('she gets out: a passenger does too; and a parked car has nobody in it', async () => {
    const s = await street({ passenger: true }); s.beside(); s.run(.05); assert.ok(s.drive.enter(s.car)); s.run(.2);
    assert.equal(s.people.length, 2, 'in at once, the driver is out of it all the same'); assert.equal(s.aboard.riding.length, 1);
    assert.ok(s.drive.exit()); s.run(.2); assert.equal(s.aboard.riding.length, 0); assert.ok(s.life.has(s.people[1]));
    s.beside(); s.run(.1); assert.ok(!s.aboard.has(s.car)); s.drive.approach(s.car); s.run(3, () => { if (s.drive.driving) return false; });
    assert.ok(s.drive.driving); assert.equal(s.people.length, 2, 'nobody more'); s.engine.dispose();
});

test('run from a car left standing where it was, he goes round it to the pavement', async () => {
    const s = await street(); s.beside(); s.run(.05); s.drive.approach(); s.run(5, () => { if (s.drive.driving) return false; });
    const [x, y] = s.car.position, him = s.people[0], out = s.run(8, () => { s.drive.drive({ move: [0, 0], handbrake: true }); return him.position[1] > 850 && him.position[1] < 1150; });
    assert.ok(out && Math.hypot(s.car.position[0] - x, s.car.position[1] - y) < 30, `on a pavement (${him.position.map(Math.round)}, the car at ${s.car.position.map(Math.round)})`);
    s.engine.dispose();
});

test('some get up and stand there shouting, and then walk off; coming at them, they run', async () => {
    const s = await street({ temper: 'shout' }); s.beside(); s.run(.05); s.drive.approach(); s.run(5, () => { if (s.drive.driving) return false; });
    assert.ok(s.drive.driving, 'she is in'); const him = s.people[0]; s.run(3.5); const at = [...him.position]; s.run(1.5);
    assert.deepEqual(s.aboard.angry, [him]); assert.ok(Math.hypot(him.position[0] - at[0], him.position[1] - at[1]) < 2, 'standing there'); assert.ok(s.said.includes('angry'));
    s.run(9); assert.ok(!s.aboard.angry.length && s.life.has(him) && Math.hypot(...him.linear_velocity) < 90, 'off, at a walk'); s.engine.dispose();
    const b = await street({ temper: 'shout' }); b.beside(); b.run(.05); b.drive.approach(); b.run(5, () => { if (b.drive.driving) return false; }); b.drive.exit(); b.run(3);
    b.physics.updateBody(b.her, { position: [b.people[0].position[0] + 40, b.people[0].position[1]] }); b.run(1); assert.ok(b.life.has(b.people[0]) && Math.hypot(...b.people[0].linear_velocity) > 120, 'runs'); b.engine.dispose();
});

test('a few come out on their feet: she does not get in, is hit, and lays them out; nobody dies and they run', async () => {
    const s = await street({ temper: 'fight', passenger: true }); s.beside(); s.run(.05); s.drive.approach();
    assert.ok(s.run(4, () => { if (s.people.length) return false; })); s.run(1.2);
    assert.ok(!s.drive.driving && !s.drive.approaching, 'she is not getting in'); assert.equal(s.people.length, 2, 'the passenger is out too'); const him = s.people[0];
    assert.ok(s.aboard.fighting(him) && s.life.has(s.people[1])); assert.ok(s.run(6, () => { if (s.her.get('health') < 100) return false; }), 'he hits her');
    let deaths = 0; s.engine.damage.on('death', () => deaths++);
    for (let i = 0; i < 12 && Number.isFinite(him.get('health')); i++) { s.engine.damage.damage(him, { amount: 12, kind: 'blunt', from: s.her, grace: false }); s.run(.3); }
    assert.ok(s.said.includes('beaten') && !s.engine.damage.alive(him) && !him.get('dead') && deaths === 0, 'laid out, not killed');
    const hurt = s.her.get('health'); s.run(3.5); assert.equal(s.her.get('health'), hurt, 'no more of it'); assert.ok(s.life.has(him) && !s.aboard.angry.length, 'and away');
    s.drive.approach(s.car); s.run(5, () => { if (s.drive.driving) return false; }); assert.ok(s.drive.driving, 'the car is hers'); s.engine.dispose();
});

test('a shot that would kill lays a fighter out; driving off leaves them behind', async () => {
    const s = await street({ temper: 'fight' }); s.beside(); s.run(.05); s.drive.approach(); s.run(4, () => { if (s.people.length) return false; }); s.run(.6);
    s.engine.damage.damage(s.people[0], { amount: 500, kind: 'shot', from: s.her }); assert.ok(!s.people[0].get('dead') && s.said.includes('beaten')); s.engine.dispose();
    const b = await street({ temper: 'fight' }); b.beside(); b.run(.05); b.drive.approach(); b.run(4, () => { if (b.people.length) return false; }); b.run(.1);
    assert.ok(b.drive.enter(b.car)); b.run(3, () => b.drive.drive({ move: [0, -1] })); b.run(4, () => b.drive.drive({ move: [0, 1] })); assert.ok(!b.aboard.angry.length, 'he let it be'); b.engine.dispose();
});
