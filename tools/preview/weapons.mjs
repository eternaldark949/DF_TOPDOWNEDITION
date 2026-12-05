// Preview controls exercise the game's weapon art without involving mission or inventory state.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { shotSteps } from './shot-effects.mjs';
import { meleeTrace, updateMeleeTrace } from './melee-effects.mjs';
import { holster, holsterFor } from './holster.mjs';

const CATALOG = 'weapons:catalog';
const STANCE = 'weapon_stance';
const ATTACK = 'weapon_attack';
const HIPS = 'weapon_hips';   // a strike's hips and feet, added on top of the walk or the stance
const KICK = 'weapon_kick';   // a shot's kick back through the body
const LEG_JOINTS = ['pelvis', 'hip_l', 'knee_l', 'foot_l', 'hip_r', 'knee_r', 'foot_r'];
const KICK_CLIP = 'shot_kick', KICK_FULL = 3;   // px: the torso's push back at the clip's full weight
const UNARMED_STANCE = 'stance_boxing';
// Carried at the ready while walking (not aiming, striking or shooting), a gun swings with the steps: `carry_sway`,
// added over the hold on the walk's clock, full at SWAY_FULL px/s and less as she slows, fading over SWAY_FADE s.
const SWAY = 'weapon_sway', SWAY_CLIP = 'carry_sway', SWAY_FULL = 110, SWAY_FADE = .2, SWAY_ORDER = 1;   // (over the hold, at order 0)
const ATTACK_SLOWING = .3;   // s after a shot that it still counts as attacking (and walks shorter)
const ARM_JOINTS = ['shoulder_l', 'elbow_l', 'hand_l', 'shoulder_r', 'elbow_r', 'hand_r'];
const ATTACK_JOINTS = [...ARM_JOINTS, 'torso'];
const GUN_JOINTS = [...ATTACK_JOINTS, 'head'];
const UNARMED_COMBO = ['unarmed_jab', 'unarmed_jab', 'unarmed_cross', 'unarmed_hook', 'unarmed_uppercut'];
const COMBO_WINDOW = .85;
const GUARD_EASE = .06;   // s: a punch from the knuckles' own guard eases in and back out over this
const JAB_TRAIL = { cut: [.015, .084], span: .069, life: .22, copies: 3 };
const HOOK_TRAIL = { cut: [.036, .14], span: .104, life: .32, copies: 4 };

export function weaponChoices(registry) {
    return [{ value: 'none', text: 'Unarmed' }, ...registry.getResource(CATALOG).entries.map(id => ({
        value: id, text: registry.getTemplate('weapons:' + id).data.label
    }))];
}

