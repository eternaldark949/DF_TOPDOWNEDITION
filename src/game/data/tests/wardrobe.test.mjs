// ===== GAME DATA =====
// Every classic cosmetic is in the catalog, and every one whose garments are built dresses a person and draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { physicsSystem } from '../../../engine/basement/physics/index.mjs';
import { drawComponents } from '../../../engine/basement/rendering/index.mjs';
import { createEngineRegistry, validateLibrary } from '../../../engine/directory/index.mjs';
import { humanoid } from '../../../engine/penthouse/index.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const wardrobe = read('../libraries/wardrobe.json'), cosmetics = read('../libraries/cosmetics.json');
const classic = read('../../../../reference/classic/game-db/cast.json').cosmetics;
const registry = createEngineRegistry({ libraries: [wardrobe, cosmetics] });
const items = registry.getResource('cosmetics:catalog').items;
const built = id => registry.listResources({ kind: 'garment' }).includes(id);
const ready = item => (item.wear ?? []).every(({ garment }) => built(garment));
const COLOR = /^(#[0-9a-f]{6}|rgba\(\d+,\d+,\d+,[0-9.]+\))$/;   // a shoe's finish is washes and glints with alpha

// cosmetics made here, after classic
const NEW = ['outfit_glam_goddess_ivory'];
// classic's tops, built (batch one of the port)
const TOPS = ['coat', 'corset', 'crop_top', 'halter', 'off_shoulder', 'slip', 'sports_bra', 'track_jacket', 'tshirt'];
// and its bottoms (batch two)
const BOTTOMS = ['ball_gown', 'cargo', 'joggers', 'leggings', 'long_skirt', 'mermaid', 'pants', 'pleated_skirt', 'skirt', 'slip_skirt', 'slit_gown'];
// its shoes, legwear and thigh bands (batch three)
const SHOES = ['boots', 'loafers', 'shoes', 'sneakers', 'thigh_heels'];
const LEGWEAR = ['hose_argyle', 'hose_deco', 'hose_heart_lace', 'hose_heart_net', 'hose_net_stripe', 'hose_pointelle', 'hose_stripe', 'thigh_bands'];
// its wigs (batch four; the ponytail came first, with the Sorcerer)
const HAIR = ['hair_afro', 'hair_braids', 'hair_curls', 'hair_demon_dancer', 'hair_long', 'hair_short'];
// its hats, jewelry and the Crimson's train (batch five)
const HATS = ['beanie', 'beret', 'cap', 'headband', 'hood_up', 'tiara', 'wide_brim'];
const JEWELRY = { bangles: 'bangles_l', hoops: 'hoops', necklace: 'necklace', sunglasses: 'sunglasses' };
const CAST_ONLY = ['android_head'];   // (worn by the cast's robots: no cosmetic of hers)
const PORTED = [...TOPS, ...BOTTOMS, ...SHOES, ...LEGWEAR, ...HAIR, ...HATS, ...Object.keys(JEWELRY), 'crimson_train'].sort();
// the part each one is sure to draw
const DRAWS = piece => HATS.includes(piece) ? 'hat' : JEWELRY[piece] ?? (piece === 'crimson_train' ? 'crimson_train' : HAIR.includes(piece) ? 'head' : TOPS.includes(piece) ? 'torso' : BOTTOMS.includes(piece) ? 'pelvis' : SHOES.includes(piece) ? 'foot_l' : piece === 'thigh_bands' ? 'band_l' : 'hose_thigh_l');

const RETOLD = ['acc_mirror_glass'];   // (does more here than in classic, blunting blows too, so its words are its own)
test('the catalog holds every classic cosmetic, with its name, category and price, and the ones made since', () => {
    createEngineRegistry({ libraries: [wardrobe, cosmetics] });   // (validates both as resolved)
    assert.deepEqual(Object.keys(items).sort(), [...Object.keys(classic), ...NEW].sort());
    for (const [id, item] of Object.entries(classic)) {
        assert.equal(items[id].name, item.name, id); assert.equal(items[id].category, item.category, id); assert.equal(items[id].price, item.price, id);
        if (!RETOLD.includes(id)) assert.equal(items[id].description, item.desc, id);
    }
});

test('each cosmetic says what it does: garments to wear, a skin, a voice or something held', () => {
    for (const [id, item] of Object.entries(items)) {
        const does = ['wear', 'look', 'voice', 'held'].filter(key => key in item);
        assert.equal(does.length, 1, `${id} does one thing (${does})`);
        for (const { garment, values } of item.wear ?? []) {
            assert.match(garment, /^wardrobe:[a-z0-9_]+$/, id);
            for (const [name, value] of Object.entries(values)) assert.match(value, COLOR, `${id} ${name}`);
        }
        if (item.look) assert.match(item.look.skin, COLOR, id);
    }
    assert.equal(Object.values(items).filter(item => item.category === 'skin').length, 23);
});

test('the built garments are the Sorcerer\'s, the Glam Goddess\'s, the tops, the bottoms, the shoes, the legwear, the wigs, the hats, the jewelry and the train, the Demoness\'s and Lilitu\'s own, the hunters\' ember eyes, and the Sorcerer converts to exactly its port\'s colours', () => {
    assert.deepEqual(registry.listResources({ kind: 'garment' }).sort(), ['wardrobe:demoness_coat', 'wardrobe:demoness_hair', 'wardrobe:demoness_horns', 'wardrobe:demoness_tails', 'wardrobe:demoness_wings', 'wardrobe:ember_eyes', 'wardrobe:hair_ponytail', 'wardrobe:heels', 'wardrobe:lilitu_claws', 'wardrobe:lilitu_gown', 'wardrobe:lilitu_hair', 'wardrobe:lilitu_horns', 'wardrobe:lilitu_train', 'wardrobe:lilitu_whip', 'wardrobe:lilitu_wings', 'wardrobe:pencil_skirt', 'wardrobe:ruffle_gown', 'wardrobe:ruffle_top', 'wardrobe:sleeved_crop', ...['warden_plate', 'warden_mantle', 'warden_cope', 'warden_shroud', 'warden_hood', 'warden_cowl', 'matins_halo', 'vesper_censer', 'compline_chains'].map(id => 'wardrobe:' + id), ...[...PORTED, ...CAST_ONLY].map(id => 'wardrobe:' + id)].sort());
    // every outfit, all the legwear, every wig, hat and piece of jewelry
    assert.deepEqual(Object.entries(items).filter(([, item]) => item.wear && ready(item)).map(([id]) => id).sort(), [
        'leg_hose_argyle', 'leg_hose_deco', 'leg_hose_heart_lace', 'leg_hose_heart_net', 'leg_hose_net_stripe', 'leg_hose_pointelle',
        'leg_hose_stripe', 'leg_thigh_bands', 'leg_thigh_heels', 'leg_thigh_heels_emerald', 'leg_thigh_heels_pearl', 'leg_thigh_heels_stardust',
        'leg_thigh_heels_velvet_red', 'leg_thigh_heels_violet', 'outfit_academy', 'outfit_academy_mono', 'outfit_amber', 'outfit_anavia',
        'outfit_angel', 'outfit_artbuilds', 'outfit_aurora', 'outfit_casual', 'outfit_crimson', 'outfit_glam_goddess_ivory', 'outfit_gold', 'outfit_masquerade',
        'outfit_moonlit_satin', 'outfit_neon', 'outfit_neon_siren', 'outfit_noir', 'outfit_runner', 'outfit_silver_queen', 'outfit_sorcerer',
        'outfit_sorcerer_long', 'outfit_stealth', 'outfit_suited', 'outfit_suited_long', 'outfit_velvet_rose',
        ...Object.keys(items).filter(id => /^(wig|hat|jew)_/.test(id))
    ].sort());
    assert.deepEqual(Object.entries(items).filter(([, item]) => item.wear && !ready(item)), [], 'nothing worn is left to build');
    const values = Object.assign({}, ...items.outfit_sorcerer_long.wear.map(w => w.values), ...items.wig_ponytail_black.wear.map(w => w.values));
    assert.deepEqual(values, { top: '#1a0a2a', top_seam: '#38234e', bottom: '#0a0a1a', bottom_seam: '#29253b', shoes: '#2a1a3a', shoes_sheen: '#69507d', hair: '#0a0008', hair_sheen: '#35223b', hair_tie: '#1e0c24' });
});

test('every ready cosmetic dresses the preview walker, and it draws in every one', () => {
    const physics = new physicsSystem({ asset_library: registry });
    for (const [id, item] of Object.entries(items)) {
        if (!(item.look || item.wear && ready(item))) continue;
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0] });
        if (item.look) person.setLook(item.look);
        for (const { garment, values } of item.wear ?? []) person.wear(garment, { values });
        physics.updateState();
        for (const { garment } of item.wear ?? []) { const cloth = registry.getResource(garment).cloth; if (cloth) assert.notEqual(physics.findCloth(person.entity, cloth.name), null, `${id} trails its ${cloth.name}`); }
        const pose = physics.rigs.getPose(person.entity, { world_space: true }).joints;
        assert.ok(drawComponents(person.entity, registry, 1, { joints: name => pose[name] }).length, id);   // a colour it lacks throws
        const look = person.entity.get('look').values;
        if (item.look) assert.equal(look.skin, item.look.skin, id);
        for (const { values } of item.wear ?? []) for (const [name, value] of Object.entries(values)) assert.equal(look[name], value, `${id} ${name}`);
        person.remove();
    }
});

