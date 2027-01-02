// A car's wheels: every car names the wheels that steer and the ones its engine drives, each a part of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { steers, drives, readSteeredWheels, readTyreSmoke } from '../wheels.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));

test('every car steers with wheels it has, and its drivetrain drives wheels it has', () => {
    const library = read('traffic'), registry = createEngineRegistry({ libraries: [library] });
    const drivetrains = Object.entries(library.resources).filter(([, r]) => r.kind === 'part' && Array.isArray(r.drives)).map(([, r]) => JSON.stringify(r.drives));
    assert.ok(drivetrains.length >= 3, 'FWD, RWD and AWD are parts');
    const types = Object.keys(library.templates).filter(id => id !== 'car' && registry.resolveTemplate(`traffic:${id}`).kind === 'vehicle');
    for (const id of types) {
        const t = registry.resolveTemplate(`traffic:${id}`), parts = new Set(t.components.map(c => c.name));
        const car = { get: name => t.data[name] };
        const steered = steers(car), driven = drives(car);
        assert.ok(steered.length > 0, `${id} steers`);
        for (const [name] of steered) assert.ok(parts.has(name), `${id} steers with its own ${name}`);
        assert.ok(driven.length > 0, `${id} is driven`);
        for (const name of driven) assert.ok(parts.has(name), `${id} drives its own ${name}`);
        assert.ok(drivetrains.includes(JSON.stringify(driven)), `${id}'s drivetrain is one of the parts`);
        for (const name of new Set([...steered.map(([n]) => n), ...driven])) {
            const wheel = t.components.find(c => c.name === name);
            assert.ok(wheel.at && wheel.layers.length, `${id}'s ${name} stands at its own middle, so it turns about it`);
        }
    }
    readSteeredWheels(library.resources.steered_wheels); readTyreSmoke(library.resources.tyre_smoke);
});

test('a wheel steers by its share: a negative one turns it the other way, as back wheels that steer do', () => {
    const car = { get: name => name === 'steers' ? { wheel_fl: 1, wheel_fr: 1, wheel_rl: -0.4, wheel_rr: -0.4 } : undefined };
    assert.deepEqual(steers(car), [['wheel_fl', 1], ['wheel_fr', 1], ['wheel_rl', -0.4], ['wheel_rr', -0.4]]);
    assert.deepEqual(drives({ get: () => undefined }), [], 'a car that names no drivetrain smokes nowhere');
    assert.throws(() => steers({ get: () => ['wheel_fl'] }), /steers/);
    assert.throws(() => drives({ get: () => ({ drives: 'wheel_rl' }) }), /drives/);
});
