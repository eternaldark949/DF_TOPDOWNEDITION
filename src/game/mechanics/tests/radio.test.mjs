import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { radio, readRadio } from '../radio.mjs';

const root = new URL('../../../../', import.meta.url);
const record = JSON.parse(readFileSync(new URL('src/game/data/libraries/radio.json', root))).resources.stations;
function fake() {
    const values = {}, heard = {}, sections = {};
    return { values, heard, sections, engine: { directory: { assets: { getResource: () => record } }, saves: { section: (name, s) => { sections[name] = s; } },
        ui: { setValue: (k, v) => { values[k] = v; }, on: (name, fn) => { heard[name] = fn; } } } };
}

test('every station of the data has its picture, and FLOAT is one of the eleven', () => {
    readRadio(record);
    assert.equal(record.stations.length, 11);
    assert.ok(record.stations.some(s => s.name === 'FLOAT'));
    for (const s of record.stations) assert.ok(existsSync(new URL(s.logo, root)), s.logo);
    assert.throws(() => readRadio({ ...record, stations: [record.stations[0], record.stations[0]] }), /two of one id/);
});

test('the player comes out, goes round every station, plays and pauses, and stops when it is put away', () => {
    const { engine, values, heard } = fake(), player = radio({ engine });
    assert.equal(values.radio.open, false);
    heard.radio_play(); assert.equal(player.playing, false, 'nothing plays while it is away');
    heard.radio_toggle(); heard.radio_play();
    assert.deepEqual([values.radio.open, values.radio.playing, values.radio.name], [true, true, 'Wave Radio']);
    const seen = record.stations.map(() => { const { station } = values.radio; heard.radio_next(); return station; });
    assert.equal(new Set(seen).size, 11); assert.equal(player.station, 'wave', 'round to the first again');
    assert.equal(values.radio.playing, true, 'a new station plays on');
    heard.radio_toggle(); assert.equal(player.playing, false);
});

test('a save keeps the station and whether the player is out', () => {
    const { engine, sections, values } = fake(), player = radio({ engine }), kept = sections['player.radio'];
    player.toggle(true); player.tune('float');
    const state = structuredClone(kept.capture()); kept.check(state);
    kept.reset(); assert.deepEqual([player.open, player.station], [false, 'wave']);
    kept.restore(state); assert.deepEqual([values.radio.open, values.radio.name], [true, 'FLOAT']);
    kept.restore({ station: 'gone', open: true }); assert.equal(player.station, 'wave');
    assert.throws(() => kept.check({}), /Invalid radio/);
});
