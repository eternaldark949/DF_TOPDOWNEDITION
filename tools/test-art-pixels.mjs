// The art toolkit drawn by the real Canvas backend in Chromium, checked pixel by pixel.
// Run: node --test tools/test-art-pixels.mjs   (needs Playwright with Chromium; skips without it)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(fileURLToPath(import.meta.url), '../..');
let chromium = null; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {}

test('shapes, glows, shadows and the new blends draw as specified on a real canvas', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const pixels = await page.evaluate(async () => {
            const { canvasRenderer, artScene, roundRect, capsule, circle, rect, glow, groundShadow, shade } = await import('/src/engine/basement/rendering/index.mjs');
            const canvas = Object.assign(document.createElement('canvas'), { width: 120, height: 60 }), ctx = canvas.getContext('2d');
            const art = new artScene();
            art.outlined(roundRect(4, 4, 30, 20, 8), '#ff0000', '#00ff00', 2);
            art.fill(capsule([45, 14], [75, 14], 6), '#0000ff');
            art.enter({}, { blend: 'add' }); glow(art, 100, 14, 12, '255,255,0', 0); art.leave();
            groundShadow(art, 20, 45, 14, 6, { strength: 3 });
            art.fill(rect(50, 34, 20, 20), '#808080');
            art.enter({}, { blend: 'source-atop' }); art.fill([circle(70, 44, 8)], shade('#ffffff', 0)); art.leave();
            canvasRenderer.drawPackets(ctx, art.finish());
            const at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
            return { box: at(19, 14), corner: at(4, 4), edge: at(19, 4), capsule_mid: at(60, 14), capsule_end: at(80, 14), capsule_out: at(84, 14),
                glow_core: at(100, 14), glow_out: at(100, 28), shadow: at(20, 45), atop_inside: at(68, 44), atop_outside: at(75, 44) };
        });
        assert.deepEqual(pixels.box, [255, 0, 0, 255], 'the box is filled');
        assert.ok(pixels.corner[3] < 60, `the corner is rounded off (${pixels.corner})`);
        assert.ok(pixels.edge[1] > 150, `the outline is drawn (${pixels.edge})`);
        assert.deepEqual(pixels.capsule_mid, [0, 0, 255, 255]); assert.ok(pixels.capsule_end[2] > 200, 'the capsule has a round end past its point');
        assert.ok(pixels.capsule_out[3] < 10, 'and stops at its radius');
        assert.ok(pixels.glow_core[0] > 200 && pixels.glow_core[1] > 200 && pixels.glow_core[2] < 10, `the glow is bright at its core (${pixels.glow_core})`); assert.ok(pixels.glow_out[3] < 5, 'and gone past its radius');
        assert.ok(pixels.shadow[0] === 0 && pixels.shadow[3] > 100, `the shadow darkens (${pixels.shadow})`);
        assert.deepEqual(pixels.atop_inside, [255, 255, 255, 255], 'source-atop paints over what is there');
        assert.deepEqual(pixels.atop_outside, [0, 0, 0, 0], 'and nowhere else');
    } finally { await browser.close(); server.close(); }
});

