// HIT FEEDBACK: what a hit says on the screen, after classic's combat-fx.js onActorHit and drawCombatOverlays and the
// effects system's `number` (directory/effects-system.js), with the flinch from penthouse/procedural-humanoid.js.
//
//   numbers   every hit that lands pops a number off its target that rises, drifts and fades (`life` s): white on
//             a foe, red on her, amber on anyone else (her crew); hits on one target within `gather` s add up into
//             one number, which pops a little bigger; a bleed's or a burn's ticks gather over `dot_gather` s into a
//             small number of their own colour. A crit stands alone: a bigger gold number with a "!".
//   bars      a foe's health bar over it from its first hit, fading `fade` s before `show` s after its last: green
//             over half, yellow over a quarter, red under; a boss's is wider, with its name over it.
//   flinch    a body with a rig twists away from the hit for a moment (the `flinch` clips, played additive on a
//             layer of their own): the side the blow came from picks the clip.
//   crit      sparks off the target (a particle system); the sound and the screen's shake are the page's and impact
//             feedback's. Her shots, punches and blades crit at `crit.chance` (or the weapon's `crit_chance`) for `multiplier` times the damage.
//
// The game keeps the numbers and bars; a page draws them (`numbers()`, `bars()`: world positions, text, colours,
// sizes, alpha), over the night, as classic drew them after its darkness. A `hit_feedback` record holds the numbers.

const TAU = Math.PI * 2;
const isColor = value => typeof value === 'string' && value.length > 0;
const positive = (value, where) => { if (!(Number.isFinite(value) && value > 0)) throw new TypeError(`${where} is a number above 0`); return value; };

/** Checks a `hit_feedback` record and returns it. */
export function readHitFeedback(record, where = 'hit_feedback') {
    if (!record || record.kind !== 'hit_feedback') throw new TypeError(`${where} is not a hit_feedback record`);
    const N = record.numbers, B = record.bars, F = record.flinch, C = record.crit;
    if (!N || !B || !F) throw new TypeError(`${where} needs numbers, bars and flinch`);
    for (const name of ['gather', 'dot_gather', 'life', 'crit_life', 'rise', 'drift', 'pop', 'above']) positive(N[name], `${where}.numbers.${name}`);
    for (const name of ['size', 'crit_size', 'dot_size']) if (!(Array.isArray(N[name]) && N[name].length === 2 && N[name].every(Number.isFinite))) throw new TypeError(`${where}.numbers.${name} is [size, pop]`);
    for (const name of ['foe', 'her', 'crew', 'crit', 'bleed', 'burn', 'outline', 'crit_outline']) if (!isColor(N.colors?.[name])) throw new TypeError(`${where}.numbers.colors.${name} is a colour`);
    for (const name of ['show', 'fade', 'width', 'height', 'above', 'boss_width', 'boss_height', 'boss_above', 'max_health']) positive(B[name], `${where}.bars.${name}`);
    if (!(B.fade < B.show)) throw new TypeError(`${where}.bars.fade is less than show`);
    for (const name of ['back', 'high', 'mid', 'low', 'name']) if (!isColor(B.colors?.[name])) throw new TypeError(`${where}.bars.colors.${name} is a colour`);
    if (typeof B.team !== 'string') throw new TypeError(`${where}.bars.team names the foes' team`);
    if (typeof F.left !== 'string' || typeof F.right !== 'string' || typeof F.layer !== 'string') throw new TypeError(`${where}.flinch names its left and right clips and its layer`);
    if (C !== undefined && C !== null) {
        if (C.sparks !== undefined && typeof C.sparks !== 'string') throw new TypeError(`${where}.crit.sparks names a particle system`);
        if (C.count !== undefined && !(Number.isInteger(C.count) && C.count >= 0)) throw new TypeError(`${where}.crit.count is a whole number`);
        if (C.chance !== undefined && !(C.chance >= 0 && C.chance <= 1)) throw new TypeError(`${where}.crit.chance is 0 to 1`);
        if (C.multiplier !== undefined && !(C.multiplier >= 1)) throw new TypeError(`${where}.crit.multiplier is 1 or more`);
    }
    return record;
}

