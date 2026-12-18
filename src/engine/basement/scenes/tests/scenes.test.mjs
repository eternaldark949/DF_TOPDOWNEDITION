// ===== LV0 BASEMENT =====
// Scenes: steps as data, played on the game's clock; verbs by name; skip leaves the end state; flags kept for saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sceneSystem, storyFlags, readScene, sceneVerbs } from '../index.mjs';

const STEP = 1 / 60;
const run = (scenes, seconds) => { for (let t = 0; t < seconds - 1e-9; t += STEP) scenes.updateState(STEP); };
/** A verb that takes `seconds` and records when it starts and ends. */
function timed(log) {
    return (step, ctx) => {
        let left = ctx.instant ? 0 : (step.seconds ?? 1);
        log.push(`${step.say ?? step.move}${ctx.instant ? '!' : ''}`);
        return { done: () => left <= 1e-9, updateState(s) { left -= s; }, finish() { left = 0; } };
    };
}

test('steps run in order, each waiting on its verb, on the clock the player is stepped by', () => {
    const scenes = new sceneSystem(), log = [];
    scenes.defineVerb('say', timed(log));
    scenes.define('intro', { steps: [{ say: 'a', seconds: .5 }, { wait: .25 }, { say: 'b', seconds: .5 }, { set: { met: true } }] });
    assert.ok(scenes.play('intro'));
    assert.equal(scenes.playing, 'intro');
    run(scenes, .4); assert.deepEqual(log, ['a']);
    run(scenes, .5); assert.deepEqual(log, ['a', 'b'], 'b starts after a and the wait');
    run(scenes, .5);
    assert.equal(scenes.playing, null); assert.equal(scenes.flags.get('met'), true); assert.equal(scenes.flags.is('seen.intro'), true);
    assert.equal(scenes.play('intro'), true, 'played by hand a scene plays again');
});

test('together runs tracks side by side; background goes on without waiting and is finished at the end', () => {
    const scenes = new sceneSystem(), log = [];
    scenes.defineVerbs({ say: timed(log), move: timed(log) });
    scenes.define('two', { steps: [
        { move: 'slow', seconds: 5, background: true },
        { together: [{ move: 'x', seconds: .5 }, [{ say: 'y', seconds: .2 }, { say: 'z', seconds: .2 }]] },
        { say: 'after', seconds: .1 }
    ] });
    scenes.play('two'); scenes.updateState(STEP);
    assert.deepEqual(log, ['slow', 'x', 'y']);
    run(scenes, .3); assert.deepEqual(log, ['slow', 'x', 'y', 'z']);
    run(scenes, .3); assert.ok(log.includes('after'), 'after waits for both tracks');
    run(scenes, .2); assert.equal(scenes.playing, null, 'the scene ends without waiting for the background');
});

test('branches, flags, counters, labels and conditions', () => {
    const flags = new storyFlags(), scenes = new sceneSystem({ flags }), log = [];
    scenes.defineVerb('say', (step) => { log.push(step.say); });
    scenes.define('loop', { steps: [
        { label: 'top' },
        { add: { knocks: 1 } },
        { say: 'knock' },
        { if: { flag: 'knocks', below: 3 }, then: [{ go: 'top' }] },
        { if: { all: ['!angry', { flag: 'knocks', at_least: 3 }] }, then: [{ say: 'come in' }], else: [{ say: 'go away' }] },
        { say: 'never', when: 'angry' }
    ] });
    scenes.play('loop'); scenes.updateState(STEP);
    assert.deepEqual(log, ['knock', 'knock', 'knock', 'come in']);
    assert.equal(flags.get('knocks'), 3);
});

test('a choice waits on the game\'s choose verb and plays the picked option', () => {
    const scenes = new sceneSystem(); let pick = null, shown = null;
    scenes.defineVerb('choose', (step) => { shown = step.choose; return { done: () => pick !== null, get value() { return pick; } }; });
    scenes.define('pact', { steps: [
        { choose: [{ text: 'Yes', then: [{ set: { favour: 2 } }] }, { text: 'Secret', when: 'knows', then: [] }, { text: 'No', then: [{ set: { favour: 1 } }] }] },
        { set: { asked: true } }
    ] });
    scenes.play('pact'); run(scenes, .5);
    assert.deepEqual(shown, ['Yes', 'No'], 'an option whose when fails is not offered');
    assert.equal(scenes.playing, 'pact');
    pick = 1; scenes.updateState(STEP);
    assert.equal(scenes.flags.get('favour'), 1); assert.equal(scenes.flags.get('asked'), true); assert.equal(scenes.playing, null);
});

test('skip runs the rest at once, every verb told to be instant, and stops at a choice', () => {
    const scenes = new sceneSystem(), log = []; let pick = null;
    scenes.defineVerbs({ say: timed(log), move: timed(log), choose: (step, ctx) => { log.push(`choose${ctx.instant ? '!' : ''}`); return { done: () => pick !== null, get value() { return pick; } }; } });
    scenes.define('long', { steps: [
        { say: 'a', seconds: 3 }, { move: 'b', seconds: 3, background: true }, { wait: 10 }, { say: 'c', seconds: 3 },
        { choose: [{ text: 'x', then: [{ say: 'd', seconds: 2 }] }] }, { say: 'e', seconds: 1 }
    ] });
    scenes.play('long'); run(scenes, 1);
    assert.ok(scenes.skip());
    assert.deepEqual(log, ['a', 'b!', 'c!', 'choose'], 'a is finished, the rest runs instantly, and the choice is offered as usual');
    pick = 0; scenes.updateState(STEP);
    assert.deepEqual(log.slice(4), ['d'], 'after the choice the scene plays on at its own pace');
    assert.ok(scenes.skip()); assert.deepEqual(log.slice(5), ['e!']);
    assert.equal(scenes.playing, null);
    let loaded = false; log.length = 0;
    scenes.defineVerb('map', () => ({ done: () => loaded, must_wait: true }));
    scenes.define('travels', { steps: [{ say: 'a', seconds: 3 }, { map: 'x' }, { say: 'b', seconds: 3 }] });
    scenes.play('travels'); scenes.skip();
    assert.deepEqual(log, ['a!'], 'a skip waits for what cannot be hurried');
    loaded = true; scenes.updateState(STEP); assert.deepEqual(log, ['a!', 'b!']); assert.equal(scenes.playing, null);
    scenes.define('locked', { skippable: false, steps: [{ wait: 1 }] }); scenes.play('locked'); assert.equal(scenes.skip(), false);
});

