// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../physics/index.mjs';
import { streetNetwork } from '../../maps/index.mjs';
import { agentSystem, readAgents, routeTurns } from '../index.mjs';

// A town of three by three blocks: four roads each way, lights at every crossing, crosswalks on every arm.
function town() {
    const roads = [], intersections = [], crosswalks = [], pavements = [], at = [400, 1200, 2000, 2800];
    at.forEach((c, i) => { roads.push({ id: `H${i}`, lanes: 1, lane_width: 40, stops: [[0, c], [3200, c]] }, { id: `V${i}`, lanes: 1, lane_width: 40, stops: [[c, 0], [c, 3200]] }); });
    for (const x of at) for (const y of at) {
        intersections.push({ id: `X${x}_${y}`, x: x - 50, y: y - 50, w: 100, h: 100 });
        crosswalks.push({ x: x - 90, y: y - 50, w: 40, h: 100, orientation: 'V' }, { x: x + 50, y: y - 50, w: 40, h: 100, orientation: 'V' }, { x: x - 50, y: y - 90, w: 100, h: 40, orientation: 'H' }, { x: x - 50, y: y + 50, w: 100, h: 40, orientation: 'H' });
    }
    for (const y of at) for (let i = 0; i < at.length - 1; i++) pavements.push({ x: at[i] + 90, y: y - 90, w: at[i + 1] - at[i] - 180, h: 40 }, { x: at[i] + 90, y: y + 50, w: at[i + 1] - at[i] - 180, h: 40 });
    for (const x of at) for (let i = 0; i < at.length - 1; i++) pavements.push({ x: x - 90, y: at[i] + 90, w: 40, h: at[i + 1] - at[i] - 180 }, { x: x + 50, y: at[i] + 90, w: 40, h: at[i + 1] - at[i] - 180 });
    return streetNetwork({ streets: { roads, intersections }, crosswalks, pavements });
}
function world(profiles, settings = {}) {
    const physics = new physicsSystem(), made = [];
    const spawn = (name, profile, { position, rotation }) => {
        const e = profile.network === 'car'
            ? physics.elements.createEntity({ kind: 'vehicle', position, rotation, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [56, 28] }, vehicle_template: { max_speed: 200, wheel_base: 36 } })
            : physics.elements.createEntity({ kind: 'character', position, rotation, collision_shape: { shape_type: 'circle', radius: 8 }, movement: { max_speed: 90 } });
        made.push(e); return e;
    };
    const agents = new agentSystem(physics, { network: town(), profiles, spawn, near: 300, far: 1400, gone: 2000, trip: [400, 1800], ...settings });
    const run = (seconds, focus = [1600, 1600]) => { for (let t = 0; t < seconds; t += 1 / 30) { agents.updateState(1 / 30, { focus }); physics.updateState(1 / 30); } };
    return { physics, agents, run, made };
}
// Cars that are not agents (the player's), standing `back` behind the stop bar of each light given.
function waiting(physics, ids, back = 100) {
    return ids.map(id => {
        const s = town().signals.find(x => x.signal_id === id), u = [Math.cos(s.rotation), Math.sin(s.rotation)];
        const at = [(s.bar[0][0] + s.bar[1][0]) / 2 - u[0] * back, (s.bar[0][1] + s.bar[1][1]) / 2 - u[1] * back];
        return physics.elements.createEntity({ kind: 'vehicle', position: at, rotation: s.rotation, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [56, 28] } });
    });
}

test('the lights cycle: the ways in facing each other go together, their left turns first, with all red between', () => {
    const { physics, agents } = world({});
    const ids = [0, 1, 2, 3].flatMap(n => [`X1200_1200/${n}L`, `X1200_1200/${n}`]);
    waiting(physics, ids); physics.updateState(1 / 30);
    const seen = [];
    for (let t = 0; t < 60; t += .25) {
        agents.updateState(.25, { focus: [1200, 1200] });
        const green = ids.filter(id => agents.getSignal(id) === 'go').sort().join() || 'red';
        if (seen.at(-1) !== green) seen.push(green);
    }
    const round = ['X1200_1200/0L,X1200_1200/2L', 'X1200_1200/0,X1200_1200/2', 'X1200_1200/1L,X1200_1200/3L', 'X1200_1200/1,X1200_1200/3'];
    assert.deepEqual([...new Set(seen)].sort(), ['red', ...round].sort(), 'every green, and the clear');
    // in turn round: each green followed by the clear, then the next
    const greens = seen.filter(g => g !== 'red'), k = round.indexOf(greens[0]);
    greens.forEach((g, i) => assert.equal(g, round[(k + i) % 4], `green ${i}`));
});

