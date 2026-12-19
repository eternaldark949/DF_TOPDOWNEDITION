// A STORE: a shop that sells things off its shelves by department, as Enni Cole sells furniture and Neural Systems
// sells clothes. Everything it offers is a `store` record (shops.json): its name, the UI screen that shows it, and its
// departments, each a list of offers `{object, name, price}` (`object` the record sold, a furniture template) or a
// `stock` `{catalog, category}` (every piece of that category in a catalog resource, at its own name and price, so a
// price is written once). What she buys is hers, kept by a `keeper`: by default a count per object (`home`, saved as
// the `home.furniture` section) for her home to place later; the wardrobe keeps clothes, each owned once.
//
//   screen      the record's `screen` (screens.json) shows it. Its values are under `store`: the name, the
//               departments as tabs, the department's offers (each with a picture when `picture` is given, its
//               price, how many she owns, and a Buy button) and a hint line. It sends `store_department` {id}
//               and `store_buy` {object}.
//   buying      Buy asks once ("Sure?") and buys on the second tap, if she has the money; she may own a piece
//               more than once. A tab change or a buy of another piece drops the question.
//   who opens   whoever's cast record `opens` the screen (Enni Cole: Concierge Lux), when talked to.

const ID = /^[a-z0-9_]+:[a-z0-9_]+$/;

/** Checks a `store` record and returns it. */
export function readStore(record, where = 'store') {
    if (!record || record.kind !== 'store') throw new TypeError(`${where} is not a store record`);
    for (const key of ['name', 'screen']) if (typeof record[key] !== 'string' || !record[key]) throw new TypeError(`${where}.${key} is text`);
    if (!Array.isArray(record.departments) || !record.departments.length) throw new TypeError(`${where}.departments is a list`);
    const ids = new Set(), objects = new Set();
    record.departments.forEach((d, i) => {
        const at = `${where}.departments[${i}]`;
        if (typeof d?.id !== 'string' || !d.id || ids.has(d.id)) throw new TypeError(`${at}.id is a name of its own`);
        if (typeof d.name !== 'string' || !d.name) throw new TypeError(`${at}.name is text`);
        ids.add(d.id);
        if (d.stock !== undefined) {
            if (d.offers !== undefined) throw new TypeError(`${at} has offers or a stock, not both`);
            if (!d.stock || !ID.test(d.stock.catalog) || typeof d.stock.category !== 'string' || !d.stock.category) throw new TypeError(`${at}.stock is {catalog: library:id, category}`);
            return;
        }
        if (!Array.isArray(d.offers) || !d.offers.length) throw new TypeError(`${at}.offers is a list`);
        d.offers.forEach((o, j) => {
            const there = `${at}.offers[${j}]`;
            if (typeof o?.object !== 'string' || !ID.test(o.object)) throw new TypeError(`${there}.object names a record (library:id)`);
            if (objects.has(o.object)) throw new TypeError(`${there}: ${o.object} is offered twice`);
            if (typeof o.name !== 'string' || !o.name) throw new TypeError(`${there}.name is text`);
            if (!(Number.isFinite(o.price) && o.price > 0)) throw new TypeError(`${there}.price is a price`);
            objects.add(o.object);
        });
    });
    return record;
}

/**
 * Her furniture, the default keeper: a count per object, kept in the save section `home.furniture`. `changed()` is
 * called after a load or a new game.
 */
function furnitureKeeper(engine, changed) {
    let owned = new Map();
    engine.saves?.section('home.furniture', {
        capture: () => ({ owned: Object.fromEntries(owned) }),
        check: state => {
            if (!state || typeof state.owned !== 'object') throw new TypeError('home.furniture is {owned: {object: count}}');
            for (const [object, n] of Object.entries(state.owned)) if (!ID.test(object) || !(Number.isInteger(n) && n > 0)) throw new TypeError(`home.furniture: ${object} is owned a whole number of times`);
        },
        restore: state => { owned = new Map(Object.entries(state.owned)); changed(); },
        reset: () => { owned = new Map(); changed(); }
    });
    return { once: false, kept: 'IT IS YOURS FOR YOUR HOME.', count: object => owned.get(object) ?? 0, add: object => owned.set(object, (owned.get(object) ?? 0) + 1), owned: () => Object.fromEntries(owned) };
}

