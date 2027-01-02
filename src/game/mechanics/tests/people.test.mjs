// The people on the engine with the game's own data: the cast reads and dresses everyone; a map's placements stand
// where they were put; an actor walks to a point or a spot and says it arrived; shoved off a post they walk back and
// turn the way they faced; a borrowed actor is not pulled back, and on release keeps its new spot as its post; moods
// come from a line's wording, then the speaker's temperament; the placeholder portrait carries the mood's face.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { dancing } from '../dancing.mjs';
import { people, onShift, readCast, readPlacements, readExpressions, readMoodRules, moodFor, blendExpression } from '../people.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const LIBRARIES = ['libraries/people', 'libraries/emotes', 'libraries/crew', 'libraries/dances', 'libraries/wardrobe', 'libraries/time'].map(read);
const MAPS = ['auto_shop', 'biggs_arena', 'cozy_cafe_interior', 'enni_cole_interior', 'enni_cole_upper', 'hotel_lobby', 'medbay_sw', 'moon_city_nightclub', 'neural_sys_interior'];

async function world({ placements = [], spots = {}, arrive, leave, hour = null } = {}) {
    // a bare room of its own id: the map's walls and props are not what this is about
    const room = { library_id: 'room', resources: { people: { kind: 'people', placements, ...(arrive ? { arrive } : {}), ...(leave ? { leave } : {}) }, spots: { kind: 'spots', spots } } };
    const registry = createEngineRegistry({ libraries: [...LIBRARIES, room] });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    for (const id of ['room', 'street']) engine.registerLevel(id, class extends gameLevel {});
    const dances = dancing({ engine });
    const folk = people({ engine, dances });
    if (hour !== null) engine.time.setTime({ hour, minute: 0 });
    await engine.loadLevel('room'); engine.start();
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    run(1 / 60);
    return { engine, folk, dances, run };
}
const near = (a, b, within) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= within;

test('the cast reads, every mood and temperament is known, and every map places only the cast', () => {
    const lib = read('libraries/people').resources, moods = readExpressions(lib.expressions).moods;
    const cast = readCast(lib.cast, { moods });
    readMoodRules(lib.moods, moods);
    assert.equal(Object.keys(moods).length, 14, "classic's neutral and its 13 moods");
    for (const id of ['victoria', 'yenna', 'sabrina', 'max', 'josh']) assert.equal(cast.people[id].crew, id, `${id} looks as the crew record says`);
    let placed = 0;
    for (const map of MAPS) placed += readPlacements(read(`maps/${map}`).resources.people, cast, map).placements.length;
    assert.equal(placed, 19, "classic's standing people, less the club's six dancers (the dance floor's crowd now) and the ethereal plane's spirits");
    assert.throws(() => readPlacements({ kind: 'people', placements: [{ cast: 'nobody', at: [0, 0], face: 0 }] }, cast), /no one/);
    assert.throws(() => readPlacements({ kind: 'people', placements: [{ cast: 'victoria', at: [0, 0], face: 0 }] }, cast), /crew/);
});

test('every android with no hair has the metal head, and an extra may be a cast record\'s body and clothes', async () => {
    const people_ = read('libraries/people').resources.cast.people, bare = Object.entries(people_).filter(([, p]) => p.android && !(p.wear ?? []).some(w => /hair/.test(w.garment)));
    assert.ok(bare.length >= 5); for (const [id, p] of bare) assert.ok(p.wear.some(w => w.garment === 'wardrobe:android_head'), id);
    const { folk } = await world();
    const unit = folk.extra([100, 100], { cast: 'hotel_gold_unit' });
    assert.equal(unit.entity.get('look').values.skin, people_.hotel_gold_unit.skin); assert.equal(folk.find('hotel_gold_unit'), null, 'an extra still, found by no cast id');
});

