// ===== LV0 BASEMENT =====
// Damage: health on any object, armor and resistances, grace against a second swing, teams, pushes, wounds, deaths,
// and projectiles that carry damage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../../physics/index.mjs';
import { damageSystem } from '../index.mjs';

const world = () => { const physics = new physicsSystem(), damage = new damageSystem({ physics }); return { physics, damage }; };
const body = (physics, at, data = {}) => physics.createEntity({ kind: 'character', position: at, data: { health: 40, max_health: 40, ...data } });
const step = (physics, damage, n = 1) => { for (let i = 0; i < n; i++) { physics.updateState(1 / 60); damage.updateState(1 / 60); } };

test('a hit takes health, less what armor and resistance hold back, and the last one kills', () => {
    const { physics, damage } = world(), heard = [];
    const target = body(physics, [0, 0], { armor: .25, resist: { burn: .5 } });
    damage.on('hit', p => heard.push(['hit', p.amount])); damage.on('death', p => heard.push(['death', p.kind]));
    assert.deepEqual(damage.damage(target, { amount: 20, grace: false }), { amount: 15, health: 25, killed: false });
    assert.equal(damage.damage(target, { amount: 20, kind: 'burn', grace: false }).amount, 7.5);
    const last = damage.damage(target, { amount: 100, kind: 'shot', grace: false });
    assert.ok(last.killed && last.health === 0 && target.get('dead'));
    assert.equal(damage.damage(target, { amount: 1 }), null, 'the dead take no more');
    assert.deepEqual(heard.at(-1), ['death', 'shot']);
    assert.equal(damage.damage(physics.createEntity({ kind: 'prop', position: [90, 90] }), { amount: 5 }), null, 'no health, no hit');
});

test('grace keeps one swing from landing twice; shots pass through it; a team does not hurt its own', () => {
    const { physics, damage } = world();
    const target = body(physics, [0, 0], { hit_grace: .3, team: 'hostile' }), friend = body(physics, [50, 0], { team: 'hostile' }), her = body(physics, [100, 0], { team: 'player' });
    assert.ok(damage.damage(target, { amount: 5, from: her }));
    assert.equal(damage.damage(target, { amount: 5, from: her }), null, 'inside its grace');
    assert.ok(damage.damage(target, { amount: 5, from: her, grace: false }), 'a shot lands anyway');
    step(physics, damage, 20); assert.ok(damage.damage(target, { amount: 5, from: her }), 'grace over');
    assert.equal(damage.damage(target, { amount: 5, from: friend }), null, 'a friend\'s hit');
    damage.friendly_fire = true; assert.ok(damage.damage(target, { amount: 5, from: friend, grace: false }));
});

test('a wound bleeds on the game clock, the worse of two stays, and a heal stops at full', () => {
    const { physics, damage } = world(), target = body(physics, [0, 0]);
    damage.afflict(target, { kind: 'bleed', dps: 6, seconds: 3 });
    damage.afflict(target, { kind: 'bleed', dps: 1, seconds: 1 });
    step(physics, damage, 60); assert.ok(Math.abs(target.get('health') - 34) < 1e-6, `a second of bleeding: 6 (${target.get('health')})`);
    step(physics, damage, 150); assert.ok(Math.abs(target.get('health') - 22) < 1e-6, 'three seconds, then it stops');
    assert.deepEqual(damage.woundsOf(target), []);
    assert.equal(damage.heal(target, 100), 18); assert.equal(target.get('health'), 40);
});

test('a hit pushes along its direction, and the target hears it with the next step', () => {
    const { physics, damage } = world(), target = body(physics, [0, 0]), heard = [];
    target.on('hit', e => heard.push(e.amount));
    damage.damage(target, { amount: 3, direction: [1, 0], push: 400 });
    step(physics, damage, 5);
    assert.ok(target.position[0] > 0.5, `shoved along +x (${target.position[0]})`);
    assert.deepEqual(heard, [3]);
});

test('a shove knocks a character beside its walking: its stop does not end it, it eases off, and a wall ends it', () => {
    const { physics, damage } = world(), target = body(physics, [0, 0]);
    target.motor.setMovement([0, 1], { speed: 60 });
    damage.damage(target, { amount: 1, direction: [1, 0], push: 300 * target.mass });
    step(physics, damage, 2); target.motor.stopMovement(); step(physics, damage, 60);
    assert.ok(target.position[0] > 30 && target.position[0] < 60, `knocked about 300 / 6.3 units along +x (${target.position[0]})`);
    assert.deepEqual(target.motor.getKnock(), [0, 0], 'eased off within a second');
    // poise takes its share; a wall in the way stops the knock
    const firm = body(physics, [0, 200], { poise: 1 });
    damage.damage(firm, { amount: 1, direction: [1, 0], push: 300 * firm.mass }); step(physics, damage, 30);
    assert.ok(Math.abs(firm.position[0]) < 1e-6, 'all poise: not knocked');
    physics.createEntity({ kind: 'static', position: [30, 400], collision_shape: { shape_type: 'box', dimensions: [10, 100] } });
    const walled = body(physics, [0, 400]);
    damage.damage(walled, { amount: 1, direction: [1, 0], push: 2000 * walled.mass }); step(physics, damage, 30);
    assert.ok(walled.position[0] < 25, `stopped by the wall (${walled.position[0]})`);
    assert.deepEqual(walled.motor.getKnock(), [0, 0], 'the wall ended the knock');
});

