// FLARES: a brazier as a weapon (the Demoness Palace's, made for her torch). With her torch alight in her hand she can set
// a lit one (data `kindles`) flaring: every demon in reach with nothing between is blinded, whichever way it looks, and
// burnt a little, and the brazier goes out. Burnt out it is no use to her torch, its corner is dark, and it is too cold to light
// again for a while: a flare now, or fuel later.
//
//   record `flare`   {reach, nature, stun, boss_stun, burn, cold, held, flash: [[seconds, radius, intensity], ...], color}
//                    reach: how far it blinds; stun: seconds (an alpha's less, by its `glare`); cold: seconds before it
//                    takes a flame again; held: how high the light passes over things; flash: its light, stage by stage
import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';

/** On `engine`: `lamps` (light-switches.mjs), `forces()` (enemyForces or null), `torch` and `scorch`. Returns `{label, press(), cold(group), on('flare', fn)}`; `label` is '' and `press()` false when the lamp by her is not its business. Registers the system `flares`. */
export function flares({ engine, entity, record, lamps, forces, torch, scorch = null }) {
    const { physics } = engine.basement, cold = new Map(), listeners = new Set(); let flash = null;
    for (const name of ['reach', 'stun', 'boss_stun', 'burn', 'cold', 'held']) if (!(Number.isFinite(record?.[name]) && record[name] >= 0)) throw new TypeError(`flare.${name} is a number >= 0`);
    const brazier = () => { const near = lamps.near; return near?.entity && !near.entity.destroyed && near.entity.get('kindles') ? near : null; };
    const what = near => !near ? null : lamps.isOn(near.group) ? torch.held && !torch.out ? 'flare' : null : cold.has(near.group) ? 'cold' : null;
    const unlight = () => { if (flash?.light && !flash.light.destroyed) flash.light.destroy(); };
    function shine() {
        unlight(); const [, radius, intensity] = record.flash[flash.stage];
        flash.light = engine.createEntity({ template: 'engine:decoration', position: flash.at, data: { lights: [{ shape: 'point', position: [0, 0], shadows: 'static', radius, intensity, glow: intensity * .5, color: record.color, height: 60 }] } });
    }
    function flare({ entity: source, group }) {
        const at = [...source.position], caught = [];
        for (const { entity: foe } of physics.peruseNearbyEntities(source, { near_range: record.reach })) {
            if (!foe || foe.get('nature') !== record.nature || !engine.damage.alive(foe) || Math.hypot(foe.position[0] - at[0], foe.position[1] - at[1]) > record.reach) continue;
            if (physics.raycast({ from: at, to: foe.position, include_groups: BODY_GROUP.STATIC | BODY_GROUP.PROP, include_ghosts: false, ignore_body: [source, foe], at_height: record.held })) continue;
            const enemy = forces()?.of(foe), stun = enemy?.kind.boss ? record.boss_stun : record.stun / (enemy?.kind.glare ?? 1);
            if (enemy) { enemy.brain.stagger?.(stun); scorch?.dazzle(enemy, stun + .3, at); scorch?.sear(enemy, .8); }
            engine.damage.damage(foe, { amount: record.burn, kind: 'burn', from: entity, at: foe.position, grace: false }); caught.push(foe);
        }
        lamps.set(group, false, { by: entity, position: at }); cold.set(group, record.cold);
        flash = { at, stage: 0, left: record.flash[0][0] }; shine();
        for (const fn of listeners) fn({ source, group, at, caught });
    }
    engine.registerSystem('flares', {
        afterPhysics(_context, seconds) {
            for (const [group, left] of cold) if (left <= seconds) cold.delete(group); else cold.set(group, left - seconds);
            if (!flash || (flash.left -= seconds) > 0) return;
            if (++flash.stage < record.flash.length) { flash.left = record.flash[flash.stage][0]; shine(); } else { unlight(); flash = null; }
        },
        levelLeaving() { cold.clear(); unlight(); flash = null; }
    });
    return {
        /** What her button does at the brazier by her, or '' when it is only a lamp. */
        get label() { const near = brazier(), does = what(near); if (!does) return ''; const name = near.entity.get('switch_words')?.name ?? 'Brazier'; return `${name} · ${does === 'flare' ? 'Flare' : 'Too cold to light'}`; },
        press() { const near = brazier(), does = what(near); if (!does) return false; if (does === 'flare') flare(near); return true; },
        /** Seconds before a burnt-out group takes a flame again. */
        cold: group => cold.get(group) ?? 0,
        on(event, fn) { if (event !== 'flare') throw new TypeError(`Flares have no ${event} event`); listeners.add(fn); return () => listeners.delete(fn); }
    };
}
