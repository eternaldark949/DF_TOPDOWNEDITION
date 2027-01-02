// ===== LV1 LOBBY =====
import { gameLevel } from './game-level.mjs';
import { mapInstance, streetNetwork, mapGlass } from '../../basement/maps/index.mjs';
import { mapView } from '../../basement/views/index.mjs';
import { agentSystem } from '../../basement/agents/index.mjs';
import { aheadOf, viewAhead, lightGridSystem, readNight, readDay, nightAreas, placeGrade, mixColors, DROPS, readRoomLook, roofShape, wetShine, underRoof, easeRooms, roomCoverPackets } from '../../basement/rendering/index.mjs';
import { readParticleSystem } from '../../basement/physics/index.mjs';
import { readMapAudio, readFootsteps, musicMix, floorAt } from '../../basement/audio/index.mjs';
import { weatherSound, heardThrough } from '../../basement/weather/index.mjs';

/**
 * A level that is one Basement map. A subclass says which map with `mapDefinition`; the level builds
 * it on entry, keeps its doors and rooms current each step, and releases it on exit. Its exits are
 * the map's triggers whose data names a `target` level (with an optional `label`, and `auto` to travel
 * on contact). Arriving travellers are placed just inside the exit that leads back where they came
 * from, stepping in from the map edge the exit sits on, or at the map's spawn.
 */
// What each map remembers between visits, per world: the poses of what was moved (a car left on another street).
const remembered = new WeakMap();
const memoryOf = context => { const world = context.basement.physics; let maps = remembered.get(world); if (!maps) remembered.set(world, maps = new Map()); return maps; };
// The views onto other maps (a map's `views`), kept once drawn, per data source: drawing one costs a walk into that
// stretch of its map, so it is done once and every later visit shows it at once.
const drawnViews = new WeakMap();
const viewsOf = source => { let views = drawnViews.get(source); if (!views) drawnViews.set(source, views = new Map()); return views; };

/** An exit's second way (`data.also`), checked: `{target, label, arrive, unit}`, or null. */
const alsoOf = also => typeof also?.target === 'string' ? { target: also.target, label: also.label ?? null, arrive: arrivePose(also.arrive), unit: also.unit ?? null } : null;
/** An exit's `data.arrive` as a pose: `[x, y]` (facing up the map) or `[x, y, angle]`; anything else is none. */
function arrivePose(value) {
    if (!Array.isArray(value) || value.length < 2 || !value.every(Number.isFinite)) return null;
    return { position: [value[0], value[1]], rotation: value[2] ?? -Math.PI / 2 };
}

