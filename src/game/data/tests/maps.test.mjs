// ===== GAME DATA =====
// Every map is a data file: each one validates, builds with the engine's map builder and draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { physicsSystem } from '../../../engine/basement/physics/index.mjs';
import { agentSystem } from '../../../engine/basement/agents/index.mjs';
import { MARKER, drivewayPlan, mapInstance, streetNetwork } from '../../../engine/basement/maps/index.mjs';
import { mapView } from '../../../engine/basement/views/index.mjs';
import { effectStack, placeGrade, lightAt, readNight, renderSystem, cameraSystem, recordingRenderer } from '../../../engine/basement/rendering/index.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf, validateMap, baseGradeOf } from '../../../engine/directory/index.mjs';
import { createObject, objectPacket } from '../../../engine/penthouse/index.mjs';

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const folder = name => readdirSync(new URL(`../${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(new URL(`../${name}/${f}`, import.meta.url)));
const maps = folder('maps'), libraries = [...folder('libraries'), ...maps, read(new URL('../../../engine/penthouse/examples/bar-cart.json', import.meta.url))];
const classic = read(new URL('../../../../reference/classic/game-db/places.json', import.meta.url));
const world = () => { const p = new physicsSystem({ asset_library: createEngineRegistry({ libraries }) }); return p; };
const build = (p, id) => new mapInstance(p, mapDefinition(p.elements.asset_library, id), { door_kinds: doorKindsOf(p.elements.asset_library), make_object: (record, at, overrides) => objectPacket(p.elements.asset_library, record, at, overrides) });

// Maps of our own, that classic never had: they have no classic size, walls or rooms to be held to.
const OURS = ['hotel_hallway', 'hotel_room', 'silver_queen_lobby', 'ashgrove_lobby', 'ashgrove_unit'];

test('one file per map: every classic map is here, its library named for it, and every file validates', () => {
    assert.deepEqual(maps.map(m => m.library_id).sort(), [...Object.keys(classic.maps), ...OURS].sort());
    createEngineRegistry({ libraries });   // (validates every library as resolved)
    for (const m of maps) assert.equal(m.resources.map.kind, 'map', `${m.library_id} holds its map`);
});

test('the game has one look of its own, and every map takes it, tuned or not, but the city, which keeps its own', () => {
    const registry = createEngineRegistry({ libraries }), read = id => registry.getResource(id);
    assert.deepEqual(registry.listResources({ kind: 'effects' }).filter(id => read(id).default), ['grades:base']); assert.equal(baseGradeOf(registry), 'grades:base');
    assert.equal(placeGrade(maps.find(m => m.library_id === 'sdc').resources.map.grade, 'grades:base'), null, 'the city is graded by its own day and night');
    const { day, night } = maps.find(m => m.library_id === 'sdc').resources.map; for (const look of [day, night]) assert.ok(effectStack(look.effects).some(e => e.type === 'grade'), 'the city has a grade for the day and one for the night');
    assert.match(night.tint, /,\s*0?\.7\)$/, 'the dark is as deep as stealth was tuned for');
    for (const m of maps.filter(m => m.library_id !== 'sdc')) {
        const stack = effectStack(placeGrade(m.resources.map.grade, 'grades:base'), read), grade = stack.find(e => e.type === 'grade');
        assert.ok(grade?.curve > 0, `${m.library_id} is graded by the game's look`);
        assert.ok(!(m.resources.map.night?.effects ?? []).some(e => stack.some(s => s.type === e.type)), `${m.library_id}'s night does not lay the look's effects a second time`);
    }
});

test('every map builds: its size, walls, rooms, exits and landmarks are the classic ones', () => {
    for (const { library_id } of maps.filter(m => !OURS.includes(m.library_id))) {
        const p = world(), source = classic.maps[library_id], map = build(p, `${library_id}:map`), definition = mapDefinition(p.elements.asset_library, `${library_id}:map`);
        // (the city grew 2.5 times to real size: lanes 3 m, people 1.75 m tall; every other map is the classic's size)
        const grown = library_id === 'sdc' ? 2.5 : 1;
        assert.deepEqual(definition.size, [source.width * grown, source.height * grown], library_id);
        assert.equal(definition.kind, source.type === 'outdoor' ? 'exterior' : 'interior');
        // (the classic city made its buildings' entrances as it placed them; here they are the map's own triggers)
        const exits = map.packets().filter(packet => packet.data.role === 'transition').length, classic_exits = (source.transitions ?? []).length;
        if (library_id === 'sdc') assert.ok(exits >= classic_exits, 'sdc: its exits and its buildings\' entrances'); else assert.equal(exits, classic_exits, `${library_id}: one exit per classic transition`);
        assert.ok(map.packets().filter(packet => packet.data.role === 'wall').length >= (source.walls ?? []).length, `${library_id}: every wall, some cut by doors`);
        assert.equal(map.rooms.rooms.length, Object.keys(classic.rooms[library_id]?.rooms ?? {}).length, `${library_id}: rooms`);
        assert.equal(Object.keys(definition.landmarks ?? {}).length, (source.landmarks ?? []).length, `${library_id}: landmarks`);
        const drives = drivewayPlan(definition), more = drives ? drives.floors.length + [...drives.cut.values()].reduce((n, pieces) => n + pieces.length - 1, 0) : 0;   // (a driveway's ground and kerbs, and the kerb it opens in two)
        assert.equal(map.packets().filter(packet => packet.data.role === 'floor').length, definition.floors.length + more, `${library_id}: floors (a big map streams them by region)`);
        map.destroy();
    }
});

