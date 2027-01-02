// The WebGL backend drawn in Chromium beside the Canvas backend: the same frames, compared pixel by pixel.
// Run: node --test tools/test-webgl-pixels.mjs   (needs Playwright with Chromium; skips without it)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(fileURLToPath(import.meta.url), '../..');
let chromium = null; try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch {}

async function inBrowser(run, argument) {
    const server = createServer(async (req, res) => {
        try { const body = await readFile(join(root, decodeURIComponent(req.url.split('?')[0])));
            res.writeHead(200, { 'content-type': extname(req.url) === '.mjs' ? 'text/javascript' : extname(req.url) === '.json' ? 'application/json' : 'text/html' }); res.end(body); }
        catch { res.writeHead(404); res.end(); }
    }).listen(0);
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage(), errors = [];
        page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
        await page.goto(`http://127.0.0.1:${server.address().port}/tools/fixtures/blank.html`).catch(() => {});
        const result = await page.evaluate(run, argument);
        assert.deepEqual(errors, [], 'no page errors');
        return result;
    } finally { await browser.close(); server.close(); }
}

// Draws one scene through renderSystem on Canvas, then switches the same system to WebGL (a fresh canvas
// each switch, like a host's create_surface) and draws it again. Returns both images as RGBA arrays.
const scene = async ({ pixel_ratio = 1, zoom = 1, rotation = 0 } = {}) => {
    const R = await import('/src/engine/basement/rendering/index.mjs'), { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
    const { frameProfiler } = await import('/src/engine/basement/profiler/index.mjs');
    let clock = 0;
    const profiler = new frameProfiler({ enabled: true }, () => ++clock);
    const W = 160 * pixel_ratio, H = 120 * pixel_ratio, surfaces = [];
    const camera = new R.cameraSystem({ position: [80, 60], zoom, rotation, viewport: { width: 160, height: 120, pixel_ratio } });
    const render = new R.renderSystem({ physics_system: new physicsSystem({ profiler }), camera, create_surface: () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); surfaces.push(c); return c; } });
    render.registerRenderer('canvas', R.canvasRenderer).registerRenderer('webgl', R.webglRenderer);
    await render.setRenderer('canvas');
    const pixels = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) pixels.push(...((x + y) % 2 ? [255, 255, 0, 255] : [0, 120, 255, 255]));
    await render.registerResource('checker', { type: 'image', width: 8, height: 8, pixels });
    await render.registerResource('cache', { type: 'target', width: 40, height: 40 });
    await render.registerResource('ring', { type: 'geometry', geometry: { type: 'path', fill_rule: 'evenodd', commands: [['ellipse', 0, 0, 14, 14, 0, 0, Math.PI * 2, 0], ['close'], ['ellipse', 0, 0, 7, 7, 0, 0, Math.PI * 2, 0], ['close']] } });
    const art = new R.artScene();
    art.drawRectangle({ x: 4, y: 4, width: 40, height: 24, radius: 6, fill: { type: 'linear', from: [4, 0], to: [44, 0], stops: [[0, '#ff0000'], [1, '#0000ff']] }, stroke: '#ffffff', line_width: 3 });
    art.drawLine({ points: [[4, 36], [70, 36], [70, 56]], stroke: '#00ff00', line_width: 4, dash: [6, 3], line_cap: 'round', line_join: 'round' });
    art.drawText({ text: 'GL ok', x: 80, y: 20, size: 14, weight: 700, family: 'sans-serif', fill: '#ffeeaa' });
    const looks = art.finish();
    const inline = { width: 4, height: 2, data: new Uint8ClampedArray([255, 0, 128, 255, 255, 200, 0, 255, 0, 255, 255, 128, 255, 255, 255, 255, 0, 0, 255, 255, 255, 0, 0, 64, 40, 255, 40, 255, 255, 120, 0, 200]) };
    const draw = () => {
        const frame = render.beginFrame(); frame.clear('#202030');
        frame.beginPass({ target_id: 'cache', viewport: { width: 40, height: 40 } });
        frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [18, 18] }, position: [20, 20], material: { fill: { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 18, stops: [[0, '#ffffff'], [1, 'rgba(255,128,0,0)']] } } });
        frame.endPass();
        for (const p of looks) frame.submit(p);
        frame.submit({ type: 'shape', geometry_id: 'ring', position: [120, 60], material: { fill: '#ff00ff', stroke: null } });
        frame.submit({ type: 'shape', geometry: { type: 'rect', size: [30, 30] }, position: [25, 90], material: { fill: { type: 'pattern', image: 'checker', repeat: 'repeat' } } });
        frame.submit({ type: 'sprite', resource_id: 'cache', position: [75, 90], size: [40, 40], blend: 'add' });
        frame.submit({ type: 'sprite', resource_id: 'checker', position: [145, 15], size: [16, 16], rotation: .4 });
        frame.submit({ type: 'sprite', pixels: inline, position: [12, 112], size: [24, 12], blend: 'add' });
        frame.submit({ type: 'shape', geometry: { type: 'rect', size: [40, 40] }, position: [130, 100], material: { fill: '#00ffff' },
            clips: [{ geometry: { type: 'ellipse', radii: [14, 14] }, transform: [1, 0, 0, 1, -6, -6] }, { geometry: { type: 'rect', size: [24, 24] } }] });
        frame.submit({ type: 'picture', position: [120, 60], picture: { key: 'badge', bounds: [-10, -10, 20, 20], build: () => [
            { type: 'shape', geometry: { type: 'rect', size: [16, 16] }, material: { fill: '#204080' } },
            { type: 'shape', geometry: { type: 'ellipse', radii: [5, 5] }, material: { fill: '#ffffff' }, blend: 'destination-out' }] , layered: true } });
        frame.beginPass({ layer: { scale: 1, blend: 'normal', opacity: .85 }, clear_color: 'rgba(0,0,20,0.6)' });
        frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [30, 30] }, position: [60, 60], blend: 'destination-out', material: { fill: { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 30, stops: [[0, '#000'], [1, 'rgba(0,0,0,0)']] } } });
        frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [20, 20] }, position: [60, 60], blend: 'add', material: { fill: 'rgba(255,160,60,0.35)' } });
        frame.endPass();
        render.endFrame();
    };
    const grab = () => { const c = surfaces.at(-1), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d'); ctx.drawImage(c, 0, 0); return [...ctx.getImageData(0, 0, W, H).data]; };
    profiler.frame(draw); const canvas = grab();
    await render.setRenderer('webgl'); const capabilities = render.getCapabilities();
    profiler.frame(draw); const webgl = grab();
    await render.setRenderer('canvas'); draw(); const again = grab();
    render.dispose();
    return { W, H, canvas, webgl, again, capabilities, switches: surfaces.length, frames: profiler.history() };
};

