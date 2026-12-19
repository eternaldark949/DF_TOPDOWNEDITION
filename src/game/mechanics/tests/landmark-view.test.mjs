// The camera draws back near a landmark: each building's `camera_out` is checked, and its pull is whole within
// `reach`, none past `reach + fade` and smooth between.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readCameraOut, pullAt } from '../landmark-view.mjs';

const dir = new URL('../../data/libraries/', import.meta.url);

test('every camera_out in the game data reads', () => {
    let seen = 0;
    for (const name of readdirSync(dir).filter(n => n.endsWith('.json'))) {
        const lib = JSON.parse(readFileSync(new URL(name, dir), 'utf8'));
        for (const [id, t] of Object.entries(lib.templates ?? {})) if (t.data?.camera_out) { readCameraOut(t.data.camera_out, `${name}:${id}`); seen++; }
    }
    assert.ok(seen >= 1);
});

test('a pull is whole within reach, gone past fade, smooth between', () => {
    const b = { zoom: .5, reach: 100, fade: 100 };
    assert.equal(pullAt(b, 0), 1); assert.equal(pullAt(b, 100), 1);
    assert.equal(pullAt(b, 200), 0); assert.equal(pullAt(b, 500), 0);
    assert.equal(pullAt(b, 150), .5);
    assert.ok(pullAt(b, 120) > pullAt(b, 180));
    assert.throws(() => readCameraOut({ zoom: 0, reach: 1, fade: 1 }));
    assert.throws(() => readCameraOut({ zoom: .5, reach: 1 }));
});
