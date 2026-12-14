// Every car in the world under one id: a car from the street's traffic, one parked on a map and her own are the
// same thing, a `traffic:car` (traffic.json) of some type, in some paint, with an id.
//
//   ids        a car's `car_id` is its own when its record gives one (her Lady Blackmark: `blackmark`), else the map's
//              id for it on that map (`sdc:prop_1972`, a parked car), else one made up as it appears (`car_12`, a
//              car out of the street's traffic). An id its record gives, with `permanent: true`, is permanent: the
//              car is kept by that id from visit to visit and save to save. The others are temporary.
//   type/look  each id carries its car's type (its template) and its paint (its look's values), read off the car.
//   where      a car stands where it was left: the map's region memory keeps the pose of a car that was moved, by
//              its map id, and the map keeps a car driven away while it is near (basement/maps).
//
// No other module makes a car its own way: her own car is a placement on its map like the parked ones.

/**
 * The cars of the world under their ids. Registers the system `cars`, which gives each car its `car_id` as it
 * appears. Returns `{idOf(car), find(id), typeOf(car), lookOf(car), permanent(car), cars()}`.
 */
export function cars({ engine }) {
    const physics = engine.basement.physics, byId = new Map(), ids = new WeakMap();
    let serial = 0;
    const isCar = entity => !!entity && !entity.destroyed && entity.kind === 'vehicle';
    /** The car's id, given it now if it has none yet. */
    function idOf(car) {
        if (!isCar(car)) return null;
        let id = car.get('car_id');
        if (typeof id !== 'string') {
            const authored = car.get('authored_id'), level = engine.active_level?.level_id;
            id = typeof authored === 'string' && level ? `${level}:${authored}` : `car_${++serial}`;
            car.set('car_id', id);
        }
        ids.set(car, id);
        const known = byId.get(id);
        if (known !== car && (!known || known.destroyed)) byId.set(id, car);
        return id;
    }
    /** The live car with this id, or null (not on this map, or its region is not loaded). */
    function find(id) {
        const known = byId.get(id); if (known && !known.destroyed) return known;
        byId.delete(id);
        // (made since the world's events last went round: look once)
        for (const car of physics.elements.getEntities({ kind: 'vehicle' })) if (idOf(car) === id) return car;
        return null;
    }
    engine.registerSystem('cars', {
        attach(context) {
            context.defer(physics.on('entityRegistered', ({ entity }) => { if (isCar(entity)) idOf(entity); }));
            context.defer(physics.on('entityRemoved', ({ entity }) => { const id = entity && ids.get(entity); if (id && byId.get(id) === entity) byId.delete(id); }));
        },
        levelLeaving() { byId.clear(); }
    });
    return {
        idOf, find,
        /** Its type: the template it was made from (`traffic:sedan`, `traffic:lady_blackmark`). */
        typeOf: car => car?.template_id ?? null,
        /** Its paint: its look's values. */
        lookOf: car => ({ ...(car?.get('look')?.values ?? {}) }),
        /** Whether its id is its own, kept from visit to visit. */
        permanent: car => !!car?.get('permanent'),
        /** Every live car with an id. */
        cars: () => [...byId.values()].filter(car => !car.destroyed)
    };
}