test('the light layer cuts lights out of the dark, shadows them by polygon, adds their colour and lays over the scene', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const px = await page.evaluate(async () => {
            const { canvasRenderer, createLightLayer } = await import('/src/engine/basement/rendering/index.mjs');
            const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 100 }), ctx = canvas.getContext('2d');
            const layer = createLightLayer({ bounds: { left: 0, top: 0, right: 200, bottom: 100 }, tint: 'rgb(0,0,40)', areas: [{ rects: [{ x: 150, y: 0, w: 50, h: 20 }], cut: 0.5 }],
                lights: [{ position: [50, 50], radius: 40, inner_radius: 10, polygon: [[50, 50], [90, 10], [90, 90]], color: '#ff0000', glow: 0.5, glow_stops: [[0, '#ff0000'], [1, 'rgba(0,0,0,0)']] },
                    { shape: 'area', position: [150, 70], size: [60, 20], round: 10, intensity: 1 }] });
            const at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
            canvasRenderer.drawPackets(ctx, layer);
            const raw = { far: at(5, 95), lit: at(55, 50), shadowed: at(40, 50), glow_in_shadow: at(40, 50)[0], area: at(150, 70), area_edge: at(150, 79), thinned: at(175, 10) };
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, 200, 100); ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 200, 100);
            canvasRenderer.drawLayer(ctx, layer, { opacity: 0.5 });
            return { ...raw, composite_far: at(5, 95) };
        });
        assert.deepEqual(px.far, [0, 0, 40, 255], 'the dark covers the bounds');
        assert.ok(px.lit[3] < 130 && px.lit[0] > 100 && px.lit[2] < 10, `the light cuts the dark and adds its colour (${px.lit})`);
        assert.ok(px.shadowed[3] > 200, `outside the polygon the dark stays (${px.shadowed})`);
        assert.ok(px.area[3] < 20, `an area light cuts its middle (${px.area})`); assert.ok(px.area_edge[3] > 100, `and fades at its edge (${px.area_edge})`);
        assert.ok(Math.abs(px.thinned[3] - 128) < 3, `an area thins the dark by its cut (${px.thinned})`);
        assert.ok(Math.abs(px.composite_far[0] - 128) < 3 && Math.abs(px.composite_far[2] - 147) < 3, `the layer lays over the scene at its opacity (${px.composite_far})`);
    } finally { await browser.close(); server.close(); }
});

test('a light layer split into still pictures and live lights draws the same layer, at any zoom', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const result = await page.evaluate(async () => {
            const { canvasRenderer, pictureCache, createLightLayer, createLightLayerParts } = await import('/src/engine/basement/rendering/index.mjs');
            const extent = { left: 0, top: 0, right: 200, bottom: 100 }, tint = 'rgb(20,8,40)', areas = [{ rects: [{ x: 150, y: 0, w: 50, h: 20 }], cut: 0.4 }];
            const lights = [{ still: true, position: [50, 50], radius: 40, inner_radius: 10, polygon: [[50, 50], [90, 10], [90, 90]], color: '#ff8800', glow: 0.5 },
                { still: true, shape: 'area', position: [150, 70], size: [60, 20], round: 10, intensity: .8, color: '#88ccff', glow: .3 },
                { position: [100, 40], radius: 30, intensity: .7, color: '#ffffff', glow: .4 }];   // (the live one: a flickering candle)
            const pictures = new pictureCache({ densities: [1, 2] }), worst = [], tile_worst = [];
            for (const [zoom, ox, oy] of [[1, 0, 0], [2, -60, -30]]) {
                const draw = packets => { const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 100 }), ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#c0c0c0'; ctx.fillRect(0, 0, 200, 100); ctx.setTransform(zoom, 0, 0, zoom, ox, oy);
                    canvasRenderer.drawLayer(ctx, packets, { opacity: .9, pictures }); return ctx.getImageData(0, 0, 200, 100).data; };
                const whole = draw(createLightLayer({ bounds: extent, tint, areas, lights })), split = draw(createLightLayerParts({ extent, tint, areas, lights })), tiled = draw(createLightLayerParts({ extent, tint, areas, lights, tile_size: 64 })), halfStill = draw(createLightLayerParts({ extent, tint, areas, tile_size: 64, lights: lights.map((l, i) => i ? l : { ...l, still: 'glow' }) }));
                let max = 0, tiles = 0; for (let i = 0; i < whole.length; i++) { max = Math.max(max, Math.abs(whole[i] - split[i])); tiles = Math.max(tiles, Math.abs(whole[i] - tiled[i]), Math.abs(whole[i] - halfStill[i])); } worst.push(max); tile_worst.push(tiles);
            }
            const parts = createLightLayerParts({ extent, tint, areas, lights }), again = createLightLayerParts({ extent, tint, areas, lights: lights.map(l => l.still ? l : { ...l, intensity: .2 }) });
            const moved = createLightLayerParts({ extent, tint, areas, lights: lights.map((l, i) => i ? l : { ...l, position: [52, 50] }) });
            const keys = p => p.filter(e => e.picture).map(e => e.picture.key);
            const tileKeys = p => keys(p).filter(k => !k.includes(':stamp:'));   // (the live light's own stamps are not tiles)
            const tiled = createLightLayerParts({ extent, tint, areas, lights, tile_size: 64 }), view = createLightLayerParts({ extent, tint, areas, lights, tile_size: 64, view: { left: 0, top: 0, right: 60, bottom: 60 } });
            const nudged = createLightLayerParts({ extent, tint, areas, tile_size: 64, lights: lights.map((l, i) => i === 1 ? { ...l, position: [151, 70] } : l) });
            const kept = tileKeys(nudged).filter(k => tileKeys(tiled).includes(k)).length;
            const dimmed = createLightLayerParts({ extent, tint, lights, tile_size: 64, areas: [{ ...areas[0], cut: .2 }] });
            const area_repaints = tileKeys(dimmed).filter(k => k.endsWith(':dark') && !tileKeys(tiled).includes(k)).length;
            return { area_repaints, worst, tile_worst, tiles: tileKeys(tiled).filter(k => k.endsWith(':dark')).length, view: tileKeys(view).filter(k => k.endsWith(':dark')).length, kept, pictures: keys(parts).length, live_only: keys(again).join() === keys(parts).join(), moved: tileKeys(moved).every((k, i) => k !== tileKeys(parts)[i]) };
        });
        assert.equal(result.pictures, 4, 'the still lights become two pictures (the dark with their cuts, and their colour), and the live one, with no shadow, its own cut and colour stamps');
        assert.ok(result.worst.every(d => d <= 3), `the split layer matches the whole one within rounding (${result.worst})`);
        assert.ok(result.tile_worst.every(d => d <= 3), `tiled, and with a lamp cutting live over its baked colour, it matches too, with no seams (${result.tile_worst})`);
        assert.equal(result.tiles, 7, 'a 200 × 100 extent is eight 64 px tiles, and those something cuts (all but one) hold a picture: the dark itself is one plain fill'); assert.equal(result.view, 1, 'and a view in one tile asks for that one');
        assert.ok(result.kept >= 3, `a strip light moving repaints only the tiles it reaches (${result.kept} kept)`);
        assert.equal(result.area_repaints, 2, 'an area thinning the dark is baked into the tiles it covers, and changing it repaints just those');
        assert.ok(result.live_only, 'a live light changing keeps the pictures');
        assert.ok(result.moved, 'a still light moving repaints them');
    } finally { await browser.close(); server.close(); }
});

