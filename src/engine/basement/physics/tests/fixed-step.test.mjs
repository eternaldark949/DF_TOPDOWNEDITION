// ===== LV0 BASEMENT =====
// The step's length changed while the world runs: speeds, the world's clock and saves carry over.
import test from 'node:test';
import assert from 'node:assert/strict';
import { physicsSystem } from '../index.mjs';

test('a change of step keeps every speed, and the clock runs on unbroken', () => {
    const p = new physicsSystem(), body = p.createBody({ physics_type: 'rigid', position: [0, 0], linear_velocity: [60, 0], linear_damping: 0, collision_shape: { shape_type: 'circle', radius: 4 } });
    for (let i = 0; i < 60; i++) p.updateState();
    assert.ok(Math.abs(p.fetchBody(body.body_id).position[0] - 60) < .01 && Math.abs(p.simulation_seconds - 1) < 1e-9);
    assert.equal(p.setFixedStep(1 / 30), p); assert.ok(Math.abs(p.simulation_seconds - 1) < 1e-9, 'no jump at the change');
    for (let i = 0; i < 30; i++) p.updateState();
    assert.ok(Math.abs(p.fetchBody(body.body_id).position[0] - 120) < .01 && Math.abs(p.simulation_seconds - 2) < 1e-9);
    assert.equal(p.config.fixed_step, 1 / 30); assert.throws(() => p.setFixedStep(.2)); assert.throws(() => p.setFixedStep(0));
    assert.throws(() => { 'use strict'; p.config.fixed_step = 1; }, 'the config stays read only');
});

test('a save made at one step loads at another, both ways, and plays on at the world it is in', () => {
    for (const [from, to] of [[1 / 60, 1 / 30], [1 / 30, 1 / 60]]) {
        const a = new physicsSystem(); a.setFixedStep(from); for (let i = 0; i < 12; i++) a.updateState();
        const saved = JSON.parse(JSON.stringify(a.savePhysicsState())), b = new physicsSystem(); b.setFixedStep(to);
        b.loadPhysicsState(saved);
        assert.equal(b.config.fixed_step, to); assert.ok(Math.abs(b.simulation_seconds - 12 * from) < 1e-9);
        b.updateState(); assert.ok(Math.abs(b.simulation_seconds - 12 * from - to) < 1e-9);
    }
    assert.throws(() => new physicsSystem({ cell_size: 64 }).loadPhysicsState(new physicsSystem().savePhysicsState()), /saved config/, 'any other config still has to match');
});