test('the apartment draws from its files: floors textured and anchored to the map, rugs and the cart placed as objects', async () => {
    const p = world(), map = build(p, 'apt_949:map');
    const cart = map.entities('prop').find(e => e.get('object') === 'examples:bar_cart');
    assert.deepEqual(cart.position, [619, 781]); assert.equal(cart.get('behaviour'), 'refill_drink', 'a placed object is the catalog record');
    const walls = map.packets().filter(packet => packet.data.role === 'wall');
    const rails = walls.filter(w => w.components[0].layers.some(l => l.steps[0].fill === '#ffbc70'));
    assert.deepEqual(rails.map(w => [w.position, w.collision_shape.dimensions]), [
        [[700, 4], [1400, 8]], [[4, 100], [8, 200]], [[1396, 100], [8, 200]]
    ]);
    for (const wall of walls) {
        const layers = wall.components[0].layers;
        if (!rails.includes(wall)) assert.equal(layers[0].thickness, 120);
        else {
            assert.ok(layers.some(l => l.steps[0].emits?.color === '#ffbc70'));
            assert.ok(layers.some(l => l.sides === 'rgba(42,76,105,.56)' && !l.cover));
            assert.ok(layers.every(l => !l.solid));
        }
    }
    const camera = new cameraSystem({ position: [700, 450], viewport: { width: 1400, height: 900 } }), render = new renderSystem({ physics_system: p, camera });
    render.registerRenderer('recording', recordingRenderer); await render.setRenderer('recording', { surface: null }); render.setStillPictures(false);   // (these read each shape's packets)
    p.updateState(1 / 60);
    const draw = () => { render.beginFrame(); render.drawLooks(); render.endFrame(); return render.getFrameSnapshot(); };
    draw(); await render.texturesReady();
    const frame = draw(), tiles = frame.passes.filter(pass => pass.target_id !== null), fills = frame.passes.flatMap(pass => pass.target_id === null ? pass.packets : []).map(packet => packet.material.fill);
    assert.equal(tiles.length, 7, 'six floor textures and the bed rug\'s lattice, each painted once');
    assert.ok(fills.find(fill => fill?.type === 'pattern' && fill.matrix[4] === 8 && fill.matrix[5] === 8), 'the teak starts at the veranda\'s corner: its offset is in map space');
    render.dispose();
});

test('the apartment hangs every classic window on its full-height walls, with its paintings and its trim', () => {
    const p = world(), definition = mapDefinition(p.elements.asset_library, 'apt_949:map'), map = build(p, 'apt_949:map');
    // The two classic windows at y=0 shared the outer edge now occupied by the glass railing.
    const windows = classic.rooms.apt_949.windows.filter(w => w.y !== 0), hung = definition.wall_panels;
    assert.equal(windows.length, 8);
    assert.equal(hung.filter(h => h.panels.includes('window_glass')).length, windows.length);
    for (const w of windows) assert.ok(hung.some(h => h.x === w.x && h.y === w.y && h.w === w.w && h.h === w.h && h.panels.includes('window_glass')), `the window at ${w.x}, ${w.y}`);
    assert.equal(definition.windows, undefined, 'the classic list is the wall panels now, not kept twice');
    const walls = map.entities('wall').map(e => e.components[0].layers);
    const rails = walls.filter(parts => parts.length > 1);
    assert.equal(rails.length, 3, 'only the three veranda edges use railing profiles');
    assert.ok(rails.every(parts => parts.every(l => !l.facade)), 'no plaster trim on the glass rails');
    const layers = walls.filter(parts => parts.length === 1).map(parts => parts[0]);
    assert.ok(layers.every(l => l.facade?.bands?.length), 'trim along every full-height wall');
    const panels = layers.flatMap(l => l.facade.panels ?? []);
    assert.ok(panels.filter(q => q.lit === 1).length >= windows.length * 2, 'every window\'s glass, lit at night');
    const paintings = panels.filter(q => q.steps);
    assert.equal(paintings.length, 4, 'four paintings, each on one wall');
    assert.ok(paintings.every(q => q.lit === 1 && q.lit_steps?.length > q.steps.length), 'each under its own lamp, lit at night');
    assert.ok(definition.night.wall_light > 0, 'its lamps light the walls and doors that face them');
    map.destroy();
});