test('a map places its people dressed, and they go when it is left', async () => {
    const { engine, folk, run } = await world({ placements: [{ cast: 'bartender', at: [100, 100], face: 0 }, { cast: 'scarlet', at: [300, 100], face: 1.57, emote: 'hip_wiggle' }] });
    const bartender = folk.find('bartender');
    assert.ok(bartender && near(bartender.position, [100, 100], 1), 'the bartender stands where he was put');
    assert.equal(bartender.entity.get('cast_id'), 'bartender');
    assert.ok(bartender.entity.components.some(c => /coat/.test(c.name ?? '')) || bartender.entity.components.length > 10, 'and is dressed');
    assert.equal(folk.find('scarlet').emoting, 'hip_wiggle', 'a placement may start an emote');
    run(.5);
    await engine.loadLevel('street'); run(1 / 60);
    assert.equal(folk.actors().length, 0, 'everyone goes with the map');
    assert.ok(bartender.entity.destroyed);
});

test('an actor walks to a point or a spot, says it arrived, and turns the way asked', async () => {
    const { folk, run } = await world({ placements: [{ cast: 'bartender', at: [100, 100], face: 0 }], spots: { till: { at: [220, 160], face: Math.PI / 2 } } });
    const a = folk.find('bartender'), heard = [];
    a.on('arrived', () => heard.push('arrived'));
    const task = a.goTo('till');
    assert.equal(task.state, 'moving');
    run(5);
    assert.equal(task.state, 'arrived'); assert.deepEqual(heard, ['arrived']);
    assert.equal(await task.done(), 'arrived');
    assert.ok(near(a.position, [220, 160], 8), `at the till: ${a.position}`);
    run(1);
    assert.ok(Math.abs(Math.cos(a.rotation)) < .2 && Math.sin(a.rotation) > .9, `facing the spot's way: ${a.rotation}`);
    assert.throws(() => a.goTo('nowhere'), /no spot/);
});

test('while walking an actor faces the way it goes, not the way it last stood', async () => {
    // faced east (0), sent west: half way there it must face west
    const { folk, run } = await world({ placements: [{ cast: 'bartender', at: [400, 100], face: 0 }] });
    const a = folk.find('bartender');
    a.goTo([100, 100]);
    run(1);
    assert.ok(a.position[0] < 380, `walking: ${a.position}`);
    assert.ok(Math.cos(a.rotation) < -.9, `facing west while walking west: ${a.rotation}`);
});

test('shoved off a post they walk back once left alone, and face the way they did; a borrowed actor stays put', async () => {
    const { folk, run } = await world({ placements: [{ cast: 'barista_ren', at: [100, 100], face: Math.PI / 2 }] });
    const ren = folk.find('barista_ren');
    ren.entity.moveTo([160, 120]);
    run(6);
    assert.ok(near(ren.position, [100, 100], 8), `back at her post: ${ren.position}`);
    assert.ok(Math.sin(ren.rotation) > .9, 'facing as she did');
    folk.borrow(ren, 'scene');
    assert.throws(() => folk.borrow(ren, 'another'), /borrowed/);
    ren.entity.moveTo([200, 100]);
    run(4);
    assert.ok(near(ren.position, [200, 100], 2), 'borrowed, she is not pulled back');
    folk.release(ren);
    run(4);
    assert.ok(near(ren.position, [200, 100], 2), 'released, where the scene left her is her post');
    ren.entity.moveTo([260, 100]);
    run(6);
    assert.ok(near(ren.position, [200, 100], 8), 'and she goes back to it');
    folk.borrow(ren, 'scene'); ren.entity.moveTo([300, 100]); folk.release(ren, { post: 'restore' });
    run(6);
    assert.ok(near(ren.position, [200, 100], 8), 'restore walks her back to the post she had');
});

test('a scene may spawn anyone of the cast, crew members dressed from the crew record', async () => {
    const { folk, run } = await world();
    const v = folk.spawn('victoria', [50, 50], { face: 0 });
    run(.2);
    assert.equal(folk.find('victoria'), v);
    assert.equal(v.record.build, 'engine:build_athletic');
    v.emote('twirl'); assert.equal(v.emoting, 'twirl');
    let done = null; v.on('emote_done', ({ emote }) => { done = emote; });
    v.stopEmote(); assert.equal(done, 'twirl');
    assert.throws(() => v.emote('moonwalk'), /No emote/);
    assert.throws(() => v.setExpression('smug'), /No mood/);
    assert.equal(folk.spawn('victoria', [80, 50]), v, 'spawning someone already here moves them');
});

