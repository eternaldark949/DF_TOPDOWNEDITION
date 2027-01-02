// CAR.ME: the phone's garage app, as classic's (ui/phone.js showCarMe): her cars on a card each, the one picked large with
// its make, its colours and its spec sheet (the `car_brands` record's `spec`, rated against `spec_labels`), and Summon,
// which brings it round to her. Her cars are her garage's (garage.mjs), each a car of cars.mjs under its id.
//
//   summon   only on the garage's map (the city: her cars live there, as classic's did on its hub), and not the car she
//            is driving. The car is put at rest beside her, on the first side of her that is clear of everything (her
//            right, left, behind, ahead), turned as she faces; one far off and not built yet is built there (the map's
//            `move`). Elsewhere the app says why not ("Out of range").
//   screen   `screen` (screens.json `phone.carme`) shows it; its values are under `car_me`; it sends `car_me_pick` {id}
//            and `car_me_summon`. With `picture(type, values)` each car is drawn in its own colours.

/**
 * Car.ME on `engine`'s UI for `garage`'s cars: `cars` the world's cars (cars.mjs), `her` her entity, `driving()` the car
 * she is driving (or null), `notify(words)` says what happened, `picture(type, values)` draws a car. Returns
 * `{show(), pick(id), summon(id), state(), records()}`: `records()` lists her cars for the inventory (`car` its id).
 */
export function carMe({ engine, garage, cars, her, driving = () => null, notify = () => {}, picture = null, screen = 'phone.carme', home = 'phone', brands = 'traffic:car_brands', distance = 230 }) {
    const ui = engine.ui, B = engine.directory.assets.getResource(brands), labels = B?.spec_labels ?? [];
    if (!Array.isArray(labels)) throw new TypeError(`${brands}.spec_labels is a list of names`);
    let picked = null;
    const pictures = new Map();
    const here = () => { const level = engine.active_level; return !!level?.map && (level.level_id === garage.map || level.map.map_id === garage.map); };
    const drawn = car => {
        if (!picture) return '';
        const style = cars.styleOf(car.id, car.type), key = JSON.stringify([car.type, style]);
        if (!pictures.has(key)) pictures.set(key, picture(car.type, cars.valuesOf(Object.fromEntries(Object.entries(style).filter(([part, v]) => part === 'underglow' || v)))));
        return pictures.get(key);
    };
    function state() {
        const owned = garage.owned(), car = owned.find(c => c.id === picked) ?? owned[0];
        return { cars: owned, car, here: here(), in_it: !!car && driving() === car.id };
    }
    function show() {
        if (!ui) return;
        const s = state(), car = s.car, brand = garage.brands()[car.brand], model = brand.models[car.model], style = cars.styleOf(car.id, car.type);
        const dot = (label, colour, glow) => ({ label, colour: colour ?? 'transparent', glow: glow && colour ? `0 0 6px ${colour}` : 'none', none: !colour });
        ui.setValue('car_me', {
            where: s.here ? 'In range' : 'Out of range', far: !s.here,
            name: model.name, eyebrow: [brand.name, brand.tier, car.first ? 'Yours for good' : null].filter(Boolean).join(' · '), picture: drawn(car),
            dots: [dot('Paint', style.paint), dot('Glow', style.underglow, true), dot('Lights', style.headlight, true)],
            specs: (model.spec ?? []).map((v, i) => ({ label: labels[i] ?? '', value: v, width: `${v}%` })),
            can_summon: s.here && !s.in_it,
            note: !s.here ? 'Your cars are in the city. Step out there to call one round.' : s.in_it ? 'You are driving it.' : '',
            count: `${s.cars.length} vehicle${s.cars.length === 1 ? '' : 's'}`,
            cars: s.cars.map(c => ({ id: c.id, name: garage.model(c).name, brand: garage.model(c).brand, picture: drawn(c), on: c.id === car.id }))
        });
    }
    function pick(id) { if (!garage.owned().some(c => c.id === id)) return false; picked = id; show(); return true; }
    /** Brings her car `id` (the one picked) to her. Returns the car, or null with why in `notify`. */
    function summon(id = state().car.id) {
        const car = garage.owned().find(c => c.id === id); if (!car) return null;
        if (!here()) { notify('YOUR CARS ARE IN THE CITY.'); return null; }
        if (driving() === id) { notify('YOU ARE DRIVING IT.'); return null; }
        const map = engine.active_level.map, physics = engine.basement.physics, [x, y] = her.position, r = her.rotation ?? 0;
        let entity = cars.find(id) ?? map.move(id, { position: [x, y], rotation: r });
        if (!entity) { notify('YOUR CAR CANNOT BE FOUND.'); return null; }
        // (the first side of her a sweep of the car's own shape reaches clear of everything)
        let landing = null;
        for (const side of [Math.PI / 2, -Math.PI / 2, Math.PI, 0]) {
            const to = [x + Math.cos(r + side) * distance, y + Math.sin(r + side) * distance];
            const spot = physics.findClearPlacement({ body: entity, from: [x, y], to, query_unmounted: true, include_ghosts: false });
            if (spot && spot.fraction >= .999) { landing = spot; break; }
        }
        if (!landing) { notify('NO ROOM HERE TO BRING IT TO.'); return null; }
        entity = map.move(id, { position: landing.position, rotation: r }) ?? entity;
        notify(`${car.name.toUpperCase()} DELIVERED`);
        if (ui) { if (ui.isOpen(screen)) ui.close(screen); if (home && ui.isOpen(home)) ui.close(home); }
        return entity;
    }
    /** Her cars as the inventory lists them, under Vehicles: each can be called round where Car.ME could. */
    function records() {
        const near = here(), at = driving();
        return garage.owned().map(car => {
            const { brand, name } = garage.model(car), tier = garage.brands()[car.brand].tier, mine = at === car.id;
            return { id: `vehicle:${car.id}`, car: car.id, icon: '▰', name, category: 'vehicle', description: [brand, tier, car.first ? 'Yours for good' : null].filter(Boolean).join(' · ') + (near ? '' : '. Waiting for you in the city.'),
                count: 1, tag: mine ? 'DRIVING' : near ? '' : 'IN THE CITY', count_text: '', note: '', equipped: false, slot_item: false, usable: near && !mine, action: 'SUMMON' };
        });
    }
    if (ui) {
        ui.on('open', ({ screen: name }) => { if (name === screen) show(); });
        ui.on('car_me_pick', ({ data }) => pick(data?.id));
        ui.on('car_me_summon', () => summon());
        garage.on('change', () => { if (ui.isOpen?.(screen)) show(); });
    }
    return { show, pick, summon, state, records };
}
