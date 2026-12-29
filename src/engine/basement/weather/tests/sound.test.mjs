// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWorldWeather, readWeatherSound, heardThrough, weatherSound } from '../index.mjs';

/** An audio system that only notes what is asked of it. */
const listening = () => {
    const heard = { held: [], played: [], stopped: 0 };
    return { heard, holdSound: (id, set) => { heard.held.push({ id, ...set }); return { set: s => heard.held.push(s), stop: () => { heard.stopped++; } }; }, playSound: (id, { at }) => heard.played.push({ id, at }) };
};
const RAIN = readWeatherSound({ hum: 'a:bed', level: .5, open: .4, drift: { every: [1, 2], level: .2, open: .5 }, drops: [{ sound: 'a:drop', rate: 8, scatter: 100 }] });
const run = (sound, seconds, amount, at = [500, 0]) => { for (let i = 0; i < seconds * 60; i++) sound.updateState(1 / 60, { amount, at }); };

test('a state\'s sound is read, and what it does not know is refused', () => {
    assert.equal(readWorldWeather({ states: { clear: {}, rain: { sound: { hum: 'a:bed' } } } }).states.rain.sound.hum, 'a:bed');
    assert.equal(readWorldWeather().states.clear.sound, null, 'a state may be silent');
    assert.throws(() => readWeatherSound({ hiss: 1 }), /unknown field hiss/); assert.throws(() => readWeatherSound({ hum: 3 }), /names a hum/);
    assert.throws(() => readWeatherSound({ drift: { every: [3, 1] } }), /every/); assert.throws(() => readWeatherSound({ drops: [{ sound: 'a:drop', rate: -1 }] }), /rate/);
});

test('its hum is held once while the state lasts, drifts within its shares, and is let go when the state is gone', () => {
    const audio = listening(), sound = new weatherSound(audio, RAIN), { heard } = audio;
    run(sound, 5, 0); assert.equal(heard.held.length, 0, 'nothing in the clear'); assert.equal(heard.played.length, 0);
    run(sound, 60, 1); assert.equal(heard.held.filter(h => h.id).length, 1, 'one hum');
    assert.ok(heard.held.length >= 25 && heard.held.length <= 65, `told only as it turns (${heard.held.length} times in a minute)`);
    const levels = heard.held.map(h => h.volume), opens = heard.held.map(h => h.open);
    assert.ok(Math.min(...levels) >= .4 - 1e-9 && Math.max(...levels) <= .6 + 1e-9 && Math.max(...levels) - Math.min(...levels) > .1, 'it wanders, a little');
    assert.ok(Math.min(...opens) >= .2 - 1e-9 && Math.max(...opens) <= .6 + 1e-9);
    run(sound, 1, 0); assert.equal(heard.stopped, 1); assert.equal(sound.playing, false);
    run(sound, 1, 4); assert.ok(heard.held.at(-1).volume >= .8 - 1e-9, 'four times the rain, twice the level'); assert.equal(sound.playing, true);
});

test('drops land at chance moments round the listener, more of them the harder it falls', () => {
    const count = amount => { const audio = listening(); run(new weatherSound(audio, RAIN), 60, amount); return audio.heard.played; };
    const normal = count(1), light = count(.35);
    assert.ok(normal.length > 380 && normal.length < 580, `${normal.length} in a minute at 8 a second`); assert.ok(light.length < normal.length / 2);
    for (const { at } of normal) assert.ok(Math.hypot(at[0] - 500, at[1]) <= 100);
    const audio = listening(), sound = new weatherSound(audio, RAIN); sound.updateState(5, { amount: 3, at: [0, 0] });
    assert.ok(audio.heard.played.length <= 3, 'a stall does not land a handful at once');
});

test('indoors it is a sound of its own, checked as one', () => {
    const { indoors } = readWeatherSound({ hum: 'a:bed', indoors: { hum: 'a:low', drops: [{ sound: 'a:tap', rate: 2 }] } });
    assert.equal(indoors.hum, 'a:low'); assert.equal(indoors.far, .4); assert.equal(indoors.reach, 420); assert.equal(readWeatherSound({}).indoors, null);
    assert.throws(() => readWeatherSound({ indoors: { far: 2 } }), /far is/); assert.throws(() => readWeatherSound({ indoors: { indoors: {} } }), /no indoors of its own/);
});

test('through the glass: louder near a window, shut out by a shut door, and many windows are no louder than one', () => {
    const pane = (x, room = 'a') => ({ x, y: 0, w: 100, h: 6, room }), o = { far: .4, reach: 400 }, share = (glass, at, more = {}) => heardThrough(glass, at, { ...o, ...more }).share;
    assert.equal(share([pane(0)], [50, 0]), 1); assert.equal(share([pane(0)], [50, 900]), .4);
    assert.ok(share([pane(0)], [50, 100]) > share([pane(0)], [50, 200])); assert.equal(share([pane(0), pane(0), pane(0)], [50, 200]), share([pane(0)], [50, 200]));
    assert.equal(share([], [0, 0]), 0); assert.equal(share([pane(0, 'b')], [50, 0], { openness: () => 0 }), 0); assert.equal(share([pane(0, 'b')], [50, 0], { openness: () => .5 }), .5);
    assert.equal(heardThrough([pane(0), pane(5000)], [50, 50], o).panes.length, 1, 'only those within reach are tapped');
});

test('a share of it is quieter and duller, and its drops land on the panes', () => {
    const still = readWeatherSound({ hum: 'a:bed', level: 1, open: .8, drops: [{ sound: 'a:tap', rate: 8 }] }), audio = listening(), sound = new weatherSound(audio, still), { heard } = audio;
    const pane = { x: 300, y: 10, w: 100, h: 6 };
    for (let i = 0; i < 1200; i++) sound.updateState(1 / 60, { amount: 1, at: [0, 0], share: .5, panes: [{ pane, weight: 1 }] });
    assert.equal(heard.held[0].volume, .5); assert.equal(heard.held[0].open, .4);
    assert.ok(heard.played.length > 40 && heard.played.length < 130, `${heard.played.length} in 20 s at half of 8 a second`);
    for (const { at: [x, y] } of heard.played) assert.ok(x >= 300 && x <= 400 && y >= 10 && y <= 16);
    const before = heard.played.length; for (let i = 0; i < 600; i++) sound.updateState(1 / 60, { amount: 1, at: [0, 0], share: .5, panes: [] });
    assert.equal(heard.played.length, before, 'no window near, no taps');
    sound.updateState(1 / 60, { amount: 1, at: [0, 0], share: 0 }); assert.equal(sound.playing, false);
});