test('moods come from a line\'s wording, then the speaker\'s temperament; the portrait is a placeholder with the face', async () => {
    const { folk } = await world({ placements: [{ cast: 'mirabel', at: [0, 0], face: 0 }] });
    assert.equal(folk.moodOf('Haha, you wish.', 'bartender'), 'grin');
    assert.equal(folk.moodOf('You did what?!', 'bartender'), 'surprised');
    assert.equal(folk.moodOf('Drinks are on me!', 'bartender'), 'smile');
    assert.equal(folk.moodOf('Who sent you?', 'bartender'), 'curious');
    assert.equal(folk.moodOf('I thought...', 'bartender'), 'worried');
    assert.equal(folk.moodOf('Noted.', 'bartender'), 'smirk');
    assert.equal(folk.moodOf('Watch the door on your way out.', 'anavia'), 'sultry', 'else her temperament');
    folk.find('mirabel').setExpression('angry');
    const card = folk.portrait('mirabel', { talk: true });
    assert.equal(card.kind, 'placeholder'); assert.equal(card.initial, 'M'); assert.equal(card.mood, 'angry');
    assert.equal(card.expression.brow.tilt, -1); assert.equal(card.expression.lids.bottom, .2); assert.equal(card.expression.gaze.x, 0);
    const half = blendExpression(read('libraries/people').resources.expressions.moods, 'neutral', 'smile', .5);
    assert.equal(half.mouth.curve, .4);
    assert.equal(moodFor([], 'anything', 'sad'), 'sad');
});

test('the nearest person who will talk is found through the grid', async () => {
    const { folk, run, engine } = await world({ placements: [{ cast: 'bartender', at: [100, 100], face: 0 }, { cast: 'chef_koda', at: [130, 100], face: 0 }] });
    const her = engine.createEntity({ kind: 'character', position: [140, 120], collision_shape: { shape_type: 'circle', radius: 8 } });
    run(.1);
    assert.equal(folk.talkable(her)?.id, 'bartender', 'the chef is nearer but has nothing to say');
    let heard = null; folk.on('talk', ({ actor }) => { heard = actor.id; });
    folk.talk(folk.talkable(her)); assert.equal(heard, 'bartender');
    folk.borrow(folk.find('bartender'), 'scene');
    assert.equal(folk.talkable(her), null, 'not while a scene has him');
});

