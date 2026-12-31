// ===== GAME DATA =====
// The Gauntlet's data: every wave encounter's map, enemies and spawn points are real (a fixed spot, such as the
// Demoness's or a warden's, has room for her), Grum stands in the city, and each arena's exit lands her beside him.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { physicsSystem } from '../../../engine/basement/physics/index.mjs';
import { mapInstance } from '../../../engine/basement/maps/index.mjs';
import { createEngineRegistry, mapDefinition, doorKindsOf } from '../../../engine/directory/index.mjs';
import { objectPacket } from '../../../engine/penthouse/index.mjs';

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const folder = name => readdirSync(new URL(`../${name}/`, import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(new URL(`../${name}/${f}`, import.meta.url)));
const libraries = [...folder('libraries'), ...folder('maps')];
const registry = createEngineRegistry({ libraries });
const encounters = registry.listResources({ kind: 'wave_encounter' });
const arenaOf = id => registry.getResource(id).map ?? id.split(':')[1];

test('every wave encounter names a map, enemies that exist and spawn points on the map', () => {
    assert.ok(encounters.length >= 3);
    for (const id of encounters) {
        const record = registry.getResource(id), map = registry.getResource(`${arenaOf(id)}:map`), [w, h] = map.size;
        for (const group of record.groups) {
            assert.ok(registry.getResource(group.enemy), `${id}: ${group.enemy}`);
            for (const weapon of group.weapons ?? []) assert.ok(registry.hasTemplate(weapon.id), `${id}: ${weapon.id}`);
        }
        const spots = [...record.fallback, ...record.groups.flatMap(g => [...(g.points ?? []), ...(g.members ?? []).map(m => m.at)])];
        for (const [x, y] of spots) assert.ok(x > 0 && y > 0 && x < w && y < h, `${id}: [${x}, ${y}] is on the ${w} by ${h} map`);
    }
    const menu = registry.getResource('waves:gauntlet');
    for (const arena of menu.arenas) if (!arena.locked) assert.ok(encounters.includes(arena.encounter), arena.encounter);
    // every boss that comes in the gauntlet can be asked for again, and the menu's slider spans the waves she may name
    const asked = new Set(menu.bosses.map(b => `${b.encounter} ${b.enemy}`));
    for (const id of encounters) for (const g of registry.getResource(id).groups) if (registry.getResource(g.enemy).boss) assert.ok(asked.has(`${id} ${g.enemy}`), `${g.enemy} of ${id} is in the replays`);
    assert.equal(asked.size, menu.bosses.length);
    const slider = registry.getResource('screens:boss_replay').items[0].items.find(i => i.id === 'wave');
    assert.deepEqual([slider.min, slider.max], [1, menu.replay_waves.most]);
});

test('a fixed spot (the Demoness\'s, each warden\'s) has room for its body on the built map', () => {
    for (const id of encounters) {
        const record = registry.getResource(id), fixed = record.groups.flatMap(g => g.members ? g.members.map(m => [g.enemy, m.at]) : g.points?.length === 1 ? [[g.enemy, g.points[0]]] : []);
        if (!fixed.length) continue;
        const p = new physicsSystem({ asset_library: registry });
        new mapInstance(p, mapDefinition(registry, `${arenaOf(id)}:map`), { door_kinds: doorKindsOf(registry), make_object: (r, at, o) => objectPacket(registry, r, at, o) });
        for (const [enemy, at] of fixed) {
            const radius = registry.getResource(enemy).radius ?? 15;
            const body = p.createEntity({ kind: 'character', position: [at[0], at[1] + 5000], collision_shape: { shape_type: 'circle', radius } });
            assert.ok(p.findClearPlacement({ body, from: at, to: at, query_unmounted: true }), `${id}: ${enemy} fits at [${at}]`);
        }
    }
});

test('Grum stands in the city by the Zib stop, and each arena\'s way out lands her beside him', () => {
    const people = registry.getResource('sdc:people').placements, grum = people.find(p => p.cast === 'grum_north');
    assert.ok(grum, 'Grum North is placed on sdc');
    const stop = registry.getResource('rides:zib').stops.find(s => s.id === 'scrapyard');
    assert.ok(Math.hypot(grum.at[0] - stop.at[0], grum.at[1] - stop.at[1]) < 120, 'by the Scrapyard stop');
    for (const id of registry.getResource('waves:gauntlet').arenas.filter(a => !a.locked).map(a => a.encounter)) {
        const exits = registry.getResource(`${arenaOf(id)}:map`).triggers.filter(t => t.data?.target === 'sdc');
        assert.ok(exits.length, `${id} has a way out`);
        for (const t of exits) assert.ok(Math.hypot(t.data.arrive[0] - grum.at[0], t.data.arrive[1] - grum.at[1]) < 120, `${id}'s exit lands her by Grum`);
    }
});