test('WebGL draws the same frame as Canvas: shapes, gradients, dashes, text, sprites (of a resource or their own pixels), patterns, clips, targets, pictures and layers', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const { W, H, canvas, webgl, again, capabilities, switches, frames } = await inBrowser(scene);
    for (const [i, { operations }] of frames.entries()) {
        const backend = operations['rendering.backend'];
        const children = Object.entries(operations).filter(([key]) => key.startsWith('rendering.backend.'));
        assert.equal(backend.self_ms + children.reduce((ms, [, row]) => ms + row.self_ms, 0), backend.total_ms);
        for (const part of ['setup', 'transforms', 'clipping', 'styles', 'shapes', 'build', 'pictures', 'sprites', 'text', 'composite']) {
            assert.ok(operations['rendering.backend.' + part]?.self_ms > 0, part);
        }
        assert.equal(!!operations['rendering.backend.webgl'], i === 1);
    }
    assert.ok(capabilities.includes('layer') && capabilities.includes('blur') && capabilities.includes('blend:soft-light'), 'the WebGL backend is live with its own capabilities');
    assert.equal(switches, 3, 'each switch drew on a fresh surface');
    assert.deepEqual(again, canvas, 'switching back to Canvas draws exactly what it drew before');
    let total = 0, far = 0; const at = (image, x, y) => image.slice((y * W + x) * 4, (y * W + x) * 4 + 4);
    for (let i = 0; i < canvas.length; i += 4) { let d = 0; for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(canvas[i + c] - webgl[i + c])); total += d; if (d > 48) far++; }
    const mean = total / (W * H), share = far / (W * H);
    // Anti-aliased edges and text hinting differ slightly between the two; the paint inside every shape must match.
    assert.ok(mean < 4, `mean channel difference ${mean.toFixed(2)}`); assert.ok(share < .03, `${(share * 100).toFixed(2)}% of pixels differ by more than 48`);
    for (const [x, y, what] of [[24, 16, 'gradient box'], [6, 16, 'its outline'], [10, 36, 'a dash'], [120, 48, 'the even-odd ring'], [120, 60, 'its hole'], [25, 90, 'the pattern'], [75, 90, 'the target sprite'], [124, 94, 'inside both clips'], [146, 116, 'outside the clips'], [60, 60, 'the light layer'], [2, 2, 'the dark'], [12, 112, 'a sprite of its own pixels, read smoothly']]) {
        const a = at(canvas, x, y), b = at(webgl, x, y);
        assert.ok(a.every((v, i) => Math.abs(v - b[i]) <= 12), `${what} at ${x},${y}: canvas ${a} webgl ${b}`);
    }
});

test('and at twice the pixel density under a turned, zoomed camera', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const { W, H, canvas, webgl } = await inBrowser(scene, { pixel_ratio: 2, zoom: 1.3, rotation: .3 });
    assert.equal(W, 320); let total = 0, far = 0;
    for (let i = 0; i < canvas.length; i += 4) { let d = 0; for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(canvas[i + c] - webgl[i + c])); total += d; if (d > 48) far++; }
    assert.ok(total / (W * H) < 4, `mean channel difference ${(total / (W * H)).toFixed(2)}`); assert.ok(far / (W * H) < .03, `${(far / (W * H) * 100).toFixed(2)}% of pixels differ by more than 48`);
});