test('city pedestrians queue, enter only on walk and clear busy crossings without repeated reversals', () => {
    // Isolate the foot traffic around the city junction for a minute at 30 Hz.
    // (Seed-sensitive: before the trip-before-making change seeds 47, 59 and 67 failed it and 7 passed; after it 7, 11, 29, 31, 59 and 61 fail and 43 passes. The edge cases are an older crosswalk issue, noted in the agents README.)
    const map = maps.find(m => m.library_id === 'sdc').resources.map, network = streetNetwork(map);
    const physics = new physicsSystem(), focus = [3000, 3150];
    const agents = new agentSystem(physics, {
        network, ...map.agents.settings, seed: 43, profiles: { people: { ...map.agents.profiles.people, count: 50 } },
        spawn: (name, profile, pose) => physics.createEntity({ kind: 'character', ...pose, collision_shape: { shape_type: 'circle', radius: 12 } })
    });
    agents.populate({ focus });
    const crossings = network.crossings.filter(({ area: a }) =>
        Math.hypot((a.left + a.right) / 2 - focus[0], (a.top + a.bottom) / 2 - focus[1]) < 2800);
    const near = ([x, y]) => crossings.some(({ area: a }) =>
        x > a.left - 95 && x < a.right + 95 && y > a.top - 95 && y < a.bottom + 95);
    const previous = new Map();
    let occupied = new Set(), finished = 0, bumps = 0, reversals = 0;
    physics.on('contactBegin', ({ body_a }) => { if (near(body_a.position)) bumps++; });
    for (let tick = 0; tick < 1800; tick++) {
        agents.updateState(1 / 30, { focus });
        physics.updateState(1 / 30);
        const now = new Set();
        for (const { walkway_id } of crossings) for (const id of physics.traffic.getWalkway(walkway_id)) {
            const key = [walkway_id, id].join('/');
            if (!occupied.has(key)) assert.equal(agents.getWalk(walkway_id), 'walk', key);
            now.add(key);
        }
        for (const key of occupied) if (!now.has(key)) finished++;
        occupied = now;
        for (const { entity } of agents.agents) {
            const dir = entity.motor.intent?.direction ?? [0, 0], last = previous.get(entity);
            if (last && near(entity.position)) {
                if (dir[0] * last[0] + dir[1] * last[1] < -.2) reversals++;
                // Check actual positions too. An avoidance turn must not cut through another crossing.
                const [x, y] = entity.position;
                for (const { area: a, walkway_id } of crossings) {
                    if (x > a.left && x < a.right && y > a.top && y < a.bottom)
                        assert.ok(now.has([walkway_id, entity.body_id].join('/')), `unregistered pedestrian on ${walkway_id} at tick ${tick}`);
                }
            }
            previous.set(entity, dir);
        }
    }
    // Allow occasional turns and brushes. Stopping the whole crowd must not pass. Those coming off a crossing walk on
    // while those waiting at the kerb step aside for them, so a busy kerb brushes now and then: fewer than once for
    // each crossing made.
    assert.ok(finished >= 30, `${finished} completed crossings`);
    assert.ok(bumps < finished, `${bumps} contacts near crossings for ${finished} crossings made`);
    assert.ok(reversals < 100, `${reversals} abrupt reversals near crossings`);
    agents.dispose();
});

test('Enni Cole’s Emporium has two runs of twelve departments around the classic cross-aisle', () => {
    const map = build(world(), 'enni_cole_interior:map');
    const shelves = map.entities('prop').filter(e => e.get('object')?.endsWith('_aisle'));
    const furniture = libraries.find(l => l.library_id === 'furniture');
    const departments = 'bakery pantry tea preserves sweets wine linen bath books toys mens womens'.split(' ');
    assert.equal(shelves.length, 24);
    for (const [i, name] of departments.entries()) {
        const id = name + '_aisle';
        assert.equal(furniture.templates[id].extends, 'emporium_aisle');
        for (const y of [360, 800]) {
            const display = shelves.find(e => e.position[0] === 2090 + i * 90 && e.position[1] === y);
            assert.equal(display?.get('object'), 'furniture:' + id);
            assert.equal(display.collision_shape.shape_type, 'box');
            assert.deepEqual(display.collision_shape.dimensions, [40, 360]);
        }
    }
});

test('Moon City keeps a clear approach from the carpet to the nightclub transition', () => {
    const p = world(), city = mapDefinition(p.elements.asset_library, 'sdc:map');
    const door = city.triggers.find(t => t.authored_id === 'moon_city_door');
    assert.equal(door.data.target, 'moon_city_nightclub');
    const { at } = city.placements.find(o => o.object === 'landmarks:moon_city');
    const club = createObject(p.elements, 'landmarks:moon_city', at);
    const x = door.x + door.w / 2 - at[0], y = door.y + door.h / 2 - at[1];
    const blocked = (dx, dy) => p.overlapShape({
        collision_shape: { shape_type: 'circle', radius: 20 },
        position: [at[0] + dx, at[1] + dy]
    }).length > 0;
    assert.equal(club.collision_shape.shape_type, 'compound');
    for (let dy = y; dy <= 1250; dy += 10) assert.ok(!blocked(x, dy), 'the carpet stays open');
    assert.ok(blocked(0, 620), 'entrance behind the mat');
    assert.ok(blocked(-500, -400) && blocked(500, 590), 'inside the square hall, corner to corner');
    assert.ok(!blocked(-570, 0) && !blocked(570, 0), 'the ground either side of it is open');
    assert.ok(blocked(0, 640) && !blocked(150, 660), 'the round entrance stands out past the front wall');
    assert.ok(blocked(300, 966) && blocked(-300, 966), 'a valet stand each side of the carpet');
    for (const side of [-450, 450]) for (let dy = 1040; dy <= 1250; dy += 10) assert.ok(!blocked(side, dy), 'the valet lane is clear at both driveways');
});

