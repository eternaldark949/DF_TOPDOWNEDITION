import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { physicsSystem } from '../../../engine/basement/physics/index.mjs';
import { mapInstance } from '../../../engine/basement/maps/index.mjs';
import { combatDrops, doorStrikes, stealthGrey } from '../combat-effects.mjs';

const { resources } = JSON.parse(readFileSync(new URL('../../data/libraries/combat.json', import.meta.url)));
const context = { defer() {} };
function shoot(type, x) {
    const physics = new physicsSystem(), sounds = [], noises = [];
    const map = new mapInstance(physics, { map_id: 'room', kind: 'interior', size: [300, 200], door_look: true,
        doors: [{ type, x: 100, y: 100, w: 80, h: 8, orientation: 'H' }] });
    const system = doorStrikes({ physics, profile: resources.door_strike, audio: { playSound: name => sounds.push(name) },
        noise: { emit: (at, reach) => noises.push(reach) } });
    system.attach(context);
    physics.createEntity({ kind: 'projectile', position: [x, 80], direction: [0, 1], speed: 780, data: { damage: 20, team: 'player' } });
    for (let i = 0; i < 4; i++) { physics.updateState(1 / 60); system.afterPhysics(null, 1 / 60); }
    assert.deepEqual(sounds, [type === 'hinged' ? 'sounds:door_thud' : 'sounds:door_tink']);
    assert.deepEqual(noises, [220]);
    return { map, system };
}

test('a real projectile pushes a hinged leaf harder at its free end', () => {
    const swing = x => shoot('hinged', x).map.entity('door_0').rotation;
    const near = swing(110), far = swing(170);
    assert.ok(far > near && near > 0, JSON.stringify({ near, far }));
});

test('both sliding panes jolt and settle without displacing the track', () => {
    for (const x of [115, 165]) {
        const { map, system } = shoot('sliding', x);
        const panel = map.entities(x < 140 ? 'door' : 'door_panel')[0];
        const art = panel.getComponent('door_leaf');
        assert.ok(art.at[1] > 0);
        for (let i = 0; i < 60; i++) system.afterPhysics(null, 1 / 60);
        assert.deepEqual(art.at, [0, 0]);
        assert.deepEqual(panel.position, panel.get('closed_position'));
    }
});

test('enemy kills roll classic loot, stims wait for room and rewards collect only once', () => {
    const physics = new physicsSystem(), walker = physics.createEntity({ kind: 'character', position: [0, 0] });
    let kill, money = 0, scrap = 0, full = true, stims = 0, magnet = false;
    const rolls = [.39, .4, .7, .9, .99];
    const system = combatDrops({ physics, walker, profile: resources.drops, random: () => rolls.shift(), notify() {},
        forces: { on(name, fn) { assert.equal(name, 'death'); kill = fn; } },
        player: { status: { has: () => magnet }, earn(n) { money += n; }, inventory: { add(id, n) { assert.equal(id, 'items:scrap'); scrap += n; } } },
        moves: { addBooster() { if (full) return false; stims++; return true; } } });
    system.attach(context);
    kill({ enemy: { id: "enemies:lilitu_mirror" } });
    for (let i = 0; i < 4; i++) kill({ enemy: { entity: { position: [70, 0] } } });
    const tick = () => { physics.updateState(1 / 60); system.afterPhysics(null, 1 / 60); };
    tick(); assert.equal(money, 0);
    magnet = true;
    for (let i = 0; i < 15; i++) tick();
    assert.deepEqual([money, scrap, stims], [20, 3, 0]);
    full = false; tick(); tick();
    assert.deepEqual([money, scrap, stims], [20, 3, 1]);
});

test('grey fades with visibility and clears for scenes or the setting', () => {
    let scene = false, enabled = true, amount;
    const system = stealthGrey({ visibility: () => .2, enabled: () => enabled, inScene: () => scene,
        render: { setEffects(_, options) { assert.equal(options.slot, 'stealth_grey'); amount = options.amount; } } });
    const tick = () => system.afterPhysics(null, 1 / 60);
    tick(); assert.ok(Math.abs(amount - .04) < .001);
    scene = true; tick(); assert.equal(amount, 0);
    scene = false; tick(); enabled = false; tick(); assert.equal(amount, 0);
});

test('while an enemy has her the colour comes back, however dark it is, and drains again once it loses her', () => {
    let amount = 0, spotted = false;
    const system = stealthGrey({ visibility: () => 0, enabled: () => true, inScene: () => false, spotted: () => spotted, render: { setEffects(_, options) { amount = options.amount; } } });
    const run = seconds => { for (let i = 0; i < seconds * 60; i++) system.afterPhysics(null, 1 / 60); };
    run(3); assert.ok(amount > .95); spotted = true; run(1); assert.ok(amount < .06, 'back within a second'); run(2); assert.equal(amount, 0);
    spotted = false; run(3); assert.ok(amount > .95);
});
