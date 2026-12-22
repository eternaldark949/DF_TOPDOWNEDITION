import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impactFeedback } from '../impact-feedback.mjs';

const { resources: { impact_feedback: profile } } = JSON.parse(readFileSync(new URL('../../data/libraries/combat.json', import.meta.url), 'utf8'));

function fixture(reducedMotion = () => false) {
    const listener = { position: [0, 0] }, shakes = [], rumbles = [];
    const feedback = impactFeedback({
        listener, profile, reducedMotion,
        camera: { shake: packet => shakes.push(packet), clearShake() {} },
        rumble: (ms, strength) => rumbles.push({ ms, strength })
    });
    return { feedback, listener, shakes, rumbles };
}

test('distance drives both outputs and direct hits take priority over external impacts', () => {
    const { feedback, listener, shakes, rumbles } = fixture();
    feedback.surface([profile.reach, 0]);
    feedback.updateState(1 / 60);
    assert.equal(rumbles.length, 0);
    feedback.surface([profile.reach / 2, 0]);
    feedback.updateState(1 / 60);
    assert.equal(rumbles[0].strength, profile.surface / 4);
    assert.equal(shakes[0].amplitude, profile.amplitude * rumbles[0].strength);
    assert.equal(shakes[0].duration * 1000, rumbles[0].ms);
    feedback.burst([0, 0]);
    feedback.hit({ target: listener, amount: 1, kind: 'shot', at: listener.position });
    feedback.updateState(1 / 60);
    assert.equal(rumbles[1].strength, 1);
    feedback.recoil(3);
    feedback.updateState(1 / 60);
    assert.equal(rumbles.length, 2);
    feedback.hit({ target: listener, amount: 1, kind: 'bleed', at: listener.position });
    feedback.updateState(profile.max_seconds);
    assert.equal(rumbles.length, 2);
});

test('reduced motion preserves vibration and clearing ends the active pulse', () => {
    const { feedback, shakes, rumbles } = fixture(() => true);
    feedback.recoil(3);
    feedback.updateState(1 / 60);
    assert.equal(shakes.length, 0);
    assert.equal(rumbles[0].strength, profile.recoil);
    feedback.clear();
    assert.deepEqual(rumbles[1], { ms: 0, strength: 0 });
});

test('a crit near her shakes harder than the same hit without one', () => {
    const plain = fixture(), crit = fixture();
    plain.feedback.hit({ target: {}, amount: 5, kind: 'shot', at: [20, 0] }); plain.feedback.updateState(1 / 60);
    crit.feedback.hit({ target: {}, amount: 5, kind: 'shot', at: [20, 0], crit: true }); crit.feedback.updateState(1 / 60);
    assert.ok(crit.rumbles[0].strength > plain.rumbles[0].strength, `${crit.rumbles[0].strength} over ${plain.rumbles[0].strength}`);
    assert.ok(crit.rumbles[0].strength >= profile.crit * (1 - 20 / profile.reach) ** 2 - 1e-9, 'at least the crit');
});
