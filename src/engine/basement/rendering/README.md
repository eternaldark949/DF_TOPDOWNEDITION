# Shared rendering and camera API

`renderSystem` owns the active backend and rendering resources. `cameraSystem` owns the view and coordinate conversions. `renderFrame` collects data packets. `canvasRenderer` and `webglRenderer` are the drawing backends and `recordingRenderer` the headless one. These live in Basement and are exposed as `engine.basement.render` and `engine.basement.camera`.

The new runtime and its appearance example use this contract now. The classic playable game still draws most procedural artwork through old Canvas paths. Drone and VelvetCat have now moved to portable packets through this backend; other artist conversions remain. It does not claim all game drawing has migrated.

## Decisions and boundaries

- Only the backend obtains Canvas contexts or creates device-specific drawing handles. Game appearance classes submit geometry, materials, resource IDs and transforms. No Canvas callback, Canvas context, Path2D, native entity or image handle is carried through a frame packet.
- Switching backends is a light switch: `setRenderer(id)` between frames. Nothing upstream knows which backend draws: callers submit packets, ask `measureText` of the render system and read `getCapabilities()`. Blend names (`BLENDS`) and capability names (`CAPABILITIES`) are the engine's own; each backend maps them to its operations (Canvas's composite operations live inside `canvas.mjs`).
- One renderer is active. A replacement prepares on a new surface while the old one remains usable, then commits between synchronous calls. Switching backend IDs on the current surface rejects before initialization: browsers cannot give one canvas both a 2D and WebGL context. Disposing a context does not remove that browser restriction.
- Backends declare features. Unsupported geometry, gradients, clips, dashes, blend operations or targets reject before a frame is drawn. There is no automatic Canvas fallback disguised as another backend.
- Directory asset definitions remain the authoring source. The render service stores normalized descriptors; each backend owns decoded images, compiled geometry and offscreen/GPU handles. Backend replacement reconstructs resources from descriptors, not from a screenshot of the old renderer.
- Packets are copied into reused storage. Geometry/material resources can be registered once. Layers and depth sort stably within a pass; passes are ordering barriers. No style-based reordering crosses transparency or offscreen dependencies.
- Visibility queries use the native world's existing `spatial_grid` and `render` bounds. There is no renderer-owned obstacle/culling grid.
- Camera following reads native poses and advances on the existing fixed step. Drawing and coordinate queries do not move bodies or advance physics.
- Canvas drawing parity and performance for the existing rich artists still need class-by-class conversion and profiling. The new contract's pixel checks do not prove full-game artwork parity or an FPS improvement.

## Runtime setup

```js
const engine = createGameRuntime({surface}); // Directory composition; no getContext call
engine.basement.render.resize({width:800,height:600,pixel_ratio:devicePixelRatio});
await engine.basement.render.setRenderer('canvas',{surface});
// later, between frames: await engine.basement.render.setRenderer('webgl',{surface: freshCanvas});
await engine.loadLevel('some_registered_level');
engine.start();
```

The engine registers `canvas` and `recording`. A host that passes `new gameEngine({render: {create_surface}})` (a function of the renderer id that makes a fresh canvas and puts it on screen) switches with `setRenderer(id)` alone; `onSurfaceChanged` tells it which surface is live. Resources move to the new backend from their descriptors.

`surface` in the Directory factory selects the initial mouse input target. Successful surface changes retarget that shared mouse adapter automatically; a custom `controls.mouse_target` can instead be a stable viewport container. No game drawing class handles DOM listeners. The host measures/resizes its viewport and calls `basement.render.resize`; the service does not install its own animation clock or resize observer.

The earlier `render_target` constructor option was removed from the new runtime. Render hooks now receive `(context, blend, frame)`, with a packet builder as the third argument. They never receive the Canvas. This intentional new-runtime API change does not switch the classic playable boot.

## Frame submission

```js
render(context, blend, frame) {
    frame.clear('#101018'); // before any packets in this pass
    for (const {entity} of context.basement.render.getVisibleEntities({blend})) {
        const pose = entity.getRenderState(blend);
        frame.submit({
            type:'shape', geometry_id:'character:silhouette',
            material_id:'character:coat',
            position:pose.position, rotation:pose.rotation,
            layer:10, depth:pose.position[1]
        });
    }
}
```

Common packet fields:

| Field | Contract |
|---|---|
| `type` | `shape`, `sprite`, `text`, or `picture`. |
| `space` | `world` (default) or viewport-relative `screen`. |
| `layer`, `depth` | Finite numbers; lower first, then stable submission order. |
| `solid` | Optional `{hulls, z0, z1, box, eye, bias}`: what the packet fills, for the occlusion order (below). Packets that share one solid object move together. |
| `position`, `rotation`, `scale` | Local-to-world/screen transform; centers, radians, `[1,1]` default scale. |
| `matrix` | Optional six-number affine transform overriding position/rotation/scale. |
| `opacity` | 0..1; default 1. |
| `blend` | `normal`, `add`, `multiply`, `screen`, `overlay`, `soft-light`, `lighten`, `darken`, `source-in`, `source-out`, `source-atop`, `destination-in`, `destination-out`, `destination-over`. Canvas `copy` is not a packet blend: it would wipe everything under the layer; clear a pass or target instead. |
| `material_id` / `material` | Resource reference or inline paint/stroke settings; reference takes precedence. |
| `clips` | Intersecting local clip geometries/resource IDs, optional affine transforms, `nonzero`/`evenodd` rules. |

`shape` supplies `geometry_id` or inline `geometry`. Rectangles use `{type:'rect',size:[w,h],radius:0}` centered on the packet origin. Ellipses use `{type:'ellipse',radii:[rx,ry]}`. Paths contain data arrays:

```js
{type:'path', fill_rule:'nonzero', commands:[
    ['move',x,y], ['line',x,y],
    ['quadratic',cx,cy,x,y], ['cubic',c1x,c1y,c2x,c2y,x,y],
    ['ellipse',cx,cy,rx,ry,rotation,start_angle,end_angle,anticlockwise_0_or_1],
    ['rect',x,y,w,h],   // a closed box from its top-left corner, a subpath of its own
    ['close']
]}
```

A `sprite` supplies `resource_id`, `size:[w,h]`, optional atlas `source:[sx,sy,sw,sh]`, and normalized `origin:[.5,.5]` (default center; `[0,0]` is top-left). Resource IDs reference an image or an offscreen target. Instead of a resource, a sprite may carry `pixels: {width, height, data}`: a small image of its own (at most 1024 a side; `data` width × height × 4 RGBA bytes, rows top down, not premultiplied), drawn smoothly between pixel centres on both backends, which upload a data array once (WebGL keeps the 256 most recently drawn), so give a new array when the pixels change. It needs no registration, so a picture's build and the Canvas overlay boundaries can draw it; the light grid is drawn this way. `artScene.sprite(pixels, source, scale)` adds one, its `source` pixels with their top-left at the group's origin, `scale` local units a pixel. A `text` packet supplies a string, `font:{family,size,weight,style}`, `align:left|center|right`, and `baseline:top|middle|bottom|alphabetic`. Font families are resolved by the platform's loaded fonts; WebGL draws each line as a texture the platform rasterized.

Materials accept `fill`/`stroke` color strings or gradient data; `null` disables that paint. Other fields are `stroke_width`, `line_cap`, `line_join`, `dash`, `dash_offset`, `blur` (the packet is drawn blurred by this spread, Canvas's `blur()` filter, in pass-logical screen units like a shadow's; or `{spread: along | [along, across], angle}` for a directional blur, a streak along `angle` in the packet's own frame, which Canvas draws by stamping a scratch surface along the angle with the same Gaussian weights WebGL's passes take), and `shadow:{color,blur,offset:[x,y]}`. Shadow blur/offset use pass-logical screen units, independent of camera zoom, scaled for the actual target resolution. Colors use CSS color notation; a future backend must parse/implement the supported color contract.

```js
{fill:{type:'linear',from:[-10,0],to:[10,0],stops:[[0,'#f00'],[1,'#00f']]}}
{fill:{type:'radial',from:[0,0],to:[0,0],inner_radius:0,outer_radius:12,
       stops:[[0,'#fff'],[1,'#000']]}}
{clips:[{geometry_id:'mask:hair',transform:[1,0,0,1,2,0],rule:'evenodd'}]}
```

### Passes and offscreen targets

```js
frame.beginPass({target_id:'lighting:buffer',viewport:{width:800,height:600}});
// submit lighting packets; the backend draws to its private target
frame.endPass();
frame.submit({type:'sprite',space:'screen',resource_id:'lighting:buffer',
              position:[400,300],size:[800,600],blend:'add'});
```

A `picture` packet is art painted once and stamped every frame: `{type:'picture', picture:{key, bounds:[x,y,w,h], matrix, source, layered, build}, prepare}` with the common fields (no `material`). `build()` returns the packets the picture shows, in local units inside `bounds`; it is the one function a frame accepts, kept off the packet's data (a snapshot or a clone leaves it behind). The backend stamps it from its own picture cache (see `pictureCache`) under the packet's transform times `matrix`, only the part inside `source` when given (a tile of a strip), at the packet's `opacity` and `blend`; `prepare: true` only paints it ahead of need and draws nothing. The Canvas backend takes `new canvasRenderer({pictures})`, a `pictureCache` or the options for one, and starts its painting budget afresh each frame. The key must name everything the picture shows. A backend declares the `picture` capability.

```js
frame.beginPass({layer:{scale:.5, blend:'multiply', opacity:1}, clear_color:'#0a0c18'});
// submit the light layer: the dark, its cuts (destination-out), its colour (add)
frame.endPass();
```

A layer pass (`beginPass({layer:{scale = 1, blend = 'normal', opacity = 1, effects, grade, soft = 0}, clear_color})`) draws into a fresh off-screen surface the size of its enclosing pass (times `scale`, for a cheaper softer layer), cleared to `clear_color`, and `endPass` lays it over that pass at `opacity` with `blend`. With `soft` (a blur's sigma in the layer's own pixels, 0 to 8) the layer is blurred, its edge pixels repeated outward, before it is stretched (Canvas copies the layer over itself moved half a pixel, smoothed, so each pixel becomes the mean of the four it falls between, alternately down-right and back, `2·round(2·soft²)` times; WebGL blurs by the same sigma in its blur pass): a half-size layer stretched alone shows its pixels as steps, so the night's light layer is blurred by 1 (`NIGHT.soft`), as classic box-blurred its half-size light layer. With `grade` (a grade effect's fields, `type` left out) the pass under it is then graded as deeply as the layer covers each pixel (its alpha times `opacity`): a night's dark turns the picture toward its colour while what the lights cut out of it keeps its own. Canvas lays the hue and the tint each as the layer's shape filled with their colour, made at the layer's own size and stretched over the pass by the `color` and `multiply` blends (exposure, contrast and saturation take a full-size copy more): in the phone bench (software Canvas) the city's night grade costs about 10 ms a frame more than a grade on the whole frame; WebGL in one more full-screen pass, drawing the frame off screen while a layer under the screen has one (the screen cannot be read back). Its packets' blends act only on the layer, and its pictures paint their own base (`layered`), so a light layer's dark with its cuts can be cached. A layer pass takes no target or viewport and cannot open another pass. A backend declares the `layer` capability.

### Effects (`effects.mjs`)

Effects are done to a finished image: a stack is a list of `{type, ...fields}` applied in order. `EFFECTS` lists each type with its defaults, `effect(spec)` checks one (unknown types, fields or values out of range throw), `effectStack(value, resolve)` reads a list or a preset, and `validateEffectsPreset` checks an `effects` resource for the Directory.

