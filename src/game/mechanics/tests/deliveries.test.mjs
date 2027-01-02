// Amber Delivery: Ren's job to an apartment door in the city, the resident who takes it from her hand, the pay and the
// tip, and the Amber app that opens after five runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { deliveries, deliveryDoors, streetAddress, readDeliveryJob } from '../deliveries.mjs';

const folder = path => readdirSync(new URL(path, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(path + f, import.meta.url), 'utf8')));
const libraries = [...folder('../../data/libraries/'), ...folder('../../data/maps/')];
const registry = createEngineRegistry({ libraries });

/** The job on an engine standing in the city (or `where`), its system stepped by hand. */
function setUp({ where = 'sdc', seed = 7, roads = null, folk = null } = {}) {
    let a = seed; const random = () => { a = (a * 16807) % 2147483647; return a / 2147483647; };
    const real = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    let system = null, level = { level_id: where, agents: roads && { travelSeconds: route => route.length / 100 } };
    const engine = { directory: real.directory, saves: real.saves, ui: null, get active_level() { return level; }, registerSystem: (id, s) => { system = s; },
        basement: roads && { physics: { navigation: { roads } } } };
    const wallet = { money: 0, earn(n) { this.money += n; }, spend(n) { this.money -= n; } };
    const her = { position: [0, 0], rotation: 0, rotateTo(angle) { this.rotation = angle; } }, said = [];
    let car = false;
    const job = deliveries({ engine, wallet, her, folk, dress() {}, driving: () => car, notify: words => said.push(words), random });
    const step = (seconds = .1, times = 1) => { for (let i = 0; i < times; i++) system.afterPhysics(null, seconds); };
    return { job, her, wallet, said, step, drive: on => { car = on; }, go: id => { level = { level_id: id }; } };
}

test('the job record checks, and every apartment in the city has a door on its street', () => {
    readDeliveryJob(registry.getResource('jobs:amber'));
    const map = registry.getResource('sdc:map'), doors = deliveryDoors(map, registry);
    assert.ok(doors.length > 100, `${doors.length} doors`);
    assert.ok(doors.every(d => ['Apartments', 'Lofts'].includes(d.kind)));
    for (const d of doors.slice(0, 20)) assert.match(streetAddress(map, d.at), /^\d+ [A-Z]/);
    // every residential template has a door, and no shop does
    const street = libraries.find(l => l.library_id === 'street').templates;
    for (const [id, t] of Object.entries(street)) assert.equal(Array.isArray(t.data.delivery_door), ['Apartments', 'Lofts'].includes(t.data.label), id);
});

test('every door on offer is inside the city and fronts a street, so its job can be pinned (221 Harbor St, Dec 20)', () => {
    const map = registry.getResource('sdc:map'), doors = deliveryDoors(map, registry);
    const [w, h] = map.size, roads = map.streets.roads.filter(r => Math.min(r.w, r.h) <= 1000);
    const off = at => Math.min(...roads.map(r => Math.hypot(Math.max(r.x - at[0], 0, at[0] - r.x - r.w), Math.max(r.y - at[1], 0, at[1] - r.y - r.h))));
    for (const d of doors) {
        assert.ok(d.at[0] >= 0 && d.at[1] >= 0 && d.at[0] <= w && d.at[1] <= h, `${streetAddress(map, d.at)} at ${d.at} is inside the map`);
        assert.ok(off(d.at) < 250, `${streetAddress(map, d.at)} is ${Math.round(off(d.at))} from its street`);
    }
    const addresses = doors.map(d => streetAddress(map, d.at));
    assert.equal(new Set(addresses).size, addresses.length, 'no two doors share an address');
    // the buildings on the city's outer edge that face off the map are not offered
    assert.ok(!addresses.includes('221 Harbor St'));
});

