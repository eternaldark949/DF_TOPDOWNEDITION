// A venue's crowd on the engine with the game's own data: the three venues' crowds read; a crowd's size follows the
// setting and the hour; entering fills it part way, each guest at a stop of its own; guests come in at a gate, take
// their places one each, sit where a seat says (passing into what stands there), and leave by a gate; turning the
// setting down sends the extra home; staff keep going round; and it all goes when the map is left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { dancing } from '../dancing.mjs';
import { people } from '../people.mjs';
import { crowds, readCrowd, crowdTarget, crowdShare } from '../crowds.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const LIBRARIES = ['libraries/people', 'libraries/emotes', 'libraries/crew', 'libraries/dances', 'libraries/wardrobe', 'libraries/cosmetics', 'libraries/time'].map(read);
// a map's resources as the game reads them: registered, so the parts its records `use` are filled in
const resolved = map => { const registry = createEngineRegistry({ libraries: [...LIBRARIES, read(`maps/${map}`)] }); return new Proxy({}, { get: (_, key) => registry.getResource(`${map}:${String(key)}`) }); };
const WEAR = { wardrobe: [['outfit_casual'], ['wig_short_black'], ['skin_caramel']] };
const ROOM = {
    kind: 'crowd', size: { low: 2, medium: 4, high: 6 }, hours: [{ from: '20:00', to: '04:00', share: 1 }], quiet: 0.5, prefill: 1,
    pace: { gap: [0.2, 0.2], thin_gap: [0.2, 0.2], thin: 0.5 }, gates: ['door'], wardrobe: WEAR,
    pools: { stool: [{ at: [300, 200], from: [300, 240], face: -1.5708, sit: true }, { at: [360, 200], from: [360, 240], face: -1.5708, sit: true }],
        spot: [{ at: [150, 300] }, { at: [200, 300] }, { at: [250, 300] }, { at: [450, 300] }] },
    acts: { stool: { pool: 'stool', wait: [4, 4], else: 'stand' }, stand: { pool: 'spot', wait: [3, 3], emote: 'arms_crossed' }, sweep: { at: [[100, 100], [500, 100]], wait: [1, 1], emote: 'polish' } },
    visits: [{ share: 1, steps: [{ pick: { stool: 1, stand: 1 }, count: [2, 2] }] }],
    staff: [{ name: 'Barback', at: [100, 100], rounds: ['sweep'] }]
};

async function world({ crowd = ROOM, hour = 22, setting = 'medium' } = {}) {
    // a bare room of its own id with a door (its walls and props are not what this is about)
    const placements = [];
    const room = { library_id: 'room', resources: { crowd, spots: { kind: 'spots', spots: { door: { at: [300, 560], face: -1.5708 } } }, people: { kind: 'people', placements } } };
    const registry = createEngineRegistry({ libraries: [...LIBRARIES, room] });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    for (const id of ['room', 'street']) engine.registerLevel(id, class extends gameLevel {});
    const folk = people({ engine, dances: dancing({ engine }) });
    const state = { setting };
    const crowd_ = crowds({ engine, folk, setting: () => state.setting, random: (() => { let s = 11; return () => (s = (s * 16807) % 2147483647) / 2147483647; })() });
    engine.time.setTime({ hour, minute: 0 });
    await engine.loadLevel('room'); engine.start();
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    run(1 / 60);
    return { engine, folk, crowd: crowd_, state, run };
}

test('the club, the café and the lobby crowds read, and a crowd record refuses what it does not know', () => {
    for (const map of ['moon_city_nightclub', 'cozy_cafe_interior', 'hotel_lobby', 'hotel_hallway', 'sdc']) {
        const r = resolved(map), C = readCrowd(r.crowd, `${map}:crowd`);
        for (const g of C.gates) if (typeof g === 'string') assert.ok(r.spots.spots[g], `${map}'s gate ${g} is one of its spots`);
        for (const a of Object.values(C.acts)) for (const p of a.at ?? []) if (typeof p === 'string') assert.ok(r.spots.spots[p], `${map}'s spot ${p}`);
    }
    assert.ok(readCrowd(resolved('moon_city_nightclub').crowd).pools.floor.length > 50, 'the dance floor is cells of the floor, clear of the poles');
    assert.throws(() => readCrowd({ ...ROOM, crowd_size: 3 }), /Unknown crowd field: crowd_size/);
    assert.throws(() => readCrowd({ ...ROOM, acts: { a: { pool: 'nowhere' } } }), /names no pool/);
    assert.throws(() => readCrowd({ ...ROOM, visits: [{ share: 1, steps: ['dance'] }] }), /names no act/);
    assert.throws(() => readCrowd({ ...ROOM, acts: { a: { pool: 'spot', else: 'b' } } }), /else names no act/);
});

