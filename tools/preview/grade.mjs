// Classic's cinematic drawer. The grade belongs to the device, independent of the current save.
const KEY = 'dfab.preview.colour_grade';
const slot = 'colour_grade';

export function colourGrade({ ui, render, storage, registry, screen }) {
    const { presets } = registry.getResource('screens:grade_presets');
    const sliders = screen.items[0].items.find(item => item.id === 'cg_body').items.filter(item => item.type === 'slider');
    const defaults = presets[0].values;
    // A soft-light wash above the world preserves classic's temperature and tint math.
    // It stays below the HUD when the renderer replaces its canvas.
    const wash = document.createElement('div');
    wash.style.cssText = 'position:absolute;inset:0;pointer-events:none;mix-blend-mode:soft-light';
    document.getElementById('view').after(wash);
    let values = { ...defaults }, selected = presets[0], original = false;
    const status = message => ui.setValue('grade_status', message);
    function apply() {
        const g = original ? defaults : values;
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
        ui.setValue('grading', { label: selected?.key === 'none' ? 'None' : selected?.name ?? 'Custom',
            before: original, after: !original, ...(selected ? { [selected.key]: true } : {}) });
    }
    function change(next, preset = null) {
        selected = preset; values = { ...next }; original = false;
        ui.setValue('grade', { ...values }); status(''); apply();
        try { storage.write(KEY, JSON.stringify({ key: selected?.key, values })); }
        catch { status('Applied for this session only'); }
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
        if (saved) {
            values = read(saved);
            selected = presets.find(p => p.key === saved.key);
        }
    } catch { /* Defaults on first use or a damaged preference. */ }
    ui.setValue('grade', { ...values }); status(''); apply();
    ui.on('set', ({ path, value }) => {
        if (!path.startsWith('grade.')) return;
        const id = path.slice(6);
        if (Object.hasOwn(defaults, id)) change({ ...values, [id]: value });
    });
    ui.on('grade_preset', ({ data }) => {
        const preset = presets.find(p => p.key === data.key);
        if (preset) change(preset.values, preset);
    });
    ui.on('grade_before', () => { original = true; apply(); });
    ui.on('grade_after', () => { original = false; apply(); });
    ui.on('close', ({ screen }) => {
        if (screen !== slot) return;
        status('');
        if (original) { original = false; apply(); }
    });
    ui.on('grade_export', () => {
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
            if (value !== values[id]) ui.setValue('grade.' + id, value);
        };
        track.setPointerCapture(event.pointerId);
        track.onpointermove = move;
        track.onlostpointercapture = () => { track.onpointermove = null; };
        move(event);
    });
}