| Type | Fields (defaults) | What it does |
|---|---|---|
| `grade` | `exposure` 0, `contrast` 1, `saturation` 1, `hue` `#ffffff`, `hue_amount` 0, `tint` `#ffffff`, `tint_amount` 0 | Exposure in stops, then contrast and saturation (CSS's brightness, contrast, saturate on straight colour), then `hue`'s hue and saturation laid over at `hue_amount`, each pixel keeping its lightness (CSS's `color` blend), then the tint multiplied in. |
| `vignette` | `strength` .5, `radius` .55, `softness` .45, `color` `#000000` | The edges drawn toward `color`: none inside `radius`, `strength` at `radius + softness` (fractions of the centre-to-corner distance). |
| `grain` | `amount` .08, `size` 1, `animated` true | Film noise laid over by overlay, each grain `size` pass units; animated grain jumps every frame. |
| `bloom` | `threshold` .65, `strength` 1.2, `radius` 8, `color` `#ffffff` | What is brighter than `threshold` (each channel) spread at `radius`, twice and four times it (weights .5, .3, .2) and added back at `strength`, times `color`: a tight core with a wide skirt. |
| `fog_glow` | `threshold` .45, `strength` 2, `radius` 40, `color` `#ffffff` | The same, spread once and wide: a haze around lights. |
| `star_glow` | `threshold` .75, `strength` 1.5, `length` 60, `rays` 4, `angle` π/4, `color` `#ffffff` | The bright part streaked along `rays` (2, 4, 6 or 8) rays `length` long, the first at `angle` radians. |
| `halo` | `radius` 6, `strength` 3, `color` `#e2ceff` | The layer becomes the soft glow round the outside of what it holds: its shape in `color`, spread at `radius` and added `strength` times over (clamped), with the shape itself cut away. A look's `halo` asks for it (see `drawHalos`); the defaults match how her lavender halo looked in classic, where its bloom brightened the glow classic's own numbers (a spread of 4.5, twice at .85) gave. Canvas works only on the part of the layer its packets reach, grown by three radii. |
| `bokeh` | `radius` 12, `blades` 6, `rotation` 0, `threshold` .6, `highlights` 1 | A lens out of focus: each light brighter than `threshold` becomes a sharp disc `radius` across in the shape of an aperture with `blades` sides (an even number, 4 to 12) turned by `rotation`, at `highlights` times its light, over the rest of the picture blurred soft. |
| `reflection` | `height`, `mask` (target ids, needed), `probe`, `plane` (target ids or null), `strength` 1, `fall` .75, `reach` 360, `steps` 32, `ripple` 0, `ripple_scale` .12, `time` 0, `hmax` 1024, `eye` 0, `lean` 1 | Screen-space reflection on a wet or polished floor (the reflection pass fills its targets; see Reflections). On each ground pixel the `mask` says shines and nothing stands on (the `height` target), it marches up in height to `reach`, `steps` samples: what stands at height t and mirrors into the pixel is drawn where c + (F − c) k(t) is, F being the floor point at c + (pixel − `fall` × t down the world's y − c) / k(−t) (c the camera, k the height view's scale from `eye` and `lean`; eye 0 draws flat). The first pixel whose height reaches t (and not more than a little past, so an overhang is passed under) is found closer by halving and its colour added at the mask × `strength`, fading with height; where nothing is met or the march leaves the picture, the `probe` target shows. Where the `plane` mask covers, a reflection plane draws instead. `ripple` px shifts each row by a sine at `ripple_scale` radians a pixel, moving with `time`. WebGL only. |

Stacks go three places:

```js
render.setEffects({preset:'engine:film', grain:{amount:.12}});   // the whole frame, every frame, until changed (null removes)
render.setLayerEffects(3, [{type:'grade', saturation:0}]);       // the packets of layer 3 alone
frame.beginPass({layer:{effects:[{type:'vignette', strength:.8}]}, clear_color:'transparent'});   // one layer pass
```

`effectsAt(stack, amount)` gives a read stack laid at `amount` (0 to 1): each effect's strengths (a grade's exposure, contrast, saturation, hue and tint amounts; a vignette's or a glow's strength; grain's amount) blended from none to its own, so a night's grade comes in by degrees at dusk. A preset is `{preset: id, ...changes}`: the `effects` resource `id` read from the world's data (`asset_library`), each of its effects taking the changes under its type; changing a type the preset lacks throws. The engine library ships `engine:film` (grade, vignette, grain), `engine:neon_night` (bloom, grade, vignette) and `engine:foggy_dawn` (fog glow, grade, vignette). The frame's stack is done last, over everything. A layer number's stack splits each frame pass where that layer's packets are (packets are sorted by layer first): they are drawn on a transparent layer pass of their own, the effects are done to it alone, and it is laid over what is under it; the packets above it carry on over the result. A layer pass's stack is done before it is laid over its pass. `frame.setEffects` and `frame.setLayerEffects` set them for one frame on a bare `renderFrame`; the finished frame carries `effects`.

A backend declares `effect:<type>` for each type it draws; the render system refuses a frame needing another. Canvas and WebGL draw them all alike (the grain is one texture, `grainPixels`, at the same offsets, `grainOffset`, on both). Canvas grades through its `filter`, turns the hue with one `color` fill, tints with `multiply`, rings the vignette with a radial gradient and lays the grain with `overlay`, keeping the image's shape; WebGL does each in one full-surface shader pass between two kept surfaces, the last written straight to the screen.

On an opaque Canvas frame, a wide bloom can reuse the next smaller bright image for each spread above the smallest size. The threshold still runs at half size and all three weights stay the same. Halving and stretching back adds about one pixel of variance on each axis, so the smaller blur uses `sqrt(sigma² - 1) / 2`. Canvas uses this path only when the first spread still has at least 1.25 pixels of blur at that size, to keep small highlights smooth. It sums the three spreads at the new largest size. Narrower blooms, transparent frames, layers and WebGL keep their original sizes.

The light effects follow one plan on both backends (`glowPlan`): the bright part is taken at half size (`thresholdFilter` on Canvas, the same sum in a shader on WebGL), halved again down to each spread's level so no blur there is wider than `GLOW_SIGMA` pixels (`STREAK_SIGMA` for a streak), blurred there (Canvas's blur filter, or Gaussian stamps along a ray; WebGL's blur pass, clear past the edges as Canvas's are), summed at the largest spread's size, and added to the image once (`lighter`). Bokeh follows its own plan (`bokehPlan`): the bright part is taken the same way and halved to the level where the radius is at most `BOKEH_RADIUS` pixels; the rest of the picture (the level less the bright part) is halved further and blurred there with its edge pixels repeated, so the frame's rim does not darken. The discs grow by dilation: each step keeps the brighter of the image and a copy moved by a whole number of pixels along one side of the aperture, 1, 2, 4… pixels with the last cut short, so a few steps per side build the whole polygon and a one-pixel light keeps its full brightness; whole-pixel moves keep the shape crisp, and a last move centres it. The base and the discs (times `highlights`) are summed at the level and laid over the image. Light adds to the alpha too, so on a transparent layer pass lay the layer with `add` or `screen`. Canvas keeps colour in 255ths and rounds each streak stamp, so its star glow runs about 5% brighter than WebGL's; everything else agrees within a few 255ths. Cost: WebGL pays one full-screen pass per effect. Canvas skips the shape-keeping copies when the screen is cleared opaque and nothing cuts holes in it, and skips a grade's filter when only its hue and tint change (each a single fill); a grade's filter runs on the GPU in an accelerated browser but is about 30 ms at 2400×1600 where Canvas is drawn in software, so a game falling back to software Canvas should keep to tints, vignettes and grain. In software at that size the light effects cost Canvas about 35 ms (bloom, fog glow) to 50 ms (star glow) and 70 ms (bokeh), most of it the one full-size add and the half-size bright pass; a GPU does them in well under a millisecond. Bokeh is the heaviest on WebGL: about 25 small passes (the level chain, the soft blur and two to four dilation steps per side), each cheap on a GPU but slow under a software rasteriser. Its Canvas and WebGL pictures agree except at a few disc rims, where a disc copies the rounding of its brightest pixel across its whole area.

`endPass` creates a continuation of the previous pass without clearing it. Default pass viewport dimensions inherit from the enclosing pass; supply dimensions explicitly when using a cache-sized coordinate system. Targets have fixed physical pixel dimensions, while pass viewport dimensions define logical coordinates. Scaling is handled by the backend. A pass cannot sample the target it is currently writing.

`beginFrame`/`endFrame`/`abortFrame` belong to the runtime's render lifecycle. Producers only clear/submit/open/close passes on the supplied frame. A producer failure aborts the partial frame and stops scheduling. Rendering is synchronous once resources are prepared.

## Art toolkit (`art.mjs`)

The shapes, effects and helpers the game's art repeats, as packets. Artists build in an `artScene` and submit what `finish()` returns; nothing here touches a canvas.

```js
const art = new artScene();
groundShadow(art, 0, 12, 14, 5);
art.enter({ position: pose.position, rotation: pose.rotation });          // like save + translate + rotate
art.outlined(roundRect(-10, -6, 20, 12, 3), '#6a4c93', '#1a1020', 1.5);    // fill and outline in one packet
art.fill(capsule([0, 0], [12, 4], 2.5), shade('#6a4c93', -0.3));
art.enter({}, { blend: 'add' }); glow(art, 0, 0, 30, '255,200,120'); art.leave();
art.leave();                                                               // like restore
for (const packet of art.finish()) frame.submit({ ...packet, layer: 20, depth: pose.position[1] });
```

| Member | Contract |
|---|---|
| `new artScene()` | An empty scene with the identity transform and style `{stroke_width:1, line_cap:'butt', line_join:'miter', dash:[], opacity:1, blend:'normal'}`. |
| `enter(pose, style)` / `leave()` | Open a group: the pose (`position`, `rotation`, `scale` or `matrix`) composes onto the current transform, and `style` overrides any style field. `leave` restores the transform, style and clips. Unbalanced groups throw. |
| `place(pose)` | Compose a pose onto the current group without opening a new one. |
| `clip(shape, {rule})` | Everything painted later in this group is limited to the shape (`rule` `nonzero` or `evenodd`: a shape with a hole cut in it keeps paint out of the hole). |
| `paint(shape, material)` | One shape packet: the group's transform, style and clips, with `material` over a default of no fill and no stroke. |
| `fill(shape, colour)` / `stroke(shape, colour, width)` / `outlined(shape, fill, stroke, width)` | The common materials in one call. |
| `text(string, x, y, {font, align, baseline}, material)` | One text packet at (x, y) in the group: `font` is `{family, size, weight, style, letter_spacing}` (letter spacing in px, 0 by default), `align` left, center or right, `baseline` top, middle, bottom or alphabetic. `material` defaults to a black fill. |
| `finish()` | The packets, in paint order. Throws if a group is still open. |

Shapes are arrays of path commands, so several can go in one paint call: `circle(x, y, r, start?, end?)`, `ellipse(x, y, rx, ry, rotation?, start?, end?, reverse?)`, `rect(x, y, w, h)` (one `rect` command) and `roundRect(x, y, w, h, r)` (top-left corner, the same circular-arc outline as a canvas `roundRect`; the radius is clamped to half the shorter side), `polygon(points)` (closed), `polyline(points)` (open, for strokes), `capsule(from, to, r)` (round-ended limb, cable or pipe), and `smoothShape(points)` (a closed blob through rounded corners). `linear(from, to, stops)` and `radial(from, inner_radius, to, outer_radius, stops)` make gradient paint. A paint call keeps the shape array it is given rather than copying it, so build a fresh shape for each call and do not change it afterwards.

Effects: `glow(scene, x, y, r, 'r,g,b', core = .35, {blend, alpha = 1})` is a soft round light that fades out at `r`, in the group's blend unless given one; `groundShadow(scene, x, y, rx, ry, {strength = 1})` is the soft dark ellipse that sets an object on the floor.

Colour: `hexToRgb(hex)` gives `[r, g, b]`; `rgbToHex(rgb)`; `rgba(hex or rgb, a)` gives a CSS string; `mix(a, b, k)` blends two hex colours; `shade(hex, k)` darkens toward black (k < 0) or lightens toward white (k > 0).

Seeded randomness, for procedural detail that is the same every frame: `seededRandom(seed)` returns a function giving numbers in [0, 1); `hash2(x, y, seed)` is a repeatable number in [0, 1) for a grid cell.

### Drawing calls and drawings as data

The readable way to draw. Each call takes one object: where the shape sits in the group's local space (around its origin) and how it is painted. A **drawing** is the same thing as data: a list of steps, each naming its `shape`, that `draw` paints, so a prop, a character part or an effect needs no drawing code.

```js
const art = new artScene();
art.drawRectangle({ x: -10, y: -6, width: 20, height: 12, radius: 2, fill: '#5a4632' });
art.draw([
    { shape: 'rectangle', x: -10, y: -6, width: 20, height: 12, radius: 2, fill: '$body' },
    { shape: 'group', x: 5, rotation: 1.57, steps: [{ shape: 'circle', radius: 3, fill: '$lamp', alpha: 0.8 }] },
    { shape: 'line', points: [[-8, 6], [8, 6]], stroke: '#2b2118', line_width: 1 }
], { at: [x, y], rotation, scale: 1, values: { body: '#5a4632', lamp: '#c9b28a' } });
```

| Call | Step `shape` | Fields |
|---|---|---|
| `drawRectangle` | `rectangle` | `x`, `y` (top-left), `width`, `height`, `radius` |
| `drawCircle` | `circle` | `x`, `y`, `radius` |
| `drawEllipse` | `ellipse` | `x`, `y`, `radius_x`, `radius_y`, `rotation` |
| `drawCapsule` | `capsule` | `from`, `to`, `radius` |
| `drawLimb` | `limb` | `from`, `to`, `radii` ([start, belly, end]), `belly_at` (0..1, default 0.3), `grow` (added to every radius, default 0: a sleeve or a boot over the limb): round at each joint, swelling between |
| `drawLine` | `line` | `points` (open; stroked black, 1 wide, unless told), `offset` (beside its path, on the +y side of a path along +x: a number, or `[start, end]` eased along it by vertex; `beside(points, offset)` gives those points) |
| `drawPolygon` | `polygon` | `points` (closed) |
| `drawCurve` | `curve` | `points` (closed, corners rounded) |
| `drawText` | `text` | `text`, `x`, `y`, `size`, `family`, `weight`, `style`, `align`, `baseline` |
| `drawGlow` | `glow` | `x`, `y`, `radius`, `color` ('#rrggbb' or 'r,g,b'), `core`, `alpha`, `blend` |
| `drawGroundShadow` | `ground_shadow` | `x`, `y`, `radius_x`, `radius_y`, `strength` |
| `draw(steps, {at, rotation, scale, values, materials})` | `group` | `x`, `y`, `rotation`, `scale`, `steps`, `clip` (one step, not a group: the group's steps paint only inside its outline, in the group's frame; a stocking's knit inside the leg) |

Paint fields on any shape: `fill` and `stroke` (a colour or a `linear` / `radial` gradient; black fill when neither is given), `line_width`, `line_cap`, `line_join`, `dash`, `alpha` (0 to 1), `blend`, `shadow` (`{color, blur, offset}`), `blur` (a soft edge: the shape is drawn blurred by this spread, in screen units like a shadow's; `{spread: [along, across], angle}` streaks it along an angle in the drawing's frame, for motion). An unknown field is refused, so a typo never draws silently wrong. `DRAWING` lists every step shape and the call it is.

`shoulder` on a closed step (rectangle, circle, ellipse, capsule, polygon, curve) draws it raised, the way a sketch shows depth from above with an inner outline: `{inset, shade = .5, top, edge, edge_width = .5}`. The shape is the foot of a rounded shoulder, shaded across by a gradient from `SHOULDER_LIGHT` (world `[√½, √½]`: lit from the top left, dark to the bottom right) up to `shade` black; the same shape set `inset` units in (`insetShape(shape, fields, inset)`) is its top, painted `top` (default the step's fill) with an `edge` line `edge_width` wide round it. The light is the world's, not the drawing's, so a car's shading stays put as the car turns; a still layer with a shoulder step is kept as a picture for each of 32 headings (`scene.light` gives the world's light in a scene's own frame, as such a picture is drawn), so its shade is never off by more than about 6 degrees. `readShoulder(shoulder)` gives the one form or throws; `$values` inside it are read like a fill's.

A string value `"$name"` in a step is read from `values`, usually a look's fields, so one drawing serves every variant of a thing; inside a `fill` or `stroke` object too (a gradient's stop colours, a pattern's texture `values`), so a texture is recoloured by the look.

### Materials, textures and looks (`looks.mjs`)

While recording a frame, `drawLooks` passes the world's `profiler` in the
options for `drawLook` and `drawComponents`. This splits their work into
[`rendering.looks.*` operations](../profiler/README.md#rendering--looks).
Only synchronous preparation counts here. Picture builders run under the backend.

A step's `material` names a material record, read through `draw`'s `materials` (an object, or a function of the name). `MATERIAL` lists what a material may hold: its `paint` fields (the same as a step's) and `other` (`kind`, and the physical `surface` that drawing ignores). A step's own paint fields win over its material's; an unknown material field is refused. A pattern is a fill: `{type: 'pattern', image, repeat, matrix}` repeats a registered image or target resource (`repeat`, `repeat-x`, `repeat-y` or `no-repeat`); `matrix` (`[a, b, c, d, e, f]`, from the image's pixels to the shape's space; default identity) sizes, turns and moves it, and it follows the shape's transform, so it turns and moves with its object. Backends declare it as the `pattern` capability (and `target` when it repeats a target).

**Textures.** A `texture` resource in the Directory is a surface that repeats, made from data: `{kind: 'texture', size: [w, h], steps, values, base, pixels_per_unit = 4}`. Its `steps` are drawing steps over one tile `size` world units across, with colours as `"$name"` read from `values`; shapes that cross the tile's edge come back on the other side, so it tiles seamlessly. A material (or a step) uses it with `fill: {type: 'pattern', texture: id, values, scale, rotation, offset}`; its `values` recolour it, so walnut and oak parquet are one texture with two materials. `render.resolvePaint(paint)` turns that into a pattern: the render system paints each texture once per set of values into a target of its own (`pixels_per_unit` pixels to a unit) and repeats it, so a recolour costs one more tile, not more drawing each frame. The first frame a tile is asked for, the texture's `base` colour stands in; its target is made after that frame (`render.texturesReady()` settles then) and painted at the start of the next, and painted again after a backend change. `drawLooks` resolves every packet's paints this way. `readValues(step, values)` is the `"$name"` lookup on its own.

An entity has a look when its `drawing` asset names a drawing resource (`{kind: 'drawing', steps}`). `renderSystem.drawLooks(blend)` draws every visible one into the open frame at its render pose, reading the `look` property: `{values, scale, layer, depth, visible, halo}`. A look with `halo` (`true`, or the halo effect's `{color, strength, radius}`) is also kept for `drawHalos()`, which draws those looks again after the night on a layer pass the `halo` effect turns into the ring round them (one pass per setting), so the glow reads by day and in the dark while the look itself takes the night like anything else; the Lobby calls it after the level draws its night. The Lobby calls it at the start of every frame. `drawLook(scene, entity, source, blend)` draws one. A bare material name in a drawing is in the drawing's own library (`qualifyResource(name, drawing_id)`).

`fitBounds(steps, bounds, {values})` fits the collision shape to a drawing, like Blender's collision bounds: `bounds` is one of `BOUNDS` (`circle`, `box`, `capsule`, `hull`, `parts`). `parts` is a compound of one box round each top-level step (each layer of a component is one), a box inside another left out, so a building collides as its wings and the lamps and bollards before it as themselves, and its forecourt stays walkable. It reads only the solid steps: the ones marked `solid: true`, or, when no step is marked, every shape except glows, ground shadows, text and lines. `drawingReach(steps, {values})` is the circle round everything painted, glows included, used as the body's render bounds so the camera keeps drawing it. `drawingOutline(steps, {values})` is the outline points of each step with its solid flag and `part`, the number of the top-level step it came from.

### Components (`drawComponents`, `componentSteps`, `foreshorten`)

An entity made of components (see the physics API's Components) is drawn by `drawLooks` too: `drawComponents(entity, source, blend, {joints, meshes, view, pictures, screen, time})` gives one `{height, depth, top, layer, component, sides, packets}` per visible layer (with `pictures` and a view, a big busy top gives its shapes as `floor` `{key, box, packets, matrix, k}` in place of packets, for `drawLooks` to stamp in tiles, see Picture storage and reuse; a layer `shown_when` a property only while `shownNow(entity, when)` holds: `"occupied"` while the entity's `occupied` is set, `"!occupied"` while it is not; a layer with a `pulse` `{period, low}` at the strength `pulseAt(pulse, time)` gives, swelling from `low` to full and back over `period` seconds of play (or with `on: [start, end]` blinking: full for that share of each period, `low` the rest), and never stamped as a picture; a layer with a `slope` `[across, down]` with its top in its own tilted plane, fitted through three corners of its box, and its walls rising to it corner by corner; and all of them, with a `look.lean`, in `leaningView(view, look)`, a view leaning that many times as hard), lowest base first, each placed at its component's `at` and `rotation` from the entity's pose (scaled by `look.scale`), or from the world pose `joints(name)` gives for a component on a rig joint. Heights are z in the world: a layer counts up from the entity's base (its `elevation`) or from its joint's `height`. A joint's `pitch` tips its bone out of the ground plane, so `foreshorten(steps, k, lean=[0,0])` (which `drawComponents` keeps between frames, `k` and `lean` rounded to 1/256, so a bone that holds still or swings slowly finds its steps, paths and footprints again) shortens every place along the bone (x, `from`, `to`, `points`) by `k`, the pitch's cosine, and keeps every size: a leg pointing straight down is seen as the round end of it. Under a leaning view the bone's far end is lower or higher than its joint, so `lean` slants each place by `[x, y]` per unit along the bone, onto where that height is drawn: a hanging thigh reaches the knee and the shin reaches the foot instead of each floating in its own joint's plane. What a tipped bone fills, for the frame's occlusion order, spans the heights along it from the joint to its far end, and carries its entity as its `body`: a figure's own parts keep the order their heights give them among themselves and are sorted only against everything else (weighed against each other, a thigh, a shin, a hand and a gown made rings, and breaking a ring put a hand, a sleeve or the skin over the top of a walking figure's chest whenever the camera stood ahead of or behind it); a round end drawn behind the joint (a limb's cap) is the joint itself and stays at its height, so a thigh swung back does not rise over the pelvis and draw over it. `drawLooks` submits each at `look.depth` plus its z, so higher parts draw over lower ones, across entities too; a `drawing` look stands at its entity's elevation the same way. With `{view}` (a `heightView`) each layer draws raised in the plane of its top and its `sides` show: a colour, a `"$look"` value, or `{material}` (a material id or a `"$look"` value naming one), painted in that material's fill. Leaning, parts at one height draw farthest from the camera first, and a component set on the entity above its base (a bottle on a tray) draws whole: its `depth` is that base, so a near bottle covers the foot of a far glass and its neck too. Parts rising from the entity's base (a building's floors) keep their own height as their depth, so they still sort with the rest of the world; a flat part on a joint (no `sides`) sorts by its top, the face seen from above, so a forearm swinging past a chest goes under it (the chest stands taller) though the forearm starts higher than the waist. A layer's `sides` (its walls) are drawn at its base's depth and its top at its top's height (`top`), so wherever walls of one height meet (a T in a floor plan), every face draws under every top and no wall looks taller than the one it joins. Faces go farthest first (by the distance from the camera to each face's nearest point, a hair over the base's depth), so a near wall's face hides the end of one butting into it from behind, and a wall stands over anything flat at the height it rises from (the top of the floor under it, the roof a setback stands on). A layer with sides can carry a `facade` (see the physics API's Components): its walls are split at their corners (a turn of more than 30 degrees; a curve or a rounded corner carries on round), each wall into equal bays and the layer into storeys, and its panels, piers and bands are painted on them with every point at its own height, so they lean exactly with the wall and wrap round a curved one. Which windows are lit is fixed by the wall, the bay, the storey and the facade's `seed`, so it never flickers. The art goes under the wall's shading; lit panels go over it. With `screen` (`{bounds: {left, top, right, bottom}, zoom}`, what the camera shows; `drawLooks` passes it) a still part (off a joint) whose box, leaning from its base to its top, misses the screen is not drawn at all, a facade is laid only on the stretch of each wall the screen shows, and a piece less than 0.6 px across or tall on screen is left out, so a wall far off or seen nearly edge on costs little. A part drawn whole keeps both at its base. A step with `mesh: {name, vertices}` (`readMesh` checks it) is drawn through a live mesh: `meshes(name)` gives that mesh's world points (`drawLooks` and `lookParts` give an entity's cloth of that name, where it is drawn this frame), and the step's points become those vertices, in order, brought into the part's own frame. A step placed at a spot (`x`, `y`: an ellipse, a group) moves to its one vertex, or midway between its two and turned along them (its own `rotation` is how it lies at rest). `drawLooks` reads each cloth once a draw, however many steps go through it. Without `meshes`, or when the entity carries no such mesh (a portrait, a chart), the step keeps its own `points`, its rest shape. A layer with a live mesh is never stamped as a picture, since it changes every frame. `componentSteps(components, source, {solid_only})` turns the components into one drawing in the entity's space (each layer a group), which `fitBounds` and `drawingReach` read; a component on a joint is placed at rest.

`drawComponents(entity, source, blend, {mirror})` draws the parts as a wet floor shows them: each layer `mirror` × its top's height down the world's y (in the plane k(−z) under a `view`), and a layer's walls as the faces of its hull that look down the screen, from where its base falls to where its top falls (`fallen(view, fall, z)` is that matrix). Each part also gives `peak`, its top's height.

## Height (`height.mjs`)

An attached entity inherits the nearest `look.lean` in its parent chain unless its own look supplies one.
Its drawing, occlusion bounds and pointer hits use that lean at the resolved attachment height.

The profiler's **Height & perspective** row includes wall faces and the footprints used to order overlapping parts. Each part keeps its complete world hulls. At a fixed height the view scales both axes uniformly, so projecting opposite corners of the world bounds gives the same box as projecting every vertex. Tipped bones keep the drawn box and use the shortened footprint for depth. Round outlines share unit samples at the existing facet counts.

When a changing pose needs both the local box and the footprint, the renderer resolves the drawing values and group transforms once. The box uses ordinary outline samples, including square corners on rounded rectangles. The footprint keeps its detailed curves. A shape enclosed by a larger outline contributes no extra wall, and the enclosure test stops at the first point outside.

For live meshes, each entity retains the last local pose per drawing through weak keys. Matching point coordinates or matching anchor positions and angles reuse the steps and their cached outlines. The renderer reads the vertices again on every draw, including when the simulation edits an array in place.

Art that stands up from the ground under a camera above it. A point at height `z` draws at `camera + (point - camera) * k(z)`; `heightScale(z, eye)` is that `k` for a camera `eye` above the ground (`eye / (eye - z)`, with heights past 86% of the eye held there). At one height that is a uniform scale about the camera, so flat things up there are drawn in world units under one matrix.

| Member | Contract |
|---|---|
| `new heightView({camera, eye, lean = 1})` | The view from `camera` ([x, y]). `lean` multiplies how far things lean (`k = 1 + (heightScale - 1) * lean`); `leaning(lean)` gives the same view leaning otherwise. |
| `k(z)`, `at(x, y, z)`, `scaled(x, y, k)` | The scale at a height, and where a point at a height (or in the plane of scale k) draws. |
| `plane(k)` | The matrix that draws world coordinates in the plane of scale k, for `artScene.enter({matrix})` or a picture's matrix. |
| `sees(face)` | Whether a face's outward side is toward the camera. |
| `silhouette(points, k)` | The convex outline a box covers from its footprint `points` up to the plane of scale k (what it hides of things behind it). |
| `wall(face, k)` | A wall from the face's foot up to the plane of scale k: `at(u, v)`, `quad(u0, u1, v0, v1)`, `line(u0, v0, u1, v1)` and `outline()` give points and shapes on it (u along the face, v up it); `length`, `depth` (how far its top leans) and `top`. |
| `tiles(face, z0, z1, {zoom, error, max, overlap})` | A flat strip of art laid on the face from height `z0` to `z1` in affine tiles, each small enough that its error on screen (times `zoom`) stays under `error` px and no larger than `max` [along, up]: `{u0, u1, z0, z1, matrix}` each, `matrix` drawing strip coordinates (x along the face from its first end, y down from `z1`) where the tile lands. Stamp the strip's rect `[u0, z1 - tile.z1, u1 - u0, tile.z1 - tile.z0]` (a picture's `source`) under it; `overlap` widens each tile so neighbours meet without a seam. Art baked once on a wall this way costs a few stamps a frame. |
| `fins(anchors, z0, z1, w, out, lit)` | Plates standing proud of a wall at each `{x, y, nx, ny}`: `{front, edge}` shapes. |
| `ledge(edges, z, out, th)` | A slab along `{a, b, nx, ny}` edges: `{top, band, lip}`. `veranda(edges, z, out, step, rh)` adds `{posts, rail}`. |
| `columns(points, r, z0, z1)` | Round columns: `{shafts, caps}`. `sills(windows, out)`: `{lip, shade}` under each window's bottom edge. |

`boxFaces(sections)` gives the outside walls of a block of rectangles (`{side, section, x1, y1, x2, y2, nx, ny}`), with the stretches where sections meet taken out. A shape that would be empty is `null`.

## Depth batches (`depth.mjs`)

Things that stand up toward the camera (trunk faces, posts, canopies) are painted lowest first, but a frame of them is hundreds of small shapes. `depthBatches(items, {lookback = 64})` groups `items` (`{z, key, box: [left, top, right, bottom], convex}`) for painting: lowest `z` first (ties in the order given), each group one `key`. An item joins the latest group of its key unless a group of another key painted after it overlaps the item; `convex` (its outline as `[[x, y], ...]`, when convex) makes that test exact, so shapes touching along an edge (the faces of one post) do not hold each other apart. A null key never groups (a picture). A group is one paint, so where its members overlap they are covered once: the same for opaque paint, so give translucent paint a null key. It returns the groups, arrays of items, in paint order; the artist paints each as one shape.

### Occlusion order

Heights alone cannot order a scene seen from an eye above the camera: a rail in front of a tall wall starts lower than the wall's foot, yet stands between the eye and the wall. `occlusionOrder(items, {solid, group})` keeps `items` in the order given except where what they fill says otherwise. `solid(item)` (default `item.solid`) is null or `{hulls: [[[x, y], ...], ...], z0, z1, box: [left, top, right, bottom], eye: [x, y], bias, body}`: its convex footprints in the world (a wall's foot is two points), the heights it spans, its box as drawn, the camera under the eye, a bias (its look's depth: solids of different biases are never reordered) and, optionally, a `body` (solids of one body are never weighed against each other, and keep the order given among themselves even when another solid stands among them: a gun on the hip may go over the hand and under the arm, but it cannot lift the head over the hair). A body whose solids say `rigid: true` (the parts of a look with `solid_body`: a car) is chained instead by their bases, lowest first, so a tyre's top, drawn at its own height, still goes under the body set over it. Items in a row that share one solid object move together; items of different `group`s (layers) are never compared. `canHide(a, b)` is false only when it is proved that `a` cannot hide any of `b`: when `a` is wholly lower than `b` (every sight line comes down from above), or when, for each pair of their footprints, a line holds `a` on the far side from `b` with the eye on `b`'s side (no sight line to `b` crosses it). Where two solids' boxes meet and one can hide the other but not the other way round, the one that can hide goes after; among the rest the given order holds, and where solids contradict each other (a cycle: several people's limbs, each body held in its own order), a piece of the cycle itself goes on, the earliest given that waits on no firm piece (else the earliest of the cycle). A piece that only waits on a cycle keeps waiting: a lamp's crossarm stays over the crowd round its post. This is exact for the height view's projection (any `k(z)` that grows with height), and is safe to be conservative: a footprint drawn larger than the thing only proves less. That is what `look.solid_body` uses: `drawComponents` gives each layer of such a look one solid, its footprint the eight-sided outline (sides along x, y and both diagonals) round all of the layer's shapes, shared by its walls and its top and carrying the entity as its rigid `body`. A sedan's body and glass outlines run to 74 and 78 points, and each test between two footprints walks every edge of both against every point; eight points keep a moving car's tests short, and its own layers are never tested against each other.

The frame's `finish()` applies it to each pass after its sort by layer, depth and sequence, and `drawLooks` gives every still component part a solid (each run of walls, each top; a part on a rig joint, a tipped bone or a sloped top gives none and keeps its height order), so across entities too whatever stands between the eye and another thing draws after it. `nightOver()` is ordered the same way. The edges that hold two still footprints apart are remembered between frames (footprints are matched by their numbers, so new arrays each frame are fine), and only the eye's side of each is worked out per frame: the order is the same, and still scenes cost a fraction of the full test.

## Rendering resources

```js
await basement.render.registerResource('coat:mesh',{
    type:'geometry',geometry:{type:'path',commands:[/* ... */]}
});
await basement.render.registerResource('coat:paint',{
    type:'material',material:{fill:'#9c64cc'}
});
await basement.render.registerResource('coat:atlas',{type:'image',url:'data:image/png;base64,...'});
await basement.render.registerResource('icon:pixel',{
    type:'image',width:1,height:1,pixels:[255,0,0,255]
});
await basement.render.registerResource('lighting:buffer',{type:'target',width:400,height:300});
context.defer(()=>basement.render.releaseResource('lighting:buffer'));
```

Preparation/upload is asynchronous and awaited at a resource boundary. Lifecycle hooks remain synchronous; prepare graphics in an application preload stage, then let level/system entry reference those prepared IDs. Resources used across levels can live for the session. The service rejects overlapping resource/backend mutations instead of guessing ownership/order; await registrations sequentially. Resource definitions are copied, and image decoding/upload completes before replacement. A failed image replacement retains the previous image. Disposing during preparation prevents a late install and releases late decoded resources.

The service does not implicitly adopt raw canvases, HTML images or old sprite caches as portable resources. Their class conversions must publish authored URLs, RGBA data, geometry/materials or render-target passes. Canvas owns its compiled Path2D caches and image/target surfaces. Those handles never leave the backend.

## Camera API

```js
basement.camera.setView({position:[320,180],zoom:1,rotation:0});
basement.camera.setBounds({left:0,top:0,right:1400,bottom:900}); // or null
basement.camera.follow(player,{offset:[0,-20],smoothing:0.15,snap:true});
basement.camera.stopFollowing();
basement.camera.shake({amplitude:6,duration:.16,frequency:18});
basement.camera.clearShake();
basement.camera.worldToScreen([x,y],blend);
basement.camera.screenToWorld([x,y],blend);
basement.camera.clientToWorld(basement.controls.pointer().position,basement.render.getSurfaceBounds(),blend);
basement.camera.worldToClient([x,y],basement.render.getSurfaceBounds(),blend);
basement.camera.getView(blend);
basement.camera.getVisibleBounds({blend,margin:100});
basement.camera.inView(entity,{margin:32,blend});              // is it on screen?
basement.camera.pointInView([x,y],{height:40,margin:0,blend});  // a point 40 up
basement.camera.boundsInView({left,top,right,bottom},{height:[base,top],margin,blend}); // or [x,y,w,h]
basement.camera.setHeightView({eye:700,lean:1});               // or null; render.setHeightView sets it too
```

**Is it on screen?** `inView(entity, {margin=0, blend=1, bounds_type='render'})` is true when any of the entity's `render` bounds (or its `collision` or `light` bounds) is seen at `blend`, from its base (`world_elevation`) to its top (`height`); a destroyed entity is not. `pointInView(position, {height=0, margin, blend})` and `boundsInView(box, {height, margin, blend})` check a point at a height and a box (`{left, top, right, bottom}` or `[x, y, w, h]`; `height` is its top, or `[base, top]`). They lean as the drawing does: with a height view a thing at height z draws scaled about the camera by `k(z)`, so a thing held high near the edge is off screen though its spot on the ground is on it, and a tall thing standing just inside is seen. `margin` is world units past the view. `setHeightView({eye, lean = 1} | null)` and `getHeightView()` hold the camera's height view; `renderSystem.setHeightView` sets the camera's, so the checks and the drawing agree. Use them to skip work for what no one sees (an off-screen sound, an animation, a particle burst).

`aheadOf({margin, velocity, lead})` gives how far past each side of the view to ready what the camera shows next: `margin` all round and `lead` seconds of `velocity` on the side it is moving toward, as `{left, top, right, bottom}`. `viewAhead(view, ahead)` grows a view by those margins, or by a number of px all round. Tiled layers (`createLightLayerParts`, the game's ground) take either as their `ahead`, so a moving camera readies only what it is heading for.

`cameraSystem({position,zoom,rotation,viewport,bounds})` can be used independently. Its `viewport` getter is immutable; `setViewport(packet)` updates a standalone camera. When a backend is mounted, use `basement.render.resize` to keep camera and backing dimensions together.

Screen coordinates are logical viewport units; client conversions account for the surface's CSS bounds and scaling. DPR changes backing pixels, not gameplay coordinates. Camera rotation and zoom are included in both directions. Native mouse events may quantize client positions to whole CSS pixels.

`getView` returns a detached frozen packet with position, rotation, zoom, logical viewport dimensions, DPR, forward/inverse affine matrices and the conservative world AABB. Bounds clamp the rotated view; a map smaller than the view centers. Following uses world-space offsets and optional exponential smoothing. `updateState(seconds)` belongs to the runtime's fixed step; consumers read interpolated views. These are camera poses, not writable mirrors of an entity's physical state.

`shake({amplitude, duration = .18, frequency = 18})` replaces the current pulse. Its amplitude is in logical pixels
at every zoom and decays to zero over the duration. The offset is applied after following and bounds, so it also
works near map edges. The same shaken view drives rendering, culling and coordinate conversions. The Lobby supplies
real elapsed seconds to `updateState(seconds, real_seconds = seconds)` so the pulse keeps its duration during slow motion.
`clearShake()` ends the pulse immediately.

## Public renderSystem API

`drawLooks(blend=1, {covers, time = 0})` draws every visible entity's look into the open frame and returns how many it drew (see Materials, textures and looks). `time` is the seconds of play that pulsing layers follow (the loop passes `lobby.played`). With `covers` (a height, leaning) it also keeps what stands over the light for the night (`nightOver`, see The night).

In the height view, generated world solids share an occlusion order across authored layers. Posed joint parts provide their footprint and height span, and held drawings use their interpolated attachment plane. Both backends use the resulting packet order. A layer effect still separates its layer into a pass. Intersecting shapes that cannot be ordered as a whole keep their authored order.

| Method/member | Purpose |
|---|---|
| `registerRenderer(id, Constructor)`, `listRenderers()` | Register backend classes without constructing a surface/context. |
| `setRenderer(id,{surface})` | Prepare and install a backend; returns a Promise. With `create_surface` given to the render system the surface may be left out. Setting the live id again does nothing. |
| `getRenderer()` | The id of the backend now drawing, or null. |
| `measureText(text, font)` | `{width, ascent, descent}` of one line as the live backend draws it. |
| `renderer_id`, `getCapabilities()` | Currently installed backend ID and a frozen feature-name snapshot. |
| `registerResource(id,descriptor)`, `releaseResource(id)`, `listResources()` | Backend-owned graphics resource lifecycle. |
| `resize({width,height,pixel_ratio})` | Update the camera viewport and active backend dimensions. |
| `getSurfaceBounds()` | Data-only CSS bounds for pointer conversion. |
| `onFrameRendered(handler)` | Successful backend frame completion with immutable written `targets`; cache bookkeeping only, no resource mutation during callbacks. |
| `onSurfaceChanged(handler)` | Platform composition notification; returns unsubscribe. The notification contains the host-supplied surface, never its context. |
| `setEffects(stack, {amount = 1, slot = 'main'})`, `setLayerEffects(layer, stack)`, `getEffects()` | Effects on the whole frame or on one packet layer number, kept until changed; a stack is a list of effects or `{preset, ...changes}` (see Effects). `amount` (0 to 1) lays the frame's stack by degrees (`effectsAt`). Each `slot` holds a stack of its own (a map's night, a game's night vision), and the frame takes them all in the order the slots were first set; null empties one. `getEffects()` is `{frame, layers}`. |
| `setBackground(color = 'transparent')`, `getBackground()` | The colour each frame starts from where nothing is drawn. Transparent shows the page behind; an opaque one (the page's own colour) looks the same and lets the Canvas backend skip keeping the frame's shape through its screen effects, which saves two copies of the whole screen for a grade's hue or tint and one for grain. |
| `getVisibleEntities({blend,margin,...filters})` | Native shared-index query using render extents. |
| `getViewport()`, `getVisibleBounds(blend, margin)`, `heightViewAt(blend)` | The camera's viewport, the world bounds it sees, and the height view now drawn (a `heightView` at the camera) or null. |
| `lookParts(blend, {above, mirror, margin, filter})` | Every visible look as parts for a pass that draws the world again: `[{entity, layer, depth, parts: [{packets, sides, z0, z1, drawing}]}]`, the heights each part spans. `above` leaves out the ground (looks at that layer or under, and any whose `look.reflect` is false); `filter(entity)` picks; `margin` (world units) finds what stands just off screen. With `mirror` (how far a reflection falls per unit of height) each part is drawn where a wet floor shows it (`fallen`): a drawing at its middle height, a component layer at its top, its walls from base to top facing down the screen (drawComponents' `mirror`). |
| `textured(packet)` | A packet with its texture paints read (see `resolvePaint`), for a pass that submits looks again. |
| `resolvePaint(paint)`, `texturesReady()` | A paint naming a texture as the pattern the backend draws (see Textures), or the paint unchanged; a promise that settles once every tile asked for has its target. |
| `setStillPictures(on)`, `getStillPictures()` | On by default wherever the renderer draws pictures: each component layer not on a tipped bone is painted once into a picture (one per its steps and look, shared by every object that has them, sharp at any zoom) and stamped each frame under its place, and leaning, in the plane of its top; its walls are still drawn live. A layer covering more than 800 by 800 world units (a roof, a lawn) and art with text stay shapes: big flat art draws cheaply, and as pictures it would crowd the small, busy ones out of the cache. Detailed furniture then costs one image a layer instead of every shape every frame. Off, every shape is drawn every frame (tests that read each shape's packets turn it off). A texture painted after a picture was made starts a new picture. Whatever the setting, a thing with no part on a bone, no pulsing layer and no live mesh keeps its drawn parts between frames while nothing they are drawn from changes (where it stands, its look, the view and the screen, the night's covers and shines, the weather, which of its layers show), and a top drawn as shapes keeps its shapes while the thing holds still, only laid in the plane of its top as the camera moves; the 256 things drawn most lately are kept. |
| `setHeightView({eye, lean=1} \| null)`, `getHeightView()` | Leans heights toward the camera as a camera `eye` world units up sees them: `drawLooks` draws each component layer in the plane of its top (scaled about the camera by `heightScale`), and a layer with `sides` first fills the walls the camera sees, from its base plane to its top plane. Walls stand on each solid shape's true outline: a rectangle's `radius` rounds them, circles and ellipses are faceted to their size (about one facet every 3 units), a hollow polygon keeps its hollow, and a shape lying inside a larger one adds none. Each run of facets the camera sees is one fill, with no seams, and `sides.shade` (0..1, default .35) darkens a facet the more it turns from the light (upper left), so a curve reads round. `sides.follow: 'hull'` wraps the layer in one convex skin instead. `null` (the default) draws flat. |
| `drawNight({tint, lights, grids, areas, cuts, carried=true, scale=.5, soft=0, tile_size, margin=64, key, glare, grade, amount=1})`, `nightOver()`, `visibleLights(blend, {margin})`, `setLightShadows(settings)`, `light_shadows` | The night over the open frame after `drawLooks(blend, {covers})`, in one layer pass laid at `amount` (0 to 1: how much of the night there is, as at dusk) and blurred by `soft` of its own pixels before it is stretched, graded where its dark lies when `grade` is given (the layer pass's `grade`), with the lens's glare after it when `glare` is given (at `amount` too); what stood over the light in the last drawLooks; the lights the visible things carry; their shadows on the walls on or off. See The night. |
| `drawGlare({lights, settings, carried=true, blend})`, `drawParticles({lights, carried=true, margin=32, blend})` | The lens's glare over the lights that ask for it, and every physics particle system with a `look`, over everything in the open frame (or with the looks of things, at its look's `layer`); returns how many glares or packets. See Glare, particles and night settings. |
| `pickAllAt([x,y],{bounds,kind,tag,property,xray=true,ignore})`, `pickAt([x,y],options)` | What is at a world point, top first as a ray from the camera meets it: higher `look.layer`, then the taller entity (`entity.height`), then the later one. Each hit is `{entity,body,position,height,layer}`; `bounds` is `collision` (default) or `render`, tested exactly with `containsPoint`. `pickAt` is the top hit or null and defaults to `xray: false`, so a top thing that fails the filters blocks it. |
| `beginFrame(blend)`, `endFrame()`, `abortFrame()` | Runtime orchestration; one flush per render call. |
| `getFrameSnapshot()` | Explicit detached/frozen copy of the current packet buffer for inspection/export. No copy is made for every production frame. |
| `setPictureLimit(bytes = null)` | Change the picture memory ceiling between frames and carry it over to the next renderer. Null restores the original backend limit. |
| `getIdlePictureBytes(frames = 60)` | Sample memory held without a draw for at least this many frames, or null on a backend without this counter. |
| `getPictureStatistics()` | Read the active backend’s `picture_statistics` snapshot, or `null` if unavailable. |
| `getStatistics()` | Packet/pass counts and storage capacity, resource count and renderer ID. |
| `dispose()`, `disposed` | Release backend resources/subscriptions and prevent resurrection. |

`renderFrame.getEffects()` gives the frame's effects so far (a pass that adds one first, as the reflection pass does, keeps the rest).

Frames declare `format_version:1`; the Canvas backend rejects unknown versions. Backends borrow completed frame buffers for their synchronous render call. They must not retain/mutate pooled packets across frames; inspection tools use `getFrameSnapshot`. For standalone producers, `new renderFrame()` supplies `begin(view,options)`, `clear`, `submit`, `beginPass`, `endPass`, `setEffects`, `setLayerEffects`, `finish`, `abort`, `snapshot` and `getStatistics`. `finish` borrows pooled data; `snapshot` explicitly copies it. A frame rejects submission after completion. Offscreen passes preserve submission dependencies; sorting happens only within each pass.

## Backend contract and WebGL work

On sampled frames the render system calls `render(frame, phase)`. Canvas
and WebGL use the optional second argument to mark consecutive drawing
operations. The Canvas picture cache forwards it as a fourth argument to
`draw(context, options, build, phase)`. Cached builders never keep it.
The map's `drawNight` and `drawParticles` options can also carry a temporary
`phase` callback through `createLightLayerParts` and `particlePackets`.
See the [timing boundaries](../profiler/README.md#rendering--backend).

A registered backend class supplies `capabilities` (names from `CAPABILITIES`), `initialize(surface,{viewport})`, `resize(viewport)`, `getSurfaceBounds()`, `registerResource(id,descriptor)`, `releaseResource(id)`, synchronous `render(frame)`, `measureText(text, font)` and `dispose()`. Initialization/upload may be asynchronous. Native resources belong to the backend and must be rebuilt when it is installed on another surface.

`new recordingRenderer({keep = 1, capabilities = CAPABILITIES})` draws nothing and keeps its last `keep` frames as data (`frames`) and its `resources`: the backend for servers, tests and replays, and the proof that the contract stands without Canvas. It measures text at 0.6 of the size per character.

`canvasRenderer({create_surface,decode_image,create_path})` optionally accepts platform adapters for headless/embedded use. Decoded images are backend-owned and their `close()` method is invoked on release when available. Defaults use browser Canvas, Image and Path2D APIs.

Canvas implements the whole packet/material/target contract. WebGL implements the subset in `WEBGL_CAPABILITIES` (see below); unsupported frames fail explicitly.

### WebGL backend (`webgl.mjs`)

`new webglRenderer({decode_image, create_surface, max_picture_bytes = pictureLimit(), densities = [.25, .5, 1, 1.5, 2, 3, 4]})` draws the packet contract with WebGL 2 on a fresh canvas (`initialize` asks it for a `webgl2` context with a stencil and throws when there is none, so the render system keeps the old backend). The engine registers it as `webgl`. `WEBGL_CAPABILITIES` is what it declares: every packet type, geometry, both gradients, patterns, clips, shadows, blur, dashes, targets, layers, pictures and the effects `grade`, `vignette`, `grain`, `bloom`, `fog_glow`, `star_glow` and `bokeh`, and the blends `normal`, `add`, `multiply`, `screen`, `source-atop`, `destination-out` and `destination-over`. A blurred or shadowed packet is drawn sharp on a kept scratch surface around it (smaller when the blur is wide), blurred there one direction at a time (across and down, or along and across a directional blur's angle) and laid back under its clips and blend; a shadow is cast from the blurred packet. Not yet: the blends that read the destination per pixel (`overlay`, `soft-light`, `lighten`, `darken`) and those Canvas applies to the whole surface outside the shape (`source-in`, `source-out`, `destination-in`). `multiply` is exact over an opaque destination, which is where the engine uses it (a light layer over the scene).

How it draws, so its results match Canvas:

- **Geometry and uploads**. Consecutive plain shapes share one vertex upload per batch, with one copy of each shared triangle array. Paint order, matrices and blend operations stay in packet order. Pictures, text, sprites, blur, shadows and pass boundaries flush the batch. The staging array holds 256 KiB. Oversized batches use temporary storage. Each renderer keeps up to 1,024 recently used meshes with a 4 MiB budget for keys and vertex data. The keys include geometry, curve tolerance and stroke settings so pooled packets can change safely. Disposal releases the cache.
- **Clips**. Consecutive shapes can share the stencil's top bit when every clip has the same triangles, rule and transformed matrix. A clip change or batch end clears that bit. A picture's nested draws have their own batches.
- **Shapes**. Triangles and four-sided shapes with an opaque solid paint can draw directly when the triangles do not overlap. Curves, gradients, patterns, complex paths and strokes retain stencil coverage. The outline is cut into lines (`paths.mjs`: `flattenGeometry` follows Canvas's path rules, curves within a quarter device pixel), its fan of triangles counts winding into the stencil (`nonzero` up and down by face, `evenodd` flipping), and one quad over the shape paints the marked pixels once and clears them. A stroke (`strokeTriangles`, with Canvas's caps, joins and miter limit 10; `dashPaths` for dashes) is marked the same way, so overlapping triangles never double its paint. The stencil's top bit is the clip; each clip narrows it.
- **Paint** is premultiplied. Colours are CSS strings read by `colors.mjs` (`readColor`: names, hex, `rgb()`, `hsl()`); an unreadable colour throws. Gradients are a 256-step ramp (`gradientRamp`, interpolated without premultiplying, as Canvas does), radial ones Canvas's two-circle cone. Patterns repeat their image in the shape's local space.
- **Targets, layers and pictures** are framebuffers, multisampled where the GPU allows and resolved after each pass. A picture is painted once per key at the density the view needs (`densities`), into its own surface, and stamped; one whose packets blend other than normal and that is not `layered` is drawn as vector, kept to its bounds, as Canvas does. Pictures retain only the resolved texture up to `max_picture_bytes`. Rendering attachments are released after painting. There is no per-frame painting budget yet: a missing picture is painted when first stamped.
- **Text** is a texture of the line, rasterized by the platform through canvas.mjs's `rasterizeCanvasText` (the one place 2D Canvas is used for WebGL) at the view's scale, and cached; `measureText` is `measureCanvasText`, the same numbers as Canvas. Text cannot be filled with a pattern.
- `statistics` gives `{pictures, picture_bytes, texts, ramps, resources}`.

`tools/test-webgl-pixels.mjs` draws one scene through `renderSystem` on Canvas, switches to WebGL on a fresh canvas, draws it again and compares them pixel by pixel (also at DPR 2 under a turned, zoomed camera), then switches back; it compares blur, shadows and effects the same way. `tests/webgl.test.mjs` checks the colour reading, outlines, strokes, dashes and the declared subset without a GPU.

Surface notifications are for platform wiring/queries; await the mount Promise before another resource/backend mutation.

A committed replacement is not rolled back if an old-backend disposer or surface notification fails: the new backend is installed and the error is reported. Initialization/resource preparation failures before commit retain the old backend. The caller must discard a failed fresh surface if its browser context type was already selected.

## Verification and remaining migration

`tests/rendering.test.mjs` checks camera transforms, interpolation, bounds, packet reuse/sorting, data-only validation, native culling, passes, capabilities, replacement/disposal, image atomicity and Canvas state balance. The tests use the sibling physics package as a fixture; runtime rendering modules import only this folder. `tools/test-rendering-browser.py` checks actual pixels at DPR 2, curved paths, gradients, masks, sprites, text, shadows, offscreen composition, camera pointer conversion and fresh-surface replacement/input retargeting. It verifies unchanged physics and no page/console errors.

`tools/test-art-pixels.mjs` draws the toolkit on a real Canvas in Chromium and checks it pixel by pixel.

Next convert shared appearance/animation and game drawing classes to this contract, including the player, humanoids, props/buildings, lighting/reflection passes and effects. The old `drawList`/`renderQueue`/Canvas artists remain until their callers are converted and visual/performance parity is checked. Session/player gameplay and persistence conversions remain separate pending work.

Verified batch: **217 combined engine/controls/rendering/Directory/runtime tests**, including 14 rendering contracts, 17 controls contracts and 19 runtime contracts. The three Basement packages pass **165 tests** together after copying them outside the checkout. Existing game regressions and four Chromium acceptance scripts remain separate gates.

## Existing Canvas host migration

`canvasRenderer.drawPackets(context, packets)` is a synchronous compatibility boundary for a host already inside a Canvas drawing pass. It accepts inline packet data, validates the complete batch, then uses the same Canvas backend as `renderSystem`. It preserves the host's current transform, clip, opacity, drawing state and backing dimensions; it never clears the surface or installs a simulation clock. Buffers/backend instances are reused per context through weak ownership. Resource-ID packets reject before drawing: registered images/targets/geometry/materials belong to `renderSystem`.

`canvasRenderer.drawEntries(context, entries, {pictures, layered})` draws a run that mixes packets and pictures straight onto the canvas, in order: packets as `drawPackets` does, and each `{picture: {key, bounds, matrix, build}, blend, opacity, prepare}` entry stamped from `pictures` (a `pictureCache`) with its blend at its opacity (a `prepare` entry only painted ahead of need). An entry's `clips` (`[{geometry}]`, each a path geometry in the context's units with its `fill_rule`) limit where its stamp lands, as packet clips do. `layered` paints each picture with its own base under its blends; a picture marked `layered: true` itself (art whose blends act only on what it paints, such as a strip of lit windows with cut-outs) is painted so wherever it is drawn. `drawLayer` draws its packets this way into its layer.

`canvasRenderer.drawLayer(context, packets, {opacity = 1, blend = 'normal', scale = 1, pictures})` is the same boundary for a layer: it draws the packets into an off-screen surface the size of the canvas (times `scale`) under the context's current transform, then lays that surface over the canvas at `opacity` with `blend`. The light layer is drawn this way. Under `renderSystem`, the same packets go into a pass on a `target` resource, drawn back as a sprite.

`new pictureCache({max_bytes = pictureLimit(), budget_ms = 3, densities = [.25, .5, 1, 1.5, 2, 3, 4]})` is the same boundary for art that rarely changes: paint once, stamp every frame. `draw(context, {key, bounds, layered, matrix, source}, build)` stamps the picture named `key` (only the part inside `source` [x, y, w, h], local units, when given: a tile of a strip) (the packets `build()` returns, in local units inside `bounds` `[x, y, w, h]`) under the context's transform times `matrix`, and returns `'stamp'`, `'paint'` or `'vector'`. A picture is painted at the first density (device pixels per local unit) at or above what the view needs, so zooming in paints a sharper one, and past the last density it draws as vector. `beginFrame()` starts a fresh painting budget; a picture still waiting draws as vector meanwhile, clipped to its bounds. A tile (a picture stamped with a `source`) never waits: as vector it would draw the whole picture under its clip, which costs more than painting it, so it is painted past the budget. With `stamp: false` it only paints the picture ahead of need when the budget allows, and draws nothing (`'paint'`, `'kept'` or `'later'`). A picture with any blend but normal always draws as vector, because inside a picture a blend has nothing under it to act on, unless it is `layered`: it paints its own base first, so its blends act on that and it is cached like any other (a light layer's dark with its cuts). The shared retention policy below governs eviction. `release(prefix)` lets go of the pictures whose keys start with `prefix` (`clear()` all of them), and `statistics` gives the picture counters described below. The key must name everything the picture shows: the cache never looks inside `build`. A shadow's blur is in device pixels, so a picture keeps the blur it was painted with. Under `renderSystem`, the same picture is a `target` resource drawn back as a sprite.

`render.measureText(text, font)` gives `{width, ascent, descent}` for one line in `font` `{family, size, weight, style, letter_spacing}`, as the live backend draws it, for art that fits a label to a box.

These `canvasRenderer` statics are Canvas-only host tools, not the contract: under `renderSystem` the same packets go into layer passes and `picture` packets, which every backend draws.

## Glowing shapes

`emits` on a drawing step or a material marks a shape that glows and lights what is round it, without being a light object: `true`, or `{strength = 1, reach = 96, color, height = 0}` (`EMITS`). `reach` and `height` are world units; a high emitter (a window three floors up) reaches farther and softer. `color` is '#rrggbb' or '#rgb' and defaults to the step's fill, then its stroke, then white. A step's `emits` wins over its material's, and `emits: false` on a step turns its material's off. Drawing ignores it: an emitting step draws as it would without. `readEmits(emits)` gives the one form `{strength, reach, color, height}` (null when off) and refuses unknown fields.

`drawingEmitters(steps, {at, rotation, scale, values, materials, elevation})` lists a drawing's glowing shapes through its place, turn and scale, each `{outline, open, width, bounds, color, strength, reach, height}`: `outline` the shape's points (a convex ring, or a polygon's own points), `open` for a line lit along it `width` across, `bounds` `[left, top, right, bottom]`, the colour as '#rrggbb', reach scaled with the drawing and `elevation` added to the height. `materials(name)` gives a material record. It is the one list both the light grid and the reflections read.

## Light layer

`createLightLayer({bounds, tint, areas, lights})` (`lighting.mjs`) builds the darkness over a scene as packets: `tint` over `bounds`; each area (`{rects | polygon, cut}`) thins the dark by `cut`; each light cuts its reach out of the dark (`destination-out`), then every light's colour is added (`add`). A point light is `{position, radius, inner_radius, polygon, intensity, cut, color, glow, glow_stops}`: a radial cut from `inner_radius` to `radius` shaped by `cut` (`[[offset, alpha]]`, default `LIGHT_CUT`) at `intensity` (capped at 1), kept inside `polygon` when given (from the physics world's `getVisibilityPolygon`, so walls cast shadows), and its colour added at `glow` through `glow_stops`. An area light (`shape: 'area'`, `size`, `round`) does the same over a rounded strip. Draw the layer over the finished scene at the dark's strength.

Both light layer calls take `cuts`: more packets that thin the dark, drawn `destination-out` after the lights' cuts (a reflection pass's `darknessCut()`, so the night lifts where a reflection shines).

`createLightLayerParts({extent, tint, areas, lights, key, tile_size, view, ahead, waiting})` is the same layer split so what holds still is painted once. Lights marked `still: true` go into pictures over `extent` (the whole map): the dark with their cuts and the areas' thinning, and their colour. The other lights stay live packets. It returns, in order, the dark pictures, the live cuts, the colour pictures (`blend: 'add'`) and the live colour; cuts and added colour each commute, so this draws the layer `createLightLayer` does. With `tile_size` the pictures are tiles over the extent (a map's regions) and only those meeting `view` are returned, so a big map keeps only the tiles near the camera and a change repaints only the tiles its light reaches; the tiles within `ahead` of the view (px all round, or per-side margins from `aheadOf`) follow last, marked `prepare`, so they are painted before the camera reaches them; `waiting` lists the reaches (`[left, top, right, bottom]`) of lights not ready yet (a shadow still to cast), and a tile ahead that one of them reaches waits for it, so it is painted once, whole. A light marked `still: 'glow'` keeps its colour in the pictures and cuts live (a lamp whose shadow moves: its colour is not shadowed); the dark and colour pictures are keyed apart, so one repaints without the other. A picture's key hashes the tint, its tile, the areas over it and what each still light reaching it draws there (each light hashed once a frame); a light's `polygon` is known by its array, so give a new array when its shadow changes. Draw the parts with `canvasRenderer.drawLayer(context, parts, {pictures})`: a picture entry (`{picture: {key, bounds, build}, blend, prepare}`) is stamped from the `pictureCache` into the layer as a `layered` picture, repainted only when its key changes; a `prepare` entry is only painted.

Light shapes besides `point`: `{shape: 'area', rects | polygon, rotation}` is a soft strip, turned by `rotation` round its centre; `{shape: 'beam', position, rotation, length, width, near_width, polygon}` is a cone from `near_width` at the light to `width` at `length` (a headlight), cut by `polygon` when given, drawn as `BEAM_LAYERS`. A light marked `still: 'stamp'` holds its shape while its strength changes or it moves (a pulsing sign, a stuttering lamp, a shot): its cut and its colour are pictures keyed by its shape only, painted once at full strength round its own origin, and stamped where it is at its strength; the entries are `{picture: {key, bounds, matrix, build}, blend: 'destination-out' | 'add', opacity}` and come after the darks and after the colour pictures. A picture entry's `opacity` (0..1) is applied by `drawLayer`, and `pictureCache.draw(context, {key, bounds, matrix, blend}, build)` draws a stamp in `blend` (a picture waiting for the budget draws as vector in the same blend), so lights of one shape share one picture.

The context parameter exists only at this transitional host/backend boundary. Artists never receive it. They emit normal geometry/material/transform/clip packets, and a native `renderSystem` backend can consume the exact same packets directly. New native render hooks should call `frame.submit`, not this adapter. Renderer replacement still requires the ordinary fresh-surface lifecycle.

Drone and VelvetCat now use the packet contract in both the playable host and native runtime presentation. Other classic artists remain on their original direct Canvas paths. This does not claim a whole-game renderer cutover.

## The night

A night is the light layer over the finished scene, with what stands tall kept out of the light on the ground. One frame:

```js
render.beginFrame();
render.drawLooks(1, {covers: 24});        // keep what stands over 24 units, and the lit windows and glowing steps
render.drawNight({tint: 'rgba(10,8,30,.86)', grids: level.light_grid?.grids(render.getVisibleBounds(1, 64)) ?? []});
render.endFrame();
```

`cuts` are more packets that thin the dark, as the light layer calls take them: hand it a reflection pass's `darknessCut()` (drawn after `pass.draw(frame, ...)`) and a wet street's reflections shine through the night instead of lying under it.

- **Light groups.** A thing joins a light group with its `light_group` (`lightGroupOf(thing)` reads it): `renderSystem.setLightGroup(name, on)` turns the group off or on, and `lightGroupOn(name)` says which. While its group is off a thing carries no lights (`visibleLights` leaves them out) and its glowing steps do not shine through the night (the night stays on them); tell a light grid the same with its own `setLightGroup`. A map level with `day_night` sets each group named like one of the world clock's windows from it (street lamps in `street_lights`).
- **What things carry.** A template or placement's `lights` (light layer records in its own frame: `position` and `rotation` turn and move with it, a `"$name"` colour is read from its look values, `height` in world units) and a map light's or prop's `light` (its `emission`) are the lights it carries. `entityLights(entity, {pose, view})` gives them in the world, each `still` (cached in the light tiles) unless it says otherwise or the thing moves; with `view` (leaning) a light with a `height` is drawn where that height leans to. `renderSystem.visibleLights(blend, {margin = 1400})` gives every visible thing's.
- **Animated lights.** A light's `animation` (a map light's or a prop's, checked by the map builder's `declaredLight`) moves it with the clock: `flicker`, `pulse` and `stutter` on the seconds of play; `beat`, `show`, `sweep` and `orbit` on the music's beat. `animateLight(animation, {position, clock, seed})` gives one at a moment: `{k, color, turn, offset, moves}`, its strength (times its `intensity` and `glow`), its colour from its `colors` (or null), radians added to its turn, where it stands moved by, and whether its shape moves. A still light that animates is stamped from a picture of its shape (`still: 'stamp'`), turned and placed where it is at its strength, so even a sweeping beam or an orbiting speck costs one picture each. `beatsAt(clock, bpm = 120)` is the beats played: the music's (`clock.beat`), or `clock.time` at `bpm` when none plays. `renderSystem.setLightClock({time, beat})` sets the moment (`light_clock` reads it); `drawLooks(blend, {time, beat})` sets it, and the Lobby hands drawLooks the seconds played and `audio.musicBeat()`, so lights and anything else that reads the music's beat (dancers) keep the same time. `entityLights(entity, {pose, view, clock})` gives a thing's lights at that moment.
- **Ground lights.** A light whose `ground` is a look layer (a map light's `ground`, such as a lit dance floor's tiles at the floors' layer) is coloured light lying on the floor: `drawLooks` adds its colour (`groundLightPackets(lights)`, as the light layer adds a light's) at that layer, after what is at it, so whoever stands on it draws over it; it lifts no dark, and `visibleLights` (the night's) leaves it out. `renderSystem.groundLights(blend, {margin})` gives the visible ones.
- **Shadows on the walls.** `renderSystem.setLightShadows(true | {resolution = 96} | null)` turns lights' shadows on or off (`light_shadows` says which; a map level with the `lighting` switch turns them on). On, every point light or beam a thing carries that says `shadows: 'static'` (walls and other still bodies that block light) or `'dynamic'` (moving ones too) reaches only what the world's `getVisibilityPolygon` lets it, cast from where it stands on the ground (`entityLights` keeps its `shadows`, its ground `origin` and the height it shines from, `at_height`, so it shines over walls lower than it) and shifted with it when it leans. The polygon is kept, the same array, until the light moves, its reach changes or something that blocks light changes near it (`getLightRevision`), so a still lamp stays in the cached tiles. It limits the light's cut; its colour, added faintly, is not cut (as the classic's lamps). `'none'` and every other shape cast no shadow.
- **Lit windows glow.** A facade panel's `emits` (`true` or `{strength, reach, color, height}`) makes its lit windows glowing shapes for the light grid: `facadeEmitters(steps, facade, place, values, z0, z1, {follow})` gives one per bay of each wall with any lit, a short line a hair outside the wall at the mean height of its lit windows, `strength` times how many are lit, coloured by `emits.color` or the panel's `lit_fill`. The same windows are lit as the facade draws. `entityEmitters` includes them. A window drawn as `lit_steps` lights the same way, and so does a lit sign: a `text` step in a panel's `steps` or `lit_steps` stays text, drawn on the face under a matrix that lays the panel's frame on the wall (it leans with the height view; exact on the facet the panel's middle stands on, not bent round a corner), and in `lit_steps` it shines through the night. A facade band marked `lit: true` (a neon line under a ledge) is drawn over the shading and shines too.
- **Buildings stop the glow.** A thing marked `blocks_light: true` (a template's field, carried onto its placements) stops the light grid with the footprint of each of its components' walled layers (`entityBlockers(packet, source)`), so its windows light the street round it and not its own roofs.
- **Roofs keep the night.** The light layer is flat, but a roof leans over the street in front of it. With `drawLooks(blend, {covers: h})`, every walled part (a layer with `sides`, off a joint) whose top stands over `h` gives its silhouette, leaning as drawn (`componentCovers(entity, source, view, {above, paint})` gives them for one entity); the light layer lays the plain dark back over them, so a lamp's pool or a window's glow on the ground does not show on the roof leaning over it. A walled layer marked `cover: false` (a lamp post, a pole: too thin to hide the light under it) gives none, which saves its two packets a frame. One marked `cover: true` (a car's body) gives its silhouette however low it stands, as a `veil`: the night is laid back only where it covers a shine drawn before it, so a lit stop bar or walk strip on the road shows round a car standing on it and not through it, and the car keeps the street lamps' light.
- **Lights above a surface.** A cover keeps low lights and baked ground glow off its silhouette. Each explicit light whose world height exceeds the cover's top can still cut the tint and add colour there, clipped to the cover and the light's reach. A light without an authored height starts at its entity's elevation.
- **What shines.** With `covers`, the facade's lit windows and every packet painted by a glowing step (`emits` on it or its material; `artScene.mark_shines` marks them) are kept too, as shines: cut out of the dark last, so they show at full strength. A layer with glowing steps is then drawn each frame rather than as a still picture, so its shines are found.
- **In order.** `nightOver()` gives covers and shines as `[{packet, over: 'cover' | 'shine'}]` in the order the frame draws them (a part's cover goes at its base, before its own windows and glowing steps), so a nearer roof hides a farther window as the scene does. The light layer calls take it as `over` and draw it last.
- **Lights aloft.** A light marked `over: true` (a searchlight on a crown, a rooftop sign) is drawn after `over`, so no roof covers it, and is never cached.
- **Cost.** Night tiles span 256 world units, doubling to 512 when the light layer has at most half a pixel per world unit. An explicit `tile_size` overrides this choice. `drawNight` draws the layer at `scale` .5 of the frame by default (the light is soft; a quarter of the pixels). Shines are cut at that size too, so a lit window's edge is soft. Stretched alone, that half-size layer shows its pixels as steps along every light's edge, the more so at a low resolution; `soft` (the night's, 1 by default) blurs it in its own pixels first, edges repeated, as classic box-blurred its half-size layer (two passes of three taps). The dark itself is one plain fill over the extent; the tiles of `tile_size` world units hold only what is cut out of it (painted once as pictures while nothing in them changes, stamped with `destination-out`), so no seam shows where tiles meet, and a tile with nothing cut is no picture at all.

## Weather covers (`covers.mjs`)

What a weather leaves on the world as it lasts (snow settling, puddles gathering) is data, drawn by `drawLooks` with
`weather: {cover: {state: 0..1}, tops: {state: {cover, above}}}` (the world weather's `covers()`; a map level with the
`weather` switch hands it over in `lookOptions`).

- A `weather_cover` resource is `{state, stages: [{material, from = 0, to = 1, replaces = false, whole = false}]}`
  (`WEATHER_COVER`'s fields, checked by `readWeatherCover`): the materials laid over a surface in turn as the state's cover grows, each fading in from
  `from` to `to` of cover (`stageShown`). Once fully shown, a stage that `replaces` hides the stages before it (its own
  art holds them: drifts drawn with their dusting), and a `whole` one hides the surface too (deep snow), so what it
  hides is not drawn and costs no fill (`shownStages`).
- A material takes covers with `covers: [weather_cover ids]` (MATERIAL.other). Wherever a step in that material is
  drawn (a floor, a lawn, a component's layer), `artScene` draws the shape again in each stage's paint at its strength
  when the scene's `weather` is set (`drawComponents` sets it). Lines, text, glows and ground shadows take none.
- `tops`: every walled layer (not on a joint) whose top stands over `above` world units gets the state's tops cover over
  its outline (its walls' footprint, as the night's covers use) in the plane of its top, drawn after its top
  (`part.tops`): snow on roofs, ledges, trees and car roofs, not on kerbs.
- Cover is drawn in `COVER_STEPS` (16) steps (`coverStep`; `coverAmounts` turns `{state: amount}` into its steps, null when none shows): a still picture whose steps take a cover is keyed by the
  steps of cover it was painted at (`coverKey`), so it is painted again only when the cover reaches a new step.

Cost, in the phone bench (software Canvas, 2× resolution, no throttle): about 10 ms a frame more in the city with the
snow settled or the puddles gathered (65 to 75 ms drawing before, 75 to 85 after), each covered surface taking at
most one extra fill once its cover is whole, and two while one stage fades into the next.

## Glare, particles and night settings (`glare.mjs`, `particles.mjs`, `night.mjs`)

How a place looks at night is data: a `night` record (`NIGHT`, checked by `readNight`) holds the dark's `tint`, the light layer's `scale` and `soft` (its blur before it is stretched, 1 by default), the frame's `effects` at night (on the whole picture, lights and all), its `grade` (a grade effect's fields done only where the dark lies, as deeply as it lies, so a lamp's pool, a lit window or a block's own colour in the light is not turned toward the night's colour; use it for the night's colour and keep `effects` for what belongs to the lens, as a vignette), the lens's `glare` and `covers` (the height, 24 by default, a part stands over to keep the night on it). `readGlare(glare, base)` checks a glare and fills it in from `base`. A map holds it (`night` in its map resource) with its `particles` (rain, snow, embers: particle systems, which physics moves); `mapLevel` keeps the night as `level.night`, makes the particle systems on entry, keeps `area: 'view'` ones over the camera's view after each step and removes them on leaving, and `level.setNight(context, on)` turns the night on and off (with the map's `day_night` switch the world's clock does, laying the night at its darkness: `drawNight({amount})`; with its `lighting` switch and no `day_night` the night is always on, a lamp-lit interior, with the engine's `NIGHT` when the map gives no `night`, and its lights cast shadows). `nightAreas(rooms, night, {sky})` gives where rooms thin the night, as `drawNight`'s `areas`: an outdoor room down to the sky's darkness (`sky`, the clock's), an indoor room with a `fill` (how dark it stands with its lights on) to that fill while its `lights_off` flag is unset; each cut in steps of 1/64, so a slowly darkening sky seldom repaints the tiles. `mapLevel.render` passes them from the map's rooms. The game loop then draws it with no code of yours: its `drawLooks` takes the level's `lookOptions` (`{covers}` at night), and `mapLevel.render` draws the night (with the light grid's grids and live lights) and the particles. Drawn by hand, the frame is:

```js
render.beginFrame(); render.drawLooks(blend, {covers: 24});
render.drawNight({tint: night.tint, scale: night.scale, soft: night.soft, glare: night.glare, grade: night.grade, grids});
render.drawParticles({blend});
render.endFrame();
```

- **Glare** is the lens over a bright light, after ETERNAL's UPBGE renders (the classic's lens glare): a soft fog round the light and a star of long rays (four by default) with a short one between each two over a hot white core, turned 38°. A light asks for it with `glare: true`, or with its own changes (`glare: {reach: 40}`); the night's `glare` settings are what every light's start from (`GLARE`: `reach` 58 world units, `rays` 4 (long rays; 1 to 16), `turn`, `diagonal` (0 drops the short rays), `width`, `core`, `hot` `'#fffaee'` (the white-hot colour of the core and each ray's root), `hot_reach` .3 (how far along a ray the light's colour has taken over), `color` `'#ffeebb'` (for a light that gives none), `fog`, `fog_strength`, `strength`), and a light's `intensity` (up to 1) scales it. `glarePackets(lights, settings)` gives the packets: a radial-gradient fog and the star as a sprite, both `blend: 'add'`. The star is baked once per colour and shape into a 128-pixel image in plain JavaScript (no backend needed) and shared, so a backend uploads it once; a glare costs two stamps. `drawGlare` skips lights whose glare cannot reach the view.
- **Particles.** Physics moves particle systems (`createParticleSystem` in the physics API reference: where they are born, how they fall, what they do on landing); a system's `look` says how rendering draws its particles. `PARTICLE_LOOK` holds the fields and defaults and `readParticleLook(look, where)` checks one (unknown fields refused):

| Field | Default | Meaning |
| --- | --- | --- |
| `shape` | `'dot'` | `streak` (a line from where it was `trail` seconds ago to where it is: rain, sparks), `dot` (a filled disc: snow, embers) or `ring` (a circle: splashes, ripples). |
| `color`, `alpha`, `width` | `'#ffffff'`, 1, 1 | Its colour; a streak's or ring's line width in screen pixels. |
| `trail`, `size` | .05, 1 | Seconds of motion a streak spans; a dot's or ring's radius in world units. |
| `grow`, `fade` | false, false | It grows from nothing to `size` over its life; its alpha falls to nothing over its life. |
| `trail_top`, `trail_curve` | none, 1 | A streak's `trail` at the top of its system's fall: it eases from this at the top to `trail` at the ground along `trail_curve` (1 straight, more keeps it short until high up), so rain high up draws as long streaks and shortens as it lands. Left out, one `trail` at every height. |
| `size_end`, `size_curve` | 1, 1 | A dot's or ring's size at the end of its life as a share of `size`, eased along `size_curve` (1 straight, more keeps it big for longer), so snow shrinks as it falls. With `grow`, the size it grows to. |
| `bands`, `band_count`, `band_alpha`, `band_width` | false, 4, 3, 2 | Higher is nearer the lens: `band_count` height bands, the highest `band_width` times as wide and `band_alpha` times as bright as the lowest. |
| `lit`, `lit_reach`, `lit_color`, `lit_alpha`, `lit_width` | false, .6, `'#ffeebb'`, 1.6, 1.3 | Near a point light (within `lit_reach` of its radius) it takes the light's colour (`lit_color` for a light that gives none), `lit_alpha` times as bright and `lit_width` times as wide. |
| `eye` | 700 | The camera's height when the frame has no height view: particles still lean from it. |
| `layer` | null | The look layer its particles are drawn at, sorted with the looks of things (a car is 1, a person 0, decals -40): a tyre's spray at -10 passes under the cars. null draws them over everything, as rain and snow are. |

  A particle has a height, so it leans away from the camera with the height view as tall things do: rain under the camera is dots, at the edges it streaks outward. It is drawn between the last step and the one before at the frame's blend, so it moves smoothly at any frame rate. Each system's particles are batched by height band, fade step and light into a few strokes or fills whatever their number. `particlePackets(systems, {bounds, blend, view, camera, zoom, lights})` gives the packets from `physics.readParticleSystems()`; `drawParticles` gives it the frame's view, bounds and carried lights and lays them over everything.
- **Cost on Canvas.** Glare and particles are plain packets: no full-frame pass. The grade's tint is one multiply fill; its exposure, contrast and saturation and the light effects (bloom, star glow) are full-frame filters and blurs, which cost a software Canvas tens of milliseconds a frame, so a map that must stay cheap on Canvas grades with the night's tint and the grade's `hue` and `tint` alone (one fill each) and gets its stars from glare.

## Light grid

Glowing shapes (`emits`, above) light what is round them through a light grid: a small grid of the light arriving at each cell, baked once per map region and re-baked only when something glowing in it changes, like EEVEE's irradiance volume in 2D. A normal frame pays nothing for it: the light layer draws it as one more still part of its cached tiles.

`bakeLightGrid({bounds, cell, emitters, blockers, spread, strength, pass, cut, glow})` bakes one region (`bounds` `{left, top, right, bottom}`, cut into cells of `cell`, 16 or 32 world units: `LIGHT_GRID_CELLS`). Every emitter (as `drawingEmitters` lists them) adds its colour to each cell in reach, falling off as (1 − d / R)², where d counts its height (√(d² + height²)) and R is reach plus height, so a window three floors up reaches farther and softer than a sign on the ground. A cell that a blocker hides from the emitter's nearest point takes only `pass` of it. Then `spread` blur passes bleed the light round corners, the 2D stand-in for bounce: a cell inside a blocker takes no light, and light crossing a blocker between two cells keeps only `pass`, so a sign does not light the room behind its wall. Blockers are boxes `[left, top, right, bottom]` or `{outline}`; an emitter standing inside a blocker (a sign on a wall) is not hidden by that one. Pass the emitters and blockers within reach of the region too. With `margin` (cells, at least `spread`) a region is baked that much wider and cut back, so its edge cells see the light past them as the region beside it does; it also keeps a `rim`, the cells and a ring of one margin cell, `Float32Array` of (cols + 2) × (rows + 2) rgb, which `drawLightGrid` draws (cut back to the grid's bounds) so the blend between cell centres runs on across the edge, and two regions' grids meet without a seam. `patchLightGrid(grid, patch, part)` gives a copy of `grid` with the cells of `part` (`{left, top, right, bottom}`) taken from `patch`, a grid baked on the same cells over `part` grown by `spread` cells each side: how a moving emitter re-bakes only the cells it passes through, exactly as a whole bake would. Defaults are `LIGHT_GRID`: `cell` 32, `spread` 3, `strength` 1, `cut` .9 (how much of the dark a fully lit cell cuts), `glow` .35 (how strongly its colour is added), `pass` .06. It returns a `lightGrid`: `{left, top, right, bottom, cell, cols, rows, light, rim, key, peak, cut, glow}` (`rim` null without a margin), where `light` is a `Float32Array` of rgb per cell (0..1 and over), `key` a hash of what it shows, `peak` its brightest channel, `sample(x, y)` the light arriving at a point, `[r, g, b]`, read between cell centres, and `peakIn([x, y, w, h])` the brightest channel over a box and a cell round it (`createLightLayerParts` gives a tile the grid leaves dark no pictures). Reflections sample it like everything else under the dark.

`drawLightGrid(scene, grid, part, {clip, blend})` draws a grid into an `artScene`, scaled up smoothly as soft discs (a Gaussian per cell, whose lattice sums to a smooth field): `part` `'cut'` draws its brightness in white (default `destination-out`), `'glow'` its colour (default `add`), only the cells whose disc meets `clip` `[x, y, w, h]` when given. `lightGridPackets(grid, part = 'glow', options)` gives those packets alone, for a reflection target or a debug view. `createLightLayerParts({..., grids})` draws each grid meeting a tile into that tile's pictures: its cut after the still lights' cuts in the dark picture, and its colour in the colour picture. A tile's key names the grids' keys, so a still frame repaints nothing and a re-baked grid repaints only the tiles it meets.

`readLightGrid(settings)` gives a map's `light_grid` (`{cell, spread, strength, cut, glow, pass, regions}`) in its one form, with the defaults filled in. `regions` (`{'<rx>,<ry>': {cell, ...}}`, the map's region keys) overrides any of them for one region, so an interior corner bakes at 16 in a street map at 32. Unknown fields are refused.

`new lightGridSystem({settings, source})` keeps a map's grids. `settings` is the map's `light_grid` (`.settings` reads it back, `regionSettings(key)` gives a region's), and `source` is the world's data source (drawings and materials by id). `setLightGroup(name, on)` turns a light group's glow off or back on: the still and moving emitters of things whose `light_group` is `name` stop lighting, and each loaded region holding one is re-baked within the step budget (its old grid showing until then, so a street's lamps come on block by block).
- `attach(map, {radius = 2048, keep})` gathers the map's still emitters (its packets' drawings and components, at their elevation and layer heights) and its blockers (walls, unless a wall's layer says `blocks_light: false`, as glass does, and any packet marked `blocks_light`). It joins the map as the tier `light_grid` over every region (`every`), so a region's grid is queued to bake as it comes in reach and let go past it.
- `setMovers([{id, emitters}])` gives the moving emitters this step (a car's underglow, a glowing character). Set `data.live_emission` to `true` to keep a moving entity’s emitters live at every speed, including at rest. This prevents a second glow from the grid when it stops. Otherwise one that appeared, went, or moved half a cell queues the regions it reached and now reaches. `moversOf(entities)` makes that list from live entities that are not static and whose drawing or components glow (worked out once per drawing or component list), at their pose. `entityEmitters(body, source, {pose})` lists one body's glowing shapes.
- `updateState({budget_ms = 2})` bakes queued regions until the budget is spent, at least one a call, with the old grid showing until its new one is ready. It returns `{baked, pending}`. A region a mover alone changed re-bakes only the cells round the mover's old and new reach (`bakeCells(key, box)`); any other change re-bakes it whole (`bakeRegion(key)`, with a margin of `spread` cells). The Lobby calls `updateState`: a `mapLevel` whose map's `switches.light_grid` is true does it after physics.
- `grids(view)` gives the baked grids meeting `view` for `createLightLayerParts`, `sample(x, y)` the light at a point, and `liveLights({radius, glow, intensity, view})` a small live point light per moving emitter, to draw as live lights on top. The optional world bounds `view` skip emitters whose light cannot reach them. The test uses the final radius, including its eight-unit minimum. Omitting `view` preserves the whole set. `pending` counts queued regions, and `getStatistics()` gives `{bakes, patches, bake_ms, last_bake_ms, max_bake_ms, grids, pending, movers, still_emitters, walls}`.

## Reflections (`reflections.mjs`)

A wet street or a polished floor shows what stands over it. Nothing is painted twice by hand: the pass draws what exists a second time into a few targets and lays them on the ground, over the floors and under what stands on them. The engine draws from above, so a thing at height z shows `fall` × z (the classic's .75) down the world's y, and, under a height view, in the plane of its depth below the floor (`fallen(view, fall, z)`: k(−z) about the camera), so what leans away from the camera leans back toward it in the floor. Shapes are not flipped: a floor seen from above shows a footprint as it is.

**Where it shines is data.** `reflect` on a material or a floor step (`REFLECT`, read by `readReflect`): `true`, or `{strength = .5, wet = false, plane = false}`. `strength` 0..1; `wet: true` shines only as wet as the weather makes it (asphalt, pavers); `plane: true` is a true mirror (a reflection plane). `false` or null on a step turns its material's off. Drawing ignores it; the Directory validates it.

| Part | What it is |
|---|---|
| `REFLECTION_QUALITY` | `off`, `low`, `medium`, `high`: each `{scale, mask_scale, lights, emits, bodies, planes, bands, steps}`. `scale` sizes the light, probe, height and plane targets against the view, `mask_scale` the masks; `lights` and `emits` mirror light objects and glowing shapes; `bodies` is `none`, `silhouettes` (bodies block the light behind them, lit faintly by the light grid) or `screen` (the `reflection` effect where the backend draws it, silhouettes elsewhere); `planes` draws reflection planes; `bands` shimmering strips; `steps` the screen-space march's samples. |
| `maskSteps(steps, {materials, wet, part})` | Floor steps as the mask draws them: each clears what is under it at its own alpha, then paints white at its strength when it shines (times `wet` for wet materials). `part: 'plane'` keeps only the planes. Text, glows and ground shadows are left out; a raised step (a kerb's `thickness` and `sides`) masks as its footprint. |
| `createReflectionMask({extent, floors, materials, wetness, tile_size, view, ahead, part, key})` | The mask as picture packets per tile of `tile_size` over `extent` meeting `view`, the tiles within `ahead` marked `prepare`. A tile's key names the floors array, the part and the wetness step (`wetStep`: eight steps dry to soaked), so a frame where nothing changed paints nothing. |
| `createReflectionProbes({extent, emitters, fall, tile_size, view, ahead, key})` | The probes: per tile, the baked mirror of the glowing shapes that hold still (`drawingEmitters`' list) reaching it, keyed by the emitters array (a new one when a sign switches off). |
| `drawLightReflection(scene, light, {fall, strength, view})` | A light layer light's mirror, added: a wide scatter, a long smear, its head where it falls (`height` up, default 0) and a hot core; `light.reflect` scales it. |
| `drawEmitterReflection(scene, emitter, {fall, strength, view})` | A glowing shape's mirror in its colour and a soft smear under it, added. |
| `heightPackets(part, {hmax, drawing})` | What the height target draws for a look part: red the height over `hmax`, green that something stands there; a top at its top's height, a drawing at its middle, a wall from its base's height at its foot to its top's (a side that is not a quad, a triangle or a curve, at its top's). |
| `reflectionMatrix(z, fall, view)` | The matrix that draws something at height z where its reflection shows (`fallen`). |

`new reflectionPass(render, {quality = 'medium', fall = .75, layer = -99, ground = -100, budget_ms = 2, key = 'reflect'})` owns the targets (`target(name)` gives their ids: `mask`, `plane_mask`, `light`, `plane`, `probe`, `height`). `await prepare()` registers them for the camera's viewport (again after a resize or a quality change; it does nothing when they fit). `draw(frame, {extent, floors, materials, wetness, lights, emitters, grid, time, ripple, tile_size, ahead, blend})`, inside a render hook, draws one frame:

1. the masks, stamped from their baked tiles;
2. the light target: the probes (unless the screen-space walk falls back to them), every light's mirror, every moving glowing shape's mirror, and, without the screen-space walk, the bodies over the ground as silhouettes cut out of the light and lit by `grid.sample(x, y)` (a light grid or a `lightGridSystem`), then cut to the mask;
3. with `bodies: 'screen'` on a backend that declares `effect:reflection`: the probe target and the height target (every look over the ground, `heightPackets`), and the `reflection` effect put first in the frame's effects;
4. the reflection planes: what stands over a plane (on screen or just off it) drawn again whole through `lookParts({mirror})`, cut to the planes' mask;
5. the light target laid on the ground at `layer` in `bands` strips each shifted sideways by `ripple` px with `time` (added), and the planes over it.

`darknessCut({opacity = .85})` is the packet to hand the light layer's `cuts`. `quality` is the level now drawn and `setQuality(level or record)` changes it; when `draw` takes longer than `budget_ms` 30 frames running the level steps down for the session and tries back up after 600 steady frames (the saved setting never changes; `null` keeps it fixed). `statistics` gives the last frame's `{ms, packets, level, ssr}`.

Not yet: puddles as objects and wetness from a weather system (the pass takes a wetness number), the `glint` sparkle texture, and the darkness lift for the screen-space part (it is added after the light layer, so it shows lit already).


### Picture storage and reuse

Canvas and WebGL use the same retention policy. Each active backend can retain 64 MiB of RGBA picture pixels by default, or 96 MiB when the browser reports at least 4 GiB of device memory. This leaves room for detailed scenery on high-density displays. Storage is allocated on demand. Set `pictures.max_bytes` on Canvas or `max_picture_bytes` on WebGL to override the ceiling. This count excludes the main frame, other resources, transient buffers and driver overhead.

Both prefer the requested density and can reuse the next sharper density for scale-independent packets. A picture with blur, shadows or external material references needs its exact density. New content needs a new key. Active layer pictures have a soft quarter share to avoid displacing recently used scenery. Either class can borrow unused space. Preloading is limited to one new picture per frame within the Canvas painting budget. At capacity, up to one eighth of storage can be reclaimed for upcoming pictures from entries unused for more than eight frames. This is a soft limit on speculative replacement. A fully visible scene can use the entire store. A preload request keeps an anticipated tile in that set without promoting it to displayed artwork. The cache tries unused preloads before recent art when visible pictures need room.

Quarter and half density tiers shrink pictures on zoom out. When Canvas runs out of painting time, a visible tile can borrow the next lower density for scalable artwork. It tries the requested density first every frame. A picture that sampled a texture's base colour is replaced on its first use after that texture finishes. This includes a tile prepared outside the view. Other textures leave the picture alone.

Visible layer pictures can use at least half the regular painting budget even when ground tiles spend it first. Off-screen preparation gets no extra time. Canvas gives short animations one third of the regular time budget, separately from scenery. A `temporary: true` picture expires after one missed frame. A `replay: true` picture uses the same animation budget but stays in the ordinary eviction queue. With a positive budget, up to five visible replay pictures of at most 25,600 pixels each can finish even if the animation budget runs out. These pictures would otherwise draw their shapes directly. Frame buffers more than twice the last two frames' needs and above 1,024 slots shrink back to the larger of those two counts. This releases excess storage after a texture bake.

A background entity can opt into sampled component art with `look.pose_picture = {radius, near, zoom, rate, frames}`. Set a positive `radius` in world units large enough for the whole projected outfit, including moving arms. Beyond `near` world units and at or below `zoom`, a picture-capable renderer can draw flat, self-contained shapes together at the top layer's depth. Only use this where approximating overlap between individual parts is acceptable. Textures resolve inside the picture. Walls, covers, weather overlays and non-normal blends keep their individual drawing.

Samples follow the body between updates at `rate` per simulated second. Optional `frames` divides a repeating base clip into that many phases. A completed phase can replay while the outfit, clip, angle, lighting mode, weather cover and perspective still match within the sampling tolerances. The renderer keeps at most 96 phase records in addition to the last pose per entity. After five misses in a draw it can hold a compatible last pose for up to two sample intervals. This is an approximation for background walkers. Use live drawing for nearby actors and for animation driven by unrelated layers.

A `look.solid_body` object can be stamped as one picture with its own night masks. At zoom 0.8 and below, translation can reuse the stamp. The footprint follows the body in world space. Its image, projected bounds and lighting masks move together by the average projection of the lowest and highest planes. Turning, a changed look or changed weather invalidates the stamp. Relative movement of camera and object triggers a rebuild when either plane drifts by more than 0.75 world units (0.75 screen pixels when zoomed out). Up to four stamps rebuild per frame. While waiting, one can reuse a stamp up to twice the threshold, then draws live. A joint, pulsing layer, live mesh, dressed facade, halo or blend that depends on underlying paint prevents whole-body stamping. Retained silhouettes use immutable paths for lighting and clipping.

Large tops with six or more plain shapes using normal blending can be painted in world-aligned tiles. Tiles span `FLOOR_TILE` (512 world units) with a one-unit overlap. `FLOOR_DENSITY` caps them at one pixel per world unit. At half a device pixel per world unit or less, flat ground uses 1,024 units per tile. After occlusion sorting, adjacent ground pictures sharing one grid cell and layer are painted together in order. A different layer or intervening draw stops the group. Raised floors retain their own projection. The renderer requests the half-tile margin plus up to 0.75 seconds of camera travel, capped at one additional tile. It draws visible missing tiles immediately if no suitable cached density exists. A picture's `max_density` caps the raster density using `pictureDensity(densities, scale, max_density)`.

Walls are not stamped: a wall's face leans toward the camera like a photograph of it, its top edge scaled about the camera by another amount than its foot, and Canvas can only stretch a picture evenly. Kept within a pixel, a face would be many strips (`heightView.tiles`), each one stamp, and that is not shown to cost less than its window detail drawn as shapes (about a quarter of a panning frame on a busy street).

For one-pixel softening on Canvas layers of at least 65,536 pixels, the layer is smoothed down to half dimensions and interpolated back during compositing. This approximates the padded blur. Grading keeps the original mask. Opaque bloom on frames of at least 262,144 pixels takes its threshold from a half-size copy to bound the filter input. These thresholds avoid extra surfaces on small layers.

`drawNight` uses full world-aligned tiles even for the last row and column. Projected lights move with perspective and are drawn separately, so a camera pan leaves the static ground tiles reusable. Live lights outside the view skip submission. The visible view is drawn first. Its `margin` accepts a number or the four margins from `aheadOf`. `camera.velocity` reports travel in world units per second before camera shake and resets on a cut. The map passes the same lookahead to the grid and the night tiles. Direct callers of `createLightLayerParts` still control the extent and grid origin. Canvas shares consecutive matching clip stacks only for equal geometry, coordinates and winding rules within one pass. Single rectangular fill paths use Canvas’s direct rectangle operation.

`render.getPictureStatistics()` returns an immutable snapshot from the renderer's `picture_statistics` getter. Canvas `pictureCache.statistics` gives the same fields. `pictures`, `bytes`, `layer_bytes` and `max_bytes` describe resident storage and its cap. `hits`, `builds`, `prepared` (included in builds), `evictions` and `fallbacks` reset each frame. Only displayed hits count. The preview’s Picture cache hits row shows hits divided by displayed requests across up to 30 samples. Its children show current memory and counts per frame, separate from the timing totals.

Both backends implement `setPictureLimit(bytes)` and `getIdlePictureBytes(frames)`. Canvas delegates to `pictureCache.setLimit(bytes)` and `pictureCache.idleBytes(frames)`. The limit is a positive whole number of bytes. Raising it preserves existing pictures and allocates on demand. Lowering it immediately releases excess surfaces or textures in the usual eviction order. Passing null restores the constructor's original limit. Idle memory is sampled on request using a positive whole frame count. A never-displayed preload ages from its last preparation request. Idle pictures can be useful again after a camera turn.