test('turned strips, beams and stamped lights draw the same as the whole layer, and one stamp serves every copy', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const result = await page.evaluate(async () => {
            const { canvasRenderer, pictureCache, createLightLayer, createLightLayerParts } = await import('/src/engine/basement/rendering/index.mjs');
            const extent = { left: 0, top: 0, right: 200, bottom: 100 }, tint = 'rgb(20,8,40)';
            const lights = [{ position: [40, 50], radius: 35, inner_radius: 5, polygon: [[40, 50], [75, 20], [75, 85], [20, 80]], intensity: .6, color: '#ff8800', glow: .5 },
                { shape: 'area', position: [110, 30], size: [70, 6], rotation: .5, intensity: .9, color: '#ff3300', glow: .4 },
                { shape: 'beam', position: [120, 70], rotation: -.2, length: 70, width: 25, near_width: 6, intensity: .8, color: '#ffffdd', glow: .3, polygon: [[100, 75], [195, 40], [195, 99], [130, 99]] },
                { position: [170, 20], radius: 15, intensity: .5, color: '#00ffcc', glow: .6 }, { position: [185, 80], radius: 15, intensity: .3, color: '#00ffcc', glow: .2 }];
            const pictures = new pictureCache({ densities: [1, 2] }), worst = [];
            for (const [zoom, ox, oy] of [[1, 0, 0], [2, -60, -30]]) {
                const draw = packets => { const canvas = Object.assign(document.createElement('canvas'), { width: 200, height: 100 }), ctx = canvas.getContext('2d');
                    ctx.fillStyle = '#c0c0c0'; ctx.fillRect(0, 0, 200, 100); ctx.setTransform(zoom, 0, 0, zoom, ox, oy);
                    canvasRenderer.drawLayer(ctx, packets, { opacity: .9, pictures }); return ctx.getImageData(0, 0, 200, 100).data; };
                const whole = draw(createLightLayer({ bounds: extent, tint, lights })), stamped = draw(createLightLayerParts({ extent, tint, lights: lights.map(l => ({ ...l, still: 'stamp' })) }));
                // (a turned picture resamples a hard edge, so its edge pixels may differ: count the pixels that do, and the mean)
                let off = 0, sum = 0; for (let i = 0; i < whole.length; i++) { const d = Math.abs(whole[i] - stamped[i]); sum += d; if (d > 8) off++; }
                worst.push({ off: off / whole.length, mean: sum / whole.length });
            }
            const keys = createLightLayerParts({ extent, tint, lights: lights.map(l => ({ ...l, still: 'stamp' })) }).filter(e => e.picture).map(e => e.picture.key);
            return { worst, shared: keys.filter(k => k.endsWith(':glow')).length - new Set(keys.filter(k => k.endsWith(':glow'))).size };
        });
        assert.ok(result.worst.every(d => d.off < .01 && d.mean < .5), `stamped lights match the whole layer but at a turned edge (${JSON.stringify(result.worst)})`);
        assert.equal(result.shared, 1, 'two lights of one shape share one colour picture, at their own strengths');
    } finally { await browser.close(); server.close(); }
});

