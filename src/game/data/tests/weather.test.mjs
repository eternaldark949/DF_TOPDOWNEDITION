// ===== GAME DATA =====
// The weather reads as falling on every map that takes it: rain and snow are born high enough under the map's
// camera (its height_view eye) to lean out from the middle of the screen as they come down, the way classic's
// rain spread from the centre (RAIN_PARALLAX 0.15 at the top of a drop's fall). When a map's eye rises (the city's
// went from 700 to 3000 with its real heights) the same heights stop leaning and the rain turns to pinpricks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mapGlass } from '../../../engine/basement/maps/index.mjs';
import { readWorldWeather } from '../../../engine/basement/weather/index.mjs';
import { heightScale, readWeatherCover, readDrops } from '../../../engine/basement/rendering/index.mjs';

const read = url => JSON.parse(readFileSync(url, 'utf8'));
const weather = read(new URL('../libraries/weather.json', import.meta.url)).resources;
const maps = readdirSync(new URL('../maps/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(new URL(`../maps/${f}`, import.meta.url)).resources.map);
const weathered = maps.filter(m => m.switches?.weather);

test('rain and snow lean out from the camera on every map with weather, as classic\'s rain did', () => {
    assert.ok(weathered.length > 0, 'the city takes the weather');
    for (const map of weathered) {
        const eye = map.height_view?.eye ?? 700, lift = z => heightScale(z, eye) - 1;
        const rain = weather.rain, snow = weather.snow;
        // classic's drops started 6% to 15% further out than where they landed
        assert.ok(lift(rain.height[1]) >= .12 && lift(rain.height[1]) <= .2, `rain's top at eye ${eye} leans ${lift(rain.height[1]).toFixed(3)}`);
        assert.ok(lift(rain.height[0]) >= .05, `rain's lowest births lean too (${lift(rain.height[0]).toFixed(3)})`);
        // and fell in 0.17 to 0.35 s
        const fall = rain.height[1] / -rain.velocity[2][0];
        assert.ok(fall >= .15 && fall <= .4, `rain falls in ${fall.toFixed(2)} s`);
        assert.ok(rain.life[0] > rain.height[1] / -rain.velocity[2][1], 'a drop lives long enough to land and splash');
        // a drop's streak at the top of its fall spans at least 6 world units 400 from the middle (wind included)
        const trail = rain.look.trail_top, vz = -rain.velocity[2][1], spread = 400 * (lift(rain.height[1]) - lift(rain.height[1] - vz * trail));
        assert.ok(Math.hypot(spread + (rain.wind?.[0] ?? 0) * trail, (rain.wind?.[1] ?? 0) * trail) >= 6, 'streaks, not pinpricks');
        assert.ok(Math.hypot(...(rain.wind ?? [0, 0])) * rain.look.trail >= 2, 'even in the middle of the screen a drop is a streak, slanting with the wind');
        // snow drifts out from the middle as it settles
        assert.ok(lift(snow.height[1]) >= .06, `snow's top at eye ${eye} leans ${lift(snow.height[1]).toFixed(3)}`);
        assert.ok(snow.life[0] >= snow.height[1] / -snow.velocity[2][1], 'a flake lives long enough to land');
    }
});

test('what the weather leaves: every cover a material or a state names is a weather_cover whose stages are materials', () => {
    const libraries = Object.fromEntries(readdirSync(new URL('../libraries/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), read(new URL(`../libraries/${f}`, import.meta.url)).resources ?? {}]));
    const find = (id, from) => { const [lib, name] = id.includes(':') ? id.split(':') : [from, id]; return libraries[lib]?.[name]; };
    const states = weather.city_weather.states, named = new Set();
    for (const [lib, resources] of Object.entries(libraries)) for (const [name, r] of Object.entries(resources)) if (r.kind === 'material' && r.covers) for (const id of r.covers) named.add(`${id}@${lib}:${name}`);
    for (const s of Object.values(states)) if (s.cover?.tops) named.add(`${s.cover.tops}@weather:city_weather`);
    assert.ok(named.size > 10, 'the city\'s lawns, paving, roads and roofs take cover');
    for (const entry of named) {
        const [id, owner] = entry.split('@'), cover = find(id, owner.split(':')[0]);
        assert.equal(cover?.kind, 'weather_cover', `${owner} names ${id}`);
        const read_ = readWeatherCover(cover, id);
        assert.ok(states[read_.state]?.cover, `${id} belongs to ${read_.state}, a state that leaves cover`);
        for (const s of read_.stages) assert.equal(find(s.material, id.split(':')[0])?.kind, 'material', `${id}'s stage ${s.material}`);
    }
    // roads keep no snow (traffic keeps them dark and wet), and only puddles gather on them
    assert.deepEqual(libraries.city.asphalt.covers, ['weather:puddles']);
});

test('what each state sounds like names a hum and sounds the game has', () => {
    const sounds = read(new URL('../libraries/sounds.json', import.meta.url)).resources, kind = id => sounds[id.replace(/^sounds:/, '')]?.kind;
    const { sound } = weather.city_weather.states.rain;
    assert.ok(sound, 'the rain is heard');
    for (const [name, s] of Object.entries(readWorldWeather(weather.city_weather).states)) if (s.sound) {
        if (s.sound.hum) assert.equal(kind(s.sound.hum), 'hum', `${name}: ${s.sound.hum}`);
        for (const d of s.sound.drops) assert.equal(kind(d.sound), 'sound', `${name}: ${d.sound}`);
    }
});

test('every window in a room takes the rain: a panel that shows the sky has drops', () => {
    const libraries = readdirSync(new URL('../libraries/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(new URL(`../libraries/${f}`, import.meta.url)));
    const parts = new Map(libraries.flatMap(l => Object.entries(l.resources ?? {}).filter(([, r]) => r.kind === 'part').map(([id, r]) => [`${l.library_id}:${id}`, r])));
    let seen = 0;
    for (const map of maps) for (const [name, own] of Object.entries(map?.wall_look?.panels ?? {})) {
        const panel = own.use ? { ...parts.get(own.use), ...own } : own;
        if (!JSON.stringify([panel.fill, panel.lit_fill, panel.steps, panel.lit_steps]).includes('$window_sky')) continue;
        seen++; assert.ok(panel.drops, `${map.label}'s ${name} stays dry in the rain`); readDrops(panel.drops);
    }
    assert.ok(seen >= 4, `the rooms have windows (${seen})`);
    readDrops(libraries.find(l => l.library_id === 'hotel').templates.city_window.components[0].layers[0].facade.panels[0].drops);
});

test('rain is heard in every room it runs down the windows of, and on the van\'s roof', () => {
    const libraries = readdirSync(new URL('../libraries/', import.meta.url)).filter(f => f.endsWith('.json')).map(f => read(new URL(`../libraries/${f}`, import.meta.url)));
    assert.ok(weather.city_weather.states.rain.sound.indoors, 'it has a sound indoors');
    const templates = new Map(libraries.flatMap(l => Object.entries(l.templates ?? {}).map(([id, v]) => [`${l.library_id}:${id}`, v]))), source = { hasTemplate: id => templates.has(id), getTemplate: id => templates.get(id) };
    const parts = new Map(libraries.flatMap(l => Object.entries(l.resources ?? {}).filter(([, r]) => r.kind === 'part').map(([id, r]) => [`${l.library_id}:${id}`, r])));
    const glass = id => { const map = structuredClone(read(new URL(`../maps/${id}.json`, import.meta.url)).resources.map); for (const [k, p] of Object.entries(map.wall_look?.panels ?? {})) if (p.use) map.wall_look.panels[k] = { ...parts.get(p.use), ...p };
        return mapGlass(map, { source, rooms: Object.entries(map.rooms ?? {}).map(([id, r]) => ({ id, type: r.type, rects: r.rects ?? [r] })) }); };
    for (const [id, windows, rooms] of [['cozy_cafe_interior', 4, ['cafe']], ['apt_949', 8, ['bathroom', 'bedroom', 'main_room']], ['ashgrove_lobby', 2, ['lobby']], ['ashgrove_unit', 5, ['bedroom', 'kitchen', 'main_room']], ['hotel_room', 2, ['room']]])
        { const found = glass(id); assert.equal(found.length, windows, id); assert.deepEqual([...new Set(found.map(g => g.room))].sort(), rooms, id); }
    assert.ok(read(new URL('../maps/van_interior.json', import.meta.url)).resources.map.audio.roof > 0);
});

test('the floors of every outdoor room take the weather: rain and snow both lie on them', () => {
    let seen = 0; const flat = steps => steps.flatMap(s => s.shape === 'group' ? flat(s.steps) : [s]);
    assert.equal(weather.city_weather.states.rain.cover.wet, 1);
    for (const map of maps) for (const [id, room] of Object.entries(map?.rooms ?? {})) if (room.type === 'outdoor') for (const r of room.rects ?? [room]) {
        seen++; const x = r.x + r.w / 2, y = r.y + r.h * .4, under = flat(map.floors).filter(s => s.shape === 'rectangle' && s.material?.startsWith('weather:') && s.x <= x && s.x + s.width >= x && s.y <= y && s.y + s.height >= y);
        assert.ok(under.length, `${map.label}'s ${id} stays dry`);
        for (const state of ['rain', 'snow']) assert.ok(weather[under[0].material.slice(8)].covers.some(c => weather[c.slice(8)].state === state), `${id}: ${state}`);
    }
    assert.ok(seen >= 4, `${seen}`);
});

test('every street lamp and every shop front shines in a wet street', () => {
    const library = name => read(new URL(`../libraries/${name}.json`, import.meta.url)), city = library('city'), street = library('street');
    assert.ok(city.resources.street_bulb.reflect > 0); const lamps = Object.entries(city.templates).filter(([id]) => id.startsWith('street_lamp'));
    const lit = t => t.data?.lights ?? t.lights ?? (t.extends ? lit(city.templates[t.extends.split(':').at(-1)]) : null);
    assert.ok(lamps.length > 20); for (const [id, t] of lamps) { const lights = lit(t); if (lights) assert.ok(lights.some(l => l.use?.endsWith('street_bulb')), id); }
    const fronts = { ...street.resources, ...street.templates }; for (const id of ['shop_window', 'boutique', 'arcade']) assert.match(JSON.stringify(fronts[id]), /"reflect":0?\.45/, id);
});

test('every landmark shines its own neon on its forecourt in the rain, and the forecourt gets wet', () => {
    const { templates } = read(new URL('../libraries/landmarks.json', import.meta.url)), grounds = Object.entries(templates).filter(([id]) => /_(grounds|forecourt)$/.test(id));
    const own = ['double_nights_grounds', 'moon_city_grounds', 'biggs_park_grounds'], tiny = ['cozy_cafe_grounds'];   // (they paint their own reflections, or have no neon front; a doorstep is too small to pool)
    const step = (t, name) => t.components.find(c => c.name === name)?.layers[0]; assert.ok(grounds.length >= 9);
    for (const [id, t] of grounds) {
        if (!own.includes(id)) { const { emits } = step(t, 'neon').steps[0]; assert.ok(emits.reflect > 0 && emits.strength <= .01, id); }
        if (tiny.includes(id)) continue;
        const wet = step(t, 'wet'), under = Math.max(...t.components.filter(c => ['ground', 'court', 'apron', 'entry', 'plaza', 'forecourt'].includes(c.name)).flatMap(c => c.layers).map(l => l.height + l.thickness).filter(h => h < 4));
        assert.ok(wet.height >= under, `${id}: its wet lies on its paving`); for (const s of wet.steps) assert.ok(weather[s.material.split(':')[1]].covers.length, id);
    }
});
