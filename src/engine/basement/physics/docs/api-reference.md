# API reference — 0.3.0

All methods below exist in the independent package. Their **baseline behavior** and the features still proposed are separated in [status](status.md). Exported implementation classes identify concerns; create registered components through `physicsSystem` factories, not by constructing a second controller for a body.

## Types and constants

`physicsSystem`, `physicsBody`, `collisionShape`, `collisionDetector`, `contactSolver`, `spatialGrid`, `physicsConstraint`, `constraintSolver`, `characterMotor`, `vehicleMotor`, `pathMotor`, `projectileMotor`, `particlePhysics`, `trafficController`, `motionController`, `gameEntity`, `gameElements`, `EMPTY_DATA_SOURCE`, `isDataSource`, `KINDS`, `MOTORS`, `awarenessMatrix`.

`BODY_GROUP`: `STATIC=1`, `CHARACTER=2`, `VEHICLE=4`, `PROP=8`, `PROJECTILE=16`, `SENSOR=32`, `ALL=2147483647`. Combine bits with `|`; user-defined bits are allowed through bit 30. `QUERY_GROUP.ALL` has the same value. `PHYSICS_TYPES` lists `static`, `rigid`, `kinematic`, `character`, `no_collision`.

Vectors are `[x, y]`; rotations are scalar radians. A body reference accepts a `physicsBody`, a `gameEntity`, a motor exposing `.body`, or, on world methods, a numeric body ID. References cannot cross worlds. Spatial reference points can also be vectors.

## physicsSystem

Constructor options:

| Keyword | Default | Meaning |
|---|---|---|
| `cell_size` | `128` | Positive shared-index cell width. |
| `fixed_step` | `1/60` | Default seconds per `updateState`. |
| `gravity` | `[0,0]` | World acceleration for movable bodies: `[x,y]` across the ground, or `[x,y,z]` where z pulls up (+) or down (−), e.g. `[0,0,-490]` for 9.8 m/s² at 50 units a metre. Kept as three numbers in `config.gravity`. Each body's `gravity_scale` multiplies it. |
| `floor` | `0` | The elevation things fall to when nothing else is under them, or `null` for no floor. |
| `solver_iterations` | `6` | Maximum contact/joint iterations, integer 1–32. |
| `sleep_speed`, `sleep_delay` | `0.05`, `0.5` | Automatic sleeping threshold and seconds. |
| `asset_library` | `EMPTY_DATA_SOURCE` | The world's data source: any object with `resolveTemplate()` and `getResource()`, normally the Directory's registry (`engine/directory/registry.mjs`). Not part of numerical world config. |

`config` is frozen; `spatial_grid` and `elements` are non-replaceable references; `simulation_tick` is read-only. `elements` is the world's `gameElements` owner.

| Method | Returns / contract |
|---|---|
| `createBody(body_packet)` | Registered `physicsBody`. |
| `createEntity(entity_packet)` | A registered `gameEntity`; its `kind` (`character`, `vehicle`, `projectile`, `prop`, …) presets the body and switches on its `motor` and `awareness`. |
| `fetchBody(body_id)` | Handle, or `null`. Pending event-created bodies appear next step. |
| `updateBody(body, changes)` | Handle. Validates and atomically replaces changed configuration/state fields. Unknown changes throw. |
| `activateBody(body)`, `deactivateBody(body)` | Handle. Inactive bodies leave simulation and index. |
| `removeBody(body)` | Removes body, spatial membership and attached constraints. Old handle requests throw after removal. |
| `setFixedStep(seconds)` | Makes every step from here on that long (≤0.1), between steps; returns the world. `config.fixed_step` reads it. A save loads whatever its `fixed_step` was. |
| `simulation_seconds` | Seconds the world has run; it goes on unbroken when the step's length changes. |
| `updateState(step_seconds = fixed_step)` | Statistics. One step, positive seconds ≤0.1; not reentrant. |
| `clearWorld()` | Removes bodies, joints, metadata and particles; retains event subscriptions and world config. |
| `getStatistics()` | Cumulative step, pair, narrow-phase and index counters; current body/joint counts. |
| `on(event_name, handler)` | Unsubscribe function. See event packets below. |
| `savePhysicsState()` | Detached, JSON-compatible versioned snapshot between steps. Rejects pending commands. |
| `loadPhysicsState(state_packet)` | Validates in a disposable world before replacing current state. Construct destination with saved config. |

## Body packet

