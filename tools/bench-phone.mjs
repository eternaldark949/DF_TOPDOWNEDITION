// THE PHONE BENCH: the engine preview played in Chromium dressed as a phone (a 844×390 landscape screen at 3 device
// pixels a CSS pixel, touch, and the CPU slowed 4×), over the scenes that cost the most, with each frame's simulation
// and drawing timed apart. It reads the preview's own loop through the Lobby's jacks and changes nothing in the game.
//
//   node tools/bench-phone.mjs                         every scene, printed
//   node tools/bench-phone.mjs --scene city-night      one scene
//   node tools/bench-phone.mjs --json out.json         also write the numbers
//   --throttle 4  --seconds 8  --warmup 4  --resolution 2  --grain off  --hud off  --zoom .5  --portrait  --profile out.cpuprofile  --page "DFAB Preview.html"
//
// Headless Chromium draws in software and its 4× throttle is a rough stand-in for a phone's CPU, so read the numbers
// against the budget and against each other (a before and an after), not as a real phone's. The budget: 30 frames a
// second on a mid-range phone, 33.3 ms a frame, with the simulation's own share held under a third of it.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const root = join(fileURLToPath(import.meta.url), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const BUDGET = { frame_ms: 1000 / 30, step_ms: 1000 / 30 / 3 };

// Each scene: the map, the hour, and what is set going once it has loaded.
const SCENES = {
    'city-night': { map: 'sdc', time: '22:00', note: 'the city at night, standing at the spawn among its traffic and people' },
    'city-walk': { map: 'sdc', time: '22:00', walk: 'd', note: 'the city at night, walking east along Hotel Dr.' },
    'city-snow': { map: 'sdc', time: '22:00', at: [8000, 2820], weather: ['snow', 1], note: 'the city at night in snow that has settled, on a street of shops with lawns and roofs (block_0_4)' },
    'city-rain': { map: 'sdc', time: '22:00', at: [8000, 2820], weather: ['rain', 1], note: 'the city at night in rain that has gathered in puddles, on the same street' },
    'club-front': { map: 'sdc', time: '22:00', at: [13437.5, 14480], note: 'the city at night, before the Moon City nightclub\'s front and roof (its lights, bars and pool)' },
    'hotel-front': { map: 'sdc', time: '22:00', at: [5000, 2470], note: 'the city at night, before the Double Nights Hotel\'s doors (its canopies, windows and forecourt)' },
    'hotel-roof': { map: 'sdc', time: '22:00', at: [5000, 760], note: 'the city at night, behind the Double Nights Hotel, its roof over the screen (its flower moons, stained glass and rim lights)' },
    'club': { map: 'moon_city_nightclub', time: '23:00', at: [800, 500], note: 'the Moon City nightclub, standing by the dance floor with its light show and dancers' },
    'boss': { map: 'demoness_palace', time: '22:00', boss: true, note: 'the Demoness and three gangers in her palace, a hazard laid, her pistol drawn, the fight on' }
};