test('how many: the size at the setting, by the hour, never fewer than its least', () => {
    const C = readCrowd(ROOM);
    assert.equal(crowdShare(C, 22 * 3600), 1); assert.equal(crowdShare(C, 2 * 3600), 1, 'round midnight');
    assert.equal(crowdShare(C, 12 * 3600), 0.5, 'quiet outside its hours');
    assert.equal(crowdTarget(C, 'high', 22 * 3600), 6); assert.equal(crowdTarget(C, 'low', 12 * 3600), 1);
    assert.equal(crowdTarget({ ...C, least: 3 }, 'low', 12 * 3600), 3);
});

test('entering fills it, each guest at a place of its own; guests come and go by the door; staff go round', async () => {
    const { folk, crowd, run } = await world();
    run(0.2);
    assert.equal(crowd.guests().length, 4, 'all of the wanted already in (prefill 1)');
    assert.equal(crowd.staff().length, 1);
    assert.ok(folk.extras().length >= 5 && folk.actors().length === 0, 'extras, not the cast');
    assert.ok(folk.extras().every(a => a.entity.get('look').pose_picture?.rate === 12), 'drawn far off as one picture of their pose, as the street\'s walkers are');
    const taken = new Set();
    for (const m of crowd.members().filter(m => m.guest && m.act)) {
        const key = m.act === 'stool' ? `${m.actor._state.post.at}` : `${m.actor.position.map(Math.round)}`;
        assert.ok(!taken.has(key), 'one guest a place'); taken.add(key);
    }
    run(25);
    const s = crowd.stats();
    assert.ok(s.came > 0 && s.left > 0, `guests came (${s.came}) and went (${s.left})`);
    assert.ok(s.arrived > 4, `and reached their stops (${s.arrived})`);
    assert.ok(crowd.guests().length <= 4 + 1, 'about as many as wanted');
    assert.ok(crowd.staff().length === 1, 'staff stay');
});

test('a seat: the guest walks up to it, sits on it, and stands back off it when done', async () => {
    const C = { ...ROOM, prefill: 0, visits: [{ share: 1, steps: ['stool'] }], size: { low: 1, medium: 1, high: 1 }, staff: [] };
    const { crowd, run } = await world({ crowd: C });
    let sat = null;
    for (let t = 0; t < 30 && !sat; t += 0.25) { run(0.25); sat = crowd.guests().find(a => a.emoting === 'sit') ?? null; }
    assert.ok(sat, 'someone sat');
    const seat = ROOM.pools.stool.find(p => Math.hypot(p.at[0] - sat.position[0], p.at[1] - sat.position[1]) < 3);
    assert.ok(seat, `on the seat itself, not beside it (${sat.position.map(Math.round)})`);
    run(4.5);
    assert.notEqual(sat.emoting, 'sit', 'and up again after its wait');
});

test('turning the setting down sends the extra guests home; leaving the map takes everyone', async () => {
    const { engine, folk, crowd, state, run } = await world({ setting: 'high' });
    run(0.2); assert.ok(crowd.guests().length >= 5, 'full, but for one who may have found every place taken and gone');
    state.setting = 'low'; run(30);
    assert.ok(crowd.guests().length <= 3, `down to about the low size (${crowd.guests().length})`);
    await engine.loadLevel('street'); run(0.1);
    assert.equal(folk.extras().length, 0); assert.equal(crowd.guests().length, 0);
});

test('staff speak in the voice their record names; one without keeps the street\'s', async () => {
    assert.throws(() => readCrowd({ ...ROOM, staff: [{ at: [100, 100], voice: '', rounds: ['sweep'] }] }), /voice names a voice/);
    const voices = read('libraries/speech').resources.speech.voices;
    for (const map of ['moon_city_nightclub', 'hotel_lobby', 'hotel_hallway', 'sdc']) for (const m of readCrowd(resolved(map).crowd).staff) if (m.voice) assert.ok(voices[m.voice], `${map}: ${m.name}'s voice`);
    const { crowd } = await world({ crowd: { ...ROOM, staff: [{ name: 'Bouncer', at: [100, 100], voice: 'moon_city_bouncer', rounds: ['sweep'] }, { name: 'Barback', at: [500, 100], rounds: ['sweep'] }] } });
    assert.deepEqual(crowd.staff().map(a => a.entity.get('voice') ?? null), ['moon_city_bouncer', null]);
});

