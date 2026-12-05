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
import { physicsSystem, gaitStance } from '../../basement/physics/index.mjs';
import { validateSkeleton, validateClipSet, validateLocomotion } from '../../directory/index.mjs';
import * as bodywork from './body.mjs';
import * as reach from './reach.mjs';
import * as walking from './walk.mjs';

export { bodyValues } from './body.mjs';

const strip = ({ kind, ...data }) => data;
const STEP_AXIS = 'step_axis', WALK_ANGLE = Math.PI;
const SIDE = 'side_arms', LEAD = { [-1]: 'turn_lead_left', 1: 'turn_lead_right' }, LEAD_LAYER = 'turn_lead';
const STANCE = 'stance';   // the layer a stance plays on
// Its own layers blend in this order, all before any layer a game plays over it (order 0: a weapon's hold, a strike)
// however often one stops and starts again: the walk, its pace, the stance, the side step (arms out, hips square), the stride's
// turn, the shoulders' lead.
const ORDER = Object.freeze({ base: -60, pace: -50, stance: -40, side: -35, step: -30, lead: -10 });
const LEG_TURNS = ['hip_l', 'hip_r', 'foot_l', 'foot_r'];
// Turn the two gait planes toward the motion. The shoes counter-turn to keep facing with the body.
const TURN_CLIPS = [-1, 1].map(sign => ({
    clip_id: sign < 0 ? 'step_axis_left' : 'step_axis_right', duration: 1,
    tracks: LEG_TURNS.map(joint => ({
        joint, channel: 'rotation',
        keys: [{ time: 0, value: (joint.startsWith('hip') ? sign : -sign) * WALK_ANGLE }]
    }))
}));