// Blur and shadows: the same soft frame on both backends.
const soft = async ({ pixel_ratio = 1, zoom = 1, streaks = true } = {}) => {
    const R = await import('/src/engine/basement/rendering/index.mjs'), { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
    const W = 160 * pixel_ratio, H = 120 * pixel_ratio, surfaces = [];
    const camera = new R.cameraSystem({ position: [80, 60], zoom, viewport: { width: 160, height: 120, pixel_ratio } });
    const render = new R.renderSystem({ physics_system: new physicsSystem(), camera, create_surface: () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); surfaces.push(c); return c; } });
    render.registerRenderer('canvas', R.canvasRenderer).registerRenderer('webgl', R.webglRenderer);
    await render.setRenderer('canvas');
    const draw = () => {
        const frame = render.beginFrame(); frame.clear('#d8d0c0');
        frame.submit({ type: 'shape', geometry: { type: 'rect', size: [40, 24], radius: 4 }, position: [35, 30], material: { fill: '#3060c0', shadow: { color: 'rgba(0,0,0,0.6)', blur: 8, offset: [4, 5] } } });
        frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [18, 10] }, position: [110, 30], material: { fill: 'rgba(10,0,30,0.7)', blur: 3 } });
        frame.submit({ type: 'shape', geometry: { type: 'path', commands: [['move', -25, 0], ['quadratic', 0, -18, 25, 0]] }, position: [45, 88], material: { fill: null, stroke: 'rgba(0,0,0,0.6)', stroke_width: 6, blur: 1.5 } });
        frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [22, 22] }, position: [115, 85], material: { fill: '#e0a020', blur: 12 }, opacity: .8, clips: [{ geometry: { type: 'rect', size: [36, 60] } }] });
        if (streaks) {
            frame.submit({ type: 'shape', geometry: { type: 'rect', size: [16, 10] }, position: [80, 62], rotation: .5, material: { fill: '#c02040', blur: { spread: [7, 0], angle: 0 } } });
            frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [6, 6] }, position: [80, 100], material: { fill: '#103080', blur: { spread: [10, 1.5], angle: 2.4 }, shadow: { color: 'rgba(0,0,0,0.5)', blur: 4, offset: [0, 6] } } });
        }
        render.endFrame();
    };
    const grab = () => { const c = surfaces.at(-1), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d'); ctx.drawImage(c, 0, 0); return [...ctx.getImageData(0, 0, W, H).data]; };
    draw(); const canvas = grab(); await render.setRenderer('webgl'); draw(); const webgl = grab(); render.dispose();
    return { W, H, canvas, webgl };
};
const compare = ({ W, H, canvas, webgl }) => { let total = 0, far = 0, worst = 0; for (let i = 0; i < canvas.length; i += 4) { let d = 0; for (let c = 0; c < 4; c++) d = Math.max(d, Math.abs(canvas[i + c] - webgl[i + c])); total += d; worst = Math.max(worst, d); if (d > 24) far++; } return { mean: total / (W * H), share: far / (W * H), worst }; };

test('WebGL blurs and casts shadows as Canvas does: a soft shadow, a blurred fill, a blurred stroke, a clipped glow and streaks along an angle', { skip: !chromium && 'Playwright is not installed' }, async () => {
    for (const options of [{}, { pixel_ratio: 2, zoom: 1.5 }]) {
        const { mean, share, worst } = compare(await inBrowser(soft, options));
        assert.ok(mean < 2.5, `mean channel difference ${mean.toFixed(2)} (${JSON.stringify(options)})`); assert.ok(share < .02, `${(share * 100).toFixed(2)}% of pixels differ by more than 24, worst ${worst}`);
    }
});

