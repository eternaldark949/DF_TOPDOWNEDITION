// One base per kind: what several records share is written once (a resource or template they extend, a `part` they
// `use`), and code reads what a thing is from its record, never from its name. Her Lady Blackmark missed the
// headlights every other car got because it was a copy made its own way; these checks keep that from happening to
// anything else.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../../../../', import.meta.url);
const folder = path => readdirSync(new URL(path, root)).filter(f => f.endsWith('.json') || f.endsWith('.mjs')).map(f => path + f);
const LIBRARIES = [...folder('src/game/data/libraries/'), ...folder('src/game/data/maps/')].filter(f => f.endsWith('.json'));
const text = path => readFileSync(new URL(path, root), 'utf8');
const libraries = LIBRARIES.map(path => ({ path, library: JSON.parse(text(path)) }));
const records = function* () {
    for (const { library } of libraries) for (const section of ['templates', 'resources']) for (const [id, record] of Object.entries(library[section] ?? {})) yield [`${library.library_id}:${id}`, record, section];
};

// A block this big (its JSON) found in two records is a copy. The smallest copy left in the data, Victoria's pink
// afro in the crew (crew.json) and the catalog's Cotton Candy wig (cosmetics.json), is 237: the crew's looks are moving
// to the people's cast.
const COPY = 240;

test('no block of data is copied from one record into another: a part both use holds it once', () => {
    const seen = new Map();
    const walk = (value, path, id) => {
        if (!value || typeof value !== 'object') return;
        if (path) {
            const json = JSON.stringify(value);
            if (json.length >= COPY) { const where = seen.get(json) ?? seen.set(json, new Map()).get(json); if (!where.has(id)) where.set(id, path); }
        }
        if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`, id));
        else for (const [k, v] of Object.entries(value)) walk(v, `${path}.${k}`, id);
    };
    for (const [id, record] of records()) walk(record, '', id);
    const copies = [...seen].filter(([, where]) => where.size > 1);
    // (report the biggest copy of each set of places, not every block inside it)
    const biggest = copies.filter(([json, where]) => !copies.some(([other, around]) => other.length > json.length && [...where].every(([id, path]) => around.has(id) && path.startsWith(around.get(id)))));
    assert.deepEqual(biggest.map(([json, where]) => `${json.length} bytes in ${[...where].map(([id, path]) => id + path).join(', ')}`), []);
});

test('no library names one id twice (JSON keeps the last silently, and edits to the others do nothing)', () => {
    // a small reader that sees every key, which JSON.parse does not
    const duplicates = source => {
        let i = 0; const out = [];
        const space = () => { while (/\s/.test(source[i])) i++; };
        const string = () => { const start = i++; while (source[i] !== '"') i += source[i] === '\\' ? 2 : 1; i++; return JSON.parse(source.slice(start, i)); };
        const value = path => {
            space();
            if (source[i] === '{') {
                i++; const keys = new Set(); space();
                if (source[i] === '}') { i++; return; }
                for (;;) { space(); const key = string(); if (keys.has(key)) out.push(`${path}.${key}`); keys.add(key); space(); i++; value(`${path}.${key}`); space(); if (source[i++] === '}') return; }
            }
            if (source[i] === '[') { i++; space(); if (source[i] === ']') { i++; return; } for (let n = 0; ; n++) { value(`${path}[${n}]`); space(); if (source[i++] === ']') return; } }
            if (source[i] === '"') { string(); return; }
            while (i < source.length && !/[,\]}\s]/.test(source[i])) i++;
        };
        value('');
        return out;
    };
    for (const path of LIBRARIES) assert.deepEqual(duplicates(text(path)), [], path);
});

test('every enemy of a brain but one extends another of that brain', () => {
    // (an enemy: a resource of kind enemy, or one extending an enemy; a screen or anything else that extends is not)
    const resources = new Map([...records()].filter(([, , section]) => section === 'resources'));
    const parentOf = (id, r) => r.extends.includes(':') ? r.extends : `${id.split(':')[0]}:${r.extends}`;
    const isEnemy = id => { const r = resources.get(id); return !!r && (r.kind === 'enemy' || !!r.extends && isEnemy(parentOf(id, r))); };
    const enemies = [...resources].filter(([id]) => isEnemy(id));
    const byId = new Map(enemies), brainOf = id => { const r = byId.get(id); return r.brain ?? brainOf(r.extends.includes(':') ? r.extends : `${id.split(':')[0]}:${r.extends}`); };
    const bases = new Map();
    for (const [id, record] of enemies) {
        if (record.kind !== 'enemy' && !record.extends) continue;
        const brain = brainOf(id);
        if (!record.extends) { assert.ok(!bases.has(brain), `${id} and ${bases.get(brain)} are both written whole: one should extend the other`); bases.set(brain, id); }
        else assert.equal(brainOf(record.extends.includes(':') ? record.extends : `${id.split(':')[0]}:${record.extends}`), brain, `${id} extends an enemy of its own brain`);
    }
});

test('every lamp\'s light is a shared part, never its own copy', () => {
    // (a lamp: a template in a light group, its own or its parent's)
    const templates = new Map([...records()].filter(([, , section]) => section === 'templates'));
    const grouped = id => { const r = templates.get(id); return !!r && (!!r.light_group || !!r.extends && grouped(r.extends.includes(':') ? r.extends : `${id.split(':')[0]}:${r.extends}`)); };
    let lamps = 0;
    for (const [id, record] of templates) if (grouped(id)) for (const [i, light] of (record.lights ?? []).entries()) { lamps++; assert.ok(light.use, `${id}.lights[${i}] uses a light part`); }
    assert.ok(lamps > 0, 'the city has lamps');
});

test('game code reads what a thing is from its record: no record id, map id or name prefix is compared in code', () => {
    const ids = new Set(libraries.map(({ library }) => library.library_id));
    const maps = new Set(libraries.filter(({ library }) => library.resources?.map?.kind === 'map').map(({ library }) => library.library_id));
    const code = [...folder('src/game/mechanics/'), ...folder('tools/preview/')].filter(f => f.endsWith('.mjs'));
    const found = [];
    for (const path of code) text(path).split('\n').forEach((line, n) => {
        const say = what => found.push(`${path}:${n + 1} ${what}`);
        for (const m of line.matchAll(/(?:===|!==|==|!=)\s*['"`]([a-z0-9_]+)(?::([a-z0-9_]*))?['"`]|['"`]([a-z0-9_]+)(?::([a-z0-9_]*))?['"`]\s*(?:===|!==|==|!=)/g)) {
            const [lib, local] = m[1] ? [m[1], m[2]] : [m[3], m[4]];
            if (local !== undefined && ids.has(lib)) say(`compares a record id (${lib}:${local})`);
            if (local === undefined && maps.has(lib)) say(`compares a map id (${lib})`);
        }
        for (const m of line.matchAll(/\.(?:startsWith|endsWith|includes)\(\s*['"`]([a-z0-9_]+):/g)) if (ids.has(m[1])) say(`matches a record id by its name (${m[1]}:)`);
    });
    assert.deepEqual(found, []);
});
