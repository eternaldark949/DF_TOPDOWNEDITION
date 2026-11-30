// ===== LV3 PENTHOUSE =====
// THE PROCEDURAL HUMANOID: a person made only of engine parts. A character body, a rig on it, the
// Directory's skeleton, clips and locomotion, and Basement IK and physical chains. Its body is made of
// components on the rig's joints (feet, arms, hands, torso, head, hair), each layer at its own height,
// so the render system draws it like any other entity and its collision reaches as tall as it stands.
// It stands, walks when its body moves, reaches, looks and can go limp in the arms. It wears garments (the
// Directory's `garment` resources): each brings body parts that stand in for its own, and colours them.
// It is stepped by whoever owns it (`updateState()`), and never steps a world.
import { physicsSystem, readComponents } from '../../basement/physics/index.mjs';
import { validateSkeleton, validateClipSet, validateLocomotion } from '../../directory/index.mjs';

const SIDES = Object.freeze(['l', 'r']);
const side = value => { if (!SIDES.includes(value)) throw new TypeError('A side is l or r'); return value; };
const strip = ({ kind, ...data }) => data;
const STEP_AXIS = 'step_axis', WALK_ANGLE = Math.PI;
const WARDROBE = 'wardrobe';   // the property that keeps what it wears and its own look, so a save comes back dressed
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
    #physics; #kit; #arms = new Set(); #directional = false; #stepAxis = null; #stepWeight = 0;
    #own; #worn = new Map();
    /**
     * `physics` is the world; its data source must hold `template` (the engine registry from
     * `createEngineRegistry()` does). Pass `entity` instead to take over a humanoid restored from a save.
     * Any other fields are the body's packet (position, rotation, name, data…). `height` scales the skeleton.
     */
    constructor(physics, { template = 'engine:humanoid', entity = null, height = 1, ...packet } = {}) {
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
            root.scale = (root.scale ?? [1, 1]).map(v => v * height);
            this.entity = physics.elements.createEntity({ ...packet, template });
            this.rig = physics.rigs.createRig(this.entity, { definition, clips: clips.clips });
            this.rig.play(this.#kit.locomotion.idle);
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
        // Its own body: the template's parts and the look it was made with. A restored body brings both back
        // from its wardrobe property with what it wore, and is dressed again (a save keeps properties, not the
        // parts a garment swapped in), its swinging chains rebuilt where the save lost them.
        const kept = entity ? this.entity.get(WARDROBE) : null;
        this.#own = { parts: source.resolveTemplate(this.entity.template_id).components ?? [], look: structuredClone(kept?.look ?? this.entity.get('look') ?? {}) };
        if (kept) {
            for (const worn of kept.worn) { this.#garment(worn.garment); this.#worn.set(worn.slot, structuredClone(worn)); }
            this.#dress();
            for (const { garment } of this.#worn.values()) this.#hang(this.#garment(garment));
        }
    }

    /** Steers the distance-driven walk toward actual movement, independently of where the torso faces. */
    updateState() {
        const { idle, walk, stride, moving_speed } = this.#kit.locomotion, [vx, vy] = this.entity.linear_velocity;
        const moving = Math.hypot(vx, vy) > moving_speed;
        if (moving) this.rig.play(walk, { fade: .15, distance_per_cycle: stride });
        else this.rig.play(idle, { fade: .25 });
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
                this.rig.play(clip, { layer: STEP_AXIS, additive: true, weight });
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

    /** Puts a hand on a world point with two-bone IK, elbow outward. `weight` blends it in. */
    reachFor(hand, target, { weight = 1 } = {}) {
        side(hand); this.rig.setIkGoal('reach_' + hand, { solver: 'two_bone', joints: ['shoulder_' + hand, 'elbow_' + hand, 'hand_' + hand], target, space: 'world', weight, bend: hand === 'l' ? 1 : -1 });
        return this;
    }
    release(hand) { side(hand); this.rig.removeIkGoal('reach_' + hand); return this; }
    /** Turns the head toward a world point, at most `max_angle` from where the clip holds it. */
    lookAt(target, { max_angle = 1.2, weight = 1 } = {}) { this.rig.setIkGoal('look', { solver: 'look_at', joints: ['head'], target, space: 'world', max_angle, weight }); return this; }
    stopLooking() { this.rig.removeIkGoal('look'); return this; }

    /**
     * Makes an arm physical: upper arm and forearm become hinged bodies that follow the pose but
     * swing, trail and take hits. `follow_torque` 0 is a limp arm.
     */
    setPhysicalArm(arm, on, { follow_rate = 20, follow_torque = 1e5, mass = 1 } = {}) {
        side(arm); const id = 'arm_' + arm;
        if (on && !this.#arms.has(arm)) { this.#physics.rigs.createPhysicalChain(this.entity, { chain_id: id, joints: ['shoulder_' + arm, 'elbow_' + arm, 'hand_' + arm], radius: 2.5, mass, follow_rate, follow_torque }); this.#arms.add(arm); }
        else if (!on && this.#arms.has(arm)) { this.#physics.rigs.removePhysicalChain(this.entity, id); this.#arms.delete(arm); }
        return this;
    }
    get physical_arms() { return [...this.#arms]; }

    /**
     * Puts on a garment by its resource id. It fills its own slot, taking off what was there; its parts
     * stand in for the body's parts of the same names, and `values` colour it over the garment's defaults.
     * A garment with a chain swings it.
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
        const { chain } = this.#garment(worn.garment);
        if (chain) this.#physics.rigs.removePhysicalChain(this.entity, chain.chain_id);
        this.#worn.delete(slot); this.#dress();
        return this;
    }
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
    #dress() {
        const parts = new Map(this.#own.parts.map(part => [part.name, part])), values = { ...(this.#own.look.values ?? {}) };
        for (const { garment, values: own } of this.#worn.values()) {
            const record = this.#physics.elements.asset_library.getResource(garment);
            for (const part of record.components) parts.set(part.name, part);
            Object.assign(values, record.values, own);
        }
        this.entity.set('components', readComponents(structuredClone([...parts.values()])));
        this.entity.set('look', { ...this.#own.look, values });
        this.entity.set(WARDROBE, { look: structuredClone(this.#own.look), worn: structuredClone([...this.#worn.values()]) });
    }
    #hang({ chain }) {
        if (chain && !this.#physics.rigs.getPhysicalChains(this.entity).some(current => current.chain_id === chain.chain_id)) this.#physics.rigs.createPhysicalChain(this.entity, structuredClone(chain));
    }

    /** Removes the body, which removes its rig, IK goals and physical arms. */
    remove() { this.entity.destroy(); }
}
