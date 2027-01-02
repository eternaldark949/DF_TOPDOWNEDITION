// Her death (downed.mjs), after classic's respawnPlayer: she falls, OFFLINE on black, she is taken to Dr. Yin's
// clinic at its map's respawn and woken, then ONLINE on a warm amber that clears and gives her back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { downed, readDowned } from '../downed.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));

test('the record reads, and a bad one is refused', () => {
    const R = readDowned(read('libraries/player').resources.downed);
    assert.equal(R.map, 'medbay_sw', "Dr. Yin's clinic, as classic's medbay");
    assert.throws(() => readDowned({ ...R, fall: -1 }), /fall/);
    assert.throws(() => readDowned({ ...R, bed: 1 }), /Unknown/);
});

test('she falls, goes OFFLINE, wakes at the clinic\'s respawn, comes ONLINE in amber and gets her controls back', async () => {
    const registry = createEngineRegistry({ libraries: [read('libraries/player'), read('libraries/time'), read('maps/medbay_sw')] });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, 0], data: { health: 100, max_health: 100 } });
    const seen = [], log = [];
    const fallen = downed({ engine, entity: her, fall: () => log.push('fall'), travel: async (map, at) => { log.push(['travel', map, at]); }, wake: () => { log.push('wake'); engine.damage.revive(her); }, done: () => log.push('done') });
    const run = async seconds => { for (let t = 0; t < seconds; t += 1 / 60) { engine.updateState(); await null; if (seen.at(-1) !== fallen.stage) seen.push(fallen.stage); } };   // (the trip is a promise: a tick lets it land)
    await run(.2);
    assert.equal(fallen.active, false);
    engine.damage.damage(her, { amount: 500 });
    await run(.1);
    assert.equal(fallen.stage, 'falling'); assert.equal(fallen.active, true);
    assert.equal(fallen.down(), false, 'once at a time');
    await run(8);
    assert.deepEqual(seen, ['', 'falling', 'offline', 'online', 'clearing', '']);
    assert.deepEqual(log, ['fall', ['travel', 'medbay_sw', [212, 328]], 'wake', 'done']);
    assert.equal(her.get('health'), 100, 'woken whole');
    assert.equal(fallen.active, false);
    engine.dispose();
});
