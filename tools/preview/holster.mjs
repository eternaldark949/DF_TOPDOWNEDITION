// Drawing a weapon from where it is carried and putting it back: the weapon's `holster` names a place in the
// game's `weapons:holsters` (a hip holster, a sling on the back, a sheath, the belt), which says where on the
// body it rides (`spots`, one per hand that holds it), the pose the hands reach it in (`reach`) and how long the
// reach and the draw take. The hands reach it, take it (it moves from the body to the hand), and come up into the
// weapon's hold; putting it away runs the other way and lets the arms go back to the walk.
const HOLSTERS = 'weapons:holsters';

/** The clip a weapon is held in, drawn: its own `hold_clip`, a blade's guard, other melee's hold, or its family's hold (`hold`, pistol by default). */
export function holdClip(data) {
    if (data.hold_clip) return data.hold_clip;
    if (data.swing_trail) return (data.attack_clip ?? 'slash') + '_guard';
    if (data.effect === 'slash' || data.effect === 'strike') return 'melee_hold';
    return (data.hold ?? 'pistol') + '_hold';
}

/** Where weapon `id` is carried and how it is drawn: its holster place from the registry, with its hold clip. */
export function holsterFor(registry, id) {
    const data = registry.getTemplate('weapons:' + id).data, places = registry.getResource(HOLSTERS).places;
    const place = places[data.holster];
    if (!place) throw new TypeError(`Weapon ${id} has no holster place (${data.holster})`);
    if (place.spots.length !== place.hands.length) throw new TypeError(`Holster ${data.holster} needs one spot per hand`);
    return { ...place, name: data.holster, hold: holdClip(data) };
}

/**
 * One person's carried weapon. `rig` is their rig, `body` their entity, `layer` the stance layer the reach and hold
 * poses play on and `mask` the joints each moves (`{reach, hold}`).
 * Each step call `update(seconds, {aim})`, `aim(i)` being how weapon i should turn in its hand (its attachment's
 * local rotation) once drawn: taken from the body it keeps the turn it had there, and turns to `aim` as it comes up;
 * put away it turns to lie as it will on the body before it goes back. It returns the stage: 'holstered',
 * 'reaching', 'drawing', 'drawn', 'stowing' or 'releasing'.
 */
export function holster({ registry, physics, rig, body, weapons, layer, mask }) {
    const place = holsterFor(registry, weapons[0].template_id.replace(/^weapons:/, ''));
    let stage = 'holstered', clock = 0, weight = 0, from = [];
    const hand = i => physics.rigs.getAnchor(body, 'hand_' + place.hands[i]);
    const toBody = () => weapons.forEach((weapon, i) => { if (weapon.parent) weapon.detach(); body.attach(weapon, place.spots[i]); });
    // taken in hand as it lay on the body, so it does not jump
    const toHands = () => weapons.forEach((weapon, i) => { const turn = weapon.rotation - hand(i).rotation; from[i] = turn; weapon.detach(); body.attach(weapon, { rotation: turn, rig_anchor: 'hand_' + place.hands[i] }); });
    // how it lies on the body, in the hand's frame
    const stowed = i => physics.rigs.getAnchor(body, place.spots[i].rig_anchor).rotation + place.spots[i].rotation - hand(i).rotation;
    const turnTo = (i, a, b, k) => { const d = Math.atan2(Math.sin(b - a), Math.cos(b - a)), e = k * k * (3 - 2 * k), turn = a + d * e; if (Math.abs(turn - physics.getAttachmentState(weapons[i]).anchor_offset_rotation) > 1e-5) physics.setAttachmentPose(weapons[i], { local_rotation: turn }); };
    toBody();
    const api = {
        place,
        get stage() { return stage; },
        /** True once the weapon is in hand and up in its hold. */
        get ready() { return stage === 'drawn'; },
        /** True while the weapon is in the hand (drawing, drawn, or on its way back). */
        get inHand() { return stage === 'drawing' || stage === 'drawn' || stage === 'stowing'; },
        /** Starts drawing (from the body, or turning back from putting it away). */
        draw() {
            if (stage === 'holstered' || stage === 'releasing') { rig.play(place.reach, { layer, mask: mask.reach, fade: place.reach_time }); rig.setLayerWeight(layer, 1); stage = 'reaching'; clock = 0; }
            else if (stage === 'stowing') { rig.play(place.hold, { layer, mask: mask.hold, fade: place.draw_time }); from = weapons.map(weapon => physics.getAttachmentState(weapon).anchor_offset_rotation); stage = 'drawing'; clock = 0; }
            return api;
        },
        /** Starts putting it away (or turning back from drawing it). */
        stow() {
            if (stage === 'drawn' || stage === 'drawing') { rig.play(place.reach, { layer, mask: mask.reach, fade: place.reach_time }); from = weapons.map(weapon => physics.getAttachmentState(weapon).anchor_offset_rotation); stage = 'stowing'; clock = 0; }
            else if (stage === 'reaching') { stage = 'releasing'; clock = 0; weight = 1; }
            return api;
        },
        update(seconds, { aim = () => 0 } = {}) {
            clock += seconds;
            if (stage === 'reaching' && clock >= place.reach_time) { toHands(); rig.play(place.hold, { layer, mask: mask.hold, fade: place.draw_time }); stage = 'drawing'; clock = 0; }
            else if (stage === 'drawing' && clock >= place.draw_time) stage = 'drawn';
            else if (stage === 'stowing' && clock >= place.reach_time) { toBody(); stage = 'releasing'; clock = 0; weight = 1; }
            else if (stage === 'releasing') {
                weight = Math.max(0, 1 - clock / place.draw_time);
                if (weight > 0) rig.setLayerWeight(layer, weight); else { rig.stop(layer); stage = 'holstered'; }
            }
            if (stage === 'drawing') weapons.forEach((_, i) => turnTo(i, from[i], aim(i), Math.min(1, clock / place.draw_time)));
            else if (stage === 'drawn') weapons.forEach((_, i) => turnTo(i, aim(i), aim(i), 1));
            else if (stage === 'stowing') weapons.forEach((_, i) => turnTo(i, from[i], stowed(i), Math.min(1, clock / place.reach_time)));
            return stage;
        },
        /** Puts it straight back on the body with no animation (leaving a level, swapping weapons). */
        reset() { toBody(); if (rig.getClock(layer)) rig.stop(layer); stage = 'holstered'; clock = 0; return api; }
    };
    return api;
}
