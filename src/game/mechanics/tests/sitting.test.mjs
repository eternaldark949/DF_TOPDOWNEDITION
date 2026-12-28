// Sitting: everything to sit on says where its seats are; she takes the nearest free one in front of her, rests on it, and
// is back where she stepped up from once she stands; a seat somebody has is not offered, to her or to a guest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { people } from '../people.mjs';
import { makePerson } from '../person.mjs';
import { readSeats, seatsOf, sitting } from '../sitting.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const LIBRARIES = ['libraries/people', 'libraries/emotes', 'libraries/crew', 'libraries/dances', 'libraries/wardrobe', 'libraries/time'].map(read);
const near = (a, b, within) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= within;
const DOWN = Math.PI / 2;

test('everything to sit on is marked so and says where its seats are', () => {
    const files = ['libraries', 'maps'].flatMap(d => readdirSync(new URL(`../../data/${d}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => `${d}/${f.slice(0, -5)}`));
    let seats = 0;
    for (const file of files) for (const [id, t] of Object.entries(read(file).templates ?? {})) {
        if (/(^|_)(stool|chair|chaise|wingback|bench|sofa|settee|loveseat|couch|seat)(_\d+)?$/.test(id) && !t.extends && t.kind === 'prop') assert.equal(t.data?.behaviour, 'sit', `${file}:${id} can be sat on`);
        if (t.data?.behaviour === 'sit') { readSeats(t.data.sit_spots, `${file}:${id}.data.sit_spots`); seats += t.data.sit_spots.length; }
        else assert.equal(t.data?.sit_spots, undefined, `${file}:${id} has sit_spots, so it is for sitting`);
    }
    assert.ok(seats > 30, `${seats} seats`);
    for (const bad of [[], [{ at: [0] }], [{ at: [0, 0], face: 'up' }], [{ at: [0, 0], facing: 1 }]]) assert.throws(() => readSeats(bad), TypeError);
});

test('nobody sits on thin air: every seat of a crowd is on a piece of furniture, facing its way', () => {
    const templates = new Map(readdirSync(new URL('../../data/libraries/', import.meta.url)).filter(f => f.endsWith('.json')).flatMap(f => { const l = read(`libraries/${f.slice(0, -5)}`); return Object.entries(l.templates ?? {}).map(([id, t]) => [`${l.library_id}:${id}`, t]); }));
    const spotsOf = id => { const t = templates.get(id); return t?.data?.sit_spots ?? (t?.extends ? spotsOf(t.extends) : null); };
    let seats = 0;
    for (const f of readdirSync(new URL('../../data/maps/', import.meta.url)).filter(f => f.endsWith('.json'))) {
        const { map, crowd } = read(`maps/${f.slice(0, -5)}`).resources; if (!crowd) continue;
        const spots = map.placements.filter(p => spotsOf(p.object)).flatMap(p => seatsOf({ position: p.at, rotation: p.rotation ?? 0, get: () => spotsOf(p.object) }));
        for (const [name, pool] of Object.entries(crowd.pools)) if (Array.isArray(pool)) for (const s of pool.filter(s => s.sit)) {
            seats++;
            assert.ok(spots.some(o => near(o.at, s.at, 8) && (o.face === null || Math.cos(o.face - s.face) > .9)), `${f} ${name}: a seat at ${s.at} with nothing under it`);
        }
    }
    assert.ok(seats > 50, `${seats} seats`);
});

async function room(at = [300, 340]) {
    const registry = createEngineRegistry({ libraries: LIBRARIES });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    for (const id of ['room', 'street']) engine.registerLevel(id, class extends gameLevel {});
    const person = makePerson(engine, { template: 'wardrobe:preview_walker', name: 'her' }); engine.retainEntity(person.entity);
    const folk = people({ engine }); let free = true;
    const sits = sitting({ engine, person, folk, free: () => free });
    await engine.loadLevel('room'); engine.start();
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); person.updateState(); } };
    const sofa = engine.createEntity({ kind: 'prop', physics_type: 'static', position: [300, 300], collision_shape: { shape_type: 'box', dimensions: [120, 50] }, data: { sit_spots: [{ at: [-25, 6], face: DOWN }, { at: [25, 6], face: DOWN }] } });
    person.entity.moveTo(at); run(.1);
    return { engine, person, her: person.entity, folk, sits, sofa, run, setFree: v => { free = v; } };
}

test('she sits on the nearest seat before her, resting on it, and stands up where she stepped from', async () => {
    const { her, sits, sofa, run, setFree, person } = await room([318, 342]);
    assert.ok(near(sits.near().at, [325, 306], .01)); const from = [...her.position];
    setFree(false); assert.equal(sits.near(), null); assert.equal(sits.sit(), false); setFree(true);
    assert.equal(sits.sit(), true); assert.equal(sits.sit(), false, 'once');
    assert.deepEqual(her.get('rests_on'), [sofa.entity_id]); run(.1);
    assert.ok(!near(her.position, from, 1) && !near(her.position, [325, 306], 1), 'she moves to it, not all at once'); run(2);
    assert.ok(near(her.position, [325, 306], 1), `on it: ${her.position}`); assert.ok(Math.abs(her.rotation - DOWN) < .01);
    assert.equal(person.performance?.clip ?? person.performance, 'emote_sit'); assert.equal(sits.near(), null, 'nothing to offer while she sits');
    assert.deepEqual(sits.from, from);
    assert.equal(sits.stand(), true); run(1);
    assert.equal(sits.active, false); assert.equal(sits.from, null); assert.ok(near(her.position, from, 2), `back: ${her.position}`);
    assert.equal(her.get('rests_on'), null); her.moveTo([325, 306]); run(.5); assert.ok(!near(her.position, [325, 306], 5), 'the sofa stands in her way again');
});

test('a turned sofa turns its seats, its back is no way to it, and a stool is taken from any side', async () => {
    const { engine, her, sits, sofa, run } = await room([300, 262]);
    assert.equal(sits.near(), null, 'not over its back');
    sofa.rotateTo(Math.PI); run(.05); assert.ok(near(seatsOf(sofa)[0].at, [325, 294], .01)); assert.ok(sits.near());
    engine.createEntity({ kind: 'prop', physics_type: 'static', position: [600, 300], collision_shape: { shape_type: 'circle', radius: 10 }, data: { sit_spots: [{ at: [0, 0] }] } });
    her.moveTo([632, 300]); run(.05); assert.equal(sits.near().face, null); sits.sit(); run(1);
    assert.ok(Math.abs(Math.abs(her.rotation) - Math.PI) < .01, 'on the way she was going');
});

test('a seat somebody has is not hers to take, and hers is not theirs', async () => {
    const { her, folk, sits, run } = await room([500, 500]);
    const a = folk.extra([325, 345]); a.sit([325, 306], { face: DOWN, from: [325, 345] }); run(3);
    assert.equal(a.emoting, 'sit'); her.moveTo([305, 345]); run(.1); assert.ok(near(sits.near().at, [275, 306], .01), 'the free one'); sits.sit(); run(1);
    const b = folk.extra([275, 380]); b.sit([275, 306], { face: DOWN, from: [275, 350] }); run(4);
    assert.notEqual(b.emoting, 'sit', 'they do not sit in her lap'); assert.ok(near(b.position, [275, 350], 12), `${b.position}`);
});

test('sent off her seat, or off the map, she is up at once', async () => {
    const { engine, her, sits, run } = await room([318, 342]);
    sits.sit(); run(1); her.moveTo([900, 300]); run(.1);
    assert.equal(sits.active, false); assert.equal(her.get('rests_on'), null); assert.ok(near(her.position, [900, 300], 3));
    her.moveTo([318, 342]); run(.1); sits.sit(); run(1); await engine.loadLevel('street'); run(.1);
    assert.equal(sits.active, false); assert.equal(her.get('rests_on'), null);
});
