# Decals (LV0 Basement)

Marks left on the world that fade, after classic's DecalSystem (its skid marks, blood and debris). Each mark is a
still decoration in the physics world, drawn from drawing steps, so the spatial grid culls and finds it like
anything else; a level that leaves takes its marks with it. It decides nothing about what leaves a mark.

```js
engine.decals.add({ position: at, rotation, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: 4, radius_y: 3, fill: 'rgba(110, 6, 8, .7)' }] });
```

| Call | What it does |
| --- | --- |
| `add({position, rotation = 0, elevation = 0, layer = -40, steps, seconds = 30, fade_start = .7})` | Leaves a mark drawn with `steps` (in its own space; each step's alpha is the fade, so put see-through in the colours), on look `layer` (-40: over ground dressing at -60 and rugs at -50, under furniture). It lasts `seconds` on the game's clock and fades out from `fade_start` of that. Past `max` (200) the oldest goes. Returns its entity. |
| `count` / `clear()` / `max` | How many are down; takes them all away; the cap. |
| `updateState(seconds)` | Ages, fades and removes them; the Lobby calls it after physics. |
