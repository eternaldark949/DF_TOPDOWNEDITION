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

test('the colour picker mixes any colour, which becomes the part pick at its price', async () => {
    const { hsvToHex, hexToHsv } = await import('../car-shop.mjs');
    assert.equal(hsvToHex(0, 1, 1), '#ff0000'); assert.equal(hsvToHex(210, 0, 1), '#ffffff');
    for (const hex of ['#c2186f', '#1d8ebf', '#17151b']) assert.equal(hsvToHex(...hexToHsv(hex)), hex);
    const { fleet, wallet, torque } = shop(400);
    torque.open();
    torque.pick('paint', 'custom');
    assert.equal(torque.state().mixing.part, 'paint');
    torque.mix({ hue: [200 / 360, .5], shade: [.85, .25] });
    const colour = torque.state().mixing.colour;
    assert.equal(colour, hsvToHex(200, .85, .75));
    assert.ok(torque.useColour());
    assert.equal(torque.state().picks.paint, colour);
    assert.equal(torque.state().cost, 75, 'a custom paint costs as a swatch does');
    assert.ok(torque.apply());
    assert.equal(wallet.money, 325);
    assert.equal(fleet.styleOf('blackmark').paint, colour);
    torque.pick('underglow', 'custom'); torque.mix({ hex: 'C2186F' }); torque.cancelColour();
    assert.equal(torque.state().picks.underglow, null, 'Cancel leaves the pick as it was');
});
