// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { worldWeather, readWorldWeather, WORLD_WEATHER } from '../index.mjs';

const RECORD = { states: { clear: {}, rain: { particles: [{ system: 'weather:rain', area: 'view' }] }, snow: { particles: [{ system: { density: 4, look: { shape: 'dot' } }, area: 'view' }] } },
    start: { state: 'rain', intensity: 'normal' }, fade: 4 };

test('a weather record is read, and what it does not know is refused', () => {
    const r = readWorldWeather(RECORD);
    assert.deepEqual(Object.keys(r.states), ['clear', 'rain', 'snow']); assert.equal(r.intensities.hellish, 3, 'the Python four by default');
    assert.equal(WORLD_WEATHER.start.state, 'clear');
    assert.throws(() => readWorldWeather({ storms: 1 }), /unknown field storms/);
    assert.throws(() => readWorldWeather({ ...RECORD, start: { state: 'hail' } }), /start/);
    assert.throws(() => readWorldWeather({ states: { rain: { particles: [{ system: 3 }] } }, start: { state: 'rain' } }), /system/);
    assert.throws(() => readWorldWeather({ ...RECORD, intensities: { normal: -1 } }), /intensities/);
});

test('changing the weather fades the old state out and the new one in, and the intensity across', () => {
    const w = new worldWeather(RECORD), changes = [];
    w.on('change', c => changes.push(`${c.previous.state}/${c.previous.intensity}>${c.state}/${c.intensity}`));
    assert.deepEqual(w.amounts(), { clear: 0, rain: 1, snow: 0 });
    w.set('snow', 'hellish'); assert.equal(w.state, 'snow'); assert.ok(w.changing);
    w.updateState(2); assert.ok(Math.abs(w.amount('rain') - .5 * 2) < 1e-9, 'half gone, at a scale halfway to hellish'); assert.ok(Math.abs(w.amount('snow') - .5 * 2) < 1e-9);
    w.updateState(2); assert.deepEqual(w.amounts(), { clear: 0, rain: 0, snow: 3 }); assert.equal(w.changing, false);
    w.set('clear', 'light', { fade: 0 }); assert.deepEqual(w.amounts(), { clear: .35, rain: 0, snow: 0 }, 'a fade of 0 changes at once');
    w.set('clear', 'light'); assert.deepEqual(changes, ['rain/normal>snow/hellish', 'snow/hellish>clear/light'], 'told of changes only');
    assert.throws(() => w.set('hail'), /Unknown weather: hail/); assert.throws(() => w.set('rain', 'biblical'), /intensity/);
    const saved = w.save(); w.set('rain', 'heavy', { fade: 0 }); w.restore(saved); assert.deepEqual(w.save(), { state: 'clear', intensity: 'light' }); assert.equal(w.changing, false);
});

test('setting the weather it already is, at once, keeps its amounts', () => {
    const w = new worldWeather({ states: { clear: {}, rain: {} } });
    w.set('rain', undefined, { fade: 0 }); w.restore(w.save());
    assert.ok(Number.isFinite(w.amount('rain')) && w.amount('rain') > 0);
});

test('a cover builds while its weather lasts, faster as it falls harder, goes once it stops, and is saved', () => {
    const w = new worldWeather({ states: { clear: {}, snow: { cover: { build: 100, fade: 50, tops: 'weather:snow_tops' } } }, start: { state: 'snow' } });
    assert.equal(w.cover('snow'), 0); assert.equal(w.cover('clear'), 0, 'a state without a cover has none');
    w.updateState(25); assert.ok(Math.abs(w.cover('snow') - .25) < 1e-9, 'a quarter of the way in a quarter of its build');
    assert.deepEqual(w.covers(), { cover: { snow: w.cover('snow') }, tops: { snow: { cover: 'weather:snow_tops', above: 50 } } });
    w.set('snow', 'heavy', { fade: 0 }); const before = w.cover('snow'); w.updateState(10);
    assert.ok(Math.abs(w.cover('snow') - before - .1 * w.amount('snow')) < 1e-9, 'heavier snow settles faster');
    w.updateState(1000); assert.equal(w.cover('snow'), 1, 'never more than whole');
    const saved = w.save(); assert.deepEqual(saved.cover, { snow: 1 });
    w.set('clear', undefined, { fade: 0 }); w.updateState(25); assert.ok(Math.abs(w.cover('snow') - .5) < 1e-9, 'it goes over its fade once it stops');
    w.updateState(100); assert.deepEqual(w.covers(), { cover: {}, tops: {} });
    w.restore(saved); assert.equal(w.cover('snow'), 1, 'a save puts its cover back');
    w.restore({ state: 'clear' }); assert.equal(w.cover('snow'), 0, 'a save without cover leaves none');
    w.setCover('snow', .4); assert.equal(w.cover('snow'), .4);
    assert.throws(() => w.setCover('clear', .5), /leaves no cover/); assert.throws(() => w.setCover('snow', 2), /0 to 1/);
    assert.throws(() => readWorldWeather({ states: { snow: { cover: { build: 0, fade: 5 } } }, start: { state: 'snow' } }), /build/);
    assert.equal(new worldWeather(RECORD).save().cover, undefined, 'a weather without covers saves as it did');
});

test('the ground is as wet as the wettest of what the weather has left', () => {
    const weather = new worldWeather({ states: { clear: {}, rain: { cover: { build: 10, fade: 10, wet: .8 } }, snow: { cover: { build: 10, fade: 10 } } } });
    assert.equal(weather.wetness(), 0); weather.setCover('snow', 1); assert.equal(weather.wetness(), 0, 'snow is not wet'); weather.setCover('rain', .5); assert.equal(weather.wetness(), .4);
    assert.throws(() => new worldWeather({ states: { clear: {}, rain: { cover: { build: 1, fade: 1, wet: 2 } } } }), /wet is 0/);
});
