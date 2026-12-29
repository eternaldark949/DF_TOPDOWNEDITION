# gameEngine runtime

`gameEngine` (`src/engine/game-engine.mjs`, at the engine root) is the application coordinator: it plugs every level in through one jack each (`engine.basement`, `engine.lobby`, `engine.directory`, `engine.penthouse`, `engine.game`). It owns one Basement world, the public API references, the shared Lobby clock, a level registry and explicit system instances. It contains no game collision math, private spatial index, old GameEngine delegate, or prototype mixins.

## Ownership decisions

1. **One world per runtime lifetime.** `physicsSystem` constructs the only spatial grid. Levels neither construct a world nor step it. A private Symbol authorizes only the runtime's simulation call. Independent standalone worlds remain supported.
2. **The API points to the real engine services.** `basement.physics`, `basement.elements`, `directory.assets`, `basement.motion`, `basement.traffic`, `basement.rigs`, `basement.controls`, `basement.render` and `basement.camera` are stable references, not copied implementations or per-method forwarding wrappers. Basement's handles, registration, queries and events remain authoritative.
3. **Explicit composition replaces mixins.** Systems are normal instances with named lifecycle hooks, called in registration order. No `Object.assign`/prototype injection or legacy fallback is used.
4. **Levels own content and policy.** `gameLevel` supplies prepare/enter/leave and optional policy/presentation hooks. Asynchronous `prepare` receives assets only. It cannot obtain the runtime's live world through its supplied context.
5. **Default entity lifetime is the active level.** Level exit enumerates the official native registry and retires nonpersistent entities, including entities made by direct native factories. This is lifecycle filtering, not a second entity or spatial registry. Session lifetime is explicit and preserves the original entity/body across level changes.
6. **Transitions happen between steps.** A request during a simulation callback prepares asynchronously and commits after that synchronous tick. Concurrent loads reject instead of silently superseding one another. Unknown IDs and preparation failures leave the live level intact. There is never a second staged physics world.
7. **Entry failure is explicit.** Once preparation succeeds, the previous level leaves before new bodies are created. If entry fails, partial level entities/resources are cleaned and the runtime has no active level. Session entities remain. A subsequent load can recover. This is not advertised as rollback of arbitrary gameplay side effects.
8. **Cleanup is scoped and exhaustive.** `context.on` subscriptions and `context.defer` callbacks retire with their level/system. Cleanup runs in reverse order, continues after failures, and reports aggregated errors. Retired context helper methods reject late creation/subscription attempts. Use `defer` for native pools, constraints that only reference session bodies, external resources and other resources not automatically owned by a retiring entity. A system owns its detach/deferred cleanup; entity session lifetime is independent of system registration.
9. **The existing Lobby remains the clock implementation.** It is `lobby/level-lobby.mjs`, and the runtime schedules that class, not another accumulator. Stop/restart invalidates old callbacks and start is idempotent. Without a scheduler, headless clients advance explicit runtime steps.
10. **Presentation reads snapshots.** Rendering is separate from stepping and receives interpolation blend and a data-packet frame builder. Native snapshots remain the read contract. Render hooks must not issue body commands through retained API references; these are ordinary trusted application systems, not a JavaScript sandbox. The runtime rejects its own entity factory during rendering and physics rejects unauthorized stepping.
11. **Saves are sections.** `engine.saves` keeps one envelope that each system adds its section to; the engine adds the world's clock, its weather and the story's flags itself. See the [saves README](../../basement/saves/README.md). Classic saves do not load.

## Public classes and methods

### gameEngine

```js
new gameEngine({
    asset_library,       // the data source, normally the Directory registry (assetLibrary); none = EMPTY_DATA_SOURCE
    physics: {},         // Native physics options; authority/library owned by the runtime
    controls: {},        // Basement controlSystem options; polling owned by the runtime
    clock: {},           // MAX_FRAME_MS, MAX_STEPS, GAME_SPEED; STEP_MS must match physics
    frame_clock,         // Optional existing clock observer
    schedule_frame,      // Defaults to browser requestAnimationFrame, or null headlessly
    cancel_frame,
    services: {},        // Explicit game service references; cannot shadow Basement APIs
    camera: {},          // Camera position/zoom/rotation/viewport/bounds
    time: {}, weather: {},   // The world clock's and weather's records
    animation: {},       // {rest_unseen, margin, detail}: rigs out of sight rest
    render: {},          // {create_surface}: lets setRenderer switch backends by itself
    ui: {}, audio: {}, saves: {}, scenes: {}, profiler: {}   // Options of those services; `ui: false` keeps its state only
});
```

