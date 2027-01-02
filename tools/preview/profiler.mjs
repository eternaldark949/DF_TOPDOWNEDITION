// Feed the HUD from completed frames. Cadence includes waiting for the display,
// whereas frame work measures only the time spent inside an accepted Lobby frame.
const KEY = 'dfab.preview.profiler';
const MODES = ['off', 'compact', 'full'];
const colour = ms => ms < 12 ? '#9be8dc' : ms < 17.5 ? '#ffc248' : '#ff6a78';

export function previewProfiler(engine) {
    const { ui, basement: { profiler } } = engine;
    const cacheSamples = [], device = deviceSpeed();
    let renderer, saved;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage is optional */ }
    const state = { visible: false, expanded: false, rows: [], samples: [], fps: '--', ms: '--', work: '--' };
    const persist = () => {
        try { localStorage.setItem(KEY, JSON.stringify({ mode: ui.getValue('options.profiler'), position: ui.getValue('profiler_position'), best_ms: device.best })); }
        catch { /* continue in memory */ }
    };
    device.best = saved?.best_ms;
    ui.provide('timings', state);
    ui.setValue('profiler_position', saved?.position);
    let after = 0, refresh = 0, started = false;
    ui.on('set', ({ path, value }) => {
        if (path === 'profiler_position') persist();
        if (path !== 'options.profiler' || !MODES.includes(value)) return;
        if (!state.visible && value !== 'off') {
            started = !profiler.enabled;
            after = profiler.summary(1).frame;
            if (started) profiler.configure({ enabled: true });
        }
        if (value === 'off' && started) {
            // A controller can change a setting during a simulation step.
            const stop = () => { if (ui.getValue('options.profiler') === 'off') profiler.configure({ enabled: false }); };
            if (profiler.recording) queueMicrotask(stop);
            else stop();
            started = false;
        }
        state.visible = value !== 'off';
        state.expanded = value === 'full';
        if (!state.expanded) cacheSamples.length = 0;
        state.arrow = state.expanded ? 'Collapse profiler' : 'Expand profiler';
        if (!state.visible) Object.assign(state, { rows: [], samples: [], fps: '--', ms: '--', work: '--' });
        refresh = 0;
        persist();
    });
    ui.on('profiler_fold', () => ui.setValue('options.profiler', state.expanded ? 'compact' : 'full'));
    ui.setValue('options.profiler', MODES.includes(saved?.mode) ? saved.mode : 'off');

    return (elapsed, now) => {
        if (!state.visible || !(elapsed > 0)) return;
        state.samples.push({ value: elapsed, color: colour(elapsed) });
        if (state.samples.length > 48) state.samples.shift();
        if (state.expanded) {
            if (device.sample(now)) persist();
            const render = engine.basement.render;
            const cache = render.getPictureStatistics();
            if (renderer !== render.renderer_id || cacheSamples.at(-1)?.max_bytes !== cache?.max_bytes) {
                cacheSamples.length = 0;
                refresh = 0;
            }
            renderer = render.renderer_id;
            if (cache) cacheSamples.push(cache);
            if (cacheSamples.length > 30) cacheSamples.shift();
        }
        if (now < refresh) return;
        refresh = now + 300;
        const recent = state.samples.slice(-30);
        const ms = recent.reduce((sum, sample) => sum + sample.value, 0) / recent.length;
        state.fps = String(Math.round(1000 / ms));
        state.ms = ms.toFixed(1);
        state.color = colour(ms);
        if (!state.expanded) return;
        const report = profiler.summary(30, after);
        state.work = report.count ? report.duration_ms.toFixed(2) : '--';
        state.rows = profilerRows(report.rows);
        if (cacheSamples.length) state.rows.splice(1, 0, cacheRow(cacheSamples, engine.basement.render.getIdlePictureBytes(60)));
        const { packets } = engine.basement.render.getStatistics(), { pixel_ratio } = engine.basement.camera.viewport;
        state.rows.splice(1, 0, deviceRow({ report, frame_ms: ms, packets, pixel_ratio, speed: device.speed }));
    };
}

