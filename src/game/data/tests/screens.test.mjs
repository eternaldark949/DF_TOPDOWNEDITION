// ===== GAME DATA =====
// The screens fit the window they are given: their CSS sizes to the UI's root (cqw / cqh) and never to the browser's
// viewport (vw / vh), which on a phone outside fullscreen counts the space under the address and tool bars.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const folder = new URL('../libraries/', import.meta.url);
const libraries = readdirSync(folder).filter(f => f.endsWith('.json')).map(f => ({ file: f, data: JSON.parse(readFileSync(new URL(f, folder), 'utf8')) }));

test('no screen CSS measures the viewport (vw, vh, vmin, vmax) instead of the UI root', () => {
    const found = [];
    for (const { file, data } of libraries) for (const [id, resource] of Object.entries(data.resources ?? {})) {
        const css = [resource.css ?? []].flat().join('\n');
        for (const m of css.matchAll(/(?<![\w.-])\d*\.?\d+(?:[sld])?(?:vw|vh|vmin|vmax)\b/g)) found.push(`${file} ${id}: ${m[0]}`);
    }
    assert.deepEqual(found, []);
});

test('menus come in by a flow, so a new item takes its turn by itself: no item is timed by hand, and every menu page has one', () => {
    const timed = [], still = [], known = ['title'];   // (the main menu's title fades alone, before its list)
    const walk = (item, visit) => { visit(item); for (const child of [...(item.items ?? []), ...(item.template ? [item.template] : [])]) walk(child, visit); };
    for (const { data } of libraries) for (const [id, resource] of Object.entries(data.resources ?? {})) {
        if (!Array.isArray(resource.items) && !resource.animations) continue;
        let flows = 0;
        walk(resource, item => {
            const enter = item.animations?.enter;
            if (enter && (enter.stagger || enter.delay) && !known.includes(item.id)) timed.push(`${id} ${item.id ?? item.class ?? ''}`);
            if (item.flow) flows++;
        });
        if (/^(main|pause)(\.|$)/.test(resource.name ?? '') && !flows && resource.name !== 'pause.map') still.push(resource.name);   // (the map page is one drawing)
    }
    assert.deepEqual(timed, []); assert.deepEqual(still, []);
});