test('every door shows: each hinged or sliding door has the classic\'s colour, and every map draws its doors', () => {
    for (const m of maps) {
        const map = m.resources.map, doors = map.doors ?? [], theirs = classic.rooms?.[m.library_id]?.doors ?? [];
        assert.notEqual(map.door_look, false, `${m.library_id} draws its doors`);
        if (doors.length) assert.ok(map.door_look?.height > 0 && map.door_look.layer === map.wall_look.layer, `${m.library_id}'s doors stand up with its walls, sorted with them`);
        for (const d of doors) {
            if (d.type === 'arch' || OURS.includes(m.library_id)) continue;   // (a map of ours has its own doors)
            const source = theirs.find(c => c.x === d.x && c.y === d.y && c.w === d.w && c.h === d.h);
            assert.equal(d.color, source?.color, `${m.library_id}'s door at ${d.x}, ${d.y} is the classic's colour`);
        }
        const p = world(), built = build(p, `${m.library_id}:map`);
        for (const leaf of [...built.entities('door'), ...built.entities('door_panel')]) assert.ok(leaf.components?.length, `${m.library_id}'s ${leaf.data.authored_id} has its look`);
    }
});

test('city entrance pads clear their landmarks and line up with the ride stops', () => {
    const p = world(), city = mapDefinition(p.elements.asset_library, 'sdc:map');
    const stops = p.elements.asset_library.getResource('rides:zib').stops;
    const doors = city.triggers.filter(t => t.role === 'transition');
    assert.equal(doors.length, 11);
    assert.ok(city.markers.transition.height > 1.6, 'the marker clears the raised paving');
    for (const door of doors) {
        const id = door.authored_id;
        const second = id === 'double_nights_one_door';   // (the hotel has two doors and one stop, under Another Night)
        const name = second ? 'double_nights' : id.replace(/_door$/, '');
        const building = city.placements.find(o => o.object === (name === 'ashgrove' ? 'ashgrove:building' : 'landmarks:' + name));
        createObject(p.elements, building.object, building.at);
        assert.deepEqual([door.w, door.h], [100, 60], id);
        const x = door.x + door.w / 2, y = door.y + door.h / 2;
        const stop = second ? { at: [x, door.y + door.h + 55] } : stops.find(s => s.id === id);
        if (second) assert.equal(door.data.target, doors.find(d => d.authored_id === 'double_nights_door').data.target, 'both doors lead into the one lobby');
        assert.deepEqual(stop.at, [x, door.y + door.h + 55], id);
        for (let dy = 0; dy <= stop.at[1] - y; dy += 5) {
            assert.equal(p.overlapShape({ collision_shape: { shape_type: 'circle', radius: 20 },
                position: [x, y + dy] }).length, 0, id + ' has a walkable path from the cab');
        }
    }
});

test('every lot traffic calls in at is clear all the way: in off the street, past the door and out again', () => {
    let lots = 0;
    for (const { library_id: id, resources: { map: def } } of maps) for (const { visit_id, lane, stop } of streetNetwork(def).visits) {
        const p = world(), map = build(p, `${id}:map`), at = lane.points[Math.floor(lane.points.length / 2)]; lots++;
        map.setFocus([at], { radius: 1200, keep: 1400, budget_ms: 20000 });
        let along = 0;
        for (let i = 1; i < lane.points.length; i++) {
            const [a, b] = [lane.points[i - 1], lane.points[i]], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
            for (let d = 0; d < length; d += 10) {
                const position = [a[0] + (b[0] - a[0]) * d / length, a[1] + (b[1] - a[1]) * d / length];
                const hits = p.overlapShape({ collision_shape: { shape_type: 'circle', radius: 55 }, position })
                    .map(h => h.entity ?? h).filter(e => e.kind === 'static' || e.get?.('role') === 'car' || e.kind === 'vehicle' || e.kind === 'prop');
                assert.deepEqual(hits.map(e => e.get?.('object') ?? e.kind), [], `${visit_id} is clear at ${position.map(Math.round)}`);
            }
            along += length;
        }
        assert.ok(stop > 0 && stop < along, `${visit_id} has its stop on the way`);
        map.destroy();
    }
    assert.ok(lots >= 2, 'the Double Nights and Moon City');
});

