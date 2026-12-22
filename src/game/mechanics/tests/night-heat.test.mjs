// In night vision the hostiles burn white-hot (night-heat.mjs), as classic's silhouette-fx.js drew them: a living
// enemy and what it holds, by night vision's strength; a fallen one, and anyone not an enemy, in their own colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { nightHeat, readNightHeat } from '../night-heat.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));

test('the record reads, and a bad one is refused', () => {
    const H = readNightHeat(read('combat').resources.night_heat);
    assert.equal(H.amount, .9, "classic's white-hot at 0.9");
    assert.throws(() => readNightHeat({ ...H, color: 'white' }), /color/);
    assert.throws(() => readNightHeat({ ...H, glow: 1 }), /Unknown/);
    assert.throws(() => readNightHeat({ ...H, halo: { color: '#ffffff' } }), /halo/);
});

test('in night vision a living enemy and its gun burn white by its strength; the fallen and the rest do not', async () => {
    const registry = createEngineRegistry({ libraries: ['combat', 'weapons', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const make = (x, look = {}) => engine.createEntity({ kind: 'character', position: [x, 0], look, data: { health: 50, max_health: 50 } });
    const ganger = make(0), gun = make(10), hunter = make(40, { halo: { color: '#000000', strength: 1, radius: 2 } }), walker = make(80);
    const enemies = [{ entity: ganger, brain: { state: 'alert' }, body: { heated: () => [ganger, gun] } }, { entity: hunter, brain: { state: 'idle' } }];
    let nv = 0;
    const heat = nightHeat({ engine, forces: { list: () => enemies }, intensity: () => nv });
    const run = n => { for (let i = 0; i < n; i++) engine.updateState(); };
    run(2);
    assert.equal(ganger.get('look').heat, undefined, 'no night vision, no heat');
    nv = .52; run(1);
    assert.equal(heat.level, .5, 'followed in steps of 0.05');
    for (const e of [ganger, gun, hunter]) assert.deepEqual(e.get('look').heat, { color: '#fffcf4', amount: .45 });
    assert.equal(ganger.get('look').halo.strength, 1.25, 'its bloom as strong');
    assert.equal(walker.get('look').heat, undefined, 'not a civilian');
    nv = 1; run(1);
    assert.equal(gun.get('look').heat.amount, .9);
    enemies[0].brain.state = 'dead'; run(1);
    assert.equal(ganger.get('look').heat, undefined, 'the fallen go back to their colours');
    assert.equal(gun.get('look').halo, undefined);
    nv = 0; run(1);
    assert.equal(hunter.get('look').heat, undefined, 'and all of them as night vision goes');
    assert.deepEqual(hunter.get('look').halo, { color: '#000000', strength: 1, radius: 2 }, 'its own halo given back');
    engine.dispose();
});