test('the ruffle top fits any body: drawn on every engine body, with and without a bust', () => {
    const physics = new physicsSystem({ asset_library: registry });
    for (const body of registry.listResources({ kind: 'body' })) for (const build of [null, 'engine:build_curvy']) {
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], body, build }).wear('wardrobe:ruffle_top');
        physics.updateState();
        const pose = physics.rigs.getPose(person.entity, { world_space: true }).joints;
        const drawn = drawComponents(person.entity, registry, 1, { joints: name => pose[name] });
        assert.ok(drawn.some(part => part.component === 'torso' && part.packets.length), `${body} ${build}`);
        person.remove();
    }
});

test('every top, bottom, shoe, legwear, wig, hat, piece of jewelry and the train dresses every engine body in the colours of a cosmetic that wears it, and draws; a hem trails its cloth', () => {
    const physics = new physicsSystem({ asset_library: registry });
    const worn = new Map();   // each top once, with the first cosmetic that wears it
    for (const [id, item] of Object.entries(items)) for (const w of item.wear ?? []) { const piece = w.garment.split(':')[1]; if (PORTED.includes(piece) && !worn.has(piece)) worn.set(piece, [id, w]); }
    assert.deepEqual([...worn.keys()].sort(), PORTED, 'each is worn by a cosmetic');
    for (const body of registry.listResources({ kind: 'body' })) for (const [id, { garment, values }] of worn.values()) {
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], body }).wear(garment, { values });
        const { cloth } = registry.getResource(garment);
        if (cloth) assert.notEqual(physics.findCloth(person.entity, cloth.name), null, `${id} trails its ${cloth.name}`);
        const pose = physics.rigs.getPose(person.entity, { world_space: true }).joints;
        const drawn = drawComponents(person.entity, registry, 1, { joints: name => pose[name] });
        assert.ok(drawn.some(part => part.component === DRAWS(garment.split(':')[1]) && part.packets.length), `${id} on ${body}`);
        for (const [name, value] of Object.entries(values)) assert.equal(person.entity.get('look').values[name], value, `${id} ${name}`);
        person.remove();
    }
});

