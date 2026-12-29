# Changelog

## The step's length can change while the world runs — 2026-12-29
- `setFixedStep(seconds)` changes the fixed step between steps, and `simulation_seconds` counts the seconds run across the change (what sways cloth and turns orbits, so neither jumps). A save loads into a world with another `fixed_step` and goes on at that world's.

## Hair and cloth go along when their owner is put somewhere else — 2026-12-29
- A body put 40 units or more away at once (`setPosition`, `moveTo`, `teleportTo`, `updateBody` with a position, which is how a map change places her) takes along the cloth and the physical chains it and what is mounted on it wear, hanging as they did, at its own velocity. Only their anchors went before, so a ponytail stayed about 2,100 units behind on a map change and was hauled across for a second. A shorter hop is still trailed, as a step is.

## Parked cars sleep — 2026-12-29
- A vehicle nothing drives now sleeps like any quiet body (it never did: anything with a motor was kept awake, and its motor's own zero push restarted its sleep timer). Controls, a path or a push wake it.
- Sleeping bodies no longer gather contact pairs themselves, only when something still changed or while they touch something. Contacts, events and positions are the same: 60 random worlds of 900 steps ran identically before and after, with a third of the grid queries.

## Left-turn lanes and left turns together — 2026-12-18
- Streets (`maps/streets.mjs`): on a way in of two lanes or more that has left turns, the inside lane is for turning left only, and the lane beside it goes straight on into either lane past the junction. Where two ways in face each other, their left turns get a green of their own together (a left light, `signal_id` ending in `L`, with `turn: 'left'` in `signals`), then their straight on and right turns go together. On a one-lane way in, a left turn may also go on the straight-on green in a gap. New settings: `left_lanes`, `opposite_together`, `left_in_gap`, `turn_room` .6, `left_head` 24.
- Traffic: a signal stop can give `box` (turns of the same green that cross this one: wait while a car is on one) and `gap` (the other green this stop may go on, the turns to give way to, and the lanes coming the other way: wait while a car on one moving at 20 or more would reach the junction within 3 seconds).
- Agents: a crossing walks with a phase only when it walks with every light in it.
- City run (30 cars, 60 walkers, 2 minutes, seeds 43, 7, 11, 29, 31, 5, 13): trips 3919 before, 3950 after; walkers across the 4 seeds measured both ways, 168 before and 168 after. Cars bumping walkers stayed at a handful a run. Engine time about 5 to 8% higher (8.1 to 8.3 seconds before, 8.7 to 8.9 after, for 3600 steps).

## Turns cars can follow — 2026-12-18
- Turns through a junction are now the widest circular arc that meets both lanes (`maps/streets.mjs`), not a tight curve, and a junction's arms end before its crosswalks so the turn starts at the stop line and ends past the far crosswalk (ETERNAL saw cars struggle with sharp turns). City right turns had a tightest bend of about 49 to 64 units across, where a car at full lock needs about 210 to 250; now side streets give about 360 and the boulevards about 275. New settings `turn_step` and `crosswalk_reach`.
- City run (30 cars, 60 walkers, 2 minutes, seeds 43, 7 and 11): how far a turning car drifts off its line, median 13 to 15 units before, 6 to 8 after, and 90th percentile 27 to 32 before, 16 to 18 after. Trips made rose about 6% (507 to 543, 530 to 558, 525 to 560). Engine time the same (about 9 s for the run, both).
- Fix: a car whose trip ended at a stop line started its next trip on the turn without the turn's light, so it could go on red. A trip that starts at a turn's line now waits for its light.

## Turning cars wait only for walkers in their way — 2026-12-18
- A walkway stop can give `crosses: [from, to]`, the stretch of the crosswalk the car's path and body cover. The car then waits only for those on that stretch or heading into it within 3 seconds, not for anyone anywhere on the crosswalk (ETERNAL saw turning cars wait until the whole crosswalk was clear). Those past the stretch, or walking away from it, no longer hold it. `walkwayBlocked(walkway_id, crosses?)` gives the answer; a stop with no `crosses` waits for the whole crosswalk as before. Walkways' saves are unchanged.

## Once a frame, not once a step — 2026-12-17
- The loop has a new hook, `afterSteps(context, steps)`, for levels and systems. It runs once after a frame's steps. A map level now streams its map, places light-grid movers, bakes light grids, follows the weather, view and clock, and fills the streets (`agents.refill`) there, not after every step. Exits and sound still follow every step. On ETERNAL's phone (12 to 18 FPS) a frame runs 3 or 4 steps, so all that work ran 3 or 4 times a frame. Bench (headless, city at night, a frame of 4 steps): 22 ms down to 9 ms. Driving fast at 4x throttle: 108 down to 86 ms of simulation a frame, with the same regions loaded and none missing. A frame of several steps gets up to two steps' worth of streaming and baking budget.

## Lamps by zoom — 2026-12-17
- Fix (ETERNAL saw lamps on screen go dark): the cap now only trims live lights whose source is off screen and whose glow reaches in. Every light on screen shines at every zoom.
- `drawNight({max_lights})` draws at most that many live lights, nearest the middle of the view; still lights (in the light tiles) are always drawn. A map level passes the night's `max_lights` ([near, mid, far], default [40, 18, 10]) by zoom band with classic's bands (ETERNAL agreed to borrow classic's lamp budget).

## Lights stamped, not painted — 2026-12-17
- The light layer stamps every light without a shadow outline, and every light whose outline has held for three frames, from a picture of its cut and colour (`still: 'stamp'`'s path), as classic stamped glow sprites. City street at night: gradient fills per frame from 398 to 178, the light layer's work from about 7.5 to 5 ms in the test browser.

## Street life moved ahead, not made again — 2026-12-16
- An agent left past `gone` is kept for `spare` seconds (default 2), stopped, and moved ahead as the next of its profile instead of the game making and dressing a new one. `getStatistics()` adds `reused` and `spares`.
- An agent's trip is found before it is made: where none can be found nothing is made. Standing still mid-city, street life was being made and dressed about 7 times a second only to be taken away at once for want of a route (`no_route` matched `gone`); now about 2 a second are made, and the frame there went from about 26 to 22.6 ms in the test browser. The camera stops at the map's edge, so the screen there is full: what it saved was that churn, and fewer lights and people round it.

## Memory the city kept for nothing — 2026-12-16
- Map entries with equal parts share one copy of them (`maps/system.mjs`). The city placed 4,143 entries with only 717 distinct part lists, each a deep copy: page memory after load went from about 193 to 130 MiB in the test browser.
- A painted picture no longer keeps the renderer it was painted with (`drawPackets(..., {keep: false})`), nor the packets that renderer last drew.
- The asset registry keeps the caller's library packet instead of a third copy of it.

## A rig's phases — 2026-12-16

- `animationController.getPhases()`: each playing layer's clip, the share of its cycle played and its weight, for art kept per frame of a pose.
- `rigs.setView(view, {detail: {at, radius}})` and `rigs.isPlain(body)`: a rig past the detail radius (or out of view) rests its physical chains and the cloth it owns, while its clips play on.
- A plain rig is posed every fourth step (its clips every step); `animationController.advance` takes `pose: false` to move the clocks and work the pose out when it is read. The previous pose is copied only when the pose changed. A resting cloth reads the pose its rig was last worked out in.
- `clone` copies small plain data (numbers, strings, arrays and plain objects a few levels deep) by hand, and anything else with structuredClone; a rig's root is compared field by field; a body's own inertia is kept while its shape and mass hold. 50 walkers in a browser bench: 7.6 to 4.4 ms a step.

## Plain cloth — 2026-12-16

- A cloth that does not `collide` (in a world without vertical gravity) is kept as plain numbers instead of particle bodies and distance joints: positions, velocities, pins and thread lengths in flat arrays, stepped inside the solver's iterations exactly as its bodies were. It moves bit for bit the same (walking, settling, slack threads, wiggle, fall, wind, resting, waking, scaling, teleports and save/load all compared step by step against the old bodies), but adds no bodies, constraints, movers or spatial-index entries. Only gown trains, which collide, stay bodies.
- `getClothPoints(cloth, blend, results)` returns just the vertices' drawn positions, with no state object per vertex; the renderer reads cloth through it.

## Particle bursts in a mover's frame — 2026-12-15

- `burstParticles` takes `turn` (radians) and `carry` ([vx, vy]): the record's velocity ranges are turned to a mover's heading and its own speed is added, so a car's tyres can throw spray back and out whichever way it drives. Without them a burst is as before.
- A particle look's `layer` (rendering) draws a system's particles with the looks of things instead of over everything.

## Quicker collision tests — 2026-12-15

- The narrow phase keeps each shape's convex pieces and edge normals in body space, worked out once per shape, and only turns and moves them for a pose, into reusable buffers: a test makes no garbage and takes no square root per edge. An edge whose normal runs opposite an earlier one is not tested twice (a box tests 2 axes, not 4).
- `contact` skips two shapes whose reaches cannot meet before any piece test. Results are the separating-axis test's as before.
- A pile of 60 touching cars (about 1,500 shape tests a step) steps about 2.5 times quicker with boxes (28 to 12 ms a step on one desktop core) and 7 to 9 times quicker with 10 to 14 point polygons (84 to 109 down to 11 to 12 ms), so the cars' outlines now cost less than their boxes did before.

## Resting cloth and chains — 2026-12-14

- An owned cloth rests by default (`rest: {speed, delay, reach}`, or `false`): still for `delay` seconds, or its owner's rig out of view, its vertices leave the step and are carried whole on their joint until the owner or its anchors move, wind or new anchors reach it, or a vertex is struck. `isClothResting(cloth)`.
- A physical chain rests the same way (`rest: {speed, delay, reach, turn}`), waking also when its clip turns a hinge more than `turn` from where it rests; it saves resting. A rig with chains now rests out of view once its chains rest.
- The solver no longer indexes again the bodies of a joint that has a body out of the step.

## Layers in step — 2026-12-05

- `play` takes `follow` (a layer name): the layer keeps the phase of that layer's clip instead of a clock of its own, so a gun's swing stays in step with a distance-driven walk at any pace. It saves with the controller.
- `seek` poses the rig when it is next read or stepped, not at once (as `setLayerWeight` does).

## Layer order — 2026-12-05

- `play` takes `order` (a number, 0 by default): layers blend lowest order first, layers of one order in the order they were first played, so a layer stopped and played again keeps its place under or over the others. It saves with the controller.

## Weapons drawn from the body — 2026-12-05

- (rendering) Solids of one `body` keep their given order even when another solid stands among them: a gun on the hip no longer lifts the head over the hair.

## A walk that grows with speed — 2026-12-05

- `readGaitCurve(curve)` is exported: a checked, frozen distance curve, so a walker blending two measured gaits makes each blend once.
- `play` on the clip a layer already plays (carrying on with a new distance clock) no longer poses the rig first: only a new clip, which fades from the pose as it is, does.
- A rig's clip layers are blended without checking each sampled channel again (their clips were checked when added): posing a rig with several layers costs less.

## Turning round at a person's pace — 2026-12-05

- `characterMotor.setMovement` takes `turn_speed` (rad/s): with `face_movement` the body turns toward the way it moves no faster than that, instead of at once. It saves with the motor.
- `setLayerWeight` and `stop` pose the rig when it is next read or stepped, not at once (as IK goal changes do), and the world's previous pose for drawing between steps is the one last worked out: a humanoid that steers each step is posed once a step, not twice.

## Drawing order on joints — 2026-12-05

- (rendering) A flat component layer on a rig joint sorts by its top, not its base: a forearm swinging past the chest goes under it, since the chest stands taller. Layers with `sides` and parts off joints are unchanged.

## Feet that stay planted — 2026-12-05

- `measureGait(definition, clip, {feet})` measures a walk clip from its feet: the ground one cycle covers and when it covers it (`{distance, curve}`).
- `gaitStance(gait, u)`: which foot is planted at a phase of the walk; `measureGait` returns `stance` for it.
- IK solver `plant`: a pitched leg seen from above turns and tips so its foot stands on a world point, keeping the foot's facing. It does nothing while the foot is already there.
- `animationController.getClock(layer)`: the clip and time a layer plays, without copying every layer.
- An IK goal change (`setIkGoal`, `moveIkGoal`, `removeIkGoal`) poses the rig when it is next read or stepped, not at once, and a body's new place no longer poses its rig twice in a step. A `rigPose` works out only the joints read, and their parents.
- `play` takes `distance_curve` next to `distance_per_cycle`: the distance clock follows the curve, so the clip runs as fast as the planted foot sweeps back. It saves with the controller. Playing the clip a layer already plays with a new `distance_per_cycle` or curve carries on without a restart.

## Cloth for garments — 2026-12-02

- `createCloth` takes `name` (found again with `findCloth(owner, name)`, saved with it), `settle` (each free vertex is pulled back toward where it lies on its owner at rest) and `slack` (its threads pull but never push). `getClothState(id, results, blend)` gives where each vertex is drawn between steps.
- A `distance` constraint takes `slack: true`: a rope that pulls when stretched and never pushes.
- A cloth grows and shrinks with its owner: when the owner's entity is scaled, its rest points, its vertices round the owner, its thread lengths and its particles' radius scale with it.
- A distance or spring constraint between two point bodies (held at their origin, which is their mass centre, with no axis locked) is solved directly, without the turning terms that are zero for them. Results match the general path to rounding (1e-12 over 400 steps of a walking gown), and a 16-point train costs about 0.2 ms a step instead of 0.5 ms.

## One entity class — 2026-11-16

- Breaking: there are no entity subclasses. `gameCharacter`, `gameVehicle`, `gameProjectile`, `gameProp`, `gameStatic`, `gameTrigger` and `gameDecoration` are gone, with `registerEntityType`, `listEntityTypes`, `physics_role` and the typed factories (`createCharacter`, `createVehicle`, `createProjectile`, `createProp`, `createStatic`, `createTrigger`, `createDecoration`, also on `physicsSystem`). Constructing a subclass of `gameEntity` throws.
- A kind is data: `KINDS` presets body defaults, a `motor` (`character`, `vehicle`, `projectile` or null) and `awareness`. `createEntity({kind})` applies it; a record overrides any of it. `defineKind`, `getKind` and `listKinds` add and read kinds. `entity_type` is renamed `kind` everywhere, Directory templates included.
- `entity.physics_controller` is renamed `entity.motor` (null without one); motor calls go through it (`entity.motor.setMovement(...)`). `setRotation` still uses a character motor's facing.
- `getEntities({kind, tag})` reads the kind's and the tag's own lists; `instance_of` is gone. Saves record each entity's kind, motor and awareness.

## Walkways for traffic — 2026-11-15

- The traffic controller keeps walkways (crosswalks): `enterWalkway(walkway_id, body)`, `leaveWalkway(walkway_id, body)` and `getWalkway(walkway_id)`. A route stop can name a `walkway_id`; a car waits before it while anyone is on it, and takes a crossing only when the walkways with stops inside the crossing's clearance are clear, so it never waits in the box for walkers. Walkways are saved.
- A driver on the lanes makes no nearby search at all now: it meets other cars on the lanes at reserved crossings, walkers at walkways, and its forward clearance cast catches anything else in its lane. Drivers off the lanes still predict against the bodies near them. In the city the street step fell from about 3.9 ms to about 2.6 ms.
- A driver past a stop line heeds the next stop on its route (a crossing just past a crosswalk, a crosswalk inside a crossing) instead of only the first one it has not cleared.

## Lane occupancy for traffic — 2026-11-15

- `navigation.findRoute` adds `spans`: `[{lane_id, from, to}]`, the stretch of each lane the route covers.
- A traffic route can take those as `lanes`. Its drivers are then filed each step under the lane they are on and how far along (`getLaneOccupancy(lane_id)`). A driver on the lanes slows for the one ahead on its own lanes, with no sweep, and reads the don't-block-the-box check from the lane past its stop. It sweeps only against what is not on the lanes, such as walkers or a car driven by hand.
- A driver that must stop at a crossing it had reserved gives the reservation back, unless it is too close to stop before the line. Before this, a car caught by a red after reserving held the junction and every other car waited.
- `pathMotor` steers for a point ahead along the path instead of the next corner, so a car no longer swings wide out of a bend into the oncoming lane.
- `physicsBody.position` and `linear_velocity` copy only their vector instead of the whole body state. `getPathClearance` reuses the body's built shape.

## Entities filed by type — 2026-11-15

- The entity registry files each entity under its type as it registers and drops it as it goes. `getEntities({entity_type})` reads that type's list instead of scanning every entity, and the new `instance_of` reads every type whose class is or extends a class (a level's characters, a driver's cars).

## Group buckets in the spatial grid — 2026-11-15

- Each grid cell sorts its entries into buckets by group when they are registered: a body under its collision group, a group-less body under a loose bucket, and navigation lanes and spatial instances under an instance bucket. A move only shuffles an entry between cells; a change of collision group re-sorts it.
- `queryBounds`, `queryRadius`, `querySegment`, `querySweep` and `collectCandidatePairs` take a selection `{groups, skip, loose, instances}` and walk only the buckets it names; with none they walk every bucket, as before. `registerInstance` and `updateInstance` take a `group`. `exportInstances()` adds `group`; `getStatistics()` adds `bucket_skips`.
- The world's queries, the broadphase, projectile sweeps, the navigation field and lane snapping now select by their filters. In the city, entries visited by queries fell about 24× and the street step about a fifth.
- `benchmarks/grid.mjs` adds a case that files walls, people and road lanes in buckets and searches for people: about 2× faster than walking every entry. A query with no selection walks one more list level per cell and runs about 15% slower on the old cases; every query in the engine now passes a selection.

## Faster light revisions — 2026-11-14

- Change counters key their cells by number instead of by text: `getLightRevision` reads about twice as fast, the same revisions.

## The fast shadow cast and light change counters — 2026-11-14

- `getVisibilityPolygon` sweeps once round the light over only the edges that face it within its reach, with edges end to end on one line joined: about four times faster round an apartment lamp, the same shape. A ray grazing a corner stops there, as a raycast does. It no longer returns `moving`.
- `getLightRevision({origin, radius})` replaces `getMovingLightBlockers`: light blockers count up per-cell change counters (`spatial/changes.mjs`) when they move, change or go, so a kept polygon knows it is stale without listing what is in reach. It also catches walls built or removed.

## Light blockers — 2026-11-14

- Bodies take `blocks_light`: `true` always blocks light (door leaves, big props), `false` never, `null` by the query's groups as before. (Superseded the same day by `getLightRevision`.) `include_moving:false` casts against static bodies only.

## Visibility polygons — 2026-11-13

- `getVisibilityPolygon({origin, radius, resolution, ...filters})` returns what a point light reaches: every ray stopped at the first blocking body (static by default). Extra rays at blocking corners keep shadow edges exact. The light layer uses it for lamp shadows.

## One-way constraints — 2026-11-13

- Any constraint takes `one_way: true`: body B leads and never receives the constraint's impulses or position corrections. Only `body_a` is corrected.
- `createPhysicalChain` takes `reaction` (default `true`). With `reaction: false` the root hinge is one-way, so the chain follows its body and never pushes it.

## IK, physical chains and rigid pins — 2026-11-12

- Rigs solve inverse kinematics: `setIkGoal` with the `two_bone`, `chain` and `look_at` solvers, in rig or world space, after clips and the procedural pose, saved with the rig. `ikGoal` and `solveIk` work on a bare `rigPose`.
- `rigSystem.createPhysicalChain` makes a run of joints into hinged capsule bodies that servo toward the animated pose and write the measured angles back into the rig. They follow, lag, trail and take hits, and save with the world.
- Hinges and attachments are now rigid pins, solved on both axes at once. Before, the pin was a soft one-axis spring, and a body hinged at one end lost most of each turn to the position correction. `damping` now applies only to distance, spring and drag joints.
- An angular impulse wakes a sleeping body, as a linear one already did.

## Hinge springs and pivoting contacts — 2026-11-12

- Hinge constraints take `spring_stiffness` and `spring_damping`: an angular acceleration toward `target_rotation`, independent of the body's inertia. A self-closing door is a hinge with a spring.
- Continuous collision no longer undoes motion that carries a body away from a contact. When two bodies start a step touching and approaching, only the body whose own step goes into the other is rewound to the start of the step. A pivoting leaf pushed by a character now turns instead of being reverted every step.

## The registry moves to the Directory — 2026-11-12

- `assetLibrary` moved out of the Basement into the engine's Directory (`engine/directory/registry.mjs`). The Basement no longer exports it and never imports the Directory.
- A world now takes any data source as `asset_library`: an object with `resolveTemplate()` and `getResource()`. New exports `isDataSource` and `EMPTY_DATA_SOURCE`; a world given none uses the empty source, which behaves exactly as an empty `assetLibrary` did.
- The registry's own tests moved with it to `engine/directory/tests/registry.test.mjs`.

## Faster spatial grid — 2026-11-12

- `spatialGrid` now has a coarse level for large entries (more than 16 cells across), numeric cell keys, array buckets and stamp-based deduplication. On the new `benchmarks/grid.mjs` it is about 1.5–1.9× faster than before; whole-world moving scenarios gain 15–30%.
- `querySegment` and `querySweep` now return only entries whose bounds meet the padded segment, rather than every entry in the visited cells.
- `getStatistics()` adds `coarse_instances`. The public API and the one-grid-per-world rule are unchanged.

## Navigation system — 2026-11-12

- Added `physics.navigation`, one request API for travel from A to B. It has a field layer (open space, any agent radius) and a road layer (authored lanes for vehicles). `navigate(body, to)` plans and hands the route to the body's existing character or vehicle motor.
- `physics.findPath` now uses the navigation clearance field instead of a shape cast per A* edge. That is about 100× faster on the city benchmark, and it finds routes the old bounded search missed. Paths are safe by construction, pooled, widened when a detour leaves the search area, and reusable: `characterMotor` keeps its path while the chunks it depends on are unchanged.
- The field is a lazy, chunked cache of obstacle distances built from the one spatial grid. Static/prop edits dirty only nearby chunks. Characters never touch it.
- Road routes minimise travel time, snap through the shared grid, cache node routes, honour closed lanes and save with the world. Generic spatial-instance saves now export only `spatial:` entries.
- Behaviour change: field planning ignores moving bodies and per-agent collision masks. Motors' local avoidance handles crowds. See `docs/navigation.md`.

## Shared renderer/camera boundary — 2026-11-10

- Added the separate Basement rendering package and exposed `basement.render` / `basement.camera` in the new runtime. Only the Canvas backend owns contexts; appearance producers submit pooled data packets and ordered passes.
- Added cached geometry/materials, image/target ownership, clips, gradients, text, shadows, dashes, capability checks and fresh-surface backend preparation. Visibility queries use the same physical world index.
- Camera following and coordinate conversion are independent of drawing and physical state. Surface changes retarget the central mouse adapter. The regular new-runtime example now draws by packets.
- Existing classic artwork and production boot still need class conversions. No WebGL implementation is claimed. The complete contract is in `src/engine/basement/rendering/README.md` in the checkout.

## Shared controls service — 2026-11-10

- The game runtime now owns the canonical Basement `controlSystem` through `basement.controls`; the controls package is separate from physical simulation. Its API is documented in `src/engine/basement/controls/README.md` in the game checkout.
- Classic callers use the same class under the existing name. New runtime polling, edge lifetime, focus/cancellation, touch ownership and held-input suppression are centralized; old game-specific input policy conversion remains pending.

## Runtime coordinator — 2026-11-10

- Added optional private `step_authority` for runtime-owned worlds; direct unauthorized stepping rejects before commands or time advance. Standalone callers remain unchanged, and physical saves do not serialize or release clock authority.
- The game checkout now contains `src/engine/game-engine.mjs (engine root)` and its level/system lifecycle API, executable multi-level example and acceptance tests. This coordinator uses the canonical Lobby and one native world; production class conversion/boot replacement remains pending.

## Playable apartment cutover — 2026-11-10

- Bundled the native runtime into the playable build; Directory-authored apartment actors now own official bodies, one shared index and one simulation clock.
- Added engine layout compilation, grip geometry, force-limited springs, bounded directional/rescue placement, projectile muzzle clearance, facing controls and explicit command commits.
- Replaced apartment furniture response with engine constraints; connected automatic doors, curtain cloth, native snapshots, scene cleanup and render snapshots. Furniture-attached lighting shares the prop body.
- Added generated-game and Chromium acceptance coverage. Other maps, street actors, full combat/story and cosmetic parity remain pending; no global retirement is claimed.

## Composite mass batch — 2026-11-09

- Added optional `combine_mass` mounts and `getMassProperties`: cached aggregate mass, local/world center, parallel-axis inertia and contributing body count without overwriting configured masses or identities.
- Shared contacts, force/impulse commands, joints and free integration now use the aggregate center. Combining child forces route to the independent root at the child's position. Nested contributions are counted once; inactive children and noncombining links are excluded.
- Vehicle/character acceleration and braking use their own configured mass as a force budget; traffic stopping predictions account for carried weight. Bicycle yaw uses an intrinsic-inertia torque budget, and tyre/joint lever arms use the aggregate center.
- Added opt-in torque-limited character facing with `movement.physical_turning`, allowing off-center loads to resist turning.
- Inelastic capture merges momentum at the mounted placement; combined release inherits velocity by default. Snapshots restore relationships without replaying capture. Prescribed pose/exit edits remain placements, not simulated actuators.
- Official vehicle seat APIs accept the mass option, and the browser preview exposes it. The actual classic game still uses its legacy world; a new generated-game ownership gate reports that directly.

## Attachment ownership batch — 2026-11-09

- Added prescribed body mounts with stable identity, parent-composed render interpolation, inherited activity, safe path/endpoint checked detachment, lifecycle cleanup and snapshots.
- Reserved pending mounts prevent duplicate ownership/cycles; subsequent pending commands retain creation/registration order. Mounted body motion commands cannot override the attachment.
- Native vehicle seat APIs now use Directory seat layouts and engine attachments; mounted pedestrian behavior suspends ground decisions. Occupied replacement is rejected before mutation.
- Mounted traffic controllers release junction reservations instead of blocking other drivers while carried.
- Bicycle steering now drives canonical angular velocity through tyre grip; the world integrates rotation once. Mounted point velocities therefore include the same yaw used by vehicle motion. Steering feel/tuning needs validation during live cutover.
- Classic seat and muzzle world transforms now call shared Basement geometry. Its legacy passenger synchronization and body-ownership switch remain unfinished.

## Factory/caller cutover batch — 2026-11-09

- Added stateless authored-path projection and local-pose transformation queries. The same import-free module is consumed by the classic build and ESM clients.
- Directory now owns general vehicle creation, purpose metadata, owned/taxi/mission presets, and safe official body replacement. Ambient capacity and cleanup apply only to ambient vehicles, with pending-spawn reservations.
- Street population policy no longer advances the physics clock; the application explicitly steps its owner world.
- Live classic vehicle callers now share one explicit legacy constructor boundary; taxi summoning delegates from UI to its service and Basement geometry. This is production caller consolidation, not a completed replacement of live physics ownership.

## Street-client follow-up — 2026-11-09

- Added protected entity `physics_system` ownership, movement-contact prediction through a cached shared-grid motion envelope, native dodge requests, suspension of motor control for physical knockback, and engine contact speed telemetry.
- Added direct fixed-orientation translation sweeps for circles/polygons, fixing a pedestrian/car-corner convergence failure caught by the street browser client.
- Official game-side ESM TrafficVehicle/Pedestrian subclasses and managers now consume these APIs. Their source, Directory definitions and client documentation live outside this reusable folder.
- Current single-file game loading and legacy classes remain pending production cutover.

## 0.3.0 — 2026-11-09

- Added distinct collision/render/light bounds in the single index, physical pair filtering, point/viewport queries, contact priorities and symmetric body exclusions.
- Added prismatic sliding joints and automatic template-declared joints/motions with rollback and spawn-relative default anchors.
- Added two-axle tyre impulses, load/grip/wetness telemetry, and persistent vehicle state.
- Added native traffic itineraries, moving-body prediction, signal stops, conflict reservations and clearance-checked authored passing routes.
- Added collision-pipeline scripted motion/orbits and anchored cloth meshes with wind, world contact, owner exclusions, lifecycle cleanup and snapshots.
- Replaced sampled teleport endpoint searches with convex occupied-interval union, including compound blockers and narrow free landing gaps.
- Expanded Directory templates for all six migration groups; added an explicit legacy retirement audit.
- The classic-script game and its old entity classes have **not** been switched over. This release supplies native capabilities; it is not a completed six-group migration.

## 0.2.0 — 2026-11-09

- Added the official `gameEntity` base and `gameElements` owner; specialized elements now inherit it directly and register by construction.
- Added prop/static/trigger/decoration elements, default nonphysical spatial membership, scoped lifecycle/event cleanup and constructor rollback.
- Reserved entity identity/components/transforms against subclass shadow fields and rejected legacy physical aliases.
- Added generic data-only `assetLibrary` inheritance/resources and Directory-owned definitions referencing existing game database chapters.
- Added entity identity to queries/events and snapshot format 2 with subclass/data restoration that does not replay gameplay constructors. Applications reconnect subscriptions after loading.
- Breaking pre-integration change: `createProjectile` returns `gameProjectile`, `createHitVolume` returns `gameTrigger`, and specialized constructors take `(elements, packet)`. No legacy wrapper/adoption route is provided.
- Kept the current game's entity classes and generated HTML unchanged pending their official rewrite/onboarding.

## 0.1.0 — 2026-11-09

- Added an independent native-ESM Basement physics package with no game/global/browser dependencies.
- Added authoritative body handles, one shared spatial index, shape detection/sweeps, contact response, body commands and lifecycle events.
- Added baseline character/vehicle/path/projectile controllers, constraints, particle pools and anchored chains.
- Added query/awareness APIs, nonphysical spatial registration, rendering snapshots and versioned state save/load.
- Added reference documentation, architecture/behavior/migration/status pages, executable examples, contract tests and a spatial benchmark.
- Left the current game's runtime and generated HTML unchanged. Detailed traffic, tyre, Flit and cosmetic parity are explicit next-stage work.
