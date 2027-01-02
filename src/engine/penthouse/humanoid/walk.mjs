// ===== LV3 PENTHOUSE =====
// THE HUMANOID'S WALK: the walk clip played on the distance it travels (its gait measured from its feet at its own
// size, so a planted foot stays where it came down), the idle when it stands, and its pace: the walk at its slow and
// brisk ends, blended in by how fast it goes, and past brisk its run (a layer of its own over the brisk walk). Each step it leaves the walk's distance clock in the state record
// (`clock`), for any layer that keeps step with the walk. Functions of the humanoid's state record: `physics`,
// `entity`, `rig`, `kit` (its locomotion, and the gait and paces measured here), `tempo`, `clock` and `order`.
import { measureGait, animationClip, readGaitCurve } from '../../basement/physics/index.mjs';

const PACE = { slow: 'pace_slow', brisk: 'pace_brisk', run: 'pace_run' }, PACE_LAYER = 'pace', RUN_LAYER = 'pace_run', PACE_STEPS = 32;

/**
 * The walk as a body carries it (its `walk`): the walk clip's pelvis turn (and the hip joints' turn back against it,
 * which keeps the legs swinging along the walk), shoulder (torso) turn (and the head's turn back against it, which keeps it facing ahead) and the hips'
 * sideways sway each scaled so their peak is the body's number, their timing kept. A track the clip lacks, or
 * one that never moves, is left alone. Other clips are passed through.
 */
