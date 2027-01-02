// Car.ME: the phone's garage app: her cars with their spec sheets, and Summon, which brings one round to her in the city.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { cars } from '../cars.mjs';
import { garage } from '../garage.mjs';
import { carMe } from '../car-me.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));

test('every model has a spec sheet against the labels, and her phone opens Car.ME', () => {
    const brands = read('traffic').resources.car_brands, screens = read('screens').resources;
    for (const brand of Object.values(brands.brands)) {
        assert.equal(typeof brand.tier, 'string');
        for (const model of Object.values(brand.models)) assert.ok(model.spec.length === brands.spec_labels.length && model.spec.every(v => v > 0 && v <= 100), `${model.name}'s spec`);
    }
    const app = JSON.stringify(screens.phone);
    assert.match(app, /"open":"phone\.carme"/, 'the phone has the app');
    assert.ok(Object.values(screens).some(s => s.name === 'phone.carme'));
});

test('Summon is offered only where her cars live, and says why not elsewhere', () => {
    const registry = createEngineRegistry({ libraries: ['traffic', 'shops', 'driving'].map(read) });
    const engine = new gameEngine({ asset_library: registry, schedule_frame: null, ui: false });
    const fleet = cars({ engine }), mine = garage({ engine }), said = [];
    const her = { position: [0, 0], rotation: 0 };
    const app = carMe({ engine, garage: mine, cars: fleet, her, notify: words => said.push(words) });
    assert.equal(app.state().car.id, mine.first.id, 'her first car is shown first');
    const bought = mine.buy('gelfash', 'gelfash_sprint');
    assert.ok(app.pick(bought.id)); assert.equal(app.state().car.id, bought.id);
    assert.equal(app.pick('nobody'), false);
    assert.equal(app.state().here, false, 'no city loaded');
    assert.equal(app.summon(), null); assert.match(said.at(-1), /IN THE CITY/);
});
