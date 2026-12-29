// ===== LV2 DIRECTORY =====
// DATA STRUCTURES: what each kind of library resource looks like, and the checks that an entry is
// well formed. A structure names fields, units and defaults; it never says what the data does.
//
// prop_catalog   { types: { <type>: { defaults: {...authored options}, movable?: boolean, blocks_light?: boolean, light?: {radius, ...} } }, families?: { <family>: { look } } }
//                One entry per prop type. A placement names its type and lists only what differs.
//                A family is a kind of piece drawn by one artist (a bentwood chair, a round table);
//                its `look` is a schema, { <field>: { kind, default, min?, max?, values?, note? } },
//                kind color | colors | number | integer | boolean | text | choice (one of `values`).
//                A type that names a `family` in its defaults is a preset of it: its defaults' `look`
//                sets some of the family's fields, and a placement's `look` sets more, field by field.
// map_layout     { map_id?, props: [placement], ...any other per-map lists (copied as data) }
//                placement = { type, x, y, ...fields }: fields override the type's defaults, and a
//                field set to null removes that default.
// map            { size: [w, h], setting?: 'interior'|'exterior', spawn?, floors?, wall_look? (with facade? and panels?), walls?, wall_panels? ([{x, y, w, h, panels}]), placements?, rooms?, doors? (each with an optional `color` for its leaves), door_look? (true | false | fields over the classic's indoor doors), switches?, light_grid?, agents?: {settings?, profiles}, height_view?: {eye, lean = 1}, night?: {tint, scale, effects, glare}, day?: {effects}, grade?: {effect type: changes | false} | effects | {preset, ...} | false, particles?: [{system, area?: 'view' | [x, y, w, h], at?, margin?}], markers?: {role: marker}, rows?: [{block | rect, side, objects | pick, ...}], keep_clear?: [{x, y, w, h}], driveways?: [{road, side, at, width?, depth?, ...}], views?: [{map, from, eye?, at, scale, turn?, window, parallax?, layer?, max_density?}], ... }
//                A whole map as data: the Basement map builder's definition, found by its id like any
//                resource. `setting` is the builder's `kind` (the resource's own `kind` is 'map'). Fields
//                the builder does not read (a label, landmarks, windows) are the game's, kept as data.
// skeleton       { rig_id, joints: [{ name, parent?, position?, rotation?, scale?, limits? }], anchors? }
//                A rig hierarchy in px and radians, +x forward, -y left. The Basement's rigDefinition
//                packet, so a prefab compiles it as it is.
// clip_set       { clips: [{ clip_id, duration, loop?, tracks, markers?, root_motion? }] }
//                Animation clips for one skeleton: the Basement's animationClip packets.
// locomotion     { idle, walk, feet | stride, moving_speed, plant? }
//                Which clips stand and walk, the px travelled per walk cycle, and the px/s above
//                which a body counts as moving.
// carry          { places: { <place>: { hands, spots, reach, reach_time, draw_time } }, strike_body?, kick?: { clip, full }, sway?: { clip, full_speed, fade, settle } }
//                How a person carries what it holds: where each thing rides on the body (`hands`, `l` or
//                `r`, take its pieces; `spots` are attach options, one per hand), the clip the hands reach
//                it in and how long reaching and drawing take; the suffix of a strike's lower-body clip, a
//                shot's kick clip (full at `full` px) and the swing clip carried things take walking.
// door_kind      { name, leaves: [{ from, to, motion: 'slide'|'hinge', travel?, pivot?, hinge?, side?, suffix? }], opens?: 'near'|'asked', seconds?, look? }
//                The leaves that fill a door's opening, positions as [fraction of the opening, px]
//                from its start. A map door names the kind in its `type`. The Basement map builder
//                has the full rules and the built-in kinds (plain, sliding, hinged, arch).
// garment        { slot, components: [component], values?: { <name>: colour }, chain?, cloth?, hides? }
//                Something a humanoid wears: the body parts it brings, each a component on a rig joint
//                named as the body part it stands in for (a skirt's `pelvis`, `thigh_l` …), the colours
//                its steps read ("$top") with their defaults, and an optional physical chain for what
//                swings (a ponytail) and an optional cloth mesh for what trails and drapes (a train): its points
//                in px around the body (+x forward, at height 1), the edges between them and the anchored ones,
//                which move with the body. A step with `mesh: { name, vertices }` draws through the cloth's points.
//                A cloth with `joint` rides that joint instead (hair on the head): its points are in the joint's
//                frame, as its steps are, and it turns with it; `wiggle: { force, rate?, phase? }` sways it.
//                `fall: [x, y]` pulls it the way the body faces, per second squared (hair lies down its back).
//                `hides` names body parts (components) left out while it is worn, whoever brought them: a raised
//                hood hides the hair's `crown`, and long hair hanging below it still shows.
//                One garment fills one `slot`; any name is a slot.
// body           { shoulder, shoulder_back, deltoid, chest_front, chest, upper_back, back, bust, hip_front, hip_back, hip_width, cleft, leg,
//                  thigh, thigh_belly, calf, calf_belly, upper_arm, upper_arm_belly, forearm, forearm_belly, hand, foot }
//                A humanoid's proportions in px, seen from above, +x forward, y across. Shoulder joints at
//                ±shoulder (set shoulder_back behind the torso's centre), thighs at ±leg; the torso from upper_back to chest_front with half-breadths chest
//                (front) and back (shoulder blades); the pelvis from hip_back to hip_front, hip_width at the
//                hip bones, cleft the seat's notch; deltoid the shoulder cap's radius; bust { x, y, radius, forward?, cleavage? } (two lobes centred at
//                x, ±y, `radius` across and `forward` ahead, and the crease's length) or
//                null; each limb its radii [near, belly, far] and where the belly is (0..1); hand and foot
//                scale their size. The humanoid places its joints by them and its drawing reads them ("$leg").
// body_build     { width?, depth?, head?, scale?: { <body number>: factor } }
//                Changes a body: width scales it across, depth front to back, head keeps the head's own
//                size (1 = the body's), and `scale` multiplies single numbers of the body (a curvy build's
//                hip_width).
import { plain } from './values.mjs';
import { DRAWING, MATERIAL, readWeatherCover, readEmits, readReflect, readLightGrid, readNight, readDay, readParticleLook, readRoomLook, placeGrade, effectStack, validateEffectsPreset } from '../basement/rendering/index.mjs';
import { readParticleSystem } from '../basement/physics/index.mjs';
import { readWorldClock } from '../basement/timers/index.mjs';
import { readWorldWeather } from '../basement/weather/index.mjs';
import { readMarker, readDriveway, readRow, readDoorLook } from '../basement/maps/index.mjs';
import { readMapView } from '../basement/views/index.mjs';
import { readAgents } from '../basement/agents/index.mjs';
import { readScreen, readGrain } from '../basement/ui/index.mjs';
import { readScene } from '../basement/scenes/index.mjs';
import { readComponents } from '../basement/physics/index.mjs';
import { readItem } from '../basement/inventory/index.mjs';
import { readStatusEffect } from '../basement/status/index.mjs';
import { readLengths } from '../basement/units/index.mjs';
import { readSound, readReverb, readHum, readFootsteps, readMapAudio } from '../basement/audio/index.mjs';

