// Enemies wear what classic dressed them in (enemy-wear.mjs): the gangers' pink cuts, hair, caps, shades and gold, the
// hunters' hooded coats, the Demoness's horns, wings and gown; a garment's shades are worked out from its main colour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { readEnemyDress, enemyDress, withShades } from '../enemy-wear.mjs';
import { readEnemy } from '../enemies.mjs';
import { makePerson } from '../person.mjs';
import { wingShow, wearWings } from '../wings.mjs';
import { drawComponents } from '../../../engine/basement/rendering/index.mjs';

const read = path => JSON.parse(readFileSync(new URL(`../../data/${path}.json`, import.meta.url), 'utf8'));
const registry = createEngineRegistry({ libraries: ['libraries/wardrobe', 'libraries/weapons', 'libraries/combat', 'libraries/enemies'].map(read) });
const catalog = read('libraries/cosmetics').resources.catalog.items;
const enemy = id => readEnemy(registry.getResource(`enemies:${id}`), id);
const dice = (seed = 1) => () => (seed = (seed * 9301 + 49297) % 233280) / 233280;

test("a garment's shades come from its main colour, as the catalog's wigs have them", () => {
    for (const id of ['wig_short_black', 'wig_curls_crimson', 'wig_long_teal', 'wig_afro_pink']) {
        const { values } = catalog[id].wear[0], ours = withShades({ hair: values.hair });
        for (const [k, v] of Object.entries(values)) {
            const a = parseInt(v.slice(1), 16), b = parseInt(ours[k].slice(1), 16);
            for (const shift of [16, 8, 0]) assert.ok(Math.abs(((a >> shift) & 255) - ((b >> shift) & 255)) <= 2, `${id} ${k}: ${v} vs ${ours[k]}`);
        }
    }
    assert.equal(withShades({ top: '#2a1a3a' }).top_seam, '#48335e');
    assert.equal(withShades({ hair: '#0a0a0a', hair_mid: '#123456' }).hair_mid, '#123456', 'a shade given is kept');
});

test('a dress is checked: unknown fields, bad chances and ids are refused', () => {
    assert.throws(() => readEnemyDress({ wear: [], hats: [] }), /Unknown/);
    assert.throws(() => readEnemyDress({ wear: [{ share: 2, garments: ['wardrobe:cap'] }] }), /chance/);
    assert.throws(() => readEnemyDress({ wear: [{ garments: [] }] }), /garment ids/);
    assert.throws(() => readEnemyDress({ bodies: [{ body: 'male' }], wear: [] }), /template id/);
    assert.throws(() => readEnemyDress({ height: [1.2, 1], wear: [] }), /low, high/);
});

test('every garment, body and build an enemy dress names is in the data', () => {
    for (const id of ['ganger', 'hunter', 'hunter_alpha', 'demoness', 'lilitu', 'lilitu_mirror', 'bounty_mark', 'salvage_guard']) {
        const { dress } = enemy(id); assert.ok(dress, `${id} is dressed`);
        for (const { body, builds = [] } of dress.bodies ?? []) for (const t of [body, ...builds]) if (t) assert.ok(registry.getResource(t), t);
        for (const slot of dress.wear) for (const g of slot.garments) assert.equal(registry.getResource(typeof g === 'string' ? g : g.garment).kind, 'garment');
    }
    assert.equal(enemy('gatling_gunner').dress, null, "the Gatling Gunner keeps classic's plain look");
    assert.equal(enemy('hunter').blood, 'ink', "classic's hunters bleed ink");
});

test("gangers vary as classic's did: always pink over maroon, and hair, caps, shades and gold on some", () => {
    const { dress } = enemy('ganger'), roll = dice(7);
    const looks = Array.from({ length: 300 }, () => enemyDress(dress, roll));
    const slot = (look, name) => look.wear.find(w => registry.getResource(w.garment).slot === name);
    assert.ok(looks.every(l => slot(l, 'top').values.top === '#ff0055' && slot(l, 'bottom').values.bottom === '#550022'));
    assert.equal(new Set(looks.map(l => slot(l, 'top').garment)).size, 3, 'three cuts');
    const share = name => looks.filter(l => slot(l, name)).length / looks.length;
    assert.ok(share('hair') > .75 && share('hair') < .95, `most have hair (${share('hair')})`);
    for (const name of ['hat', 'glasses']) assert.ok(share(name) > .15 && share(name) < .35, `a quarter wear a ${name} (${share(name)})`);
    assert.ok(looks.every(l => l.height >= .94 && l.height <= 1.06));
    assert.ok(looks.every(l => slot(l, 'hair')?.garment !== 'wardrobe:hair_long' || l.body === 'engine:body_female'), 'long hair only on women, as classic had it');
    assert.equal(new Set(looks.map(l => l.body)).size, 2);
});

