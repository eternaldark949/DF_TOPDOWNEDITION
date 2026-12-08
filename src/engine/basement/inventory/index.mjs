// ===== LV0 BASEMENT =====
// INVENTORY: what someone carries, as counts of items from a catalog. An item is a record (`ITEM`): its name, a
// category, how many make a full stack (`stack`, null for no limit, so money is an item like any other), and the
// equipment slot it goes in, if any. An inventory holds counts by item id, the order things were first picked up,
// and what is equipped in each slot; it reads records through a lookup the game hands in (the registry's
// `getResource`), and its state is plain data for a save. It names no game and is never stepped.

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fail = (where, message) => { throw new TypeError(`${where}: ${message}`); };
const SLOT = /^[a-z][a-z0-9_]*$/;

/**
 * An item record's fields and their defaults.
 * - name: what it is called; description, icon: for screens.
 * - category: a word that sorts it (weapon, currency, consumable, key, ...).
 * - stack: the most one inventory holds (1 for a single thing; null for no limit, as money).
 * - slot: the equipment slot it goes in (weapon, head, ...), or null if it is never equipped.
 * - price: what it costs, or null; status: a status effect it gives when used, or null; tags: words to find it by.
 * Other fields (a weapon's stats, a look) belong to whatever system reads them and are kept as they are.
 */
export const ITEM = Object.freeze({ name: '', description: '', icon: '', category: 'misc', stack: 1, slot: null, price: null, status: null, tags: Object.freeze([]) });

/** An item record checked and filled in from the defaults. Fields the inventory does not read are kept. */
export function readItem(record, where = 'item') {
    if (!plain(record)) fail(where, 'is an item record {name, category, stack, slot, ...}');
    const { kind, ...fields } = record, out = { ...ITEM, ...fields };
    if (typeof out.name !== 'string' || !out.name) fail(where, 'name is text');
    for (const key of ['description', 'icon', 'category']) if (typeof out[key] !== 'string') fail(where, `${key} is text`);
    if (out.stack !== null && !(Number.isInteger(out.stack) && out.stack >= 1)) fail(where, 'stack is a whole number from 1, or null for no limit');
    if (out.slot !== null && !(typeof out.slot === 'string' && SLOT.test(out.slot))) fail(where, 'slot is a lowercase name or null');
    if (out.price !== null && !(Number.isFinite(out.price) && out.price >= 0)) fail(where, 'price is a number (>= 0) or null');
    if (out.status !== null && !(typeof out.status === 'string' && out.status)) fail(where, 'status is a status effect id or null');
    if (!Array.isArray(out.tags) || out.tags.some(t => typeof t !== 'string')) fail(where, 'tags is a list of words');
    return out;
}

/**
 * What someone carries. `items(id)` returns the item record for an id (or null for one the catalog lacks): pass the
 * registry's `id => registry.getResource(id)`.
 */
export class inventory {
    #items; #counts = new Map(); #equipped = new Map(); #listeners = new Set(); #records = new Map();

    constructor({ items } = {}) {
        if (typeof items !== 'function') fail('inventory', 'needs items(id), the lookup of item records');
        this.#items = items;
    }

