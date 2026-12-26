# The city in the new engine (December 7)

Why `DFAB Preview.html` runs the city (`sdc`) slower than classic, measured in headless Chromium (software canvas,
so read the numbers against each other, not as a real machine's), 1280×720 CSS pixels, standing at the spawn.

## What costs the most

1. **Resolution.** Classic never read `devicePixelRatio`: it drew one canvas pixel a CSS pixel (times its
   Resolution Scale, at most 1). The preview draws up to 2 pixels a CSS pixel, so on a high-DPI screen, or a
   Windows laptop scaled to 150% or more, it draws 2.25 to 4 times classic's pixels, and every layer, light and
   screen effect costs that much more. Drawing a night frame took 82 ms at 1×, 168 ms at 1.5× and 233 ms at 2×.
2. **The night's grade.** The frame started see-through, so the canvas backend kept its shape through the grade's
   hue and tint: two copies of the whole screen and two cuts a frame. The preview now starts each frame from the
   page's own colour (`render.setBackground`), which looks the same and skips them.
3. **The simulation**, about 6 ms a step here: the 26 walkers' rigs and IK (about a third), the cars, the agents'
   path checks, and the mouse's hover pick, which ran once a step. On a slow frame the loop catches up to 6 steps,
   so a slow frame also pays for 6 steps.

## Changed

| | Before (2×) | Sharp (2×) | Balanced (1.5×) | Classic (1×) |
|---|---|---|---|---|
| Night, drawing a frame | 259 ms | 203 ms | 149 ms | 82 ms |
| Day, drawing a frame | 128 ms | 127 ms | 102 ms | 61 ms |

- **Settings → Display → Resolution**: Sharp (the device's pixels, up to 2, as before and still the default),
  Balanced (up to 1.5) or Classic (one a CSS pixel, as classic drew).
- `render.setBackground(color)` in the Basement; the preview gives it its page colour.
- `controls.onHover` picks when the mouse moves, and while it rests at most 30 times a second.
- The developer bar's chips no longer blur what is under them (a backdrop blur is redone every frame).

## Not done yet (options)

- Walkers off screen could skip their rig, clip sampling and IK (an animation level of detail) and keep only
  their bodies moving. That is the largest share of the simulation, but it changes what the engine promises.
- An automatic resolution that steps down while the frame rate stays low.
- Film grain is a full-screen `mix-blend-mode: overlay` layer the browser blends every frame; turning it off in
  Settings is free to try.
