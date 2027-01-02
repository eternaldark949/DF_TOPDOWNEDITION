// A CAR SHOP: Torque Auto's cars, paint, headlights and underglow, as classic's auto shop sold them
// (engine/shops-menus.js), on the engine's UI. Everything it offers is a `car_shop` record (shops.json): the prices,
// the swatches, the cars and the screen that shows it. Her cars are her garage's (garage.mjs), each a car of `cars.mjs`
// under its id; what she buys for one is that car's style (`cars.restyle`), kept by its id, put on it wherever it
// stands, and saved.
//
//   her cars  the screen's chips pick which of her cars is worked on (`car_shop_car` {id}); her first is picked first.
//   picking   the car's own paint and headlights as its type comes are offered first, then its brand's colours
//             (`car_brands`), then the record's swatches.
//             A swatch is free to try: the screen's car shows it at once. Each part changed from the car's own costs
//             its price; Apply pays for them all at once, if she has the money, and Revert puts the picks back.
//   screen    the record's `screen` is the UI screen (screens.json) that shows it. Opening it shows her car as it is
//             now; closing it drops what was not paid for. Its values are under `car_shop` (below), and it sends the
//             events `car_shop_pick` ({part, color}), `car_shop_apply` and `car_shop_revert`.
//   custom    the last swatch of each row (`+`) opens the colour picker on that part (`car_shop_pick` with color
//             'custom'): a shade square and a hue strip (UI pads), the colour as hex (typed too), the colours used
//             lately; "Use this colour" makes it the part's pick, priced as any other. Its values are under
//             `colour_picker`; it sends `colour_use` and `colour_cancel`, and is moved by its grip.
//   showroom  the record's `car_prices` (model id -> price) are the cars for sale, each drawn in its brand's first
//             paint. Buy (`car_shop_buy` {brand, model}) asks once ("Sure?") and buys on the second tap, if she has the
//             money and her garage a free bay; the car comes in its brand's colours. Sell (`car_shop_sell`) does the
//             same for the car picked (never her first), for its price times the record's `sell_rate`.
//   picture   with `picture(type, values)` (a data URL of the car drawn in those look values) the screen shows
//             the car itself, in what is picked, as `car_shop.picture`.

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
    for (const [model, price] of Object.entries(record.car_prices ?? {})) if (!(Number.isFinite(price) && price > 0)) throw new TypeError(`${where}.car_prices.${model} is a price`);
    if (record.car_prices && !(record.sell_rate >= 0 && record.sell_rate <= 1)) throw new TypeError(`${where}.sell_rate is a share from 0 to 1`);
    return record;
}

const same = (a, b) => (a ?? null) === (b ?? null) || (typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase());
const LABELS = { paint: 'Paint', headlight: 'Headlights', underglow: 'Underglow' }, RECENT = 6;

/** '#rrggbb' from hue (degrees), saturation and value (0 to 1), and back. */
export function hsvToHex(h, s, v) {
    const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return '#' + [f(5), f(3), f(1)].map(c => Math.round(c * 255).toString(16).padStart(2, '0')).join('');
}
export function hexToHsv(hex) {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, max ? d / max : 0, max];
}

/**
 * The car shop `shop` (a `car_shop` record id) on `engine`'s UI, for the cars of `garage` (garage.mjs), paid from and
 * into `wallet` (`{money, spend(n), earn(n)}`: the player's state). `cars` is the world's cars (cars.mjs);
 * `notify(words)` says what happened; `picture(type, values)`, when given, draws the cars for the screen. Returns
 * `{open(), choose(id), pick(part, color), custom(part), mix({hue, shade, hex}), useColour(), apply(), revert(),
 * tab(name), offers(), buy(brand, model), sell(), state()}`.
 */