test('a projectile that carries damage deals it to what it hits, as its owner\'s, and not to its own team', () => {
    const { physics, damage } = world();
    const shooter = body(physics, [0, 0], { team: 'player' }), target = body(physics, [120, 0], { team: 'hostile' }), deaths = [];
    damage.on('death', p => deaths.push(p.from));
    const fire = (data) => physics.createEntity({ kind: 'projectile', position: [20, 0], direction: [1, 0], speed: 900, lifetime: 1, owner_id: shooter.entity_id, collision_shape: { shape_type: 'circle', radius: 1 }, data });
    fire({ damage: 25, team: 'player' }); step(physics, damage, 20);
    assert.equal(target.get('health'), 15);
    fire({ damage: 25, team: 'hostile' }); step(physics, damage, 20);
    assert.equal(target.get('health'), 15, 'a hostile round does not hurt the hostile');
    fire({ damage: 25, team: 'player' }); step(physics, damage, 20);
    assert.ok(target.get('dead')); assert.equal(deaths[0], shooter, 'killed by the shooter');
});

test('a round that went through something on its way hits for what it kept (its impact scale)', () => {
    const { physics, damage } = world();
    const shooter = body(physics, [0, 0], { team: 'player' }), first = body(physics, [80, 0], { team: 'hostile', max_health: 400, health: 400 }), second = body(physics, [160, 0], { team: 'hostile', max_health: 400, health: 400 });
    const off = physics.onProjectileContact(() => ({ action: 'hit', penetration_loss: .5 }));
    physics.createEntity({ kind: 'projectile', position: [20, 0], direction: [1, 0], speed: 900, lifetime: 1, owner_id: shooter.entity_id, collision_shape: { shape_type: 'circle', radius: 1 },
        penetration_count: 3, data: { damage: 100, team: 'player' } });
    step(physics, damage, 30); off();
    assert.equal(first.get('health'), 300, 'the first takes it whole');
    assert.equal(second.get('health'), 350, 'the second, behind it, half');
});

test('a round that carries a wound opens it on what it hits and does not kill', () => {
    const { physics, damage } = world();
    const shooter = body(physics, [0, 0], { team: 'player' }), target = body(physics, [120, 0], { team: 'hostile' });
    physics.createEntity({ kind: 'projectile', position: [20, 0], direction: [1, 0], speed: 900, lifetime: 1, owner_id: shooter.entity_id, collision_shape: { shape_type: 'circle', radius: 1 },
        data: { damage: 10, team: 'player', wound: { kind: 'burn', dps: 4, seconds: 2, stack: 4 } } });
    step(physics, damage, 20);
    const [burn] = damage.woundsOf(target);
    assert.deepEqual([burn.kind, burn.dps, burn.stacks], ['burn', 4, 1]);
});

test('a wound that stacks deepens with each one while it ticks, up to its most, and runs again', () => {
    const { physics, damage } = world(), target = body(physics, [0, 0], { max_health: 400, health: 400 });
    for (let i = 0; i < 7; i++) damage.afflict(target, { kind: 'bleed', dps: 2, seconds: 3, stack: 5 });
    assert.deepEqual(damage.woundsOf(target).map(w => [w.stacks, w.dps]), [[5, 10]], 'five deep at most, 2 a second each');
    step(physics, damage, 60); assert.ok(Math.abs(target.get('health') - 390) < 1e-6, `a second at five deep: 10 (${target.get('health')})`);
    damage.afflict(target, { kind: 'bleed', dps: 2, seconds: 3, stack: 5 });
    assert.ok(Math.abs(damage.woundsOf(target)[0].left - 3) < 1e-6, 'another cut runs it again');
    damage.afflict(target, { kind: 'bleed', dps: 1, seconds: 1 });
    assert.equal(damage.woundsOf(target)[0].stacks, 5, 'a wound that does not stack leaves a deeper one be');
    assert.throws(() => damage.afflict(target, { kind: 'bleed', dps: 1, seconds: 1, stack: 1.5 }));
});

test('a guard stops a hit before it lands, and says so', () => {
    const { physics, damage } = world(), target = body(physics, [0, 0]), heard = [];
    damage.on('blocked', p => heard.push(p.amount));
    const stop = damage.guard(({ kind }) => kind === 'shot');
    assert.equal(damage.damage(target, { amount: 9, kind: 'shot', grace: false }), null);
    assert.ok(damage.damage(target, { amount: 9, kind: 'cut', grace: false }));
    stop(); assert.ok(damage.damage(target, { amount: 9, kind: 'shot', grace: false }));
    assert.deepEqual(heard, [9]); assert.equal(target.get('health'), 22);
});

test('an adjuster scales a hit before armor, and can be taken away', () => {
    const { physics, damage } = world(), target = body(physics, [0, 0], { armor: .5 });
    const stop = damage.adjust(({ at }) => at && at[0] > 5 ? 2 : .25);
    assert.equal(damage.damage(target, { amount: 8, at: [0, 0], grace: false }).amount, 1);
    assert.equal(damage.damage(target, { amount: 8, at: [10, 0], grace: false }).amount, 8);
    stop(); assert.equal(damage.damage(target, { amount: 8, at: [10, 0], grace: false }).amount, 4);
});

test('a wound renewed every step still ticks', () => {
    const { physics, damage } = world(), target = body(physics, [0, 0]);
    for (let i = 0; i < 60; i++) { damage.afflict(target, { kind: 'burn', dps: 8, seconds: 1.2 }); damage.afflict(target, { kind: 'burn', dps: 8, seconds: 1.2 }); step(physics, damage); }
    assert.ok(Math.abs(target.get('health') - 32) < 1e-6, 'two ticks of 4 in a second');
});