| Member | Contract |
|---|---|
| `basement`, `lobby`, `directory`, `penthouse`, `game` | The level jacks. `basement`: the running systems (`physics`, `elements`, `rigs`, `motion`, `traffic`, `controls`, `camera`, `render`, `ui`, `audio`, `damage`, `decals`, `saves`, `scenes`, `profiler`, `units`). `lobby`: the loop. `directory`: the Directory's functions plus `assets`, this runtime's registry. `penthouse`: the prefabs. `game`: the services the game plugged in. Each is frozen. |
| `active_level`, `running`, `loading`, `paused`, `pause_reasons`, `phase`, `destroyed` | Lifecycle observations. |
| `registerLevel(level_id, LevelClass)` | Register a `gameLevel` subclass. Duplicate IDs reject. |
| `listLevels()` | Return registered IDs. |
| `loadLevel(level_id, options)` | Promise resolving to the entered level. Only preparation is asynchronous. |
| `unloadLevel()` | Boundary operation; releases current content/resources. |
| `registerSystem(system_id, instance)` | Attach a composed instance. Immediately notify it of an existing level. |
| `removeSystem(system_id)` | Notify, detach and release its deferred resources/subscriptions. |
| `listSystems()` | Return IDs in execution order. |
| `createEntity(packet, {lifetime:'level'})` | Official native construction plus lifetime policy. Use `'session'` for persistent actors. |
| `retainEntity(entity)` | Mark an existing official entity as session-lived without replacing its identity. |
| `releaseEntity(entity)` | Return it to default lifetime; does not immediately destroy it. |
| `pause(reason)` | Return an idempotent release function. Multiple tokens compose. |
| `start()`, `stop()` | Start/stop the sole scheduled loop. Starting twice does not schedule twice. |
| `updateState()` | One fixed native step when running, unpaused and a level is active; otherwise returns false. |
| `render(blend=1)` | Render separately, even for stopped inspection. Paused rendering uses blend 1. |
| `slowTime(scale, options)`, `time_scale`, `setStepRate(rate)`, `step_rate` | Slow motion and the steps a second (see the [guide](../../API.md#the-clock-and-pausing)). |
| `dispose()` | Terminal cleanup of levels, systems, subscriptions, all bodies and scheduling. |

### gameLevel

A level constructor receives `{level_id}`. The read-only `level_id` must match registration. Hooks:

- `prepare({assets}, options)` may return a Promise of prepared data.
- `enter(context, prepared)` instantiates official content.
- `beforePhysics(context, seconds)` sends intentions.
- `afterPhysics(context, seconds)` applies gameplay consequences.
- `afterSteps(context, steps)` runs once a frame, after its steps.
- `lookOptions(context, blend)` gives the loop's `drawLooks` its options for the frame.
- `render(context, blend, frame)` reads presentation state.
- `leave(context)` performs level policy cleanup.
- `disposePrepared(prepared)` releases preparation resources on exit or failure.

Except `prepare`, hooks must be synchronous. Levels can omit hooks via the base defaults.

### mapLevel

Night drawing reads the camera's travel before shake. The grid and night tile queries include 64 world units on all sides and up to 256 extra units in the direction of travel, using a half-second lead. The cap limits work on sharp turns and rapid camera moves.

`mapLevel` (`map-level.mjs`) is a `gameLevel` that is one Basement map. A subclass gives `mapDefinition({assets}, options)`, returning `{definition, map_options}`. The level then:

- builds the map on `enter` and releases it on `leave`;
- streams the map after each step round `mapFocuses(context)` (default: every active character body, else the spawn) within `mapStreamBudget(context)` milliseconds (default 3), and builds the arriving regions whole on `enter`;
- when the map's `switches.light_grid` is true, keeps its light grid (`this.light_grid`, a Basement `lightGridSystem` over the map's `light_grid` settings, tier options from `lightGridOptions(context)`): baked whole on `enter`, and after each step given the glowing movers among `lightGridMovers(context)` (default every character and vehicle; while a map with a night shows it, and only those standing still are baked, a passing one is a live light) and re-baked within `lightGridBudget(context)` milliseconds (default 2). At draw time, the same camera bounds plus 64 world units select baked grids and live lights. The grid still tracks movers outside that view.
- grades the whole picture, day and night, in an effects slot of its own (`grade`): the level's `baseGrade(context)` (an `effects` preset's id, a game's to give; none by default) as the map's `grade` tunes it, off again on `leave`;
- when the map has a `day` record, lays its `effects` over the frame in the `day` slot (`setDay(context, amount)`): whole, or, with `day_night`, at one less the clock's darkness, so the day's look goes out as the night's comes in; cleared on `leave`; `setLook(context, { day, night, dark })` tunes both records live over the map's own, `dark` showing it as at that darkness whatever the clock says, and `setLook(context)` puts them back;
- gives the walls the sky's colours (`followSky`): a map's `wall_look.values` by day, its `wall_look.night_values` once dark, mixed by the clock's darkness, for a window's panel to read (`"$window_sky"`);
- when the map's `switches.lighting` is true, keeps it lamp-lit: its night (its `night` record, or the engine's `NIGHT` without one) is on from `enter`, at full strength, unless `day_night` hands it to the clock, and its lights cast shadows on the walls (`render.setLightShadows(true)`, off again on `leave`). Whenever its night is drawn, its rooms thin it (`nightAreas(context)`: an outdoor room to the clock's darkness, an indoor room with a `fill` to that fill while its lights are on);
- runs `map.updateState(mapUpdateOptions(context))` after each step, so doors and rooms stay current;
- when the map's `switches.traffic` or `switches.walkers` is true and it has an `agents` record (`{settings?, profiles: {name: profile}}`), brings its streets to life (`this.agents`, a Basement `agentSystem` over `streetNetwork(definition)`): the profiles on the car lanes with `traffic`, the rest with `walkers`. Before each step they run round `agentFocus(context)` (the first map focus, and the camera's view so they appear out of sight), and on `enter` the street is filled at once. `makeAgent(context, name, profile, pose)` makes each one (default: an entity of the profile's `template` in one of its `looks`; override it for agents that need more, such as a rig). They go on `leave`;
- when the map has `views` (windows onto other maps, see the Basement views README), gets each other map's definition from `viewDefinition(context, map_id)` in `prepare` (a level whose map has views gives it, as it gives `mapDefinition`), makes each view's world on `enter` (`mapView.prepare()`, behind the level change) and builds its stretch and draws its looks after each frame's steps within `viewBudget(context)` milliseconds (default 4) until it is drawn. Drawn, each view's traffic moves on after each step (`mapView.step`) and each view is drawn every frame where the camera is: its look and its cars before the night at its layer, fading in over half a second, and at night its lamps among the night's lights, its window thinned to its own map's night (`nightArea`) and what shines in it after the night. A view is kept per data source, drawn or not, so later visits show a drawn one at once and carry on with one left half drawn (its world kept until then);
- lists its exits with `getExits()`: the map's triggers whose data names a `target` level, as `{entity, target, label, auto, arrive, through, bounds}`; `through` is the trigger's `data.through`, the ids of the doors the exit leads out by (a bank of lifts), or an empty list; `arrive` is the trigger's `data.arrive` (`[x, y]` or `[x, y, angle]`) as a pose, or null. `exitAt(body)` gives the exit a body stands in.

Arrival: `loadLevel(id, {arrival: {from}, travellers: [entity ids]})` places the first traveller just inside the exit whose target is `from`. On a streamed map the regions round that exit are built first, wherever it lies. The traveller steps out the way away from what stands right behind the exit (off a map edge: in from it; out of a door in a street front: away from the building), ties going to the map edge the exit sits nearest, until the spot is clear and outside every exit, and faces that way; a blocked way gives way to the next. Each later traveller goes to the nearest clear spot beside the first or further in, never inside an exit. With no exit leading back, the first traveller lands at the map's `spawn`. `arrival: {from, at: {position, rotation}}` places the first traveller at that pose instead (built round it first): `travel()` passes it for an exit with an `arrive`, for a map with no way back to the one left (a gauntlet arena's exit to the city lands her by Grum).

