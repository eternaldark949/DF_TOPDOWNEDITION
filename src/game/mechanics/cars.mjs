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
//   style      a car's own paint, headlights and underglow (`restyle(id, {paint, headlight, underglow})`, as Torque
//              Auto sells them) are kept by its id, put on the car whenever it appears, and saved (`cars.styles`).
//              They become its look's values: `paint` with its `paint_hi` and `paint_lo` shaded from it by the
//              `traffic:car_style` record, `headlight` (its beams' and lamps' colour), and `underglow` (a colour, or
//              null for none) lit at the record's strength. A car with no style keeps its type's.
//
// No other module makes a car its own way: her own car is a placement on its map like the parked ones.

import { shade } from '../../engine/basement/rendering/index.mjs';

const COLOUR = /^#[0-9a-f]{6}$/i;
/** Checks a style `{paint, headlight, underglow}` (each a '#rrggbb' colour; underglow may be null) and returns it. */
export function readCarStyle(style, where = 'style') {
    if (!style || typeof style !== 'object' || Array.isArray(style)) throw new TypeError(`${where} is {paint, headlight, underglow}`);
    for (const key of Object.keys(style)) if (!['paint', 'headlight', 'underglow'].includes(key)) throw new TypeError(`${where} has an unknown part ${key}`);
    for (const key of ['paint', 'headlight']) if (style[key] !== undefined && !COLOUR.test(style[key])) throw new TypeError(`${where}.${key} is a '#rrggbb' colour`);
    if (style.underglow !== undefined && style.underglow !== null && !COLOUR.test(style.underglow)) throw new TypeError(`${where}.underglow is a '#rrggbb' colour or null`);
    return style;
}

/**
 * The cars of the world under their ids. Registers the system `cars`, which gives each car its `car_id` as it
 * appears. Returns `{idOf(car), find(id), typeOf(car), lookOf(car), permanent(car), cars(), styleOf(id, type), restyle(id, style), valuesOf(style)}`;
 * `style` is the `car_style` record that says how a style becomes look values.
 */
export function cars({ engine, style = 'traffic:car_style' }) {
    const physics = engine.basement.physics, registry = engine.directory?.assets ?? physics.asset_library, byId = new Map(), ids = new WeakMap();
    const styling = registry.getResource(style);
    if (styling?.kind !== 'car_style') throw new TypeError(`cars: ${style} is not a car_style record`);
    const styles = new Map();   // car id -> its own {paint, headlight, underglow}
    /** The look values a style gives. */
    const valuesOf = ({ paint, headlight, underglow }) => ({
        ...(paint ? { paint, paint_hi: shade(paint, styling.shade.hi), paint_lo: shade(paint, -styling.shade.lo) } : {}),
        ...(headlight ? { headlight } : {}),
        ...(underglow !== undefined ? { underglow: underglow ?? '#000000', underglow_strength: underglow ? styling.underglow_strength : 0, underglow_glow: underglow ? styling.underglow_glow : 0 } : {})
    });
    const STYLED = ['paint', 'paint_hi', 'paint_lo', 'headlight', 'underglow', 'underglow_strength', 'underglow_glow'], before = new WeakMap();
    /** Puts the car's own style on it, over the values it was made with (kept, to put back if the style goes). */
    function dress(car, id) {
        const own = styles.get(id); if (!own) return;
        const look = car.get('look') ?? {}, values = look.values ?? {};
        if (!before.has(car)) before.set(car, Object.fromEntries(STYLED.filter(k => values[k] !== undefined).map(k => [k, values[k]])));
        car.set('look', { ...look, values: { ...values, ...valuesOf(own) } });
    }
    /** Takes a style off: the car's values as it was made. */
    function undress(car) {
        const was = before.get(car); if (!was) return;
        const look = car.get('look') ?? {};
        car.set('look', { ...look, values: { ...(look.values ?? {}), ...was } }); before.delete(car);
    }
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
        if (known !== car && (!known || known.destroyed)) { byId.set(id, car); dress(car, id); }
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
    engine.saves?.section('cars.styles', {
        capture: () => Object.fromEntries(styles),
        check: state => { if (!state || typeof state !== 'object' || Array.isArray(state)) throw new TypeError('cars.styles is {car id: style}'); for (const [id, s] of Object.entries(state)) readCarStyle(s, `cars.styles.${id}`); },
        restore: state => { styles.clear(); for (const [id, s] of Object.entries(state)) styles.set(id, { ...s }); for (const [id, car] of byId) if (!car.destroyed) { undress(car); dress(car, id); } },
        reset: () => { styles.clear(); for (const car of byId.values()) if (!car.destroyed) undress(car); }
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
        cars: () => [...byId.values()].filter(car => !car.destroyed),
        /**
         * The car's style `{paint, headlight, underglow}`: its own, over its type's (the live car's, else `type`'s, a
         * template id, for a car not on this map).
         */
        styleOf(id, type = null) {
            const car = find(id), values = car ? car.get('look')?.values ?? {} : type ? registry.resolveTemplate(type).look?.values ?? {} : {};
            const own = styles.get(id) ?? {};
            return { paint: own.paint ?? values.paint ?? null, headlight: own.headlight ?? values.headlight ?? null, underglow: own.underglow !== undefined ? own.underglow : values.underglow_strength > 0 ? values.underglow : null };
        },
        /** The look values a style `{paint, headlight, underglow}` gives a car (a screen's picture of it). */
        valuesOf: style => valuesOf(readCarStyle(style, 'valuesOf')),
        /** Gives the car with this id its own paint, headlights or underglow (any of them), kept by its id and saved. */
        restyle(id, style) {
            if (typeof id !== 'string' || !id) throw new TypeError('restyle: a car id');
            readCarStyle(style, 'restyle');
            styles.set(id, { ...(styles.get(id) ?? {}), ...style });
            const car = find(id); if (car) dress(car, id);
            return this.styleOf(id);
        }
    };
}
