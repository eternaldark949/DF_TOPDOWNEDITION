// Torque Auto: her car's paint, headlights and underglow, tried on free and paid for on Apply, worn by her car by its id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { cars } from '../cars.mjs';
import { carShop, readCarShop } from '../car-shop.mjs';
import { readCast } from '../people.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));

function shop(money) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'shops'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    const fleet = cars({ engine }), said = [];
    const wallet = { money, spend(n) { if (n > this.money) return false; this.money -= n; return true; } };
    const torque = carShop({ engine, cars: fleet, wallet, notify: words => said.push(words), car: () => ({ id: 'blackmark', type: 'traffic:lady_blackmark', name: 'Lady Blackmark V1' }) });
    return { engine, fleet, wallet, torque, said };
}

test("Torque Auto's record and its screen are whole, and Torque opens the shop when talked to", () => {
    const record = readCarShop(read('shops').resources.torque_auto);
    assert.deepEqual(record.prices, { paint: 75, headlight: 100, underglow: 150 }, "classic's prices");
    assert.equal(record.underglows[0], null, 'the first underglow swatch is none');
    assert.ok(read('screens').resources[record.screen], 'its screen is in screens.json');
    const cast = read('people').resources.cast ?? Object.values(read('people').resources).find(r => r.kind === 'cast');
    readCast(cast);
    assert.equal(cast.people.torque.opens, record.screen);
});

test('picks are free to try; Apply pays for each changed part and the car keeps them', () => {
    const { fleet, wallet, torque, said } = shop(400);
    torque.open();
    assert.deepEqual(torque.state().changed, []);
    torque.pick('paint', '#8b0000'); torque.pick('underglow', '#00f3ff');
    assert.deepEqual(torque.state().changed, ['paint', 'underglow']);
    assert.equal(torque.state().cost, 225);
    assert.equal(fleet.styleOf('blackmark', 'traffic:lady_blackmark').paint, '#17151b', 'nothing on the car until it is paid for');
    torque.revert();
    assert.equal(torque.state().cost, 0, 'Revert puts the picks back');
    torque.pick('paint', '#8b0000'); torque.pick('underglow', '#00f3ff'); torque.pick('headlight', '#ff69b4');
    assert.equal(torque.state().cost, 325);
    assert.ok(torque.apply());
    assert.equal(wallet.money, 75);
    assert.deepEqual(fleet.styleOf('blackmark', 'traffic:lady_blackmark'), { paint: '#8b0000', headlight: '#ff69b4', underglow: '#00f3ff' });
    assert.match(said.at(-1), /325 PP/);
    // Too dear: nothing is paid and nothing changes.
    torque.pick('underglow', null);
    assert.equal(torque.state().cost, 150);
    assert.ok(!torque.apply());
    assert.equal(wallet.money, 75);
    assert.equal(fleet.styleOf('blackmark').underglow, '#00f3ff');
    assert.throws(() => torque.pick('paint', '#123456'), /offers no paint/);
});
