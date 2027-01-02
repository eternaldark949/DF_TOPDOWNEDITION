// DRONES: the hunter-killers that come for the Dark Maker (classic's reference/classic/entities/drones.js). A drone
// hovers: it drops in from above (a shadow growing where it lands, untouchable until it is down, and a blow to
// anyone under it), keeps its distance and looks for a line on its target, spits violet bolts between moves, and
// when it has lost her too long it rises and drops in again near her. Its shell turns most of a hit; a blade finds
// the seams, the glowing eye at its front takes more than a full hit, and the shell lies open a moment after a dive.
// Three kinds (an enemy record's `variants`), each with one move it winds up for where she can see it coming:
//
//   lancer    lance: a line that tracks her and locks, then a dive along it that impales and burns
//   grappler  grapple: a tether; caught, she is dragged towards it and hurt as it holds (a flit breaks free)
//   seer      beam: a sensor beam that charges on her and fires straight through walls and cover
//
//   descend ──► hover ──► tell ──► dive ──► recover ──┐
//      ▲          │ ▲       └────► tether ────────────┤
//      │          │ └──────────────► beam ────────────┘
//      └── rise ◄─┘ (lost her `lost` s)
//
// `enemyForces` (enemies.mjs) plays one when an enemy record's `brain` is `drone`; its numbers are the record's
// `drone` block (`readDrone`).

import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';

export const DRONE_STATES = ['descend', 'hover', 'tell', 'dive', 'recover', 'tether', 'beam', 'rise', 'dead'];
export const DRONE_MOVES = ['lance', 'grapple', 'beam'];
const TAU = Math.PI * 2;

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks a drone enemy record's `drone` block and its `variants`, and returns the record. */
export function readDrone(record, where = 'enemy') {
    const d = record.drone;
    if (!d || typeof d !== 'object') throw new TypeError(`${where}.drone is missing`);
    const fields = {
        shell: ['armor', 'open', 'blade', 'eye', 'eye_radius', 'eye_forward'],
        flight: ['descent', 'rise', 'lost', 'land_hit', 'land_radius', 'land_push', 'drop_near', 'drop_far', 'lift'],
        speeds: ['keep', 'strafe'],
        bolt: ['every', 'tell', 'range'],
        lance: ['every', 'range', 'tell', 'lock', 'speed', 'distance', 'hit', 'burn_dps', 'burn_seconds', 'recover', 'push'],
        grapple: ['every', 'range', 'tell', 'speed', 'hit', 'pull', 'seconds', 'tick', 'tick_damage', 'hold', 'catch'],
        beam: ['every', 'range', 'charge', 'lock', 'fire', 'hit', 'width', 'burn_dps', 'burn_seconds']
    };
    for (const [group, names] of Object.entries(fields)) {
        if (!d[group] || typeof d[group] !== 'object') throw new TypeError(`${where}.drone.${group} is missing`);
        for (const name of names) number(d[group][name], `${where}.drone.${group}.${name}`);
    }
    if (!record.variants || !Object.keys(record.variants).length) throw new TypeError(`${where}.variants names the drone kinds`);
    for (const [name, v] of Object.entries(record.variants)) {
        if (!DRONE_MOVES.includes(v.move)) throw new TypeError(`${where}.variants.${name}.move is one of ${DRONE_MOVES.join(', ')}`);
        number(v.keep, `${where}.variants.${name}.keep`);
        if (typeof v.bolts !== 'boolean') throw new TypeError(`${where}.variants.${name}.bolts is true or false`);
    }
    return record;
}

const angleTo = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };
function segmentDistance(p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
    return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}

/**
 * One drone. `think(seconds)` each step; `guard(hit)` and `adjust(hit)` are its say in a hit on it (out of reach
 * while up; the shell, the seams, the eye). Its fields are what a page draws: `state`, `altitude` (1 up .. 0 down),
 * `telegraph` (`{kind, angle, share}` while a move or a bolt winds up), `tether` (`{position, state}` while its
 * grapple is out), `beam` (`{from, to, share}` while it fires), `eye_hit` (seconds since its eye was last hit).
 * `told(event, packet)` hears `landed`, `lance`, `impaled`, `grapple`, `grappled`, `broke_free`, `beam`, `rose`.
 */
export class droneBrain {
    state = 'descend'; altitude = 1; telegraph = null; tether = null; beam = null; eye_hit = Infinity; variant; move;
    #k; #d; #physics; #damage; #entity; #target; #shoot; #random; #told;
    #t = 0; #since = 0; #move_at; #bolt_at; #lost = null; #strafe = 1; #strafe_for = 0; #tell = null; #dive = null;
    /** The speed of its bolts (for nothing yet: it fires where she is). */
    projectile_speed = 780;

