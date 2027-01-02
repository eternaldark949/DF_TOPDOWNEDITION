// ===== LV0 BASEMENT =====
// Animated lights: a light's `animation` read by the map builder and shown at a moment of the clock and the beat.
import test from 'node:test';
import assert from 'node:assert/strict';
import { animateLight, beatsAt, entityLights, lightAt } from '../index.mjs';
import { declaredLight } from '../../maps/index.mjs';

test('the beat comes from the music when it plays, else from the seconds at the light\'s bpm', () => {
    assert.equal(beatsAt({ time: 3, beat: 17.5 }, 140), 17.5);
    assert.equal(beatsAt({ time: 3, beat: null }, 140), 7);
    assert.equal(beatsAt({ time: 2, beat: null }), 4);
});

test('a beat light jumps on the beat and fades till the next, walking its colours every few beats', () => {
    const a = declaredLight({ radius: 10, animation: { kind: 'beat', base: .5, amount: .5, colors: ['#ff0000', '#00ff00'], every: 2 } }).animation;
    assert.equal(animateLight(a, { clock: { time: 0, beat: 4 } }).k, 1);
    assert.ok(Math.abs(animateLight(a, { clock: { time: 0, beat: 4.5 } }).k - (.5 + .5 * .125)) < 1e-9);
    assert.equal(animateLight(a, { clock: { time: 0, beat: 4 } }).color, '#ff0000');
    assert.equal(animateLight(a, { clock: { time: 0, beat: 6 } }).color, '#00ff00');
});

test('a show light lights its cell by the bar\'s pattern; a sweep turns; an orbit circles and goes dark outside its area', () => {
    const show = declaredLight({ radius: 10, animation: { kind: 'show', centre: [0, 0], cell: 40, patterns: ['checker'] } }).animation;
    const on = animateLight(show, { position: [40, 0], clock: { time: 0, beat: 0 } }), off = animateLight(show, { position: [0, 0], clock: { time: 0, beat: 0 } });
    assert.equal(on.k, 1); assert.ok(off.k < .3);
    const sweep = declaredLight({ length: 300, animation: { kind: 'sweep', rate: 1, swing: .5 } });
    assert.equal(sweep.shape, 'beam'); assert.ok(Math.abs(animateLight(sweep.animation, { clock: { time: Math.PI / 2, beat: null } }).turn - .5) < 1e-9);
    const orbit = declaredLight({ radius: 4, animation: { kind: 'orbit', radius: 100, rate: 0, twinkle: 0, within: [0, -10, 500, 20] } }).animation;
    const o = animateLight(orbit, { position: [0, 0], clock: { time: 0, beat: null } });
    assert.deepEqual(o.offset.map(Math.round), [100, 0]); assert.equal(o.k, 1);
    assert.equal(animateLight({ ...orbit, within: [-500, -500, 10, 10] }, { position: [0, 0], clock: { time: 0, beat: null } }).k, 0);
    assert.throws(() => declaredLight({ radius: 4, animation: { kind: 'show', centre: [0, 0], patterns: ['spin'] } }), /patterns/);
    assert.throws(() => declaredLight({ radius: 4, animation: { kind: 'beat', speed: 2 } }), /Unknown beat/);
});

test('an entity\'s animated light is stamped at its strength and colour; glow stops read look values and alphas', () => {
    const emission = declaredLight({ radius: 50, color: '#ff0000', intensity: 1, glow: .5, glow_stops: [[0, '#ff0000'], [1, 'rgba(0,0,0,0)']], animation: { kind: 'beat', base: .5, amount: .5, colors: ['#00ff00'] } });
    const body = { position: [10, 20], rotation: 0, kind: 'light', data: { emission } };
    const [l] = entityLights(body, { clock: { time: 0, beat: 2.5 } });
    assert.equal(l.still, 'stamp'); assert.equal(l.color, '#00ff00'); assert.equal(l.glow_stops[0][1], '#00ff00');
    assert.ok(Math.abs(l.intensity - (.5 + .5 * .125)) < 1e-9);
    const lamp = { position: [0, 0], rotation: 0, kind: 'prop', data: { lights: [{ position: [0, 0], radius: 100, color: '$lamp', glow: .4, glow_stops: [[0, '$hot'], [.5, '$lamp', .5], [1, '$lamp', 0]] }], look: { values: { lamp: '#ff8800', hot: '#ffffff' } } } };
    assert.deepEqual(entityLights(lamp)[0].glow_stops, [[0, '#ffffff'], [.5, 'rgba(255,136,0,0.5)'], [1, 'rgba(255,136,0,0)']]);
});

test('a ground light keeps its layer and its colour is added as packets, for the floor under whoever stands on it', async () => {
    const { groundLightPackets } = await import('../index.mjs');
    const emission = declaredLight({ size: [36, 36], color: '#ff0000', intensity: 0, glow: .9, ground: -100 });
    const [l] = entityLights({ position: [0, 0], rotation: 0, kind: 'light', data: { emission } });
    assert.equal(l.ground, -100);
    const packets = groundLightPackets([l]);
    assert.ok(packets.length > 0 && packets.every(p => p.blend === 'add'));
});

test('a light\'s reach can be a look value, and lightAt reads how much lights lift the dark at a point', () => {
    const flash = { position: [0, 0], rotation: 0, kind: 'decoration', data: { lights: [{ position: [0, 0], radius: '$radius', intensity: '$fade', color: '$color' }], look: { values: { radius: 120, fade: .5, color: '#ff0000' } } } };
    const [l] = entityLights(flash);
    assert.equal(l.radius, 120); assert.equal(l.intensity, .5); assert.equal(l.color, '#ff0000');
    const lamp = { shape: 'point', position: [0, 0], radius: 100, intensity: 1 };
    assert.equal(lightAt([0, 0], [lamp]), 1, 'full at the middle');
    assert.ok(Math.abs(lightAt([50, 0], [lamp]) - .5) < 1e-9, 'half way out, half (its cut falls straight)');
    assert.equal(lightAt([150, 0], [lamp]), 0, 'past its reach, none');
    assert.equal(lightAt([0, 0], [lamp], { clear: () => false }), 0, 'something stands between');
    assert.equal(lightAt([0, 0], [{ ...lamp, polygon: [[10, -10], [20, -10], [20, 10], [10, 10]] }]), 0, 'outside its shadow outline');
    const beam = { shape: 'beam', position: [0, 0], rotation: 0, length: 400, width: 100, near_width: 10, intensity: 1 };
    assert.ok(lightAt([100, 0], [beam]) > .7 && lightAt([100, 80], [beam]) === 0 && lightAt([-20, 0], [beam]) === 0, 'a beam lights ahead, within its widths');
    assert.ok(Math.abs(lightAt([0, 0], [lamp, beam], { weights: { point: .8, beam: .9 } }) - 1.7) < 1e-9, 'weighted by shape and summed');
    assert.equal(lightAt([0, 0], [{ ...lamp, ground: 0 }]), 0, 'a ground light lifts no dark');
});
