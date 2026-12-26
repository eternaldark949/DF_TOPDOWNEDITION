// The emote wheel laid out from the game's own data: every face and dance has a place clear of the others, a short drag
// picks a face and a long one a dance, and the middle, far outside and the wheel's empty side pick nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readEmoteWheel, wheelSlots, pickSlot } from '../emote-wheel.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8')).resources;
const W = readEmoteWheel(read('speech').wheel), emotes = read('speech').speech.emotes, dances = read('dances').moves.moves;
const slots = wheelSlots(W, { emotes, dances });

test('every face and dance has a place of its own, picked by a thumb on it', () => {
    assert.equal(slots.length, emotes.length + dances.length);
    for (const a of slots) {
        assert.equal(pickSlot(W, slots, ...a.at), a);
        for (const b of slots) if (a !== b) assert.ok(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) >= 46, `${a.id} clears ${b.id}`);
    }
});
test('up is the smile, further up a dance; the middle, too far and the empty side are nothing', () => {
    assert.equal(pickSlot(W, slots, 0, -60).id, 'smile');
    assert.equal(pickSlot(W, slots, 0, -140).of, 'dances');
    for (const [x, y] of [[0, 0], [20, -20], [0, -230], [60, 100]]) assert.equal(pickSlot(W, slots, x, y), null);
});
test('a wheel that does not fit is refused', () => {
    assert.throws(() => readEmoteWheel({ ...W, dead: 0 }), /dead/);
    assert.throws(() => readEmoteWheel({ ...W, rings: [{ of: 'hats', radius: 80, from: 0, to: 9 }] }), /emotes/);
    assert.throws(() => wheelSlots(W, { emotes: emotes.slice(1), dances }), /4 places for 3 emotes/);
});