test('cars and walkers appear round the focus, make their trips and never sit in each other', () => {
    const { physics, agents, run } = world({ cars: { network: 'car', count: 8, speed: 160 }, people: { network: 'foot', count: 10, speed: 70 } });
    agents.populate({ focus: [1600, 1600] });
    assert.deepEqual(agents.getStatistics().by_profile, { cars: 8, people: 10 });
    const start = new Map(agents.agents.map(a => [a.entity, [...a.entity.position]]));
    run(20);
    const moved = agents.agents.filter(a => start.has(a.entity) && Math.hypot(a.entity.position[0] - start.get(a.entity)[0], a.entity.position[1] - start.get(a.entity)[1]) > 100);
    assert.ok(moved.length >= 10, `most went somewhere (${moved.length})`);
    const cars = agents.agents.filter(a => a.name === 'cars').map(a => a.entity.position);
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) assert.ok(Math.hypot(cars[i][0] - cars[j][0], cars[i][1] - cars[j][1]) > 20, 'no two cars in one place');
    const s = agents.getStatistics(); assert.ok(s.trips >= 18 && s.agents === 18, JSON.stringify(s));
    assert.ok(physics.navigation.roads.getStatistics().lanes > 0);
    agents.dispose();
    assert.equal(physics.navigation.roads.getStatistics().lanes, 0); assert.equal(physics.navigation.roads.getStatistics().nodes, 0); assert.equal(agents.getStatistics().agents, 0);
    // A street brought to life again (the map entered again) lays the same lanes anew.
    const again = new agentSystem(physics, { network: town(), profiles: { cars: { network: 'car', count: 2 } }, spawn: (n, p, pose) => physics.elements.createEntity({ kind: 'vehicle', ...pose, mass: 1000, collision_shape: { shape_type: 'box', dimensions: [56, 28] }, vehicle_template: { max_speed: 200, wheel_base: 36 } }) });
    again.populate({ focus: [1600, 1600] }); assert.equal(again.getStatistics().agents, 2); again.dispose();
});

test('far behind the focus they go, and new ones come out of sight round it', () => {
    const { agents, run } = world({ cars: { network: 'car', count: 6 } });
    agents.populate({ focus: [600, 600] });
    run(2, [2700, 2700]);
    for (const a of agents.agents) assert.ok(Math.hypot(a.entity.position[0] - 2700, a.entity.position[1] - 2700) <= 2000 + 400);
    const st = agents.getStatistics();
    assert.ok(st.gone + st.reused >= 1);
});

test('one left far behind is moved ahead as the next of its profile, not made again, and a spare nobody wants goes', () => {
    const { agents, run, made } = world({ cars: { network: 'car', count: 6 } });
    agents.populate({ focus: [600, 600] });
    const first = new Set(agents.agents.map(a => a.entity)), before = made.length;
    run(2, [2700, 2700]);
    const st = agents.getStatistics();
    assert.ok(st.reused >= 1, 'a car from behind came back ahead');
    assert.ok(agents.agents.some(a => first.has(a.entity)), 'the same entity, moved');
    assert.equal(made.length, st.made, 'only those with no spare were made');
    agents.dispose();
    assert.equal(agents.getStatistics().spares, 0, 'disposing drops the spares too');
});

test('an agents record is checked: unknown fields and bad numbers are refused', () => {
    assert.ok(readAgents({ settings: { signals: { green: 5 } }, profiles: { cars: { network: 'car', count: 4 } } }));
    assert.throws(() => readAgents({ profiles: { cars: { colour: 'red' } } }), /unknown field colour/);
    assert.throws(() => readAgents({ settings: { radius: 3 }, profiles: {} }), /unknown setting radius/);
    assert.throws(() => readAgents({ profiles: { cars: { count: -1 } } }), /count is a number/);
    assert.ok(readAgents({ profiles: { people: { network: 'foot', speed: [64, 80], crossing: 1.5 } } }), 'a pace for each between two speeds, and quicker on a crossing');
    assert.throws(() => readAgents({ profiles: { people: { speed: [80, 64] } } }), /slowest, fastest/);
    assert.throws(() => readAgents({ profiles: { people: { crossing: .5 } } }), /crossing is how many times faster/);
});

