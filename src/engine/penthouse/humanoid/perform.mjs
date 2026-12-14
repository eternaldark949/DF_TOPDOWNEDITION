// ===== LV3 PENTHOUSE =====
// THE HUMANOID'S PERFORMANCES: a whole-body clip it plays over its own layers (a dance, an emote, a gesture), on a
// `perform` layer of its own. While one plays its feet let go, so a clip that moves the legs (a kick, a spin on the
// spot through the `root` joint) moves them, and they plant again where they are once it has faded out. Its clock is
// the caller's to keep: handed a `time` each step, it plays there (a dance kept on a song's beat). Functions of the
// humanoid's state record: `physics`, `rig`, `order` and its own `perform`.

const PERFORM = 'perform';   // the layer a performance plays on

/** The joints a clip moves: its mask on the layer (read from the rig once a clip: a snapshot copies every clip). */
const jointsOf = (s, clip) => {
    const masks = s.perform.masks ??= new Map();
    if (!masks.has(clip)) {
        const known = s.rig.getSnapshot().clips;
        for (const entry of known) if (!masks.has(entry.clip_id)) masks.set(entry.clip_id, [...new Set(entry.tracks.map(track => track.joint))]);
        if (!masks.has(clip)) throw new TypeError(`Unknown performance clip ${clip}`);
    }
    return masks.get(clip);
};

/** Plays (or carries on with) a performance; `time` puts its clock there (seconds into the clip, counting every loop). */
export function perform(s, clip, { fade, speed, time }) {
    const p = s.perform;
    if (!(fade >= 0) || !(speed >= 0)) throw new TypeError('A performance fades over seconds and plays at a speed of 0 or more');
    if (clip !== p.clip) {
        // a new clip fades from the pose as it is now (another performance, or its own layers)
        s.rig.play(clip, { layer: PERFORM, mask: jointsOf(s, clip), fade, speed, order: s.order.perform, restart: true });
        Object.assign(p, { clip, speed, weight: 1, out: 0 });
    } else if (p.out) {
        // asked back while it fades out: it fades in again from where it is
        p.out = 0; p.weight = 1; s.rig.setLayerWeight(PERFORM, 1);
    }
    if (time != null) {
        if (!Number.isFinite(time) || time < 0) throw new TypeError('A performance time is seconds of 0 or more');
        s.rig.seek(time, { layer: PERFORM });
    }
}

/** Fades the performance out over `fade` seconds (0 stops it at once). */
export function stopPerforming(s, fade) {
    const p = s.perform;
    if (!p.clip) return;
    if (!(fade > 0)) { end(s); return; }
    if (!p.out) p.out = fade;
}

function end(s) {
    const p = s.perform;
    s.rig.stop(PERFORM);
    Object.assign(p, { clip: null, weight: 0, out: 0 });
}

/** Each step: fades a performance on its way out; while one plays (or fades), true: its feet are free. */
export function performing(s) {
    const p = s.perform;
    if (!p.clip) {
        // a restored body carries on with the performance its rig's layer kept
        const kept = s.rig.getClock(PERFORM);
        if (!kept) return false;
        Object.assign(p, { clip: kept.clip_id, weight: s.rig.getSnapshot().layers[PERFORM].weight, out: 0 });
    }
    if (p.out) {
        p.weight -= s.physics.config.fixed_step / p.out;
        if (p.weight <= 0) { end(s); return false; }
        s.rig.setLayerWeight(PERFORM, p.weight);
    }
    return true;
}