test('the light grid: a neon bar beside a wall lights its own side of the street, in the cached light tiles, and its tint shows on a walker', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const px = await page.evaluate(async () => {
            const { canvasRenderer, pictureCache, createLightLayerParts, bakeLightGrid, drawingEmitters } = await import('/src/engine/basement/rendering/index.mjs');
            const extent = { left: 0, top: 0, right: 256, bottom: 256 }, emitters = drawingEmitters([{ shape: 'rectangle', x: 100, y: 112, width: 56, height: 8, fill: '#ff3399', emits: { reach: 110 } }]);
            const grid = bakeLightGrid({ bounds: extent, cell: 16, emitters, blockers: [[60, 100, 196, 110]] });
            const pictures = new pictureCache({ densities: [1], budget_ms: Infinity }), canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 256 }), ctx = canvas.getContext('2d');
            const draw = () => { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, 256, 256); ctx.fillStyle = '#e0e0e0'; ctx.fillRect(122, 150, 12, 12);
                pictures.beginFrame(); canvasRenderer.drawLayer(ctx, createLightLayerParts({ extent, tint: 'rgb(5,5,20)', grids: [grid], tile_size: 128, view: extent }), { pictures });
                return (x, y) => [...ctx.getImageData(x, y, 1, 1).data]; };
            const at = draw(), result = { near: at(128, 135), walker: at(128, 156), beside: at(112, 156), far: at(128, 80), off: at(10, 250) };
            const painted = pictures.statistics.pictures, again = draw()(128, 135);
            return { ...result, painted, again, after: pictures.statistics.pictures };
        });
        assert.ok(px.near[0] > 90 && px.near[0] > px.near[1] + 40, `the street beside the bar is lit pink (${px.near})`);
        assert.ok(px.walker[0] > px.beside[0] + 10 && px.walker[0] > px.walker[1] + 20, `a light walker under it shows, tinted pink (${px.walker} on ground ${px.beside})`);
        assert.ok(px.far[0] < 20, `behind the wall it stays dark (${px.far})`);
        assert.deepEqual(px.off, [5, 5, 20, 255], 'past its reach, the dark');
        assert.deepEqual(px.again, px.near, 'a still frame draws the same'); assert.equal(px.after, px.painted, 'from the pictures it painted once');
    } finally { await browser.close(); server.close(); }
});

test('a halo is the glow round the outside of what its layer holds: the shape itself cut away, the ring in its colour, fading out', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const pixels = await page.evaluate(async () => {
            const R = await import('/src/engine/basement/rendering/index.mjs'), { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
            const canvas = Object.assign(document.createElement('canvas'), { width: 80, height: 80 });
            const render = new R.renderSystem({ physics_system: new physicsSystem(), camera: new R.cameraSystem({ position: [40, 40], viewport: { width: 80, height: 80 } }), create_surface: () => canvas });
            render.registerRenderer('canvas', R.canvasRenderer); await render.setRenderer('canvas');
            const f = render.beginFrame(); f.clear('#000000');
            f.beginPass({ layer: { effects: [{ type: 'halo', color: '#ff00ff', radius: 3, strength: 2 }] }, clear_color: 'transparent' });
            f.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [10, 10] }, position: [40, 40], material: { fill: '#ffffff' } });
            f.endPass(); render.endFrame();
            const ctx = canvas.getContext('2d'), at = (x, y) => [...ctx.getImageData(x, y, 1, 1).data];
            return { inside: at(40, 40), edge: at(51, 40), out: at(65, 40) };
        });
        assert.deepEqual(pixels.inside.slice(0, 3), [0, 0, 0], `the shape is cut away: what is under it shows (${pixels.inside})`);
        assert.ok(pixels.edge[0] > 120 && pixels.edge[2] > 120 && pixels.edge[1] < 20, `the ring just outside is in the halo's colour (${pixels.edge})`);
        assert.ok(pixels.out[0] < 8, `and gone three radii out (${pixels.out})`);
    } finally { await browser.close(); server.close(); }
});

