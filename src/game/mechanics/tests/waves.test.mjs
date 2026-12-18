import test from 'node:test';
import assert from 'node:assert/strict';
import { waveEncounter, wavePlan } from '../waves.mjs';
import library from '../../data/libraries/waves.json' with { type: 'json' };

const house = library.resources.house_of_death;
test('House thresholds, heavy count, cap and post-15 scaling', () => {
    assert.equal(wavePlan(house, 1).length, 6);
    assert.equal(wavePlan(house, 4)[0].options.weapon, 'weapons:rifle_rb98');
    assert.equal(wavePlan(house, 5)[0].id, 'enemies:gatling_gunner');
    assert.equal(wavePlan(house, 8).length, 15);
    assert.equal(wavePlan(house, 8).at(-1).options.weapon, 'weapons:sniper_sr86');
    assert.equal(wavePlan(house, 12, () => 0).at(-1).options.elite, 'swift');
    const late = wavePlan(house, 16);
    assert.equal(late.length, 18);
    assert.equal(late[0].options.damage_scale, 1.02);
    assert.equal(late.at(-1).options.health, 141);
});

test('blocked spawns wait, only members count, intermission pays once, leaving cancels', () => {
    let death, blocked = true, money = 0, scrap = 0;
    const bodies = [];
    const forces = { on(event, fn) { death = fn; }, spawn(id, at) {
        assert.ok(Math.hypot(at[0] - 900, at[1] - 750) >= 350);
        const enemy = { brain: { hear() {} } };
        bodies.push(enemy);
        return enemy;
    } };
    const player = { entity: { position: [900, 750] }, earn(n) { money += n; }, inventory: { add(id, n) { scrap += n; } } };
    const run = waveEncounter({ forces, player, place: () => !blocked, notify() {} });
    run.enter(house);
    run.update(1);
    assert.equal(run.wave, 0);
    run.update(.5);
    assert.equal(bodies.length, 0);
    assert.equal(money, 0);
    blocked = false;
    run.update(1);
    assert.equal(bodies.length, 6);
    death({ enemy: {} });
    for (const enemy of bodies) death({ enemy });
    run.update(.1);
    run.update(3);
    assert.deepEqual([run.wave, run.kills, money, scrap], [1, 6, 60, 5]);
    run.update(.5);
    assert.equal(run.remaining, 7);
    run.enter(null);
    for (const enemy of bodies) death({ enemy });
    run.update(10);
    assert.deepEqual([run.wave, run.kills, money], [0, 0, 60]);
});