test('a scene with start_when starts by itself once; jump readies the world through the game\'s setup first', () => {
    const scenes = new sceneSystem({ trigger_every: .1 }); let here = false, ready = false, setups = [];
    scenes.defineCondition('at', c => here && c.at === 'bar');
    scenes.setSetup((setup) => { setups.push(setup.map); return { done: () => ready }; });
    scenes.defineVerb('say', () => {});
    scenes.define('bar_talk', { start_when: { at: 'bar' }, setup: { map: 'club', flags: { inside: true } }, steps: [{ say: 'hi' }] });
    run(scenes, .5); assert.equal(scenes.playing, null);
    here = true; run(scenes, .2);
    assert.equal(scenes.flags.is('seen.bar_talk'), true, 'it played where she was, without its setup'); assert.deepEqual(setups, []);
    run(scenes, .5); assert.equal(scenes.playing, null, 'once: it does not start again');
    scenes.play('bar_talk', { jump: true });
    assert.deepEqual(setups, ['club']); assert.equal(scenes.flags.get('inside'), true);
    run(scenes, .2); assert.equal(scenes.playing, 'bar_talk', 'it waits for the setup');
    ready = true; scenes.updateState(STEP); assert.equal(scenes.playing, null);
});

test('play runs another scene\'s steps inside this one; events say when a scene starts and ends', () => {
    const scenes = new sceneSystem(), events = [];
    scenes.on('started', e => events.push(`start ${e.id}`)); scenes.on('ended', e => events.push(`end ${e.id}${e.skipped ? ' skipped' : ''}`));
    scenes.define('inner', { flag: 'heard_inner', steps: [{ set: { a: 1 } }] });
    scenes.define('outer', { steps: [{ play: 'inner' }, { set: { b: 2 } }] });
    scenes.play('outer'); scenes.updateState(STEP);
    assert.deepEqual(events, ['start outer', 'end outer']);
    assert.deepEqual(scenes.flags.all(), { a: 1, heard_inner: true, b: 2, 'seen.outer': true });
    assert.equal(scenes.play('nope'.replace('nope', 'outer')), true); assert.equal(scenes.play('inner'), false, 'one scene at a time');
});

test('a save in the middle of a scene keeps the flags it began with; restoring stops the scene', () => {
    const scenes = new sceneSystem();
    scenes.flags.set('chapter', 1);
    scenes.define('s', { steps: [{ set: { chapter: 2 } }, { wait: 5 }] });
    scenes.play('s'); scenes.updateState(STEP);
    assert.equal(scenes.flags.get('chapter'), 2);
    assert.deepEqual(scenes.capture(), { chapter: 1 });
    scenes.restore({ chapter: 7 }); assert.equal(scenes.playing, null); assert.equal(scenes.flags.get('chapter'), 7);
    assert.deepEqual(scenes.capture(), { chapter: 7 });
});

test('records are checked: bad steps, unknown labels, bad flags; sceneVerbs lists what a scene needs', () => {
    assert.throws(() => readScene({ steps: [{ wait: 'soon' }] }), /wait is a number/);
    assert.throws(() => readScene({ steps: [{ go: 'nowhere' }] }), /label nowhere/);
    assert.throws(() => readScene({ steps: [{ set: { 'Bad Name': 1 } }] }), /lowercase/);
    assert.throws(() => readScene({ steps: [{ choose: [{ then: [] }] }] }), /its text/);
    assert.throws(() => readScene({ steps: [{ when: 'x' }] }), /names what it does/);
    assert.deepEqual(sceneVerbs({ steps: [{ say: 'a' }, { together: [{ move: 'b' }, [{ camera: 'pan' }]] }, { if: 'x', then: [{ fade: 'out' }] }, { wait: 1 }] }).sort(), ['camera', 'fade', 'move', 'say']);
    const scenes = new sceneSystem(); scenes.define('a', { steps: [{ dance: 'x' }] });
    assert.deepEqual(scenes.missingVerbs(), ['dance']);
    scenes.play('a'); assert.throws(() => scenes.updateState(STEP), /verb dance/);
});

test('flags hold plain values, count, tell listeners and restore', () => {
    const flags = new storyFlags(), seen = [];
    flags.on(e => seen.push(e));
    flags.set('met'); flags.add('jobs', 2); flags.add('jobs'); flags.set('met', null);
    assert.deepEqual(flags.all(), { jobs: 3 });
    assert.throws(() => flags.set('x', { a: 1 }), /a flag holds/);
    assert.throws(() => flags.add('met2', 'a'), /number/);
    flags.restore({ jobs: 3, name: 'max' });
    assert.deepEqual(seen.map(e => e.name), ['met', 'jobs', 'jobs', 'met', 'name']);
});
