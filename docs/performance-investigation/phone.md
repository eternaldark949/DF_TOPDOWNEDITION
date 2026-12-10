# The engine on a phone (December 10)

Item 8 of the plan to replace classic. `tools/bench-phone.mjs` plays the engine preview in headless Chromium
dressed as a phone (an 844×390 landscape screen at 3 device pixels a CSS pixel, touch) with its CPU slowed 4×, and
times each frame's simulation and drawing apart through the Lobby's own jacks. It changes nothing in the game.

```
node tools/bench-phone.mjs                       # every scene
node tools/bench-phone.mjs --scene boss --throttle 1 --profile /tmp/p   # one scene, full speed, a CPU profile
  --seconds 8  --warmup 4  --resolution 2|1.5|1|auto  --grain off  --hud off  --json out.json  --page file.html
```

| Scene | What it holds |
|---|---|
| `city-night` | The city at 22:00, standing at the spawn: 27 people and 14 cars round her |
| `city-walk` | The same, walking east along Hotel Dr. |
| `boss` | The Demoness and three gangers in her palace, a hazard laid, her pistol drawn (she takes no harm, so the fight runs the whole bench) |

## The budget

30 frames a second on a mid-range phone: **33.3 ms a frame**, the simulation's share under a third of it
(11 ms). The engine steps the world 60 times a second, so at 30 frames a second each frame owes two steps.

Headless Chromium paints in software and its throttle is a rough stand-in for a phone's CPU: the JavaScript the
engine runs (simulation and drawing) is what a phone pays too, but the browser's own painting and compositing,
which a phone's GPU does, is far dearer here and grows with the pixels. Read the numbers against each other.

## What cost the most

1. **The catch-up spiral.** A slow frame owed the world up to 6 steps and ran them all, which made the next frame
   slower. On the slowed CPU every frame ran 5.5 steps: 110 to 135 ms of simulation a frame in the city.
2. **Animating everyone.** The city keeps 27 people round her, almost all out of sight (they appear 750 to 1,500
   units away), and every one ran its clips, its IK feet and its steering each step: a third of a step's cost.
3. **The drawing**, 60 to 90 ms on the slowed CPU: stamping cached pictures (the ground, the light layers), the
   night's layer, and working out what each tipped limb covers for the draw order, from scratch every frame.
4. **Cars sweeping the road ahead** every step: a fifth of a city step once the people rested.
5. **Pixels.** Sharp draws up to 2 device pixels a CSS pixel: 1688×780 on this phone.

## Changed

- **Rigs out of sight rest** (Basement `rigs.setView`, handed the camera's view by the Lobby each step, 160 units
  past the edges). A rig out of it is not animated; its body walks or drives on. A humanoid resting lets its feet go
  and plants them again in sight. Root motion and physical chains always animate. `gameEngine({animation})` turns it off.
- **A step budget** (Lobby `STEP_BUDGET_MS`, 24 ms): a frame stops stepping once its steps take that long and drops
  the rest of the backlog. A machine too slow for the world runs the game slower for a moment instead of spiralling.
- **Tipped limbs kept between frames**: `drawComponents` keeps a bone's foreshortened steps for its pitch and lean
  rounded to 1/256, so their paths and the footprints the draw order needs are worked out once, not every frame.
- **Cars sweep a clear road every other step** (30 times a second); while anything is ahead, every step.
- **Auto resolution**, the new default in Settings → Display → Resolution: it starts at Sharp, steps down a rung
  (Balanced 1.5, Classic 1, then 0.75) after two seconds under 27 frames a second, and back up after four over 50,
  never to a rung that ran slow in the last half minute.

## Before and after

Means over 8 s after 4 s of warmup, Sharp (2×). "Engine" is simulation plus drawing a frame, the CPU a phone pays.

| Scene, CPU slowed 4× | Steps a frame | Simulation a frame | Drawing | Engine a frame | FPS |
|---|---|---|---|---|---|
| city-night | 5.52 → 1.82 | 135 → 35 ms | 79 → 62 ms | 214 → 97 ms | 2.6 → 4.1 |
| city-walk | 5.48 → 1.63 | 110 → 37 ms | 86 → 93 ms | 196 → 130 ms | 2.9 → 3.3 |
| boss | 5.50 → 2.27 | 57 → 35 ms | 81 → 73 ms | 139 → 108 ms | 4.7 → 5.5 |

| Scene, full speed | Simulation a step | Simulation a frame | Drawing | Engine a frame | FPS |
|---|---|---|---|---|---|
| city-night | 4.6 → 2.8 ms | 20 → 10 ms | 19 → 18 ms | 39 → 28 ms | 13.8 → 16.4 |
| city-walk | 4.2 → 2.5 ms | 14 → 8 ms | 13 → 14 ms | 27 → 22 ms | 17.5 → 18.9 |
| boss | 1.7 → 2.0 ms | 4 → 5 ms | 16 → 16 ms | 20 → 21 ms | 27.6 → 25.2 |

Runs of the same build differ by about 10 %, so the boss fight (everyone in sight, nothing to rest) is unchanged
within that; the city's simulation is about half. The FPS column includes this machine's software painting, which
takes most of each frame here (a whole 1688×780 canvas and the film grain over it).

## Not done yet

The phone budget is not met on this bench: drawing is now the largest cost the engine itself controls. Next:

- **Drawing.** The ground and light layers are stamped as many cached pictures each frame; baking what stands still
  under the camera into fewer, larger tiles, and the draw-order work (`occlusionOrder`), are the next targets.
- **A real phone.** Software painting hides what a phone's GPU spends compositing; the film grain (a full-screen
  `mix-blend-mode: overlay` layer) and the night's layers should be checked on a device.
- **The step rate.** The world steps 60 times a second; classic ran its world at 30 ticks a second. Halving the
  step rate halves the simulation, but changes how everything was tuned, so it is ETERNAL's call.
