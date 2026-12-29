// ===== LV1 LOBBY =====
// The game loop: time and order. It runs levels and systems through their hooks in a fixed order each
// tick (input, UI, before physics, physics, after physics, camera, then render), keeps the pause reasons,
// loads and unloads levels between ticks, and drives the clock (levelLobby). It is handed the Basement's
// running systems and the other jacks; it builds none of them and knows nothing about the game.
import { levelLobby } from './level-lobby.mjs';
import { gameLevel } from './runtime/game-level.mjs';
import { worldClock } from '../basement/timers/index.mjs';
import { worldWeather } from '../basement/weather/index.mjs';

const hooks = ['attach', 'detach', 'beforePhysics', 'afterPhysics', 'afterSteps', 'render', 'levelEntered', 'levelLeaving','gameplayPaused'];
function synchronous(fn, receiver, args) {
    if (fn && ['AsyncFunction', 'GeneratorFunction', 'AsyncGeneratorFunction'].includes(fn.constructor.name)) throw new TypeError('Runtime hooks must be synchronous; load assets in level.prepare');
    const result = fn?.apply(receiver, args);
    if (result && typeof result.then === 'function') {
        // Reject the contract while observing a returned rejection; do not leak an
        // unhandled asynchronous error after the caller's synchronous cleanup.
        Promise.resolve(result).catch(() => {});
        throw new TypeError('Runtime hooks must be synchronous; load assets in level.prepare');
    }
    return result;
}
function attempt(errors, fn) { try { fn(); } catch (error) { errors.push(error); } }
function failures(errors, message) { if (errors.length) throw new AggregateError(errors, message); }


export class gameLoop {
    #engine; #jacks; #world; #step; #controls; #ui; #audio; #damage; #decals; #scenes; #camera; #render; #clock; #time; #weather; #played = 0;
    #levels = new Map(); #systems = new Map(); #active = null; #persistent = new Set();
    #running = false; #destroyed = false; #phase = 'idle'; #loading = false; #pauses = new Map();
    #schedule; #cancel; #rest = null; #detail = null; #frame = null; #generation = 0; #slows = new Map(); #scale = 1;

