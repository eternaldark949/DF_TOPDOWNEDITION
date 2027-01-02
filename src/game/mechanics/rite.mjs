// RITE: the House of Death's ritual (ETERNAL's design: the cult does not worship what it has caught, it uses it). On a
// rite's wave a circle of chanters stands round a captive horror by candlelight and drains it. Each time the draining fills,
// every hostile in the house hits harder and mends, and the captive is weaker; drained enough, it dies and there is nothing
// left to free. Snuffed candles slow the chant (all of them stop it) and call a chanter out of the circle to light them
// again. With too few chanters left the circle breaks: the captive is loose, on everyone.
//
//   the chanters (`chanterBrain`, a gunner with `chants`) are entranced: while the circle holds they neither see, hear nor mind
//                being hurt; a chanter out of the circle to light a candle does see her. The circle broken, they draw and fight.
//   the captive  (`captiveBrain`, brain `captive`) cannot be hurt while it is bound. Loose, it goes for whoever is nearest,
//                the cult first: it only turns on her when she stands by it, or once she has hurt it past its `patience`.
//                With nobody else left and no quarrel with her, it looks at her a while, and goes.
//   a `rite`     (on a `wave_encounter`) {chanter, captive, lights, candles: [light group], fill, breaks, drain, strength,
//                mend, words: {drunk, broken, dry, went}}: fill: seconds of a whole circle with every candle lit; breaks: the
//                circle breaks with fewer chanters than this; drain: the share of its full health each draining takes;
//                strength: added to what a hostile's hits do; mend: the share of its health a hostile gets back.
//
// The captive's brain keeps how far the rite has come (`kept`), so a save in the middle of one goes on from there.
import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';
import { gunnerBrain } from './gunner.mjs';

const TAU = Math.PI * 2, AT_POST = 12, LOOK_ROUND = .2;
const OVER = 50;   // how high its arms come over things: pews and tables are no cover from it, walls and tall columns are
const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]), angleTo = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const turned = a => Math.abs(((a + Math.PI) % TAU + TAU) % TAU - Math.PI);
const above0 = (v, where) => { if (!(Number.isFinite(v) && v > 0)) throw new TypeError(`${where} is a number above 0`); };

/** Checks a `wave_encounter`'s `rite` and returns it. */
export function readRite(rite, where = 'rite') {
    for (const name of ['chanter', 'captive', 'lights']) if (typeof rite?.[name] !== 'string') throw new TypeError(`${where}.${name} is an id`);
    if (!Array.isArray(rite.candles) || !rite.candles.length || !rite.candles.every(c => typeof c === 'string')) throw new TypeError(`${where}.candles lists light groups`);
    for (const name of ['fill', 'breaks', 'drain', 'strength', 'mend']) above0(rite[name], `${where}.${name}`);
    for (const name of ['drunk', 'broken', 'dry', 'went']) if (typeof rite.words?.[name] !== 'string') throw new TypeError(`${where}.words.${name} is words`);
    return rite;
}
/** Checks a captive's `captive` and returns the record. */
export function readCaptive(record, where = 'enemy') {
    const c = record.captive ?? {};
    for (const name of ['see', 'rise', 'speed', 'near_her', 'patience', 'look', 'sink']) above0(c[name], `${where}.captive.${name}`);
    for (const name of ['reach', 'arc', 'hit', 'hit_her', 'tell', 'every', 'push']) above0(c.lash?.[name], `${where}.captive.lash.${name}`);
    for (const name of ['near', 'far', 'tell', 'every']) above0(c.grasp?.[name], `${where}.captive.grasp.${name}`);
    if (typeof c.grasp.hazard !== 'string') throw new TypeError(`${where}.captive.grasp.hazard is a hazard's id`);
    return record;
}

