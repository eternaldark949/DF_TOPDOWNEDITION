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
import { physicsSystem } from '../../basement/physics/index.mjs';
import { validateSkeleton, validateClipSet, validateLocomotion } from '../../directory/index.mjs';
import * as bodywork from './body.mjs';
import * as reach from './reach.mjs';
import * as walking from './walk.mjs';
import * as steering from './steer.mjs';
import * as feet from './feet.mjs';
import * as acts from './perform.mjs';

export { bodyValues } from './body.mjs';

const strip = ({ kind, ...data }) => data;
// Its own layers blend in this order, all before any layer a game plays over it (order 0: a weapon's hold, a strike)
// however often one stops and starts again: the walk, its pace, its run, the stance, the side step (arms out, hips square), the stride's
// turn, the shoulders' lead, and a performance over them all (a dance: still under a game's own layers).
const ORDER = Object.freeze({ base: -60, pace: -50, run: -45, stance: -40, side: -35, step: -30, lead: -10, perform: -5 });

export class humanoid {
    // What its parts share, handed to each (the parts never call each other): the world, its entity and rig, the layer
    // order; its own parts and look and what it wears (body); its physical arms, the arms lifted and its lift clips
    // (reach); its locomotion kit, pace and the walk's distance clock this step (walk); its stride turn and steering
    // (steer); its stance and planted feet (feet).
    #s = {
        physics: null, entity: null, rig: null, order: ORDER,
        own: null, worn: new Map(), bare: new Set(),
        arms: new Set(), raised: { reach: new Set(), physical: new Set() }, lifts: new Set(),
        kit: null, tempo: null, clock: null,
        directional: false, stepAxis: null, stepWeight: 0, steer: null,
        stance: { clip: null, fade: .2, weight: 0, restep: [], wait: 0 }, planted: [],
        perform: { clip: null, speed: 1, weight: 0, out: 0 }
    };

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
        const source = physics.elements.asset_library;
        const assets = entity ? entity.assets : source.resolveTemplate(template).assets ?? {};
        for (const slot of ['skeleton', 'clips', 'locomotion']) if (!assets[slot]) throw new TypeError(`Template ${template} has no ${slot} asset`);
        const skeleton = validateSkeleton(source.getResource(assets.skeleton)), clips = validateClipSet(source.getResource(assets.clips));
        this.#s.kit = { locomotion: validateLocomotion(source.getResource(assets.locomotion)) };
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
            this.rig = physics.rigs.createRig(this.entity, { definition, clips: shape?.walk ? walking.carried(clips.clips, this.#s.kit.locomotion.walk, shape.walk) : clips.clips });
            this.rig.play(this.#s.kit.locomotion.idle, { order: ORDER.base });
        }
        Object.assign(this.#s, { physics, entity: this.entity, rig: this.rig });
        reach.findArms(this.#s, Boolean(entity));
        walking.measureWalk(this.#s);   // its walk, measured from its feet, and its pace
        const joints = new Set(this.rig.definition.getJointNames());
        for (const part of this.entity.components) if (part.joint && !joints.has(part.joint)) throw new TypeError(`Component ${part.name} rides a joint the skeleton lacks: ${part.joint}`);
        steering.setupSteer(this.#s, Boolean(entity), joints);   // its stride turn, and how it steers
        if (entity) feet.keepStance(this.#s);   // a stance it stood in comes back with its rig's layer
        // its own body and what it wears (a restored body is dressed again)
        bodywork.dressOwn(this.#s, Boolean(entity));
    }

    /**
     * Steers the distance-driven walk toward actual movement, independently of where the torso faces, and
     * holds each planted foot where it came down (the locomotion's `plant`). While its rig rests out of sight
     * (`physics.rigs.setView`) it does none of this: its feet let go, and plant again where they are once it is back.
     */
    updateState() {
        const s = this.#s;
        if (s.bare.size) bodywork.rehang(s);
        // Out of sight its rig rests (the physics rigs' view): nothing here would be seen, so its feet let go and it waits.
        if (s.physics.rigs.isResting(s.entity)) { feet.letGo(s); return this; }
        // Far off (its rig plain: past the rigs' detail radius) it walks on, its clips steered and paced, but its feet do not
        // plant: a figure that small is not seen to slide, and planting would work its pose out every step.
        if (s.physics.rigs.isPlain(s.entity)) { feet.letGo(s); steering.stride(s, walking.walk(s)); feet.standing(s); steering.steer(s); return this; }
        // A performance frees the feet (its clip moves the legs); they plant again where they are once it has faded out.
        const dancing = acts.performing(s);
        if (dancing) feet.letGo(s);
        const free = dancing ? null : feet.freeFeet(s);
        steering.stride(s, walking.walk(s)); feet.standing(s); steering.steer(s); feet.plant(s, free);
        return this;
    }

    /**
     * Stands in `clip` (a clip over the pelvis and legs: where the feet stand, how the hips turn, the knees bend)
     * while it stands still: fading in over `fade` seconds once it stops, and out as it walks. Its feet step
     * into it one at a time (and back out, given null), as they step round a turn.
     */
    stand(clip, { fade = .2 } = {}) { feet.stand(this.#s, clip, fade); return this; }
    /** Release walking contacts before an external pose takes control of the legs. */
    releaseFeet() { feet.letGo(this.#s); return this; }
    /** The stance clip it stands in when still, or null. */
    get stance() { return this.#s.stance.clip; }

    /**
     * Plays `clip` (one of its rig's clips) over its own layers on a `perform` layer: a dance, an emote, a gesture.
     * It fades in from the pose it is in over `fade` s, and its feet let go while it plays, so the clip moves the legs
     * (and the `root` joint turns or bobs it all, a spin on the spot). Called again with the clip it plays, it carries on;
     * `time` (seconds into the clip, counting every loop) puts its clock there, so a caller can keep it on a beat.
     */
    perform(clip, { fade = .25, speed = 1, time = null } = {}) { acts.perform(this.#s, clip, { fade, speed, time }); return this; }
    /** Fades the performance out over `fade` s; its feet plant again where they are once it has gone. */
    stopPerforming({ fade = .3 } = {}) { acts.stopPerforming(this.#s, fade); return this; }
    /** The clip it performs (also while it fades out), or null. */
    get performance() { return this.#s.perform.clip; }

    /** The clip it walks in (its locomotion's `walk`): while the base layer plays it, it walks, and the layer's clock is its steps. */
    get walk_clip() { return this.#s.kit.locomotion.walk; }

    /** How fast (rad/s) it turns round toward the way it walks (its locomotion's `steer.turn_speed`), for `setMovement`'s `turn_speed`; undefined turns at once. */
    get turn_speed() { return this.#s.kit.locomotion.steer?.turn_speed; }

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
    /** Lays the cloth of what fills `slot` (hair, a train) out afresh as it hangs at rest: after a spin that knots it, or a jump that turns its wearer round. In place at once, or by the next `updateState` if the world is mid-change. */
    layCloth(slot) { bodywork.layCloth(this.#s, slot); return this; }
    /** Its body and build: { body, build } (resource ids; build null), or null when it has none. */
    get body() { const kept = this.entity.get(bodywork.BODY); return kept ? { ...kept } : null; }
    /** What it wears: { slot: garment id }, in the order it put them on. */
    get wearing() { return Object.fromEntries([...this.#s.worn.values()].map(({ slot, garment }) => [slot, garment])); }
    /** Sets values of its own look (`skin`, `hair` …), under whatever it wears. */
    setLook(values) { bodywork.setLook(this.#s, values); return this; }

    /** Removes the body, which removes its rig, IK goals and physical arms. */
    remove() { this.entity.destroy(); }
}