export const STRUCTURES = Object.freeze({
    prop_catalog: 'A catalog of prop types and the families they are presets of: { types: { <type>: { defaults, movable?, blocks_light?, light? } }, families?: { <family>: { look: { <field>: { kind, default } } } } }.',
    map_layout: 'A map\'s placements over a prop catalog: { props: [{ type, x, y, ...fields }], ... }.',
    map: 'A whole map as data, the map builder\'s definition: { size: [w, h], setting?: "interior" | "exterior", spawn?, floors? (drawing steps in map space), wall_look? ({ material, sides?, height?, layer?, facade?, panels? }), walls?, wall_openings?, wall_panels? ([{ x, y, w, h, panels }]: windows and pictures on the walls), placements?, lights?, triggers?, rooms?, doors?, room_links?, cloths?, regions?, audio? ({ reverb?, rooms?, floor?, floors?, footsteps?, doors?, music? }: its sound, played by the map level), views? (windows onto other maps: readMapView), ...game data }. Built with mapDefinition(registry, id).',
    skeleton: 'A rig hierarchy: { rig_id, joints: [{ name, parent?, position?, rotation?, scale?, limits? }], anchors? }.',
    clip_set: 'Animation clips for one skeleton: { clips: [{ clip_id, duration, tracks, markers? }] }.',
    locomotion: 'Which clips stand and walk: { idle, walk, feet (the foot joints: the walk is measured from them so they never slide) or stride (px per cycle, a fixed clock), moving_speed (px/s), plant (optional: legs, one joint chain per foot, hip first; a planted foot is held where it came down while the body walks or turns over it, and a standing foot steps again past step_reach px or step_turn rad) }.',
    carry: 'How a person carries what it holds: { places: { <place>: { hands: ["r" | "l"], spots: [{ rig_anchor, at, rotation, elevation }], reach, reach_time, draw_time } }, strike_body? (suffix of a strike\'s lower-body clip), kick?: { clip, full (px) }, sway?: { clip, full_speed (px/s), fade (s), settle (s) } }.',
    door_kind: 'The leaves that fill a door\'s opening: { name, leaves: [{ from, to, motion, travel?, pivot?, hinge?, suffix? }], opens? ("near" | "asked"), seconds?, look? (door_look fields) }.',
    drawing: 'An object\'s art in its own space, back to front: { steps: [{ shape, material?, solid?, ...fields }] }; shape is a drawing shape or group ({ shape: "group", x?, y?, rotation?, scale?, steps, clip? }, clip one shape its steps paint inside). "$name" values are read from the object\'s look.',
    material: 'How a substance looks and behaves: { fill?, stroke?, line_width?, line_cap?, line_join?, dash?, alpha?, blend?, shadow?, surface?: { friction?, restitution?, hit_sound?, hit_effect?, footstep? }, emits?, reflect?: true | { strength? (0..1), wet?, plane? }, covers?: [weather_cover id] }; fill may be a colour, a gradient or a pattern { type: "pattern", image, repeat? }.',
    film_grain: 'Film grain over the game, under the UI: { amount (opacity, 0 to 1), size (CSS pixels a grain), fps (jumps a second, 0 still) }. Laid with ui.setGrain(filmGrainOf(registry)).',
    font: 'A font the UI\'s screens may name in their CSS: { family, src (a path or URL), weight?, style? }. Loaded with ui.addFonts(fontsOf(registry)).',
    screen_style: 'CSS every UI screen may use, so screens that share a piece (a part) share its look: { css (text or a list of rules) }. Added with ui.addStyles(screenStylesOf(registry)).',
    screen: 'A UI screen (context) for the Basement UI: { name, items: [{ id, type, text?, value?, position?, style?, states?, animations?, on_click?, ... }], layout?, focus?, transition?, pauses_game?, controls?, modal?, closes_on_back?, open_with?, style?, css?, layer? }. Defined with ui.define(...screensOf(registry)).',
    body: 'A humanoid\'s proportions in px: { shoulder, shoulder_back, deltoid, chest_front, chest, upper_back, back, bust: { x, y, radius, forward?, cleavage? } | null, hip_front, hip_back, hip_width, cleft, leg, thigh, calf, upper_arm, forearm ([near, belly, far] radii), thigh_belly, calf_belly, upper_arm_belly, forearm_belly (0..1), hand, foot (scale) }. Built with new humanoid(physics, { body, build }).',
    body_build: 'Changes a body: { width?, depth?, head? (scale across, front to back, of the head), scale?: { <body number>: factor } }.',
    garment: 'Something a humanoid wears: { slot, components: [{ name, joint, layers }], values?: { <name>: colour }, chain?: { chain_id, joints, ...physical chain fields }, cloth?: { name, points, edges, anchors, joint?, wiggle?, fall?, ...cloth fields }, hides?: [part name] }. Each component stands in for the body part of the same name, and the parts it hides are left out while it is worn; worn with humanoid.wear(id, { values }).',
    sound: 'A sound as data, played with audio.playSound(id, { at?, volume? }): { channel? (dialogue | music | sfx), steps: [{ shape: "tone", wave, from, to?, glide?, filter?, amp, attack?, decay, at? } | { shape: "noise", color (white | pink | brown), filter: [type, Hz, Q?, gain?], sweep?: [Hz, s], amp, attack?, decay, rate?, at? } | { shape: "file", file, amp?, rate?, loop?, at? }], volume?, voices?, length?, reach? (world units), vary? (0..0.5), dry? }.',
    reverb: 'A room\'s reverb, set with audio.setRoom(id): { decay (s), predelay (ms), damp (Hz), wet, echo? (s), feedback?, echo_level? }.',
    footsteps: 'Which sound each floor makes underfoot, and each shoe on it: { floors: { <floor>: { sound, soft? (0..1) } }, shoes?: { <shoe>: sound }, shoe?, volume? }. A map\'s audio names one.',
    scene: 'A scene of the story, played by the Basement scene player: { name?, group?, steps: [step], flag? (set when it ends; default seen.<id>), start_when? (a condition that starts it by itself), once? (default true), skippable? (default true), setup? (what a jump to it readies: the game reads it; its flags are set) }. A step is { <verb or control>: value, ...arguments, when?, background? }. Defined with engine.scenes.define(...) for each of scenesOf(registry).',
    item: 'Something an inventory holds (the Basement inventory\'s ITEM): { name, description?, icon?, category?, stack? (the most one holds; null for no limit, as money), slot? (the equipment slot it goes in), price?, status? (a status effect it gives when used), tags?, ...fields other systems read }.',
    status_effect: 'A timed change to someone\'s properties (the Basement status system\'s STATUS_EFFECT): { name, label?, color?, icon?, seconds? (null until cleared), stacking?: refresh | extend | stack | ignore, max_stacks?, modifiers: [{ property, multiply?, add? }], ...fields other systems read }.',
    weather_cover: 'What a weather leaves on a surface as it lasts: { state (the weather state), stages: [{ material, from? (0), to? (1) }] }, each stage laid over the surface, fading in as the cover goes from `from` to `to`. A material takes it with covers: [id]; a weather state lays one over walled parts\' tops with cover.tops.',
    texture: 'A surface that repeats, drawn once per set of values and tiled: { size: [w, h] (world units), steps (drawing steps, "$name" read from values), values (the default colours), base (the colour shown until the tile is ready), pixels_per_unit? (default 4) }. A material repeats it with fill: { type: "pattern", texture, values?, scale?, rotation?, offset? }.',
});