const ROPE = [[300, 200], [300, 240], [300, 280]];
const LINE = { ...ROOM, size: { low: 3, medium: 3, high: 3 }, prefill: 1, gates: [[300, 560]],
    pools: { rope: { line: ROPE.map(at => ({ at, face: -1.5708 })), call: [3, 3], by: 'Door', sign: 'wave' } },
    acts: { wait: { pool: 'rope', emote: 'arms_crossed' }, mind: { at: [[380, 180]], face: 3.1416, wait: [600, 600], emote: 'arms_crossed' } },
    visits: [{ share: 1, steps: ['wait'], to: [300, 60] }], staff: [{ name: 'Door', at: [380, 180], rounds: ['mind'] }] };

test('a line: the front one is waved in, those behind move up, and who comes next joins its tail', async () => {
    assert.throws(() => readCrowd({ ...LINE, staff: [] }), /by names none of its staff/);
    assert.throws(() => readCrowd({ ...LINE, pools: { rope: { ...LINE.pools.rope, sign: undefined } } }), /by and sign together/);
    const { crowd, run } = await world({ crowd: LINE });
    const near = (actor, at) => Math.hypot(actor.position[0] - at[0], actor.position[1] - at[1]) < 12;
    run(1); const first = crowd.line('rope'); assert.equal(first.length, 3);
    first.forEach((a, i) => assert.ok(near(a, ROPE[i]), `place ${i}`));
    let waved = false; for (let i = 0; i < 40 && crowd.stats().called === 0; i++) { run(.1); }
    waved = crowd.staff()[0].emoting === 'wave'; assert.ok(waved, 'he waves'); assert.equal(crowd.stats().called, 1);
    run(1.5); assert.ok(!crowd.line('rope').includes(first[0])); assert.equal(crowd.line('rope')[0], first[1]); assert.ok(near(first[1], ROPE[0]), 'moved up');
    run(40); assert.ok(crowd.stats().called > 5 && crowd.stats().left > 4 && crowd.stats().came > 4, JSON.stringify(crowd.stats()));
    assert.equal(crowd.staff()[0].entity.destroyed, false);
});

test('a crowd around a place is there only while the view is near it', async () => {
    assert.throws(() => readCrowd({ ...LINE, around: { at: [0, 0], near: 500, gone: 400 } }), /gone no nearer than near/);
    const { engine, folk, crowd, run } = await world({ crowd: { ...LINE, around: { at: [300, 300], near: 500, gone: 700 } } });
    const view = position => engine.basement.camera.setView({ position, zoom: 1 });
    view([5000, 0]); run(3); assert.equal(folk.extras().length, 0, 'far: nobody');
    view([300, 300]); run(2); assert.equal(crowd.guests().length, 3); assert.equal(crowd.staff().length, 1);
    assert.ok(crowd.guests().every(a => a.entity.get('live_emission') === true), 'their glow is never baked into the street');
    view([900, 300]); run(1); assert.equal(crowd.staff().length, 1, 'between near and gone they stay');
    view([5000, 0]); run(1); assert.equal(folk.extras().length, 0, 'and off again');
});

test('a party comes together, stands round its place facing each other, and leaves together', async () => {
    const PARTY = { ...ROOM, size: { low: 3, medium: 3, high: 3 }, prefill: 0, pools: { spot: [{ at: [300, 250] }, { at: [450, 250] }] },
        acts: { talk: { pool: 'spot', wait: [4, 4], emote: ['laugh', 'nod'] } }, staff: [] };
    const visit = (steps, party) => [{ share: 1, party, steps, to: [300, 60] }];
    assert.throws(() => readCrowd({ ...PARTY, visits: visit(['talk'], [0, 2]) }), /party counts people/);
    assert.throws(() => readCrowd({ ...PARTY, visits: visit(['talk'], [1.5, 2]) }), /party counts people/);
    const { crowd, run } = await world({ crowd: { ...PARTY, visits: visit(['talk'], [3, 3]) } });
    for (let i = 0; i < 40 && crowd.guests().length === 0; i++) run(.1);
    const three = crowd.guests(); assert.equal(three.length, 3, 'all at once');
    for (let i = 0; i < 200 && !crowd.members().every(m => m.phase === 'waiting'); i++) run(.1);
    run(.6);   // (turned to it)
    const mid = [0, 1].map(k => three.reduce((t, a) => t + a.position[k], 0) / 3), place = PARTY.pools.spot.find(p => Math.hypot(p.at[0] - mid[0], p.at[1] - mid[1]) < 12);
    assert.ok(place, `round one place (${mid})`);
    for (const a of three) { const [x, y] = a.position, d = Math.hypot(place.at[0] - x, place.at[1] - y); assert.ok(d > 10 && d < 34, `${d} from its middle`);
        assert.ok(Math.cos(a.entity.rotation - Math.atan2(place.at[1] - y, place.at[0] - x)) > .8, 'facing it'); }
    run(25); assert.ok(three.every(a => a.entity.destroyed), 'and gone');
    // never more than are wanted, however big the party
    const few = await world({ crowd: { ...PARTY, size: { low: 2, medium: 2, high: 2 }, visits: visit(['talk'], [3, 3]) } });
    let most = 0; for (let i = 0; i < 100; i++) { few.run(.1); most = Math.max(most, few.crowd.members().filter(m => m.phase !== 'leaving').length); } assert.equal(most, 2);
});

