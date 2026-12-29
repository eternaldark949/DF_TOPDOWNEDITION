// ===== ENGINE =====
// The game engine: every level plugged in through one jack each. `engine.basement` (systems and operations),
// `engine.lobby` (the game loop), `engine.directory` (the data), `engine.penthouse` (prefabs) and
// `engine.game` (the services a game plugs in). Lifecycle contexts carry the same jacks.
import { frameProfiler } from './basement/profiler/index.mjs';
import { physicsSystem } from './basement/physics/index.mjs';
import { controlSystem } from './basement/controls/index.mjs';
import { cameraSystem, renderSystem, canvasRenderer, recordingRenderer, webglRenderer } from './basement/rendering/index.mjs';
import { uiSystem } from './basement/ui/index.mjs';
import { audioSystem } from './basement/audio/index.mjs';
import { damageSystem } from './basement/combat/index.mjs';
import { decalSystem } from './basement/decals/index.mjs';
import { saveSystem } from './basement/saves/index.mjs';
import { sceneSystem } from './basement/scenes/index.mjs';
import { gameLoop } from './lobby/game-loop.mjs';
import { UNITS_PER_METRE, metres, centimetres, toMetres, isLength, readLength, readLengths } from './basement/units/index.mjs';
import { assetLibrary, mergeDefinition, identifier, nonnegative, jsonCopy, STRUCTURES, validatePropCatalog, validateMapLayout, checkLook, validateSkeleton, validateClipSet, validateLocomotion, validateDoorKind, validateDrawing, validateMaterial, validateTexture, validateMap, mapDefinition, validateLibrary, doorKindsOf, screensOf, fontsOf, screenStylesOf, ENGINE_LIBRARIES, createEngineRegistry, resolvePlacement, resolveLayout, resolvePropLook, isMovable } from './directory/index.mjs';
import { humanoid, objectPacket, createObject } from './penthouse/index.mjs';

/** What each jack carries besides the running systems: the Directory's functions and the Penthouse's prefabs. */
const DIRECTORY = Object.freeze({ assetLibrary, mergeDefinition, identifier, nonnegative, jsonCopy, STRUCTURES, validatePropCatalog, validateMapLayout, checkLook, validateSkeleton, validateClipSet, validateLocomotion, validateDoorKind, validateDrawing, validateMaterial, validateTexture, validateMap, mapDefinition, validateLibrary, doorKindsOf, screensOf, fontsOf, screenStylesOf, ENGINE_LIBRARIES, createEngineRegistry, resolvePlacement, resolveLayout, resolvePropLook, isMovable });
const UNITS = Object.freeze({ UNITS_PER_METRE, metres, centimetres, toMetres, isLength, readLength, readLengths });
const PENTHOUSE = Object.freeze({ humanoid, objectPacket, createObject });

/**
 * The game engine: builds the Basement's running systems and plugs every level in through its jack. The
 * Lobby's game loop runs them; the engine's own calls (`loadLevel`, `start`, `pause`, …) are the loop's.
 */
export class gameEngine {
    #authority = Symbol('runtime simulation clock'); #basement; #directory; #penthouse; #game; #loop;

