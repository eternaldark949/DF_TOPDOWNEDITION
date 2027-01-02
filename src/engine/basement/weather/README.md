# Weather (LV0 Basement)

The world's weather, `worldWeather` in `index.mjs`, after ETERNAL's Python 2.0 `worldSystem` and `weatherSystem`
(states CLEAR, RAINING, SNOWING; intensities LIGHT, NORMAL, HEAVY, HELLISH) and the first script's rain pool, which
grew and shrank towards its count. It moves no particles: physics does, and a map level with the `weather` switch sets
its systems' rates from `amount(state)`. It does not step itself: the Lobby's game loop calls `updateState(seconds)`
after physics each fixed step. The engine holds one as `engine.weather`; see `src/engine/API.md`, *The world's weather*.

## The record (`WORLD_WEATHER`, checked by `readWorldWeather`)

| Field | Default | Meaning |
| --- | --- | --- |
| `states` | `{clear: {}}` | `{name: {particles: [{system, area, at, margin}], sound?, cover?}}`: the particle systems each state brings, as a map's `particles` (a record or a `particle_system` id; `area: 'view'` falls over the camera's view), what it sounds like, and what it leaves while it lasts (below) |
| `intensities` | `{light: .35, normal: 1, heavy: 1.8, hellish: 3}` | `{name: scale}`: births as a share of the systems' own rates |
| `start` | `{state: 'clear', intensity: 'normal'}` | The weather at the start |
| `fade` | 6 | Seconds of play a change takes (0: at once) |

A state's `cover` is `{build, fade, tops?, above = 50, wet = 0}` (`wet`, 0 to 1: how wet the ground is under all of it, which `wetness()` gives): how much it has left on the world (snow settled, puddles
gathered) builds from none toward as much of the state as there is (`amount(state)`, at most 1) over `build` seconds of
play, faster as it falls harder, and goes again over `fade` seconds once the state is gone. `tops` names the
`weather_cover` laid over the tops of walled parts standing over `above` world units (snow on roofs); which surfaces
take a cover is their materials' `covers` (the rendering README, *Weather covers*).

A state's `sound` (`sound.mjs`, checked by `readWeatherSound`) is `{hum, level = 1, open = .5, drift?: {every: [s, s],
level, open}, drops?: [{sound, rate, scatter = 300}], indoors?}`: a `hum` held while the state lasts, louder (by the square root of
`amount(state)`) and brighter the more there is of it; its `drift`, a new level and brightness every so many seconds, up
to those shares either side of its own, which the hum glides to; and `drops`, each a sound played `rate` times a second
at the normal intensity, at chance moments within `scatter` world units of the listener. `weatherSound(audio, sound)`
plays one: `updateState(seconds, {amount, at, share = 1, panes})`, `stop()`. A map level does it for every state.

Its `indoors` is what it sounds like from under a roof: the same fields, with `far` (default .4) and `reach` (420). A map
level plays it in the rooms of a map without the `weather` switch, as much as `heardThrough(glass, at, {far, reach,
openness})` says: `far` of it anywhere in a room with a window, rising to all of it at the glass, times how open the doors
are to a window in another room. `{share, panes}`: the share, and the windows within reach that the `drops` land on, so
each tap comes from its side. Which windows a map has is `mapGlass` (the maps folder): every facade panel with `drops`. An
outdoor room (a veranda) sounds as outside does, and its door, open, lets that in; a map's `audio.roof` (0..1) drums
everywhere under it, windows or none. A room with neither is silent. INDOORS holds the two defaults.

States and intensities are open: any names, as many as the game wants. The Directory's `world_weather` resource kind is
this record.

## Using it

`state`, `intensity`, `changing`, `set(state, intensity, {fade})`, `amount(state)` (its share of the weather, fading in
or out, times the intensity's scale), `amounts()`, `cover(state)`, `covers()` (what drawing reads: `{cover: {state:
amount}, tops: {state: {cover, above}}}`), `wetness()` (0 dry to 1 soaked), `setCover(state, amount)`, `on('change', fn)`, `save()` / `restore(saved)`
(with the covers), `configure(record)`.

Tests: `tests/weather.test.mjs`.