// Effects: a colour grade and grain on one packet layer alone, a layer pass with a vignette, and a grade, vignette and still grain on the whole frame.
const effects = async ({ pixel_ratio = 1, frame_effects = true, night = false } = {}) => {
    const R = await import('/src/engine/basement/rendering/index.mjs'), { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
    const W = 160 * pixel_ratio, H = 120 * pixel_ratio, surfaces = [];
    const camera = new R.cameraSystem({ position: [80, 60], viewport: { width: 160, height: 120, pixel_ratio } });
    const render = new R.renderSystem({ physics_system: new physicsSystem(), camera, create_surface: () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); surfaces.push(c); return c; } });
    render.registerRenderer('canvas', R.canvasRenderer).registerRenderer('webgl', R.webglRenderer);
    await render.setRenderer('canvas');
    render.setLayerEffects(2, [{ type: 'grade', saturation: 0, contrast: 1.4, tint: '#ffd090', tint_amount: .6 }, { type: 'grain', amount: .5, size: 2, animated: false }]);
    if (frame_effects) render.setEffects([{ type: 'grade', exposure: .3, contrast: 1.2, saturation: 1.3, curve: .8, hue: '#a040ff', hue_amount: .4, tint: '#e0b0ff', tint_amount: .3 }, { type: 'vignette', strength: .8, radius: .4, softness: .5, color: '#100020' }, { type: 'grain', amount: .15, animated: false }]);
    const draw = () => {
        const frame = render.beginFrame(); frame.clear('#305070');
        frame.submit({ type: 'shape', geometry: { type: 'rect', size: [160, 40] }, position: [80, 100], material: { fill: { type: 'linear', from: [-80, 0], to: [80, 0], stops: [[0, '#20a040'], [1, '#c0e040']] } } });
        frame.submit({ type: 'shape', layer: 2, geometry: { type: 'ellipse', radii: [26, 26] }, position: [50, 50], material: { fill: { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 26, stops: [[0, '#ff4060'], [1, 'rgba(40,80,255,0.4)']] } } });
        frame.submit({ type: 'shape', layer: 3, geometry: { type: 'rect', size: [30, 30], radius: 5 }, position: [70, 62], material: { fill: '#ffcc22' } });
        frame.beginPass({ layer: { scale: 1, blend: 'normal', opacity: .9, effects: [{ type: 'vignette', strength: 1, radius: .2, softness: .4, color: '#ff0000' }] }, clear_color: 'transparent' });
        frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [30, 20] }, position: [120, 45], material: { fill: '#e0e0ff' } });
        frame.endPass();
        // a night: a half-size dark layer with a lamp's pool cut out of it, graded where it lies (its grade)
        if (night) {
            frame.beginPass({ layer: { scale: .5, opacity: .9, grade: { saturation: .8, curve: .6, hue: '#a040ff', hue_amount: .4, tint: '#e0b0ff', tint_amount: .3 } }, clear_color: 'rgba(18,10,44,0.7)' });
            frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [34, 34] }, position: [60, 60], blend: 'destination-out', material: { fill: { type: 'radial', from: [0, 0], inner_radius: 0, to: [0, 0], outer_radius: 34, stops: [[0, '#000'], [.5, '#000'], [1, 'rgba(0,0,0,0)']] } } });
            frame.endPass();
        }
        render.endFrame();
    };
    const grab = () => { const c = surfaces.at(-1), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d'); ctx.drawImage(c, 0, 0); return [...ctx.getImageData(0, 0, W, H).data]; };
    draw(); const canvas = grab(); await render.setRenderer('webgl'); const capabilities = render.getCapabilities(); draw(); const webgl = grab(); render.dispose();
    return { W, H, canvas, webgl, capabilities };
};

test('WebGL draws effects as Canvas does: a grade and grain on one layer, a vignette on a layer pass, and grade, vignette and grain on the frame', { skip: !chromium && 'Playwright is not installed' }, async () => {
    for (const options of [{ frame_effects: false }, {}, { pixel_ratio: 2 }, { night: true, frame_effects: false }, { night: true, frame_effects: false, pixel_ratio: 2 }, { night: true }]) {
        const result = await inBrowser(effects, options), { mean, share, worst } = compare(result);
        assert.ok(['effect:grade', 'effect:vignette', 'effect:grain'].every(need => result.capabilities.includes(need)));
        // (a night's grade is laid in three more 8-bit steps on Canvas, its mask, hue and tint, over a see-through dark: about 1 more on
        // average, which the frame's exposure and contrast after it stretch to about 2)
        assert.ok(mean < (!options.night ? 2.5 : options.frame_effects === false ? 3.5 : 4.5), `mean channel difference ${mean.toFixed(2)} (${JSON.stringify(options)})`); assert.ok(share < .02, `${(share * 100).toFixed(2)}% of pixels differ by more than 24, worst ${worst} (${JSON.stringify(options)})`);
    }
});

