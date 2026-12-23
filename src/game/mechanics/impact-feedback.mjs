// IMPACT FEEDBACK: one strength drives the camera's shake and the controller's (or phone's) vibration, in classic's
// sizes (engine/combat-effects.js triggerShake, entities/actors.js ProjectileEntity.onHit): a strength of 1 is a shake
// of `amplitude` px (classic's biggest, Sara's 20), and every other size is given in px of that.
//
//   firing   each gun shakes as it fires by its own `shake` (classic's per-gun `recoil`: FP-X 10, Sara 20, RB-98 4,
//            Anavia's pistol 3, SR-86 15, Golden Child 6), `fire` px for a gun with none (classic's 5)
//   landing  every round that lands within `landing_reach` px of her shakes again, by who fired it (`landing`: her
//            rounds 4, a hostile's 8, classic's) or the round's own `landing_shake` (the snipers' 15), less the farther
//            it lands (classic's 1 − distance / 800)
//   hurt     a blow on her that came from no round (a punch, a cut) shakes `hurt` px (a round on her is a landing at 0)
//   crit     a crit near her, `crit` px fading with distance (classic's 3); a hazard's `burst` px within `burst_reach`
//
// One pulse plays at a time, the strongest (classic kept the biggest shake). Its length runs from `min_seconds` for the
// smallest to `max_seconds` for a full one (classic's decay, 0.9 a frame). The Lobby flushes it after physics.

const KEYS = ['amplitude', 'min_seconds', 'max_seconds', 'fire', 'landing_reach', 'hurt', 'crit', 'burst', 'burst_reach'];

/** Checks an `impact_feedback` record and returns it. */
export function readImpactFeedback(profile) {
    if (profile?.kind !== 'impact_feedback' || !KEYS.every(key => Number.isFinite(profile[key]) && profile[key] >= 0) ||
        !(profile.amplitude > 0) || !(profile.landing_reach > 0) || !(profile.burst_reach > 0) || profile.min_seconds > profile.max_seconds ||
        !profile.landing || !['player', 'hostile'].every(team => Number.isFinite(profile.landing[team]) && profile.landing[team] >= 0)) {
        throw new TypeError('Invalid impact feedback profile');
    }
    for (const key of Object.keys(profile)) if (key !== 'kind' && key !== 'landing' && !KEYS.includes(key)) throw new TypeError(`Invalid impact feedback profile: unknown ${key}`);
    return profile;
}

export function impactFeedback({ listener, camera, rumble, profile, reducedMotion = () => false }) {
    readImpactFeedback(profile);
    let pending = 0, playing = 0, elapsed = 0, duration = 0;
    const strengthOf = px => px / profile.amplitude;

    // (classic's falloff: a straight line to nothing at the reach)
    function impact(at, px, reach) {
        const [x, y] = listener.position;
        const falloff = Math.max(0, 1 - Math.hypot(at[0] - x, at[1] - y) / reach);
        submit(strengthOf(px) * falloff);
    }
    function submit(strength) {
        if (Number.isFinite(strength)) pending = Math.max(pending, Math.min(1, strength));
    }

    return {
        /** Her gun fired: its `shake` in px (classic's recoil), or the profile's `fire` for a gun with none. */
        recoil(shake = null) { submit(strengthOf(Number.isFinite(shake) && shake >= 0 ? shake : profile.fire)); },
        /** A round landed at `at`: fired by `team` ('player' or a hostile), or with its own `shake` px. */
        landing(at, { team = 'hostile', shake = null } = {}) {
            const px = Number.isFinite(shake) && shake >= 0 ? shake : team === 'player' ? profile.landing.player : profile.landing.hostile;
            impact(at, px, profile.landing_reach);
        },
        hit({ target, amount, kind, at, crit }) {
            if (!(amount > 0) || kind === 'burn' || kind === 'bleed') return;
            // (a round on her shakes as its landing does; anything else on her, a punch or a cut, as `hurt`)
            if (target === listener && kind !== 'shot') submit(strengthOf(profile.hurt));
            if (crit && profile.crit > 0 && target !== listener) impact(at, profile.crit, profile.landing_reach);
        },
        burst(at) { impact(at, profile.burst, profile.burst_reach); },
        updateState(seconds) {
            elapsed += seconds;
            // Pick one pulse per step. A weak impact cannot interrupt a stronger pulse while it decays.
            const strength = pending;
            pending = 0;
            if (!strength || (elapsed < duration && strength < playing * (1 - elapsed / duration) ** 2)) return;
            playing = strength;
            elapsed = 0;
            duration = profile.min_seconds + (profile.max_seconds - profile.min_seconds) * strength;
            if (!reducedMotion()) camera.shake({ amplitude: profile.amplitude * strength, duration });
            else camera.clearShake();
            rumble(duration * 1000, strength);
        },
        clear() {
            pending = 0;
            camera.clearShake();
            if (elapsed < duration) rumble(0, 0);
            elapsed = duration;
        }
    };
}
