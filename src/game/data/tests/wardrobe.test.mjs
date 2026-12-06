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
const COLOR = /^#[0-9a-f]{6}$/;

// cosmetics made here, after classic
const NEW = ['outfit_glam_goddess_ivory'];
// classic's tops, built (batch one of the port)
const TOPS = ['coat', 'corset', 'crop_top', 'halter', 'off_shoulder', 'slip', 'sports_bra', 'track_jacket', 'tshirt'];
// and its bottoms (batch two)
const BOTTOMS = ['ball_gown', 'cargo', 'joggers', 'leggings', 'long_skirt', 'mermaid', 'pants', 'pleated_skirt', 'skirt', 'slip_skirt', 'slit_gown'];
const PORTED = [...TOPS, ...BOTTOMS].sort();

test('the catalog holds every classic cosmetic, with its name, category and price, and the ones made since', () => {
    validateLibrary(wardrobe); validateLibrary(cosmetics);
    assert.deepEqual(Object.keys(items).sort(), [...Object.keys(classic), ...NEW].sort());
    for (const [id, item] of Object.entries(classic)) {
        assert.equal(items[id].name, item.name, id); assert.equal(items[id].category, item.category, id); assert.equal(items[id].price, item.price, id);
        assert.equal(items[id].description, item.desc, id);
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

test('the built garments are the Sorcerer\'s, the Glam Goddess\'s, the tops and the bottoms, and the Sorcerer converts to exactly its port\'s colours', () => {
    assert.deepEqual(registry.listResources({ kind: 'garment' }).sort(), ['wardrobe:hair_ponytail', 'wardrobe:heels', 'wardrobe:pencil_skirt', 'wardrobe:ruffle_gown', 'wardrobe:ruffle_top', 'wardrobe:sleeved_crop', ...PORTED.map(id => 'wardrobe:' + id)].sort());
    assert.deepEqual(Object.entries(items).filter(([, item]) => item.wear && ready(item)).map(([id]) => id).sort(), ['outfit_anavia', 'outfit_angel', 'outfit_aurora', 'outfit_glam_goddess_ivory', 'outfit_masquerade', 'outfit_moonlit_satin', 'outfit_neon',
        'outfit_neon_siren', 'outfit_silver_queen', 'outfit_sorcerer', 'outfit_sorcerer_long', 'outfit_suited', 'outfit_suited_long', 'outfit_velvet_rose', 'wig_ponytail_black'].sort());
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

test('every top and bottom dresses every engine body in the colours of a cosmetic that wears it, and draws; a hem trails its cloth', () => {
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
        assert.ok(drawn.some(part => part.component === (TOPS.includes(garment.split(':')[1]) ? 'torso' : 'pelvis') && part.packets.length), `${id} on ${body}`);
        for (const [name, value] of Object.entries(values)) assert.equal(person.entity.get('look').values[name], value, `${id} ${name}`);
        person.remove();
    }
});
