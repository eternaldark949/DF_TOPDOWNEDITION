// HER GARAGE: the cars she owns, as classic's PlayerGarage kept them (traffic/garage-zib.js), on the engine.
//
//   cars      her first car (the `garage` record's `first`: her Lady Blackmark, `blackmark`) and every car she buys,
//             each `{id, brand, model}` of the `traffic:car_brands` record (a model names the car type that draws it).
//             The list is kept in every save (`garage.cars`); New Game leaves her first car alone.
//   where     a car she buys is parked in one of the record's `bays` on its `map` (the motor court's guest bays), as
//             one more placement of that map, under its own permanent id, so it streams, is driven off and waits
//             where it was left like her first car (cars.mjs, basement/maps). There is room for as many cars as
//             bays, plus her first: `room` says how many more.
//             The city already loaded keeps up with the list (`map.place`, `map.remove`): a save is restored after its
//             map is built, and its cars are parked then.
//   first     her first car is never sold; it is a placement in the map's own data.

const COLOUR = /^#[0-9a-f]{6}$/i;

/** Checks a `car_brands` record and returns it. */
export function readCarBrands(record, where = 'car_brands') {
    if (!record || record.kind !== 'car_brands' || !record.brands || typeof record.brands !== 'object') throw new TypeError(`${where} is not a car_brands record`);
    for (const [id, brand] of Object.entries(record.brands)) {
        const at = `${where}.brands.${id}`;
        if (typeof brand.name !== 'string' || !brand.name) throw new TypeError(`${at}.name is text`);
        if (!Array.isArray(brand.paints) || !brand.paints.every(c => COLOUR.test(c))) throw new TypeError(`${at}.paints are '#rrggbb' colours`);
        if (!COLOUR.test(brand.headlight ?? '')) throw new TypeError(`${at}.headlight is a '#rrggbb' colour`);
        if (brand.underglow !== null && !COLOUR.test(brand.underglow ?? '')) throw new TypeError(`${at}.underglow is a '#rrggbb' colour or null`);
        if (brand.hum !== undefined && typeof brand.hum !== 'string') throw new TypeError(`${at}.hum names the brand's engine hum`);
        for (const [model, m] of Object.entries(brand.models ?? {})) if (typeof m.name !== 'string' || typeof m.type !== 'string') throw new TypeError(`${at}.models.${model} is {name, type}`);
    }
    return record;
}

/** Checks a `garage` record and returns it. */
export function readGarage(record, where = 'garage') {
    if (!record || record.kind !== 'garage') throw new TypeError(`${where} is not a garage record`);
    if (typeof record.map !== 'string' || !record.map) throw new TypeError(`${where}.map names the map its bays are on`);
    for (const key of ['id', 'brand', 'model']) if (typeof record.first?.[key] !== 'string') throw new TypeError(`${where}.first is {id, brand, model}`);
    if (!Array.isArray(record.bays) || !record.bays.every(b => Array.isArray(b.at) && b.at.length === 2 && b.at.every(Number.isFinite) && Number.isFinite(b.rotation ?? 0))) throw new TypeError(`${where}.bays are [{at: [x, y], rotation}]`);
    return record;
}

/**
 * Her garage on `engine`: `record` the `garage` record, `brands` the `car_brands` record. Registers the save section
 * `garage.cars`. Returns `{owned(), model(car), brands(), first, map, room, buy(brand, model), sell(id), placements(map_id), on}`;
 * `on('change', fn)` hears a car bought or sold.
 */
export function garage({ engine, record = 'driving:garage', brands = 'traffic:car_brands' }) {
    const registry = engine.directory.assets, G = readGarage(registry.getResource(record), record), B = readCarBrands(registry.getResource(brands), brands).brands;
    const modelOf = ({ brand, model }) => { const m = B[brand]?.models?.[model]; if (!m) throw new TypeError(`garage: no ${brand} ${model} in ${brands}`); return { ...m, brand: B[brand].name }; };
    modelOf(G.first);
    let bought = [], serial = 0, standing = new Map();   // (standing: the model of each car bought, by id, as of the last change)
    const listeners = new Set();
    function placements(map_id) {
        if (map_id !== G.map && map_id !== `${G.map}:map`) return [];
        return bought.map(car => { const { at, rotation = 0 } = G.bays[car.bay], m = modelOf(car);
            return { object: m.type, authored_id: car.id, at: [...at], rotation, data: { car_id: car.id, permanent: true, label: `Your ${m.brand} ${m.name}` } }; });
    }
    // (the loaded city keeps up: a car bought there, or a save restored once the city is built, is parked at once; one sold or not in the save goes)
    function park() {
        const level = engine.active_level, map = level?.map; if (!map || (level.level_id !== G.map && map.map_id !== G.map)) return;
        for (const [id, type] of standing) if (!bought.some(car => car.id === id && modelOf(car).type === type)) map.remove(id);   // (another save's car can have the same id)
        for (const p of placements(G.map)) if (!map.has(p.authored_id)) map.place(p);
    }
    const changed = () => { park(); standing = new Map(bought.map(car => [car.id, modelOf(car).type])); for (const fn of [...listeners]) fn({ cars: owned() }); };
    const entry = (car, first = false) => { const m = modelOf(car); return { id: car.id, brand: car.brand, model: car.model, type: m.type, name: `${m.brand} ${m.name}`, first, bay: first ? null : car.bay }; };
    const owned = () => [entry(G.first, true), ...bought.map(car => entry(car))];
    const freeBay = () => G.bays.findIndex((_, i) => !bought.some(car => car.bay === i));
    const check = state => {
        if (!state || !Array.isArray(state.cars)) throw new TypeError('garage.cars is {cars: [{id, brand, model, bay}], serial}');
        for (const car of state.cars) { if (typeof car.id !== 'string' || !(car.bay >= 0 && car.bay < G.bays.length)) throw new TypeError('garage.cars: a car is {id, brand, model, bay}'); modelOf(car); }
    };
    engine.saves?.section('garage.cars', {
        capture: () => ({ cars: bought.map(car => ({ ...car })), serial }),
        check, restore: state => { bought = state.cars.map(car => ({ ...car })); serial = state.serial ?? bought.length; changed(); },
        reset: () => { bought = []; serial = 0; changed(); }
    });
    return {
        owned,
        /** The map her cars live on (the record's `map`). */
        get map() { return G.map; },
        /** Her first car (never sold). */
        get first() { return entry(G.first, true); },
        /** How many more cars there is room for (free bays). */
        get room() { return G.bays.length - bought.length; },
        /** The model a brand and model id name: `{name, type, brand}`. */
        model: modelOf,
        /** The brands, as the record has them. */
        brands: () => B,
        /** Adds a car of `brand`'s `model` in a free bay. Returns its entry, or null when there is no room. */
        buy(brand, model) {
            modelOf({ brand, model });
            const bay = freeBay(); if (bay < 0) return null;
            const car = { id: `owned_${++serial}`, brand, model, bay };
            bought.push(car); changed();
            return entry(car);
        },
        /** Takes a bought car out of the garage (never her first). Returns whether it did. */
        sell(id) {
            const at = bought.findIndex(car => car.id === id); if (at < 0) return false;
            bought.splice(at, 1); changed(); return true;
        },
        /** Placements for the cars she bought that are parked on `map_id` (its map's library id), to add to its definition. */
        placements,
        on(event, fn) { if (event !== 'change') throw new TypeError('garage hears change'); listeners.add(fn); return () => listeners.delete(fn); }
    };
}
