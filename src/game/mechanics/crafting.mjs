// CRAFTING: the workbench in her apartment, after classic's crafting table (story/missions.js SCHEMATICS, engine/
// screens-ui.js renderCraftingScreen, craftSchematic). A `crafting` record (shops.json) is the bench: its name, the UI
// screen that shows it, the item it is paid in (scrap), its kinds (the screen's tabs, each in its colour) and its
// recipes. A recipe makes one thing, once:
//
//   item       an item she carries (an attachment, a weapon): it goes in her inventory
//   cosmetic   a wardrobe piece (the Mirrored Glass), by its id in the bench's `catalog`: she owns it, to wear from NEU.ME
//   flag       a story flag set (furniture for the apartment, the Clothing Dyer)
//
// `scrap` is its price; `requires` a wardrobe piece she must own first (the Crystal Glass for the Mirrored Glass);
// `unlock` `{flag, hint}` a story flag that must be set first (Golden Retribution: Lilitu beaten alone, `hint` says
// so on the card), and `announce(flag)` tells her the first time it is. `chips` are the card's short lines.
//
//   screen   its values are under `craft`: the name, her scrap, how many are made, how many attachments she wears,
//            the hint, the kinds as tabs and the kind's recipes (each with its status, cost and a Craft button). It
//            sends `craft_kind` {id} and `craft_make` {id}. Craft asks once ("Sure?") and makes it on the second tap.

const ID = /^[a-z0-9_]+:[a-z0-9_]+$/;
const PIECE = /^[a-z0-9_]+$/;   // a piece's id in the wardrobe's catalog
const GIVES = ['item', 'cosmetic', 'flag'];
const text = (value, where) => { if (typeof value !== 'string' || !value) throw new TypeError(`${where} is text`); return value; };

/** Checks a `crafting` record (`where` names it in errors) and returns it. */
export function readCrafting(record, where = 'crafting') {
    if (!record || record.kind !== 'crafting') throw new TypeError(`${where} is not a crafting record`);
    for (const key of ['name', 'screen', 'hint']) text(record[key], `${where}.${key}`);
    if (!ID.test(record.scrap ?? '')) throw new TypeError(`${where}.scrap names the item it is paid in`);
    if (!Array.isArray(record.kinds) || !record.kinds.length) throw new TypeError(`${where}.kinds is a list`);
    const kinds = new Set();
    record.kinds.forEach((k, i) => {
        const at = `${where}.kinds[${i}]`;
        for (const key of ['id', 'name', 'role', 'color']) text(k?.[key], `${at}.${key}`);
        if (kinds.has(k.id)) throw new TypeError(`${at}.id is a name of its own`);
        kinds.add(k.id);
    });
    if (!Array.isArray(record.recipes) || !record.recipes.length) throw new TypeError(`${where}.recipes is a list`);
    const ids = new Set();
    record.recipes.forEach((r, i) => {
        const at = `${where}.recipes[${i}]`;
        for (const key of ['id', 'name', 'icon', 'description']) text(r?.[key], `${at}.${key}`);
        if (ids.has(r.id)) throw new TypeError(`${at}.id is a name of its own`);
        ids.add(r.id);
        if (!kinds.has(r.kind)) throw new TypeError(`${at}.kind is one of the bench's kinds`);
        const gives = GIVES.filter(key => r[key] !== undefined);
        if (gives.length !== 1) throw new TypeError(`${at} makes one thing: an item, a cosmetic or a flag`);
        const good = gives[0] === 'flag' ? typeof r.flag === 'string' && r.flag : gives[0] === 'item' ? ID.test(r.item) : PIECE.test(r.cosmetic);
        if (!good) throw new TypeError(`${at}.${gives[0]} names what it makes`);
        if (r.cosmetic !== undefined && !ID.test(record.catalog ?? '')) throw new TypeError(`${where}.catalog names the wardrobe's catalog, for ${at}.cosmetic`);
        if (!(Number.isInteger(r.scrap) && r.scrap > 0)) throw new TypeError(`${at}.scrap is a whole price above 0`);
        if (r.requires !== undefined && !(PIECE.test(r.requires) && ID.test(record.catalog ?? ''))) throw new TypeError(`${at}.requires names a piece of the bench's catalog`);
        if (r.unlock !== undefined) { text(r.unlock?.flag, `${at}.unlock.flag`); text(r.unlock.hint, `${at}.unlock.hint`); }
        if (r.chips !== undefined && !(Array.isArray(r.chips) && r.chips.every(c => typeof c === 'string' && c))) throw new TypeError(`${at}.chips lists short lines`);
    });
    return record;
}

/**
 * The bench `bench` (a `crafting` record id) on `engine`'s UI. `player` is her state (player-state.mjs: `inventory`,
 * `attachments()`, `max_attachments`); `wardrobe` her clothes (`{count(id), add(id)}`: the wardrobe's keeper), for a
 * cosmetic; `flags` the story's flags (`get`, `set`), for a flag or an unlock; `notify(words)` says what happened.
 * Returns `{open(), kind(id), recipes(kind), owned(id), needs(id), craft(id), announce(flag), made(), state(), on('crafted', fn)}`.
 */
