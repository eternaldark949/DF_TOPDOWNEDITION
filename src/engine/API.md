# Engine user guide

How to use the engine, for someone making a game with it. It is split by concern: the engine and its jacks first, then each level and every system under it. Each section says what the system is for, the calls you use, and a short example. Deeper reference for a system lives in its own README, linked from its section.

What the engine is meant to become is in [READ-FIRST/ENGINE-API.md](../../READ-FIRST/ENGINE-API.md). This guide documents what works today. When a call in the API spec is built, it gets documented here.

**Contents**

- [Getting started](#getting-started)
- [The engine](#the-engine)
- [Basement (LV0)](#basement-lv0)
  - [Physics](#physics)
  - [Elements and entities](#elements-and-entities)
  - [Spatial queries](#spatial-queries)
  - [Navigation, motion and traffic](#navigation-motion-and-traffic)
  - [Animation rigs](#animation-rigs)
  - [Maps](#maps)
  - [Rendering](#rendering)
  - [Camera](#camera)
  - [Agents: street life](#agents-street-life)
  - [Controls](#controls)
  - [Frame profiler](#frame-profiler)
  - [UI](#ui)
  - [Audio](#audio)
  - [Damage](#damage)
  - [Saves](#saves)
  - [Scenes and story flags](#scenes-and-story-flags)
  - [Inventory and status effects](#inventory-and-status-effects)
- [Lobby (LV1)](#lobby-lv1)
  - [The clock and pausing](#the-clock-and-pausing)
  - [The world's clock: time of day](#the-worlds-clock-time-of-day)
  - [The world's weather](#the-worlds-weather)
  - [Levels](#levels)
  - [Map levels](#map-levels)
  - [Travel](#travel)
- [Directory (LV2)](#directory-lv2)
- [Penthouse (LV3)](#penthouse-lv3)
  - [Objects](#objects)

---

## Getting started

A level with one character, moved by the `move` direction each tick:

```js
import { gameEngine } from './engine/game-engine.mjs';
import { gameLevel } from './engine/lobby/runtime/game-level.mjs';

class Room extends gameLevel {
    enter(context) {
        this.hero = context.createEntity({ kind: 'character', position: [100, 100] });
    }
    beforePhysics(context, seconds) {
        const [x, y] = context.basement.controls.direction('move');
        this.hero.motor.setMovement([x, y]);
    }
}

const engine = new gameEngine();
engine.registerLevel('room', Room);
await engine.loadLevel('room');
engine.start();
```

---

## The engine

`gameEngine` (`src/engine/game-engine.mjs`) brings every level together. You make one, register levels and systems on it, load a level and start it. It knows nothing about your game.

### Jacks

Each level plugs in through one jack. Every jack is frozen.

| Jack | What it holds |
|---|---|
| `engine.basement` | The running systems: `physics`, `elements`, `rigs`, `motion`, `traffic`, `controls`, `camera`, `render`, `ui`, `audio`, `damage`, `decals`, `saves`, `scenes`, `profiler`, and `units` (`engine.ui` is `basement.ui`, `engine.audio` is `basement.audio`, `engine.damage` is `basement.damage`, `engine.decals` is `basement.decals`) |
| `engine.lobby` | The game loop: levels, systems, pausing and the clock (`lobby.clock`) |
| `engine.directory` | Data functions (`assetLibrary`, `validateMapLayout`, `resolvePlacement`, …) plus `assets`, this engine's registry. Not every one is on the jack: import the rest from `engine/directory/index.mjs` (see [Directory](#directory-lv2)) |
| `engine.penthouse` | The prefabs `createObject`, `objectPacket` and `humanoid`. `carrier` and `bodyValues` are imported from `engine/penthouse/index.mjs` |
| `engine.game` | The services your game passes in as `services` |

Levels and systems get a **context** with the same jacks (`context.basement`, `context.lobby`, `context.directory`, `context.penthouse`, `context.game`), plus:

- `context.engine`: the engine
- `context.createEntity(packet, {lifetime})`: an entity that lives for the level (`'level'`, the default) or the whole session (`'session'`)
- `context.on(event, handler)`: a physics event handler, removed automatically when the level or system goes away
- `context.defer(cleanup)`: a function run when the level or system goes away

### Calls

| Call | What it does |
|---|---|
| `new gameEngine({ physics, controls, camera, clock, time, services })` | Makes the engine (also `weather`, the world weather's record, and `animation`, whether rigs out of sight rest: see [The clock and pausing](#the-clock-and-pausing)). `time` is the world clock's record (see [The world's clock](#the-worlds-clock-time-of-day)); `services` are your game's own systems, found later under `engine.game` |
| `engine.time` | The world's clock: date, time of day, the day's phase and how dark it is |
| `engine.weather` | The world's weather: its state and intensity, fading from one to the next |
| `engine.audio` | The sound: channels, sounds as data, the room's reverb, the music (see [Audio](#audio)); `new gameEngine({audio: {levels, duck, backend}})` sets it up |
| `engine.damage` | Health and hits on any object: `damage`, wounds, grace, `hit` and `death` events (see [Damage](#damage)) |
| `engine.decals` | Marks on the world that fade: `add({position, steps, layer, seconds})` (see [Damage](#damage)) |
| `engine.saves` | The save service: sections, slots, `save`, `load` and `newGame` (see [Saves](#saves)); `new gameEngine({saves: {storage, prefix, version, migrations}})` sets it up |
| `engine.scenes` | The story's scene player and its flags (`scenes.flags`): scenes as data, verbs the game defines, played first before physics each step, the flags kept in every save (see [Scenes and story flags](#scenes-and-story-flags)) |
| `engine.registerLevel(id, LevelClass)` | Adds a level (a `gameLevel` subclass) |
| `await engine.loadLevel(id, options)` | Leaves the current level and enters this one |
| `engine.unloadLevel()` | Leaves the current level |
| `engine.registerSystem(id, system)` / `engine.removeSystem(id)` | Adds or removes a system that runs every tick (see [Systems](#systems)) |
| `engine.start()` / `engine.stop()` | Starts or stops the loop |
| `const resume = engine.pause(reason)` | Pauses for a reason; call `resume()` to release it (see [The clock and pausing](#the-clock-and-pausing)) |
| `engine.setStepRate(rate)` / `engine.step_rate` | How many steps a second the game is simulated in, 20 to 120 (60): fewer cost less, and nothing changes speed (see [The clock and pausing](#the-clock-and-pausing)) |
| `const end = engine.slowTime(scale, {seconds, ramp_in, ramp_out, slot})` / `engine.time_scale` | Slow motion, and how fast the game runs now (see [The clock and pausing](#the-clock-and-pausing)) |
| `engine.createObject(record, at, overrides, {lifetime})` | Makes any object from a catalog record (a template id or a record) at `at`; it leaves with the level unless `lifetime` is `session` (see [Objects](#objects)) |
| `engine.createEntity(packet, {lifetime})` | Makes an entity outside a context from a raw packet |
| `engine.retainEntity(entity)` / `engine.releaseEntity(entity)` | Keeps an entity across level changes, or lets it go |
| `engine.updateState()` / `engine.render(blend)` | Runs one tick or one frame by hand (the loop does this for you) |
| `engine.dispose()` | Shuts everything down |
| `engine.active_level`, `engine.running`, `engine.loading`, `engine.paused`, `engine.pause_reasons`, `engine.phase`, `engine.destroyed` | Read the state |
| `engine.listLevels()` / `engine.listSystems()` | The registered ids, systems in the order they run |
| `engine.lobby.played` | Seconds of play stepped so far, not counting pauses |

### Systems

A system is any object with some of these hooks. Each receives its context first.

| Hook | When it runs |
|---|---|
| `attach(context)` / `detach(context)` | When it is registered or removed |
| `levelEntered(context, level)` / `levelLeaving(context, level)` | Around each level change |
| `beforePhysics(context, seconds)` / `afterPhysics(context, seconds)` | Every tick, around the physics step |
| `afterSteps(context, steps)` | Once a frame, after its `steps` steps: work that only has to be current when the frame is drawn (streaming, baking) |
| `render(context, blend, frame)` | Every frame |
| `gameplayPaused(context)` | When the game pauses |

Hooks must be synchronous. Load anything slow in a level's `prepare`.

---

## Basement (LV0)

### Units

The engine has one length unit, the **world unit**, used by every position, size, radius, speed and height. **50 world units make a metre** (`basement.units.UNITS_PER_METRE`), so one unit is 2 cm. Mass is in kilograms, time in seconds, angles in radians.

| Call | What it does |
|---|---|
| `units.metres(n)` / `units.centimetres(n)` | World units in a length |
| `units.toMetres(n)` | Metres in a number of world units |
| `units.readLength(value)` | A number, or a string such as `"1.75 m"` or `"24 cm"`, as world units |

Data can write lengths in metres or centimetres: `"radius": "24 cm"`, `"dimensions": ["30 cm", "3 m"]`. The Directory turns them into world units when a library is registered, so the rest of the engine only sees world units. A plain number is already world units.


The systems and operations. Everything here runs on its own, without a game. Reach it through `engine.basement` or `context.basement`.

### Physics

`basement.physics` is the world: bodies, collisions, constraints, projectiles, particles, cloth and chains, all on one fixed step and one spatial grid. The engine steps it; you never call its update yourself.

| Call | What it does |
|---|---|
| `physics.createEntity(packet)` | Any entity; `kind` says what it is (see [Elements and entities](#elements-and-entities)) |
| `physics.createConstraint(packet)` / `physics.createChain(packet)` / `physics.createCloth(packet)` | Joints, chains and cloth (a cloth may be `name`d on its owner, `settle` back to its rest shape, hang `slack`, ride one of its owner's rig `joint`s (hair on the head), `wiggle`, and `fall` the way its owner faces (hair down the back)). An owned cloth, and a rig's physical chain, `rest` by default: once still for half a second, or out of view, it leaves the step and is carried whole until its owner moves |
| `physics.findCloth(owner, name)` | The id of the cloth of that name its owner carries, or null |
| `physics.isClothResting(cloth)` | Whether that cloth rests (carried whole, out of the step) |
| `physics.createParticleSystem(record or resource_id, {area, at})`, `setParticleArea`, `setParticleRate`, `burstParticles`, `removeParticleSystem`, `readParticleSystems()` | Particle systems as data (rain, snow, sparks, splashes): births by rate or by area, gravity, wind, drag, life, what happens on landing (`die`, `stop`, `bounce`, or a burst of another system), bursts turned to a mover and carried by its speed (`turn`, `carry`), the oldest giving way when full (`full: 'oldest'`), packed and cheap or real bodies that land on roofs (`collide: true`), and a `look` rendering draws. A `particle_system` resource in a library is one; see the physics API reference's Particle systems |
| `physics.emitParticles(pool, packet)` | Particles from a pool made with `createParticlePool` |
| `physics.attachBody(body, packet)` / `physics.detachBody(body)` / `physics.getAttachmentState(body)` | Riding one body on another, such as a driver in a car |
| `physics.on(event, handler)` | Events such as `contactBegin` |
| `physics.savePhysicsState()` / `physics.loadPhysicsState(state)` | Save and restore the world |
| `physics.getStatistics()` | Body and contact counts |

Reference: [physics README](basement/physics/README.md) and [physics API reference](basement/physics/docs/api-reference.md).

### Elements and entities

`basement.elements` is the registry of every entity in the world. Every entity is one `gameEntity`: a body, a position, a rotation, properties and parts. There are no entity classes to extend. What an object is comes from its `kind`, a preset of body defaults and parts:

| Kind | What it is | Parts |
|---|---|---|
| `prop` | A rigid thing that can be pushed | none |
| `static` | A wall or anything fixed | none |
| `character` | Something that walks | character `motor`, `awareness` |
| `vehicle` | Something that drives | vehicle `motor` |
| `projectile` | Something that flies | projectile `motor` |
| `trigger` | An invisible sensor | none |
| `decoration`, `entity` | Something that touches nothing | none |

A record may override any of it: `{kind: 'prop', physics_type: 'static'}`, or `{kind: 'prop', motor: 'character'}` for a walking crate. Motor calls go through the part: `entity.motor.setMovement([1, 0])`, `entity.motor.steerVehicle(0.2)`. A vehicle's `vehicle_template` (or `motor.assembleVehicle(template)`) sets how it drives, including its tyre model, its handbrake and power oversteer (`handbrake_braking`, `handbrake_grip`, `power_oversteer`) and how far the wheel may turn at speed (`grip_lock`); see the physics API reference.

| Call | What it does |
|---|---|
| `elements.createEntity({kind, ...packet})` | Any entity (`engine.createObject` makes one from a catalog record) |
| `elements.defineKind(name, {body, motor, awareness})` | Adds your own kind, as data |
| `elements.getEntities({kind, tag})` / `elements.fetchEntity(id)` | Finds entities by kind, by tag, or by id |
| `entity.destroy()` | Removes it from the world |

#### gameEntity

Every object in the world is a `gameEntity`, the way every object in a Blender game is a `KX_GameObject`. It has a name, an id, a position, a rotation, a parent, children and properties. Every call that changes it returns the entity, so calls chain.

| Call | What it does |
|---|---|
| `entity.name`, `entity.entity_id`, `entity.kind`, `entity.tags` | Who it is |
| `entity.motor`, `entity.awareness` | Its parts, or `null` |
| `entity.position`, `entity.rotation`, `entity.linear_velocity` | Where it is and how it moves (read only; change them with the calls below) |
| `entity.get(key, fallback)` / `entity.has(key)` | Reads a property |
| `entity.set(key, value)` | Writes a property; `undefined` removes it. Fires `propertyChanged` with `{key, value, previous}` on the next step |
| `entity.moveTo(x, y)` / `entity.rotateTo(angle)` | Places or turns it |
| `entity.toWorld([x, y])` / `entity.toLocal([x, y])` | Turns a point in its own frame into a world point, and back |
| `entity.distanceTo(target)` / `entity.directionTo(target)` | Distance and unit direction to a point or another entity |
| `entity.attach(child, {at, rotation})` | Parents `child` at a local offset; the child rides along until it is detached |
| `entity.detach()` / `entity.detach(child)` | Lets go of its parent, or of one child. Returns `false` when there was nothing to leave or no clear spot to leave at |
| `entity.parent` / `entity.children` | Its parent entity (or `null`) and its attached children |
| `entity.components` / `entity.getComponent(name)` | The parts it is made of (see [Components](#components)) |
| `entity.addComponent({...})` / `entity.removeComponent(name)` | Adds or removes a part |
| `entity.height` | How tall it stands: the highest top among its components |
| `entity.scaleTo(2)` / `entity.scaleBy([1, 1, 3])` / `entity.scale` / `entity.world_scale` | Resizes it whole (see [Scale](#scale)) |
| `entity.setElevation(z)` / `entity.elevation` / `entity.world_elevation` / `entity.setVerticalVelocity(vz)` / `entity.grounded` | Raises it off the ground: its base stands at z. Collision, height queries, drawing, the camera lean and picking all use it; an attached child stands on its parent's elevation plus the anchor's height (see [Heights](#heights-z)) |
| `entity.on(event, handler)` | Events on this entity, such as `propertyChanged` or a contact; returns a call that stops listening |
| `entity.activate()` / `entity.deactivate()` / `entity.destroy()` | Turns it on or off, or removes it |

```js
const lamp = elements.createEntity({ kind: 'prop', name: 'lamp', position: [0, 0], data: { on: true } });
const car = elements.createEntity({ kind: 'prop', name: 'car', position: [100, 40] });
car.attach(lamp, { at: [12, 0] });
lamp.on('propertyChanged', ({ key, value }) => console.log(key, value));
lamp.set('on', false);
car.moveTo(200, 40);           // the lamp follows at [212, 40] after the next step
car.distanceTo([200, 70]);     // 30
```

Reference: [entities](basement/physics/docs/entities.md).

#### Heights (z)

The world has one vertical axis, z, in the same world units as x and y (50 to a metre; data may write "1.75 m").

- **An entity's base** stands at its `elevation` (0: on the ground). `entity.setElevation(z)` raises it; `entity.world_elevation` is where it is now.
- **Its parts** count up from there: a component layer's `height` is above the entity's base, or above its rig joint when it rides one.
- **A rig stands up.** A joint has a `height` and a `pitch` as well as a position and a turn: a hip pitched straight down puts its knee and foot below it, and a walk swings the pitch, so from above the leg shortens and the foot reaches forward on its own. A part on a pitched bone is drawn shorter along the bone and keeps its size, because body parts are round.
- **Its collision height follows its pose.** An entity whose height span comes from its components takes it from the posed joints: a crouch is shorter, and `entity.height` reads the pose.
- **Attached things stand where they are held**: a cup in a hand is at the hand's height, a hat at the head's. A detached thing keeps standing at its parent's elevation, or drops from the hand when things fall.
- **Everything reads z**: collision (`height_span` raised by the elevation), queries (`at_height`), drawing order, the camera lean, and picking, which leans like the drawing so a tall thing is hit where it is drawn.
- **So does the rest of the world**: walkers path under what is above their `headroom` and over what is under their `step_height` (`navigation.configureField`); a shot leaves at its source's height (`local_elevation`) as a point that flies over a low wall; a lamp's light (`getVisibilityPolygon({at_height})`) shines over walls that do not reach it; particles are born at an `elevation`.
- **Things rise and fall.** Give the world a gravity with a z part (`gravity: [0, 0, -490]` is 9.8 m/s²) and an entity in the air falls and lands on the floor or on the top of a solid under it, and is `grounded`; `bodyLanded` reports the landing. `entity.setVerticalVelocity(vz)` is a jump; a projectile made with a `vertical_velocity` arcs. A body's `gravity_scale` (0 floats) and the world's `floor` (null for none) are data. By default gravity's z is 0 and a flat world stays flat.
- **Not yet**: tilting a whole body (pitch and roll) and IK reaching a point at a height (it solves on the ground).

#### Scale

`entity.scaleTo(2)` sets its scale against the record it was made from; `entity.scaleBy(2)` multiplies the scale it has. Either takes a positive number or `[x, y, height]`. Collision, render and light shapes, height, look, components and rig follow, and so do attached children, whose offsets stretch with it. `entity.scale` is its own scale and `entity.world_scale` includes its parent's.

A stretched circle or capsule collides as the convex polygon it turns into. Mass stays the same unless the record's `mass_scales` says `'area'` (x × y) or `'volume'` (x × y × height). Each change fires `entityScaled`.

#### Components

An entity is made of components, each a list of layers with a base `height` and a `thickness`: a couch is a frame, a seat and a back; a building is one entity with a component per wing and a layer per floor (template `engine:building`). Leaning, a layer with `sides` shows its walls, standing on each shape's true outline; `cover: false` on one (a post, a pole) keeps the night from being laid back over it, and `cover: true` (a car's body) hides any glowing ground it stands over at night, however low it is. `stamp: false` draws a layer as its shapes each frame, never as a kept picture (the many small flat faces of a solid, which then share one batch). A layer's `pulse: {period, low}` makes it swell and fade over `period` seconds of play (with `on: [start, end]`, shares of the period, it blinks instead: full from start to end, `low` the rest, so lamps given later starts light one after another, a sweeping turn signal), its `drift: {by: [x, y], period}` slides a flat layer that far in its component's frame over `period` seconds and starts it again (a scanline down a screen), and `shown_when: "occupied"` (or `"!occupied"`) shows it only while that property of its entity is set (or not), so one switch in data swaps a look; such a layer does not light the light grid. A step with `mesh: {name, vertices}` draws through a live cloth its entity carries (a garment's train): its points are those vertices where the cloth lies now, and its own `points` (the rest shape) where there is none. A step placed at a spot (an ellipse, a group) moves to its one vertex (a curl that bounces), or midway between its two, turned along them (a plait on a braid). A layer's `slope: [across, down]` tilts its top (an awning falling to the street: `[0, -0.5]`; a house's roof is one such plane a side, with `cover: true` to keep the light under it from showing through, on a `look.solid_body` thing so its planes, gables and chimney keep their height order), and a look's `lean` makes the whole thing lean that many times as hard as the street, as the classic leaned its shops and houses so their fronts read from across the road. Its `facade` puts windows, doors, piers and bands on those walls, all as data:

```json
{ "layer": 1, "height": 22, "thickness": 104, "steps": [{ "shape": "rectangle", "x": 0, "y": 0, "width": 700, "height": 500, "fill": "$stone" }],
  "sides": { "material": "stone" },
  "facade": { "storeys": { "height": 13 }, "bays": { "width": 40 },
              "panels": [{ "width": 19, "height": 7.6, "at": 3, "fill": "$glass", "bars": 1, "bar_fill": "$frame", "lit": "$lit", "lit_fill": "$warm" }],
              "piers": [{ "width": 3.4, "fill": "$stone_lt" }],
              "bands": [{ "from": 0, "to": 0.9, "fill": "$stone_hi" }] } }
```

| Field | What it does |
|---|---|
| `storeys` | `{from, height, count}`: the storeys up the layer |
| `bays` | `{width, margin}`: each wall cut into equal bays, corner to corner, round a curve too |
| `panels` | Windows, spandrels, doors: one in every bay of every storey, or the `storeys` and `bays` named, on every wall or the ones its `faces` name (`['south']`, the front in the thing's own frame), or with `spots` (`[[x, y]]` in the thing's frame) one at each spot on the nearest wall (a window in a room's wall, a picture on its room's side); `lit` is the share lit at night, painted `lit_fill`; `emits` makes the lit ones light the street (the light grid); `steps` and `lit_steps` draw a window in full (panes, frames, a room in silhouette) or a sign (a `text` step stays text, laid on the face and leaning with it), with `detail` the least size on screen to draw it so, the plain panel below that. `drops` makes it a window the weather wets (`{}` takes every default): beads sit on its glass while the weather's cover lasts and run down it while it falls, indoors too: `{state = 'rain', density, size, runners, run, fall, fill, shade, glint, trail, panes, arch}`, `panes` the glass between its bars, `[[x, y, width, height]]` in the panel's frame, `arch` `[x, y, radius]` for a round head (the rendering README, Rain on windows). `steps` run y **down from the panel's top**. Optional `glint_travel` sets the maximum sideways movement of highlight artwork as the viewing angle changes, in panel units (default 0). |
| `piers`, `bands` | Piers between the bays; stripes along the walls (`faces` as panels': a signboard fascia on the front) |

The fields are in [the physics API reference](basement/physics/docs/api-reference.md); any of them may be a `"$look"` value, so `entity.set('look', {values: {lit: .8}})` lights more windows.

### Spatial queries

Everything in the world sits on one shared spatial grid, so asking what is around is cheap.

| Call | What it does |
|---|---|
| `physics.raycast(packet)` | The first thing along a line |
| `physics.queryRadialRegion(source, {radius, …})` | Everything in a circle or ring around a point |
| `physics.queryEntitiesInBounds(packet)` | Everything in a box |
| `physics.findNearestEntity(reference, options)` | The closest match |
| `physics.observeTarget(observer, target, options)` | Whether one character can see another (range, cone, walls) |
| `physics.findClearPlacement(packet)` and the other `find…Placement` calls | A free spot to put something |

### Navigation, motion and traffic

| System | What it does |
|---|---|
| `physics.findPath(packet)` | A path around walls (through a `passable` body: a hinged door's leaf, which a walker pushes open) |
| `basement.motion` | Moves bodies along paths and lanes |
| `physics.tweens` / `entity.tween(property, to, {duration, easing, delay, repeat, yoyo})` | Eases any value over time: a size, a height, a colour in the look, any number in the entity's data. Easings are data: a name (`smooth`, `ease_out`, `back_out`, `bounce_out`…), a bezier `[x1, y1, x2, y2]` or `{steps}` |
| `basement.traffic` | Runs vehicles on a road network, with lane occupancy; cars pinned across each other back off and try again |

Reference: [navigation](basement/physics/docs/navigation.md). Cars and people on foot who live on a map's streets are [agents](#agents-street-life).

### Animation rigs

`basement.rigs` runs skeletal animation: rig definitions, poses, clips, an animation controller per body, inverse kinematics (`solveIk`), and `measureGait`, which measures a walk clip from its feet so a distance-driven walk never slides them. The `plant` IK solver holds a foot on a world point. Clip layers blend in their `order` (`play(clip, {layer, order})`, 0 by default, lowest first), so a walk's own layers stay under a weapon's hold however often they stop and start. A layer can `follow` another's clock (`play(clip, {layer, follow: 'base'})`): it keeps that layer's phase, so it stays in step with a walk. It shares the physics world's step. `rigs.setView(view, {margin})` rests every rig out of `view` (the Lobby hands it the camera's each step); `rigs.isResting(body)` says whether one is resting.

Reference: [physics README](basement/physics/README.md), animation section.

### Maps

A map is data: size, walls, placements, lights, triggers, rooms, doors and cloth. Its `rows` line its streets with buildings: `{block: 'block_0_4', side: 'south', pick: [{object: 'street:bakery', width: 400, depth: 600, looks: [...]}, ...], seed: 4}` fills that street front wall to wall, each turned to face the street, picked the same way every load (see the maps README; `keep_clear` rectangles and the map's streets, curves and diagonals too, stay empty). Its `driveways` open a street's kerb into a lot: `{road: 'R4', side: 'north', at: 13800, width: 200, depth: 0, surface: {material: 'city:asphalt'}}` paves across the pavement there, turns the kerbs in and leaves out the trees, lamps and parked cars in its way (see the maps README). Give one a `through: {to: 12900, by: [[13800, 14650], [12900, 14650]], stop: [13350, 14650]}` and passing cars turn in there now and then, stand at `stop` a while and come out by the driveway at `to`, waiting for people on the pavement and a gap in the lane (or to be let in). Its doors are drawn from their leaves, wherever each leaf is (a hinged panel swung open, a sliding pane in its track), with an arch's jambs and keystone and a sliding door's track as still frames: the classic's indoor doors by default, a door's `color` painting its leaves, `door_look: false` for none, or `door_look` fields over the defaults (see the maps README). Its `markers: {role: marker}` show triggers on the floor: `{transition: {label: true}}` draws every exit as the classic's glowing mat with its label, fitted to it, breathing (`pulse_period`, `pulse_low`) and turning a deeper purple (`active_color`, `active_glow`) while someone stands on it (see the maps README; `data.quiet: true` on a trigger hides its mat). `mapSystem` turns a map definition into entities in the world and streams them round a focus point. A streamed entity belongs to the region it is in now: moved off its own (a parked car driven away), it stays while the region it reached is in reach, and comes back where it was left.

| Call | What it does |
|---|---|
| `new mapSystem(physics)` | The map service for a world |
| `maps.load(definition, options)` / `maps.unload()` | Builds a map's entities, or removes them |
| `maps.setFocus(focuses, { radius })` / `maps.updateState()` | Streams regions in and out round the player; `updateState` moves the sliding doors, watches the hinged ones, and returns those that began to open or shut (`[{key, open, position}]`, or null) |
| `maps.getDoors()` | The map's doors |
| `map.move(id, { position, rotation })` | Puts an authored entry (a parked car) somewhere else, built or not |
| `map.place(placement)`, `map.has(id)`, `map.remove(id)` | Adds a placement to the loaded map as one of its own (or one of its lights, with `{part: 'lights'}`), asks for one, or takes one off for good |
| `maps.saveState()` / `maps.loadState(state)` | Door and prop state, and the region memory: where what was moved was left |
| `new mapInstance(physics, definition, { memory })` | A map built with the region memory of an earlier instance (`saveState().memory`): what was moved is built where it was left |

Usually you don't call this yourself: a [map level](#map-levels) does it for you.

Reference: [maps README](basement/maps/README.md).

### Agents: street life

Cars and people on foot are one kind of thing, an **agent**, on one street network whose lanes say which profiles may use them. A [map level](#map-levels) with the `traffic` or `walkers` switch and an `agents` record makes the system for you, as `level.agents`, and runs it round the player. You only call it to take someone out of the street life, put someone in, or send a car somewhere.

| Call | What it does |
|---|---|
| `agents.agents` / `agents.getStatistics()` | Everyone now, `[{name, entity, state}]`, and the counts |
| `agents.getSignal(id)` / `agents.getLight(id)` / `agents.getWalk(id)` | A light as traffic obeys it (`go`, `stop`), as it shows (`go`, `amber`, `stop`), and a crossing's walk light (`walk`, `flash`, `wait`) |
| `agents.has(entity)` / `agents.hold(entity, seconds)` | Whether the street drives this car; stops it where it is that long |
| `agents.release(entity)` | Hands one over, such as a car the player takes: out of traffic and never removed by it. Its handle, or null |
| `agents.create(profile, pose)` | Makes one of a profile's people for you to keep |
| `agents.join(profile, handle, {wait, speed, seconds, from})` | Puts someone on foot into the street life where they stand: they run for the pavement, round any cars, and walk on as anyone does. False when no way leads on |
| `agents.visiting` | The cars standing at a lot they called in at |
| `agents.driveRoute(entity, route, {speed, gap})` | Sends your own car along a road route (see below) |
| `agents.travelSeconds(route, {speed, signal_wait})` | A planning estimate: each span at its lane's limit or `speed`, whichever is lower, plus `signal_wait` (0) for each light. It does not read live queues |

**One vehicle trip.** Get a route from `physics.navigation.roads.findRoute`, or a wandering one from `physics.navigation.roads.cruiseRoute(start, {profile, recent, random})`, where `start` is a `snapToLane` hit and `recent` lane ids are less likely to be turned into; it returns null when no through route is available. `driveRoute` returns null for a degenerate route, otherwise a handle: `state()` gives traffic progress, `{finished: true}` on arrival, or null if interrupted. Call `release()` on every way out, so the route and its listener are freed.

**Brakes.** After physics, `vehicle.motor.braking` says whether the last step applied the brake or handbrake, path-following cars included (they hold it while their target speed is within 0.5 world units a second of zero).

Reference: [agents README](basement/agents/README.md).

### Rendering

`basement.render` draws frames through a backend. Each frame it hands your `render` hooks a `frame` to draw into. The backend is a light switch: the engine registers `canvas`, `webgl` (WebGL 2) and `recording` (headless, keeps frames as data), and nothing above the backend knows which one is drawing. Give `new gameEngine({ render: { create_surface: id => freshCanvas } })` and a switch is just `setRenderer('webgl')` or `setRenderer('canvas')`.

`webgl` draws the same frames as `canvas` (checked pixel by pixel in `tools/test-webgl-pixels.mjs`). A backend of your own may draw less: a frame that asks for something it does not declare is refused before it is drawn, so check `render.getCapabilities()`. `WEBGL_CAPABILITIES` lists what it draws.

| Call | What it does |
|---|---|
| `render.registerRenderer(id, Class)` | Adds a backend, such as `canvasRenderer` |
| `camera.velocity` | Camera travel in world units per second before shake. A cut resets it to zero. Map lighting looks half a second ahead, capped at one tile. |
| `look.pose_picture` | Optional `{radius, near, zoom, rate, frames, directions, spread}` for flat background figures: past `near` at `zoom` or under they are drawn as sprites, one picture per outfit, per frame of each clip their rig plays (`frames` a cycle, 8), per facing (`directions`, 16) and per patch of the screen (`spread` world units, 512), shared by everyone in that outfit; a figure with no rig takes a new one `rate` times a second. See [picture storage](basement/rendering/README.md#picture-storage-and-reuse) for bounds and overlap limits. |
| `rig.getCycle(layer = 'base')` | Returns `{clip_id, phase}` for an active repeating clip once its transition finishes. Phase runs from 0 up to 1, excluding 1. Returns null for no layer, a fade or a one-shot. |
| `look.solid_body` | A rigid object's layers sort as one body with an eight-sided outline per layer. At zoom 0.8 and below, straight movement can reuse its whole picture, footprint and lighting silhouettes within the [projection tolerance](basement/rendering/README.md#picture-storage-and-reuse). |
| `render.setPictureLimit(bytes = null)` | Adjust the cache between frames on Canvas and WebGL. Supply a positive whole byte count, or null to restore backend defaults. Overrides follow renderer switches. |
| `render.setPicturePlace(place)` | Names the place drawn from now on, between frames. Kept pictures last drawn there or in the place just left stay; those only older places drew are let go. Map levels call it with their id on entering. |
| `render.getIdlePictureBytes(frames = 60)` | Bytes retained without a draw for at least this many frames. Never-shown preloads count from their last request. Returns null if unavailable. |
| `render.getPictureStatistics()` | Active Canvas or WebGL picture storage (`pictures, bytes, max_bytes, layer_bytes`) and last frame counts (`hits, builds, prepared, evictions, fallbacks`). Returns `null` if unavailable. See [picture storage](basement/rendering/README.md#picture-storage-and-reuse). |
| `await render.setRenderer(id, { surface })` | Switches to it between frames, resources and all (the surface may be left out with `create_surface`) |
| `render.getRenderer()`, `render.getCapabilities()` | Which backend is drawing, and what it can draw |
| `render.measureText(text, font)` | One line's width, ascent and descent, as that backend draws it |
| `render.resize({ width, height, pixel_ratio })` | Matches the screen |
| `render.getVisibleEntities()` | What is on screen |
| `render.setEffects(stack, {amount, slot, keep_slot})`, `render.setLayerEffects(layer, stack)` | Post effects on the whole picture (each `slot`, `main` by default, holds its own stack and the frame takes them all in the order the slots were first set: a map's night in `main`, a game's night vision in its own; every map's look in `grade`, first), or on one drawing layer alone: `grade` (exposure, contrast, saturation, an S-`curve`, hue, tint), `vignette`, film `grain`, and light: `bloom`, `fog_glow` and `star_glow`, and `bokeh` (lights become sharp aperture-shaped discs over a soft picture), and `halo` (a layer becomes the soft glow round the outside of what it holds; see `look.halo`). A stack is a list, `[{ type: 'grain', amount: .1 }]`, or a preset from the data with changes, `{ preset: 'engine:film', grain: { amount: .12 }, vignette: false }` (`false` leaves a type out); `null` removes it. With `keep_slot: true` an empty stack reserves its place for later use. |
| `render.setBackground(color)` | The colour a frame starts from where nothing is drawn (transparent by default). Give it the page's own colour when the page behind is opaque: the picture is the same, and screen effects need no copies of the whole screen to keep its shape |

**Drawing.** Draw in an `artScene` with readable calls, each placed around the scene's origin, then hand `finish()` to the frame:

```js
const art = new artScene();
art.drawRectangle({ x: -10, y: -6, width: 20, height: 12, radius: 2, fill: '#5a4632' });
art.drawCircle({ x: 0, y: 0, radius: 3, fill: '#c9b28a', alpha: 0.8 });
art.drawLine({ points: [[-8, 6], [8, 6]], stroke: '#2b2118', line_width: 1 });
for (const packet of art.finish()) frame.submit(packet);
```

The calls are `drawRectangle`, `drawCircle`, `drawEllipse`, `drawCapsule`, `drawLimb`, `drawLine`, `drawPolygon`, `drawCurve`, `drawText`, `drawGlow` and `drawGroundShadow`. Paint fields on any of them: `fill`, `stroke`, `line_width`, `alpha`, `blend`, `shadow`, and gradients through `linear` and `radial`. `shoulder: {inset, shade, top, edge, edge_width}` on a closed shape draws it raised like a sketch's inner outline: a shoulder shaded from the world's fixed light (`SHOULDER_LIGHT`, top left, so it stays put as the thing turns) and a top set `inset` in, painted `top` with an `edge` line. A line's `offset` runs it beside its path (on the +y side of a path along +x; a number, or `[start, end]` eased along it), as a fibre beside a lock of hair.

**Sitting on things.** An entity whose property `rests_on` holds the ids of the entities it sits on is drawn on them wherever the two fill the same space (a body and the cushion under it), whatever their layers; set it back to `null` when it gets up. What it holds (its children) goes with it.

**Drawings as data.** The same shapes can be a list of steps in data, so a thing's appearance needs no code. `art.draw(steps, { at, rotation, scale, values })` paints them; a `group` step nests steps at its own offset, turn and size (and, with `clip`, paints them only inside one shape's outline), a `limb` can `grow` past its radii, and a value `"$name"` is read from `values` (a look's fields, inside a gradient's stops or a pattern's texture values too), so one drawing serves every variant:

```json
[
  { "shape": "rectangle", "x": -10, "y": -6, "width": 20, "height": 12, "radius": 2, "fill": "$body" },
  { "shape": "group", "x": 5, "rotation": 1.57, "steps": [{ "shape": "circle", "radius": 3, "fill": "$lamp" }] }
]
```

**Materials and textures.** A step's `material` names a material record, so many drawings share one substance. A material holds paint fields (`fill`, `stroke`, `line_width`, `alpha`, `blend`, `shadow`, `blur`, …) and an optional `surface` (`friction`, `restitution`, `hit_sound`, `hit_effect`, `footstep`); any other field is refused. A step's own paint wins over its material's. **Glowing shapes.** `emits` on a step or a material marks a shape that glows and lights what is round it: `true`, or `{strength = 1, reach = 96, color, height = 0}` (`EMITS`; reach and height in world units, `color` '#rrggbb' defaulting to the step's fill, then its stroke, then white). A step's `emits` wins over its material's, and `false` turns its material's off. A `strength` of 0 shines through the night and lights nothing round it (the many small bulbs of a sign, with one light among them doing the lighting). Drawing ignores it. `drawingEmitters(steps, {at, rotation, scale, values, materials, elevation})` lists a drawing's glowing shapes in world space (`{outline, open, width, bounds, color, strength, reach, height}`), the one list the light grid and reflections read; `readEmits(emits)` gives the one form or throws. A texture is a fill: `{ "type": "pattern", "image": "bricks", "repeat": "repeat" }` repeats a registered image and moves with its object.

**Burning surfaces.** `emits: {burn}` on a step, a material or a window panel is how hot the surface itself burns: 1 as painted, 2 vivid, 8 pale at the heart, 64 white, with a halo of its own colour and more light cast as it climbs.

**Looks.** An entity whose `drawing` asset names a drawing is drawn by the engine every frame at its own position and rotation; nothing else is needed. Its `look` property (`{values, scale, layer, depth, visible, halo, opacity}`) says what the drawing reads and where it sits (`opacity`, 0 to 1, fades the whole look, its parts and its pose picture alike; 0 draws nothing), and `halo: true` (or `{color, strength, radius}`) gives it a soft glow round its outline that reads by day and by night (her lavender halo), so `entity.set('look', {...})` changes how it looks and `entity.setAsset('drawing', id)` swaps its art.

| Call | What it does |
|---|---|
| `render.drawLooks(blend, {covers, faces, time, weather, glass})` | Draws every visible look into the open frame (the loop calls it for you, with `time: lobby.played`, the seconds of play); with `faces` each cover also carries the faces the camera sees, for `drawNight({wall_light})` to light, and every cover where its thing stands, for `drawNight({top_light: {count, height}})` to light the tops of low things from their strongest lamps on the floor (a map's `night.top_light`); `weather` (`engine.weather.covers()`) lays what the weather has left over covered materials and walled tops (see [The world's weather](#the-worlds-weather)); `glass` (`{left: {state: 0..1}, falling: {state: amount}}`, given by the loop on every map, indoor ones too) wets the windows whose panels have `drops` |
| `render.collectLooks(blend, {only, ...})`, `render.picturePackets(packets)` | What `drawLooks` would draw, kept as packets in a frame's order with their textures unresolved (no renderer or frame needed; `only` draws some of the things in view), and those packets resolved for a picture: how a map's window onto another map draws that map once (see the rendering README) |
| `render.drawHalos()` | Draws the halos of the looks the last `drawLooks` drew whose `look.halo` is set, after the night so they read in the dark (the loop calls it for you after the level's night) |
| `fitBounds(steps, bounds)` | The collision shape that fits a drawing's solid steps: `circle`, `box`, `capsule`, `hull`, or `parts` (a box round each top-level step, as one compound shape) |
| `drawingReach(steps)` | The circle round everything a drawing paints, glows included |

The light layer (`createLightLayer`) draws lights and shadows. Unless given an explicit `tile_size`, `drawNight` uses 512 world units per tile at half a layer pixel per unit or less and 256 otherwise. A night is one call after `drawLooks(1, {covers: 24})`: `renderSystem.drawNight({tint, grids, cuts})` lays the dark over the frame with the lights every visible thing carries (a template's `lights`, in its own frame, placed and turned with it, a `"$name"` colour, `intensity`, `glow` or `radius` read from its look values, and one whose `"$name"` intensity reads 0 with no glow left out, as a car with no underglow; a light marked `over: true` stands above the roofs; a template's `light_group` puts its lights and glow in a group `render.setLightGroup(name, on)` turns off and on, as the world clock's windows do for street lamps), keeps the night on roofs that lean over the light on the ground, and lets lit windows and glowing steps shine through. A template marked `blocks_light: true` (a building) stops the glow of its own windows at its walls. Glowing art lights its surroundings through the light grid: `bakeLightGrid` bakes one region's grid from `emits` shapes (cell 16 or 32, walls stop it), `createLightLayerParts({grids})` draws it into the light tiles as a cut and a colour, and `lightGridSystem` keeps a map's grids current per region (a map's `light_grid: {cell, spread, strength, regions}` settings, moving emitters re-baking what they reach). See the rendering README's Light grid section. Floors shine through `reflect` on a material or floor step (`{strength, wet, plane}`), and a `reflectionPass` lays the reflection on the ground each frame (give `drawNight` its `darknessCut()` as `cuts` so it shows through the night): lights' mirrored glows, glowing shapes, baked probes, bodies (screen-space reflection on WebGL, silhouettes on Canvas) and reflection planes in full art; see the rendering README's Reflections section. A map light's `height` sets where its reflection falls. **Glare and particles.** A light with `glare: true` (or `{reach, ...}`) gets the lens's star and fog over it when the night is drawn with `drawNight({..., glare})`, or with `render.drawGlare({settings})`; `render.drawParticles({blend})` draws every physics particle system that has a `look` (`streak`, `dot` or `ring`, leaning with the height view, near lights in their colour, twinkling and glinting with `twinkle` and `glint` on each particle's own `seed`; `readParticleLook` checks a look). The glare's `rays` (how many long rays, a short one between each two), `hot` and `hot_reach` (the white-hot core and how far along a ray the light's colour takes over) and `color` (for a light with none) are data like its reach; a look's `band_count`, `band_alpha` and `band_width` (its height bands) and `lit_color`, `lit_alpha` and `lit_width` (how it takes a light) too. `lightAt(point, lights, {clear, weights})` says how much lights lift the dark at a point (each one's cut there, by its shape and intensity; a shadow `polygon` or a `clear` test for what stands between), for a game's sense of how lit someone is. `drawNight({amount})` lays the night at a strength (0 to 1). `drawNight({grade})` grades the picture only where the dark lies, as deeply as it lies (the layer pass's `grade`), so what the lights cut out keeps its colours. `drawNight({soft})` blurs the half-size light layer by that many of its own pixels before it is stretched, so a light's edge is soft rather than stepped (classic box-blurred its light layer the same way). A map's `night: {tint, scale, soft, effects, grade, glare, covers}` holds the night as data (`readNight`, `readGlare` check it); see the rendering README's Glare, particles and night settings section. Colour helpers: `rgba`, `mix`, `shade`, `hexToRgb`.

Reference: [rendering README](basement/rendering/README.md).

**Night light transitions.** `drawNight({fade_seconds})` eases live light intensity and glow when the camera or zoom changes which lights qualify under `max_lights`. The default is zero; map levels use 0.2 seconds of play time from `drawLooks`. Fading lamps can briefly exceed the off-screen limit, and a reversal continues from the current phase. Still tiles and source changes such as braking remain immediate. When you pass extra lights directly, reuse the same light object across frames so its fade carries on.

### Camera

| Call | What it does |
|---|---|
| `camera.follow(entity, { offset, smoothing })` / `camera.stopFollowing()` | Tracks an entity. An eased follow lands once within 0.01 world units, so a still view is exactly still. |
| `camera.setView({ position, zoom, rotation })` / `camera.getView()` | Places the camera |
| `camera.shake({ amplitude, duration, frequency })` / `camera.clearShake()` | Applies or clears a decaying view offset. Amplitude is in logical pixels, duration in real seconds, frequency in Hz |
| `camera.setBounds(bounds)` | Keeps it inside the map |
| `camera.screenToWorld(point)` / `camera.worldToScreen(point)` | Converts between screen and world |
| `camera.inView(entity, { margin })` / `camera.pointInView([x, y], { height })` / `camera.boundsInView(box, { height })` | Is it on screen: an entity's render bounds from its base to its top, a point at a height, a box; they lean with the height view as the drawing does |

### Controls

`basement.controls` gives one API for keyboard, mouse, gamepad (buttons, triggers and sticks) and touch (buttons and sticks). Your code asks about **actions**, never keys or devices. Taps, double taps, holds and drags are recognised for you, each above a threshold you can set.

A binding is an input name (`'e'`, `'space'`, `'mouseLeft'`, `'gamepadA'`, `'gamepadRTrigger'`, `'touchFire'`), or `[input, type, threshold]`:

| Type | Fires when | Threshold (third value) | Default |
|---|---|---|---|
| `PRESS` | the input goes down | — | |
| `RELEASE` | it comes up | — | |
| `REPEAT` | it goes down, and again on each key repeat | — | |
| `TAP` | it is pressed and let go quickly | longest tap, seconds | `tap_threshold` 0.195 |
| `DOUBLETAP` | it is tapped twice in a row | longest gap between the taps, seconds | `tap_wait_time` 0.25 |
| `HELD` | it stays down long enough | shortest hold, seconds | `hold_wait_time` 1.0 |
| `DRAG` | a pointer press (mouse button or touch button) moves far enough before it is let go | shortest drag, pixels | `drag_threshold` 8 |

A press that became a hold or a drag is not also a tap. The defaults are changed for every binding at once with `timing`.

```js
import { TAP, DOUBLETAP, HELD, DRAG } from './engine/basement/controls/index.mjs';

new gameEngine({ controls: {
    keymap: {
        interact: ['e', 'gamepadA', 'touchInteract'],
        dash: [['space', DOUBLETAP, 0.3]],
        charge: [['mouseRight', HELD, 0.5]],
        pan: [['mouseLeft', DRAG, 12]],
        move_left: ['a'], move_right: ['d'], move_up: ['w'], move_down: ['s']
    },
    vectors: { move: { gamepad: 'left', touch: 'move', dead_zone: 0.15 } },
    timing: { tap_threshold: 0.2, drag_threshold: 10 }
} });
```

| Call | What it does |
|---|---|
| `controls.active(action)` | Held right now |
| `controls.justActivated(action)` / `controls.justReleased(action)` | Pressed or let go this tick |
| `controls.held(action)` | Seconds held |
| `controls.value(action)` | 0 to 1, for triggers |
| `controls.direction(name)` | One `[x, y]` from keys, gamepad stick or touch stick, with dead zones |
| `controls.readQueue(action, type)` | Takes a recognised `TAP`, `DOUBLETAP`, `HELD` or `DRAG` off the queue (true or false) |
| `controls.drag(action)` | While a drag is under way: `{ origin, position, delta, distance }` in screen pixels; otherwise null |
| `controls.pointer()` | Mouse position, movement and wheel |
| `controls.bind(action, ...bindings)` / `controls.setKeymap(keymap)` | Changes bindings |
| `controls.touch.button(element, 'touchFire')` / `controls.touch.stick('move', { zone })` | Wires on-screen touch buttons and sticks |

#### Hits: what a click or tap lands on

Like UPBGE's mouse-over sensor: the camera casts a ray down through the screen point, and the first thing it meets is the hit. Top-down, that is the thing drawn on top: the higher `look.layer`, then the taller entity (its components' highest top), then the one made later. A finger on the screen itself (not on a touch button) is the input `touchScreen`, so `select: ['mouseLeft', 'touchScreen']` covers both.

| Call | What it does |
|---|---|
| `controls.hit(filters)` | What the mouse is over now (UPBGE's `hitObject`), or null: `{ entity, body, position, height, layer }`, `position` in the world |
| `controls.hitAt([x, y], filters)` | The same for any point on the page |
| `controls.hitOf(action)` | What the last click or tap of `action` landed on, while it waits in the queue |
| `controls.onHover(handler, filters, {interval})` | `handler({ entity, hit, previous })` whenever what the mouse is over changes (checked when the mouse moves, and while it rests at most every `interval` seconds, a thirtieth by default); returns a call that stops |
| `render.pickAt([x, y], filters)` / `render.pickAllAt([x, y], filters)` | The same picks from a world point: the top hit, or every hit top first |

Filters: `kind`, `tag`, `property` (it must have that property, like UPBGE's `propName`), `ignore` (entities to look past), `bounds` (`collision`, the default, or `render`), and `xray`. Without `xray` the top thing blocks the ray: a crate under a roof can't be clicked through it. With `xray: true` the ray passes everything that fails the filters.

Entities hear it too, with no wiring: `entity.on('pointerHit', ({ action, position }) => ...)` when a fired action's click or tap lands on it, and `pointerEnter` and `pointerLeave` as the mouse moves over and off.

```js
const door = context.createEntity({ kind: 'static', name: 'door', data: { usable: true }, /* ... */ });
door.on('pointerHit', ({ action }) => { if (action === 'select') door.set('open', !door.get('open')); });
const hit = controls.hitOf('select');                 // or ask in a system
if (hit?.entity.has('usable')) hit.entity.set('open', true);
controls.hit({ property: 'usable', xray: true });     // what usable thing is under the mouse, through anything else
```

#### Input contexts

Bindings come in named sets, one live at a time: `gameplay`, `menu`, `dialogue`, `vehicle`, or any name. The plain `keymap` is the `gameplay` context. The UI switches to `menu` while a menu is on top and back afterwards; a game switches for itself with `useContext`.

```js
new gameEngine({ controls: { contexts: { gameplay: { fire: ['mouseLeft'] }, vehicle: { brake: ['space'] } } } });
controls.useContext('vehicle');
```

| Call | What it does |
| --- | --- |
| `controls.useContext(name)` / `controls.input_context` | Makes a context's bindings live (everything held is let go); the name of the live one |
| `controls.defineContext(name, keymap)` | Adds or replaces one |

A binding's type can be written by name in data: `["ArrowDown", "repeat"]`, `["e", "held", 0.6]` (`press`, `release`, `tap`, `doubletap`, `held`, `repeat`, `drag`).

Rumble templates from the API spec are documented here when built.

Reference: [controls README](basement/controls/README.md).

### Frame profiler

`engine.basement.profiler.summary(30)` returns average self times and
`calls` a frame for the last 30 recorded frames. The HUD sums these by category. Under Rendering, expand
Looks for entity preparation, Level for the environment, or Backend for
drawing. `profiler.phases(run)` times adjacent synchronous sections using
the optional callback that `run` receives. Calling `phase?.(name)` switches
sections. The last section ends when `run` returns.
See the [profiler guide](basement/profiler/README.md) for filters and timing boundaries.

### UI

`engine.ui` is one overlay for every screen: main menu, pause and its pages, HUD, dialogue, phone. A screen is data: items, a layout, transitions, and switches such as `pauses_game` and `modal`. Screens open along a stack; the menu actions (keyboard, gamepad and mouse alike) move focus and press items; items read live values with `"{path}"` and do what their data says.

```js
ui.define({ name: 'pause', modal: true, pauses_game: true, controls: 'menu', open_with: 'pause',
    items: [{ id: 'resume', type: 'button', text: 'Resume', on_click: { close: 'pause' } },
            { id: 'music', type: 'toggle', text: 'Music', value: '{options.music}' },
            { id: 'quit', type: 'button', text: 'Quit', on_click: { event: 'quit' } }] });
ui.provide('clock', () => engine.time.text());          // "{clock}" now reads the game's clock
ui.on('quit', () => engine.loadLevel('title'));
ui.on('set', ({ path, value }) => settings.apply(path, value));
```

| Call | What it does |
| --- | --- |
| `ui.define(...screens)` | Adds screens from data (`screensOf(registry)` gives a registry's) |
| `ui.open(name, data)` / `ui.back()` / `ui.close(name)` | Moves along the stack, with each screen's transitions |
| `ui.focus(item)` / `ui.get(item)` / `ui.set(item, key, value)` / `ui.press(item)` | Reads or changes an item live |
| Item switches `enabled`, `visible`, `active` and style values | Each a value or a `"{path}"` read live: `active` marks an item on (a chosen tab, a worn piece), a style can read `"{item.swatch}"` |
| `ui.setValue(path, value)` / `ui.getValue(path)` / `ui.provide(name, source)` | The values items read: a store, plus live game data by name |
| `ui.on(event, fn)` | The game's own events (`{event: "save"}`) and `open`, `close`, `focus`, `click`, `change`, `set` |
| `ui.addFonts(...fonts)` | Loads fonts (`fontsOf(registry)`) |
| `ui.addStyles(...styles)` | Adds CSS that several screens share (`screenStylesOf(registry)`), after every screen's own |
| Item field `reorder` | A filled list whose entries are dragged into order by a handle inside each; `on_change` gets the ids in their new order |
| Item `class` read live | `"pill type-{item.category}"`: a class may read a value like text does |
| Item field `steady` | A top-level item that stays put, scroll and all, when one call closes a screen and opens another holding the same id: a shared sidebar holds still while the middle fades |
| `baseGradeOf(registry)`, a level's `baseGrade(context)`, a map's `grade` | The look of the whole game: the `effects` preset marked `default: true`, which a game's level gives as its `baseGrade`. Every map takes it, day and night; a map's `grade` tunes it by type (`{ grade: { exposure: .4 }, bloom: false }`), is one of its own (a list or `{ preset, ...changes }`), or `false` for none (`placeGrade`) |
| `ui.setGrain({ amount, size, fps } \| null)` | Film grain laid over the game by the browser, under the screens, at no cost to the frame (`filmGrainOf(registry)`); null takes it away |

A `bar_chart` displays rows with a label, a fractional value and optional
formatted text. Give a row `children` to make it expandable and a stable
`id` to preserve its state across reordering.

Item types include `button`, `label`, `list`, `slider`, `toggle`, `image`, `bar`, `sparkline`, `bar_chart`, `panel`, `input`, `color` (a swatch opening the page's colour picker, its value `#rrggbb`) and `pad` (held and slid over: its value is `[x, y]` from 0 to 1 across it, as a colour picker's shade square). Verbs: `open`, `back`, `close`, `event`, `set`, `focus`. The game's own screens are in `src/game/data/libraries/screens.json`.

Reference: [UI README](basement/ui/README.md).

### Audio

`engine.audio` owns the sound: dialogue, music and sfx channels into a master, a room's reverb, and sounds as data
(a list of tone, noise and file steps, like a drawing's shapes). It starts silent (a recording backend that logs what
would play); a page hands it a `webAudioBackend`. The Lobby updates it every frame, paused or not.

```js
engine.audio.setBackend(new webAudioBackend({ load: name => fetch(`audio/${name}.ogg`).then(r => r.arrayBuffer()) }));
addEventListener('pointerdown', () => engine.audio.wake());
engine.audio.playSound('sounds:shoot', { at: muzzle });   // heard from the listener: nearer is louder, to its side, muffled through walls
engine.audio.setLevel('music', .7);
```

| Call | What it does |
| --- | --- |
| `audio.playSound(sound, {at, volume, pan, rate, muffle})` | Plays a `sound` record or its id; null when out of reach or its voices are all ringing |
| `level.floorAt(at)` | What the floor is made of at a point ('wood', 'carpet', ...), from the map's audio, or null: footsteps and dragged things sound by it |
| `audio.holdSound(hum, {at, volume, pitch, open, lift, muffle, dry})` | Holds a `hum` record or its id (a motor, a machine) until `stop(fade?)`; `set({at, volume, pitch, open, lift})` glides it while it plays. Placed, it is heard from the listener as it moves |
| `audio.listen(position)` / `audio.setHearing(fn)` | Where the ears are; how muffled a point is (a map level sets both) |
| `audio.setRoom(reverb)` / `audio.music(spec)` | The room's reverb; the music `{track, level, cutoff, bpm}` |
| `audio.setLevel(name, v)` / `audio.getLevel(name)` / `audio.duck(on)` / `audio.ducking` / `audio.musicBeat()` | Levels (`master`, `dialogue`, `music`, `sfx`), the music lowered and whether it is now (dialogue lowers it too), the track's beat |

A map level plays its map's `audio` section for you, its doors' sounds (`doors: {sliding: {open, shut}, hinged: {open, shut}}`) included (see [Map levels](#map-levels)). Reference: [Audio README](basement/audio/README.md).

### Damage

`engine.damage` is the one way health is lost. Any object with a `health` property can be hit; its `armor`,
`resist`, `poise`, `team` and `hit_grace` properties say how it takes it (a hit's `push` knocks a character through its motor's `knock`: carried beside its walking and easing off, not braked away). A projectile with a `damage` property deals it on
contact. Hits and deaths are `hit` and `death` events on the object (`entity.on('hit')`) and on the system
(`engine.damage.on('death')`). Wounds (`afflict`) tick on the game's clock; the Lobby steps it after physics. A
guard (`engine.damage.guard(fn)`) sees each hit before it lands and can stop it (a `blocked` event): a ward, a shield. An adjuster (`engine.damage.adjust(fn)`) returns a multiplier
for each hit that gets past them: a shell that turns most of a shot, a weak spot that takes more.

```js
engine.damage.damage(enemy, { amount: 28, kind: 'cut', from: player, at: point, direction, push: 60 });
engine.damage.afflict(enemy, { kind: 'bleed', dps: 6, seconds: 3, from: player });
physics.createEntity({ kind: 'projectile', position, direction, speed: 1400, lifetime: 1, owner_id, data: { damage: 10, team: 'hostile' } });
```

| Call | What it does |
| --- | --- |
| `damage.damage(target, {amount, kind, from, at, direction, push, grace, crit})` | Hurts it: `{amount, health, killed}`, or null when it did not land |
| `damage.afflict(target, {kind, dps, seconds, from, tick, stack})` / `woundsOf(target)` / `cure(target, kind)` | Opens a wound, reads its wounds, ends them |
| `damage.heal(target, amount)` / `damage.revive(target, health)` | Gives health back, never past `max_health`; brings back the dead |
| `damage.alive(target)` / `damage.graceOf(target)` | Whether it can be hurt; its grace left |
| `damage.guard(fn)` / `damage.adjust(fn)` | Stops or multiplies hits; each returns the call that takes it away |
| `damage.on('hit' \| 'death' \| 'blocked', fn)` | Hears each one as it happens |

`engine.decals` leaves the marks a fight (or a skid) leaves: still decorations drawn from steps that fade out on
the game's clock, the oldest going past 200.

```js
engine.decals.add({ position: at, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: 4, radius_y: 3, fill: 'rgba(110, 6, 8, .7)' }], seconds: 30 });
```

Reference: [Combat README](basement/combat/README.md), [Decals README](basement/decals/README.md).

### Saves

`engine.saves` is one save for the whole game. Each system that has something to keep registers a **section**: what to capture, how to restore it, and how to reset it for a new game. A save writes every section to a slot; a load checks every section before any changes, so a bad save changes nothing. The engine keeps the world's clock and weather itself.

```js
import { webStorage } from './engine/basement/saves/index.mjs';
const engine = new gameEngine({ saves: { storage: webStorage(localStorage), prefix: 'mygame' } });
engine.saves.section('wallet', { capture: () => ({ money }), restore: data => { money = data.money; }, reset: () => { money = 100; },
    check: data => { if (!Number.isSafeInteger(data.money)) throw new TypeError('wallet: money is whole'); } });
engine.saves.save('slot_1', { label: 'Downtown · 340', meta: { map: 'city' } });
engine.saves.load('slot_1');          // or null for an empty slot
engine.saves.newGame();               // every section back to its reset
engine.saves.list();                  // [{slot, label, saved_at, meta}], newest first
```

| Call | What it does |
| --- | --- |
| `saves.section(name, {capture, restore, reset, check, version, migrations, order})` | Keeps a part of the game in every save; returns the call that removes it |
| `saves.save(slot, {label, meta})` / `saves.load(slot)` / `saves.read(slot)` | Writes, restores, or reads without restoring |
| `saves.capture()` / `saves.restore(save)` | The same in memory, without storage |
| `saves.newGame()` | Resets every section |
| `saves.list()` / `saves.has(slot)` / `saves.remove(slot)` | The slots written |
| `saves.on('saved' \| 'loaded' \| 'new_game' \| 'removed', fn)` | Hears each one |

Load between steps (from a UI event or a level change), never during `render`. Which map to load is the game's: keep it in a section or in `meta`, and call `engine.loadLevel` before `saves.load`.

Reference: [Saves README](basement/saves/README.md).

### Scenes and story flags

`engine.scenes` (also `basement.scenes`) plays the story's scenes: each a record of steps, run one fixed step at a time
on the game's clock (the Lobby steps it first in the before-physics phase, so it pauses with the game). The player
knows only its own steps (wait, side by side, branch, choose, jump to a label, set and add flags, play another scene,
end); every other step is a verb the game defines by name, so the engine names no game. Its flags (`scenes.flags`)
are the facts the story remembers, kept in every save as the section `story.flags`.

```js
engine.scenes.defineVerb('say', (step, run) => {
    if (run.instant) return;                                  // a skip: leave the end state at once
    show(step.say, step.text);
    return { done: () => tapped };                            // the scene waits until this is done
});
engine.scenes.define('hello', { steps: [
    { say: 'barkeep', text: 'What will it be?' },
    { choose: [{ text: 'Water', then: [{ set: { sober: true } }] }, { text: 'Nothing', then: [] }] },
    { if: 'sober', then: [{ say: 'barkeep', text: 'Wise.' }] }
] });
engine.scenes.play('hello');                                  // or { jump: true } to ready its world first (setSetup)
engine.scenes.skip();                                         // the rest at once, up to the next choice
```

| Call | What it does |
| --- | --- |
| `scenes.define(id, record)` | Adds a scene (`readScene` checks it); the Directory's `scene` resources come from `scenesOf(registry)` |
| `scenes.defineVerb(name, fn)` / `defineVerbs({...})` | `fn(step, run)` returns nothing or a waitable `{done(), value?, updateState?(seconds), finish?(), must_wait?}`; `run.instant` is true during a skip |
| `scenes.defineCondition(name, fn)` | A test a condition may name (`{near: ...}`) |
| `scenes.setSetup(fn)` | `fn(setup, run)` readies the world for `play(id, {jump: true})` and returns a waitable |
| `scenes.play(id, {jump, data})` / `skip()` / `stop()` | Starts, skips (stopping at a choice) or abandons a scene; one plays at a time |
| `scenes.playing`, `state`, `list()`, `test(condition)`, `missingVerbs()` | Reads it |
| `scenes.on('started' \| 'ended' \| 'stopped', fn)` | Hears each |
| `scenes.flags.get/is/set/add/all/restore/on` | The story's flags (true or false, a number, a text) |

A save made while a scene plays keeps the flags it began with, so the scene plays again from its start. A scene's
`start_when` starts it by itself (checked four times a second while none plays), `once` while its flag is unset.

Reference: [Scenes README](basement/scenes/README.md).

### Inventory and status effects

Two small Basement tools for what someone carries and what is affecting them, both reading records from the Directory (`item` and `status_effect` resources) through a lookup you hand in, both with state as plain data for a save section.

```js
import { inventory } from './engine/basement/inventory/index.mjs';
import { statusSystem } from './engine/basement/status/index.mjs';
const lookup = kind => id => { const r = registry.getResource(id); return r.kind === kind ? r : null; };
const bag = new inventory({ items: lookup('item') });
bag.add('items:coin', 100); bag.add('items:pistol'); bag.equip('items:pistol');
if (bag.spend('items:coin', 30)) bag.add('items:tea');

const status = new statusSystem({ effects: lookup('status_effect') });
engine.registerSystem('status', status);            // its afterPhysics steps it with the game
status.apply('hero', 'status:rush');                // {speed: ×1.2} for its seconds
const speed = status.value('hero', 'speed', 70);    // 84 while it holds
engine.saves.section('hero.bag', { capture: () => bag.state(), check: s => bag.check(s), restore: s => bag.restore(s), reset: () => bag.restore(null) });
```

| Call | What it does |
| --- | --- |
| `bag.add(id, n)` / `remove` / `spend` / `count` / `has` / `room` / `entries({category})` | Counts within each item's `stack` (null: no limit) |
| `bag.equip(id)` / `unequip(slot)` / `equipped(slot)` | One held item per slot, the slot its record names |
| `status.apply(holder, id)` / `clear` / `has` / `active` | Effects by holder id, with `refresh`, `extend`, `stack` or `ignore` on a second application |
| `status.value(holder, property, base)` | A property with every modifier applied |
| `state` / `check` / `restore` on both | For a save |

References: [Inventory README](basement/inventory/README.md), [Status README](basement/status/README.md).

---

## Lobby (LV1)

The game loop. It owns time and runs every system in order each tick: input, UI, before physics, physics, after physics, camera, then render.

### The clock and pausing

`engine.lobby` is the game loop, and `engine.lobby.clock` its clock: a fixed step, with frames drawn between steps. The engine's own loop calls (`loadLevel`, `start`, `pause`, …) are the loop's.

A slow frame owes the world several steps, and paying them all makes the next frame slower still. The clock stops a frame's steps once they have taken `STEP_BUDGET_MS` of real time (24 ms by default; `new gameEngine({clock: {STEP_BUDGET_MS}})`, 0 for none) or `MAX_STEPS` of them (6), and drops the rest of the backlog: a machine too slow for the world runs the game a little slower for a moment instead of falling ever further behind.

Rigs out of sight rest. Each step the loop hands the rigs the camera's view, grown by 160 world units (`basement.rigs.setView`), and a rig whose body stands outside it (by more than the `reach` it was made with, 0 by default, for one much wider than its body) is not animated that step: its clips, fades and IK wait while its body walks or drives on as before, and back in sight it carries on. A humanoid resting out of sight lets its planted feet go and plants them again once it is back. A rig with root motion or a physical chain always animates. `new gameEngine({animation: {rest_unseen: false}})` animates every rig wherever it is; `{margin}` sets how far past the view rigs keep moving. `{detail: {radius, zoom}}`: while the camera's zoom is at or under `zoom`, a rig farther than `radius` world units from the middle of the view is plain (`rigs.isPlain`): its hair, hems and other physical chains, and cloth it owns, rest carried whole while its clips play on. Such a rig is also posed only every fourth step, and a humanoid on it does not plant its feet. Use it with `look.pose_picture`'s `near` and `zoom`, so the figures that lose their simulation are the ones drawn as sprites.

`engine.pause(reason)` pauses for a named reason and returns that reason's own `resume`. The game runs again only when every reason is released, so a menu and a lost window focus can both pause without fighting.

```js
const resume = engine.pause('menu');
// later
resume();
```

`engine.slowTime(scale, {seconds, ramp_in, ramp_out})` is slow motion: the game runs at `scale` (0.05 to 1) of its speed, eased in over `ramp_in` real seconds, held for `seconds` (forever by default), then eased back out over `ramp_out` on an S-curve. The steps stay the same length of game time and are spaced further apart in real time, so everything slows together and still draws smoothly between steps. Real seconds count only while the game is not paused. Each `slot` (default `main`) keeps its own slow motion, so a finisher's beat and a held breath do not undo each other, and the game runs at the slowest of them; a new slow motion in a slot takes over from the one there, from where it is. It returns `end(ramp_out)`, which eases back from wherever it is (`end(0)`: at once). `engine.time_scale` is how fast the game runs now.

```js
const end = engine.slowTime(.25, { seconds: 2.2, ramp_in: .15, ramp_out: .6 });   // a finisher's beat
end(.25);                                                                       // cut short
```

`engine.setStepRate(rate)` is how many steps a second the game is simulated in, 20 to 120 (60 unless changed; `engine.step_rate` reads it). Nothing changes speed: at 30 a step is twice as long and there are half as many, still drawn smoothly between, so the game costs less to run, while hits, turns and searches answer up to a thirtieth of a second later instead of a sixtieth. Call it between steps, from a menu; it holds from the next step, and a save made at one rate loads at any other. A mechanic takes the `seconds` it is handed and never counts steps as time.

```js
engine.setStepRate(30);    // half the steps, each twice as long
```

### The world's clock: time of day

`engine.time` (also `engine.lobby.time`, and `context.lobby.time` in hooks) is the world's clock, a Basement `worldClock` (`basement/timers`) that the loop steps after physics each fixed step, so it pauses and speeds up with the game. It is a calendar clock after the Python `timeSystem` in `docs/engine-reference/`: it moves `speed` game seconds a second of play and carries seconds into minutes, hours, days, months (with their lengths and leap years as data) and years. The day is cut into phases as data; each starts at a time of day and says how dark it is (`dark`, 0 day to 1 the full night) and may name colours (a sky, a sun), and both blend into the next phase's across it.

```js
const engine = new gameEngine({ asset_library, time: registry.getResource('time:city_clock') });
engine.time.text();            // "23:00"
engine.time.phase.name;        // "night"; also .from, .to, .progress, .next
engine.time.darkness;          // 1
engine.time.color('sky');      // "#020204"
engine.time.on('phase', ({ name, previous }) => { /* lamps on at dusk */ });
engine.time.setTime({ time: '06:30' }); engine.time.setSpeed(60);
```

| Call | What it does |
|---|---|
| `time.configure(record)` | Takes a clock record (`world_clock`: `{start: {year, month, day, time}, speed, months, leap, separator, phases: [{name, from, dark, colors}], windows}`) and sets the clock to its start |
| `time.year`, `month`, `month_name`, `day`, `hour`, `minute`, `second`, `time_of_day` | The date and time now (`time_of_day` in seconds into the day) |
| `time.text({seconds})` / `time.date()` | "HH:MM" (or "HH:MM:SS") with the record's separator; "month.day.year" |
| `time.setTime({year, month, day, time})` or `({hour, minute, second})` | Sets it; minutes and seconds past 59 and hours past 23 carry over |
| `time.setSpeed(k)` / `time.speed` | Game seconds a second of play (0 stops the clock) |
| `time.phase` / `time.is(name)` | The phase now `{name, from, to, progress, dark, colors, next}` |
| `time.within(name)` / `time.windows()` | Whether a window holds now: the record's `windows: {name: [[from, to], ...]}`, named spans of the day (`rush_hour`, `street_lights`; one ending before it starts runs past midnight) |
| `time.darkness` / `time.color(name)` | How dark it is now (0 to 1) and a phase colour now, both blended across the phase |
| `time.on('hour' or 'day' or 'phase' or 'window', fn)` | Told of each new hour, day and phase, and each window opening or closing (`{name, on}`), as the clock passes them (in order, however fast it runs); returns the call that stops it |
| `time.state()` / `time.restore(state)` | The clock as plain data for a save, and back |
| `time.pass(game_seconds)` | Lets that much of the world's time go by at once, whatever the speed (a night slept through): the date carries, and every hour, day, phase and window passed is told. Returns the game seconds moved |
| `time.updateState(seconds)` | Moves it on (only the loop calls this) |

A clock with no phases is always 'day' and never dark. A map with `switches: {day_night: true}` lays its night from the clock (see [Map levels](#map-levels)), and its `day: {effects}` at one less the darkness: a look for daylight that goes out as the night's comes in.

### The world's weather

`engine.weather` (also `lobby.weather`, `context.lobby.weather`) is the world's weather, a Basement `worldWeather` (`basement/weather`) stepped with the game after physics, after the Python 2.0 script's states (CLEAR, RAINING, SNOWING) and intensities (LIGHT, NORMAL, HEAVY, HELLISH). Both are open: a record names its own states and intensities. A state lists the particle systems it brings, as a map's `particles` do; an intensity is a scale on their birth rates. Changing the weather fades the old state out and the new one in, and the intensity across, over `fade` seconds of play.

```js
const engine = new gameEngine({ asset_library, weather: registry.getResource('weather:city_weather') });
engine.weather.set('snow', 'heavy');            // fades over the record's `fade` seconds
engine.weather.set('clear', 'normal', { fade: 0 });
engine.weather.amount('rain');                 // how much rain now: its share times the intensity's scale
engine.weather.on('change', ({ state, intensity, previous }) => { /* sounds */ });
engine.weather.cover('snow');                  // how much snow has settled, 0 to 1
```

| Call | What it does |
|---|---|
| `weather.configure(record)` | Takes a weather record (`world_weather`: `{states: {name: {particles: [{system, area, at, margin}], sound?, cover?: {build, fade, tops?, above?, wet?}}}, intensities: {name: scale}, start: {state, intensity}, fade}`) and starts its `start` weather at once |
| `weather.state`, `weather.intensity`, `weather.changing` | The weather it is (or is turning into), and whether it is still fading |
| `weather.set(state, intensity, {fade})` | Changes it; tells the `change` listeners |
| `weather.amount(state)` / `weather.amounts()` | How much of a state there is now (0 while it is another; its intensity's scale when it is fully in) |
| `weather.on('change', fn)` | Told of each change; returns the call that stops it |
| `weather.cover(state)` / `weather.covers()` | How much a state has left on the world (0 to 1), and what drawing reads of every cover: `{cover: {state: amount}, tops: {state: {cover, above}}}` |
| `weather.setCover(state, amount)` | Sets a state's cover at once (a story beat that opens on a snowed-in city, a test) |
| `weather.save()` / `weather.restore(saved)` | The weather as plain data, with its covers, and back at once |

The intensities default to the Python's four: `light` .35, `normal` 1, `heavy` 1.8, `hellish` 3. A map with `switches: {weather: true}` makes every state's particle systems on entry and sets their rates from the weather after each step (see [Map levels](#map-levels)), and draws what the weather has left.

**Outdoor rooms.** On an indoor map a room of `type: 'outdoor'` (a veranda, a courtyard) takes the weather's falling particles with no switch: seen from indoors they fall on it alone, and from out there on everything in view, the roof included. What the weather leaves lies on its floors as on a street's: a floor step whose `material` has `covers` (beside its own `fill`) takes snow, a damp sheen or puddles; and as wet as the ground is (`engine.weather.wetness()`, from each state's `cover.wet`), a light that says `reflect` (0..1) shimmers in the floor at its foot (`wetShine`). A map with the `weather` switch does the same in its streets, for its lamps and for every glowing step or panel whose `emits` says `reflect` (signs, shop windows).

**Rooms she is not in.** A map of several rooms dims the ones the first focus is not in, less as the doors between open, and from an outdoor room lays a roof over the building, coming in and going as she steps through the door. `room_look` in the map (`{veil, away, spill, feather, rate, roof: {fill, rim, edge, ...} | null, roof_rate, peek}`, or `false`) changes it. Reference: [Rendering README](basement/rendering/README.md), *Rooms unseen*.

**What the weather sounds like.** A state's `sound` is `{hum, level?, open?, drift?: {every: [s, s], level, open}, drops?: [{sound, rate, scatter?}], indoors?}`: a `hum` held while the state lasts, louder and brighter the more there is of it and drifting a little so it never sounds looped, and single sounds landing at chance moments round the listener, `rate` a second at the normal intensity. A map with the `weather` switch plays it, and so does an outdoor room of any map. **Indoors** the same state plays its `indoors` instead, a sound of the same fields with `far` (0..1, its share away from the glass) and `reach` (world units from a window over which it rises to all of it), its `drops` landing on the glass: heard through the map's windows (`mapGlass(definition, {rooms, source})`: every facade panel with `drops`), louder and clearer near one, through the doors as far as they stand open, and on the map's `audio.roof` (0..1) anywhere under it. A door open to the sky lets the outside in. `new weatherSound(audio, readWeatherSound(sound)).updateState(seconds, {amount, at, share, panes})` plays one by hand (`heardThrough(glass, at, {far, reach, openness})` gives `share` and `panes`). Reference: [Weather README](basement/weather/README.md).

**What the weather leaves.** A state with a `cover` leaves something on the world while it lasts: snow settling, puddles gathering. Its cover builds from none toward as much of the state as there is (1 at the normal intensity, less in light weather) over `build` seconds of play, faster as it falls harder, and goes again over `fade` seconds once the state is gone. Which surfaces take it is data on their materials: `covers: ['weather:snow_ground']` names `weather_cover` resources, each `{state, stages: [{material, from, to, replaces?, whole?}]}`, a list of materials laid over the surface in turn as the cover grows (a dusting, then drifts, then a whole white). A stage that `replaces` hides the stages before it once fully shown, and a `whole` one hides the surface too, so neither is drawn. The state's `cover.tops` names the cover laid over the top of every walled part standing over `above` world units (50 by default: roofs, ledges, trees, car roofs, not kerbs). The render system draws them from `drawLooks({weather: weather.covers()})` (see the rendering README), in 16 steps, so a still picture is painted again only when its cover reaches a new step.

### Levels

A level is a `gameLevel` subclass. It holds content and policy; it never owns the world or the clock.

| Hook | What it does |
|---|---|
| `async prepare({ assets }, options)` | Loads what the level needs. The only hook that may be asynchronous |
| `enter(context, prepared)` / `leave(context)` | Builds and tears down the level |
| `beforePhysics(context, seconds)` / `afterPhysics(context, seconds)` | Runs each tick |
| `afterSteps(context, steps)` | Once a frame, after its steps |
| `lookOptions(context, blend)` | Options the loop hands `render.drawLooks` this frame (a map level gives its covers, weather and glass) |
| `render(context, blend, frame)` | Draws each frame |
| `disposePrepared(prepared)` | Frees what `prepare` loaded |

### Map levels

`mapLevel` is a level that loads a map: give it a map definition and it builds the map, streams it, places travellers and exposes its exits. A map's `wall_look.values` are its walls' colours by day and `night_values` once dark, mixed by the clock (a window's sky). What was moved on a map (a car driven to another street, a pushed bin) stands where it was left on the next visit: leaving keeps the map's region memory for the world, and the next visit builds from it (`new mapInstance(..., {memory})`). With `switches: {light_grid: true}` in the map it also keeps the map's light grid (`level.light_grid`): glowing art lights its surroundings, baked per region and re-baked round moving emitters within a budget after physics. Draw it with `createLightLayerParts({..., grids: level.light_grid.grids(view)})`, add `level.light_grid.liveLights({view})` to the live lights (the optional world bounds keep any light whose radius reaches the view, including from outside), and read `level.light_grid.sample(x, y)` for reflections. With `switches: {traffic: true, walkers: true}` and an `agents` record it brings its streets to life (`level.agents`, see [the Basement's agents](basement/agents/README.md); `level.agents.release(entity)` hands one over, such as a car the player takes off the street, out of the traffic and never removed by it): cars and people on foot on the map's street network (`streetNetwork`), kept round the first focus, each car setting `turning_left` or `turning_right` from a little before each turn on its way to the turn's end (`routeTurns`, the record's `settings.indicate`), the junctions' lights cycling, and with the record's `settings.looks` their heads, stop bars and walk strips drawn on the ground (`level.makeStreetLook(context, template, pose)` makes each; a level overrides it). A map's `height_view: {eye, lean = 1}` sets the camera's height view on entry (`renderSystem.setHeightView`; how high the eye stands over the ground in world units, and how far walls lean from it) and clears it on leaving: a low eye (a few hundred) shows tall facades, a high one keeps the view near flat. A map's `night` record is kept as `level.night` for whoever draws the frame (`drawNight` with the night's tint, scale and glare), its `particles: [{system, area: 'view' | [x, y, w, h], at, margin = 96}]` are made on entry as `level.particles` (a `system` is a record or a `particle_system` resource id; `area: 'view'` keeps the births over the camera's view, `margin` past it, after each step) and drawn by `render.drawParticles`, and `level.setNight(context, on)` puts the night's `effects` on the frame (`render.setEffects`) or takes them off. `level.night_scale` (0 to 1, 1 by default) thins the dark it draws: a game's sight (night vision) lowers it; the night's frame effects stay. `level.setLookScale(context, amount)` (0 to 1, read as `level.look_scale`) says how much of the map's own look is laid (its `grade`, its `day` and `night` effects): a sight with a look of its own eases it out from under that look, so nothing is cut to black or white before the sight's effects see it. With `switches: {day_night: true}` the world's clock says when: after each step the night is on while `engine.time.darkness` is above nothing and laid at that darkness (`drawNight({amount})`), so a dusk deepens into the night and a dawn lifts it; a clock with no phases leaves `setNight` to the game. With `switches: {lighting: true}` (a lamp-lit interior) the night is on from entry at full strength without the clock (its `night`, or the engine's `NIGHT` when it gives none), every lamp with `shadows: 'static'` or `'dynamic'` is stopped by the walls (`render.setLightShadows`), and the map's rooms thin the dark: an indoor room to its `fill` while its `lights_off` flag is unset, an outdoor one (a veranda) to the clock's darkness (`nightAreas`). Each of the clock's windows also turns the light group of its name on while it holds and off when not, in the render system and the light grid: street lamps with `light_group: 'street_lights'` light from 18:00 to 07:00 in the game's clock, so the last of the dawn's dark is unlit. With `switches: {weather: true}` the map takes the world's weather: every state's particle systems are made on entry (with the map's own `particles`) and after each step each is born at its own rate times `engine.weather.amount(state)`, so rain thins out as snow comes in, and what the weather has left (its covers) is drawn: its `lookOptions` adds `weather: engine.weather.covers()`. After each step each exit's `occupied` property is set while one of `level.exitFocuses(context)` (by default every active character; a game overrides it for the player) stands in it, which is what a marker's active look follows. A map's `night.wall_light` (0 to 1, 0 by default) lets its lamps light the walls and doors that face them: each lamp puts that share of its light back on the faces turned toward it, within its reach, centred at its own height, so a floor lamp warms the foot of a wall and a lamp at head height lights more of it (the apartment's is 0.6). The loop draws the rest itself: a level's `lookOptions(context, blend)` is what its `drawLooks` gets (`{covers: night.covers}` while the night is on, with `faces: true` when its `wall_light` is over 0), and `mapLevel.render` draws the night (tint, scale, glare, the light grid) and then the particles. Leaving the map takes them off and removes its particle systems. A map's `views` are windows onto other maps (`readMapView`; the Basement views README): the street below an apartment's veranda is a stretch of the city itself, built from the city's own data in a world of its own as the level enters, its looks drawn within `level.viewBudget(context)` ms a frame after that, then drawn as one picture under the map's looks, sliding with the camera by its `parallax`, the other map's cars driving its streets; at night its lamps and cars light the dark and its lit windows shine. A level whose map has views gives `viewDefinition(context, map_id)` (`{definition, map_options}` of that map, as `mapDefinition` gives its own). A drawn view is kept for later visits. A map's `audio` section (`readMapAudio`) is its sound: after each step the listener is the first map focus, the reverb is its room's (`audio.rooms[room].reverb`) or the map's, the music is `musicMix` of its tracks (an `area` track rises as you come up to it; from outside a track's `room` it is heard through the doors, quieter and darker), every sound placed in another room is muffled by how shut the way between is (`rooms.exposure`), and every `footstep_l` and `footstep_r` animation marker plays the floor's sound (its `floors` areas, then the room's `floor`, then the map's) and the walker's shoes (`shoes` property, else the table's `shoe`) from the map's `footsteps` table, as loud as `level.footstepVolume(context, entity)` says (its `step_volume`, 1 by default). Leaving stops the music and the reverb.

`level.setLook(context, { day, night, dark })` tunes a map's look while it runs: `day` and `night` are fields laid over its own records, `dark` shows it as at that darkness whatever the clock says; `level.setLook(context)` puts its own look back.

A map light or a prop's `light` may say `animation` (the map builder's `declaredLight`): `flicker`, `pulse` and `stutter` follow the seconds played; `beat` (a kick on every beat), `show` (one cell of a light show round a `centre`, a new pattern of ripple, wave, checker or pinwheel every `bar` beats), `sweep` (a beam, `length` and `width`, turning `swing` either way) and `orbit` (circling its place, a mirror ball's speck) follow the music's beat, and any of them may walk `colors`. The loop hands `drawLooks` the seconds played and `audio.musicBeat()` (`renderSystem.setLightClock`), so lights and anything else that reads `musicBeat()` keep the same beat; with no music with a bpm playing each light counts its own `bpm` (120) on the seconds played. `animateLight(animation, {position, clock})` gives one light at a moment (see the rendering README).

| Member | What it does |
|---|---|
| `mapDefinition({ assets }, options)` | Returns the map's definition (override this) |
| `getExits()` / `exitAt(body)` | The map's exits, or the one a body stands in; an exit whose trigger data gives `arrive: [x, y]` (or `[x, y, angle]`) lands its travellers there on its target, for a map with no exit back to the one left; its `through` lists the doors it leads out by; its `also` (`{target, label, arrive?, unit?}`) is a second way it leads, for the game to offer beside the first |
| `map.askDoor(id, open = true)` / `map.doorOpenness(id)` | Opens or shuts a door whose kind `opens` when `'asked'` (a lift), and how far open a sliding door stands, 0 to 1 |
| `mapFocuses(context)` | What the map streams round |

### Travel

`travelSystem` moves the player and companions through an exit to another map: `await travel.travel(target)`, which defaults to the exit the player stands in. `{arrive}` after it gives the landing pose when the player has walked out of the exit since. It is a system: register it with `engine.registerSystem`. `travel.onExitChanged(fn)` tells a prompt which exit the player stands in (null on stepping off, or leaving the map). An arriving party steps out of the exit leading back, away from whatever stands behind it: in from a map edge, or out of a door into the street. An exit with an `arrive` pose in its trigger data lands the party there instead (`loadLevel(id, {arrival: {from, at: {position, rotation}}})`).

---

## Directory (LV2)

The data layer, through `engine.directory`. It defines what each kind of data looks like, keeps the registry where everything is found by id, and loads library files. It has no behaviour.

| Call | What it does |
|---|---|
| `directory.assets` | This engine's registry |
| `assets.registerLibrary(library)` | Adds a library of templates and resources |
| `assets.getTemplate(id)` / `assets.getResource(id)` / `assets.listTemplates()` | Finds data by id |
| `extends` on a resource, `{use: <part id>, ...}` anywhere in a record | What records share, written once: a resource extends another like a template; a `part` resource stands in for any object that `use`s it, under that object's own fields (see the [Directory README](directory/README.md#registry-assetlibrary)) |
| `directory.validateMapLayout(layout)`, `validatePropCatalog`, `validateSkeleton`, `validateDrawing`, `validateMaterial`, … | Checks data against its structure (a library is checked when it is registered). `validateGarment`, `validateBody`, `validateBodyBuild`, `validateCarry`, `validateScreen`, `validateItem`, `validateStatusEffect`, `scenesOf`, `filmGrainOf` and `baseGradeOf` are not on the jack: import them from `engine/directory/index.mjs` |
| `directory.resolvePlacement`, `resolveLayout`, `resolvePropLook` | Turns layout data into what the map builder reads |
| a `body` / `body_build` resource | A humanoid's proportions (`{ shoulder, shoulder_back, chest, hip_width, leg, thigh, … }`, checked by `validateBody`) and a build that changes them (`{ width, depth, head, scale }`, `validateBodyBuild`); made with `new humanoid(physics, {body, build})` |
| a `garment` resource | Something a humanoid wears: `{ slot, components, values?, chain?, cloth?, hides? }`, its parts standing in for the body's of the same names and the parts it `hides` left out while it is worn (a hood hides the hair's `crown`) (checked by `validateGarment`), put on with `humanoid.wear(id, {values})`; a `cloth` (points around the body, edges, anchors) trails behind it, drawn by steps with `mesh`; a cloth with `joint` rides that joint (loose hair on the head) and may `wiggle` and `fall` |
| a `carry` resource | How a person carries what it holds: places on the body (`{hands, spots, reach, reach_time, draw_time}`), a strike's lower-body clip suffix, a shot's `kick` clip and the walk's `sway` clip (checked by `validateCarry`); used by the Penthouse `carrier` |
| a `world_clock` resource | The world's clock as data (checked by `readWorldClock`), handed to `new gameEngine({time})` or `engine.time.configure` |
| a `world_weather` resource | The world's weather as data (checked by `readWorldWeather`, its inline particle systems too), handed to `new gameEngine({weather})` or `engine.weather.configure` |

Reference: [Directory README](directory/README.md).

---

## Penthouse (LV3)

Prefabs built only from the levels below. `engine.penthouse` holds `createObject`, `objectPacket` and `humanoid`; import `carrier` and `bodyValues` from `engine/penthouse/index.mjs`.

| Prefab | What it is |
|---|---|
| `createObject(elements, record, at, overrides)` | Any object from a catalog record (see [Objects](#objects)); `engine.createObject` is the same with level lifetime |
| `objectPacket(assets, record, at, overrides)` | The entity packet a record makes, without making it. A record placed again with the same fields (pose and `data` aside) shares the frozen look, parts and bounds worked out the first time |
| `humanoid` | `releaseFeet()` releases the current ground contacts before an external pose takes over. The next locomotion update can plant the feet again. A procedural humanoid with a rig, IK and physical arms, its body made of components on the rig's joints. Its shape is a `body` and a `body_build` (`new humanoid(physics, {body, build})`, `body`; `bodyValues(body, build)` gives the values its drawing reads, among them the torso's outline and its banded and padded versions for tops, and the pelvis's grown for skirts, and the legs' radii under a long gown). It wears garments: `wear(garment, {values})`, `takeOff(slot)`, `wearing`, and `setLook(values)` for its own colours. It turns round at its own pace: `setMovement(v, {face_movement: true, turn_speed: person.turn_speed})`, its shoulders leading the turn and its arms swinging out to the side when it steps sideways, its stride, arm swing and twist growing with its speed, and standing still it can stand in a stance, its feet stepping into it (`stand(clip)`, `stance`); it performs a whole-body clip over its own layers, feet free, on a clock the caller can set each step (`perform(clip, {fade, speed, time})`, `stopPerforming({fade})`, `performance`: a dance kept on a beat); `walk_clip` names the clip it walks in, whose clock a game's own layer can keep step with (see the [Penthouse README](penthouse/README.md#humanoid)) |
| `carrier` | A humanoid's hands and what they carry: `new carrier(physics, person, {kit})` with a `carry` resource. `equip(items, handling)` puts things on the body at the handling's `holster` place (`handling`: `{holster, hold_clip, aim_clip?, hold_fade?, aim_fade?, stance?, brace_clip?, kick?, sway?}`), `draw()` / `stow()` take them into the hands and back (`stage`, `ready`, `inHand`), `aim(on)` picks the aim or hold clip, the legs stand in its `stance` while in hand; `strike(clip, {fade, ease})` plays a strike with its lower body, `fired()` kicks by the handling's `kick`, `brace(weight)` leans into its `brace_clip`, carried at the ready it swings with the walk; `striking`, `attacking`; `update(seconds, {turn})` each step after the world; `unequip()`, `clear()`. When to draw, strike or fire is the game's call (see the [Penthouse README](penthouse/README.md#carrier)) |

### Objects

One call makes anything: `engine.createObject(record, at)`. A record is a template in a library (or an inline record), and its fields switch its parts on. Nothing in the call knows which record it is.

| Field | What it switches on |
|---|---|
| `kind` | What it is to physics: `prop`, `static`, `character`, `vehicle`, `trigger`, … |
| `assets.drawing` | Its look: a drawing resource, drawn every frame |
| `look` | `{values, scale, layer, depth, visible, halo, opacity}`, kept as the object's `look` property |
| `bounds` | Collision bounds fitted from the drawing's solid steps: `circle`, `box`, `capsule`, `hull`, or `parts`: a box round each component's layer, so a building collides as its wings and the lamps before it, not one box over its forecourt (the `engine:building` default) |
| `collision_shape` | An exact shape; it always wins over `bounds` |
| `assets.material` | A material whose `surface` sets the body's friction and restitution |
| `components` | The parts it is made of, with layers at their own heights (see [Components](#components)); `bounds` fits every solid layer |
| `scale`, `mass_scales` | Its size against the record (a number or `[x, y, height]`), and whether mass follows it (`'area'`, `'volume'` or false) (see [Scale](#scale)) |
| `data` | Its starting properties |

```js
engine.directory.assets.registerLibrary({
  library_id: 'yard',
  resources: {
    lamp: { kind: 'drawing', steps: [
      { shape: 'glow', radius: 60, color: '$light' },
      { shape: 'circle', radius: 10, material: 'brass', solid: true },
      { shape: 'rectangle', x: -2, y: 10, width: 4, height: 30, material: 'brass', solid: true }] },
    brass: { kind: 'material', fill: '#b5a642', stroke: '#5a4f1c', surface: { friction: 0.3 } }
  },
  templates: {
    lamp: { kind: 'prop', assets: { drawing: 'lamp', material: 'brass' },
            look: { values: { light: '#ffd27f' }, layer: 2 }, bounds: 'circle', data: { on: true } }
  }
});
// In a level's enter(context), or with { lifetime: 'session' } outside one:
const lamp = context.engine.createObject('yard:lamp', [100, 50]);   // drawn every frame; its hitbox fits the head and post, not the glow
```

A drawing step is solid when it says `solid: true`; when no step says so, every shape but glows, ground shadows, text and lines is. Bounds are fitted once, from the drawing at rest, so an animation never changes the hitbox.

Reference: [Penthouse README](penthouse/README.md).
