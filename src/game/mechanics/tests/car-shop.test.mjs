// Torque Auto: her car's paint, headlights and underglow, tried on free and paid for on Apply, worn by her car by its id.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { cars } from '../cars.mjs';
import { carShop, readCarShop } from '../car-shop.mjs';
import { garage } from '../garage.mjs';
import { readCast } from '../people.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));

function shop(money) {
    const registry = createEngineRegistry({ libraries: ['traffic', 'shops', 'driving'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    const fleet = cars({ engine }), said = [];
    const wallet = { money, spend(n) { if (n > this.money) return false; this.money -= n; return true; }, earn(n) { this.money += n; } };
    const mine = garage({ engine });
    const torque = carShop({ engine, cars: fleet, wallet, garage: mine, notify: words => said.push(words) });
    return { engine, fleet, wallet, torque, said, mine };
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

test('the showroom sells cars into her garage, a free bay each, and Sell buys them back at the sell rate', () => {
    const { engine, fleet, wallet, torque, mine } = shop(20000);
    const record = readCarShop(read('shops').resources.torque_auto);
    const offers = torque.offers();
    assert.ok(offers.length > 0 && offers.every(o => o.price === record.car_prices[o.model]), 'every car for sale is priced by car_prices');
    const bolt = offers.reduce((a, o) => o.price < a.price ? o : a);   // the cheapest car on offer
    assert.equal(torque.buy(bolt.brand_id, bolt.model), 'asking', 'the first tap asks');
    assert.equal(wallet.money, 20000);
    const car = torque.buy(bolt.brand_id, bolt.model);
    assert.equal(car.type, bolt.type); assert.equal(wallet.money, 20000 - bolt.price);
    const brand = mine.brands()[bolt.brand_id];
    assert.equal(fleet.styleOf(car.id, car.type).paint, brand.paints[0], 'a bought car comes in its brand colours');
    assert.equal(torque.state().car.id, car.id, 'the shop turns to the car just bought');
    const [placed] = mine.placements(read('driving').resources.garage.map);
    assert.deepEqual([placed.object, placed.authored_id, placed.data.car_id], [car.type, car.id, car.id]);
    // As many cars as bays; then the showroom says the court is full.
    const other = offers.filter(o => o !== bolt).reduce((a, o) => o.price < a.price ? o : a);
    torque.buy(other.brand_id, other.model); torque.buy(other.brand_id, other.model);
    assert.equal(mine.room, 0);
    assert.equal(torque.buy(other.brand_id, other.model), null);
    // Kept in saves; New Game leaves only her first car.
    const saved = engine.saves.capture();
    assert.equal(torque.sell(), 'asking');
    assert.equal(torque.sell(), true);
    assert.equal(mine.owned().length, 2);
    assert.equal(wallet.money, 20000 - bolt.price - other.price + Math.floor(other.price * record.sell_rate));
    engine.saves.restore(saved);
    assert.equal(mine.owned().length, 3);
    torque.choose(mine.first.id);
    assert.equal(torque.sell(), false, 'her first car is never sold');
    engine.saves.newGame();
    assert.deepEqual(mine.owned().map(c => c.id), [mine.first.id]);
});