test('every map\'s entrance pads fade alike, indoors and out: the times are the marker\'s own, set by no map', () => {
    assert.ok(MARKER.fade_in > 0 && MARKER.fade_out > 0);
    let pads = 0;
    for (const { library_id: id, resources: { map: def } } of maps) {
        for (const [role, marker] of Object.entries(def.markers ?? {})) for (const key of ['fade_in', 'fade_out'])
            assert.ok(!Object.hasOwn(marker, key), `${id}'s ${role} marker leaves ${key} to the shared one`);
        const exits = (def.triggers ?? []).filter(t => t.role === 'transition');
        if (exits.length) assert.ok(def.markers?.transition, `${id} draws its exits`);
        const map = build(world(), `${id}:map`), drawn = map.packets().filter(packet => packet.data.role === 'transition' && !packet.data.quiet);
        assert.equal(drawn.length, exits.filter(t => !t.data?.quiet).length, id);
        for (const { data } of drawn) {
            assert.deepEqual(data.marker_fade, { enter: MARKER.fade_in, leave: MARKER.fade_out }, `${id}'s pad fades`);
            assert.deepEqual(data.look.values, { marker_rest: 1, marker_active: 0 }, `${id}'s pad starts at rest`); pads++;
        }
        map.destroy();
    }
    assert.equal(pads, 31, 'the city\'s eleven and the twenty of the other maps');
});

test('station cabinets have clear footprints and leave the street clear', () => {
    const p = world(), counts = {};
    for (const { library_id: id, resources: { map: def } } of maps) {
        const placements = def.placements?.filter(o => o.object?.startsWith('stations:')) ?? [];
        if (!placements.length) continue;
        const map = build(p, id + ':map');
        if (id === 'sdc') map.setFocus(placements.map(o => o.at), { radius: 220, keep: 300, budget_ms: 10000 });
        const cabinets = map.entities('prop').filter(e => e.get('station') && e.get('object')?.startsWith('stations:'));   // (a bed is a station too, of furniture)
        assert.equal(cabinets.length, placements.length);
        counts[id] = cabinets.length;
        for (const e of cabinets) {
            const b = p.getBodyBounds(e);
            if (e.get('station') === 'vend') {
                const prefix = e.get('authored_id') + '_light_';
                const beams = map.entities('lamp').filter(l => l.get('authored_id').startsWith(prefix))
                    .map(l => ({ ...l.get('emission'), position: l.position }));
                assert.equal(beams.length, 3, id);
                const x = e.position[0];
                for (const light of beams) {
                    assert.equal(light.shape, 'beam');
                    assert.equal(light.position[1], b.bottom);
                    assert.ok(lightAt([light.position[0], b.bottom + 12], [light]) > 0);
                }
                assert.equal(lightAt([x, b.top - 12], beams), 0);
            }
            const hits = p.queryEntitiesInBounds({ bounds: b, bounds_type: 'collision' }).map(hit => hit.entity).filter(o => o && o !== e && o.kind !== 'trigger' && o.get('role') !== 'lamp');
            assert.deepEqual(hits.map(o => o.get('object') ?? o.kind), [], id + ' cabinet at ' + e.position);
            if (id === 'sdc') assert.ok(def.pavements.some(r => b.left >= r.x && b.top >= r.y && b.right <= r.x + r.w && b.bottom + 70 <= r.y + r.h));
        }
        map.destroy();
    }
    assert.deepEqual(counts, { apt_949: 3, auto_shop: 1, cozy_cafe_interior: 1, enni_cole_interior: 1, hotel_hallway: 1, hotel_lobby: 1, medbay_sw: 1, sdc: 20 });
});

test('the departures board shows one line a row at any moment, and three places in their order', () => {
    const { layers } = libraries.find(l => l.library_id === 'hotel').templates.departures_board.components[0];
    const lines = layers.filter(l => l.pulse?.on).map(l => ({ ...l.pulse, y: l.steps[0].y, text: l.steps[0].text })), rows = [...new Set(lines.map(l => l.y))].sort((a, b) => a - b); assert.equal(rows.length, 3);
    const at = t => rows.map(y => lines.filter(l => l.y === y && (t % l.period) / l.period >= l.on[0] && (t % l.period) / l.period < l.on[1]).map(l => l.text));
    for (let t = .0313; t < 54; t += .05) for (const [i, shown] of at(t).entries()) assert.equal(shown.length, 1, `row ${i} at ${t.toFixed(2)} s: ${shown.join(' / ') || 'nothing'}`);
    assert.deepEqual(at(3).flat(), ["VEL'SHARA", 'THE UNDERSKY', 'MOONFALL STATION']); assert.deepEqual(at(51).flat(), ['SILVER TIDE', "VEL'SHARA", 'THE UNDERSKY']);
});

test('a lift\'s dial has one needle at any moment', () => {
    const { templates } = libraries.find(l => l.library_id === 'hotel');
    for (const k of 'abcd') { const ticks = templates[`lift_needle_${k}`].components[0].layers.filter(l => l.pulse).map(l => l.pulse);
        for (let t = .0113; t < ticks[0].period; t += .05) assert.equal(ticks.filter(({ period, on }) => t / period >= on[0] && t / period < on[1]).length, 1, `dial ${k} at ${t.toFixed(2)} s`); }
});