// Light: bright lamps on a dark street, with bloom, fog glow or star glow on the frame, or a tinted bloom on one layer.
const lights = async ({ pixel_ratio = 1, frame = [], layer = null } = {}) => {
    const R = await import('/src/engine/basement/rendering/index.mjs'), { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
    const W = 160 * pixel_ratio, H = 120 * pixel_ratio, surfaces = [];
    const camera = new R.cameraSystem({ position: [80, 60], viewport: { width: 160, height: 120, pixel_ratio } });
    const render = new R.renderSystem({ physics_system: new physicsSystem(), camera, create_surface: () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); surfaces.push(c); return c; } });
    render.registerRenderer('canvas', R.canvasRenderer).registerRenderer('webgl', R.webglRenderer);
    await render.setRenderer('canvas'); render.setEffects(frame); if (layer) render.setLayerEffects(2, layer);
    const draw = () => {
        const f = render.beginFrame(); f.clear('#10141c');
        f.submit({ type: 'shape', geometry: { type: 'rect', size: [160, 30] }, position: [80, 105], material: { fill: '#2a2e38' } });
        for (const [x, y, r, c] of [[30, 40, 5, '#fff6d0'], [80, 30, 3, '#ffffff'], [130, 45, 6, '#ff60c0'], [60, 90, 2, '#a0e0ff']]) f.submit({ type: 'shape', layer: 2, geometry: { type: 'ellipse', radii: [r, r] }, position: [x, y], material: { fill: c } });
        f.submit({ type: 'shape', geometry: { type: 'rect', size: [50, 6] }, position: [110, 80], material: { fill: '#40ffe0' } });
        render.endFrame();
    };
    const grab = () => { const c = surfaces.at(-1), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d'); ctx.drawImage(c, 0, 0); return [...ctx.getImageData(0, 0, W, H).data]; };
    draw(); const canvas = grab(); await render.setRenderer('webgl'); draw(); const webgl = grab(); render.dispose();
    return { W, H, canvas, webgl };
};
const LIGHT_CASES = [
    { pixel_ratio: .75, frame: [{ type: 'bloom', radius: 8, threshold: .55, strength: .8 }] },
    { frame: [{ type: 'bloom' }] },
    { frame: [{ type: 'bloom', soft: true, strength: 1.8, threshold: .4 }] },
    { frame: [{ type: 'rolloff', lift: .6, core: .5 }] },
    { layer: [{ type: 'rolloff', lift: .4, core: .6, color: '#ffd090' }], frame: [] },
    { frame: [{ type: 'fog_glow', strength: 1.5 }] },
    { frame: [{ type: 'star_glow', rays: 6 }] },
    { layer: [{ type: 'bloom', color: '#ffb060', strength: 1.2, threshold: .3 }], frame: [{ type: 'bloom', radius: 2 }] },
    { pixel_ratio: 2, frame: [{ type: 'bloom', radius: 6 }, { type: 'star_glow', length: 30 }] },
    { frame: [{ type: 'bokeh' }] },
    { frame: [{ type: 'bokeh', rim: 1.5, vary: .7, blades: 6, highlights: .6, clear: .3, feather: .3 }] },
    { frame: [{ type: 'blur', radius: 6 }] },
    { frame: [{ type: 'blur', radius: 8, clear: .25, feather: .4, band: true }] },
    { frame: [{ type: 'motion_blur', length: 20, angle: .5 }] },
    { frame: [{ type: 'motion_blur', length: 30, clear: .2, feather: .3 }] },
    { frame: [{ type: 'aberration', amount: 3 }] },
    { frame: [{ type: 'shadows', lift: .6 }] },
    { frame: [{ type: 'shadows', crush: .7, amount: .4 }] },
    { frame: [], layer: [{ type: 'shadows', lift: .3, crush: .4, amount: .5, color: '#205080' }] },
    { frame: [], layer: [{ type: 'bokeh', blades: 8, radius: 12, rotation: .3, highlights: 4 }] },
    { pixel_ratio: 2, frame: [{ type: 'bokeh', blades: 4, radius: 5 }] },
    { frame: [], layer: [{ type: 'halo' }] },
    { pixel_ratio: 2, frame: [{ type: 'bloom' }], layer: [{ type: 'halo', radius: 6, strength: 2.5, color: '#80ffd0' }] },
];

test('WebGL adds light as Canvas does: bloom, fog glow, star glow, a tinted bloom on one layer, bokeh on the frame and on one layer, a halo round one layer, and at twice the density', { skip: !chromium && 'Playwright is not installed' }, async () => {
    for (const options of LIGHT_CASES) {
        // Canvas adds light in 8-bit steps, each rounded to the nearest 255th, which leans up: a streak, some
        // fifty stamps of a few 255ths each, ends about 5% brighter on Canvas (measured), so star glow is held to less
        // Bokeh grows each light to the brightest pixel near it, so a light whose brightest pixel rounds one 255th
        // apart on the two (amplified by the threshold) differs over its whole disc: more pixels differ, as little on average
        const { mean, share, worst } = compare(await inBrowser(lights, options)), streaks = options.frame.some(e => e.type === 'star_glow'), discs = [...options.frame, ...options.layer ?? []].some(e => e.type === 'bokeh');
        assert.ok(mean < (streaks ? 5 : 3.5), `mean channel difference ${mean.toFixed(2)} (${JSON.stringify(options)})`); assert.ok(share < (discs ? .05 : .02), `${(share * 100).toFixed(2)}% of pixels differ by more than 24, worst ${worst} (${JSON.stringify(options)})`);
    }
});