const RENDER_DETAILS = {
    looks: {
        visibility: 'Visibility checks', artwork: 'Entity artwork', components: 'Component assembly',
        materials: 'Materials & textures', projection: 'Height & perspective', meshes: 'Cloth & meshes',
        effects: 'Visual effects', submission: 'Draw submission', stamps: 'Parked car pictures'
    },
    backend: {
        setup: 'Frame & pass setup', transforms: 'Transforms', clipping: 'Clipping & masks',
        shapes: 'Geometry', styles: 'Materials & styles', pictures: 'Picture reuse',
        build: 'Picture builds', vector: 'Vector fallback', sprites: 'Sprites & images', text: 'Text',
        soft: 'Shadow & blur draws', soften: 'Layer softening', composite: 'Layer compositing', grade: 'Layer grading'
    },
    level: {
        night: 'Night setup', grid: 'Light grid', rooms: 'Room lighting', occlusion: 'Night occlusion',
        layer: 'Light layer & tiles', live_lights: 'Live light shapes', surface_lights: 'Surface lighting',
        submission: 'Light submission', glare: 'Glare', particles: 'Particles', particle_lights: 'Particle lighting'
    }
};
const title = name => name === 'ui' ? 'UI' : name[0].toUpperCase() + name.slice(1).replaceAll('_', ' ');

// Sum self times only. In particular, lighting called from Looks already has
// its own row, and the backend is measured inside endFrame.
export function profilerRows(rows) {
    const groups = new Map(), details = new Map();
    for (const { name, self_ms } of rows) {
        const [group, ...parts] = name.split('.');
        if (!groups.has(group)) groups.set(group, []);
        if (group === 'rendering' && Object.hasOwn(RENDER_DETAILS, parts[0])) {
            const [category, part] = parts;
            if (!details.has(category)) details.set(category, []);
            // Only show backend-specific operations and individual effects when used.
            const label = !part ? 'Other ' + category : part === 'webgl' ? 'WebGL shape calls'
                : RENDER_DETAILS[category][part] ?? title(part.replace(/^effect_/, 'FX '));
            details.get(category).push({ id: name, label, ms: self_ms });
            continue;
        }
        const hook = group === 'systems' && parts.length > 1 ? parts.pop().replace('Physics', ' physics') : '';
        groups.get(group).push({ id: name, group: hook, label: title(parts.join('.') || name), ms: self_ms });
    }
    const branch = (id, children) => ({
        id, label: title(id), ms: children.reduce((sum, row) => sum + row.ms, 0),
        children: children.sort((a, b) => b.ms - a.ms)
    });
    for (const [category, children] of details) {
        // Distinguish a missing operation (unused or filtered out) from a measured 0.00 ms.
        for (const [part, label] of Object.entries(RENDER_DETAILS[category])) {
            const id = `rendering.${category}.${part}`;
            if (!children.some(row => row.id === id)) children.push({ id, label, ms: 0, text: '—' });
        }
        groups.get('rendering').push(branch(category, children));
    }
    const roots = Array.from(groups, ([id, children]) => branch(id, children)).sort((a, b) => b.ms - a.ms);
    const max = Math.max(4, roots[0]?.ms ?? 0);
    const format = ({ ms, children, ...row }) => ({
        ...row, text: row.text ?? ms.toFixed(2), value: ms / max, children: children?.map(format)
    });
    return roots.map(format);
}

