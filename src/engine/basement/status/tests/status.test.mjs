// ===== LV0 BASEMENT =====
import test from 'node:test';
import assert from 'node:assert/strict';
import { statusSystem, readStatusEffect } from '../index.mjs';

const EFFECTS = {
    rush: { kind: 'status_effect', name: 'Rush', label: 'RUSH', seconds: 120, modifiers: [{ property: 'speed', multiply: 1.2 }, { property: 'flit', multiply: 2 }] },
    quiet: { kind: 'status_effect', name: 'Quiet', seconds: 90, stacking: 'extend', modifiers: [{ property: 'noticed_at', multiply: .6 }] },
    bleed: { kind: 'status_effect', name: 'Bleed', seconds: 5, stacking: 'stack', max_stacks: 3, modifiers: [{ property: 'regen', add: -2 }] },
    ward: { kind: 'status_effect', name: 'Ward', modifiers: [{ property: 'damage_taken', multiply: .5 }] }
};
const system = () => new statusSystem({ effects: id => EFFECTS[id] ?? null });
const close = (a, b) => Math.abs(a - b) < 1e-9;

test('a status effect record is read with its defaults and refuses bad ones', () => {
    const rush = readStatusEffect(EFFECTS.rush);
    assert.deepEqual([rush.stacking, rush.max_stacks, rush.modifiers[0]], ['refresh', 1, { property: 'speed', multiply: 1.2, add: 0 }]);
    assert.throws(() => readStatusEffect({ name: 'x', stacking: 'pile' }), /stacking is one of/);
    assert.throws(() => readStatusEffect({ name: 'x', seconds: 0 }), /seconds is a length/);
    assert.throws(() => readStatusEffect({ name: 'x', modifiers: [{ stat: 'speed' }] }), /property, multiply/);
});

test('modifiers change a property while the effect holds, and an effect that runs out leaves no trace', () => {
    const s = system(), heard = []; s.on('expired', e => heard.push(e.id));
    s.apply('her', 'rush'); assert.ok(close(s.value('her', 'speed', 70), 84)); assert.equal(s.value('him', 'speed', 70), 70);
    s.updateState(119); assert.ok(s.has('her', 'rush')); s.updateState(2); assert.ok(!s.has('her', 'rush'));
    assert.equal(s.value('her', 'speed', 70), 70); assert.deepEqual(heard, ['rush']);
    s.apply('her', 'ward'); s.updateState(1e6); assert.ok(s.has('her', 'ward'), 'no seconds: until cleared');
    assert.equal(s.clear('her'), 1); assert.deepEqual(s.active('her'), []);
});

test('a second application refreshes, extends or stacks, as its record says', () => {
    const s = system();
    s.apply('her', 'rush'); s.updateState(100); s.apply('her', 'rush'); assert.equal(s.state('her')[0].left, 120);
    s.apply('her', 'quiet'); s.updateState(30); s.apply('her', 'quiet'); assert.equal(s.active('her').find(e => e.id === 'quiet').left, 150);
    for (let i = 0; i < 5; i++) s.apply('her', 'bleed');
    assert.equal(s.active('her').find(e => e.id === 'bleed').stacks, 3); assert.equal(s.value('her', 'regen', 1), -5);
    s.apply('him', 'rush', { seconds: 3 }); s.updateState(3); assert.ok(!s.has('him', 'rush'), 'a length of its own');
});

test('its state is plain data for a save; a bad one is refused and changes nothing', () => {
    const s = system(); s.apply('her', 'bleed'); s.apply('her', 'bleed'); s.updateState(1);
    const saved = JSON.parse(JSON.stringify(s.state('her')));
    assert.deepEqual(saved, [{ id: 'bleed', stacks: 2, left: 4 }]);
    const t = system().restore('her', saved); assert.equal(t.value('her', 'regen', 0), -4);
    assert.throws(() => t.restore('her', [{ id: 'bleed', stacks: 9, left: 1 }]), /9 stacks/);
    assert.throws(() => t.restore('her', [{ id: 'nope', stacks: 1, left: 1 }]), /unknown status effect/);
    assert.equal(t.value('her', 'regen', 0), -4);
    t.restore('her', []); assert.deepEqual(t.active('her'), []);
});
