// ===== LV0 BASEMENT =====
// SAVES: the game-wide save envelope. Any system keeps its part of the game in a named section (`capture` what to
// keep, `restore` it, `reset` it for a new game, and an optional `check` that refuses bad data before anything
// changes). A save is one envelope of every section, written to a slot in a storage the game hands in; a load reads
// the envelope, brings each section's data up to its version through its migrations, checks every section, and only
// then restores them all, so a bad save changes nothing. A new game resets every section. It names no game and
// holds no game state of its own; it does not advance itself, so nothing here is stepped.

const FORMAT = 'engine.save';
const NAME = /^[a-z][a-z0-9_.-]*$/;
const RESERVED = new Set(['__proto__', 'constructor', 'prototype']);
const plain = v => !!v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const fail = (where, message) => { throw new TypeError(`${where}: ${message}`); };
const copy = (value, where) => {
    let text;
    try { text = JSON.stringify(value); } catch (error) { fail(where, `is not JSON data (${error.message})`); }
    return text === undefined ? null : JSON.parse(text);
};
const slotName = slot => { if (typeof slot !== 'string' || !NAME.test(slot) || RESERVED.has(slot)) fail('slot', `"${slot}" is a lowercase name (a-z, 0-9, _ . -)`); return slot; };

/** A storage that keeps its text in memory: for tests, and for a game that keeps saves elsewhere. */
export function memoryStorage(initial = {}) {
    const store = new Map(Object.entries(initial));
    return {
        read: key => store.has(key) ? store.get(key) : null,
        write: (key, text) => { store.set(key, String(text)); },
        remove: key => { store.delete(key); },
        keys: () => [...store.keys()]
    };
}

/** A storage over a page's Web Storage (`localStorage`), handed in by the game: the Basement reads no page globals. */
export function webStorage(storage) {
    if (!storage || typeof storage.getItem !== 'function') fail('webStorage', 'takes a Web Storage object (localStorage)');
    return {
        read: key => storage.getItem(key),
        write: (key, text) => storage.setItem(key, String(text)),
        remove: key => storage.removeItem(key),
        keys: () => Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter(key => key !== null)
    };
}

/**
 * The save service. `storage` is `{read, write, remove, keys}` (see `memoryStorage` and `webStorage`); `prefix` keeps
 * this game's slots apart from anything else in that storage; `version` is the envelope's own version, for the game's
 * whole-save migrations (`migrations: {from: envelope => envelope}`), each taking a save of version `from` to `from + 1`.
 */
export class saveSystem {
    #storage; #prefix; #version; #migrations; #now; #sections = new Map(); #listeners = new Map();

    constructor({ storage = memoryStorage(), prefix = 'saves', version = 1, migrations = {}, now = () => Date.now() } = {}) {
        for (const call of ['read', 'write', 'remove', 'keys']) if (typeof storage?.[call] !== 'function') fail('saveSystem', `storage needs ${call}()`);
        if (typeof prefix !== 'string' || !prefix) fail('saveSystem', 'prefix is text');
        if (!Number.isInteger(version) || version < 1) fail('saveSystem', 'version is a whole number from 1');
        this.#storage = storage; this.#prefix = prefix; this.#version = version; this.#now = now;
        this.#migrations = readMigrations(migrations, 'saveSystem.migrations');
    }

