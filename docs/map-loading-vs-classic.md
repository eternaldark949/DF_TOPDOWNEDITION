# Map loading: classic and the new engine side by side

Written 2026-12-16 to keep what was found between sessions. Read it before changing how a map loads, streams or
draws, and before any work on the city's speed. Numbers were measured on the branch behind PR 180
(`claude/project-thread-dypwag`) at that date. The rules themselves are in
[READ-FIRST/ENGINE-ARCHITECTURE.md](../READ-FIRST/ENGINE-ARCHITECTURE.md) and [READ-FIRST/ENGINE-API.md](../READ-FIRST/ENGINE-API.md),
which win over this note.

## The idea: a map is a map

ETERNAL's design is that an indoor map and an outdoor map load and run in exactly the same way. The new engine does
this today:

- **One loader.** `mapInstance` (`src/engine/basement/maps/system.mjs`) builds every map. `kind` and `setting`
  (`interior` or `exterior`) are labels for the game. They never choose a loading path.
- **One level class.** `mapLevel` (`src/engine/lobby/runtime/map-level.mjs`) enters every map. The preview registers
  one subclass, `mapPlace` in `tools/preview/play.mjs`, for all 21 maps, and no code checks a map id.
- **Size decides, not type.** Every map is cut into regions (1024 units by default) and built within 4096 units of
  its focus. A cafe (1200 × 1000) is smaller than that radius, so it is simply built whole. The city
  (33,000 × 33,000) streams.
- **Switches turn systems on.** What runs on a map is its `switches` record: the city has `light_grid`, `lighting`,
  `day_night`, `weather`, `traffic` and `walkers`. The apartment has only `lighting`. The nightclub has `light_grid`
  and `lighting`. The same code runs whatever the switches name.
- **One drawer.** Floors, walls, props, lamps and buildings all become entities in the one physics world and the one
  spatial grid, and they are all drawn by `renderSystem.drawLooks`.

## How classic did it

Classic was not "a map is a map". It had three loading paths and many map-id checks.
(`reference/classic/engine/map-loading.js`, about 1,750 lines.)

1. **The apartment had its own path.** `_doLoadMap` starts with `if (mapId === 'apt_949') return this._enterApartment(spawnAt)`.
2. **The city had its own path.** `if (mapId === 'sdc')` runs the city's procedural generator (`CityLayout`, the
   road network, buildings, lamps and foliage) the first time. It keeps the result in `_hubCache`, so every later
   visit restores it without rebuilding anything (the "fast path").
3. **Every other map** was built from `MAP_DATA` plus `createMapEntities(mapId)`.

After that, the shared part still asks which map it is. It checks `activeMap.id === 'sdc'` for the Ollo door, the
scrapyard, missions, bounties and the ambush. It checks `type === 'outdoor'` or `'indoor'` for weather, lamps and
drawing. The city's traffic and walkers are only reset when the new map is not the city.

Classic also had **two drawers**. The city's ground was drawn by `GroundBaker` (512 px tiles, painted once and
stamped). Indoor floors were painted canvases from `INTERIOR_ART` (`engine/interiors.js`), released per map by
`MAP_BAKES`.

## Why classic runs the city so well

Classic's speed in the city came from shortcuts that only work because the city was treated as a special case:

| Classic | What it saves |
| --- | --- |
| The whole city is built once and kept in memory (`_hubCache`). Nothing streams while you walk or drive. | No building work during play at all. |
| Static things (walls, buildings, lamps) are plain lists, not physics bodies. Each draw layer has its own `RenderGrid(400)` that returns what is in view. | Drawing walks only what is on screen, layer by layer. |
| Fixed draw passes in a fixed order: ground tiles, floor zones, pavements, crosswalks, building bases, props, cars, people, building tops, glow. | No sorting of everything on screen against everything else. |
| Zoom levels of detail (`_zoomLOD`) cap the work: at most 40, 18 or 10 lit lamps, and 5, 2 or 1 sign layers, by zoom. | A far zoom costs about what a near one does. |
| One canvas pixel per CSS pixel (it never read `devicePixelRatio`). | A third to a quarter of the pixels the new engine drew at Sharp (2×). |
| The world stepped 30 times a second. | Half the simulation work of 60 steps. |