export function carried(clips, walk, style) {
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
 * The walk at one end of its pace (the locomotion's `pace.slow`, `pace.brisk` or `pace.run`), made from the walk clip as the body
 * carries it: the arms' forward-and-back swing about its middle times `arms`, the elbows' bend times `elbows` (and held
 * `bend` rad more bent: a run's arms), the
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
        if (channel === 'pitch' && /^elbow_[lr]$/.test(joint)) { const bent = about(track, 0, k('elbows')), by = end.bend ?? 0; return by ? { ...bent, keys: bent.keys.map(key => ({ ...key, value: key.value + by })) } : bent; }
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
 * Measures its walk from its feet at its own size (height, depth), so a planted foot stays where it was put down, and
 * makes its pace (the locomotion's `pace`): the walk at its slow and brisk ends, each measured. A restored body takes
 * up the pace it walked at.
 */
export function measureWalk(s) {
    const { walk, feet } = s.kit.locomotion;
    if (feet) { const clip = s.rig.getSnapshot().clips.find(clip => clip.clip_id === walk); s.kit.gait = measureGait(s.rig.definition, clip, { feet }); s.kit.walk_duration = clip.duration; }
    const pace = s.kit.locomotion.pace;
    if (pace && s.kit.gait) {
        const clips = s.rig.getSnapshot().clips, base = clips.find(clip => clip.clip_id === walk);
        s.kit.paces = {};
        for (const end of ['slow', 'brisk', 'run']) if (pace[end]) {
            let clip = clips.find(existing => existing.clip_id === PACE[end]);
            if (!clip) s.rig.addClip(clip = paced(base, PACE[end], pace[end], s.kit.locomotion.plant.legs));
            s.kit.paces[end] = { gait: measureGait(s.rig.definition, clip, { feet }), blends: new Map() };
        }
        const layer = s.rig.getSnapshot().layers?.[PACE_LAYER];
        if (layer) s.tempo = { end: layer.clip_id === PACE.slow ? 'slow' : 'brisk', weight: layer.weight, run: s.rig.getSnapshot().layers?.[RUN_LAYER]?.weight ?? 0 };
    }
}

/** Each step: walks while the body moves faster than `moving_speed` (at its pace), stands idle otherwise. Returns whether it walks. */
export function walk(s) {
    const { idle, walk, moving_speed } = s.kit.locomotion, [vx, vy] = s.entity.linear_velocity;
    const speed = Math.hypot(vx, vy), moving = speed > moving_speed;
    s.tempo = moving ? tempoAt(s, speed) : null;
    s.clock = clock(s);
    if (moving) { s.rig.play(walk, { fade: .15, order: s.order.base, ...s.clock }); playPace(s); }
    else { s.rig.play(idle, { fade: .25, order: s.order.base }); for (const layer of [PACE_LAYER, RUN_LAYER]) if (s.rig.getClock(layer)) s.rig.stop(layer); }
    return moving;
}

/**
 * The walk's distance clock: a measured gait (grown with the person: its entity's scale lengthens every bone), or the locomotion's stride.
 * At a pace the gait is the walk's and its pace end's, blended as the clips are (the curve by 1/32 steps, kept once made).
 */
function clock(s) {
    const gait = s.kit.gait; if (!gait) return { distance_per_cycle: s.kit.locomotion.stride };
    const scale = s.entity.world_scale?.[0] ?? 1, tempo = s.tempo;
    if (!tempo || tempo.weight <= 0) return { distance_per_cycle: gait.distance * scale, distance_curve: gait.curve };
    const end = s.kit.paces[tempo.end], step = Math.round(tempo.weight * PACE_STEPS), w = tempo.weight;
    const run = tempo.run > 0 && s.kit.paces.run;
    if (run) {
        // past brisk: the brisk walk (all of it) toward the run, by how far toward it
        const r = Math.round(tempo.run * PACE_STEPS), from = end.gait, to = run.gait;
        let curve = run.blends.get(r);
        if (!curve) run.blends.set(r, curve = readGaitCurve(from.curve.map((v, i) => i === 0 || i === from.curve.length - 1 ? v : v + (to.curve[i] - v) * r / PACE_STEPS)));
        return { distance_per_cycle: (from.distance + (to.distance - from.distance) * tempo.run) * scale, distance_curve: curve };
    }
    let curve = end.blends.get(step);
    if (!curve) end.blends.set(step, curve = readGaitCurve(gait.curve.map((v, i) => i === 0 || i === gait.curve.length - 1 ? v : v + (end.gait.curve[i] - v) * step / PACE_STEPS)));
    return { distance_per_cycle: (gait.distance + (end.gait.distance - gait.distance) * w) * scale, distance_curve: curve };
}

/**
 * How far toward its slow or brisk end it walks at `speed` px/s (by its size: a taller person's walk is the same at a
 * speed grown with it), and past brisk how far toward its run (`run`, 0..1), or null without a pace.
 */
function tempoAt(s, speed) {
    const pace = s.kit.locomotion.pace; if (!pace || !s.kit.paces) return null;
    const v = speed / (s.entity.world_scale?.[0] ?? 1), end = v < pace.speed ? 'slow' : 'brisk', at = pace[end];
    if (!at) return { end, weight: 0, run: 0 };
    const run = end === 'brisk' && pace.run && v > at.speed ? Math.min(1, (v - at.speed) / (pace.run.speed - at.speed)) : 0;
    return { end, weight: Math.min(1, Math.max(0, (v - pace.speed) / (at.speed - pace.speed))), run };
}

/** Plays the pace end it walks toward over the walk, by how far toward it, on the walk's clock (started where the walk is in its cycle). */
function playPace(s) {
    const tempo = s.tempo; if (!tempo) return;
    const clip = PACE[tempo.end], now = s.rig.getClock(PACE_LAYER), base = s.rig.getClock();
    if (now?.clip_id !== clip) {
        s.rig.play(clip, { layer: PACE_LAYER, weight: tempo.weight, fade: now ? 0 : .15, order: s.order.pace, ...s.clock });
        s.rig.seek(base.time % s.kit.walk_duration, { layer: PACE_LAYER });
    } else { s.rig.play(clip, { layer: PACE_LAYER, order: s.order.pace, ...s.clock }); s.rig.setLayerWeight(PACE_LAYER, tempo.weight); }
    // past brisk: the run over it, on the same clock, by how far toward it
    const run = s.rig.getClock(RUN_LAYER);
    if (tempo.run > 0) {
        if (!run) { s.rig.play(PACE.run, { layer: RUN_LAYER, weight: tempo.run, order: s.order.run, ...s.clock }); s.rig.seek(base.time % s.kit.walk_duration, { layer: RUN_LAYER }); }
        else { s.rig.play(PACE.run, { layer: RUN_LAYER, order: s.order.run, ...s.clock }); s.rig.setLayerWeight(RUN_LAYER, tempo.run); }
    } else if (run) s.rig.stop(RUN_LAYER);
}
