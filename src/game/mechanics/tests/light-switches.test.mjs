// Light switches (light-switches.mjs): a wall switch works its room's fittings, a lamp works itself, kept in saves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';
import { furnishing } from '../furnishing.mjs';
import { lightSwitches, readSwitch } from '../light-switches.mjs';
import { stealth } from '../stealth.mjs';

const folder = name => readdirSync(new URL(`../../data/${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => JSON.parse(readFileSync(new URL(`../../data/${name}/${f}`, import.meta.url), 'utf8')));
const cart = JSON.parse(readFileSync(new URL('../../../engine/penthouse/examples/bar-cart.json', import.meta.url), 'utf8'));
const maps = folder('maps'), libraries = [cart, ...folder('libraries'), ...maps.filter(m => ['house_of_death', 'demoness_palace'].includes(m.library_id)), ...maps.filter(m => m.library_id === 'apt_949')];
const map = libraries.at(-1).resources.map;

async function flat(at, options = {}) {
    const registry = createEngineRegistry({ libraries }), engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('apt_949', class extends mapLevel {
        mapDefinition() { return { definition: { ...mapDefinition(registry, 'apt_949:map'), views: undefined }, map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; }
    });
    const her = engine.createEntity({ kind: 'character', position: at, collision_shape: { shape_type: 'circle', radius: 12 } }, { lifetime: 'session' });
    const hands = furnishing({ engine, entity: her, ...options }), lamps = lightSwitches({ engine, entity: her, free: () => !hands.holding });
    await engine.loadLevel('apt_949'); engine.start();
    const run = seconds => { for (let i = 0; i < Math.round(seconds * 60); i++) engine.updateState(); };
    const stand = (position, rotation = 0) => { engine.basement.physics.updateBody(her, { position, rotation, linear_velocity: [0, 0] }); run(.05); };
    stand(at); return { engine, her, hands, lamps, run, stand, room: id => engine.active_level.map.rooms.getFlag(id, 'lights_off') === true, piece: id => engine.active_level.map.entity(id) };
}

test('on every map with switches: each switch works a group with lights in it, and each lamp of its own is in its own', () => {
    let switches = 0;
    for (const m of maps.flatMap(l => Object.values(l.resources ?? {})).filter(r => r.kind === 'map' && r.placements?.some(p => p.data?.light_switch))) {
        const groups = new Map(); for (const l of m.lights) if (l.data?.light_group) groups.set(l.data.light_group, [...(groups.get(l.data.light_group) ?? []), l.authored_id]);
        for (const p of m.placements) if (p.data?.lights && p.data.light_group) groups.set(p.data.light_group, [...(groups.get(p.data.light_group) ?? []), p.authored_id]);   // (a piece that carries its light)
        const works = new Set(m.placements.map(p => p.data?.light_switch).filter(Boolean).map(s => { readSwitch(s); if (s.room) assert.ok(m.rooms[s.room], s.room); assert.ok(groups.get(s.group)?.length, `${s.group} has lights`); switches++; return s.group; }));
        for (const p of m.placements.filter(p => p.data?.own_lights)) {
            assert.ok(p.data.light_group && !works.has(p.data.light_group), `${p.authored_id} is not on a wall switch`);
            assert.deepEqual([...groups.get(p.data.light_group)].sort(), [...p.data.own_lights].sort(), `${p.authored_id}'s lights go with it`); works.add(p.data.light_group);
        }
        for (const g of [...groups.keys(), ...m.placements.map(p => p.data?.light_group).filter(Boolean)]) assert.ok(works.has(g), `something works ${g}`);
    }
    assert.ok(switches >= 4);
});

