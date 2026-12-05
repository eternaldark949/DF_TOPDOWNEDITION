// ===== LV2 DIRECTORY =====
// The body and body_build structures: a humanoid's proportions and what changes them, checked when registered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngineRegistry, validateBody, validateBodyBuild, STRUCTURES } from '../index.mjs';

test('the engine holds three bodies and five builds, every one well formed', () => {
    const registry = createEngineRegistry();
    assert.ok(STRUCTURES.body && STRUCTURES.body_build);
    assert.deepEqual(registry.listResources({ kind: 'body' }).sort(), ['engine:body_androgynous', 'engine:body_female', 'engine:body_male']);
    assert.equal(registry.listResources({ kind: 'body_build' }).length, 5);
    const her = registry.getResource('engine:body_female');
    assert.equal(her.shoulder, 10.5); assert.deepEqual(her.bust, { x: 5, y: 4.7, radius: 5.3, forward: 4.4, cleavage: 2.6 });
    assert.equal(registry.getResource('engine:body_male').bust, null);
});

test('a malformed body or build is refused when its library is registered', () => {
    const body = createEngineRegistry().getResource('engine:body_female');
    const bad = {
        no_shoulder: { ...body, shoulder: undefined },
        flat: { ...body, chest: 0 },
        short_limb: { ...body, thigh: [4, 4] },
        belly_out: { ...body, calf_belly: 1.5 },
        backwards: { ...body, chest_front: -9 },
        odd_bust: { ...body, bust: { x: 1, y: 1 } },
        extra: { ...body, tail: 3 }
    };
    for (const [id, record] of Object.entries(bad)) assert.throws(() => createEngineRegistry({ libraries: [{ library_id: 'shapes', resources: { [id]: record } }] }), new RegExp(`shapes:${id}`), id);
    assert.throws(() => validateBodyBuild({ kind: 'body_build', scale: { tail: 2 } }), /body number/);
    assert.throws(() => validateBodyBuild({ kind: 'body_build', width: 0 }), /width/);
    const female = createEngineRegistry().getResource('engine:body_female');
    assert.doesNotThrow(() => validateBody({ ...female, walk: { pelvis_turn: .1 } }));
    assert.throws(() => validateBody({ ...female, walk: { pelvis_turn: -.1 } }), /walk/);
    assert.throws(() => validateBody({ ...female, walk: { strut: 1 } }), /walk/);
    assert.throws(() => validateBodyBuild({ kind: 'body_build', scale: { thigh: 2 } }), /body number/, 'limb radii are not scaled by a build');
    assert.ok(validateBody(body) && validateBodyBuild({ kind: 'body_build', head: 1.1, scale: { hip_width: 1.2 } }));
});
