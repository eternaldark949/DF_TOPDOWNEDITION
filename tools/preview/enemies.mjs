// The preview's enemies: the game's enemy forces (src/game/mechanics/enemies.mjs) with humanoid bodies holding their
// guns in hand, a telegraph line while one lines up a shot, and hit and death sounds. The `G` key (or the dev bar's
// button) brings a ganger in near the walker, every third an elite; B the Gatling Gunner; `?enemies=N` brings N on
// every map entered.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { carrier } from '../../src/engine/penthouse/index.mjs';
import { makePerson } from '../../src/game/mechanics/person.mjs';
import { enemyForces } from '../../src/game/mechanics/enemies.mjs';
import { censerSwing, chainLaid, ritesLight, wardenRegalia } from '../../src/game/mechanics/warden-regalia.mjs';
import { enemyDress } from '../../src/game/mechanics/enemy-wear.mjs';
import { catWhip, showTools } from '../../src/game/mechanics/cat-whip.mjs';
import { braidLash, showBraid } from '../../src/game/mechanics/braid-lash.mjs';
import { meltShare, tellMarks, tellPoses } from '../../src/game/mechanics/tells.mjs';
import { wingShow, wearWings } from '../../src/game/mechanics/wings.mjs';
import { barrelHeat, barrelSpin, showHeat } from '../../src/game/mechanics/barrel-heat.mjs';
import { captiveBody } from '../../src/game/mechanics/captive-body.mjs';
import { handlingOf } from './weapons.mjs';

const KIT = 'weapons:carry';
const GALE_WIND = 34, GALE_BLOWS = .16, DASH_BLOWS = .2;   // how hard her Wing Gale blows her own hair and train, and for how many seconds
const FIRING = .35;   // seconds after a shot a gun with `barrel_heat` counts as still firing (the Gatling Gunner's, a shot every .2)
const DROP = [[-12, 22], [-12, -22]];   // where a fallen body's guns land, in its own frame (beside its right hand, then its left)
const SETTLE = .7;   // seconds a fallen body may still slide from the killing hit: its guns follow it till then
const TELEGRAPH_LENGTH = 260;   // world units the aim line reaches at its fullest
const EYE_JOINTS = ['head', 'torso', 'shoulder_l', 'elbow_l', 'hand_l'];
const CHANT_JOINTS = [...EYE_JOINTS, 'shoulder_r', 'elbow_r', 'hand_r'];
const HIT_SOUNDS = { shot: 'sounds:crunch', blunt: 'sounds:crunch', cut: 'sounds:cut' };

