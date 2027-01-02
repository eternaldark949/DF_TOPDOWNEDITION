// ===== LV3 PENTHOUSE =====
// A humanoid's hands and what it carries: a weapon (or anything held) rides on the body where its `carry` kit's
// place says, is drawn into the hands and put back, held in its hold or aim clip, stood behind in its stance, and
// moves the body as it is used: a strike turns the hips with it, a shot kicks, and carried at the ready it swings
// with the steps. Everything it plays is data: the kit (a Directory `carry` resource) and each thing's handling.
// When to draw, strike or fire is the game's decision; this only makes the body do it.
import { validateCarry } from '../../directory/index.mjs';

// Its layers, over the humanoid's own (which play at negative orders): the hold, its swing, a strike, the strike's
// lower body, a shot's kick, the brace while it winds up.
const LAYER = Object.freeze({ hold: 'carry_hold', sway: 'carry_sway', strike: 'carry_strike', body: 'carry_body', kick: 'carry_kick', brace: 'carry_brace' });
const ORDER = Object.freeze({ hold: 0, sway: 1, strike: 2, body: 3, kick: 4, brace: 5 });
const HOLD_FADE = .12;   // s: from the hold to the aim and back, unless the handling says otherwise
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const ease = k => k * k * (3 - 2 * k);

export class carrier {
    #physics; #person; #rig; #kit; #clips = new Map(); #missing = new Set();
    #items = []; #handling = null; #place = null; #stage = 'empty'; #clock = 0; #from = []; #pose = null;
    #aiming = false; #strike = null; #sinceShot = Infinity; #sway = 0;

    /**
     * `person` is a humanoid in `physics`; `kit` is a `carry` resource (or its id in the physics' data source):
     * where things ride on the body, and the clips a strike, a shot and a walk add.
     */
    constructor(physics, person, { kit }) {
        this.#physics = physics; this.#person = person; this.#rig = person.rig;
        this.#kit = validateCarry(typeof kit === 'string' ? physics.elements.asset_library.getResource(kit) : kit);
        this.#learn();
    }