export class mapLevel extends gameLevel {
    map = null;
    /** Returns `{definition, map_options}` for this level; `assets` is the Directory data source. */
    mapDefinition({ assets }, options) { throw new Error(`${this.constructor.name} must give its map definition`); }
    async prepare(context, options = {}) {
        const { definition, map_options = {} } = await this.mapDefinition(context, options);
        if (!definition?.size) throw new TypeError('A map level needs a map definition with a size');
        // each view's map, as viewDefinition gives it (only for a view not drawn yet)
        const views = [];
        for (const view of definition.views ?? []) {
            const key = JSON.stringify(view), drawn = context.assets ? viewsOf(context.assets).get(key) : null;
            views.push(drawn ? { key, drawn } : { key, view, ...(await this.viewDefinition(context, view.map)) });
        }
        return { definition, map_options, views, arrival: options.arrival ?? null, travellers: [...(options.travellers ?? [])] };
    }
    /**
     * Returns `{definition, map_options}` for another map one of this map's `views` looks onto (its id), as
     * mapDefinition does for this one. A level whose map has views gives it.
     */
    viewDefinition(context, map_id) { throw new Error(`${this.constructor.name} must give the definition of ${map_id}, which its map's views look onto`); }
    enter(context, prepared) {
        // (what was moved last visit stands where it was left)
        const memory = memoryOf(context).get(this.level_id);
        this.map = new mapInstance(context.basement.physics, prepared.definition, memory ? { ...prepared.map_options, memory } : prepared.map_options);
        this.definition = prepared.definition;
        const travellers = prepared.travellers.map(id => context.basement.elements.fetchEntity(id)).filter(e => e && !e.destroyed);
        if (travellers.length) {
            // A streamed map builds its exits only round a focus: build round the one leading back before looking for it.
            const from = prepared.arrival?.from ?? null, at = prepared.arrival?.at ?? null, gate = from === null || at ? null : (prepared.definition.triggers ?? []).find(t => t.data?.target === from);
            if (at) this.map.setFocus(at.position, { budget_ms: Infinity });
            else if (gate) this.map.setFocus([gate.x + (gate.w ?? gate.width ?? 0) / 2, gate.y + (gate.h ?? gate.height ?? 0) / 2], { budget_ms: Infinity });
            this.placeTravellers(context, travellers, at ?? this.arrivalPose(context, from, travellers[0]));
        }
        // The renderer keeps this map's pictures and those of the map just left, and lets older maps' go.
        context.basement.render?.setPicturePlace?.(this.level_id);
        // The light grid, when the map's switches turn it on: its regions bake behind the level change too.
        // The camera's height view, when the map gives one: how high the eye stands and how far walls lean from it.
        this.height_view = prepared.definition.height_view ?? null;
        if (this.height_view) context.basement.render?.setHeightView(this.height_view);
        // The look the whole picture is graded by, day and night: the game's own (baseGrade), as the map's `grade` tunes it,
        // in a slot of its own, kept so what a game lays over it (night vision, a device's grade) stays over it.
        // (its night's slot is held from the start too: a night that comes on under a sight must not land over it)
        this.look_scale ??= 1; this.layGrade(context); context.basement.render?.setEffects(null, { keep_slot: true });
        // How the map looks at night, as its data says: whoever draws the frame reads it (drawNight with `night`);
        // setNight turns the night's frame effects on and off.
        // With the map's `lighting` switch its dark is always there (a lamp-lit interior): its `night` record, or the
        // engine's when it gives none, at full strength, its lights casting shadows on the walls (render.setLightShadows).
        this.lighting = !!prepared.definition.switches?.lighting;
        this.night = prepared.definition.night ? readNight(prepared.definition.night) : this.lighting ? readNight({}) : null;
        this.night_on = false; this.night_amount = 1;
        // How it looks by day (its `day` record): its frame effects, laid as strongly as the night is not.
        this.day = prepared.definition.day ? readDay(prepared.definition.day) : null; this.day_amount = null; this.look_dark = null;
        // A game's sight thins the dark it draws (0 none of it, 1 all): night vision lifts it; the frame effects are `look_scale`'s.
        this.night_scale ??= 1;
        // With the map's `day_night` switch its night follows the world's clock: on while the clock's darkness is
        // above nothing, laid at that darkness (a dusk deepens into the night, a dawn lifts it).
        this.day_night = !!(prepared.definition.switches?.day_night && this.night);
        if (this.day && !this.day_night) this.setDay(context, 1);
        this.followClock(context);
        if (this.lighting) { context.basement.render?.setLightShadows(true); if (!this.day_night) this.setNight(context, true); }
        // The map's particle systems (rain, snow, embers): made now, stepped by physics, removed on leaving. One
        // whose area is 'view' is kept on what the camera sees after each step, so it falls wherever you look.
        this.particles = (prepared.definition.particles ?? []).map(p => ({ id: context.basement.physics.createParticleSystem(p.system, { ...(Array.isArray(p.area) ? { area: p.area } : {}), ...(p.at ? { at: p.at } : {}) }), view: p.area === 'view', margin: p.margin ?? 96 }));
        // With the map's `weather` switch, every state of the world's weather brings its particle systems here, each born
        // at its systems' own rates times how much of that state there is (none while the weather is another).
        this.open_sky = false;
        this.weathered = !!prepared.definition.switches?.weather; if (this.weathered) this.makeWeather(context); else if (this.map.rooms?.rooms.some(r => r.type === 'outdoor')) this.open_sky = true, this.makeWeather(context, this.sky_floors = this.map.rooms.rooms.filter(r => r.type === 'outdoor').flatMap(r => r.rects));
        this.coverRooms(context, prepared.definition);
        this.followWeather(context);
        this.followView(context);
        this.light_grid = prepared.definition.switches?.light_grid ? new lightGridSystem({ settings: prepared.definition.light_grid ?? {}, source: context.assets ?? context.basement.physics.elements?.asset_library ?? null }).attach(this.map, this.lightGridOptions(context)) : null;
        this.followLightGroups(context);
        this.wall_colors = prepared.definition.wall_look?.night_values ? { day: prepared.definition.wall_look.values ?? {}, night: prepared.definition.wall_look.night_values, step: -1, values: null } : null;
        this.map.setFocus(this.mapFocuses(context), { budget_ms: Infinity });   // (the arriving regions, whole, behind the level change)
        this.followSky(context);
        // With the map's `traffic` and `walkers` switches its streets come alive: the cars and those on foot its `agents`
        // record names, kept round the first focus, the city filled round it at once (behind the level change).
        this.agents = this.makeAgents(context, prepared.definition);
        if (this.agents) this.agents.populate(this.agentFocus(context));
        this.light_grid?.updateState({ budget_ms: Infinity });
        this.startSound(context, prepared.definition);
        // Its views onto other maps: each one's world made now, behind the level change, its stretch built and its looks
        // drawn a share a frame after (afterSteps), shown once drawn. A view is kept, drawn or not: one drawn on an earlier
        // visit shows at once, and one left half drawn carries on where it was.
        const source = context.basement.physics.elements?.asset_library, kept = source ? viewsOf(source) : null;
        this.views = (prepared.views ?? []).map(({ key, drawn, view, definition, map_options }) => {
            const shown = drawn ?? new mapView({ view, definition, map_options, asset_library: source }).prepare();
            kept?.set(key, shown);
            return { key, view: shown, opacity: shown.ready ? 1 : 0 };
        });
    }
    /** The `effects` preset every map is graded by unless its own `grade` says otherwise (its id), or null for none: a game's to give. */
    baseGrade(context) { return null; }
    /** Milliseconds a frame may spend drawing its views' looks until they are drawn. */
    viewBudget(context) { return 4; }
    beforePhysics(context, seconds) { this.agents?.updateState(seconds, { ...this.agentFocus(context), refill: false }); }
    /**
     * The map's street life (`agents: {settings?, profiles: {name: profile}}`, see the Basement's AGENT_PROFILE), when
     * its `traffic` switch (the profiles on the car lanes) or `walkers` switch (the rest) is on; else null.
     */
    makeAgents(context, definition) {
        const on = definition.switches ?? {}, record = definition.agents;
        if (!record || !(on.traffic || on.walkers)) return null;
        const profiles = Object.fromEntries(Object.entries(record.profiles ?? {}).filter(([, p]) => (p.network ?? 'car') === 'car' ? on.traffic : on.walkers));
        if (!Object.keys(profiles).length) return null;
        return new agentSystem(context.basement.physics, { network: streetNetwork(definition), profiles, spawn: (name, profile, pose) => this.makeAgent(context, name, profile, pose), place: (template, pose) => this.makeStreetLook(context, template, pose), ...(record.settings ?? {}) });
    }
    /** Makes one of the lights' looks (a head, a stop bar, a walk strip: `settings.looks`) at `{position, rotation, values}`, its values over the template's look. */
    makeStreetLook(context, template, { position, rotation, values }) {
        const elements = context.basement.physics.elements, look = elements.asset_library?.resolveTemplate?.(template)?.look ?? {};
        return elements.createEntity({ template, position, rotation, look: { ...look, values: { ...look.values, ...values } } });
    }
    /**
     * Makes one agent at `pose` ({position, rotation}): by default an entity of its profile's `template`, in one of its
     * `looks` (values over the template's look), or null. A level overrides it for agents that need more (a rig).
     */
    makeAgent(context, name, profile, { position, rotation }) {
        const elements = context.basement.physics.elements, look = elements.asset_library?.resolveTemplate?.(profile.template)?.look;
        const pick = profile.looks?.length ? profile.looks[Math.floor(Math.random() * profile.looks.length)] : null;
        return elements.createEntity({ template: profile.template, position, rotation, ...(look && pick ? { look: { ...look, values: { ...look.values, ...pick } } } : {}) });
    }
    /** Where the street life is kept round: the first map focus, and what the camera sees (agents appear out of it). */
    agentFocus(context) {
        const first = this.mapFocuses(context)[0], focus = first?.position ?? first, b = context.basement.camera?.getVisibleBounds?.();
        return { focus: focus ? [focus[0], focus[1]] : null, view: b ? [b.left, b.top, b.right, b.bottom] : null };
    }
    // Every step: what follows the walk itself (an exit stepped into, a footstep heard).
    afterPhysics(context, seconds) { this.followExits(context, seconds); this.followRooms(context, seconds); this.followSound(context); this.followWeatherSound(context, seconds); for (const v of this.views ?? []) if (v.view.ready) v.view.step(seconds); }
    // Once a frame, however many steps it took: the weather, the view and the clock followed, the map streamed round
    // its focuses, the light grid's movers placed and its regions baked, the streets filled. Each budget is a frame's.
    afterSteps(context, steps) {
        this.followWeather(context); this.followView(context); this.followClock(context); this.followSky(context);
        // (a slow frame of several steps gets up to two steps' budget, so streaming keeps up with a fast car on a slow phone)
        const share = Math.min(steps, 2);
        this.map.setFocus(this.mapFocuses(context), { budget_ms: this.mapStreamBudget(context) * share }); this.doorSounds(context, this.map.updateState(this.mapUpdateOptions(context)));
        // (on a map with a night, its movers only while the night shows: by day the grid is not drawn, and dusk brings them in again)
        if (this.light_grid) { if (this.night_on || !this.night) this.light_grid.setMovers(this.light_grid.moversOf(this.lightGridMovers(context))); this.light_grid.updateState({ budget_ms: this.lightGridBudget(context) * share }); }
        this.agents?.refill(this.agentFocus(context));
        for (const v of this.views ?? []) if (!v.view.ready) v.view.updateState({ budget_ms: this.viewBudget(context) * share });
    }
    /** The light grid's tier options (`radius`: how far round a focus regions keep a baked grid). */
    lightGridOptions(context) { return {}; }
    /** The entities that may carry glowing art as they move (by default every character and vehicle). */
    lightGridMovers(context) { const elements = context.basement.physics.elements; return [...elements.getEntities({ kind: 'character' }), ...elements.getEntities({ kind: 'vehicle' })]; }
    /** Milliseconds a step's worth of frame may spend baking light grid regions (the old grid shows until its new one is ready). */
    lightGridBudget(context) { return 2; }
    /**
     * What the map streams round: `[x, y]` points or `{position, velocity}`. By default every active
     * character body (so no one walks where walls are not built), or the map's spawn when there is none.
     * A level overrides it to stream round fewer (the player, companions, a pinned mission point).
     */
    mapFocuses(context) {
        // By class, from the characters' own list: reading a body's state would copy it.
        const focuses = context.basement.physics.elements.getEntities({ kind: 'character' }).filter(e => e.active !== false && !e.destroyed).map(e => ({ position: e.position, velocity: e.linear_velocity }));
        return focuses.length ? focuses : [this.map.spawn ?? this.definition.size.map(v => v / 2)];
    }
    /** Milliseconds a step's worth of frame may spend building regions (the rest wait for the next frame). */
    mapStreamBudget(context) { return 3; }
    /** What `map.updateState` is given each step (door ranges, who opens doors). */
    mapUpdateOptions(context) { return {}; }
    /**
     * Turns the map's night on or off for drawing: on, the frame takes the night's `effects` (render.setEffects);
     * off, they are cleared. The world's clock says when it is night (the `day_night` switch calls this from it);
     * the level only keeps the look. Returns whether the night is on. A map with no `night` stays off.
     */
    setNight(context, on, relay = false) {
        const render = context.basement.render, next = !!on && !!this.night, amount = this.day_night ? this.night_amount : 1;
        // The night's effects come in with it, at as much of the night as there is (re-laid as that changes by a step's worth).
        if (render && this.night?.effects && (relay || next !== this.night_on || (next && Math.abs(amount - (this.effects_amount ?? 1)) > .01))) { render.setEffects(next ? this.night.effects : null, { amount: next ? amount * this.look_scale : 1, keep_slot: true }); this.effects_amount = amount; }
        this.night_on = next; return next;
    }
    /**
     * Lays the map's `day` effects at `amount` (0 none, 1 all) in a slot of their own, kept so what a game lays over them
     * (night vision, a device's grade) stays over them; re-laid as the amount changes by a hundredth. Nothing without a `day`.
     */
    setDay(context, amount) {
        if (!this.day?.effects || (this.day_amount !== null && amount !== 0 && amount !== 1 && Math.abs(amount - this.day_amount) <= .01) || amount === this.day_amount) return;
        context.basement.render?.setEffects(this.day.effects, { slot: 'day', keep_slot: true, amount: amount * this.look_scale }); this.day_amount = amount;
    }
    /** Lays the map's `grade` over the game's own look (baseGrade), as strongly as `look_scale` says. */
    layGrade(context) { context.basement.render?.setEffects(placeGrade(this.definition.grade, this.baseGrade(context)), { slot: 'grade', keep_slot: true, amount: this.look_scale }); }
    /**
     * How much of the map's own look (its grade, its day's and its night's frame effects) is laid, 0 none to 1 all: a
     * game's sight with a look of its own (night vision) eases it out from under that look, so what the map's grade cuts
     * to black or white is still there for the sight to show. The dark it draws is `night_scale`'s.
     */
    setLookScale(context, amount) {
        if (!(amount >= 0 && amount <= 1)) throw new RangeError('A look scale is 0 to 1');
        if (amount === this.look_scale) return; this.look_scale = amount;
        this.layGrade(context);
        if (this.day_amount !== null) { const day = this.day_amount; this.day_amount = null; this.setDay(context, day); }
        if (this.night_on) this.setNight(context, true, true);
    }
    /**
     * Tunes how the map looks while it runs, over what its data says: `day` and `night` are fields laid over its own `day`
     * and `night` records (null or left out: as its data has them), and `dark` (0 to 1) shows it as at that darkness whatever
     * the clock says, lamps and all, to tune a night at noon (null: by the clock). setLook(context) puts its own look back.
     */
    setLook(context, { day = null, night = null, dark = null } = {}) {
        const own = this.definition, render = context.basement.render;
        const lit = night && this.night ? readNight({ ...own.night, ...night }) : own.night ? readNight(own.night) : this.night, sun = day ? readDay({ ...own.day, ...day }) : own.day ? readDay(own.day) : null;
        if (this.night_on && this.night?.effects) render?.setEffects(null, { keep_slot: true });
        if (this.day && !sun) render?.setEffects(null, { slot: 'day', keep_slot: true });
        const on = this.night_on; this.night = lit; this.day = sun; this.look_dark = dark; this.night_on = false; this.day_amount = null; this.effects_amount = null;
        if (this.day_night) this.followClock(context); else { this.setDay(context, 1); this.setNight(context, on); }
    }
    /** With the `day_night` switch, turns the night on and off and sets how much of it there is from the world's clock. */
    followClock(context) {
        if (!this.day_night) return; const time = context.lobby?.time; if (!time?.settings.phases.length) return;   // (a clock with no phases says nothing of the night)
        const dark = this.look_dark ?? time.darkness; this.night_amount = dark; this.setNight(context, dark > .001); this.setDay(context, 1 - dark);
        this.followLightGroups(context);
    }
    /**
     * The walls' colours that follow the sky (a window's view of it): `wall_look.values` by day and its `night_values`
     * once dark, mixed by the clock's darkness in 24 steps, so a wall is drawn again only as a step passes.
     */
    followSky(context) {
        const W = this.wall_colors; if (!W) return; const time = context.lobby?.time, step = Math.round((time?.settings.phases.length ? time.darkness : 0) * 24);
        if (step !== W.step) { W.step = step; W.values = { ...W.day, ...Object.fromEntries(Object.entries(W.night).map(([k, v]) => [k, mixColors(W.day[k] ?? v, v, step / 24)])) }; }
        for (const wall of this.map.entities('wall')) { const look = wall.get('look'); if (look && look.values !== W.values) wall.set('look', { ...look, values: W.values }); }
    }
    /**
     * With the `day_night` switch, each of the clock's windows turns the light group of its name on while it holds and
     * off when not (renderSystem and light grid setLightGroup): street lamps in 'street_lights' light only in that window.
     */
    followLightGroups(context) {
        if (!this.day_night) return; const time = context.lobby?.time, render = context.basement.render; if (!time) return;
        for (const name of Object.keys(time.settings.windows)) { const on = this.look_dark === null ? time.within(name) : this.look_dark >= .5; render?.setLightGroup(name, on); this.light_grid?.setLightGroup(name, on); (this.light_groups ??= new Set()).add(name); }
    }
    /** At night the looks keep what stands over the night's `covers` height (roofs keep the dark; lit windows shine). */
    /** What drawLooks is given: the night's covers while it shows, and on a map with the `weather` switch what the weather has left (snow, puddles). */
    lookOptions(context, blend) {
        const out = this.night_on ? { covers: this.night.covers, ...(this.night.wall_light > 0 ? { faces: true } : {}) } : {};
        const weather = context.lobby?.weather; if (this.weathered && weather) out.weather = weather.covers();
        // (an indoor map's outdoor rooms take it on the floors whose materials say so; its walls' tops are under the roof)
        else if (this.open_sky && weather) out.weather = { cover: weather.covers().cover };
        if (weather) out.glass = { left: weather.covers().cover, falling: weather.amounts() };   // (indoors too: the rain on the windows)
        return out;
    }
    /**
     * Draws what the map's data says over the looks: the particle systems drawn among the looks (a tyre's spray), at
     * night the night (its tint, scale and glare, the light grid's baked grids, its moving emitters' lights and where
     * its rooms thin it), then the particle systems over everything (rain, snow), day or night.
     */
    render(context, blend, frame) {
        const { render, profiler } = context.basement;
        if (!render) return;
        if (profiler?.recording) return profiler.phases(phase => this.#environment(context, render, blend, phase, frame));
        this.#environment(context, render, blend, null, frame);
    }
    /**
     * Its views where the camera is now: each drawn one's look (under the map's looks) and its cars, fading in over half
     * a second once drawn. Returns `{view, at, opacity}` for each shown, for the night.
     */
    #views(context, render, blend, frame) {
        const shown = [], at = context.basement.camera?.getView?.(blend)?.position ?? null;
        for (const v of this.views ?? []) {
            if (!v.view.ready) continue;
            // (by the clock, not by frames: a slow frame rate fades it in as soon)
            const now = performance.now(); v.shown_at ??= v.opacity >= 1 ? now - 500 : now; v.opacity = Math.min(1, (now - v.shown_at) / 500);
            const packet = v.view.picture(at, { part: 'day', resolve: packets => render.picturePackets(packets), opacity: v.opacity });
            if (packet) frame?.submit(packet);
            for (const car of v.view.cars(at, { resolve: packets => render.picturePackets(packets), opacity: v.opacity, blend })) frame?.submit(car);
            shown.push({ view: v.view, at, opacity: v.opacity });
        }
        return shown;
    }
    #environment(context, render, blend, phase, frame) {
        phase?.('rendering.level.views');
        const views = this.#views(context, render, blend, frame);
        // the lamps and signs in the wet ground (a weathered map's, or an indoor map's outdoor rooms), under what stands on it
        const wet = this.weathered || this.open_sky ? context.lobby.weather?.wetness() ?? 0 : 0, camera = wet > .01 ? context.basement.camera?.getView?.(blend)?.position : null;
        let cuts = [];
        if (camera) {
            const time = context.lobby.time, dark = time?.settings.phases.length ? time.darkness : 1;
            // (a street's low lights are its cars', whose own streaks the game draws)
            const signs = this.weathered ? this.light_grid?.signs(render.getVisibleBounds(blend, 260)) ?? [] : [];
            const shine = { camera, signs, wet, dark, time: context.lobby.played }; if (signs.length && this.night_on) cuts = wetShine([], null, { ...shine, cuts: true });
            for (const packet of wetShine(render.visibleLights(blend).filter(l => !this.weathered || l.height >= 24), this.weathered ? null : this.sky_floors, shine)) frame?.submit({ ...packet, layer: this.weathered ? -2 : -50 });
        }
        // Particles drawn among the looks (a car's tyre spray, under the cars) go before the night: the night is a pass
        // of its own, and what is submitted after it is drawn over the whole world.
        phase?.('rendering.level.particles');
        render.drawParticles({ blend, phase, layered: true });
        if (this.night_on) {
            phase?.('rendering.level.night');
            // Give the light grid and the tiles the same footprint. Prepare half a
            // second of travel, capped at one extra tile even on a camera jump.
            const camera = context.basement.camera, velocity = camera?.velocity ?? [0, 0];
            const margin = aheadOf({ margin: 64, velocity, lead: Math.min(.5, 256 / Math.max(1, Math.hypot(...velocity))) });
            const view = camera ? viewAhead(camera.getVisibleBounds({ blend }), margin) : null;
            const amount = (this.day_night ? this.night_amount : 1) * Math.max(0, Math.min(1, this.night_scale ?? 1));
            if (this.light_grid) phase?.('rendering.level.grid');
            const grids = this.light_grid?.grids(view) ?? []; let lights = this.light_grid?.liveLights({ view }) ?? [];
            phase?.('rendering.level.rooms');
            const areas = this.nightAreas(context);
            // a view's lamps light this map's night, and its window is as dark as its own map's night (with the sky)
            if (views.length) {
                const time = context.lobby?.time, sky = time?.settings.phases.length ? time.darkness : 0;
                lights = [...lights];
                for (const { view, at, opacity } of views) {
                    for (const l of view.lights(at, { blend })) lights.push(opacity < 1 ? { ...l, intensity: (l.intensity ?? 1) * opacity, glow: (l.glow ?? 0) * opacity } : l);
                    const area = view.nightArea(this.night.tint, sky); if (area) areas.push(area);
                }
            }
            phase?.('rendering.level.night');
            // Live lights by zoom, as classic lit its nearest 40, 18 or 10 lamps: a band each way so a car cruising near a
            // threshold does not flicker lamps on and off. A map's `night.max_lights` ([near, mid, far]) overrides it.
            const zoom = camera?.getView?.(blend)?.zoom ?? 1, bands = this.night.max_lights ?? [40, 18, 10];
            let lod = this.light_lod ?? 0;
            while (lod < 2 && zoom < [.68, .48][lod]) lod++;
            while (lod > 0 && zoom > [.74, .54][lod - 1]) lod--;
            this.light_lod = lod;
            render.drawNight({ tint: this.night.tint, scale: this.night.scale, soft: this.night.soft, glare: this.night.glare,
                grade: this.night.grade, amount, grids, lights, areas, cuts, margin, blend, phase, max_lights: bands[lod], fade_seconds: .2, wall_light: this.night.wall_light, top_light: this.night.top_light });
            // what shines in its views through the dark (lit windows), over the night
            // (and only where the window is open: laid over the night, it would shine on a floor standing over the view)
            if (amount > .001) for (const { view, at, opacity } of views) for (const window of view.open) { const packet = view.picture(at, { part: 'night', window, resolve: packets => render.picturePackets(packets), opacity: opacity * amount }); if (packet) frame?.submit(packet); }
        }
        // the rooms she is not in, under their shadow, or under the roof from outside: over the night, under the rain
        if (this.room_look) {
            phase?.('rendering.level.rooms');
            const view = render.heightViewAt(blend), time = context.lobby?.time, sky = time?.settings.phases.length ? time.darkness : 0;
            if (view) for (const packet of roomCoverPackets({ view, rooms: this.map.rooms.rooms, state: this.room_state, shape: this.roof_shape, look: this.room_look, height: this.definition.wall_look?.height ?? 0,
                night: this.night ? { tint: this.night.tint, amount: sky * Math.max(0, Math.min(1, this.night_scale ?? 1)) } : null, cover: context.lobby?.weather?.covers().cover ?? {} })) frame?.submit(packet);
        }
        // Then the particles over everything, the map's weather and anything else's, day or night.
        phase?.('rendering.level.particles');
        // (the lamps under the roof do not light the rain over it)
        const roofed = this.roof_shape && this.room_state.roof > .5 ? this.roof_shape.rooms.flatMap(r => r.rects) : null;
        render.drawParticles({ blend, phase, layered: false, lit_by: roofed && (({ position: [x, y] }) => !roofed.some(r => x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h)) });
    }
    /**
     * Where the map's rooms thin its night (nightAreas): an outdoor room down to the sky's darkness on the world's clock
     * (none, without a clock with phases), an indoor room with a `fill` to its fill while its `lights_off` flag is unset.
     */
    nightAreas(context) {
        const rooms = this.map?.rooms?.rooms; if (!rooms?.length) return [];
        const time = context.lobby?.time, sky = time?.settings.phases.length ? time.darkness : 0;
        return nightAreas(rooms, this.night, { sky });
    }
    /** Sets up how the rooms she is not in are shown: the map's `room_look` over the engine's ROOM_LOOK, on a map of more than one room. */
    coverRooms(context, definition) {
        const rooms = this.map.rooms?.rooms ?? [];
        this.room_look = rooms.length > 1 ? readRoomLook(definition.room_look, `${this.level_id}.room_look`) : null;
        this.roof_shape = this.room_look?.roof ? roofShape(rooms, { size: definition.size }) : null;
        this.room_state = { veil: new Map(), roof: undefined }; this.seen_room = null;
        this.followRooms(context, 100);   // (as it should be from the first frame)
    }
    /** The room the first focus stands in (a doorway belongs to none: the one it came from), and each other's shadow eased toward it. */
    followRooms(context, seconds) {
        const rooms = this.map?.rooms; if (!this.room_look && !this.open_sky) return;
        const focus = this.mapFocuses(context)[0]; this.seen_room = rooms.roomAt(focus.position ?? focus)?.id ?? this.seen_room;
        if (!this.room_look) return; const here = this.seen_room, ways = here ? rooms.exposure(here) : null;
        const view = this.roof_shape && rooms.room(here)?.type === 'outdoor' ? context.basement.render?.heightViewAt?.(1) : null;
        const hidden = !!view && underRoof(this.roof_shape, view, focus.position ?? focus, { height: this.definition.wall_look?.height ?? 0, look: this.room_look });
        easeRooms(this.room_state, rooms.rooms, { here, hidden, openness: id => ways?.get(id) ?? 0, look: this.room_look, seconds });
    }
    /**
     * Makes the particle systems of every state of the world's weather (born at none until the weather brings them). With
     * `sky`, the rectangles of an indoor map's outdoor rooms, it falls on those alone from indoors, and on all in view
     * while the roof is on (from one of them).
     */
    makeWeather(context, sky = null) {
        const weather = context.lobby?.weather; if (!weather) return;
        const physics = context.basement.physics, source = physics.elements?.asset_library;
        for (const [state, { particles }] of Object.entries(weather.settings.states)) for (const p of particles) {
            const record = readParticleSystem(typeof p.system === 'string' ? source?.getResource(p.system) ?? (() => { throw new TypeError(`Unknown particle system: ${p.system}`); })() : p.system, p.system);
            if (sky && p.area !== 'view') continue;
            for (const rect of sky ?? [null]) {
                const id = physics.createParticleSystem(p.system, { ...(Array.isArray(p.area) ? { area: p.area } : {}), ...(p.at ? { at: p.at } : {}) });
                physics.setParticleRate(id, { rate: 0, density: 0 });
                this.particles.push({ id, view: p.area === 'view', sky: rect, first: rect === sky?.[0], margin: p.margin ?? 96, weather: state, rate: record.rate, density: record.density, amount: 0 });
            }
        }
    }
    /** Sets the weather's particle systems' rates from how much of their state there is now. */
    followWeather(context) {
        const weather = context.lobby?.weather; if (!weather) return;
        for (const p of this.particles ?? []) if (p.weather) {
            const amount = weather.amount(p.weather); if (Math.abs(amount - p.amount) < .002 && (amount > 0 || p.amount === 0)) continue;
            p.amount = amount; context.basement.physics.setParticleRate(p.id, { rate: p.rate * amount, density: p.density * amount });
        }
    }
    /** Keeps the particle systems marked area 'view' on what the camera sees (with their margin). */
    followView(context) {
        const camera = context.basement.camera; if (!camera) return;
        const out = this.open_sky && (this.roof_shape ? this.room_state.roof > .5 : this.map.rooms.room(this.seen_room)?.type === 'outdoor'), [width, height] = this.definition.size;
        for (const p of this.particles ?? []) if (p.view) {
            const b = camera.getVisibleBounds({ margin: p.margin }); let { left, top, right, bottom } = b;
            // (an outdoor room at the map's edge goes on past it: the sky over the city beyond)
            if (p.sky && !(out && p.first)) { const s = p.sky, l = s.x <= 0 ? left : s.x, t = s.y <= 0 ? top : s.y, r = s.x + s.w >= width ? right : s.x + s.w, d = s.y + s.h >= height ? bottom : s.y + s.h;
                left = Math.max(left, l); top = Math.max(top, t); right = out ? left : Math.min(right, r); bottom = Math.min(bottom, d); }
            context.basement.physics.setParticleArea(p.id, [left, top, Math.max(0, right - left), Math.max(0, bottom - top)]);
        }
    }
    /**
     * The map's sound, from its `audio` section (readMapAudio): the room's reverb (a room's own, else the map's), its
     * music by area and by the room its speakers are in, heard through the doors between, sounds muffled through the
     * walls and doors between them and the listener, and the footsteps of anyone whose walk marks a step (`footstep_l`,
     * `footstep_r`), from the floor underfoot and the shoes they wear (their `shoes` property), and its sliding doors as
     * they open and shut (`doors`, by door type). The listener is the first
     * map focus. A map with no `audio` is silent: no reverb, no music.
     */
    startSound(context, definition) {
        const audio = context.basement.audio; if (!audio) return;
        this.sound = definition.audio ? readMapAudio(definition.audio, `${this.level_id}.audio`) : null;
        const assets = context.basement.physics.elements?.asset_library;
        this.stepped = new WeakMap(); this.footsteps = this.sound?.footsteps ? readFootsteps(assets.getResource(this.sound.footsteps), this.sound.footsteps) : null;
        // (by the ids the map builder gives its doors)
        this.door_voices = new Map((definition.doors ?? []).flatMap((d, i) => { const sounds = this.sound?.doors[d.type ?? 'plain']; return sounds ? [[`door_${i}`, { sounds, rooms: d.rooms ?? [], voice: null }]] : []; }));
        this.listener_room = undefined; this.exposure = null;
        const rooms = this.map.rooms;
        // The world's weather as it is heard: under the sky (the `weather` switch, or an outdoor room) as each state sounds,
        // and under a roof as its `indoors` sounds, through the windows and on the map's own `roof`.
        const weather = context.lobby?.weather;
        this.sky_rooms = rooms.rooms.filter(r => r.type === 'outdoor').map(r => r.id);
        this.glass = this.weathered ? [] : mapGlass(definition, { rooms: rooms.rooms, source: assets, state: DROPS.state }); this.heard_room = null;
        const under_sky = this.weathered || this.sky_rooms.length > 0, under_roof = !this.weathered && (this.glass.length > 0 || this.sound?.roof > 0);
        this.weather_sounds = Object.entries(weather?.settings.states ?? {}).filter(([, s]) => s.sound).map(([state, s]) => ({ state, indoors: s.sound.indoors,
            glass: this.glass.filter(g => g.state === state), sound: under_sky ? new weatherSound(audio, s.sound) : null, inside: under_roof && s.sound.indoors ? new weatherSound(audio, s.sound.indoors) : null }));
        // How muffled a point is from the listener: nothing between in the same room (or where either stands in no room),
        // else as shut as the most open way through the doors between.
        audio.setHearing(at => {
            const here = this.listener_room, there = rooms.roomAt(at)?.id ?? null;
            if (!here || !there || here === there) return 0;
            this.exposure ??= rooms.exposure(here);
            return 1 - (this.exposure.get(there) ?? 0);
        });
        if (this.footsteps) context.on('animationMarker', marker => this.footstep(context, marker));
        this.followSound(context);
    }
    followSound(context) {
        const audio = context.basement.audio; if (!audio || !this.map) return;
        const focus = this.mapFocuses(context)[0]; if (!focus) return;
        const position = focus.position ?? focus, rooms = this.map.rooms, room = rooms.roomAt(position);   // (a focus is a point, or {position, velocity})
        audio.listen(position);
        this.listener_room = room?.id ?? null; this.exposure = null;   // (the doors move: the ways through are asked again each step, when a sound needs them)
        if (!this.sound) { audio.setRoom(null); audio.music(null); return; }
        const reverb = (room && this.sound.rooms[room.id]?.reverb) || this.sound.reverb;
        audio.setRoom(reverb ?? null);
        audio.music(musicMix(this.sound.music, { position, room: room?.id ?? null, outdoor: room?.type === 'outdoor',
            openness: target => { this.exposure ??= rooms.exposure(room.id); return this.exposure.get(target) ?? 0; } }));
    }
    /**
     * Moves on what the weather sounds like where the listener is: all of it under the sky; in a room, as much as the
     * open doors let in from an outdoor one, and the rest as it sounds through the glass (heardThrough) or on the roof.
     */
    followWeatherSound(context, seconds) {
        if (!this.weather_sounds?.length) return;
        const at = context.basement.audio.listener, here = this.heard_room = this.listener_room ?? this.heard_room;   // (a doorway belongs to no room: still the one she left)
        const openness = room => { if (!here || !room || room === here) return 1; this.exposure ??= this.map.rooms.exposure(here); return this.exposure.get(room) ?? 0; };
        for (const { state, sound, inside, indoors, glass } of this.weather_sounds) {
            const amount = context.lobby.weather.amount(state);
            if (!(amount > .001)) { sound?.stop(); inside?.stop(); continue; }
            const sky = this.weathered ? 1 : here ? Math.max(0, ...this.sky_rooms.map(openness)) : 0;
            sound?.updateState(seconds, { amount, at, share: sky, ...(sky < 1 ? { panes: [] } : {}) });
            if (inside) { const { share, panes } = heardThrough(glass, at, { ...indoors, openness }); inside.updateState(seconds, { amount, at, share: Math.max(share, this.sound?.roof ?? 0) * (1 - sky), panes }); }
        }
    }
    /**
     * The doors that began to move this frame (`map.updateState`'s list), each heard from its opening. A door stands in
     * both its rooms, so from either it is clear, and from another as muffled as the more open way to one of them. One
     * that turns back part way drops the sound it was making.
     */
    doorSounds(context, moved) {
        const audio = context.basement.audio; if (!moved || !audio) return;
        for (const { key, open, position } of moved) {
            const door = this.door_voices?.get(key); if (!door) continue;
            const here = this.listener_room; let muffle = null;   // (null: as the hearing says, for a door that names no rooms)
            if (door.rooms.length) {
                if (!here || door.rooms.includes(here)) muffle = 0;
                else { this.exposure ??= this.map.rooms.exposure(here); muffle = 1 - Math.max(...door.rooms.map(id => this.exposure.get(id) ?? 0)); }
            }
            door.voice?.stop?.(.06);
            door.voice = audio.playSound(open ? door.sounds.open : door.sounds.shut, { at: position, muffle });
        }
    }
    /** What the floor is made of at a point, for what sounds on it (the map's audio floors): 'wood', 'carpet', ... or null. */
    floorAt(at) { return floorAt(this.sound, at, this.map.rooms.roomAt(at)?.id ?? null) ?? null; }
    /** A walker's step: the floor's sound, and the shoes' own through it as far as the floor lets them be heard. */
    footstep(context, { entity, name, simulation_tick: tick }) {
        if ((name !== 'footstep_l' && name !== 'footstep_r') || !entity || entity.destroyed) return;
        // (a walk and the pace laid over it each mark the same foot coming down: one step, one sound)
        const last = this.stepped.get(entity); if (tick !== undefined && last?.name === name && tick - last.tick < 4) return; this.stepped.set(entity, { name, tick });
        const at = entity.position, floor = this.floorAt(at);
        const table = this.footsteps, spec = floor && table.floors[floor]; if (!spec) return;
        const audio = context.basement.audio, shoe = entity.get('shoes') ?? table.shoe, volume = table.volume * this.footstepVolume(context, entity);
        if (!(volume > 0)) return;
        audio.playSound(spec.sound, { at, volume });
        if (shoe && table.shoes[shoe] && spec.soft > 0) audio.playSound(table.shoes[shoe], { at, volume: volume * spec.soft });
    }
    /** How loud a walker's steps are (0 silent): its `step_volume` property (1 by default). A game's level may turn them all down (a footsteps setting). */
    footstepVolume(context, entity) { return entity.get('step_volume') ?? 1; }
    leave(context) { context.basement.render?.setEffects(null, { slot: 'grade', keep_slot: true }); if (this.day) context.basement.render?.setEffects(null, { slot: 'day', keep_slot: true }); this.views = null; const audio = context.basement.audio; if (audio) { audio.setHearing(null); audio.music(null); audio.setRoom(null); } for (const w of this.weather_sounds ?? []) { w.sound?.stop(); w.inside?.stop(); } this.weather_sounds = null; this.sound = null; this.footsteps = null; this.door_voices = null; this.agents?.dispose(); this.agents = null; for (const name of this.light_groups ?? []) context.basement.render?.setLightGroup(name, true); this.light_groups = null; for (const p of this.particles ?? []) context.basement.physics.removeParticleSystem(p.id); this.particles = []; this.weathered = false; if (this.night_on) this.setNight(context, false); if (this.lighting) context.basement.render?.setLightShadows(null); this.lighting = false; this.night = null; if (this.map) { this.map.destroy(); memoryOf(context).set(this.level_id, this.map.saveState().memory); } this.map = null; this.light_grid = null; if (this.height_view) context.basement.render?.setHeightView(null); this.height_view = null; }
    /**
     * Who counts as standing on an exit (its `occupied` property, which a marker's look switches on): by default
     * every active character. A level overrides it for the player alone.
     */
    exitFocuses(context) { return context.basement.physics.elements.getEntities({ kind: 'character' }).filter(e => e.active !== false && !e.destroyed); }
    /** Sets each exit's `occupied` property (only when it changes): true while one of exitFocuses stands in it. */
    followExits(context, seconds = 0) {
        const exits = this.getExits(); if (!exits.length) return;
        const on = new Set(); for (const body of this.exitFocuses(context)) { const exit = this.exitAt(body, exits); if (exit) on.add(exit.entity); }
        for (const { entity } of exits) {
            const now = on.has(entity);
            if (!!entity.get('occupied') !== now) entity.set('occupied', now);
            const fade = entity.get('marker_fade');
            if (!fade) continue;
            const look = entity.get('look'), current = look.values.marker_active;
            const target = now ? 1 : 0, duration = now ? fade.enter : fade.leave;
            if (current === target) continue;
            const distance = duration ? seconds / duration : 1;
            const next = Math.abs(target - current) <= distance + 1e-9 ? target : current + (now ? distance : -distance);
            entity.set('look', { ...look, values: { ...look.values, marker_rest: 1 - next, marker_active: next } });
            if ((current === 1) !== (next === 1)) entity.set('marker_full', next === 1);
            if ((current > 0) !== (next > 0)) entity.set('marker_lit', next > 0);
        }
    }
    /** Every exit: `{entity, target, label, auto, arrive, through, unit, also, bounds}`. `also` (the trigger's `data.also`,
     * `{target, label, arrive?, unit?}`) is a second way it leads, or null; `unit` is the game's own word on who may take it.
     * `through` (the trigger's `data.through`) lists the
     * authored ids of the doors it leads out by (a bank of lifts), or is empty. `arrive` (the trigger's `data.arrive`, `[x, y]` or
     * `[x, y, angle]`) is where on the target map someone taking it arrives, for an exit with no way back there. */
    getExits() {
        if (!this.map) return [];
        return this.map.entities(undefined, { section: 'triggers' }).filter(e => typeof e.data?.target === 'string').map(entity => {
            const b = entity.physics_system.getBodyBounds(entity); return { entity, target: entity.data.target, label: entity.data.label ?? null, auto: !!entity.data.auto, arrive: arrivePose(entity.data.arrive), through: entity.data.through ?? [], unit: entity.data.unit ?? null, also: alsoOf(entity.data.also), bounds: b };
        });
    }
    /** The exit a body stands in, or null. */
    exitAt(body, exits = this.getExits()) {
        const [x, y] = body.position;
        for (const exit of exits) { const b = exit.bounds; if (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom && exit.entity.physics_system.containsPoint(exit.entity, body.position)) return exit; }
        return null;
    }
    /** Where someone arriving from `from` stands: inside the exit leading back there, else the map's spawn. */
    arrivalPose(context, from, body) {
        const world = context.basement.physics, [width, height] = this.definition.size, spawn = this.definition.spawn ?? [width / 2, height / 2];
        const gate = from === null ? null : this.getExits().find(exit => exit.target === from) ?? this.getExits().find(exit => exit.also?.target === from);
        if (!gate) return { position: [...spawn], rotation: -Math.PI / 2 };
        const b = gate.bounds, cx = (b.left + b.right) / 2, cy = (b.top + b.bottom) / 2;
        // Step out the way away from what stands behind the exit: off a map edge, in from it; out of a door in a street
        // front, away from the building. Ties go to the map edge the exit sits nearest. A blocked way gives way to the next.
        const DIRS = { S: [0, -1], N: [0, 1], W: [1, 0], E: [-1, 0] };
        const out = (side, step) => { const dir = DIRS[side]; return [side === 'S' || side === 'N' ? cx : (dir[0] > 0 ? b.right : b.left) + dir[0] * step, side === 'W' || side === 'E' ? cy : (dir[1] > 0 ? b.bottom : b.top) + dir[1] * step]; };
        const opposite = { S: 'N', N: 'S', W: 'E', E: 'W' }, clear = p => p[0] > 0 && p[1] > 0 && p[0] < width && p[1] < height && world.isPlacementClear(body, p, { ignore_body: body, include_ghosts: false });
        const backed = side => [20, 40, 60].some(step => !clear(out(opposite[side], step)));
        const edges = { S: height - b.bottom, N: b.top, W: b.left, E: width - b.right }, sides = Object.keys(edges).sort((x, y) => (backed(y) - backed(x)) || edges[x] - edges[y]);
        const inExit = p => this.getExits().some(exit => world.containsPoint(exit.entity, p));
        for (const side of sides) for (let step = 20; step <= 200; step += 10) {
            const position = out(side, step), dir = DIRS[side];
            if (!inExit(position) && clear(position)) return { position, rotation: Math.atan2(dir[1], dir[0]) };
        }
        return { position: [...spawn], rotation: -Math.PI / 2 };
    }
    /** The leader at the pose; each follower in the nearest clear spot beside it or further in, never in an exit. */
    placeTravellers(context, [leader, ...followers], pose) {
        const world = context.basement.physics, ahead = [Math.cos(pose.rotation), Math.sin(pose.rotation)], side = [-ahead[1], ahead[0]];
        const put = (body, position) => world.updateBody(body, { position, rotation: pose.rotation, linear_velocity: [0, 0], angular_velocity: 0 });
        const inExit = p => this.getExits().some(exit => world.containsPoint(exit.entity, p));
        put(leader, pose.position);
        const spots = [];
        for (let ring = 0; ring <= 6; ring++) for (const lateral of ring ? [0, 1, -1, 2, -2] : [1, -1, 2, -2]) spots.push([pose.position[0] + ahead[0] * 26 * ring + side[0] * 24 * lateral, pose.position[1] + ahead[1] * 26 * ring + side[1] * 24 * lateral]);
        for (const body of followers) put(body, spots.find(p => !inExit(p) && world.isPlacementClear(body, p, { ignore_body: body, include_ghosts: false })) ?? pose.position);
    }
}