### travelSystem

`travelSystem({get_travellers, can_travel})` (`travel-system.mjs`) moves the party between levels:

- **Exits.** After each step it records the exit the leading traveller stands in as `exit`: `{target, label, auto, available}`, with the exit's `arrive` pose when it has one. `available` is false when the target is not a registered level or `can_travel(exit, context)` refuses. `onExitChanged(listener)` reports changes, leaving the level too (with null), so a prompt for the exit goes with it. An `auto` exit travels on contact.
- **Travel.** `travel(target?, {arrive?})` (`arrive`: the pose to land at, when the leader has since walked out of the exit that gave it) loads the target with the travellers, resolves to the new level and records `previous_level`. Every traveller must be a session or retained entity, because the runtime retires level entities on the way out.
- **Saving.** `saveState()` / `loadState()` carry `{level_id, previous_level}`.

The game makes it with its own list of travellers and registers one `mapLevel` subclass under every map's id (`tools/preview/play.mjs`).

### Composed systems

A system is an ordinary object/class instance, not an extension to `gameEngine.prototype`. Its optional synchronous hooks are `attach(context)`, `beforePhysics(context,seconds)`, `afterPhysics(context,seconds)`, `afterSteps(context,steps)`, `render(context,blend,frame)`, `gameplayPaused(context)`, `levelEntered(context,level)`, `levelLeaving(context,level)`, and `detach(context)`.

