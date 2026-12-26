// ===== LV0 BASEMENT =====
// STATUS EFFECTS: timed changes to someone's properties, as data. A status effect is a record (`STATUS_EFFECT`): a
// name and label for screens, how long it lasts on the game clock, what a second application does (refresh, extend,
// stack or ignore), and modifiers that multiply or add to named properties ("speed" × 1.2). The system keeps which
// effects each holder has and how long each has left; `value(holder, property, base)` is a property with every
// modifier applied, so nothing is written over the holder's own value and an effect that ends leaves no trace.
// Holders are ids (an entity's id, a name), so the state is plain data for a save. The Lobby steps it.

const plain = v => !!v && typeof v === 'object' && !Array.isArray(v);
const fail = (where, message) => { throw new TypeError(`${where}: ${message}`); };
const STACKING = Object.freeze(['refresh', 'extend', 'stack', 'ignore']);

/**
 * A status effect record's fields and their defaults.
 * - name: what it is called; label: the words a screen shows while it holds (null shows nothing); color, icon: for screens.
 * - seconds: how long it lasts, in game seconds (null lasts until cleared).
 * - stacking: what applying it again does: refresh (its time starts over), extend (the time is added), stack (one
 *   more stack, up to max_stacks, each stack applying its modifiers again, and the time starts over), ignore.
 * - modifiers: [{property, multiply?, add?}]: each multiplies and then adds to the named property.
 * Other fields (the words when it ends, a sound) belong to whatever reads them and are kept as they are.
 */
export const STATUS_EFFECT = Object.freeze({ name: '', label: null, color: null, icon: '', seconds: null, stacking: 'refresh', max_stacks: 1, modifiers: Object.freeze([]) });

/** A status effect record checked and filled in from the defaults. Fields the system does not read are kept. */
export function readStatusEffect(record, where = 'status_effect') {
    if (!plain(record)) fail(where, 'is a status effect record {name, seconds, stacking, modifiers, ...}');
    const { kind, ...fields } = record, out = { ...STATUS_EFFECT, ...fields };
    if (typeof out.name !== 'string' || !out.name) fail(where, 'name is text');
    for (const key of ['label', 'color']) if (out[key] !== null && typeof out[key] !== 'string') fail(where, `${key} is text or null`);
    if (typeof out.icon !== 'string') fail(where, 'icon is text');
    if (out.seconds !== null && !(Number.isFinite(out.seconds) && out.seconds > 0)) fail(where, 'seconds is a length of time (> 0) or null until cleared');
    if (!STACKING.includes(out.stacking)) fail(where, `stacking is one of ${STACKING.join(', ')}`);
    if (!(Number.isInteger(out.max_stacks) && out.max_stacks >= 1)) fail(where, 'max_stacks is a whole number from 1');
    if (!Array.isArray(out.modifiers)) fail(where, 'modifiers is [{property, multiply?, add?}]');
    out.modifiers = out.modifiers.map((m, i) => {
        const at = `${where}.modifiers[${i}]`;
        if (!plain(m) || Object.keys(m).some(k => !['property', 'multiply', 'add'].includes(k))) fail(at, 'is {property, multiply?, add?}');
        if (typeof m.property !== 'string' || !m.property) fail(at, 'property is a name');
        for (const key of ['multiply', 'add']) if (m[key] !== undefined && !Number.isFinite(m[key])) fail(at, `${key} is a number`);
        return Object.freeze({ property: m.property, multiply: m.multiply ?? 1, add: m.add ?? 0 });
    });
    return out;
}

/**
 * The status effects of every holder. `effects(id)` returns the record for an effect id (pass the registry's
 * `id => registry.getResource(id)`). The Lobby steps it after physics: register it as a system.
 */
export class statusSystem {
    #effects; #records = new Map(); #held = new Map(); #listeners = new Map();

    constructor({ effects } = {}) {
        if (typeof effects !== 'function') fail('statusSystem', 'needs effects(id), the lookup of status effect records');
        this.#effects = effects;
    }