test('joined shapes paint the same picture as the shapes one by one: every still layer of the landmarks, drawn and as cut out of the night', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const layers = await page.evaluate(async () => {
            const { canvasRenderer, artScene } = await import('/src/engine/basement/rendering/index.mjs');
            const { batchShapes } = await import('/src/engine/basement/rendering/shape-batch.mjs');
            const { flattenGeometry, pathBounds } = await import('/src/engine/basement/rendering/paths.mjs');
            const { templates } = await (await fetch('/src/game/data/libraries/landmarks.json')).json(), out = [], N = 700;
            const paint = (packets, matrix, blend) => {
                const c = Object.assign(document.createElement('canvas'), { width: N, height: N }), x = c.getContext('2d', { willReadFrequently: true });
                x.fillStyle = '#404050'; x.fillRect(0, 0, N, N);
                x.setTransform(...matrix); canvasRenderer.drawPackets(x, blend ? packets.map(p => ({ ...p, blend })) : packets); return x.getImageData(0, 0, N, N).data;
            };
            for (const [id, t] of Object.entries(templates)) for (const c of Object.values(t.components ?? {})) for (const layer of c.layers ?? []) {
                const text = JSON.stringify(layer.steps ?? []); if ((layer.steps?.length ?? 0) < 6 || text.includes('"material"') || text.includes('"$')) continue;
                const packets = new artScene().draw(layer.steps).finish(), box = [Infinity, Infinity, -Infinity, -Infinity];
                for (const p of packets) { const b = p.geometry && pathBounds(flattenGeometry(p.geometry, 1)); if (!b) continue; const m = p.matrix;
                    for (const [u, v] of [[b[0], b[1]], [b[2], b[3]], [b[0], b[3]], [b[2], b[1]]]) { const X = m[0] * u + m[2] * v + m[4], Y = m[1] * u + m[3] * v + m[5]; box[0] = Math.min(box[0], X); box[1] = Math.min(box[1], Y); box[2] = Math.max(box[2], X); box[3] = Math.max(box[3], Y); } }
                const k = Math.min(2, (N - 20) / Math.max(box[2] - box[0], box[3] - box[1])), matrix = [k, 0, 0, k, 10 - box[0] * k, 10 - box[1] * k];
                for (const mask of [false, true]) {
                    const joined = batchShapes(packets, { mask }), a = paint(packets, matrix, mask && 'destination-out'), b = paint(joined, matrix, mask && 'destination-out');
                    let worst = 0, off = 0; for (let i = mask ? 3 : 0; i < a.length; i += mask ? 4 : 1) { const d = Math.abs(a[i] - b[i]); if (d > worst) worst = d; if (d > 66) off++; }
                    out.push({ id, name: c.name, height: layer.height, mask, from: packets.length, to: joined.length, worst, off });
                }
            }
            return out;
        });
        assert.ok(layers.length > 20, `layers compared: ${layers.length}`);
        // (where two shapes share an edge, two fills each blend it half way and leave a hairline of what is under them, a
        // quarter of it at most; one fill covers it whole. Past that quarter, only a
        // handful of the 490,000 pixels where two curves touch.)
        for (const l of layers) assert.ok(l.off <= 20, JSON.stringify(l));
        assert.ok(layers.reduce((n, l) => n + l.to, 0) < .6 * layers.reduce((n, l) => n + l.from, 0), 'and far fewer of them');
        if (process.env.SHOW) console.log(layers.sort((a, b) => b.off - a.off || b.worst - a.worst).slice(0, 12), layers.length, layers.reduce((n, l) => n + l.from, 0), layers.reduce((n, l) => n + l.to, 0));
    } finally { await browser.close(); server.close(); }
});