    constructor({ asset_library, profiler = {}, physics = {}, controls = {}, camera = {}, clock = {}, time = {}, weather = {}, animation = {}, frame_clock, schedule_frame, cancel_frame, render = {}, render_target, ui = {}, audio = {}, saves = {}, scenes = {}, services = {} } = {}) {
        if (!services || typeof services !== 'object' || Array.isArray(services) || Object.keys(services).some(key => ['__proto__','constructor','prototype'].includes(key))) throw new TypeError('Game services are a plain object of named services');
        if (render_target !== undefined) throw new TypeError('Mount a renderer surface through basement.render.setRenderer; render hooks receive a frame');
        if (Object.hasOwn(physics, 'step_authority') || Object.hasOwn(physics, 'asset_library')) throw new TypeError('The runtime owns physics authority and its asset library');
        if (controls.auto_update) throw new TypeError('The runtime owns control polling');
        const timings = new frameProfiler(profiler);
        const world = new physicsSystem({ ...physics, profiler: timings, asset_library, step_authority: this.#authority });
        const view = new cameraSystem(camera), input = new controlSystem({ ...controls, auto_update: false });
        const draw = new renderSystem({ physics_system: world, camera: view, create_surface: render.create_surface ?? null })
            .registerRenderer('canvas', canvasRenderer).registerRenderer('webgl', webglRenderer).registerRenderer('recording', recordingRenderer);
        // A click or tap becomes a hit through the camera and the render system's pick, and entities hear it.
        input.setPicker((client, options) => draw.pickAt(view.clientToWorld(client, draw.getSurfaceBounds()), options));
        input.on_fire.push((action, type, ev) => { const hit = ev.position ? ev.hit : null; if (hit) world._emit('pointerHit', { body: hit.body, entity: hit.entity, action, input_type: type, position: hit.position }); });
        input.onHover(({ hit, previous }) => {
            if (previous && !previous.destroyed) world._emit('pointerLeave', { body: previous.body, entity: previous });
            if (hit) world._emit('pointerEnter', { body: hit.body, entity: hit.entity, position: hit.position });
        });
        // The UI overlay: drawn into `ui.root`, or on a page into a layer of its own over everything; `ui: false` keeps state only.
        const overlay = ui === false ? null : ui.root ?? (typeof document !== 'undefined' && document.body ? document.body.appendChild(Object.assign(document.createElement('div'), { className: 'engine-ui' })) : null);
        // Its height is the visible one (100dvh) where the browser knows it: on a phone's browser 100% of the viewport can reach
        // under the address and tool bars.
        if (overlay && !ui.root) { Object.assign(overlay.style, { position: 'fixed', inset: '0', zIndex: '20' }); overlay.style.height = '100dvh'; }
        const screens = new uiSystem({ controls: input, root: overlay, values: ui.values ?? {}, pause: reason => this.pause(reason) });
        // The sound: silent (a recording backend) until the game hands it a backend that plays (audio.setBackend).
        const sound = new audioSystem({ source: asset_library ?? null, levels: audio.levels ?? {}, duck: audio.duck ?? [.3, 2], backend: audio.backend ?? null });
        // The save service: one envelope of every section the game and its systems keep (basement/saves).
        const kept = new saveSystem(saves);
        // The story's scenes and its flags (basement/scenes): played before physics each step, the flags kept in every save.
        const story = new sceneSystem(scenes);
        this.#basement = Object.freeze({ profiler: timings, physics: world, elements: world.elements, rigs: world.rigs, motion: world.motion,
            traffic: world.traffic, controls: input, camera: view, render: draw, ui: screens, audio: sound, saves: kept, scenes: story, damage: new damageSystem({ physics: world }), decals: new decalSystem({ physics: world }), units: UNITS });
        this.#directory = Object.freeze({ ...DIRECTORY, assets: world.elements.asset_library });
        this.#penthouse = Object.freeze({ ...PENTHOUSE });
        this.#game = Object.freeze({ ...services });
        const authority = this.#authority;
        this.#loop = new gameLoop({ engine: this, jacks: { basement: this.#basement, directory: this.#directory, penthouse: this.#penthouse, game: this.#game },
            step_world: seconds => world.updateState(seconds, authority), clock, time, weather, animation, frame_clock,
            ...(schedule_frame !== undefined ? { schedule_frame } : {}), ...(cancel_frame !== undefined ? { cancel_frame } : {}) });
        // The world's clock and weather are the engine's own, so every save keeps them; a new game puts back how they began.
        const { time: clock_now, weather: sky } = this.#loop, clock_start = clock_now.state(), sky_start = sky.save();
        kept.section('world.clock', { capture: () => clock_now.state(), restore: state => clock_now.restore(state), reset: () => clock_now.restore(clock_start), order: -100 });
        kept.section('story.flags', { capture: () => story.capture(), restore: flags => story.restore(flags), reset: () => story.restore({}), order: -90 });
        kept.section('world.weather', { capture: () => sky.save(), restore: state => sky.restore(state), reset: () => sky.restore(sky_start), order: -100 });
    }
    /** LV0: the running systems (physics, elements, rigs, motion, traffic, controls, camera, render, ui, audio, saves, scenes, damage, decals) and the units. */
    get basement() { return this.#basement; }
    /** LV0: the UI overlay (`basement.ui`): screens as data, opened along a stack. */
    get ui() { return this.#basement.ui; }
    /** LV0: the sound (`basement.audio`): channels, sounds as data, the room's reverb, the music. */
    get audio() { return this.#basement.audio; }
    /** LV0: health and how it is lost (`basement.damage`): hits, wounds, `hit` and `death` events. */
    get damage() { return this.#basement.damage; }
    /** LV0: marks left on the world that fade (`basement.decals`): blood, holes, skids. */
    get decals() { return this.#basement.decals; }
    /** LV0: the story's scenes and flags (`basement.scenes`): scenes as data, verbs the game defines, `flags`. */
    get scenes() { return this.#basement.scenes; }
    /** LV1: the game loop (its clock is `lobby.clock`). */
    get lobby() { return this.#loop; }
    /** The world's clock (`lobby.time`): the date and time of day, the day's phase and how dark it is. */
    get time() { return this.#loop.time; }
    /** The world's weather (`lobby.weather`): its state and intensity, and how much of each state there is. */
    get weather() { return this.#loop.weather; }
    /** The save service (`basement.saves`): sections, slots, `save(slot)`, `load(slot)`, `newGame()`. */
    get saves() { return this.#basement.saves; }
    /** LV2: the data layer's functions, plus `assets`, this runtime's registry. */
    get directory() { return this.#directory; }
    /** LV3: the prefabs. */
    get penthouse() { return this.#penthouse; }
    /** The services the game plugged in. */
    get game() { return this.#game; }
    get active_level() { return this.#loop.active_level; }
    get running() { return this.#loop.running; }
    get loading() { return this.#loop.loading; }
    get paused() { return this.#loop.paused; }
    get pause_reasons() { return this.#loop.pause_reasons; }
    get phase() { return this.#loop.phase; }
    get destroyed() { return this.#loop.destroyed; }
    registerLevel(...args) { const result = this.#loop.registerLevel(...args); return result === this.#loop ? this : result; }
    registerSystem(...args) { const result = this.#loop.registerSystem(...args); return result === this.#loop ? this : result; }
    removeSystem(...args) { const result = this.#loop.removeSystem(...args); return result === this.#loop ? this : result; }
    /** Makes any object from a catalog record (a template id or a record) at `at`; `lifetime` is level (default) or session. */
    createObject(record, at = [0, 0], overrides = {}, options) { return this.#loop.createEntity(objectPacket(this.#basement.elements.asset_library, record, at, overrides), options); }
    createEntity(...args) { const result = this.#loop.createEntity(...args); return result === this.#loop ? this : result; }
    retainEntity(...args) { const result = this.#loop.retainEntity(...args); return result === this.#loop ? this : result; }
    releaseEntity(...args) { const result = this.#loop.releaseEntity(...args); return result === this.#loop ? this : result; }
    loadLevel(...args) { const result = this.#loop.loadLevel(...args); return result === this.#loop ? this : result; }
    unloadLevel(...args) { const result = this.#loop.unloadLevel(...args); return result === this.#loop ? this : result; }
    pause(...args) { const result = this.#loop.pause(...args); return result === this.#loop ? this : result; }
    /** Slow motion (the loop's `slowTime`): returns its `end(ramp_out)`. */
    slowTime(...args) { return this.#loop.slowTime(...args); }
    /** Steps a second the game is simulated in (the loop's `setStepRate`, 20 to 120): fewer cost less and nothing changes speed. */
    setStepRate(rate) { this.#loop.setStepRate(rate); return this; }
    get step_rate() { return this.#loop.step_rate; }
    /** How fast the game runs now: 1, or less in a slow motion. */
    get time_scale() { return this.#loop.time_scale; }
    updateState(...args) { const result = this.#loop.updateState(...args); return result === this.#loop ? this : result; }
    render(...args) { const result = this.#loop.render(...args); return result === this.#loop ? this : result; }
    start(...args) { const result = this.#loop.start(...args); return result === this.#loop ? this : result; }
    stop(...args) { const result = this.#loop.stop(...args); return result === this.#loop ? this : result; }
    listLevels(...args) { const result = this.#loop.listLevels(...args); return result === this.#loop ? this : result; }
    listSystems(...args) { const result = this.#loop.listSystems(...args); return result === this.#loop ? this : result; }
    dispose() { return this.#loop.dispose(); }
}
