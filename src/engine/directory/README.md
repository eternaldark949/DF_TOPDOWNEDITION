# LV2 Directory: the data layer

The libraries every engine level reads from. Four jobs:

1. **Data structures** (`structures.mjs`): what each kind of data looks like, with validation.
2. **The registry** (`registry.mjs`): the one place data is looked up by qualified id `library:local`, with templates and `extends`.
3. **Loading** (`loading.mjs`): turning authored library data into ready-to-use data once, at load time.
4. **Default libraries** (`defaults/`): the data the engine needs to run with no game installed. Today: the base entity kinds and a default humanoid. Materials and plants come later.

- **May import:** `src/engine/directory/`, and types and constants from `src/engine/basement/`.
- **Must never:** contain behaviour, contain game content or a game name (a game's data lives in its own data folder), import the Lobby, the Penthouse or the game, or create entities or worlds.
- **Banner:** every `.mjs` file starts with `// ===== LV2 DIRECTORY =====`.

Section 2 of [READ-FIRST/ENGINE-ARCHITECTURE.md](../../../READ-FIRST/ENGINE-ARCHITECTURE.md) has the full rules. Import everything from `index.mjs`. Tests: `node --test src/engine/directory/tests/*.test.mjs`.

## How the levels use it

The boot code creates the registry, registers the game's libraries into it, and hands it to the world:

```js
import { assetLibrary } from '../../engine/directory/index.mjs';
const registry = new assetLibrary({ libraries: [...] });
const physics = new physicsSystem({ asset_library: registry });   // or new gameEngine({ asset_library: registry })
```

The Basement never imports the Directory. It defines the contract it needs (a *data source*: `resolveTemplate()` and `getResource()`, see the physics API reference) and the registry provides it.

## Default libraries

`defaults/engine.json` is the library `engine`. `ENGINE_LIBRARIES` holds it validated and frozen; `createEngineRegistry({libraries=[]})` returns a registry with it first and then `libraries`, each run through `validateLibrary`.

| Id | What it is |
|---|---|
| `engine:entity`, `engine:character`, `engine:prop`, `engine:static`, `engine:trigger`, `engine:decoration` | The base entity kinds: physics type, collision group and mask, a default shape and mass. |
| `engine:humanoid` | A character (mass 15, radius 12) whose assets are the four resources below. The Penthouse humanoid boots from it. |
| `engine:humanoid_skeleton` | `skeleton`: root, pelvis, torso, head, and per side shoulder → elbow → hand and hip → knee → foot. Anchors `hand_l`, `hand_r`, `head`, `back`, `seat`. |
| `engine:humanoid_clips` | `clip_set`: `idle` (breathing, head bob) and `walk` (steps, arm swing as far forward as back, in a straight line along the walk (each shoulder turned square to it, not angled in as it hangs at rest), with the elbow bending on the way forward, the pelvis turning with the forward leg and the hips turning back against it, the shoulders turning the other way and the head turning back against them so it keeps facing ahead, the hips swaying over the planted foot, `footstep_l`/`footstep_r` markers) and `strafe_arms` (stepping sideways: each arm swings out to its own side once a cycle, the left at a quarter and the right at three quarters, and back to hang at the side, never in across the waist). |
| `engine:building` | A static, `building`-tagged template whose collision box fits every solid floor of its components: a building is one entity with a component per wing and a layer per floor. |
| `engine:humanoid` components | The person's parts as data: feet, arms, hands, torso, head and its hair (`crown`, a part of its own over the head, so a hat can hide it) on the skeleton's joints, with heights from the floor to 1.75 m and colours from its look values. |
| `engine:humanoid_locomotion` | `locomotion`: idle `idle`, walk `walk`, feet `foot_l` and `foot_r` (the walk is measured from them), moving above 4 px/s, planted: each leg hip to foot, a standing foot steps after 4 px or 0.4 rad, a step takes 0.22 s and a lift 0.1 s; it turns round at 7 rad/s (180° in under half a second) with the torso 0.3 rad and the head 0.2 rad more leading, and stepping sideways its arms swing out to the side and its hips stop turning with the stride (`strafe_arms`, which also holds the pelvis and hips square, nine tenths of the way at a pure side step), so the legs step straight along the way it moves. Its walk clip is its walk at 70 px/s (1.4 m/s); slower, toward a 30 px/s stroll, the arms swing 0.45 as far, the elbows bend 0.6 as much, the hips turn half as much (the shoulders as much as at its walk), the stride is 0.7 as long and the hips sway 1.15 as far; faster, toward a 160 px/s brisk walk, the arms swing 1.9 times as far, the elbows bend 3 times as much, the hips turn 2.8 times and the shoulders 2.6 times as far, the stride is 1.3 and the sway half; past that, toward a 350 px/s run (7 m/s), the arms swing 2.2 times as far, the elbows bend twice as much and are held 1.3 rad more bent, the hips turn 3 times and the shoulders 2.4 times as far, the stride is 1.9 and the sway a quarter. |
| `engine:door_double`, `engine:door_saloon` | `door_kind`s `double` (two hinged leaves, 7 kg each) and `saloon` (two light, fast-closing leaves). |

A game registers its own libraries beside it (`createEngineRegistry({libraries: [...]})`), and its templates may extend `engine:` ones.

## Registry: `assetLibrary`

`new assetLibrary({libraries=[]}={})` accepts data-only library packets `{library_id, resources?, templates?}`. Ids are `library_id:local_id`; local keys use letters, digits, underscores, dots or hyphens. Libraries contain plain JSON only (no class instances, no non-finite numbers, no `__proto__`, `prototype` or `constructor` keys).

| Method | Contract |
|---|---|
| `registerLibrary(definition)` | Atomically resolve and validate resources and template inheritance; returns the registry. Duplicate library ids, cycles, missing parents or resources and unsafe data throw and leave nothing registered. |
| `hasTemplate(template_id)` | Boolean. |
| `getTemplate(template_id)` | Immutable, fully resolved template; an unknown id throws. |
| `resolveTemplate(template_id, overrides={})` | Detached copy of the template merged with `overrides`, resource bindings validated. With no id, `overrides` is used alone. |
| `listTemplates({kind?}={})` | Qualified template ids. |
| `getResource(resource_id)` | Immutable resource `{kind, ...}`; an unknown id throws. |
| `listResources({kind?}={})` | Qualified resource ids. |
| `exportLibraries()` | Detached copies of the registered library packets, lengths read. The registry keeps the caller's own packet rather than a copy of it: the resolved resources are the copy it works from. |

`mergeDefinition(base, changes)` is the merge rule templates use: plain objects merge recursively, arrays and other values replace, nothing shared is mutated.

A template needs a `kind` (see the Basement's kinds); its `assets` map slots to resource ids, qualified against its own library when written bare.

**One base per kind.** What several records share is written once, never copied:

- A resource may `extends` another resource, as a template extends a template: the parent's fields under its own, by the same merge, its `kind` too unless it gives one (`"hunter_alpha": {"extends": "hunter", "health": 133}`).
- A piece that several records hold inside an array or a nested field (a light, a shopfront, a hair's cap) is a `part` resource, and anywhere in a template or resource an object `{"use": "<part id>", ...}` stands for that part with the object's own fields over it (`"lights": [{"use": "street_light", "height": 235}]`). A part may use another part. Both are resolved when the library is registered, so nothing past loading sees `extends` or `use`; a missing parent or part, a used resource that is not a `part`, or a cycle refuses the whole library.

Parts and parents resolve within their own library or an earlier one.

## Structures

| Kind | Shape |
|---|---|
| `prop_catalog` | `{ types: { <type>: { defaults: {...authored options}, movable?: boolean } }, families?: { <family>: { look: { <field>: { kind, default, min?, max?, values?, note? } } } } }`. A family is a kind of piece one artist draws; its `look` is a schema whose field kinds are `color`, `colors`, `number`, `integer`, `boolean`, `text` and `choice` (one of `values`). A type whose defaults name a `family` is a preset of it, and its defaults' `look` sets some of the family's fields. |
| `map_layout` | `{ map_id?, props: [{ type, x, y, ...fields }], ...other per-map lists }`. A placement's fields override its type's defaults; a field set to `null` removes that default. |
| `skeleton` | `{ rig_id, joints: [{ name, parent?, position?, rotation?, scale?, limits? }], anchors? }`: the Basement's `rigDefinition` packet. px and radians, +x forward, −y left. |
| `clip_set` | `{ clips: [...] }`: the Basement's `animationClip` packets for one skeleton. |
| `carry` | How a person carries what it holds (the Penthouse `carrier`, checked by `validateCarry`): `places`, each `{ hands, spots, reach, reach_time, draw_time }`: which hand (`r`, `l`) takes each piece, one `attach` spot on the body per hand (`rig_anchor`, `at`, `rotation`, `elevation`), the clip the hands reach it in, and the seconds reaching it and drawing it (and letting go when put away) take. `strike_body` (optional): the suffix naming a strike's lower-body clip (`jab` + `_hips`). `kick` (optional): `{ clip, full }`, a shot's kick clip, at full weight for a kick of `full` px. `sway` (optional): `{ clip, full_speed, fade, settle }`, the clip carried things swing by walking, full at `full_speed` px/s, eased over `fade` s, and held off `settle` s after a shot. |
| `locomotion` | `{ idle, walk, feet \| stride, moving_speed }`: the standing and walking clip ids; either `feet`, the foot joints the walk is measured from (`measureGait`) so a planted foot never slides, or `stride`, a fixed px per walk cycle; and the px/s above which a body is moving. `plant` (needs `feet`): `{ legs, step_reach, step_turn, step_time, lift_time }`, one joint chain per foot (hip first, ending on that foot, in the order of `feet`); a planted foot is held where it came down while the body walks or turns over it, and a standing foot steps again once the body has moved `step_reach` px or turned `step_turn` rad over it, its hold fading over `step_time` s (a walking foot lifts over `lift_time` s). `steer` (optional): `{ turn_speed, lead, side_clip, side_arms, ease }`: how fast in rad/s it turns round toward the way it walks (the humanoid's `turn_speed`, for `setMovement`); `lead`, joints by name with the angle in radians each turns ahead into a turn at full turn speed (up to π/2); `side_clip`, a clip the arms (the joints it moves) take over from the walk by `side_arms` (0..1) times how far sideways it steps, kept in step with the walk's distance clock; both eased over `ease` s. `pace` (optional, needs `plant`): `{ speed, slow, brisk, run }`: `speed` is the px/s (at its own size) the walk clip is made for; `slow` and `brisk` (each optional) are the walk at a slower and a faster `speed`, each `{ speed, arms, elbows, hips, shoulders, stride, sway, bend }`: `bend` holds the elbows that many rad (0..π/2) more bent, and the rest are factors 0..4 (1 when left out) on the arms' forward-and-back swing, the elbows' bend, the pelvis's turn (and the hips' turn back against it), the shoulders' (torso's) turn, each leg's stride (hip swing and knee bend; the foot turns back to meet the ground as it did) and the hips' sideways sway. Between those speeds the walk blends toward the end it nears, and its measured stride with it, so the planted foot still stays put. `run` (optional, needs `brisk`, a faster `speed` than it, the same factors) is its run: past the brisk speed the brisk walk blends on toward it, on a layer of its own over the pace. |
| `door_kind` | `{ name, leaves: [{ from, to, motion: 'slide' \| 'hinge', travel?, pivot?, hinge?, side?, suffix? }] }`: the leaves that fill a door's opening. A map door names it in `type`. The Basement maps README has the full rules. |
| `texture` | `{ size: [w, h], steps, values, base, pixels_per_unit? }`: a surface that repeats, drawn from steps over one tile in world units, its colours `"$name"` read from `values`. A material repeats it with `fill: { type: 'pattern', texture, values?, scale?, rotation?, offset? }` (a bare texture id is in the material's library), its values recolouring it. `validateTexture` checks it. |
| `screen` | A UI screen for the Basement UI: `{ name, items, layout?, focus?, transition?, pauses_game?, controls?, modal?, closes_on_back?, open_with?, style?, class?, css?, layer? }`. `validateScreen` checks it (with the UI's `readScreen`); `screensOf(registry)` returns a registry's screens ready for `ui.define`. The [UI README](../basement/ui/README.md) has every field. |
| `body` | `{ shoulder, shoulder_back, deltoid, chest_front, chest, upper_back, back, bust, hip_front, hip_back, hip_width, cleft, leg, thigh, calf, upper_arm, forearm, *_belly, hand, foot }`: a humanoid's proportions in px from above (+x forward). Shoulder joints at ±`shoulder`, set `shoulder_back` behind the torso's centre, thighs at ±`leg`; the torso from `upper_back` to `chest_front`, half-broad `chest` in front and `back` at the shoulder blades; the pelvis from `hip_back` to `hip_front`, `hip_width` at the hip bones, `cleft` the seat's notch; `deltoid` the shoulder cap's radius; `bust` `{ x, y, radius, forward?, cleavage? }` or null (two lobes centred at `x`, ±`y`, `radius` across and `forward` ahead, meeting at a notch, and the cleavage crease's length); each limb `[near, belly, far]` radii and its `_belly` (0..1); `hand` and `foot` scale their size; `walk` `{ pelvis_turn, shoulder_turn, hip_sway }` (optional) is how it carries its walk: the walk clip's pelvis and shoulder turn each way in radians and the hips' sway over the planted foot in px, each the peak of that track, timing kept. `validateBody` checks it. The engine library has `body_female`, `body_androgynous` and `body_male` (classic's canons), walking with hips ±0.141, ±0.1 and ±0.061 rad, shoulders ±0.124, ±0.13 and ±0.192 rad, and sway 0.86, 0.52 and 0.17 px (the female and male twice as far apart as at first, round the androgynous middle; the female's shoulders turned twice as far at ETERNAL's ask, nearly as far as the androgynous). |
| `body_build` | `{ width?, depth?, head?, scale?: { <body number>: factor } }`: changes a body, scaling it across, front to back and the head's own size, and multiplying single numbers. `validateBodyBuild` checks it. The engine library has `build_slim`, `build_athletic`, `build_curvy`, `build_broad` and `build_heavy` (classic's builds, its shoulder and hip rules worked out into `scale`, plus front-to-back numbers to match each build's width: `chest_front`, `upper_back`, `hip_front`, `hip_back`). |
| `garment` | `{ slot, components, values?, chain?, cloth?, hides? }`: something a humanoid wears. `components` are the body parts it brings, each on a rig joint and named as the body part it stands in for (a skirt's `pelvis`, `thigh_l` …; a name the body lacks is added); `values` are the colours its steps read (`"$top"`) with their defaults; `chain` is a physical chain packet for what swings (a ponytail's joints); `cloth` is a cloth mesh for what trails and drapes (a train): `{ name, points, edges, anchors, mass?, radius?, stiffness?, damping?, settle?, slack?, wind?, collide?, joint?, wiggle?, fall? }`, its points in px around the body at height 1 (+x forward), the anchored ones moving with the body (or, with `joint`, in that joint's frame as its steps are, turning with it: loose hair on the head; `wiggle: { force, rate?, phase? }` sways it; `fall: [x, y]` pulls it the way the body faces, per second squared, so hair lies down the back), the rest the Basement's `createCloth` fields (`collide: true` and it piles against walls and furniture; its own person never stops it). Its steps draw through it with `mesh: { name, vertices }`. `hides` names body parts (components, whoever brought them) left out while it is worn: a raised hood hides the hair's `crown` and keeps the head, so long hair hanging below it still shows. It fills one `slot`, any name. `validateGarment` checks it, the components with the Basement's `readComponents`; the Penthouse humanoid's `wear(id, {values})` puts it on. |
| `screen_style` | `{ css }`: CSS rules (text or a list) that several screens share, such as a frame every pause page wears. `validateScreenStyle` checks it; `screenStylesOf(registry)` returns them for `ui.addStyles`. |
| `font` | `{ family, src, weight?, style? }`: a font the screens' CSS may name. `validateFont` checks it; `fontsOf(registry)` returns them for `ui.addFonts`. |
| `effects` with `default: true` | The look the whole game is graded by: `baseGradeOf(registry)` returns the first one's id, or null. A map's `grade` tunes, replaces or drops it. |
| `film_grain` | `{ amount?, size?, fps?, tile?, offsets? }`: film grain over the game (the UI's `readGrain`). A `tile` provides an image `src` and its square size in `pixels`. `offsets` are animation translations in tile pixels. `filmGrainOf(registry)` returns the first record for `ui.setGrain`, or null. |
| `item` | Something an inventory holds: `{ name, description?, icon?, category?, stack?, slot?, price?, status?, tags?, ... }` (the Basement inventory's `ITEM`). `validateItem` checks it with `readItem`. |
| `status_effect` | A timed change to properties: `{ name, label?, color?, icon?, seconds?, stacking?, max_stacks?, modifiers: [{ property, multiply?, add? }], ... }` (the Basement status system's `STATUS_EFFECT`). `validateStatusEffect` checks it with `readStatusEffect`. |
| `map` | `{ size: [w, h], setting?, spawn?, grade? (changes to the game's look by effect type, a stack or preset of its own, or false), floors?, wall_look? ({ material, sides?, height?, layer?, facade?, panels? }), walls?, wall_panels? ([{ x, y, w, h, panels }]), placements?, lights?, triggers?, rooms?, doors?, room_links?, cloths?, regions?, ... }`: a whole map, the Basement map builder's definition, found by its id like any resource. `setting` (`interior` or `exterior`) is the builder's `kind`, since the resource's own `kind` is `map`. Fields the builder does not read (a label, landmarks, windows) are the game's data and are kept. `validateMap` checks it; `mapDefinition(registry, id)` returns a detached copy ready for `new mapInstance(physics, definition, options)`, with `map_id` set to the id. |

`validatePropCatalog`, `validateSkeleton`, `validateClipSet`, `validateLocomotion` and `validateFigure` (each `(data, where?)`) and `validateMapLayout(layout, types?, where?, families?)` (with `families`, every placement's `look` is checked against its family too) throw a `TypeError` naming the first problem, and return their input when it is well formed. `validateDoorKind(data, where?)` checks a `door_kind`, and `doorKindsOf(registry)` returns a registry's door kinds by name for the map builder's `door_kinds` option. `validateLibrary(library)` runs the matching check on every resource whose kind has one. `STRUCTURES` describes each kind in one line.

## Loading

| Function | Result |
|---|---|
| `resolvePlacement(placement, types)` | The placement's full options: its type's defaults, then its own fields, `null` removing a default. A placement's `look` merges over its type's look field by field (`null` hands a field back to the family default). An unknown type throws. |
| `resolvePropLook(families, family, look)` | A piece's whole look: the family's defaults with `look` over them. `checkLook(family, look, where?)` throws on a field the family does not declare or a value not of its kind. |
| `resolveLayout(layout, types, {omit=[]})` | `{ props, prop_types, ...other fields }`: every placement resolved, `prop_types[i]` naming the type of `props[i]`, every other field copied in authored order except those in `omit`. |
| `isMovable(type, types)` | The catalog's `movable` flag for the type (false when unknown). |

Every result is a detached copy. Loading keeps no state and never touches a world.

## Data checks

| Function | Result |
|---|---|
| `identifier(value)` | Returns `value` when it is a non-empty string other than `__proto__`, `prototype` or `constructor`; otherwise throws. |
| `nonnegative(value, name)` | Returns `value` when it is a finite number of zero or more; otherwise throws, naming `name`. |
| `jsonCopy(value)` | A deep copy that refuses anything JSON would drop or change (non-finite numbers, class instances, sparse arrays, cycles, unsafe keys), so the result survives a save file. |
