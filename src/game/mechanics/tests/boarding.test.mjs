// Boarding a lift (boarding.mjs): the nearest door opens as she comes, she steps in once it stands open, and only then
// does the trip begin. The lobby's four lifts and the suite's one are the same door kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';
import { boarding, readBoarding } from '../boarding.mjs';

const folder = name => readdirSync(new URL(`../../data/${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(`../../data/${name}/${f}`, import.meta.url), 'utf8')));
const libraries = [...folder('libraries'), ...folder('maps').filter(m => m.library_id.startsWith('hotel_'))];

async function lobby(at, id = 'hotel_lobby') {
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel(id, class extends mapLevel {
        mapDefinition() { return { definition: mapDefinition(registry, `${id}:map`), map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; }
    });
    await engine.loadLevel(id); engine.start();
    const her = engine.createEntity({ kind: 'character', position: at, collision_shape: { shape_type: 'circle', radius: 12 } });
    const boards = boarding({ engine, entity: her });
    engine.registerSystem('walker', { beforePhysics(context, seconds) { boards.step(seconds); } });
    return { engine, her, boards, map: engine.active_level.map, level: engine.active_level };
}

test('the record reads, and a bad one is refused', () => {
    const R = libraries.find(l => l.library_id === 'lifts').resources.boarding;
    assert.equal(readBoarding(R), R);
    assert.throws(() => readBoarding({ ...R, front: 0 }), /front/);
    assert.throws(() => readBoarding({ ...R, open_share: 2 }), /open_share/);
    assert.throws(() => readBoarding({ ...R, bell: 1 }), /Unknown/);
});

test('the nearest lift opens, she waits for it, steps in and faces out; the others stay shut', async () => {
    for (const [at, door, inside] of [[[138, 480], 'door_0', [38, 450]], [[865, 625], 'door_3', [962, 650]]]) {
        const { engine, her, boards, map, level } = await lobby(at);
        const exit = level.exitAt(her); assert.equal(exit.target, 'hotel_hallway');
        let boarded = null, stepped_in_at = null; boards.board(exit).then(value => { boarded = value; });
        for (let i = 0; i < 300 && boarded === null; i++) {
            engine.updateState(); await null;
            if (stepped_in_at === null && boards.stage === 'inside') stepped_in_at = map.doorOpenness(door);
            for (const other of ['door_0', 'door_1', 'door_2', 'door_3']) if (other !== door) assert.equal(map.doorOpenness(other), 0, `${other} stays shut`);
        }
        assert.equal(map.doorOpenness(door), 0, 'the door shut on her before the trip began');
        assert.equal(boarded, true); assert.ok(stepped_in_at >= .7, `the door stood open first (${stepped_in_at})`);
        assert.ok(Math.hypot(her.position[0] - inside[0], her.position[1] - inside[1]) <= 6, `she is in the car (${her.position})`);
        assert.equal(boards.active, false);
        engine.dispose();
    }
});

test('called off, she stays and the doors shut; an exit with no doors is boarded at once', async () => {
    const { engine, her, boards, map, level } = await lobby([138, 480]);
    const exit = level.exitAt(her), ride = boards.board(exit);
    assert.equal(await boards.board(exit), false, 'one ride at a time');
    for (let i = 0; i < 20; i++) engine.updateState();
    assert.ok(map.doorOpenness('door_0') > 0);
    assert.equal(boards.cancel(), true); assert.equal(await ride, false); assert.equal(boards.cancel(), false);
    for (let i = 0; i < 90; i++) engine.updateState();
    assert.equal(map.doorOpenness('door_0'), 0, 'shut again');
    assert.equal(await boards.board({ ...exit, through: [] }), true);
    engine.dispose();
});

test('someone standing in the doorway never keeps her from leaving', async () => {
    const { engine, her, boards, level } = await lobby([138, 480]);
    engine.createEntity({ kind: 'prop', physics_type: 'static', position: [104, 450], collision_shape: { shape_type: 'box', dimensions: [30, 90] } });
    let boarded = null; boards.board(level.exitAt(her)).then(value => { boarded = value; });
    let steps = 0; for (; steps < 400 && boarded === null; steps++) { engine.updateState(); await null; }
    assert.equal(boarded, true); assert.ok(steps < 320, `within the time she gives it (${steps} steps)`);
    engine.dispose();
});

test('getting off, the nearest lift leading back stands open and shuts behind her', async () => {
    const { engine, boards, map } = await lobby([165, 450]);
    assert.equal(boards.arrived('sdc'), false, 'the street door is no lift');
    assert.equal(boards.arrived('hotel_hallway'), true); assert.equal(map.doorOpenness('door_0'), 1);
    for (let i = 0; i < 90; i++) engine.updateState();
    assert.equal(map.doorOpenness('door_0'), 0);
    engine.dispose();
});

test('every door she boards by sounds and is named by an exit that leads through it, both ways', () => {
    const count = {}, libs = folder('maps'), of = id => libs.find(m => m.library_id === id).resources.map;
    for (const { library_id, resources: { map } } of libs) {
        const boarded = d => ['elevator', 'penthouse', 'guest_room'].includes(d.type);
        const ids = (map.doors ?? []).flatMap((d, i) => boarded(d) ? [`door_${i}`] : []), through = (map.triggers ?? []).flatMap(t => t.data?.through ?? []);
        assert.deepEqual([...through].sort(), ids, `${library_id}: each such door belongs to an exit`);
        for (const d of (map.doors ?? []).filter(boarded)) { assert.ok(map.audio?.doors?.[d.type], `${library_id}: its ${d.type} doors sound`); (count[library_id] ??= {})[d.type] = (count[library_id][d.type] ?? 0) + 1; }
        // (the Ashgrove's lifts lead to a home that is not built yet)
        for (const t of (map.triggers ?? []).filter(t => t.data?.through && t.data.unit !== 'ashgrove_unit')) assert.ok(of(t.data.target).triggers.some(back => back.data?.target === library_id && (back.data.through || of(t.data.target).home)), `${library_id}: ${t.data.label} leads back`);
    }
    assert.deepEqual(count, { hotel_hallway: { elevator: 2, penthouse: 1, guest_room: 1 }, hotel_lobby: { elevator: 4 }, hotel_room: { guest_room: 1 }, hotel_suite: { penthouse: 1 }, silver_queen_lobby: { elevator: 2 }, ashgrove_lobby: { elevator: 2 } });
});
