// ===== LV2 DIRECTORY =====
// The registry, and the Basement using it as its data source (moved from the physics tests when the
// registry moved into the Directory).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { physicsSystem, gameEntity } from '../../basement/physics/index.mjs';
import { assetLibrary, filmGrainOf, screenStylesOf, validateLibrary } from '../index.mjs';

const definition = () => ({ library_id: 'test', resources: { image: { kind: 'image', url: 'hero.png' } }, templates: {
    actor: { kind: 'character', collision_shape: { shape_type: 'circle', radius: 3 }, mass: 10, movement: { max_speed: 60 }, assets: { portrait: 'image' }, data: { health: 100, inventory: [] } },
    guard: { extends: 'actor', name: 'Guard', tags: ['guard'], movement: { acceleration: 200 }, data: { health: 80 } },
    car: { kind: 'vehicle', mass: 1000 },
} });
const library = () => new assetLibrary({ libraries: [definition()] });
const step = p => p.updateState();

test('template inheritance merges object fields, replaces arrays and never mutates shared definitions', () => {
    const assets = library(), p = new physicsSystem({ asset_library: assets });
    const a = p.createEntity({ kind: 'character',  template: 'test:guard', position: [10, 0], movement: { braking: 300 }, data: { inventory: ['key'] } });
    const b = p.createEntity({ kind: 'character',  template: 'test:guard', position: [20, 0] });
    assert.equal(a.body.getState().mass, 10); assert.equal(a.motor.config.max_speed, 60); assert.equal(a.motor.config.acceleration, 200);
    assert.equal(a.motor.config.braking, 300); assert.deepEqual(a.tags, ['guard']); assert.equal(a.data.health, 80);
    assert.deepEqual(a.data.inventory, ['key']); assert.deepEqual(b.data.inventory, []); assert.throws(() => assets.getTemplate('test:guard').mass = 0);
    assert.equal(a.getAsset('portrait'), assets.getResource('test:image'));
});
test('asset binding changes validate resources and remain immutable', () => {
    const p = new physicsSystem({ asset_library: library() }), a = p.createEntity({ kind: 'character',  template: 'test:actor' });
    assert.throws(() => a.setAsset('portrait', 'missing')); assert.throws(() => a.assets.portrait = 'missing');
    a.setAsset('icon', 'test:image'); assert.equal(a.getAsset('icon').url, 'hero.png');
    a.updateBody({ name: 'Renamed', tags: ['updated'] }); assert.equal(a.name, 'Renamed'); assert.deepEqual(a.tags, ['updated']);
});
test('invalid/cyclic libraries fail atomically with no partial resources or templates', () => {
    const a = library(), before = a.listTemplates();
    assert.throws(() => a.registerLibrary({ library_id: 'bad', resources: { okay: { kind: 'image' } }, templates: { a: { extends: 'b' }, b: { extends: 'a' } } }));
    assert.deepEqual(a.listTemplates(), before); assert.throws(() => a.getResource('bad:okay'));
    assert.throws(() => a.registerLibrary({ library_id: 'missing', templates: { one: { kind: 'entity', assets: { image: 'nothing' } } } }));
    assert.throws(() => a.registerLibrary(JSON.parse('{"library_id":"unsafe","templates":{"a":{"kind":"entity","__proto__":{}}}}')));
});
test('unknown/mismatched entity templates fail before allocating bodies', () => {
    const p = new physicsSystem({ asset_library: library() });
    assert.throws(() => p.createEntity({ template: 'missing' })); assert.throws(() => p.createEntity({ kind: 'hover', template: 'test:car' }), /Unknown kind/);
    assert.equal(p.getStatistics().bodies, 0);
});
test('save/load restores kind, parts, properties and motor ownership', () => {
    const p = new physicsSystem({ asset_library: library() });
    const a = p.createEntity({ template: 'test:guard' }), statue = p.createEntity({ template: 'test:guard', position: [0, 200], motor: null, awareness: false });
    a.set('health', 79); a.motor.setMovement([1, 0]); step(p);
    const saved = p.savePhysicsState(); p.loadPhysicsState(saved); const restored = p.elements.fetchEntity(a.entity_id), still = p.elements.fetchEntity(statue.entity_id);
    assert.equal(Object.getPrototypeOf(restored), gameEntity.prototype); assert.equal(restored.kind, 'character'); assert.equal(restored.get('health'), 79);
    assert.equal(restored.motor.body, p.fetchBody(restored.body_id)); assert.ok(restored.awareness); assert.equal(a.destroyed, true);
    assert.equal(still.motor, null); assert.equal(still.awareness, null);
    step(p); assert.ok(restored.position[0] > 0);
});
test('missing saved templates fail before replacing the destination world', () => {
    const source = new physicsSystem({ asset_library: library() }); source.createEntity({ kind: 'character',  template: 'test:guard' });
    const destination = new physicsSystem(), existing = destination.createEntity();
    assert.throws(() => destination.loadPhysicsState(source.savePhysicsState())); assert.equal(existing.destroyed, false); assert.equal(destination.elements.fetchEntity(existing.entity_id), existing);
});
test('plain JSON libraries from another realm are accepted while class instances remain rejected',()=>{
 const data=vm.runInNewContext('({library_id:"foreign",templates:{prop:{kind:"prop",mass:1}}})');assert.ok(new assetLibrary({libraries:[data]}));
 assert.throws(()=>new assetLibrary({libraries:[{library_id:'bad',resources:{date:{kind:'bad',data:new Date()}}}]}),/plain JSON/);
});

