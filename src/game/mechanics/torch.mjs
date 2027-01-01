// THE LUMINARY TORCH (ETERNAL's design): light as a weapon, held in her support hand. Carried, it lights a small circle round
// her and costs nothing. While she aims it narrows to a beam that burns fuel, and a demon that has it in the eyes flinches,
// then burns, more the longer it is held there. One that turns away is safe, with its back to her. Its fuel comes back slowly
// by itself and quickly by a lit brazier. All of it is the `torch` record (weapons.json):
//
//   carry   {radius, color, intensity, glow, height, shadows?}          the light round her, a point light's fields
//   beam    {length, width, near_width, color, intensity, glow, height, shadows?, cut?, held, cone}   the beam's, held: how high it passes over things, and (cone: radians either side that it reaches)
//   fuel    {burn, recover, refill, reach}                    shares of it a second; reach: how near a source fills it (an entity whose data says `kindles`)
//   eyes    {nature, cone, forget, flinch_after, flinch, rest, burn: [first, most], ramp, every}
//           nature: whose eyes it hurts; cone: how far off facing it (radians) an eye still has it; forget: how fast what it has
//           taken fades out of the beam; flinch_after: s in it before it flinches, for flinch s, and not again for rest s;
//           burn: damage a second when the flinch comes and after `ramp` s more, dealt every `every` s
//   boss    {flinch_after, flinch, rest, burn}                a boss only winces; burn is the share of it a boss takes
//
// Snuffed (`snuff()`: Lilitu's doing, hunters.mjs) it is out, and gives no light of either kind until she brings it to a source that
// burns. `scorch` (scorch.mjs) shows what it does to their eyes.
//
// An enemy record's `glare` is how many times as long that kind stands it before the flinch (an alpha's 2.5).
import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';

const TAU = Math.PI * 2, off = (a, b) => { const d = Math.abs(a - b) % TAU; return d > Math.PI ? TAU - d : d; };
const SHAPE = { carry: ['radius', 'intensity', 'glow', 'height'], beam: ['length', 'width', 'near_width', 'intensity', 'glow', 'height', 'held', 'cone'], fuel: ['burn', 'recover', 'refill', 'reach'],
    eyes: ['cone', 'forget', 'flinch_after', 'flinch', 'rest', 'ramp', 'every'], boss: ['flinch_after', 'flinch', 'rest', 'burn'] };

/** Checks a `torch` record and returns it. */
export function readTorch(record, where = 'torch') {
    if (record?.kind !== 'torch') throw new TypeError(`${where} is not a torch record`);
    for (const [part, names] of Object.entries(SHAPE)) for (const name of names) if (!(Number.isFinite(record[part]?.[name]) && record[part][name] >= 0)) throw new TypeError(`${where}.${part}.${name} is a number >= 0`);
    if (!(record.eyes.every > 0) || !(record.eyes.ramp > 0) || !record.eyes.nature || record.eyes.burn?.length !== 2) throw new TypeError(`${where}.eyes needs a nature, burn [first, most], and every and ramp above 0`);
    return record;
}

/**
 * Her torch on `engine`, for `entity` (her), against `forces()` (enemyForces, or null). `inHand()` whether she holds it now,
 * `aim()` the angle she aims at or null, `flame()` where its flame is, `lit(source)` whether a brazier burns. Registers the
 * system `torch`. Returns {held, beaming, fuel, dry, out, snuff(), on('flinch' | 'snuffed' | 'relit', fn)}. Dry, it gives no beam until a fifth is back.
 */
