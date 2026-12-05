// ===== LV3 PENTHOUSE =====
// THE PROCEDURAL HUMANOID: a person made only of engine parts. A character body, a rig on it, the
// Directory's skeleton, clips and locomotion, and Basement IK and physical chains. Its body is made of
// components on the rig's joints (feet, arms, hands, torso, head, hair), each layer at its own height,
// so the render system draws it like any other entity and its collision reaches as tall as it stands.
// It stands, walks when its body moves, reaches, looks and can go limp in the arms. Its shape is a body
// (the Directory's `body`: where the shoulders and thighs sit, how broad the chest and hips are, each limb's
// radii) changed by a build, and its drawing reads those numbers. It wears garments (the Directory's
// `garment` resources): each brings body parts that stand in for its own, and colours them.
// It is stepped by whoever owns it (`updateState()`), and never steps a world.
import { physicsSystem, readComponents, measureGait, gaitStance, animationClip, readGaitCurve } from '../../basement/physics/index.mjs';
import { validateSkeleton, validateClipSet, validateLocomotion, validateBody, validateBodyBuild, BODY_FIELDS } from '../../directory/index.mjs';

const SIDES = Object.freeze(['l', 'r']);
const side = value => { if (!SIDES.includes(value)) throw new TypeError('A side is l or r'); return value; };
const strip = ({ kind, ...data }) => data;
const STEP_AXIS = 'step_axis', WALK_ANGLE = Math.PI;
const SIDE = 'side_arms', LEAD = { [-1]: 'turn_lead_left', 1: 'turn_lead_right' }, LEAD_LAYER = 'turn_lead';
const PACE = { slow: 'pace_slow', brisk: 'pace_brisk' }, PACE_LAYER = 'pace', PACE_STEPS = 32;
const STANCE = 'stance';   // the layer a stance plays on
// Its own layers blend in this order, all before any layer a game plays over it (order 0: a weapon's hold, a strike)
// however often one stops and starts again: the walk, its pace, the stance, the side step (arms out, hips square), the stride's
// turn, the shoulders' lead.
const ORDER = Object.freeze({ base: -60, pace: -50, stance: -40, side: -35, step: -30, lead: -10 });
const WARDROBE = 'wardrobe';
const BODY = 'body';           // the property naming its body and build   // the property that keeps what it wears and its own look, so a save comes back dressed
const PLACED = Object.freeze({ shoulder: 'shoulder', hip: 'leg' });   // joints set across by a body number
const LEG_TURNS = ['hip_l', 'hip_r', 'foot_l', 'foot_r'];
// Turn the two gait planes toward the motion. The shoes counter-turn to keep facing with the body.
const TURN_CLIPS = [-1, 1].map(sign => ({
    clip_id: sign < 0 ? 'step_axis_left' : 'step_axis_right', duration: 1,
    tracks: LEG_TURNS.map(joint => ({
        joint, channel: 'rotation',
        keys: [{ time: 0, value: (joint.startsWith('hip') ? sign : -sign) * WALK_ANGLE }]
    }))
}));

/**
 * The walk as a body carries it (its `walk`): the walk clip's pelvis turn (and the hip joints' turn back against it,
 * which keeps the legs swinging along the walk), shoulder (torso) turn (and the head's turn back against it, which keeps it facing ahead) and the hips'
 * sideways sway each scaled so their peak is the body's number, their timing kept. A track the clip lacks, or
 * one that never moves, is left alone. Other clips are passed through.
 */
function carried(clips, walk, style) {
    const peak = (keys, at) => Math.max(...keys.map(key => Math.abs(at(key.value))));
    const scaled = (track, at, to, set) => { const top = peak(track.keys, at); return top > 1e-9 && to !== undefined ? { ...track, keys: track.keys.map(key => ({ ...key, value: set(key.value, to / top) })) } : track; };
    return clips.map(clip => clip.clip_id !== walk ? clip : {
        ...clip, tracks: clip.tracks.map(track =>
            track.joint === 'pelvis' && track.channel === 'rotation' ? scaled(track, v => v, style.pelvis_turn, (v, k) => v * k)
            // the hips turn back by the pelvis's turn, so the legs still swing straight along the walk
            : /^hip_[lr]$/.test(track.joint) && track.channel === 'rotation' ? scaled(track, v => v, style.pelvis_turn, (v, k) => v * k)
            : track.joint === 'torso' && track.channel === 'rotation' ? scaled(track, v => v, style.shoulder_turn, (v, k) => v * k)
            // the head turns back by the shoulders' turn, so it keeps looking where it goes
            : track.joint === 'head' && track.channel === 'rotation' ? scaled(track, v => v, style.shoulder_turn, (v, k) => v * k)
            : track.joint === 'pelvis' && track.channel === 'position' ? scaled(track, v => v[1], style.hip_sway, (v, k) => [v[0], v[1] * k])
            : track)
    });
}