async function runScene(browser, url, id, scene, { throttle, seconds, warmup, resolution, profile, grain, hud, zoom, portrait }) {
    const context = await browser.newContext({ viewport: portrait ? { width: 390, height: 844 } : { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(`${url}?nomenu#${scene.map}`);
    await page.waitForFunction(id => window.preview?.active_level?.level_id === id && window.preview.running, scene.map, { timeout: 90000 });
    await page.evaluate(({ time, resolution, grain, hud }) => {
        preview.time.setTime({ time }); preview.time.setSpeed(0); preview.ui.setValue('options.resolution', resolution);
        // Time each frame's steps and drawing through the Lobby's own jacks (the loop calls them; nothing else changes).
        const clock = preview.lobby.clock, jacks = clock.jacks, step = jacks.simulateStep, draw = jacks.renderFrame;
        const bench = window.__bench = { on: false, frames: [], steps: 0, step_ms: 0, draw_ms: 0, last: 0, frame_steps: 0 };
        clock.plugIn({
            simulateStep: () => { const t = performance.now(); step(); const ms = performance.now() - t; bench.step_ms += ms; bench.frame_steps++; bench.frame_step_ms = (bench.frame_step_ms ?? 0) + ms; },
            renderFrame: blend => {
                const t = performance.now(); draw(blend); const now = performance.now(), ms = now - t;
                if (bench.on) bench.frames.push({ gap: bench.last ? t - bench.last : 0, steps: bench.frame_steps, step_ms: bench.frame_step_ms ?? 0, draw_ms: ms });
                bench.last = t; bench.frame_steps = 0; bench.frame_step_ms = 0;
            }
        });
        if (!grain) preview.ui.setValue('options.film_grain', false);
        if (!hud) { preview.ui.close('hud'); document.body.classList.add('no-bar'); }
    }, { time: scene.time, resolution, grain, hud });
    if (scene.boss) await page.evaluate(() => {
        // She takes no harm, so the fight runs the whole bench (she would go down, and the fight be cleared, in seconds).
        const her = preview.basement.elements.getEntities({ kind: 'character' })[0];
        preview.damage.adjust(({ target }) => target === her ? 0 : undefined);
        previewEnemies.bringHere(320, 'enemies:demoness');
        for (const d of [260, 300, 340]) previewEnemies.bringHere(d, 'enemies:ganger');
        previewEnemies.tryHazard();
        preview.ui.setValue('preview_weapon', 'pistol_fpx');
    });
    if (scene.at) await page.evaluate(at => { const me = preview.basement.elements.getEntities({ kind: 'character' })[0]; preview.basement.physics.updateBody(me, { position: at }); }, scene.at);
    // weather that has lasted: its state, and its cover (snow settled, puddles) where the preview keeps one
    if (scene.weather) await page.evaluate(([state, cover]) => { preview.weather.set(state, 'normal', { fade: 0 }); if (preview.weather.setCover) preview.weather.setCover(state, cover); }, scene.weather);
    if (zoom) await page.evaluate(zoom => preview.ui.setValue('options.zoom', zoom), zoom);
    if (scene.walk) await page.keyboard.down(scene.walk);
    const cdp = await context.newCDPSession(page);
    if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    await page.waitForTimeout(warmup * 1000);
    if (profile) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); await cdp.send('Profiler.start'); }
    await page.evaluate(() => { __bench.on = true; __bench.frames = []; });
    await page.waitForTimeout(seconds * 1000);
    const result = await page.evaluate(() => {
        __bench.on = false;
        const f = __bench.frames, sum = k => f.reduce((s, x) => s + x[k], 0), steps = sum('steps');
        const sorted = k => f.map(x => x[k]).sort((a, b) => a - b), p = (k, q) => { const s = sorted(k); return s[Math.min(s.length - 1, Math.floor(s.length * q))] ?? 0; };
        const { physics, camera } = preview.basement, view = camera.getVisibleBounds();
        const people = physics.elements.getEntities().filter(e => physics.rigs.getRig(e)), cars = physics.elements.getEntities().filter(e => e.kind === 'vehicle');
        const seen = e => { if (!view) return true; const [x, y] = e.position; return x >= view.left && x <= view.right && y >= view.top && y <= view.bottom; };
        return {
            frames: f.length, seconds: sum('gap') / 1000, fps: f.length / Math.max(.001, sum('gap') / 1000),
            frame_ms: { mean: sum('gap') / Math.max(1, f.length), p95: p('gap', .95) },
            step_ms: { mean: sum('step_ms') / Math.max(1, steps), per_frame: sum('step_ms') / Math.max(1, f.length) },
            draw_ms: { mean: sum('draw_ms') / Math.max(1, f.length), p95: p('draw_ms', .95) },
            steps_per_frame: steps / Math.max(1, f.length), resolution: camera.viewport.pixel_ratio, pixels: [camera.viewport.width, camera.viewport.height].map(v => Math.round(v * camera.viewport.pixel_ratio)),
            people: people.length, people_on_screen: people.filter(seen).length, vehicles: cars.length, entities: physics.elements.getEntities().length
        };
    });
    if (profile) { const { profile: data } = await cdp.send('Profiler.stop'); writeFileSync(profile.replace(/(\.cpuprofile)?$/, `-${id}.cpuprofile`), JSON.stringify(data)); result.top = topFunctions(data); }
    result.errors = errors.slice(0, 3);
    await context.close();
    return result;
}

/** The functions the most samples fell in (self time), from a CPU profile. */
function topFunctions(profile, n = 25) {
    const self = new Map(), dt = profile.timeDeltas, total = dt.reduce((s, v) => s + v, 0), byId = new Map(profile.nodes.map(node => [node.id, node]));
    profile.samples.forEach((id, i) => { const node = byId.get(id), f = node.callFrame, key = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; self.set(key, (self.get(key) ?? 0) + dt[i]); });
    return [...self].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(100 * v / total).toFixed(1).padStart(5)}%  ${k}`);
}

const page_file = arg('page', null) ?? (execFileSync(process.execPath, [join(root, 'tools/build-preview.mjs')]), join(root, 'DFAB Preview.html'));
const options = { throttle: Number(arg('throttle', 4)), seconds: Number(arg('seconds', 8)), warmup: Number(arg('warmup', 4)), resolution: arg('resolution', '2') === 'auto' ? 'auto' : Number(arg('resolution', 2)), profile: arg('profile', null), grain: arg('grain', 'on') !== 'off', hud: arg('hud', 'on') !== 'off', zoom: arg('zoom', null) === null ? null : Number(arg('zoom')), portrait: process.argv.includes('--portrait') };
const pick = arg('scene', null), browser = await chromium.launch(), report = { budget: BUDGET, options, scenes: {} };
try {
    for (const [id, scene] of Object.entries(SCENES)) {
        if (pick && pick !== id) continue;
        const r = report.scenes[id] = await runScene(browser, pathToFileURL(page_file).href, id, scene, options);
        console.log(`\n${id}: ${scene.note}`);
        console.log(`  ${r.fps.toFixed(1)} fps   frame ${r.frame_ms.mean.toFixed(1)} ms (p95 ${r.frame_ms.p95.toFixed(1)})   budget ${BUDGET.frame_ms.toFixed(1)} ms`);
        console.log(`  simulation ${r.step_ms.mean.toFixed(2)} ms a step × ${r.steps_per_frame.toFixed(2)} steps = ${r.step_ms.per_frame.toFixed(1)} ms a frame   drawing ${r.draw_ms.mean.toFixed(1)} ms (p95 ${r.draw_ms.p95.toFixed(1)})`);
        console.log(`  ${r.pixels.join('×')} pixels (${r.resolution}×)   ${r.people} people (${r.people_on_screen} in view, the rest resting)   ${r.vehicles} vehicles   ${r.entities} entities`);
        if (r.top) console.log(r.top.map(l => '    ' + l).join('\n'));
        if (r.errors.length) console.log('  errors:', r.errors);
    }
} finally { await browser.close(); }
const json = arg('json', null); if (json) writeFileSync(json, JSON.stringify(report, null, 2));