test('taking a job pins its door; a saved run to a door off the map moves to the nearest door and is pinned', () => {
    const real = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    let system = null; const pins = [];
    const guidance = { pin: null, setPin(map, at, label) { const ok = at[0] >= 0 && at[1] >= 0 && at[0] <= 33000 && at[1] <= 33000; if (ok) { this.pin = { map, at, label }; pins.push(label); } return ok; }, clearPin() { this.pin = null; }, exits: () => [] };
    const engine = { directory: real.directory, saves: real.saves, ui: null, active_level: { level_id: 'sdc' }, registerSystem: (id, s) => { system = s; } };
    const job = deliveries({ engine, wallet: { money: 0, earn() {}, spend() {} }, guidance, her: { position: [16500, 16500] }, notify() {} });
    for (let i = 0; i < 30; i++) { assert.ok(job.offer() && job.take()); assert.equal(guidance.pin?.label, job.job.address); job.drop(); }
    const saved = real.saves.capture();
    saved.sections['jobs.amber'].data.job = { source: 'amber', express: false, door: [28970, 33003], face: Math.PI / 2, kind: 'Apartments', address: '221 Harbor St',
        metres: 900, pay: 120, eta: 200, awaiting_city: false, elapsed: 12, box: 100 };
    guidance.pin = null; real.saves.restore(saved);
    assert.notEqual(job.job.address, '221 Harbor St');
    assert.ok(job.doors().some(d => d.address === job.job.address), 'a door that is offered');
    assert.equal(job.job.pay, 120, 'the same run');
    system.afterPhysics(null, .1);
    assert.equal(guidance.pin?.label, job.job.address, 'pinned');
});

test('Ren\'s job pays by the distance; the resident takes it only from her hand, not from the car', () => {
    const { job, her, wallet, said, step, drive } = setUp();
    const offer = job.offer();
    assert.ok(offer && offer.pay > 70 && offer.eta > 30 && offer.metres >= 120);
    assert.ok(job.take());
    assert.equal(job.job.address, offer.address);
    drive(true); her.position = [job.job.door[0] + 20, job.job.door[1]]; step();
    assert.ok(job.job, 'still hers while she sits in the car');
    assert.ok(said.some(s => /STEP OUT/.test(s)));
    drive(false); step();
    assert.equal(job.job, null, 'handed over on foot');
    assert.equal(wallet.money, offer.pay, 'Ren\'s runs pay no tip');
});

test('knocks in the car bruise the box; five runs for Ren open the app, whose orders tip', () => {
    const { job, her, wallet, said, step, drive } = setUp();
    for (let run = 0; run < 5; run++) {
        assert.ok(job.offer()); job.take();
        if (run === 0) { drive(true); job.knock(900); job.knock(900); assert.ok(job.job.box < 70); assert.ok(said.some(s => /BEATING/.test(s))); drive(false); }
        her.position = [...job.job.door]; step();
        job.decline();
    }
    assert.equal(job.state().unlocked, false, 'Ren tells her first');
    step(1, 12);
    assert.equal(job.state().unlocked, true);
    assert.ok(said.includes('NEW APP · AMBER DELIVERY'));
    const board = job.board();
    assert.equal(board.length, 3);
    const before = wallet.money;
    assert.ok(job.order(0)); assert.equal(job.job.source, 'amber');
    her.position = [...job.job.door]; step();
    assert.ok(wallet.money > before + board[0].pay, 'a tip on top');
    assert.equal(job.state().runs, 1);
    assert.equal(job.buyPremium(), false, 'not enough money');
    wallet.money = 5000; assert.ok(job.buyPremium()); assert.equal(job.board().length, 4); assert.ok(job.board()[0].express);
});