/**
 * The walk at one end of its pace (the locomotion's `pace.slow` or `pace.brisk`), made from the walk clip as the body
 * carries it: the arms' forward-and-back swing about its middle times `arms`, the elbows' bend times `elbows`, the
 * pelvis's turn (and the hips' turn back against it) times `hips`, the shoulders' (torso's) turn (and the head's back against it) times `shoulders`, the hips' sideways sway times `sway`, and each leg's stride
 * (the hip's swing about its middle, the knee's bend from its straightest) times `stride`, the foot turned back by
 * what the leg above it turned, so a foot that was flat stays flat. A missing factor is 1; timing is kept.
 */
function paced(walk, clip_id, end, legs) {
    const k = key => end[key] ?? 1, middle = keys => (Math.max(...keys.map(key => key.value)) + Math.min(...keys.map(key => key.value))) / 2;
    const about = (track, at, f) => ({ ...track, keys: track.keys.map(key => ({ ...key, value: at + (key.value - at) * f })) });
    const roles = new Map();
    for (const leg of legs) { roles.set(leg[0], 'hip'); for (const joint of leg.slice(1, -1)) roles.set(joint, 'knee'); roles.set(leg.at(-1), 'foot'); }
    const tracks = walk.tracks.map(track => {
        const { joint, channel } = track, role = roles.get(joint);
        if (channel === 'pitch' && /^shoulder_[lr]$/.test(joint)) return about(track, middle(track.keys), k('arms'));
        if (channel === 'pitch' && /^elbow_[lr]$/.test(joint)) return about(track, 0, k('elbows'));
        if (channel === 'rotation' && (joint === 'pelvis' || role === 'hip')) return about(track, 0, k('hips'));
        if (channel === 'rotation' && (joint === 'torso' || joint === 'head')) return about(track, 0, k('shoulders'));   // the head turning back with them
        if (channel === 'position' && joint === 'pelvis') return { ...track, keys: track.keys.map(key => ({ ...key, value: [key.value[0], key.value[1] * k('sway')] })) };
        if (channel === 'pitch' && role === 'hip') return about(track, middle(track.keys), k('stride'));
        if (channel === 'pitch' && role === 'knee') return about(track, track.keys.reduce((a, key) => Math.abs(key.value) < Math.abs(a) ? key.value : a, Infinity), k('stride'));
        return track;
    });
    // each foot turns back by what its leg above turned, so it meets the ground as it did
    const before = new animationClip(walk), after = new animationClip({ ...walk, tracks }), turned = (pose, leg) => leg.slice(0, -1).reduce((a, joint) => a + (pose[joint]?.pitch ?? 0), 0);
    for (const leg of legs) {
        const i = tracks.findIndex(track => track.joint === leg.at(-1) && track.channel === 'pitch'); if (i < 0) continue;
        tracks[i] = { ...tracks[i], keys: tracks[i].keys.map(key => ({ ...key, value: key.value + turned(before.sample(key.time), leg) - turned(after.sample(key.time), leg) })) };
    }
    return { ...walk, clip_id, tracks };
}

/**
 * The values a body's drawing reads, for a `body` changed by a `build` (both Directory records; the build
 * may be null): each number of the body by its name, a limb's radii as [near, belly, far], the torso's and
 * the pelvis's outlines as curve points (`torso`, `pelvis`), the bust (`bust_x`, `bust_y`, `bust_radius` across and
 * `bust_forward`: 0 when
 * the body has none; a bust is drawn into the torso's outline as two lobes and a notch) and the `cleavage`
 * crease's points. The outlines are classic's: the chest across the front, the
 * shoulder joints, the shoulder blades and a shallow spine; the pelvis widest at the hip bones.
 */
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
    let torso, cleavage = [[0, 0], [0, 0]];
    if (bust) {
        const { x: bx, y: by, radius: rb } = bust, ra = bust.forward ?? rb, meet = by < rb ? -Math.asin(by / rb) : -Math.PI / 2, out = LOBE_OUT;
        const notch = bx + ra * Math.cos(meet);
        const lobe = Array.from({ length: LOBE_STEPS }, (_, i) => { const t = meet + (out - meet) * (i + 1) / LOBE_STEPS; return [bx + ra * Math.cos(t), by + rb * Math.sin(t)]; });
        const end = lobe.at(-1), [fx, fy] = shoulders[0];
        // the side of the chest: a little hollow under the arm on the way to the shoulder
        const side = [[end[0] + (fx - end[0]) * .5, end[1] + (fy - end[1]) * .5 - .35]];
        torso = mirror([notch, 0], [...lobe, ...side, ...shoulders, ...backs], [tb + .35, 0]);
        cleavage = [[notch + .1, 0], [notch - (bust.cleavage ?? rb * .7), 0]].map(p => p.map(v => +v.toFixed(4)));
    } else torso = mirror([tf, 0], [[tf - .9, chest * .55], [tf - 2.6, chest], ...shoulders, ...backs], [tb + .35, 0]);
    const pelvis = mirror([hf, 0], [[hf - .8, hw * .55], [hf - 3.2, hw * .93], [(hf + hb) / 2 - .6, hw], [hb + 2.4, hw * .86], [hb + .25, hw * .42]], [hb + cleft, 0]);
    return { ...C, torso, pelvis, cleavage, bust_x: bust?.x ?? 0, bust_y: bust?.y ?? 0, bust_radius: bust?.radius ?? 0, bust_forward: bust ? bust.forward ?? bust.radius : 0 };
}

