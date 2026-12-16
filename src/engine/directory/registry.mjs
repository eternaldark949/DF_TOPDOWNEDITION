// ===== LV2 DIRECTORY =====
// THE REGISTRY: the one place engine levels find data. Libraries are plain JSON packets
// {library_id, templates, resources}; every id is qualified as `library:local`. Templates `extend`
// one another and name resources by slot. A resource may `extends` another the same way, and anywhere
// in a template or resource an object `{use: <part id>, ...}` stands for that `part` resource with its
// own fields over it: what several records share is written once. Registering a library resolves it
// completely or not at all, and everything handed out is frozen. The Basement never imports this file: it receives a
// registry as an object (`new physicsSystem({ asset_library })`) and calls only resolveTemplate()
// and getResource() on it.
import { clone, freeze, plain } from './values.mjs';
import { readLengths } from '../basement/units/index.mjs';
function validateData(value) {
    if (Array.isArray(value)) { for (const entry of value) validateData(entry); return; }
    if (plain(value)) {
        for (const [key, entry] of Object.entries(value)) {
            if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new TypeError(`Unsafe asset key: ${key}`);
            validateData(entry);
        }
        return;
    }
    if (typeof value === 'object' && value !== null) throw new TypeError('Asset libraries contain plain JSON data only');
    if (value !== null && !['string', 'number', 'boolean'].includes(typeof value)) throw new TypeError('Asset libraries contain data only');
    if (typeof value === 'number' && !Number.isFinite(value)) throw new TypeError('Asset numbers must be finite');
}
// Each value is copied once: a base field the changes replace is never copied (an entity made from a big
// template paid for its whole template twice, or more where records nest, before this).
export function mergeDefinition(base, changes) {
    for (const key of Object.keys(changes)) if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new TypeError(`Unsafe asset key: ${key}`);
    const result = {};
    for (const [key, value] of Object.entries(base)) {
        if (!Object.hasOwn(changes, key)) result[key] = clone(value);
        else { const change = changes[key]; result[key] = plain(change) && plain(value) ? mergeDefinition(value, change) : clone(change); }
    }
    for (const [key, value] of Object.entries(changes)) if (!Object.hasOwn(base, key)) result[key] = clone(value);
    return result;
}
function identifier(value, name) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]+$/.test(value)) throw new TypeError(`Invalid ${name}: ${value}`);
    return value;
}
const qualified = (library, id) => id.includes(':') ? id : `${library}:${id}`;

