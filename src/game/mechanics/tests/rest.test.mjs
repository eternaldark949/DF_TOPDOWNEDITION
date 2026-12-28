// Her rest (rest.mjs), after classic's Rest Mode: the hour she picks, the clock passing to it, what a night gives back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry, screensOf } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { playerState } from '../player-state.mjs';
import { rest, readRest, until } from '../rest.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));

async function bedside({ save = () => true } = {}) {
    const registry = createEngineRegistry({ libraries: ['items', 'status', 'player', 'time', 'rest'].map(n => read('libraries/' + n)) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null });
    engine.ui.define(screensOf(registry));
    engine.registerLevel('room', class extends gameLevel {}); await engine.loadLevel('room'); engine.start();
    const her = engine.createEntity({ kind: 'character', position: [0, 0] }, { lifetime: 'session' });
    const player = playerState({ engine, entity: her }), said = [], log = [];
    const bed = rest({ engine, player, refill: () => log.push('refill'), save: () => { log.push(['save', engine.time.text(), player.health]); return save(); }, notify: w => said.push(w) });
    const run = seconds => { for (let t = 0; t < seconds; t += 1 / 60) engine.updateState(); };
    return { engine, player, bed, said, log, run };
}

test('the record reads, and a bad one is refused', () => {
    const R = readRest(read('libraries/rest').resources.night);
    assert.equal(R.wake, 8, "classic's 08:00");
    assert.throws(() => readRest({ ...R, wake: 24 }), /wake/);
    assert.throws(() => readRest({ ...R, asleep: -1 }), /asleep/);
    assert.throws(() => readRest({ ...R, dream: 1 }), /Unknown/);
});

test('an hour already gone today is tomorrow\'s, and the hour it is now is a whole day away', () => {
    assert.equal(until(23 * 3600, 8), 9 * 3600);
    assert.equal(until(6 * 3600, 8), 2 * 3600);
    assert.equal(until(8 * 3600, 8), 86400);
    assert.equal(until(3600, 0), 23 * 3600);
});

test('the screen opens on 08:00 with how long that is, holds the game, and asks afresh each night', async () => {
    const { engine } = await bedside(), { ui } = engine;
    engine.time.setTime({ time: '22:30' });
    ui.open('rest');
    assert.equal(engine.paused, true);
    assert.deepEqual(ui.getValue('rest'), { hour: 8, wake: '08:00', part: 'Morning', length: '9 h 30 min' });
    ui.setValue('rest.hour', 23);
    ui.back();
    assert.equal(ui.isOpen('rest'), false); assert.equal(engine.paused, false);
    ui.open('rest');
    assert.equal(ui.getValue('rest.hour'), 8, 'each night asks afresh');
    engine.dispose();
});

test('she sleeps till the hour next day: the date turns, a timed effect runs out, she is whole, and the save is of the morning', async () => {
    const { engine, player, bed, said, log, run } = await bedside(), { time, ui } = engine;
    time.setTime({ time: '23:00' });
    const day = time.day, passed = [];
    time.on('hour', ({ hour }) => passed.push(hour));
    player.status.apply('player', 'status:neon_rush');
    assert.equal(player.status.has('player', 'status:neon_rush'), true);
    player.setHealth(20);
    assert.equal(bed.sleep(8), true);
    assert.equal(bed.sleep(9), false, 'once at a time');
    assert.equal(ui.isOpen('rest.asleep'), true);
    run(1);
    assert.equal(time.hour, 23, 'dark first'); assert.equal(player.health < player.max_health, true);
    run(.7);
    assert.equal(bed.stage, 'waking');
    assert.equal(time.hour, 8); assert.equal(time.day, day + 1);
    assert.deepEqual(passed, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(player.health, player.max_health);
    assert.equal(player.status.has('player', 'status:neon_rush'), false, 'the drink wore off in the night');
    assert.deepEqual(log, ['refill', ['save', '08:00', player.max_health]]);
    assert.deepEqual(said, ['RESTED UNTIL 08:00 · GAME SAVED']);
    run(1.2);
    assert.equal(bed.active, false); assert.equal(ui.isOpen('rest.asleep'), false);
    engine.dispose();
});

test('a save that fails says so, and dying in her sleep gives her nothing', async () => {
    const a = await bedside({ save: () => false });
    a.bed.sleep(8); a.run(2);
    assert.deepEqual(a.said, ['RESTED UNTIL 08:00 · COULD NOT SAVE']);
    a.engine.dispose();
    const b = await bedside(), was = b.engine.time.hour;
    b.bed.sleep((was + 5) % 24); b.player.setHealth(0); b.run(2);
    assert.equal(b.bed.active, false); assert.deepEqual(b.log, []); assert.equal(b.engine.time.hour, was);
    b.engine.dispose();
});

test('every bed is one to rest in, by the one base record, but the showroom\'s and the arena\'s', () => {
    const templates = read('libraries/furniture').templates, beds = Object.keys(templates).filter(id => /^bed(_|$)/.test(id));
    assert.equal(templates.bed.data.station, 'rest');
    for (const id of beds) if (id !== 'bed') { assert.equal(templates[id].extends, 'furniture:bed', id); assert.equal(templates[id].data?.station, undefined, `${id} keeps the base's`); }
    const shown = [];
    for (const file of readdirSync(new URL('../../data/maps/', import.meta.url)).filter(f => f.endsWith('.json')))
        for (const p of read('maps/' + file.slice(0, -5)).resources.map.placements ?? []) if (/^furniture:bed(_|$)/.test(p.object ?? '') && p.data?.station === null) shown.push(p.authored_id);
    assert.deepEqual(shown.sort(), ['furn_house_bed', 'furn_sleep_bed']);
});