| Keyword | Default / values |
|---|---|
| `name`, `owner_id`, `tags` | `""`, `null`, `[]`; metadata. Projectile `owner_id` identifies an owner **body ID** to ignore. |
| `position`, `rotation` | `[0,0]`, `0`; body centre and orientation. |
| `physics_type` | `rigid` for a generic body/vehicle/projectile; `character` for characters. |
| `linear_velocity`, `angular_velocity` | `[0,0]`, `0`; units/s and radians/s. |
| `mass` | `1`, strictly positive and finite. Static/kinematic effective inverse mass is zero. |
| `friction`, `restitution` | Nonnegative friction defaults to `0` for characters and `0.5` for other bodies. Restitution defaults to `0` and ranges from 0 to 1. |
| `linear_damping`, `angular_damping` | `0`, `0`; nonnegative exponential decay rates per second. |
| `collision_group`, `collision_mask`, `query_mask` | Default role group, `BODY_GROUP.ALL`, `BODY_GROUP.ALL`. |
| `height_span` | `null` (every height) or `[base, top]` above the ground in world units. Two bodies touch only when their spans overlap, as well as their masks allowing it: a shot at 1.5 m passes over a 1 m wall, a car under a bridge deck. An entity made of components gets the span its solid layers fill unless the packet gives one, and keeps following them as they change. |
| `elevation` | `0`. The z of the body's base above the ground, in world units: its `height_span` counts up from here, so a body on a roof or a second floor meets only what is up there. An attached body ignores its own and stands where its mount holds it (its parent's elevation, plus the rig anchor's height, plus the mount's `local_elevation`); its state reports `world_elevation`. When it detaches it keeps standing at its parent's elevation, or, under falling gravity, drops from where it was held at its holder's vertical speed. The elevation is live: it rises and falls with `vertical_velocity`. |
| `vertical_velocity` | `0`. Up (+) or down (−) speed in world units a second. Gravity's z changes it; a body that can be stopped (rigid, character, no-collision, not scripted) lands on the highest thing under it that it was above: the `floor`, or the top of a solid with a `height_span` it can collide with whose footprint it covers. Then it is `grounded` (in its state) and stops; a `bodyLanded` event reports a real fall. What stands on something wakes and looks again when that is moved, changed or removed. Two solids that only touch ends do not meet, so a box on a crate is not pushed off it. |
| `gravity_scale` | `1`. How much of the world's gravity pulls this body: `0` floats, `2` falls twice as fast. |
| `passable` | `false`. A passable body is no obstacle to navigation: paths are planned through it, and a walker pushes it aside on the way (a hinged door's leaf). It still collides. |
| `ghost`, `continuous_collision`, `sleep_enabled`, `active` | `false`, `true`, `true`, `true`. A continuous body that meets something partway through a step stops there and keeps the rest of its step along the surface (move and slide: only the part heading into it is lost, held to half the body's narrowest width), so walking along a wall made of many pieces never catches on a seam. |
| `blocks_light` | `null`: blocks light when a visibility query's groups include it (static bodies by default). `true` always blocks (a door leaf, a big prop), `false` never (glass). Ghosts never block. |
| `axis_lock` | `{ x:false, y:false, rotation:false }`. Character contacts do not impart spin, independently of heading control. |
| `render_shape`, `light_shape` | Optional independent shape packets; absent values fall back to collision bounds. All extents use the same index. |
| `contact_priority` | `0`; higher-priority movable bodies make lower-priority movable bodies yield. Static scenery always remains immovable. |
| `collision_exclusions` | `[]`; body IDs excluded symmetrically from physical contact and body clearance/impact queries. |
| `collision_shape` | `{ shape_type:'circle', radius:1 }`. |

Shape packets may include `local_position:[0,0]` and `local_rotation:0`:

- `circle`: `radius > 0`.
- `box`: `dimensions:[full_width, full_height]`, both positive; rotates with body.
- `polygon`: `points:[[x,y], ...]`, strictly convex, ordered, nonintersecting.
- `capsule`: `points:[endpoint_a, endpoint_b]`, positive `radius`.
- `segment`: two distinct `points`, optional `radius=0`. Zero-width segments use numerical thickness internally.
- `compound`: nonempty `children:[shape_packet, ...]` with child-local transforms.

There is one authoritative mass, transform and filter set. There are no `collisionMask`, `vx`, `body.mass` mirrors to keep synchronized.

## physicsBody

Properties: immutable `body_id`; frozen-copy `position`, `linear_velocity`; read-only `rotation`, `angular_velocity`.

| Method | Meaning |
|---|---|
| `getState(result = {})` | Detached full body snapshot; supplied object is populated and returned. |
| `getRenderState(blend, result = {})` | Interpolated `position`, `rotation`, `body_id`; blend in 0–1. |
| `setPosition(position, options = {})`, `setRotation(angle, options = {})` | Explicit placement. `placement_mode:'exact'` default, or `'clear'`; `preserve_velocity:false` default. Occupied clear placement emits `movementBlocked`. |
| `setLinearVelocity(velocity, {space='world'})`, `setAngularVelocity(value)`, `setVerticalVelocity(value)` | Command motion; locks and static type are enforced. A vertical speed lifts it off what it stands on (a jump, a toss). |
| `applyForce(force, {space='world',world_point})`, `applyTorque(torque)` | Accumulate for the next step; a force at a point also produces torque. |
| `applyImpulse(impulse, {space='world',world_point})`, `applyAngularImpulse(value)` | Mass/inertia-aware instantaneous velocity change, respecting locks. |
| `applyImpact({source_body,strength,world_point})` | Momentum impulse away from source; calculates direction, mass response and torque inside engine. Physical masks and ghosts apply. |
| `stopMovement()` | Clears velocity, angular velocity and accumulated force/torque. A motor can resume its current intention next step. |
| `wakeBody()`, `sleepBody()` | Wake or suspend motion; new motion requests wake the body. |

Body mutators return the handle. Commands from event callbacks are queued, so a return is not a promise that state has already changed. Explicit placement can reposition locked/static bodies; locks govern physical motion and correction.

## Character interface

`characterMotor` exposes these methods, reached on an entity as `character.motor`; body access is `character.body`.

| Method | Meaning / result |
|---|---|
| `setMovement(direction, options={})` | Input vector of magnitude ≤1, normalized if larger. Options: `speed`, `space:'world'|'local'`, `face_movement`, `turn_speed` (rad/s: with `face_movement`, how fast it turns toward the way it moves; omitted, at once), `personal_space`, `avoid_groups`. |
| `setRotation(angle, options={})` | Explicit facing placement; preserves velocity by default. |
| `moveTo(position, options={})` | Engine pathfinding and arrival; options: `speed`, `arrival_distance`, `direct`, plus path-search options. |
| `followTarget(target, options={})` | Replans toward a moving target. |
| `fleeTarget(target, options={})` | Moves away until `safety_distance` (default 200). |
| `lookAtTarget(target, {turn_speed=12})` | Engine-calculated facing, radians/s. Respects rotational lock. |
| `teleportToward(target, {stop_distance=0,min_distance=0,...options}={})` | Resolve a target-relative landing, require a clear swept path and checked placement; return the motor or null. Mounted sources and insufficient travel reject. |
| `dashTo(position, options={})` | Direct swept motion, speed defaults to 3× max speed. |
| `teleportTo(position, options={})` | Clear endpoint search by default; exact placement if requested. Returns controller or `null`. |
| `setPace(share)` | The share of every asked speed it moves at (1: all), until set again: something that slows it, whoever steers. |
| `stopMovement()`, `cancelMovement()` | Stop intention and motion (a knock still being carried goes on); or cancel intention and brake naturally. |
| `knock(velocity)`, `getKnock()` | A knock (a hit's shove): `velocity` (units/s) the body is carried along beside its own walking, easing off by `knock_damping` a second (default 6.3, classic's 0.9 a tick), added up to `knock_max_speed` (default 2400); a wall or other stop that takes the carried speed off ends it, and under 6 units/s it stops. Its own steering never brakes it away. `getKnock()` is the velocity still to carry. The damage system knocks a character it shoves (`push` over its mass). |
| `getMovementState(result={})` | `{ mode, has_path, speed }`. |

Character `movement` defaults: `max_speed:180`, `acceleration:900`, `braking:1200`, `arrival_distance:2`, `knock_damping:6.3`, `knock_max_speed:2400`. Acceleration/braking are units/s². Most character commands return the controller. `followTarget` and `fleeTarget` accept a body/element or fixed vector. Removing a movement target cancels the intention and emits `movementBlocked` with `missing_target`; removing a facing target cancels facing.

## Vehicle/path interface

A vehicle's `motor` is a `vehicleMotor`:

`assembleVehicle(vehicle_template)` configures the engine motor. Defaults are `max_speed:300`, `reverse_speed:90`, `acceleration:100`, `braking:240`, `wheel_base:40`, `max_steering:0.6` radians, `steering_rate:2` radians/s, `lateral_grip:12` per second, `drag:0.1` per second.

`accelerateVehicle(amount=1)`, `brakeVehicle(amount=1)`, `reverseVehicle(amount=1)`, `setHandbrake(amount)` take 0–1; `steerVehicle(amount)` takes −1–1. `realignSteering()` requests centred steering. Inputs persist until changed. Manual input cancels the current autonomous path. `stopVehicle()` requests braking; `parkVehicle()` also clears motion immediately. These return the controller.

`followPath(path, options={})` accepts `{points:[...]}` or a point array. `driveTo(position, options={})` asks the engine to find a route; returns controller or `null`. Options include `speed`, `following_distance` (4 default), `arrival_distance` (3 default). The engine calculates forward clearance and braking: the road ahead is swept every step while anything is on it, and every other step while it is clear (a car reacts within one step, as a driver would). Only what lies ahead holds it up: a body the sweep meets square to its heading or behind (brushing its side, as a turning car's flank passes someone on a kerb corner) is passed, not waited for. The car steers for a point ahead along the path (0.6 s at its speed, never under two wheel bases) past its place on the current leg, so it keeps to the line through a bend and comes back onto it after one. `getSpeed()` returns signed longitudinal speed; `getVehicleState(result={})` includes body state, steering and path status. `pathMotor` implements `followPath` and `driveTo` as an engine component. The car steers by the arc that runs from the way it faces through a point ahead on its path (0.6 s at its speed, a wheel base at least), so it drives a bend itself rather than inside it.

## Queries and awareness

Queries return fresh arrays/objects unless a `results` array or `result` object is provided. Empty lists are `[]`, a missing single result is `null`.

Filter options: `include_groups=ALL`, `exclude_groups=0`, `query_bit=ALL`, `ignore_body` (one body/element or an array), `include_ghosts=true`, `at_height` (a height the hit must reach: a ray at 1.5 m passes under nothing lower) or `height_span` (`[base, top]` it must overlap), `max_results`, `sort_by:'distance'|'none'`. Casts always order by impact fraction unless `'none'` is specified. Physical body-clearance requests additionally use reciprocal collision masks.

| Method | Packet/result |
|---|---|
| `peruseNearbyEntities(reference, options={}, results=[])` | `near_range:400` default, centre-distance filter. Hits contain `body`, `body_id`, `distance`, `direction`. Self is ignored by default. |
| `findNearestEntity(reference, options={})` | Nearest hit or `null`. |
| `raycast({from,to,...filters}, result={})` | Nearest thin-cast contact or `null`. |
| `getVisibilityPolygon({origin,radius,resolution=64,include_moving=true,...filters})` | `{origin,radius,points}`: what a point light reaches, every ray stopped at the first blocking body (by `blocks_light`, else static by default; ghosts never block; a body holding the origin does not block it). Points run by angle; extra rays at each edge end keep shadow edges exact. One sweep round the light over the edges facing it in reach, joined end to end: the cost grows with the edges near the light. `include_moving:false` leaves out bodies that are not static. Filters include `at_height`: a lamp at 3 m (`at_height: 150`) shines over a wall that does not reach it. |
| `getLightRevision({origin,radius})` | The newest change of a light blocker within the reach (change counters per cell: a blocker counts up the cells it left and entered whenever it moves, changes or goes). Keep it with a polygon; the polygon is stale once it moves on. |
| `shapeCast({collision_shape,from,to,from_rotation=0,to_rotation=from_rotation,...filters}, results=[])` | Contacts with `fraction`, `distance`, `normal`, `world_point`, `penetration_depth`, `body`, `body_id`. |
| `overlapShape({collision_shape,position,rotation=0,...filters}, results=[])` | Exact overlap contacts. |
| `isPlacementClear(body_or_shape, position, options={})` | Boolean. Touching counts as occupied within tolerance. |
| `findClearPlacement({body OR collision_shape,from?,to,min_distance=0,max_attempts=64,...filters}, result={})` | Endpoint-first bounded search; `{position,fraction,distance}` or `null`. Can cross solids, always validates returned endpoint. |
| `findPath(packet, result?)` | Same as `navigation.findPath`: clearance-field A* with string pulling, path reuse and partial goals. `{points,length,partial,visited_nodes,...}` or `null`. See [navigation](navigation.md). |
| `getPathClearance({body OR collision_shape,from,to,...filters}, result={})` | `{clear,distance,fraction,hit}`. |
| `predictCollision({body_a,body_b,seconds=1}, result={})` | Geometric constant-velocity prediction or `null`, including `seconds` to impact. This does not forecast future AI decisions. |

`character.awareness` is an `awarenessMatrix`: `analyzeSurroundings(options={})` sets options and returns current nearby hits; `getNearbyEntities(results=[])`, `getNearestObstacle()` and `getMovementClearance(packet,result={})` always query live engine state. The latter requires `to`; it supplies the character body and current `from`.

## Constraints, furniture and hit volumes

`createConstraint(packet)` returns a `physicsConstraint`, whose `constraint_id` is immutable and `getState()` returns configuration and applied impulse. Required: `body_a`; optional `body_b` (otherwise world anchor). `constraint_type` is `distance` (default), `spring`, `hinge`, `attachment`, `drag` or `slider`.

A hinge and an attachment pin their anchors together on both axes at once, removing the relative velocity at the pin, so a body hinged at one end turns about that end. Keywords: `local_anchor_a`, `local_anchor_b`, `world_target` default `[0,0]`; `rest_length:0`; `stiffness:30`; `damping:4` (distance, spring and drag joints); `target_rotation:0`; `min_rotation:-π`, `max_rotation:π`; `motor_speed:0`; `max_torque:0`; `spring_stiffness:0`, `spring_damping:0` (hinge only: an angular acceleration toward `target_rotation`, `-stiffness·error − damping·relative_spin`, independent of inertia); `break_impulse:null`. Hinge limits describe A relative to B/world. The maximum torque limits the hinge motor, not corrective constraint impulses. This is an iterative constraint model, not a full articulated-body solver.

Any constraint takes `one_way` (default `false`). A one-way constraint corrects only `body_a`: body B leads and never receives its impulses or position corrections, as if it were infinitely heavy. A cosmetic attachment that must not disturb its carrier uses it. A `distance` constraint with `slack: true` is a rope: it pulls when stretched past its `rest_length` and never pushes.

`setConstraintTarget(constraint,world_target)`, `setConstraintMotor(constraint,changes)`, `removeConstraint(constraint)` update/remove a joint. `beginDrag(body,packet={})` creates a drag constraint; `setDragTarget(constraint,position)`, `rotateDraggedBody(constraint,angle)`, `endDrag(constraint)` provide furniture requests. The rotation request is an explicit placement and can request an overlapping orientation; query clearance before accepting an interaction that must remain clear.

`createHitVolume(packet)` returns a registered `trigger`-kind entity with a ghost kinematic body; `sweepHitVolume(body,to,options={},results=[])` accepts the entity/body and queries its swept shape; `removeHitVolume(body)` removes it. Gameplay selects whom a melee hit damages; it does not calculate segment/capsule intersections.

## Projectiles

`createEntity({kind: 'projectile', ...packet})` accepts body keywords plus `direction:[1,0]` or `target` (point/body), `speed:600`, `lifetime:3`, `owner_id:null`, `penetration_count:0`, `penetration_loss:0` (0–1), `impact_strength:0` (momentum). The engine ignores the owner body, orders impacts, suppresses repeat hits and applies the shared impulse operation. `penetration_count` counts additional solid hits allowed after the first; ghosts do not consume it. `impact_scale` is multiplied by `1-penetration_loss` after a penetrated solid.

The returned entity's `motor` is a `projectileMotor`, with `launchProjectile(direction,{speed?,target?})`, `redirectProjectile(direction,{speed?,target?,owner_id?})`, `removeProjectile()`. Its `.body` is the controller's body. The world also forwards `launchProjectile(projectile,direction,options)`, `redirectProjectile(projectile,direction,options)`, `removeProjectile(projectile)`. Redirecting clears prior hit tracking. Lifetime motion is truncated to the remaining seconds; spent bodies and entities are removed at the next command boundary. Game damage is selected in the event handler, using the returned impact scale if appropriate.

Named `impact_profile` and general `response_profile` presets are **proposed**, not accepted settings in this baseline. Use the concrete `impact_strength`, material and motor keywords above.

## Particles and chains

`createParticlePool({capacity=256,...body_keywords (an `elevation` and `height_span` stand a particle at a height),lifetime=1,radius=0.5,collide=false})` returns a pool ID. `emitParticles(pool_id,{count=1,...overrides})` returns spawned body IDs up to capacity. Noncolliding particles still move, but generate no contacts. `getParticleState(pool_id,results=[])` returns body states plus `remaining`; `clearParticles(pool_id)` removes all its particles.

### Particle systems

A particle system is data: a record says where particles are born, how they move, how long they live and what happens when they reach the ground, and physics steps them every step with the rest of the world (so they pause and slow with the game clock). `PARTICLE_SYSTEM` holds the fields and their defaults; `readParticleSystem(record, where)` checks one and fills it in (unknown fields are refused, `kind` is allowed so a library resource can be passed as it is).

| Field | Default | Meaning |
| --- | --- | --- |
| `capacity` | 2000 | Most particles alive at once; births past it wait. |
| `rate`, `density` | 0, 0 | Births a second, plus `density` per 100 x 100 world units of `area` a second. |
| `area` | null | `[x, y, w, h]` where births land; without one they start at `at` within `radius`. |
| `at`, `radius` | [0, 0], 0 | The point births start from (a burst, a fountain) and how far around it. |
| `height` | [0, 0] | Birth elevation range. |
| `velocity` | [[0,0],[0,0],[0,0]] | Birth ranges for x, y and z speed (z is up). |
| `gravity`, `wind`, `drag` | [0,0,0], [0,0], 0 | Acceleration in x, y, z; a steady drift in x, y; the share of speed lost a second. |
| `life` | [1, 1] | Seconds a particle lives, a range. |
| `land` | `'die'` | At the ground (elevation 0, or a roof in collide mode): `die`, `stop`, `bounce` (keeps `bounce` of its fall speed) or `none` (falls on through). |
| `on_land` | null | `{system, count}`: each landing bursts `count` particles of another system (a record, or a `particle_system` resource id) where it landed, made once per maker. |
| `full` | `'skip'` | What a birth does once `capacity` are alive: `skip` (none is born) or `oldest` (the oldest gives way, so the newest always appears: spent brass lying about). |
| `collide` | false | Off: packed arrays, no bodies, cheap enough for thousands. On: each particle is a real body in `BODY_GROUP.PARTICLE` that hits world bodies but not other particles, and lands on what is under it (a roof, a table) by its height span. |
| `seed` | 0 | The same seed and steps give the same particles. |
| `look` | null | Not read by physics: how rendering draws it (`readParticleLook` in rendering). A system without one is not drawn. |

The world's methods:

| Method | Does |
| --- | --- |
| `createParticleSystem(record \| resource_id, {area, at})` | Makes a system and returns its id. An id string is read from the world's `asset_library` (kind `particle_system`). `area` and `at` override the record's. |
| `setParticleArea(system, area)` | Moves where births land, `[x, y, w, h]`, or null for `at` (a map's rain follows the camera's view this way). |
| `setParticleRate(system, {rate, density})` | Changes how many are born. |
| `burstParticles(system, count, {at, height, turn, carry})` | Births `count` at once, at `at` (a hit's sparks, a splash). `turn` (radians) turns the record's velocity across the ground, so its ranges can be in a mover's own frame (x ahead, y across), and `carry` ([vx, vy]) is added to it: a tyre's spray thrown back from a moving car. |
| `removeParticleSystem(system)` | Removes it, its particles, and the systems its `on_land` made. |
| `readParticleSystems()` | Each system as `{id, source, look, wind, top, count, x, y, z, px, py, pz, vx, vy, vz, age, life}`: arrays of positions now and a step ago, speeds, ages and lives, the first `count` live. This is what rendering's `drawParticles` reads. |

Cost: in plain mode a step costs about 0.2 ms for 1,000 particles; collide mode pays a body each.

`createChain({points,anchors=[0],mass=1,damping=3,radius=0.2,stiffness=20})` returns a chain ID. Each point is a body; neighbouring points have distance constraints; anchor indices are immovable. `setChainAnchors(chain_id,positions)` takes one position per configured anchor. `getChainState(chain_id,results=[])` returns body states; `removeChain(chain_id)` removes all chain joints/bodies. Chains do not collide with world geometry in this baseline. They are a reusable chain primitive for future hair/cloth adapters, not a migrated wardrobe renderer.

## Shared spatial service and backend classes

`registerSpatialInstance(instance_id,bounds,data={})`, `updateSpatialInstance(instance_id,bounds)`, `removeSpatialInstance(instance_id)` maintain nonphysical records in the same grid. Bounds are `{left,right,top,bottom}`. `spatial_grid.queryBounds(bounds,results=[],select)`, `queryRadius(position,radius,results=[],select)`, `querySegment(from,to,results=[],select)`, `querySweep({from,to,radius},results=[],select)` return conservative body handles/metadata records. Exact physical queries belong to `physicsSystem`.

Each cell keeps its entries in buckets by group, sorted once when an entry is registered: a body under its `collision_group` (a body with group 0 is *loose*), and what is not a body (a navigation lane, a spatial instance) under the *instance* bucket. A move only shuffles an entry between cells; a change of `collision_group` re-sorts it. `select` is `{groups=0, skip=0, loose=false, instances=false}` and names only what the query wants: a grouped bucket is walked when its group meets `groups` and misses `skip`, the loose bucket when `loose`, the instance bucket when `instances`. Leaving `select` out walks every bucket. The world's own queries select from their filters (`include_groups`, `exclude_groups`, spatial entities), so a search for cars never walks the walls, lamps or road lanes in the same cells.

Engine-internal grid operations: `registerInstance(id,bounds,value,group=null)` (a collision group, or null for what is not a body), `updateInstance(id,bounds,group?)` (a new group re-sorts the entry), `removeInstance`, `collectCandidatePairs(instances,results,accepts,select)`, `clear`. `exportInstances()` returns detached bounds with live immutable body handles/metadata references and each entry's `group` (null for an instance) for tools/render inspection/save; it is not a per-frame culling API. `getStatistics()` returns counters, including `cells` (nonempty cells on both levels), `coarse_instances` (entries on the coarse level for large bounds) and `bucket_skips` (buckets a selection left unwalked). Client systems must not mutate world-owned membership directly or instantiate replacement grids.

`collisionShape(packet).packet` is an immutable validated definition. `collisionDetector.contact(shape_a,pose_a,shape_b,pose_b)`, `separation(...)`, `sweep(shape_a,from_a,to_a,shape_b,from_b,to_b=from_b)` perform geometry. Poses have `position`, `rotation`; contact normal points A→B. `contactSolver.resolve` and `constraintSolver.solve` accept internal records and are called only by the world. They are exported for engine development, not game callbacks.

## Events

`contactBegin`, `contactStay`, `contactEnd`: `{body_a,body_b,world_point,normal,penetration_depth,relative_velocity,normal_impulse,tangent_impulse,sensor_only,simulation_tick}`. Bodies are ordered by ascending ID and normals point A→B.

`bodyLanded`: `{body,entity,speed,on_body,on_entity,simulation_tick}` when a falling body comes to rest; `on_body` is what it landed on, or null for the floor.

`projectileHit`: `{projectile,body,target_body,world_point,normal,fraction,impact_scale,sensor_only,simulation_tick}`. Its normal points projectile→target. `destinationReached`: `{body,position,simulation_tick}`. `movementBlocked`: `{body,reason,simulation_tick}`. `constraintBroken`: `{constraint_id,body_a,body_b,impulse,simulation_tick}`.

Event packets and vector fields are immutable. Handle references permit requests, committed next step. An end event can refer to a removed body's immutable identity; do not assume `getState()` still succeeds. All listeners run even if one throws; `updateState` then throws an `AggregateError`. `on` returns an unsubscribe function.

## gameEntity and gameElements

The [entity design](entities.md) defines the lifecycle and the kinds. Every game element is one `gameEntity`; there are no subclasses, and constructing one throws. Construction registers its body and identity automatically. A concrete game entity is never a wrapper adopted around an existing game object/body.

`gameEntity(elements, packet={})` can be constructed directly with an owner, but `elements.createEntity` is the preferred route. Packet fields include `kind` (a kind from `KINDS` or `defineKind`, default `entity`), `motor` (`character`, `vehicle`, `projectile` or `null`; default from the kind), `awareness` (boolean; default from the kind), `template` (qualified template ID), `name`, `tags`, `assets` (slot→qualified resource ID), `data` (declared gameplay state), and the body/motor keywords above. The kind's body defaults come first, then the template, then the packet. `KINDS` is the frozen table of built-in presets and `MOTORS` the motor names.

Entity properties are read-only: `entity_id`, `body_id` (same root identity), `kind`, `template_id`, `name`, `tags`, `assets`, `body`, `motor` (the motor part, or `null`), `awareness` (an awareness part, or `null`), `registered`, `pending`, `destroyed`, `active`, `position`, `rotation`, `linear_velocity`, `angular_velocity`, `mass`, `physics_type`, `collision_shape`, `collision_group`, `collision_mask`, `query_mask`, `axis_lock`, `ghost`. Physical getters read the engine body, not entity copies. `data` is a non-replaceable property whose object contains mutable, serializable gameplay state. Physical fields cannot be shadowed. Legacy per-axis aliases throw instead of accepting shadow writes. Motor calls go through `entity.motor`.

| Entity method | Contract |
|---|---|
| `activate()`, `deactivate()`, `destroy()` | Lifecycle requests; return the entity. Destroy is idempotent and cleans body/joints/scoped subscriptions/registry. |
| `updateBody(changes)`, `setPosition(position,options)`, `setRotation(angle,options)` | Engine requests; return entity. With a character motor, `setRotation` uses the motor's facing behaviour described above. |
| `getState(result={})` | Detached entity metadata/data plus body state; destroyed entity has `body:null`. |
| `getRenderState(blend,result={})` | Delegates to authoritative body's render state. |
| `getAsset(slot)` | Immutable resource definition from the owning library. Missing slot throws. |
| `setAsset(slot,resource_id)` | Validates and updates a resource binding, never edits a shared template. |
| `on(event_name,handler)` | Entity-scoped subscription, handler's `this` is the entity; returns unsubscribe and cleans on destroy. |
| `createConstraint(packet={})` | Creates an engine constraint with this entity as `body_a`. |
| `get(key,fallback)`, `has(key)`, `set(key,value)` | Properties: read and write the entity's `data` by key. `set` returns the entity, deletes the key when `value` is `undefined`, ignores a write of the same value, and emits `propertyChanged` `{body,entity,key,value,previous}` on the next step. Keys are non-empty strings other than `__proto__`, `constructor`, `prototype`. |
| `moveTo(x,y,options)` or `moveTo([x,y],options)`, `rotateTo(angle,options)` | Readable names for `setPosition` and `setRotation`; return the entity. |
| `toWorld([x,y])`, `toLocal([x,y])` | Convert a point between the entity's frame (position plus rotation) and the world. |
| `distanceTo(target)`, `directionTo(target)` | Distance and unit direction to a point or anything with a `position`; the direction to its own position is `[0,0]`. |
| `attach(child,{at=[0,0],rotation=0,elevation=0,combine_mass=false,rig_anchor=null})` | Parents a child entity or body at a local offset (and `elevation` above this one's base; a rig anchor adds the anchor's height) through `attachBody`; returns the parent. |
| `elevation`, `world_elevation`, `setElevation(z)` | Read-only z of its own base, and where its base is in the world (its parent's elevation plus the anchor's height while attached); `setElevation` raises or lowers it and returns the entity. |
| `tween(property, to, options)`, `stopTween(property?)` | Eases one of its values over time (`physics.tweens.start` on it; see tweenSystem) and returns the tween's id; `stopTween` stops its tweens or the one on `property`. |
| `vertical_velocity`, `grounded`, `setVerticalVelocity(vz)` | How fast it rises or falls, and whether it rests on the floor or on something under it; `setVerticalVelocity` sends it up or down (a jump) and returns the entity. Gravity's z brings it back down. |
| `detach(child=null,{exit_points,inherit_velocity})` | With no child, detaches this entity from its parent; with a child, detaches that child and throws if it is not attached here. Exits at its current local offset unless `exit_points` are given. Returns `true` when it left and `false` when it had no parent or no exit was clear. |
| `parent`, `children` | Read-only: the parent entity or `null`, and the attached child entities. |
| `components`, `getComponent(name)`, `hasComponent(name)` | Its parts, as live `entityComponent` views in order; a missing name gives `null`. |
| `addComponent(packet)`, `removeComponent(name)` | Adds a component (a new name; returns its view) or removes one (`true` when it was there). |
| `height` | Read-only: the highest top among its components times its height scale, 0 with none. |
| `scale`, `world_scale` | Read-only `[x, y, height]`: its own scale, and that times its parent's (what its body, look, components and rig are sized by). |
| `scaleTo(scale)`, `scaleBy(factor)` | Resizes it (a positive number, or `[x, y, height]`); returns the entity. Its collision, render and light shapes, height span, look, components and rig follow, and so do attached children, whose offsets stretch with it. Mass changes only under `mass_scales`. Emits `entityScaled` `{body, entity, scale, previous}` (world scales). |

### Scale

A packet or template may give `scale` (a positive number, or `[x, y, height]`; default 1) and `mass_scales` (`false`, the default, `'area'` to scale mass by x × y, or `'volume'` by x × y × height). The entity keeps its rest size, the shapes, mass and height span its record makes, and its body is always that times its world scale, so scaling back to 1 restores it exactly. A uniform scale keeps a shape's kind; a stretched circle, capsule or turned box becomes its convex polygon. An attached child's world scale is its own times its parent's; attaching takes the parent's, detaching returns to its own. A rig's world pose carries the scale (its root is scaled), so components on joints and IK follow, and its physical chains are rebuilt at the new size (same ids, bones as long as the scaled rig's, radii scaled). Saves keep the scale, the rest size and the switch.

### Components

An entity is made of components, kept as plain data in its `components` property (so they save, load and emit `propertyChanged` like any property). A packet or template may give `components: [...]`; each is `{name, at=[0,0], rotation=0, joint=null, layers}`. `at` and `rotation` place it from the entity's origin, or from the rig joint `joint` names when the entity has a rig. `layers` is one or more `{layer, height=0, thickness=0, steps | drawing, solid=true, visible=true, sides}`: an integer layer, its base `height` above the component's layer 0 and its `thickness`, in world units, and its shapes as drawing steps or a drawing resource id; `sides` is the paint its walls show when the render system leans heights. A layer with `sides` may carry a `facade`, the art on its walls, laid out as an architect would:

| Facade field | Contract |
|---|---|
| `storeys: {from = 0, height, count}` | The storeys up the layer: the first stands `from` above its base (a negative `from` counts down from its top), each `height` tall; `count` defaults to as many as fit. Without `height` the layer is one storey. |
| `bays: {width, margin = 0}` | Each wall (corner to corner; a curve carries on round) is cut into equal bays about `width` wide, `margin` kept clear at each end. |
| `panels: [{width, height, at = 0, fill, stroke, line_width = 1, bars = 0, bar_width = 1, bar_fill, lit = 0, lit_fill, emits, storeys, bays, spots, faces, steps, lit_steps, detail = 0, glint_travel = 0}]` | A window, spandrel or door in the middle of every bay of every storey, `at` above the storey's floor, `height` tall (the storey's rest without it). `bars` mullions across it; a share `lit` (0..1) of them painted `lit_fill` over the wall's shading; `storeys` limits it to those storeys (0 the lowest, -1 the top), `bays` to those bays along each wall (0 the first, -1 the last: a door in the middle bay), `spots` (`[[x, y], ...]`, in the thing's own frame, instead of `bays`) hangs one at each spot rather than in the bays: on the nearest wall its `faces` allow, centred at the spot's foot along it, and on every wall as near (a window midway through a thin wall shows on both its faces; a picture nearer one face hangs on that one alone; as a `"$look"` value it may be an empty list, so each look names its own: which windows are boarded), and `faces` to the walls facing those ways (some of `'north'`, `'south'`, `'east'`, `'west'`, in the thing's own frame before it is turned, south being +y: a shopfront on the front only). `emits` (`true` or `{strength, reach, color, height}`) makes its lit windows light what is round them through the light grid (one glow per bay, or per spot, at the mean height of its lit windows); `steps` is a drawing in the panel's frame (x across from its middle, y down from its top) laid on the wall instead of a box (a `text` step stays text: drawn as a text packet whose matrix lays the panel's frame on the face, so a sign's letters lean with the wall; it is exact on the facet the panel's middle stands on and is not bent round a corner), and `lit_steps` (with `steps`) the drawing of a lit one, drawn over the shading so it shines at night. With `detail` (px), a panel shorter than that on screen is drawn as the plain box (`fill`, `bars`, `lit_fill`, the same ones lit) when it has one, and left out when it has not: fine windows close up, cheap ones far off. Optional `glint_travel` sets the maximum sideways movement of highlight artwork as the viewing angle changes, in panel units (default 0). |
| `piers: [{width, from = 0, to = top, fill, edge, edge_width = 1, faces}]` | A pier at every bay's edge, `edge` its lit side; `faces` as a panel's. |
| `bands: [{from, to, fill, lit, faces}]` | A stripe along every wall (or the walls `faces` names: a shop's signboard fascia): a plinth, a string course, grooves. With `lit: true` it is drawn over the shading and shines at night (a neon line under a ledge). |
| `seed` | Picks a different set of lit windows. |

Heights are above the layer's base (a negative one counts down from its top); widths are along the wall; all are world units, so data writes them in units or as "1.2 m". Any field may be a `"$look"` value, read from the entity's look when it is drawn. A layer's `pulse: {period, low}` makes it swell and fade over `period` seconds of play down to `low` of its strength (with `on: [start, end]`, shares of the period, it blinks: full from start to end and `low` the rest), and `shown_when: "occupied"` (or `"!occupied"`) shows it only while that property of its entity is set (or not); a switched layer does not light the light grid. `slope: [across, down]` tilts a layer's top: it rises that far per unit along its own x and y from its height at the layer's origin (an awning on a south front falling toward the street is `[0, -0.5]`); a wide one (a house's roof) is drawn with every point of its outline at its own height, so two planes meet along a ridge, and with `cover: true` it holds the night over what is under it by its own outline. Solid layers are what fitted collision bounds take; every visible layer is drawn, lowest base first. `readComponent(packet)`, `readComponents(list)` and `readLayer(packet)` check and normalise them (unknown fields, repeated names or layers, and non-integer layers throw; lengths must already be world units, which the Directory gives when it loads "3 m"). `solidSpan(components)` is the `[base, top]` their solid layers fill (or null), which becomes the body's `height_span`. `componentSpan(component)` is `{base, top}` and `layersByHeight(components,{visible_only=true})` lists `[{component, layer, order}]` lowest first: by height, then layer, then list order.

