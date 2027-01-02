# Scenes (LV0 Basement)

A story's scenes as data, and the flags it remembers. `sceneSystem` in `scenes.mjs` plays a scene one fixed step at
a time; `storyFlags` in `flags.mjs` holds the flags. The engine holds one player as `engine.scenes` (also
`engine.basement.scenes`); the Lobby steps it first in the before-physics phase, so what a step tells people and the
camera to do is in place for every system that step, and a scene pauses with the game. The engine keeps the flags in
every save as the section `story.flags`.

The player names no game and no verb of one. It knows its own steps (below); every other step is a **verb** the
game defines by name: say a line, walk someone, move the camera, fade. A scene is written once, as data, and the
game's verbs make it happen.

## A scene

A Directory resource of kind `scene` (`scenesOf(registry)` lists them as `[id, record]`), checked by `readScene`:

| Field | Meaning |
| --- | --- |
| `steps` | The steps, in order |
| `name`, `group` | What a scene list shows |
| `flag` | Set when the scene ends (played or skipped); default `seen.<id>` |
| `start_when` | A condition: the scene starts by itself when it holds (checked every `trigger_every` s, 0.25 by default, while no scene plays) |
| `once` | With `start_when`: only while its flag is unset (default true) |
| `skippable` | Default true |
| `setup` | What a jump to the scene readies (`play(id, {jump: true})`): the game's setup reads it (a map, where she stands, who is there); its `flags` the player sets itself |

## Steps

A step is an object whose first key says what it does. Any step may also carry `when` (a condition: the step is
passed over unless it holds), `background: true` (start it and go straight on; whatever is left of it is finished at
once when the scene ends) and `note` (ignored). A step that is a `note` alone is the writer's comment and does nothing.

| Step | Does |
| --- | --- |
| `{wait: 1.5}` | Waits seconds of play |
| `{wait_until: condition}` | Waits until the condition holds |
| `{together: [step, [step, step], ...]}` | Runs each entry (a step, or a list of steps) side by side and waits for all |
| `{if: condition, then: [...], else: [...]}` | Branches |
| `{choose: [{text, then, when?}], ...}` | Offers a choice through the game's `choose` verb (it gets `choose`, the texts, and the step's other keys) and plays the picked option's steps. Its waitable's `value` is the index picked |
| `{label: 'top'}` / `{go: 'top'}` | Jumps to a label among the scene's own top-level steps |
| `{set: {met: true}}` / `{add: {jobs: 1}}` | Sets flags; adds to counting ones |
| `{play: 'other_scene'}` | Plays another scene's steps here, then sets its flag |
| `{end: true}` | Ends the scene |
| `{<verb>: value, ...}` | Calls the game's verb |

## Conditions

`"met"` (the flag is truthy), `"!met"`, `{flag: 'jobs', at_least: 3}`, `{flag, below}`, `{flag, is: value}`,
`{flag, set: true}`, `{not: c}`, `{all: [...]}`, `{any: [...]}`, or a test the game defines by name
(`defineCondition('near', fn)`; `{near: {...}}` calls it). Nothing in a condition computes: data names, the game decides.

## Verbs and waitables

`defineVerb(name, fn)` / `defineVerbs({...})`. `fn(step, run)` gets the step's record and
`run = {instant, scene, data, flags, time, test}`. It returns nothing (done at once) or a **waitable**:

| Field | Meaning |
| --- | --- |
| `done()` | True once it is over; the scene waits on it |
| `value` | What it ends with (a choice's index) |
| `updateState(seconds)` | Called each fixed step while it is waited on (a camera pan easing) |
| `finish()` | Jump to its end state at once (a skip) |
| `cancel()` | The scene was stopped |
| `must_wait` | True for a wait that cannot be hurried (a map loading): even a skip waits for it, and goes on after |

**Skipping.** `skip()` runs the rest of the scene at once: the waitable in hand is finished, every later verb is called
with `run.instant` true and must leave its end state at once (a walk puts them where it ends), waits pass. A skip stops
at a choice, which is offered as usual, and the scene plays on from there. So a skipped scene leaves the story where
playing it would, with no separate "after a skip" data.

## Calls

| Call | What it does |
| --- | --- |
| `define(id, record)` / `get(id)` / `has(id)` / `list()` | Scenes; `list()` gives `[{id, name, group, flag, played}]` |
| `defineVerb`, `defineVerbs`, `defineCondition`, `setSetup(fn)` | The game's half: `setSetup(fn(setup, run))` returns a waitable that readies the world for a jump |
| `play(id, {jump, data})` | Starts a scene (false while another plays); `data` reaches verbs as `run.data` |
| `skip()` / `stop()` | Skip as above; `stop()` abandons it where it is (its flag stays unset) |
| `playing` / `state` | The scene's id or null; `idle`, `setting_up`, `playing` or `skipping` |
| `test(condition)` | Whether a condition holds now |
| `missingVerbs()` | Verbs the defined scenes use that the game has not defined |
| `on('started' \| 'ended' \| 'stopped', fn)` | `{id, jump, data}` and `{id, skipped, data}` |
| `capture()` / `restore(flags)` | The save section's calls. While a scene plays, `capture()` gives the flags as they were when it began, so a save made in the middle of a scene replays it from its start |
| `updateState(seconds)` | The Lobby's call |

`storyFlags`: `get(name, fallback)`, `is(name)`, `has`, `set(name, value = true)` (`null` clears), `add(name, n)`,
`all()`, `count`, `restore(values)`, `clear()`, `on(fn)`. A flag's value is true or false, a number or a text; its
name is lowercase (`a-z 0-9 _ . : -`).

## Files and tests

`scenes.mjs`, `flags.mjs`, `tests/scenes.test.mjs` (`node --test src/engine/basement/scenes/tests/*.test.mjs`).
