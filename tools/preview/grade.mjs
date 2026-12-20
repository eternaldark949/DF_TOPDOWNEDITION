// Classic's cinematic drawer. The grade belongs to the device, independent of the current save.
const KEY = 'dfab.preview.colour_grade';
const slot = 'colour_grade';

export function colourGrade({ ui, render, storage, registry, time, screen }) {
    const { presets } = registry.getResource('screens:grade_presets');
    const sliders = screen.items[0].items.find(item => item.id === 'cg_body').items.filter(item => item.type === 'slider');
    const defaults = presets[0].values;
    // A soft-light wash above the world preserves classic's temperature and tint math.
    // It stays below the HUD when the renderer replaces its canvas.
    const wash = document.createElement('div');
    wash.style.cssText = 'position:absolute;inset:0;pointer-events:none;mix-blend-mode:soft-light';
    document.getElementById('view').after(wash);
    const profile = key => {
        const preset = presets.find(p => p.key === key);
        return { key, values: { ...preset.values } };
    };
    const looks = { manual: profile('none'), day: profile('amber_night'), night: profile('violet_rain') };
    let target = 'manual', preview = 'live', lastDark = -1;
    const status = message => ui.setValue('grade_status', message);
    const current = () => looks[target];
    const dominant = () => time.darkness >= .5 ? 'night' : 'day';
    const mixed = {};
    function draw(dark) {
        lastDark = dark;
        let g = current().values;
        if (preview === 'original') g = defaults;
        else if (target !== 'manual' && preview === 'live') {
            const day = looks.day.values, night = looks.night.values;
            for (const { id } of sliders) mixed[id] = day[id] + (night[id] - day[id]) * dark;
            g = mixed;
        }
        const effects = [];
        if (g.exposure || g.brightness !== 100 || g.contrast !== 100 || g.saturate !== 100) {
            effects.push({ type: 'grade', exposure: Math.log2((1 + g.exposure / 200) * g.brightness / 100),
                contrast: g.contrast / 100, saturation: g.saturate / 100 });
        }
        if (g.vignette) effects.push({ type: 'vignette', strength: g.vignette / 100 });
        render.setEffects(effects, { slot, keep_slot: true });
        const t = Math.round(g.temp * 2.5), m = Math.round(g.tint * 1.5);
        wash.hidden = !t && !m;
        wash.style.background = 'rgb(' + [128 + t + Math.max(0, m), 128 - m, 128 - t + Math.max(0, m)].join(',') + ')';
        wash.style.opacity = Math.max(Math.abs(g.temp), Math.abs(g.tint)) / 200;
    }
    function refresh() {
        const selected = presets.find(p => p.key === current().key);
        const auto = target !== 'manual';
        const name = selected?.key === 'none' ? 'None' : selected?.name ?? 'Custom';
        ui.setValue('grade', { ...current().values });
        ui.setValue('grading', { label: auto && preview === 'live' ? Math.round(time.darkness * 100) + '% night' : name,
            auto, [target]: true, before: preview === 'original', after: preview === 'live',
            ...(selected ? { [selected.key]: true } : {}) });
        draw(time.darkness);
    }
    function save() {
        status('');
        try { storage.write(KEY, JSON.stringify({ target, looks })); }
        catch { status('Applied for this session only'); }
    }
    function change(next, preset = null) {
        looks[target] = { key: preset?.key, values: { ...next } };
        preview = target === 'manual' ? 'live' : 'edit';
        refresh(); save();
    }
    // Accept Classic exports and plain slider objects. Never assign arbitrary imported keys.
    function read(data) {
        const source = data?.values ?? data, result = { ...defaults };
        let count = 0;
        for (const { id, min, max } of sliders) {
            const n = source?.[id];
            if (!Number.isFinite(n)) continue;
            result[id] = Math.round(Math.max(min, Math.min(max, n)));
            count++;
        }
        if (!count) throw new Error('No grade values');
        return result;
    }
    try {
        const saved = JSON.parse(storage.read(KEY));
        if (saved?.looks) {
            for (const id of Object.keys(looks)) {
                const item = saved.looks[id];
                looks[id] = { key: item.key, values: read(item) };
            }
            if (Object.hasOwn(looks, saved.target)) target = saved.target;
        } else if (saved) looks.manual = { key: saved.key, values: read(saved) };
    } catch { /* Defaults on first use or a damaged preference. */ }
    status(''); refresh();
    ui.on('grade_mode', ({ data: { mode } }) => {
        if (mode === 'auto') {
            if (target === 'manual') target = dominant();
        } else target = mode;
        preview = mode === 'night' || mode === 'day' ? 'edit' : 'live';
        refresh(); save();
    });
    ui.on('set', ({ path, value }) => {
        if (!path.startsWith('grade.')) return;
        const id = path.slice(6);
        if (Object.hasOwn(defaults, id)) change({ ...current().values, [id]: value });
    });
    ui.on('grade_preset', ({ data }) => {
        const preset = presets.find(p => p.key === data.key);
        if (preset) change(preset.values, preset);
    });
    ui.on('open', ({ screen }) => {
        if (screen !== slot) return;
        if (target !== 'manual') target = dominant();
        refresh();
    });
    ui.on('grade_before', () => { preview = 'original'; refresh(); });
    ui.on('grade_after', () => { preview = 'live'; refresh(); });
    ui.on('close', ({ screen }) => {
        if (screen !== slot) return;
        status('');
        if (preview !== 'live') { preview = 'live'; refresh(); }
    });
    ui.on('grade_export', () => {
        const { key, values } = current();
        const selected = presets.find(p => p.key === key);
        const name = selected && selected.key !== 'none' ? selected.name : 'Custom';
        const data = { game: 'DFAB', kind: 'colour-grade', version: 1, name, exportDate: new Date().toISOString(), values };
        const link = document.createElement('a');
        link.download = 'dfab_grade_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_') + '.json';
        link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    });
    ui.on('grade_import', () => {
        const file = document.createElement('input');
        file.type = 'file'; file.accept = '.json,application/json';
        file.onchange = async () => {
            const source = file.files[0];
            if (!source) return;
            try {
                if (source.size > 65536) throw new Error('Too large');
                const next = read(JSON.parse(await source.text()));
                if (ui.top === slot) { change(next); status('Grade imported'); }
            } catch { status('Choose a valid DFAB grade JSON file (64 KB max).'); }
        };
        file.click();
    });

    // The menu handles keys and gamepads. Capture just the track for touch and mouse drags.
    ui.root.addEventListener('pointerdown', event => {
        const track = event.target.closest('.cg .ui-track');
        if (!track || !event.isPrimary || event.button !== 0 || ui.top !== slot) return;
        const id = track.closest('[data-ui-item]').dataset.uiItem;
        const { min, max } = sliders.find(s => s.id === id);
        ui.focus(id, slot);
        const move = e => {
            const rect = track.getBoundingClientRect();
            const share = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            const value = Math.round(min + share * (max - min));
            if (value !== current().values[id]) ui.setValue('grade.' + id, value);
        };
        track.setPointerCapture(event.pointerId);
        track.onpointermove = move;
        track.onlostpointercapture = () => { track.onpointermove = null; };
        move(event);
    });
    return {
        afterPhysics() {
            if (target === 'manual' || preview !== 'live') return;
            const dark = time.darkness;
            if (dark !== lastDark) draw(dark);
        }
    };
}
