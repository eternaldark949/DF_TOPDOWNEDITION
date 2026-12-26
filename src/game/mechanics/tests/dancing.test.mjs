// The dances on the engine with the game's own data: every move's clip is there and loops clean; a dancer keeps the
// beat (its clip's clock is the beat, at the record's tempo with no music); stopping fades it out and plants the feet
// again; the club's dance floor fills with dressed dancers on its floor, and they go when the map is left.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { humanoid } from '../../../engine/penthouse/index.mjs';
import { dancing, danceFloor, readDances, readDanceFloor } from '../dancing.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const LIBRARIES = ['libraries/dances', 'libraries/wardrobe', 'libraries/cosmetics', 'libraries/time'].map(read);

const CLUB_FLOOR = {"kind": "dance_floor", "area": {"x": 620, "y": 330, "w": 360, "h": 330}, "count": 8, "spacing": 56, "face": [800, 150], "template": "wardrobe:preview_walker", "wardrobe": [["outfit_gold", "outfit_neon", "outfit_velvet_rose", "outfit_neon_siren", "outfit_moonlit_satin", "outfit_amber", "outfit_casual", "outfit_runner"], ["wig_afro_black", "wig_afro_violet", "wig_afro_pink", "wig_curls_black", "wig_curls_crimson", "wig_curls_gold", "wig_short_black", "wig_short_silver"], ["skin_caramel", "skin_deep", "skin_bronze", "skin_porcelain", "skin_espresso", "skin_olive", "skin_peach", "skin_almond", "skin_chestnut"]], "change": [8, 16]};

async function floor({ club = false } = {}) {
    const libraries = [...LIBRARIES];
    // a club's dance floor (the one Moon City had before its crowd danced there instead), on a bare map
    if (club) libraries.push({ library_id: 'club', resources: { dance_floor: CLUB_FLOOR } });
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    for (const id of ['club', 'street']) engine.registerLevel(id, class extends gameLevel {});
    const dances = dancing({ engine });
    const crowd = danceFloor({ engine, dances, random: (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })() });
    await engine.loadLevel(club ? 'club' : 'street'); engine.start();
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, registry, dances, crowd, run };
}

test('every move names a clip whose second is a beat and whose last key is its first', () => {
    const record = readDances(read('libraries/dances').resources.moves), clips = read('libraries/dances').resources.clips.clips;
    for (const move of record.moves) {
        const clip = clips.find(c => c.clip_id === move.clip);
        assert.ok(clip && Number.isInteger(clip.duration), `${move.id} has a whole number of beats`);
        for (const track of clip.tracks) if (track.keys.length > 1) assert.deepEqual(track.keys.at(-1).value, track.keys[0].value, `${move.id} ${track.joint}/${track.channel} loops clean`);
    }
    assert.ok(clips.find(c => c.clip_id === 'dance_twirl').tracks.some(t => t.joint === 'root' && t.channel === 'rotation'), 'the twirl turns her whole body round');
    assert.throws(() => readDances({ ...record, tempo: 0 }), /tempo/);
    assert.throws(() => readDanceFloor({ kind: 'dance_floor', area: { x: 0, y: 0, w: 10, h: 10 }, count: 3, spacing: 40, template: 't', moves: ['moonwalk'] }, record), /moves/);
});

test('a dancer keeps the beat: with no music the clip clock is the dancers own beat at the record tempo', async () => {
    const { engine, dances, run } = await floor();
    const person = new humanoid(engine.basement.physics, { template: 'wardrobe:preview_walker', position: [0, 0] });
    engine.registerSystem('her', { beforePhysics() { person.updateState(); } });
    run(.5);
    assert.ok(engine.basement.rigs.getRig(person.entity).getSnapshot().ik_goals.plant_foot_l, 'standing, her feet are planted');
    dances.start(person, 'fist_pump');
    run(1.3);
    assert.equal(dances.bpm(), 120);
    const clock = person.rig.getClock('perform'), span = 2;
    assert.equal(clock.clip_id, 'dance_fist_pump');
    // seeked to the beat before the step, then stepped one step on at the tempo
    const expected = ((dances.beat() % span) + span) % span;
    assert.ok(Math.abs(clock.time - expected) < 3 / 60 * 2, `on the beat (${clock.time} vs ${expected})`);
    assert.equal(person.performance, 'dance_fist_pump');
    assert.equal(engine.basement.rigs.getRig(person.entity).getSnapshot().ik_goals?.plant_foot_l, undefined, 'her feet are free while she dances');
    dances.stop(person); run(1);
    assert.equal(person.performance, null, 'faded out');
    assert.equal(dances.of(person), null);
    engine.dispose();
});

test('a twirl turns her whole body once round in its first two beats, and she ends where she started', async () => {
    const { engine, dances, run } = await floor();
    const person = new humanoid(engine.basement.physics, { template: 'wardrobe:preview_walker', position: [0, 0] });
    engine.registerSystem('her', { beforePhysics() { person.updateState(); } });
    run(.3); dances.start(person, 'twirl'); run(.1);
    const turns = [];
    for (let i = 0; i < 120; i++) { run(1 / 60); const beat = ((dances.beat() % 4) + 4) % 4; if (beat < 2) turns.push(person.rig.getJoint('torso').rotation); }
    const unwrapped = turns.reduce((list, a) => { const last = list.at(-1); list.push(last === undefined ? a : last + Math.atan2(Math.sin(a - last), Math.cos(a - last))); return list; }, []);
    assert.ok(Math.abs(unwrapped.at(-1) - unwrapped[0]) > 4, 'she spins most of a turn within two beats');
    assert.deepEqual(person.entity.position.map(v => Math.round(v)), [0, 0], 'on the spot');
    engine.dispose();
});

test('the club dance floor fills with dressed dancers inside its area, and they go when the map is left', async () => {
    const { engine, registry, dances, crowd, run } = await floor({ club: true });
    run(.2);
    const F = registry.getResource('club:dance_floor'), people = crowd.list();
    assert.equal(people.length, F.count);
    for (const person of people) {
        const [x, y] = person.entity.position;
        assert.ok(x > F.area.x - F.spacing && x < F.area.x + F.area.w + F.spacing && y > F.area.y - F.spacing && y < F.area.y + F.area.h + F.spacing, 'on the floor');
        assert.ok(Object.keys(person.wearing).length >= 2, 'dressed');
        assert.ok(dances.of(person), 'dancing');
    }
    const before = people.map(p => dances.of(p)).join();
    run(10);   // 20 beats at 120: each has changed its move at least once
    assert.notEqual(people.map(p => dances.of(p)).join(), before, 'they change their moves now and then');
    await engine.loadLevel('street');
    assert.equal(crowd.list().length, 0);
    assert.ok(people.every(p => p.entity.destroyed), 'removed with the map');
    assert.equal(dances.dancers.length, 0);
    engine.dispose();
});
