// The mission banner (mission-banners.mjs): classic's band naming a job, new, in progress, completed and failed, five
// seconds in, the one up going out before the next comes in, and back on a job's map shown as in progress.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { missionBanner, readMissionBanner } from '../mission-banners.mjs';
import { readContract } from '../missions.mjs';
import { readDeliveryJob } from '../deliveries.mjs';

const folder = path => readdirSync(new URL(path, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(path + f, import.meta.url), 'utf8')));
const libraries = [...folder('../../data/libraries/'), ...folder('../../data/maps/')];
const registry = createEngineRegistry({ libraries });

/** A banner on a stand-in engine whose system is stepped by hand; `values` is what the HUD reads. */
function setUp({ ongoing = () => null, time_scale = 1 } = {}) {
    let system = null; const values = new Map();
    const engine = { directory: { assets: registry }, ui: { setValue: (k, v) => values.set(k, v) }, time_scale, active_level: { level_id: 'sdc' },
        registerSystem: (id, s) => { assert.equal(id, 'mission_banners'); system = s; } };
    const banner = missionBanner({ engine, ongoing });
    const step = (seconds, times = 1) => { for (let i = 0; i < times; i++) system.afterPhysics(null, seconds); };
    return { banner, engine, step, hud: () => values.get('mission_banner'), system: () => system };
}

test('the banner record and every job\'s banner words check', () => {
    const R = readMissionBanner(registry.getResource('jobs:banner'), 'jobs:banner');
    assert.deepEqual(R.states, { new: 'New', progress: 'In progress', completed: 'Completed', failed: 'Failed' });
    assert.equal(R.seconds, 5);
    assert.equal(readContract(registry.getResource('jobs:bounty')).banner, 'Hunt: {name}');
    assert.equal(readContract(registry.getResource('jobs:salvage')).banner, 'Salvage: {name}');
    assert.equal(readDeliveryJob(registry.getResource('jobs:amber')).banner, 'Deliver to: {address}');
    assert.throws(() => readMissionBanner({ ...R, states: { ...R.states, failed: '' } }), /failed/);
    assert.throws(() => readDeliveryJob({ ...registry.getResource('jobs:amber'), banner: 'Deliver it' }), /address/);
});

test('a banner comes in with its state\'s word and goes out after five seconds', () => {
    const { banner, step, hud } = setUp();
    assert.deepEqual(hud(), { text: '', status: '', state: 'new', active: '' });
    banner.show('Hunt: Neon Viper', 'new');
    assert.deepEqual(hud(), { text: 'Hunt: Neon Viper', status: 'New', state: 'new', active: 'active' });
    step(.5, 9);
    assert.equal(banner.shown, 'Hunt: Neon Viper');
    step(.5, 2);
    assert.equal(banner.shown, null);
    assert.equal(hud().active, '');
    assert.equal(hud().text, 'Hunt: Neon Viper', 'it slides out with its words still on it');
    assert.throws(() => banner.show('Hunt: Neon Viper', 'won'), /state/);
});

test('a failed banner sends the one up out first, and slow motion does not hold it', () => {
    const { banner, step, hud } = setUp({ time_scale: .25 });
    banner.show('Salvage: Dark Cache', 'new');
    banner.show('Salvage: Dark Cache', 'failed');
    assert.equal(hud().active, '', 'the new one goes out');
    assert.equal(hud().state, 'new');
    step(.1);   // (.4 s of real time at a quarter speed)
    assert.deepEqual(hud(), { text: 'Salvage: Dark Cache', status: 'Failed', state: 'failed', active: 'active' });
    step(1.25, 1);
    assert.equal(banner.shown, null, 'five seconds of real time');
    banner.show('Deliver to: 24 Crimson Blvd', 'completed');
    assert.equal(hud().status, 'Completed');
    banner.hide();
    assert.equal(banner.shown, null);
});

test('back on the map of the job on, its banner shows as in progress', () => {
    let on = 'Hunt: Ghost Wire';
    const { banner, step, hud, system, engine } = setUp({ ongoing: map => map === 'sdc' ? on : null });
    system().levelEntered(null, engine.active_level);
    step(.5);
    assert.equal(banner.shown, null, 'not at once');
    step(.5);
    assert.deepEqual(hud(), { text: 'Hunt: Ghost Wire', status: 'In progress', state: 'progress', active: 'active' });
    step(1, 6);
    on = null;
    system().levelEntered(null, engine.active_level);
    step(1);
    assert.equal(banner.shown, null, 'no job, no banner');
    on = 'Hunt: Ghost Wire';
    system().levelEntered(null, engine.active_level);
    system().levelLeaving();
    step(1);
    assert.equal(banner.shown, null, 'gone again before it came');
});
