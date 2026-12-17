// A CAR SHOP: Torque Auto's paint, headlights and underglow for her car, as classic's auto shop sold them
// (engine/shops-menus.js), on the engine's UI. Everything it offers is a `car_shop` record (shops.json): the prices,
// the swatches, and the screen that shows it. The car is a car of `cars.mjs`, under its id; what she buys is that car's
// style (`cars.restyle`), kept by its id, put on it wherever it stands, and saved.
//
//   picking   the car's own paint and headlights as its type comes are offered first, then the record's swatches.
//             A swatch is free to try: the screen's car shows it at once. Each part changed from the car's own costs
//             its price; Apply pays for them all at once, if she has the money, and Revert puts the picks back.
//   screen    the record's `screen` is the UI screen (screens.json) that shows it. Opening it shows her car as it is
//             now; closing it drops what was not paid for. Its values are under `car_shop` (below), and it sends the
//             events `car_shop_pick` ({part, color}), `car_shop_apply` and `car_shop_revert`.

const PARTS = ['paint', 'headlight', 'underglow'];
const COLOUR = /^#[0-9a-f]{6}$/i;

/** Checks a `car_shop` record and returns it. */
export function readCarShop(record, where = 'car_shop') {
    if (!record || record.kind !== 'car_shop') throw new TypeError(`${where} is not a car_shop record`);
    for (const key of ['name', 'screen']) if (typeof record[key] !== 'string' || !record[key]) throw new TypeError(`${where}.${key} is text`);
    for (const part of PARTS) if (!(Number.isFinite(record.prices?.[part]) && record.prices[part] >= 0)) throw new TypeError(`${where}.prices.${part} is a price`);
    const colours = (list, name, none = false) => {
        if (!Array.isArray(list) || !list.length) throw new TypeError(`${where}.${name} is a list of colours`);
        for (const c of list) if (!(none && c === null) && !(typeof c === 'string' && COLOUR.test(c))) throw new TypeError(`${where}.${name} holds '#rrggbb' colours${none ? ' or null' : ''}`);
    };
    colours(record.paints, 'paints'); colours(record.headlights, 'headlights'); colours(record.underglows, 'underglows', true);
    for (const [type, list] of Object.entries(record.type_paints ?? {})) colours(list, `type_paints.${type}`);
    return record;
}

const same = (a, b) => (a ?? null) === (b ?? null) || (typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase());

/**
 * The car shop `shop` (a `car_shop` record id) on `engine`'s UI, for the car `car()` gives (`{id, type, name}`: her own),
 * paid from `wallet` (`{money, spend(n)}`: the player's state). `cars` is the world's cars (cars.mjs); `notify(words)`
 * says what happened. Returns `{open(), pick(part, color), apply(), revert(), state()}`.
 */
export function carShop({ engine, cars, wallet, car, shop = 'shops:torque_auto', notify = () => {} }) {
    const ui = engine.ui, record = readCarShop(engine.directory.assets.getResource(shop), shop);
    let was = null, picks = null, which = null, swatches = null;
    // (the car's own colours as its type comes are offered first, so a car can always go back to them)
    const own = part => { const v = which.type ? engine.directory.assets.resolveTemplate(which.type).look?.values?.[part] : null; return typeof v === 'string' ? [v] : []; };
    const unique = list => [...new Set(list.map(c => c.toLowerCase()))];
    const lists = { paint: () => unique([...own('paint'), ...(record.type_paints?.[which.type] ?? []), ...record.paints]), headlight: () => unique([...own('headlight'), ...record.headlights]), underglow: () => record.underglows };

    /** What is picked against what the car has: each changed part, and what they cost together. */
    function state() {
        const changed = PARTS.filter(part => !same(picks[part], was[part]));
        const cost = changed.reduce((sum, part) => sum + record.prices[part], 0);
        return { car: which, was: { ...was }, picks: { ...picks }, changed, cost, afford: wallet.money >= cost };
    }
    function show() {
        if (!ui) return;
        const s = state(), swatch = (part, color) => ({ part, color: color ?? '', none: color === null, on: same(color, picks[part]),
            swatch: color ?? 'transparent', glow: color && part !== 'paint' ? `0 0 7px ${color}` : 'none' });
        ui.setValue('car_shop', {
            name: record.name, car: which.name ?? which.id,
            paint: picks.paint ?? '#333333', headlight: picks.headlight ?? '#ffffff', underglow: picks.underglow ?? 'transparent', glowing: !!picks.underglow,
            underglow_shadow: picks.underglow ? `0 0 12px ${picks.underglow}, 0 0 22px ${picks.underglow}` : 'none',
            headlight_shadow: `0 0 9px ${picks.headlight ?? '#ffffff'}`,
            prices: { ...record.prices },
            paint_changed: s.changed.includes('paint'), headlight_changed: s.changed.includes('headlight'), underglow_changed: s.changed.includes('underglow'),
            changed: s.changed.length > 0, afford: s.afford,
            apply: `Apply ${s.changed.length} change${s.changed.length === 1 ? '' : 's'} · ${s.cost} PP`,
            hint: s.changed.length ? (s.afford ? '' : `Not enough PP: ${s.cost} needed.`) : 'Tap a colour to try it on.'
        });
        // (the swatches stay the same lists while the shop is open, marked in place, so the UI keeps them as they are)
        if (!swatches) swatches = Object.fromEntries(PARTS.map(part => [part, lists[part]().map(c => swatch(part, c))]));
        else for (const part of PARTS) for (const entry of swatches[part]) entry.on = same(entry.none ? null : entry.color, picks[part]);
        ui.setValue('car_shop.paints', swatches.paint); ui.setValue('car_shop.headlights', swatches.headlight); ui.setValue('car_shop.underglows', swatches.underglow);
    }
    /** Starts on her car as it is now. */
    function open() {
        which = car(); if (!which?.id) throw new TypeError('carShop: no car to work on');
        was = cars.styleOf(which.id, which.type); picks = { ...was }; swatches = null;
        show();
    }
    function pick(part, color) {
        if (!picks) open();
        if (!PARTS.includes(part)) throw new TypeError(`carShop: ${part} is paint, headlight or underglow`);
        const value = color === '' || color === null ? null : color;
        if (!lists[part]().some(c => same(c, value)) && !same(value, was[part])) throw new TypeError(`carShop: ${record.name} offers no ${part} ${color}`);
        picks[part] = value; show();
    }
    /** Pays for every changed part and puts them on the car. Returns whether it did. */
    function apply() {
        const s = state();
        if (!s.changed.length) return false;
        if (!s.afford || !wallet.spend(s.cost)) { notify(`NOT ENOUGH PERSONICS (${s.cost} PP NEEDED).`); show(); return false; }
        cars.restyle(which.id, Object.fromEntries(s.changed.map(part => [part, picks[part]])));
        was = { ...picks }; notify(`${record.name.toUpperCase()}: ${s.changed.length} CHANGE${s.changed.length === 1 ? '' : 'S'} · ${s.cost} PP`);
        show(); return true;
    }
    function revert() { if (!was) return; picks = { ...was }; show(); }

    if (ui) {
        ui.on('open', ({ screen }) => { if (screen === record.screen) open(); });
        ui.on('close', ({ screen }) => { if (screen === record.screen) { picks = was = swatches = null; } });
        ui.on('car_shop_pick', ({ data }) => pick(data?.part, data?.color));
        ui.on('car_shop_apply', apply);
        ui.on('car_shop_revert', revert);
    }
    return { open, pick, apply, revert, state, get screen() { return record.screen; } };
}