export class humanoid {
    // what its parts share: the world, its entity and rig; its own parts and look, and what it wears; its physical arms, the arms lifted and its lift clips
    #s = { physics: null, entity: null, rig: null, own: null, worn: new Map(), arms: new Set(), raised: { reach: new Set(), physical: new Set() }, lifts: new Set(), kit: null, tempo: null, clock: null, order: ORDER };
    #physics; #kit; #directional = false; #stepAxis = null; #stepWeight = 0; #steer = null; #stance = { clip: null, fade: .2, weight: 0, restep: [], wait: 0 };
    #planted = [];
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
        this.#kit = this.#s.kit = { locomotion: validateLocomotion(source.getResource(assets.locomotion)) };
        if (entity) {
            this.entity = entity; this.rig = physics.rigs.getRig(entity);
            if (!this.rig) throw new TypeError('The restored entity has no rig');
        } else {
            if (!Number.isFinite(height) || height <= 0) throw new TypeError('A humanoid height is a positive number');
            const definition = strip(structuredClone(skeleton));
            body ??= assets.body ?? null; build ??= assets.build ?? null;
            const shape = body ? source.getResource(body) : null, change = build ? source.getResource(build) : null;
            if (shape && shape.kind !== 'body') throw new TypeError(`${body} is not a body`);
            if (change && change.kind !== 'body_build') throw new TypeError(`${build} is not a body build`);
            if (change && !shape) throw new TypeError('A build changes a body; the humanoid has none');
            bodywork.shapeSkeleton(definition, shape ? bodywork.bodyValues(shape, change) : null, change, height);
            this.entity = physics.elements.createEntity({ ...packet, template });
            if (shape) this.entity.set(bodywork.BODY, { body, build });
            this.rig = physics.rigs.createRig(this.entity, { definition, clips: shape?.walk ? walking.carried(clips.clips, this.#kit.locomotion.walk, shape.walk) : clips.clips });
            this.rig.play(this.#kit.locomotion.idle, { order: ORDER.base });
        }
        Object.assign(this.#s, { physics, entity: this.entity, rig: this.rig });
        reach.findArms(this.#s, Boolean(entity));
        walking.measureWalk(this.#s);   // its walk, measured from its feet, and its pace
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
        // its own body and what it wears (a restored body is dressed again)
        bodywork.dressOwn(this.#s, Boolean(entity));
    }

    /**
     * Steers the distance-driven walk toward actual movement, independently of where the torso faces, and
     * holds each planted foot where it came down (the locomotion's `plant`).
     */
    updateState() { const feet = this.#freeFeet(); this.#stride(walking.walk(this.#s)); this.#standing(); this.#steering(); this.#plant(feet); return this; }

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

    // the stride turned toward the way it moves
    #stride(moving) {
        const [vx, vy] = this.entity.linear_velocity;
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
    #steering() {
        const steer = this.#kit.locomotion.steer, state = this.#steer; if (!steer || !state) return;
        const dt = this.#physics.config.fixed_step, k = 1 - Math.exp(-dt / (steer.ease ?? .12)), [vx, vy] = this.entity.linear_velocity;
        const moving = Math.hypot(vx, vy) > this.#kit.locomotion.moving_speed, rotation = this.entity.rotation;
        const rate = Math.atan2(Math.sin(rotation - state.facing), Math.cos(rotation - state.facing)) / dt; state.facing = rotation;
        if (state.side !== null) {
            const side = moving ? Math.abs(Math.sin(Math.atan2(vy, vx) - rotation)) : 0, was = state.side, base = this.rig.getClock();
            state.side += ((steer.side_arms ?? 0) * side - state.side) * k;
            if (state.side > 1e-3 && base?.clip_id === this.#kit.locomotion.walk) {
                if (was <= 1e-3) { this.rig.play(steer.side_clip, { layer: SIDE, mask: state.mask, weight: state.side, order: ORDER.side, ...this.#s.clock }); this.rig.seek(base.time % this.#kit.walk_duration, { layer: SIDE }); }
                else { this.rig.play(steer.side_clip, { layer: SIDE, mask: state.mask, order: ORDER.side, ...this.#s.clock }); this.rig.setLayerWeight(SIDE, state.side); }   // kept on the walk's clock as the pace changes it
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
    reachFor(hand, target, { weight = 1 } = {}) { reach.reachFor(this.#s, hand, target, weight); return this; }
    release(hand) { reach.release(this.#s, hand); return this; }
    /** Turns the head toward a world point, at most `max_angle` from where the clip holds it. */
    lookAt(target, { max_angle = 1.2, weight = 1 } = {}) { reach.lookAt(this.#s, target, max_angle, weight); return this; }
    stopLooking() { reach.stopLooking(this.#s); return this; }

    /**
     * Makes an arm physical: upper arm and forearm become hinged bodies that follow the pose but
     * swing, trail and take hits. `follow_torque` 0 is a limp arm.
     */
    setPhysicalArm(arm, on, { follow_rate = 20, follow_torque = 1e5, mass = 1 } = {}) { reach.setPhysicalArm(this.#s, arm, on, { follow_rate, follow_torque, mass }); return this; }
    get physical_arms() { return [...this.#s.arms]; }

    /**
     * Puts on a garment by its resource id. It fills its own slot, taking off what was there; its parts
     * stand in for the body's parts of the same names, and `values` colour it over the garment's defaults.
     * A garment with a chain swings it; one with a cloth trails it, the cloth's anchors moving with the body.
     */
    wear(garment, { values = {} } = {}) { bodywork.wear(this.#s, garment, values); return this; }
    /** Takes off whatever fills `slot`; the body's own parts come back where the garment stood in for them. */
    takeOff(slot) { bodywork.takeOff(this.#s, slot); return this; }
    /** Its body and build: { body, build } (resource ids; build null), or null when it has none. */
    get body() { const kept = this.entity.get(bodywork.BODY); return kept ? { ...kept } : null; }
    /** What it wears: { slot: garment id }, in the order it put them on. */
    get wearing() { return Object.fromEntries([...this.#s.worn.values()].map(({ slot, garment }) => [slot, garment])); }
    /** Sets values of its own look (`skin`, `hair` …), under whatever it wears. */
    setLook(values) { bodywork.setLook(this.#s, values); return this; }

    /** Removes the body, which removes its rig, IK goals and physical arms. */
    remove() { this.entity.destroy(); }
}