test('a wall switch darkens its room and only its fittings; a lamp works itself', async () => {
    const { lamps, stand, room, piece, her } = await flat([700, 640]), heard = []; lamps.on('switched', e => heard.push(e));
    assert.equal(lamps.near, null); assert.equal(lamps.label, '');
    stand([930, 300], Math.PI); assert.equal(lamps.label, 'Lights · Turn off');
    assert.ok(lamps.press()); assert.ok(room('bedroom')); assert.ok(!room('main_room') && !room('bathroom'));
    assert.equal(piece('switch_bedroom').get('look').values.tell, '#ffb45e', 'its tell-tale glows, to be found in the dark');
    assert.ok(lamps.isOn('apt_949/furn_lamp_rose') && lamps.isOn('apt_949/furn_nightstand_l'), 'the lamps standing in it stay on');
    assert.equal(heard[0].group, 'apt_949/bedroom'); assert.equal(heard[0].by, her);
    stand([1100, 425], -Math.PI / 2); assert.equal(lamps.label, 'Lamp · Turn off'); lamps.press();
    assert.ok(!lamps.isOn('apt_949/furn_lamp_rose') && lamps.isOn('apt_949/furn_nightstand_r'));
    stand([930, 300], Math.PI); assert.equal(lamps.label, 'Lights · Turn on'); lamps.press(); assert.ok(!room('bedroom')); assert.ok(!lamps.isOn('apt_949/furn_lamp_rose'));
});

test('she can reach every switch and lamp, and none through a wall', async () => {
    const { lamps, stand } = await flat([700, 640]), at = { switch_main_room: [826, 870], switch_veranda: [794, 178], switch_bedroom: [930, 300], switch_bathroom: [1030, 578] };
    for (const [id, p] of Object.entries(at)) { stand(p); assert.equal(lamps.near?.entity.get('authored_id'), id); }
    stand([880, 300]); assert.equal(lamps.near, null, 'the bedroom switch is not reached from the living room');
});

test('kept in saves, on her next visit, and undone by a new game', async () => {
    const { engine, lamps, stand, room } = await flat([930, 300]);
    lamps.press(); lamps.set('apt_949/furn_lamp_hall', false); engine.saves.save('slot_1');
    engine.saves.newGame(); assert.ok(!room('bedroom') && lamps.isOn('apt_949/furn_lamp_hall'));
    engine.saves.load('slot_1'); assert.ok(room('bedroom') && !lamps.isOn('apt_949/furn_lamp_hall'));
    engine.unloadLevel(); await engine.loadLevel('apt_949'); stand([930, 300]); assert.ok(room('bedroom')); assert.equal(lamps.label, 'Lights · Turn on');
    assert.throws(() => lamps.set('bedroom', false), /map\/name/); assert.throws(() => readSwitch({ group: 'x' }), /group/);
});

test('a lamp carried to another room, or bought and brought out, is still its own switch', async () => {
    const { engine, hands, lamps, run, stand, piece } = await flat([700, 660], { bought: () => ({ 'furniture:nightstand': 1 }) });
    lamps.press(); assert.ok(!lamps.isOn('apt_949/furn_lamp_hall')); hands.press(); run(.7); assert.equal(lamps.near, null, 'not with her hands full'); hands.press();
    engine.active_level.map.move('furn_lamp_hall', { position: [1200, 700] }); stand([1200, 730], -Math.PI / 2); assert.equal(lamps.near.group, 'apt_949/furn_lamp_hall');
    stand([700, 380]); assert.ok(hands.place('furniture:nightstand')); run(.8); hands.press(); run(.05);
    assert.equal(lamps.near?.group, 'apt_949/own_1'); assert.equal(piece('own_1_light_0').get('light_group'), 'apt_949/own_1'); lamps.press(); assert.ok(!lamps.isOn('apt_949/own_1'));
});

test('in her home being hidden does not show, unless there is an encounter, the map says so, or it is asked for', async () => {
    const { engine, her, run } = await flat([700, 640]); let foe = false; const seen = stealth({ engine, entity: her, encounter: () => foe }); run(.2);
    assert.equal(seen.shown, false); foe = true; assert.equal(seen.shown, true); foe = false;
    seen.show(true); assert.equal(seen.shown, true); seen.show(null); assert.equal(seen.shown, false);
    const level = engine.active_level, was = level.definition; level.definition = { ...was, switches: { ...was.switches, hiding: true } }; assert.equal(seen.shown, true, 'the map says so');
    level.definition = { ...was, home: undefined }; assert.equal(seen.shown, true, 'everywhere that is not hers'); level.definition = was;
    seen.show(true); engine.unloadLevel(); await engine.loadLevel('apt_949'); assert.equal(seen.shown, false, 'asked for by hand, it lasts until she leaves');
    assert.throws(() => seen.show('yes'), /true, false/);
});

