// Classic's cinematic drawer, made precise. The grade belongs to the device, independent of the current save. Manual, and
// Day and Night in a place with one look of its own, lie over what the place shows. In a place with a day and a night of its
// own (the city), Day and Night are that place's own two looks: they open on its data's numbers, and what is tuned stands in
// for them (level.setLook), kept for that place alone.
const KEY = 'dfab.preview.colour_grade';
const slot = 'colour_grade';

// The grade's numbers and the engine's: sliders are percent (exposure is classic's, half a percent of light a step).
const hundredth = v => Math.round(v * 1000) / 10;
const hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const blend = (a, b, k) => typeof a === 'string' ? hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * k)) : a + (b - a) * k;
// Every effect but the grade itself, in the order it is laid: the dials that turn it on (at 0 it is not laid), and each of its fields as [dial, how many of the
// dial make one]. A dial with no number is a colour. `even`: rounded to a pair.
const even = 2, turn = 180 / Math.PI, EFFECTS = [
    ['shadows', ['sh_lift', 'sh_crush', 'sh_tint'], { lift: ['sh_lift', 100], crush: ['sh_crush', 100], amount: ['sh_tint', 100], color: ['sh_color'] }],
    ['rolloff', ['lift', 'core'], { lift: ['lift', 100], core: ['core', 100], color: ['core_color'] }],
    ['bloom', ['bloom'], { strength: ['bloom', 100], threshold: ['bloom_from', 100], radius: ['bloom_size', 1], color: ['bloom_color'] }, { soft: true }],
    ['fog_glow', ['fog'], { strength: ['fog', 100], radius: ['fog_size', 1] }],
    ['star_glow', ['star'], { strength: ['star', 100], length: ['star_length', 1], rays: ['star_rays', 1, even] }],
    ['blur', ['blur'], { radius: ['blur', 1], clear: ['blur_clear', 100], feather: ['blur_soft', 100], band: ['blur_band', 1] }],
    ['motion_blur', ['motion'], { length: ['motion', 1], angle: ['motion_angle', turn], clear: ['motion_clear', 100], feather: ['motion_soft', 100] }],
    ['bokeh', ['bokeh'], { radius: ['bokeh', 1], highlights: ['bokeh_light', 100], threshold: ['bokeh_from', 100], rim: ['bokeh_rim', 100], vary: ['bokeh_vary', 100], blades: ['bokeh_sides', 1, even], clear: ['bokeh_clear', 100], feather: ['bokeh_soft', 100] }],
    ['aberration', ['aberration'], { amount: ['aberration', 1] }],
    ['vignette', ['vignette'], { strength: ['vignette', 100], radius: ['vignette_size', 100], softness: ['vignette_soft', 100], color: ['vignette_color'] }],
    ['grain', ['grain'], { amount: ['grain', 100], size: ['grain_size', 1] }]
];
const LEAST = { radius: .5, length: 1 };   // (a size eased in at dusk starts from the least there is)
const JEWELS = { bokeh: 24, bokeh_light: 50, bokeh_from: 45, bokeh_rim: 100, bokeh_vary: 80, bokeh_sides: 6, bokeh_clear: 30, bokeh_soft: 30 };
const OWN = ['grade', ...EFFECTS.map(([type]) => type)];
/** What a grade's values do to the picture, as effects. */
export function effectsOf(g) {
    const out = [];
    if (g.exposure || g.brightness !== 100 || g.contrast !== 100 || g.saturate !== 100 || g.curve || g.wash || g.filter) out.push({ type: 'grade', exposure: Math.log2((1 + g.exposure / 200) * g.brightness / 100),
        contrast: g.contrast / 100, saturation: g.saturate / 100, curve: g.curve / 100, hue: g.wash_color, hue_amount: g.wash / 100, tint: g.filter_color, tint_amount: g.filter / 100 });
    for (const [type, on, fields, more = {}] of EFFECTS) {
        if (!on.some(id => g[id])) continue;
        const e = { type, ...more };
        for (const [field, [id, per, pair]] of Object.entries(fields)) e[field] = per === undefined ? g[id] : field === 'band' ? g[id] >= .5 : pair ? Math.round(g[id] / pair) * pair : Math.max(LEAST[field] ?? -Infinity, g[id] / per);
        out.push(e);
    }
    return out;
}
/** A place's look (its `day` or `night` record, filled in) as a grade's values. */
export function valuesOf(record, defaults) {
    const out = { ...defaults }, of = type => (Array.isArray(record.effects) ? record.effects : []).find(e => e.type === type);
    const put = (fields, from) => { for (const [id, v] of Object.entries(fields)) if (v !== undefined) out[id] = v; return from; };
    const pc = v => v === undefined ? undefined : hundredth(v), g = of('grade');
    if (g) put({ exposure: g.exposure === undefined ? undefined : Math.round((2 ** g.exposure - 1) * 2000) / 10, contrast: pc(g.contrast), saturate: pc(g.saturation), curve: pc(g.curve), wash: pc(g.hue_amount), wash_color: g.hue, filter: pc(g.tint_amount), filter_color: g.tint });
    for (const [type, , fields] of EFFECTS) {
        const e = of(type); if (!e) continue;
        put(Object.fromEntries(Object.entries(fields).map(([field, [id, per]]) => [id, e[field] === undefined || per === undefined ? e[field] : Math.round(e[field] * per * 10) / 10])));
    }
    if (record.tint) out.dark_color = hex(record.tint.match(/[\d.]+/g).slice(0, 3).map(Number));
    if (record.grade) put({ dark_wash: pc(record.grade.hue_amount), dark_wash_color: record.grade.hue, dark_filter: pc(record.grade.tint_amount), dark_filter_color: record.grade.tint });
    return out;
}
/** A grade's values as the fields they set on a place's record: effects it does not hold (a star glow) stay, and so does how deep the dark is. */
export function recordOf(g, own) {
    const out = { effects: [...effectsOf(g), ...(Array.isArray(own.effects) ? own.effects : []).filter(e => !OWN.includes(e.type))] };
    if (own.tint) Object.assign(out, { tint: `rgba(${rgb(g.dark_color).join(',')},${own.tint.match(/[\d.]+/g)[3] ?? 1})`,
        grade: { ...own.grade, hue: g.dark_wash_color, hue_amount: g.dark_wash / 100, tint: g.dark_filter_color, tint_amount: g.dark_filter / 100 } });
    return out;
}