test('a coat tail or train fans out again after its wearer spins right round as fast as a lash does', () => {
    for (const garment of ['demoness_tails', 'lilitu_train', 'crimson_train']) {
        const physics = new physicsSystem({ asset_library: registry }), person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0] }).wear('wardrobe:' + garment);
        const lies = () => { const f = person.entity.rotation; return physics.getClothPoints(physics.findCloth(person.entity, 'train')).map(([x, y]) => [x * Math.cos(f) + y * Math.sin(f), y * Math.cos(f) - x * Math.sin(f)]); };
        for (let i = 0; i < 90; i++) physics.updateState();
        const before = lies();
        for (const way of [1, -1]) { for (let i = 1; i <= 30; i++) { person.entity.rotateTo(way * i / 30 * Math.PI * 2); physics.updateState(); } for (let i = 0; i < 90; i++) physics.updateState(); }
        const off = Math.max(...lies().map((p, i) => Math.hypot(p[0] - before[i][0], p[1] - before[i][1])));
        assert.ok(off < 6, `${garment}: ${off.toFixed(1)} px from where it lay`);
    }
});

test('a garment\'s cloth can be laid out afresh, however much else is changing in the same step', () => {
    const physics = new physicsSystem({ asset_library: registry }), person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0] }).wear('wardrobe:demoness_hair').wear('wardrobe:demoness_tails');
    const step = () => { physics.updateState(); person.updateState(); };
    for (let i = 0; i < 30; i++) step();
    const old = physics.findCloth(person.entity, 'hair'); person.layCloth('hair'); assert.notEqual(physics.findCloth(person.entity, 'hair'), old, 'at once, when nothing waits');
    // a hit in the same step leaves a change waiting: the old cloth is still there when it is asked for
    const [a, b] = [0, 60].map(x => physics.createBody({ body_type: 'dynamic', position: [600 + x, 0], shape: { type: 'circle', radius: 8 } })), before = ['hair', 'train'].map(name => physics.findCloth(person.entity, name));
    let hit = 0; physics.on('contactBegin', () => { hit++; a.setLinearVelocity([0, 0]); }); a.setLinearVelocity([400, 0]);
    for (let i = 0; i < 60 && !hit; i++) physics.updateState();
    assert.ok(hit); const hair = physics.findCloth(person.entity, 'hair');
    physics.removeCloth(hair); assert.equal(physics.findCloth(person.entity, 'hair'), hair, 'put off, as in a busy wave');
    person.layCloth('hair').layCloth('train').layCloth('hair').layCloth('nothing');
    for (let i = 0; i < 4; i++) step();
    ['hair', 'train'].forEach((name, i) => { const now = physics.findCloth(person.entity, name); assert.ok(now !== null && now !== before[i], `${name} hangs again, a new one`); });
    person.layCloth('hair').takeOff('hair'); step(); assert.equal(physics.findCloth(person.entity, 'hair'), null, 'and not once it is taken off');
});

