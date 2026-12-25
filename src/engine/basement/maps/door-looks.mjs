// ===== LV0 BASEMENT =====
// DOOR LOOKS: how a map's doors show, as data. A map's `door_look` (true, or fields over the defaults) has the
// builder draw every door: each leaf carries its own look, so it is drawn wherever its body is (a hinged leaf
// swung open, a sliding pane in its track), and each door's frame (a sliding door's track, an arch's jambs,
// threshold and keystone) is one still decoration at its opening. `door_look: false` leaves doors undrawn.

/**
 * A door look's fields and their defaults (the classic's indoor doors).
 * - hinge_color, slide_color: a leaf's colour when its door gives no `color` of its own (a dark wood panel, a glass pane).
 * - thickness: how thick a hinged leaf is drawn (world units), whatever its opening's depth.
 * - shadow, shadow_offset: the shade a hinged leaf throws, that far down and along it; sheen: a light line along it;
 *   outline, outline_width: its edge; handle, handle_at: a brass handle on both faces, that far along it; pin, pin_radius:
 *   its hinge pin.
 * - track: the lines a sliding door runs in, either side of its opening, twice its length.
 * - threshold, inlay, jamb, jamb_light, keystone: an arch: the stone under it, its brass inlay, the two jambs (lit along
 *   one edge) and a keystone mark at its head.
 * - lining, lining_width, lining_light, lining_glow: a sliding leaf's metal edging: its colour (null: none), how wide it runs
 *   round the leaf's top, a lighter line along its middle, and how strongly it shines at night (0: not at all).
 * - facade: what a standing leaf wears on its faces (a layer facade: bands and panels, as walls have), or null. `faces` are
 *   named as the leaf lies along its opening from its pin: north and south are its two broad faces, however the door is hung.
 * - grip_height: how high a standing hinged leaf's handles sit (world units), as levers out from both faces.
 * - height: how tall a leaf stands (world units): 0 lies it flat on the floor, as the classic drew it; taller, it stands
 *   up and its faces show when the height view leans, as walls do (its faces in its own colour, shaded by the light).
 *   A standing leaf throws no painted shadow: its faces show its depth. jamb_height: how tall an arch's jambs stand
 *   (null: as tall as `height`).
 * - layer: the leaves' look layer (and a standing arch's jambs'); ground_layer: the look layer of what lies on the floor
 *   (an arch's threshold, inlay and keystone, a sliding door's track). People and furniture stand on layer 0, so a flat
 *   door at 0 lies under whoever walks through it; a standing door goes on its walls' layer, to be sorted with them.
 */
export const DOOR_LOOK = Object.freeze({ hinge_color: '#4a3a30', slide_color: 'rgba(150, 200, 220, 0.25)', thickness: 6,
    shadow: 'rgba(0, 0, 0, 0.3)', shadow_offset: 2, sheen: 'rgba(255, 220, 190, 0.12)', outline: 'rgba(0, 0, 0, 0.35)', outline_width: .8,
    handle: '#c9a46a', handle_at: .82, pin: '#8a7048', pin_radius: 2.4, track: 'rgba(255, 255, 255, 0.08)',
    threshold: 'rgba(0, 0, 0, 0.22)', inlay: 'rgba(201, 164, 106, 0.35)', jamb: '#2a2230', jamb_light: 'rgba(255, 230, 200, 0.10)', keystone: '#c9a46a',
    lining: null, lining_width: 2, lining_light: 'rgba(255, 255, 255, 0.5)', lining_glow: 0, facade: null, grip_height: 46,
    height: 0, jamb_height: null, layer: 0, ground_layer: -1 });
