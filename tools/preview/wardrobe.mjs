// The preview's wardrobe: the phone's NEU.ME app (src/game/data/libraries/screens.json, `phone.neume`) and the settings'
// pickers put the game's cosmetics on the walker while the game is paused, so the change shows at once.
// Everything it lists comes from the data: the tabs and their order from the cosmetics library's `cosmetic_tabs`,
// the pieces from its catalog. A piece is ready once every garment it wears is built (or it sets a look), so hair,
// hats and the rest show up here on their own as their garments arrive; a tab with nothing ready is left out.
// She owns the catalog's `default` pieces from the start and buys the rest at a store (store.mjs, Neural Systems as
// classic had it), which keeps them here through `keeper`; NEU.ME lists only what she owns, as classic's did. The
// settings' Preview Wardrobe tries anything on.
import { dyedValues } from '../../src/game/mechanics/dyer.mjs';

const COLOUR = /^(#|rgb|hsl)/;

// The Clothing Dyer's colours (dyer.mjs) are kept here per outfit and laid over its garments as she wears it;
// `companions` are the dyer's (a seam that follows its colour).
export function previewWardrobe({ registry, ui, person, own_look, saves = null, shop = 'Neural Systems', companions = [] }) {
    const catalog = registry.getResource('cosmetics:catalog').items, garments = new Set(registry.listResources({ kind: 'garment' }));
    const ready = item => item.held?.object === 'glass' || !!item.look || !!item.wear?.length && item.wear.every(({ garment }) => garments.has(garment));
    const tabs = registry.listResources({ kind: 'cosmetic_tabs' }).flatMap(id => registry.getResource(id).tabs);
    const pours = tabs.find(tab => tab.category === 'accessory')?.pours ?? {};
    let pour = 'champagne';
    const pieces = new Map(tabs.map(tab => [tab.category, Object.entries(catalog).filter(([, item]) => item.category === tab.category && ready(item)).map(([id]) => id)]));
    const shown = tabs.filter(tab => pieces.get(tab.category).length);
    const tabOf = new Map(tabs.map(tab => [tab.category, tab]));
    const worn = new Map(tabs.map(tab => [tab.category, []]));   // category → the ids worn, in the order put on
    const slotsOf = id => (catalog[id].wear ?? []).map(({ garment }) => registry.getResource(garment).slot);
    let applied = new Map(), skin = null, timer = null;
    const dyes = new Map();   // outfit → {key: hex}, from the Clothing Dyer
    let trial = null;         // {id, dyes}: colours the dyer shows on her before they are paid for
    const starting = () => Object.keys(catalog).filter(id => catalog[id].default);
    const owned = new Set(starting());
    const mine = category => pieces.get(category).filter(id => owned.has(id));

    /** The colour a card shows: the item's own `swatch`, its skin, or the first colours of what it wears, top over bottom. */
    function swatch(item) {
        if (item.swatch) return item.swatch;
        if (item.look?.skin) return item.look.skin;
        const colours = (item.wear ?? []).map(({ values = {} }) => Object.values(values).find(v => COLOUR.test(v))).filter(Boolean);
        if (colours.length > 1) return `linear-gradient(160deg, ${colours[0]} 0 46%, ${colours[1]} 54% 100%)`;
        return colours[0] ?? item.voice?.caption_color ?? '#555';
    }

    // The cards of the open tab, and the tabs' marks, kept as the same objects while only what is worn changes
    // (the screen reads them again each poll, so focus stays on the card that was pressed).
    const tabEntries = shown.map(tab => ({ category: tab.category, label: tab.label, on: false, worn: false }));
    function openTab(category) {
        const tab = tabOf.get(category) ?? shown[0]; if (!tab) return;
        const cards = (tab.none ? [{ id: '', category: tab.category, name: tab.none, swatch: 'transparent', on: false }] : [])
            .concat(mine(tab.category).map(id => ({ id, category: tab.category, name: catalog[id].name, swatch: swatch(catalog[id]), on: false })));
        if (tab.pours) {
            for (const card of cards) if (card.id) card.swatch = '#bfe8ff';
            for (const [id, drink] of Object.entries(pours))
                cards.push({ id, category: 'pour', name: drink.name, swatch: drink.liquid, on: false });
        }
        ui.setValue('wardrobe.cards', cards);
        ui.setValue('wardrobe.note', mine(tab.category).length ? tab.note ?? '' : `None owned yet. Find ${tab.label.toLowerCase()} at ${shop}.`);
        if (ui.getValue('wardrobe.tab') !== tab.category) ui.setValue('wardrobe.tab', tab.category);
        mark();
    }
    function mark() {
        const tab = ui.getValue('wardrobe.tab');
        for (const entry of tabEntries) { entry.on = entry.category === tab; entry.worn = worn.get(entry.category).length > 0; }
        for (const card of ui.getValue('wardrobe.cards') ?? []) card.on = card.category === 'pour' ? card.id === pour && worn.get('accessory').length > 0 : card.id ? worn.get(card.category).includes(card.id) : !worn.get(card.category).length;
        ui.setValue('wardrobe.look', shown.flatMap(tab => worn.get(tab.category).map(id => catalog[id].name)).join(' · ') || 'Her own look');
        // The settings' pickers read one piece per tab: wardrobe.<category>, 'none' for nothing.
        for (const tab of tabs) if (!tab.many) { const v = worn.get(tab.category)[0] ?? 'none'; if (ui.getValue('wardrobe.' + tab.category) !== v) ui.setValue('wardrobe.' + tab.category, v); }
    }

    /** Puts on or takes off what the tabs hold: each slot from the last tab (in the data's order) that fills it. */
    function apply() {
        const want = new Map(); let look = null;
        for (const tab of tabs) for (const id of worn.get(tab.category)) {
            const item = catalog[id];
            const dyed = { ...dyes.get(id), ...(trial?.id === id ? trial.dyes : {}) };
            for (const { garment, values: own = {} } of item.wear ?? []) {
                const values = dyedValues(own, dyed, companions);
                want.set(registry.getResource(garment).slot, { garment, values, key: garment + JSON.stringify(values) });
            }
            if (item.look) look = { ...look, ...item.look };
        }
        for (const slot of applied.keys()) if (!want.has(slot)) person.takeOff(slot);
        for (const [slot, w] of want) if (applied.get(slot)?.key !== w.key) person.wear(w.garment, { values: w.values });
        applied = want;
        const next = JSON.stringify(look);
        if (next !== skin) { person.setLook(look ?? own_look); skin = next; }
    }

    /** A card pressed: a one-piece tab swaps to it ('' is the tab's none); a many-piece tab puts it on or takes it off. */
    function wear(category, id) {
        const tab = tabOf.get(category); if (!tab) return;
        const list = worn.get(category);
        if (!id) list.length = 0;
        else if (!tab.many) list.splice(0, list.length, id);
        else if (list.includes(id)) list.splice(list.indexOf(id), 1);
        else {   // a second piece in the same slot (two pairs of tights) takes the first one's place
            const slots = new Set(slotsOf(id));
            worn.set(category, [...list.filter(other => !slotsOf(other).some(s => slots.has(s))), id]);
        }
        apply(); mark();
        ui.setValue('wardrobe.sequenced', false); ui.setValue('wardrobe.sequenced', true);
        clearTimeout(timer); timer = setTimeout(() => ui.setValue('wardrobe.sequenced', false), 1500);
    }

    /** Puts on what `kept` lists by category (a save's, or nothing for a new game). Pieces the data no longer has are skipped. */
    function dressIn(kept) {
        for (const tab of tabs) {
            const ids = (kept[tab.category] ?? []).filter(id => pieces.get(tab.category).includes(id));
            worn.set(tab.category, tab.many ? ids : ids.slice(0, 1));
        }
        apply(); mark();
    }
    // What she wears is kept in every save and taken off by New Game, as the rest of her state is.
    // What she owns and wears is kept in every save; New Game gives back only the starting pieces and takes them off.
    const ids = list => Array.isArray(list) && list.every(id => typeof id === 'string');
    saves?.section('player.wardrobe', {
        version: 2,
        migrations: { 1: worn_then => ({ owned: [...starting(), ...Object.values(worn_then ?? {}).flat()], worn: worn_then }) },   // before buying, all she wore was hers
        capture: () => ({ pour, owned: [...owned], worn: Object.fromEntries([...worn].map(([category, list]) => [category, [...list]])), dyes: Object.fromEntries(dyes) }),
        check: data => {
            if (!data || !ids(data.owned) || !data.worn || typeof data.worn !== 'object' || Array.isArray(data.worn) || !Object.values(data.worn).every(ids))
                throw new TypeError('player.wardrobe: is {owned: [catalog ids], worn: {category: [catalog ids]}}');
            if (data.dyes !== undefined && (!data.dyes || typeof data.dyes !== 'object' || !Object.values(data.dyes).every(d => d && typeof d === 'object' && Object.values(d).every(hex => /^#[0-9a-f]{6}$/i.test(hex)))))
                throw new TypeError('player.wardrobe: dyes is {outfit: {key: "#rrggbb"}}');
        },
        restore: data => {
            pour = Object.hasOwn(pours, data.pour) ? data.pour : 'champagne'; owned.clear(); for (const id of [...starting(), ...data.owned]) if (catalog[id]) owned.add(id);
            dyes.clear(); trial = null; for (const [id, d] of Object.entries(data.dyes ?? {})) if (catalog[id] && Object.keys(d).length) dyes.set(id, { ...d });
            dressIn(data.worn); openTab(ui.getValue('wardrobe.tab'));
        },
        reset: () => { pour = 'champagne'; owned.clear(); for (const id of starting()) owned.add(id); dyes.clear(); trial = null; dressIn({}); openTab(ui.getValue('wardrobe.tab')); }
    });

    ui.setValue('wardrobe', { available: true, tabs: tabEntries, cards: [], note: '', look: '', sequenced: false, tab: shown[0]?.category ?? '' });
    openTab(shown[0]?.category);
    ui.on('wardrobe_wear', ({ data }) => {
        if (data.category === 'pour' && Object.hasOwn(pours, data.id)) {
            pour = data.id;
            wear('accessory', worn.get('accessory')[0] ?? 'acc_glass');
        } else if (!data.id || owned.has(data.id)) wear(data.category, data.id);
    });   // NEU.ME wears only what she owns
    ui.on('set', ({ path, value }) => {
        if (path === 'wardrobe.tab' && !(ui.getValue('wardrobe.cards') ?? []).some(card => card.category === value)) openTab(value);
        // A settings picker: one piece of a one-piece tab.
        const category = path.startsWith('wardrobe.') && path.slice(9);
        if (tabOf.has(category) && !tabOf.get(category).many && value !== (worn.get(category)[0] ?? 'none')) wear(category, value === 'none' ? '' : value);
    });

    return {
        get drink() { return worn.get('accessory')?.length ? pours[pour] : null; },
        get mirrored() { return worn.get('accessory')?.[0] === 'acc_mirror_glass'; },
        // What the Clothing Dyer (dyer.mjs) asks of her clothes.
        /** The outfits she owns: `[{id, name, item}]`. */
        outfits: () => mine('outfit').map(id => ({ id, name: catalog[id].name, item: catalog[id] })),
        /** The outfit she wears, or null. */
        outfit: () => worn.get('outfit')?.[0] ?? null,
        /** Puts on the outfit `id`, one she owns. */
        wearOutfit(id) { if (owned.has(id) && catalog[id]?.category === 'outfit') wear('outfit', id); },
        /** The dyes on the outfit `id` (`{key: hex}`), or null. */
        dyes: id => dyes.get(id) ?? null,
        /** Dyes the outfit `id` (`{}` puts it back in its own colours). */
        setDyes(id, d) { if (Object.keys(d ?? {}).length) dyes.set(id, { ...d }); else dyes.delete(id); apply(); },
        /** Shows `d` on the outfit `id` before they are paid for; null stops. */
        tryOn(id, d) { trial = d ? { id, dyes: { ...d } } : null; apply(); },
        /** The settings picker's choices for a one-piece tab: its none, then each ready piece. */
        choices(category) { const tab = tabOf.get(category); return [{ value: 'none', text: tab?.none ?? 'None' }, ...(pieces.get(category) ?? []).map(id => ({ value: id, text: catalog[id].name }))]; },
        /** Whether she owns `id`. */
        owns: id => owned.has(id),
        /** The pieces she owns, in the catalog's order. */
        get owned() { return Object.keys(catalog).filter(id => owned.has(id)); },
        /**
         * What a store keeps her clothes in (store.mjs's keeper): each piece owned once; it sells the pieces ready to
         * wear and not crafted at home, and a piece bought goes on at once.
         */
        keeper: {
            once: true, kept: 'IT IS IN YOUR NEU.ME WARDROBE.',
            sells: id => !!catalog[id] && !catalog[id].crafted && ready(catalog[id]),
            count: id => owned.has(id) ? 1 : 0,
            owned: () => Object.fromEntries(Object.keys(catalog).filter(id => owned.has(id)).map(id => [id, 1])),
            add(id) {
                owned.add(id); wear(catalog[id].category, id);
                if (ui.getValue('wardrobe.tab') === catalog[id].category) openTab(catalog[id].category);
            }
        },
        /** A store's picture of a piece: its card's colours on a round swatch (an SVG data URL). */
        picture(id) {
            const item = catalog[id], paint = swatch(item), colours = paint.startsWith('linear-gradient') ? paint.match(/#[0-9a-f]{3,8}|rgba?\([^)]*\)/gi) ?? ['#555'] : [paint];
            const [a, b = a] = colours;
            const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><clipPath id="c"><circle cx="32" cy="32" r="27"/></clipPath><g clip-path="url(#c)"><rect width="64" height="64" fill="${a}"/><path d="M64 10 L64 64 L10 64 Z" fill="${b}"/></g><circle cx="32" cy="32" r="27" fill="none" stroke="#d8b46a" stroke-width="2.5"/></svg>`;
            return 'data:image/svg+xml,' + encodeURIComponent(svg);
        },
        /** The names of what is worn, by category. */
        get worn_names() { return Object.fromEntries([...worn].map(([k, v]) => [k, v.map(id => catalog[id].name)])); },
        /** What is worn, by category. */
        get worn() { return Object.fromEntries([...worn].map(([k, v]) => [k, [...v]])); }
    };
}
