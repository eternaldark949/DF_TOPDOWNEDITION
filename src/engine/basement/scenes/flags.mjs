// ===== LV0 BASEMENT =====
// STORY FLAGS: the named facts a story remembers ("met the client", "jobs done: 3"), kept in every save.
// A flag is a name and a plain value: true or false, a number or a short text. Scenes set and read them, and so may
// any game system; nothing here knows what a flag means.

const NAME = /^[a-z0-9_][a-z0-9_.:-]*$/;
const valueOk = value => typeof value === 'boolean' || typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));

/** Throws unless `name` is a flag's name: lowercase words with `_ . : -`. Returns it. */
export function flagName(name, where = 'flag') {
    if (typeof name !== 'string' || !NAME.test(name)) throw new TypeError(`${where}: a flag is named in lowercase (a-z 0-9 _ . : -), not ${JSON.stringify(name)}`);
    return name;
}

export class storyFlags {
    #values = new Map(); #listeners = new Set();

    /** The flag's value, or `fallback` (undefined) when it was never set. */
    get(name, fallback = undefined) { return this.#values.has(name) ? this.#values.get(name) : fallback; }
    /** Whether the flag holds a truthy value. */
    is(name) { return !!this.#values.get(name); }
    has(name) { return this.#values.has(name); }
    /** Sets one flag (`null` or `undefined` clears it). Tells every listener of a change. Returns the value. */
    set(name, value = true) {
        flagName(name);
        if (value === null || value === undefined) { if (this.#values.delete(name)) this.#tell(name, undefined); return undefined; }
        if (!valueOk(value)) throw new TypeError(`flag ${name}: a flag holds true or false, a number or a text`);
        if (this.#values.get(name) === value) return value;
        this.#values.set(name, value); this.#tell(name, value);
        return value;
    }
    /** Adds `amount` to a counting flag (unset counts as 0). Returns the new count. */
    add(name, amount = 1) {
        const now = this.#values.get(name) ?? 0;
        if (typeof now !== 'number' || typeof amount !== 'number') throw new TypeError(`flag ${name}: only a number can be added to`);
        return this.set(name, now + amount);
    }
    /** Every flag, as a plain object (a copy). */
    all() { return Object.fromEntries(this.#values); }
    get count() { return this.#values.size; }
    /** Puts back a set of flags from `all()` (a save), replacing every flag. */
    restore(values = {}) {
        if (!values || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('flags: restore takes an object of flags');
        for (const [name, value] of Object.entries(values)) { flagName(name, 'flags'); if (!valueOk(value)) throw new TypeError(`flag ${name}: not a flag's value`); }
        const before = this.all();
        this.#values = new Map(Object.entries(values));
        for (const name of new Set([...Object.keys(before), ...Object.keys(values)])) if (before[name] !== values[name]) this.#tell(name, values[name]);
    }
    clear() { this.restore({}); }
    /** `fn({name, value})` after each change; returns the call that stops it. */
    on(fn) { this.#listeners.add(fn); return () => this.#listeners.delete(fn); }
    #tell(name, value) { for (const fn of [...this.#listeners]) fn({ name, value }); }
}