/** Generic, immutable data definitions. A game's own libraries live in its data folder and are registered at boot. */
export class assetLibrary {
    #libraries = new Map(); #templates = new Map(); #resources = new Map();
    constructor({ libraries = [] } = {}) { for (const library of libraries) this.registerLibrary(library); }
    registerLibrary(definition) {
        validateData(definition); const library = readLengths(clone(definition));   // lengths written "3 m" or "24 cm" become world units here
        if (!plain(library) || !plain(library.templates ?? {}) || !plain(library.resources ?? {})) throw new TypeError('A library requires object definitions/resources');
        const id = identifier(library.library_id, 'library_id');
        if (this.#libraries.has(id)) throw new Error(`Library already registered: ${id}`);
        const templates = new Map(this.#templates), resources = new Map(this.#resources);
        const sources = new Map(Object.entries(library.resources ?? {})), resolving = new Set();
        // A resource: its parent's fields under its own (`extends`), every `use` inside it filled in.
        const resolveResource = (key, from) => {
            const full = qualified(id, key);
            if (resources.has(full)) return resources.get(full);
            const [owner, local] = full.split(':'), entry = owner === id ? sources.get(local) : undefined;
            if (entry === undefined) throw new Error(`Unknown resource ${full}${from ? ` in ${from}` : ''}`);
            identifier(local, 'resource_id');
            if (!plain(entry)) throw new TypeError(`Resource ${local} requires a kind`);
            if (resolving.has(full)) throw new Error(`Resource inheritance cycle: ${full}`);
            resolving.add(full);
            const { extends: parent, ...fields } = entry;
            if (parent !== undefined && typeof parent !== 'string') throw new TypeError(`Resource ${full}: extends names a resource`);
            const value = usingParts(parent ? mergeDefinition(resolveResource(parent, full), fields) : clone(fields), full);
            if (typeof value.kind !== 'string') throw new TypeError(`Resource ${local} requires a kind`);
            resolving.delete(full); resources.set(full, freeze(value)); return value;
        };
        // `{use: 'part_id', ...own}`: the part's fields (a `part` resource, its kind left out) with the object's own over them.
        const usingParts = (value, where) => {
            if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) value[i] = usingParts(value[i], where); return value; }
            if (!plain(value)) return value;
            for (const [key, entry] of Object.entries(value)) if (entry && typeof entry === 'object') value[key] = usingParts(entry, where);
            if (value.use === undefined) return value;
            if (typeof value.use !== 'string') throw new TypeError(`${where}: use names a part`);
            const part = resolveResource(value.use, where);
            if (part.kind !== 'part') throw new TypeError(`${where}: ${qualified(id, value.use)} is not a part`);
            const { use, ...own } = value, { kind, ...shared } = part;
            return mergeDefinition(shared, own);
        };
        for (const key of sources.keys()) resolveResource(key);
        const definitions = new Map(Object.entries(library.templates ?? {}));
        const resolveTemplate = key => {
            const full = qualified(id, key);
            if (templates.has(full)) return templates.get(full);
            const [owner, local] = full.split(':');
            const entry = owner === id ? definitions.get(local) : null;
            if (!entry || !plain(entry)) throw new Error(`Unknown parent template: ${full}`);
            if (resolving.has(full)) throw new Error(`Template inheritance cycle: ${full}`);
            identifier(local, 'template_id'); resolving.add(full);
            const { extends: parent, ...fields } = entry;
            const value = parent ? mergeDefinition(resolveTemplate(parent), usingParts(clone(fields), full)) : usingParts(clone(fields), full);
            if (typeof value.kind !== 'string') throw new TypeError(`Template ${full} requires a kind`);
            if (!plain(value.assets ?? {})) throw new TypeError(`Template ${full} assets must be an object`);
            for (const [slot, resource] of Object.entries(value.assets ?? {})) {
                if (typeof resource !== 'string') throw new TypeError(`Asset slot ${slot} requires a resource ID`);
                const ref = qualified(id, resource);
                if (!resources.has(ref)) throw new Error(`Unknown resource ${ref} in ${full}`);
                value.assets[slot] = ref;
            }
            resolving.delete(full); templates.set(full, freeze(value)); return templates.get(full);
        };
        for (const key of definitions.keys()) resolveTemplate(key);
        // Commit only after every parent/resource is resolved; failed libraries leave no partial entries.
        this.#templates = templates; this.#resources = resources; this.#libraries.set(id, definition);   // the caller's own packet: its resolved copy is `resources`, and a third copy of a city map is about 20 MiB
        return this;
    }
    hasTemplate(template_id) { return this.#templates.has(template_id); }
    getTemplate(template_id) {
        const value = this.#templates.get(template_id);
        if (!value) throw new Error(`Unknown entity template: ${template_id}`);
        return value;
    }
    resolveTemplate(template_id, overrides = {}) {
        const value = mergeDefinition(template_id ? this.getTemplate(template_id) : {}, overrides);
        if (!plain(value.assets ?? {})) throw new TypeError('Entity assets must be a slot-to-resource object');
        if (!plain(value.data ?? {})) throw new TypeError('Entity data must be an object');
        for (const id of Object.values(value.assets ?? {})) this.getResource(id);
        return value;
    }
    listTemplates({ kind } = {}) { return [...this.#templates].filter(([, value]) => !kind || value.kind === kind).map(([id]) => id); }
    getResource(resource_id) {
        const value = this.#resources.get(resource_id);
        if (!value) throw new Error(`Unknown asset resource: ${resource_id}`);
        return value;
    }
    listResources({ kind } = {}) { return [...this.#resources].filter(([, value]) => !kind || value.kind === kind).map(([id]) => id); }
    exportLibraries() { return [...this.#libraries.values()].map(library => readLengths(clone(library))); }
}
