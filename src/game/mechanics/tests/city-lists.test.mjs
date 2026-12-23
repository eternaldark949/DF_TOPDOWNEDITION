import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { mapGuidance } from '../map-guidance.mjs';
import { cityLists, halfDay, readCityLists } from '../city-lists.mjs';

const read = dir => readdirSync(new URL(`../../data/${dir}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(`../../data/${dir}/${f}`, import.meta.url))));
const cart = JSON.parse(readFileSync(new URL('../../../engine/penthouse/examples/bar-cart.json', import.meta.url)));
const mapFiles = read('maps'), registry = createEngineRegistry({ libraries: [cart, ...read('libraries'), ...mapFiles] });

/** The lists over the game's own data, she standing at `at` on `map`. */
function stage(map, at, { steps = [], unlocked = () => true } = {}) {
    const values = { story_page: { has: true, name: 'Old Contacts' } }, heard = {}, systems = {}, pinned = [], her = { position: at };
    const engine = { directory: { assets: registry }, time: { text: () => '19:47' }, saves: { section() {}, on() {} }, basement: { physics: { navigation: { findPath: () => null, roads: { findRoute: () => null } } } },
        ui: { setValue: (k, v) => { values[k] = v; }, getValue: k => values[k], on: (n, fn) => { heard[n] = fn; } }, registerSystem: (n, s) => { systems[n] = s; } };
    const guidance = mapGuidance({ engine, maps: mapFiles.map(m => ({ id: m.library_id })), traveller: () => ({ body: her }) });
    systems.map_guidance.levelEntered(null, { level_id: map });
    const missions = { steps: () => steps, unlocked, pin: source => pinned.push(source) };
    return { values, heard, systems, guidance, her, pinned, lists: cityLists({ engine, guidance, missions, her }) };
}
const words = rows => rows.map(r => r.text);

test('the record is checked: a row has one place, and every row of the game\'s stands somewhere', () => {
    const record = registry.getResource('lists:city');
    assert.throws(() => readCityLists({ ...record, activities: [{ text: 'Nowhere' }] }), /one place/);
    assert.throws(() => readCityLists({ ...record, activities: [{ text: 'Both', exit: 'a', cast: 'b' }] }), /one place/);
    stage('sdc', [1300, 2700]);   // (a row whose place is not on its map throws)
});

test('activities and attractions come nearest first, from where she is or the door she would come out of', () => {
    const { lists, her, systems, values } = stage('sdc', [1300, 2700]);
    lists.toggle(true);
    assert.deepEqual([values.lists.time, values.lists.half], ['7:47', 'PM']);
    assert.equal(lists.rows('activities')[0].text, 'Purchase Bubble Tea');
    assert.equal(lists.rows('attractions')[0].text, 'Cozy Cafe'); assert.equal(lists.rows('attractions')[0].caption, 'Nearest attraction');
    assert.ok(!words(lists.rows('attractions')).includes('Silver Queen Apts'), 'her own home is no attraction');
    const same = lists.rows('attractions');
    systems.city_lists.afterPhysics(null, .5); assert.equal(lists.rows('attractions'), same, 'the same rows stay the same list');
    her.position = [32000, 8800]; systems.city_lists.afterPhysics(null, .5);
    assert.equal(lists.rows('attractions')[0].text, 'Neural Systems');
    const inside = stage('enni_cole_upper', [1000, 500]); inside.lists.toggle(true);
    assert.equal(inside.lists.rows('attractions')[0].text, 'Enni Cole', 'upstairs, two doors from the street');
});

test('the mission list is the job on, its current step first; with none, the story and who has work', () => {
    const idle = stage('sdc', [1300, 2700], { unlocked: id => id !== 'jobs:salvage' }); idle.lists.toggle(true);
    assert.deepEqual(words(idle.lists.rows('missions')), ['Old Contacts', 'Take a bounty at Moon City', 'Deliver for Barista Ren']);
    assert.equal(idle.lists.pin('missions', 'story'), false, 'the story has no place yet');
    const on = stage('sdc', [1300, 2700], { steps: [{ text: 'Find Vex', source: 'contract', label: 'Hunt: Vex' }, { text: 'Take Vex down', source: 'contract', label: 'Hunt: Vex' }] }); on.lists.toggle(true);
    assert.deepEqual(words(on.lists.rows('missions')), ['Find Vex', 'Take Vex down']); assert.equal(on.lists.rows('missions')[0].caption, 'Current objective');
    on.heard.lists_pin({ data: { list: 'missions', id: 'step_0' } }); assert.deepEqual(on.pinned, ['contract']);
});

test('a row pressed pins its place, and nothing is worked out while the lists are away', () => {
    const { lists, heard, guidance, her, systems } = stage('sdc', [1300, 2700]);
    systems.city_lists.afterPhysics(null, 5); assert.deepEqual(lists.rows('activities'), []);
    heard.lists_toggle();
    const row = lists.rows('attractions')[1]; heard.lists_pin({ data: { list: 'attractions', id: row.id } });
    assert.equal(guidance.pin.map, 'sdc'); assert.equal(guidance.pin.label, row.text);
    assert.deepEqual(lists.rows('attractions').map(r => r.pinned), [false, true, false, false]);
    heard.lists_toggle(); const before = structuredClone(lists.rows('attractions')); her.position = [32000, 8800]; systems.city_lists.afterPhysics(null, 5);
    assert.deepEqual(lists.rows('attractions'), before);
});

test('the clock reads as a twelve-hour one', () => {
    assert.deepEqual(['00:05', '12:00', '23:59'].map(t => Object.values(halfDay(t)).join(' ')), ['12:05 AM', '12:00 PM', '11:59 PM']);
});