## What the new engine pays for being general

These are the costs of the "a map is a map" design, so a fix should keep the design and attack the cost:

1. **Everything is an entity.** Each floor step, building, lamp and prop is a body in the physics world and the
   spatial grid, with a look drawn every frame. Classic's static lists cost nothing until drawn.
2. **The city streams during play.** Classic built the city once. The new engine builds and releases regions
   while you move, inside a 3 ms budget per step (`mapStreamBudget`). Measured in Node on a desktop
   (map building only, no drawing or simulation), moving a focus east from the city's spawn for 10 s:

   | Focus speed | `setFocus` per step, mean | p95 | Worst step | Regions built / released |
   | --- | ---: | ---: | ---: | ---: |
   | 600 units/s | 0.58 ms | 2.1 ms | 11 ms | 33 / 16 |
   | 1,500 units/s | 0.87 ms | 4.3 ms | 13 ms | 78 / 57 |

   The worst steps go over the 3 ms budget because one region's entities are built as a whole. On a phone, expect
   several times these numbers. Every new entity also needs its picture painted the first time it is seen, which is
   on top of this.
3. **One draw order for everything.** In the height view, `occlusionOrder` orders every visible footprint against
   the others. It is now remembered between frames (see `docs/performance-investigation/phone.md`, December 14),
   but it is still work classic never did.
4. **Generic art is dearer than hand-tuned art.** Classic's art was written for each thing. The new art is drawing
   data turned into packets and pictures (`picture-store.mjs`). PR 257 (Codex, open) works on exactly this: reusing
   ground, distant cars and walk poses while driving.

## What each map builds on entry