export function crafting({ engine, player, wardrobe = null, flags = engine.scenes?.flags ?? null, notify = () => {}, bench = 'shops:workbench' }) {
    const ui = engine.ui, record = readCrafting(engine.directory.assets.getResource(bench), bench);
    const bag = player.inventory, scrap = () => bag.count(record.scrap);
    let now = record.kinds[0].id, asking = null, open_ = false;
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const recipe = id => { const r = record.recipes.find(x => x.id === id); if (!r) throw new TypeError(`crafting: ${record.name} has no recipe ${id}`); return r; };
    for (const r of record.recipes) if (r.item) bag.item(r.item);   // (every item it makes is a real one)

    /** Whether `id`'s thing is hers already. */
    function owned(id) {
        const r = recipe(id);
        if (r.item) return bag.has(r.item);
        if (r.cosmetic) return (wardrobe?.count(r.cosmetic) ?? 0) > 0;
        return !!flags?.get(r.flag, false);
    }
    /** What `id` still needs first, as the card says it (its unlock's hint, or "the Crystal Glass"), or null. */
    function needs(id) {
        const r = recipe(id);
        if (r.unlock && !flags?.get(r.unlock.flag, false)) return r.unlock.hint;
        if (r.requires && !((wardrobe?.count(r.requires) ?? 0) > 0)) {
            let name = r.requires;
            try { name = engine.directory.assets.getResource(record.catalog).items?.[r.requires]?.name ?? name; } catch { /* (its id, then) */ }
            return `Needs the ${name}`;
        }
        return null;
    }
    /** The kind's recipes as the screen shows them. */
    function recipes(kind = now) {
        const color = record.kinds.find(k => k.id === kind).color;
        return record.recipes.filter(r => r.kind === kind).map(r => {
            const have = owned(r.id), need = needs(r.id), afford = scrap() >= r.scrap, role = record.kinds.find(k => k.id === r.kind).role;
            return { id: r.id, name: r.name, icon: r.icon, description: r.description, color, chips: [...(r.chips ?? [])], chips_text: (r.chips ?? []).join('  ·  '),
                status: have ? 'Crafted' : need ?? role, cost: r.scrap, cost_text: have ? '' : `${r.scrap} scrap`,
                state: have ? 'owned' : need || !afford ? 'short' : 'ready', owned: have, can: !have && !need && afford, asking: asking === r.id,
                button: have ? 'Crafted' : asking === r.id ? 'Sure?' : 'Craft' };
        });
    }
    const made = () => record.recipes.filter(r => owned(r.id)).length;
    function show() {
        if (!ui || !open_) return;
        const kind = record.kinds.find(k => k.id === now);
        ui.setValue('craft', {
            name: record.name, scrap: scrap(), scrap_text: `${scrap()} scrap`, made_text: `${made()} of ${record.recipes.length} crafted`,
            worn_text: `Attachments ${player.attachments().length} / ${player.max_attachments} worn`, hint: record.hint, kind: kind.name,
            kinds: record.kinds.map(k => ({ id: k.id, text: `${k.name} ${record.recipes.filter(r => r.kind === k.id && owned(r.id)).length}/${record.recipes.filter(r => r.kind === k.id).length}`, on: k.id === now })),
            recipes: recipes()
        });
    }
    function open() { open_ = true; asking = null; show(); }
    /** Shows the kind `id`. */
    function kind(id) {
        if (!record.kinds.some(k => k.id === id)) throw new TypeError(`crafting: ${record.name} has no kind ${id}`);
        now = id; asking = null; show();
    }
    /** Makes `id` on the second call in a row (the first asks). Returns true once made, 'asking', or null. */
    function craft(id) {
        const r = recipe(id);
        if (owned(id) || needs(id)) { asking = null; show(); return null; }
        if (scrap() < r.scrap) { notify(`NOT ENOUGH SCRAP (${r.scrap} NEEDED)`); asking = null; show(); return null; }
        if (asking !== id) { asking = id; show(); return 'asking'; }
        asking = null;
        if (r.item) {
            if (bag.room(r.item) < 1) { notify('INVENTORY FULL'); show(); return null; }   // (the scrap stays)
            bag.spend(record.scrap, r.scrap); bag.add(r.item);
        } else if (r.cosmetic) {
            if (!wardrobe) { show(); return null; }
            bag.spend(record.scrap, r.scrap); wardrobe.add(r.cosmetic);
        } else {
            if (!flags) { show(); return null; }
            bag.spend(record.scrap, r.scrap); flags.set(r.flag, true);
        }
        notify(`CRAFTED: ${r.name.toUpperCase()}`);
        show();
        emit('crafted', { recipe: r });
        return true;
    }
    /** A story `flag` changed (Lilitu beaten alone): the first time it unlocks a recipe, she is told. */
    function announce(flag) {
        for (const r of record.recipes) if (r.unlock?.flag === flag && Number(flags?.get(flag, 0)) === 1) notify(`SCHEMATIC UNLOCKED — ${r.name.toUpperCase()}`);
    }

    if (ui) {
        ui.on('open', ({ screen }) => { if (screen === record.screen) open(); });
        ui.on('close', ({ screen }) => { if (screen === record.screen) { open_ = false; asking = null; } });
        ui.on('craft_kind', ({ data }) => { if (open_) kind(data?.id); });
        ui.on('craft_make', ({ data }) => { if (open_ && data?.id) craft(data.id); });
        bag.on?.('change', () => show());
    }
    return { open, kind, recipes, owned, needs, craft, announce, made, state: () => ({ kind: now, asking }), get screen() { return record.screen; },
        /** Hears `crafted` (`{recipe}`) once a recipe is made. Returns the call that stops listening. */
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); } };
}
