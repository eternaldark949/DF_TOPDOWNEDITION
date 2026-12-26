// Bounties and salvage jobs (missions.mjs): the Bartender's bounty, Anavia's salvage job after five, one job at a time,
// the targets coming in near the spot and back after she leaves the map, the crate, the pay, the save and the page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { missions, readContract, readStoryPart } from '../missions.mjs';

const folder = path => readdirSync(new URL(path, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(path + f, import.meta.url), 'utf8')));
const libraries = [...folder('../../data/libraries/'), ...folder('../../data/maps/')];
const registry = createEngineRegistry({ libraries });

/** The missions on an engine standing in the city (or `where`), its system stepped by hand, with stand-in enemies. */
function setUp({ where = 'sdc', seed = 11, busy = () => false } = {}) {
    let a = seed; const random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    const real = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    let system = null, level = { level_id: where };
    const made = [];
    const engine = { directory: real.directory, saves: real.saves, scenes: real.scenes, ui: null, get active_level() { return level; },
        registerSystem: (id, s) => { system = s; }, createObject: (record, at) => { const o = { record, at, destroyed: false, destroy() { this.destroyed = true; } }; made.push(o); return o; } };
    const deaths = new Set(), spawned = [];
    const forces = {
        on(event, fn) { if (event === 'death') deaths.add(fn); },
        spawn(id, at, options) { const props = new Map(); const enemy = { id, at, options, entity: { set: (k, v) => props.set(k, v), get: k => props.get(k) } }; spawned.push(enemy); return enemy; },
        kill(enemy) { for (const fn of deaths) fn({ enemy }); }
    };
    const scrap = { n: 0 };
    const wallet = { money: 0, earn(n) { this.money += n; }, inventory: { add(id, n) { assert.equal(id, 'items:scrap'); scrap.n += n; } } };
    const her = { position: [0, 0] }, said = [], pins = [];
    const guidance = { pin: null, setPin(map, at, label) { this.pin = { map, at, label }; pins.push(this.pin); }, clearPin() { this.pin = null; }, exits: () => [] };
    let car = false;
    const jobs = missions({ engine, forces, wallet, guidance, her, driving: () => car, busy, notify: words => said.push(words), random });
    const step = (seconds = .1, times = 1) => { for (let i = 0; i < times; i++) system.afterPhysics(null, seconds); };
    return { jobs, her, wallet, scrap, said, pins, guidance, step, forces, spawned, made, real, system: () => system, drive: on => { car = on; },
        go: id => { system.levelLeaving?.(); level = { level_id: id }; } };
}

test('the contract and story records check', () => {
    for (const id of registry.listResources({ kind: 'contract' })) readContract(registry.getResource(id), id);
    assert.deepEqual(registry.listResources({ kind: 'contract' }).sort(), ['jobs:bounty', 'jobs:salvage']);
    for (const id of registry.listResources({ kind: 'story_part' })) readStoryPart(registry.getResource(id), id);
    // their enemies and crate are real records, and their givers real people
    for (const id of ['enemies:bounty_mark', 'enemies:salvage_guard']) assert.equal(registry.getResource(id).brain, 'gunner');
    assert.ok(registry.hasTemplate('pickups:salvage_crate'));
    const cast = registry.getResource('people:cast').people;
    for (const id of ['bartender', 'anavia']) assert.ok(cast[id]?.talk && cast[id].scene, id);
    // Anavia stands outside Enni Cole, whose talk asks for her salvage job; the Bartender's for his bounty
    assert.ok(registry.getResource('sdc:people').placements.some(p => p.cast === 'anavia'));
    const asks = id => JSON.stringify(registry.getResource(id)).includes('"job_offer"');
    assert.ok(asks('scenes:bartender_talk') && asks('scenes:anavia_talk'));
});