export function colourGrade({ ui, render, storage, registry, time, screen }) {
    const { presets } = registry.getResource('screens:grade_presets');
    const all = items => items.flatMap(item => [item, ...all(item.items ?? [])]), dials = all(screen.items).filter(item => item.type === 'slider' || item.type === 'color');
    const defaults = presets[0].values;
    // A soft-light wash above the world preserves classic's temperature and tint math.
    // It stays below the HUD when the renderer replaces its canvas.
    const wash = document.createElement('div');
    wash.style.cssText = 'position:absolute;inset:0;pointer-events:none;mix-blend-mode:soft-light';
    document.getElementById('view').after(wash);
    const profile = key => {
        const preset = presets.find(p => p.key === key);
        return { key, values: { ...defaults, ...preset.values } };
    };
    const looks = { manual: profile('none'), day: profile('amber_night'), night: profile('violet_rain') };
    // The place's own day and night, while it has both: { id, shipped: {day, night}, looks: {day?, night?} as tuned }.
    const places = {};
    let target = 'manual', preview = 'live', lastDark = -1, advanced = false, lens = false, folded = false, position, place = null, laid = false, at = null, context = null;
    const status = message => ui.setValue('grade_status', message);
    const current = () => place && target !== 'manual' ? places[place.id]?.[target] ?? { key: 'place', values: place.shipped[target] } : looks[target];
    const dominant = () => time.darkness >= .5 ? 'night' : 'day';
    const mixed = {};
    /** She came to a level: a place with a day and a night of its own is tuned itself. */
    function arrive(where, level) {
        const d = level?.definition; context = where; at = level; laid = false;
        place = level?.day_night && d?.day && d.night && level.setLook ? { id: level.level_id, own: d, shipped: { day: valuesOf(d.day, defaults), night: valuesOf(d.night, defaults) } } : null;
        refresh();
    }
    /** The place's own look as tuned, or as its data has it (laid only when there is something to lay). */
    function layPlace() {
        if (!place) return;
        const tuned = preview !== 'original' && target !== 'manual' ? places[place.id] : null, dark = target !== 'manual' && preview !== 'live' && ui.isOpen(slot) ? (target === 'night' ? 1 : 0) : null;
        const look = {}; for (const k of ['day', 'night']) if (tuned?.[k]) look[k] = recordOf(tuned[k].values, place.own[k]);
        const any = dark !== null || look.day || look.night; if (!any && !laid) return;
        at.setLook(context, { ...look, dark }); laid = !!any;
    }
    function draw(dark) {
        lastDark = dark;
        const own = place && target !== 'manual';
        let g = current().values;
        if (preview === 'original') g = defaults;
        else if (target !== 'manual' && preview === 'live') {
            const day = own ? places[place.id]?.day?.values ?? place.shipped.day : looks.day.values, night = own ? places[place.id]?.night?.values ?? place.shipped.night : looks.night.values;
            for (const { id } of dials) mixed[id] = blend(day[id], night[id], dark);
            g = mixed;
        }
        render.setEffects(own ? null : effectsOf(g), { slot, keep_slot: true });
        const t = Math.round(g.temp * 2.5), m = Math.round(g.tint * 1.5);
        wash.hidden = !t && !m;
        wash.style.background = 'rgb(' + [128 + t + Math.max(0, m), 128 - m, 128 - t + Math.max(0, m)].join(',') + ')';
        wash.style.opacity = Math.max(Math.abs(g.temp), Math.abs(g.tint)) / 200;
    }
    function refresh() {
        const key = current().key, selected = presets.find(p => p.key === key);
        const auto = target !== 'manual';
        const name = key === 'place' ? 'Built-in' : selected?.key === 'none' ? 'None' : selected?.name ?? 'Custom';
        ui.setValue('grade', { ...current().values });
        ui.setValue('grading', { label: auto && preview === 'live' ? Math.round(time.darkness * 100) + '% night' : name,
            auto, [target]: true, before: preview === 'original', after: preview === 'live',
            has_place: !!place && auto, place: key === 'place', advanced, lens, open: !folded, fold: folded ? '▸' : '▾', dark: advanced && !!place && target === 'night',
            ...(selected ? { [selected.key]: true } : {}) });
        layPlace(); draw(time.darkness);
    }
    function save() {
        status('');
        try { storage.write(KEY, JSON.stringify({ target, looks, places, position, folded })); }
        catch { status('Applied for this session only'); }
    }
    function change(next, preset = null) {
        const look = { key: preset?.key, values: { ...next } };
        if (place && target !== 'manual') (places[place.id] ??= {})[target] = look; else looks[target] = look;
        preview = target === 'manual' ? 'live' : 'edit';
        refresh(); save();
    }
    // Accept Classic exports and plain slider objects. Never assign arbitrary imported keys.
    function read(data) {
        const source = data?.values ?? data, result = { ...defaults };
        let count = 0;
        for (const { id, type, min, max } of dials) {
            const n = source?.[id];
            if (type === 'color' ? typeof n !== 'string' || !/^#[0-9a-f]{6}$/i.test(n) : !Number.isFinite(n)) continue;
            result[id] = type === 'color' ? n.toLowerCase() : Math.round(Math.max(min, Math.min(max, n)) * 10) / 10;
            count++;
        }
        if (!count) throw new Error('No grade values');
        return result;
    }
    try {
        const saved = JSON.parse(storage.read(KEY));
        folded = saved?.folded === true; position = saved?.position;
        if (saved?.looks) {
            for (const id of Object.keys(looks)) {
                const item = saved.looks[id];
                looks[id] = { key: item.key, values: read(item) };
            }
            for (const [id, own] of Object.entries(saved.places ?? {})) for (const k of ['day', 'night']) if (own?.[k]) (places[id] ??= {})[k] = { key: own[k].key, values: read(own[k]) };
            if (Object.hasOwn(looks, saved.target)) target = saved.target;
        } else if (saved) looks.manual = { key: saved.key, values: read(saved) };
    } catch { /* Defaults on first use or a damaged preference. */ }
    status(''); ui.setValue('grade_position', position); refresh();
    // Held by its title bar it moves, and folds down to that bar to leave the picture clear, as the profiler does.
    ui.on('grade_fold', () => { folded = !folded; refresh(); save(); });
    ui.on('grade_mode', ({ data: { mode } }) => {
        if (mode === 'auto') {
            if (target === 'manual') target = dominant();
        } else target = mode;
        preview = mode === 'night' || mode === 'day' ? 'edit' : 'live';
        refresh(); save();
    });
    ui.on('set', ({ path, value }) => {
        if (path === 'grade_position' && value) { position = value; save(); }
        if (!path.startsWith('grade.')) return;
        const id = path.slice(6);
        if (Object.hasOwn(defaults, id)) change({ ...current().values, [id]: value });
    });
    ui.on('grade_preset', ({ data }) => {
        const preset = presets.find(p => p.key === data.key);
        if (preset) change({ ...defaults, ...preset.values }, preset);
    });
    // The place's own look again, as its data has it.
    ui.on('grade_place', () => {
        if (!place || target === 'manual') return;
        if (places[place.id]) delete places[place.id][target];
        preview = 'edit'; refresh(); save();
    });
    ui.on('grade_lens', () => { lens = !lens; refresh(); });
    ui.on('grade_jewels', () => change({ ...current().values, ...JEWELS }));
    ui.on('grade_advanced', () => { advanced = !advanced; refresh(); });
    ui.on('open', ({ screen }) => {
        if (screen !== slot) return;
        if (target !== 'manual') target = dominant();
        refresh();
    });
    ui.on('grade_before', () => { preview = 'original'; refresh(); });
    ui.on('grade_after', () => { preview = place && target !== 'manual' ? 'edit' : 'live'; refresh(); });
    ui.on('close', ({ screen }) => {
        if (screen !== slot) return;
        status('');
        preview = 'live'; refresh();
    });
    ui.on('grade_export', () => {
        const { key, values } = current();
        const selected = presets.find(p => p.key === key);
        const name = key === 'place' ? at.level_id + ' ' + target : selected && selected.key !== 'none' ? selected.name : 'Custom';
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

    return {
        levelEntered: arrive,
        levelLeaving() { place = at = null; },
        afterPhysics() {
            if (target === 'manual' || preview !== 'live') return;
            const dark = time.darkness;
            if (dark !== lastDark) draw(dark);
        }
    };
}