/**
 * The store `shop` (a `store` record id) on `engine`'s UI, paid from `wallet` (`{money, spend(n)}`: the player's
 * state). `notify(words)` says what happened; `picture(object)`, when given, draws an offer for the screen (a data
 * URL). `keeper` keeps what she buys: `{count(object), add(object), once, kept, owned(), sells?(object)}` (`once`:
 * each is owned at most once; `kept`: the words after a buy; `sells`: whether a stock piece is offered), by default
 * her furniture. Returns `{open(), department(id), offers(), buy(object), owned(), owns(object), state()}`.
 */
export function store({ engine, wallet, shop = 'shops:enni_cole', notify = () => {}, picture = null, keeper = null }) {
    const ui = engine.ui, record = readStore(engine.directory.assets.getResource(shop), shop);
    const assets = engine.directory.assets;
    let now = record.departments[0].id, asking = null, open_ = false;
    const keep = keeper ?? furnitureKeeper(engine, () => show());
    // A stock department's offers: every piece of its category in the catalog that is for sale (a price above 0).
    const stocked = ({ catalog, category }) => Object.entries(assets.getResource(catalog).items ?? {})
        .filter(([id, item]) => item.category === category && item.price > 0 && (keep.sells?.(id) ?? true))
        .map(([id, item]) => ({ object: id, name: item.name, price: item.price }));
    const shelves = new Map(record.departments.map(d => [d.id, d.stock ? stocked(d.stock) : d.offers]));
    for (const d of record.departments) if (!d.stock) for (const o of d.offers) assets.resolveTemplate(o.object);   // (every offer is a real record)
    const pictures = new Map();
    const pictureOf = object => { if (!picture) return ''; if (!pictures.has(object)) pictures.set(object, picture(object)); return pictures.get(object); };
    const offerOf = object => [...shelves.values()].flat().find(o => o.object === object);

    /** The department's offers: `{object, name, price, owned, picture, can, asking, button}`. */
    function offers(id = now) {
        return shelves.get(id).map(o => {
            const n = keep.count(o.object), done = keep.once && n > 0;
            return { ...o, owned: n, picture: pictureOf(o.object), can: !done && wallet.money >= o.price, asking: asking === o.object,
                button: done ? 'Owned' : asking === o.object ? 'Sure?' : 'Buy', owned_text: !n ? '' : keep.once ? 'Owned' : `Owned ×${n}` };
        });
    }
    function state() { return { department: now, asking, owned: keep.owned() }; }
    function show() {
        if (!ui || !open_) return;
        const dep = record.departments.find(d => d.id === now);
        ui.setValue('store', {
            name: record.name, department: dep.name, eyebrow: record.name,
            departments: record.departments.map(d => ({ id: d.id, text: d.name, on: d.id === now })),
            hint: dep.hint ?? record.hint ?? 'Tap Buy, then Sure? to pay. What you buy is kept for your home.',
            offers: offers()
        });
    }
    function open() { open_ = true; asking = null; show(); }
    /** Shows the department `id`. */
    function department(id) {
        if (!record.departments.some(d => d.id === id)) throw new TypeError(`store: ${record.name} has no department ${id}`);
        now = id; asking = null; show();
    }
    /** Buys `object` on the second call in a row (the first asks). Returns the count she owns, 'asking', or null. */
    function buy(object) {
        const offer = offerOf(object);
        if (!offer) throw new TypeError(`store: ${record.name} sells no ${object}`);
        if (keep.once && keep.count(object)) { asking = null; show(); return null; }   // (hers already)
        if (wallet.money < offer.price) { notify(`NOT ENOUGH PERSONICS (${offer.price} PP NEEDED).`); asking = null; show(); return null; }
        if (asking !== object) { asking = object; show(); return 'asking'; }
        asking = null;
        if (!wallet.spend(offer.price)) { show(); return null; }
        keep.add(object);
        notify(`BOUGHT: ${offer.name.toUpperCase()} · ${offer.price} PP. ${keep.kept}`);
        show();
        return keep.count(object);
    }

    if (ui) {
        ui.on('open', ({ screen }) => { if (screen === record.screen) open(); });
        ui.on('close', ({ screen }) => { if (screen === record.screen) { open_ = false; asking = null; } });
        ui.on('store_department', ({ data }) => { if (open_) department(data?.id); });
        ui.on('store_buy', ({ data }) => { if (open_) buy(data?.object); });
    }
    return { open, department, offers, buy, state, owned: () => keep.owned(), owns: object => keep.count(object), get screen() { return record.screen; } };
}
