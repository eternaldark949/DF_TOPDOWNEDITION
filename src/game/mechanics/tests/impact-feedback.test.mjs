// Camera shake and vibration in classic's sizes (impact-feedback.mjs): each gun's own shake as it fires, every round's
// landing by who fired it, less the farther it lands, and the strongest pulse at a time.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { impactFeedback, readImpactFeedback } from '../impact-feedback.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const profile = read('combat').resources.impact_feedback, guns = read('weapons').templates;

function fixture(reducedMotion = () => false) {
    const listener = { position: [0, 0] }, shakes = [], rumbles = [];
    const feedback = impactFeedback({
        listener, profile, reducedMotion,
        camera: { shake: packet => shakes.push(packet), clearShake() {} },
        rumble: (ms, strength) => rumbles.push({ ms, strength })
    });
    return { feedback, listener, shakes, rumbles };
}
const px = shake => shake.amplitude;

test("each gun shakes as classic's did when it fires: Sara hardest, Anavia's pistol least", () => {
    const sizes = Object.fromEntries(['sniper_sara', 'sniper_sr86', 'pistol_fpx', 'golden_child', 'rifle_rb98', 'pistol_anavia', 'gatling'].map(id => {
        const { feedback, shakes } = fixture(); feedback.recoil(guns[id].data.shake ?? null); feedback.updateState(1 / 60); return [id, +px(shakes[0]).toFixed(2)];
    }));
    assert.deepEqual(sizes, { sniper_sara: 20, sniper_sr86: 15, pistol_fpx: 10, golden_child: 6, rifle_rb98: 4, pistol_anavia: 3, gatling: 5 });
    const big = fixture(), small = fixture();
    big.feedback.recoil(20); big.feedback.updateState(1 / 60); small.feedback.recoil(3); small.feedback.updateState(1 / 60);
    assert.ok(big.shakes[0].duration > small.shakes[0].duration, 'a bigger shake lasts longer');
    assert.equal(big.rumbles[0].strength, 1, 'and vibrates as hard');
});

test('a round landing shakes by who fired it, less the farther it lands, and nothing past 800', () => {
    const at = (x, options) => { const { feedback, shakes } = fixture(); feedback.landing([x, 0], options); feedback.updateState(1 / 60); return shakes[0] ? +px(shakes[0]).toFixed(2) : 0; };
    assert.equal(at(0, { team: 'hostile' }), 8, "a hostile's round on her: classic's 8");
    assert.equal(at(0, { team: 'player' }), 4);
    assert.equal(at(400, { team: 'hostile' }), 4, 'halfway out, half');
    assert.equal(at(0, { team: 'player', shake: 15 }), 15, "a sniper's round: its own 15");
    assert.equal(at(800, { team: 'hostile' }), 0);
});

test('one pulse at a time, the strongest; a punch on her shakes, a bleed does not', () => {
    const { feedback, listener, shakes, rumbles } = fixture();
    feedback.recoil(3); feedback.landing([0, 0], { team: 'hostile' }); feedback.updateState(1 / 60);
    assert.equal(shakes.length, 1); assert.equal(px(shakes[0]), 8, 'the landing, the bigger');
    feedback.recoil(3); feedback.updateState(1 / 60);
    assert.equal(shakes.length, 1, 'a weaker one does not cut in');
    feedback.updateState(profile.max_seconds);
    feedback.hit({ target: listener, amount: 10, kind: 'blunt', at: [0, 0] }); feedback.updateState(1 / 60);
    assert.equal(px(shakes.at(-1)), profile.hurt);
    const before = rumbles.length;
    feedback.updateState(profile.max_seconds);
    feedback.hit({ target: listener, amount: 1, kind: 'bleed', at: [0, 0] }); feedback.hit({ target: listener, amount: 1, kind: 'shot', at: [0, 0] }); feedback.updateState(1 / 60);
    assert.equal(rumbles.length, before, 'a bleed, and a round (its landing shakes instead), add nothing here');
    assert.throws(() => readImpactFeedback({ ...profile, landing: { player: 4 } }), /Invalid/);
});

test('reduced motion keeps the vibration, and clearing ends the pulse', () => {
    const { feedback, shakes, rumbles } = fixture(() => true);
    feedback.recoil(10); feedback.updateState(1 / 60);
    assert.equal(shakes.length, 0);
    assert.equal(rumbles[0].strength, .5);
    feedback.clear();
    assert.deepEqual(rumbles[1], { ms: 0, strength: 0 });
});

test('a crit near her shakes, fading with distance', () => {
    const { feedback, shakes } = fixture();
    feedback.hit({ target: {}, amount: 5, kind: 'shot', at: [400, 0], crit: true }); feedback.updateState(1 / 60);
    assert.equal(+px(shakes[0]).toFixed(2), 1.5);
});