test('WebGL shares a vertex upload and matching clips without leaking stencil or cached geometry', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const result = await inBrowser(async () => {
        const R = await import('/src/engine/basement/rendering/index.mjs');
        const { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
        const surface = document.createElement('canvas'), viewport = { width: 64, height: 32, pixel_ratio: 1 };
        const camera = new R.cameraSystem({ position: [32, 16], viewport });
        const render = new R.renderSystem({ physics_system: new physicsSystem(), camera });
        render.registerRenderer('webgl', R.webglRenderer);
        await render.setRenderer('webgl', { surface });
        const gl = surface.getContext('webgl2'), counts = { draws: 0, uploads: 0, clears: 0 }, offsets = [];
        const upload = gl.bufferData.bind(gl), draw = gl.drawArrays.bind(gl), clear = gl.clear.bind(gl);
        gl.bufferData = (...args) => { counts.uploads++; upload(...args); };
        gl.drawArrays = (...args) => { counts.draws++; offsets.push(args[1]); draw(...args); };
        gl.clear = bits => { if (bits === gl.STENCIL_BUFFER_BIT) counts.clears++; clear(bits); };
        const pixel = (x, y = 16) => {
            const p = new Uint8Array(4);
            gl.readPixels(x, 31 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
            return [...p.slice(0, 3)];
        };
        const rect = (w, h) => ({ type: 'rect', size: [w, h] });
        const clip = x => ({ geometry: rect(20, 28), transform: [1, 0, 0, 1, x, 0] });
        const shape = (fill, clips = [], geometry = rect(64, 32)) => ({
            type: 'shape', geometry, position: [32, 16], material: { fill }, clips
        });
        const start = () => { const frame = render.beginFrame(); frame.clear('#000'); return frame; };
        let frame = start();
        frame.submit(shape('#f00', [clip(-16)]));
        frame.submit(shape('#0f0', [clip(-16)]));
        frame.submit(shape('#00f', [clip(16)]));
        frame.submit(shape('#fff', [clip(16), { geometry: rect(64, 6) }]));
        frame.submit(shape('#ff0', [], rect(4, 24)));
        render.endFrame();
        const run = { ...counts, offsets: offsets.slice(), colors: [pixel(16), pixel(48, 9), pixel(48), pixel(32), pixel(5)] };
        // Same packet slots, geometry and transform, but a different winding rule.
        const mask = rule => ({ geometry: { type: 'path', commands: [['rect', -28, -12, 56, 24], ['rect', -6, -6, 12, 12]] }, rule });
        frame = start();
        frame.submit(shape('#0f0', [mask('nonzero')]));
        frame.submit(shape('#00f', [mask('evenodd')]));
        render.endFrame();
        const winding = [pixel(32), pixel(15)];
        const commands = [['rect', -26, -9, 12, 18]];
        const move = () => {
            const f = start();
            f.submit(shape('#f00', [], { type: 'path', commands }));
            render.endFrame();
            return [pixel(12), pixel(52)];
        };
        const left = move();
        commands[0][1] = 14;
        const right = move();
        // A multi-contour translucent shape must paint the overlap exactly once.
        frame = start();
        frame.submit(shape('rgba(255,0,0,0.5)', [], { type: 'path', commands: [['rect', -25, -8, 35, 16], ['rect', -10, -8, 35, 16]] }));
        render.endFrame();
        const overlap = [pixel(12), pixel(32)];
        // The same path can have different stroke widths and dash offsets.
        const line = { type: 'path', commands: [['move', -28, 0], ['line', 28, 0]] };
        const stroke = (width, offset) => {
            const f = start();
            f.submit({ ...shape(null, [], line), material: { fill: null, stroke: '#fff', stroke_width: width, dash: [10, 10], dash_offset: offset } });
            render.endFrame();
            return [pixel(9), pixel(9, 19), pixel(19)];
        };
        const thin = stroke(2, 0), thick = stroke(10, 0), shifted = stroke(10, 10);
        const error = gl.getError();
        render.dispose();
        return { run, winding, left, right, overlap, thin, thick, shifted, error };
    });
    assert.equal(result.error, 0);
    assert.equal(result.run.uploads, 1, 'one upload for the run');
    assert.equal(result.run.clears, 3, 'one stencil clear per distinct consecutive clip stack');
    assert.equal(result.run.draws, 13, 'five direct fills and four two-draw clip operations');
    assert.equal(result.run.offsets[2], result.run.offsets[3], 'different paints share the same vertices');
    const red = [255, 0, 0], green = [0, 255, 0], blue = [0, 0, 255], black = [0, 0, 0];
    assert.deepEqual(result.run.colors, [green, blue, [255, 255, 255], [255, 255, 0], black]);
    assert.deepEqual(result.winding, [green, blue]);
    assert.deepEqual(result.left, [red, black]);
    assert.deepEqual(result.right, [black, red]);
    assert.deepEqual(result.overlap[0], result.overlap[1]);
    assert.ok(Math.abs(result.overlap[0][0] - 128) <= 1);
    const white = [255, 255, 255];
    assert.deepEqual(result.thin, [white, black, black]);
    assert.deepEqual(result.thick, [white, white, black]);
    assert.deepEqual(result.shifted, [black, black, white]);
});

test('WebGL keeps only the resolved picture, reuses its texture and frees it on eviction', { skip: !chromium }, async () => {
    const result = await inBrowser(async () => {
        const R = await import('/src/engine/basement/rendering/index.mjs');
        const { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
        const surface = document.createElement('canvas'), viewport = { width: 64, height: 64, pixel_ratio: 1 };
        const camera = new R.cameraSystem({ position: [0, 0], viewport });
        const render = new R.renderSystem({ physics_system: new physicsSystem(), camera });
        class Small extends R.webglRenderer { constructor() { super({ max_picture_bytes: 32 * 32 * 4 }); } }
        render.registerRenderer('webgl', Small);
        await render.setRenderer('webgl', { surface });
        const gl = surface.getContext('webgl2');
        let buffers = 0, textures = 0;
        const remove = gl.deleteRenderbuffer.bind(gl), release = gl.deleteTexture.bind(gl);
        gl.deleteRenderbuffer = value => { if (value) buffers++; remove(value); };
        gl.deleteTexture = value => { if (value) textures++; release(value); };
        const draw = (key, fill, zoom) => {
            camera.setView({ zoom });
            const frame = render.beginFrame();
            frame.clear('#000');
            frame.submit({ type: 'picture', picture: { key, bounds: [-8, -8, 16, 16],
                build: () => [{ type: 'shape', geometry: { type: 'rect', size: [16, 16] }, material: { fill } }] } });
            render.endFrame();
            const rgba = new Uint8Array(4);
            gl.readPixels(32, 32, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
            return { buffers, textures, stats: render.getPictureStatistics(), rgb: [...rgba.slice(0, 3)] };
        };
        const frames = [draw('red', '#f00', 2), draw('red', '#f00', 1.5), draw('green', '#0f0', 2)];
        render.setPictureLimit(8192);
        frames.push(draw('red', '#f00', 2));
        frames.push({ idle: render.getIdlePictureBytes(1) });
        render.setPictureLimit(null);
        frames.push({ textures, stats: render.getPictureStatistics() });
        render.dispose();
        return frames;
    });
    const [first, second, third] = result;
    assert.ok(first.buffers > 0);
    assert.equal(first.textures, 0);
    assert.equal(second.buffers, first.buffers);
    assert.equal(second.stats.hits, 1);
    assert.deepEqual(second.rgb, [255, 0, 0]);
    assert.deepEqual(third.rgb, [0, 255, 0]);
    assert.equal(third.stats.evictions, 1);
    assert.equal(third.textures, 1);
    assert.equal(result[3].stats.bytes, 8192);
    assert.equal(result[4].idle, 4096);
    assert.equal(result[5].textures, 2);
    assert.equal(result[5].stats.bytes, 4096);
});

// Every blend a packet or a layer can ask for, on the screen (opaque) and on a see-through target and layer.
const blends = async ({ pixel_ratio = 1, zoom = 1, blend }) => {
    const R = await import('/src/engine/basement/rendering/index.mjs'), { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
    const W = 160 * pixel_ratio, H = 120 * pixel_ratio, surfaces = [];
    const camera = new R.cameraSystem({ position: [80, 60], zoom, viewport: { width: 160, height: 120, pixel_ratio } });
    const render = new R.renderSystem({ physics_system: new physicsSystem(), camera, create_surface: () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); surfaces.push(c); return c; } });
    render.registerRenderer('canvas', R.canvasRenderer).registerRenderer('webgl', R.webglRenderer);
    await render.setRenderer('canvas');
    const pixels = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) pixels.push(...(x < 4 ? [230, 90, 40, 255] : [40, 120, 230, 160]));
    await render.registerResource('image', { type: 'image', width: 8, height: 8, pixels });
    await render.registerResource('open', { type: 'target', width: W, height: H });
    const rect = (x, y, w, h, material, more = {}) => ({ type: 'shape', geometry: { type: 'rect', size: [w, h] }, position: [x, y], material, ...more });
    const ground = (frame, alpha) => { for (let i = 0; i < 8; i++) frame.submit(rect(10 + i * 20, 60, 20, 120, { fill: `rgba(${i * 36},${200 - i * 22},${(i * 90) % 256},${alpha === 1 ? 1 : i / 7})` })); };
    // cuts wipe all there is inside their clip, so each piece keeps to its own cell
    const cell = (x, y, w, h) => [{ geometry: { type: 'rect', size: [w, h] }, transform: [1, 0, 0, 1, x, y] }];
    const pieces = frame => {
        frame.submit(rect(40, 22, 50, 24, { fill: 'rgba(255,200,60,0.8)', stroke: '#3050ff', stroke_width: 4 }, { blend, clips: cell(0, 0, 70, 38) }));
        frame.submit({ type: 'shape', geometry: { type: 'ellipse', radii: [24, 12] }, position: [120, 22], opacity: .7, blend, clips: cell(0, 0, 70, 38), material: { fill: { type: 'linear', from: [-24, 0], to: [24, 0], stops: [[0, '#ffffff'], [1, 'rgba(0,0,0,0.5)']] } } });
        frame.submit({ type: 'sprite', resource_id: 'image', position: [40, 62], size: [50, 24], blend, clips: cell(0, 0, 70, 36) });
        frame.submit({ type: 'picture', position: [120, 62], blend, clips: cell(0, 0, 70, 36), picture: { key: 'badge', bounds: [-25, -12, 50, 24], build: () => [rect(0, 0, 50, 24, { fill: '#c08050' }), rect(0, 0, 20, 12, { fill: '#40e0a0' })] } });
        frame.submit(rect(40, 100, 40, 16, { fill: '#e0e060', blur: 3 }, { blend, clips: cell(0, 0, 70, 34) }));
        frame.submit({ type: 'text', text: 'BLEND', position: [120, 100], font: { size: 20, weight: 700 }, align: 'center', baseline: 'middle', blend, clips: cell(0, 0, 70, 34), material: { fill: '#ff8040' } });
    };
    const scenes = {
        screen: frame => { frame.clear('#506070'); ground(frame, 1); pieces(frame); },
        target: frame => { frame.clear('#506070'); frame.beginPass({ target_id: 'open', viewport: { width: 160, height: 120 }, clear_color: 'rgba(0,0,0,0)' }); ground(frame, 0); pieces(frame); frame.endPass(); frame.submit({ type: 'sprite', space: 'screen', resource_id: 'open', position: [80, 60], size: [160, 120] }); },
        layer: frame => { frame.clear('#506070'); ground(frame, 1); frame.beginPass({ layer: { scale: 1, blend, opacity: .8 }, clear_color: 'rgba(0,0,0,0)' }); frame.submit(rect(60, 50, 70, 60, { fill: '#e0a040' })); frame.submit(rect(110, 70, 60, 60, { fill: 'rgba(60,90,220,0.6)' })); frame.endPass(); },
    };
    const grab = () => { const c = surfaces.at(-1), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d'); ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, W, H); ctx.drawImage(c, 0, 0); return [...ctx.getImageData(0, 0, W, H).data]; };   // over grey: a cut leaves the screen see-through, where a colour alone says nothing
    const all = () => Object.fromEntries(Object.entries(scenes).map(([name, scene]) => { const frame = render.beginFrame(); scene(frame); render.endFrame(); return [name, grab()]; }));
    const canvas = all(); await render.setRenderer('webgl'); all(); const webgl = all(); render.dispose();
    return Object.fromEntries(Object.keys(scenes).map(name => [name, { W, H, canvas: canvas[name], webgl: webgl[name] }]));
};

test('WebGL mixes every blend as Canvas does: each kind of packet and a layer, over an opaque surface and a see-through one', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const { BLENDS } = await import('../src/engine/basement/rendering/values.mjs'), wrong = [];
    for (const blend of BLENDS) for (const options of [{ blend }, { blend, pixel_ratio: 2, zoom: 1.2 }]) {
        for (const [name, images] of Object.entries(await inBrowser(blends, options))) {
            const { mean, share, worst } = compare(images);
            if (process.env.SHOW_BLENDS) console.log(blend, options.pixel_ratio ?? 1, name, mean.toFixed(2), (share * 100).toFixed(2) + '%', worst);
            if (!(mean < 2.5 && share < .02)) wrong.push(`${blend} on ${name}: mean ${mean.toFixed(2)}, ${(share * 100).toFixed(2)}% far off, worst ${worst} (${JSON.stringify(options)})`);
        }
    }
    assert.deepEqual(wrong, []);
});

// Text filled and outlined with patterns, blended and clipped.
const patternText = async () => {
    const R = await import('/src/engine/basement/rendering/index.mjs'), { physicsSystem } = await import('/src/engine/basement/physics/index.mjs');
    const W = 160, H = 120, surfaces = [], camera = new R.cameraSystem({ position: [80, 60], viewport: { width: W, height: H } });
    const render = new R.renderSystem({ physics_system: new physicsSystem(), camera, create_surface: () => { const c = Object.assign(document.createElement('canvas'), { width: W, height: H }); surfaces.push(c); return c; } });
    render.registerRenderer('canvas', R.canvasRenderer).registerRenderer('webgl', R.webglRenderer); await render.setRenderer('canvas');
    const pixels = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) pixels.push(...(x < 4 ? [255, 60, 60, 255] : [60, 220, 255, 255]));
    await render.registerResource('stripes', { type: 'image', width: 8, height: 8, pixels });
    const stripes = { type: 'pattern', image: 'stripes', repeat: 'repeat' }, text = (y, material, more = {}) => ({ type: 'text', text: 'DFAB', position: [80, y], font: { size: 40, weight: 900 }, align: 'center', baseline: 'middle', material, ...more });
    const draw = () => { const frame = render.beginFrame(); frame.clear('#303848'); frame.submit(text(24, { fill: stripes })); frame.submit(text(60, { fill: '#ffffff', stroke: stripes, stroke_width: 5 }, { opacity: .7 })); frame.submit(text(98, { fill: stripes }, { blend: 'overlay', clips: [{ geometry: { type: 'rect', size: [70, 60] } }] })); render.endFrame(); };
    const grab = () => { const c = surfaces.at(-1), out = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = out.getContext('2d'); ctx.drawImage(c, 0, 0); return [...ctx.getImageData(0, 0, W, H).data]; };
    draw(); const canvas = grab(); await render.setRenderer('webgl'); draw(); const webgl = grab(); render.dispose();
    return { W, H, canvas, webgl };
};

test('WebGL fills and outlines text with a pattern as Canvas does', { skip: !chromium && 'Playwright is not installed' }, async () => {
    const { mean, share, worst } = compare(await inBrowser(patternText));
    assert.ok(mean < 4 && share < .05, `mean ${mean.toFixed(2)}, ${(share * 100).toFixed(2)}% far off, worst ${worst}`);
});
