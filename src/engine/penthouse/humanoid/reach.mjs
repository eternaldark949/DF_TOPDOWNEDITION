// ===== LV3 PENTHOUSE =====
// THE HUMANOID'S ARMS AND HEAD: a hand put on a world point with two-bone IK, the head turned toward one, and an arm
// made physical (hinged bodies that follow the pose, trail and take hits). An arm at rest hangs at the side,
// foreshortened to almost nothing from above, so one that reaches or swings is lifted first by its clip set's
// `arm_up_<side>` clip. Functions of the humanoid's state record: `physics`, `entity`, `rig`, `arms` (its physical
// arms), `raised` (the arms lifted, by why: `reach`, `physical`) and `lifts` (the lift clips it has).

const SIDES = Object.freeze(['l', 'r']);
const side = value => { if (!SIDES.includes(value)) throw new TypeError('A side is l or r'); return value; };

/** Finds its lift clips; a restored body finds again its physical arms and the arms it had lifted. */
export function findArms(s, restored) {
    for (const { clip_id } of s.rig.getSnapshot().clips) if (/^arm_up_[lr]$/.test(clip_id)) s.lifts.add(clip_id);
    if (!restored) return;
    for (const chain of s.physics.rigs.getPhysicalChains(s.entity)) if (chain.chain_id.startsWith('arm_')) s.arms.add(chain.chain_id.slice(4));
    for (const arm of s.arms) s.raised.physical.add(arm);
    for (const goal of Object.keys(s.rig.getIkGoals())) if (/^reach_[lr]$/.test(goal)) s.raised.reach.add(goal.slice(6));
}

/** Puts a hand on a world point with two-bone IK, elbow outward. `weight` blends it in. */
export function reachFor(s, hand, target, weight) {
    side(hand); raise(s, hand, 'reach', true); s.rig.setIkGoal('reach_' + hand, { solver: 'two_bone', joints: ['shoulder_' + hand, 'elbow_' + hand, 'hand_' + hand], target, space: 'world', weight, bend: hand === 'l' ? 1 : -1 });
}
export function release(s, hand) { side(hand); s.rig.removeIkGoal('reach_' + hand); raise(s, hand, 'reach', false); }

/** Turns the head toward a world point, at most `max_angle` from where the clip holds it. */
export function lookAt(s, target, max_angle, weight) { s.rig.setIkGoal('look', { solver: 'look_at', joints: ['head'], target, space: 'world', max_angle, weight }); }
export function stopLooking(s) { s.rig.removeIkGoal('look'); }

/** Makes an arm physical, or not (see the humanoid's `setPhysicalArm`). */
export function setPhysicalArm(s, arm, on, { follow_rate, follow_torque, mass }) {
    side(arm); const id = 'arm_' + arm;
    if (on && !s.arms.has(arm)) { raise(s, arm, 'physical', true); s.physics.rigs.createPhysicalChain(s.entity, { chain_id: id, joints: ['shoulder_' + arm, 'elbow_' + arm, 'hand_' + arm], radius: 2.5, mass, follow_rate, follow_torque }); s.arms.add(arm); }
    else if (!on && s.arms.has(arm)) { s.physics.rigs.removePhysicalChain(s.entity, id); s.arms.delete(arm); raise(s, arm, 'physical', false); }
}

// lifts an arm while anything wants it up (a reach, a physical arm), and lets it down when nothing does
function raise(s, arm, why, on) {
    const layer = 'arm_up_' + arm, was = s.raised.reach.has(arm) || s.raised.physical.has(arm);
    s.raised[why][on ? 'add' : 'delete'](arm);
    const now = s.raised.reach.has(arm) || s.raised.physical.has(arm);
    if (now === was || !s.lifts.has(layer)) return;
    if (now) s.rig.play(layer, { layer }); else s.rig.stop(layer);
}
