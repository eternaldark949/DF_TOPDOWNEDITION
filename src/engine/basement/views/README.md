# Basement views: windows onto other maps

A map can look out onto another map: the street below an apartment's veranda is a stretch of the city itself, so every building, tree, lamp and parked car it shows is the city's own, and changes whenever the city's data or the assets it draws from do. `readMapView(record)` reads one of a map's `views`:

| Field | Meaning |
|---|---|
| `map` | The other map's id. Whoever builds the view gives its definition (the Lobby's `mapLevel.viewDefinition`). |
| `from` | `[x, y, w, h]`: the stretch of the other map seen, in its units. |
| `eye` | `[x, y]`: where in the other map the viewer stands (default the middle of `from`). Its walls lean away from the eye, as seen from there, and the eye is the point `at` places. |
| `at` | `[x, y]`: where the eye lands in this map. |
| `scale` | This map's units for one of the other map's: a street seen from high up is small. |
| `turn` | Degrees the stretch is turned by (default 0): 180 lays what ran down the other map up this one. |
| `window` | `[x, y, w, h]`: where in this map it shows. It is cut to this, and at night this map's dark is thinned over it to the other map's own night, with the sky. |
| `covered` | `[[x, y, w, h], ...]` (default none): parts of the window this map's own floor stands over, such as a bay built out into it. Nothing lit below shows there, and its night stays this map's; `mapView.open` gives the boxes left. |
| `parallax` | 0 to 1 (default 0): how far it follows the camera's way from `at`. 0.35 slides it a third as fast as the floor, so it reads as far below. It never slides past its own edges: a stretch wider than the window stops while it still covers it, a narrower one while it stays inside it. |
| `layer` | The look layer it is drawn at (default -100, under this map's floors). |
| `max_density` | The most pixels a unit of the other map it is painted at (default 0.75: a stretch is big). |
| `traffic` | `true` (the default) drives the other map's cars along the streets it shows (see Traffic); `false` leaves them still. |

`new mapView({view, definition, map_options, asset_library})` draws it. `prepare()` makes the other map in a world of its own (a standalone `physicsSystem` that is never stepped) with nothing in it built yet; that costs about what entering that map does, so a level calls it as it enters. `updateState({budget_ms})` then builds the stretch's regions alone and lists the things it shows, and draws those things' looks a few at a time (`renderSystem.collectLooks` with `only`), by day and at night for what shines through the dark (lit windows), until the budget is spent, and once the last is drawn puts them in order (`orderLooks`), keeps the lamps' lights and lets the world go: `ready` is then true and what is kept is data. In the city's case, a stretch 5,800 by 1,800 units, `prepare` takes about 1 second, and the rest (its 16,000 packets and 8 kinds of car) about 1.8 seconds in shares of up to 65 ms, on a laptop. Drawn, it is one picture: `picture(camera, {part: 'day', resolve})` is a picture packet of its look, under `matrix(camera)` (the eye at `at`, turned, scaled and slid by the camera), cut to the window, painted once and stamped (`eager`, no finer than `max_density`), with `resolve` turning its packets into what the picture builds (`renderSystem.picturePackets`). At night `picture(camera, {part: 'night'})` is what shines through the dark, drawn after the night; `lights(camera)` are its lamps' lights in this map, as big as `scale` makes them, stamped since they slide; `nightArea(tint, sky)` is the area (as `nightAreas` gives a room's) that thins this map's night over the window to the other map's own (`darkness`, its tint's alpha) with the sky that dark, or null where nothing is thinned. Only point lights are kept; a car's beams and strip lights are left in its own map. What moves in the other map is not in the view; its own traffic is (see Traffic).


## Traffic

A view with `traffic` drives cars along the streets it shows, in the other map's own car looks: `carKinds(agents)` takes the car profiles of the other map's street life (its `agents`, the profiles on the car network), each in its looks, the busiest profile first, up to 8 kinds; `viewLanes(streets, box)` takes its roads' lanes through the stretch (and `reach`, 600 units, past it, so cars come in from out of sight), each way on the right hand of its heading, with where a car stops for a junction's light. While the view is drawn, each kind of car is made once for each way the lanes run, where such a lane crosses the stretch, drawn alone (`collectLooks` with `only`), its point lights kept, and taken away again. `viewTraffic` then moves them on the view's own clock (`mapView.step(seconds)`, which a level calls each step): a car every 1,500 units of lane at its profile's speed, kept its profile's `spacing` and 80 units apart, stopping at the stop line while the other way has the green (the other map's `agents.settings.signals` `green` and `clear` seconds, the way along x first), and coming round again behind the last once past the far end, out of sight. `mapView.cars(camera, {resolve, blend})` gives a picture packet for each car seen, just over the view's own look, its kind's look for its way at its place between its last two steps; `mapView.lights(camera, {blend})` adds their lights. Nobody in either map sees these cars: they are a picture of traffic. People on the pavements are not in it yet. `VIEW_TRAFFIC` holds the defaults (`every`, `kinds`, `green`, `clear`, `setback`, `gap`, `reach`).

## API

| Call | Result |
|---|---|
| `readMapView(record)` / `MAP_VIEW` / `new mapView({view, definition, map_options, asset_library})` | A window onto another map (see above). |
| `mapView.prepare()` / `.updateState({budget_ms})` / `.ready` / `.progress` / `.dispose()` | Makes the other map's world at once, then builds the stretch and draws its things' looks a share at a time; lets the world go once drawn, or when let go early. |
| `mapView.step(seconds)` / `.cars(camera, {resolve, opacity, blend})` / `.traffic` | Its traffic: moved on, its cars as picture packets, the `viewTraffic` itself (null with none). |
| `viewLanes(streets, box)` / `carKinds(agents)` / `new viewTraffic({lanes, kinds, settings})` / `VIEW_TRAFFIC` | The traffic's lanes, kinds of car and cars (see Traffic). |
| `mapView.matrix(camera)` / `.picture(camera, {part, resolve, opacity})` / `.lights(camera, {blend})` / `.nightArea(tint, sky)` / `.darkness` | What it draws where the camera is: the matrix from the other map's units to this one's, its look (`part: 'day'`) or what shines through the dark (`'night'`) as a picture packet cut to the window, its lamps' lights in this map, and how this map's night is thinned over the window. |

Imports `../physics/`, `../maps/` and `../rendering/`: it builds the other map with the map system and draws it with the render system. Run `node --test src/engine/basement/views/tests/*.test.mjs`.