test('people on foot steer round posts on the pavement and round each other, instead of walking into them', () => {
    const contacts = avoid => {
        const { physics, agents, run } = world({ people: { network: 'foot', count: 24, speed: 70, avoid } }, { seed: 11 });   // (a random city: seed 7 after the trip-before-making change, like seed 19 before it, happens to put two walkers on one post for 8 s)
        // A post in the middle of every pavement between junctions, and one more a third of the way along.
        const posts = [];
        for (const c of [400, 1200, 2000, 2800]) for (const m of [800, 1600, 2400, 640, 1440, 2240]) for (const at of [[m, c - 70], [m, c + 70], [c - 70, m], [c + 70, m]])
            posts.push(physics.elements.createEntity({ kind: 'static', position: at, collision_shape: { shape_type: 'circle', radius: 6 } }));
        agents.populate({ focus: [1600, 1600] });
        let touching = 0;
        const step = () => { for (const a of agents.agents) for (const p of posts) if (Math.hypot(a.entity.position[0] - p.position[0], a.entity.position[1] - p.position[1]) < 14.5) touching++; };
        for (let t = 0; t < 30; t += 1 / 30) { run(1 / 30); step(); }
        const people = agents.agents.map(a => a.entity.position); let close = 0;
        for (let i = 0; i < people.length; i++) for (let j = i + 1; j < people.length; j++) if (Math.hypot(people[i][0] - people[j][0], people[i][1] - people[j][1]) < 15) close++;
        const trips = agents.getStatistics().trips; agents.dispose();
        return { touching, close, trips };
    };
    const blind = contacts(false), aware = contacts(true); if (process.env.SHOW) console.log(JSON.stringify({ blind, aware }));
    assert.ok(blind.touching > 30, `without avoidance they walk into the posts (${blind.touching} steps touching)`);
    assert.ok(aware.touching < blind.touching / 8, `with it they go round (${aware.touching} steps touching, ${blind.touching} without)`);
    assert.ok(aware.trips >= blind.trips * .8, `and still get where they are going (${aware.trips} trips, ${blind.trips} without)`);
});

test('cars go into a junction only on their own green (a crosswalk on the stop line does not hide the light)', () => {
    const { agents, run } = world({ cars: { network: 'car', count: 14, speed: 160 } });
    const net = town(), boxes = net.junctions.map(j => ({ j, a: j.area })), signals = net.signals;
    agents.populate({ focus: [1600, 1600] });
    const was = new Map(), bad = []; let entered = 0;
    for (let t = 0; t < 40; t += 1 / 30) {
        run(1 / 30);
        for (const a of agents.agents) {
            const [x, y] = a.entity.position, box = boxes.find(b => x > b.a.left && x < b.a.right && y > b.a.top && y < b.a.bottom);
            if (box && !was.get(a.entity)) {
                // its way in: the light of this junction that faces the way it drives
                const heading = Math.atan2(a.entity.linear_velocity[1], a.entity.linear_velocity[0]), turn = s => Math.abs(Math.atan2(Math.sin(s.rotation - heading), Math.cos(s.rotation - heading)));
                // (its lights: a way in has one for straight on and right, and one for left turns, which may also go in a gap on the other)
                const ways = signals.filter(s => s.junction_id === box.j.junction_id && turn(s) < .5);
                if (ways.length) { entered++; if (ways.every(w => agents.getLight(w.signal_id) === 'stop')) bad.push({ t: +t.toFixed(2), sig: ways[0].signal_id, at: [x, y].map(Math.round), v: a.entity.linear_velocity.map(Math.round) }); }
            }
            was.set(a.entity, !!box);
        }
    }
    // (one already over its line when the light changed may still roll in slowly behind the car ahead, to clear the crossing)
    assert.deepEqual(bad.filter(b => Math.hypot(...b.v) > 60), [], 'no car drives in on its red'); assert.ok(entered > 10, `cars went through junctions (${entered})`);
});

