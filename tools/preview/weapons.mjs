// Preview controls exercise the game's weapon art without involving mission or inventory state. The body's part
// (carrying, drawing, holds, stances, strikes moving the hips, kicks, the swing) is the engine's `carrier`; this
// decides when, and makes the shots and trails; the flash, its light and the spent brass are the game's gunfire
// (gunfire.mjs), and a shot is heard as far as the gun's `noise` (`heard(at, reach)`, noise.mjs).
import { muzzleLine } from '../../src/game/mechanics/muzzle-line.mjs';
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { carrier } from '../../src/engine/penthouse/index.mjs';
import { shotSteps } from './shot-effects.mjs';
import { meleeTrace, updateMeleeTrace } from './melee-effects.mjs';
import { meleeStrike } from '../../src/game/mechanics/melee.mjs';
import { critOf } from '../../src/game/mechanics/hit-feedback.mjs';
import { knockbackOf, shotPush } from '../../src/game/mechanics/knockback.mjs';
import { overheat, barrelSpin, barrelWhine, showHeat } from '../../src/game/mechanics/barrel-heat.mjs';
import { steadyHands } from '../../src/game/mechanics/stability.mjs';
import { windUp } from '../../src/game/mechanics/wind-up.mjs';
import { penetratingRound } from '../../src/game/mechanics/penetration.mjs';

const CATALOG = 'weapons:catalog';
const KIT = 'weapons:carry';
const GUARD = 'unarmed_guard';   // the layer the unarmed guard plays on
const UNARMED_STANCE = 'stance_boxing';
const ARM_JOINTS = ['shoulder_l', 'elbow_l', 'hand_l', 'shoulder_r', 'elbow_r', 'hand_r'];
const ATTACK_JOINTS = [...ARM_JOINTS, 'torso', 'head'];
const UNARMED_COMBO = ['unarmed_jab', 'unarmed_jab', 'unarmed_cross', 'unarmed_hook', 'unarmed_uppercut'];
const COMBO_WINDOW = .85;
const JAB_TRAIL = { cut: [.015, .084], span: .069, life: .22, copies: 3 };
const HOOK_TRAIL = { cut: [.036, .14], span: .104, life: .32, copies: 4 };
const FISTS = { damage: 15, damage_kind: 'blunt', reach: 26, arc: 1.2 };   // bare fists: classic's punch damage (resonance punchDamage, 15)
const LANDS = .1;   // s into a strike that it lands

export function weaponChoices(registry) {
    return [{ value: 'none', text: 'Unarmed' }, ...registry.getResource(CATALOG).entries.map(id => ({
        value: id, text: registry.getTemplate('weapons:' + id).data.label
    }))];
}

/** How weapon `data` is carried and held, for the carrier: the fields of its template's data it reads. */
export function handlingOf(data) {
    const { holster, hold_clip, aim_clip, hold_fade, aim_fade, stance, brace_clip, kick, sway } = data;
    return Object.fromEntries(Object.entries({ holster, hold_clip, aim_clip, hold_fade, aim_fade, stance, brace_clip, kick, sway }).filter(([, value]) => value !== undefined));
}

const LINE_FAR = 420, ON_LINE = 15;   // (how far she looks for the one she points at, and how near her line they stand)

