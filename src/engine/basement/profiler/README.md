# Frame profiler

In the preview, open **Settings → Profiler** and choose **Compact** or **Full**.
Drag the numbers or graph with a mouse or finger. The arrow shows or hides
the scrollable breakdown. Choose **Off** in Settings to close the panel.
The preview keeps its mode and position in local storage when available.

FPS and milliseconds use the last 30 frame intervals from the Lobby, including
display waits. The graph shows 48 intervals with a 60 FPS guide. Full mode
refreshes the ranked rows every 300 ms. `summary(30)` averages frame work
and operation self times over the last 30 recorded frames, counting a missing
operation as zero. The three most expensive rows are gold.

Each engine exposes a profiler at `engine.basement.profiler`. It starts disabled.
For example, in the built preview's developer console, run

```js
const profiler = preview.basement.profiler;
profiler.configure({
    enabled: true,
    sample_every: 3,
    history_frames: 120,
    operations: { 'physics.*': true, 'physics.traffic': false, 'rendering.backend': true }
});
```

After the game runs for a few frames, inspect the newest sample.

```js
profiler.configure({ enabled: false });
console.table(profiler.history().at(-1)?.operations);
```

Pass the same options as `new gameEngine({ profiler: options })`. Configuration changes
apply between frames. They retain previous samples and restart sampling with the next
accepted frame. Call `clear()` to empty the history. By default every accepted frame is
sampled and the last 120 samples are kept.

## Selecting operations

An empty operations object selects all. A nonempty object selects only matching names
unless it contains `'*': true`. An exact name wins over the longest matching group.
Each new operations object replaces the previous switches.

| Group | Operations |
| --- | --- |
| lobby | simulation, render |
| controls, ui, audio | controls.poll, ui.update, audio.update |
| physics | step, collisions, solver, constraints, constraint_sync, cloth_rest, cloth_forces, traffic, rigs, particles |
| navigation | findPath, astar (planner calls on cache misses) |
| rendering | looks, level, halos, end, backend, lighting, shadows |
| agents | drive, walk |
| systems | systems.&lt;registered ID&gt;.&lt;hook name&gt; |

For the full cost of a physics tick, read `physics.step.total_ms` divided by
its count from the frame's operations table. The HUD shows self time, so
constraint solving, endpoint synchronization, cloth preparation and collisions
now appear separately. The solver row includes its remaining bookkeeping.

To time additional synchronous code, wrap it in
`profiler.measure('maps.stream', () => stream(bounds))`. It returns the callback's result
and propagates errors. In hot loops branch on `profiler.recording` before creating callbacks.

## Reading a sample

The Lobby starts timing after the FPS limiter and finishes after the end-frame hook.
This excludes waiting between frames and pre-limiter polling while paused. A frame can
have several simulation steps or none. Direct calls outside the loop can be grouped
with `profiler.frame(() => { engine.updateState(); engine.render(); })`.
Failed frames are discarded.

Each sample contains a frame number, elapsed `duration_ms` and an operations table.
Each row has a call count, inclusive `total_ms`, `average_ms` and `peak_ms`.
Use `self_ms` to exclude nested measured work. `frame_percent` divides self time by
measured frame duration. Unselected child work remains in the selected parent's time.
These are elapsed times on the calling thread, including measurement overhead.
They do not measure GPU completion or asynchronous work. History returns a detached copy.