| entityComponent member | Contract |
|---|---|
| `entity`, `name`, `at`, `rotation`, `joint`, `layers` | Read-only copies of its data. A view of a removed component throws on use. |
| `base`, `top` | Its lowest layer's base height, and its highest layer's base plus thickness. |
| `getLayer(layer)`, `hasLayer(layer)` | A copy of one layer, or `null`; whether it has it. |
| `moveTo(x,y)` or `moveTo([x,y])`, `rotateTo(angle)`, `setJoint(joint)` | Place it on the entity, or on a rig joint (`null` for the origin). |
| `setLayer(packet)`, `removeLayer(layer)` | Add or replace a layer by number; remove one (a component keeps at least one). |
| `setLayerVisible(layer,b)`, `setLayerSolid(layer,b)`, `setLayerHeight(layer,height,thickness)` | Change one layer. |
| `toEntity([x,y])` | A point in its own space in the entity's space. |

`physics.elements` is a `gameElements`. Its read-only `world` and `asset_library` identify its owner and definitions. It maps identities, not positions; there is no second spatial index. A world cannot have a second `gameElements` owner; use its existing `elements` service.

| gameElements method | Contract |
|---|---|
| `createEntity(packet={})` | Makes one `gameEntity` from its kind, template and packet. Failed construction rolls back its root and any entities made during it. |
| `defineKind(kind,{body={},motor=null,awareness=false})` | Adds a kind: body defaults, the motor it switches on and whether it is aware. No duplicates or unknown fields. Returns the owner. |
| `getKind(kind)`, `listKinds()` | A kind's frozen preset (unknown kinds throw), and every kind's name. |
| `fetchEntity(entity_id)` | Entity or `null`; pending/destroyed entities are absent. |
| `getEntityForBody(body)` | Official root entity or `null` for an anonymous mechanical body. |
| `getEntities({kind?,tag?,active?}={},results=[])` | Identity-registry enumeration for lifecycle/tools/save, not a spatial query. Inactive entities remain registered. The registry files each entity under its kind and each of its tags when it registers (and refiles tags when they change), so `kind` or `tag` walks only that list; both together walk the kind's list and keep those with the tag; with neither, every entity in registration order. |
| `peruseNearbyEntities(reference,options={},results=[])` | Shared-index nearby query including registered nonphysical entities; each hit contains `entity` and `body`. |
| `getStatistics()` | Entity and kind counts. |

