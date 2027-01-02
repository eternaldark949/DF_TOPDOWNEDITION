// What enemies do about a sound: how far it carries through walls and doors, and which way they turn and go.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { mapLevel } from '../../../engine/lobby/runtime/map-level.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';
import { enemyForces } from '../enemies.mjs';
import { lightSwitches } from '../light-switches.mjs';
import { carries } from '../noise.mjs';
import { relight } from '../relight.mjs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const libraries = [read('../../../engine/penthouse/examples/bar-cart.json'), ...readdirSync(new URL('../../data/libraries/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(`../../data/libraries/${f}`)), read('../../data/maps/house_of_death.json')];

async function house() {
    const registry = createEngineRegistry({ libraries }), engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    engine.registerLevel('house_of_death', class extends mapLevel {
        mapDefinition() { return { definition: { ...mapDefinition(registry, 'house_of_death:map'), views: undefined }, map_options: { door_kinds: doorKindsOf(registry), make_object: (r, p, o) => objectPacket(registry, r, p, o) } }; }
    });
    const her = engine.createEntity({ kind: 'character', position: [1500, 700], collision_shape: { shape_type: 'circle', radius: 12 }, data: { team: 'player', health: 1e6, max_health: 1e6, hidden: true, visibility: 0 } }, { lifetime: 'session' });
    const forces = enemyForces({ engine, target: () => her, random: () => .5 }), lamps = lightSwitches({ engine, entity: her }), minds = relight({ engine, forces, lamps }), relit = [];
    minds.on('relit', e => relit.push(e));
    await engine.loadLevel('house_of_death'); engine.start();
    const run = (seconds, until = () => false) => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); if (until()) return i / 60; } return null; };
    const move = position => engine.basement.physics.updateBody(her, { position, linear_velocity: [0, 0] });
    run(.1); return { engine, registry, her, forces, lamps, minds, relit, run, move };
}

const off = (e, at) => Math.abs(Math.atan2(Math.sin(e.entity.rotation - Math.atan2(at[1] - e.entity.position[1], at[0] - e.entity.position[0])), Math.cos(e.entity.rotation - Math.atan2(at[1] - e.entity.position[1], at[0] - e.entity.position[0]))));
const ganger = (h, at, rotation = 0) => h.forces.spawn('enemies:ganger', at, { rotation });

test('a shut door or a wall lets a share of a noise through, an open way all of it', async () => {
    const h = await house(), from = [900, 1250], share = carries(h.engine, from, .4);
    assert.equal(share([700, 1100]), 1, 'the same room'); assert.equal(share([900, 620]), 1, 'the hall, through its open arch'); assert.equal(share([300, 1250]), .4, 'the kitchen, its door shut');
    const near = ganger(h, [480, 1250]), away = ganger(h, [100, 1250]), hall = ganger(h, [900, 620]);   // (420, 800 and 630 off)
    h.forces.hear(from, { radius: 700 }); assert.deepEqual([near, away, hall].map(e => e.brain.state), ['idle', 'idle', 'searching'], 'a pistol in the foyer: the hall hears it, the kitchen does not');
    h.forces.hear([640, 1250], { radius: 700 }); assert.equal(near.brain.state, 'searching', 'near enough to the door, he does');
});

test('he stops to listen before he goes to look, a hunter barely; a second sound only changes his way, and seeing her ends it', async () => {
    const h = await house(), a = ganger(h, [760, 1250]), hunter = h.forces.spawn('enemies:hunter', [760, 1100], { rotation: 0 }), pace = e => Math.hypot(...e.entity.linear_velocity);
    a.brain.hear([1050, 1250]); hunter.brain.hear([1050, 1100]); h.run(.5); assert.ok(pace(a) < 5 && off(a, [1050, 1250]) < .1, 'turned to it, still'); assert.ok(pace(hunter) > 40, 'the hunter is off already');
    a.brain.hear([1050, 1150]); h.run(.35); assert.ok(pace(a) > 40, 'and then he goes'); assert.deepEqual(a.brain.investigate, [1050, 1150]);
    const two = await house(), b = ganger(two, [900, 1250]); two.her.set('hidden', false); two.her.set('visibility', 1); two.move([1010, 1250]); b.brain.hear([1050, 1250]); assert.ok(two.run(.6, () => b.brain.state === 'alert') !== null);
});

test('he turns to a sound and goes to it facing it, after a fight too, and turns to one he cannot reach', async () => {
    const h = await house(), sound = [640, 1250], a = ganger(h, [900, 1250]); a.brain.hear(sound); h.run(.6); assert.ok(off(a, sound) < .1, 'round in half a second');
    const two = await house(), b = ganger(two, [900, 1250]); two.move([1150, 1300]); two.her.set('hidden', false); two.her.set('visibility', 1); assert.ok(two.run(6, () => b.brain.state === 'alert') !== null);
    two.her.set('hidden', true); two.her.set('visibility', 0); two.move([1500, 700]); assert.ok(two.run(20, () => b.brain.state === 'idle') !== null);
    b.brain.hear(sound); two.run(.8); assert.ok(off(b, sound) < .1, `not backwards (${off(b, sound)})`);
    const three = await house(), table = [280, 635], c = ganger(three, [280, 800], Math.PI / 2); c.brain.hear(table); three.run(.6); assert.ok(off(c, table) < .1, 'the far side of a table he cannot walk through');
});