Measured in Node on a desktop (`new mapInstance` with the map's Directory data, no drawing):

| Map | Size | Built on entry | Time to build |
| --- | --- | --- | ---: |
| `cozy_cafe_interior` | 1200 × 1000 | 56 entities (2 regions, the whole map) | 19 ms |
| `apt_949` | 1400 × 900 | 121 entities (2 regions, the whole map) | 32 ms |
| `moon_city_nightclub` | 1600 × 1200 | 350 entities (4 regions, the whole map) | 251 ms |
| `sdc` (the city) | 33,000 × 33,000 | 698 of 4,143 entities (27 of 839 regions) | 2,444 ms, plus 118 ms to read the definition |

The city takes about 2.4 s to enter on a desktop, behind the fade, and it pays that again on every visit. Classic
paid its city build once and then restored `_hubCache`. The nightclub is slow for its size because of its 224 lamps.

## Why streaming is slow (profiled 2026-12-16)

A Node CPU profile of the 1,500 units/s drive above (streaming only, no drawing) splits the 460 ms of `setFocus`
like this:

1. **Deep copies of shared data, about 45 %.** Each entity costs 1 to 2.5 ms to build (a parked sedan 2.1 ms, an
   SUV 2.6 ms, an arcade 1.8 ms, a street lamp 1.1 ms). Most of it is `structuredClone`. `resolveTemplate` runs
   `mergeDefinition`, which clones the whole template and then clones each override again, nested objects more than
   once. Then the body config and the components are cloned again. Every sedan copies the same frozen sedan data,
   drawing steps included.
2. **Region bookkeeping on every step, about 30 %.** `setFocus` measures its distance to every region of every tier
   (839 in the city), and `#regionBounds` turns each key back from text (`"3,4".split(',').map(Number)`) each time.
   That costs about 0.25 ms a step even when standing still, 60 times a second.
3. **The budget is checked only between regions.** A region is always built whole, so a busy one runs past the 3 ms
   budget. That is where the 11 to 13 ms worst steps come from.
4. **Not in this profile:** the first paint of each new entity's picture when it comes into view.

Entering the city (2.4 s) has its own causes. `buildMapPackets` turns all 3,455 city placements into packets
(`objectPacket`) on every entry, not only the nearby ones. Each one clones its catalog record and components
(`structuredClone`, about 1.6 s), and fits bounds and reach by walking every point of its drawing (`fit` in
`rendering/looks.mjs`, about 0.7 s). Two sedans with the same look give the same answer, but it is worked out again
for each.

Classic paid none of this during play, because it never built anything after the first visit.

## Ideas that keep "a map is a map"

None of these is done. Each would work for every map, not only the city:

- **Remember a built map between visits**, as classic's `_hubCache` did, but for any map: keep the resolved
  definition, and possibly the built regions, keyed by map id. Entering the city again would then cost close to
  nothing.
- **Share frozen templates instead of copying them.** Copy only what an entity changes. This removes most of the
  per-entity cost above.
- **Keep region bounds as numbers**, worked out once per region key, not parsed from text each step.
- **Build a region in slices** so no step goes past the stream budget (the 11 to 13 ms worst steps above).
- **Resolve each object packet once per catalog record and look**, and build placements' packets lazily by region.
- **Treat still things as still.** Floors, walls and buildings that never move could be drawn from per-region
  baked layers, the way classic's ground tiles and the light grid already work, instead of each being a look
  every frame.
- **Levels of detail by zoom, as data.** Classic's lamp and sign caps could become a map or renderer setting that
  every map reads.

## Entering the city, measured again (2026-12-18)

The city had grown to 7,111 object placements (3,455 on December 16): 1,791 tree pits, 1,188 kerb drains, 967 street
planes, 398 oaks, 316 arcades and 391 lamps among them, but only 142 different record-and-look pairs. Entering it took
about 14 s in Node on a desktop: `new mapInstance` 11.3 s (each placement's `objectPacket` cloned its template and
walked its whole drawing for its reach), the light grid's `attach` 2.1 s (the same glow worked out for every lamp),
the street network 0.6 s and the first light grid bake 0.5 s.

Two changes keep "a map is a map" and work for every map:

- **`objectPacket` works out each record once.** What a record makes besides its pose is kept per data source,
  template and the record's own fields (pose and `data` aside), frozen and shared. `shareParts` knows those shared
  parts by the object, without writing them out as text. `new mapInstance` for the city: 11.3 s to 1.5 s.
- **Frozen steps glow the same wherever they stand.** `entityEmitters` finds a frozen drawing's or shared part's
  emitters once at the origin and moves them into place. The light grid's `attach`: 2.1 s to 0.6 s.

The city's packets came out identical, and its emitters the same to a millionth of a unit. Entering the city now costs
about 3.7 s on the same desktop, and it is still paid on every visit: remembering a built map between visits
(classic's `_hubCache`, for any map) is the next idea above. Entity creation (`resolveTemplate` cloning a template
for each of about 700 arriving entities, 0.7 s) and the street network (0.6 s) are what is left of the build.

## How these numbers were taken

Each map was built in Node with the same setup as `src/game/data/tests/maps.test.mjs`: a `physicsSystem` on
`createEngineRegistry` of every library, then `new mapInstance(physics, mapDefinition(...), {door_kinds, make_object})`,
timed with `performance.now()`. For streaming, `map.setFocus([{position, velocity}], {budget_ms: 3})` was called
600 times (10 s at 60 steps), moving the position east from the spawn each call. These are desktop timings without
drawing, so compare them with each other, not with a phone.

## Wet vehicle lights

The preview reuses the renderer's visible lights before the night layer. It skips reflection work
in daylight or on dry ground. Lamp gradients are cached by bulb appearance and placed at each
interpolated position below the vehicle. This avoids another search of the map or a full reflection
pass. The streaks follow weather wetness wherever cars go, including off-road. They do not mask
against individual paving materials. In a local Node sample of 12 bulbs (median of nine batches of
200 frames), preparing packets took about 0.04 ms per wet frame with cached gradients and 1.33 ms
when rebuilt. This excludes drawing and spatial queries. No simulation step was added.

## Night light transitions

The off-screen limit selects targets. A lamp losing its place can still draw for 0.2 seconds as it fades.
The renderer keeps only the preceding frame's candidate phases. No new map query or simulation step runs.
In Node, applying the fade to 200 live lights with 100 alternating every 15 frames took about 0.034 ms
per frame (median of nine batches of 1,000 frames). This excludes sorting, shadow work and drawing.

## Wall trim, windows and pictures indoors (2026-12-21)

Classic drew its indoor windows (`IndoorWindow` in `reference/classic/world/rooms.js`) as flat strips on the wall line,
with a cone of daylight thrown into the room. Here a map's walls carry a facade like a city building's: `wall_look.facade`
lays trim along every wall, and `wall_panels` hang windows and pictures at set spots (`spots` on a facade panel). Nothing
new is made at load: the builder adds the panels to the wall pieces it already makes, and where each spot falls along its
wall is worked out once per wall and kept with the wall's bays. The apartment's eight full-height wall windows use `wall_panels`. The veranda railing replaces the other two classic window sites.
The light they threw into the room is not ported yet.

What it costs, in Node on the apartment (a 1400 × 860 view panning across the living room, 200 frames after 40 to warm):
building the looks on the recording backend (no pictures, so every wall's faces are rebuilt each frame) went from about
11 to 13 ms a frame to about 14 to 17 ms; the whole frame on the Canvas backend (napi canvas) stayed within its noise,
17 to 21 ms either way. The leaning walls are rebuilt as the camera moves, so their art is too; a painting shorter on
screen than its `detail` (6 px) is drawn as its plain frame.

### The city below the veranda (2026-12-22)

Classic's `CityView` (`reference/classic/buildings/city-view.js`) built its own small city past the railing from the
hub's kit (generic buildings, ground painters, lamps, trees, cars), drawn at half size, baked once and slid by a parallax
of 0.35. Here the veranda looks out onto the city itself: the apartment's `views` record names a stretch of `sdc` (Hotel Dr.
and its junction below the Silver Queen), and the map level builds that stretch from the city's own data in a world of its
own as it enters, draws its looks a share a frame, keeps them as one picture and lets the world go. So whatever the city's
data or assets show on that street, the veranda shows too. The city's own kinds of car drive Hotel Dr. and West Ave both
ways, as classic's did: kept apart, stopping for the junction's lights, coming round again out of sight. At night its
street lamps and the cars' lights light the dark (stamped, since they slide), its lit windows shine, and the window stays
as dark as the city's own night. Not in the view yet: classic's people on the pavements, its signal heads and rooftop
beacons, and its look-out lean at the railing.

What it costs, in Node: making the city's world takes about 1 second (behind the level change, first visit only:
a view is kept), and building the stretch, drawing its looks and its 8 kinds of car about 1.8 seconds more spread over
some 160 frames, the slowest share about 65 ms. Drawn, it adds about 12 ms a frame on the Canvas backend (napi canvas,
software) with some 19 cars in view, and moving the cars and placing their lights about 0.1 ms.

