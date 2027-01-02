# Frame profiler

In the preview, open **Settings → Profiler** and choose **Compact** or **Full**.
Drag the numbers or graph with a mouse or finger. The arrow shows or hides
the scrollable breakdown. In Full mode, click or tap a category to expand it.
Open **Rendering** and choose **Looks**, **Backend** or **Level**. Tap
again to fold a row. Categories start closed and keep their state across
refreshes and changes of rank. Choose **Off** in Settings to close the panel.
The preview keeps its mode and position in local storage when available.

FPS and milliseconds use the last 30 frame intervals from the Lobby, including
display waits. The graph shows 48 intervals with a 60 FPS guide. Full mode
refreshes the ranked rows every 300 ms. `summary(30)` averages frame work
and operation self times over the last 30 recorded frames, counting a missing
operation as zero. The three most expensive categories are gold. A category
adds its descendants' self times once. Each bar uses the same scale. The
frame work total also includes time outside measured operations. A dash
means no sample for that task in the window, including filtered tasks.
A measured time under 0.005 ms rounds to 0.00.

**Device speed** is for when every row grows at once, which no one row can explain.
About once a second, outside the measured frame, the HUD times a fixed sum that never
changes, and shows the device's speed now against the best it has seen (kept between
visits). Under 100% the device itself has slowed (heat, battery saving, another app), and
the same work takes longer. Its rows hold what else moves the whole tree: **Steps / frame**
(a slow frame catches up on more simulation steps, so Physics and Systems grow with it),
**Ms / step** (whether one step got dearer), **Shapes & pictures** drawn, the **Resolution**
in use, and **Outside & waiting** (the frame's time less its work: the browser, the other
overlays and the wait for the display).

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
| physics | step, collisions, solver, constraints, constraint_sync, cloth_forces, traffic, rigs, particles |
| navigation | findPath, astar (planner calls on cache misses) |
| rendering | looks, level, halos, end, backend, lighting, shadows |
| rendering.backend | setup, transforms, clipping, shapes, styles, pictures, build, vector, sprites, text, soft, soften, composite, grade, webgl, effect_&lt;type&gt; |
| rendering.level | night, grid, rooms, occlusion, layer, live_lights, surface_lights, submission, glare, particles, particle_lights |
| rendering.looks | visibility, artwork, components, materials, projection, meshes, effects, submission |
| agents | drive, walk |
| systems | systems.&lt;registered ID&gt;.&lt;hook name&gt; |

### Rendering → Looks

The HUD adds the following self times to the remaining self time of
`rendering.looks` (shown as **Other looks**, including per-entity setup).
Use `rendering.looks.*` to select its children, or set that switch to false
alongside `'*': true` to leave their cost in the parent.

| Operation suffix | Work timed |
| --- | --- |
| visibility | Querying visible entities through the camera and world grid |
| artwork | Drawing assets, component art steps and still picture lookup |
| components | Assembling layers and joints, culling parts, sorting and preparing poses |
| materials | Named material lookups and texture resolution on submitted packets |
| projection | Building raised sides, facades and solids used for occlusion |
| meshes | Reading cloth and mapping mesh vertices into drawing steps |
| effects | Preparing halos, pulses, night masks, weather on tops and ground lights |
| submission | Packing and submitting drawings, sides, tops and picture references |

The backend can paint a cached picture later. That work stays in
`rendering.backend`. Final sorting, drawing halos and collecting lights
also have separate rows. For example, light collection under a ground
light contributes to **Lighting** once, even though Looks calls it.

### Rendering → Backend

Both Canvas and WebGL time the synchronous work inside `render(frame)`.
The HUD sums the following operations and the parent's remaining self time
(**Other backend**). A renderer that only records packets can leave all the
time in the parent. The share of time spent waiting on the graphics driver
can vary by machine. A slow drawing call can include deferred earlier work.

| Suffix | Work timed |
| --- | --- |
| setup | Frame validation inside the renderer, surface setup and pass clears |
| transforms, clipping | Positioning packets and applying clips or stencil masks |
| shapes, styles | Drawing geometry and applying paint and blend state |
| webgl | WebGL shape buffer uploads and draw calls, including stencil work |
| pictures | Cache lookup and stamping pictures |
| build, vector | Building new pictures and drawing uncached fallback artwork |
| sprites, text | Image and text draws, including associated uploads |
| soft | Entire draws with material blur or shadows, including their source shapes |
| soften, composite | Softening a layer, then combining layers and resolving targets |
| grade | Grading under a layer mask |
| effect_&lt;type&gt; | Individual effects on layers or the frame, such as `effect_bloom` |

Picture builds and fallback draws include their internal drawing work.
Custom backends can ignore the optional phase callback. Sorting and
validation before the backend call stay under **End**.

### Rendering → Level

The active map's `render` hook prepares the night and particles. Its
remaining self time appears under **Other level**. **Lighting** and
**Shadows** retain their own times, including when called by this hook.

| Suffix | Work timed |
| --- | --- |
| night, grid, rooms | Night settings, visible grid tiles and moving lights, room darkness |
| occlusion | Ordering the covers and glowing surfaces prepared during Looks |
| layer | Building light tiles, keys and the list of light-layer commands |
| live_lights | Building live light shapes and reusable light stamps |
| surface_lights | Reapplying light to elevated surfaces and masking glows |
| submission | Opening the light pass and submitting its draw commands |
| glare | Preparing and submitting glare |
| particles, particle_lights | Particle geometry and submission, and separate light indexing and matching |

### Reading other operations

For the full cost of a physics tick, read `physics.step.total_ms` divided by
its count from the frame's operations table. The HUD shows self time, so
constraint solving, endpoint synchronization, cloth preparation and collisions
now appear separately. The solver row includes its remaining bookkeeping.

To time additional synchronous code, wrap it in
`profiler.measure('maps.stream', () => stream(bounds))`. It returns the callback's result
and propagates errors. In hot loops branch on `profiler.recording` before creating callbacks.

For adjacent sections of a hot loop, `profiler.phases(run)` passes a
synchronous callback to `run`, or null outside a sampled frame. Call
`phase?.(name)` to finish the previous section and start the next with
one clock reading. `phase?.(null)` ends the section. Returning or throwing
also ends it. Keep the callback local to that call. Nested `measure` work
is deducted from the active section. A section's count records intervals,
so it can differ from the number of entities, packets or frames.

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
