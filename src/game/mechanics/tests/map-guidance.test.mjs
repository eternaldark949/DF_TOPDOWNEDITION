import test from 'node:test';
import assert from 'node:assert/strict';
import { mapGuidance } from '../map-guidance.mjs';

test('guidance keeps a pin across levels and hands it to the planner for the current travel mode', () => {
    const maps = [
        { id: 'home', label: 'Home', size: [400, 400], rooms: { hall: { x: 0, y: 0, w: 100, h: 400 } },
            triggers: [{ role: 'transition', x: 20, y: 300, w: 40, h: 40, data: { target: 'city', label: 'Exit to City' } }] },
        { id: 'city', label: 'City', size: [2000, 2000], streets: {} }
    ];
    const trace = [], saves = {};
    const plan = mode => ({ from = [20, 20], to }) => { trace.push(mode); return { points: [from, to], length: 100 }; };
    const engine = {
        directory: { assets: { getResource: qualified => maps.find(map => qualified === map.id + ':map') } },
        basement: { physics: { navigation: { findPath: plan('foot'), roads: { findRoute: ({ profile, ...args }) => plan(profile)(args) } } } },
        saves: { section: (_name, methods) => Object.assign(saves, methods), on() {} },
        registerSystem(_name, system) { this.guidance = system; }
    };
    let mode = 'foot', body = { position: [20, 20] };
    const guidance = mapGuidance({ engine, maps, traveller: () => ({ mode, body }) });
    const enter = level_id => engine.guidance.levelEntered(null, { level_id });
    const step = () => engine.guidance.afterPhysics(null, 1);
    enter('home');
    assert.deepEqual(guidance.rooms('home'), ['hall']);
    assert.equal(guidance.isCharted('home', [200, 200]), false);
    assert.equal(guidance.setPin('city', [900, 800], 'Cafe'), true);
    step();
    assert.equal(guidance.guide.exit.label, 'Exit to City');
    assert.deepEqual(guidance.guide.at, [40, 320]);
    engine.guidance.levelLeaving();
    enter('city');
    mode = 'car';
    step();
    assert.equal(guidance.pin.label, 'Cafe');
    assert.deepEqual(guidance.guide.at, [900, 800]);
    assert.deepEqual(trace, ['foot', 'car']);
    const saved = structuredClone(saves.capture());
    guidance.clearPin();
    saves.check(saved);
    saves.restore(saved);
    mode = 'foot';
    body = { position: [900, 800] };
    step();
    assert.equal(guidance.guide.status, 'arrived');
});

test('on a street map a far pin the roads cannot reach is a bearing, without a field search', () => {
    const maps = [{ id: 'city', label: 'City', size: [9000, 9000], streets: {} }];
    const trace = [];
    const engine = {
        directory: { assets: { getResource: qualified => maps.find(map => qualified === map.id + ':map') } },
        basement: { physics: { navigation: {
            findPath: ({ to }) => { trace.push('field'); return { points: [[20, 20], to], length: 1 }; },
            roads: { findRoute: () => { trace.push('roads'); return null; } }
        } } },
        saves: { section() {}, on() {} },
        registerSystem(_name, system) { this.guidance = system; }
    };
    const body = { position: [20, 20] };
    const guidance = mapGuidance({ engine, maps, traveller: () => ({ mode: 'foot', body }) });
    engine.guidance.levelEntered(null, { level_id: 'city' });
    guidance.setPin('city', [8000, 8000]);
    engine.guidance.afterPhysics(null, 1);
    assert.deepEqual(trace, ['roads', 'roads'], 'asked close by, then a building\'s depth further');
    assert.equal(guidance.guide.status, 'bearing');
    assert.ok(guidance.guide.approximate);
    guidance.setPin('city', [400, 300]);
    engine.guidance.afterPhysics(null, 1);
    assert.deepEqual(trace, ['roads', 'roads', 'field'], 'a near pin still gets the field\'s route');
});

test('a door that leads two ways guides either way', () => {
    const maps = [
        { id: 'home', label: 'Home', size: [400, 400], triggers: [{ role: 'transition', x: 20, y: 300, w: 40, h: 40, data: { target: 'lobby', label: 'Down to Lobby', also: { target: 'city', label: 'Exit to City' } } }] },
        { id: 'lobby', label: 'Lobby', size: [400, 400], triggers: [{ role: 'transition', x: 0, y: 0, w: 40, h: 40, data: { target: 'home', label: 'Lift' } }] },
        { id: 'city', label: 'City', size: [2000, 2000], streets: {} }
    ];
    const engine = { directory: { assets: { getResource: qualified => maps.find(map => qualified === map.id + ':map') } }, basement: { physics: { navigation: { findPath: ({ from = [20, 20], to }) => ({ points: [from, to], length: 100 }) } } },
        saves: { section() {}, on() {} }, registerSystem(_name, system) { this.guidance = system; } };
    const guidance = mapGuidance({ engine, maps, traveller: () => ({ mode: 'foot', body: { position: [20, 20] } }) });
    engine.guidance.levelEntered(null, { level_id: 'home' });
    for (const [map, label] of [['city', 'Exit to City'], ['lobby', 'Down to Lobby']]) { assert.ok(guidance.setPin(map, [100, 100], 'There')); engine.guidance.afterPhysics(null, 1); assert.equal(guidance.guide.exit.label, label); }
});
