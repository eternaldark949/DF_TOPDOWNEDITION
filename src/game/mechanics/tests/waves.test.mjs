import test from 'node:test';
import assert from 'node:assert/strict';
import { waveEncounter, wavePlan } from '../waves.mjs';
import library from '../../data/libraries/waves.json' with { type: 'json' };

const house = library.resources.house_of_death;
test('House thresholds, heavy count, cap and post-15 scaling', () => {
    assert.equal(wavePlan(house, 1).length, 6);
    assert.equal(wavePlan(house, 4)[0].options.weapon, 'weapons:rifle_rb98');
    assert.equal(wavePlan(house, 5).at(-1).id, 'enemies:gatling_gunner');
    assert.equal(wavePlan(house, 8).length, 15);
    assert.equal(wavePlan(house, 8)[0].options.weapon, 'weapons:sniper_sr86');
    assert.equal(wavePlan(house, 12, () => 0)[0].options.elite, 'swift');
    const late = wavePlan(house, 16);
    assert.equal(late.length, 18);
    assert.equal(late[0].options.damage_scale, 1.02);
    assert.equal(late[0].options.health, 141);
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

import { wavePay, waveCall, readWaveEncounter, readGauntlet } from '../waves.mjs';
const palace = library.resources.demoness_palace, replay = library.resources.sanctum_replay;
const ids = plan => plan.reduce((n, p) => ({ ...n, [p.id]: (n[p.id] ?? 0) + 1 }), {});

test('every record reads; Grum\'s menu lists the arenas, sealed ones last', () => {
    for (const [id, r] of Object.entries(library.resources)) if (r.kind === 'wave_encounter') readWaveEncounter(r, id);
    const menu = readGauntlet(library.resources.gauntlet);
    assert.deepEqual(menu.arenas.map(a => a.encounter ?? null), ['waves:house_of_death', 'waves:demoness_palace', null, null]);
});

test('the palace: hunters (3 + wave, up to 10), an alpha from wave 3, the Demoness every fifth wave, Lilitu alone every tenth', () => {
    assert.deepEqual(ids(wavePlan(palace, 1)), { 'enemies:hunter': 4 });
    assert.equal(wavePlan(palace, 1)[0].options.health, 63, 'classic\'s 55 + 8 a wave');
    assert.deepEqual(ids(wavePlan(palace, 3)), { 'enemies:hunter': 6, 'enemies:hunter_alpha': 1 });
    assert.equal(wavePlan(palace, 3).at(-1).options.health, 150, 'an alpha 1.9 times a hunter: (55 + 8w) × 1.9');
    assert.deepEqual(ids(wavePlan(palace, 5)), { 'enemies:hunter': 8, 'enemies:hunter_alpha': 1, 'enemies:demoness': 1 });
    assert.equal(wavePlan(palace, 5).at(-1).options.health, 1400, 'the Demoness 1000 + 80w');
    assert.equal(waveCall(palace, wavePlan(palace, 5, () => .9), 5), 'WAVE 5 — 8 HUNTERS + 1 ALPHA — AND SHE COMES');
    assert.deepEqual(ids(wavePlan(palace, 7)), { 'enemies:hunter': 10, 'enemies:hunter_alpha': 2 });
    const ten = wavePlan(palace, 10);
    assert.deepEqual(ids(ten), { 'enemies:lilitu': 1 });
    assert.equal(ten[0].options.health, 4000, 'alone: 3000 + 100w');
    assert.equal(waveCall(palace, ten, 10), 'WAVE 10 — LILITU HUNTS YOU ALONE');
    const late = wavePlan(palace, 25);
    assert.equal(late.find(p => p.id === 'enemies:demoness').options.health, 3000, 'her health does not take the late waves\' growth');
    assert.ok(late.find(p => p.id === 'enemies:hunter').options.health > 255, 'the rank and file do');
    assert.deepEqual(wavePay(palace, 5), { money: 140, scrap: 125, resonance: 200 });
    assert.equal(waveCall(library.resources.house_of_death, wavePlan(library.resources.house_of_death, 5, () => .9), 5), 'WAVE 5 — 10 GANGERS + 1 GUNNER');
});

/** Forces that spawn plain enemies with the entity calls a run uses. */
function fakeForces() {
    let death; const spawned = [];
    const forces = { on(event, fn) { death = fn; }, spawn(id, at, options) {
        const props = new Map([['health', options.health ?? 100], ['max_health', options.health ?? 100]]);
        const enemy = { id, damage_scale: options.damage_scale, weapon: options.weapon, elite: options.elite, variant: options.variant ?? null, options,
            brain: { state: 'idle', slot: options.slot, heard: [], hear(p) { this.heard.push(p); } },
            entity: { position: [...at], rotation: options.rotation ?? 0, destroyed: false, get: k => props.get(k), set: (k, v) => props.set(k, v) } };
        spawned.push(enemy); return enemy;
    } };
    return { forces, spawned, kill: enemy => { enemy.brain.state = 'dead'; death({ enemy }); } };
}
const flagsOf = () => { const m = new Map(); return { get: (k, d) => m.has(k) ? m.get(k) : d, set: (k, v) => m.set(k, v), m }; };

test('a run keeps its best waves as flags, shows its readout, and a save puts its members back where they stood', () => {
    const { forces, spawned, kill } = fakeForces(), flags = flagsOf(), said = [];
    let money = 0, scrap = 0, resonance = 0;
    const player = { entity: { position: [900, 1320] }, earn(n) { money += n; }, inventory: { add(id, n) { scrap += n; } } };
    const run = waveEncounter({ forces, player, flags, place: () => true, notify: w => said.push(w), earn: n => { resonance += n; }, random: () => .5 });
    run.enter(palace, 'demoness_palace');
    assert.deepEqual([run.view().title, run.view().sub], ['Wave 1', 'In 2']);
    run.update(1.6);
    assert.equal(spawned.length, 4);
    assert.equal(said.at(-1), 'WAVE 1 — 4 HUNTERS');
    assert.equal(flags.get('gauntlet.best.demoness_palace'), 1); assert.equal(flags.get('gauntlet.best'), 1);
    let v = run.view();
    assert.deepEqual([v.title, v.sub, v.share, v.tag, v.spoils], ['Wave 1', '4 left', 1, 'Pays', '60 PP · 5 scrap']);
    kill(spawned[0]); run.update(.1);
    assert.equal(run.view().share, .75);
    spawned[1].entity.set('health', 20); spawned[1].entity.position = [500, 600];
    const saved = JSON.parse(JSON.stringify(run.state()));
    assert.equal(saved.run.members.length, 3);
    assert.equal(saved.run.kills, 1);
    // a load: the map is entered again (a fresh run) and the save put back
    const after = fakeForces(), run2 = waveEncounter({ forces: after.forces, player, flags, place: () => true, notify() {}, random: () => .5 });
    run2.enter(palace, 'demoness_palace');
    assert.equal(run2.restore(saved), true);
    assert.deepEqual([run2.wave, run2.kills, run2.remaining], [1, 1, 3]);
    const back = after.spawned.find(e => e.entity.position[0] === 500);
    assert.deepEqual([back.entity.get('health'), back.entity.get('max_health'), back.id], [20, 63, 'enemies:hunter']);
    assert.ok(back.brain.heard.length, 'they come looking for her');
    for (const e of after.spawned) after.kill(e);
    run2.update(.1);
    assert.deepEqual([money, scrap], [60, 5], 'the cleared wave pays once');
    v = run2.view();
    assert.deepEqual([v.title, v.tag, v.spoils, v.between], ['Wave 1 cleared', 'Secured', '+60 PP · +5 scrap', true]);
    assert.equal(run2.restore({ run: { ...saved.run, id: 'house_of_death' } }), false, 'a run from another arena leaves the fresh one');
    run2.end();
    assert.deepEqual([run2.view().title, run2.view().sub], ['Gauntlet over', 'Wave 1 · 4 kills']);
    run2.update(6.1);
    assert.equal(run2.view().show, false, 'the summary goes after 6 s');
    assert.equal(run.best('demoness_palace'), 1);
});

test('the Sanctum\'s replay: the three wardens at their places, one wave, no pay, then it is over', () => {
    const { forces, spawned, kill } = fakeForces(), said = [];
    let money = 0;
    const player = { entity: { position: [600, 1250] }, earn(n) { money += n; }, inventory: { add() {} } };
    const run = waveEncounter({ forces, player, place: () => true, notify: w => said.push(w) });
    run.enter(replay, 'sanctum_replay');
    run.update(.6);
    assert.deepEqual(spawned.map(e => [e.options.variant, e.options.slot, e.entity.position]), [['vesper', 0, [360, 330]], ['matins', 1, [600, 290]], ['compline', 2, [840, 330]]]);
    assert.equal(spawned[0].options.health, null, 'their own health');
    assert.equal(said.at(-1), 'WAVE 1 — THE TRIUMVIRATE AWAKENS (REPLAY)');
    assert.deepEqual([run.view().title, run.view().chips], ['Replay', [{ text: 'The Triumvirate' }]]);
    for (const e of spawned) kill(e);
    run.update(.1);
    assert.equal(run.active, false);
    assert.equal(money, 0);
    assert.equal(said.at(-1), 'REPLAY OVER — 3 KILLS');
});

test('Lilitu\'s duel, a wave she comes to alone, counts a win in its flag once it is cleared, saved run or not', () => {
    const lilitu = palace.groups.find(g => g.enemy === 'enemies:lilitu');
    assert.equal(lilitu.won, 'gauntlet.lilitu_alone');
    const duel = { ...palace, groups: [{ ...lilitu, from: 1, only_every: undefined }] };
    const { forces, spawned, kill } = fakeForces(), flags = flagsOf(), cleared = [];
    const player = { entity: { position: [900, 1320] }, earn() {}, inventory: { add() {} } };
    const run = waveEncounter({ forces, player, flags, place: () => true, notify() {}, random: () => .5 });
    run.on('cleared', e => cleared.push(e.won));
    run.enter(duel, 'duel');
    run.update(1.6);
    const saved = JSON.parse(JSON.stringify(run.state()));
    kill(spawned[0]); run.update(.1);
    assert.deepEqual([cleared, flags.get('gauntlet.lilitu_alone')], [['gauntlet.lilitu_alone'], 1]);
    // a load mid-duel still counts it
    const after = fakeForces(), run2 = waveEncounter({ forces: after.forces, player, flags, place: () => true, notify() {}, random: () => .5 });
    run2.enter(duel, 'duel'); run2.restore(saved);
    after.kill(after.spawned[0]); run2.update(.1);
    assert.equal(flags.get('gauntlet.lilitu_alone'), 2);
    assert.throws(() => readWaveEncounter({ ...palace, groups: [{ ...palace.groups[0], won: 'x' }] }), /comes alone/);
});

test('the palace\'s twentieth wave gives the Maiden\'s Kukris, once, and no other wave does', () => {
    assert.deepEqual(palace.prizes.map(p => [p.wave, p.item]), [[20, 'items:maiden_kukris']]);
    const lilitu = palace.groups.find(g => g.enemy === 'enemies:lilitu');
    const clear = (at, owned = new Set()) => {
        const { forces, spawned, kill } = fakeForces(), given = [], said = [];
        const player = { entity: { position: [900, 1320] }, earn() {}, inventory: { add: id => { if (id !== 'items:scrap') { given.push(id); owned.add(id); } }, has: id => owned.has(id), item: id => ({ name: id }) } };
        const run = waveEncounter({ forces, player, place: () => true, notify: words => said.push(words), random: () => .5 });
        run.enter({ ...palace, groups: [{ ...lilitu, from: 1, only_every: undefined }] }, 'palace');
        for (let wave = 1; wave <= at; wave++) { run.update(5); kill(spawned.at(-1)); run.update(.1); assert.equal(run.wave, wave); }
        return { given, said };
    };
    assert.deepEqual(clear(19).given, []);
    const won = clear(21); assert.deepEqual(won.given, ['items:maiden_kukris']); assert.ok(won.said.includes(palace.prizes[0].words));
    assert.deepEqual(clear(20, new Set(['items:maiden_kukris'])).given, [], 'she has them already');
    assert.throws(() => readWaveEncounter({ ...palace, prizes: [{ wave: 0 }] }), /prizes/);
});