### Veranda wall profiles
The map builder expands each profile after cutting openings. The apartment keeps its three existing
outer wall bodies, with the rails, posts, panes and lighting as layers of those bodies. The spacing
calculation runs at map build time. Drawing the additional layers still costs time as the camera moves.

### City entrances
Classic draws the entrance glow over the ground. In the city the landmark paving has positive
thickness, so changing the order of flat markers alone left the cafe mat obscured. The marker's
height now clears that paving. It uses the same three layers and existing trigger body.

### Vending and refill cabinets

The ten outdoor pairs are regular streamed object placements on existing pavements.
Each has a static collision box and a detailed front panel. Each vending cabinet streams three directional lights with its region. The top
repeats the brand and product bays because the front narrows near the camera centre.
The street cabinets leave at least 70 units of pavement in front of their bounds.
Interaction uses a 48-unit collision-bounds query in the spatial grid. A Chromium
sample beside the lobby cabinet took about 0.01 ms per lookup (median of 11 batches
of 1,000, including a second bounds read since removed). This excludes drawing.

A front under 52 projected pixels tall uses simplified shelf and stock shapes. The full
front covers them above that threshold and in the shop. With one cabinet 180 units
from the camera, eye height 600, a horizontal pan in the recording renderer produced
206 packets at about 2.0 ms per frame, versus 208 at about 2.2 ms before the glass
work (median of seven batches of 70 frames after warm-up, excluding rasterization
and night lighting). The fully detailed view costs more.