    /** The status effect record for `id`, read once; throws for an id the catalog lacks. */
    effect(id) {
        if (this.#records.has(id)) return this.#records.get(id);
        const record = typeof id === 'string' ? this.#effects(id) : null;
        if (!record) fail('status', `unknown status effect ${id}`);
        const effect = Object.freeze(readStatusEffect(record, id));
        this.#records.set(id, effect);
        return effect;
    }

    /**
     * Gives `holder` the effect `id`, as its record's `stacking` says. `seconds` overrides the record's length.
     * Returns the effect's entry `{id, stacks, left}` (left null while it lasts until cleared).
     */
    apply(holder, id, { seconds } = {}) {
        holderName(holder);
        const effect = this.effect(id), length = seconds === undefined ? effect.seconds : seconds;
        if (length !== null && !(Number.isFinite(length) && length > 0)) fail('apply', 'seconds is a length of time (> 0) or null');
        const list = this.#held.get(holder) ?? new Map(), now = list.get(id);
        if (!now) list.set(id, { id, stacks: 1, left: length });
        else if (effect.stacking === 'refresh') now.left = length;
        else if (effect.stacking === 'extend') now.left = now.left === null || length === null ? null : now.left + length;
        else if (effect.stacking === 'stack') { now.stacks = Math.min(effect.max_stacks, now.stacks + 1); now.left = length; }
        this.#held.set(holder, list);
        const entry = { ...list.get(id) };
        this.#emit('applied', { holder, ...entry });
        return entry;
    }
    /** Ends `holder`'s effect `id` (or every effect, without an id). Returns how many ended. */
    clear(holder, id = null) {
        const list = this.#held.get(holder); if (!list) return 0;
        const ids = id === null ? [...list.keys()] : list.has(id) ? [id] : [];
        for (const one of ids) { list.delete(one); this.#emit('cleared', { holder, id: one }); }
        if (!list.size) this.#held.delete(holder);
        return ids.length;
    }
    /** Whether `holder` has the effect `id`. */
    has(holder, id) { return !!this.#held.get(holder)?.has(id); }
    /** `holder`'s effects in the order given: `[{id, stacks, left, effect}]`. */
    active(holder) { return [...(this.#held.get(holder)?.values() ?? [])].map(e => ({ ...e, effect: this.effect(e.id) })); }
    /** `property` of `holder` with every modifier on it applied to `base`: all the multiplies, then all the adds, each per stack. */
    value(holder, property, base) {
        let k = 1, plus = 0;
        for (const { id, stacks } of this.#held.get(holder)?.values() ?? []) for (const m of this.effect(id).modifiers) {
            if (m.property !== property) continue;
            k *= m.multiply ** stacks; plus += m.add * stacks;
        }
        return base * k + plus;
    }

    /** Moves every timed effect `seconds` of play on; those that run out end (`expired`). */
    updateState(seconds) {
        if (!(Number.isFinite(seconds) && seconds >= 0)) throw new RangeError('Status effects step by seconds (>= 0)');
        for (const [holder, list] of [...this.#held]) {
            for (const entry of [...list.values()]) {
                if (entry.left === null) continue;
                entry.left -= seconds;
                if (entry.left <= 0) { list.delete(entry.id); this.#emit('expired', { holder, id: entry.id }); }
            }
            if (!list.size) this.#held.delete(holder);
        }
    }
    /** The Lobby's hook: registered as a system, it steps after physics with the game clock (and so pauses with it). */
    afterPhysics(context, seconds) { this.updateState(seconds); }

    /** `holder`'s effects as plain data, for a save: `[{id, stacks, left}]`. */
    state(holder) { return [...(this.#held.get(holder)?.values() ?? [])].map(e => ({ ...e })); }
    /** Throws unless `state` is a list of known effects with stacks and time this catalog allows. Changes nothing. */
    check(state) {
        if (!Array.isArray(state)) fail('status', 'is [{id, stacks, left}]');
        const seen = new Set();
        for (const entry of state) {
            if (!plain(entry) || seen.has(entry.id)) fail('status', 'is [{id, stacks, left}], each effect once');
            seen.add(entry.id);
            let effect; try { effect = this.effect(entry.id); } catch { fail('status', `unknown status effect ${entry.id}`); }
            if (!(Number.isInteger(entry.stacks) && entry.stacks >= 1 && entry.stacks <= effect.max_stacks)) fail('status', `${entry.id}: ${entry.stacks} stacks`);
            if (entry.left !== null && !(Number.isFinite(entry.left) && entry.left > 0)) fail('status', `${entry.id}: left is seconds (> 0) or null`);
        }
        return state;
    }
    /** Puts back `holder`'s saved `state()` (checked first), replacing what it had; an empty list clears it. */
    restore(holder, state) {
        holderName(holder); this.check(state);
        if (state.length) this.#held.set(holder, new Map(state.map(e => [e.id, { id: e.id, stacks: e.stacks, left: e.left }])));
        else this.#held.delete(holder);
        return this;
    }

    /** Hears `applied`, `expired` and `cleared` (`{holder, id, ...}`). Returns the call that stops listening. */
    on(event, fn) {
        if (!['applied', 'expired', 'cleared'].includes(event) || typeof fn !== 'function') fail('status.on', "takes 'applied', 'expired' or 'cleared' and a function");
        if (!this.#listeners.has(event)) this.#listeners.set(event, new Set());
        this.#listeners.get(event).add(fn);
        return () => this.#listeners.get(event).delete(fn);
    }

    #emit(event, payload) { for (const fn of [...(this.#listeners.get(event) ?? [])]) fn(payload, this); }
}

function holderName(holder) { if (typeof holder !== 'string' || !holder) fail('status', 'a holder is an id (text)'); }
