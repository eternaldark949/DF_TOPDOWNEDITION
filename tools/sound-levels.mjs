// HOW FAR EACH SOUND STANDS OVER THE MUSIC. Renders every sound and hum with the game's own audio in a headless page and
// scores it: its clearest moment (23 ms), in the band where it rises most over the music there, in dB. A long wash of
// noise and a short click of the same loudness score differently, as they are heard differently: the music hides the wash.
//   node tools/sound-levels.mjs            every sound against its group in `sounds:levels`
//   node tools/sound-levels.mjs --music    the music's own level in each band, for `sounds:levels`.music
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';

/** Runs in the page: `{scores: {<id>: dB}}`, or with `music` true `{music: [dB, ...]}` (the middle of its tracks as the maps play them). */
export const measureInPage = async music => {
    const audio = preview.basement.audio, Backend = audio.backend.constructor, registry = preview.directory.assets, sr = 44100, N = 1024;
    const L = registry.getResource('sounds:levels'), edges = L.bands, window = Float64Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N));
    const spectrum = (x, from) => {   // (power in each band of the N samples at `from`)
        const re = new Float64Array(N), im = new Float64Array(N);
        for (let i = 0, j = 0; i < N; i++) { re[j] = (x[from + i] ?? 0) * window[i]; let m = N >> 1; while (m >= 1 && j & m) { j ^= m; m >>= 1; } j |= m; }
        for (let s = 2; s <= N; s *= 2) for (let k = 0; k < s / 2; k++) {
            const c = Math.cos(2 * Math.PI * k / s), d = -Math.sin(2 * Math.PI * k / s);
            for (let i = k; i < N; i += s) { const o = i + s / 2, a = re[o] * c - im[o] * d, b = re[o] * d + im[o] * c; re[o] = re[i] - a; im[o] = im[i] - b; re[i] += a; im[i] += b; }
        }
        return edges.slice(1).map((hi, b) => { let sum = 0; for (let k = Math.ceil(edges[b] * N / sr); k < hi * N / sr; k++) sum += re[k] ** 2 + im[k] ** 2; return sum; });
    };
    const dB = v => 10 * Math.log10(v + 1e-9);
    if (music) {
        const tracks = new Map(); for (const id of registry.listResources({ kind: 'map' })) for (const m of registry.getResource(id).audio?.music ?? []) tracks.set(m.track, Math.max(tracks.get(m.track) ?? 0, m.volume ?? 1));
        const each = [];
        for (const [track, volume] of tracks) {
            const buffer = await audio.backend.file(track); if (!buffer) continue;
            const x = buffer.getChannelData(0), rows = []; for (let at = 0; at + N < x.length; at += Math.floor(x.length / 1500)) rows.push(spectrum(x, at));
            each.push(edges.slice(1).map((_, b) => { const s = rows.map(r => r[b]).sort((a, c) => a - c); return dB(s[Math.floor(s.length * .6)] * (volume * L.music_volume) ** 2); }));
        }
        return { music: edges.slice(1).map((_, b) => { const s = each.map(e => e[b]).sort((a, c) => a - c); return Math.round(s[s.length >> 1] * 10) / 10; }) };
    }
    const scores = {};
    for (const kind of ['sound', 'hum']) for (const id of registry.listResources({ kind })) {
        const call = kind === 'sound' ? 'play' : 'hold', keep = audio.backend[call]; let asked = null, sum = 0;
        audio.backend[call] = (record, options) => { asked = [record, options]; return { set() {}, stop() {} }; };
        try { if (kind === 'sound') audio.playSound(id); else audio.holdSound(id, { open: .5, lift: .5 }).stop(); } finally { audio.backend[call] = keep; }
        if (!asked || asked[0].steps?.some(s => s.shape === 'file')) continue;
        const TIMES = 4;   // (noise falls out a little different each time: the middle of a few)
        for (let time = 0; time < TIMES; time++) {
            const context = new OfflineAudioContext(1, sr * 1.6, sr), out = new Backend({ context }); let best = -Infinity;
            // (the same noise every run, so a score never wanders)
            const random = Math.random; let seed = 7919 * (time + 1); Math.random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
            try { out[call](asked[0], { ...asked[1], pan: 0, ...(kind === 'sound' ? { rate: 1, volume: asked[0].volume } : {}) }); } finally { Math.random = random; }   // (without its wander)
            const x = (await context.startRendering()).getChannelData(0);
            for (let at = 0; at + N < x.length; at += N / 4) spectrum(x, at).forEach((p, b) => { best = Math.max(best, dB(p) - L.music[b]); });
            sum += best;
        }
        scores[id] = Math.round(sum / TIMES * 10) / 10;
    }
    return { scores };
};

/** What is out of its group's range, or in no group: a line each. */
export function outOfBalance(levels, scores, wander = 1) {   // (`wander`: what another browser's audio may move a score by)
    const told = [], group = new Map(Object.entries(levels.groups).flatMap(([name, g]) => g.sounds.map(id => [id, { name, ...g }])));
    for (const [id, score] of Object.entries(scores)) {
        const g = group.get(id); if (!g) { told.push(`${id} is in no group of sounds:levels`); continue; }
        if (Math.abs(score - g.at) > g.within + wander) told.push(`${id} stands ${score} dB over the music; ${g.name} stand ${g.at} give or take ${g.within}`);
    }
    return told;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    execFileSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'build-preview.mjs')]);   // (the page is built, never committed)
    const { chromium } = createRequire(import.meta.url)('playwright'), browser = await chromium.launch({ executablePath: process.env.CHROME ?? undefined, args: ['--no-sandbox', '--use-angle=swiftshader'] });
    try {
        const page = await browser.newPage(); await page.goto(pathToFileURL(join(dirname(fileURLToPath(import.meta.url)), '..', 'DFAB Preview.html')).href + '?nomenu#apt_949');
        await page.waitForFunction(() => globalThis.preview?.running && preview.active_level, null, { timeout: 120000 });
        const got = await page.evaluate(measureInPage, process.argv.includes('--music'));
        if (got.music) console.log(JSON.stringify(got.music));
        else {
            const levels = await page.evaluate(() => preview.directory.assets.getResource('sounds:levels'));
            if (process.argv.includes('--json')) console.log(JSON.stringify(got.scores));
            else { for (const [id, s] of Object.entries(got.scores).sort((a, b) => b[1] - a[1])) console.log(`${String(s).padStart(6)}  ${id}`); console.log(outOfBalance(levels, got.scores).join('\n') || 'Every sound is in its place.'); }
        }
    } finally { await browser.close(); }
}
