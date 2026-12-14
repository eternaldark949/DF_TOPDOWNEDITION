# Weather (LV0 Basement)

The world's weather, `worldWeather` in `index.mjs`, after ETERNAL's Python 2.0 `worldSystem` and `weatherSystem`
(states CLEAR, RAINING, SNOWING; intensities LIGHT, NORMAL, HEAVY, HELLISH) and the first script's rain pool, which
grew and shrank towards its count. It moves no particles: physics does, and a map level with the `weather` switch sets
its systems' rates from `amount(state)`. It does not step itself: the Lobby's game loop calls `updateState(seconds)`
after physics each fixed step. The engine holds one as `engine.weather`; see `src/engine/API.md`, *The world's weather*.

## The record (`WORLD_WEATHER`, checked by `readWorldWeather`)

| Field | Default | Meaning |
| --- | --- | --- |
| `states` | `{clear: {}}` | `{name: {particles: [{system, area, at, margin}], cover?}}`: the particle systems each state brings, as a map's `particles` (a record or a `particle_system` id; `area: 'view'` falls over the camera's view), and what it leaves while it lasts (below) |
| `intensities` | `{light: .35, normal: 1, heavy: 1.8, hellish: 3}` | `{name: scale}`: births as a share of the systems' own rates |
| `start` | `{state: 'clear', intensity: 'normal'}` | The weather at the start |
| `fade` | 6 | Seconds of play a change takes (0: at once) |

A state's `cover` is `{build, fade, tops?, above = 50}`: how much it has left on the world (snow settled, puddles
gathered) builds from none toward as much of the state as there is (`amount(state)`, at most 1) over `build` seconds of
play, faster as it falls harder, and goes again over `fade` seconds once the state is gone. `tops` names the
`weather_cover` laid over the tops of walled parts standing over `above` world units (snow on roofs); which surfaces
take a cover is their materials' `covers` (the rendering README, *Weather covers*).

States and intensities are open: any names, as many as the game wants. The Directory's `world_weather` resource kind is
this record.

## Using it

`state`, `intensity`, `changing`, `set(state, intensity, {fade})`, `amount(state)` (its share of the weather, fading in
or out, times the intensity's scale), `amounts()`, `cover(state)`, `covers()` (what drawing reads: `{cover: {state:
amount}, tops: {state: {cover, above}}}`), `setCover(state, amount)`, `on('change', fn)`, `save()` / `restore(saved)`
(with the covers), `configure(record)`.

Tests: `tests/weather.test.mjs`.
