// WHAT HAZARDS AND THE WARDENS SOUND LIKE. A `hazard` record names its own in `sounds`, by what happens to it, and a
// warden's move (and its `last_rites`) names the `sound` of its wind-up, so a new one needs only data. Nothing here
// knows which boss it is.

/** What a hazard's `sounds` may name: a sound for each of the field's events, and `hold`, a hum for as long as it lasts. */
export const HAZARD_SOUNDS = Object.freeze(['laid', 'burst', 'hit', 'caught', 'turned', 'hold']);
/** How many hums of one kind are held at once: the nearest to the listener (a floor full of small fires is one fire to the ear). */
const MOST = 3;

const middle = h => h.record.shape === 'hook' && h.tip ? h.tip : h.at;

/**
 * Plays them: `hazardSounds({hazards, audio, listener})`, `listener()` where the ears are. Returns a system: register
 * it on the engine. `held` is how many hums it holds.
 */
export function hazardSounds({ hazards, audio, listener }) {
    const held = new Map();   // hazard → its hum
    const stop = h => { held.get(h)?.stop(); held.delete(h); };
    const play = event => ({ hazard, target }) => { const sound = hazard.record.sounds?.[event]; if (sound) audio.playSound(sound, { at: target && !target.destroyed ? target.position : middle(hazard) }); };
    return {
        get held() { return held.size; },
        attach(context) {
            for (const event of HAZARD_SOUNDS) if (event !== 'hold') context.defer(hazards.on(event, play(event)));
            context.defer(() => { for (const h of [...held.keys()]) stop(h); });
        },
        afterPhysics() {
            const wanted = new Set(), kinds = new Map(), [x, y] = listener();
            for (const h of hazards.list()) { const hum = h.record.sounds?.hold; if (hum) { if (!kinds.has(hum)) kinds.set(hum, []); kinds.get(hum).push([(h.at[0] - x) ** 2 + (h.at[1] - y) ** 2, h]); } }
            for (const same of kinds.values()) for (const [, h] of same.length > MOST ? same.sort((a, b) => a[0] - b[0]).slice(0, MOST) : same) wanted.add(h);
            for (const h of [...held.keys()]) if (!wanted.has(h)) stop(h);
            for (const h of wanted) if (!held.has(h)) held.set(h, audio.holdSound(h.record.sounds.hold, { at: h.at }));
        }
    };
}

/** The sound of what a warden is about to do (the forces' `warden` event): the move it winds up, or the rites. Null for none. */
export function wardenSound(kind, { event, sound }) { return event === 'winding' ? sound ?? null : event === 'last_rites' ? kind.warden.last_rites_sound ?? null : null; }