## Lamps on the walls indoors (2026-12-21)

Classic's walls were flat lines, so its lamps never needed to light a wall's face. Here a wall taller than the night's
`covers` gets the dark laid back over it, and only a light above its top relit it, so indoor walls and doors stayed dark.
A map's `night.wall_light` lets each lamp put a share of its light back on the faces turned toward it. Built per frame
from the faces the camera sees: in Node on the apartment at night (napi canvas, 1400 × 860, panning), the frame went from
about 66 to 74 ms to about 75 to 84 ms with it on (one fill per lamp over all the faces it lights, not a clipped circle
per face, which had cost about 23 ms more); about 170 of the frame's 1,500 packets are the lamps on the walls.

## Driveways (added 2026-12-24)

A map's `driveways` are worked out once, when the map's packets are built (`drivewayPlan`): the kerbs they open are cut,
their ground is added as floor steps, and the placements in their way are never made. Nothing runs per step, and a map
without driveways skips it. In the city the two at Moon City add eight floor steps to 683 and leave out six placements.

One with a `through` (2026-12-27) adds one lane to the street network when the map loads. Per step, only a car at its way in or
out looks for people (one grid query), and a lane is asked to let someone in only while a car is waiting there.

## What filled the picture cache (2026-12-24)

At 192 MiB the city's cache still reached its ceiling within a short walk in the rain. Three things filled it:

- Rain wets the ground in 16 steps (`COVER_STEPS`). Each step drew every lot's ground anew under a new key and left the
  old tiles behind until the ceiling pushed them out. The renderer now retires a floor's old tiles when its shapes change.
- A lot whose pavement runs round a block kept a full-size empty tile for each square of its middle. They are left out.
- A wall's top that is one plain rectangle was kept as a picture, up to 21 MB. It is drawn as a rectangle.

Measured in the city at night in the rain, limit 192 MiB, software Canvas at 1280 x 800: standing for 25 seconds went from
125 MiB to 31, and the most held on a 4,200 unit trip north from 187 MiB to 52.

## Indoor maps and going between maps (2026-12-24)

- **Doors renamed every light.** In the Demoness Palace and the House of Death doors never quite settle, and each stir had
  every lamp in reach cast its shadow again. The outline came out the same (3,300 of 3,300 casts in 30 seconds) but as a
  new array, which named new pictures: about five a frame. The same outline now keeps its array, and a shadow is named by
  its points. With her kept alive at the door for half a
  minute at 900 x 640, the palace holds 23 MiB, not 192, and draws a frame in 53 ms, not 67; the House of Death 20 MiB,
  not 192, and 68 ms, not 95 (software Canvas, two cores).
- **Older maps stayed until the limit pushed them out.** A map level now names its place on entering
  (`render.setPicturePlace`): this map's pictures and the last one's stay, older ones go.
- **A floor was named by a count**, so going back painted its ground again. It is named by what it is drawn from. In clear
  weather, going back to the city now paints none of its ground again; in rain a new step of wetness still does.

Measured with a 192 MiB limit.

## The Moon City front (2026-12-24)

ETERNAL's phone drew the club's front at 22 to 40 frames a second. The frame's cost was the game's own work, not its
pixels: the resolution fell on its own and nothing got faster. The front drew 2,190 shapes a frame, a street 325 to 710.

