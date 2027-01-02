# LV3 Penthouse: prefab toys

The proof that the levels below work. A prefab invents no mechanism: it is built only from Basement systems and Directory data, and boots on the Directory's default libraries with no game present. Built: `objects/`, `humanoid/` (with its `carrier`). Planned: `foliage/`.

- **May import:** `src/engine/basement/`, `src/engine/directory/` and `src/engine/penthouse/`.
- **Must never:** import the Lobby or the game, contain game rules, or contain a mechanism the Basement lacks. A missing mechanism is added to the Basement first.
- **Banner:** every `.mjs` file starts with `// ===== LV3 PENTHOUSE =====`.

Section 2 of [READ-FIRST/ENGINE-ARCHITECTURE.md](../../../READ-FIRST/ENGINE-ARCHITECTURE.md) has the full rules.

## `objects`

`createObject(elements, record, at, overrides)` makes any object from a catalog record; `objectPacket(assets, record, at, overrides)` is the packet it would make. The record's fields switch its parts on: `entity_type`, `assets.drawing` (its look), `look` (kept as the `look` property), `bounds` (collision bounds fitted from the drawing's solid steps with the Basement's `fitBounds`: `circle`, `box`, `capsule`, `hull` or `parts`), `collision_shape` (always wins), `assets.material` (its `surface` sets friction and restitution) and `data`. The drawing and material are checked with the Directory's `validateDrawing` and `validateMaterial`. What a record makes besides its pose (its resolved look, components, fitted bounds, reach, lights and surface) is worked out once per data source, template and the record's own fields other than `position`, `rotation`, `elevation` and `data`, and every later packet of the same record shares it, frozen: a city's thousands of trees and drains cost one each. An entity made from a packet copies what it shares. The engine file exposes it as `engine.createObject(record, at, overrides, {lifetime})`, which goes through the Lobby so level objects leave with their level. The user guide is [Objects in src/engine/API.md](../API.md#objects).

## Example: a bar cart from one data file

`examples/bar-cart.json` is a whole object as data, the classic apartment bar cart rebuilt with no drawing code: a `frame` component (wheels on the floor, a lower shelf at 25 cm, brass posts, the tray at 80 cm, the handle) and a component per thing on the tray (three bottles with a body and a neck, a decanter and its stopper, an ice bucket, two coupes on stems), each at its own height so the height view leans them. Leaning, each thing on the tray draws whole, farthest from the camera first, so a near bottle covers the foot of a far glass. It is painted in material records (brass, smoked glass, bottle glass, cork, crystal, steel, ice…) in the same library; its `look.values` pick which material each part takes (`frame: 'brass'`), and a layer's `sides` name a material too, so no colour is written in the record. `bar_cart_chrome` extends it and picks chrome, tinted glass and port, and what it does is a name in its data (`behaviour: 'refill_drink'`) for the game to register. `createObject(elements, 'examples:bar_cart', at)` makes it; Canvas and WebGL draw it alike. A game's catalog holds records like it in `game/data`. Tests: `tests/example-objects.test.mjs`.

## `humanoid`

A person made of engine parts: a character body from the `engine:humanoid` template, a rig built from its `skeleton` and `clip_set`, Basement IK and physical chains. Its body is made of components on the rig's joints (feet, upper arms, forearms, hands, torso, a head with hair as a second layer), each layer at its own height in the template's data, so the render system draws it like any entity, its look values (`skin`, `shirt`, `shoes`, `hair`) colour it, `outline` and `outline_width` (a translucent black, `rgba(0,0,0,0.22)`, 0.3 units wide) edge every body part so a forearm over an upper arm or a hand over a hip reads apart, on any skin tone, and its collision reaches 1.75 m tall. It boots with no game:

```js
import { physicsSystem } from '../basement/physics/index.mjs';
import { createEngineRegistry } from '../directory/index.mjs';
import { humanoid } from './index.mjs';
const physics = new physicsSystem({ asset_library: createEngineRegistry() });
const person = new humanoid(physics, { position: [100, 100] });
person.entity.setMovement([1, 0]);
// each step, whoever owns it: person.updateState(); physics.updateState();
```

| Member | Contract |
|---|---|
| `new humanoid(physics, {template:'engine:humanoid', body, build, height:1, entity:null, ...packet})` | Creates the body (the rest of the packet: position, rotation, name, data…) and its rig, playing the idle clip. The world's data source must hold `template` and its `skeleton`, `clips` and `locomotion` assets; every component's joint must be in the skeleton. `body` names a `body` resource (its proportions; the template's `body` asset by default) and `build` a `body_build` that changes it (the template's `build` asset, or none); `height` scales it all. Pass a restored `entity` instead to take over a humanoid loaded from a save. |
| `body` | `{ body, build }`: the resource ids it was made with (build null), or null for a template with no body. |
| `entity`, `rig` | The character entity and its animation controller. |
| `updateState()` | Plays the walk clip, on distance travelled (measured once from the locomotion's `feet` and scaled with the body, so the planted foot keeps its place on the ground; with the locomotion's `plant`, each planted foot is also held on its spot by a `plant_<foot>` IK goal while the body turns, and a standing body steps its feet round when it turns or drifts too far over them), while the body moves faster than the locomotion's `moving_speed`, otherwise idle. Steers the leg stride toward actual movement while leaving the torso’s facing free. With the locomotion's `steer`, its shoulders and head lead a turn by how fast it turns, and the more sideways it steps (strafing) the more its arms swing out to the side instead of forward and back, never in across the waist. With the locomotion's `pace`, the faster it walks the longer its stride, the wider its arm swing and elbow bend and the more its hips and shoulders twist, and the less its hips sway side to side; slower, the other way (the walk at its slow or brisk end, `pace_slow`/`pace_brisk` on a `pace` layer, blended in by its speed; past brisk, the locomotion's `run`, `pace_run` on a `pace_run` layer over it). Call it once per step before the world steps. While its rig rests out of sight (`physics.rigs.isResting`, the Lobby's view) it does none of this: its planted feet let go, and they plant again where they are once it is back in sight. Far off (its rig plain: past the rigs' detail radius) it walks on, paced and steered, but its feet do not plant. |
| `releaseFeet()` | Drop the walking IK goals before taking over the legs. Resume `updateState()` to plant again. |
| `stand(clip, {fade})`, `stance` | Stands in `clip` (a clip over the pelvis and legs: where each foot stands, the hips' turn, the knees' bend) while it stands still: the clip fades in over `fade` s (0.2) on a `stance` layer once it stops and out as it walks, and once faded in the feet step into it one at a time, left first, as they step round a turn (`stand(null)` steps them back). `stance` is the clip it stands in, or null. A save made while it stands in one keeps it. |
| `perform(clip, {fade:0.25, speed:1, time})`, `stopPerforming({fade:0.3})`, `performance` | Plays one of its rig's clips over its own layers on a `perform` layer (order -5, masked to the joints the clip moves): a dance, an emote, a gesture. It fades in from the pose it is in; its feet let go while it plays, so the clip moves the legs, and a `root` track turns or bobs the whole body (a spin on the spot). Called again with the clip it plays it carries on; `time` (seconds into the clip, counting every loop) puts its clock there, so a caller can keep it on a beat each step. `stopPerforming` fades it out and its feet plant again where they are; `performance` is the clip (also while it fades), or null. A save made while it performs keeps it. What to perform and when is the game's call. |
| Layer order | Its own layers (the walk on `base`, `pace`, `stance`, `side_arms`, `step_axis`, `turn_lead`, and a performance on `perform`) play at negative `order`s, so any layer a game plays over it at the default order 0 (a weapon's hold, a strike) blends after them, whichever started last. |
| `walk_clip` | The clip it walks in (its locomotion's `walk`): while its base layer plays it, it is walking, and that layer's clock counts its steps, so a layer a game adds (a gun's swing) can keep step. |
| `turn_speed` | How fast (rad/s) the body turns round toward the way it walks, from its locomotion's `steer`: pass it to `setMovement` with `face_movement` (undefined turns at once). |
| `reachFor(hand, target, {weight})` / `release(hand)` | Two-bone IK puts hand `l` or `r` on a world point, elbow outward / removes it. The arm is lifted first by the clip set's `arm_up_<side>` clip (when there is one), as an arm hanging at rest is too short from above to reach. |
| `lookAt(target, {max_angle:1.2, weight})` / `stopLooking()` | Turns the head toward a world point. |
| `setPhysicalArm(arm, on, {follow_rate:20, follow_torque:1e5, mass:1})` / `physical_arms` | Makes an arm two hinged bodies that follow the pose, trail and take hits; `follow_torque:0` is limp. A physical arm is lifted as a reaching one is. |
| `wear(garment, {values})` | Puts on a `garment` resource by id (see the Directory). It fills its `slot`, taking off what was there; each of its components stands in for the body's component of the same name (a name the body lacks is added), and the parts it `hides` are left out while it is worn, whichever garment brought them (a hood over the hair's `crown`); `values` colour it over the garment's own. A garment with a `chain` swings it (a physical chain on its joints); one with a `cloth` trails it, a cloth mesh owned by the body under the cloth's name, its points scaled to the person's height, depth and width (a cloth on a joint, such as loose hair on the head, takes that joint's size and turns with it). Taking it off removes it. Refuses anything that is not a garment, whose parts or chain need a joint the skeleton lacks, or whose values are not strings. Returns the person. |
| `takeOff(slot)` | Takes off what fills `slot`: the body's own parts and colours come back where it stood in for them, and its chain goes. Nothing worn there: nothing happens. Returns the person. |
| `layCloth(slot)` | Lays the cloth of what fills `slot` (hair, a train) out afresh as it hangs at rest: after a spin that knots it, or a jump that turns its wearer round. In place at once, or by the next `updateState` if other changes are waiting. No cloth there: nothing happens. Returns the person. |
| `wearing` | What it wears, `{ slot: garment id }`, in the order put on. |
| `setLook(values)` | Sets values of its own look (`skin`, `hair` …), which sit under whatever it wears. Returns the person. |
| `remove()` | Destroys the entity, its rig, goals and arms. |

**Its shape.** A `body` resource holds the proportions classic drew each gender with: where the shoulder joints and thighs sit (`shoulder` across and `shoulder_back` behind the chest's centre, `leg`), the bust (drawn into the torso's outline as two lobes, ellipses meeting at a notch on the middle line, with a short cleavage crease back from it and a slight hollow under each arm; a body without one keeps classic's plain chest), the torso's chest and shoulder blades, the pelvis, each limb's radii, the hand and foot size. The engine has `engine:body_female`, `engine:body_androgynous` (the default) and `engine:body_male`, and five builds (`engine:build_slim`, `athletic`, `curvy`, `broad`, `heavy`) that scale it across (`width`), front to back (`depth`) and single numbers (`scale`: a curvy build's `hip_width` × 1.25), keeping the head's size (`head`). The humanoid sets its shoulder and hip joints across by them and gives its drawing every number as a look value: `$thigh` (radii), `$thigh_belly`, `$deltoid`, `$hand`, `$foot`, and the outlines `$torso` and `$pelvis` (classic's, from the chest, shoulder and hip numbers), with the torso again as classic's top bodies: kept to a band across for a top that bares the shoulders (`$torso_straps`, `$torso_band` and `$torso_strapless` reach 7.5, 8.5 and 9.5 tenths of the way out to the shoulders, rounded to quarters) and grown 0.8 px all round for a jacket (`$torso_padded`), and the pelvis grown 0.5 px under a short skirt (`$pelvis_skirt`) and 1.8 px under a long one (`$pelvis_gown`), and a long gown's fabric over each leg as limb radii (`$thigh_gown`, `$calf_gown`: from 1.2 px past the middle line at the hip, so the two meet, to the thigh's knee end plus 1.8 and the calf's ankle end plus 1.2); `bodyValues(body, build)` returns the same values. Garments read them too, so a top fits whoever wears it. A body's `walk` sets how it carries its walk: the humanoid scales the walk clip's pelvis turn (and the hips' turn back against it, so the legs still swing straight), shoulder turn and hip sway to its numbers when it is made, and measures its stride from that walk. Tweak a body's numbers in data and every humanoid made with it changes. Making one costs about 0.2 ms more with a body; a step costs the same.

**At rest** its arms hang at its sides, the hands just behind and outside the shoulders, as classic stood; walking swings them.

**Wearing.** The body is its template's components, coloured by its look; worn garments are laid over it in the order put on, each one's parts replacing the body's parts of the same names and its values laid over the look. The person keeps what it wears and its own look in its `wardrobe` property, so a person restored from a save (`new humanoid(physics, {entity})`) is dressed again, its chains rebuilt and its cloths found again (a save keeps them). Putting a garment on or off rebuilds its parts once (about half a millisecond a garment); a dressed person costs no more a step than a bare one, except for a cloth: a 16-point train that collides costs about 0.2 ms a step while its person walks and turns, 0.12 ms standing; long hair (42 points riding the head) about 0.5 ms a step, as the ponytail's chain does; a 25-point train (the Crimson's) about 0.4 ms. The body's hair is its own part, `crown`, on the head joint over the `head`, so a hat can hide it. A cloth grows and shrinks with its person (`entity.scaleTo`), and one marked `collide` piles against walls and furniture instead of passing over them.

```js
person.wear('wardrobe:sleeved_crop', { values: { top: '#1a0a2a', top_seam: '#38234e' } })
      .wear('wardrobe:hair_ponytail')          // its own colours, and its chain swings
      .setLook({ skin: '#2b1a12' });
person.wearing;                                // { top: 'wardrobe:sleeved_crop', hair: 'wardrobe:hair_ponytail' }
person.takeOff('hair');
```

Tests: `node --test src/engine/penthouse/tests/*.test.mjs` (`humanoid-wear.test.mjs` for wearing, `humanoid-body.test.mjs` for bodies and the rest pose).

**Its files.** `humanoid/humanoid.mjs` builds the person (entity, rig, kit), holds every public call above and runs its parts each step in `updateState`. Each part is a module of functions of one private state record the humanoid hands it; the parts never call each other:

- `body.mjs`: its shape and wardrobe (`bodyValues`, the skeleton set across by the body, `wear`, `takeOff`, `setLook`, dressing a restored body again).
- `reach.mjs`: its arms and head (`reachFor`, `release`, `lookAt`, `stopLooking`, `setPhysicalArm`, and lifting an arm by its `arm_up_<side>` clip while a reach or a physical arm wants it up).
- `walk.mjs`: its walk (the walk clip on the distance it travels, its gait measured from its feet, the idle, and its pace: `pace_slow`/`pace_brisk` blended in by its speed, made from the walk as the body carries it). Each step it leaves the walk's distance clock in the record for the layers that keep step with it.
- `steer.mjs`: how it steers (its stride turned toward the way it moves on the `step_axis` layer, its arms out to the side stepping sideways, its shoulders and head leading a turn).
- `feet.mjs`: its feet (each planted foot held where it came down, a standing body stepping its feet round, and the stance it stands in when still).
- `carry.mjs`: the `carrier` (below), which uses the humanoid from outside, through `stand` and `walk_clip`.

## `carrier`

A humanoid's hands and what they carry, made of Basement attachments and rig layers and the Directory's `carry` data. It does what the body does; the game says when (draw, strike, fire), which weapon, and what a shot or a blow does.

```js
const hands = new carrier(physics, person, { kit: 'weapons:carry' });   // a `carry` resource, or its data
hands.equip([gun], { holster: 'hip_r', hold_clip: 'pistol_hold', aim_clip: 'pistol_aim', stance: 'stance_pistol', sway: true }).draw();
// each step: the game's choices before the world steps, then
hands.aim(aiming); if (attack) hands.strike('slash_left'); if (shot) hands.fired();
// after the world steps:
hands.update(seconds, { turn: i => bearing - handRotation });
```

| Call | What it does |
| --- | --- |
| `equip(items, handling)` | Carries `items` (entities, one per hand of the `holster` place) on the body at that place; what it carried before is put down first. `handling`: `{holster, hold_clip, aim_clip?, hold_fade?, aim_fade?, stance?, brace_clip?, kick?, sway?}` (fades 0.12 s when left out). |
| `draw()` / `stow()` | The hands reach the place in its `reach` clip over `reach_time`, take the items (keeping the turn they had on the body, so nothing jumps; in a world with requests already queued an item leaves the body when they run and reaches the hand a step later) and come up into the hold over `draw_time`; stowing runs the other way and lets the arms go back to the walk. Either turns back the other halfway. |
| `stage`, `ready`, `inHand`, `items`, `handling`, `place` | `empty`, `holstered`, `reaching`, `drawing`, `drawn`, `stowing` or `releasing`; drawn; in the hand. |
| `aim(on)` | Drawn, it is held in its `aim_clip` (or its `hold_clip` when it has none) while on. |
| `strike(clip, {fade, ease, speed})` | Plays a strike, `speed` (1) times as fast, over the joints it moves (`carry_strike`), and adds its lower body: the clip named with the kit's `strike_body` suffix, if there is one (`carry_body`). It ends with its clip, easing out over `ease` s when given. `striking` is true until then. |
| `fired()` | A shot: the kit's `kick` clip at `kick / full` weight (`carry_kick`), and `attacking` for the kit's `sway.settle` s. |
| `brace(weight)` | Drawn, leans the body into the handling's `brace_clip`, added over its hold (`carry_brace`), as far as `weight` (0 to 1; 0 lets go): a gun winding up. |
| `update(seconds, {turn})` | Each step after the world steps: moves the draw on, ends strikes and kicks, turns each item to `turn(i)` in its hand as it comes up (to how it lies on the body as it goes back), swings a `sway` item with the walk (the kit's `sway` clip on the walk's clock, full at `full_speed`, not while aiming or attacking), and stands the legs in the `stance` while it is in hand. |
| `unequip()` / `clear()` | Takes the items off the body and returns them; or lets go of every layer and forgets them untouched (leaving a level). |

Its layers blend over the humanoid's own, in this order: `carry_hold` 0, `carry_sway` 1, `carry_strike` 2, `carry_body` 3, `carry_kick` 4, `carry_brace` 5. Every clip plays over the joints it has tracks for, so a hold that leaves the torso alone lets the walk turn it.


The crowd cost test (`tests/cost.test.mjs`) walks, stands, strikes and fires 20 humanoids with carriers: it fails if a step copies a whole rig (`getSnapshot`) or a humanoid costs over 0.6 ms a step (about 0.1 to 0.2 ms today on a laptop, 0.2 to 0.45 ms on CI's shared runners).
