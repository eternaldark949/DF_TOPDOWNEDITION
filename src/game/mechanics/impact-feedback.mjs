// IMPACT FEEDBACK: one strength drives the camera and the controller. Body hits get the full
// pulse; external sources fade with world-space distance to the player. The Lobby flushes it after physics.

export function impactFeedback({ listener, camera, rumble, profile, reducedMotion = () => false }) {
    if (profile?.kind !== 'impact_feedback' || !['amplitude', 'min_seconds', 'max_seconds',
        'recoil', 'surface', 'nearby_hit', 'burst', 'damage_for_full_hit', 'reach', 'burst_reach']
        .every(key => Number.isFinite(profile[key]) && profile[key] > 0) ||
        profile.min_seconds > profile.max_seconds ||
        [profile.recoil, profile.surface, profile.nearby_hit, profile.burst].some(value => value >= 1)) {
        throw new TypeError('Invalid impact feedback profile');
    }
    if (profile.crit !== undefined && !(Number.isFinite(profile.crit) && profile.crit >= 0 && profile.crit < 1)) {
        throw new TypeError('Invalid impact feedback profile: crit is 0 to under 1');
    }
    let pending = 0, playing = 0, elapsed = 0, duration = 0;

    function impact(at, strength, reach = profile.reach) {
        const [x, y] = listener.position;
        const distance = Math.hypot(at[0] - x, at[1] - y);
        const falloff = Math.max(0, 1 - distance / reach);
        submit(strength * falloff ** 2);
    }

    function submit(strength) {
        if (Number.isFinite(strength)) pending = Math.max(pending, Math.min(1, strength));
    }

    return {
        recoil(kick) {
            // All firearms get a pulse, with extra weight from the weapon's existing kick setting.
            submit(profile.recoil * Math.min(1, .45 + .55 * kick / 3));
        },
        hit({ target, amount, kind, at, crit }) {
            if (!(amount > 0) || kind === 'burn' || kind === 'bleed') return;
            if (target === listener) submit(1);
            else impact(at, profile.nearby_hit * Math.min(1, amount / profile.damage_for_full_hit));
            // (a crit near her: classic's small shake, the profile's `crit` at the least)
            if (crit && profile.crit > 0 && target !== listener) impact(at, profile.crit);
        },
        surface(at) { impact(at, profile.surface); },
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