    constructor({ physics, damage, entity, kind, variant, target, shoot, random = Math.random, told = () => {} }) {
        this.#k = kind; this.#d = kind.drone; this.#physics = physics; this.#damage = damage; this.#entity = entity; this.#target = target; this.#shoot = shoot; this.#random = random; this.#told = told;
        this.variant = variant; this.move = kind.variants[variant].move;
        this.#strafe = random() > .5 ? 1 : -1;
        this.#move_at = this.#d.flight.descent + 1 + random() * 1.5;
        this.#bolt_at = this.#d.flight.descent + 1 + random();
    }
    get entity() { return this.#entity; }
    get motor() { return this.#entity.motor; }
    /** Where its eye is. */
    eye() { const me = this.#entity, f = this.#d.shell.eye_forward; return [me.position[0] + Math.cos(me.rotation) * f, me.position[1] + Math.sin(me.rotation) * f]; }

    /** Whether it has a line on her: found as it hovers, kept through a move, gone while it is in the air. */
    on_her = false;
    #set(state) { this.state = state; this.#since = this.#t; if (state === 'rise' || state === 'descend') this.on_her = false; }

    // ---- a hit on it ----
    /** Up there, nothing reaches it. */
    guard() { return this.altitude > .15; }
    /** The shell's share of a hit: the eye's hits do `eye` times, a blade or a fist `blade`, the open shell `open`, else `armor`. */
    adjust({ at, kind }) {
        const s = this.#d.shell;
        if (at && distance(at, this.eye()) < s.eye_radius + 5) { this.eye_hit = 0; return s.eye; }
        if (kind === 'cut' || kind === 'blunt' || kind === 'pierce') return s.blade;
        return this.state === 'recover' ? s.open : s.armor;
    }

    // ---- the calls enemyForces makes of every brain ----
    interrupt() { return false; }
    struck() { this.#lost = null; }
    hear() { return false; }
    die() {
        this.state = 'dead'; this.telegraph = null; this.beam = null; this.#release(); this.tether = null;
        this.motor?.stopMovement();
    }

    think(seconds) {
        if (this.state === 'dead') return;
        this.#t += seconds; this.eye_hit += seconds;
        const d = this.#d, me = this.#entity, motor = this.motor, target = this.#target();
        const age = this.#t - this.#since;
        const here = target && !target.destroyed && !target.get('dead') ? target : null;
        const her = here ? here.position : null, dist = her ? distance(me.position, her) : Infinity, toHer = her ? angleTo(me.position, her) : me.rotation;
        if (this.beam && (this.beam.share = Math.min(1, age / d.beam.fire)) >= 1 && this.state !== 'beam') this.beam = null;

        switch (this.state) {
            case 'descend': {
                this.altitude = Math.max(0, 1 - age / d.flight.descent);
                motor?.stopMovement();
                if (her) motor?.lookAtTarget(her, { turn_speed: 6 });
                if (this.altitude <= 0) {
                    this.#set('hover');
                    this.#told('landed', { at: [...me.position] });
                    if (her && dist < d.flight.land_radius) this.#hurt(here, { amount: d.flight.land_hit, kind: 'blunt', angle: toHer, push: d.flight.land_push });
                }
                return;
            }
            case 'rise': {
                this.altitude = Math.min(1, age / d.flight.rise);
                motor?.stopMovement();
                if (this.altitude >= 1) {
                    // and down again, near her
                    if (her) this.#dropNear(her);
                    this.#set('descend'); this.#told('rose', { at: [...me.position] });
                }
                return;
            }
            case 'tell': {
                const M = this.#tell, wind = M.seconds;
                if (her && age < wind - M.lock) M.angle = toHer;   // it tracks her until the lock
                motor?.stopMovement(); motor?.lookInDirection([Math.cos(M.angle), Math.sin(M.angle)], { turn_speed: 14 });
                this.telegraph = { kind: M.kind, angle: M.angle, share: Math.min(1, age / wind) };
                if (age >= wind) { this.telegraph = null; this.#unleash(M, here); }
                return;
            }
            case 'dive': {
                const L = d.lance, D = this.#dive, step = L.speed * seconds;
                // a dive that made little headway last step has struck a wall: the lances stick there
                const blocked = D.last && distance(D.last, me.position) < D.step * .3;
                D.last = [...me.position]; D.step = step;
                if (here && !D.impaled && dist < this.#k.radius + 16) {
                    D.impaled = true;
                    if (this.#hurt(here, { amount: L.hit, kind: 'pierce', angle: D.angle, push: L.push })) {
                        this.#damage.afflict(here, { kind: 'burn', dps: L.burn_dps * this.#power, seconds: L.burn_seconds, from: me });
                        this.#told('impaled', { target: here });
                    }
                }
                if (blocked || (D.travelled += step) >= L.distance) { me.body.setLinearVelocity([0, 0]); this.#set('recover'); return; }
                motor?.suspendMovement(seconds * 1.5);
                me.body.setLinearVelocity([Math.cos(D.angle) * L.speed, Math.sin(D.angle) * L.speed]);
                return;
            }
            case 'recover':   // lances stuck: the shell's open
                motor?.stopMovement();
                if (age >= d.lance.recover) this.#set('hover');
                return;
            case 'tether': this.#tethering(seconds, here, her, toHer); return;
            case 'beam':
                motor?.stopMovement();
                if (age >= d.beam.fire) { this.beam = null; this.#set('hover'); }
                return;
            default: this.#hover(seconds, here, her, dist, toHer);
        }
    }

    #hover(seconds, here, her, dist, toHer) {
        const d = this.#d, me = this.#entity, motor = this.motor, keep = this.#k.variants[this.variant].keep;
        if (!her) { motor?.stopMovement(); this.telegraph = null; this.on_her = false; return; }
        motor?.lookAtTarget(her, { turn_speed: 7 });
        // (walls only: it hovers over furniture)
        const los = !this.#physics.raycast({ from: me.position, to: her, include_groups: BODY_GROUP.STATIC, include_ghosts: false });
        this.on_her = los;
        if (los) this.#lost = null; else if (this.#lost === null) this.#lost = this.#t;
        const ahead = [Math.cos(toHer), Math.sin(toHer)], side = [-ahead[1] * this.#strafe, ahead[0] * this.#strafe];
        if (!los) {
            // no line: it slides round her to find one, swapping sides every second
            if ((this.#strafe_for += seconds) > 1) { this.#strafe *= -1; this.#strafe_for = 0; }
            motor?.setMovement([side[0] * .75 + ahead[0] * .25, side[1] * .75 + ahead[1] * .25], { speed: d.speeds.strafe });
        } else {
            this.#strafe_for = 0;
            const k = dist > keep ? 1 : -.5;
            motor?.setMovement([ahead[0] * k + side[0] * .25, ahead[1] * k + side[1] * .25], { speed: d.speeds.keep });
        }
        // lost her too long: up, and down again by her
        if (!los && this.#lost !== null && this.#t - this.#lost > d.flight.lost) { this.#lost = null; this.telegraph = null; this.#set('rise'); return; }
        // its own move
        if (this.#t >= this.#move_at) {
            const M = this.#pick(dist, los);
            if (M) { this.#tell = M; this.telegraph = null; this.#set('tell'); return; }
        }
        // bolts between moves (not the seer)
        const bolts = this.#k.variants[this.variant].bolts;
        if (bolts && los && dist < d.bolt.range) {
            const left = this.#bolt_at - this.#t;
            this.telegraph = left <= d.bolt.tell ? { kind: 'bolt', angle: toHer, share: 1 - Math.max(0, left) / d.bolt.tell } : null;
            if (left <= 0) {
                this.telegraph = null;
                this.#bolt_at = this.#t + d.bolt.every * (.8 + this.#random() * .4);
                this.#shoot(toHer, { at: her });
            }
        } else this.telegraph = null;
    }

    /** Its kind's move, if she is where it can use it. */
    #pick(dist, los) {
        const d = this.#d, angle = this.#entity.rotation;
        if (this.move === 'lance' && los && dist < d.lance.range) return { kind: 'lance', seconds: d.lance.tell, lock: d.lance.lock, angle };
        if (this.move === 'grapple' && los && dist < d.grapple.range) return { kind: 'grapple', seconds: d.grapple.tell, lock: .1, angle };
        if (this.move === 'beam' && dist < d.beam.range) return { kind: 'beam', seconds: d.beam.charge, lock: d.beam.lock, angle };   // through walls: it needs no line
        this.#move_at = this.#t + .5;
        return null;
    }

    /** The wind-up is over: the move itself. */
    #unleash(M, here) {
        const d = this.#d, me = this.#entity;
        if (M.kind === 'lance') {
            this.#move_at = this.#t + d.lance.every;
            this.#dive = { angle: M.angle, travelled: 0, impaled: false, last: null, step: 0 };
            this.#set('dive'); this.#told('lance', { angle: M.angle });
        } else if (M.kind === 'grapple') {
            this.#move_at = this.#t + d.grapple.every;
            this.tether = { position: this.eye(), angle: M.angle, state: 'out', until: 0, next: 0 };
            this.#set('tether'); this.#told('grapple', { angle: M.angle });
        } else {
            this.#move_at = this.#t + d.beam.every;
            const from = this.eye(), to = [from[0] + Math.cos(M.angle) * d.beam.range, from[1] + Math.sin(M.angle) * d.beam.range];
            this.beam = { from, to, share: 0 };
            this.#set('beam'); this.#told('beam', { from, to });
            if (here && segmentDistance(here.position, from, to) < d.beam.width && this.#hurt(here, { amount: d.beam.hit, kind: 'burn', angle: M.angle, at: [...here.position] }))
                this.#damage.afflict(here, { kind: 'burn', dps: d.beam.burn_dps * this.#power, seconds: d.beam.burn_seconds, from: me });
        }
    }

    #tethering(seconds, here, her, toHer) {
        const G = this.#d.grapple, T = this.tether, me = this.#entity, motor = this.motor;
        motor?.lookAtTarget(her ?? T.position, { turn_speed: 6 });
        if (T.state === 'out') {
            const next = [T.position[0] + Math.cos(T.angle) * G.speed * seconds, T.position[1] + Math.sin(T.angle) * G.speed * seconds];
            const wall = this.#physics.raycast({ from: T.position, to: next, include_groups: BODY_GROUP.STATIC, include_ghosts: false });
            T.position = next;
            motor?.stopMovement();
            if (here && distance(her, next) < G.catch && !here.get('dodging')) {
                T.state = 'held'; T.until = G.seconds; T.next = G.tick;
                this.#hurt(here, { amount: G.hit, kind: 'blunt', angle: T.angle });
                this.#told('grappled', { target: here });
            } else if (wall || distance(next, me.position) > G.range + 40) T.state = 'back';
        } else if (T.state === 'held') {
            T.position = her ? [...her] : T.position;
            T.until -= seconds;
            if (!here || here.get('dodging') || T.until <= 0) {
                if (here?.get('dodging')) this.#told('broke_free', { target: here });
                this.#release(); T.state = 'back';
            } else {
                // she is hauled towards it, and hurt as it holds; it backs off as it hauls
                const d = distance(me.position, her);
                if (d > G.hold) {
                    here.motor?.suspendMovement(seconds * 1.5);
                    here.body.setLinearVelocity([(me.position[0] - her[0]) / d * G.pull, (me.position[1] - her[1]) / d * G.pull]);
                    this.#held = here;
                }
                if ((T.next -= seconds) <= 0) { T.next += G.tick; this.#hurt(here, { amount: G.tick_damage, kind: 'blunt', angle: toHer, grace: false }); }
                motor?.setMovement([-Math.cos(toHer), -Math.sin(toHer)], { speed: this.#d.speeds.keep * .5 });
            }
        } else {
            motor?.stopMovement();
            const eye = this.eye(), d = distance(T.position, eye), step = G.speed * 1.3 * seconds;
            if (d < 24 || d <= step) { this.tether = null; this.#set('hover'); }
            else T.position = [T.position[0] + (eye[0] - T.position[0]) / d * step, T.position[1] + (eye[1] - T.position[1]) / d * step];
        }
    }
    #held = null;
    /** Lets go of whoever the tether held: her own feet take her again. */
    #release() {
        const held = this.#held; this.#held = null;
        if (held && !held.destroyed) { held.body.setLinearVelocity([0, 0]); held.motor?.suspendMovement(0); }
    }

    /** How hard it hits: 1, and more on a late wave. */
    get #power() { return this.#entity.get('damage_scale') ?? 1; }
    #hurt(target, { amount, kind, angle, push = 0, at = null, grace = true }) {
        return this.#damage.damage(target, { amount: amount * this.#power, kind, from: this.#entity, at: at ?? target.position, direction: [Math.cos(angle), Math.sin(angle)], push, grace });
    }

    /** A clear spot `drop_near`..`drop_far` from her to come down on. */
    #dropNear(her) {
        const f = this.#d.flight, me = this.#entity;
        for (let i = 0; i < 12; i++) {
            const a = this.#random() * TAU, r = f.drop_near + this.#random() * (f.drop_far - f.drop_near);
            const to = [her[0] + Math.cos(a) * r, her[1] + Math.sin(a) * r];
            const spot = this.#physics.findClearPlacement({ body: me, to, include_ghosts: false });
            if (spot && distance(spot.position, to) < 24) { me.body.setPosition(spot.position, { placement_mode: 'clear' }); me.body.setLinearVelocity([0, 0]); return true; }
        }
        return false;
    }
}

export { wrap as wrapDroneAngle };
