// ===== LV3 PENTHOUSE =====
// THE HUMANOID'S BODY AND WARDROBE: its shape (a Directory `body` changed by a `build`: the numbers its drawing reads,
// and where its shoulder and hip joints sit across) and what it wears (`garment` resources laid over its own parts and
// look, kept in its wardrobe property so a save comes back dressed). Functions of the humanoid's state record, which
// the humanoid hands them: `physics`, `entity`, `rig`, `own` (its own parts and look) and `worn` (slot → what fills it).
import { readComponents } from '../../basement/physics/index.mjs';
import { validateBody, validateBodyBuild, BODY_FIELDS } from '../../directory/index.mjs';

export const WARDROBE = 'wardrobe';   // the property that keeps what it wears and its own look, so a save comes back dressed
export const BODY = 'body';           // the property naming its body and build
const PLACED = Object.freeze({ shoulder: 'shoulder', hip: 'leg' });   // joints set across by a body number

/**
 * The values a body's drawing reads, for a `body` changed by a `build` (both Directory records; the build
 * may be null): each number of the body by its name, a limb's radii as [near, belly, far], the torso's and
 * the pelvis's outlines as curve points (`torso`, `pelvis`), the bust (`bust_x`, `bust_y`, `bust_radius` across and
 * `bust_forward`: 0 when
 * the body has none; a bust is drawn into the torso's outline as two lobes and a notch) and the `cleavage`
 * crease's points. The outlines are classic's: the chest across the front, the
 * shoulder joints, the shoulder blades and a shallow spine; the pelvis widest at the hip bones.
 */
