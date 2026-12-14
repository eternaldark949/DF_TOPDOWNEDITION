// STREET WEAR: what the city's people on foot wear, from data. A map's `street_wardrobe` resource
// (`<map>:street_wardrobe`, kind `street_wardrobe`) lists catalog ids from the cosmetics (`cosmetics:catalog`):
//
//   wardrobe  lists of catalog ids: each person wears one item of every list (an outfit, a head of hair, a skin).
//             An id twice in a list is picked twice as often.
//   extras    [{share, items}]: with chance `share` (0 to 1) a person also wears one of `items` (a hat, sunglasses).
//
// `streetLook(record, random)` picks one person's items; `dressPerson(person, ids, items)` puts them on a Penthouse
// humanoid (each item's `wear` garments, then its `look` values, as the dance floor does).

/** The record checked. Unknown fields are refused. */
export function readStreetWardrobe(record, where = 'street_wardrobe') {
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new TypeError(`${where} is {wardrobe, extras}`);
    for (const key of Object.keys(record)) if (!['kind', 'wardrobe', 'extras'].includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    const ids = list => Array.isArray(list) && list.length && list.every(id => typeof id === 'string' && id);
    const { wardrobe = [], extras = [] } = record;
    if (!Array.isArray(wardrobe) || !wardrobe.every(ids)) throw new TypeError(`${where}.wardrobe is lists of catalog ids`);
    if (!Array.isArray(extras) || !extras.every(e => e && Number.isFinite(e.share) && e.share >= 0 && e.share <= 1 && ids(e.items) && Object.keys(e).every(k => k === 'share' || k === 'items'))) throw new TypeError(`${where}.extras are [{share (0 to 1), items: catalog ids}]`);
    return { wardrobe, extras };
}
/** One person's catalog ids: one from each wardrobe list, and each extra that its share lets in. */
export function streetLook(record, random = Math.random) {
    const pick = list => list[Math.floor(random() * list.length) % list.length];
    const out = record.wardrobe.map(pick);
    for (const { share, items } of record.extras) if (random() < share) out.push(pick(items));
    return out;
}
/** Dresses `person` (a humanoid) in the catalog `items` named by `ids`; an id the catalog lacks is passed over. */
export function dressPerson(person, ids, items) {
    for (const id of ids) {
        const item = items[id]; if (!item) continue;
        for (const { garment, values = {} } of item.wear ?? []) person.wear(garment, { values });
        if (item.look) person.setLook(item.look);
    }
    return person;
}