export class humanoid {
    #physics; #kit; #arms = new Set(); #directional = false; #stepAxis = null; #stepWeight = 0; #steer = null; #tempo = null; #stance = { clip: null, fade: .2, weight: 0, restep: [], wait: 0 };
    #planted = []; #own; #worn = new Map(); #raised = { reach: new Set(), physical: new Set() }; #lifts = new Set();
    /**
     * `physics` is the world; its data source must hold `template` (the engine registry from
     * `createEngineRegistry()` does). Pass `entity` instead to take over a humanoid restored from a save.
     * Any other fields are the body's packet (position, rotation, name, data…). `body` names its proportions
     * (a `body` resource; the template's `body` asset by default), `build` a `body_build` that changes them
     * (the template's `build` asset by default),
     * and `height` scales it all.
     */
    constructor(physics, { template = 'engine:humanoid', entity = null, height = 1, body = null, build = null, ...packet } = {}) {
        if (!(physics instanceof physicsSystem)) throw new TypeError('A humanoid needs a physics world');
        this.#physics = physics;
        const source = physics.elements.asset_library;
        const assets = entity ? entity.assets : source.resolveTemplate(template).assets ?? {};
        for (const slot of ['skeleton', 'clips', 'locomotion']) if (!assets[slot]) throw new TypeError(`Template ${template} has no ${slot} asset`);
        const skeleton = validateSkeleton(source.getResource(assets.skeleton)), clips = validateClipSet(source.getResource(assets.clips));
        this.#kit = { locomotion: validateLocomotion(source.getResource(assets.locomotion)) };
        if (entity) {
            this.entity = entity; this.rig = physics.rigs.getRig(entity);
            if (!this.rig) throw new TypeError('The restored entity has no rig');
            for (const chain of physics.rigs.getPhysicalChains(entity)) if (chain.chain_id.startsWith('arm_')) this.#arms.add(chain.chain_id.slice(4));
        } else {
            if (!Number.isFinite(height) || height <= 0) throw new TypeError('A humanoid height is a positive number');
            const definition = strip(structuredClone(skeleton)), root = definition.joints.find(joint => joint.parent == null);
            body ??= assets.body ?? null; build ??= assets.build ?? null;
            const shape = body ? source.getResource(body) : null, change = build ? source.getResource(build) : null;
            if (shape && shape.kind !== 'body') throw new TypeError(`${body} is not a body`);
            if (change && change.kind !== 'body_build') throw new TypeError(`${build} is not a body build`);
            if (change && !shape) throw new TypeError('A build changes a body; the humanoid has none');
            const values = shape ? bodyValues(shape, change) : null;
            const [depth, width, head] = [change?.depth ?? 1, change?.width ?? 1, change?.head ?? 1];
            root.scale = (root.scale ?? [1, 1]).map((v, i) => v * height * (i ? width : depth));
            if (values) for (const joint of definition.joints) {
                const across = PLACED[joint.name.replace(/_[lr]$/, '')], s = joint.name.endsWith('_l') ? -1 : 1;
                if (across && /_[lr]$/.test(joint.name)) joint.position = [across === 'shoulder' ? -values.shoulder_back : joint.position?.[0] ?? 0, s * values[across]];
                if (joint.name === 'head' && change) joint.scale = [head / depth, head / width];
            }
            this.entity = physics.elements.createEntity({ ...packet, template });
            if (shape) this.entity.set(BODY, { body, build });
            this.rig = physics.rigs.createRig(this.entity, { definition, clips: shape?.walk ? carried(clips.clips, this.#kit.locomotion.walk, shape.walk) : clips.clips });
            this.rig.play(this.#kit.locomotion.idle, { order: ORDER.base });
        }
        for (const { clip_id } of this.rig.getSnapshot().clips) if (/^arm_up_[lr]$/.test(clip_id)) this.#lifts.add(clip_id);
        // Its walk, measured from its feet at its own size (height, depth), so a planted foot stays where it was put down.
        const { walk, feet } = this.#kit.locomotion;
        if (feet) { const clip = this.rig.getSnapshot().clips.find(clip => clip.clip_id === walk); this.#kit.gait = measureGait(this.rig.definition, clip, { feet }); this.#kit.walk_duration = clip.duration; }
        // Its pace (the locomotion's `pace`): the walk at its slow and brisk ends, each measured, blended in by how fast it goes.
        const pace = this.#kit.locomotion.pace;
        if (pace && this.#kit.gait) {
            const clips = this.rig.getSnapshot().clips, base = clips.find(clip => clip.clip_id === walk);
            this.#kit.paces = {};
            for (const end of ['slow', 'brisk']) if (pace[end]) {
                let clip = clips.find(existing => existing.clip_id === PACE[end]);
                if (!clip) this.rig.addClip(clip = paced(base, PACE[end], pace[end], this.#kit.locomotion.plant.legs));
                this.#kit.paces[end] = { gait: measureGait(this.rig.definition, clip, { feet }), blends: new Map() };
            }
            const layer = this.rig.getSnapshot().layers?.[PACE_LAYER];
            if (layer) this.#tempo = { end: layer.clip_id === PACE.slow ? 'slow' : 'brisk', weight: layer.weight };
        }
        if (entity) {
            for (const arm of this.#arms) this.#raised.physical.add(arm);
            for (const goal of Object.keys(this.rig.getIkGoals())) if (/^reach_[lr]$/.test(goal)) this.#raised.reach.add(goal.slice(6));
        }
        const joints = new Set(this.rig.definition.getJointNames());
        for (const part of this.entity.components) if (part.joint && !joints.has(part.joint)) throw new TypeError(`Component ${part.name} rides a joint the skeleton lacks: ${part.joint}`);
        this.#directional = LEG_TURNS.every(joint => joints.has(joint));
        if (this.#directional) {
            const saved = entity ? this.rig.getSnapshot() : null;
            for (const clip of TURN_CLIPS) if (!saved?.clips.some(existing => existing.clip_id === clip.clip_id)) this.rig.addClip(clip);
            this.#stepAxis = saved?.layers[STEP_AXIS]?.clip_id ?? null;
            this.#stepWeight = saved?.layers[STEP_AXIS]?.weight ?? 0;
        }
        // How it steers (the locomotion's `steer`): its arms swinging out to the side while it steps sideways (the `side_clip`,
        // on the joints that clip moves) and the shoulders and head turned ahead into a turn (`turn_lead_left`/`_right`).
        const steer = this.#kit.locomotion.steer;
        if (steer) {
            const saved = entity ? this.rig.getSnapshot() : null, has = id => saved?.clips.some(clip => clip.clip_id === id);
            const side = steer.side_clip ? this.rig.getSnapshot().clips.find(clip => clip.clip_id === steer.side_clip) : null, lead = Object.entries(steer.lead ?? {}).filter(([joint]) => joints.has(joint));
            if (steer.side_clip && !side) throw new TypeError(`The locomotion's side_clip ${steer.side_clip} is not among the rig's clips`);
            for (const sign of [-1, 1]) if (lead.length && !has(LEAD[sign])) this.rig.addClip({ clip_id: LEAD[sign], duration: 1, tracks: lead.map(([joint, angle]) => ({ joint, channel: 'rotation', keys: [{ time: 0, value: sign * angle }] })) });
            this.#steer = { side: side ? saved?.layers[SIDE]?.weight ?? 0 : null, mask: side ? [...new Set(side.tracks.map(track => track.joint))] : null, lead: lead.length ? (saved?.layers[LEAD_LAYER] ? saved.layers[LEAD_LAYER].weight * (saved.layers[LEAD_LAYER].clip_id === LEAD[-1] ? -1 : 1) : 0) : null, facing: this.entity.rotation };
        }
        // a stance it stood in comes back with its rig's layer
        const kept_stance = entity ? this.rig.getSnapshot().layers?.[STANCE] : null;
        if (kept_stance) Object.assign(this.#stance, { clip: kept_stance.clip_id, weight: kept_stance.weight });
        // Its own body: the template's parts and the look it was made with. A restored body brings both back
        // from its wardrobe property with what it wore, and is dressed again (a save keeps properties, not the
        // parts a garment swapped in), its swinging chains rebuilt where the save lost them.
        const kept = entity ? this.entity.get(WARDROBE) : null;
        this.#own = { parts: source.resolveTemplate(this.entity.template_id).components ?? [], look: structuredClone(kept?.look ?? this.entity.get('look') ?? {}) };
        if (!entity && this.entity.get(BODY)) {
            const { body: id, build: by } = this.entity.get(BODY);
            this.#own.look.values = { ...bodyValues(source.getResource(id), by ? source.getResource(by) : null), ...(this.#own.look.values ?? {}) };
            this.#dress({ parts: false });   // nothing worn yet: its parts are the template's
        }
        if (kept) {
            for (const worn of kept.worn) { this.#garment(worn.garment); this.#worn.set(worn.slot, structuredClone(worn)); }
            this.#dress();
            for (const { garment } of this.#worn.values()) this.#hang(this.#garment(garment));
        }
    }

    /**
     * Steers the distance-driven walk toward actual movement, independently of where the torso faces, and
     * holds each planted foot where it came down (the locomotion's `plant`).
     */
    updateState() { const feet = this.#freeFeet(); this.#walk(); this.#standing(); this.#steering(); this.#plant(feet); return this; }

    /**
     * Stands in `clip` (a clip over the pelvis and legs: where the feet stand, how the hips turn, the knees bend)
     * while it stands still: fading in over `fade` seconds once it stops, and out as it walks. Its feet step
     * into it one at a time (and back out, given null), as they step round a turn.
     */
    stand(clip, { fade = .2 } = {}) {
        const stance = this.#stance;
        if (clip === stance.clip) return this;   // (called each step with the same stance, it costs nothing)
        if (clip !== null && !this.rig.getSnapshot().clips.some(known => known.clip_id === clip)) throw new TypeError(`Unknown stance clip ${clip}`);
        if (!(fade > 0)) throw new TypeError('A stance fades in over a positive number of seconds');
        stance.clip = clip; stance.fade = fade; stance.restep = [0, 1]; stance.wait = fade;
        return this;
    }
    /** The stance clip it stands in when still, or null. */
    get stance() { return this.#stance.clip; }

    #standing() {
        const stance = this.#stance, now = this.rig.getClock(STANCE), [vx, vy] = this.entity.linear_velocity;
        const still = Math.hypot(vx, vy) <= this.#kit.locomotion.moving_speed, want = stance.clip && still ? 1 : 0;
        const was = stance.weight, dt = this.#physics.config.fixed_step;
        stance.wait = Math.max(0, stance.wait - dt);
        if (!now && !want) return;
        stance.weight = Math.max(0, Math.min(1, was + Math.sign(want - was) * dt / stance.fade));
        if (want && was === 0) { stance.restep = [0, 1]; stance.wait = stance.fade; }   // stopping: the feet step into it once it has faded in
        if (stance.weight <= 0) { if (now) this.rig.stop(STANCE); if (!stance.clip) stance.restep = [0, 1]; return; }
        const clip = stance.clip ?? now.clip_id;
        if (now?.clip_id !== clip) {
            const track = this.rig.getSnapshot().clips.find(known => known.clip_id === clip).tracks;
            this.rig.play(clip, { layer: STANCE, mask: [...new Set(track.map(t => t.joint))], weight: stance.weight, fade: now ? stance.fade : 0, order: ORDER.stance });
        } else if (stance.weight !== was) this.rig.setLayerWeight(STANCE, stance.weight);
    }

    /** The clip it walks in (its locomotion's `walk`): while the base layer plays it, it walks, and the layer's clock is its steps. */
    get walk_clip() { return this.#kit.locomotion.walk; }

    /** How fast (rad/s) it turns round toward the way it walks (its locomotion's `steer.turn_speed`), for `setMovement`'s `turn_speed`; undefined turns at once. */
    get turn_speed() { return this.#kit.locomotion.steer?.turn_speed; }

    #walk() {
        const { idle, walk, moving_speed } = this.#kit.locomotion, [vx, vy] = this.entity.linear_velocity;
        const speed = Math.hypot(vx, vy), moving = speed > moving_speed;
        this.#tempo = moving ? this.#tempoAt(speed) : null;
        if (moving) { this.rig.play(walk, { fade: .15, order: ORDER.base, ...this.#pace() }); this.#paced(); }
        else { this.rig.play(idle, { fade: .25, order: ORDER.base }); if (this.rig.getClock(PACE_LAYER)) this.rig.stop(PACE_LAYER); }
        if (!this.#directional) return this;
        if (moving) {
            const direction = Math.atan2(vy, vx) - this.entity.rotation;
            const angle = Math.atan2(Math.sin(direction), Math.cos(direction));
            const clip = TURN_CLIPS[angle < 0 ? 0 : 1].clip_id;
            const weight = Math.abs(angle) / WALK_ANGLE;
            if (weight < 1e-5) {
                if (this.#stepAxis) this.rig.stop(STEP_AXIS);
                this.#stepAxis = null;
                this.#stepWeight = 0;
                return this;
            }
            if (clip !== this.#stepAxis) {
                this.rig.play(clip, { layer: STEP_AXIS, additive: true, weight, order: ORDER.step });
                this.#stepAxis = clip;
            } else this.rig.setLayerWeight(STEP_AXIS, weight);
            this.#stepWeight = weight;
        } else if (this.#stepAxis) {
            this.#stepWeight = Math.max(0, this.#stepWeight - this.#physics.config.fixed_step / .25);
            if (this.#stepWeight > 0) this.rig.setLayerWeight(STEP_AXIS, this.#stepWeight);
            else { this.rig.stop(STEP_AXIS); this.#stepAxis = null; }
        }
        return this;
    }

    /**
     * Stepping sideways the arms swing out to the side: the side clip (on its own layer, kept in step with the walk by
     * the same distance clock) takes over the arms by `side_arms` times how far sideways it moves (none walking forward or back). Turning, the shoulders and head
     * lead: the lead layer turns them toward the turn by how fast it turns, against `turn_speed`. Both ease over `ease` seconds.
     */
    /**
     * The walk's distance clock: a measured gait (grown with the person: its entity's scale lengthens every bone), or the locomotion's stride.
     * At a pace the gait is the walk's and its pace end's, blended as the clips are (the curve by 1/32 steps, kept once made).
     */
    #pace() {
        const gait = this.#kit.gait; if (!gait) return { distance_per_cycle: this.#kit.locomotion.stride };
        const scale = this.entity.world_scale?.[0] ?? 1, tempo = this.#tempo;
        if (!tempo || tempo.weight <= 0) return { distance_per_cycle: gait.distance * scale, distance_curve: gait.curve };
        const end = this.#kit.paces[tempo.end], step = Math.round(tempo.weight * PACE_STEPS), w = tempo.weight;
        let curve = end.blends.get(step);
        if (!curve) end.blends.set(step, curve = readGaitCurve(gait.curve.map((v, i) => i === 0 || i === gait.curve.length - 1 ? v : v + (end.gait.curve[i] - v) * step / PACE_STEPS)));
        return { distance_per_cycle: (gait.distance + (end.gait.distance - gait.distance) * w) * scale, distance_curve: curve };
    }

    /** How far toward its slow or brisk end it walks at `speed` px/s (by its size: a taller person's walk is the same at a speed grown with it), or null without a pace. */
    #tempoAt(speed) {
        const pace = this.#kit.locomotion.pace; if (!pace || !this.#kit.paces) return null;
        const s = speed / (this.entity.world_scale?.[0] ?? 1), end = s < pace.speed ? 'slow' : 'brisk', at = pace[end];
        if (!at) return { end, weight: 0 };
        return { end, weight: Math.min(1, Math.max(0, (s - pace.speed) / (at.speed - pace.speed))) };
    }

    /** Plays the pace end it walks toward over the walk, by how far toward it, on the walk's clock (started where the walk is in its cycle). */
    #paced() {
        const tempo = this.#tempo; if (!tempo) return;
        const clip = PACE[tempo.end], now = this.rig.getClock(PACE_LAYER), base = this.rig.getClock();
        if (now?.clip_id !== clip) {
            this.rig.play(clip, { layer: PACE_LAYER, weight: tempo.weight, fade: now ? 0 : .15, order: ORDER.pace, ...this.#pace() });
            this.rig.seek(base.time % this.#kit.walk_duration, { layer: PACE_LAYER });
        } else { this.rig.play(clip, { layer: PACE_LAYER, order: ORDER.pace, ...this.#pace() }); this.rig.setLayerWeight(PACE_LAYER, tempo.weight); }
    }

    #steering() {
        const steer = this.#kit.locomotion.steer, state = this.#steer; if (!steer || !state) return;
        const dt = this.#physics.config.fixed_step, k = 1 - Math.exp(-dt / (steer.ease ?? .12)), [vx, vy] = this.entity.linear_velocity;
        const moving = Math.hypot(vx, vy) > this.#kit.locomotion.moving_speed, rotation = this.entity.rotation;
        const rate = Math.atan2(Math.sin(rotation - state.facing), Math.cos(rotation - state.facing)) / dt; state.facing = rotation;
        if (state.side !== null) {
            const side = moving ? Math.abs(Math.sin(Math.atan2(vy, vx) - rotation)) : 0, was = state.side, base = this.rig.getClock();
            state.side += ((steer.side_arms ?? 0) * side - state.side) * k;
            if (state.side > 1e-3 && base?.clip_id === this.#kit.locomotion.walk) {
                if (was <= 1e-3) { this.rig.play(steer.side_clip, { layer: SIDE, mask: state.mask, weight: state.side, order: ORDER.side, ...this.#pace() }); this.rig.seek(base.time % this.#kit.walk_duration, { layer: SIDE }); }
                else { this.rig.play(steer.side_clip, { layer: SIDE, mask: state.mask, order: ORDER.side, ...this.#pace() }); this.rig.setLayerWeight(SIDE, state.side); }   // kept on the walk's clock as the pace changes it
            } else if (was > 1e-3) { this.rig.stop(SIDE); state.side = 0; }
        }
        if (state.lead !== null) {
            const want = steer.turn_speed ? Math.max(-1, Math.min(1, rate / steer.turn_speed)) : 0, was = state.lead;
            state.lead += (want - state.lead) * k;
            const on = Math.abs(state.lead) > 1e-3, clip = LEAD[state.lead < 0 ? -1 : 1];
            if (on) { if (Math.abs(was) <= 1e-3 || Math.sign(was) !== Math.sign(state.lead)) this.rig.play(clip, { layer: LEAD_LAYER, additive: true, weight: Math.abs(state.lead), order: ORDER.lead }); else this.rig.setLayerWeight(LEAD_LAYER, Math.abs(state.lead)); }
            else if (Math.abs(was) > 1e-3) { this.rig.stop(LEAD_LAYER); state.lead = 0; }
        }
    }

    /**
     * A foot on the ground stays where it came down. Walking, the measured gait says which foot is planted at
     * each moment; standing, both are, until the body has turned (`step_turn`) or moved (`step_reach`) so far
     * over one that it steps: its hold fades over `step_time` and the foot swings back under the body, one
     * foot at a time. Each hold is a `plant` IK goal on the leg at the foot's world spot, so the leg turns and
     * tips to reach it, and a foot that lifts fades its hold over `lift_time`.
     */
    /** Where the free feet stand now (world and rig), read first in a step, from the pose the last step left, so no change this step poses the rig twice. */
    #freeFeet() {
        const plant = this.#kit.locomotion.plant; if (!plant || !this.#kit.gait) return null;
        const root = { position: [...this.entity.position], rotation: this.entity.rotation, ...(this.entity.world_scale ? { scale: [this.entity.world_scale[0], this.entity.world_scale[1]] } : {}) };
        return plant.legs.map((leg, i) => (this.#planted[i]?.mode ?? 'free') === 'free' ? { world: [...this.rig.getJoint(leg.at(-1), { root }).position], rig: [...this.rig.getJoint(leg.at(-1)).position] } : null);
    }

    #plant(at) {
        const plant = this.#kit.locomotion.plant, gait = this.#kit.gait;
        if (!plant || !gait || !at) return;
        const { legs, step_reach = 4, step_turn = .4, step_time = .22, lift_time = .1 } = plant, dt = this.#physics.config.fixed_step;
        const base = this.rig.getClock(), walking = base?.clip_id === this.#kit.locomotion.walk;
        const stance = walking ? gaitStance(gait, base.time / this.#kit.walk_duration) : -1;
        const rotation = this.entity.rotation, feet = legs.map((leg, i) => (this.#planted[i] ??= { goal: 'plant_' + leg.at(-1), mode: 'free', weight: 0 }));
        legs.forEach((leg, i) => {
            const foot = feet[i];
            let wants = walking ? stance === i : true;
            if (!walking && foot.mode === 'held') {
                // standing: has the body turned or moved too far over this foot? Then it steps, unless the other is stepping
                const [x, y] = this.#toRig(foot.target), off = Math.hypot(x - foot.spot[0], y - foot.spot[1]);
                const turned = Math.abs(Math.atan2(Math.sin(rotation - foot.rotation), Math.cos(rotation - foot.rotation)));
                const calm = !this.#planted.some(other => other !== foot && other.mode === 'lifting');
                if ((off > step_reach || turned > step_turn) && calm) wants = false;
                // a new stance, once faded in: the feet step into it, the first in the queue first
                else if (calm && !this.#stance.wait && this.#stance.restep[0] === i) { wants = false; this.#stance.restep.shift(); }
            }
            if (wants && foot.mode === 'free') {
                foot.target = at[i].world; foot.spot = at[i].rig; foot.rotation = rotation; foot.mode = 'held'; foot.weight = 1;
                this.rig.setIkGoal(foot.goal, { solver: 'plant', joints: leg, target: foot.target, space: 'world', max_angle: .6, iterations: 4, tolerance: .02 });
            } else if (!wants && foot.mode === 'held') { foot.mode = 'lifting'; foot.fade = walking ? lift_time : step_time; }
            if (foot.mode === 'lifting') {
                foot.weight -= dt / foot.fade;
                if (foot.weight <= 0) { this.rig.removeIkGoal(foot.goal); foot.mode = 'free'; foot.weight = 0; }
                else this.rig.moveIkGoal(foot.goal, foot.target, { weight: foot.weight });
            }
        });
    }

    /** A world point in this rig's own space. */
    #toRig([x, y]) {
        const [px, py] = this.entity.position, r = this.entity.rotation, s = this.entity.world_scale ?? [1, 1], dx = x - px, dy = y - py;
        return [(dx * Math.cos(r) + dy * Math.sin(r)) / s[0], (-dx * Math.sin(r) + dy * Math.cos(r)) / s[1]];
    }

    /** Puts a hand on a world point with two-bone IK, elbow outward. `weight` blends it in. */
    reachFor(hand, target, { weight = 1 } = {}) {
        side(hand); this.#raise(hand, 'reach', true); this.rig.setIkGoal('reach_' + hand, { solver: 'two_bone', joints: ['shoulder_' + hand, 'elbow_' + hand, 'hand_' + hand], target, space: 'world', weight, bend: hand === 'l' ? 1 : -1 });
        return this;
    }
    release(hand) { side(hand); this.rig.removeIkGoal('reach_' + hand); this.#raise(hand, 'reach', false); return this; }
    // An arm at rest hangs at the side, foreshortened to almost nothing from above; to reach, or to swing
    // as a physical arm, it is lifted first by its clip set's `arm_up_<side>` (when it has one).
    #raise(arm, why, on) {
        const layer = 'arm_up_' + arm, was = this.#raised.reach.has(arm) || this.#raised.physical.has(arm);
        this.#raised[why][on ? 'add' : 'delete'](arm);
        const now = this.#raised.reach.has(arm) || this.#raised.physical.has(arm);
        if (now === was || !this.#lifts.has(layer)) return;
        if (now) this.rig.play(layer, { layer }); else this.rig.stop(layer);
    }
    /** Turns the head toward a world point, at most `max_angle` from where the clip holds it. */
    lookAt(target, { max_angle = 1.2, weight = 1 } = {}) { this.rig.setIkGoal('look', { solver: 'look_at', joints: ['head'], target, space: 'world', max_angle, weight }); return this; }
    stopLooking() { this.rig.removeIkGoal('look'); return this; }

    /**
     * Makes an arm physical: upper arm and forearm become hinged bodies that follow the pose but
     * swing, trail and take hits. `follow_torque` 0 is a limp arm.
     */
    setPhysicalArm(arm, on, { follow_rate = 20, follow_torque = 1e5, mass = 1 } = {}) {
        side(arm); const id = 'arm_' + arm;
        if (on && !this.#arms.has(arm)) { this.#raise(arm, 'physical', true); this.#physics.rigs.createPhysicalChain(this.entity, { chain_id: id, joints: ['shoulder_' + arm, 'elbow_' + arm, 'hand_' + arm], radius: 2.5, mass, follow_rate, follow_torque }); this.#arms.add(arm); }
        else if (!on && this.#arms.has(arm)) { this.#physics.rigs.removePhysicalChain(this.entity, id); this.#arms.delete(arm); this.#raise(arm, 'physical', false); }
        return this;
    }
    get physical_arms() { return [...this.#arms]; }

    /**
     * Puts on a garment by its resource id. It fills its own slot, taking off what was there; its parts
     * stand in for the body's parts of the same names, and `values` colour it over the garment's defaults.
     * A garment with a chain swings it; one with a cloth trails it, the cloth's anchors moving with the body.
     */
    wear(garment, { values = {} } = {}) {
        const record = this.#garment(garment);
        if (values === null || typeof values !== 'object' || Array.isArray(values) || Object.values(values).some(v => typeof v !== 'string')) throw new TypeError('Garment values are { name: colour }');
        if (this.#worn.has(record.slot)) this.takeOff(record.slot);
        this.#worn.set(record.slot, { slot: record.slot, garment, values: { ...values } });
        this.#dress(); this.#hang(record);
        return this;
    }
    /** Takes off whatever fills `slot`; the body's own parts come back where the garment stood in for them. */
    takeOff(slot) {
        const worn = this.#worn.get(slot);
        if (!worn) return this;
        const { chain, cloth } = this.#garment(worn.garment);
        if (chain) this.#physics.rigs.removePhysicalChain(this.entity, chain.chain_id);
        const mesh = cloth ? this.#physics.findCloth(this.entity, cloth.name) : null;
        if (mesh !== null) this.#physics.removeCloth(mesh);
        this.#worn.delete(slot); this.#dress();
        return this;
    }
    /** Its body and build: { body, build } (resource ids; build null), or null when it has none. */
    get body() { const kept = this.entity.get(BODY); return kept ? { ...kept } : null; }
    /** What it wears: { slot: garment id }, in the order it put them on. */
    get wearing() { return Object.fromEntries([...this.#worn.values()].map(({ slot, garment }) => [slot, garment])); }
    /** Sets values of its own look (`skin`, `hair` …), under whatever it wears. */
    setLook(values) {
        if (values === null || typeof values !== 'object' || Array.isArray(values)) throw new TypeError('Look values are { name: value }');
        this.#own.look = { ...this.#own.look, values: { ...(this.#own.look.values ?? {}), ...values } };
        this.#dress();
        return this;
    }

    #garment(id) {
        const record = this.#physics.elements.asset_library.getResource(id);
        if (record.kind !== 'garment') throw new TypeError(`${id} is not a garment`);
        const joints = this.rig.definition.getJointNames();
        for (const part of record.components) if (!joints.includes(part.joint)) throw new TypeError(`Garment ${id}: ${part.name} rides a joint the skeleton lacks: ${part.joint}`);
        for (const joint of record.chain?.joints ?? []) if (!joints.includes(joint)) throw new TypeError(`Garment ${id}: its chain needs joint ${joint}`);
        return record;
    }
    // Its parts and look: its own, then each garment over them in the order it was put on.
    #dress({ parts: rebuild = true } = {}) {
        const parts = new Map(this.#own.parts.map(part => [part.name, part])), values = { ...(this.#own.look.values ?? {}) };
        for (const { garment, values: own } of this.#worn.values()) {
            const record = this.#physics.elements.asset_library.getResource(garment);
            for (const part of record.components) parts.set(part.name, part);
            Object.assign(values, record.values, own);
        }
        if (rebuild) this.entity.set('components', readComponents(structuredClone([...parts.values()])));
        this.entity.set('look', { ...this.#own.look, values });
        this.entity.set(WARDROBE, { look: structuredClone(this.#own.look), worn: structuredClone([...this.#worn.values()]) });
    }
    #hang({ chain, cloth }) {
        if (chain && !this.#physics.rigs.getPhysicalChains(this.entity).some(current => current.chain_id === chain.chain_id)) this.#physics.rigs.createPhysicalChain(this.entity, structuredClone(chain));
        // A cloth's points are px at height 1 around the body: at its rig's scale (height, depth, width) they lie round this one.
        if (cloth && this.#physics.findCloth(this.entity, cloth.name) === null) {
            const [sx, sy] = this.rig.definition.toJSON().joints.find(joint => joint.parent == null).scale ?? [1, 1];
            this.#physics.createCloth({ ...structuredClone(cloth), points: cloth.points.map(([x, y]) => [x * sx, y * sy]), owner: this.entity });
        }
    }

    /** Removes the body, which removes its rig, IK goals and physical arms. */
    remove() { this.entity.destroy(); }
}