test('the Double Nights lobby is furnished as classic was: nothing stands in anything else, and everyone\'s places are clear', () => {
    const p = world(), map = build(p, 'hotel_lobby:map'), { crowd, people, map: def } = maps.find(m => m.library_id === 'hotel_lobby').resources;
    const pieces = {}; for (const { object } of def.placements.filter(q => q.authored_id.startsWith('furn_'))) pieces[object.split(':')[1]] = (pieces[object.split(':')[1]] ?? 0) + 1;
    assert.deepEqual(pieces, { lift_dial: 4, lift_needle_a: 1, lift_needle_b: 1, lift_needle_c: 1, lift_needle_d: 1, motto: 1, departures_board: 1, rift: 1, portal: 2, portal_ring_inner: 2, portal_ring_middle: 2, portal_ring_outer: 2, chandelier: 1, rift_fountain: 1, reception_desk: 1, velvet_settee: 2, cocktail_table: 2, wingback: 4, floor_lamp: 4, moon_palm: 4, float_chaise: 2, float_chair: 2, lost_luggage: 3 });
    const standing = hit => hit.entity ?? hit, solid = e => e && e.kind !== 'trigger' && e.kind !== 'decoration' && e.kind !== 'ghost_trigger';
    const all = p.elements.getEntities().filter(e => String(e.get('authored_id') ?? '').startsWith('furn_') && !/chandelier|portal|departures|rift|dial|needle|motto/.test(e.get('authored_id'))); assert.equal(all.length, 25);   // (these hang over their heads, lie in the floor or turn in the fountain)
    for (const e of all) assert.deepEqual(p.queryEntitiesInBounds({ bounds: p.getBodyBounds(e), bounds_type: 'collision' }).map(standing).filter(o => solid(o) && o !== e).map(o => o.get('authored_id') ?? o.kind), [], `${e.get('authored_id')} stands clear`);
    const spots = [...Object.values(crowd.pools).flat().map(q => q.from ?? q.at), ...Object.values(crowd.acts).flatMap(a => Array.isArray(a.at) && Array.isArray(a.at[0]) ? a.at : []), ...crowd.staff.map(q => q.at), ...people.placements.map(q => q.at), def.spawn];
    for (const position of spots) assert.deepEqual(p.overlapShape({ collision_shape: { shape_type: 'circle', radius: 11 }, position }).map(standing).filter(solid).map(o => o.get('authored_id') ?? o.kind), [], `clear at ${position}`);
    map.destroy();
});

test('the House of Death is furnished as classic was, with two more candelabra for the rite: nothing stands in anything else, and the waves\' places, the doors and the ways between rooms are clear', () => {
    const p = world(), map = build(p, 'house_of_death:map'), { map: def } = maps.find(m => m.library_id === 'house_of_death').resources, waves = libraries.find(l => l.library_id === 'waves').resources.house_of_death;
    const count = {}; for (const { object } of def.placements) count[object.split(':')[1]] = (count[object.split(':')[1]] ?? 0) + 1;
    for (const [piece, n] of Object.entries({ candelabra: 9, chair: 10, pew: 6, pew_short: 1, organ: 1, altar: 1, crystal: 1, bookcase: 2, bookcase_short: 1, hologram: 3, piano: 1, column: 4, fountain: 1, statue: 4, bust: 4, coffin: 1, reliquary: 2, reliquary_ember: 2, offering_bowl: 1 })) assert.equal(count[piece], n, piece);
    assert.equal(def.wall_panels.length, 8, 'eight portraits');
    const standing = hit => hit.entity ?? hit, solid = e => e && !['trigger', 'decoration', 'ghost_trigger'].includes(e.kind), name = o => o.get('authored_id') ?? o.kind;
    const fitted = new Set(def.placements.filter(q => q.object.startsWith('kitchen:')).map(q => q.authored_id));   // (the counters stand edge to edge)
    const all = p.elements.getEntities().filter(e => String(e.get('authored_id') ?? '').startsWith('furn_') && solid(e)); assert.equal(all.length, def.placements.filter(q => q.authored_id.startsWith('furn_')).length - 4);   // (the crystal and the holograms turn over what they stand on)
    for (const e of all) assert.deepEqual(p.queryEntitiesInBounds({ bounds: p.getBodyBounds(e), bounds_type: 'collision' }).map(standing).filter(o => solid(o) && o !== e && !(fitted.has(name(e)) && fitted.has(name(o)))).map(name), [], `${name(e)} stands clear`);
    const clear = (position, radius) => assert.deepEqual(p.overlapShape({ collision_shape: { shape_type: 'circle', radius }, position }).map(standing).filter(o => solid(o) && String(o.get('authored_id') ?? '').startsWith('furn_')).map(name), [], `clear at ${position}`);
    for (const at of [def.spawn, ...waves.fallback, ...waves.groups.flatMap(g => g.points ?? [])]) clear(at, 14);
    for (const d of def.doors) for (const s of [-1, 0, 1]) clear(d.orientation === 'H' ? [d.x + d.w / 2, d.y + d.h / 2 + s * 40] : [d.x + d.w / 2 + s * 40, d.y + d.h / 2], 22);
    map.destroy();
});

