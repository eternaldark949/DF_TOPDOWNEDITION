// What moves on a warden's dress: the slit in its hood flares as a burst or its move winds up, the Choir's halo turns
// (faster as the hymn gathers), and a body is given a new look only when one of them shows a change; and each of the
// three is dressed in its own, in garments there are.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { wardenRegalia, ritesLight } from '../warden-regalia.mjs';
import { readWarden } from '../wardens.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8')).resources;
const body = values => { const data = { look: { layer: 1, values } }; return { data, sets: 0, get: name => data[name], set(name, value) { data[name] = value; this.sets++; } }; };

test('the slit flares as it lines up a shot and dies with it; its other look values stay', () => {
    const entity = body({ eye_flare: 0, mantle: '#111111' }), regalia = wardenRegalia(entity), brain = { state: 'fighting', move: 'censer' };
    const run = s => { for (let i = 0; i < s * 60; i++) regalia.updateState(1 / 60, brain); return entity.data.look.values.eye_flare; };
    assert.equal(run(1), .3); brain.telegraph = { share: 1 }; assert.equal(run(1), 1);
    const sets = entity.sets; run(1); assert.equal(entity.sets, sets, 'nothing new to show, nothing redrawn');
    brain.telegraph = null; brain.state = 'dormant'; assert.equal(run(1), 0);
    assert.equal(entity.data.look.values.lit, 1); brain.state = 'dead'; run(1); assert.equal(entity.data.look.values.lit, 0, 'fallen, its light goes out');
    assert.equal(entity.data.look.values.mantle, '#111111'); assert.equal(entity.data.look.values.halo_turn, undefined, 'no halo, no turn');
});

test('the halo turns, and faster as the hymn gathers', () => {
    const turned = winding => { const entity = body({ eye_flare: 0, halo_turn: 0 }), regalia = wardenRegalia(entity); for (let i = 0; i < 60; i++) regalia.updateState(1 / 60, { state: 'fighting', move: 'hymn', winding }); return entity.data.look.values.halo_turn; };
    assert.ok(Math.abs(turned(null) - .8) < .05); assert.ok(turned({ share: 1 }) > 3);
});

test('each of the three wears its own, over the same plate', () => {
    const warden = readWarden(read('enemies').warden), wardrobe = read('wardrobe'), worn = {};
    for (const [name, v] of Object.entries(warden.variants)) {
        worn[name] = v.dress.wear.map(w => w.garments[0].split(':')[1]);
        for (const id of worn[name]) assert.equal(wardrobe[id]?.kind, 'garment', id);
        assert.ok(worn[name].includes('warden_plate')); assert.equal(v.look.eye_flare, 0);
    }
    assert.equal(new Set(Object.values(worn).map(String)).size, 3);
    assert.ok(worn.matins.includes('matins_halo') && warden.variants.matins.look.halo_turn === 0);
});

test('the light of the fallen leaves each body, reaches the last of them and closes round it, each in its own colour; one with no place sends none', () => {
    const fallen = [{ at: [-300, 0], eye: '255, 0, 0' }, { at: [0, 200], eye: '0, 0, 255' }, { at: null, eye: '0, 255, 0' }], at = share => ritesLight({ share, fallen }, [100, 100], [100, 100], 30);
    const lines = at(.3).filter(s => s.shape === 'line'); assert.ok(Math.hypot(lines[0].points[0][0] + 400, lines[0].points[0][1] + 100) < 8, 'it starts where it lay');
    assert.ok(!JSON.stringify(at(.5)).includes('rgba(0, 255, 0')); for (const s of at(.5)) if (s.emits?.color) assert.match(s.emits.color, /^#[0-9a-f]{6}$/);
    const end = at(.9).filter(s => s.shape === 'line'); assert.ok(end.some(s => s.stroke.includes('255, 0, 0')) && end.some(s => s.stroke.includes('0, 0, 255')));
    for (const s of end) for (const p of s.points) assert.ok(p.every(Number.isFinite));
});