test('the hunters\' eyes burn ember, as classic drew them over the dark; the Demoness wears horns, wings, her coat and its tails on a tall, curvy body, and the body made wears them', () => {
    const { dress } = enemy('lilitu'), look = enemyDress(dress, dice(3));
    assert.equal(look.body, 'engine:body_female'); assert.equal(look.build, 'engine:build_curvy'); assert.equal(look.height, 1.14);
    assert.deepEqual(look.wear.map(w => w.garment).sort(), ['ember_eyes', 'heels', 'lilitu_claws', 'lilitu_gown', 'lilitu_hair', 'lilitu_horns', 'lilitu_train', 'lilitu_whip', 'lilitu_wings', 'long_skirt'].map(g => 'wardrobe:' + g).sort(), 'Lilitu has a look of her own');
    const plain = enemyDress(enemy('demoness').dress, dice(3)).wear.map(w => w.garment), mirror = enemyDress(enemy('lilitu_mirror').dress, dice(3)).wear.map(w => w.garment);
    assert.deepEqual([...plain].sort(), ['demoness_coat', 'demoness_hair', 'demoness_horns', 'demoness_tails', 'demoness_wings', 'ember_eyes', 'heels', 'long_skirt'].map(g => 'wardrobe:' + g), 'the Demoness has a look of her own');
    assert.deepEqual(plain.filter(g => look.wear.some(w => w.garment === g)).sort(), ['wardrobe:ember_eyes', 'wardrobe:heels', 'wardrobe:long_skirt'], 'and shares only her skirt, heels and eyes with Lilitu');
    assert.deepEqual(mirror.sort(), look.wear.map(w => w.garment).filter(g => g !== 'wardrobe:ember_eyes').sort(), 'a Blood Mirror looks just like her but for the eyes');
    assert.equal(enemy('lilitu').looks[0].skin, '#8a0707', 'crimson skin');
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    const her = makePerson(engine, { template: 'wardrobe:preview_walker', record: { values: enemy('lilitu').looks[0], ...look } });
    assert.deepEqual(Object.keys(her.wearing).sort(), ['bottom', 'claws', 'eyes', 'hair', 'horns', 'shoes', 'top', 'train', 'whip', 'wings']);
    assert.deepEqual(her.body, { body: 'engine:body_female', build: 'engine:build_curvy' });
    const hunter = enemyDress(enemy('hunter').dress, dice(5));
    assert.deepEqual(hunter.wear.map(w => w.garment), ['wardrobe:coat', 'wardrobe:leggings', 'wardrobe:boots', 'wardrobe:hood_up', 'wardrobe:ember_eyes']);
    assert.ok(!enemyDress(enemy('lilitu_mirror').dress, dice(5)).wear.some(w => w.garment === 'wardrobe:ember_eyes'), "a Blood Mirror's eyes are dead: only she has her ember eyes");
    assert.ok(!enemyDress(enemy('ganger').dress, dice(5)).wear.some(w => w.garment === 'wardrobe:ember_eyes'), 'gangers have no ember eyes');
});

test('every enemy look draws: each dressed body, in each of its garments, horns and wings included', () => {
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false }), physics = engine.basement.physics, roll = dice(11);
    for (const id of ['ganger', 'hunter', 'hunter_alpha', 'demoness', 'lilitu']) for (let i = 0; i < 12; i++) {
        const kind = enemy(id), look = enemyDress(kind.dress, roll);
        const body = makePerson(engine, { template: 'wardrobe:preview_walker', record: { values: kind.looks[i % kind.looks.length], ...look } });
        if (kind.wings) wearWings(body.entity, wingShow(kind.wings).updateState(kind.wings.open, 'bolts'));
        engine.updateState(1 / 60);
        const pose = physics.rigs.getPose(body.entity, { world_space: true }).joints;
        const drawn = drawComponents(body.entity, registry, 1, { joints: name => pose[name] });   // (a colour it lacks throws)
        for (const name of ['demoness', 'lilitu'].includes(id) ? ['horns', 'wings', 'eyes'] : id === 'ganger' ? [] : ['eyes']) assert.ok(drawn.some(part => part.component === name && part.packets.length), `${id} draws its ${name}`);
        body.remove();
    }
});

