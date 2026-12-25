// Her furniture (furnishing.mjs): records in the inventory, grabbed and dragged as real bodies, turned by eighths, kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';
import { furnishing, readFurniture, readFurnishing, snapWay } from '../furnishing.mjs';

const folder = name => readdirSync(new URL(`../../data/${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(`../../data/${name}/${f}`, import.meta.url), 'utf8')));
const cart = JSON.parse(readFileSync(new URL('../../../engine/penthouse/examples/bar-cart.json', import.meta.url), 'utf8'));
const libraries = [cart, ...folder('libraries'), ...folder('maps').filter(m => m.library_id === 'apt_949')];
const home = libraries.find(l => l.library_id === 'home').resources, map = libraries.find(l => l.library_id === 'apt_949').resources.map;
const kit = home.hands, degrees = r => (Math.round(r * 180 / Math.PI) % 360 + 360) % 360;

async function flat(at, options = {}) {
    const registry = createEngineRegistry({ libraries });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('apt_949', class extends mapLevel {
        mapDefinition() { return { definition: { ...mapDefinition(registry, 'apt_949:map'), views: undefined }, map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; }
    });
    const her = engine.createEntity({ kind: 'character', position: at, collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const said = [], hands = furnishing({ engine, entity: her, notify: words => said.push(words), ...options });
    await engine.loadLevel('apt_949'); engine.start();
    let push = [0, 0];
    engine.registerSystem('walker', { beforePhysics() { const way = hands.step ?? push, pace = 200 * hands.pace; engine.basement.physics.updateBody(her, { linear_velocity: way.map(v => v * pace) }); } });
    const run = (seconds, way = [0, 0]) => { push = way; for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); push = [0, 0]; };
    const piece = id => engine.active_level.map.entity(id), stand = position => { engine.basement.physics.updateBody(her, { position, linear_velocity: [0, 0] }); run(.05); };
    return { engine, her, hands, said, run, piece, stand };
}

test('every piece in her home is a record, every record is a real object, and bad ones are refused', () => {
    readFurnishing(kit);
    const templates = new Set(libraries.flatMap(l => Object.keys(l.templates ?? {}).map(k => `${l.library_id}:${k}`)));
    const records = Object.values(home).filter(r => r.kind === 'furniture');
    for (const r of records) { readFurniture(r); for (const object of [r.object, ...(r.also ?? [])]) assert.ok(templates.has(object), object); }
    const known = new Map(records.flatMap(r => [r.object, ...(r.also ?? [])].map(object => [object, r])));
    // what stands in her home on the floor and can be used or sat on is on the list, so nothing new is left out of it
    for (const p of map.placements) if (/^(furniture|lamps:floor|kitchen):?/.test(p.object) && !/rug|crest|plant/.test(p.object)) assert.ok(known.has(p.object), `${p.object} has a furniture record`);
    for (const p of map.placements.filter(p => known.has(p.object))) {
        if (!known.get(p.object).fitted) assert.ok(p.authored_id, `${p.object} at ${p.at} has an authored_id`);
        for (const id of p.data?.own_lights ?? []) assert.ok(map.lights.some(l => l.authored_id === id), `${id} is a light of the map`);
    }
    assert.throws(() => readFurniture({ kind: 'furniture', object: 'furniture:bed', name: 'Bed', icon: '▰' }), /description/);
    assert.throws(() => readFurnishing({ ...kit, square: 45 }), /square/);
});

test('a way snaps to one of eight, the square ones with the wider pull', () => {
    const at = d => degrees(snapWay([Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)], kit.square));
    for (const [d, want] of [[0, 0], [27, 0], [30, 45], [45, 45], [61, 45], [63, 90], [-20, 0], [-45, 315], [178, 180], [-178, 180], [225, 225], [265, 270]]) assert.equal(at(d), want, `${d} degrees`);
});

test('she steps up to the sofa, drags it with her at a slower pace, a wall stops them both, and she lets it go', async () => {
    const { her, hands, run, piece, stand } = await flat([487, 655]);
    run(.05); assert.equal(hands.near.name, 'Sofa');
    const sofa = piece('furn_sofa'), from = [...sofa.position];
    assert.ok(hands.press()); run(.7);
    assert.ok(her.position[1] < 645, 'she stepped up to it'); assert.deepEqual(sofa.position.map(Math.round), from.map(Math.round), 'it waited');
    const gap = her.position[1] - sofa.position[1];
    run(.5, [0, 1]);
    assert.ok(sofa.position[1] > from[1] + 25, `it came along: ${sofa.position}`);
    assert.ok(Math.abs(her.position[1] - sofa.position[1] - gap) < 2, 'at her hands');
    assert.equal(degrees(sofa.rotation), 180, 'and kept its angle');
    run(12, [-1, 0]);
    const stopped = sofa.position[0]; run(1, [-1, 0]);
    assert.ok(Math.abs(sofa.position[0] - stopped) < 1, 'something solid holds it'); assert.ok(sofa.position[0] > 60, 'inside the flat');
    assert.ok(hands.press()); assert.equal(hands.holding, null);
    const rest = [...sofa.position]; stand([her.position[0], her.position[1]]); run(.5, [0, -1]);
    assert.deepEqual(sofa.position, rest, 'let go, it is scenery again');
});

test('the stick turns it: its front goes where it points, before her; with no room it stays', async () => {
    const { her, hands, said, run, piece } = await flat([487, 640]);
    run(.05); hands.press(); run(.7); run(.3, [0, 1]);
    const sofa = piece('furn_sofa');
    for (const [way, want] of [[[1, -.05], 270], [[.7, .7], 315], [[0, 1], 0], [[-1, 0], 90], [[0, -1], 180]]) {
        assert.ok(hands.turn(way), `turns to ${way}`); run(.4);
        assert.equal(degrees(sofa.rotation), want); assert.ok(Math.abs(sofa.position[0] - her.position[0]) < 12, 'still before her');
        assert.ok(hands.holding);
    }
    assert.equal(hands.turn([0, -1]), false, 'already that way');
    hands.release();
    // the bed, between its nightstands and the wall
    const tight = await flat([1052, 340]); tight.run(.05); assert.equal(tight.hands.near.name, 'Bed'); tight.hands.press(); tight.run(.7);
    assert.equal(tight.hands.turn([1, 1]), false); assert.match(tight.said.at(-1), /NO ROOM/); assert.equal(degrees(tight.piece('furn_bed').rotation), 0);
    assert.equal(said.length, 0);
});

test('a lamp carries its light; the kitchen is fitted; busy hands let go', async () => {
    let free = true;
    const { hands, run, piece, stand } = await flat([700, 660], { free: () => free });
    run(.05); assert.equal(hands.near.name, 'Floor Lamp'); hands.press(); run(.7); run(1, [0, -1]);
    const lamp = piece('furn_lamp_hall');
    assert.ok(lamp.position[1] < 670, `${lamp.position}`);
    for (const id of ['lamp_12', 'soft_3']) assert.deepEqual(piece(id).position.map(Math.round), lamp.position.map(Math.round), id);
    free = false; run(.05); assert.equal(hands.holding, null, 'a scene, a car or her death takes it from her hands'); free = true;
    const fitted = map.placements.find(p => p.object === 'kitchen:kitchen_bar'); stand([fitted.at[0], fitted.at[1] - 40]);
    assert.notEqual(hands.near?.name, 'Bar Table');
});

test('where she leaves things is kept in saves, and a new game puts them back', async () => {
    const { engine, hands, run, piece } = await flat([487, 640]);
    const sofa = piece('furn_sofa'), built = [...sofa.position];
    run(.05); hands.press(); run(.7); run(.6, [0, 1]); hands.turn([0, 1]); run(.4); hands.release();
    const left = sofa.position.map(Math.round), stands = () => piece('furn_sofa').position.map(Math.round);
    assert.notDeepEqual(left, built.map(Math.round));
    engine.saves.save('slot_1');
    engine.saves.newGame(); assert.deepEqual(stands(), built.map(Math.round), 'a new game has it where the flat was built with it');
    engine.saves.load('slot_1'); assert.deepEqual(stands(), left, 'the save brings it back');
    engine.unloadLevel(); await engine.loadLevel('apt_949'); run(.05);
    assert.deepEqual(stands(), left, 'back in the flat, it stands where she left it'); assert.equal(degrees(piece('furn_sofa').rotation), 0);
});

test('a tap puts the one she holds back, a hold puts back all, and never onto another piece', async () => {
    const { engine, her, hands, said, run, piece, stand } = await flat([487, 640]);
    const at = id => piece(id).position.map(Math.round), built = Object.fromEntries(map.placements.filter(p => p.authored_id).map(p => [p.authored_id, p.at]));
    const press = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) { hands.resetting(true, 1 / 60); engine.updateState(); } hands.resetting(false, 1 / 60); run(.05); };
    const shift = way => { run(.05); assert.ok(hands.press()); run(.7); run(.6, way); };
    shift([0, 1]); hands.release(); const sofa = at('furn_sofa'); assert.notDeepEqual(sofa, built.furn_sofa);
    stand([700, 660]); shift([0, -1]); assert.equal(hands.holding.name, 'Floor Lamp');
    press(.2);
    assert.equal(hands.holding, null); assert.deepEqual(at('furn_lamp_hall'), [700, 700], 'the lamp is back'); assert.deepEqual(piece('lamp_12').position.map(Math.round), [700, 700], 'its light too');
    assert.deepEqual(at('furn_sofa'), sofa, 'the sofa stays where she put it');
    // the lamp left in the sofa's place: the sofa is not stood on it
    engine.active_level.map.move('furn_lamp_hall', { position: built.furn_sofa });
    stand([sofa[0], sofa[1] + 52]); run(.05); assert.equal(hands.near.name, 'Sofa'); hands.press(); run(.7); press(.2);
    assert.match(said.at(-1), /FLOOR LAMP IS IN ITS PLACE/); assert.equal(hands.holding.name, 'Sofa', 'still in her hands');
    press(1.2);
    assert.match(said.at(-1), /ALL/); assert.equal(hands.holding, null);
    for (const id of ['furn_sofa', 'furn_lamp_hall', 'furn_bed']) assert.deepEqual(at(id), built[id], id);
    // she is never left inside a piece put back
    stand([487, 640]); shift([0, 1]); engine.basement.physics.updateBody(her, { position: [487, 586] }); hands.putBack(); run(.05);
    assert.ok(engine.basement.physics.isPlacementClear(her, her.position, { include_ghosts: false }), `she stepped aside: ${her.position}`);
});

test('the inventory lists her furniture, placed and fitted, and what she bought as stored', async () => {
    const { hands } = await flat([487, 640], { bought: () => ({ 'furniture:bed_noir': 1, 'furniture:velvet_sofa': 2 }), named: () => 'Noir Bed' });
    const rows = hands.records(), by = name => rows.filter(r => r.name === name);
    assert.equal(by('Floor Lamp')[0].count, 3); assert.equal(by('Refrigerator')[0].tag, 'FITTED · APARTMENT 949');
    assert.deepEqual(by('Sofa').map(r => [r.count, r.tag]), [[1, 'PLACED · APARTMENT 949'], [2, 'STORED']]);
    assert.equal(by('Noir Bed')[0].tag, 'STORED');
    assert.equal(new Set(rows.map(r => r.id)).size, rows.length); assert.ok(rows.every(r => r.category === 'furniture' && !r.usable));
});