test('a library writes lengths in metres or centimetres and the registry holds world units', async () => {
    const { metres, centimetres } = await import('../../basement/units/index.mjs'), { createEngineRegistry } = await import('../index.mjs');
    const assets = createEngineRegistry({ libraries: [{ library_id: 'yard', resources: { lamp: { kind: 'drawing', steps: [{ shape: 'circle', radius: '24 cm', solid: true }] } },
        templates: { post: { kind: 'static', collision_shape: { shape_type: 'box', dimensions: ['30 cm', '3 m'] }, data: { label: 'tall 3 m' } } } }] });
    assert.equal(assets.getResource('yard:lamp').steps[0].radius, centimetres(24));
    assert.deepEqual(assets.getTemplate('yard:post').collision_shape.dimensions, [centimetres(30), metres(3)]);
    assert.equal(assets.getTemplate('yard:post').data.label, 'tall 3 m');
    const p = new physicsSystem({ asset_library: assets }), post = p.createEntity({ template: 'yard:post' });
    assert.deepEqual(post.collision_shape.dimensions, [15, 150]);
});

test('a library\'s film grain is read for ui.setGrain, checked as a library is, and there is none without one', () => {
    const grain = new assetLibrary({ libraries: [{ library_id: 'look', resources: { grain: { kind: 'film_grain', amount: .2, fps: 12 } } }] });
    assert.deepEqual(filmGrainOf(grain), { amount: .2, fps: 12 });
    assert.equal(filmGrainOf(library()), null);
    assert.throws(() => validateLibrary({ library_id: 'bad', resources: { grain: { kind: 'film_grain', amount: 2 } } }), /amount/);
    assert.throws(() => validateLibrary({ library_id: 'bad', resources: { grain: { kind: 'film_grain', speed: 2 } } }), /Unknown/);
});

test('a library\'s screen styles are read for ui.addStyles, in order, and checked as a library is', () => {
    const looks = new assetLibrary({ libraries: [{ library_id: 'look', resources: { frame: { kind: 'screen_style', css: '.frame {}' }, more: { kind: 'screen_style', css: ['.a {}', '.b {}'] } } }] });
    assert.deepEqual(screenStylesOf(looks), [{ css: '.frame {}' }, { css: ['.a {}', '.b {}'] }]);
    assert.deepEqual(screenStylesOf(library()), []);
    assert.throws(() => validateLibrary({ library_id: 'bad', resources: { s: { kind: 'screen_style', css: [] } } }), /css/);
    assert.throws(() => validateLibrary({ library_id: 'bad', resources: { s: { kind: 'screen_style', css: '.a {}', name: 'x' } } }), /unknown screen_style field/);
});

test('a resource extends another, and a part written once is used anywhere with its own fields over it', () => {
    const assets = new assetLibrary({ libraries: [{ library_id: 'kin', resources: {
        pool: { kind: 'part', shape: 'point', radius: 500, cut: [[0, 1], [1, 0]], height: 200 },
        bulb: { kind: 'part', use: 'pool', radius: 3 },
        foe: { kind: 'enemy', health: 40, team: 'hostile', senses: { range: 300, fov: 1 }, looks: [{ shirt: 'red' }] },
        alpha: { extends: 'foe', health: 130, senses: { range: 520 } },
        boss: { extends: 'alpha', boss: true, lights: [{ use: 'pool', height: 255 }, { use: 'bulb', position: [0, 30] }] }
    }, templates: { lamp: { kind: 'static', lights: [{ use: 'pool' }], data: { glow: { use: 'bulb', radius: 4 } } }, tall: { extends: 'lamp', lights: [{ use: 'pool', height: 300 }] } } }] });
    assert.deepEqual(assets.getResource('kin:alpha'), { kind: 'enemy', health: 130, team: 'hostile', senses: { range: 520, fov: 1 }, looks: [{ shirt: 'red' }] });
    const boss = assets.getResource('kin:boss');
    assert.equal(boss.kind, 'enemy'); assert.equal(boss.boss, true); assert.equal(boss.senses.range, 520);
    assert.deepEqual(boss.lights, [{ shape: 'point', radius: 500, cut: [[0, 1], [1, 0]], height: 255 }, { shape: 'point', radius: 3, cut: [[0, 1], [1, 0]], height: 200, position: [0, 30] }]);
    assert.deepEqual(assets.getTemplate('kin:lamp').lights, [{ shape: 'point', radius: 500, cut: [[0, 1], [1, 0]], height: 200 }]);
    assert.equal(assets.getTemplate('kin:lamp').data.glow.radius, 4);
    assert.equal(assets.getTemplate('kin:tall').lights[0].height, 300);
    assert.ok(Object.isFrozen(boss.lights[0]));
    // a part is a `part`; a missing parent, a missing part and a cycle refuse the whole library
    const refused = resources => assert.throws(() => new assetLibrary({ libraries: [{ library_id: 'bad', resources }] }));
    refused({ a: { kind: 'enemy' }, b: { kind: 'enemy', x: { use: 'a' } } });
    refused({ b: { extends: 'missing' } });
    refused({ b: { kind: 'enemy', x: { use: 'missing' } } });
    refused({ a: { extends: 'b' }, b: { extends: 'a' } });
    refused({ a: { kind: 'part', use: 'a' } });
});