// The same small sum, timed about once a second: it never changes, so when it takes longer the device has slowed (heat,
// battery saving), not the game. The best time is kept between visits, so a phone that is already warm still shows it.
const SUM = 1.5e6;
export function deviceSpeed(time = () => performance.now(), work = sum) {
    const recent = []; let next = 0, runs = 0, best = null;
    return {
        get best() { return best; },
        set best(ms) { if (ms > 0 && Number.isFinite(ms)) best = ms; },
        /** How fast the device runs now against its best, 0 to 1; null until measured. */
        get speed() { return recent.length ? Math.min(1, best / [...recent].sort((a, b) => a - b)[recent.length >> 1]) : null; },
        /** Measures when a second has passed; true when it set a new best. */
        sample(now) {
            if (now < next) return false;
            next = now + 1000;
            const start = time(); work(); const ms = time() - start;
            if (++runs <= 3 || !(ms > 0)) return false;   // (the first runs are slow until the browser has compiled it)
            recent.push(ms); if (recent.length > 5) recent.shift();
            // (a new best needs three runs that agree, so one lucky reading does not set it)
            const third = [...recent].sort((a, b) => a - b)[2];
            if (third === undefined || (best !== null && third >= best)) return false;
            best = third; return true;
        }
    };
}
let kept = 0;
function sum() { let h = kept; for (let i = 0; i < SUM; i++) h = Math.imul(h ^ i, 16777619); kept = h; }

// What makes every row grow or shrink together, which no one row can show: the device's own speed, how many steps of
// the simulation a slow frame has to catch up on, how much there is to draw, and the time spent outside the frame.
export function deviceRow({ report, frame_ms, packets, pixel_ratio, speed }) {
    const steps = report.rows.find(row => row.name === 'physics.step')?.calls ?? 0;
    const simulated = report.rows.reduce((ms, { name, self_ms }) => /^physics\.|^systems\..*(before|after)Physics$/.test(name) ? ms + self_ms : ms, 0);
    const outside = Math.max(0, frame_ms - report.duration_ms), percent = speed === null ? '—' : Math.round(speed * 100) + '%';
    const row = (id, label, text, value) => ({ id: 'device.' + id, label, text, value: Math.min(1, value) });
    return {
        id: 'device', label: 'Device speed', text: percent, value: speed ?? 0,
        children: [
            row('steps', 'Steps / frame', steps.toFixed(1), steps / 5),
            row('step', 'Ms / step', steps ? (simulated / steps).toFixed(2) : '—', steps ? simulated / steps / 16.7 : 0),
            row('draws', 'Shapes & pictures', String(packets), packets / 3000),
            row('resolution', 'Resolution', pixel_ratio.toFixed(2) + '×', pixel_ratio / 2),
            row('outside', 'Outside & waiting', outside.toFixed(2), frame_ms ? outside / frame_ms : 0)
        ]
    };
}

// Keep cache counts out of the timing tree. Rate uses displayed requests only.
function cacheRow(samples, idle) {
    const { bytes, max_bytes, pictures, layer_bytes } = samples.at(-1);
    const sum = key => samples.reduce((n, sample) => n + sample[key], 0);
    const hits = sum('hits'), builds = sum('builds'), prepared = sum('prepared'), fallback = sum('fallbacks');
    const draws = hits + builds - prepared + fallback;
    const row = (id, label, text, value) => ({ id: 'cache.' + id, label, text: String(text), value });
    const perFrame = (key, label, count) => row(key, label, (count / samples.length).toFixed(1), count / Math.max(1, draws));
    return {
        id: 'cache', label: 'Picture cache hits', text: draws ? Math.round(100 * hits / draws) + '%' : '—',
        value: draws ? hits / draws : 0,
        children: [
            row('memory', 'MiB of ' + Math.round(max_bytes / 1048576), (bytes / 1048576).toFixed(1), bytes / max_bytes),
            row('idle', 'Idle MiB (60f)', idle == null ? '—' : (idle / 1048576).toFixed(1), idle / max_bytes),
            row('layers', 'Layer MiB', (layer_bytes / 1048576).toFixed(1), layer_bytes / max_bytes),
            row('pictures', 'Stored pictures', pictures, bytes / max_bytes),
            perFrame('hits', 'Hits / frame', hits),
            perFrame('builds', 'Builds / frame', builds),
            perFrame('prepared', 'Preloads / frame', prepared),
            perFrame('evictions', 'Evictions / frame', sum('evictions')),
            perFrame('fallbacks', 'Fallbacks / frame', fallback)
        ]
    };
}
