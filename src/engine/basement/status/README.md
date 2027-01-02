# Status effects (LV0 Basement)

Timed changes to someone's properties, `statusSystem` in `index.mjs`. An effect is a record: how long it lasts, what a
second application does, and modifiers that multiply or add to named properties. The system keeps each holder's
effects and their time left; `value(holder, property, base)` is a property with every modifier applied, so nothing is
written over the holder's own value and an effect that ends leaves no trace. Holders are ids, so the state is plain
data for a save. It is stepped by the Lobby: register it as a system (its `afterPhysics` hook steps it with the game's
clock), or step it from your own system with another clock (the game steps the player's with the world's clock).

## The status effect record (`STATUS_EFFECT`, checked by `readStatusEffect`; the Directory's `status_effect` kind)

| Field | Default | Meaning |
| --- | --- | --- |
| `name` | (required) | What it is called |
| `label`, `color`, `icon` | null, null, `''` | What a screen shows while it holds (no label: shown nowhere) |
| `seconds` | null | How long it lasts; null until cleared |
| `stacking` | `'refresh'` | A second application: `refresh` (time starts over), `extend` (time added), `stack` (one more stack up to `max_stacks`, time starts over), `ignore` |
| `max_stacks` | 1 | For `stack` |
| `modifiers` | `[]` | `[{property, multiply?, add?}]`: per stack, all the multiplies and then all the adds |

## Calls

`new statusSystem({effects: id => record | null})`.

| Call | What it does |
| --- | --- |
| `apply(holder, id, {seconds})` | Gives the effect, as its `stacking` says; returns `{id, stacks, left}` |
| `clear(holder, id?)` | Ends one effect, or all of them |
| `has(holder, id)`, `active(holder)` | Whether it holds; `[{id, stacks, left, effect}]` |
| `value(holder, property, base)` | `base` with every modifier on `property` applied |
| `updateState(seconds)` | Moves the time on; effects that run out end (`expired`) |
| `state(holder)` / `check(state)` / `restore(holder, state)` | `[{id, stacks, left}]` for a save |
| `on('applied' \| 'expired' \| 'cleared', fn)` | Hears `{holder, id, ...}` |

Tests: `tests/status.test.mjs`.