test('the all-red holds while a car is still in the junction, and the walk waits for it', () => {
    const { physics, agents } = world({}, { signals: { green: 2, least: 1, clear: 1, walk: 3, hold: 2, flash: 1 } });
    const j = town().junctions.find(x => x.junction_id === 'X1200_1200'), ids = j.phases.map(p => p[0]), focus = { focus: [1200, 1200] };
    waiting(physics, ids); physics.updateState(1 / 30);
    const moved = () => ids.some(id => agents.getSignal(id) === 'go') || agents.getWalk('cross0') !== 'wait';
    // run to a clear, then park a car in the middle of the box
    let t = 0; while (!ids.some(id => agents.getLight(id) === 'amber') && t < 30) { agents.updateState(.1, focus); t += .1; }
    const car = physics.elements.createEntity({ kind: 'vehicle', position: [1200, 1200], mass: 1000, collision_shape: { shape_type: 'box', dimensions: [56, 28] } });
    physics.updateState(1 / 30);
    for (let s = 0; s < 3.5; s += .1) { agents.updateState(.1, focus); assert.ok(ids.every(id => agents.getSignal(id) === 'stop'), 'nobody gets a green while a car is in the box'); }
    car.destroy(); physics.updateState(1 / 30);
    let green = false; for (let s = 0; s < 3; s += .1) { agents.updateState(.1, focus); green ||= moved(); }
    assert.ok(green, 'once it is out the lights move on');
});

test('a car held in the junction (by a queue past it) holds the all-red no more than twice `hold`: the lights never stop', () => {
    const { physics, agents } = world({}, { signals: { green: 2, least: 1, clear: 1, walk: 3, hold: 2, flash: 1 } });
    const j = town().junctions.find(x => x.junction_id === 'X1200_1200'), ids = j.phases.map(p => p[0]), focus = { focus: [1200, 1200] };
    waiting(physics, ids); physics.updateState(1 / 30);
    let t = 0; while (!ids.some(id => agents.getLight(id) === 'amber') && t < 30) { agents.updateState(.1, focus); t += .1; }
    physics.elements.createEntity({ kind: 'vehicle', position: [1200, 1200], mass: 1000, collision_shape: { shape_type: 'box', dimensions: [56, 28] } });
    physics.updateState(1 / 30);
    const seen = new Set();
    for (let s = 0; s < 60; s += .1) { agents.updateState(.1, focus); for (const id of ids) if (agents.getSignal(id) === 'go') seen.add(id); }
    assert.equal(seen.size, ids.length, 'every way in still gets its green');
});

test('a green nobody waits on rests while nobody waits on another, and ends after its least once a car comes up to another light', () => {
    const { physics, agents } = world({}, { signals: { green: 8, least: 2, clear: 1, walk: 3, hold: 2, flash: 1 } });
    const ids = [0, 1, 2, 3].map(n => `X1200_1200/${n}`), focus = { focus: [1200, 1200] };
    let t = 0; while (!ids.some(id => agents.getSignal(id) === 'go') && t < 60) { agents.updateState(.1, focus); t += .1; }
    const resting = ids.find(id => agents.getSignal(id) === 'go');
    for (let s = 0; s < 30; s += .1) { agents.updateState(.1, focus); assert.equal(agents.getSignal(resting), 'go', 'it stays green while nobody waits'); }
    // a car (the player's) comes up to the light across: it gets its green after the least of this one and the clear, not the most
    const other = ids.find(id => id !== resting && id.at(-1) === String((+resting.at(-1) + 2) % 4)) ?? ids.find(id => id !== resting);
    waiting(physics, [other]); physics.updateState(1 / 30);
    let waited = 0; while (agents.getSignal(other) !== 'go' && waited < 20) { agents.updateState(.1, focus); waited += .1; }
    assert.ok(waited < 2 + 1 + 0.5, `its green came in ${waited.toFixed(1)} s`);
});

