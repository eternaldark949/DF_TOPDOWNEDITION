// A STORE: a shop that sells things off its shelves by department, as Enni Cole sells furniture. Everything it offers
// is a `store` record (shops.json): its name, the UI screen that shows it, and its departments, each a list of
// offers `{object, name, price}` (`object` the catalog record sold, a furniture template). What she buys is hers:
// kept as a count per object (`home`, saved as the `home.furniture` section), for her home to place later.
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
        if (!Array.isArray(d.offers) || !d.offers.length) throw new TypeError(`${at}.offers is a list`);
        ids.add(d.id);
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
 * The store `shop` (a `store` record id) on `engine`'s UI, paid from `wallet` (`{money, spend(n)}`: the player's
 * state). `notify(words)` says what happened; `picture(object)`, when given, draws an offer for the screen (a data
 * URL). Returns `{open(), department(id), offers(), buy(object), owned(), owns(object), state()}`.
 */
export function store({ engine, wallet, shop = 'shops:enni_cole', notify = () => {}, picture = null }) {
    const ui = engine.ui, record = readStore(engine.directory.assets.getResource(shop), shop);
    const assets = engine.directory.assets;
    for (const d of record.departments) for (const o of d.offers) assets.resolveTemplate(o.object);   // (every offer is a real record)
    let owned = new Map(), now = record.departments[0].id, asking = null, open_ = false;
    const pictures = new Map();
    const pictureOf = object => { if (!picture) return ''; if (!pictures.has(object)) pictures.set(object, picture(object)); return pictures.get(object); };
    const offerOf = object => record.departments.flatMap(d => d.offers).find(o => o.object === object);

    engine.saves?.section('home.furniture', {
        capture: () => ({ owned: Object.fromEntries(owned) }),
        check: state => {
            if (!state || typeof state.owned !== 'object') throw new TypeError('home.furniture is {owned: {object: count}}');
            for (const [object, n] of Object.entries(state.owned)) if (!ID.test(object) || !(Number.isInteger(n) && n > 0)) throw new TypeError(`home.furniture: ${object} is owned a whole number of times`);
        },
        restore: state => { owned = new Map(Object.entries(state.owned)); show(); },
        reset: () => { owned = new Map(); show(); }
    });

    /** The department's offers: `{object, name, price, owned, picture, can, asking, button}`. */
    function offers(id = now) {
        const d = record.departments.find(dep => dep.id === id);
        return d.offers.map(o => ({ ...o, owned: owned.get(o.object) ?? 0, picture: pictureOf(o.object), can: wallet.money >= o.price, asking: asking === o.object,
            button: asking === o.object ? 'Sure?' : 'Buy', owned_text: owned.get(o.object) ? `Owned ×${owned.get(o.object)}` : '' }));
    }
    function state() { return { department: now, asking, owned: Object.fromEntries(owned) }; }
    function show() {
        if (!ui || !open_) return;
        const dep = record.departments.find(d => d.id === now);
        ui.setValue('store', {
            name: record.name, department: dep.name, eyebrow: record.name,
            departments: record.departments.map(d => ({ id: d.id, text: d.name, on: d.id === now })),
            hint: dep.hint ?? 'Tap Buy, then Sure? to pay. What you buy is kept for your home.',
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
        if (wallet.money < offer.price) { notify(`NOT ENOUGH PERSONICS (${offer.price} PP NEEDED).`); asking = null; show(); return null; }
        if (asking !== object) { asking = object; show(); return 'asking'; }
        asking = null;
        if (!wallet.spend(offer.price)) { show(); return null; }
        owned.set(object, (owned.get(object) ?? 0) + 1);
        notify(`BOUGHT: ${offer.name.toUpperCase()} · ${offer.price} PP. IT IS YOURS FOR YOUR HOME.`);
        show();
        return owned.get(object);
    }

    if (ui) {
        ui.on('open', ({ screen }) => { if (screen === record.screen) open(); });
        ui.on('close', ({ screen }) => { if (screen === record.screen) { open_ = false; asking = null; } });
        ui.on('store_department', ({ data }) => { if (open_) department(data?.id); });
        ui.on('store_buy', ({ data }) => { if (open_) buy(data?.object); });
    }
    return { open, department, offers, buy, state, owned: () => Object.fromEntries(owned), owns: object => owned.get(object) ?? 0, get screen() { return record.screen; } };
}