Physical query hits also contain `entity` where a root is registered. World events additionally expose `entity`, `entity_a`, `entity_b`, `target_entity` as applicable. In `projectileHit`, `projectile` is the projectile entity. Snapshot format 2 saves the registry without replaying construction on load. Re-register custom classes/Directory libraries before load; reconnect gameplay subscriptions afterward. Anonymous physics bodies/particles remain low-level mechanics, not game-entity surrogates.

## Data source

The Basement does not own data. A world is handed a data source as `asset_library` and calls two methods on it:

| Method | Contract |
|---|---|
| `resolveTemplate(template_id,packet={})` | Detached copy of the packet resolved over its template, with resource bindings validated. With no ID the packet is used as it is. An unknown ID throws. |
| `getResource(resource_id)` | Immutable typed resource; an unknown ID throws. |

`isDataSource(source)` tells whether an object provides both. `EMPTY_DATA_SOURCE` is the source of a world given none: it has no templates and no resources. The engine's real data source is the Directory's registry, `assetLibrary` in `engine/directory/`, which the Basement never imports.
| `exportLibraries()` | Detached data definitions for inspection/sharing. |

Template `extends` names a parent (local within a library or qualified). Objects merge recursively; arrays replace. `assets` binds resource IDs, and resources require a `kind` plus their data/URL/descriptor fields. No library may contain executable factories or physics algorithms. The Directory loader resolves resource `source` paths against the existing game database. The engine performs no Directory imports or game-specific asset selection.

## Independent bounds and authored components

`getBodyBounds(body,{bounds_type='collision'})` returns current world bounds. `queryEntitiesInBounds({bounds,bounds_type='render',...filters},results=[])` returns `{body,body_id,entity,bounds}` hits from the shared index and then filters using the requested extent. `bounds_type` is `collision`, `render` or `light`. `containsPoint(body,position,{bounds_type='collision'})` performs an exact engine shape test, useful for terrain/regions. Rendering and lighting bounds never change physical shapes or contact radii. Physical broadphase pairs are filtered using physical swept bounds.

Entity packets/templates may include `constraints:[joint_packet,...]`. The engine creates those joints with the new entity as `body_a` and its spawn position as the default world anchor. Explicit `world_target` overrides that default. Body-to-body joints use `createConstraint` after both entities exist. `getBodyConstraints(body,results=[])` returns attached joint handles. Invalid components roll back the entity and its joints. Optional `motion:{motion_type:'move'|'orbit',...keywords_below}` starts an engine motion during construction. Saved entities restore existing joints/motions without replaying these declarations.