test("the House of Death: something sinks every room into shadow, candles are snuffed, and all of it lit again once she leaves", async () => {
    const { engine, lamps, stand, run } = await flat([700, 640]); const registry = engine.directory.assets;
    engine.registerLevel('house_of_death', class extends mapLevel { mapDefinition() { return { definition: { ...mapDefinition(registry, 'house_of_death:map'), views: undefined }, map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; } });
    await engine.loadLevel('house_of_death'); run(.1);
    const { map: def } = maps.find(m => m.library_id === 'house_of_death').resources, step = 24;
    for (const p of def.placements.filter(p => p.object === 'lamps:wall_switch')) {
        stand([p.at[0] + Math.cos(p.rotation) * step, p.at[1] + Math.sin(p.rotation) * step], p.rotation + Math.PI);
        assert.equal(lamps.near?.entity.get('authored_id'), p.authored_id);
        lamps.press(); assert.ok(engine.active_level.map.rooms.getFlag(p.data.light_switch.room, 'lights_off'));
    }
    assert.deepEqual(Object.keys(def.rooms).filter(r => !def.placements.some(p => p.data?.light_switch?.room === r)), [], 'every room can be darkened');
    for (const r of Object.values(def.rooms)) if (r.type === 'indoor') assert.ok(1 - r.fill * 1.3 > .3, 'and lit, she is seen in it (player:stealth)');
    stand([280, 700], -Math.PI / 2); assert.equal(lamps.label, 'Candles · Snuff', 'the dining room by its table');
    stand([101, 145], -Math.PI / 2); assert.equal(lamps.label, 'Candles · Snuff'); lamps.press(); assert.equal(lamps.label, 'Candles · Light');
    stand([440, 490], -Math.PI / 2); assert.equal(lamps.label, 'Lamp · Turn off');
    assert.deepEqual(engine.saves.capture().sections['home.lights'].data ?? engine.saves.capture().sections['home.lights'], { off: [] });
    await engine.loadLevel('apt_949'); run(.1); assert.ok(lamps.isOn('house_of_death/library') && lamps.isOn('house_of_death/furn_candelabra_1'));
});

test("the Demoness Palace: every room but the ember bath can be darkened, and each brazier is smothered on its own", async () => {
    const { engine, lamps, stand, run } = await flat([700, 640]); const registry = engine.directory.assets;
    engine.registerLevel('demoness_palace', class extends mapLevel { mapDefinition() { return { definition: { ...mapDefinition(registry, 'demoness_palace:map'), views: undefined }, map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; } });
    await engine.loadLevel('demoness_palace'); run(.1);
    const { map: def } = maps.find(m => m.library_id === 'demoness_palace').resources, step = 24;
    for (const p of def.placements.filter(p => p.object === 'lamps:wall_switch')) {
        stand([p.at[0] + Math.cos(p.rotation) * step, p.at[1] + Math.sin(p.rotation) * step], p.rotation + Math.PI);
        assert.equal(lamps.near?.entity.get('authored_id'), p.authored_id);
        lamps.press(); assert.ok(engine.active_level.map.rooms.getFlag(p.data.light_switch.room, 'lights_off'));
    }
    assert.deepEqual(Object.keys(def.rooms).filter(r => !def.placements.some(p => p.data?.light_switch?.room === r)), ['bath']);
    const braziers = def.placements.filter(p => p.object === 'palace:brazier'); assert.equal(braziers.length, 6);
    for (const b of braziers) { stand([b.at[0], b.at[1] - 40], Math.PI / 2); assert.equal(lamps.label, 'Brazier · Smother'); lamps.press(); assert.equal(lamps.label, 'Brazier · Light'); }
    await engine.loadLevel('apt_949'); run(.1); assert.ok(lamps.isOn('demoness_palace/throne') && lamps.isOn('demoness_palace/furn_brazier_1'));
});