test('a board of app orders searches no roads at once: their road quotes follow, one offer a step', () => {
    let searches = 0;
    const roads = { findRoute: ({ from, to }) => (searches++, { points: [from, to], length: 5000 }), snapToLane: () => [] };
    const { job, step } = setUp({ roads });
    for (let run = 0; run < 5; run++) { job.offer(); job.take(); job.drop(); }
    step(1, 12);
    searches = 0;
    const board = job.board();
    assert.equal(board.length, 3);
    assert.equal(searches, 0, 'straight-line estimates first');
    assert.ok(board.every(o => o.quoted === false && o.eta > 0));
    step(); assert.equal(searches, 1); assert.equal(board.filter(o => o.quoted).length, 1);
    step(.1, 2); assert.equal(searches, 3); assert.ok(board.every(o => o.quoted));
    assert.equal(board[0].eta, Math.ceil(40 + 1.4 * 50), 'the road quote replaces the estimate');
    step(); assert.equal(searches, 3, 'nothing left to quote');
});

test('app orders are picked up in the city only, and a dropped job clears', () => {
    const { job, said, go } = setUp();
    const banners = []; for (const e of ['taken', 'dropped']) job.on(e, ({ banner }) => banners.push([e, banner]));
    assert.ok(job.offer()); job.take();
    const address = job.job.address;
    assert.deepEqual(job.current(), { banner: `Deliver to: ${address}`, map: 'sdc' });
    assert.ok(job.drop()); assert.equal(job.job, null); assert.equal(job.current(), null);
    assert.deepEqual(banners, [['taken', `Deliver to: ${address}`], ['dropped', `Deliver to: ${address}`]], 'a dropped run fails on the mission banner');
    go('cozy_cafe_interior');
    assert.ok(job.offer(), 'Ren offers inside the café');
    assert.ok(job.take());
});

test('a cached offer keeps its pay and gets extra travel time if pickup moves farther away', () => {
    const { job, her } = setUp();
    her.position = [16500, 16500];
    const offer = job.offer();
    her.position = [offer.door[0] < 16500 ? 33000 : 0, offer.door[1] < 16500 ? 33000 : 0];
    assert.ok(job.take());
    assert.equal(job.job.pay, offer.pay);
    assert.ok(job.job.eta > offer.eta);
});

test('moving closer before pickup never shortens the displayed offer', () => {
    const { job, her } = setUp();
    const offer = job.offer();
    her.position = [...offer.door];
    assert.ok(job.take());
    assert.equal(job.job.eta, offer.eta);
});

test('one job at a time: while a bounty or salvage job is on, Ren has nothing to hand over and the app takes no order', () => {
    const real = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    let other = true, system = null;
    const engine = { directory: real.directory, saves: real.saves, ui: null, active_level: { level_id: 'sdc' }, registerSystem: (id, s) => { system = s; } };
    const job = deliveries({ engine, wallet: { money: 0, earn() {}, spend() {} }, her: { position: [0, 0] }, busy: () => other, notify() {} });
    assert.equal(job.offer(), null);
    assert.equal(job.take(), false);
    other = false;
    assert.ok(job.offer() && job.take());
    assert.ok(system);
});

test('the parcel changes hands once, only after an uninterrupted pass on foot', () => {
    let home, gone;
    const actor = { entity: { position: [] }, face() {}, goTo(at) { home = at; } };
    const folk = { extra(at) { actor.entity.position = [...at]; return actor; }, dismiss(a) { gone = a; } };
    const { job, her, wallet, step, drive } = setUp({ folk });
    job.offer(); job.take();
    const { door, pay } = job.job;
    her.position = [door[0] + 50, door[1]];
    step(.1, 4);
    assert.equal(job.recipient, actor.entity);
    assert.ok(job.progress > 0 && job.progress < 1);
    drive(true); step();
    assert.equal(job.progress, 0);
    drive(false); step(.1, 5);
    assert.equal(wallet.money, 0);
    her.position[0] += 120; step();
    assert.equal(job.progress, 0);
    her.position[0] -= 120; step(.1, 7);
    assert.equal(job.deliveredTo, actor.entity);
    assert.deepEqual(home, door);
    assert.equal(job.job, null);
    step(1, 5);
    assert.equal(gone, actor);
    assert.equal(job.deliveredTo, null);
    assert.equal(wallet.money, pay);
});