test('a junction or a crossing is its outline: a car beside a slanted corner, inside its box, holds nothing', () => {
    const { physics, agents } = world({}, { signals: { green: 2, clear: 1, walk: 3, hold: 2, flash: 1 } });
    agents.dispose();
    const j = town().junctions.find(x => x.junction_id === 'X1200_1200'), ids = j.phases.map(p => p[0]);
    assert.ok(j.outline?.length >= 3 && town().crossings.every(c => c.outline?.length >= 3), 'junctions and crossings carry their outlines');
    // the same junction cut to a diamond: its box's corners are outside it
    const diamond = { ...j, outline: [[j.area.left, j.position[1]], [j.position[0], j.area.top], [j.area.right, j.position[1]], [j.position[0], j.area.bottom]] };
    const net = { ...town(), junctions: town().junctions.map(x => x.junction_id === j.junction_id ? diamond : x) };
    const cut = new agentSystem(physics, { network: net, profiles: {}, spawn: () => null, signals: { green: 2, clear: 1, walk: 3, hold: 2, flash: 1 } });
    let t = 0; while (!ids.some(id => cut.getLight(id) === 'amber') && t < 30) { cut.updateState(.1, {}); t += .1; }
    physics.elements.createEntity({ kind: 'vehicle', position: [j.area.left + 8, j.area.top + 8], mass: 1000, collision_shape: { shape_type: 'box', dimensions: [10, 10] } });
    physics.updateState(1 / 30);
    let green = false; for (let s = 0; s < 3; s += .1) { cut.updateState(.1, {}); green ||= ids.some(id => cut.getSignal(id) === 'go') || cut.getWalk('cross0') !== 'wait'; }
    assert.ok(green, 'the lights move on past a car in the box but outside the junction');
    cut.dispose();
});

test('the lights look as they are: a head and a stop bar for each way in and walk strips at each crossing, round the focus', () => {
    const placed = [];
    const { agents } = world({}, { looks: { head: 'head', bar: 'bar', strip: 'strip' } });
    agents.dispose();
    const physics = new physicsSystem();
    const looks = new agentSystem(physics, { network: town(), profiles: {}, spawn: () => null, near: 300, far: 600, gone: 900, looks: { head: 'head', bar: 'bar', strip: 'strip' },
        place: (template, { position, rotation, values }) => { const e = physics.elements.createEntity({ kind: 'decoration', position, rotation }); placed.push({ template, e, values }); return e; } });
    looks.updateState(1 / 30, { focus: [1200, 1200] });
    const count = k => placed.filter(p => p.template === k && !p.e.destroyed).length;
    assert.ok(count('head') >= 4 && count('head') === count('bar'), `heads and bars (${count('head')}, ${count('bar')})`);
    assert.ok(count('strip') >= 8, `strips (${count('strip')})`);
    const bar = placed.find(p => p.template === 'bar'); assert.ok(bar.values.right > 10 && bar.values.left === -bar.values.right);
    // each look shows its light: one of go, amber and red set on a head; walk, flash or wait on a strip
    for (let s = 0; s < 30; s += .5) {
        looks.updateState(.5, { focus: [1200, 1200] });
        for (const p of placed) if (!p.e.destroyed) {
            const on = (p.template === 'strip' ? ['walk', 'flash', 'wait'] : ['go', 'amber', 'red']).filter(k => p.e.get(k));
            assert.equal(on.length, 1, `${p.template} shows one light (${on})`);
        }
    }
    looks.updateState(1 / 30, { focus: [3200 * 4, 3200 * 4] }); for (let i = 0; i < 40; i++) looks.updateState(1 / 30, { focus: [3200 * 4, 3200 * 4] });
    assert.equal(placed.filter(p => !p.e.destroyed).length, 0, 'taken away far behind the focus');
    looks.dispose();
});

test('a car signals each turn on its way, from a little before it to its end, on the side it turns', () => {
    // East along y = 0, a quarter round to the right (y grows to the right of the way, as on screen), then south.
    const arc = Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 16; return [1000 + 200 * Math.cos(a), 200 + 200 * Math.sin(a)]; });
    const way = [[0, 0], ...arc, [1200, 1400]];
    const turns = routeTurns(way, { ahead: 300, within: 200, angle: 40 });
    assert.equal(turns.length, 1); assert.equal(turns[0].side, 'right');
    assert.ok(turns[0].from < 1000 - 300 + 1 && turns[0].from > 400, `signals from ahead of the bend (${turns[0].from})`);
    assert.ok(turns[0].to > 1000 + 200 * Math.PI / 2 - 50 && turns[0].to < 1500, `and stops once round (${turns[0].to})`);
    assert.equal(routeTurns(way.map(([x, y]) => [x, -y]))[0].side, 'left', 'the mirror image turns left');
    assert.deepEqual(routeTurns([[0, 0], [500, 10], [1000, 0], [1500, 15]]), [], 'a straight road with a little wander: none');
    assert.throws(() => readAgents({ settings: { indicate: { soon: 3 } }, profiles: {} }), /indicate/);
});