test("Lilitu's wings stay folded out of sight, take a pose for each great move and fold away after; a claw or whip leaves them shut", () => {
    const { wings } = enemy('lilitu'), show = wingShow(wings), step = (seconds, pose) => { let out; for (let i = 0; i < Math.round(seconds * 60); i++) out = show.updateState(1 / 60, pose); return out; };
    const near = (pose, [size, swing]) => Math.abs(pose.spread - size) < .03 && Math.abs(pose.turn - swing) < .05;
    for (const pose of [null, 'whip', 'whip_go', 'claw', 'claw_go']) assert.equal(step(1, pose).out, false, `${pose}: none`);
    for (const [name, pose] of Object.entries(wings.poses)) { const at = step((pose[2] ?? wings.open) * 1.6, name); assert.ok(at.out && near(at, pose), name); }
    assert.equal(step(wings.hold - .1, null).out, true, 'held a moment');
    assert.equal(step(wings.close + .3, null).out, false, 'then folded away');
    assert.deepEqual(enemy('lilitu_mirror').wings, wings, "a Blood Mirror's do as hers do");
    for (const field of ['tells', 'cat', 'unarmed', 'noise_shot']) assert.deepEqual(enemy('lilitu_mirror')[field], enemy('lilitu')[field], `${field}: both on lilitu_form`);
    for (const id of ['lilitu', 'lilitu_mirror']) assert.equal(read('libraries/enemies').resources[id].extends, 'lilitu_form');
    assert.equal(enemy('demoness').wings, undefined, "the Demoness's are always out");
    assert.throws(() => wingShow({ ...wings, open: 0 }), /above 0/);
    // the Gale: they gather, beat before it lands, and the panels behind the leading edge trail it, then catch up
    const beat = wingShow(wings), { gale, gale_go } = wings.poses, lead = wings.leads.gale, seen = [];
    for (let left = .5; left > -.4; left -= 1 / 60) seen.push({ left, ...(left > 0 ? beat.updateState(1 / 60, 'gale', left) : beat.updateState(1 / 60, left > -.1 ? 'gale_go' : null)) });
    const when = left => seen.reduce((a, b) => Math.abs(b.left - left) < Math.abs(a.left - left) ? b : a);
    assert.ok(Math.abs(when(lead + .02).turn - gale[1]) < .1, 'gathered'); assert.ok(when(.01).turn < (gale[1] + gale_go[1]) / 2, 'well into the beat as it lands');
    assert.ok(Math.max(...seen.map(s => s.lag)) > .2 && seen.every(s => Math.abs(s.lag) <= .5), 'the rear panels trail'); assert.ok(Math.abs(when(-.25).lag) < .08, 'and catch up');
    assert.throws(() => wingShow({ ...wings, leads: { claw: .1 } }), /leads.claw/); assert.throws(() => wingShow({ ...wings, poses: { gale: [1, 0, 0] } }), /gale is/);
});

test('a wave brought in on a step when something was struck comes dressed, hair and all', async () => {
    // (a hit in the step changes a body, so a body made after it joins the world only once the step's changes are
    // in: a ganger's hair, a cloth on its head, waits for it rather than asking for a body not there yet)
    const { gameLevel } = await import('../../../engine/lobby/runtime/game-level.mjs');
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const physics = engine.basement.physics;
    const a = engine.createEntity({ kind: 'character', position: [500, 500], collision_shape: { shape_type: 'circle', radius: 8 } });
    engine.createEntity({ kind: 'character', position: [506, 500], collision_shape: { shape_type: 'circle', radius: 8 } });
    let struck = false; const made = [];
    physics.on('contactBegin', () => { struck = true; physics.updateBody(a, { linear_velocity: [1, 0] }); });
    const ganger = enemy('ganger'), hair = { ...ganger.dress, wear: [...ganger.dress.wear.filter(s => s.share === undefined), { garments: ['wardrobe:hair_short'] }] };
    engine.registerSystem('wave', { afterPhysics() { if (struck && made.length < 3) made.push(makePerson(engine, { template: 'wardrobe:preview_walker', at: [made.length * 40, 0], record: { values: ganger.looks[0], ...enemyDress(hair, dice(made.length + 1)) } })); } });
    assert.doesNotThrow(() => { for (let i = 0; i < 30; i++) engine.updateState(); });
    assert.equal(made.length, 3);
    for (const m of made) assert.notEqual(physics.findCloth(m.entity, 'hair'), null, 'its hair a cloth on its head');
    assert.ok(made.every(m => m.wearing.hair === 'wardrobe:hair_short'), 'each wears its hair');
    engine.dispose();
});
