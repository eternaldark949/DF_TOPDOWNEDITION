// Classic's penetrating rounds (penetration.mjs): Sara's and the SR-86's go on through walls, doors and bodies, hitting
// each once; a door takes half of what is left, a wall or a body nothing. Any other gun's round stops at the first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { penetration, penetratingRound, readPenetrating } from '../penetration.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const guns = read('weapons').templates;

test("the snipers' rounds penetrate, as classic's did; the rest do not", () => {
    for (const id of ['sniper_sara', 'sniper_sr86']) assert.deepEqual(readPenetrating(guns[id].data.penetrating), { count: 12, door_loss: .5 });
    for (const id of ['pistol_fpx', 'rifle_rb98', 'gatling']) assert.deepEqual(penetratingRound(guns[id].data), { packet: {}, data: {} });
    assert.throws(() => readPenetrating({ count: 0, door_loss: .5 }), /count/);
});

test('a sniper round goes on through a wall, a body and a door, a door halving it; a pistol round stops at the wall', async () => {
    const registry = createEngineRegistry({ libraries: ['combat', 'weapons', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    penetration({ engine });
    const lane = y => {
        const wall = engine.createEntity({ template: 'engine:static', position: [60, y], collision_shape: { shape_type: 'box', dimensions: [8, 40] }, height_span: [0, 80] });
        const first = engine.createEntity({ kind: 'character', position: [120, y], collision_shape: { shape_type: 'circle', radius: 8 }, height_span: [0, 60], data: { health: 500, max_health: 500, team: 'hostile' } });
        const door = engine.createEntity({ template: 'engine:static', position: [180, y], collision_shape: { shape_type: 'box', dimensions: [6, 40] }, height_span: [0, 80], data: { role: 'door' } });
        const last = engine.createEntity({ kind: 'character', position: [240, y], collision_shape: { shape_type: 'circle', radius: 8 }, height_span: [0, 60], data: { health: 500, max_health: 500, team: 'hostile' } });
        return { wall, door, first, last };
    };
    const shoot = (gun, y) => { const t = penetratingRound(guns[gun].data); engine.createEntity({ template: 'weapons:round', position: [0, y], elevation: 20, rotation: 0, direction: [1, 0], ...t.packet, data: { damage: 100, team: 'player', ...t.data } }); };
    const sniper = lane(0), pistol = lane(200);
    for (let i = 0; i < 3; i++) engine.updateState();
    shoot('sniper_sara', 0); shoot('pistol_fpx', 200);
    for (let i = 0; i < 40; i++) engine.updateState();
    assert.equal(sniper.first.get('health'), 400, 'through the wall, whole');
    assert.equal(sniper.last.get('health'), 450, 'through the door, half');
    assert.equal(pistol.first.get('health'), 500, 'the pistol round stopped at the wall');
    engine.dispose();
});