test('a bounty: its card, its pin, the mark coming in near the spot, the pay on the kill', () => {
    const { jobs, her, wallet, scrap, said, guidance, step, forces, spawned, real } = setUp();
    const banners = []; for (const e of ['taken', 'completed']) jobs.on(e, ({ banner }) => banners.push([e, banner]));
    assert.equal(jobs.current(), null);
    const offer = jobs.offer('jobs:bounty');
    assert.equal(offer.who, 'Bartender');
    const job = offer.job;
    assert.ok(job && job.targets.length === 1 && job.targets[0].name === job.name && job.metres >= 150);
    assert.ok(job.money >= 200 && job.money <= 399 && job.scrap >= 15 && job.scrap <= 25);
    assert.ok(jobs.take());
    assert.equal(guidance.pin.label, job.title);
    assert.deepEqual(jobs.current(), { banner: `Hunt: ${job.name}`, map: 'sdc' }, 'the mission banner names the job as classic did');
    assert.deepEqual(jobs.steps(), [`Find ${job.name} near ${job.address}`, `Take ${job.name} down`].map(text => ({ text, source: 'contract', label: job.title })), 'what is left to do, for the lists');
    step();
    assert.equal(spawned.length, 0, 'not while she is far off');
    her.position = [job.at[0] + 900, job.at[1]]; step();
    assert.equal(spawned.length, 1);
    assert.equal(spawned[0].id, 'enemies:bounty_mark');
    assert.equal(spawned[0].options.health, 200);
    assert.equal(spawned[0].entity.get('name'), job.name);
    forces.kill({ entity: {} });
    assert.ok(jobs.job, 'another death does not count');
    forces.kill(spawned[0]);
    assert.equal(jobs.job, null);
    assert.equal(wallet.money, job.money); assert.equal(scrap.n, job.scrap);
    assert.equal(guidance.pin, null);
    assert.equal(real.scenes.flags.get('missions.bounties'), 1);
    assert.ok(said.some(s => /BOUNTY COLLECTED/.test(s)));
    assert.deepEqual(banners, [['taken', `Hunt: ${job.name}`], ['completed', `Hunt: ${job.name}`]]);
});

test('salvage stays shut until five bounties; then Anavia lets her know and her job ends at the crate', () => {
    const { jobs, her, wallet, scrap, said, step, forces, spawned, made, drive } = setUp();
    assert.deepEqual([jobs.unlocked('jobs:bounty'), jobs.unlocked('jobs:salvage')], [true, false]); assert.deepEqual(jobs.steps(), []);
    const shut = jobs.offer('jobs:salvage');
    assert.equal(shut.job, null); assert.match(shut.line, /Come back later/);
    jobs.decline();
    for (let n = 0; n < 5; n++) {
        const j = jobs.offer('jobs:bounty').job; jobs.take();
        her.position = [...j.at]; step(); forces.kill(spawned.at(-1));
    }
    assert.ok(!said.includes('ANAVIA HAS NOTICED YOUR WORK. VISIT HER.'), 'a moment later');
    step(.5, 5);
    assert.ok(said.includes('ANAVIA HAS NOTICED YOUR WORK. VISIT HER.'));
    const job = jobs.offer('jobs:salvage').job;
    assert.ok(job && job.targets.length >= 3 && job.targets.length <= 5);
    assert.ok(job.targets.every(t => t.health >= 120 && t.health <= 179 && !t.name));
    jobs.take(); her.position = [...job.at]; step();
    const guards = spawned.slice(5);
    assert.equal(guards.length, job.targets.length);
    for (const g of guards.slice(1)) forces.kill(g);
    assert.deepEqual(jobs.steps().map(s => s.text), ['Clear the hostiles · 1 left', 'Collect the scrap crate']);
    assert.equal(jobs.job.phase, 'fight');
    forces.kill(guards[0]);
    assert.equal(jobs.job.phase, 'crate');
    assert.ok(said.includes('HOSTILES CLEARED. SCRAP CRATE AVAILABLE.'));
    const before = wallet.money;
    drive(true); step();
    assert.equal(made.at(-1).record, 'pickups:salvage_crate');
    assert.ok(jobs.job, 'not picked up from the car');
    drive(false); step();
    assert.equal(jobs.job, null);
    assert.ok(made.at(-1).destroyed);
    assert.equal(wallet.money, before + job.money);
    assert.ok(scrap.n >= job.scrap);
    assert.equal(jobs.count('missions.salvage'), 1);
});