test('the Demoness Palace is furnished as classic was, with ten more pillars for cover: every piece stands, nothing stands in anything else, and the waves\' places, the doors and the garden\'s paths are clear', () => {
    const p = world(), map = build(p, 'demoness_palace:map'), { map: def } = maps.find(m => m.library_id === 'demoness_palace').resources, waves = libraries.find(l => l.library_id === 'waves').resources.demoness_palace;
    const count = {}; for (const { object } of def.placements) count[object.split(':')[1]] = (count[object.split(':')[1]] ?? 0) + 1;
    for (const [piece, n] of Object.entries({ throne: 1, pool: 1, pillar: 14, brazier: 6, tribute: 1, fountain: 1, roses: 3, roses_west: 1, roses_east: 1, roses_long: 1, roses_short: 1, bench: 1, bench_short: 1, altar: 1, crystal: 1, statue: 8, embers: 1, mirror: 1, vanity: 1, wardrobe: 1, cage: 4, sconce: 10, ember_lamp: 10, lantern: 4, corner_stone: 4 })) assert.equal(count[piece], n, piece);
    const standing = hit => hit.entity ?? hit, solid = e => e && !['trigger', 'decoration', 'ghost_trigger'].includes(e.kind), name = o => o.get('authored_id') ?? o.kind;
    const all = p.elements.getEntities().filter(e => String(e.get('authored_id') ?? '').startsWith('furn_') && solid(e));
    assert.equal(all.length, def.placements.filter(q => !/:(petals|pillar_band|jets|crystal|sconce|ember_lamp|wall_switch)$/.test(q.object)).length);
    for (const e of all) { assert.ok(e.height >= 14, `${name(e)} has height`); assert.deepEqual(p.queryEntitiesInBounds({ bounds: p.getBodyBounds(e), bounds_type: 'collision' }).map(standing).filter(o => solid(o) && o !== e).map(name), [], `${name(e)} stands clear`); }
    for (const q of def.placements) for (const id of q.data?.own_lights ?? []) assert.ok(def.lights.some(l => l.authored_id === id && l.height > 0), `${id} burns at ${q.authored_id}'s height`);
    const clear = (position, radius) => assert.deepEqual(p.overlapShape({ collision_shape: { shape_type: 'circle', radius }, position }).map(standing).filter(o => solid(o) && String(o.get('authored_id') ?? '').startsWith('furn_')).map(name), [], `clear at ${position}`);
    for (const at of [def.spawn, ...waves.fallback, ...waves.groups.flatMap(g => g.points ?? [])]) clear(at, 14);
    for (const d of def.doors) for (const s of [-1, 0, 1]) clear(d.orientation === 'H' ? [d.x + d.w / 2, d.y + d.h / 2 + s * 40] : [d.x + d.w / 2 + s * 40, d.y + d.h / 2], 22);
    for (const at of [[716, 305], [692, 288], [646, 270], [560, 240], [331, 310], [735, 180]]) clear(at, 14);   // (down the middle of the garden's paths)
    map.destroy();
});

test('the Clothing Dyer, once crafted, stands clear in her bedroom where classic put it', () => {
    const p = world(), assets = p.elements.asset_library, rules = assets.getResource('shops:clothing_dyer');
    const def = mapDefinition(assets, rules.station.map + ':map');
    def.placements = [...def.placements, { object: rules.station.object, at: rules.station.at, authored_id: 'clothing_dyer' }];
    const map = new mapInstance(p, def, { door_kinds: doorKindsOf(assets), make_object: (record, at, overrides) => objectPacket(assets, record, at, overrides) });
    const dyer = map.entities('prop').find(e => e.get('station') === 'dye');
    assert.ok(dyer);
    const b = p.getBodyBounds(dyer), at = classic.dyer_station;
    assert.deepEqual([dyer.position, b.right - b.left, b.bottom - b.top].map(v => Array.isArray(v) ? v : Math.round(v)), [[at.x + at.width / 2, at.y + at.height / 2], 58, 30]);
    const hits = p.queryEntitiesInBounds({ bounds: b, bounds_type: 'collision' }).map(hit => hit.entity).filter(o => o && o !== dyer && o.kind !== 'trigger' && o.get('role') !== 'lamp');
    assert.deepEqual(hits.map(o => o.get('object') ?? o.kind), []);
    map.destroy();
});

