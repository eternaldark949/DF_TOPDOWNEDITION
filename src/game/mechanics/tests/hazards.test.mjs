// Hazards: a sigil arms and bursts into fire, fire burns, a censer lands as fire and smoke that hides, a hymn reveals
// through walls, a rite burns outside its shrinking circle; the owner's side and a flit are spared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { BODY_GROUP } from '../../../engine/basement/physics/index.mjs';
import { hazardField, readHazard } from '../hazards.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena() {
    const registry = createEngineRegistry({ libraries: ['combat', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const field = hazardField({ engine, random: () => .5 });
    const body = (at, data = {}) => engine.createEntity({ template: 'engine:character', position: at, data: { health: 100, max_health: 100, team: 'player', ...data } });
    return { engine, registry, field, body, run: s => { for (let i = 0; i < Math.round(s * 60); i++) engine.updateState(); } };
}

test('every hazard record reads', () => {
    const registry = createEngineRegistry({ libraries: [read('combat')] });
    for (const id of registry.listResources({ kind: 'hazard' })) { const h = readHazard(registry.getResource(id), id); for (const t of h.then ?? []) readHazard(registry.getResource(t.hazard), t.hazard); }
    assert.throws(() => readHazard({ kind: 'hazard', radius: 5, seconds: 1, shape: 'square', color: '1, 2, 3' }), /shape/);
});

test('a sigil arms, bursts on whoever is inside, sets them burning and leaves fire; its owner\'s side is spared', async () => {
    const { engine, field, body, run } = await arena();
    const her = body([10, 0]), far = body([200, 0]), boss = body([500, 0], { team: 'hostile' }), friend = body([-10, 0], { team: 'hostile' });
    field.lay('combat:sigil', [0, 0], { owner: boss });
    run(.9); assert.equal(her.get('health'), 100, 'still arming');
    run(.2);
    assert.equal(her.get('health'), 84); assert.equal(far.get('health'), 100); assert.equal(friend.get('health'), 100);
    assert.deepEqual(engine.damage.woundsOf(her).map(w => w.kind), ['burn']);
    assert.deepEqual(field.list().map(h => h.id), ['combat:fire']);
    run(2); assert.ok(her.get('health') < 84 - 8, 'the fire and the burn');
    run(1); assert.equal(field.list().length, 0);
    engine.dispose();
});

test('a flit is out of reach', async () => {
    const { engine, field, body, run } = await arena();
    const her = body([0, 0], { dodging: true });
    field.lay('combat:sigil', [0, 0]); run(1.2);
    assert.equal(her.get('health'), 100); engine.dispose();
});

test('a censer lands as fire and smoke, and the smoke blocks sight while it hangs', async () => {
    const { engine, field, run } = await arena();
    field.lay('combat:censer', [0, 0], { from: [-300, 0] });
    run(1);
    assert.deepEqual(field.list().map(h => h.id).sort(), ['combat:censer_fire', 'combat:smoke']);
    run(.6);
    assert.ok(field.blocksSight([-200, 0], [200, 0])); assert.ok(!field.blocksSight([-200, 300], [200, 300]));
    run(6); assert.ok(!field.blocksSight([-200, 0], [200, 0]));
    engine.dispose();
});

test('a hymn rings out once over each, through walls, and reveals them for a while', async () => {
    const { engine, field, body, run } = await arena();
    const her = body([300, 0]);
    engine.createEntity({ kind: 'static', position: [150, 0], collision_shape: { shape_type: 'box', dimensions: [10, 200] } });
    field.lay('combat:hymn', [0, 0]); run(1.4);
    assert.equal(her.get('health'), 90); assert.equal(her.get('revealed'), true);
    run(2.6); assert.equal(her.get('revealed'), false);
    engine.dispose();
});

test('a rite burns only outside its circle, after its warning', async () => {
    const { engine, field, body, run } = await arena();
    const safe = body([0, 50]), out = body([0, 300]);
    field.lay('combat:rite', [0, 0]);
    run(.9); assert.equal(out.get('health'), 100, 'the warning');
    run(4); assert.equal(safe.get('health'), 100); assert.ok(out.get('health') < 100);
    engine.dispose();
});

test('every hazard hits and burns as hard as its owner is strong, and so does what it leaves behind, even once the owner is gone', async () => {
    const hurtBy = async (id, damage_scale) => {
        const { engine, field, body, run } = await arena(), record = readHazard(createEngineRegistry({ libraries: [read('combat')] }).getResource(id), id);
        const outside = record.shape === 'outside', her = body([outside ? 600 : record.shape === 'ring' ? 200 : 20, 0], { health: 1e5, max_health: 1e5 }), boss = body([-900, 0], { team: 'hostile', damage_scale });
        const hits = []; engine.damage.on('hit', ({ target, amount }) => { if (target === her) hits.push(+amount.toFixed(3)); });
        field.lay(id, [0, 0], { owner: boss, from: [-300, 0], angle: 0 });
        run(.2); if (record.shape !== 'hook') { boss.destroy(); assert.ok(boss.destroyed); }
        run(5); engine.dispose(); return hits;
    };
    for (const id of ['sigil', 'fire', 'censer', 'censer_fire', 'hymn', 'hook', 'rite'].map(n => `combat:${n}`)) {
        const plain = await hurtBy(id, 1), late = await hurtBy(id, 1.3);
        assert.ok(plain.length, `${id} hurts her`);
        assert.deepEqual(late, plain.map(n => +(n * 1.3).toFixed(3)), id);
    }
});

test('a wall of fire warns, is drawn round, burns on its line only, and leaves its way out open', async () => {
    const at = a => [Math.cos(a) * 150, Math.sin(a) * 150], half = Math.PI;
    const { engine, field, body, run } = await arena(), boss = body([900, 0], { team: 'hostile' });
    const middle = body([0, 0]), out = body(at(0)), early = body(at(.6)), late = body(at(-.6)), outside = body([0, 200]), flits = body(at(half), { dodging: true });
    field.lay('combat:ash_wall', [0, 0], { owner: boss, angle: 0 });
    run(.5); assert.equal(early.get('health'), 100, 'only outlined yet');
    run(.25); assert.ok(early.get('health') < 100, 'the fire starts at one side of the way out'); assert.equal(late.get('health'), 100, 'and comes round to the other');
    run(1); assert.ok(late.get('health') < 100);
    const lights = field.list()[0].look.get('components')[0].layers[0].steps.filter(s => s.emits);
    assert.ok(lights.length && lights.every(s => /^#[0-9a-f]{6}$/.test(s.emits.color)), 'the light it gives is a colour the renderer takes');
    run(1); for (const [name, who] of Object.entries({ middle, out, outside, flits })) assert.equal(who.get('health'), 100, name);
    run(5); assert.equal(field.list().length, 0); engine.dispose();
    assert.throws(() => readHazard({ kind: 'hazard', shape: 'wall', radius: 9, seconds: 1, band: 2, warn: 1, sweep: 1, gap: 7, color: '1, 2, 3' }), /gap/);
});

test('a ring that comes back catches her going out and again coming home, never while it turns; a flit at each is clean', async () => {
    for (const [dodge, want] of [[() => false, 2], [near => near, 0]]) {
        const { engine, field, body, run } = await arena(), boss = body([0, 0], { team: 'hostile' }), her = body([250, 0]), events = [], hits = [];
        field.on('turned', () => events.push('turned')); field.on('hit', () => { events.push('hit'); hits.push(t); });
        field.lay('combat:response', [0, 0], { owner: boss }); let t = 0;
        // (out past her at .48 s; it turns from 1 to 1.45, and is home at 2.55: past her again at 2.02)
        for (; t < 2.8; t += 1 / 60) { her.set('dodging', dodge(Math.abs(t - .48) < .125 || Math.abs(t - 2.02) < .125)); run(1 / 60); }
        assert.equal(hits.length, want); assert.equal(field.list().length, 0, 'home, and gone');
        if (want) { assert.deepEqual(events, ['hit', 'turned', 'hit']); assert.ok(Math.abs(hits[0] - .48) < .08 && Math.abs(hits[1] - 2.02) < .08, hits.join()); }
        engine.dispose();
    }
    const { engine, field, body, run } = await arena(), edge = body([519, 0]), past = body([0, 570]); field.lay('combat:response', [0, 0], { owner: body([0, 0], { team: 'hostile' }) });
    run(2.8); assert.equal(past.get('health'), 100, 'past its edge she is safe'); assert.ok(edge.get('health') >= 80); engine.dispose();
    assert.throws(() => readHazard({ kind: 'hazard', radius: 9, seconds: 1, back: 1, turn: 1, color: '1, 2, 3' }), /ring/);
});

test('a chain is swept round its owner: once over whoever is in its way, none behind it or flitting, short of a wall, and slack if its owner falls', async () => {
    const set = async (side = 1) => {
        const A = await arena(), boss = A.body([0, 0], { team: 'hostile' }), at = (a, d) => [Math.cos(a) * d, Math.sin(a) * d];
        const who = { early: A.body(at(-.9 * side, 250)), late: A.body(at(1.0 * side, 250)), near: A.body(at(0, 60)), behind: A.body([-200, 0]), past: A.body(at(0, 440)), flits: A.body(at(.3, 300), { dodging: true }) };
        A.field.lay('combat:penance', [0, 0], { owner: boss, angle: 0, side }); return { ...A, boss, who, health: () => Object.fromEntries(Object.entries(who).map(([n, e]) => [n, e.get('health')])) };
    };
    for (const side of [1, -1]) {
        const { run, health, field, engine } = await set(side);
        run(.9); assert.deepEqual([health().early, health().late], [86, 100], 'it goes round from one side to the other');
        run(1.4); assert.deepEqual(health(), { early: 86, late: 86, near: 86, behind: 100, past: 100, flits: 100 }); assert.equal(field.list().length, 0); engine.dispose();
    }
    const fell = await set(); fell.run(.9); fell.engine.damage.damage(fell.boss, { amount: 1e6, grace: false }); fell.run(1); assert.equal(fell.health().late, 100); assert.equal(fell.field.list().length, 0); fell.engine.dispose();
    const walled = await set();
    walled.engine.createEntity({ kind: 'static', physics_type: 'static', collision_group: BODY_GROUP.STATIC, position: [0, 150], collision_shape: { shape_type: 'box', dimensions: [700, 16] } });
    walled.run(2); assert.equal(walled.health().late, 100, 'a wall between'); assert.equal(walled.health().early, 86); walled.engine.dispose();
});
