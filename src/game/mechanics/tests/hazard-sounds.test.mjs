// What hazards and the wardens sound like: each event of a hazard plays its own sound where it happens, its hum lasts as
// long as it does, and every sound a hazard or a warden's move names is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { hazardField, readHazard } from '../hazards.mjs';
import { hazardSounds, wardenSound } from '../hazard-sounds.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const registry = () => createEngineRegistry({ libraries: ['combat', 'time', 'sounds'].map(read) });
async function arena() {
    const assets = registry(), engine = new gameEngine({ asset_library: assets, time: assets.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const played = [], humming = new Map(), audio = { playSound: (id, { at }) => played.push([id.slice(7), ...at.map(Math.round)]), holdSound: (id, { at }) => { const key = {}; humming.set(key, [id.slice(7), ...at]); return { stop: () => humming.delete(key) }; } };
    const field = hazardField({ engine, random: () => .5 }), sounds = hazardSounds({ hazards: field, audio, listener: () => [0, 0] }); engine.registerSystem('hazard_sounds', sounds);
    const body = (at, data = {}) => engine.createEntity({ template: 'engine:character', position: at, data: { health: 1000, max_health: 1000, team: 'player', ...data } });
    return { engine, field, body, played, humming, sounds, run: s => { for (let i = 0; i < Math.round(s * 60); i++) engine.updateState(); } };
}

test('every hazard has a sound, and every sound a hazard or a warden names is one', () => {
    const assets = registry(), kind = id => assets.getResource(id)?.kind, warden = read('enemies').resources.warden;
    for (const id of assets.listResources({ kind: 'hazard' })) {
        const { sounds } = readHazard(assets.getResource(id), id); assert.ok(sounds && Object.keys(sounds).length, `${id} is silent`);
        for (const [event, sound] of Object.entries(sounds)) assert.equal(kind(sound), event === 'hold' ? 'hum' : 'sound', `${id} ${event}`);
    }
    for (const v of Object.values(warden.variants)) for (const m of [v, ...v.also]) assert.equal(kind(wardenSound(warden, { event: 'winding', sound: m.sound })), 'sound', m.move);
    assert.equal(kind(wardenSound(warden, { event: 'last_rites' })), 'sound'); assert.equal(wardenSound(warden, { event: 'move' }), null);
    assert.throws(() => readHazard({ kind: 'hazard', radius: 5, seconds: 1, color: '1, 2, 3', sounds: { boom: 'sounds:explode' } }), /sounds/);
});

test('a censer sounds as it lands, its fire roars as long as it burns, and only the nearest few fires are held', async () => {
    const { engine, field, played, humming, sounds, run } = await arena();
    field.lay('combat:censer', [50, 0], { from: [300, 0] }); run(.8); assert.deepEqual(played, []); run(.2);
    assert.deepEqual(played, [['censer_land', 50, 0], ['smoke_hiss', 50, 0]].sort((a, b) => played.findIndex(p => p[0] === a[0]) - played.findIndex(p => p[0] === b[0])));
    assert.deepEqual([...humming.values()], [['fire_roar', 50, 0]]); run(4.2); assert.equal(humming.size, 0);
    for (let i = 1; i <= 6; i++) field.lay('combat:fire', [i * 100, 0]); run(.1);
    assert.deepEqual([...humming.values()].map(h => h[1]).sort((a, b) => a - b), [100, 200, 300]); assert.equal(sounds.held, 3);
    field.clear(); run(.1); assert.equal(humming.size, 0); engine.dispose();
});

test('the call is answered as it turns, and a chain is heard where it strikes her', async () => {
    const { engine, field, body, played, run } = await arena(), boss = body([0, 0], { team: 'hostile' });
    field.lay('combat:response', [0, 0], { owner: boss }); run(1.4); assert.deepEqual(played.map(p => p[0]), ['response_call']); run(.2); assert.deepEqual(played.map(p => p[0]), ['response_call', 'response_answer']); run(1.5);
    played.length = 0; body([200, 0]); field.lay('combat:penance', [0, 0], { owner: boss, angle: 0, side: 1 }); run(2.3);
    assert.deepEqual(played.map(p => p[0]), ['penance_sweep', 'penance_strike']); assert.ok(Math.abs(played[1][1] - 200) < 30);
    engine.dispose();
});

test('a hook drags her through a wall of fire: she is hit and burned once on the way, and let go by its owner', async () => {
    const { engine, field, body, played, run } = await arena(), boss = body([0, 0], { team: 'hostile' }), her = body([330, 0]);
    field.lay('combat:ash_wall', [330, 0], { angle: Math.PI / 2, owner: boss }); run(2); assert.equal(her.get('health'), 1000, 'inside it, unhurt');
    field.lay('combat:hook', [0, 0], { owner: boss, angle: 0 }); run(1.5);
    assert.ok(played.some(p => p[0] === 'hook_catch')); assert.ok(her.position[0] < 180, `dragged out (${Math.round(her.position[0])})`);
    const lost = 1000 - her.get('health'); assert.ok(lost >= 18 && lost < 18 + 9 * 2.5, `the hook's 8, the wall's 10 once and its burn (${lost})`);
    run(4); assert.ok(!field.list().length); engine.dispose();
});
