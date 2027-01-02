// ===== LV3 PENTHOUSE =====
// HOW THE HUMANOID STEERS: its stride turned toward the way it moves (the gait planes turned on an additive
// `step_axis` layer, so it can walk any way while it faces another), its arms swinging out to the side while it
// steps sideways, and its shoulders and head leading a turn. Functions of the humanoid's state record: `physics`,
// `entity`, `rig`, `kit`, `clock` (the walk's distance clock this step), `order`, and its own `directional`,
// `stepAxis`, `stepWeight` and `steer`.

const STEP_AXIS = 'step_axis', WALK_ANGLE = Math.PI;
const SIDE = 'side_arms', LEAD = { [-1]: 'turn_lead_left', 1: 'turn_lead_right' }, LEAD_LAYER = 'turn_lead';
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
 * Sets up its stride turn (a skeleton with both hips and feet turns its stride) and how it steers (the locomotion's
 * `steer`): its arms swinging out to the side while it steps sideways (the `side_clip`, on the joints that clip moves)
 * and the shoulders and head turned ahead into a turn (`turn_lead_left`/`_right`). A restored body takes up its layers.
 */
export function setupSteer(s, restored, joints) {
    s.directional = LEG_TURNS.every(joint => joints.has(joint));
    if (s.directional) {
        const saved = restored ? s.rig.getSnapshot() : null;
        for (const clip of TURN_CLIPS) if (!saved?.clips.some(existing => existing.clip_id === clip.clip_id)) s.rig.addClip(clip);
        s.stepAxis = saved?.layers[STEP_AXIS]?.clip_id ?? null;
        s.stepWeight = saved?.layers[STEP_AXIS]?.weight ?? 0;
    }
    const steer = s.kit.locomotion.steer;
    if (steer) {
        const saved = restored ? s.rig.getSnapshot() : null, has = id => saved?.clips.some(clip => clip.clip_id === id);
        const side = steer.side_clip ? s.rig.getSnapshot().clips.find(clip => clip.clip_id === steer.side_clip) : null, lead = Object.entries(steer.lead ?? {}).filter(([joint]) => joints.has(joint));
        if (steer.side_clip && !side) throw new TypeError(`The locomotion's side_clip ${steer.side_clip} is not among the rig's clips`);
        for (const sign of [-1, 1]) if (lead.length && !has(LEAD[sign])) s.rig.addClip({ clip_id: LEAD[sign], duration: 1, tracks: lead.map(([joint, angle]) => ({ joint, channel: 'rotation', keys: [{ time: 0, value: sign * angle }] })) });
        s.steer = { side: side ? saved?.layers[SIDE]?.weight ?? 0 : null, mask: side ? [...new Set(side.tracks.map(track => track.joint))] : null, lead: lead.length ? (saved?.layers[LEAD_LAYER] ? saved.layers[LEAD_LAYER].weight * (saved.layers[LEAD_LAYER].clip_id === LEAD[-1] ? -1 : 1) : 0) : null, facing: s.entity.rotation };
    }
}

/** Each step: turns the stride toward the way it moves (by how far off its facing), easing back out over 0.25 s once it stops. */
export function stride(s, moving) {
    const [vx, vy] = s.entity.linear_velocity;
    if (!s.directional) return;
    if (moving) {
        const direction = Math.atan2(vy, vx) - s.entity.rotation;
        const angle = Math.atan2(Math.sin(direction), Math.cos(direction));
        const clip = TURN_CLIPS[angle < 0 ? 0 : 1].clip_id;
        const weight = Math.abs(angle) / WALK_ANGLE;
        if (weight < 1e-5) {
            if (s.stepAxis) s.rig.stop(STEP_AXIS);
            s.stepAxis = null;
            s.stepWeight = 0;
            return;
        }
        if (clip !== s.stepAxis) {
            s.rig.play(clip, { layer: STEP_AXIS, additive: true, weight, order: s.order.step });
            s.stepAxis = clip;
        } else s.rig.setLayerWeight(STEP_AXIS, weight);
        s.stepWeight = weight;
    } else if (s.stepAxis) {
        s.stepWeight = Math.max(0, s.stepWeight - s.physics.config.fixed_step / .25);
        if (s.stepWeight > 0) s.rig.setLayerWeight(STEP_AXIS, s.stepWeight);
        else { s.rig.stop(STEP_AXIS); s.stepAxis = null; }
    }
}

/**
 * Stepping sideways the arms swing out to the side: the side clip (on its own layer, kept in step with the walk by
 * the same distance clock) takes over the arms by `side_arms` times how far sideways it moves (none walking forward or back). Turning, the shoulders and head
 * lead: the lead layer turns them toward the turn by how fast it turns, against `turn_speed`. Both ease over `ease` seconds.
 */
export function steer(s) {
    const steer = s.kit.locomotion.steer, state = s.steer; if (!steer || !state) return;
    const dt = s.physics.config.fixed_step, k = 1 - Math.exp(-dt / (steer.ease ?? .12)), [vx, vy] = s.entity.linear_velocity;
    const moving = Math.hypot(vx, vy) > s.kit.locomotion.moving_speed, rotation = s.entity.rotation;
    const rate = Math.atan2(Math.sin(rotation - state.facing), Math.cos(rotation - state.facing)) / dt; state.facing = rotation;
    if (state.side !== null) {
        const side = moving ? Math.abs(Math.sin(Math.atan2(vy, vx) - rotation)) : 0, was = state.side, base = s.rig.getClock();
        state.side += ((steer.side_arms ?? 0) * side - state.side) * k;
        if (state.side > 1e-3 && base?.clip_id === s.kit.locomotion.walk) {
            if (was <= 1e-3) { s.rig.play(steer.side_clip, { layer: SIDE, mask: state.mask, weight: state.side, order: s.order.side, ...s.clock }); s.rig.seek(base.time % s.kit.walk_duration, { layer: SIDE }); }
            else { s.rig.play(steer.side_clip, { layer: SIDE, mask: state.mask, order: s.order.side, ...s.clock }); s.rig.setLayerWeight(SIDE, state.side); }   // kept on the walk's clock as the pace changes it
        } else if (was > 1e-3) { s.rig.stop(SIDE); state.side = 0; }
    }
    if (state.lead !== null) {
        const want = steer.turn_speed ? Math.max(-1, Math.min(1, rate / steer.turn_speed)) : 0, was = state.lead;
        state.lead += (want - state.lead) * k;
        const on = Math.abs(state.lead) > 1e-3, clip = LEAD[state.lead < 0 ? -1 : 1];
        if (on) { if (Math.abs(was) <= 1e-3 || Math.sign(was) !== Math.sign(state.lead)) s.rig.play(clip, { layer: LEAD_LAYER, additive: true, weight: Math.abs(state.lead), order: s.order.lead }); else s.rig.setLayerWeight(LEAD_LAYER, Math.abs(state.lead)); }
        else if (Math.abs(was) > 1e-3) { s.rig.stop(LEAD_LAYER); state.lead = 0; }
    }
}