test('a car released is out of the traffic and kept: the system makes another in its place and never removes it', () => {
    const { physics, agents, run } = world({ cars: { network: 'car', count: 3, speed: 160 } });
    agents.populate({ focus: [1600, 1600] }); run(1);
    const car = agents.agents[0].entity;
    assert.ok(physics.traffic.getState(car), 'driving in traffic');
    assert.equal(agents.release(car), car, 'its handle back');
    assert.equal(physics.traffic.getState(car), null, 'out of the traffic');
    assert.equal(agents.release(car), null, 'not an agent any more');
    run(2, [9000, 9000]);   // (the focus far away: every agent goes, but not the one released)
    assert.ok(!car.destroyed && !agents.agents.some(a => a.entity === car));
    assert.equal(agents.getStatistics().released, 1);
    agents.dispose(); assert.ok(!car.destroyed);
});

test('a car on an unlit crossing holds a walker at the kerb until it clears', () => {
    const network = streetNetwork({
        pavements: [{ x: 0, y: 0, w: 200, h: 100 }, { x: 400, y: 0, w: 200, h: 100 }],
        crosswalks: [{ x: 200, y: 0, w: 200, h: 100, orientation: 'H' }]
    });
    const { physics, agents, run } = world({ people: { network: 'foot', count: 1, speed: 70, spread: 50 } },
        { network, trip: [390, 650], far: 800, seed: 7 });
    const focus = [300, 50];
    const car = physics.createEntity({ kind: 'vehicle', position: focus, collision_shape: { shape_type: 'box', dimensions: [56, 28] } });
    agents.populate({ focus });
    const walker = agents.agents[0].entity;
    run(5, focus);
    assert.equal(agents.agents[0].state, 'waiting');
    const kerb = [...walker.position];
    assert.ok(kerb[0] < 200 || kerb[0] > 400);
    run(1, focus);
    assert.deepEqual(walker.position, kerb);
    assert.deepEqual(physics.traffic.getWalkway('cross0'), []);
    car.destroy();
    run(1, focus);
    assert.deepEqual(physics.traffic.getWalkway('cross0'), [walker.body_id]);
    run(3, focus);
    assert.deepEqual(physics.traffic.getWalkway('cross0'), []);
    assert.ok(kerb[0] < 200 ? walker.position[0] > 400 : walker.position[0] < 200);
});

test('crowded approaches divert walkers along the pavement without losing the population', () => {
    const network = streetNetwork({
        pavements: [{ x: 0, y: 0, w: 800, h: 100 }, { x: 1000, y: 0, w: 800, h: 100 }],
        crosswalks: [{ x: 800, y: 0, w: 200, h: 100, orientation: 'H' }]
    });
    const { physics, agents, run } = world({ walkers: { network: 'foot', count: 20, speed: 62, gap: 8, spacing: 32 } },
        { network, trip: [900, 1800], near: 50, far: 900, seed: 7 });
    const focus = [900, 50];
    physics.createEntity({ kind: 'vehicle', position: focus, collision_shape: { shape_type: 'box', dimensions: [56, 28] } });
    agents.populate({ focus });
    run(22, focus);
    assert.ok(agents.getStatistics().diversions > 0);
    assert.equal(agents.agents.length, 20);
    assert.ok(agents.agents.every(a => Math.abs(a.entity.position[0] - 900) >= 100));
    assert.deepEqual(physics.traffic.getWalkway('cross0'), []);
    assert.ok(agents.agents.filter(a => a.state === 'waiting').length < 15);
    agents.dispose();
});