`slider` adds `local_axis:[1,0]` (B's frame, or world frame without B), `min_translation:0`, `max_translation:100`, `motor_speed:0` units/s and `max_force:0`. It holds the perpendicular rail and relative `target_rotation`, constrains travel and drives along the rail using common mass/inertia/lock rules. Limits are not controlled by the motor force cap. `break_impulse` uses the ordinary joint lifecycle. `setConstraintMotor` changes speed, force or limits.

## Two-axle vehicles

`vehicle_template.tyre_model` is `bicycle` (default) or `two_axle`. Two-axle parameters are `front_grip:1`, `rear_grip:1`, `cornering_stiffness:12`, `max_lateral_acceleration:500`, `load_transfer:0.15`, `load_rate:5`. Front/rear tyre impulses act at separate axle points through the common body mass/inertia rules; steering does not assign a heading directly. Braking/throttle shift axle load and handbraking reduces rear grip. Handbrake and power: `handbrake_braking:1` (the share of `braking` a full handbrake brakes with), `handbrake_grip:0.2` (the share of the rear's grip, or of `lateral_grip` on the bicycle model, left while it is held), `power_oversteer:0` (two-axle: the share of the rear's grip spent by full throttle at full lock, so the tail can step out under power). `grip_lock:0` (either model): above 0, the wheel turns no further than this many times the angle that would turn the car at `max_lateral_acceleration` at its speed, `atan(max_lateral_acceleration × wheel_base / speed²)`, and never past `max_steering`; at low speed that is full lock, at speed a few degrees, so the front tyres don't scrub and the wheel comes back quickly when let go. 0 keeps full lock at any speed. `getVehicleState().steering` is the wheel's angle. This is a new model whose tuning must be evaluated in the game; it does not claim identical feel to the old per-tick model.

`vehicleMotor.setSurface({grip=1,wetness=0})` (a vehicle's `motor.setSurface`) accepts a nonnegative grip multiplier and wetness in 0–1. `getVehicleState` also returns detached `axles:{load,front_slip,rear_slip}` and `surface`. These values survive save/load. Effects can consume this telemetry instead of calculating tyre slip themselves.

## Navigation

Every world owns `physics.navigation`, a `navigationSystem` with two layers: a cached clearance `navigationField` for open-space travel by any radius, and a `roadNetwork` lane graph for vehicles. Methods: `navigate`, `findPath`, `findRoute`, `registerProfile`, `getProfile`, `agentRadius`, `configureField`, `invalidateRegion`, `getStatistics`. Field methods: `clearanceAtCell`, `clearanceAt`, `exactSegmentClearance`, `cellOf`, `cellCenter`, `chunk`, `chunkRevision`, `isObstacle`, `invalidateRegion`, `invalidateAll`, `getConfig`. Road methods: `addNode`, `addLane`, `removeLane`, `removeNode`, `setLaneOpen`, `getLane`, `getNode`, `snapToLane`, `findRoute`, `cruiseRoute`. The complete keyword reference, guarantees and measurements are in [navigation](navigation.md).

## trafficController

Every world owns `physics.traffic`, a `trafficController`; it owns route/signal/reservation data and no spatial index. Its methods are:

- `registerRoute(route_id,{points,speed_limit=180,stops=[],loop=false,lanes?})`: cache nonzero-length route segments; 2–4096 points. Loops must be authored closed. Stops contain `distance` along the route, `signal_id`, `conflict_id` and/or `walkway_id`, and `clearance_distance:20` after the line. A driver held at a stop stops with its nose (the front of its shape, not half its wheel base) `following_distance` before the line, and is committed to a crossing it holds once that nose can no longer stop before it. A driver admitted to a stop with a `conflict_id` also waits while a nearly still vehicle stands at its `clearance_distance` past the stop, so it never takes a crossing it cannot leave. A stop with a `conflict_id` may also have `clear:{area:[left,top,right,bottom]}` (it waits while someone is on that ground or about to be) and `joins:[{lane_id,from,to}]` (it comes out onto that stretch of a lane: it waits for a gap, and kept waiting is let in by a driver on it).
- A route may say which road-network lanes it runs along with `lanes`: `[{lane_id, from, to, length?, speed_limit?}]` in order, each the stretch of its lane the route covers (the `spans` of `navigation.findRoute`); `length` says how much of the route that takes when the way over it is the driver's own (a corner swung wide), else `to - from`. A span's `speed_limit` holds on it as well as the route's (the lower wins), and a driver slows for a slower span ahead in time, at half its braking, to have its nose there at that speed. Its drivers are then *on the lanes*: each step the controller files them under the lane they are on and how far along. A driver on the lanes slows for the one ahead of it on its own lanes (room to stop behind where that one could stop), reads the don't-block-the-box check from the lane past the stop, and makes no nearby search: it meets others on the lanes only at reserved crossings, walkers at walkways, and its forward clearance cast catches anything else in its lane. A driver off the lanes still predicts against the bodies near it. Not allowed on a loop.
- A stop with a `signal_id` may also give `box: [lane_id]` and `gap: {signal_id, box: [lane_id], oncoming: [{lane_id, length}]}`, for route lanes. On its own green a driver at that stop waits while another vehicle is filed on a lane in `box` (the turns that cross its own on the same green). On the green of `gap.signal_id` instead (its own still red) it may go in a gap: while no other vehicle is on a lane in `gap.box`, and none moving at 20 or more along a lane in `oncoming` would reach that lane's end (`length` along it) within 3 seconds. A driver that holds the stop's crossing, or is committed to it, is not held by either. With `takes: lane_id` (the turn past the line; needs a `conflict_id`) the first driver in its lane that is let in counts as on that turn from then on, for every `box` that lists it, and one kept at its line by its `box` alone for 3 seconds goes before others on it. A standing driver with its nose at the end of an `oncoming` lane also holds one in a gap when it goes next onto a lane in `gap.box`.
- A route's lane span may give `merges: [{lane_id, length, from, from_length, first}]`: another turn it runs together with (or across) from the lane beside, the lane that leads into it, and both lengths. The driver falls in behind a vehicle on either that is clear ahead; side by side the other goes first with `first: 1`, this one with `-1`, whichever is ahead with `0`. It may always come up to its own line. One with `first: 1` kept there 2 seconds goes ahead of the next that can still stop short of its own.
- `enterWalkway(walkway_id, body)` / `leaveWalkway(walkway_id, body_or_id)` / `getWalkway(walkway_id)`: a walkway (a crosswalk) holds who is on foot on it. A stop with a `walkway_id` holds a car before it while anyone is on it, or, where the stop gives `crosses: [from, to]` (the two ends of the stretch of the walkway its path and body cover), while anyone is on that stretch or heading for it and on it within 3 seconds (a walker nearly still along the walkway holds it wherever it is); those past the stretch, or walking away from it, let the car go. `walkwayBlocked(walkway_id, crosses?)` answers that for a stop. The hold lifts once the car can no longer stop before the line, unless the car can no longer stop before the line, and a crossing (`conflict_id`) is taken only when the walkways with stops inside its clearance do not hold the car. Bodies that leave the world drop off walkways; saves keep them. A driver past a stop line heeds the next stop on its route, and one let through a stop heeds the next too while it is within stopping reach: a light on the same line as the crosswalk before it is never passed unread.
- `getLaneOccupancy(lane_id)`: the drivers filed on a lane this step, nearest its start first, as `[{body_id, along, speed}]`.
- `releaseRoute(route_id)`: forgets a route that no driver follows, so one-trip routes do not pile up; returns false while a driver follows it or when it is unknown.
- `addVehicle(vehicle,{route_id,following_distance=8,prediction_seconds=2,arrival_distance=3})`: attach the existing official vehicle motor to an itinerary.
- `setSignal(signal_id,'stop'|'go')`: signal policy supplied by the game; uninitialized signals stop traffic.
- `getSpeedCap(body)`: engine-consumed cap; infinity for unattached vehicles.
- `traffic.holdVehicle(vehicle, seconds)`: its driver stops where it is that long (asked again, the longer of the two), then drives on; false when it is not in traffic.
- `getState(vehicle)`: detached driver configuration, progress, speed cap, completion state and `backing` (true while it backs off), or null.
- **Backing off.** A driver whose way is open but who has stood 1.5 seconds against another vehicle across its way backs straight off it, by 0.6 of its wheel base at 70 units a second, and tries again. Once back it stands 2.5 seconds so the other goes first. Each further try in one hold-up backs 0.4 of the wheel base more (1.8 at most), until it has driven 250 units on. It sweeps the way behind it first and keeps 12 units clear, never backs off a vehicle facing its own way (that is a queue), and never while the other one is backing. It is part of the driver's saved state.
- `removeVehicle(vehicle_or_body_id)`: release route ownership and crossing/passing reservations. Destroying a body and manual driving inputs also release them.
- `requestPassingRoute(vehicle,{route_id,reservation_id?,...driver_options})`: validate an authored alternative/merge itinerary through shape clearance queries and reserve its passing resource. Returns false when blocked; accepted event-time requests recheck when committed. This does not invent an overtaking lane or predict every future driver's decisions.

Traffic uses lane occupancy for drivers on the lanes, shared-index nearby-body prediction for the rest, path clearance and braking. Stops sharing `conflict_id` serialize their crossing, releasing after the authored clearance distance. Admission is deterministic in driver registration order. It is a conservative reservation model, not the current game's full signal timing/driver personality model. Save/load retains route cursors, signals and reservations.

Events: `trafficRouteCompleted`, `passingRouteAccepted`, `passingRouteBlocked`, each with `body`, `entity`, `route_id` and simulation tick.

## motionController

Every world owns `physics.motion`, a `motionController`:

- `moveBodyTo(body,{position,rotation?,duration,easing='linear'})`: engine-owned absolute timeline under any easing (see Easing below).
- `orbitBody(body,{center,angular_speed,rotate_body=false})`: engine-owned orbital position and optional rotation, suitable for ride parts and staged effects.
- `stopBodyMotion(body)`: stop this timeline and body velocity.
- `getMotionState(body)`: detached timeline/orbit state or null.

Bodies must be nonstatic. Scripts suspend the normal motor/force integration while active and request velocities through the ordinary integration/CCD/contact pipeline. Rigid/character bodies can be blocked; kinematic bodies act as prescribed moving geometry and cannot be stopped by a static body's impulse. Completion stops residual scripted velocity on the following step; normal motors then resume. `motionCompleted` reports `{body,entity,requested_position,simulation_tick}` when a timeline ends; the actual body can stop short if obstructed. Orbit/timeline state survives save/load. Game cutscenes should react to events and read body poses instead of calculating interpolation.

## Easing

`EASINGS` holds every named easing (`linear`, `smooth`, `ease_in`/`_out`/`_in_out`, `cubic_*`, `sine_*`, `back_in`, `back_out`, `elastic_out`, `bounce_in`, `bounce_out`), each from 0 at the start to 1 at the end (back and elastic overshoot). An easing in data is a name, a CSS-style cubic bezier `[x1, y1, x2, y2]`, or `{steps: n}` for n even jumps. `readEasing(value)` checks one and `ease(easing, t)` reads its progress at `t` in [0, 1]. Scripted motion and tweens share them.

## tweenSystem

Every world owns `physics.tweens`, which eases any value on an entity over time. Tweens run at the start of each fixed step (before anything moves), save and load with the world, and end quietly when their entity is destroyed.

- `start(entity, property, to, {duration=.5, from?, easing='smooth', delay=0, repeat=0, yoyo=false, angle=false})` eases `property` from its value now (or `from`) to `to` and returns the tween's id. `property` is `scale`, `elevation` (the live height, as a lift does), or a data key read down its objects, such as `look.values.shirt` or `glow`. `to` is a number, a list of numbers the same length as the value, or a colour (`#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb()`, `rgba()`; colours travel through their alpha too). `repeat` is the extra runs (-1 for ever), `yoyo` sends every other run back, and `angle` turns a number the short way round. A new tween on the same property replaces the old one. `position` and `rotation` are refused: move a body with `motion.moveBodyTo`, which travels through collisions.
- `stop(tween_id)` or `stop(entity, property?)` stops a tween, or an entity's tweens; each value stays where it got to.
- `getTween(tween_id)` is a copy of its state or null; `listTweens(entity)` the ids running on it.

`tweenFinished`: `{body, entity, tween_id, property, simulation_tick}` when a tween ends (one that repeats for ever never does).

## Cloth meshes

`particlePhysics` and the world expose `createCloth({points,edges,anchors=[],owner?,joint?,name?,mass=0.1,radius=0.2,damping=3,stiffness=30,wind=[0,0],settle=0,slack=false,collide=false,collision_mask?,wiggle?,fall?,rest?})`, returning a mesh ID. `name` lets the owner's cloth be found again (`findCloth(owner,name)` returns its ID or null; an owner carries one cloth of a name, and the name is saved with it). `settle` (per second squared, needs an owner) pulls each free vertex back toward where it lies on its owner at rest, like a spring, so a train fans out again behind someone who stops. `slack: true` makes every edge a thread that pulls when stretched and never pushes, so the cloth folds when its owner steps back onto it. Points are world coordinates without an owner, owner-local coordinates otherwise; edges are vertex-index pairs. Anchors follow the owner inside the engine. With `joint` (a joint of the owner's rig, needs an owner) the points are in that joint's frame instead, at its size when the cloth is made: anchors and the settled shape turn with the joint (hair riding the head), its pose read once a step. A settling cloth springs toward where its owner will stand after the step, so it does not hang a step behind someone walking. `wiggle: {force, rate=5, phase=0.9}` pushes each free vertex across the cloth's frame (its joint's +y, or its owner's) by `force` per unit mass times `sin(time·rate + vertex·phase)`, a wave down a strand numbered root to tip, so the cloth never settles (a demon dancer's tendrils). `fall: [x, y]` pulls every free vertex by that much per second squared in its owner's frame as it faces (+x forward; the world's without an owner), so a cloth nothing else holds up comes to lie that way: `[-900, 0]` lays hair down its owner's back whichever way the head turns. With a `settle` it rests between its rest shape and the fall, a weaker settle hanging nearer the fall. Keep `stiffness` near its default: a much stiffer thread (100 or more) overshoots in the solver's iterations and zigzags. Cloth particles use `BODY_GROUP.PARTICLE`; default masks prevent self-contact while optional world contacts use the common solver. Owner collision is excluded. Duplicate anchors/invalid edges fail before allocating bodies.

Resting: an owned cloth rests by default (`rest: {speed=1, delay=0.5, reach=10}`; `rest: false` keeps it always simulated; an unowned cloth cannot rest). After a step in which its owner, its anchors and its free vertices have all been slower than `speed` (units a second; a turn of the owner counts at `reach` units out) for `delay` seconds, with no wind and no wiggle, each vertex's place in its joint's (or owner's) frame is recorded and its bodies leave the step (inactive: no forces, no threads solved, no contacts, not indexed). While it rests, once a step its vertices are carried whole with that frame, their previous positions placed by the owner's previous pose so the render blend moves them with their owner (a teleported owner draws its cloth at the new place, never stretched across the jump), so it costs a few multiplications a vertex. It wakes, simulated again from where it lies, when its owner or anchors move faster than `speed` (a carry counts, a teleport too), when wind, new anchors or a new size reach it, or when a vertex is given a velocity (an impulse). A cloth whose owner's rig rests out of view (`rigs.setView`) rests at once, wind and wiggle included, and is carried whole while its owner walks; it wakes once back in view. A resting cloth is not pushed by other bodies. `isClothResting(cloth_id)` says whether it rests.

Put somewhere else: when its owner (or what its owner is mounted on) is placed 40 units or more away at once (`setPosition`, `moveTo`, `teleportTo`, or `updateBody` with a `position`), a cloth goes with it as it hangs, turned with it and at its velocity, and so do a rig's physical chains. A shorter hop is trailed like any step.

Plain cloth: a cloth that does not `collide`, in a world without vertical gravity, is kept as plain numbers (positions, previous positions, velocities, pins and its threads' lengths) rather than particle bodies and distance joints. It moves exactly as the bodies would (the same forces, damping, solver iterations, sleeping and resting), but it adds no bodies, constraints, movers or spatial-index entries, so its cost is a few multiplications a vertex a step. Nothing else can touch it, which is why only a cloth that never collides is kept this way. `getClothState` gives such a cloth's vertices without `body`.

`setClothAnchors(cloth_id,positions)` updates anchor-local/world points; `setClothWind(cloth_id,force)` supplies a force per free vertex. `getClothState(cloth_id,results=[],blend=null)` returns body states (with `blend`, where each vertex is drawn between the last two steps); `getClothPoints(cloth_id,blend=1,results=[])` returns just the vertices' positions as `[x, y]` pairs, drawn `blend` of the way from the last step's to this one's, with no state object built per vertex (what the renderer reads); `removeCloth(cloth_id)` removes mesh joints and particles. Removing its owner or a vertex removes the mesh at the command boundary. Lifecycle dependency maps store identities only. Cloths save/load with their owners and constraints. When the owner's entity is scaled (`scaleTo`), each cloth it carries is resized with it: its rest points, where its vertices lie round the owner, its threads' lengths and its particles' radius. This edge mesh supports authored garment/hair meshes: a Directory garment's `cloth` is one, and the renderer draws a step through its vertices (`mesh` on a step). Fitting and full wardrobe parity remain integration work.

## Flit clearance

`findClearPlacement` now unions occupied intervals from shared-index candidates, decomposing compound shapes into convex pieces and sweeping in both directions. It returns the furthest clear endpoint along a constant-orientation translation, with a numerical `clearance` skin (default 0.0001 units), or null. It can cross walls as a teleport; endpoint occupancy is checked again before returning. `min_distance` (default 0, finite and nonnegative) rejects destinations and clipped landings shorter than the requested minimum, inside the engine. `max_attempts`, when supplied, is validated for compatibility but no longer controls a fixed sample scan. This operation does not search through rotating placements. Sweep convergence limits still apply.


## Street-consumer additions

`gameEntity.physics_system` is a protected, read-only reference to its owning world. Game subclasses use it for engine requests; constructing/restoring an entity always establishes this ownership. Clients cannot replace it or adopt a legacy entity.

`predictMovementContacts({body,to?,speed?,seconds=1,...filters},results=[])` forecasts shape contacts along the body's current velocity, or a proposed path toward `to` at positive `speed`. Horizon is bounded to 0–10 seconds and clipped to proposed arrival. Hits contain `seconds` to contact, body/entity and contact geometry. Shared-grid candidates include approaching bodies outside the proposed corridor, using a cached world motion envelope; no private sensing index is created. Predictions assume constant velocities/angular velocities and do not forecast future control changes.

`characterMotor.suspendMovement(seconds)` (a character's `motor.suspendMovement`) temporarily suspends motor control while the normal engine force/damping/contact pipeline retains knockback. The suspension timer survives save/load. `evadeBody(threat,{distance=50,speed=2*max_speed,min_distance=4,teleport=false})` chooses and checks a perpendicular dodge inside the engine; it tries both sides and returns the motor or null. `teleport:true` performs an immediate checked evasion instead of installing a dash intent. Neither command asks game code to calculate a direction or displacement.

`trafficController.getSignal(signal_id)` returns the world signal state (`stop` if uninitialized). `getRouteStart(route_id)` returns an engine-calculated `{position,rotation}` for a registered route, suitable for entity creation. Contact events additionally expose `relative_speed`, computed by the shared collision pipeline so gameplay can apply damage thresholds without reconstructing velocity math.

Fixed-orientation circle/polygon and polygon/polygon sweeps now use direct translation intervals and rounded edge/vertex tests. This avoids advancement-budget stalls in pedestrian pathfinding near car corners. Rotating shapes retain conservative advancement.

The engine evaluates motors/forces for all movers, resolves existing contacts through the common solver before travel, then integrates and performs swept/discrete contacts and constraints. This preserves tangential motion at an existing contact instead of repeatedly clipping the entire step at t=0. Character personal-space steering uses a heading-relative passing side through the shared nearby query; authored waypoint clients can select `direct:true` to avoid redundant A* searches. Arrival includes the engine's numerical tolerance so a walker cannot stall a fraction above its destination threshold.


## Authored path geometry

`pathGeometry` is a stateless engine utility for authoring/topology queries, with no spatial index. `pointOnPath(points,distance,{end_clearance=0})` returns `{position,rotation,distance_along,path_length,segment_index}` along a polyline. `projectOnPath(points,position,options={})` returns its nearest allowed placement and `distance` to the query point. `nearestPath(paths,{position,near_range=Infinity,end_clearance=0})` accepts `{points,...metadata}` packets and returns the closest projection plus the selected `path`, or null. Paths require 2–4096 finite points and nonzero segments. Endpoint clearance is bounded to half the path length, so short paths yield their midpoint rather than an off-path placement. This linear topology selection is not a substitute for shared-grid body sensing.

`pathGeometry.transformPose({position,rotation=0},{local_position=[0,0],local_rotation=0})` resolves an authored local spawn/mount pose into a world pose inside the engine. Inputs and outputs must remain finite. It does not create a parent/child body relationship.


## Prescribed body attachments

`attachBody(body,{parent_body,local_position=[0,0],local_rotation=0})` mounts an existing body in the same world. It keeps its body/entity ID and configured mass, shape and filters. The engine suspends its independent motor/dynamics/contacts and updates its canonical pose/point velocity from the parent. Mounted entities remain in the shared grid for spatial/render queries. No replacement body, copied game transform or second index is created. Mass contribution is optional through `combine_mass`, described below.

`getAttachmentState(body)` returns `{body_id,parent_body_id,local_position,local_rotation,combine_mass,pending,detaching}` or null. Pending reservations prevent double mounts and cycles before event-time commands commit. `setAttachmentPose(body,{local_position?,local_rotation?,local_elevation?,rig_anchor?})` updates the local relationship. Independent body transform/velocity/sleep requests are rejected while mounted or pending mount. Noncombining mounts also reject force/impulse requests; high-level motor intentions are suspended until detachment. Attachment chains are bounded to 64 bodies and cannot contain cycles.

`detachBody(body,{exit_points,inherit_velocity})` checks 1–64 parent-local candidate points using the original body shape/filters and shared-index clearance. It also checks the path from the mounted pose, excluding the parent vehicle only during the path check. A wall cannot be crossed merely because the final endpoint is free. Null means no exit is clear. Successful requests return the body; callback-time requests recheck at commit and can emit `bodyDetachBlocked`. Otherwise `bodyDetached` confirms release. An attachment must commit before it can be detached.

`getBodyPoint(body,local_position,{blend=1,local_rotation=0})` returns a world `{position,rotation}` through engine transforms. Mounted render interpolation composes the interpolated parent pose with the local attachment, so occupants remain aligned during turns. `getState().attached_to` reports the current parent body ID or null. `active` includes ancestor activity; updates to unrelated configuration do not permanently overwrite the body's own active setting while its parent is hidden.

Events `bodyAttached`, `bodyDetached`, `bodyDetachBlocked` include `body`, `entity`, `parent_body`, `parent_entity`, and simulation tick. Removal emits `bodyDetached` with `reason:'body_removed'|'parent_removed'`; ordinary release uses `reason:'requested'`. Scoped entity subscriptions recognize the parent body as well as the child. Parent removal releases descendants without creating a new body. A removed parent's former seat position can initially overlap scenery; restored physical contacts resolve that position on following steps. Requested exits always require clear geometry. Save/load preserves attachment links but does not replay attachment events.

Commands issued after an event-created pending batch stay ordered behind that batch, even between steps. They cannot make a reserved body appear in the spatial grid before its creation/registration commits. The application still owns the single simulation step.

`getAttachedBodies(parent,results=[])` returns current and reserved child body handles for lifecycle/admission checks. It is an identity relationship query, not another spatial index. Vehicle replacement currently requires releasing attached bodies first; the factory rejects an occupied replacement before creating or removing any identity.

Mounted traffic vehicles suspend their native driver and release crossing/passing reservations while their body is carried. Their route intent remains available after detachment. Traffic `getState` exposes `suspended` for this condition.

## Composite mass

`attachBody(body,{parent_body,local_position,local_rotation,combine_mass=false})` optionally contributes the child's mass to its parent assembly. `combine_mass` must be boolean. Each combining link contributes its subtree once; a noncombining link isolates that subtree from ancestors. Configured body masses and IDs are preserved. Inactive children contribute no mass. Mass properties are cached and invalidated by relationship, pose, shape, mass and activity changes.

`getMassProperties(body)` returns detached `{mass,local_center,center,inertia,body_count}`. `local_center` is relative to the body's authored origin, `center` is in world space, and inertia is about the aggregate center. Authored origins and body velocities keep their meaning: `linear_velocity` is velocity at the body origin. Free integration advances the aggregate mass center and rotates the origin around it. Each body's configured mass is located at its origin; circle intrinsic inertia is exact and other intrinsic inertias retain the documented enclosing-rectangle approximation. Attachment offsets use the parallel-axis theorem.

Contact impulses, forces, angular impulses and joint Jacobians use the same effective mass/center/inertia. A combined child's `applyForce`, `applyImpulse`, `applyTorque` and `applyAngularImpulse` route to the independent root if every intervening link combines mass. Without an explicit `world_point`, a child force/impulse acts at its current body origin. Local vectors use the addressed child's orientation. Independent transform/velocity commands remain prohibited while mounted; noncombining mounts still reject force/impulse commands.

Vehicle and character motors retain their existing unloaded acceleration/braking tuning as a force budget based on their own configured mass. Carrying mass reduces acceleration/braking and increases stopping distance. Bicycle yaw uses a torque budget based on the vehicle's own intrinsic inertia; two-axle tyre impulses use aggregate center lever arms. Contact impulses above motor target speed are not clamped away.

Mass-combining capture is inelastic: linear and angular momentum are merged at the requested mounted placement. Teleporting a distant body into that placement is an explicit placement operation, so it does not preserve the distant body's old orbital moment. Snapshot restoration does not replay capture. Combined detachment defaults to `inherit_velocity:true`; noncombining detachment retains the old false default. Explicit false requests a stop. Checked exits reposition the child, and that prescribed placement can change orbital angular momentum. Local-pose edits are also prescribed configuration changes, not a simulated actuator. Use physical joints for independently swinging loads; no lag or spring force is invented by a prescribed mount.

Characters can opt into torque-limited facing with `movement:{physical_turning:true,turn_speed:12,turn_acceleration:80}` at creation/in a Directory template. Defaults retain the existing upright character behavior (`physical_turning:false`). With physical turning enabled and rotation unlocked, contact torques are permitted and movement-facing / look-at intentions request bounded torque using the character's own intrinsic inertia as the budget. Off-center attached loads then resist turns and move around the aggregate center, instead of snapping to a new facing. `axis_lock.rotation` still takes precedence. Suspended movement leaves physical knockback unopposed.

## Native level integration helpers

`layoutGeometry.cutWallOpenings(walls,openings,{margin=2})` compiles authored `{x,y,w,h}` wall rectangles into segments around openings, without mutating the definitions. This is a level-construction operation, not a runtime obstacle index. Whole maps (walls, props, lights, rooms, doors, cloths, exterior streaming and the room graph) are built by the separate Basement map package; its API is in `src/engine/basement/maps/README.md` in the game checkout. `layoutGeometry.boxGrip(shape,pose,{near,side?,direction?,gap=0})` returns a box face's `{side,position,local_position,rotation,distance}`; sides 0–3 are +x,+y,-x,-y. A world-space direction can select the face. `getBodyGrip(body,options)` evaluates this geometry using the canonical body's current shape/pose. `distance` is distance from `near` to the box surface.

Character `motor.lookInDirection(direction,options={})` requests facing through the motor. `teleportInDirection(direction,{distance,angle?,...placement_options})` computes a directional destination and uses the existing checked teleport pipeline. Undefined direction uses `angle` when supplied, otherwise the body's current rotation. An explicitly supplied zero heading returns null rather than choosing a fallback direction; `findDirectionalPlacement` follows the same rule. These commands are also exposed by `gameCharacter`.

Motion `rotateBodyBy(body,{angle,duration=0.2,easing='smooth'})` requests a relative rotation through the ordinary scripted-motion/CCD pipeline. Obstructions may stop the motion short; it does not promise a successful full turn.

`createProjectileFrom(source,{local_position=[0,0],local_elevation=0,target?,direction?,...projectile_packet})` creates an official projectile owned by the source body, at the source's height: its world elevation (a gun held in a hand is at the hand) plus `local_elevation`, unless the packet gives its own `elevation`. A projectile is a point at its height by default (`height_span: [0, 0]`), so a shot at chest height flies over a low wall. The engine resolves the local muzzle pose and tests barrel-path clearance through the shared index, starting at the source when the muzzle path is blocked. Target/direction resolution and launch stay inside the engine. Game code supplies damage and weapon policy as metadata.

For spring/drag/distance constraints, positive `max_force` bounds the linear solver impulse per substep. Zero retains the existing unlimited default. A spring applies impulses without position teleportation, so both holders and held objects continue through shared contact/CCD response. This supports native furniture interaction without a game-side collision or correction loop.

`commitCommands()` explicitly commits a reserved command batch between simulation steps without integrating motion, advancing the tick or dispatching contact events. It rejects calls during simulation, event delivery or another commit. Ordinary updates perform this same commit at their boundary. Scene save/teardown code can use it to finish cancelling transient interactions before taking a snapshot while paused. Saving with uncommitted requests still rejects; saving does not implicitly commit them.

`clearFacing()` cancels a character's persistent look-at/directional facing request so movement-facing can resume. `findDirectionalPlacement(body,{direction?,angle?,distance,...placement_options})` resolves a normalized directional destination inside Basement and returns the same checked landing packet as `findClearPlacement`.

Placement queries and clear placement commands accept `placement_bounds:{left,right,top,bottom}`. The entire rotated collision shape must fit inside those limits. Farthest-clear landing searches clip their candidate interval to the allowed region analytically; they cannot return a free point beyond the level boundary. This restriction applies to teleport landing, while swept movement still uses ordinary registered geometry.

`findNearbyPlacement(body,{near_range=240,spacing=20,max_samples=512,fallback_position?,...placement_options})` performs a bounded local rescue search using the shared index. It checks the current pose, then increasing radial samples, returning `{position,distance,checked_samples}` or null. `max_samples` is limited to 4096; an optional fallback is checked separately and is never returned occupied. This is an event-time search with temporary sample points, not a persistent obstacle grid.

### Runtime clock ownership

`new physicsSystem({step_authority})` optionally accepts a private Symbol supplied by the application coordinator. `updateState(step_seconds, authority)` requires that same Symbol for an owned world; omitting it throws before commands or simulation advance. Default standalone worlds keep their existing `updateState()` behavior. The authority is not configuration or save data, and loading a physical snapshot does not release ownership. The game runtime keeps the Symbol private so levels/systems can issue native commands without acquiring a second simulation clock.

`physicsSystem.profiler` exposes the optional synchronous frame profiler shared with navigation, rendering and agents. The engine supplies `engine.basement.profiler`. Standalone worlds omit it by default or accept it as the constructor option `profiler`. It is excluded from saved state.

`spatialGrid.revision` is a read-only monotonic counter changed by registration, actual bounds updates, removal and clear. Unchanged updates and queries do not change it. The native broadphase combines this with physical configuration/attachment/sweep invalidation to reuse candidate pairs; contact detection and response still use current body state.

[Spatial performance and diagnostics](spatial-performance.md) documents `spatial_sync_requests`, `spatial_sync_skips`, `bounds_calculations`, `swept_bounds_calculations`, `attachment_placements`, `broadphase_builds`, `broadphase_reuses`, and nested `spatial.cell_additions`, `cell_removals`, `query_cells`. Bounds returned by queries remain detached. Cached physical candidates invalidate on collision pose/sweep, filters and attachments even when a broad visual extent keeps grid bounds unchanged. Unrepresentable cell coordinates and regions over the one-million-cell budget reject; failed creation/update/transform commands do not retain partial physical changes.

### Native combat support primitives

These operations are reusable physics APIs; weapon identities, damage, teams, charge costs and status effects remain game policy.

- `advanceBody(body,{distance,direction?,angle?,placement_bounds?})`: move along a requested heading only as far as the first swept obstacle permits. Direction defaults to native facing. Returns actual travel; zero headings/blocked or invalid bounded landings return zero. This is a checked short advance, separate from teleport landing rules. One native shape cast handles thin obstacles; the caller does not sample positions itself.
- `applyImpulseBetween(source,target,{strength,world_point?,if_supported=false})`: resolve the source-to-target heading and native mass/inertia response. A confirmed gameplay hit can request a scalar impulse without rebuilding vectors or dividing by mass. It does not test overlap; the preceding engine hit/query establishes contact. Coincident centers yield a zero directional impulse.
- `sweepAttachedShape(source,{collision_shape,from_local_position=[0,0],to_local_position=from_local_position,from_local_rotation=0,to_local_rotation=from_local_rotation,line_of_sight=false,occlusion_groups=STATIC|PROP|VEHICLE,...query_options},results=[])`: transform authored local poses through the official source body and perform a swept query through the shared spatial grid. `line_of_sight` rejects candidates hidden by blockers between the source and candidate; the source/candidate bodies are ignored for that occlusion ray. No hit-volume body or second grid is required for an authored blade sweep.
- `shapeCast({...packet,predict_seconds=0})`: optionally sweep candidates' native linear/angular motion through the same interval. The existing cached movement envelope expands the shared-grid search so a fast object crossing neighboring cells is considered. It never advances a body. Predictive query results are forecasts; game rule selection remains separate from applying the eventual physical response.
- `createProjectileFrom(source,{...,angle?,angle_offset=0})` and `launchProjectile(direction,{target?,angle?,angle_offset=0,speed?})`: resolve target/direction and angular spread inside the motor. Targets take priority, then an explicit angle, then direction. Zero headings reject before velocity mutation.
- `redirectProjectile(direction,{target?,reverse=false,owner_id?,speed?,angle_offset?,at_fraction?,min_lifetime=0})`: ordinary redirection preserves current speed by default. `target` may be an entity or position; `reverse` uses current velocity. Invalid owners/headings reject before launch. With `at_fraction` in 0..1, schedule an interception in the next projectile step, using a detached target position. The engine orders it with ordinary contacts; an earlier stopping contact wins. At interception the engine places the same projectile body on its path, redirects it and stops travel for that step. It continues on the next step, avoiding a second unswept remainder path. Only the earliest scheduled fraction is retained. A pending interception round-trips in the projectile motor snapshot. If its previously valid deflector is removed before commitment, ownership becomes null; no replacement body is created.
- `onProjectileContact(handler)`: subscribe to synchronous, pre-response physical contacts. The handler receives immutable contact metadata with the official `projectile`, `target_entity`, `target_body` and `world_point`. Return null for the default rule, `{action:'ignore'}` to pass this contact, `{action:'hit',penetration_loss?}` for an ordinary hit with optional 0..1 post-hit attenuation, or `{action:'redirect',target?,owner_id?,min_lifetime?}` to redirect at the contact before impulse/damage events. Handlers select policy; they must not implement geometry or advance simulation. The first non-null decision wins. Async/unknown decisions reject. The return value is an unsubscribe; subscriptions are runtime connections and are not serialized.

`projectileRedirected` reports `{projectile,body,owner_id,simulation_tick}` after a committed native interception/redirection. Normal projectile impact events continue through `projectileHit`. Native geometry, trajectory, response and contact ordering remain centralized for all these cases.

### Native actor perception

`observeTarget(observer,target,{near_range=400,fov=2*PI,personal_space=0,touch_distance=0,occlusion_groups=STATIC|PROP|VEHICLE}={})` returns detached `position`, `distance`, `direction`, `bearing`, `relative_angle`, `behind`, `in_range`, `in_cone`, `close`, `touching`, and `line_clear`. Target may be an official entity/body or a point. The engine calculates all geometry and raycasts against its shared spatial grid; gameplay decides suspicion, team eligibility and what action follows. `touch_distance` is an authored sensing threshold, not a collision-contact event.

`predictTargetPosition(observer,target,{projectile_speed,max_seconds=2})` forecasts the target's position using its native velocity and bounded travel time. It returns `{position,seconds}` and never steps a body. This is a constant-velocity aim forecast, not a guarantee against later acceleration or cover.

`findWanderPlacement(body,{origin?,near_range=200,angle_sample=.5,radius_sample=.5,...placement_options})` resolves two authored RNG samples (0..1) into a nearby, checked position through the native placement query. Game AI supplies random samples and behavior timing; it does not calculate offsets or build another navigation grid.

The official registry reports `entityRegistered` and `entityRemoved` with `{entity,body,simulation_tick}`. These follow the existing deferred world-event dispatch. Registration happens through the same normal/restored base path; removal retires subscriptions and identity. A gameplay actor service can maintain an ID set from these events and explicit level-entry reconnection without scanning every world entity every simulation step. Runtime command commits do not run another physics step.

Character snapshot serialization omits intent/facing references to bodies removed before the next motor update. Direction intents/facing remain intact. Saving does not mutate the live motor; restored state never contains an invalid removed target ID.

### Attachment-local emitters and mounted launch

`attachBody(child,{parent_body,local_position,local_rotation,combine_mass,emitter=null})` may declare an attachment-local launch aperture. `emitter` contains `{enabled=true,local_position:[0,0],local_rotation=0,half_angle=PI/2,inherit_velocity=true}` in the immediate parent's frame. It is generic engine configuration, not a vehicle/weapon class. Ordinary attachments without emitters cannot launch from inside their parent.

`getMountedLaunchState(source,{local_position=[0,0],target?,direction?,angle?,angle_offset=0,collision_shape?,blend=1,check_clearance=true,near_range?,line_of_sight=false,occlusion_groups=STATIC|PROP|VEHICLE}={})` returns `{allowed,reason,attachment_id,revision,parent_body_id,...pose}`. Valid pose data includes muzzle `position`, `grip_position`, weapon `rotation`, spread-adjusted `launch_rotation`, `direction`, `carrier_velocity`, `relative_angle`, `distance`, `in_range` and `line_clear`. Fields are detached snapshots. A target is a native body/entity or a point; aim can instead be a direction/angle, defaulting to the aperture's outward heading. The engine solves lateral muzzle offset alignment. Targets inside the forward muzzle distance, inactive/reserved/detaching/disabled mounts, out-of-arc headings and blocked aperture/muzzle placements reject.

Clearance sweeps from the real mounted source to the muzzle against the existing grid. Only the source/its carrier ancestors are ignored while crossing the authored aperture. Final muzzle placement still checks the carrier itself; a muzzle inside the cabin is invalid. Optional sight/range fields describe the target from the resolved muzzle. Rendering may request interpolated poses with `check_clearance:false`; this performs no body mutation or gameplay timing.

`setAttachmentEmitter(child,emitterOrNull)` validates and queues emitter changes on the same attachment. `getAttachmentState` now includes a stable `attachment_id`, a `revision` changed by emitter/local-pose edits and a detached emitter descriptor. Exit/re-entry receives another ID; parent motion does not change it. Snapshots preserve IDs/revisions/emitters, and pre-emitter snapshots retain ordinary disabled-emitter semantics unless a game migration explicitly supplies one.

`createProjectileFrom` automatically uses the mounted aperture when its source is attached. A blocked mounted launch returns null before creating a projectile; it never falls back to a shot inside the cabin. The projectile keeps the passenger's owner ID, inherits parent linear plus angular velocity at the muzzle once if enabled, and then moves independently. It receives no permanent carrier collision exclusion, so a redirected shot can hit the carrier normally. Unmounted launch behavior is unchanged. `projectileMotor.launchProjectile` accepts optional `inherited_velocity` as a native vector in addition to its usual heading/speed options; redirection does not add it again.

Event-time accepted launches are pending native commands. They revalidate emitter, source and clearance at commit. If invalidated, the pending projectile is retired and `projectileLaunchBlocked` reports `{body,source_body,reason,simulation_tick}`. Such deferred cancellation does not promise rollback of arbitrary game policy already committed by the requesting callback. Normal gameplay issues mounted attacks through its shared before-physics queue.

`resolveAim(source,{target?,direction?,angle?,angle_offset=0}={})` returns a detached unit `direction` and absolute `rotation`. Target takes priority, then angle, then direction; with none supplied, native facing is used. Nonfinite/zero headings reject before mutation. Projectile launch uses this same resolver (and still requires a heading). `characterMotor.setMovement(undefined,{angle,speed,...options})` resolves angle-based movement inside Basement; explicit `[0,0]` remains a stop intent. `followTarget(target,{target_offset:[x,y],...options})` resolves an authored offset in the target body's frame (world-space offset for point targets), preserving ordinary cached pathing, collision spacing and snapshots.

`applyImpulseBetween(...,{if_supported:true})` returns null for targets behind any noncombining attachment link, without applying an impulse. The default retains strict rejection. Combined links still route impulse through the native composite mass/inertia calculation. This lets a confirmed hit request optional physical knockback without duplicating attachment traversal in gameplay.

`characterMotor.orbitTarget(target,{radius,angular_speed=.5,phase=0,slot_index=0,slot_count=1,...movement_options})` (a character's `motor.orbitTarget`) follows a moving world-space circular goal using ordinary native pathing, braking, collision and personal-space queries. Slot geometry and trigonometry stay in Basement. Phase starts from the world's simulation time and persists with the motor; identical requests reuse the current path and phase. Slot counts/indices must be integral and in range. A logical squad coordinator may assign slots without calculating physical goal positions or maintaining another spatial index.

### Native impact regions, beams and motion samples

`physicsSystem.testBodyRegion(body, { collision_shape, point, radius = 0 })` tests an authored local shape against a world impact footprint. This uses the same collision detector as physical contacts, without creating a hit body.

`physicsSystem.castBeamFrom(source, { local_position = [0,0], range, width = 1, penetrating = false, include_groups, target, direction, angle })` resolves aim and endpoints and sweeps the shared grid. Returns `{ from, to, rotation, hits }`. Width is the sweep radius. Cover clips the endpoint unless `penetrating` is true; that flag deliberately permits attacks through cover. Hits use the normal query filters and ordering.

`physicsSystem.getBodyMotion(body)` returns detached `{ distance, previous_rotation }` from the most recent fixed step. Animation may read actual travel without owning a second position or velocity history.

`physicsSystem.getConstraint(constraintOrId)` returns the existing immutable handle or null with direct ID lookup. It does not enumerate constraints.

`findWanderPlacement` additionally accepts `inner_range = 0`, bounded by `near_range`. Uniform area sampling chooses an annulus; checked fallback placements inside its inner radius return null.

`characterMotor.setMovement(direction, { angle, speed, acceleration })` optionally overrides acceleration for that request only. Values must be finite and nonnegative. The engine applies the force/velocity change, contacts and locks. Saved overrides are validated before replacement of a live world.

### Encounter geometry requests

`isDirectionInArc(body, direction, { half_angle = Math.PI })` tests a world direction against native body facing. Projectile hit events include the engine-produced `incoming_direction` (toward the projectile's origin), allowing directional shields without gameplay angle/vector calculations.

`queryRadialRegion(source, { radius, radius_to = radius, progress = 0, previous_progress = progress, thickness = null, outside = false, limit_radius, include_groups, ...filters })` returns `{ radius, hits }` using the existing spatial grid. A thickness requests a radial band swept between previous/current progress, so an expanding pulse does not skip crossed targets. `outside:true` queries outside the interpolated safe radius but inside a required finite `limit_radius`. Body extents are included. No unbounded world scan occurs.

`findRelativePlacement(body, anchor, { distance, angle_offsets = [Math.PI], ...options })` tests authored angles in the anchor's frame. A full candidate must have a clear landing and anchor-to-candidate sweep; blocked fallbacks return null. The caller can recheck the committed destination with `isPlacementClear` before teleporting.

`findFiringPlacement(body, target, { near_range = 420, inner_range = 140, max_candidates = 24 })` searches a bounded native candidate sequence for a clear landing, line of fire and path from the source. It reuses shared-grid placement, ray and path queries; it creates no actor-owned navigation index.

## Rigs and animation

`physics.rigs` is the world's `rigSystem`; the application runtime also exposes the same instance as `basement.rigs`. It shares the world's fixed step, body registry, persistence and spatial grid. Ordinary joints and anchors create **zero physics bodies**. Animation data is in `animation/`; this folder remains usable when copied out of the game.

### `rigDefinition`

`new rigDefinition({rig_id, joints, anchors})` compiles an immutable hierarchy. `joints` contains `{name, parent:null, position:[0,0], rotation:0, scale:[1,1], height:0, pitch:0, limits:null}`. Rigs stand up from the ground: a joint sits `position` along its parent's bone (the parent's x axis, tipped by the parent's `pitch`, so from above the x part shortens by the pitch's cosine and the rest of it rises), plus `height` straight up. `pitch` tips the joint's own bone out of the ground plane (up is positive) and adds down the chain: a leg is a hip pitched −π/2 with its knee and foot along it, and a walk swings that pitch, so the foot reaches forward without the clip moving it. Heights count in the parent's bone length, so a larger rig is taller too. `limits`, when present, is `{min_rotation,max_rotation}` in radians. Parents may appear after children. Duplicate names, missing references, cycles and singular local scales are rejected. `anchors` is a dictionary of `{joint,position,rotation,scale}` offsets. The hierarchy supports multiple roots and non-humanoid forms.

- `rig_id`: authored identifier.
- `getJointNames()` / `getAnchorNames()`: detached name arrays.
- `toJSON()`: detached portable definition.

### `rigPose`

`new rigPose(definition)` creates mutable local transforms from a definition or its descriptor.

- `definition` / `revision`: compiled definition and changed-pose revision.
- `resetPose()`: restore authored rest transforms.
- `setJoint(name,{position?,rotation?,scale?,height?,pitch?})`: update one local transform.
- `setPose(joints,{weight:1,additive:false,mask:null})`: atomically update/blend named local transforms; limits clamp rotation. Additive positions/rotations are offsets; additive scale is a factor. Rotation blends take the shortest arc. `mask` is an array of joint names.
- `getLocalPose()`: detached local transform dictionary.
- `getLocalJoint(name)`: one joint's detached local transform.
- `getJoint(name,{root?,elevation?,height_scale?})` / `getAnchor(name,{root?,elevation?,height_scale?})`: resolved `{position,rotation,scale,matrix,height,pitch}`. `height` is the joint's z (in the world with a `root`: `elevation` plus its rig height times `height_scale`) and `pitch` how far its bone tips out of the ground plane. Optional `root` is a transform. `matrix` is the complete affine `[a,b,c,d,x,y]` transform, preserving shear from scaled hierarchies. Resolution is cached until the pose changes.
- `getSnapshot()` / `load(snapshot)`: versioned pose exchange; invalid loads leave the pose intact.

### `animationClip`

`new animationClip({clip_id,duration,loop:true,tracks:[],markers:[],root_motion:null})` compiles immutable authored data. Times are seconds. Each track is `{joint,channel,keys}`. `channel` is `position`, `rotation`, `scale`, `height` or `pitch`; keys are `{time,value,interpolation:'linear'}`. Vector channels use two numbers; rotation uses radians. `interpolation` can also be `hold` or `smooth` and applies from that key to the next. Key times must strictly increase within the duration. Channels hold their first/last authored values outside their keyed interval; non-looping clips hold at the end. Animation scale keys must be positive.

Markers are `{name,time,data:null}` with portable JSON payloads. A separate translation-only `root_motion` track uses `{time,value:[x,y],interpolation?}` keys in body-local space. It never writes a joint or teleports a body.

- `clip_id`, `duration`, `loop`: read-only authored properties.
- `sample(time)`: detached partial local pose. Looping samples wrap; non-looping samples clamp.
- `getRootMotion(from,to)`: accumulated local displacement, including crossed loops.
- `toJSON()`: detached descriptor suitable for reconstruction.

### `animationController`

`new animationController({definition,clips:[]})` combines clips and procedural poses. Standalone controllers have no automatic clock; callers explicitly advance them. Controllers returned by `physics.rigs.createRig` are owned and advanced exclusively by that world.

- `definition`, `revision`: current definition and resolved-pose revision.
- `addClip(clip)`: register an immutable clip or descriptor; unknown joints and duplicate IDs reject.
- `play(clip_id,{layer:'base',fade:0,weight:1,speed:1,additive:false,mask:null,restart:false,distance_per_cycle:null,distance_curve:null,root_motion:false,order:0,follow:null})`: select a clip on a named layer. With `follow` (another layer's name) it keeps that layer's phase (where its clip is in its cycle) instead of running a clock of its own. Layers blend lowest `order` first, layers of one order in the order they were first played (a layer stopped and played again keeps its place among the orders). Repeating the same selection preserves playback (a changed `distance_per_cycle` or `distance_curve` is taken up without restarting); use `restart:true` to reapply options and restart. Layer order is insertion order. A fade crossfades the current layer contribution into the selected clip; masks select affected joints. Additive layers fade their offsets from neutral when first introduced.
- `stop(layer='base')`: remove a layer and reevaluate remaining layers.
- `pause()` / `resume()`: pause/resume this controller, including distance playback.
- `seek(time,{layer:'base'})`: set an absolute clip clock, suppressing skipped markers; the rig is posed when next read or stepped.
- `setLayerWeight(layer, weight)`: changes the blend of a playing layer (0–1) without changing its clock or marker cursor. Like `stop`, it poses the rig when it is next read or stepped.
- `setProceduralPose(joints={})`: replace the final partial local-pose overlay; other joints remain clip controlled. No callback or render-time evaluator is stored.
- `advance(seconds,{distance:0})`: evaluate a standalone controller and return crossed marker packets. Owned controllers reject direct calls. Steps are 0..0.1 seconds; speed is 0..16. Non-looping end markers emit once. Markers at zero emit on the first positive advance; endpoint and next-loop zero markers are separate authored crossings. Pathological crossings over the marker budget reject before advancing any layer.
- `getRootMotion(seconds)`: preview the base layer's requested local displacement, or `null` when root motion is disabled/paused.
- `getJoint(name,options)` / `getAnchor(name,options)`: detached resolved transforms.
- `getPose()` / `getState()`: detached local transforms / playback state (`paused`, `layers`, `layer_order`).
- `getClock(layer:'base')`: `{clip_id, time}` for the clip a layer plays (time in seconds, counting every loop), or `null`. A cheap read for a caller that keeps step with the clip each frame; `getState` copies every layer.
- `getPhases()`: `[{layer, clip_id, phase, weight}]` for every playing layer, in layer order: `phase` is the share of the clip's cycle played (0 to 1; a clip that does not loop stops at 1), `weight` the layer's weight times how far it has faded in. A cheap read for a caller that keys art on the pose a rig is in.
- `getCycle(layer = 'base')` returns `{clip_id, phase}` with phase in [0, 1) for a repeating clip after its fade. An absent layer, unfinished fade or one-shot gives null.
- `getSnapshot()` / `load(snapshot)`: portable definition, clips, clocks, fades, marker cursors, procedural pose and IK goals. Validation is atomic. An owned controller cannot replace its definition through `load`. Snapshots without `ik_goals` still load.
- `setIkGoal(goal_id,{solver,joints,target,space:'rig',weight:1,bend:1,aim_offset:0,max_angle:π,iterations:12,tolerance:.01})`: set or replace an inverse-kinematics goal. Goals solve after clips and the procedural pose, in the order they were first set, and joint limits still clamp them. A goal change poses the rig when it is next read or stepped, so several changes in one step cost one pose. `solver` is `two_bone` (joints `[root, mid, end]`, analytic; `bend` 1 or −1 picks the elbow side; an unreachable target straightens the limb toward it), `chain` (2..64 joints root to tip, cyclic coordinate descent, `iterations` and `tolerance`), `look_at` (one joint whose `+x` turned by `aim_offset` faces the target, at most `max_angle`) or `plant` (2..64 joints, hip to foot, of a pitched leg seen from above: the root turns about the ground and tips its pitch, by at most `max_angle` from its animated pitch, so the end stands on the target; the bends below it stay as animated and the end keeps its facing; nothing changes while the end is already within `tolerance`). Each joint must descend from the one before it. `space:'world'` targets are solved against the owning body's pose each step; a standalone controller treats world as rig space.
- `moveIkGoal(goal_id,target,{weight})`: change a goal's target, and optionally its weight, keeping the rest.
- `removeIkGoal(goal_id)` / `getIkGoals()`: remove a goal / detached goals by id.
- `getAnimatedJoint(name,options)` / `getAnimatedPose()`: the pose before physical chains (clips, procedural pose and IK). Equal to `getJoint`/`getPose` when the rig has no physical chain.

`distance_per_cycle` advances the clip by actual body travel after collision resolution, divided by the authored stride distance. A blocked character does not walk in place. `distance_curve` (with `distance_per_cycle`) shapes that clock: the share of a cycle's distance covered by each evenly spaced phase, from 0 to 1 and never falling, so the clip runs fast where the planted foot sweeps back fast and slow where it eases in. `measureGait` makes both from the clip. `root_motion:true` requires an authored root track on the time-driven base layer and an unmounted native character motor. Before physics, the world converts that displacement into motor intent. Native acceleration, combined mass, axis locks and collisions determine actual travel. This is a desired velocity, not a promise to reach an exact animation endpoint. Mounting a character suspends root translation while its local animation can continue. Disabling/stopping/removing root motion cancels only the motor intent it owns; a subsequent independent movement command is preserved. Root rotation is not part of this API. Ragdolls and skeletal collision are built from physical chains (below).

### `measureGait`

`readGaitCurve(curve)` throws unless `curve` is a distance curve (two or more numbers from 0 to 1, never falling) and returns a frozen copy, or the curve itself when it was read already; pass the same one each step and `play` carries on without taking it up again.

`gaitStance(gait,u)` says which foot (its index in `feet`, or −1) is planted at phase `u` of a measured gait.

`measureGait(definition,clip,{feet,samples:64,floor:.02})` measures how far a walk clip carries its rig over one cycle, from its feet, and returns `{distance,curve,stance}`; `stance` holds, per slice, the index of the planted foot (or −1). The clip is sampled at `samples` evenly spaced times; in each slice the planted foot is the one sweeping back along the rig's `+x` the most (a swinging foot goes forward, and heights do not tell them apart), and the ground it covers is the distance for that slice. `curve` is the share covered by each sample time, `samples + 1` values from 0 to 1, frozen. Played with `play(walk,{distance_per_cycle:distance × scale,distance_curve:curve})` the planted foot moves back exactly as far as the body goes forward, so it does not slide. A slice where no foot moves back keeps `floor` of an even slice, so the clock never jumps. It throws when no foot moves back over the clip.

### `ikGoal` and `solveIk`

The IK solvers are also usable on a bare `rigPose`. A `rigPose` works out a joint (and its parents) only when it is read, once per change, so reaching for one foot does not place the arms. `ikGoal(definition,packet)` validates a goal packet (the `setIkGoal` fields) and returns a detached, normalised copy. `solveIk(pose,goals,{root:null})` applies goals in order to a `rigPose` in place; `root` (`{position,rotation}`) maps `space:'world'` targets into rig space. `IK_SOLVERS` lists `two_bone`, `chain`, `look_at` and `plant`.

### `rigSystem`

- `createRig(body,{definition,clips:[],reach:0})`: bind one controller to an existing authoritative body/entity. A body may own one rig. `reach` is how many world units its parts stand out from its body: with a rest view (`setView`) a wide one (a Ferris wheel) runs while any of it is in the view. It creates no additional bodies or spatial grid.
- `getRig(body)`: controller or `null`.
- `removeRig(body)`: remove a rig; detach bodies bound to its anchors first. Removed-body/rig controllers reject further mutations.
- `setView(view,{margin:0})` / `getView()` / `isResting(body)`: rests rigs out of sight. A rig whose body stands outside `view` (`{left,top,right,bottom}` world units, grown by `margin`) is not advanced or evaluated that step (no clips, fades, markers or IK), while its body moves on; back inside it carries on from where it was. A rig with root motion never rests. A rig with physical chains rests once each of its chains rests (out of view a chain rests at once unless made with `rest: false`). `setView(null)` (the default) animates every rig. The Lobby hands it the camera's view each step (the engine's `animation` option).
- `setView(view,{margin:0,detail:null})` / `isPlain(body)`: with `detail` (`{at:[x,y],radius}`), a rig whose body stands farther than `radius` from `at` is plain, as is one out of the view: its physical chains rest carried whole, and so does cloth it owns, while its clips play on (a figure drawn from afar as a sprite of its pose keeps walking without its hair and hems simulated). Like a game engine's distant skeleton, a plain rig's clocks move every step but its pose is worked out only every fourth step (each rig on its own step, and whenever something reads it); `advance(seconds, {distance, pose: false})` is how: the clocks move on and the pose waits to be read. `isPlain(body)` says whether a body's rig is plain; false with no rig.
- `getPose(body,{blend:1,world_space:false,relative_to:null})`: detached resolved `joints` and `anchors`. Blend interpolates previous/current **local** transforms before hierarchy resolution. `relative_to` returns transforms relative to a named joint, e.g. an unscaled authored root; it cannot combine with `world_space:true`.
- `getAnchor(body,name,{blend:1,world_space:true})`: detached anchor transform, using the body's render interpolation when returning world space.
- `createPhysicalChain(body,{chain_id:'chain',joints,radius:2,mass:1,follow_rate:20,follow_torque:1e5,linear_damping:2,angular_damping:2,collision_group,collision_mask,reaction:true,rest})`: make a run of joints physical. `joints` lists 2..65 joints root to tip, each the direct child of the one before. Each bone becomes a rigid capsule body (tagged `rig_segment`) centred on the bone, pinned by a hinge to the bone before it, the first to the rig's body. Every step each hinge's motor asks for `follow_rate` × the angle still to go toward the animated pose, with at most `follow_torque` (mass·px²/s²), so the chain follows clips and IK, lags with its own weight and gives way to a harder push. The joint limits become hinge limits. After the step the measured angles replace those joints' local rotations in the rig; the tip joint keeps its animation. Segments never collide with the rig's body or each other. Returns `{chain_id,joints,segments,hinges}` (body and constraint ids). A joint belongs to at most one chain. `rest: {speed=1, delay=0.5, reach=10, turn=0.2}` (the default; `false` never rests): once its body and segments have been slower than `speed` (a turn counts at `reach` units, a segment's at half its length) for `delay` seconds, or its rig stands out of view, its segments leave the step and are carried whole on the body (hinge motors not driven, the measured joint angles held). It wakes when its body moves faster than `speed` or, in view, when its animation turns a hinge more than `turn` radians from where it rests, or when a segment is given a velocity (a hit). A resting chain is saved resting.
- `removePhysicalChain(body,chain_id)` / `getPhysicalChains(body)`: remove a chain's bodies and hinges, returning its joints to their animation / list chains. Removing any segment body removes its whole chain; removing the rig or its body removes all its chains.

The world emits `animationMarker` after simulation with `{body,entity,layer,clip_id,name,time,data,simulation_tick}`. Gameplay decides whether a marker produces sound, effects or an attack. Animation does not implicitly apply damage.

Existing `attachBody(child,{parent_body,rig_anchor:'hand_r',local_position:[0,0],local_rotation:0,combine_mass:false})` can bind a real body to a named rig anchor. `local_position`/`local_rotation` are offsets from that anchor. `setAttachmentPose` changes those offsets. `getAttachmentState` includes `rig_anchor`, `anchor_offset_position`, `anchor_offset_rotation` and the currently resolved body-relative local transform. The native attachment manager places, interpolates and carries the existing child body, including anchor translation/angular velocity. Optional combined mass uses existing compound mass/inertia calculations; changing the anchor invalidates the parent mass cache. This is a prescribed mount; for a simulated joint chain use `createPhysicalChain`.

`setAttachmentPose` can also set `rig_anchor` and `local_elevation`. This moves a mount between anchors on the same parent without a detach or collision placement check. The attachment keeps its ID. Supply anchor-local position and rotation to set a new offset. A null `rig_anchor` places the offset in the parent body's frame.

Scaling the parent also scales the resolved anchor and its offset. The authored offset in `anchor_offset_position` stays in anchor space.

`savePhysicsState` includes rigs; `loadPhysicsState` validates rigs before replacing the live world and restores them before named-anchor mounts. Older snapshots without rigs continue to load. Removing bodies and clearing the world remove their rigs. Render reads do not advance playback; the application runtime rejects animation mutations from render hooks.
