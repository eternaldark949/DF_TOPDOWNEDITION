// Feed the HUD from completed frames. Cadence includes waiting for the display,
// whereas frame work measures only the time spent inside an accepted Lobby frame.
const KEY = 'dfab.preview.profiler';
const MODES = ['off', 'compact', 'full'];
const colour = ms => ms < 12 ? '#9be8dc' : ms < 17.5 ? '#ffc248' : '#ff6a78';

export function previewProfiler(engine) {
    const { ui, basement: { profiler } } = engine;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { /* storage is optional */ }
    const state = { visible: false, expanded: false, rows: [], samples: [], fps: '--', ms: '--', work: '--' };
    const persist = () => {
        try { localStorage.setItem(KEY, JSON.stringify({ mode: ui.getValue('options.profiler'), position: ui.getValue('profiler_position') })); }
        catch { /* continue in memory */ }
    };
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
        state.arrow = state.expanded ? 'Collapse profiler' : 'Expand profiler';
        if (!state.expanded) state.rows = [];
        if (!state.visible) Object.assign(state, { samples: [], fps: '--', ms: '--', work: '--' });
        refresh = 0;
        persist();
    });
    ui.on('profiler_fold', () => ui.setValue('options.profiler', state.expanded ? 'compact' : 'full'));
    ui.setValue('options.profiler', MODES.includes(saved?.mode) ? saved.mode : 'off');

    return (elapsed, now) => {
        if (!state.visible || !(elapsed > 0)) return;
        state.samples.push({ value: elapsed, color: colour(elapsed) });
        if (state.samples.length > 48) state.samples.shift();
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
        const max = Math.max(4, report.rows[0]?.self_ms ?? 0);
        state.rows = report.rows.map(({ name, self_ms }) => {
            const parts = name.split('.');
            const hook = parts[0] === 'systems' && parts.length >= 3;
            const group = hook ? parts.pop().replace('Physics', ' physics') : parts.length > 1 ? parts[0] : '';
            const label = group ? parts.slice(1).join('.') : name;
            return { group, label: label.replaceAll('_', ' '), text: self_ms.toFixed(2), value: self_ms / max };
        });
    };
}
