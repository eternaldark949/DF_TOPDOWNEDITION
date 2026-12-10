// ===== LV3 PENTHOUSE =====
// THE HUMANOID'S FEET: each planted foot held where it came down (a `plant` IK goal on its leg), the measured gait
// saying which foot is down while it walks, a standing body stepping its feet round when it turns or drifts too far
// over them, and the stance it stands in when still (a clip over the pelvis and legs, faded in on a `stance` layer,
// its feet stepping into it one at a time). Functions of the humanoid's state record: `physics`, `entity`, `rig`,
// `kit`, `order`, and its own `stance` and `planted`.
import { gaitStance } from '../../basement/physics/index.mjs';

const STANCE = 'stance';   // the layer a stance plays on

/** Stands in a stance clip, or none (see the humanoid's `stand`). */
export function stand(s, clip, fade) {
    const stance = s.stance;
    if (clip === stance.clip) return;   // (called each step with the same stance, it costs nothing)
    if (clip !== null && !s.rig.getSnapshot().clips.some(known => known.clip_id === clip)) throw new TypeError(`Unknown stance clip ${clip}`);
    if (!(fade > 0)) throw new TypeError('A stance fades in over a positive number of seconds');
    stance.clip = clip; stance.fade = fade; stance.restep = [0, 1]; stance.wait = fade;
}

/** A restored body stands again in the stance it stood in (its rig's layer). */
export function keepStance(s) {
    const kept = s.rig.getSnapshot().layers?.[STANCE];
    if (kept) Object.assign(s.stance, { clip: kept.clip_id, weight: kept.weight });
}

export function standing(s) {
    const stance = s.stance, now = s.rig.getClock(STANCE), [vx, vy] = s.entity.linear_velocity;
    const still = Math.hypot(vx, vy) <= s.kit.locomotion.moving_speed, want = stance.clip && still ? 1 : 0;
    const was = stance.weight, dt = s.physics.config.fixed_step;
    stance.wait = Math.max(0, stance.wait - dt);
    if (!now && !want) return;
    stance.weight = Math.max(0, Math.min(1, was + Math.sign(want - was) * dt / stance.fade));
    if (want && was === 0) { stance.restep = [0, 1]; stance.wait = stance.fade; }   // stopping: the feet step into it once it has faded in
    if (stance.weight <= 0) { if (now) s.rig.stop(STANCE); if (!stance.clip) stance.restep = [0, 1]; return; }
    const clip = stance.clip ?? now.clip_id;
    if (now?.clip_id !== clip) {
        const track = s.rig.getSnapshot().clips.find(known => known.clip_id === clip).tracks;
        s.rig.play(clip, { layer: STANCE, mask: [...new Set(track.map(t => t.joint))], weight: stance.weight, fade: now ? stance.fade : 0, order: s.order.stance });
    } else if (stance.weight !== was) s.rig.setLayerWeight(STANCE, stance.weight);
}

/**
 * A foot on the ground stays where it came down. Walking, the measured gait says which foot is planted at
 * each moment; standing, both are, until the body has turned (`step_turn`) or moved (`step_reach`) so far
 * over one that it steps: its hold fades over `step_time` and the foot swings back under the body, one
 * foot at a time. Each hold is a `plant` IK goal on the leg at the foot's world spot, so the leg turns and
 * tips to reach it, and a foot that lifts fades its hold over `lift_time`.
 */
/** Where the free feet stand now (world and rig), read first in a step, from the pose the last step left, so no change this step poses the rig twice. */
export function freeFeet(s) {
    const plant = s.kit.locomotion.plant; if (!plant || !s.kit.gait) return null;
    const root = { position: [...s.entity.position], rotation: s.entity.rotation, ...(s.entity.world_scale ? { scale: [s.entity.world_scale[0], s.entity.world_scale[1]] } : {}) };
    return plant.legs.map((leg, i) => (s.planted[i]?.mode ?? 'free') === 'free' ? { world: [...s.rig.getJoint(leg.at(-1), { root }).position], rig: [...s.rig.getJoint(leg.at(-1)).position] } : null);
}

export function plant(s, at) {
    const plant = s.kit.locomotion.plant, gait = s.kit.gait;
    if (!plant || !gait || !at) return;
    const { legs, step_reach = 4, step_turn = .4, step_time = .22, lift_time = .1 } = plant, dt = s.physics.config.fixed_step;
    const base = s.rig.getClock(), walking = base?.clip_id === s.kit.locomotion.walk;
    const stance = walking ? gaitStance(gait, base.time / s.kit.walk_duration) : -1;
    const rotation = s.entity.rotation, feet = legs.map((leg, i) => (s.planted[i] ??= { goal: 'plant_' + leg.at(-1), mode: 'free', weight: 0 }));
    legs.forEach((leg, i) => {
        const foot = feet[i];
        let wants = walking ? stance === i : true;
        if (!walking && foot.mode === 'held') {
            // standing: has the body turned or moved too far over this foot? Then it steps, unless the other is stepping
            const [x, y] = toRig(s, foot.target), off = Math.hypot(x - foot.spot[0], y - foot.spot[1]);
            const turned = Math.abs(Math.atan2(Math.sin(rotation - foot.rotation), Math.cos(rotation - foot.rotation)));
            const calm = !s.planted.some(other => other !== foot && other.mode === 'lifting');
            if ((off > step_reach || turned > step_turn) && calm) wants = false;
            // a new stance, once faded in: the feet step into it, the first in the queue first
            else if (calm && !s.stance.wait && s.stance.restep[0] === i) { wants = false; s.stance.restep.shift(); }
        }
        if (wants && foot.mode === 'free') {
            foot.target = at[i].world; foot.spot = at[i].rig; foot.rotation = rotation; foot.mode = 'held'; foot.weight = 1;
            s.rig.setIkGoal(foot.goal, { solver: 'plant', joints: leg, target: foot.target, space: 'world', max_angle: .6, iterations: 4, tolerance: .02 });
        } else if (!wants && foot.mode === 'held') { foot.mode = 'lifting'; foot.fade = walking ? lift_time : step_time; }
        if (foot.mode === 'lifting') {
            foot.weight -= dt / foot.fade;
            if (foot.weight <= 0) { s.rig.removeIkGoal(foot.goal); foot.mode = 'free'; foot.weight = 0; }
            else s.rig.moveIkGoal(foot.goal, foot.target, { weight: foot.weight });
        }
    });
}

/** Every planted foot lets go at once (its rig is resting out of sight): back in sight, each plants again where it is. */
export function letGo(s) {
    for (const foot of s.planted ?? []) if (foot && foot.mode !== 'free') { s.rig.removeIkGoal(foot.goal); foot.mode = 'free'; foot.weight = 0; }
}

/** A world point in this rig's own space. */
function toRig(s, [x, y]) {
    const [px, py] = s.entity.position, r = s.entity.rotation, k = s.entity.world_scale ?? [1, 1], dx = x - px, dy = y - py;
    return [(dx * Math.cos(r) + dy * Math.sin(r)) / k[0], (-dx * Math.sin(r) + dy * Math.cos(r)) / k[1]];
}