    /**
     * `engine` is what contexts call `engine`; `jacks` are `{basement, directory, penthouse, game}`;
     * `step_world(seconds)` advances the physics world one fixed step (only the loop may); `time` is the world
     * clock's record (WORLD_CLOCK's fields) and `weather` the world weather's (WORLD_WEATHER's), both stepped with the game.
     */
    constructor({ engine, jacks, step_world, clock = {}, time = {}, weather = {}, animation = {}, frame_clock,
        schedule_frame = typeof requestAnimationFrame === 'function' ? callback => requestAnimationFrame(callback) : null,
        cancel_frame = typeof cancelAnimationFrame === 'function' ? handle => cancelAnimationFrame(handle) : null }) {
        if (schedule_frame !== null && typeof schedule_frame !== 'function' || cancel_frame !== null && typeof cancel_frame !== 'function') throw new TypeError('Frame scheduling requires functions');
        if (typeof step_world !== 'function') throw new TypeError('The loop needs step_world');
        this.#engine = engine; this.#jacks = jacks; this.#step = step_world;
        const { physics, controls, camera, render } = jacks.basement;
        this.#world = physics; this.#controls = controls; this.#ui = jacks.basement.ui ?? null; this.#audio = jacks.basement.audio ?? null; this.#damage = jacks.basement.damage ?? null; this.#decals = jacks.basement.decals ?? null; this.#scenes = jacks.basement.scenes ?? null; this.#camera = camera; this.#render = render;
        this.#world.rigs._setGuard(()=>{if(this.#phase==='render')throw new Error('Render hooks cannot change animation');});
        const config = { STEP_MS: this.#world.config.fixed_step * 1000, MAX_FRAME_MS: 100, MAX_STEPS: 6, STEP_BUDGET_MS: 24, GAME_SPEED: 1, ...clock };
        if (config.STEP_MS !== this.#world.config.fixed_step * 1000) throw new TypeError('Lobby and physics fixed steps must match');
        if (![config.MAX_FRAME_MS, config.MAX_STEPS, config.GAME_SPEED].every(v => Number.isFinite(v) && v > 0) || !Number.isInteger(config.MAX_STEPS) || !(Number.isFinite(config.STEP_BUDGET_MS) && config.STEP_BUDGET_MS >= 0)) throw new TypeError('Invalid Lobby clock configuration');
        this.#schedule = schedule_frame; this.#cancel = cancel_frame;
        // Rigs out of sight rest (basement rigs.setView): each step the view, grown by `margin` world units, is handed
        // to the rigs before anything moves. `rest_unseen: false` animates every rig wherever it is. With `detail`
        // ({radius, zoom}), while the camera's zoom is at or under `zoom`, a rig farther than `radius` world units from the
        // middle of the view is plain: its hair, hems and other chains rest carried whole while it walks on (drawn from
        // afar as a sprite of its pose, `look.pose_picture`, they would not be seen).
        const { rest_unseen = true, margin = 160, detail = null, ...unknown } = animation ?? {};
        if (Object.keys(unknown).length || typeof rest_unseen !== 'boolean' || !(Number.isFinite(margin) && margin >= 0)) throw new TypeError('animation is {rest_unseen: true or false, margin: world units >= 0, detail: {radius, zoom} or null}');
        if (detail !== null && !(Number.isFinite(detail?.radius) && detail.radius >= 0 && Number.isFinite(detail?.zoom) && detail.zoom > 0)) throw new TypeError('animation.detail is {radius: world units >= 0, zoom: > 0} or null');
        this.#rest = rest_unseen ? margin : null; this.#detail = rest_unseen && detail ? { radius: detail.radius, zoom: detail.zoom } : null;
        this.#clock = new levelLobby(Object.freeze(config), frame_clock, jacks.basement.profiler);
        this.#time = time instanceof worldClock ? time : new worldClock(time);
        this.#weather = weather instanceof worldWeather ? weather : new worldWeather(weather);
        this.#clock.plugIn({ isRunning: () => this.running, isPaused: () => this.paused || !this.active_level,
            beginFrame: () => { if(this.paused || !this.active_level)this.#pollControls(); },
            simulateStep: () => this.#simulate(),
            afterSimulation: steps => this.#afterSteps(steps),
            renderFrame: blend => this.render(blend),
            timeScale: ms => this.#timeScale(ms),
            scheduleNextFrame: () => this.#queueFrame() });
    }
    /**
     * Slow motion: the game runs at `scale` (0.05..1) of its speed, eased in over `ramp_in` real seconds, held for
     * `seconds`, then eased back out over `ramp_out` on an S-curve. The steps stay fixed and are spaced further apart.
     * Each `slot` keeps its own slow motion (a finisher's beat, a held breath) and the game runs at the slowest of them;
     * a new one in a slot takes over from the one there, from where it is. Returns `end(ramp_out)`, which eases that
     * one back from wherever it is (0: at once). Real seconds pass only while the game is not paused.
     */
    slowTime(scale, { seconds = Infinity, ramp_in = 0, ramp_out = 0, slot = 'main' } = {}) {
        this.#live();
        if (!(Number.isFinite(scale) && scale >= .05 && scale <= 1)) throw new RangeError('A slow motion scale is between 0.05 and 1');
        for (const [name, value] of Object.entries({ seconds, ramp_in, ramp_out })) if (!(value >= 0)) throw new RangeError(`slowTime's ${name} is a number >= 0`);
        if (typeof slot !== 'string' || !slot) throw new TypeError('A slow motion slot is a name');
        const slow = { scale, from: this.#slows.get(slot)?.now ?? 1, now: this.#slows.get(slot)?.now ?? 1, age: 0, ramp_in, hold: seconds, ramp_out, ending: null };
        this.#slows.set(slot, slow);
        return (out = ramp_out) => { if (this.#slows.get(slot) === slow && !slow.ending) slow.ending = { from: slow.now, age: 0, ramp: out }; };
    }
    /** Steps a second of game time: 60 unless `setStepRate` changed it. */
    get step_rate() { return Math.round(1 / this.#world.config.fixed_step); }
    /**
     * How many steps a second the game is simulated in, 20 to 120. Everything keeps its speed: at 30 each step is twice as
     * long and there are half as many, and frames are still drawn between them, so it costs less to run.
     * Call it between steps (from a menu, not from a step's or a drawing's hook); it holds from the next step.
     */
    setStepRate(rate) {
        this.#idle();
        if (!(Number.isInteger(rate) && rate >= 20 && rate <= 120)) throw new RangeError('A step rate is a whole number from 20 to 120');
        this.#world.setFixedStep(1 / rate);
        this.#clock.loop_config = Object.freeze({ ...this.#clock.loop_config, STEP_MS: this.#world.config.fixed_step * 1000 });
        return this;
    }
    /** How fast the game runs now: 1, or less in a slow motion. */
    get time_scale() { return this.#scale; }
    #timeScale(ms) {
        if (!this.#slows.size) return this.#scale = 1;
        if (this.paused || !this.active_level) return this.#scale;
        const t = ms / 1000;
        let scale = 1;
        for (const [slot, s] of this.#slows) {
            if (!s.ending) {
                s.age += t;
                if (s.age < s.ramp_in + s.hold) { const k = s.ramp_in ? Math.min(1, s.age / s.ramp_in) : 1; s.now = s.from + (s.scale - s.from) * k; scale = Math.min(scale, s.now); continue; }
                s.ending = { from: s.scale, age: s.age - s.ramp_in - s.hold, ramp: s.ramp_out };   // (the time past the hold counts)
            } else s.ending.age += t;
            const e = s.ending, k = e.ramp ? Math.min(1, e.age / e.ramp) : 1;
            if (k >= 1) { this.#slows.delete(slot); continue; }
            s.now = e.from + (1 - e.from) * k * k * (3 - 2 * k); scale = Math.min(scale, s.now);
        }
        return this.#scale = scale;
    }
    /** The clock: fixed steps, frames drawn between them. */
    get clock() { return this.#clock; }
    /** The world's clock (the date, the time of day, its phase and darkness): it moves with the game's steps, so it pauses with it. */
    get time() { return this.#time; }
    /** Seconds of play stepped so far (not while paused): what pulsing looks follow. */
    get played() { return this.#played; }
    /** The world's weather (its state and intensity, fading from one to the next): it moves with the game's steps. */
    get weather() { return this.#weather; }
    get active_level() { return this.#active?.level ?? null; }
    get running() { return this.#running; }
    get loading() { return this.#loading; }
    get paused() { return this.#pauses.size > 0; }
    get pause_reasons() { return [...this.#pauses.values()]; }
    get phase() { return this.#phase; }
    get destroyed() { return this.#destroyed; }
    listLevels() { return [...this.#levels.keys()]; }
    listSystems() { return [...this.#systems.keys()]; }
    #live() { if (this.#destroyed) throw new Error('Runtime is disposed'); }
    #idle() { this.#live(); if (this.#phase !== 'idle') throw new Error(`Operation requires a runtime boundary; current phase: ${this.#phase}`); }
    #context(cleanups) {
        let live = true;
        cleanups.push(() => { live = false; });
        const requireLive = () => { this.#live(); if (!live) throw new Error('Lifecycle context has been retired'); };
        return Object.freeze({ engine: this.#engine, basement: this.#jacks.basement, lobby: this, directory: this.#jacks.directory, penthouse: this.#jacks.penthouse, game: this.#jacks.game,
            createEntity: (packet, options) => { requireLive(); return this.createEntity(packet, options); },
            on: (event, handler) => {
                requireLive();
                const unsubscribe = this.#world.on(event, handler); cleanups.push(unsubscribe); return unsubscribe;
            },
            defer: cleanup => { requireLive(); if (typeof cleanup !== 'function') throw new TypeError('Cleanup must be a function'); cleanups.push(cleanup); }
        });
    }
    #clean(cleanups, errors) { for (const cleanup of cleanups.splice(0).reverse()) attempt(errors, cleanup); }
    #callSystems(hook, ...args) {
        const profiler = this.#jacks.basement.profiler;
        for (const entry of this.#systems.values()) {
            const fn = entry.system[hook];
            if (!fn) continue;
            if (profiler?.recording) profiler.measure(`systems.${entry.system_id}.${hook}`, () => synchronous(fn, entry.system, [entry.context, ...args]));
            else synchronous(fn, entry.system, [entry.context, ...args]);
        }
    }
    registerLevel(level_id, Level) {
        this.#idle();
        if (typeof level_id !== 'string' || !level_id.trim() || typeof Level !== 'function' || !(Level.prototype instanceof gameLevel) && Level !== gameLevel) throw new TypeError('Register a level_id and gameLevel class');
        if (this.#levels.has(level_id)) throw new Error(`Level already registered: ${level_id}`);
        this.#levels.set(level_id, Level); return this;
    }
    registerSystem(system_id, system) {
        this.#idle();
        if (typeof system_id !== 'string' || !system_id.trim() || !system || typeof system !== 'object') throw new TypeError('Register a system_id and system instance');
        if (this.#systems.has(system_id)) throw new Error(`System already registered: ${system_id}`);
        for (const name of hooks) if (system[name] !== undefined && typeof system[name] !== 'function') throw new TypeError(`Invalid system hook: ${name}`);
        const cleanups = [], entry = { system_id, system, cleanups, context: this.#context(cleanups) };
        this.#phase = 'registration';
        try {
            synchronous(system.attach, system, [entry.context]);
            if (this.active_level) synchronous(system.levelEntered, system, [entry.context, this.active_level]);
            this.#systems.set(system_id, entry);
        } catch (error) {
            const errors = [error]; attempt(errors, () => synchronous(system.detach, system, [entry.context])); this.#clean(cleanups, errors);
            failures(errors, `Failed to attach system: ${system_id}`);
        } finally { this.#phase = 'idle'; }
        return this;
    }
    removeSystem(system_id) {
        this.#idle(); const entry = this.#systems.get(system_id); if (!entry) return false;
        this.#phase = 'registration'; const errors = []; this.#systems.delete(system_id);
        try {
            if (this.active_level) attempt(errors, () => synchronous(entry.system.levelLeaving, entry.system, [entry.context, this.active_level]));
            attempt(errors, () => synchronous(entry.system.detach, entry.system, [entry.context])); this.#clean(entry.cleanups, errors);
            failures(errors, `Failed to remove system: ${system_id}`);
        } finally { this.#phase = 'idle'; }
        return true;
    }
    createEntity(packet = {}, { lifetime = 'level' } = {}) {
        this.#live();
        if (this.#phase === 'render') throw new Error('Render hooks cannot create entities');
        if (!['level', 'session'].includes(lifetime)) throw new TypeError('lifetime must be level or session');
        if (lifetime === 'level' && !this.active_level) throw new Error('Level entities require an active level; use session lifetime for persistent actors');
        const entity = this.#world.createEntity(packet);
        if (lifetime === 'session') this.#persistent.add(entity);
        return entity;
    }
    retainEntity(entity) {
        this.#live();
        if(!['idle','registration','input','beforePhysics','afterPhysics','transition'].includes(this.#phase))throw new Error('Retain entities at a runtime or registration boundary');
        if (!entity || this.#jacks.basement.elements.fetchEntity(entity.entity_id) !== entity) throw new Error('Retain an official entity belonging to this runtime');
        this.#persistent.add(entity); return entity;
    }
    releaseEntity(entity) {
        this.#live();
        if(!['idle','registration','input','beforePhysics','afterPhysics','transition'].includes(this.#phase))throw new Error('Release entities at a runtime or registration boundary');
        return this.#persistent.delete(entity);
    }
    async loadLevel(level_id, options = {}) {
        this.#live();
        if (!['idle', 'input', 'beforePhysics', 'physics', 'afterPhysics'].includes(this.#phase)) throw new Error('Level loading is not allowed during rendering or lifecycle hooks');
        if (this.#loading) throw new Error('A level load is already in progress');
        const Level = this.#levels.get(level_id); if (!Level) throw new Error(`Unknown level: ${level_id}`);
        this.#loading = true; let candidate, prepared, entered = false;
        try {
            candidate = new Level({ level_id });
            if (candidate.level_id !== level_id) throw new Error('Level identity does not match registration');
            prepared = await candidate.prepare(Object.freeze({ assets: this.#jacks.directory.assets }), options);
            this.#idle(); this.#phase = 'transition';
            this.#controls.clear();
            this.#world.commitCommands();
            this.#unload();
            const cleanups = [], context = this.#context(cleanups);
            this.#active = { level: candidate, context, cleanups, prepared }; entered = true;
            synchronous(candidate.enter, candidate, [context, prepared]);
            this.#world.commitCommands();
            this.#callSystems('levelEntered', candidate);
            return candidate;
        } catch (error) {
            const errors = [error];
            if (entered) attempt(errors, () => this.#unload());
            else if (candidate) attempt(errors, () => synchronous(candidate.disposePrepared, candidate, [prepared]));
            failures(errors, `Failed to load level: ${level_id}`);
        } finally { if (this.#phase === 'transition') this.#phase = 'idle'; this.#loading = false; }
    }
    #unload() {
        const active = this.#active; if (!active) return;
        const errors = [];
        for (const entry of [...this.#systems.values()].reverse()) attempt(errors, () => synchronous(entry.system.levelLeaving, entry.system, [entry.context, active.level]));
        attempt(errors, () => synchronous(active.level.leave, active.level, [active.context]));
        this.#clean(active.cleanups, errors);
        // The official registry is the source of truth, including entities spawned by raw
        // native factories. This is lifecycle filtering, not another entity/spatial registry.
        for (const entity of this.#jacks.basement.elements.getEntities()) if (!this.#persistent.has(entity)) attempt(errors, () => entity.destroy());
        for (const entity of this.#persistent) if (entity.destroyed) this.#persistent.delete(entity);
        this.#active = null;
        attempt(errors, () => this.#world.commitCommands());
        attempt(errors, () => synchronous(active.level.disposePrepared, active.level, [active.prepared]));
        failures(errors, 'Failed to unload level');
    }
    unloadLevel() {
        this.#idle(); if (this.#loading) throw new Error('A level load is in progress');
        this.#phase = 'transition'; try { this.#unload(); } finally { this.#phase = 'idle'; }
    }
    pause(reason = 'manual') {
        this.#live(); if (typeof reason !== 'string' || !reason) throw new TypeError('Pause requires a reason');
        const token = Symbol(reason); this.#pauses.set(token, reason);
        try { this.#controls.clear();this.#callSystems('gameplayPaused'); } catch(error) { this.#pauses.delete(token); throw error; }
        return () => { const released=this.#pauses.delete(token);if(released&&!this.paused)this.#controls.clear();return released; };
    }
    /**
     * One step, then the frame's own work (`afterSteps`), as a frame of one step would run them: what a caller that
     * steps the loop by hand (a test, a tool) gets. The clock runs its steps through #simulate and the frame's work
     * once after all of them.
     */
    updateState() { const stepped = this.#simulate(); if (stepped) this.#afterSteps(1); return stepped; }
    #simulate() {
        const profiler = this.#jacks.basement.profiler;
        return profiler?.recording ? profiler.measure('lobby.simulation', () => this.#updateState()) : this.#updateState();
    }
    // Once a frame, after its steps: what need not run at the step's 60 times a second (streaming the map round the
    // player, baking light grids, filling the streets) runs once for however many steps the frame took. On a phone
    // drawing 15 frames a second that is 4 steps' worth of it done once.
    #afterSteps(steps) {
        if (!steps || this.paused || !this.#active || !this.running) return;
        this.#idle();
        const { level, context } = this.#active, profiler = this.#jacks.basement.profiler;
        this.#phase = 'afterPhysics';
        const run = () => { synchronous(level.afterSteps, level, [context, steps]); this.#callSystems('afterSteps', steps); this.#world.commitCommands(); };
        try { if (profiler?.recording) profiler.measure('lobby.frame_work', run); else run(); }
        catch (error) { this.stop(); throw error; }
        finally { this.#phase = 'idle'; }
    }
    #updateState() {
        this.#idle(); if (!this.running) return false;
        this.#pollControls();
        if (this.paused || !this.#active) return false;
        const { level, context } = this.#active, seconds = this.#world.config.fixed_step;
        try {
            if (this.#rest !== null && this.#camera.viewport) {
                const d = this.#detail, b = d && this.#camera.getView().zoom <= d.zoom ? this.#camera.getVisibleBounds() : null;
                this.#world.rigs.setView(this.#camera.getVisibleBounds({ margin: this.#rest }), { detail: b ? { at: [(b.left + b.right) / 2, (b.top + b.bottom) / 2], radius: d.radius } : null });
            }
            this.#phase = 'beforePhysics';
            // The story's scenes go first: what a step tells people and the camera to do is in place for every system after it.
            this.#scenes?.updateState(seconds);
            this.#callSystems('beforePhysics', seconds); synchronous(level.beforePhysics, level, [context, seconds]);
            this.#phase = 'physics';
            const profiler = this.#jacks.basement.profiler;
            if (profiler?.recording) profiler.measure('physics.step', () => this.#step(seconds));
            else this.#step(seconds);
            this.#phase = 'afterPhysics'; this.#played += seconds; this.#time.updateState(seconds); this.#weather.updateState(seconds); this.#damage?.updateState(seconds); this.#decals?.updateState(seconds);
            synchronous(level.afterPhysics, level, [context, seconds]); this.#callSystems('afterPhysics', seconds);this.#world.commitCommands();
            this.#camera.updateState(seconds, seconds / this.#scale);
            return true;
        } catch (error) { this.stop(); throw error; }
        finally { this.#controls.generateGhostImage();this.#phase = 'idle'; }
    }
    #pollControls() {
        this.#phase='input';
        const profiler = this.#jacks.basement.profiler;
        try {
            if (profiler?.recording) {
                profiler.measure('controls.poll', () => this.#controls.updateState());
                if (this.#ui) profiler.measure('ui.update', () => this.#ui.updateState());
                if (this.#audio) profiler.measure('audio.update', () => this.#audio.updateState({ paused: this.paused }));
            } else {
                this.#controls.updateState(); this.#ui?.updateState(); this.#audio?.updateState({ paused: this.paused });
            }
        }   // UI runs paused or not: it is how a pause ends; the sound plays on under a pause
        catch(error){this.stop();throw error;}
        finally{this.#phase='idle';}
    }
    render(blend = 1) {
        const profiler = this.#jacks.basement.profiler;
        return profiler?.recording ? profiler.measure('lobby.render', () => this.#drawFrame(blend)) : this.#drawFrame(blend);
    }
    #drawFrame(blend) {
        this.#idle(); if (!Number.isFinite(blend) || blend < 0 || blend > 1) throw new TypeError('Render blend must be between 0 and 1');
        if (!this.#active) return false;
        const { level, context } = this.#active;
        try {
            this.#phase = 'render'; const alpha = this.paused ? 1 : blend;
            const profiler = this.#jacks.basement.profiler;
            const frame = this.#render.beginFrame(alpha);
            const options = { time: this.#played, beat: this.#audio?.musicBeat?.() ?? null, ...(synchronous(level.lookOptions, level, [context, alpha]) ?? {}) };
            if (profiler?.recording) {
                profiler.measure('rendering.looks', () => this.#render.drawLooks(alpha, options));
                profiler.measure('rendering.level', () => synchronous(level.render, level, [context, alpha, frame]));
                profiler.measure('rendering.halos', () => this.#render.drawHalos());
            } else {
                this.#render.drawLooks(alpha, options);
                synchronous(level.render, level, [context, alpha, frame]);
                this.#render.drawHalos();
            }
            this.#callSystems('render', alpha, frame);
            if (profiler?.recording) profiler.measure('rendering.end', () => this.#render.endFrame());
            else this.#render.endFrame();
            return true;
        } catch (error) { this.#render.abortFrame();this.stop(); throw error; }
        finally { this.#phase = 'idle'; }
    }
    #queueFrame() {
        if (!this.#schedule || !this.running || this.#frame !== null) return;
        const generation = this.#generation;
        this.#frame = this.#schedule(() => { if (generation !== this.#generation) return; this.#frame = null; if (this.running) this.#clock.runEngine(); });
    }
    start() {
        this.#idle(); if (this.running) return false;
        this.#running = true; this.#clock.last_frame_time = undefined; this.#clock.accumulator = 0; this.#clock.next_draw_due = undefined;
        this.#queueFrame(); return true;
    }
    stop() {
        this.#running = false; this.#generation++;
        try { this.#controls.clear(); }
        finally { try { if (this.#frame !== null && this.#cancel) this.#cancel(this.#frame); } finally { this.#frame = null; } }
    }
    dispose() {
        this.#idle(); const errors = []; attempt(errors,()=>this.stop());this.#phase = 'disposal';
        try {
            attempt(errors, () => this.#unload());
            for (const entry of [...this.#systems.values()].reverse()) {
                attempt(errors, () => synchronous(entry.system.detach, entry.system, [entry.context])); this.#clean(entry.cleanups, errors);
            }
            this.#systems.clear(); this.#persistent.clear(); this.#pauses.clear();
            attempt(errors, () => this.#ui?.dispose());
            attempt(errors, () => this.#audio?.dispose());
            attempt(errors, () => this.#controls.dispose());
            attempt(errors, () => this.#render.dispose());
            attempt(errors, () => this.#camera.stopFollowing());
            attempt(errors, () => this.#world.clearWorld()); this.#levels.clear();
        } finally { this.#destroyed = true; this.#phase = 'disposed'; }
        failures(errors, 'Runtime disposal failed');
    }
}
