// A round from a gun held off its owner's line still meets what is aimed at (muzzle-line.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { muzzleLine } from '../muzzle-line.mjs';

/** How far the round passes from a target `gap` along `angle` from [100, 50], with the muzzle `ahead` and `side` off. */
function miss(angle, gap, ahead, side) {
    const from = [100, 50], c = Math.cos(angle), s = Math.sin(angle), at = [from[0] + c * gap, from[1] + s * gap];
    const [p, a] = muzzleLine(from, angle, [from[0] + c * ahead - s * side, from[1] + s * ahead + c * side], () => gap), dx = at[0] - p[0], dy = at[1] - p[1];
    assert.ok(dx * Math.cos(a) + dy * Math.sin(a) > 0, `the target is in front of the round at ${gap}`);
    return Math.abs(dy * Math.cos(a) - dx * Math.sin(a));
}
test('a rifle at the hip (14 units off her line) and the gatling meet a target at every range, whichever way she aims', () => {
    for (const side of [14.3, -14.3, 10]) for (const angle of [0, 1.1, -2.7, Math.PI]) for (const gap of [30, 35, 60, 160, 400]) assert.ok(miss(angle, gap, 34, side) < .001, `${side} off, ${gap} away`);
});
test('a gun on her line is left as it is', () => {
    assert.deepEqual(muzzleLine([0, 0], 0, [30, 3], () => assert.fail('asked for nothing')), [[30, 3], 0]);
});