export function torch({ engine, entity, record, forces, inHand, aim, flame, lit = () => true, scorch = null }) {
    const R = readTorch(record), { physics } = engine.basement, seen = new Map(), listeners = { flinch: new Set(), snuffed: new Set(), relit: new Set() };
    const emit = (event, packet = {}) => { for (const fn of [...listeners[event]]) fn(packet); };
    let fuel = 1, dry = false, out = false, light = null, mode = '', beaming = false, held = false, due = 0;
    const point = { ...R.carry, shape: 'point', position: [0, 0] }, { cone, held: _, ...ray } = R.beam;
    const lights = { carry: [point], beam: [{ ...ray, shape: 'beam', position: [0, 0] }, { ...point, radius: R.carry.radius * .6 }] };
    const drop = () => { if (light && !light.destroyed) light.destroy(); light = null; mode = ''; };
    function shine(want, at, angle) {
        if (want !== mode || !light || light.destroyed) { drop(); light = engine.createEntity({ template: 'engine:decoration', position: at, rotation: angle, data: { lights: lights[want] } }); mode = want; }
        light.moveTo(at); light.rotateTo(angle);
    }
    /** Whether a source that burns is by her. */
    function kindled() {
        const [x, y] = entity.position, r = R.fuel.reach;
        return physics.queryEntitiesInBounds({ bounds: { left: x - r, top: y - r, right: x + r, bottom: y + r }, bounds_type: 'collision', sort_by: 'none' })
            .some(({ entity: e }) => e?.get('kindles') && Math.hypot(e.position[0] - x, e.position[1] - y) <= r && lit(e));
    }
    function burnEyes(seconds, at, angle) {
        const E = R.eyes, inIt = new Set();
        if (beaming) for (const { entity: foe } of physics.peruseNearbyEntities(entity, { near_range: R.beam.length })) {
            if (!foe || foe.get('nature') !== E.nature || !engine.damage.alive(foe)) continue;
            const dx = foe.position[0] - at[0], dy = foe.position[1] - at[1], toFoe = Math.atan2(dy, dx);
            if (Math.hypot(dx, dy) > R.beam.length || off(toFoe, angle) > cone || off(foe.rotation, toFoe + Math.PI) > E.cone) continue;
            // (at the height she holds it: over a table, not through a pillar)
            if (!physics.raycast({ from: entity.position, to: foe.position, include_groups: BODY_GROUP.STATIC | BODY_GROUP.PROP | BODY_GROUP.VEHICLE, include_ghosts: false, ignore_body: [entity, foe], at_height: R.beam.held })) inIt.add(foe);
        }
        for (const foe of inIt) if (!seen.has(foe)) seen.set(foe, { time: 0, rest: 0, owed: 0 });
        due += seconds; const pay = due >= E.every; if (pay) due = 0;
        for (const [foe, s] of seen) {
            const enemy = forces()?.of(foe), B = enemy?.kind.boss ? R.boss : E;
            s.rest = Math.max(0, s.rest - seconds);
            if (foe.destroyed || !engine.damage.alive(foe)) { seen.delete(foe); continue; }
            if (!inIt.has(foe)) { s.time -= seconds * E.forget; if (s.time <= 0 && s.rest <= 0) seen.delete(foe); else s.time = Math.max(0, s.time); s.owed = 0; continue; }
            s.time += seconds;
            const after = B.flinch_after * (enemy?.kind.glare ?? 1);
            if (s.time < after) continue;
            if (s.rest <= 0 && enemy?.brain.stagger) { enemy.brain.stagger(B.flinch); s.rest = B.rest; scorch?.dazzle(enemy, B.flinch + .25, entity.position); emit('flinch', { target: foe, enemy }); }
            const k = Math.min(1, (s.time - after) / E.ramp);
            if (enemy) scorch?.sear(enemy, .25 + .75 * k);
            s.owed += (E.burn[0] + (E.burn[1] - E.burn[0]) * k) * (enemy?.kind.boss ? R.boss.burn : 1) * seconds;
            if (pay && s.owed > 0) { engine.damage.damage(foe, { amount: s.owed, kind: 'burn', from: entity, at: foe.position, grace: false }); s.owed = 0; }
        }
    }
    engine.registerSystem('torch', {
        afterPhysics(context, seconds) {
            held = Boolean(inHand()) && !entity.get('dead');
            const angle = held ? aim() : null;
            if (fuel <= 0) dry = true; else if (fuel >= .2) dry = false;
            const near = held && (out || fuel < 1) && kindled();
            if (out && near) { out = false; emit('relit'); }
            beaming = held && angle !== null && !dry && !out;
            fuel = Math.min(1, Math.max(0, fuel + seconds * ((beaming ? -R.fuel.burn : R.fuel.recover) + (near ? R.fuel.refill : 0))));
            const at = held ? flame() : entity.position;
            if (held && !out) shine(beaming ? 'beam' : 'carry', at, angle ?? entity.rotation); else drop();
            if (beaming || seen.size) burnEyes(seconds, at, angle ?? 0);
        },
        levelLeaving() { drop(); seen.clear(); beaming = held = out = false; }
    });
    return { get held() { return held; }, get beaming() { return beaming; }, get fuel() { return fuel; }, get dry() { return dry; }, get out() { return out; },
        /** Puts it out, if she is holding it alight. Returns whether it did. */
        snuff() { if (!held || out) return false; out = true; beaming = false; drop(); emit('snuffed'); return true; },
        on(event, fn) { if (!listeners[event]) throw new TypeError(`A torch has no ${event} event`); listeners[event].add(fn); return () => listeners[event].delete(fn); } };
}