test('loose hair rides the head: its strands turn with the head and fall down her back, and the demon dancer\'s tendrils never settle', () => {
    const physics = new physicsSystem({ asset_library: registry });
    for (const style of ['long', 'braids', 'demon_dancer', 'afro']) {
        const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0] }).wear(`wardrobe:hair_${style}`, items[Object.keys(items).find(id => items[id].wear?.[0].garment === `wardrobe:hair_${style}`)].wear[0].values);
        const cloth = physics.findCloth(person.entity, 'hair'), { points, anchors } = registry.getResource(`wardrobe:hair_${style}`).cloth;
        for (let s = 0; s < 120; s++) physics.updateState(1 / 60);
        const head = () => physics.rigs.getPose(person.entity, { world_space: true }).joints.head, at = () => physics.getClothState(cloth).map(b => b.position);
        // where each vertex lies at rest, through the head joint
        const rest = i => { const { position: [x, y], rotation: a } = head(), [px, py] = points[i]; return [x + px * Math.cos(a) - py * Math.sin(a), y + px * Math.sin(a) + py * Math.cos(a)]; };
        for (const i of anchors) { const off = Math.hypot(...at()[i].map((v, k) => v - rest(i)[k])); assert.ok(off < .05, `${style}: root ${i} on the head (${off})`); }
        const tip = points.length - 1, was = at()[tip]; physics.updateState(1 / 60);
        const moved = Math.hypot(...at()[tip].map((v, k) => v - was[k]));
        assert.ok(style === 'demon_dancer' ? moved > .001 : moved < .05, `${style}: the last vertex ${style === 'demon_dancer' ? 'wiggles' : 'comes to rest'} (${moved.toFixed(4)} px a step)`);
        // a strand falls down her back: its tip behind its root, the way she faces (+x at rotation 0)
        const fall = registry.getResource(`wardrobe:hair_${style}`).cloth.fall;
        if (fall) assert.ok(at()[tip][0] < at()[anchors[anchors.length - 1]][0] - 5, `${style}: the last strand lies behind its root`);
        else { const d = Math.hypot(...at()[tip].map((v, k) => v - rest(tip)[k])); assert.ok(d < 1.5, `${style}: the last lobe settles (${d.toFixed(3)} px off its rest)`); }
        person.remove();
    }
});