export function carShop({ engine, cars, wallet, garage, shop = 'shops:torque_auto', notify = () => {}, picture = null }) {
    const ui = engine.ui, record = readCarShop(engine.directory.assets.getResource(shop), shop);
    let was = null, picks = null, which = null, swatches = null, mixing = null, drawn = null, chosen = null, tabNow = 'custom', asking = null;
    const recent = [], pictures = new Map();
    const brandOf = car => garage.brands()[car?.brand] ?? null;
    /** The colours a brand's cars come in, as a style. */
    const brandStyle = brand => ({ paint: brand.paints[0], headlight: brand.headlight, underglow: brand.underglow ?? null });
    const priceOf = car => record.car_prices?.[car.model] ?? 0;
    const sellPrice = car => Math.floor(priceOf(car) * (record.sell_rate ?? 0));
    // (the car's own colours as its type comes are offered first, so a car can always go back to them)
    const own = part => { const v = which.type ? engine.directory.assets.resolveTemplate(which.type).look?.values?.[part] : null; return typeof v === 'string' ? [v] : []; };
    const unique = list => [...new Set(list.map(c => c.toLowerCase()))];
    const brand = () => brandOf(which);
    const lists = { paint: () => unique([...own('paint'), ...(brand()?.paints ?? []), ...record.paints]), headlight: () => unique([...own('headlight'), ...(brand() ? [brand().headlight] : []), ...record.headlights]),
        underglow: () => [null, ...unique([...(brand()?.underglow ? [brand().underglow] : []), ...record.underglows.filter(Boolean)])] };
    const offered = (part, value) => lists[part]().some(c => same(c, value));

    /** What is picked against what the car has: each changed part, and what they cost together. */
    function state() {
        const changed = PARTS.filter(part => !same(picks[part], was[part]));
        const cost = changed.reduce((sum, part) => sum + record.prices[part], 0);
        return { car: which, was: { ...was }, picks: { ...picks }, changed, cost, afford: wallet.money >= cost, mixing: mixing && { ...mixing, colour: hsvToHex(mixing.h, mixing.s, mixing.v) } };
    }
    function showPicker() {
        if (!mixing) { ui.setValue('colour_picker.open', false); return; }
        const { part, h, s, v } = mixing, colour = hsvToHex(h, s, v), before = picks[part] ?? 'transparent';
        const values = { open: true, part: LABELS[part], colour, hex: colour.slice(1).toUpperCase(), was: before,
            hue: [h / 360, .5], shade: [s, 1 - v], hue_colour: hsvToHex(h, 1, 1), hue_at: `${(h / 360 * 100).toFixed(2)}%`,
            shade_x: `${(s * 100).toFixed(2)}%`, shade_y: `${((1 - v) * 100).toFixed(2)}%`, use: `Use this colour · ${record.prices[part]} PP`,
            recent: recent.map(c => ({ color: c })), has_recent: recent.length > 0 };
        for (const [k, value] of Object.entries(values)) ui.setValue(`colour_picker.${k}`, value);
    }
    function show() {
        if (!ui) return;
        const s = state(), swatch = (part, color) => ({ part, color: color ?? '', none: color === null, on: same(color, picks[part]), text: '',
            swatch: color ?? 'transparent', glow: color && part !== 'paint' ? `0 0 7px ${color}` : 'none' });
        const plus = part => { const mine = picks[part] && !offered(part, picks[part]) ? picks[part] : null;
            return { part, color: 'custom', none: false, on: !!mine, text: mine ? '' : '+', plus: true,
                swatch: mine ?? 'conic-gradient(from 0deg, #ff3b3b, #ffd23b, #4bff6a, #3bd8ff, #5b5bff, #ff3bd8, #ff3b3b)', glow: mine && part !== 'paint' ? `0 0 7px ${mine}` : 'none' }; };
        const owned = garage.owned();
        const key = picture && JSON.stringify([which.type, picks]);
        if (key && key !== drawn?.key) drawn = { key, url: picture(which.type, cars.valuesOf(Object.fromEntries(PARTS.filter(p => picks[p] !== undefined && (p === 'underglow' || picks[p])).map(p => [p, picks[p]])))) };
        ui.setValue('car_shop', {
            name: record.name, car: which.name ?? which.id, picture: drawn?.url ?? '', pictured: !!drawn?.url,
            paint: picks.paint ?? '#333333', headlight: picks.headlight ?? '#ffffff', underglow: picks.underglow ?? 'transparent', glowing: !!picks.underglow,
            underglow_shadow: picks.underglow ? `0 0 12px ${picks.underglow}, 0 0 22px ${picks.underglow}` : 'none',
            headlight_shadow: `0 0 9px ${picks.headlight ?? '#ffffff'}`,
            prices: { ...record.prices },
            paint_changed: s.changed.includes('paint'), headlight_changed: s.changed.includes('headlight'), underglow_changed: s.changed.includes('underglow'),
            changed: s.changed.length > 0, afford: s.afford,
            apply: `Apply ${s.changed.length} change${s.changed.length === 1 ? '' : 's'} · ${s.cost} PP`,
            hint: s.changed.length ? (s.afford ? '' : `Not enough PP: ${s.cost} needed.`) : 'Tap a colour to try it on.',
            tab_custom: tabNow === 'custom', tab_showroom: tabNow === 'showroom',
            cars: owned.map(car => ({ id: car.id, text: car.name, on: car.id === which.id })), switching: tabNow === 'custom' && owned.length > 1,
            can_sell: !which.first && priceOf(which) > 0, selling: asking === `sell:${which.id}`,
            sell: asking === `sell:${which.id}` ? `Sure? Sell · +${sellPrice(which)} PP` : `Sell · ${sellPrice(which)} PP`,
            room: garage.room ? `Room in the motor court for ${garage.room} more car${garage.room === 1 ? '' : 's'}.` : 'The motor court is full: sell a car to make room.',
            showroom: tabNow === 'showroom' ? offers().map(offer => { const key = `buy:${offer.brand_id}:${offer.model}`;
                return { ...offer, asking: asking === key, can: garage.room > 0 && wallet.money >= offer.price, button: asking === key ? 'Sure?' : 'Buy' }; }) : []
        });
        // (the swatches stay the same lists while the shop is open, marked in place, so the UI keeps them as they are)
        if (!swatches) swatches = Object.fromEntries(PARTS.map(part => [part, [...lists[part]().map(c => swatch(part, c)), plus(part)]]));
        else for (const part of PARTS) for (const entry of swatches[part]) if (entry.plus) Object.assign(entry, plus(part)); else entry.on = same(entry.none ? null : entry.color, picks[part]);
        ui.setValue('car_shop.paints', swatches.paint); ui.setValue('car_shop.headlights', swatches.headlight); ui.setValue('car_shop.underglows', swatches.underglow);
        showPicker();
    }
    /** Starts on her car (the one chosen, else her first) as it is now. */
    function open() {
        const owned = garage.owned();
        which = owned.find(car => car.id === chosen) ?? owned[0]; chosen = which.id;
        was = cars.styleOf(which.id, which.type); picks = { ...was }; swatches = null; mixing = null; asking = null;
        show();
    }
    /** Works on her car `id` instead (what was picked and not paid for is dropped). */
    function choose(id) { if (!garage.owned().some(car => car.id === id)) return false; chosen = id; open(); return true; }
    /** Shows the `custom` (her car's colours) or `showroom` (cars for sale) side. */
    function tab(name) { if (!picks) open(); if (name !== 'custom' && name !== 'showroom') throw new TypeError(`carShop: tab ${name} is custom or showroom`); tabNow = name; asking = null; mixing = null; show(); }
    /** The cars for sale: `{brand_id, brand, model, name, type, price, picture}`. */
    function offers() {
        const brands = garage.brands(), list = [];
        for (const [model, price] of Object.entries(record.car_prices ?? {})) for (const [brand_id, brand] of Object.entries(brands)) {
            const m = brand.models?.[model]; if (!m) continue;
            if (picture && !pictures.has(model)) pictures.set(model, picture(m.type, cars.valuesOf(brandStyle(brand))));
            list.push({ brand_id, brand: brand.name, model, name: m.name, type: m.type, price, picture: pictures.get(model) ?? '' });
        }
        return list;
    }
    /** Buys `brand`'s `model` on the second call in a row (the first asks). Returns the new car's entry, 'asking', or null. */
    function buy(brand, model) {
        if (!picks) open();
        const offer = offers().find(o => o.brand_id === brand && o.model === model); if (!offer) throw new TypeError(`carShop: ${record.name} sells no ${brand} ${model}`);
        const key = `buy:${brand}:${model}`;
        if (!garage.room) { notify('THE MOTOR COURT IS FULL.'); asking = null; show(); return null; }
        if (wallet.money < offer.price) { notify(`NOT ENOUGH PERSONICS (${offer.price} PP NEEDED).`); asking = null; show(); return null; }
        if (asking !== key) { asking = key; show(); return 'asking'; }
        asking = null;
        if (!wallet.spend(offer.price)) { show(); return null; }
        const car = garage.buy(brand, model);
        cars.restyle(car.id, brandStyle(garage.brands()[brand]));
        notify(`BOUGHT: ${car.name.toUpperCase()} · ${offer.price} PP. IT WAITS IN THE MOTOR COURT.`);
        chosen = car.id; tabNow = 'custom'; open();
        return car;
    }
    /** Sells the car picked (never her first) on the second call in a row (the first asks). Returns true, 'asking' or false. */
    function sell() {
        if (!picks) open();
        if (which.first || !(priceOf(which) > 0)) return false;
        const key = `sell:${which.id}`;
        if (asking !== key) { asking = key; show(); return 'asking'; }
        const money = sellPrice(which), name = which.name;
        asking = null; garage.sell(which.id); wallet.earn(money);
        notify(`SOLD: ${name.toUpperCase()} · +${money} PP`);
        chosen = null; open(); return true;
    }
    function pick(part, color) {
        if (!picks) open();
        asking = null;
        if (!PARTS.includes(part)) throw new TypeError(`carShop: ${part} is paint, headlight or underglow`);
        if (color === 'custom') return custom(part);
        const value = color === '' || color === null ? null : color;
        if (!offered(part, value) && !same(value, was[part]) && !same(value, picks[part])) throw new TypeError(`carShop: ${record.name} offers no ${part} ${color}`);
        picks[part] = value; mixing = null; show();
    }
    /** Opens the colour picker on `part`, at its pick (or white). */
    function custom(part) {
        if (!picks) open();
        if (!PARTS.includes(part)) throw new TypeError(`carShop: ${part} is paint, headlight or underglow`);
        const [h, s, v] = hexToHsv(picks[part] ?? '#ffffff'); mixing = { part, h, s, v }; show();
    }
    /** Moves the picker: `hue` [x, y] along the strip, `shade` [x, y] over the square, or `hex` typed ('c2186f'). */
    function mix({ hue, shade, hex } = {}) {
        if (!mixing) return;
        const k = v => Math.max(0, Math.min(1, v));
        if (hue) mixing.h = k(hue[0]) * 360 % 360;
        if (shade) { mixing.s = k(shade[0]); mixing.v = 1 - k(shade[1]); }
        if (typeof hex === 'string' && /^#?[0-9a-f]{6}$/i.test(hex.trim())) [mixing.h, mixing.s, mixing.v] = hexToHsv('#' + hex.trim().replace('#', '').toLowerCase());
        showPicker();
    }
    /** Makes the picker's colour its part's pick (paid for on Apply, as any pick), and closes it. */
    function useColour() {
        if (!mixing) return false;
        const colour = hsvToHex(mixing.h, mixing.s, mixing.v);
        picks[mixing.part] = colour;
        recent.splice(0, recent.length, ...[colour, ...recent.filter(c => c !== colour)].slice(0, RECENT));
        mixing = null; show(); return true;
    }
    function cancelColour() { mixing = null; if (ui) showPicker(); }
    /** Pays for every changed part and puts them on the car. Returns whether it did. */
    function apply() {
        const s = state();
        if (!s.changed.length) return false;
        if (!s.afford || !wallet.spend(s.cost)) { notify(`NOT ENOUGH PERSONICS (${s.cost} PP NEEDED).`); show(); return false; }
        cars.restyle(which.id, Object.fromEntries(s.changed.map(part => [part, picks[part]])));
        was = { ...picks }; notify(`${record.name.toUpperCase()}: ${s.changed.length} CHANGE${s.changed.length === 1 ? '' : 'S'} · ${s.cost} PP`);
        show(); return true;
    }
    function revert() { if (!was) return; picks = { ...was }; mixing = null; show(); }

    if (ui) {
        ui.setValue('colour_picker', { open: false });
        ui.on('open', ({ screen }) => { if (screen === record.screen) open(); });
        ui.on('close', ({ screen }) => { if (screen === record.screen) { picks = was = swatches = mixing = asking = null; tabNow = 'custom'; ui.setValue('colour_picker.open', false); } });
        ui.on('car_shop_car', ({ data }) => choose(data?.id));
        ui.on('car_shop_tab', ({ data }) => tab(data?.tab));
        ui.on('car_shop_buy', ({ data }) => buy(data?.brand, data?.model));
        ui.on('car_shop_sell', sell);
        ui.on('car_shop_pick', ({ data }) => pick(data?.part, data?.color));
        ui.on('car_shop_apply', apply);
        ui.on('car_shop_revert', revert);
        ui.on('colour_use', useColour);
        ui.on('colour_cancel', cancelColour);
        ui.on('colour_recent', ({ data }) => { if (data?.color) mix({ hex: data.color }); });
        ui.on('set', ({ path, value }) => {
            if (!mixing) return;
            if (path === 'colour_picker.hue_pad') mix({ hue: value });
            else if (path === 'colour_picker.shade_pad') mix({ shade: value });
            else if (path === 'colour_picker.hex_typed') mix({ hex: value });
        });
    }
    return { open, choose, pick, custom, mix, useColour, cancelColour, apply, revert, tab, offers, buy, sell, state, get screen() { return record.screen; } };
}