export function previewWeapons(engine, registry, person) {
    const { physics, controls } = engine.basement;
    const { ui } = engine;
    const walker = person.entity, rig = physics.rigs.getRig(walker);
    const clips = registry.getResource('wardrobe:preview_combat_clips').clips;
    for (const clip of clips) rig.addClip(clip);
    const known = new Set(clips.map(clip => clip.clip_id)), kickTime = clips.find(clip => clip.clip_id === KICK_CLIP)?.duration ?? 0;
    let sinceShot = Infinity;
    let sway = 0;
    const projectiles = new Map();
    const effects = new Map();
    const meleeTraces = new Set();
    let held = null;
    let offhand = null;
    let carried = null;   // the holster: where the weapon rides, and drawing it from there and putting it back
    let selection = 'none';
    let wanted = 'none';   // the weapon picked: put the one in hand away first, then draw it
    let requested = false;
    let released = null;
    let cooldown = 0;
    let attack = null;
    let recovered = false;
    let nextSide = 'left';
    let sincePunch = Infinity;
    let activeTrace = null;
    let comboStep = 0;
    let queuedPunch = false;
    let guarding = false;
    let easing = 0;   // the punch layer fading back to the guard (its weight left), or 0

    const aimDirection = () => released ?? controls.direction('aim');
    const melee = () => held?.get('effect') === 'slash' || held?.get('effect') === 'strike';
    const bladeClip = () => held?.get('swing_trail') ? held.get('attack_clip', 'slash') : null;
    const firesOnRelease = () => Boolean(held?.get('fire_on_release'));
    // a melee hold moves the arms, unless the weapon has its own hold (the knuckles' boxing guard turns the body too)
    const holdMask = () => melee() && !held.get('hold_clip') ? ARM_JOINTS : GUN_JOINTS;

    function resetAttack() {
        if (rig.getClock(ATTACK)) rig.stop(ATTACK);
        if (rig.getClock(HIPS)) rig.stop(HIPS);
        easing = 0;
        attack = null;
        recovered = false;
        activeTrace = null;
    }

    function equip(id) {
        resetAttack();
        if (rig.getClock(STANCE)) rig.stop(STANCE);
        held?.destroy();
        offhand?.destroy();
        offhand = null;
        carried = null;
        held = id === 'none' ? null : engine.createEntity({ template: 'weapons:' + id });
        if (held && holsterFor(registry, id).hands.length > 1) offhand = engine.createEntity({ template: 'weapons:' + id });   // (a pair, one in each hand)
        // a new weapon starts where it is carried, and is drawn from there
        if (held) carried = holster({
            registry, physics, rig, body: walker, weapons: offhand ? [held, offhand] : [held], layer: STANCE,
            mask: { reach: GUN_JOINTS, hold: holdMask() }
        }).draw();
        selection = id;
        cooldown = 0;
        nextSide = 'left';
        sincePunch = Infinity;
        comboStep = 0;
        queuedPunch = false;
        guarding = false;
    }

    function startAttack() {
        if (!held) {
            if (sincePunch > COMBO_WINDOW) comboStep = 0;
            attack = UNARMED_COMBO[comboStep];
            comboStep = (comboStep + 1) % UNARMED_COMBO.length;
            queuedPunch = false;
            sincePunch = 0;
            rig.play(attack, { layer: ATTACK, mask: ATTACK_JOINTS, fade: .025 });
            hips();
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
            attack = punch.clip; hand = 'hand_' + punch.hand; profile = punch.trail === 'hook' ? HOOK_TRAIL : JAB_TRAIL;
        } else {
            const side = nextSide;
            nextSide = side === 'left' ? 'right' : 'left';
            attack = (blade ?? 'punch') + '_' + side;
            if (!blade && side === 'left') hand = 'hand_l';
            profile = blade ? held.get('swing_trail') : JAB_TRAIL;
        }
        // from a guard of its own the punch eases in from it, and eases back out when it recovers
        const own = Boolean(held?.get('hold_clip'));
        rig.play(attack, { layer: ATTACK, mask: ATTACK_JOINTS, fade: own ? GUARD_EASE : 0, restart: true });   // (a second jab while the first eases out starts over)
        hips();
        if (own) { rig.setLayerWeight(ATTACK, 1); easing = 0; }
        cooldown = held?.get('fire_interval', .25) ?? .25;
        activeTrace = meleeTrace(engine, walker, physics.rigs.getAnchor(walker, hand), profile);
        activeTrace.source = blade
            ? () => held.toWorld(profile.edge.map(value => value * .95))
            : () => physics.rigs.getAnchor(walker, hand).position;
        meleeTraces.add(activeTrace);
    }

    // walking with a gun at the ready, it swings with her steps (following the walk's clock, so in step with her feet)
    function swing(aiming) {
        const [vx, vy] = walker.linear_velocity, speed = Math.hypot(vx, vy), base = rig.getClock();
        const want = held && !melee() && carried.ready && !aiming && !attack && sinceShot >= ATTACK_SLOWING && base?.clip_id === person.walk_clip ? Math.min(1, speed / SWAY_FULL) : 0;
        const was = sway;
        sway = want > sway ? Math.min(want, sway + physics.config.fixed_step / SWAY_FADE) : Math.max(want, sway - physics.config.fixed_step / SWAY_FADE);
        if (sway <= 0) { if (rig.getClock(SWAY)) rig.stop(SWAY); return; }
        if (!rig.getClock(SWAY)) rig.play(SWAY_CLIP, { layer: SWAY, additive: true, mask: ['torso', 'head'], weight: sway, order: SWAY_ORDER, follow: 'base' });
        else if (sway !== was) rig.setLayerWeight(SWAY, sway);
    }

    // the strike's hips and feet (its `_hips` clip), added over whatever the legs are doing; it ends with the strike
    function hips() {
        if (rig.getClock(HIPS)) rig.stop(HIPS);   // (stopped, it plays again last, after the stance)
        if (known.has(attack + '_hips')) rig.play(attack + '_hips', { layer: HIPS, additive: true, mask: [...LEG_JOINTS, 'torso'] });
    }

    function fire() {
        const { effect, effect_scale, muzzle, projectile, color, trail, core, trail_color, streak_length, kick = 0 } = held.data;
        sinceShot = 0;
        // a shot's kick rocks the weight back, as far as the weapon's `kick` (px); a pistol's has none
        if (kick > 0) { if (rig.getClock(KICK)) rig.stop(KICK); rig.play(KICK_CLIP, { layer: KICK, additive: true, mask: ['torso', 'pelvis'], weight: Math.min(1, kick / KICK_FULL) }); }
        const position = held.toWorld(muzzle), rotation = held.rotation, elevation = held.world_elevation;
        const look = { values: { color, core } };
        const flash = engine.createEntity({ template: 'weapons:' + effect, position, rotation, elevation, look: { ...look, scale: effect_scale } });
        const lifetime = flash.get('lifetime');
        effects.set(flash, { lifetime, remaining: lifetime, scale: effect_scale, fade: effect === 'flash' });
        if (!projectile) return;
        const round = engine.createEntity({
            template: projectile, position, rotation, elevation, look,
            owner_id: walker.entity_id, direction: [Math.cos(rotation), Math.sin(rotation)]
        });
        const trace = engine.createEntity({ template: 'engine:decoration', position, elevation, look: { layer: 4 } });
        const style = registry.getResource(trail);
        projectiles.set(round.entity_id, {
            round, trace, points: [[0, 0]], style, color, core, trail_color, streak_length,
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
        get attacking() { return Boolean(attack) || sinceShot < ATTACK_SLOWING; },
        releaseShot(direction) { released = direction; },
        attach(context) {
            context.defer(ui.on('preview_fire', () => { requested = true; }));
            context.defer(physics.on('animationMarker', ({ body, layer, clip_id, name }) => {
                if (body.body_id !== walker.entity_id || layer !== ATTACK || clip_id !== attack) return;
                if (name === 'recovered') recovered = true;
            }));
            context.defer(physics.on('projectileHit', ({ body, world_point, sensor_only }) => {
                const shot = projectiles.get(body.body_id);
                if (shot && !sensor_only) shot.hit = world_point;
            }));
        },
        beforePhysics() {
            wanted = ui.getValue('preview_weapon');
            // a different weapon: the one in hand goes away first
            if (wanted !== selection) { if (carried && carried.stage !== 'holstered') carried.stow(); else equip(wanted); }
            if (carried && wanted === selection && controls.justActivated('holster')) carried.stage === 'drawn' || carried.stage === 'drawing' || carried.stage === 'reaching' ? carried.stow() : carried.draw();
            requested ||= controls.justActivated('preview_fire');
            const aiming = aimDirection().some(Boolean);
            const attackHeld = controls.active('preview_fire') || (aiming && controls.active('aim_fire'));
            // aiming or attacking with the weapon put away draws it
            if (carried && wanted === selection && (aiming || attackHeld || requested) && (carried.stage === 'holstered' || carried.stage === 'releasing' || carried.stage === 'stowing')) carried.draw();
            if (held) {
                if (carried.ready) {   // (reaching for it and putting it away, the holster poses the arms)
                    const family = held.get('hold', 'pistol');
                    const blade = bladeClip();
                    const pose = held.get('hold_clip') ?? (blade ? blade + '_guard' : melee() ? 'melee_hold' : family + (aiming ? '_aim' : '_hold'));
                    const fade = family === 'sniper' ? (aiming ? .25 : .20) : .12;
                    rig.play(pose, { layer: STANCE, mask: holdMask(), fade });
                }
            } else {
                if (requested && attack) queuedPunch = true;
                const guardNow = Boolean(attack || requested || attackHeld || queuedPunch || sincePunch <= COMBO_WINDOW);
                if (guardNow !== guarding) {
                    rig.play(guardNow ? 'unarmed_guard' : 'unarmed_release', { layer: STANCE, mask: ATTACK_JOINTS, fade: .15 });
                    guarding = guardNow;
                }
            }
            swing(aiming);
            // the legs: the weapon's stance once it is in hand, the boxer's while guarding unarmed, else none
            person.stand(held ? (carried.inHand ? held.get('stance', null) : null) : guarding ? UNARMED_STANCE : null);
            if ((!held || (melee() && carried.ready)) && !attack && cooldown <= 1e-8 && (requested || attackHeld || queuedPunch)) startAttack();
        },
        afterPhysics(context, seconds) {
            sincePunch += seconds;
            sinceShot += seconds;
            const kicked = rig.getClock(KICK);
            if (kicked && kicked.time >= kickTime) rig.stop(KICK);
            for (const [effect, shot] of effects) {
                shot.remaining -= seconds;
                if (shot.remaining <= 1e-8) {
                    effect.destroy();
                    effects.delete(effect);
                } else if (shot.fade) {
                    const ratio = shot.remaining / shot.lifetime;
                    const look = effect.get('look');
                    effect.set('look', { ...look, scale: shot.scale * (.7 + .3 * ratio),
                        values: { ...look.values, fade: .35 + .65 * ratio } });
                }
            }
            const direction = aimDirection(), aiming = direction.some(Boolean);
            cooldown = Math.max(0, cooldown - seconds);
            if (held) {
                // drawn, a gun points where it aims (or ahead), a melee weapon sits square in the fist; the holster turns it there as it comes up
                const bearing = aiming ? Math.atan2(direction[1], direction[0]) : walker.rotation;
                carried.update(seconds, { aim: () => melee() ? 0 : bearing - physics.rigs.getAnchor(walker, 'hand_r').rotation });
            }
            if (held && carried.inHand) {
                const firing = aiming && controls.active('aim_fire') &&
                    (!firesOnRelease() || controls.gamepad.isActive('gamepadRTrigger'));
                if (!melee() && carried.ready && (requested || ((released || firing) && cooldown === 0))) {
                    fire();
                    cooldown = held.get('fire_interval', .25);
                }
            }
            for (const trace of meleeTraces) {
                if (!updateMeleeTrace(trace, walker, trace === activeTrace ? trace.source : null, seconds)) meleeTraces.delete(trace);
            }
            if (recovered && held?.get('hold_clip')) { attack = null; recovered = false; activeTrace = null; easing = 1; if (rig.getClock(HIPS)) rig.stop(HIPS); }
            else if (recovered) resetAttack();
            if (easing > 0) { easing = Math.max(0, easing - seconds / GUARD_EASE); if (easing > 0) rig.setLayerWeight(ATTACK, easing); else rig.stop(ATTACK); }
            requested = false;
            released = null;
            for (const [id, shot] of projectiles) {
                if (updateTrail(shot, seconds)) continue;
                shot.trace.destroy();
                projectiles.delete(id);
            }
        },
        gameplayPaused() { released = null; queuedPunch = false; },
        levelLeaving() {
            resetAttack();
            if (rig.getClock(STANCE)) rig.stop(STANCE);
            if (rig.getClock(KICK)) rig.stop(KICK);
            if (rig.getClock(SWAY)) rig.stop(SWAY);
            sway = 0;
            person.stand(null);
            sinceShot = Infinity;
            held = null;
            offhand = null;
            carried = null;
            wanted = 'none';
            selection = 'none';
            requested = false;
            released = null;
            comboStep = 0;
            queuedPunch = false;
            guarding = false;
            sincePunch = Infinity;
            effects.clear();
            meleeTraces.clear();
            projectiles.clear();
        }
    };
}