test('Moon City dresses for the night, inside as in the line', () => {
    const items = new Set(resolved('moon_city_nightclub').crowd.wardrobe.wardrobe[0]);
    assert.deepEqual(items, new Set(resolved('sdc').crowd.wardrobe.wardrobe[0]));
    for (const plain of ['outfit_casual', 'outfit_runner']) assert.ok(!items.has(plain), plain);
});

test('no walk outside Moon City crosses its two parked cars (people push what they walk into)', () => {
    const C = readCrowd(resolved('sdc').crowd), BODY = 10, cars = resolved('sdc').map.placements.filter(p => p.object === 'traffic:luxure_sovereign' && Math.hypot(p.at[0] - 13437.5, p.at[1] - 14590) < 900).map(({ at: [x, y] }) => [x - 130.5, y - 50, x + 130.5, y + 50]);
    assert.equal(cars.length, 2);
    const places = s => { const a = C.acts[s]; return (a.pool ? C.pools[a.pool].map(p => p.at) : a.at); };
    for (const v of C.visits) {
        const legs = [v.from ? [v.from] : C.gates, ...v.steps.map(places), [v.to]], spread = v.party[1] > 1 ? 16 : 0;
        for (let k = 1; k < legs.length; k++) for (const a of legs[k - 1]) for (const b of legs[k]) for (let s = 0; s <= 1; s += .01) {
            const x = a[0] + (b[0] - a[0]) * s, y = a[1] + (b[1] - a[1]) * s;
            for (const [l, t, r, m] of cars) assert.ok(x + BODY + spread < l || x - BODY - spread > r || y + BODY + spread < t || y - BODY - spread > m, `${v.steps[k - 1] ?? 'out'} from ${a} to ${b}`);
        }
    }
});

test('one of the staff who watches a place turns to whoever came there last, then back the way they stood', async () => {
    const DOOR = { ...ROOM, size: { low: 0, medium: 0, high: 0 }, acts: { ...ROOM.acts, mind: { at: [[400, 300]], face: -1.5708, wait: [30, 30], emote: 'arms_crossed' } },
        staff: [{ name: 'Door', at: [400, 300], watches: { at: [250, 300], reach: 80 }, rounds: ['mind'] }, { name: 'Other', at: [250, 330], rounds: ['stay'] }] };
    DOOR.acts.stay = { at: [[250, 330]], wait: [600, 600] };
    assert.throws(() => readCrowd({ ...DOOR, staff: [{ ...DOOR.staff[0], watches: { at: [0, 0] } }] }), /watches is \{at, reach\}/);
    const { engine, crowd, run } = await world({ crowd: DOOR });
    const him = crowd.staff()[0], toward = at => Math.cos(him.entity.rotation - Math.atan2(at[1] - him.position[1], at[0] - him.position[0])), up = () => Math.cos(him.entity.rotation + Math.PI / 2);
    const comes = at => engine.createEntity({ template: 'engine:character', position: at });
    run(2); assert.ok(up() > .98, 'as he stands, whoever else works there');
    const a = comes([250, 260]); run(1.5); assert.ok(toward([250, 260]) > .99, 'to the first');
    assert.equal(him.emoting, 'arms_crossed', 'arms still crossed');
    const b = comes([300, 350]); run(1.5); assert.ok(toward([300, 350]) > .99, 'to who came after');
    b.moveTo([300, 550]); run(1.5); assert.ok(toward([250, 260]) > .99, 'gone: to the one still there');
    a.moveTo([250, 60]); run(1.5); assert.ok(up() > .98, 'and back');
});
