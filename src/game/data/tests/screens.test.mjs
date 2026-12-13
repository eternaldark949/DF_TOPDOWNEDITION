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
