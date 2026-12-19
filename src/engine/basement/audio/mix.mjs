// ===== LV0 BASEMENT =====
// AUDIO MIX: the sums the audio system and a map level make each step, with no sound in them: how loud and from
// which side a placed sound is heard, which of a map's tracks plays and how loud and bright from where the listener
// stands, and which floor is underfoot. Kept apart so they are tested without a sound card.

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** The cutoff (Hz) a muffle of 0..1 closes a sound to: open at 0, the thump through a wall at 1. */
export const OPEN_CUTOFF = 18000, SHUT_CUTOFF = 350;
export const muffledCutoff = muffle => OPEN_CUTOFF * Math.pow(SHUT_CUTOFF / OPEN_CUTOFF, clamp(muffle, 0, 1));

/**
 * How a sound at `at` is heard by a listener at `listener`: `{gain, pan, cutoff}`. Full beside the listener and
 * silent at `reach` world units, panned by how far to one side it is (`pan_width` units to be fully there, held
 * short of one ear), muffled by `muffle` (0 nothing between, 1 a shut wall): darker and a little quieter.
 */
export function hearAt(at, listener, { reach = 600, pan_width = 400, muffle = 0 } = {}) {
    const dx = at[0] - listener[0], dy = at[1] - listener[1], d = Math.hypot(dx, dy);
    const near = clamp(1 - d / reach, 0, 1), m = clamp(muffle, 0, 1);
    return { gain: near * (1 - .4 * m), pan: clamp(dx / pan_width, -1, 1) * .8, cutoff: muffledCutoff(m) };
}

const smooth = t => t * t * (3 - 2 * t);
const outside = (area, [x, y]) => Math.hypot(Math.max(area.x - x, 0, x - (area.x + area.w)), Math.max(area.y - y, 0, y - (area.y + area.h)));
/**
 * Which of a map's tracks (readMapAudio's `music`) plays for a listener, and how: `{track, level, cutoff, bpm, beat0}`
 * or null. `room` is the listener's room id (or null), `outdoor` whether that room is open to the sky, and
 * `openness(room)` how open the way is from the listener's room to that one (0 shut, 1 open). A track with an `area`
 * rises over its `fade` as the listener comes up to it, and inside it wins over a track for the whole map (the loudest wins); from outside
 * its speakers' `room` it is heard through the doors: quieter and darker, more so out under the sky.
 */
export function musicMix(tracks, { position, room = null, outdoor = false, openness = () => 0 }) {
    let pick = null, k = 0;
    for (const t of tracks) {
        const near = t.area ? smooth(clamp(1 - outside(t.area, position) / t.fade, 0, 1)) : 1;
        if (near > k || (near === k && near > 0 && t.area && !pick?.area)) { pick = t; k = near; }
    }
    if (!pick || k <= 0) return null;
    let level = pick.volume * k, cutoff = OPEN_CUTOFF;
    if (pick.room && room && room !== pick.room) {
        const open = clamp(openness(pick.room), 0, 1);
        if (outdoor) { level *= .35 + .45 * open; cutoff = 550 + 5000 * open; }
        else { level *= .55 + .35 * open; cutoff = 900 + 6000 * open; }
    }
    if (pick.lowpass) cutoff = Math.min(cutoff, pick.lowpass);
    return { track: pick.track, level, cutoff, bpm: pick.bpm, beat0: pick.beat0 };
}

/** The floor at `point` from a map's audio (readMapAudio): its `floors` areas (first match), then the room's `floor`, then the map's. */
export function floorAt(audio, [x, y], room = null) {
    for (const f of audio.floors) if (x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h) return f.floor;
    return (room && audio.rooms[room]?.floor) || audio.floor;
}