const STRAPS = 7.5, BAND = 8.5, STRAPLESS = 9.5, PADDED = .8;   // classic's top bodies: how far across each reaches (±10 shoulder to shoulder), and a jacket's padding
const SKIRT = .5, GOWN = 1.8;   // classic's skirted hips: grown out under a short skirt and a long one
// a long gown over the legs: from past the middle line at the hip (so the two meet) down to stand out from the knee and the ankle
const DRAPE_HIP = 1.2, DRAPE_KNEE = 1.8, DRAPE_ANKLE = 1.2;
// an outline grown outward by `by` all round, each point along its normal (as classic padded a jacket's torso)
const inflated = (points, by) => {
    const n = points.length, area = points.reduce((a, p, i) => { const q = points[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0), k = area > 0 ? 1 : -1;
    return points.map((p, i) => { const a = points[(i + n - 1) % n], b = points[(i + 1) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; return [+(p[0] + k * ty / l * by).toFixed(4), +(p[1] - k * tx / l * by).toFixed(4)]; });
};
const LOBE_STEPS = 14, LOBE_OUT = 1.9;   // each lobe's outline: 14 points, from the notch round to 1.9 rad (just behind its middle, on the outside)
export function bodyValues(body, build = null) {
    validateBody(body); if (build) validateBodyBuild(build);
    const C = {};
    for (const key of BODY_FIELDS.numbers) C[key] = body[key] * (build?.scale?.[key] ?? 1);
    for (const key of BODY_FIELDS.limbs) C[key] = [...body[key]];
    const { chest_front: tf, upper_back: tb, chest, back, shoulder: sh, shoulder_back: sb, deltoid: del, hip_front: hf, hip_back: hb, hip_width: hw, cleft } = C;
    const mirror = (front, side, end) => [front, ...side, end, ...side.slice().reverse().map(([x, y]) => [x, -y])].map(p => p.map(v => +v.toFixed(4)));
    // The torso's outline, front to back on the right (+y), mirrored. With a bust the chest is two lobes (ellipses
    // centred at x, ±y, `radius` across and `forward` ahead) meeting at a notch on the middle line, the cleavage;
    // past each lobe the outline runs back along the side of the chest to the shoulder. Sampled finely, so the
    // drawing's smoothing keeps the lobes round and the notch sharp.
    const bust = body.bust ?? null, shoulders = [[del * .35 - sb, sh + del * .28], [-del * .15 - sb, sh + del * .36], [-del * .65 - sb, sh + del * .12]];
    const backs = [[tb + 2, back], [tb + .3, back * .7], [tb, back * .38]];
    let front, side, cleavage = [[0, 0], [0, 0]];
    if (bust) {
        const { x: bx, y: by, radius: rb } = bust, ra = bust.forward ?? rb, meet = by < rb ? -Math.asin(by / rb) : -Math.PI / 2, out = LOBE_OUT;
        const notch = bx + ra * Math.cos(meet);
        const lobe = Array.from({ length: LOBE_STEPS }, (_, i) => { const t = meet + (out - meet) * (i + 1) / LOBE_STEPS; return [bx + ra * Math.cos(t), by + rb * Math.sin(t)]; });
        const end = lobe.at(-1), [fx, fy] = shoulders[0];
        // the side of the chest: a little hollow under the arm on the way to the shoulder
        front = [notch, 0]; side = [...lobe, [end[0] + (fx - end[0]) * .5, end[1] + (fy - end[1]) * .5 - .35], ...shoulders, ...backs];
        cleavage = [[notch + .1, 0], [notch - (bust.cleavage ?? rb * .7), 0]].map(p => p.map(v => +v.toFixed(4)));
    } else { front = [tf, 0]; side = [[tf - .9, chest * .55], [tf - 2.6, chest], ...shoulders, ...backs]; }
    // The torso, and the same outline kept to a band across (classic's top bodies: a top that leaves the shoulders bare
    // reaches `reach` of the way out to them, ±10 being shoulder to shoulder) or padded out all round (a jacket).
    const torsoTo = reach => { const lim = Math.round(reach / 10 * sh * 4) / 4; return mirror(front, side.map(([x, y]) => [x, Math.min(y, lim)]), [tb + .35, 0]); };
    const torso = mirror(front, side, [tb + .35, 0]);
    const pelvis = mirror([hf, 0], [[hf - .8, hw * .55], [hf - 3.2, hw * .93], [(hf + hb) / 2 - .6, hw], [hb + 2.4, hw * .86], [hb + .25, hw * .42]], [hb + cleft, 0]);
    // a long gown's fabric over each leg, the thigh's and the shin's radii: wide at the hip, tapering to the ankle
    const top = C.leg + DRAPE_HIP, knee = C.thigh[2] + DRAPE_KNEE, ankle = C.calf[2] + DRAPE_ANKLE, r = v => +v.toFixed(4);
    const thigh_gown = [top, (top + knee) / 2, knee].map(r), calf_gown = [knee, (knee + ankle) / 2, ankle].map(r);
    return { ...C, torso, torso_straps: torsoTo(STRAPS), torso_band: torsoTo(BAND), torso_strapless: torsoTo(STRAPLESS), torso_padded: inflated(torso, PADDED), pelvis, pelvis_skirt: inflated(pelvis, SKIRT), pelvis_gown: inflated(pelvis, GOWN), thigh_gown, calf_gown, cleavage, bust_x: bust?.x ?? 0, bust_y: bust?.y ?? 0, bust_radius: bust?.radius ?? 0, bust_forward: bust ? bust.forward ?? bust.radius : 0 };
}

/**
 * Shapes a skeleton definition (in place) for a body: the root scaled by `height` and the build's depth and width,
 * the shoulder and hip joints set across by the body's numbers (`values`, from `bodyValues`; none leaves them), and
 * the head kept its size by the build's `head`.
 */
export function shapeSkeleton(definition, values, change, height) {
    const root = definition.joints.find(joint => joint.parent == null);
    const [depth, width, head] = [change?.depth ?? 1, change?.width ?? 1, change?.head ?? 1];
    root.scale = (root.scale ?? [1, 1]).map((v, i) => v * height * (i ? width : depth));
    if (values) for (const joint of definition.joints) {
        const across = PLACED[joint.name.replace(/_[lr]$/, '')], s = joint.name.endsWith('_l') ? -1 : 1;
        if (across && /_[lr]$/.test(joint.name)) joint.position = [across === 'shoulder' ? -values.shoulder_back : joint.position?.[0] ?? 0, s * values[across]];
        if (joint.name === 'head' && change) joint.scale = [head / depth, head / width];
    }
    return definition;
}

/**
 * Its own body: the template's parts and the look it was made with. A restored body (`restored`) brings both back
 * from its wardrobe property with what it wore, and is dressed again (a save keeps properties, not the
 * parts a garment swapped in), its swinging chains rebuilt where the save lost them.
 */
export function dressOwn(s, restored) {
    const source = s.physics.elements.asset_library, kept = restored ? s.entity.get(WARDROBE) : null;
    s.own = { parts: source.resolveTemplate(s.entity.template_id).components ?? [], look: structuredClone(kept?.look ?? s.entity.get('look') ?? {}) };
    if (!restored && s.entity.get(BODY)) {
        const { body: id, build: by } = s.entity.get(BODY);
        s.own.look.values = { ...bodyValues(source.getResource(id), by ? source.getResource(by) : null), ...(s.own.look.values ?? {}) };
        dress(s, { parts: false });   // nothing worn yet: its parts are the template's
    }
    if (kept) {
        for (const worn of kept.worn) { garment(s, worn.garment); s.worn.set(worn.slot, structuredClone(worn)); }
        dress(s);
        for (const { garment: id } of s.worn.values()) hang(s, garment(s, id));
    }
}

/** Puts on a garment (see the humanoid's `wear`). */
export function wear(s, id, values) {
    const record = garment(s, id);
    if (values === null || typeof values !== 'object' || Array.isArray(values) || Object.values(values).some(v => typeof v !== 'string')) throw new TypeError('Garment values are { name: colour }');
    if (s.worn.has(record.slot)) takeOff(s, record.slot);
    s.worn.set(record.slot, { slot: record.slot, garment: id, values: { ...values } });
    dress(s); hang(s, record);
}
/** Takes off whatever fills `slot`. */
export function takeOff(s, slot) {
    const worn = s.worn.get(slot);
    if (!worn) return;
    const { chain, cloth } = garment(s, worn.garment);
    if (chain) s.physics.rigs.removePhysicalChain(s.entity, chain.chain_id);
    const mesh = cloth ? s.physics.findCloth(s.entity, cloth.name) : null;
    if (mesh !== null) s.physics.removeCloth(mesh);
    s.worn.delete(slot); dress(s);
}
/** Takes the cloth of what fills `slot` off, to hang afresh once it is gone (see the humanoid's `layCloth`): a change made
 * while others wait is itself put off, so the old one may still be there, and a body carries one cloth of a name. */
export function layCloth(s, slot) {
    const { cloth } = s.worn.has(slot) ? garment(s, s.worn.get(slot).garment) : {};
    if (!cloth) return;
    const mesh = s.physics.findCloth(s.entity, cloth.name);
    if (mesh !== null) s.physics.removeCloth(mesh);
    s.bare.add(slot); rehang(s);
}
/** Hangs the cloths taken off by `layCloth` whose old ones are gone. */
export function rehang(s) {
    for (const slot of s.bare) {
        const record = s.worn.has(slot) ? garment(s, s.worn.get(slot).garment) : null;
        if (record?.cloth && s.physics.findCloth(s.entity, record.cloth.name) !== null) continue;
        s.bare.delete(slot); if (record?.cloth) hang(s, record);
    }
}
/** Sets values of its own look, under whatever it wears. */
export function setLook(s, values) {
    if (values === null || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Look values are { name: value }');
    s.own.look = { ...s.own.look, values: { ...(s.own.look.values ?? {}), ...values } };
    dress(s);
}

function garment(s, id) {
    const record = s.physics.elements.asset_library.getResource(id);
    if (record.kind !== 'garment') throw new TypeError(`${id} is not a garment`);
    const joints = s.rig.definition.getJointNames();
    for (const part of record.components) if (!joints.includes(part.joint)) throw new TypeError(`Garment ${id}: ${part.name} rides a joint the skeleton lacks: ${part.joint}`);
    for (const joint of record.chain?.joints ?? []) if (!joints.includes(joint)) throw new TypeError(`Garment ${id}: its chain needs joint ${joint}`);
    if (record.cloth?.joint !== undefined && !joints.includes(record.cloth.joint)) throw new TypeError(`Garment ${id}: its cloth rides joint ${record.cloth.joint}, which the skeleton lacks`);
    return record;
}
// Its parts and look: its own, then each garment over them in the order it was put on.
function dress(s, { parts: rebuild = true } = {}) {
    const parts = new Map(s.own.parts.map(part => [part.name, part])), values = { ...(s.own.look.values ?? {}) }, hidden = [];
    for (const { garment: id, values: own } of s.worn.values()) {
        const record = s.physics.elements.asset_library.getResource(id);
        for (const part of record.components) parts.set(part.name, part);
        Object.assign(values, record.values, own);
        hidden.push(...record.hides ?? []);
    }
    for (const name of hidden) parts.delete(name);   // a raised hood's hair: left out whichever garment brought it
    if (rebuild) s.entity.set('components', readComponents(structuredClone([...parts.values()])));
    s.entity.set('look', { ...s.own.look, values });
    s.entity.set(WARDROBE, { look: structuredClone(s.own.look), worn: structuredClone([...s.worn.values()]) });
}
function hang(s, { chain, cloth }) {
    if (chain && !s.physics.rigs.getPhysicalChains(s.entity).some(current => current.chain_id === chain.chain_id)) s.physics.rigs.createPhysicalChain(s.entity, structuredClone(chain));
    // A cloth's points are px at height 1 around the body: at its rig's scale (height, depth, width) they lie round this one.
    // On a joint (hair on the head) they are in that joint's frame, which already has the rig's sizes.
    if (cloth && s.physics.findCloth(s.entity, cloth.name) === null) {
        const [sx, sy] = cloth.joint ? [1, 1] : s.rig.definition.toJSON().joints.find(joint => joint.parent == null).scale ?? [1, 1];
        s.physics.createCloth({ ...structuredClone(cloth), points: cloth.points.map(([x, y]) => [x * sx, y * sy]), owner: s.entity });
    }
}