const fail = (where, message) => { throw new TypeError(`${where}: ${message}`); };

const COLOR = /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([^()]*\)|hsla?\([^()]*\)|transparent)$/i;
const LOOK_KINDS = Object.freeze({
    color: () => v => typeof v === 'string' && COLOR.test(v.trim()),
    colors: () => v => Array.isArray(v) && v.length > 0 && v.every(c => typeof c === 'string' && COLOR.test(c.trim())),
    number: f => v => Number.isFinite(v) && !(v < f.min) && !(v > f.max),
    integer: f => v => Number.isInteger(v) && !(v < f.min) && !(v > f.max),
    boolean: () => v => typeof v === 'boolean',
    text: () => v => typeof v === 'string',
    choice: f => v => f.values.includes(v)
});
/** Throws unless every field of `look` is one the family declares, with a value of its kind. Returns `look`. */
export function checkLook(family, look, where = 'look') {
    if (!plain(look)) fail(where, 'a look is an object of fields');
    for (const [field, value] of Object.entries(look)) {
        const spec = family.look[field];
        if (!spec) fail(where, `unknown look field ${field} (the family has ${Object.keys(family.look).join(', ')})`);
        if (!LOOK_KINDS[spec.kind](spec)(value)) fail(where, `look field ${field} must be ${spec.kind === 'choice' ? `one of ${spec.values.join(', ')}` : `${spec.kind === 'integer' ? 'an' : 'a'} ${spec.kind}`}${spec.min !== undefined || spec.max !== undefined ? ` in ${spec.min ?? '-inf'}..${spec.max ?? 'inf'}` : ''}`);
    }
    return look;
}
function validateFamily(family, where) {
    if (!plain(family) || !plain(family.look)) fail(where, 'requires a look schema');
    for (const [field, spec] of Object.entries(family.look)) {
        if (!plain(spec) || !Object.hasOwn(LOOK_KINDS, spec.kind)) fail(where, `look field ${field} needs a kind: ${Object.keys(LOOK_KINDS).join(', ')}`);
        if (spec.kind === 'choice' && (!Array.isArray(spec.values) || !spec.values.length)) fail(where, `look field ${field}: a choice needs values`);
        if (!LOOK_KINDS[spec.kind](spec)(spec.default)) fail(where, `look field ${field}: its default is not a ${spec.kind}`);
    }
}

/** Throws unless `data` is a prop_catalog, with every preset's look checked against its family. Returns it. */
export function validatePropCatalog(data, where = 'prop_catalog') {
    if (!plain(data) || !plain(data.types)) fail(where, 'requires a types object');
    if (data.families !== undefined && !plain(data.families)) fail(where, 'families must be an object');
    for (const [id, family] of Object.entries(data.families ?? {})) validateFamily(family, `${where}: family ${id}`);
    for (const [type, entry] of Object.entries(data.types)) {
        if (!plain(entry) || !plain(entry.defaults)) fail(where, `type ${type} requires a defaults object`);
        if (entry.movable !== undefined && typeof entry.movable !== 'boolean') fail(where, `type ${type}: movable must be a boolean`);
        if (entry.blocks_light !== undefined && typeof entry.blocks_light !== 'boolean') fail(where, `type ${type}: blocks_light must be a boolean`);
        if (entry.light !== undefined && (!plain(entry.light) || !(Number.isFinite(entry.light.radius) || Array.isArray(entry.light.size)))) fail(where, `type ${type}: a light needs a radius or a size`);
        const { family, look } = entry.defaults;
        if (family !== undefined && !Object.hasOwn(data.families ?? {}, family)) fail(where, `type ${type}: unknown family ${family}`);
        if (look !== undefined) { if (family === undefined) fail(where, `type ${type}: a look needs a family`); checkLook(data.families[family], look, `${where}: type ${type}`); }
    }
    return data;
}

/** Throws unless `layout` is a map_layout whose placements name types in `types`, and whose looks fit
 *  their families in `families` (when given). Returns it. */
export function validateMapLayout(layout, types, where = 'map_layout', families = null) {
    if (!plain(layout) || !Array.isArray(layout.props)) fail(where, 'requires a props array');
    layout.props.forEach((p, i) => {
        if (!plain(p) || typeof p.type !== 'string') fail(where, `placement ${i} requires a type`);
        if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) fail(where, `placement ${i} (${p.type}) requires a finite x and y`);
        if (types && !Object.hasOwn(types, p.type)) fail(where, `placement ${i}: unknown prop type ${p.type}`);
        if (families && (p.look !== undefined || p.family !== undefined)) {
            const family = p.family ?? types?.[p.type]?.defaults.family;
            if (!Object.hasOwn(families, family ?? '')) fail(where, `placement ${i} (${p.type}): unknown family ${family}`);
            if (p.look != null) checkLook(families[family], Object.fromEntries(Object.entries(p.look).filter(([, v]) => v !== null)), `${where}: placement ${i} (${p.type})`);
        }
    });
    return layout;
}

const name = value => typeof value === 'string' && value.length > 0;

/** Throws unless `data` is a skeleton whose joints have unique names and known parents. Returns it. */
export function validateSkeleton(data, where = 'skeleton') {
    if (!plain(data) || !name(data.rig_id) || !Array.isArray(data.joints) || !data.joints.length) fail(where, 'requires a rig_id and a joints list');
    const names = new Set();
    for (const joint of data.joints) { if (!plain(joint) || !name(joint.name) || names.has(joint.name)) fail(where, `joint ${joint?.name} needs a unique name`); names.add(joint.name); }
    for (const joint of data.joints) if (joint.parent != null && !names.has(joint.parent)) fail(where, `joint ${joint.name}: unknown parent ${joint.parent}`);
    for (const [id, anchor] of Object.entries(data.anchors ?? {})) if (!plain(anchor) || !names.has(anchor.joint)) fail(where, `anchor ${id}: unknown joint`);
    return data;
}

/** Throws unless `data` is a clip_set of uniquely named clips with positive durations. Returns it. */
export function validateClipSet(data, where = 'clip_set') {
    if (!plain(data) || !Array.isArray(data.clips)) fail(where, 'requires a clips list');
    const ids = new Set();
    for (const clip of data.clips) {
        if (!plain(clip) || !name(clip.clip_id) || ids.has(clip.clip_id)) fail(where, `clip ${clip?.clip_id} needs a unique clip_id`);
        if (!(clip.duration > 0) || !Array.isArray(clip.tracks)) fail(where, `clip ${clip.clip_id} needs a positive duration and tracks`);
        ids.add(clip.clip_id);
    }
    return data;
}

