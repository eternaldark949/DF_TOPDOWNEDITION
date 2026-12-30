// Her furniture (furnishing.mjs): records in the inventory, grabbed and dragged as real bodies, turned by eighths, kept.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';
import { furnitureFeel, readDragFeel } from '../furniture-feel.mjs';
import { furnishing, readFurniture, readFurnishing, snapWay, drawnWay } from '../furnishing.mjs';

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
    engine.registerSystem('walker', { beforePhysics() { const way = hands.step ?? push; hands.walk(push); const pace = 200 * hands.pace; engine.basement.physics.updateBody(her, { linear_velocity: way.map(v => v * pace) }); } });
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
    for (const p of map.placements) if (/^(furniture|apartment|lamps:floor|kitchen):?/.test(p.object) && !/rug|crest|plant/.test(p.object)) assert.ok(known.has(p.object), `${p.object} has a furniture record`);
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

test('a stick is held near each eighth and runs on smoothly between', () => {
    const at = d => drawnWay(d * Math.PI / 180, kit) * 180 / Math.PI;
    for (const [d, want] of [[0, 0], [10, 0], [-11, 0], [45, 45], [40, 45], [90, 90]]) assert.ok(Math.abs(at(d) - want) < 1e-6, `${d}`);
    for (let d = -179; d < 178; d++) { const step = at(d + 1) - at(d); assert.ok(step > -1e-9 && step < 2.5, `${d}: ${step}`); }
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

test('she is the hinge: the piece swings round her as she turns, smoothly, and settles square', async () => {
    const { engine, her, hands, run, piece } = await flat([487, 640]);
    run(.05); hands.press(); run(.7); run(.3, [0, 1]);
    const sofa = piece('furn_sofa'), reach = () => Math.hypot(sofa.position[0] - her.position[0], sofa.position[1] - her.position[1]), arm = reach(), stood = [...her.position];
    const steer = (seconds, way) => { let most = 0; for (let i = 0; i < Math.round(seconds * 60); i++) { const was = sofa.rotation; hands.turn(way); engine.updateState(); most = Math.max(most, Math.abs(Math.atan2(Math.sin(sofa.rotation - was), Math.cos(sofa.rotation - was)))); } return most; };
    const angle = Math.PI * .28, most = steer(1.2, [Math.sin(angle), -Math.cos(angle)]);   // (50 degrees round to the right: inside the 45's pull)
    assert.ok(most < .1, `no jump in any step: ${most}`); assert.equal(degrees(sofa.rotation), 225);
    assert.ok(Math.abs(reach() - arm) < 1.5, 'the same arm from her'); assert.ok(Math.hypot(her.position[0] - stood[0], her.position[1] - stood[1]) < 6, 'she turns on the spot');
    const free = 65 * Math.PI / 180; steer(.8, [Math.sin(free), -Math.cos(free)]);
    const open = degrees(sofa.rotation); assert.ok(open > 230 && open < 268, `free between the two: ${open}`); assert.ok(hands.turning);
    run(.8); assert.equal(degrees(sofa.rotation), 270, 'let go, it eases on to the nearest'); assert.ok(!hands.turning);
    assert.ok(sofa.position[0] > her.position[0] + 40 && Math.abs(sofa.position[1] - her.position[1]) < 6, 'out to her right, where she faces');
    hands.turnBy(-1); run(.8); assert.equal(degrees(sofa.rotation), 225, 'and by eighths with the keys');
    // let go mid-swing, it settles first
    steer(.15, [0, -1]); hands.press(); assert.ok(hands.holding); run(.8); assert.equal(hands.holding, null); assert.equal(degrees(sofa.rotation) % 45, 0);
});

test('what it swings against holds it off or moves her back, and it is always left square and clear', async () => {
    for (const [spot, id] of [[[1052, 340], 'furn_bed'], [[700, 660], 'furn_lamp_hall'], [[487, 640], 'furn_sofa']]) {
        const { engine, her, hands, run, piece } = await flat(spot); run(.05); assert.ok(hands.press()); run(.7);
        const body = piece(id);
        for (const way of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
            for (let i = 0; i < 90; i++) { hands.turn(way); engine.updateState(); }
            run(1.6); assert.ok(!hands.turning, 'it settles');
            assert.ok(her.position[0] > 0 && her.position[0] < 1400 && her.position[1] > 0 && her.position[1] < 900, 'indoors');
        }
        hands.release(); const off = degrees(body.rotation) % 45; assert.ok(off === 0, `${id} square: ${degrees(body.rotation)}`);
        assert.ok(engine.basement.physics.isPlacementClear(body, body.position, { rotation: body.rotation, include_ghosts: false, ignore_body: [her, body] }), `${id} is not in anything: ${body.position}`);
    }
});

test('swung into the narrow way between the bar and the counter, it comes out again and is never left askew', async () => {
    const { engine, her, hands, run, piece } = await flat([487, 640]); run(.05); hands.press(); run(.7); run(.5, [0, 1]);
    const sofa = piece('furn_sofa'), steer = (seconds, d) => { for (let i = 0; i < seconds * 60; i++) { hands.turn([Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)]); engine.updateState(); } };
    for (const d of [0, 90, 180, 238]) steer(1, d);
    run(1.5); assert.ok(!hands.turning); assert.equal(degrees(sofa.rotation) % 45, 0, `settled at ${degrees(sofa.rotation)}`);
    steer(3, -90); run(1); assert.equal(degrees(sofa.rotation), 180, 'and back up, one way round or the other');
    hands.press(); run(1); assert.equal(hands.holding, null);
    assert.ok(engine.basement.physics.isPlacementClear(her, her.position, { include_ghosts: false }), 'nothing on her');
});

test('every piece she can move stands clear where it was built, so it can go back', async () => {
    const { engine, piece } = await flat([700, 500]), movable = new Set(Object.values(home).filter(r => r.kind === 'furniture' && !r.fitted).map(r => r.object));
    for (const p of map.placements.filter(p => movable.has(p.object))) {
        const e = piece(p.authored_id); assert.ok(engine.basement.physics.isPlacementClear(e, e.position, { rotation: e.rotation, include_ghosts: false }), p.authored_id);
    }
});

test('nothing built into her flat stands in anything else, and she can walk to every room', async () => {
    const { engine, her, piece } = await flat([700, 640]), { physics } = engine.basement;
    for (const p of map.placements.filter(p => p.authored_id?.startsWith('furn_'))) { const e = piece(p.authored_id); assert.ok(physics.isPlacementClear(e, e.position, { rotation: e.rotation, include_ghosts: false, ignore_body: [her, e] }), `${p.authored_id} stands clear`); }
    // a flood over the floor in steps of 10, her own size, the doors taken as open
    const doors = map.doors.map(d => [d.x - 14, d.y - 14, d.x + d.w + 14, d.y + d.h + 14]), door = ([x, y]) => doors.some(([l, u, r, b]) => x > l && x < r && y > u && y < b);
    const clear = at => door(at) || physics.isPlacementClear(her, at, { include_ghosts: false }), seen = new Set(['700,640']), queue = [[700, 640]];
    while (queue.length) { const [x, y] = queue.shift(); for (const at of [[x + 10, y], [x - 10, y], [x, y + 10], [x, y - 10]]) { const k = `${at}`; if (at[0] < 0 || at[1] < 0 || at[0] > 1400 || at[1] > 900 || seen.has(k) || !clear(at)) continue; seen.add(k); queue.push(at); } }
    for (const [what, at] of Object.entries({ spawn: [1050, 370], lift: [700, 850], bar: [340, 700], kitchen: [350, 810], minispree: [200, 590], bookshelf: [390, 260], piano: [720, 610], tub: [1240, 680], shower: [1270, 830], basins: [1030, 820], fire_bowl: [630, 150], telescope: [780, 80], loungers: [430, 90], wardrobe: [1330, 370], vanity: [1310, 420] })) assert.ok(seen.has(`${at}`), `she can get to the ${what}`);
});

test('the bed comes out from between its nightstands and goes back in, even lined up a little off', async () => {
    for (const off of [0, 8, -10]) {
        const { hands, run, piece } = await flat([1052, 340]); run(.05); hands.press(); run(.7);
        const bed = piece('furn_bed'), built = [...bed.position];
        run(1.6, [0, 1]); assert.ok(bed.position[1] > built[1] + 60, `out: ${bed.position}`);
        run(Math.abs(off) / 90, [Math.sign(off), 0]); run(3, [.12, -1]);
        assert.ok(bed.position[1] < built[1] + 3, `${off} off, back in: ${bed.position}`);
        hands.press(); assert.equal(degrees(bed.rotation), 0);
    }
});

test('it sounds and feels like what it is dragged over, as heavy as it is, and knocks on what it meets', async () => {
    readDragFeel(home.feel); assert.throws(() => readDragFeel({ ...home.feel, other: 'lava' }), /other/);
    const drag = async (spot, way, seconds) => {
        const k = await flat(spot), ticks = [], knocks = [], feel = furnitureFeel({ engine: k.engine, home: k.hands, rumble: (ms, strength) => ms && ticks.push([ms, strength]) });
        k.hands.on('bump', b => knocks.push(b)); k.run(.05); k.hands.press(); k.run(.7); assert.equal(ticks.length, 1, 'one as she takes it up'); ticks.length = 0;
        const heard = () => k.engine.basement.audio.backend.holding().filter(h => h.level > .01), floors = new Set(); let loud = 0;
        assert.equal(heard().length, 0, 'still, it is silent');
        const from = [...k.her.position]; for (let i = 0; i < seconds * 60; i++) { k.run(1 / 60, way); if (feel.floor) floors.add(feel.floor); loud = Math.max(loud, ...heard().map(h => h.level), 0); }
        return { ...k, ticks, knocks, feel, floors: [...floors], loud, went: Math.hypot(k.her.position[0] - from[0], k.her.position[1] - from[1]), heard };
    };
    const bed = await drag([1052, 340], [0, 1], 1); assert.deepEqual(bed.floors, ['carpet']); assert.ok(bed.loud > .05); assert.ok(bed.ticks.length > 1);
    bed.run(.5); assert.equal(bed.heard().length, 0, 'it goes quiet when she stops');
    const sofa = await drag([487, 640], [0, 1], .9); assert.deepEqual(sofa.floors, ['carpet', 'wood'], 'off the rug and onto the boards');
    const lamp = await drag([700, 660], [0, -1], .6);
    assert.ok(lamp.went / .6 > sofa.went / .9 && sofa.went / .9 > bed.went, 'the heavier the slower');
    assert.ok(Math.max(...lamp.ticks.map(t => t[1])) < Math.max(...sofa.ticks.map(t => t[1])), 'and the stronger in her hands');
    // into the wall: one knock, not one each step, and a deep one
    for (const id of ['furn_coffee_table', 'furn_bookshelf', 'furn_side_l', 'furn_side_r', 'furn_fireplace']) sofa.engine.active_level.map.remove(id);   // (what stands between it and the wall)
    const before = sofa.knocks.length; sofa.run(9, [0, -1]); const wall = sofa.knocks.slice(before); assert.ok(wall.length >= 1 && wall.length <= 4, `${wall.length} knocks`); assert.equal(wall.at(-1).what, 'wall'); assert.ok(wall.at(-1).speed > 40);
    sofa.ticks.length = 0; sofa.hands.press(); assert.ok(sofa.ticks[0][1] > .5, 'set down with a thump'); assert.equal(sofa.engine.basement.audio.held, 0);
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
    run(.05); hands.press(); run(.7); run(.6, [0, 1]); hands.turnBy(4); run(1.6); hands.release();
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
    assert.equal(new Set(rows.map(r => r.id)).size, rows.length); assert.ok(rows.every(r => r.category === 'furniture' && r.usable === (r.tag === 'STORED')));
});

test('she puts a piece away and brings it out into her hands, its light with it; bought ones too, as many as she has', async () => {
    const { engine, her, hands, said, run, piece, stand } = await flat([700, 660], { bought: () => ({ 'furniture:nightstand': 1 }) });
    const has = id => engine.active_level.map.has(id), rows = tag => hands.records().filter(r => r.tag === tag).map(r => `${r.name} ${r.count}`);
    run(.05); hands.press(); run(.7); assert.equal(hands.holding.name, 'Floor Lamp');
    assert.ok(hands.store()); run(.05);
    assert.ok(!has('furn_lamp_hall') && !has('lamp_12') && !has('soft_3'), 'gone, its light too'); assert.equal(hands.holding, null);
    assert.deepEqual(rows('STORED').sort(), ['Floor Lamp 1', 'Nightstand 1']); assert.match(said.at(-1), /STORED/);
    // out again: the home's own comes back as itself, in her hands
    stand([700, 500]); assert.ok(hands.place('lamps:floor_lamp')); run(.8);
    assert.equal(hands.holding?.name, 'Floor Lamp'); assert.ok(has('lamp_12')); run(.5, [0, 1]);
    assert.deepEqual(piece('lamp_12').position.map(Math.round), piece('furn_lamp_hall').position.map(Math.round)); hands.press(); run(.05);
    assert.deepEqual(rows('STORED'), ['Nightstand 1']); assert.equal(hands.place('lamps:floor_lamp'), false, 'none left');
    // a bought one is a new piece of the home
    stand([700, 380]); assert.ok(hands.place('furniture:nightstand')); run(.8); assert.equal(hands.holding?.name, 'Nightstand');
    const id = hands.entity.get('authored_id'); assert.equal(id, 'own_1'); hands.press(); run(.05); const at = piece(id).position.map(Math.round);
    assert.deepEqual(piece('own_1_light_0').position.map(Math.round), at, 'its lamp shines from it'); assert.deepEqual(rows('STORED'), []);
    assert.equal(hands.place('furniture:nightstand'), false);
    // it is there on the next visit and in the save, and not in a new game
    engine.saves.save('slot_1'); engine.unloadLevel(); await engine.loadLevel('apt_949'); run(.05);
    assert.deepEqual(piece('own_1').position.map(Math.round), at); assert.ok(has('own_1_light_0'));
    engine.saves.newGame(); assert.ok(!has('own_1') && !has('own_1_light_0')); assert.ok(has('furn_lamp_hall'));
    engine.saves.load('slot_1'); assert.deepEqual(piece('own_1').position.map(Math.round), at);
    // PUT BACK stores what was never built here; all back stands the home as it was built
    stand([at[0], at[1] + 40]); run(.05); assert.equal(hands.near?.name, 'Nightstand'); hands.press(); run(.7); hands.putBack(); run(.05);
    assert.ok(!has('own_1')); assert.deepEqual(rows('STORED'), ['Nightstand 1']);
    hands.place('furniture:nightstand'); run(.8); hands.press(); hands.putBackAll(); run(.05);
    assert.ok(!map.placements.some(p => p.authored_id?.startsWith('own_'))); assert.deepEqual(rows('STORED'), ['Nightstand 1']);
    assert.ok(engine.basement.physics.isPlacementClear(her, her.position, { include_ghosts: false }));
});

test('every home lights the tops of what she moves, wherever it stands', () => {
    const homes = folder('maps').flatMap(l => Object.values(l.resources ?? {})).filter(r => r.kind === 'map' && r.home); assert.ok(homes.length >= 2);
    for (const m of homes) { assert.ok(m.night?.top_light?.count > 0, `${m.home} has a night.top_light`); assert.ok(m.night.top_light.height > 41, `${m.home}: it shines over a sofa`); }
});

test('with no room she keeps it stored, and away from home it cannot come out', async () => {
    const { hands, said, run, stand, engine } = await flat([344, 838], { bought: () => ({ 'furniture:bed_noir': 1 }) });
    run(.1); assert.ok(hands.place('furniture:bed_noir')); run(.8);
    if (hands.holding) { assert.ok(engine.basement.physics.isPlacementClear(hands.entity, hands.entity.position, { rotation: hands.entity.rotation, include_ghosts: false })); }
    else { assert.match(said.at(-1), /NO ROOM/); assert.equal(hands.stored().get('furniture:bed_noir'), 1); }
    engine.unloadLevel(); assert.equal(hands.place('furniture:bed_noir'), false); assert.match(said.at(-1), /AT HOME/);
});

test('everything Enni Cole sells can be moved about a home', () => {
    const known = new Set(Object.values(home).filter(r => r.kind === 'furniture' && !r.fitted).map(r => r.object)), shop = libraries.find(l => l.library_id === 'shops').resources.enni_cole;
    for (const o of shop.departments.flatMap(d => d.offers ?? [])) assert.ok(known.has(o.object), `${o.name} has a furniture record`);
});