- **Bulbs one by one, twice.** A layer that glows is not kept as a picture, so every bulb and letter was a fill of its
  own, and again to cut it out of the night. Plain fills of one paint are now joined into one path (`batchShapes`), and
  the cutouts whatever their colour. 1,195 shapes are left. It costs no picture memory and stays sharp at any zoom.
- **One pulsing window drew the whole building anew.** Parts were kept between frames only when nothing pulsed. They are
  now kept at full strength and only the pulsing layer is dimmed.
- **The camera never arrived.** It eased by billionths of a unit for seconds after she stopped, and each step undid what
  was kept. It lands within 0.01 of a unit.
- What holds still keeps its outlines (`retainPath`), so the backend keeps its paths.

Drawing's own work a frame (pixels made tiny, 851 x 393, two cores, medians of four runs): standing 51 to 32 ms, walking 58
to 46. Still separate: the walls' gradients (about 575 shapes), the valet posts among them (171).

### Why it slowed from 40 to 22 frames a second in one spot

Every row of the HUD's profiler grew at once within a minute (Rendering 1.6 times, Lobby 1.9, Systems 2.4, Physics 3.5) with
nothing new on screen. Four and a half minutes in that spot, on the build of the screenshots and on the one after it, show no growth:
shapes, pictures, memory and particles hold level, and the work a frame does not rise. Opening the panel's rows adds 1 to 3 ms.
Slowing the processor on purpose (1.8 times) makes every row grow together (2.0 to 2.4 times), as the phone's did. So the likely
cause is the phone running slower, not the game doing more. The profiler could not show that; its **Device speed** row now does.

## Grounds with lights in them (2026-12-29)

The front of the Double Nights Hotel drew about 5,900 shapes a frame at night, some 4,000 of them off the screen: 2,832 were
grass blades of its lawns. The grounds are one layer of 5,893 steps, 488 of which glow, and a single glowing step kept the
whole layer from being stamped as tiles.

- **The plain part is tiled, the lights stay shapes.** Only grounds too big for a still picture; a light under something plain is
  painted in the tile, so nothing changes places (rendering README, Picture storage and reuse).
- **A tile paints only what reaches it.** Each tile used to draw every shape of its floor, clipped: 5,400 a tile here, again at
  every step of rain or snow. This one helps every tiled floor.

At 22:00 before the hotel (844 x 390, software Canvas, two cores, medians of four runs a build in turn): drawing 89 to 64 ms a frame
standing, 100 to 75 walking (one run each); shapes 5,929 to 1,835; about 11 MB more tiles. A tile of the grounds paints 269
of the 5,893 shapes on average, 1,081 at most, and comes out the same to the pixel. The club's front and a plain street are
unchanged within the noise.

## Parked cars (2026-12-29)

At the Ashgrove 104 of the 108 people and cars simulated are off the screen. Taken out of a scratch build one group at a time, in the
rain, the off-screen ones were 54 to 65% of a step: about 10 moving cars 22 to 39%, about 44 walkers 10 to 35%, about 55 parked
cars 12 to 19%.

- **Parked cars never slept.** They do now (physics CHANGELOG): all 58 there are asleep, a step makes 179 grid queries, not 291, and
  takes 4.7 ms, not 5.1 (means of four runs a build in turn, two cores). That is about 8%, less than taking the cars out suggested;
  profiled, what sleeping cars still cost is within the noise.
- Still to do: far-off moving cars, then walkers, stepped less often.

## Simulating at half rate (December 2026)

`engine.setStepRate(30)` (Simulation: Half in the settings) runs half the steps, each twice as long. In SDC in the rain, walking,
simulating one second of the game took 247 ms at 60 steps and 145 ms at 30 (three runs of each, taken in turn in one session,
on a computer without a graphics card): about 41% less. It is not half, because fewer steps of the same crowd each find more to do.
Drawing costs the same either way.
