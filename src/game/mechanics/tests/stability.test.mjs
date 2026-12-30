// Stability (stability.mjs), over every weapon she can own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { readStability, stability, steadyHands } from '../stability.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
const registry = createEngineRegistry({ libraries: [read('weapons')] }), record = registry.getResource('weapons:stability');
const data = id => registry.getTemplate('weapons:' + id).data;
const own = Object.entries(read('items').resources).filter(([, item]) => item.slot === 'weapon').map(([id]) => id);

test('every weapon she can own has a kind of stability, or overheats, never both', () => {
    for (const id of own) assert.equal(Boolean(record.kinds[data(id).stability]) !== Boolean(data(id).overheat), true, id);
    for (const [name, kind] of Object.entries(record.kinds)) readStability(kind, name);
    assert.ok(record.kinds[record.fists]);
});

test('a first shot or swing is always true, held on it strays and weakens but never stops, and a rest brings it all back', () => {
    for (const id of own.filter(id => data(id).stability)) {
        const kind = record.kinds[data(id).stability], hand = stability(kind, { random: () => 1 }), every = data(id).fire_interval;
        assert.deepEqual(hand.use(), { power: 1, stray: 0 }, id);
        let last; for (let t = 0; t < 12; t += every) { hand.update(every); last = hand.use(); }
        assert.ok(last.power >= kind.power && last.power > 0 && last.stray <= kind.sway, id);
        // (Sara and Golden Child are slow enough to steady themselves between shots)
        if (!['sniper_sara', 'golden_child'].includes(id)) assert.ok(last.power < 1 && last.stray > 0, `${id} tires when held on`);
        hand.update(kind.delay + 1 / kind.recover + .01); assert.ok(hand.share > .999, `${id} rested`); assert.deepEqual(hand.use(), { power: 1, stray: 0 });
    }
});

test('Sara\'s slow shots stay true; a short burst from a rifle does too', () => {
    const slow = stability(record.kinds.sniper, { random: () => 1 }); for (let i = 0; i < 10; i++) { assert.equal(slow.use().stray, 0); slow.update(data('sniper_sara').fire_interval); }
    const rifle = stability(record.kinds.automatic, { random: () => 1 }); for (let i = 0; i < 12; i++) { assert.equal(rifle.use().power, 1); rifle.update(data('rifle_rb98').fire_interval); }
});

test('rest is the same in one step or many, and each weapon keeps its own, resting while it is away', () => {
    const a = stability(record.kinds.pistol), b = stability(record.kinds.pistol); for (let i = 0; i < 8; i++) { a.use(); b.use(); }
    a.update(1); for (let i = 0; i < 60; i++) b.update(1 / 60); assert.ok(Math.abs(a.share - b.share) < 1e-9);
    const hands = steadyHands(record), pistol = hands.of('pistol_fpx', data('pistol_fpx')); for (let i = 0; i < 5; i++) pistol.use();
    assert.equal(hands.of('none').share, 1); assert.equal(hands.of('gatling', data('gatling')), null);
    assert.equal(hands.of('pistol_fpx', data('pistol_fpx')), pistol); hands.update(5); assert.equal(pistol.share, 1);
    assert.throws(() => hands.of('x', { stability: 'nope' }), /no such/); assert.throws(() => readStability({ per_use: 2 }), /number/);
});