/** Throws unless `data` is a carry kit: places with a spot per hand, reach clips and positive times, and well-formed kick and sway. Returns it. */
export function validateCarry(data, where = 'carry') {
    if (!plain(data) || !plain(data.places) || !Object.keys(data.places).length) fail(where, 'requires places');
    for (const [place, at] of Object.entries(data.places)) {
        if (!plain(at) || !Array.isArray(at.hands) || !at.hands.length || at.hands.some(hand => hand !== 'l' && hand !== 'r') || new Set(at.hands).size !== at.hands.length) fail(where, `${place}.hands lists l and/or r once each`);
        if (!Array.isArray(at.spots) || at.spots.length !== at.hands.length || at.spots.some(spot => !plain(spot) || !name(spot.rig_anchor))) fail(where, `${place}.spots has one spot with a rig_anchor per hand`);
        if (!name(at.reach) || !(at.reach_time > 0) || !(at.draw_time > 0)) fail(where, `${place} needs a reach clip and positive reach_time and draw_time`);
    }
    if (data.strike_body !== undefined && !name(data.strike_body)) fail(where, 'strike_body is a clip id suffix');
    if (data.kick !== undefined && !(plain(data.kick) && name(data.kick.clip) && data.kick.full > 0)) fail(where, 'kick is { clip, full (px, positive) }');
    if (data.sway !== undefined && !(plain(data.sway) && name(data.sway.clip) && data.sway.full_speed > 0 && data.sway.fade > 0 && data.sway.settle >= 0)) fail(where, 'sway is { clip, full_speed, fade (positive), settle (0 or more) }');
    return data;
}

/** Throws unless `data` is locomotion naming its clips, with its feet or a positive stride. Returns it. */
export function validateLocomotion(data, where = 'locomotion') {
    if (!plain(data) || !name(data.idle) || !name(data.walk)) fail(where, 'requires idle and walk clip ids');
    if (data.feet !== undefined && !(Array.isArray(data.feet) && data.feet.length && data.feet.every(name) && new Set(data.feet).size === data.feet.length)) fail(where, 'feet names the foot joints the walk is measured from');
    if (data.stride !== undefined && !(data.stride > 0)) fail(where, 'stride is a positive px per cycle');
    if (data.feet === undefined && data.stride === undefined) fail(where, 'requires its feet (measured) or a stride (px per cycle)');
    if (!(data.moving_speed >= 0)) fail(where, 'requires a moving_speed of zero or more');
    if (data.plant !== undefined) {
        const { plant } = data, keys = ['legs', 'step_reach', 'step_turn', 'step_time', 'lift_time'];
        if (!plain(plant) || Object.keys(plant).some(key => !keys.includes(key))) fail(where, `plant has only ${keys.join(', ')}`);
        if (!data.feet) fail(where, 'plant needs the feet its walk is measured from');
        if (!Array.isArray(plant.legs) || plant.legs.length !== data.feet.length || plant.legs.some((leg, i) => !Array.isArray(leg) || leg.length < 2 || !leg.every(name) || leg.at(-1) !== data.feet[i])) fail(where, 'plant.legs is one joint chain per foot, hip first, ending on that foot');
        for (const key of ['step_reach', 'step_turn', 'step_time', 'lift_time']) if (plant[key] !== undefined && !(plant[key] > 0)) fail(where, `plant.${key} is positive`);
    }
    if (data.steer !== undefined) {
        const { steer } = data, keys = ['turn_speed', 'lead', 'side_clip', 'side_arms', 'ease'];
        if (!plain(steer) || Object.keys(steer).some(key => !keys.includes(key))) fail(where, `steer has only ${keys.join(', ')}`);
        for (const key of ['turn_speed', 'ease']) if (steer[key] !== undefined && !(steer[key] > 0)) fail(where, `steer.${key} is positive`);
        if (steer.lead !== undefined && !(plain(steer.lead) && Object.entries(steer.lead).every(([joint, angle]) => name(joint) && Number.isFinite(angle) && Math.abs(angle) <= Math.PI / 2))) fail(where, 'steer.lead turns joints (by name) up to π/2 rad into a turn');
        if (steer.side_clip !== undefined && !name(steer.side_clip)) fail(where, 'steer.side_clip names the clip the arms swing by stepping sideways');
        if (steer.side_arms !== undefined && !(steer.side_arms >= 0 && steer.side_arms <= 1)) fail(where, 'steer.side_arms is 0..1');
    }
    if (data.pace !== undefined) {
        const { pace } = data, ends = ['slow', 'brisk', 'run'], factors = ['arms', 'elbows', 'hips', 'shoulders', 'stride', 'sway'];
        if (!plain(pace) || Object.keys(pace).some(key => !['speed', ...ends].includes(key))) fail(where, 'pace has only speed, slow, brisk and run');
        if (pace.run !== undefined && !(pace.brisk?.speed < pace.run?.speed)) fail(where, 'pace.run needs pace.brisk, and its speed is above pace.brisk.speed');
        if (!(pace.speed > 0)) fail(where, 'pace.speed is the positive px/s the walk clip is made for');
        if (!data.plant) fail(where, 'pace needs plant.legs, whose feet it keeps flat as the stride changes');
        for (const end of ends) {
            const at = pace[end];
            if (at === undefined) continue;
            if (!plain(at) || Object.keys(at).some(key => !['speed', 'bend', ...factors].includes(key))) fail(where, `pace.${end} has only speed, bend, ${factors.join(', ')}`);
            if (at.bend !== undefined && !(at.bend >= 0 && at.bend <= Math.PI / 2)) fail(where, `pace.${end}.bend holds the elbows 0..π/2 rad more bent`);
            if (!(at.speed > 0) || (end === 'slow' ? !(at.speed < pace.speed) : !(at.speed > pace.speed))) fail(where, `pace.${end}.speed is a positive px/s ${end === 'slow' ? 'below' : 'above'} pace.speed`);
            for (const key of factors) if (at[key] !== undefined && !(at[key] >= 0 && at[key] <= 4)) fail(where, `pace.${end}.${key} scales the walk by 0..4`);
        }
    }
    return data;
}

/** Throws unless `data` is a door_kind: a name and leaves that each span the opening and slide or hinge. Returns it. */
export function validateDoorKind(data, where = 'door_kind') {
    if (!plain(data) || !name(data.name) || !Array.isArray(data.leaves)) fail(where, 'requires a name and a leaves list');
    const span = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
    data.leaves.forEach((leaf, i) => {
        if (!plain(leaf) || !span(leaf.from) || !span(leaf.to)) fail(where, `leaf ${i} needs from and to as [fraction, px]`);
        if (leaf.motion === 'slide' ? !span(leaf.travel) : leaf.motion === 'hinge' ? !(leaf.pivot >= 0 && leaf.pivot <= 1) : true) fail(where, `leaf ${i}: slide needs travel, hinge needs a pivot 0..1`);
        if (i && !name(leaf.suffix)) fail(where, `leaf ${i} needs a suffix`);
    });
    if (data.opens !== undefined && data.opens !== 'near' && data.opens !== 'asked') fail(where, 'opens is "near" or "asked"');
    if (data.seconds !== undefined && !(Number.isFinite(data.seconds) && data.seconds > 0)) fail(where, 'seconds is a time over 0');
    if (data.look !== undefined) { try { readDoorLook(data.look, 'look'); } catch (error) { fail(where, error.message); } }
    return data;
}