    /** The things it carries (entities, one per hand of their place), or an empty list. */
    get items() { return [...this.#items]; }
    /** How they are handled: `{holster, hold_clip, aim_clip?, hold_fade?, aim_fade?, stance?, brace_clip?, kick?, sway?}`, or null. */
    get handling() { return this.#handling; }
    /** Their place on the body (the kit's place, with its `name`), or null. */
    get place() { return this.#place; }
    /** 'empty', 'holstered', 'reaching', 'drawing', 'drawn', 'stowing' or 'releasing'. */
    get stage() { return this.#stage; }
    /** True once what it carries is in hand and up in its hold. */
    get ready() { return this.#stage === 'drawn'; }
    /** True while what it carries is in the hand (drawing, drawn, or on its way back). */
    get inHand() { return this.#stage === 'drawing' || this.#stage === 'drawn' || this.#stage === 'stowing'; }
    /** True while a strike plays (until its clip ends). */
    get striking() { return Boolean(this.#strike && !this.#strike.easing); }
    /** True while it strikes, or for the kit's `sway.settle` s after a shot. */
    get attacking() { return this.striking || this.#sinceShot < (this.#kit.sway?.settle ?? 0); }

    /**
     * Carries `items` (entities, one per hand of the handling's `holster` place), put on the body where the place
     * says; what it carried before is put down first (see `unequip`). Draw them with `draw()`.
     */
    equip(items, handling) {
        const place = this.#kit.places[handling?.holster];
        if (!place) throw new TypeError(`No carry place ${handling?.holster}`);
        if (!Array.isArray(items) || items.length !== place.hands.length) throw new TypeError(`${handling.holster} carries ${place.hands.length} item(s), one per hand`);
        for (const clip of [handling.hold_clip, handling.aim_clip, handling.stance, handling.brace_clip].filter(Boolean)) this.#clip(clip);
        if (this.#items.length) this.unequip();
        this.#items = [...items]; this.#handling = { ...handling }; this.#place = { ...place, name: handling.holster };
        this.#toBody(); this.#stage = 'holstered'; this.#clock = 0; this.#pose = null;
        return this;
    }
    /** Puts down what it carries (taken off the body, its hold and stance let go) and returns it. */
    unequip() {
        const items = this.#items;
        for (const item of items) if (item.parent) item.detach();
        this.#forget();
        return items;
    }
    /** Lets go of everything it plays and forgets what it carried without touching it (leaving a level). */
    clear() {
        for (const layer of Object.values(LAYER)) if (this.#rig.getClock(layer)) this.#rig.stop(layer);
        this.#strike = null; this.#sinceShot = Infinity; this.#sway = 0;
        this.#forget();
        return this;
    }

    /** Starts drawing what it carries (from the body, or turning back from putting it away). */
    draw() {
        const place = this.#place;
        if (this.#stage === 'holstered' || this.#stage === 'releasing') { this.#play(LAYER.hold, place.reach, { fade: place.reach_time, order: ORDER.hold }); this.#rig.setLayerWeight(LAYER.hold, 1); this.#stage = 'reaching'; this.#clock = 0; }
        else if (this.#stage === 'stowing') { this.#pose = this.#holdClip(); this.#play(LAYER.hold, this.#pose, { fade: place.draw_time, order: ORDER.hold }); this.#from = this.#turns(); this.#stage = 'drawing'; this.#clock = 0; }
        return this;
    }
    /** Starts putting it away (or turning back from drawing it). */
    stow() {
        const place = this.#place;
        if (this.#stage === 'drawn' || this.#stage === 'drawing') { this.#play(LAYER.hold, place.reach, { fade: place.reach_time, order: ORDER.hold }); this.#from = this.#turns(); this.#stage = 'stowing'; this.#clock = 0; }
        else if (this.#stage === 'reaching') { this.#stage = 'releasing'; this.#clock = 0; }
        return this;
    }
    /** Holds what it carries in its aim clip (true) or its hold clip (false). */
    aim(on) { this.#aiming = Boolean(on); return this; }

    /**
     * Strikes with `clip` (over the joints it has tracks for), and adds its lower body (the clip named with the
     * kit's `strike_body` suffix, if there is one). `fade` eases it in; `ease` s eases it back out when it ends.
     * `speed` plays it that many times as fast.
     */
    strike(clip, { fade = 0, ease = 0, speed = 1 } = {}) {
        const { duration } = this.#clip(clip);
        this.#play(LAYER.strike, clip, { fade, speed, order: ORDER.strike, restart: true });
        this.#rig.setLayerWeight(LAYER.strike, 1);
        if (this.#rig.getClock(LAYER.body)) this.#rig.stop(LAYER.body);
        const body = this.#kit.strike_body && clip + this.#kit.strike_body;
        if (body && this.#has(body)) this.#play(LAYER.body, body, { additive: true, speed, order: ORDER.body });
        this.#strike = { clip, duration, ease, easing: 0 };
        return this;
    }
    /** A shot was fired: the body kicks back by the handling's `kick` (px, none for 0), and it counts as attacking a moment. */
    fired() {
        this.#sinceShot = 0;
        const kick = this.#handling?.kick ?? 0, kit = this.#kit.kick;
        if (kick > 0 && kit) { if (this.#rig.getClock(LAYER.kick)) this.#rig.stop(LAYER.kick); this.#play(LAYER.kick, kit.clip, { additive: true, weight: Math.min(1, kick / kit.full), order: ORDER.kick }); }
        return this;
    }

    /** Braces the body in the handling's `brace_clip`, added over its hold, as far as `weight` (0 to 1; 0 lets go), while it is drawn. */
    brace(weight) {
        const clip = this.#handling?.brace_clip, k = clip && this.ready ? Math.min(1, Math.max(0, weight)) : 0;
        if (k <= 0) { if (this.#rig.getClock(LAYER.brace)) this.#rig.stop(LAYER.brace); }
        else if (!this.#rig.getClock(LAYER.brace)) this.#play(LAYER.brace, clip, { additive: true, weight: k, order: ORDER.brace });
        else this.#rig.setLayerWeight(LAYER.brace, k);
        return this;
    }

    /**
     * Each step, after the world steps: moves the draw along, ends strikes and kicks, swings what it carries with
     * the walk, and stands the legs in its stance. `turn(i)` is how item i should turn in its hand once drawn (its
     * attachment's local rotation): taken from the body it keeps the turn it had there and turns to `turn` as it
     * comes up; put away, it turns to lie as it will on the body. Returns the stage.
     */
    update(seconds, { turn = () => 0 } = {}) {
        this.#sinceShot += seconds;
        this.#ending(seconds);
        if (!this.#items.length) return this.#stage;
        const place = this.#place;
        this.#clock += seconds;
        if (this.#stage === 'reaching' && this.#clock >= place.reach_time) { this.#toHands(); this.#pose = this.#holdClip(); this.#play(LAYER.hold, this.#pose, { fade: place.draw_time, order: ORDER.hold }); this.#stage = 'drawing'; this.#clock = 0; }
        else if (this.#stage === 'drawing' && this.#clock >= place.draw_time) this.#stage = 'drawn';
        else if (this.#stage === 'stowing' && this.#clock >= place.reach_time) { this.#toBody(); this.#stage = 'releasing'; this.#clock = 0; }
        else if (this.#stage === 'releasing') {
            const weight = Math.max(0, 1 - this.#clock / place.draw_time);
            if (weight > 0) this.#rig.setLayerWeight(LAYER.hold, weight); else { this.#rig.stop(LAYER.hold); this.#stage = 'holstered'; }
        }
        if (this.#stage === 'drawn') {   // its hold or its aim
            const pose = this.#holdClip();
            if (pose !== this.#pose) { this.#play(LAYER.hold, pose, { fade: (this.#aiming ? this.#handling.aim_fade : this.#handling.hold_fade) ?? HOLD_FADE, order: ORDER.hold }); this.#pose = pose; }
        }
        if (this.#stage === 'drawing') this.#items.forEach((_, i) => this.#turnTo(i, this.#from[i], turn(i), Math.min(1, this.#clock / place.draw_time)));
        else if (this.#stage === 'drawn') this.#items.forEach((_, i) => this.#turnTo(i, turn(i), turn(i), 1));
        else if (this.#stage === 'stowing') this.#items.forEach((_, i) => this.#turnTo(i, this.#from[i], this.#stowed(i), Math.min(1, this.#clock / place.reach_time)));
        this.#swing(seconds);
        this.#person.stand(this.inHand ? this.#handling.stance ?? null : null);
        return this.#stage;
    }

    // a strike that has run its clip eases out (or stops), its lower body with it; a kick stops when it has played
    #ending(seconds) {
        const strike = this.#strike, rig = this.#rig;
        if (strike && !strike.easing && (rig.getClock(LAYER.strike)?.time ?? Infinity) >= strike.duration) {
            if (rig.getClock(LAYER.body)) rig.stop(LAYER.body);
            if (strike.ease > 0) strike.easing = 1; else { if (rig.getClock(LAYER.strike)) rig.stop(LAYER.strike); this.#strike = null; }
        } else if (strike?.easing) {
            strike.easing = Math.max(0, strike.easing - seconds / strike.ease);
            if (strike.easing > 0) rig.setLayerWeight(LAYER.strike, strike.easing); else { rig.stop(LAYER.strike); this.#strike = null; }
        }
        const kick = rig.getClock(LAYER.kick);
        if (kick && kick.time >= this.#clip(kick.clip_id).duration) rig.stop(LAYER.kick);
    }
    // carried at the ready while it walks (not aiming, striking or just after a shot), what it holds swings with its steps
    #swing(seconds) {
        const sway = this.#kit.sway, rig = this.#rig;
        if (!sway) return;
        const [vx, vy] = this.#person.entity.linear_velocity, base = rig.getClock();
        const want = this.#handling.sway && this.ready && !this.#aiming && !this.attacking && base?.clip_id === this.#person.walk_clip ? Math.min(1, Math.hypot(vx, vy) / sway.full_speed) : 0;
        const was = this.#sway, step = seconds / sway.fade;
        this.#sway = want > was ? Math.min(want, was + step) : Math.max(want, was - step);
        if (this.#sway <= 0) { if (rig.getClock(LAYER.sway)) rig.stop(LAYER.sway); return; }
        if (!rig.getClock(LAYER.sway)) this.#play(LAYER.sway, sway.clip, { additive: true, weight: this.#sway, order: ORDER.sway, follow: 'base' });   // (on the walk's clock: in step)
        else if (this.#sway !== was) rig.setLayerWeight(LAYER.sway, this.#sway);
    }

    #holdClip() { return (this.#aiming && this.#handling.aim_clip) || this.#handling.hold_clip; }
    #forget() {
        for (const layer of [LAYER.hold, LAYER.sway, LAYER.brace]) if (this.#rig.getClock(layer)) this.#rig.stop(layer);
        if (this.#items.length) this.#person.stand(null);
        this.#items = []; this.#handling = null; this.#place = null; this.#stage = 'empty'; this.#pose = null; this.#sway = 0;
    }
    #hand(i) { return this.#physics.rigs.getAnchor(this.#person.entity, 'hand_' + this.#place.hands[i]); }
    // Hand and holster live on the same rig. Change the mount in place, without dropping the item into collisions.
    #mount(item, { rig_anchor, at = [0, 0], rotation = 0, elevation = 0 }) {
        const body = this.#person.entity;
        if (item.parent === body) this.#physics.setAttachmentPose(item, { rig_anchor, local_position: at, local_rotation: rotation, local_elevation: elevation });
        else {
            if (item.parent) item.detach();
            body.attach(item, { rig_anchor, at, rotation, elevation });
        }
    }
    #toBody() { this.#items.forEach((item, i) => this.#mount(item, this.#place.spots[i])); }
    #toHands() {
        this.#items.forEach((item, i) => {
            this.#from[i] = item.rotation - this.#hand(i).rotation;
            this.#mount(item, { rotation: this.#from[i], rig_anchor: 'hand_' + this.#place.hands[i] });
        });
    }
    #turns() { return this.#items.map(item => this.#physics.getAttachmentState(item).anchor_offset_rotation); }
    // how it lies on the body, in the hand's frame
    #stowed(i) { const spot = this.#place.spots[i]; return this.#physics.rigs.getAnchor(this.#person.entity, spot.rig_anchor).rotation + spot.rotation - this.#hand(i).rotation; }
    #turnTo(i, a, b, k) {
        const turn = a + angle(b - a) * ease(k), item = this.#items[i];
        if (Math.abs(turn - this.#physics.getAttachmentState(item).anchor_offset_rotation) > 1e-5) this.#physics.setAttachmentPose(item, { local_rotation: turn });
    }
    // a clip plays over the joints it has tracks for
    #play(layer, clip, options) { this.#rig.play(clip, { layer, mask: this.#clip(clip).joints, ...options }); }
    #has(clip) { if (!this.#clips.has(clip) && !this.#missing.has(clip)) { this.#learn(); if (!this.#clips.has(clip)) this.#missing.add(clip); } return this.#clips.has(clip); }   // (a clip it lacks is looked for once)
    #clip(clip) { if (!this.#has(clip)) throw new TypeError(`Unknown clip ${clip}`); return this.#clips.get(clip); }
    #learn() { for (const { clip_id, duration, tracks } of this.#rig.getSnapshot().clips) this.#clips.set(clip_id, { duration, joints: [...new Set(tracks.map(track => track.joint))] }); }
}