A simulation tick first samples the owned controls service, then runs systems' `beforePhysics`, level `beforePhysics`, **one** Basement step (including native contact events), level `afterPhysics`, and systems' `afterPhysics`, then updates the camera once. Rendering runs level presentation then systems' presentation. Exit/detach cleanup reverses registration order. A simulation/presentation hook error stops scheduling and propagates; it is not caught repeatedly in an endless frame-error loop.

### Lifecycle context

`context.engine` is the coordinator, and `context.basement`, `context.lobby`, `context.directory`, `context.penthouse` and `context.game` are the same jacks as the engine's. `context.createEntity(packet,options)` uses runtime lifetime policy. `context.on(event,handler)` registers an automatically cleaned native world subscription. `context.defer(fn)` registers cleanup. Context helpers reject after their scope retires. An explicitly retained `api` reference remains the public session API, so clients must also cancel their own asynchronous work using deferred cleanup.

## Example and tests

The guide's [Getting started](../../API.md#getting-started) is a whole small level. `src/engine/tests/game-engine.test.mjs` runs the coordinator end to end with no game present (levels, transitions, pause, scheduling, objects and disposal): `node --test src/engine/tests/game-engine.test.mjs`.

## Input, renderer and camera

- **Input.** The coordinator makes `basement.controls` once and polls it before anything else in a step, paused or with no level too, so the UI has its input. Pausing, resuming, stopping and changing level let go of everything held. Input callbacks run in the `input` phase: they may ask for a level load, but cannot step the runtime. See the [controls README](../../basement/controls/README.md).
- **Renderer.** The runtime opens a frame, hands it to the render hooks and draws it once; a hook that throws abandons the frame. Mount a surface with `await basement.render.setRenderer('canvas', {surface})` (or `'webgl'`); the old `render_target` option is refused. `basement.render.resize` follows the screen. See the [rendering README](../../basement/rendering/README.md).
- **Rigs.** `basement.rigs` shares the physics step. Render hooks may read poses and anchors but cannot change animation.
- **Between steps.** After the `afterPhysics` hooks the runtime commits queued spawns and removals, so a finished step has none waiting. `retainEntity` and `releaseEntity` work when idle, while registering, in input, before and after physics, and in a level change.

### Map rendering timings

During sampled frames, `mapLevel.render` uses the Basement profiler to
separate night setup, the light grid, rooms, light-layer preparation and
particles. Expand **Rendering → Level** in the profiler to see them.
The [profiler guide](../../basement/profiler/README.md#rendering--level)
explains the split between preparing the environment and drawing it.