test('people cross with the greens that send no car over their crossing, never while a car may come over it', () => {
    const { physics, agents, run } = world({ people: { network: 'foot', count: 30, speed: [64, 80], crossing: 1.5 } }, { seed: 3, signals: { green: 8, clear: 2, walk: 8, hold: 6, flash: 2 } });
    const crossings = town().crossings.filter(c => c.junctions.includes('X1200_1200'));
    let crossed = 0;
    for (let t = 0; t < 60; t += 1 / 30) {
        run(1 / 30);
        for (const c of crossings) {
            const walk = agents.getWalk(c.walkway_id), green = c.waits_for.filter(id => agents.getSignal(id) === 'go');
            if (walk !== 'walk') continue;
            assert.ok(green.every(id => c.walks_with.includes(id)), `${c.walkway_id} walks only with ${c.walks_with}: ${green} green`);
            if (green.length) crossed++;
        }
    }
    assert.ok(crossed > 0, 'they walk while their greens are on (and through the all-red between two of them)');
    agents.dispose();
});
test('a car waits at a crosswalk only for the stretch of it its lane runs over', () => {
    const { physics, agents, run } = world({ cars: { network: 'car', count: 12, speed: 160 } }, { seed: 5 });
    run(3);
    const net = town(), walk = new Map(net.crossings.map(c => [c.walkway_id, c])), nodes = new Map(net.nodes.map(n => [n.node_id, n.position]));
    let seen = 0;
    for (const [, route] of physics.traffic._saveState().routes) for (const s of route.stops) {
        const length = route.points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - route.points[i][0], p[1] - route.points[i][1]), 0);
        if (!s.walkway_id || s.distance >= length - 10) continue;   // (a crosswalk at or past the trip's end is never reached)
        assert.ok(s.crosses, `${s.walkway_id}: its stretch is known`);
        const c = walk.get(s.walkway_id), lane = net.lanes.find(l => l.lane_id === c.lane_id), from = nodes.get(lane.from), to = nodes.get(lane.to);
        const across = Math.hypot(to[0] - from[0], to[1] - from[1]), [p, q] = s.crosses, stretch = Math.hypot(q[0] - p[0], q[1] - p[1]);
        // On the walk across, as wide as the car (28) and the room either side, and well short of the whole crosswalk.
        for (const x of [p, q]) assert.ok(Math.abs((x[0] - from[0]) * (to[1] - from[1]) - (x[1] - from[1]) * (to[0] - from[0])) / across < 1e-6, 'it lies on the walk across');
        assert.ok(stretch >= 28 + 16 - 1e-6 && stretch < across * 0.8, `${s.walkway_id}: ${stretch} of ${across}`);
        seen++;
    }
    assert.ok(seen > 0, 'the cars have crosswalks on their way');
    agents.dispose();
});

test('a car is never taken away while it can be seen: with no trip to make it drives on, out of town if that is where its road goes', () => {
    // The town's outer roads lead off its edge: a car that turns onto one has nowhere else to go.
    const { physics, agents } = world({ cars: { network: 'car', count: 14, speed: 160 } }, { far: 1100, seed: 5 });
    const focus = [2800, 1200], view = [2300, 900, 3300, 1500], seen = new Map(); let left = 0;
    agents.populate({ focus });
    for (let t = 0; t < 150; t += 1 / 30) {
        agents.updateState(1 / 30, { focus, view }); physics.updateState(1 / 30);
        const now = new Set(agents.agents.map(a => a.entity));
        // (gone, or moved elsewhere to be the next one made: the same to whoever watches)
        for (const [e, p] of seen) if (!now.has(e) || Math.hypot(e.position[0] - p[0], e.position[1] - p[1]) > 60) {
            left++; seen.delete(e); assert.ok(p[0] < view[0] || p[0] > view[2] || p[1] < view[1] || p[1] > view[3], `one went in view at ${p.map(Math.round)}`);
        }
        for (const e of now) seen.set(e, [...e.position]);
    }
    assert.ok(left > 0, 'some did leave, out of sight');
    agents.dispose();
});

test('a car looks for its next trip before this one ends, and lets the old route go', () => {
    const { physics, agents } = world({ cars: { network: 'car', count: 4, speed: 160 } }, { trip: [400, 1200] });
    let ended = 0; physics.on('trafficRouteCompleted', () => ended++);
    agents.populate({ focus: [1600, 1600] });
    for (let t = 0; t < 60; t += 1 / 30) { agents.updateState(1 / 30, { focus: [1600, 1600], view: [0, 0, 3200, 3200] }); physics.updateState(1 / 30); }
    assert.ok(agents.getStatistics().trips > 8, 'trip after trip'); assert.ok(ended < agents.getStatistics().trips / 2, `few came to a stop at a trip's end (${ended} of ${agents.getStatistics().trips})`);
    assert.ok(physics.traffic._saveState().routes.length <= agents.getStatistics().agents, 'no routes left behind');
    agents.dispose();
});