// `blocked(aiming)`: true while her hands are elsewhere (at the wheel); `steer(direction)` turns the aim into the one she
// can shoot along (out of her car's window); `holdFire()`: true while a shot must wait (not yet out of the window).
// `rate()` scales the time between shots and strikes, and a strike's own (`fire_cooldown`: an augment's, coffee's); `assist(from, angle)` is the angle a
// round leaves at (an augment's `aim_assist` bends it toward a hostile in her line of fire); `firstShot(seconds)` multiplies
// the damage of the first round after a draw, by how long the gun has been out (a resonance's `quick_draw`).
// `strike(data, {haymaker}, land)` lands a melee strike: it calls `land(data)` with the weapon as her gear makes it
// (gear.mjs: a blade's wound stacking, Vampiric Fists hearing her punches). `strain()` is how many times as fast her
// hands tire (coffee's).
// `second()` is the weapon she keeps second (its id, or null), worn on her body.
// `gunfire` (gunfire.mjs) makes each shot's flash and brass; `heard(at, reach)` is how far a shot carries (noise.mjs).
export function previewWeapons(engine, registry, person, { onShot, blocked = () => false, steer = direction => direction, holdFire = () => false, rate = () => 1, assist = (from, angle) => angle, firstShot = () => 1, gunfire = null, heard = null, strike = (data, how, land) => land(data), strain = () => 1, pearls = () => false, second = () => null } = {}) {
    const { physics, controls } = engine.basement;
    const { ui } = engine;
    const walker = person.entity, rig = physics.rigs.getRig(walker), knock = knockbackOf(registry);
    // (her shots crit as classic's did: the gun's `crit_chance`, or the hit feedback's, for its `multiplier` times the damage)
    const CRIT = critOf(registry);
    for (const clip of registry.getResource('wardrobe:preview_combat_clips').clips) rig.addClip(clip);
    const hands = new carrier(physics, person, { kit: KIT });
    const places = registry.getResource(KIT).places;
    // Her second weapon rides on her body where it is carried, or, where the one in hand has that place, on its other side (a
    // place's `second`), else over her other shoulder.
    const spare_hands = new carrier(physics, person, { kit: KIT }); let shown_second = '';
    const clash = (a, b) => a.spots.some(s => b.spots.some(o => o.rig_anchor === s.rig_anchor && Math.hypot(o.at[0] - s.at[0], o.at[1] - s.at[1]) < 8));
    function wearSecond() {
        const id = second(), want = id && id !== selection ? `${id}|${selection}` : '';
        if (want === shown_second && (!want || spare_hands.items.every(item => !item.destroyed))) return;
        for (const item of spare_hands.unequip()) if (!item.destroyed) item.destroy();
        shown_second = want; if (!want) return;
        const own = registry.getTemplate('weapons:' + id).data.holster, main = held ? places[held.data.holster] : null;
        const place = [own, places[own].second, 'back_l'].find(name => name && places[name].hands.length === places[own].hands.length && !(main && clash(places[name], main))) ?? own;
        spare_hands.equip(places[place].hands.map(() => engine.createEntity({ template: 'weapons:' + id })), { holster: place });
    }
    const projectiles = new Map(), off = [], PEARL = (() => { const { kind, ...pearl } = registry.getResource('weapons:pearl'); return pearl; })();   // (off: pearls that struck a wall this step)
    const meleeTraces = new Set();
    let held = null;
    let selection = 'none';
    let drawn = { since: 0, fresh: true };   // seconds since the gun came out, and whether it has fired since
    let wanted = 'none';   // the weapon picked: put the one in hand away first, then draw it
    let requested = false;
    let released = null;
    let cooldown = 0, spare = 0;   // (spare: how much of the step in which the wait ended was left over. The next wait starts from there, or each would be rounded up to whole steps and a few percent quicker would be no quicker at all)
    const waitFor = seconds => { const left = Math.max(0, seconds - spare); spare = 0; return left; };
    // a gun with `overheat` (her gatling) keeps its heat while it is put away or swapped out, and cools all the same
    const heats = new Map(), spins = new Map();   // (and one with `barrel_spin` spins its barrels while the trigger is held)
    const winds = new Map();   // (and one with `wind_up` fires only once they are up to speed: wind-up.mjs)
    const whines = new Map();   // (and one with `barrel_whine` whines as they turn)
    let heldItems = [];
    const heatOf = () => heats.get(selection) ?? null;
    const steady = steadyHands(registry.getResource('weapons:stability'));   // (how steady she is with each: stability.mjs)
    const steadyOf = () => steady.of(selection, held?.data ?? null), used = (hand = '') => (hand === 'l' && twin() ? steadyLeft() : steadyOf())?.use(strain()) ?? { power: 1, stray: 0 };
    // (a pair of blades tires a hand at a time: the left has a steadiness of its own)
    const twin = () => heldItems.length > 1 && Boolean(bladeClip()), steadyLeft = () => steady.of(selection + ':l', held.data);
    let triggered = false;
    const showGun = () => { if (heatOf() || spins.has(selection)) showHeat(heldItems, heatOf()?.heat ?? 0, spins.get(selection)?.turn ?? 0); };
    let attack = null;
    let nextSide = 'left';
    let sincePunch = Infinity;
    let activeTrace = null;
    let comboStep = 0;
    let queuedPunch = false;
    let guarding = false;
    let landing = null;   // a strike on its way: {left, weapon, haymaker}
    let fists = null, takes = null, onFired = null, quick = null;   // (quick: the game's quick draw, once armed it holds the gun)   // the game's knuckles and executions, once the preview has its enemies (fight)

    let toggle = false;
    let away = false;   // she put it away herself (not the wheel or a swap): it stays so until she draws it, on the next map too
    const aimDirection = () => steer(released ?? controls.direction('aim'));
    const melee = () => held?.get('effect') === 'slash' || held?.get('effect') === 'strike';
    const bladeClip = () => held?.get('swing_trail') ? held.get('attack_clip', 'slash') : null;
    const firesOnRelease = () => Boolean(quick?.armed || held?.get('fire_on_release'));

    function equip(id) {
        attack = null;
        activeTrace = null;
        if (id === 'none' || selection !== 'none') away = false;   // (swapped in her hands, not brought onto a map)
        for (const item of hands.unequip()) item.destroy();
        if (rig.getClock(GUARD)) rig.stop(GUARD);
        held = null;
        if (id !== 'none') {
            const data = registry.getTemplate('weapons:' + id).data;
            // a new weapon starts where it is carried (a pair, one in each hand, where its place has two), and is drawn from there
            // (one she had put away comes onto the next map put away)
            const items = places[data.holster].hands.map(() => engine.createEntity({ template: 'weapons:' + id }));
            held = items[0]; heldItems = items;
            if (data.overheat && !heats.has(id)) heats.set(id, overheat(data.overheat));
            if (data.barrel_spin && !spins.has(id)) spins.set(id, barrelSpin(data.barrel_spin));
            if (data.wind_up && !winds.has(id)) winds.set(id, windUp({ engine, record: data.wind_up, spin: spins.get(id), top: data.barrel_spin.speed }));
            if (data.barrel_whine && !whines.has(id)) whines.set(id, barrelWhine({ audio: engine.audio, record: data.barrel_whine, spin: spins.get(id), top: data.barrel_spin.speed }));
            hands.equip(items, handlingOf(data)); if (!away) hands.draw();
        } else heldItems = [];
        selection = id;
        showGun();
        cooldown = 0;
        nextSide = 'left';
        sincePunch = Infinity;
        comboStep = 0;
        queuedPunch = false;
        guarding = false;
    }

    const facingNow = () => { const aim = aimDirection(); return aim.some(Boolean) ? Math.atan2(aim[1], aim[0]) : walker.rotation; };
    // from behind, quietly, a press takes them (executions.mjs): a strike to the neck, or a blade's draw-cut. The
    // attack key takes them only with no gun in hand (with one it shoots); the action button (classic's Execute
    // prompt) takes them whatever she holds, a gun's strike to the neck made with it in hand
    const executable = (any = false) => takes && (any || !held || melee()) ? takes.target({ blade: !!bladeClip() }) : null;
    function tryExecution(any = false) {
        if (!executable(any)) return false;
        const blade = bladeClip(), target = takes.target({ blade: !!blade });
        if (!target || !takes.execute(target, { blade: !!blade })) return false;
        attack = blade ? blade + '_right' : 'unarmed_cross';
        hands.strike(attack, { fade: .025 });
        if (blade) engine.audio.playSound('sounds:slash', { at: walker.position });
        queuedPunch = false; sincePunch = 0; cooldown = .45;
        return true;
    }

    function startAttack() {
        if (tryExecution()) return;
        const pace = 1 / rate();   // (hands that hurry swing faster too, or the swing itself would be the wait)
        if (!held) {
            if (sincePunch > COMBO_WINDOW) comboStep = 0;
            attack = UNARMED_COMBO[comboStep];
            comboStep = (comboStep + 1) % UNARMED_COMBO.length;
            queuedPunch = false;
            sincePunch = 0;
            hands.strike(attack, { fade: .025, speed: pace });
            fists?.punch(FISTS, facingNow());
            landing = { left: LANDS / pace, weapon: FISTS, haymaker: false, went: used() };
            return;
        }
        // a weapon with a combo throws its punches in turn (starting over after a pause of `combo_reset` s); a blade swings left and right
        const combo = held.get('combo'), blade = bladeClip();
        let hand = 'hand_r', profile;
        if (combo) {
            if (sincePunch > held.get('combo_reset', COMBO_WINDOW)) comboStep = 0;
            const punch = combo[comboStep];
            comboStep = (comboStep + 1) % combo.length;
            sincePunch = 0;
            attack = punch.clip; hand = 'hand_' + punch.hand; profile = blade ? held.get('swing_trail') : punch.trail === 'hook' ? HOOK_TRAIL : JAB_TRAIL;
        } else {
            const side = nextSide;
            nextSide = side === 'left' ? 'right' : 'left';
            attack = (blade ?? 'punch') + '_' + side;
            if (!blade && side === 'left') hand = 'hand_l';
            profile = blade ? held.get('swing_trail') : JAB_TRAIL;
        }
        // from a guard like the knuckles' the punch eases in from it and back out (`strike_ease` s)
        const ease = held.get('strike_ease', 0) / pace;
        hands.strike(attack, { fade: ease, ease, speed: pace });
        // the hit lands a moment in; every `haymaker_every`-th punch of a fist weapon is a haymaker (knuckles.mjs, which steps her in too)
        const data = held.data, haymaker = fists ? fists.punch(data, facingNow()).haymaker : false;
        landing = { left: LANDS / pace + ease, weapon: data, haymaker, went: used(hand.at(-1)) };
        if (blade) engine.audio.playSound('sounds:slash', { at: walker.position });   // a blade through the air
        cooldown = waitFor((held?.get('fire_interval', .25) ?? .25) * rate());
        activeTrace = meleeTrace(engine, walker, physics.rigs.getAnchor(walker, hand), profile);
        activeTrace.source = blade
            ? () => (hand === 'hand_l' ? heldItems[1] : held).toWorld(profile.edge.map(value => value * .95))
            : () => physics.rigs.getAnchor(walker, hand).position;
        meleeTraces.add(activeTrace);
    }

    /** How far along `angle` the nearest one she could hit is (LINE_FAR with nobody there): what a gun off her line aims at (muzzle-line.mjs). */
    function aimedAt(angle) {
        const [x, y] = walker.position, c = Math.cos(angle), s = Math.sin(angle); let far = LINE_FAR;
        for (const { entity: e } of physics.peruseNearbyEntities(walker, { near_range: LINE_FAR })) {
            if (!(e?.get('health') > 0) || e.get('dead') || e.get('team') === walker.get('team')) continue;
            const dx = e.position[0] - x, dy = e.position[1] - y, d = dx * c + dy * s;
            if (d > 0 && d < far && Math.abs(dy * c - dx * s) < ON_LINE) far = d;
        }
        return far;
    }

    // (a quick draw fires along its release before the gun is up: from just ahead of her, that way)
    function fire(angle = null) {
        // (overheated, or full, it will not fire: it waits until it has cooled)
        if (heatOf() && !heatOf().shot()) return;
        // (in Bubble Fever every gun fires tapioca pearls: what it fires, as pearls look and bounce)
        const pearl = held.data.projectile && pearls() ? PEARL : null, { muzzle, projectile, color, trail, core, trail_color, streak_length } = pearl ? { ...held.data, ...pearl } : held.data;
        const went = used();   // (a tired hand's shot goes astray and lands softer)
        hands.fired();   // (its kick rocks the body back, as far as the weapon's `kick`)
        onFired?.();
        const quickShot = angle !== null;
        const [position, along] = quickShot ? [[walker.position[0] + Math.cos(angle) * 20, walker.position[1] + Math.sin(angle) * 20], angle] : muzzleLine(walker.position, held.rotation, held.toWorld(muzzle), () => aimedAt(held.rotation));
        const rotation = assist(position, along) + went.stray, elevation = held.world_elevation;
        if (projectile) onShot?.(held.get('shake', null));   // (its shake as it fires: classic's per-gun recoil)
        engine.audio.playSound(held.get('shot_sound', 'sounds:shoot'), { at: position });
        const look = { values: { color, core } };
        gunfire?.shot(held.data, { at: position, rotation, elevation, casing: true });
        if (held.get('noise')) heard?.(position, held.get('noise'));
        if (!projectile) return;
        const damage = held.get('damage', 0) * went.power * (drawn.fresh ? firstShot(drawn.since) : 1);
        // (Sara's and the SR-86's rounds go on through walls, doors and bodies: penetration.mjs)
        const through = penetratingRound(held.data);
        const bounces = pearl && !held.data.sticks && !Object.keys(through.data).length ? pearl.bounces : 0;
        launch({
            template: projectile, position, rotation, elevation, look, ...through.packet,
            owner_id: walker.entity_id, direction: [Math.cos(rotation), Math.sin(rotation)],
            // (a gun whose rounds burn on where they strike, Golden Child, gives each its `wound` and `sticks`)
            data: { damage, push: shotPush(knock, held.data, damage), team: walker.get('team') ?? 'player', ...(held.data.landing_shake ? { landing_shake: held.data.landing_shake } : {}), ...through.data,
                ...(held.data.wound ? { wound: held.data.wound } : {}), ...(held.data.sticks ? { sticks: true } : {}),
                ...(CRIT && Math.random() < (held.get('crit_chance', null) ?? CRIT.chance) ? { crit: CRIT.multiplier } : {}) }
        }, { trail, color, core, trail_color, streak_length, bounces });
        drawn.fresh = false;
    }
    /** A round of hers on its way, and its trail. `bounces`: how many walls it comes off before it is spent. */
    function launch(packet, seen) {
        const { template: projectile, position, elevation } = packet, { trail, color, core, trail_color, streak_length, bounces } = seen, round = engine.createEntity(packet);
        const trace = engine.createEntity({ template: 'engine:decoration', position, elevation, look: { layer: 4 } });
        const style = registry.getResource(trail);
        projectiles.set(round.entity_id, {
            packet, seen, bounces, round, trace, points: [[0, 0]], style, color, core, trail_color, streak_length,
            hit: null, age: 0, seed: round.entity_id, remaining: style.fade,
            lifetime: registry.getTemplate(projectile).lifetime, puffs: [], next_puff: style.sample_interval
        });
    }

    function updateTrail(shot, seconds) {
        shot.age += seconds;
        const position = shot.hit ?? (shot.round.destroyed ? null : shot.round.position);
        if (position) {
            const at = shot.trace.toLocal(position);
            const previous = shot.points.at(-1);
            if (at[0] !== previous[0] || at[1] !== previous[1]) {
                shot.points.push(at);
                if (shot.points.length > shot.style.samples) shot.points.shift();
                if (shot.style.sample_interval && shot.age >= shot.next_puff) {
                    const phase = (shot.seed * 2.39996323 + shot.age * 37) % (2 * Math.PI);
                    shot.puffs.push({ at, born: shot.age, phase });
                    shot.next_puff = shot.age + shot.style.sample_interval;
                }
            }
            shot.hit = null;
        }
        while (shot.puffs.length && shot.age - shot.puffs[0].born >= shot.style.lifetime) shot.puffs.shift();
        if (shot.round.destroyed) shot.remaining = Math.max(0, shot.remaining - seconds);
        if (!shot.remaining && !shot.puffs.length) return false;

        const steps = shotSteps(shot);
        if (steps.length) {
            shot.trace.set('components', readComponents([{ name: 'trail', layers: [{ layer: 4, solid: false, steps }] }]));
        }
        return true;
    }

    return {
        aimDirection,
        firesOnRelease,
        /** True while it strikes, or just after a shot: it walks slower then, with a shorter step. */
        get attacking() { return hands.attacking; },
        /** The carrier: the body's side of carrying, drawing and using the weapon. */
        hands,
        releaseShot(direction) { released = direction; },
        /** The game's knuckles and executions to fight with (knuckles.mjs, executions.mjs). */
        fight(with_fists, with_takes) { fists = with_fists; takes = with_takes; },
        /** Whoever the action button could take right now (classic's Execute prompt), and whether a blade's draw-cut would: `{target, blade}` or null. */
        executable() { const target = executable(true); return target ? { target, blade: !!bladeClip() } : null; },
        /** Takes them from behind (the action button's Execute): true when it began. */
        execute() { return tryExecution(true); },
        /** The game's quick draw (quick-draw.mjs) on this weapon: its draw, shot and holster are these hands'. */
        quickDrawWith(make) {
            quick = make({ draw: angle => { physics.updateBody(walker, { rotation: angle }); hands.draw(); },
                fire: angle => { if (held && !melee()) { fire(angle); cooldown = held.get('fire_interval', .25) * rate(); } },
                holster: () => { hands.stow(); away = true; }, wait: () => cooldown });
            return quick;
        },
        /** Her gun's heat when it overheats (the gatling): `{heat, overheated}` (0 to 1), or null for any other weapon. */
        get heat() { const h = heatOf(); return h ? { heat: h.heat, overheated: h.overheated } : null; },
        /** How steady her hands are with what she holds: `{share, state}`, 1 to 0, `steady`, `tired` once it tells, or a hot
         *  gun's `hot` and `locked` (an overheating gun's share is the heat it has left); a pair of blades has its left hand's as `support`. */
        get stability() {
            const h = heatOf(); if (h) return { share: 1 - h.heat, state: h.overheated ? 'locked' : h.heat > .7 ? 'tired' : 'steady' };
            const read = s => s ? { share: s.share, state: s.tired > 0 ? 'tired' : 'steady' } : { share: 1, state: 'steady' };
            return twin() ? { ...read(steadyOf()), support: read(steadyLeft()) } : read(steadyOf());
        },
        /** How fast her gun's barrels spin (radians a second), or null for a gun without `barrel_spin`. */
        get spin() { return spins.get(selection)?.speed ?? null; },
        /** Her gun winding up to fire: `{winding, wound, brace}`, or null for a gun without `wind_up`. */
        get windUp() { const w = winds.get(selection); return w ? { winding: w.winding, wound: w.wound, brace: w.brace } : null; },
        /** A gun that fires rounds in hand (not a blade, not the knuckles): what a quick draw needs. */
        /** What she holds, for the equip panel: {id, data} (null for fists), and whether it is one in each hand. */
        get weapon() { return held ? { id: selection, data: held.data } : null; }, get pair() { return heldItems.length > 1; },
        get gun() { return !!held && !melee(); },
        /** A sniper in hand, drawn: what the scope needs. */
        get sniper() { return !!held && /^sniper/.test(selection) && hands.inHand; },
        /** Where her next round leaves from and which way (the scope's lane). */
        shot() { if (!held) return null; const aim = aimDirection(); return { from: held.toWorld(held.data.muzzle), angle: aim.some(Boolean) ? Math.atan2(aim[1], aim[0]) : walker.rotation }; },
        /** `fn()` on every shot she fires (a finisher is cut short by one). */
        whenFired(fn) { onFired = fn; },
        /** Puts the weapon away, or draws it, at the next step (the holster key's press, for touch's tap). */
        toggleHolster() { toggle = true; },
        /** She put her weapon away herself: her hands are free for her emotes (emote-wheel.mjs). */
        get away() { return away && !!held && !hands.inHand; },
        /** The colour of what she holds (a finisher's glitter), or null. */
        get color() { return held?.get('color') ?? null; },
        /** A blade in hand (an execution's reach and its draw-cut). */
        get blade() { return !!bladeClip(); },
        /** Her blade's cut while she swings it, `{facing, reach, arc}`, or null (the Mirror Blade turns rounds it meets). */
        get cut() { return attack && held && bladeClip() ? { facing: facingNow(), reach: held.get('reach', 30), arc: held.get('arc', 1.2) } : null; },
        attach(context) {
            context.defer(ui.on('preview_fire', () => { requested = true; }));
            context.defer(physics.on('projectileHit', ({ body, world_point, sensor_only, target_body, normal, incoming_direction }) => {
                const shot = projectiles.get(body.body_id);
                if (shot && !sensor_only) shot.hit = world_point;
                // (a pearl comes off a wall, or anything that cannot be hurt, once)
                if (shot?.bounces && !sensor_only && !engine.damage?.alive(physics.elements.getEntityForBody(target_body))) { const n = normal, k = 2 * (incoming_direction[0] * n[0] + incoming_direction[1] * n[1]), way = [k * n[0] - incoming_direction[0], k * n[1] - incoming_direction[1]], out = Math.sign(way[0] * n[0] + way[1] * n[1]) || 1; off.push({ shot, way, at: [world_point[0] + n[0] * out * 2, world_point[1] + n[1] * out * 2] }); }
            }));
        },
        beforePhysics() {
            // at the wheel (driving.mjs) her hands are on it: the weapon stays put away and nothing is fired, until she aims
            if (blocked(controls.direction('aim').some(Boolean) || released !== null)) { quick?.cancel(); if (hands.stage !== 'holstered' && hands.stage !== 'empty') hands.stow(); requested = false; released = null; toggle = false; hands.aim(false); return; }
            wanted = ui.getValue('preview_weapon');
            // a different weapon: the one in hand goes away first
            const stage = hands.stage;
            if (wanted !== selection) {
                quick?.cancel();
                // (the new one is reached for as soon as the old is on her body, not once her arm has come back)
                if (stage !== 'holstered' && stage !== 'empty' && stage !== 'releasing') hands.stow();
                else equip(wanted);
            }
            if (held && wanted === selection && (controls.justActivated('holster') || toggle)) { away = stage === 'drawn' || stage === 'drawing' || stage === 'reaching'; away ? hands.stow() : hands.draw(); }
            toggle = false;
            requested ||= controls.justActivated('preview_fire');
            const aiming = aimDirection().some(Boolean);
            const attackHeld = controls.active('preview_fire') || (aiming && controls.active('aim_fire'));
            // aiming or attacking with the weapon put away draws it
            // armed for a quick draw, a press is its release (quick-draw.mjs): the gun stays put until then
            if (quick?.armed) {
                if ((requested || released) && quick.phase === 'ready') quick.request(facingNow());
                requested = false; released = null; hands.aim(false);
                return;
            }
            if (held && wanted === selection && (aiming || attackHeld || requested) && (stage === 'holstered' || stage === 'releasing' || stage === 'stowing')) { away = false; hands.draw(); }
            hands.aim(aiming);
            if (!held) {
                if (requested && attack) queuedPunch = true;
                const guardNow = Boolean(attack || requested || attackHeld || queuedPunch || sincePunch <= COMBO_WINDOW);
                if (guardNow !== guarding) {
                    rig.play(guardNow ? 'unarmed_guard' : 'unarmed_release', { layer: GUARD, mask: ATTACK_JOINTS, fade: .15 });
                    guarding = guardNow;
                }
                // unarmed, the boxer's stance while guarding (a weapon's stance is the carrier's)
                person.stand(guarding ? UNARMED_STANCE : null);
            }
            if ((!held || (melee() && hands.ready)) && !attack && cooldown <= 1e-8 && (requested || attackHeld || queuedPunch)) startAttack();
        },
        afterPhysics(context, seconds) {
            sincePunch += seconds;
            if (landing && (landing.left -= seconds) <= 0) {
                const { haymaker, went } = landing, facing = facingNow() + went.stray;
                // (her fists and blades crit as her shots do, as classic's did: the weapon's own `crit_chance`, or the hit feedback's)
                strike({ ...(CRIT ? { crit_chance: CRIT.chance } : {}), ...landing.weapon, damage: landing.weapon.damage * went.power }, { haymaker }, weapon => fists ? fists.land(weapon, { facing, haymaker })
                    : meleeStrike(engine, walker, weapon, { facing, multiplier: haymaker ? weapon.haymaker ?? 1 : 1, grace: false }));
                landing = null;
            }
            const direction = aimDirection(), aiming = direction.some(Boolean);
            // (a hair left over is none: the data's intervals are rounded, and would else cost every shot a whole step)
            spare = cooldown > 0 && seconds - cooldown > 1e-5 ? seconds - cooldown : 0;
            cooldown = cooldown - seconds < 1e-5 ? 0 : cooldown - seconds;
            for (const heat of heats.values()) heat.update(seconds);
            if (wanted === selection) wearSecond();
            steady.update(seconds);
            for (const [id, spin] of spins) spin.update(seconds, id === selection && triggered && (heatOf()?.ready ?? true) ? 1 : 0);
            showGun();
            triggered = false;
            // (how long the gun has been out: a gun put away waits for its next draw, and its first shot after it)
            if (hands.stage === 'holstered' || hands.stage === 'empty') drawn = { since: 0, fresh: true }; else drawn.since += seconds;
            // drawn, a gun points where it aims (or ahead), a melee weapon sits square in the fist; it turns there as it comes up
            const bearing = aiming ? Math.atan2(direction[1], direction[0]) : walker.rotation;
            hands.update(seconds, { turn: () => melee() ? 0 : bearing - physics.rigs.getAnchor(walker, 'hand_r').rotation });
            if (attack && !hands.striking) { attack = null; activeTrace = null; }
            if (held && hands.inHand) {
                const firing = aiming && controls.active('aim_fire') &&
                    (!firesOnRelease() || controls.gamepad.isActive('gamepadRTrigger'));
                const able = !melee() && hands.ready && !holdFire() && (heatOf()?.ready ?? true), wind = winds.get(selection);
                triggered = wind ? wind.update(seconds, { trigger: firing, press: requested, able }) : firing || requested;
                if (able && (wind?.wound ?? true) && (requested || wind?.asked || ((released || firing) && cooldown === 0))) {
                    fire(); wind?.fired();
                    cooldown = waitFor(held.get('fire_interval', .25) * rate());
                }
            }
            for (const [id, wind] of winds) if (id !== selection || !hands.inHand) wind.stop();
            hands.brace(winds.get(selection)?.brace ?? 0);
            for (const [id, whine] of whines) whine.update({ at: walker.position, in_hand: id === selection && hands.inHand, firing: triggered && (winds.get(id)?.wound ?? true) });
            for (const trace of meleeTraces) {
                if (!updateMeleeTrace(trace, walker, trace === activeTrace ? trace.source : null, seconds)) meleeTraces.delete(trace);
            }
            requested = false;
            released = null;
            for (const { shot, way, at } of off.splice(0)) launch({ ...shot.packet, position: at, rotation: Math.atan2(way[1], way[0]), direction: way }, { ...shot.seen, bounces: shot.bounces - 1 });
            for (const [id, shot] of projectiles) {
                if (updateTrail(shot, seconds)) continue;
                shot.trace.destroy();
                projectiles.delete(id);
            }
        },
        gameplayPaused() { released = null; queuedPunch = false; },
        levelLeaving() {
            for (const wind of winds.values()) wind.stop(0);
            for (const whine of whines.values()) whine.stop();
            hands.clear(); spare_hands.clear(); shown_second = '';
            if (rig.getClock(GUARD)) rig.stop(GUARD);
            person.stand(null);
            attack = null;
            activeTrace = null;
            landing = null;
            held = null; heldItems = [];
            wanted = 'none';
            selection = 'none';
            requested = false;
            released = null;
            comboStep = 0;
            queuedPunch = false;
            guarding = false;
            sincePunch = Infinity;
            meleeTraces.clear();
            projectiles.clear();
        }
    };
}