    get version() { return this.#version; }
    /** The registered sections' names, in the order they restore. */
    get sections() { return [...this.#sections.keys()]; }

    /**
     * Keeps a part of the game in every save, under `name`. `capture()` returns its JSON data; `restore(data, save)`
     * puts it back; `reset()` sets it for a new game, and for a save made before the section existed; `check(data)`
     * throws to refuse bad data before any section changes. `version` and `migrations: {from: data => data}` bring an
     * older section's data up to date. `order` (default 0) sorts restoring: lower first. Returns the call that removes it.
     */
    section(name, { capture, restore, reset, check = null, version = 1, migrations = {}, order = 0 } = {}) {
        if (typeof name !== 'string' || !NAME.test(name) || RESERVED.has(name)) fail('section', `"${name}" is a lowercase name (a-z, 0-9, _ . -)`);
        if (this.#sections.has(name)) fail(`section ${name}`, 'is already kept');
        for (const [key, fn] of Object.entries({ capture, restore, reset })) if (typeof fn !== 'function') fail(`section ${name}`, `needs ${key}()`);
        if (check !== null && typeof check !== 'function') fail(`section ${name}`, 'check is a function or null');
        if (!Number.isInteger(version) || version < 1) fail(`section ${name}`, 'version is a whole number from 1');
        if (!Number.isFinite(order)) fail(`section ${name}`, 'order is a number');
        const entry = Object.freeze({ name, capture, restore, reset, check, version, order, migrations: readMigrations(migrations, `section ${name}.migrations`) });
        this.#sections.set(name, entry);
        this.#sections = new Map([...this.#sections].sort(([, a], [, b]) => a.order - b.order));
        return () => { if (this.#sections.get(name) === entry) this.#sections.delete(name); };
    }

    /** The whole game as one envelope, without writing it: `{format, version, saved_at, label, meta, sections}`. */
    capture({ label = '', meta = {} } = {}) {
        if (typeof label !== 'string') fail('save', 'label is text');
        if (!plain(meta)) fail('save', 'meta is a plain object');
        const sections = {};
        for (const { name, capture, version } of this.#sections.values()) sections[name] = { version, data: copy(capture(), `section ${name}`) };
        return { format: FORMAT, version: this.#version, saved_at: this.#now(), label, meta: copy(meta, 'meta'), sections };
    }

    /** Captures the game and writes it to `slot`. Returns the envelope. */
    save(slot, options = {}) {
        const key = this.#key(slotName(slot)), envelope = { ...this.capture(options), slot };
        this.#storage.write(key, JSON.stringify(envelope));
        this.#emit('saved', { slot, save: envelope });
        return envelope;
    }

    /** The save in `slot`, read, brought up to date and checked, without restoring it; null for an empty slot. */
    read(slot) {
        const text = this.#storage.read(this.#key(slotName(slot)));
        if (text === null || text === undefined) return null;
        let raw;
        try { raw = JSON.parse(text); } catch { fail(`save ${slot}`, 'is not JSON'); }
        return this.upgrade({ ...raw, slot });
    }

    /**
     * Brings an envelope up to date: its whole-save migrations, then each section's own. Throws on a save from a
     * newer version, a section newer than its system, or a missing migration step. Sections no system keeps are dropped.
     */
    upgrade(raw) {
        if (!plain(raw) || raw.format !== FORMAT || !plain(raw.sections)) fail('save', `is not an ${FORMAT} envelope`);
        let save = copy(raw, 'save'), version = Number.isInteger(save.version) ? save.version : 1;
        if (version > this.#version) fail('save', `is version ${version}, newer than this game's ${this.#version}`);
        for (; version < this.#version; version++) {
            const step = this.#migrations.get(version);
            if (!step) fail('save', `has no migration from version ${version}`);
            save = step(save) ?? save;
            if (!plain(save?.sections)) fail('save', `migration from version ${version} lost the sections`);
        }
        const sections = {};
        for (const [name, entry] of Object.entries(save.sections)) {
            const kept = this.#sections.get(name); if (!kept) continue;
            if (!plain(entry)) fail(`section ${name}`, 'is {version, data}');
            let at = Number.isInteger(entry.version) ? entry.version : 1, data = entry.data;
            if (at > kept.version) fail(`section ${name}`, `is version ${at}, newer than its system's ${kept.version}`);
            for (; at < kept.version; at++) {
                const step = kept.migrations.get(at);
                if (!step) fail(`section ${name}`, `has no migration from version ${at}`);
                const next = step(data); data = next === undefined ? data : next;
            }
            sections[name] = { version: kept.version, data };
        }
        return { ...save, version: this.#version, sections };
    }

    /**
     * Restores an envelope (from `read` or `capture`): every section's `check` runs first, and only if all pass is each
     * section restored, in order. A section the save lacks is reset. Returns the envelope.
     */
    restore(raw) {
        const save = this.upgrade(raw);
        for (const { name, check } of this.#sections.values()) if (check && name in save.sections) check(save.sections[name].data);
        for (const { name, restore, reset } of this.#sections.values()) {
            if (name in save.sections) restore(copy(save.sections[name].data, `section ${name}`), save);
            else reset();
        }
        this.#emit('loaded', { slot: save.slot ?? null, save });
        return save;
    }

    /** Reads `slot` and restores it. Returns the envelope, or null (changing nothing) when the slot is empty. */
    load(slot) {
        const save = this.read(slot);
        return save ? this.restore(save) : null;
    }

    /** Resets every section for a new game, in order. */
    newGame() {
        for (const { reset } of this.#sections.values()) reset();
        this.#emit('new_game', {});
    }

    /** Every slot written, newest first: `{slot, label, saved_at, meta}`. A slot that cannot be read is listed with `error`. */
    list() {
        const head = `${this.#prefix}:`, out = [];
        for (const key of this.#storage.keys()) {
            if (!key.startsWith(head)) continue;
            const slot = key.slice(head.length);
            try { const raw = JSON.parse(this.#storage.read(key)); out.push({ slot, label: String(raw?.label ?? ''), saved_at: Number(raw?.saved_at) || 0, meta: plain(raw?.meta) ? raw.meta : {} }); }
            catch (error) { out.push({ slot, label: '', saved_at: 0, meta: {}, error: error.message }); }
        }
        return out.sort((a, b) => b.saved_at - a.saved_at || a.slot.localeCompare(b.slot));
    }

    /** Whether `slot` holds a save. */
    has(slot) { const text = this.#storage.read(this.#key(slotName(slot))); return text !== null && text !== undefined; }

    /** Empties `slot`. */
    remove(slot) { this.#storage.remove(this.#key(slotName(slot))); this.#emit('removed', { slot }); }

    /** Hears `saved`, `loaded`, `new_game` and `removed`. Returns the call that stops listening. */
    on(event, fn) {
        if (typeof fn !== 'function') fail('on', 'takes a function');
        if (!this.#listeners.has(event)) this.#listeners.set(event, new Set());
        this.#listeners.get(event).add(fn);
        return () => this.#listeners.get(event)?.delete(fn);
    }

    #key(slot) { return `${this.#prefix}:${slot}`; }
    #emit(event, payload) { for (const fn of [...(this.#listeners.get(event) ?? [])]) fn(payload); }
}

function readMigrations(migrations, where) {
    if (!plain(migrations)) fail(where, 'is {from: data => data}');
    const out = new Map();
    for (const [from, fn] of Object.entries(migrations)) {
        const n = Number(from);
        if (!Number.isInteger(n) || n < 1 || typeof fn !== 'function') fail(where, `${from} is a version number with a function`);
        out.set(n, fn);
    }
    return out;
}
