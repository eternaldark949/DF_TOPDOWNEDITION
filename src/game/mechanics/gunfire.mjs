// GUNFIRE: what a shot shows at the gun, after classic's muzzle flashes and spent brass (engine/combat-effects.js,
// directory/effects-system.js). Anyone's shot, hers, her crew's or an enemy's, flashes at the muzzle: the gun's
// `effect` (the `weapons:flash` star) at its `effect_scale`, in its `color`, fading over its `lifetime` when its data
// `fades`. The flash carries a light (its template's `lights`), so a shot lights the dark round the gun for that moment
// as classic's did; the light is `effect_scale` × the record's `light_reach` across (classic's flash radius × 1.6),
// and it lights her up for the guards as well (stealth.mjs reads every light near her).
//
// A gun with a `casing` (a particle system: spent brass in its colour) throws one from its ejection port, to the right
// of the barrel and `casing_back` behind the muzzle, at the muzzle's height, when the shot asks for it (`casing: true`:
// classic threw brass from her guns only). It spins out, lands and lies glinting, as classic's did (the system's look).

/** Checks a `gunfire` record and returns it. */
export function readGunfire(record, where = 'gunfire') {
    if (!record || record.kind !== 'gunfire') throw new TypeError(`${where} is not a gunfire record`);
    if (!(Number.isFinite(record.light_reach) && record.light_reach >= 0)) throw new TypeError(`${where}.light_reach is a number >= 0`);
    return record;
}

/**
 * Shots on `engine`, from the `gunfire` record `record`. Registers the system `gunfire`, which fades the flashes and
 * takes the casings' particle systems away as a map is left. Returns:
 *   shot(gun, {at, rotation, elevation, casing})   a gun's data (a weapon template's `data`) fired from `at` along
 *                                                  `rotation`: its flash (returned, or null) and, with `casing`, its brass
 *   flashes                                        how many flashes are showing
 *   on('shot', fn)                                 fn({gun, at, rotation, flash}) after each shot
 */
export function gunfire({ engine, record = 'weapons:gunfire' }) {
    const R = readGunfire(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    const flashes = new Map(), casings = new Map(), listeners = new Set();

    function shot(gun, { at, rotation = 0, elevation = 0, casing = false } = {}) {
        if (!gun || !Array.isArray(at)) throw new TypeError('A shot needs the gun\'s data and where it was fired from');
        let flash = null;
        if (gun.effect) {
            const scale = gun.effect_scale ?? 1;
            flash = engine.createEntity({ template: 'weapons:' + gun.effect, position: at, rotation, elevation,
                look: { scale, values: { color: gun.color, core: gun.core, radius: +(scale * R.light_reach).toFixed(2) } } });
            const lifetime = flash.get('lifetime') ?? 0;
            flashes.set(flash, { lifetime, remaining: lifetime, scale, fades: !!flash.get('fades') });
        }
        if (casing && gun.casing) {
            let system = casings.get(gun.casing);
            if (system === undefined) casings.set(gun.casing, system = physics.createParticleSystem(gun.casing));
            const back = gun.casing_back ?? 0;
            physics.burstParticles(system, 1, { at: [at[0] - Math.cos(rotation) * back, at[1] - Math.sin(rotation) * back], height: Math.max(0, elevation), turn: rotation });
        }
        for (const fn of listeners) fn({ gun, at, rotation, flash });
        return flash;
    }

    function clear(destroy) {
        if (destroy) for (const flash of flashes.keys()) if (!flash.destroyed) flash.destroy();
        flashes.clear();
        for (const system of casings.values()) physics.removeParticleSystem(system);
        casings.clear();
    }

    engine.registerSystem('gunfire', {
        afterPhysics(context, seconds) {
            for (const [flash, f] of flashes) {
                f.remaining -= seconds;
                if (f.remaining <= 1e-8 || flash.destroyed) { if (!flash.destroyed) flash.destroy(); flashes.delete(flash); continue; }
                if (!f.fades) continue;
                // (it shrinks a little and dims as it goes, and its light with it: the light's strength is its `fade`)
                const ratio = f.remaining / f.lifetime, look = flash.get('look');
                flash.set('look', { ...look, scale: f.scale * (.7 + .3 * ratio), values: { ...look.values, fade: .35 + .65 * ratio } });
            }
        },
        levelLeaving() { clear(false); }
    });

    return {
        shot,
        get flashes() { return flashes.size; },
        on(event, fn) { if (event !== 'shot') throw new TypeError(`gunfire has no ${event} event`); listeners.add(fn); return () => listeners.delete(fn); },
        dispose() { clear(true); }
    };
}