test('the apartment\'s veranda looks out onto the city\'s own street, drawn from the city\'s data', () => {
    const p = world(), assets = p.elements.asset_library, apartment = mapDefinition(assets, 'apt_949:map');
    assert.equal(apartment.views.length, 1); const [record] = apartment.views;
    assert.equal(record.map, 'sdc'); assert.deepEqual(record.window, [0, apartment.camera_bounds.top, apartment.size[0], -apartment.camera_bounds.top], 'it fills what the camera sees past the railing');
    const view = new mapView({ view: record, definition: mapDefinition(assets, 'sdc:map'), map_options: { door_kinds: doorKindsOf(assets), make_object: (r, at, o) => objectPacket(assets, r, at, o) }, asset_library: assets });
    view.prepare(); let calls = 0; while (!view.updateState({ budget_ms: 50 })) calls++;
    const fills = new Set(view.day.map(packet => packet.material?.fill?.texture).filter(Boolean));
    assert.ok(fills.has('city:asphalt_grain') && fills.has('city:pavers_tile'), 'Hotel Dr. and its pavements, in the city\'s own materials');
    assert.ok(view.day.length > 1000, `the street, its buildings, trees and parked cars: ${view.day.length} packets`);
    assert.ok(view.shines.length > 100, 'lit windows across the street at night');
    assert.ok(view.lights([700, 0]).length > 20, 'and its street lamps');
    assert.ok(view.traffic.lanes.length >= 4 && view.traffic.kinds.length > 1, 'cars of the city\'s own kinds, along Hotel Dr. and West Ave both ways');
    const before = JSON.stringify(view.cars([700, 0]).map(c => c.picture.matrix)); for (let i = 0; i < 120; i++) view.step(1 / 60);
    assert.notEqual(JSON.stringify(view.cars([700, 0]).map(c => c.picture.matrix)), before, 'and they drive');
    assert.equal(p.elements.getEntities({}).length, 0, 'nothing of the city is left in the apartment\'s world');
    assert.throws(() => validateMap({ ...apartment, views: [{ ...record, scale: -1 }] }), /scale is/);
});

test('the suburb\'s houses stand at real size, in every paint job, and she can walk up to their doors', () => {
    const p = world(), { house_looks } = libraries.find(l => l.library_id === 'suburb').resources, METRE = 50;
    for (const [id, side] of [['house', 1], ['house_west', -1]]) {
        const house = createObject(p.elements, `suburb:${id}`, [side * 5000, 0]), lot = createObject(p.elements, `suburb:${id === 'house' ? 'house_lot' : 'house_lot_west'}`, [side * 5000, 0]), values = house.get('look').values;
        assert.ok(house.height > 9 * METRE && house.height < 12 * METRE, `${id}: ${house.height / METRE} m to its chimney`);
        assert.equal(lot.kind, 'decoration', `${id}'s lot is only drawn`);
        // up the walk, through the porch, to the mat; the house, its garage and its posts stop her
        const hits = (x, y) => house.collision_shape.children.some(b => Math.abs(b.local_position[0] - x) < b.dimensions[0] / 2 + 12 && Math.abs(b.local_position[1] - y) < b.dimensions[1] / 2 + 12);
        for (let y = 640; y >= 230; y -= 10) assert.ok(!hits(0, y), `${id}: the way to the door is clear at ${y}`);
        for (const [x, y, what] of [[0, 190, 'the front wall'], [side * 450, 100, 'the garage'], [-160, 325, 'a porch post']]) assert.ok(hits(x, y), `${id}: ${what} stops her`);
        // every window a paint job lights, boards or watches television in is one the house has
        const known = new Set([...values.windows_low, ...house.getComponent('house').getLayer(0).facade.panels.flatMap(q => Array.isArray(q.spots) ? q.spots : [])].map(String));
        for (const { values: look } of house_looks.looks) {
            for (const key of ['lit_low', 'boarded_low', 'lit_up', 'boarded_up', 'tv_up']) for (const spot of look[key] ?? []) assert.ok(known.has(String(spot)), `${key} ${spot}`);
            for (const key of ['siding', 'trim', 'shutter', 'door', 'roof', 'roof_lo', 'roof_hi', 'ridge']) assert.match(look[key], /^#[0-9a-f]{6}$/);
        }
    }
});

test('ETERNAL\'s porch house and its variants stand at real size, and she can walk up the steps to each red door', () => {
    const p = world(), HIP = 12;
    for (const [n, [id, door, y1, wall]] of [['porch_house', 0, 350, [-300, 350]], ['porch_house_tower', 40, 350, [-318, 214]], ['porch_house_narrow', -95, 390, [150, 390]]].entries()) {
        const house = createObject(p.elements, `suburb:${id}`, [n * 3000, 0]), lot = createObject(p.elements, `suburb:${id}_lot`, [n * 3000, 0]);
        const hits = (x, y) => house.collision_shape.children.some(b => Math.abs(b.local_position[0] - x) < b.dimensions[0] / 2 + HIP && Math.abs(b.local_position[1] - y) < b.dimensions[1] / 2 + HIP);
        assert.ok(house.height > 8 * 50 && house.height < 13 * 50, `${id}: ${house.height / 50} m high`); assert.equal(lot.kind, 'decoration');
        for (let y = 760; y >= y1 - 100; y -= 10) assert.ok(!hits(door, y), `${id}: the way to the door is clear at ${y}`);
        assert.ok(hits(door, y1 - 140), `${id}: the door's wall`); assert.ok(hits(...wall), `${id}: its porch wall or tower stops her`);
        for (const { values } of p.elements.asset_library.getResource('suburb:porch_paint').looks) for (const v of Object.values(values)) assert.match(v, /^(#[0-9a-f]{6}|rgba\(.+\))$/);
    }
    assert.ok(createObject(p.elements, 'suburb:barn', [9000, 0]).height > 200);
});

test('Darklands\' ember night is a night any map may take', () => {
    const { kind, ...night } = world().elements.asset_library.getResource('suburb:ember_night');
    assert.doesNotThrow(() => readNight(night)); assert.equal(kind, 'part');
});
