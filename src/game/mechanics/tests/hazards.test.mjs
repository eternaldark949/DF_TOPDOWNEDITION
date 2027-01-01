// Hazards: a sigil arms and bursts into fire, fire burns, a censer lands as fire and smoke that hides, a hymn reveals
// through walls, a rite burns outside its shrinking circle; the owner's side and a flit are spared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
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