export function previewEnemies(engine, registry, { target, blocks_sight = null, hazards = null, flame = () => false }) {
    const physics = engine.basement.physics;
    const clips = registry.getResource('wardrobe:preview_combat_clips').clips, hunterTells = registry.getResource('wardrobe:hunter_tells').clips;
    function makeBody(kind, at, rotation, values, weapon, variant) {
        // the record says which body: `body: 'drone'` a hovering shell, else a humanoid, `body_scale` times her size (a
        // warden: twice hers, in its variant's mantle and trim, steel where skin would be: its record's looks)
        if (kind.body === 'drone') return droneBody(kind, at, rotation);
        if (kind.body === 'captive') return captiveBody(engine, kind, at, rotation, target);
        const guise = variant ? kind.variants?.[variant] ?? null : null;
        // dressed as its record's `dress` says (classic's looks: enemy-wear.mjs), on the walker's body (its skeleton
        // carries hair, hats and horns); a record with none keeps the plain humanoid in its look's colours
        const worn = guise?.dress ?? kind.dress, dress = worn ? enemyDress(worn) : null;
        const person = makePerson(engine, { template: dress ? 'wardrobe:preview_walker' : 'engine:humanoid', at, face: rotation, name: 'enemy',
            record: { values: values ?? {}, ...(dress ?? {}) } });
        if (kind.body_scale) person.entity.scaleTo(kind.body_scale);
        const rig = physics.rigs.getRig(person.entity);
        for (const clip of clips) rig.addClip(clip);
        const tellClips = kind.warden ? registry.getResource(kind.warden.clips).clips : kind.tells || kind.lash ? hunterTells : null;
        for (const clip of tellClips ?? []) rig.addClip(clip);
        const arms = tellClips ? tellPoses(rig, tellClips) : null;
        const hands = new carrier(physics, person, { kit: KIT }), data = registry.getTemplate(weapon).data;
        const items = kind.unarmed ? [] : registry.getResource(KIT).places[data.holster].hands.map(() => engine.createEntity({ template: weapon }));   // (Lilitu carries no gun)
        if (items.length) hands.equip(items, handlingOf(data));
        const line = engine.createEntity({ template: 'engine:decoration', position: at, look: { layer: 4 } });
        const regalia = wardenRegalia(person.entity);
        let dead = false, drawn = false, dropped = [], faded = 0, laid = 0;
        // a gun with `barrel_heat` glows molten as it fires (classic's Gatling Gunner), and cools after, on the floor too
        // and with `barrel_spin` its barrels spin, winding up as it lines up a shot (its telegraph) and running down after
        const barrels = data.barrel_heat ? barrelHeat(data.barrel_heat) : null, spin = data.barrel_spin ? barrelSpin(data.barrel_spin) : null;
        const wings = kind.wings ? wingShow(kind.wings) : null;   // folded away until a move opens them
        // her cat o' nine tails: at her hip, or in her left hand while it winds up and cracks
        const cat = kind.cat ? catWhip(kind.cat, kind.whip.far, kind.tells.whip) : null, braid = kind.lash ? braidLash(kind.lash, kind.whip.far) : null, lash = cat || braid ? engine.createEntity({ template: 'engine:decoration', position: at, look: { layer: 5, lean: person.entity.get('look').lean ?? 1 } }) : null;   // (leaning as her body does, so it stays in her hand, or on her head)
        let chanting = false, cramped = false, covering = 0, seared = null;   // (how far its arm is over its eyes: scorch.mjs; and the light on that arm and its face)
        /** The torch's light caught on a demon's arm and face: a black shape on a dark floor would hide both. `heat` 0 to 1, and gone at no `cover`. */
        const showSeared = (cover, heat) => {
            if (cover <= 0) { if (seared && !seared.destroyed) seared.destroy(); seared = null; return; }
            const e = person.entity, head = physics.rigs.getAnchor(e, 'head'), a = e.rotation, c = Math.cos(a), n = Math.sin(a), at = (f, l) => [f * c + l * n, f * n - l * c];
            const bend = Array.from({ length: 11 }, (_, i) => { const t = i / 10, u = 1 - t; return at(-2 * u * u + 2 * u * t * 15 + t * t * 9, 12 * u * u + 2 * u * t * 11 - t * t * 6); });   // (from its left shoulder, round its elbow, across its eyes)
            const arm = (stroke, line_width) => ({ shape: 'line', points: bend, stroke, line_width, line_cap: 'round', line_join: 'round', blend: 'add' }), face = at(7, 0), k = (.35 + .65 * heat) * cover;
            if (!seared || seared.destroyed) seared = engine.createEntity({ template: 'engine:decoration', position: head.position, look: { layer: 6 } });
            physics.updateBody(seared, { position: head.position, rotation: 0, elevation: head.height + 2 });
            seared.set('components', readComponents([{ name: 'seared', layers: [{ layer: 0, solid: false, steps: [
                { shape: 'circle', x: face[0], y: face[1], radius: 17, blend: 'add', fill: { type: 'radial', from: face, inner_radius: 0, to: face, outer_radius: 17, stops: [[0, `rgba(255,196,110,${(.75 * k).toFixed(2)})`], [.4, `rgba(255,110,40,${(.35 * k).toFixed(2)})`], [1, 'rgba(255,60,20,0)']] } },
                arm(`rgba(255,120,50,${(.4 * k).toFixed(2)})`, 6.5), arm(`rgba(255,214,150,${(.9 * k).toFixed(2)})`, 2.2)] }] }]));
        };
        let blowing = false, melted = 1, stepped = false, lashed = false, sweeping = false, laidOut = true;
        const showLash = steps => { if (steps.length || lashed) lash.set('components', readComponents(steps.length ? [{ name: 'lash', layers: [{ layer: 0, solid: false, steps }] }] : [])); lashed = steps.length > 0; };
        if (cat) showTools(person.entity, null, false);
        let sinceShot = Infinity;
        const cool = (seconds, enemy) => {
            if (!barrels && !spin) return;
            sinceShot += seconds;
            const firing = !dead && sinceShot < FIRING, tell = !dead && enemy?.brain?.telegraph ? enemy.brain.telegraph.share ?? 0 : 0;
            barrels?.update(seconds, firing);
            spin?.update(seconds, firing ? 1 : tell * tell * (3 - 2 * tell));
            showHeat((dead ? dropped : items).filter(e => !e.destroyed), barrels?.heat ?? 0, spin?.turn ?? 0);
        };
        // a fallen body's guns on the floor beside it, in its own frame (a gun still coming out of the hand, its
        // attachment yet to let go, is laid down on a later frame: a body still held may not be moved)
        const layDown = () => {
            const scale = kind.body_scale ?? 1, [x, y] = person.entity.position, f = person.entity.rotation, c = Math.cos(f), s = Math.sin(f);
            laid = 0;
            dropped.forEach((item, i) => {
                if (item.destroyed) { laid++; return; }
                const held = physics.getAttachmentState(item);
                if (held) { if (!held.pending && !held.detaching && item.parent) item.detach(); return; }   // (a hand-over that landed after the fall: let go now)
                laid++;
                const [fx, fy] = DROP[i % DROP.length];
                physics.updateBody(item, { position: [x + (fx * c - fy * s) * scale, y + (fx * s + fy * c) * scale], rotation: f + 2.2 + i * .7, elevation: 0 });
            });
        };
        return {
            entity: person.entity, turn_speed: person.turn_speed ?? 8,
            get wearing() { return person.wearing; },   // (slot to garment: what its dress put on it)
            heated: () => [person.entity, ...items],   // (in night vision it burns white-hot with its guns: night-heat.mjs)
            // (with no gun, her bolts start before her, at the height of her hands)
            muzzle: () => items.length ? items[0].toWorld(data.muzzle) : person.entity.toWorld([kind.radius + 8, 0]),
            muzzleElevation: () => items.length ? items[0].world_elevation ?? 0 : physics.rigs.getAnchor(person.entity, 'hand_r').height,
            fired: () => { sinceShot = 0; if (items.length) hands.fired(); },
            /** How hot its gun's barrels are (0 to 1), or null for a gun without `barrel_heat`. */
            get heat() { return barrels ? barrels.heat : null; },
            /** How fast its gun's barrels spin (radians a second), or null for a gun without `barrel_spin`. */
            get spin() { return spin ? spin.speed : null; },
            /** Its guns: in hand, or on the floor beside it once it has fallen. */
            get guns() { return (dead ? dropped : items).filter(e => !e.destroyed); },
            // falling (classic's corpses): it turns to face where the killing hit came from, its gun drops beside its right
            // hand and it goes down on its back (`die_back`: a jolt from the hit, the knees go, the arms fly out); then it
            // lies there, fading as the forces say (`enemy.fading`), its gun with it
            die(packet) {
                dead = true; showSeared(0); if (items.length) hands.aim(false); if (melted !== 1) { person.entity.set('look', { ...person.entity.get('look'), opacity: 1 }); melted = 1; } line.set('components', readComponents([])); if (cat) { showLash([]); showTools(person.entity, null, false); } if (braid) { showLash([]); showBraid(person.entity, false); }
                const d = packet?.direction, facing = d ? Math.atan2(-d[1], -d[0]) : person.entity.rotation;
                person.entity.motor?.clearFacing?.();
                { const look = person.entity.get('look'); person.entity.set('look', { ...look, depth: (look.depth ?? 0) - 1 }); }   // (the fallen lie under whoever stands over them: with a depth of its own, a body's parts sort by their heights)
                physics.updateBody(person.entity, { rotation: facing });
                if (items.length) dropped = hands.unequip(); hands.clear();
                layDown();
                person.perform('die_back', { fade: .06 });
            },
            updateState(seconds, enemy) {
                cool(seconds, enemy);
                if (wings) wearWings(person.entity, wings.updateState(seconds, dead ? null : enemy?.brain?.pose, enemy?.brain?.tell ? (enemy.brain.tell.at - enemy.brain.tell.from) * (1 - enemy.brain.tell.share) : Infinity));
                if (dead) {
                    if (kind.brain === 'warden') regalia.updateState(seconds, enemy.brain);
                    person.updateState();
                    if ((enemy?.dead_for ?? 0) < SETTLE || laid < dropped.length) layDown();   // (the gun stays beside the body while the hit slides it, and lands once let go)
                    // (its look and its gun's are set only when the fade has moved)
                    const fade = +(1 - (enemy?.fading ?? 0)).toFixed(2);
                    if (fade !== 1 - faded) { faded = 1 - fade; for (const e of [person.entity, ...dropped]) if (!e.destroyed) e.set('look', { ...e.get('look'), opacity: fade }); }
                    return;
                }
                const fighting = enemy.brain.state === 'alert' || enemy.brain.state === 'suppressing' || enemy.brain.state === 'fighting';
                // (a body the map has not streamed in yet has its gun's attachment still pending: it draws once that lands)
                if (items.length) {
                    if (fighting && (hands.stage === 'holstered' || hands.stage === 'stowing') && physics.getAttachmentState(items[0])) hands.draw();
                    hands.aim(fighting && !braid?.out);   // (her arms are the braid's while it swings)
                    hands.update(seconds, { turn: () => (enemy.brain.telegraph?.angle ?? person.entity.rotation) - physics.rigs.getAnchor(person.entity, 'hand_r').rotation });
                }
                // light it cannot bear (scorch.mjs): its arm over its eyes, and down again as they clear
                { const want = enemy.eyes?.cover > 0 && !braid?.out ? 1 : 0, was = covering;
                    if (want && !was) { rig.play('eyes_covered', { layer: 'eyes', mask: EYE_JOINTS, order: 8, fade: .08, restart: true }); covering = 1; }
                    else if (want) { if (was < 1) rig.setLayerWeight('eyes', covering = 1); }
                    else if (was) { covering = Math.max(0, was - seconds / .22); if (covering) rig.setLayerWeight('eyes', covering); else rig.stop('eyes'); }
                    if (covering || was) showSeared(covering, enemy.eyes?.heat ?? 0); }
                // one of the circle (rite.mjs): its arms raised to the captive, swaying with the chant
                if (!!enemy.brain.chanting !== chanting) { chanting = !chanting; if (chanting) { rig.play('chant', { layer: 'chant', mask: CHANT_JOINTS, order: 6, fade: .4 }); } else rig.stop('chant'); }
                // bubble gut (bubble-fever.mjs): doubled over, a hand to its belly, while a cramp has it
                if ((enemy.gut?.cramp > 0) !== cramped) { cramped = !cramped; if (cramped) rig.play('gut_cramp', { layer: 'gut', mask: EYE_JOINTS, order: 7, fade: .08, restart: true }); else rig.stop('gut'); }
                if (kind.brain === 'warden') regalia.updateState(seconds, enemy.brain);
                arms?.updateState(seconds, enemy.brain.arms, enemy.brain.tell ? enemy.brain.tell.at - enemy.brain.tell.from : null);
                // (after the carrier: a hand-over from holster to hand must not queue behind the body's own requests)
                person.updateState();
                if (cat) {
                    // (the tails leave the end of her grip)
                    const hand = physics.rigs.getAnchor(person.entity, 'hand_l'), reach = 9 * Math.abs(person.entity.world_scale[1]), end = [hand.position[0] + Math.cos(hand.rotation) * reach, hand.position[1] + Math.sin(hand.rotation) * reach];
                    cat.updateState(seconds, enemy.brain, { body: person.entity.position, hand: end }); showTools(person.entity, enemy.brain.pose, cat.out, enemy.brain.strike?.kind === 'claw' ? enemy.brain.strike.age : Infinity);
                    if (cat.out) physics.updateBody(lash, { position: end, rotation: 0, elevation: hand.height });
                    showLash(cat.steps());
                }
                if (braid) {
                    // (her braid is drawn from the back of her head while it swings, over the cloth it stands in for)
                    const head = physics.rigs.getAnchor(person.entity, 'head'), scale = Math.abs(person.entity.world_scale[1]), back = head.rotation + Math.PI;
                    const root = [head.position[0] + Math.cos(back) * 7.5 * scale, head.position[1] + Math.sin(back) * 7.5 * scale];
                    const lashing = enemy.brain.lash || enemy.brain.tell?.kind === 'lash', swing = enemy.brain.lash;
                    if (swing?.kind === 'sweep') laidOut = false;
                    else if (!laidOut && !(swing && swing.share < .6)) { laidOut = true; person.layCloth('hair'); }   // (her hair's own, straight again before it is seen)
                    const cloth = lashing ? physics.findCloth(person.entity, 'hair') : null;
                    const hang = cloth ? physics.getClothPoints(cloth).filter((p, i, all) => i % 3 === 1 || i === all.length - 1) : null;   // (down the middle of her hair's braid, to its tip)
                    braid.updateState(seconds, enemy.brain, { body: person.entity.position, root, back, hang, scale }); showBraid(person.entity, braid.out);
                    const swept = enemy.brain.lash?.kind === 'sweep';
                    if (swept && !sweeping) engine.audio?.playSound('sounds:slash', { at: person.entity.position });
                    sweeping = swept;
                    if (braid.out) {
                        physics.updateBody(lash, { position: root, rotation: 0, elevation: head.height });
                        showLash(braid.steps());
                    } else showLash([]);
                }
                const t = enemy.brain.telegraph, wind = enemy.brain.winding, steps = [];
                let from = person.entity.position;
                if (t && hands.ready) {
                    from = items[0].toWorld(data.muzzle);
                    const reach = TELEGRAPH_LENGTH * (.35 + .65 * t.share);
                    steps.push({ shape: 'line', points: [[0, 0], [Math.cos(t.angle) * reach, Math.sin(t.angle) * reach]], stroke: data.color ?? '#ff0055', line_width: .6 + t.share, alpha: .25 + .5 * t.share, blend: 'add' });
                }
                if (enemy.brain.rites) steps.push(...ritesLight(enemy.brain.rites, from, person.entity.position, kind.radius));
                if (wind && guise) {
                    // a warden's move winding up: a ring in its eyes' colour closing on it (and the hook's line, for Compline)
                    const glow = `rgba(${guise.eye}, ${(.3 + .6 * wind.share).toFixed(2)})`, o = [person.entity.position[0] - from[0], person.entity.position[1] - from[1]];
                    steps.push({ shape: 'ellipse', x: o[0], y: o[1], radius_x: kind.radius * (2.6 - 1.4 * wind.share), radius_y: kind.radius * (2.6 - 1.4 * wind.share), stroke: glow, line_width: 1.5 + 2 * wind.share, blend: 'add' });
                    if (wind.kind === 'ash') steps.push(...censerSwing(wind.share, physics.rigs.getAnchor(person.entity, 'hand_l').position, from));
                    if (wind.kind === 'penance') steps.push(...chainLaid(wind, registry.getResource(wind.hazard), from, person.entity.position));
                    if (wind.kind === 'hook') steps.push({ shape: 'line', points: [o, [o[0] + Math.cos(wind.angle) * 420 * wind.share, o[1] + Math.sin(wind.angle) * 420 * wind.share]], stroke: glow, line_width: 1, blend: 'add' });
                }
                // a hunter's crimson dash trail, or the quiet marks of one with `tells` (Lilitu: tells.mjs)
                const b = enemy.brain;
                // (out of a Shadow Step she faces another way: her hair and train hang behind her as she arrives, and her feet come with her)
                const stepping = b.pose === 'step_go';
                if (stepping && !stepped) { person.releaseFeet(); for (const slot of ['hair', 'train']) person.layCloth(slot); }
                stepped = stepping;
                // (her own gale catches her hair and train)
                // (and a dash leaves them streaming the way she came)
                const gale = b.gust && b.gust.age < GALE_BLOWS ? b.gust.angle : kind.tells && b.dash && b.dash.age < DASH_BLOWS ? Math.atan2(b.dash.from[1] - b.dash.to[1], b.dash.from[0] - b.dash.to[0]) : null, blown = gale !== null;
                if (blown || blowing) { blowing = blown; for (const name of ['hair', 'train']) { const cloth = physics.findCloth(person.entity, name); if (cloth !== null) physics.setClothWind(cloth, blown ? [Math.cos(gale) * GALE_WIND, Math.sin(gale) * GALE_WIND] : [0, 0]); } }
                if (kind.tells) {
                    const solid = +meltShare(b).toFixed(2), look = person.entity.get('look');
                    if (solid !== melted) { person.entity.set('look', { ...look, opacity: solid }); melted = solid; }
                }
                if (kind.tells || b.tell) { if (from === person.entity.position || !steps.length) { from = person.entity.position; steps.push(...tellMarks(b, kind)); } }
                else if (b.dash && b.dash.age < .35) {
                    const k = 1 - b.dash.age / .35;
                    steps.push({ shape: 'line', points: [[b.dash.from[0] - from[0], b.dash.from[1] - from[1]], [b.dash.to[0] - from[0], b.dash.to[1] - from[1]]], stroke: `rgba(200, 20, 50, ${(.7 * k).toFixed(2)})`, line_width: 10 * k, blend: 'add' });
                }
                if (steps.length || drawn) {
                    physics.updateBody(line, { position: from, rotation: 0 });
                    line.set('components', readComponents(steps.length ? [{ name: 'telegraph', layers: [{ layer: 4, solid: false, steps }] }] : []));
                    drawn = steps.length > 0;
                }
            },
            remove() { showSeared(0); hands.clear(); for (const item of items) if (!item.destroyed) item.destroy(); line.destroy(); lash?.destroy(); person.remove(); }
        };
    }
    // A drone (drones.mjs): a black armoured bell with a violet eye at its front, cable tendrils trailing under it and
    // two jointed arms ending in lances. It hangs `lift` over its shadow, drawn larger and fainter while it is still high; the lances
    // light up for a dive; a line shows each move's wind-up, its tether and its beam.
    const VIOLET = '#a469ff', BOLT_HEIGHT = 40;   // (a drone's bolts fly at a person's chest, where they meet whoever they are aimed at)
    const shellOf = lift => readComponents([{ name: 'drone', layers: [{ layer: 0, height: lift, thickness: 4, solid: false, steps: [
        ...[-1, 1].flatMap(side => [
            { shape: 'line', points: [[2, side * 14], [14, side * 22], [30, side * 12]], stroke: '#2a2833', line_width: 3.2, alpha: '$shell' },
            { shape: 'line', points: [[30, side * 12], [46, side * 7]], stroke: VIOLET, line_width: 2, alpha: '$lance', blend: 'add' }]),
        ...[-9, -3, 3, 9].map(y => ({ shape: 'line', points: [[-12, y], [-24, y * 1.4 + 2], [-32, y * 1.1]], stroke: '#1b1a22', line_width: 1.4, alpha: '$shell' })),
        { shape: 'ellipse', x: 0, y: 0, radius_x: 19, radius_y: 17, fill: { type: 'radial', from: [4, -5], inner_radius: 0, to: [0, 0], outer_radius: 19, stops: [[0, '#4a4757'], [.55, '#18171f'], [1, '#07070a']] }, stroke: 'rgba(164, 105, 255, .55)', line_width: 1.3, alpha: '$shell' },
        { shape: 'line', points: [[-14, -9], [-4, -15], [8, -13]], stroke: '#5b5869', line_width: 1, alpha: '$shell' },
        { shape: 'ellipse', x: 15, y: 0, radius_x: 11, radius_y: 11, fill: { type: 'radial', from: [15, 0], inner_radius: 0, to: [15, 0], outer_radius: 11, stops: [[0, 'rgba(216, 184, 255, 1)'], [.4, 'rgba(164, 105, 255, .9)'], [1, 'rgba(164, 105, 255, 0)']] }, alpha: '$eye', blend: 'add' },
        { shape: 'ellipse', x: 15, y: 0, radius_x: 3.2, radius_y: 3.2, fill: '#f4ecff', alpha: '$shell' }] }] }]);
    const SHADOW = readComponents([{ name: 'shadow', layers: [{ layer: 0, solid: false, steps: [{ shape: 'ellipse', x: 0, y: 0, radius_x: '$shadow', radius_y: '$shadow', fill: 'rgba(0, 0, 0, .45)', alpha: '$shade' }] }] }]);
    function droneBody(kind, at, rotation) {
        const lift = kind.drone.flight.lift;
        const entity = engine.createEntity({ kind: 'character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: kind.radius }, components: SHADOW, look: { layer: -20, values: { shadow: 6, shade: .2 } } });
        // (the shell rides on the body as an attachment, so it costs nothing to move; high up, it is drawn larger and fainter)
        const shell = engine.createEntity({ template: 'engine:decoration', position: at, rotation, components: shellOf(lift), look: { layer: 6, values: { shell: 1, eye: .8, lance: 0 } } });
        entity.attach(shell);
        const line = engine.createEntity({ template: 'engine:decoration', position: at, look: { layer: 5 } });
        let dead = 0, last = '', drawn = false;
        const looks = (target, values) => { const look = target.get('look'); target.set('look', { ...look, values: { ...look.values, ...values } }); };
        return {
            entity, turn_speed: 7,
            heated: () => [shell],   // (its shell burns white in night vision, not its shadow)
            muzzle: () => { const f = kind.drone.shell.eye_forward; return [entity.position[0] + Math.cos(entity.rotation) * f, entity.position[1] + Math.sin(entity.rotation) * f]; },
            muzzleElevation: () => BOLT_HEIGHT,
            die() { dead = .001; line.set('components', readComponents([])); },
            updateState(seconds, enemy) {
                const b = enemy.brain, alt = dead ? 0 : b.altitude;
                if (dead) dead += seconds;
                // (look values are set only when they have moved: a still drone redraws nothing)
                const t = b.telegraph, diving = b.state === 'dive', eye = dead ? 0 : Math.min(1, .65 + (t ? .35 * t.share : 0) + (b.eye_hit < .15 ? .35 : 0));
                const values = { shell: dead ? Math.max(0, 1 - dead / 1.5) : Math.min(1, 1.1 - alt * .75), eye: +eye.toFixed(2), lance: diving || b.state === 'recover' ? .9 : t?.kind === 'lance' ? +(.3 + .6 * t.share).toFixed(2) : 0 };
                const shadow = { shadow: +(kind.radius * (.45 + .55 * (1 - alt))).toFixed(1), shade: +((.25 + .75 * (1 - alt)) * (dead ? Math.max(0, 1 - dead / 1.5) : 1)).toFixed(2) };   // (a fallen drone's shadow goes with its shell)
                const key = JSON.stringify([values, shadow]);
                if (key !== last) { last = key; looks(shell, values); looks(entity, shadow); const look = shell.get('look'); shell.set('look', { ...look, scale: +(1 + alt * .9).toFixed(2) }); }
                // the wind-up, the tether and the beam
                const steps = [], from = [Math.cos(entity.rotation) * 15, Math.sin(entity.rotation) * 15];
                if (t && !dead) {
                    const reach = t.kind === 'lance' ? kind.drone.lance.distance : t.kind === 'beam' ? kind.drone.beam.range : 200;
                    steps.push({ shape: 'line', points: [from, [from[0] + Math.cos(t.angle) * reach, from[1] + Math.sin(t.angle) * reach]], stroke: VIOLET, line_width: t.kind === 'beam' ? 1 + 3 * t.share : .6 + t.share, alpha: .2 + .55 * t.share, blend: 'add' });
                }
                if (b.tether) steps.push({ shape: 'line', points: [from, [b.tether.position[0] - entity.position[0], b.tether.position[1] - entity.position[1]]], stroke: '#c9a8ff', line_width: 1.6, alpha: .85, blend: 'add' },
                    { shape: 'ellipse', x: b.tether.position[0] - entity.position[0], y: b.tether.position[1] - entity.position[1], radius_x: 4, radius_y: 4, fill: '#e6d6ff', alpha: .9, blend: 'add' });
                if (b.beam) {
                    const p = [b.beam.from[0] - entity.position[0], b.beam.from[1] - entity.position[1]], q = [b.beam.to[0] - entity.position[0], b.beam.to[1] - entity.position[1]], fade = 1 - b.beam.share;
                    steps.push({ shape: 'line', points: [p, q], stroke: VIOLET, line_width: kind.drone.beam.width * 1.6, alpha: .35 * fade, blend: 'add' }, { shape: 'line', points: [p, q], stroke: '#f1e8ff', line_width: 3, alpha: .9 * fade, blend: 'add' });
                }
                // (an empty line is cleared once, not every step)
                if (steps.length || drawn) {
                    physics.updateBody(line, { position: entity.position, rotation: 0 });
                    line.set('components', readComponents(steps.length ? [{ name: 'drone_lines', layers: [{ layer: 0, solid: false, steps }] }] : []));
                    drawn = steps.length > 0;
                }
            },
            remove() { for (const e of [line, shell, entity]) if (!e.destroyed) e.destroy(); }
        };
    }
    const forces = enemyForces({ engine, target, makeBody, blocks_sight, hazards, flame });
    engine.damage.on('hit', ({ target: hurt, kind, at, crit }) => {
        if (HIT_SOUNDS[kind]) engine.audio.playSound(HIT_SOUNDS[kind], { at });
        if (crit) engine.audio.playSound('sounds:crit', { at });
    });
    /** Brings an enemy (`id`, a ganger by default) in `distance` ahead of `near` (an entity), on clear ground. */
    function bring(near, distance = 260, id = 'enemies:ganger', options = {}) {
        for (let i = 0; i < 12; i++) {
            const angle = near.rotation + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .5;
            const spot = physics.findClearPlacement({ body: near, from: near.position, to: [near.position[0] + Math.cos(angle) * distance, near.position[1] + Math.sin(angle) * distance], query_unmounted: true, include_ghosts: false });
            if (spot && Math.hypot(spot.position[0] - near.position[0], spot.position[1] - near.position[1]) > distance * .5) return forces.spawn(id, spot.position, { rotation: angle + Math.PI, ...options });
        }
        return null;
    }
    return { forces, bring };
}