test('shifts: someone is there only in their hours, walks in from the door when one starts and out when it ends', async () => {
    assert.ok(onShift(['22:00', '06:00'], 23 * 3600) && onShift(['22:00', '06:00'], 3600) && !onShift(['22:00', '06:00'], 12 * 3600), 'a shift may run round midnight');
    assert.throws(() => readPlacements({ kind: 'people', placements: [{ cast: 'bartender', at: [0, 0], face: 0, hours: ['18:00', '02:00'] }, { cast: 'bartender', at: [9, 9], face: 0, hours: ['01:00', '04:00'] }] },
        readCast(read('libraries/people').resources.cast)), /same hour/);
    const spots = { door: { at: [40, 200], face: 0 } };
    const { engine, folk, run } = await world({ hour: 12, arrive: 'door', leave: 'door', spots, placements: [
        { cast: 'barista_ren', at: [200, 100], face: Math.PI / 2, hours: ['08:00', '20:00'] },
        { cast: 'barista_ren', at: [300, 160], face: 0, hours: ['20:00', '22:00'] },
        { cast: 'bartender', at: [100, 100], face: 0, hours: ['18:00', '04:00'] }] });
    assert.ok(folk.find('barista_ren') && near(folk.find('barista_ren').position, [200, 100], 1), 'at noon she is at the counter already');
    assert.equal(folk.find('bartender'), null, 'and he is not in yet');
    engine.time.setTime({ hour: 18, minute: 0 }); run(1.2);
    const him = folk.find('bartender');
    assert.ok(him && near(him.position, [40, 200], 12), 'his shift starts: he comes in at the door');
    run(6);
    assert.ok(near(him.position, [100, 100], 8), `and walks to his post: ${him.position}`);
    engine.time.setTime({ hour: 20, minute: 0 }); run(6);
    assert.ok(near(folk.find('barista_ren').position, [300, 160], 8), 'her next shift moves her to its post');
    folk.borrow(folk.find('barista_ren'), 'scene');
    engine.time.setTime({ hour: 22, minute: 30 }); run(2);
    assert.ok(folk.find('barista_ren'), 'a borrowed person stays past their shift');
    folk.release(folk.find('barista_ren')); run(8);
    assert.equal(folk.find('barista_ren'), null, 'and leaves by the door once given back');
    engine.time.setTime({ hour: 4, minute: 30 }); run(1.2);
    assert.ok(folk.find('bartender'), 'his shift over, he heads for the door');
    run(4);
    assert.equal(folk.find('bartender'), null, 'his shift over, he is gone');
});

test('emotes: a once plays through and ends by itself, a hold lasts until they walk, and sitting is a walk then a hold', async () => {
    const { folk, run } = await world({ placements: [{ cast: 'bartender', at: [100, 100], face: 0, emote: 'polish' }], spots: { stool: { at: [180, 100], face: Math.PI } } });
    const a = folk.find('bartender'), done = [];
    a.on('emote_done', ({ emote }) => done.push(emote));
    assert.equal(a.emoting, 'polish', 'his placement has him polishing');
    a.emote('wave'); assert.equal(a.emoting, 'wave');
    run(2.2);
    assert.equal(a.emoting, null, 'the wave ends by itself');
    assert.deepEqual(done, ['polish', 'wave']);
    a.emote('arms_crossed'); run(5);
    assert.equal(a.emoting, 'arms_crossed', 'a hold lasts');
    const task = a.sit('stool');
    assert.equal(a.emoting, null, 'walking ends it');
    run(4);
    assert.equal(task.state, 'arrived'); assert.equal(a.emoting, 'sit', 'and once at the stool he sits');
    a.stand(); assert.equal(a.emoting, null);
    a.entity.moveTo([100, 160]); run(6);
    assert.ok(near(a.position, [180, 100], 8), 'the stool is his post now (a walk that arrives)');
    folk.borrow(a, 'scene'); folk.release(a, { post: 'keep' });
});

test('back at a shift post after a shove, they take its emote up again', async () => {
    const { folk, run } = await world({ placements: [{ cast: 'bartender', at: [100, 100], face: 0, emote: 'polish', hours: ['00:00', '23:59'] }] });
    const a = folk.find('bartender');
    a.entity.moveTo([150, 140]); run(6);
    assert.ok(near(a.position, [100, 100], 8)); assert.equal(a.emoting, 'polish');
});

test('someone told to sit where they already stand sits down and stays, resting on the seat, until they get up', async () => {
    const { engine, folk, run } = await world();
    const seat = engine.createEntity({ kind: 'prop', physics_type: 'static', position: [300, 300], collision_shape: { shape_type: 'box', dimensions: [42, 42] } });
    const a = folk.extra([300, 340]); run(.2);
    a.sit([300, 300], { face: Math.PI / 2, from: [...a.position] }); run(3);
    assert.equal(a.emoting, 'sit'); assert.ok(near(a.position, [300, 300], 1), `on the seat: ${a.position}`);
    assert.deepEqual(a.entity.get('rests_on'), [seat.entity_id]);
    a.stand(); run(.2); assert.equal(a.entity.get('rests_on'), null); assert.ok(near(a.position, [300, 340], 4), `back beside it: ${a.position}`);
});
