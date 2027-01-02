// Hit feedback on the engine with the game's own data: numbers off every hit (gathered, coloured by who was hit, gold
// for a crit), a foe's bar from its first hit that fades (a boss's wider, with its name), a flinch away from the hit.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { humanoid } from '../../../engine/penthouse/index.mjs';
import { hitFeedback, readHitFeedback } from '../hit-feedback.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(options = {}) {
    const registry = createEngineRegistry({ libraries: ['combat', 'wardrobe', 'time'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: [0, 0], data: { team: 'player', health: 100, max_health: 100 } }, { lifetime: 'session' });
    const hits = hitFeedback({ engine, her: () => her, random: () => .5, ...options });
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    return { engine, registry, her, hits, run };
}
const foe = (engine, at = [100, 0], health = 200) => engine.createEntity({ template: 'engine:character', position: at, data: { team: 'hostile', health, max_health: health } });

test('the hit feedback record reads, and says what is missing', () => {
    const registry = createEngineRegistry({ libraries: [read('combat')] });
    assert.equal(readHitFeedback(registry.getResource('combat:hit_feedback')).kind, 'hit_feedback');
    assert.throws(() => readHitFeedback({ kind: 'hit_feedback' }), /numbers, bars and flinch/);
});

test('a hit pops a number off its target: hits close together add up, her own are red, a crit stands alone in gold', async () => {
    const { engine, her, hits, run } = await arena();
    const ganger = foe(engine);
    engine.damage.damage(ganger, { amount: 10, direction: [1, 0], grace: false });
    engine.damage.damage(ganger, { amount: 6, direction: [1, 0], grace: false });
    let [n] = hits.numbers();
    assert.deepEqual([hits.numbers().length, n.text, n.color], [1, '16', '#ffffff'], 'gathered into one, white on a foe');
    assert.ok(n.at[1] < ganger.position[1], 'over its head');
    engine.damage.damage(ganger, { amount: 9, direction: [1, 0], grace: false, crit: 2 });
    const gold = hits.numbers().find(x => x.crit);
    assert.deepEqual([gold.text, gold.color], ['18!', '#ffd23a'], 'a crit: gold, with a "!"');
    assert.ok(gold.size > n.size, 'and bigger');
    engine.damage.damage(her, { amount: 5, direction: [1, 0], grace: false });
    assert.ok(hits.numbers().some(x => x.text === '5' && x.color === '#ff5a6a'), 'hers red');
    run(.3); n = hits.numbers().find(x => x.text === '16');
    assert.ok(n.alpha < 1 && n.at[1] < ganger.position[1] - 20, 'rising and fading');
    run(1.2); assert.equal(hits.numbers().length, 0, 'gone');
    engine.damage.damage(ganger, { amount: 2, kind: 'bleed', grace: false }); run(.2);
    engine.damage.damage(ganger, { amount: 2, kind: 'bleed', grace: false });
    assert.deepEqual(hits.numbers().map(x => [x.text, x.color]), [['4', '#ff3a5c']], 'a bleed\'s ticks gather in its own colour');
    engine.dispose();
});

test('a foe\'s bar shows from its first hit and fades after; a boss\'s is wider, with its name; none for her', async () => {
    const { engine, her, hits, run } = await arena({ boss: e => e.get('boss_name') ?? null });
    const ganger = foe(engine), warden = foe(engine, [300, 0], 900);
    warden.set('boss_name', 'Vesper, the Censer');
    assert.equal(hits.bars().length, 0);
    engine.damage.damage(ganger, { amount: 150, direction: [1, 0], grace: false });
    engine.damage.damage(warden, { amount: 100, direction: [1, 0], grace: false });
    engine.damage.damage(her, { amount: 5, direction: [1, 0], grace: false });
    const [bar, boss] = hits.bars();
    assert.deepEqual([bar.share, bar.color, bar.name], [.25, '#ff0000', null], 'a quarter left: red');
    assert.ok(Math.abs(bar.at[0] + bar.width / 2 - ganger.position[0]) < 1e-9, 'centred over it');
    assert.deepEqual([boss.name, boss.width > bar.width, boss.color], ['Vesper, the Censer', true, '#00ff00']);
    run(2.7); assert.ok(hits.bars()[0].alpha < 1, 'fading');
    run(.5); assert.equal(hits.bars().length, 0, 'gone 3 s after the last hit');
    engine.damage.damage(ganger, { amount: 100, direction: [1, 0], grace: false });
    assert.equal(hits.bars().length, 0, 'a dead foe has none');
    engine.dispose();
});

test('a body with a rig flinches away from the hit, the side it came from picking the clip, and lets go after', async () => {
    const { engine, hits, run } = await arena();
    const person = new humanoid(engine.basement.physics, { template: 'wardrobe:preview_walker', position: [100, 0], rotation: 0 });
    for (const clip of engine.directory.assets.getResource('wardrobe:preview_combat_clips').clips) person.rig.addClip(clip);
    person.entity.set('health', 100); person.entity.set('max_health', 100); person.entity.set('team', 'hostile');
    const rig = engine.basement.physics.rigs.getRig(person.entity);
    engine.damage.damage(person.entity, { amount: 5, direction: [0, 1], grace: false });
    assert.equal(rig.getClock('hit_flinch')?.clip_id, 'flinch_right', 'a blow from her left twists her right');
    run(.4); assert.equal(rig.getClock('hit_flinch'), null, 'let go once it has played');
    engine.damage.damage(person.entity, { amount: 5, direction: [0, -1], grace: false });
    assert.equal(rig.getClock('hit_flinch')?.clip_id, 'flinch_left');
    engine.damage.damage(person.entity, { amount: 5, kind: 'bleed', grace: false });
    assert.equal(rig.getClock('hit_flinch')?.clip_id, 'flinch_left', 'a bleed makes no flinch of its own');
    hits.stop(); engine.dispose();
});

test('a crit throws sparks off the target', async () => {
    const { engine } = await arena();
    engine.damage.damage(foe(engine), { amount: 9, direction: [1, 0], grace: false, crit: 2 });
    const sparks = engine.basement.physics.readParticleSystems().filter(p => p.look?.color === '#ffd23a');
    assert.equal(sparks.length, 1); assert.ok(sparks[0].count > 0, 'thrown');
    engine.dispose();
});