/** A drawing resource: a list of steps, each a known shape or a group of steps. */
export function validateDrawing(drawing, where = 'drawing') {
    if (!plain(drawing) || !Array.isArray(drawing.steps)) fail(where, 'a drawing is { steps: [...] }');
    const walk = (steps, at) => steps.forEach((step, i) => {
        const here = `${at}[${i}]`;
        if (!plain(step) || typeof step.shape !== 'string') fail(here, 'a step is { shape, ... }');
        if (step.shape === 'group') { if (!Array.isArray(step.steps)) fail(here, 'a group holds steps'); walk(step.steps, `${here}.steps`); if (step.clip !== undefined) { if (!plain(step.clip) || step.clip.shape === 'group') fail(here, 'a group clips to one shape'); walk([step.clip], `${here}.clip`); } }
        else if (!Object.hasOwn(DRAWING, step.shape)) fail(here, `unknown shape ${step.shape} (one of ${Object.keys(DRAWING).join(', ')}, group)`);
        if (step.solid !== undefined && typeof step.solid !== 'boolean') fail(here, 'solid is true or false');
        if (step.material !== undefined && (typeof step.material !== 'string' || !step.material)) fail(here, 'material names a material resource');
        if (step.emits !== undefined) emitsOf(step.emits, here);
        if (step.reflect !== undefined) reflectOf(step.reflect, here);
    });
    walk(drawing.steps, `${where}.steps`); return drawing;
}
/** Checks a step's or a material's `emits` (true, false, or {strength, reach, color, height}: see the Basement's EMITS). */
function emitsOf(emits, where) { try { readEmits(emits); } catch (error) { fail(where, error.message); } }
/** Checks a step's or a material's `reflect` (true, false, or {strength, wet, plane}: see the Basement's REFLECT). */
function reflectOf(reflect, where) { try { readReflect(reflect); } catch (error) { fail(where, error.message); } }
const SURFACE_FIELDS = ['friction', 'restitution', 'hit_sound', 'hit_effect', 'footstep'];
/** A material resource: paint fields and an optional physical surface, nothing else. */
/** Throws unless `texture` is a texture: a tile size, its drawing steps, default values and a base colour. Returns it. */
export function validateTexture(texture, where = 'texture') {
    if (!plain(texture)) fail(where, 'a texture is { size, steps, values, base }');
    for (const key of Object.keys(texture)) if (!['kind', 'size', 'steps', 'values', 'base', 'pixels_per_unit'].includes(key)) fail(where, `unknown field ${key} (a texture holds size, steps, values, base, pixels_per_unit)`);
    if (!Array.isArray(texture.size) || texture.size.length !== 2 || !texture.size.every(v => Number.isFinite(v) && v > 0)) fail(where, 'size is [width, height] in world units');
    if (texture.pixels_per_unit !== undefined && !(Number.isFinite(texture.pixels_per_unit) && texture.pixels_per_unit > 0 && texture.pixels_per_unit <= 16)) fail(where, 'pixels_per_unit is in (0, 16]');
    if (typeof texture.base !== 'string' || !COLOR.test(texture.base.trim())) fail(where, 'base is the colour shown until the tile is painted');
    if (texture.values !== undefined && !plain(texture.values)) fail(where, 'values are { name: colour }');
    const [w, h] = texture.size, px = (texture.pixels_per_unit ?? 4) ** 2 * w * h;
    if (px > 4096 * 4096) fail(where, 'the tile is too big: keep size × pixels_per_unit within 4096 pixels a side');
    validateDrawing({ steps: texture.steps }, where);
    return texture;
}
export function validateMaterial(material, where = 'material') {
    if (!plain(material)) fail(where, 'a material is an object');
    for (const key of Object.keys(material)) if (!MATERIAL.paint.includes(key) && !MATERIAL.other.includes(key)) fail(where, `unknown field ${key} (a material holds ${[...MATERIAL.paint, ...MATERIAL.other].join(', ')})`);
    if (material.reflect !== undefined) reflectOf(material.reflect, where);
    if (material.emits !== undefined) { if (material.emits === false || material.emits === null) fail(where, 'emits on a material is true or {strength, reach, color, height}'); emitsOf(material.emits, where); }
    if (material.covers !== undefined && !(Array.isArray(material.covers) && material.covers.every(c => typeof c === 'string' && c))) fail(where, 'covers is a list of weather_cover ids');
    if (material.surface !== undefined) {
        if (!plain(material.surface)) fail(where, 'surface is an object');
        for (const [key, value] of Object.entries(material.surface)) {
            if (!SURFACE_FIELDS.includes(key)) fail(where, `unknown surface field ${key} (one of ${SURFACE_FIELDS.join(', ')})`);
            if (['friction', 'restitution'].includes(key) && !(Number.isFinite(value) && value >= 0 && (key !== 'restitution' || value <= 1))) fail(where, `${key} is a number${key === 'restitution' ? ' in [0, 1]' : ' of 0 or more'}`);
        }
    }
    return material;
}
const MAP_LISTS = ['floors', 'walls', 'wall_openings', 'wall_panels', 'placements', 'lights', 'triggers', 'doors', 'room_links', 'cloths'];
const point = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);
/** Throws unless `map` is a map: a positive size, its sections the right shapes, a floor step a drawing step. Returns it. */
export function validateMap(map, where = 'map') {
    if (!plain(map)) fail(where, 'a map is { size, ...sections }');
    if (!Array.isArray(map.size) || map.size.length !== 2 || !map.size.every(v => Number.isFinite(v) && v > 0)) fail(where, 'size is [width, height] in world units');
    if (map.setting !== undefined && !['interior', 'exterior'].includes(map.setting)) fail(where, 'setting is interior or exterior');
    if (map.spawn !== undefined && map.spawn !== null && !point(map.spawn)) fail(where, 'spawn is [x, y]');
    for (const key of MAP_LISTS) if (map[key] !== undefined && !(Array.isArray(map[key]) && map[key].every(plain))) fail(where, `${key} is a list of objects`);
    if (map.rooms !== undefined && !(plain(map.rooms) && Object.values(map.rooms).every(plain))) fail(where, 'rooms are { id: room }');
    if (map.wall_look !== undefined && !(plain(map.wall_look) && typeof map.wall_look.material === 'string')) fail(where, 'wall_look is { material, sides?, height?, layer?, facade?, panels? }');
    if (map.wall_look?.facade !== undefined && !plain(map.wall_look.facade)) fail(where, 'wall_look.facade is a facade, { bands?, bays?, panels?, ... }, laid on every wall\'s faces');
    if (map.wall_look?.panels !== undefined && !(plain(map.wall_look.panels) && Object.values(map.wall_look.panels).every(plain))) fail(where, 'wall_look.panels are { name: facade panel }: what wall_panels hang');
    (map.wall_panels ?? []).forEach((p, i) => {
        if (!['x', 'y', 'w', 'h'].every(k => Number.isFinite(p[k])) || !(p.w > 0 && p.h > 0)) fail(`${where}.wall_panels[${i}]`, 'is {x, y, w, h, panels}: the rectangle across the wall where it hangs');
        if (!(Array.isArray(p.panels) && p.panels.length && p.panels.every(q => (typeof q === 'string' && plain(map.wall_look?.panels?.[q])) || plain(q)))) fail(`${where}.wall_panels[${i}]`, 'panels are a list of facade panels or names of wall_look.panels');
    });
    if (map.switches !== undefined && !(plain(map.switches) && Object.values(map.switches).every(v => typeof v === 'boolean'))) fail(where, 'switches are { system: true | false }');
    if (map.height_view !== undefined && !(plain(map.height_view) && Object.keys(map.height_view).every(k => k === 'eye' || k === 'lean') && Number.isFinite(map.height_view.eye) && map.height_view.eye > 0 && (map.height_view.lean === undefined || (Number.isFinite(map.height_view.lean) && map.height_view.lean >= 0)))) fail(where, 'height_view is { eye: world units above the ground (> 0), lean: how far walls lean (>= 0, default 1) }');
    if (map.audio !== undefined) { try { readMapAudio(map.audio); } catch (error) { fail(where, error.message); } }
    if (map.light_grid !== undefined) { try { readLightGrid(map.light_grid); } catch (error) { fail(where, error.message); } }
    if (map.room_look !== undefined) { try { readRoomLook(map.room_look); } catch (error) { fail(where, error.message); } }
    if (map.day !== undefined) { try { readDay(map.day); } catch (error) { fail(where, error.message); } }
    if (map.night !== undefined) { try { readNight(map.night); } catch (error) { fail(where, error.message); } }
    if (map.grade !== undefined) { try { const own = placeGrade(map.grade); if (Array.isArray(own)) effectStack(own); } catch (error) { fail(where, `grade: ${error.message}`); } }
    if (map.agents !== undefined) { try { readAgents(map.agents); } catch (error) { fail(where, error.message); } }
    if (map.rows !== undefined) {
        if (!Array.isArray(map.rows)) fail(where, 'rows is a list of {block | rect, side, objects | pick, ...}');
        map.rows.forEach((row, i) => { try { readRow(row, `rows[${i}]`); } catch (error) { fail(where, error.message); } });
    }
    if (map.driveways !== undefined) {
        if (!Array.isArray(map.driveways)) fail(where, 'driveways is a list of {road, side, at, width, depth, ...}');
        map.driveways.forEach((d, i) => { try { readDriveway(d, `driveways[${i}]`); } catch (error) { fail(where, error.message); } });
    }
    if (map.views !== undefined) {
        if (!Array.isArray(map.views)) fail(where, 'views is a list of { map, from, at, scale, window, ... }: windows onto other maps');
        map.views.forEach((view, i) => { try { readMapView(view, `views[${i}]`); } catch (error) { fail(where, error.message); } });
    }
    if (map.keep_clear !== undefined && !(Array.isArray(map.keep_clear) && map.keep_clear.every(r => plain(r) && ['x', 'y', 'w', 'h'].every(k => Number.isFinite(r[k]))))) fail(where, 'keep_clear is a list of {x, y, w, h}: where rows lay no building');
    if (map.door_look !== undefined) { try { readDoorLook(map.door_look, 'door_look'); } catch (error) { fail(where, error.message); } }
    if (map.doors !== undefined) map.doors.forEach((d, i) => { if (d.color !== undefined && !(typeof d.color === 'string' && d.color)) fail(where, `doors[${i}].color is a colour`); });
    if (map.markers !== undefined) {
        if (!plain(map.markers)) fail(where, 'markers is {role: marker | true | false}');
        for (const [role, m] of Object.entries(map.markers)) if (m !== false && m !== null) { try { readMarker(m, `markers.${role}`); } catch (error) { fail(where, error.message); } }
    }
    if (map.particles !== undefined) {
        if (!Array.isArray(map.particles)) fail(where, 'particles is a list of { system, area?, at?, margin? }');
        map.particles.forEach((p, i) => {
            if (!plain(p) || Object.keys(p).some(k => !['system', 'area', 'at', 'margin'].includes(k))) fail(`${where}.particles[${i}]`, 'is { system, area?, at?, margin? }');
            if (typeof p.system !== 'string') { try { validateParticleSystem(p.system, `${where}.particles[${i}].system`); } catch (error) { fail(where, error.message); } }
            if (p.area !== undefined && p.area !== 'view' && !(Array.isArray(p.area) && p.area.length === 4 && p.area.every(Number.isFinite))) fail(`${where}.particles[${i}]`, "area is 'view' or [x, y, width, height]");
            if (p.at !== undefined && !point(p.at)) fail(`${where}.particles[${i}]`, 'at is [x, y]');
            if (p.margin !== undefined && !(Number.isFinite(p.margin) && p.margin >= 0)) fail(`${where}.particles[${i}]`, 'margin is world units (>= 0)');
        });
    }
    if (map.floors?.length) validateDrawing({ steps: map.floors.map(({ elevation, thickness, sides, ...step }) => step) }, `${where}.floors`);
    return map;
}
/** The map builder's definition of the map resource `id`: a detached copy, its `setting` as the builder's `kind` and its id as `map_id`. */
export function mapDefinition(registry, id) {
    const map = registry.getResource(id);
    if (map?.kind !== 'map') throw new TypeError(`${id} is not a map`);
    const { kind, setting = 'interior', ...definition } = structuredClone(map);
    return { map_id: id, kind: setting, ...definition };
}
// particle_system  { capacity, rate, density, area, at, radius, height, velocity, gravity, wind, drag, life, land, bounce,
//                    on_land: {system, count}, collide, seed, look: {shape, color, alpha, width, trail, size, ...} }
//                Particles as data (the Basement physics' PARTICLE_SYSTEM and the renderer's PARTICLE_LOOK).
/** Throws unless `resource` is a particle system with a valid look (and a valid inline `on_land` system). Returns it. */
export function validateParticleSystem(resource, where = 'particle_system') {
    const { kind, ...record } = resource ?? {};
    const r = readParticleSystem(record, where); readParticleLook(r.look, `${where}.look`);
    if (r.on_land && typeof r.on_land.system !== 'string') validateParticleSystem(r.on_land.system, `${where}.on_land.system`);
    return resource;
}
// world_clock    { start: {year, month, day, time: "HH:MM"}, speed, months: [{name, days}], leap: {month, every, except, unless} | null,
//                  separator, phases: [{name, from: "HH:MM", dark: 0..1, colors: {name: '#rrggbb'}}] }
//                The world's clock (the Basement timers' WORLD_CLOCK): `engine.time.configure(record)` takes it.
/** Throws unless `resource` is a world clock record. Returns it. */
export function validateWorldClock(resource, where = 'world_clock') { readWorldClock(resource, where); return resource; }
// world_weather  { states: {name: {particles: [{system, area, at, margin}], sound?, cover?}}, intensities: {name: scale}, start: {state, intensity}, fade }
//                The world's weather (the Basement weather's WORLD_WEATHER): `engine.weather.configure(record)` takes it.
/** Throws unless `resource` is a world weather record (and each inline particle system in it is valid). Returns it. */
export function validateWorldWeather(resource, where = 'world_weather') {
    const r = readWorldWeather(resource, where);
    for (const [name, s] of Object.entries(r.states)) s.particles.forEach((p, i) => { if (typeof p.system !== 'string') validateParticleSystem(p.system, `${where}.states.${name}.particles[${i}].system`); });
    return resource;
}
/** Throws unless `resource` is an item record (see readItem in basement/inventory). Returns it. */
export function validateItem(resource, where = 'item') { readItem(resource, where); return resource; }
/** Throws unless `resource` is a status effect record (see readStatusEffect in basement/status). Returns it. */
export function validateStatusEffect(resource, where = 'status_effect') { readStatusEffect(resource, where); return resource; }
/** Throws unless `resource` is a UI screen (see readScreen in basement/ui). Returns it. */
export function validateScreen(resource, where = 'screen') { const { kind, ...screen } = resource; readScreen(screen, where); return resource; }
/** Throws unless `resource` is film grain: { amount?, size?, fps? }. Returns it. */
export function validateFilmGrain(resource, where = 'film_grain') { const { kind, ...grain } = resource; readGrain(grain, where); return resource; }
/** Throws unless `resource` is a font: { family, src, weight?, style? }. Returns it. */
export function validateFont(resource, where = 'font') {
    for (const k of Object.keys(resource)) if (!['kind', 'family', 'src', 'weight', 'style'].includes(k)) fail(where, `unknown font field ${k}`);
    if (typeof resource.family !== 'string' || !resource.family || typeof resource.src !== 'string' || !resource.src) fail(where, 'a font has a family and a src');
    if (resource.weight !== undefined && !(typeof resource.weight === 'string' || Number.isInteger(resource.weight))) fail(where, 'weight is a CSS weight');
    if (resource.style !== undefined && !['normal', 'italic', 'oblique'].includes(resource.style)) fail(where, 'style is normal, italic or oblique');
    return resource;
}
/** Throws unless `resource` is a screen style: { css } (text, or a list of rules). Returns it. */
export function validateScreenStyle(resource, where = 'screen_style') {
    for (const k of Object.keys(resource)) if (!['kind', 'css'].includes(k)) fail(where, `unknown screen_style field ${k}`);
    const rule = r => typeof r === 'string' && r.length > 0;
    if (!rule(resource.css) && !(Array.isArray(resource.css) && resource.css.length && resource.css.every(rule))) fail(where, 'a screen style has css: text, or a list of rules');
    return resource;
}
const GARMENT_FIELDS = ['kind', 'slot', 'components', 'values', 'chain', 'cloth', 'hides'];
const CLOTH_FIELDS = ['name', 'points', 'edges', 'anchors', 'mass', 'radius', 'stiffness', 'damping', 'settle', 'slack', 'wind', 'collide', 'joint', 'wiggle', 'fall'];
/** Throws unless `garment` is a garment: a slot, its components on rig joints, colour values and an optional chain. Returns it. */
export function validateGarment(garment, where = 'garment') {
    if (!plain(garment)) fail(where, 'a garment is { slot, components, values?, chain?, cloth?, hides? }');
    for (const key of Object.keys(garment)) if (!GARMENT_FIELDS.includes(key)) fail(where, `unknown field ${key} (a garment holds slot, components, values, chain, cloth, hides)`);
    if (!name(garment.slot)) fail(where, 'slot names what it fills (top, bottom, shoes, hair …)');
    if (!Array.isArray(garment.components) || !garment.components.length) fail(where, 'components lists the body parts it brings');
    let parts;
    try { parts = readComponents(readLengths(garment.components)); } catch (error) { fail(where, error.message); }
    for (const part of parts) if (!part.joint) fail(where, `component ${part.name} rides a rig joint`);
    if (garment.values !== undefined) {
        if (!plain(garment.values)) fail(where, 'values are { name: colour }');
        for (const [key, value] of Object.entries(garment.values)) if (typeof value !== 'string' || !COLOR.test(value.trim())) fail(where, `value ${key} is a colour`);
    }
    if (garment.hides !== undefined && !(Array.isArray(garment.hides) && garment.hides.every(name))) fail(where, 'hides lists the names of the body parts it hides');
    if (garment.chain !== undefined) {
        const { chain } = garment;
        if (!plain(chain) || !name(chain.chain_id) || !Array.isArray(chain.joints) || chain.joints.length < 2 || !chain.joints.every(name)) fail(where, 'chain is { chain_id, joints: [two or more joint names], ... }');
    }
    if (garment.cloth !== undefined) {
        const { cloth } = garment, point = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite), n = cloth?.points?.length ?? 0, vertex = i => Number.isInteger(i) && i >= 0 && i < n;
        if (!plain(cloth)) fail(where, 'cloth is { name, points, edges, anchors, ... }');
        for (const key of Object.keys(cloth)) if (!CLOTH_FIELDS.includes(key)) fail(where, `unknown cloth field ${key} (a cloth holds ${CLOTH_FIELDS.join(', ')})`);
        if (!name(cloth.name)) fail(where, 'cloth.name names the mesh its steps draw through');
        if (!Array.isArray(cloth.points) || n < 2 || !cloth.points.every(point)) fail(where, 'cloth.points are [x, y] px around the body, two or more');
        if (!Array.isArray(cloth.edges) || !cloth.edges.every(e => Array.isArray(e) && e.length === 2 && e.every(vertex) && e[0] !== e[1])) fail(where, 'cloth.edges are [vertex, vertex] pairs');
        if (!Array.isArray(cloth.anchors) || !cloth.anchors.length || !cloth.anchors.every(vertex) || new Set(cloth.anchors).size !== cloth.anchors.length) fail(where, 'cloth.anchors are the vertices that move with the body, one or more');
        for (const key of ['mass', 'radius']) if (cloth[key] !== undefined && !(Number.isFinite(cloth[key]) && cloth[key] > 0)) fail(where, `cloth.${key} is above 0`);
        for (const key of ['stiffness', 'damping', 'settle']) if (cloth[key] !== undefined && !(Number.isFinite(cloth[key]) && cloth[key] >= 0)) fail(where, `cloth.${key} is 0 or more`);
        for (const key of ['slack', 'collide']) if (cloth[key] !== undefined && typeof cloth[key] !== 'boolean') fail(where, `cloth.${key} is true or false`);
        if (cloth.wind !== undefined && !point(cloth.wind)) fail(where, 'cloth.wind is [x, y]');
        if (cloth.joint !== undefined && !name(cloth.joint)) fail(where, 'cloth.joint names the joint the cloth rides');
        if (cloth.wiggle !== undefined && !(plain(cloth.wiggle) && Object.keys(cloth.wiggle).every(k => ['force', 'rate', 'phase'].includes(k)) && Number.isFinite(cloth.wiggle.force) && cloth.wiggle.force >= 0
            && ['rate', 'phase'].every(k => cloth.wiggle[k] === undefined || Number.isFinite(cloth.wiggle[k])))) fail(where, 'cloth.wiggle is { force, rate?, phase? }');
        if (cloth.fall !== undefined && !(Array.isArray(cloth.fall) && cloth.fall.length === 2 && cloth.fall.every(Number.isFinite))) fail(where, 'cloth.fall is [x, y], a pull per second squared the way its owner faces');
    }
    return garment;
}
const BODY_NUMBERS = ['shoulder', 'shoulder_back', 'deltoid', 'chest_front', 'chest', 'upper_back', 'back', 'hip_front', 'hip_back', 'hip_width', 'cleft', 'leg', 'thigh_belly', 'calf_belly', 'upper_arm_belly', 'forearm_belly', 'hand', 'foot'];
const BODY_LIMBS = ['thigh', 'calf', 'upper_arm', 'forearm'];
/** How a body carries its walk: the pelvis's turn and the shoulders' turn each way (radians), and the hips' sway over the planted foot (px). */
export const WALK_STYLE = Object.freeze(['pelvis_turn', 'shoulder_turn', 'hip_sway']);
/** The numbers of a body a build may scale. */
export const BODY_FIELDS = Object.freeze({ numbers: Object.freeze([...BODY_NUMBERS]), limbs: Object.freeze([...BODY_LIMBS]), other: Object.freeze(['kind', 'bust', 'walk']) });
export function validateBody(body, where = 'body') {
    if (!plain(body)) fail(where, 'a body is { shoulder, chest, … } in px');
    const known = new Set([...BODY_NUMBERS, ...BODY_LIMBS, 'kind', 'bust', 'walk']);
    for (const key of Object.keys(body)) if (!known.has(key)) fail(where, `unknown field ${key} (a body holds ${[...known].filter(k => k !== 'kind').join(', ')})`);
    for (const key of BODY_NUMBERS) if (!Number.isFinite(body[key])) fail(where, `${key} is a number`);
    for (const key of ['shoulder', 'deltoid', 'chest', 'back', 'hip_width', 'leg', 'hand', 'foot']) if (!(body[key] > 0)) fail(where, `${key} is above 0`);
    for (const key of BODY_LIMBS) if (!Array.isArray(body[key]) || body[key].length !== 3 || !body[key].every(r => Number.isFinite(r) && r > 0)) fail(where, `${key} is its radii [near, belly, far], each above 0`);
    for (const key of BODY_LIMBS) if (!(body[key + '_belly'] >= 0 && body[key + '_belly'] <= 1)) fail(where, `${key}_belly is from 0 to 1`);
    if (!(body.chest_front > body.upper_back)) fail(where, 'chest_front is ahead of upper_back');
    if (!(body.hip_front > body.hip_back)) fail(where, 'hip_front is ahead of hip_back');
    const B = body.bust;
    if (B !== null && B !== undefined && !(plain(B) && Object.keys(B).every(k => ['x', 'y', 'radius', 'forward', 'cleavage'].includes(k)) && ['x', 'y', 'radius'].every(k => Number.isFinite(B[k])) && B.radius > 0
        && (B.forward === undefined || B.forward > 0) && (B.cleavage === undefined || B.cleavage >= 0))) fail(where, 'bust is { x, y, radius, forward?, cleavage? } or null');
    const W = body.walk;
    if (W !== undefined && !(plain(W) && Object.keys(W).every(k => WALK_STYLE.includes(k)) && Object.values(W).every(v => Number.isFinite(v) && v >= 0))) fail(where, `walk is { ${WALK_STYLE.join(', ')} }, each 0 or more`);
    return body;
}
export function validateBodyBuild(build, where = 'body_build') {
    if (!plain(build)) fail(where, 'a build is { width?, depth?, head?, scale? }');
    for (const key of Object.keys(build)) if (!['kind', 'width', 'depth', 'head', 'scale'].includes(key)) fail(where, `unknown field ${key} (a build holds width, depth, head, scale)`);
    for (const key of ['width', 'depth', 'head']) if (build[key] !== undefined && !(Number.isFinite(build[key]) && build[key] > 0)) fail(where, `${key} is a number above 0`);
    if (build.scale !== undefined) {
        if (!plain(build.scale)) fail(where, 'scale is { <body number>: factor }');
        for (const [key, k] of Object.entries(build.scale)) {
            if (!BODY_NUMBERS.includes(key)) fail(where, `scale names a body number, not ${key}`);
            if (!(Number.isFinite(k) && k > 0)) fail(where, `scale.${key} is a factor above 0`);
        }
    }
    return build;
}
const VALIDATORS = { scene: (r, w) => { const { kind, ...scene } = r; readScene(scene, w); return r; }, item: validateItem, status_effect: validateStatusEffect, sound: (r, w) => (readSound(r, w), r), hum: (r, w) => (readHum(r, w), r), reverb: (r, w) => (readReverb(r, w), r), footsteps: (r, w) => (readFootsteps(r, w), r), body: validateBody, body_build: validateBodyBuild, garment: validateGarment, font: validateFont, screen_style: validateScreenStyle, film_grain: validateFilmGrain, screen: validateScreen, world_clock: validateWorldClock, world_weather: validateWorldWeather, weather_cover: (r, w) => { try { readWeatherCover(r, w); } catch (error) { fail(w, error.message); } return r; }, drawing: validateDrawing, material: validateMaterial, texture: validateTexture, prop_catalog: validatePropCatalog, skeleton: validateSkeleton, clip_set: validateClipSet, carry: validateCarry, locomotion: validateLocomotion, door_kind: validateDoorKind, effects: validateEffectsPreset, particle_system: validateParticleSystem, map: validateMap };
/** Validates every resource of a library whose kind has a structure here; other kinds pass through. Returns the library. */
export function validateLibrary(library, { skip = null } = {}) {
    for (const [id, resource] of Object.entries(library?.resources ?? {})) if (!skip?.(resource)) VALIDATORS[resource?.kind]?.(resource, `${library.library_id}:${id}`);
    return library;
}
/** Validates a registered library's resources as the registry resolved them (their `extends` and `use` filled in); `only(local_id)` picks which. Returns the registry. */
export function validateRegistered(registry, library_id, { only = null } = {}) {
    for (const id of registry.listResources()) if (id.startsWith(`${library_id}:`) && (!only || only(id.slice(library_id.length + 1)))) { const resource = registry.getResource(id); VALIDATORS[resource.kind]?.(resource, id); }
    return registry;
}