/** The crits her shots roll (`{chance, multiplier}`, the hit feedback record's `crit`) in `assets` (the registry), or null when its data has none. */
export function critOf(assets, id = 'combat:hit_feedback') {
    if (!assets.listResources({ kind: 'hit_feedback' }).includes(id)) return null;
    const C = readHitFeedback(assets.getResource(id), id).crit;
    return C && Number.isFinite(C.chance) && Number.isFinite(C.multiplier) ? { chance: C.chance, multiplier: C.multiplier } : null;
}

/**
 * Hit feedback on `engine` (its damage system's hits), from the `record`. `her()` is her entity; `boss(entity)` a
 * foe's boss name, or null. `random` jitters the drift. Registers the system `hit_feedback`. Returns
 * `{numbers(), bars(), stop()}`: what to draw now, each `{at: [x, y], ...}` in world units.
 */
export function hitFeedback({ engine, record = 'combat:hit_feedback', her = () => null, boss = () => null, random = Math.random }) {
    const H = readHitFeedback(engine.directory.assets.getResource(record), record), N = H.numbers, B = H.bars, F = H.flinch, C = H.crit ?? null;
    const physics = engine.basement.physics, damage = engine.damage;
    let now = 0;
    const live = [];                       // the numbers: {target, at, value, color, t0, pop, drift, crit, dot, kind}
    const shown = new Map();               // the bars: entity → {since, name}
    const clipsOf = new WeakMap();         // a rig's clip ids, looked up once
    const flinching = new Set();           // the bodies whose flinch is playing
    let sparks = null;

    const colorOf = target => target === her() ? N.colors.her : target.get('team') === B.team ? N.colors.foe : N.colors.crew;
    const lifeOf = n => n.crit ? N.crit_life : N.life;
    function number(target, amount, { kind, crit }) {
        const at = [target.position[0], target.position[1]];
        if (kind === 'bleed' || kind === 'burn') {
            const same = live.find(n => n.target === target && n.dot === kind && now - n.t0 < N.dot_gather);
            if (same) { same.value += amount; same.t0 = now; return; }
            live.push({ target, at, value: amount, color: N.colors[kind], t0: now, pop: now, drift: (random() - .5) * 1.6, crit: false, dot: kind });
            return;
        }
        if (!crit) {
            const same = live.find(n => n.target === target && !n.dot && !n.crit && now - n.t0 < N.gather);
            if (same) { same.value += amount; same.t0 = now; same.pop = now; return; }
        }
        live.push({ target, at, value: amount, color: crit ? N.colors.crit : colorOf(target), t0: now, pop: now, drift: crit ? (random() - .5) * .6 : random() - .5, crit, dot: null });
        if (live.length > 40) live.shift();
    }
    function flinch(target, direction) {
        const rig = physics.rigs?.getRig?.(target); if (!rig || !direction) return;
        let clips = clipsOf.get(rig);
        if (!clips) clipsOf.set(rig, clips = new Map(rig.getSnapshot().clips.map(c => [c.clip_id, { duration: c.duration, joints: [...new Set(c.tracks.map(t => t.joint))] }])));
        // (the blow's side of her facing: from her right she twists left, and the other way)
        const side = Math.sin(Math.atan2(direction[1], direction[0]) - target.rotation) >= 0 ? F.right : F.left, clip = clips.get(side);
        if (!clip) return;
        if (rig.getClock(F.layer)) rig.stop(F.layer);
        rig.play(side, { layer: F.layer, mask: clip.joints, additive: true, weight: 1, order: 6 });
        flinching.add(target);
    }
    function crit(target) {
        if (!C) return;
        if (C.sparks && C.count > 0 && engine.basement.camera?.pointInView?.(target.position, { margin: 64 }) !== false) {
            sparks ??= physics.createParticleSystem(engine.directory.assets.getResource(C.sparks));
            physics.burstParticles(sparks, C.count, { at: [...target.position], turn: random() * TAU });
        }
    }

    const stops = [damage.on('hit', ({ target, amount, kind, direction, crit: critical, killed }) => {
        if (!(amount > 0) || !target || target.destroyed) return;
        number(target, amount, { kind, crit: !!critical });
        // a foe's bar, from its first hit (a boss's is wider, with its name over it); none for one past `max_health`
        if (killed) shown.delete(target);
        else if (target.get('team') === B.team && Number.isFinite(target.get('max_health')) && target.get('max_health') < B.max_health) shown.set(target, { since: now, name: boss(target) ?? null });
        if (kind !== 'bleed' && kind !== 'burn') flinch(target, direction);
        if (critical) crit(target);
    })];

    engine.registerSystem('hit_feedback', {
        afterPhysics(_context, seconds) {
            now += seconds;
            for (let i = live.length - 1; i >= 0; i--) {
                const n = live[i];
                if (now - n.t0 > lifeOf(n)) { live.splice(i, 1); continue; }
                // (a number rides its target while it stands; one that has fallen stays where it was)
                if (!n.target.destroyed && !n.target.get('dead')) n.at = [n.target.position[0], n.target.position[1]];
            }
            for (const [target, bar] of shown) if (target.destroyed || target.get('dead') || now - bar.since > B.show) shown.delete(target);
            // a flinch that has played lets its layer go
            for (const target of flinching) if (stopFlinch(target)) flinching.delete(target);
        },
        levelLeaving() { live.length = 0; shown.clear(); flinching.clear(); if (sparks !== null) physics.removeParticleSystem(sparks); sparks = null; }
    });
    // (true once the body's flinch is over, or the body is gone)
    function stopFlinch(target) {
        if (target.destroyed) return true;
        const rig = physics.rigs?.getRig?.(target), clock = rig?.getClock(F.layer); if (!clock) return true;
        const clip = clipsOf.get(rig)?.get(clock.clip_id);
        if (clip && clock.time >= clip.duration) { rig.stop(F.layer); return true; }
        return false;
    }

    return {
        /** The numbers to draw now: `{at, text, color, outline, size, alpha, crit}` (`at` is where it floats, in world units). */
        numbers() {
            return live.map(n => {
                const age = now - n.t0, life = lifeOf(n), pop = Math.max(0, 1 - (now - n.pop) / N.pop);
                const [size, popped] = n.dot ? N.dot_size : n.crit ? N.crit_size : N.size;
                return {
                    at: [n.at[0] + n.drift * age * N.drift, n.at[1] - N.above - age * N.rise],
                    text: String(Math.round(n.value)) + (n.crit ? '!' : ''), color: n.color, outline: n.crit ? N.colors.crit_outline : N.colors.outline,
                    size: size + pop * popped + Math.min(5, n.value / 20), alpha: 1 - (age / life) ** 2, crit: n.crit
                };
            });
        },
        /** The foes' bars to draw now: `{at, width, height, share, color, back, alpha, name, name_color}` (`at`: the bar's top left). */
        bars() {
            const out = [];
            for (const [target, bar] of shown) {
                const age = now - bar.since, alpha = age < B.show - B.fade ? 1 : (B.show - age) / B.fade;
                const share = Math.max(0, Math.min(1, target.get('health') / target.get('max_health')));
                const w = bar.name ? B.boss_width : B.width, h = bar.name ? B.boss_height : B.height, above = bar.name ? B.boss_above : B.above;
                out.push({ at: [target.position[0] - w / 2, target.position[1] - above], width: w, height: h, share,
                    color: share > .5 ? B.colors.high : share > .25 ? B.colors.mid : B.colors.low, back: B.colors.back, alpha, name: bar.name, name_color: B.colors.name });
            }
            return out;
        },
        stop() { for (const stop of stops) stop(); live.length = 0; shown.clear(); if (sparks !== null) physics.removeParticleSystem(sparks); sparks = null; }
    };
}