test('a raised hood hides short hair and lets long hair spill out; other hats sit over the hair; the jewelry is worn all together', () => {
    const physics = new physicsSystem({ asset_library: registry });
    const drawn = person => { physics.updateState(); const pose = physics.rigs.getPose(person.entity, { world_space: true }).joints;
        return new Set(drawComponents(person.entity, registry, 1, { joints: name => pose[name] }).filter(part => part.packets.length).map(part => part.component)); };
    const wearing = (...ids) => { const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0] });
        for (const id of ids) for (const { garment, values } of items[id].wear) person.wear(garment, { values }); return person; };
    let person = wearing('wig_short_black', 'hat_hood'), parts = drawn(person);
    assert.ok(!parts.has('crown') && parts.has('head') && parts.has('hat') && parts.has('hood_back'), 'short hair hidden under the hood');
    person.takeOff('hat'); assert.ok(drawn(person).has('crown'), 'and back when it comes down'); person.remove();
    person = wearing('wig_long_teal', 'hat_hood'), parts = drawn(person);
    assert.ok(!parts.has('crown') && parts.has('hair'), 'long hair spills out from under it'); person.remove();
    person = wearing('wig_curls_black', 'hat_beanie'); assert.ok(drawn(person).has('crown'), 'a beanie hides nothing'); person.remove();
    person = wearing('jew_bangles', 'jew_hoops', 'jew_necklace', 'jew_sunglasses');
    assert.deepEqual(Object.keys(person.wearing).sort(), ['earrings', 'glasses', 'necklace', 'wrists']);
    person.remove();
    person = wearing('hat_wide_brim'); assert.notEqual(physics.findCloth(person.entity, 'hat'), null, 'the wide brim\'s ribbons and feather are a cloth'); person.remove();
});

test('the Crimson\'s train drags behind her on a walk and keeps its fan', () => {
    const physics = new physicsSystem({ asset_library: registry });
    const person = new humanoid(physics, { template: 'wardrobe:preview_walker', position: [0, 0], rotation: 0 });
    for (const { garment, values } of items.outfit_crimson.wear) person.wear(garment, { values });
    for (let s = 0; s < 120; s++) { person.entity.motor.setMovement([1, 0], { speed: 70, face_movement: true }); person.updateState(); physics.updateState(1 / 60); }
    const id = physics.findCloth(person.entity, 'train'), at = physics.getClothState(id).map(b => b.position), [x] = person.entity.position;
    const per = at.length / 5, tips = [0, 1, 2, 3, 4].map(c => at[c * per + per - 1]);   // five chains, root to tip
    assert.ok(tips.every(([tx]) => tx < x - 25), 'every chain trails behind');
    assert.ok(tips[4][1] - tips[0][1] > 18, `its outer chains stay apart (${(tips[4][1] - tips[0][1]).toFixed(1)})`);
});