/** A registry's UI screens, ready for ui.define (each without its kind), in library order. */
export function screensOf(registry) {
    return registry.listResources({ kind: 'screen' }).map(id => { const { kind, ...screen } = registry.getResource(id); return structuredClone(screen); });
}
/** A registry's scenes, `[id, record]` (each without its kind) in library order, ready for engine.scenes.define. */
export function scenesOf(registry) {
    return registry.listResources({ kind: 'scene' }).map(id => { const { kind, ...scene } = registry.getResource(id); return [id, structuredClone(scene)]; });
}
/** A registry's film grain, ready for ui.setGrain (without its kind): the first `film_grain` resource, or null. */
export function filmGrainOf(registry) {
    const [id] = registry.listResources({ kind: 'film_grain' }); if (id === undefined) return null;
    const { kind, ...grain } = registry.getResource(id); return structuredClone(grain);
}
/** The id of the look the whole game is graded by: the first `effects` preset with `default: true`, or null. */
export function baseGradeOf(registry) {
    return registry.listResources({ kind: 'effects' }).find(id => registry.getResource(id).default === true) ?? null;
}
/** A registry's fonts, ready for ui.addFonts (each without its kind). */
export function fontsOf(registry) {
    return registry.listResources({ kind: 'font' }).map(id => { const { kind, ...font } = registry.getResource(id); return structuredClone(font); });
}
/** A registry's screen styles, ready for ui.addStyles (each without its kind), in the order the registry lists them. */
export function screenStylesOf(registry) {
    return registry.listResources({ kind: 'screen_style' }).map(id => { const { kind, ...style } = registry.getResource(id); return structuredClone(style); });
}
/** A registry's door kinds by name, ready for the map builder's `door_kinds` option. */
export function doorKindsOf(registry) {
    return Object.fromEntries(registry.listResources({ kind: 'door_kind' }).map(id => { const { kind, name: kind_name, ...door } = registry.getResource(id); return [kind_name, structuredClone(door)]; }));
}