/** One of the circle: it stands at its post and chants while the circle `holds`, and is a gunner once it does not. */
export class chanterBrain extends gunnerBrain {
    /** What it faces as it chants (the captive), set by the rite. */
    centre = null;
    #post; #entranced = true;
    constructor(options) { super(options); this.#post = options.kept?.post ?? [...options.entity.position]; if (options.kept?.roused) this.#entranced = false; else this.state = 'chanting'; }
    get kept() { return { post: this.#post, roused: !this.#entranced }; }
    get entranced() { return this.#entranced && this.state !== 'dead'; }
    /** At its post with its voice in the chant. */
    get chanting() { return this.entranced && this.state === 'chanting' && this.staggered <= 0 && far(this.entity.position, this.#post) < AT_POST * 2; }
    get free() { return this.#entranced ? this.state === 'chanting' && this.staggered <= 0 : super.free; }
    /** The circle is broken: it comes round and fights. */
    rouse(at = null) { if (!this.entranced) return; this.#entranced = false; this.state = 'idle'; if (at) this.hear(at, 1); }
    struck(from) { if (!this.#entranced) super.struck(from); }
    hear(at, strength) { return this.#entranced ? false : super.hear(at, strength); }
    wary() { return this.#entranced ? false : super.wary(); }
    think(seconds) {
        if (!this.entranced || this.staggered > 0 || this.busy) {
            super.think(seconds);
            if (this.#entranced && this.state !== 'dead' && (this.seeing || this.state === 'alert')) this.#entranced = false;   // (out for a candle, it saw her: it is no longer one of the circle)
            return;
        }
        this.state = 'chanting'; this.suspicion = 0; this.seeing = false;
        if (far(this.entity.position, this.#post) > AT_POST) { this.motor?.moveTo(this.#post, { speed: 70, face_movement: true, arrival_distance: AT_POST * .6 }); return; }
        this.motor?.stopMovement(); if (this.centre) this.motor?.lookAtTarget(this.centre, { turn_speed: 6 });
    }
}

/** The captive. `state`: bound, rising, hunting, leaving, dead; `tell` `{kind: 'lash' | 'grasp', angle, share}` a blow it winds up; `struck_at` seconds since its last lash and where it went. */
export class captiveBrain {
    state = 'bound'; telegraph = null; tell = null; seeing = false; on_her = false; suspicion = 0; staggered = 0; expired = false; projectile_speed = 780; lashed = { age: Infinity, angle: 0 };
    /** Where the light goes that is drawn from it: a point for each voice in the chant. */
    threads = [];
    /** How far into `state` it is, in seconds. */
    since = 0;
    /** The rite's: how far the draining is (0 to 1), how often it has filled, the most chanters there have been, and what she has done to it. */
    kept = { loose: false, drawn: 0, drunk: 0, most: 0, hers: 0 };
    #c; #physics; #damage; #entity; #her; #others; #hazards; #told; #prey = null; #look = 0; #cool = { lash: .4, grasp: 2 }; #laid = null;
    constructor({ physics, damage, entity, kind, target, others, hazards = null, told = () => {}, kept = null }) {
        this.#c = kind.captive; this.#physics = physics; this.#damage = damage; this.#entity = entity; this.#her = target; this.#others = others; this.#hazards = hazards; this.#told = told;
        if (kept) { this.kept = { ...this.kept, ...kept }; if (kept.loose) this.state = 'hunting'; }
    }
    get entity() { return this.#entity; }
    get motor() { return this.#entity.motor; }
    get loose() { return this.state === 'rising' || this.state === 'hunting'; }
    get wronged() { return this.kept.hers >= this.#c.patience; }
    get prey() { return this.#prey; }
    get free() { return false; }
    get busy() { return false; }
    #set(state) { this.state = state; this.since = 0; this.tell = null; this.#told(state, { at: [...this.#entity.position] }); }
    /** The circle is broken. */
    release() { if (this.state === 'bound') { this.kept.loose = true; this.#set('rising'); } }

    /** Bound, or on its way out of the world, nothing hurts it but the draining; loose, it marks what she does to it. */
    guard({ kind, from, amount }) {
        if (kind === 'drain') return false;
        if (!this.loose) return true;
        if (from && from === this.#her()) this.kept.hers += amount;
        return false;
    }
    interrupt() { return false; }
    struck() {}
    hear() { return false; }
    wary() { return false; }
    errand() { return false; }
    stagger(seconds) { if (this.loose) { this.staggered = Math.max(this.staggered, seconds * .5); this.tell = null; } }
    die() { this.state = 'dead'; this.since = 0; this.tell = null; this.on_her = false; this.motor?.stopMovement(); }

    /** Who it goes for: the nearest it has in reach of its senses, else the nearest of the cult anywhere in the house; her only as `patience` and `near_her` say. */
    #choose() {
        const me = this.#entity, c = this.#c, her = this.#her(), at = me.position; let best = null, least = Infinity;
        const weigh = e => { const d = far(at, e.position); if (d < least) { least = d; best = e; } };
        const quarrel = e => this.#damage.alive(e) && e.get('team') !== me.get('team') && (e !== her || this.wronged || far(at, e.position) < c.near_her);
        for (const { entity } of this.#physics.peruseNearbyEntities(me, { near_range: c.see })) if (entity && entity !== me && quarrel(entity)) weigh(entity);
        if (!best) for (const e of this.#others()) if (this.#damage.alive(e)) weigh(e);
        if (!best && this.wronged && her && this.#damage.alive(her)) best = her;
        return best;
    }
    #clear(to) { return !this.#physics.raycast({ from: this.#entity.position, to, include_groups: BODY_GROUP.STATIC, include_ghosts: false, at_height: OVER }); }

    think(seconds) {
        if (this.state === 'dead') return;
        const c = this.#c, me = this.#entity, motor = this.motor; this.since += seconds; this.lashed.age += seconds;
        if (this.state === 'bound') { motor?.stopMovement(); return; }
        if (this.state === 'rising') { motor?.stopMovement(); if (this.since >= c.rise) this.#set('hunting'); return; }
        if (this.state === 'leaving') {
            motor?.stopMovement(); const her = this.#her(); if (her && !her.destroyed) motor?.lookAtTarget(her.position, { turn_speed: 2.5 });
            if (this.since >= c.look + c.sink) this.expired = true;
            return;
        }
        if (this.staggered > 0) { this.staggered = Math.max(0, this.staggered - seconds); motor?.stopMovement(); return; }
        for (const name of ['lash', 'grasp']) this.#cool[name] = Math.max(0, this.#cool[name] - seconds);
        if (this.tell) {
            motor?.stopMovement(); const move = c[this.tell.kind], share = this.tell.share + seconds / move.tell;
            if (share < 1) { this.tell = { ...this.tell, share }; return; }
            const { kind, angle } = this.tell; this.tell = null; this.#cool[kind] = move.every;
            if (kind === 'lash') this.#lash(angle); else this.#laid = this.#hazards?.lay(move.hazard, me.position, { owner: me, angle }) ?? null;
            this.#told(kind, { at: [...me.position], angle });
            return;
        }
        if (this.#laid && !this.#laid.done) { motor?.stopMovement(); return; }   // (it holds still while it hauls someone in)
        if ((this.#look -= seconds) <= 0 || !this.#prey || !this.#damage.alive(this.#prey)) { this.#look = LOOK_ROUND; this.#prey = this.#choose(); }
        const prey = this.#prey; this.on_her = !!prey && prey === this.#her();
        if (!prey) { this.#set('leaving'); return; }
        const d = far(me.position, prey.position), way = angleTo(me.position, prey.position), clear = d < c.grasp.far && this.#clear(prey.position);
        if (clear && d < c.lash.reach * .9 && !this.#cool.lash) { this.tell = { kind: 'lash', angle: way, share: 0 }; return; }
        if (clear && d > c.grasp.near && d < c.grasp.far * .9 && !this.#cool.grasp) { this.tell = { kind: 'grasp', angle: way, share: 0 }; return; }
        if (!clear || d > c.lash.reach * .6) motor?.moveTo(prey.position, { speed: c.speed, arrival_distance: c.lash.reach * .5 }); else motor?.stopMovement();
        motor?.lookAtTarget(prey.position, { turn_speed: 5 });
    }
    #lash(angle) {
        const me = this.#entity, k = this.#c.lash; this.lashed = { age: 0, angle };
        for (const { entity } of this.#physics.peruseNearbyEntities(me, { near_range: k.reach })) {
            if (!entity || entity === me || !this.#damage.alive(entity) || far(me.position, entity.position) > k.reach + 10) continue;
            const a = angleTo(me.position, entity.position); if (turned(a - angle) > k.arc / 2 || !this.#clear(entity.position)) continue;
            this.#damage.damage(entity, { amount: entity === this.#her() ? k.hit_her : k.hit, kind: 'blunt', from: me, at: entity.position, direction: [Math.cos(a), Math.sin(a)], push: k.push });
        }
    }
}

/**
 * The rite on `engine`, for whatever run `waves` has on (its record's `rite`). `forces` the enemies, `lamps`
 * (light-switches.mjs), `notify(words)`. Registers the system `rite`. Returns `{rows, captive, chanting, lit, on(event, fn)}`:
 * `rows` the draining's bar for the wave readout (`[{name, share}]`, empty with no rite on); `on` hears `began`, `drunk`
 * ({times}), `broken`, `dry` and `went`, each with `at`.
 */
export function rite({ engine, forces, lamps, record, notify = () => {} }) {
    const listeners = new Map(), emit = (event, packet) => { for (const fn of listeners.get(event) ?? []) fn(packet); };
    const bar = { name: 'The draining', share: 0 }, bars = [bar], none = [];
    let captive = null, chanters = [], singing = 0, lit = 0, hum = null, darkened = null;
    const hush = () => { hum?.stop(); hum = null; };
    /** The chapel's own lights, out for the rite (by one of the cult, so none of them minds), and back after it. */
    function dim(R, out) {
        if (out === !!darkened) return;
        if (out) { darkened = lamps.isOn(R.lights) ? R.lights : 'kept'; if (darkened !== 'kept') lamps.set(R.lights, false, { by: chanters[0]?.entity ?? captive.entity }); }
        else { if (darkened !== 'kept') lamps.set(darkened, true); darkened = null; }
    }
    function done(R) { hush(); dim(R, false); for (const c of chanters) c.brain.rouse(captive?.entity.position); captive = null; chanters = []; singing = lit = 0; }
    engine.registerSystem('rite', {
        afterPhysics(_context, seconds) {
            const R = record(); if (!R) { if (captive) { hush(); captive = null; chanters = []; darkened = null; } return; }
            if (!captive) {
                captive = forces.list().find(e => e.id === R.captive && e.brain.state === 'bound') ?? null; if (!captive) return;
                chanters = []; emit('began', { at: [...captive.entity.position] });
            }
            const { brain, entity } = captive, kept = brain.kept, at = entity.position;
            if (brain.state === 'dead') { done(R); return; }
            chanters = forces.list().filter(e => e.id === R.chanter && e.brain.entranced);
            kept.most = Math.max(kept.most, chanters.length);
            if (!kept.most) return;   // (they have yet to come in)
            dim(R, true);
            for (const c of chanters) c.brain.centre = at;
            singing = chanters.filter(c => c.brain.chanting).length; lit = R.candles.filter(lamps.isOn).length;
            brain.threads = chanters.filter(c => c.brain.chanting && lit).map(c => c.entity.position);
            const pace = singing / kept.most * lit / R.candles.length;
            const voice = { at, volume: pace ? .35 + .5 * singing / kept.most : 0, pitch: .9 + .35 * kept.drawn, lift: kept.drawn };
            if (hum) hum.set(voice); else if (pace) hum = engine.audio?.holdSound?.('sounds:rite_drone', voice) ?? null;
            if (kept.most >= R.breaks && chanters.length < R.breaks) {
                brain.release(); notify(R.words.broken); emit('broken', { at: [...at] }); done(R); return;
            }
            kept.drawn += pace * seconds / R.fill; bar.share = Math.min(1, kept.drawn);
            if (kept.drawn < 1) return;
            kept.drawn = 0; kept.drunk++;
            for (const e of forces.list()) if (e !== captive && e.brain.state !== 'dead') forces.strengthen(e, { damage: R.strength, mend: R.mend });
            engine.damage.damage(entity, { amount: entity.get('max_health') * R.drain, kind: 'drain', grace: false });
            if (brain.state === 'dead') { notify(R.words.dry); emit('dry', { at: [...at] }); done(R); return; }
            notify(R.words.drunk); emit('drunk', { at: [...at], times: kept.drunk });
        },
        levelLeaving() { hush(); captive = null; chanters = []; darkened = null; singing = lit = 0; }
    });
    forces.on('vanished', ({ enemy }) => { const R = record(); if (R && enemy.id === R.captive) { notify(R.words.went); emit('went', { at: [...enemy.entity.position] }); } });
    return {
        get rows() { return captive ? bars : none; }, get captive() { return captive; }, get chanting() { return singing; }, get lit() { return lit; },
        on(event, fn) { if (!['began', 'drunk', 'broken', 'dry', 'went'].includes(event)) throw new TypeError(`A rite has no ${event} event`); if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