    /** The item record for `id`, read once; throws for an id the catalog lacks. */
    item(id) {
        if (this.#records.has(id)) return this.#records.get(id);
        const record = typeof id === 'string' ? this.#items(id) : null;
        if (!record) fail('inventory', `unknown item ${id}`);
        const item = Object.freeze(readItem(record, id));
        this.#records.set(id, item);
        return item;
    }
    /** Whether the catalog has `id`. */
    knows(id) { try { this.item(id); return true; } catch { return false; } }

    /** How many of `id` it holds. */
    count(id) { return this.#counts.get(id) ?? 0; }
    /** Whether it holds at least `n` of `id`. */
    has(id, n = 1) { return this.count(id) >= n; }
    /** How many more of `id` fit (Infinity with no stack limit). */
    room(id) { const { stack } = this.item(id); return stack === null ? Infinity : stack - this.count(id); }

    /** Adds up to `n` of `id`, as many as fit. Returns how many were added. */
    add(id, n = 1) {
        whole(n, 'add');
        const added = Math.min(n, this.room(id)); if (added <= 0) return 0;
        this.#counts.set(id, this.count(id) + added);
        this.#emit({ id, change: added, count: this.count(id) });
        return added;
    }
    /** Takes `n` of `id` if it holds that many, else none. Returns whether it did. An item taken to 0 is unequipped. */
    remove(id, n = 1) {
        whole(n, 'remove'); this.item(id);
        if (!this.has(id, n)) return false;
        const left = this.count(id) - n;
        if (left) this.#counts.set(id, left); else { this.#counts.delete(id); for (const [slot, held] of this.#equipped) if (held === id) this.#equipped.delete(slot); }
        this.#emit({ id, change: -n, count: left });
        return true;
    }
    /** Takes `n` of `id` if it can (money spent on a price): the same as remove. */
    spend(id, n) { return this.remove(id, n); }

    /** Every item it holds, in the order first picked up: `[{id, count, item}]`. `category` narrows it. */
    entries({ category = null } = {}) {
        const out = [];
        for (const [id, count] of this.#counts) { const item = this.item(id); if (category === null || item.category === category) out.push({ id, count, item }); }
        return out;
    }

    /** Equips `id` in its item's slot (it must be held and have a slot). Returns the slot. */
    equip(id) {
        const { slot } = this.item(id);
        if (!slot) fail('equip', `${id} has no slot`);
        if (!this.has(id)) fail('equip', `${id} is not held`);
        if (this.#equipped.get(slot) !== id) { this.#equipped.set(slot, id); this.#emit({ id, slot, equipped: true }); }
        return slot;
    }
    /** Empties `slot`. Returns the id that was in it, or null. */
    unequip(slot) {
        const id = this.#equipped.get(slot) ?? null;
        if (id) { this.#equipped.delete(slot); this.#emit({ id, slot, equipped: false }); }
        return id;
    }
    /** The id equipped in `slot`, or null. */
    equipped(slot) { return this.#equipped.get(slot) ?? null; }
    /** Every slot in use: `{slot: id}`. */
    slots() { return Object.fromEntries(this.#equipped); }

    /** The inventory as plain data, for a save: `{items: [[id, count]], equipped: {slot: id}}`. */
    state() { return { items: [...this.#counts], equipped: this.slots() }; }
    /**
     * Throws unless `state` is an inventory this catalog can hold: known items, whole counts within their stacks,
     * and equipped items held in their own slots. Changes nothing.
     */
    check(state) {
        if (!plain(state) || !Array.isArray(state.items) || !plain(state.equipped ?? {})) fail('inventory', 'is {items: [[id, count]], equipped: {slot: id}}');
        const counts = new Map();
        for (const entry of state.items) {
            if (!Array.isArray(entry) || entry.length !== 2) fail('inventory', 'items is [[id, count]]');
            const [id, n] = entry;
            if (!this.knows(id)) fail('inventory', `unknown item ${id}`);
            const { stack } = this.item(id);
            if (!(Number.isInteger(n) && n >= 1) || (stack !== null && n > stack) || counts.has(id)) fail('inventory', `${id}: a count of ${n} does not fit`);
            counts.set(id, n);
        }
        for (const [slot, id] of Object.entries(state.equipped ?? {})) if (!counts.has(id) || this.item(id).slot !== slot) fail('inventory', `${slot}: ${id} is not held for that slot`);
        return state;
    }
    /** Puts back a saved `state()` (checked first), or empties it for null. */
    restore(state) {
        if (state !== null) this.check(state);
        this.#counts = new Map(state?.items ?? []); this.#equipped = new Map(Object.entries(state?.equipped ?? {}));
        this.#emit({ restored: true });
        return this;
    }
    /** Hears every change: `{id, change, count}`, `{id, slot, equipped}` or `{restored: true}`. Returns the call that stops listening. */
    on(event, fn) { if (event !== 'change' || typeof fn !== 'function') fail('inventory.on', "takes 'change' and a function"); this.#listeners.add(fn); return () => this.#listeners.delete(fn); }

    #emit(change) { for (const fn of [...this.#listeners]) fn(change, this); }
}

function whole(n, where) { if (!(Number.isInteger(n) && n >= 1)) fail(where, 'takes a whole number from 1'); }
