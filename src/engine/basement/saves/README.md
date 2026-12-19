# Saves (LV0 Basement)

The game-wide save envelope, `saveSystem` in `index.mjs`. Any system keeps its part of the game in a named
**section**; a save is one envelope of every section, written to a **slot** in a storage the game hands in. A load
reads the envelope, brings it up to date through its migrations, runs every section's `check`, and only when all pass
restores each section, so a bad save changes nothing. A new game resets every section. The service names no game
and is never stepped: the game calls it, between steps (from a UI event or a system hook), never during `render`.

The engine holds one as `engine.saves` (also `engine.basement.saves`) and keeps two sections of its own in it:
`world.clock` (the world's clock, `engine.time.state()`) and `world.weather`. A new game puts both back as they
were when the engine was made. See `src/engine/API.md`, *Saves*.

## Making one

`new saveSystem({storage, prefix, version, migrations, now})`, or `new gameEngine({saves: {...}})` with the same fields.

| Field | Default | Meaning |
| --- | --- | --- |
| `storage` | `memoryStorage()` | Where the text goes: `{read(key), write(key, text), remove(key), keys()}`. `webStorage(localStorage)` wraps a page's Web Storage; the Basement reads no page globals, so the game hands it in |
| `prefix` | `'saves'` | Keeps this game's slots apart in that storage: a slot is the key `prefix:slot` |
| `version` | 1 | The envelope's own version, for whole-save migrations |
| `migrations` | `{}` | `{from: save => save}`: each takes a save of version `from` to `from + 1` |
| `now` | `Date.now` | The time written as `saved_at` |

## Sections

`saves.section(name, {capture, restore, reset, check, version, migrations, order})` returns the call that removes it.

| Field | Meaning |
| --- | --- |
| `capture()` | The section's data now, as JSON data (it is copied, so later changes do not reach the save) |
| `restore(data, save)` | Puts the data back; `save` is the whole envelope |
| `reset()` | New-game state; also used when a save was written before the section existed |
| `check(data)` | Optional: throws to refuse bad data. Every section's check runs before any section restores |
| `version`, `migrations` | The section's data version (default 1), and `{from: data => data}` steps up to it |
| `order` | Restore order, lower first (default 0). The engine's world sections are -100 |

A section name is lowercase (`a-z 0-9 _ . -`), once per service.

## Calls

| Call | What it does |
| --- | --- |
| `save(slot, {label, meta})` | Captures every section and writes it to `slot`. Returns the envelope |
| `load(slot)` | Reads, upgrades, checks and restores `slot`; null (changing nothing) if it is empty |
| `read(slot)` | The upgraded envelope without restoring it (for a load screen's details) |
| `capture({label, meta})` / `restore(save)` | The same without storage: an envelope in memory, for autosaves, tests or a cloud save |
| `upgrade(save)` | Runs the migrations; throws on a save newer than the game, or a missing step. Sections no system keeps are dropped |
| `newGame()` | Resets every section, in order |
| `list()` | Every written slot, newest first: `{slot, label, saved_at, meta}`; an unreadable one carries `error` |
| `has(slot)` / `remove(slot)` | Whether a slot holds a save; empties it |
| `on('saved' \| 'loaded' \| 'new_game' \| 'removed', fn)` | Hears each one; returns the call that stops listening |
| `sections`, `version` | The kept sections' names in restore order; the envelope version |

## The envelope

```json
{ "format": "engine.save", "version": 1, "slot": "slot_1", "saved_at": 1765163000000, "label": "Silver Queen · 340 PP",
  "meta": {"map": "apt_949"}, "sections": {"world.clock": {"version": 1, "data": {"year": 2087, "...": 0}}} }
```

Tests: `tests/saves.test.mjs`.