const NUMBERS = { lining_width: [.1, 50], lining_glow: [0, 10], grip_height: [0, 10000], thickness: [.5, 100], shadow_offset: [0, 50], outline_width: [0, 20], handle_at: [0, 1], pin_radius: [0, 50], height: [0, 10000], jamb_height: [0, 10000], layer: [-1e6, 1e6], ground_layer: [-1e6, 1e6] };
const paint = value => typeof value === 'string' && value.length > 0;
/** A door look checked and filled in from the defaults (true is the defaults, false or null none). Unknown fields are refused. */
export function readDoorLook(look, where = 'door_look') {
    if (look === false || look === null) return null;
    if (look === true || look === undefined) return DOOR_LOOK;
    if (!look || typeof look !== 'object' || Array.isArray(look)) throw new TypeError(`${where} is true, false or {${Object.keys(DOOR_LOOK).join(', ')}}`);
    const out = { ...DOOR_LOOK };
    for (const [key, value] of Object.entries(look)) {
        if (!Object.hasOwn(DOOR_LOOK, key)) throw new TypeError(`Unknown ${where} field: ${key} (one of ${Object.keys(DOOR_LOOK).join(', ')})`);
        if ((key === 'jamb_height' || key === 'lining' || key === 'facade') && value === null) { out[key] = null; continue; }
        if (Object.hasOwn(NUMBERS, key)) { const [lo, hi] = NUMBERS[key]; if (!(Number.isFinite(value) && value >= lo && value <= hi)) throw new RangeError(`${where}.${key} is a number from ${lo} to ${hi}`); }
        else if (key === 'facade') { if (typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${where}.facade is a layer facade or null`); }
        else if (!paint(value)) throw new TypeError(`${where}.${key} is a colour`);
        out[key] = value;
    }
    return Object.freeze(out);
}
const flat = (name, steps) => ({ name, layers: [{ layer: 0, height: 0, thickness: 0, solid: false, steps }] });
// A part standing `height` tall, its faces in `sides` (flat when height is 0).
const standing = (name, steps, height, sides, facade = null) => height > 0 ? { name, layers: [{ layer: 0, height: 0, thickness: height, solid: false, sides, ...(facade ? { facade } : {}), steps }] } : flat(name, steps);
// A facade whose faces are named for a leaf running along +x, for one turned by quarter turns (`rotation`) in its door's frame.
const FACES = ['north', 'east', 'south', 'west'];
function turnFaces(facade, rotation) {
    const q = ((Math.round(rotation / (Math.PI / 2)) % 4) + 4) % 4; if (!facade || !q) return facade;
    const turn = items => items?.map(item => item.faces ? { ...item, faces: item.faces.map(f => FACES[(FACES.indexOf(f) + q) % 4]) } : item);
    return { ...facade, ...Object.fromEntries(['panels', 'piers', 'bands'].filter(k => facade[k]).map(k => [k, turn(facade[k])])) };
}
const rect = (x, y, width, height, fill) => ({ shape: 'rectangle', x, y, width, height, fill });

/**
 * One leaf's look, as a component in the leaf's own frame (its body's origin: a hinged leaf's pin, a sliding leaf's
 * centre). `shape` is the leaf's collision box ({dimensions, local_position}), `hinged` whether it swings, `color` the
 * door's own colour or null. A hinged leaf is a panel from its pin out along the box with its shadow, sheen, outline,
 * handles and pin; a sliding leaf is a pane filling its box. With the look's `height` either stands that tall.
 */
export function leafComponent(look, { shape, hinged, color = null }) {
    const [lx, ly] = shape.local_position ?? [0, 0], [w, h] = shape.dimensions;
    if (!hinged) {
        const fill = color ?? look.slide_color, x = lx - w / 2, y = ly - h / 2, box = (inset, paint) => rect(x + inset, y + inset, w - 2 * inset, h - 2 * inset, paint);
        const t = look.lining ? Math.min(look.lining_width, w / 2, h / 2) : 0;
        const steps = t ? [{ ...box(0, look.lining), ...(look.lining_glow > 0 ? { emits: { strength: look.lining_glow, reach: 8, color: look.lining } } : {}) },
            { ...box(t / 2, null), stroke: look.lining_light, line_width: t / 3 }, ...(w > 2 * t && h > 2 * t ? [box(t, fill)] : [])] : [box(0, fill)];
        return standing('door_leaf', steps, look.height, fill, look.facade);
    }
    // (the box runs out from the pin along its longer side: the leaf is twice the box's offset long)
    const length = 2 * Math.hypot(lx, ly), t = look.thickness, s = look.shadow_offset, rotation = Math.atan2(ly, lx), fill = color ?? look.hinge_color;
    const steps = [...(look.height > 0 ? [] : [rect(s, -t / 2 + s, Math.max(0, length - s), t, look.shadow)]), rect(0, -t / 2, length, t, fill),
        rect(3, -t / 2 + 1, Math.max(0, length - 6), 1.2, look.sheen)];
    if (look.outline_width > 0) steps.push({ shape: 'rectangle', x: 0, y: -t / 2, width: length, height: t, fill: null, stroke: look.outline, line_width: look.outline_width });
    // Lying flat the handles are painted beside the leaf; standing, they are levers out from its faces at their own height.
    const at = length * look.handle_at, grips = look.height > 0
        ? [-1, 1].flatMap(s => [rect(at, s > 0 ? t / 2 : -t / 2 - 3, 2, 3, look.handle), rect(at - 7, s > 0 ? t / 2 + 2 : -t / 2 - 3.6, 9, 1.6, look.handle)]) : null;
    if (!grips) steps.push(rect(at, -t / 2 - 2, 5, 2, look.handle), rect(at, t / 2, 5, 2, look.handle));
    if (look.pin_radius > 0) steps.push({ shape: 'circle', x: 0, y: 0, radius: look.pin_radius, fill: look.pin });
    const turned = steps => [{ shape: 'group', x: 0, y: 0, rotation, steps }], leaf = standing('door_leaf', turned(steps), look.height, fill, turnFaces(look.facade, rotation));
    // A swinging door stands in the room's light as furniture does, not in the dark the night lays over walls' tops.
    if (look.height > 0) leaf.layers[0].cover = false;
    if (grips) leaf.layers.push({ layer: 1, height: Math.min(look.grip_height, look.height), thickness: 1.6, solid: false, cover: false, sides: look.handle, steps: turned(grips) });
    return leaf;
}

/**
 * A door's frame, in its opening's own frame (centred, +x along the opening): `{ground, standing}`, each a component or
 * null. `ground` lies on the floor (an arch's threshold, inlay and keystone, a sliding door's track); `standing` is an
 * arch's two jambs when the look stands its doors up (flat, they are part of `ground`).
 */
export function frameComponents(look, { opening, arch, sliding }) {
    const { length: len, across: th } = opening, ground = [], jambs = [], turn = steps => [{ shape: 'group', x: 0, y: 0, rotation: opening.rotation, steps }];
    const jamb_height = look.jamb_height ?? look.height;
    if (arch) {
        ground.push(rect(-len / 2, -th / 2, len, th, look.threshold), rect(-len / 2 + 4, -.5, Math.max(0, len - 8), 1, look.inlay));
        for (const sx of [-1, 1]) jambs.push(rect(sx * len / 2 - 5, -th / 2 - 3, 10, th + 6, look.jamb), rect(sx * len / 2 - 5, -th / 2 - 3, 10, 1.5, look.jamb_light));
        ground.push({ shape: 'polygon', points: [[0, -th / 2 - 4], [3, -th / 2], [0, -th / 2 + 2], [-3, -th / 2]], fill: look.keystone });
        if (!(jamb_height > 0)) ground.splice(2, 0, ...jambs.splice(0));
    } else if (sliding) ground.push(rect(-len, -th / 2 - 1, 2 * len, 1, look.track), rect(-len, th / 2, 2 * len, 1, look.track));
    return { ground: ground.length ? flat('door_frame', turn(ground)) : null, standing: jambs.length ? standing('door_jambs', turn(jambs), jamb_height, look.jamb) : null };
}