test('one job at a time; leaving the map takes the guards away and brings back only those standing', () => {
    let amber = true;
    const { jobs, her, step, forces, spawned, go } = setUp({ busy: () => amber });
    const busy = jobs.offer('jobs:bounty');
    assert.equal(busy.job, null); assert.match(busy.line, /current contract/);
    assert.equal(jobs.take(), false);
    jobs.decline(); amber = false;
    const job = jobs.offer('jobs:bounty').job; assert.ok(jobs.take());
    assert.equal(jobs.offer('jobs:bounty').job, null, 'busy with the bounty');
    her.position = [...job.at]; step();
    assert.equal(spawned.length, 1);
    go('moon_city_nightclub'); step();
    assert.equal(jobs.job.phase, 'travel');
    go('sdc'); step();
    assert.equal(spawned.length, 2, 'the mark is back');
    forces.kill(spawned[0]);
    assert.ok(jobs.job, 'the body of the earlier visit no longer counts');
    forces.kill(spawned[1]);
    assert.equal(jobs.job, null);
});

test('abandoning asks once; the save keeps the job, those still standing and the crate waiting', () => {
    const { jobs, her, step, forces, spawned, real } = setUp();
    let failed = null; jobs.on('dropped', ({ banner }) => { failed = banner; });
    real.scenes.flags.set('missions.bounties', 5);
    const job = jobs.offer('jobs:salvage').job; jobs.take();
    her.position = [...job.at]; step();
    forces.kill(spawned[0]);
    const saved = real.saves.capture();
    const kept = saved.sections['jobs.contracts'].data.job;
    assert.equal(kept.phase, 'travel', 'a fight saved comes back when she nears the spot');
    assert.equal(kept.targets.filter(t => t.alive).length, job.targets.length - 1);
    assert.equal(jobs.drop(), false, 'the first press asks');
    assert.ok(jobs.job);
    assert.ok(jobs.drop(), 'the second abandons');
    assert.equal(jobs.job, null);
    assert.equal(failed, `Salvage: ${job.name}`, 'its banner shows it failed');
    // a load puts it back: only the guards still standing come in again
    real.saves.restore(JSON.parse(JSON.stringify(saved)));
    assert.equal(jobs.job.title, job.title);
    step();
    assert.equal(spawned.length, job.targets.length + job.targets.length - 1);
    for (const g of spawned.slice(job.targets.length)) forces.kill(g);
    assert.equal(jobs.job.phase, 'crate');
    const state = real.saves.capture().sections['jobs.contracts'].data;
    assert.equal(state.job.phase, 'crate', 'the crate waits in the save');
});

test('the page lists the job on, Amber\'s too, who hands work out, and the story\'s first mission', () => {
    let amberJob = true, dropped = false;
    const real = new gameEngine({ asset_library: registry, schedule_frame: null });
    const values = new Map(), on = new Map();
    const ui = { setValue: (k, v) => values.set(k, v), on: (name, fn) => on.set(name, fn), open() {} };
    const engine = { directory: real.directory, saves: null, scenes: real.scenes, ui, active_level: { level_id: 'sdc' }, registerSystem() {} };
    const forces = { on() {}, spawn() {} };
    missions({ engine, forces, wallet: { earn() {} }, her: { position: [0, 0] },
        others: () => amberJob ? [{ source: 'amber', kind: 'Delivery', title: 'Delivery for Ren', step: 'Deliver to 4 Crimson Blvd', place: '4 Crimson Blvd', pay: '90 PP', drop: () => { dropped = true; amberJob = false; } }] : [] });
    const page = () => values.get('contracts').page;
    assert.equal(page().jobs.length, 1);
    assert.equal(page().jobs[0].kind, 'Delivery');
    assert.deepEqual(page().givers.map(g => g.status), ['Not tried', 'Locked · 0 of 5']);
    on.get('contract_drop')({ data: { source: 'amber' } });
    assert.equal(dropped, false);
    on.get('contract_drop')({ data: { source: 'amber' } });
    assert.equal(dropped, true);
    const story = values.get('story_page');
    assert.equal(story.name, 'Old Contacts'); assert.equal(story.target, 'The Dark Maker');
    assert.equal(story.side[0].name, 'The Sanctum');
});
