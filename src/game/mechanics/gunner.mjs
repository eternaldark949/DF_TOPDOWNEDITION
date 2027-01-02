// GUNNER: classic's ganger brain (reference/classic/entities/enemies.js, `Ganger`), the `gunner`: it wanders, grows
// suspicious of what it half sees, turns on what it sees plainly and shoots with a lead after a short telegraph, keeps
// firing at where it lost sight of its target, then goes to look and gives up. `enemyForces` (enemies.mjs) plays it;
// the hunters (hunters.mjs) build on it.

export const ENEMY_STATES = ['idle', 'suspicious', 'alert', 'suppressing', 'searching', 'dead'];
const TAU = Math.PI * 2;
/** A round's speed when its template gives none. */
export const FALLBACK_SPEED = 780;
/** How near its spot an errand is done from. */
const ERRAND_REACH = 14;
const angleTo = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * Classic's ganger brain for one enemy. `think(seconds)` each step reads its target, moves its state and its
 * suspicion on, steers the body's motor and fires through `shoot(angle, {spread, at})`. Its fields are what a page
 * draws: `state`, `suspicion` (0..100), `telegraph` (`{angle, share}` while it lines up a shot, else null),
 * `investigate` (the last place it saw its target), `seeing` (it saw her this step), `staggered` (seconds left of a stagger).
 */
export class gunnerBrain {
    state = 'idle'; suspicion = 0; telegraph = null; investigate = null; seeing = false; staggered = 0;
    #k; #physics; #entity; #target; #shoot; #random; #turn;
    #hold = 0; #cooldown = 0; #suppress = 0; #look = 0; #bumped = false; #interrupt = 0; #resist = 0;
    #errand = null; #home; #wander = null; #wander_wait = 0; #flank = null; #progress = null; #aim = null; #burst = 0; #gap = 0; #blocks; #listen = 0;

    constructor({ physics, entity, kind, target, shoot, random = Math.random, turn_speed = 8, blocks_sight = null }) {
        this.#blocks = blocks_sight; this.#k = kind; this.#physics = physics; this.#entity = entity; this.#target = target; this.#shoot = shoot; this.#random = random; this.#turn = turn_speed;
        this.#home = [...entity.position];
    }
    get entity() { return this.#entity; }
    get motor() { return this.#entity.motor; }

    /** A melee hit breaks its aim for a moment (not again within .65 s), as classic's `interruptMelee`. */
    interrupt() {
        if (this.#k.steady || this.#resist > 0 || this.state === 'dead') return false;
        this.#interrupt = .2; this.#resist = .65;
        this.#cooldown = Math.max(this.#cooldown, this.#k.gun.telegraph + .02); this.telegraph = null; this.#aim = null; this.#burst = 0;
        return true;
    }
    /** Hurt: it knows where the hurt came from, and fights. */
    struck(from) {
        if (this.state === 'dead') return;
        this.suspicion = 100; this.#hold = this.#k.suspicion.hold;
        if (from && !from.destroyed) this.investigate = [...from.position];
        this.#errand = null; this.state = 'alert';
    }
    /** A noise at `at` (0..1 `strength`): unless already fighting, it stops and turns to it for its `suspicion.listen` s, then goes to look, as classic's `hearNoise`; one already looking only changes its way. */
    hear(at, strength = 1) {
        if (this.state === 'dead' || this.state === 'alert' || this.state === 'suppressing') return false;
        this.suspicion = Math.min(99, Math.max(this.suspicion, 45) + 35 * strength);
        if (this.state !== 'searching') this.#listen = this.#k.suspicion.listen ?? 0;
        this.#hold = this.#k.suspicion.bump_hold + this.#listen; this.investigate = [...at]; this.state = 'searching'; this.#progress = null; this.#look = 0; this.#errand = null;
        return true;
    }
    /** Something is not right (a room gone dark): out of an idle walk it stops and grows suspicious. */
    wary() {
        if (this.state !== 'idle') return false;
        this.suspicion = Math.max(this.suspicion, 50); this.#hold = this.#k.suspicion.bump_hold;
        return true;
    }
    /**
     * Something to do: it goes to `at`, turns to `face`, takes `seconds` over it and calls `done()`, then looks round.
     * What it sees, hears, bumps into or is hurt by comes first, and the errand is dropped. False when it has more on its mind.
     */
    errand({ at, face, seconds, done }) {
        if (!this.free) return false;
        this.#listen = 0; this.#errand = { face: [...face], left: seconds, done }; this.investigate = [...at];
        this.suspicion = Math.max(this.suspicion, 50); this.#hold = this.#k.suspicion.bump_hold; this.state = 'searching'; this.#progress = null; this.#look = 0;
        return true;
    }
    /** Whether it is on an errand, and whether it could take one: not fighting, not seeing her, not staggered. */
    get busy() { return this.#errand !== null; }
    get free() { return !this.#errand && !this.seeing && this.staggered <= 0 && ['idle', 'suspicious', 'searching'].includes(this.state); }
    /** A haymaker (or an execution's grip): nothing for `seconds`, and the shot it was lining up is lost, as classic's `_staggerUntil`. */
    stagger(seconds) {
        if (this.state === 'dead') return;
        this.staggered = Math.max(this.staggered, seconds); this.telegraph = null; this.#aim = null; this.#burst = 0;
        this.#cooldown = Math.max(this.#cooldown, this.#k.gun.telegraph + .02); this.motor?.stopMovement();
    }
    die() { this.state = 'dead'; this.telegraph = null; this.#burst = 0; this.motor?.stopMovement(); }

    think(seconds) {
        if (this.state === 'dead') return;
        if (this.staggered > 0) { this.staggered = Math.max(0, this.staggered - seconds); this.seeing = false; this.motor?.stopMovement(); return; }
        const k = this.#k, me = this.#entity, target = this.#target();
        this.#interrupt = Math.max(0, this.#interrupt - seconds); this.#resist = Math.max(0, this.#resist - seconds);
        const interrupted = this.#interrupt > 0 || !!k.unarmed;   // (one with no gun never lines up a shot)
        let canSee = false, seen = null;
        if (target && !target.destroyed && !target.get('dead')) {
            const v = k.vision, range = v.range * (target.get('detection_range') ?? 1);
            seen = this.#physics.observeTarget(me, target, { near_range: range, fov: v.fov, personal_space: v.personal_space, touch_distance: v.touch });
            // (night vision, a hunter's: shadow does not hide her from it, and in the dark it still picks her out)
            const night = v.night ?? 0;
            const visible = target.get('visible') !== false && (night > 0 || !target.get('hidden')), visibility = Math.max((target.get('visibility') ?? 1) * (target.get('visibility_scale') ?? 1), night);   // (`visibility_scale`: a sneak's crouch)
            const speed = Math.hypot(...(target.linear_velocity ?? [0, 0]));
            const sneaking = seen.behind && (target.get('sneaking') || (!night && target.get('hidden')) || (speed < 50 && visibility < .75));
            // bumped into from any side, in any light: he startles round to face it
            if (seen.touching && visible && !this.#bumped) {
                this.#bumped = true; this.#errand = null; this.investigate = seen.position; this.suspicion = Math.max(this.suspicion, 70); this.#hold = k.suspicion.bump_hold;
                this.motor?.lookAtTarget(seen.position, { turn_speed: this.#turn * 2 });
            } else if (!seen.touching) this.#bumped = false;
            // smoke between (the game's `blocks_sight(from, to)`) hides her like a wall; revealed (a hymn), it sees her anywhere in range
            const clear = seen.line_clear && !this.#blocks?.(me.position, seen.position);
            if (seen.close && visible && !sneaking) { canSee = true; this.suspicion += k.suspicion.close * seconds; }
            else if (target.get('revealed') && seen.in_range) { canSee = true; this.suspicion = 100; this.#hold = k.suspicion.hold; }
            else if (visible && seen.in_range && seen.in_cone && clear) {
                canSee = true;
                const detect = Math.max(.1, (1 - seen.distance / range) * visibility * 2);
                this.suspicion += k.suspicion.sight * detect * seconds; this.#hold = k.suspicion.hold;
            }
            if (canSee) { this.investigate = seen.position; this.#flank = null; this.#errand = null; }
        }
        this.seeing = canSee;
        if (!canSee && this.state !== 'suppressing') {
            if (this.#hold > 0) this.#hold -= seconds;
            else this.suspicion -= (this.state === 'searching' ? k.suspicion.search_drain : k.suspicion.drain) * seconds;
        }
        this.suspicion = Math.min(100, Math.max(0, this.suspicion));

        const old = this.state;
        if (this.suspicion >= 100) { if ((this.state !== 'suppressing' && this.state !== 'searching') || canSee) this.state = 'alert'; }
        else if (this.suspicion > 0 && this.state !== 'searching' && this.state !== 'suppressing') this.state = 'suspicious';
        else if (this.state !== 'searching' && this.state !== 'suppressing') this.state = 'idle';
        if (old === 'alert' && !canSee && this.#hold > 0 && this.investigate) { this.state = 'suppressing'; this.#suppress = k.suspicion.suppress; this.#flank = null; }
        if (this.state === 'alert' && old !== 'alert') this.#cooldown = Math.max(this.#cooldown, k.gun.telegraph + .1);   // (classic fired the instant it turned: a first shot is telegraphed too)
        if (this.state !== old) { this.#listen = 0; this.telegraph = null; this.#wander = null; this.#progress = null; this.#look = 0; if (this.state !== 'searching') this.#errand = null; }

        if (this.state === 'alert') this.#alert(seconds, seen, canSee, interrupted);
        else if (this.state === 'suppressing') this.#suppressing(seconds, interrupted);
        else if (this.state === 'searching') this.#searching(seconds);
        else if (this.state === 'suspicious') { this.motor?.stopMovement(); if (canSee) this.motor?.lookAtTarget(seen.position, { turn_speed: this.#turn * .25 }); }
        else this.#idle(seconds);
    }

    #alert(seconds, seen, canSee, interrupted) {
        const k = this.#k, me = this.#entity, motor = this.motor, target = this.#target();
        const at = seen?.position ?? this.investigate, d = distance(me.position, at);
        if (d > k.ranges.close_in) motor?.moveTo(at, { speed: k.speeds.chase, arrival_distance: k.ranges.close_in * .8 });
        else if (d < k.ranges.back_off) { const a = angleTo(at, me.position); motor?.setMovement([Math.cos(a), Math.sin(a)], { speed: k.speeds.back_off }); }
        else motor?.stopMovement();
        if (!interrupted) this.#cooldown -= seconds;
        // a burst (the Gatling Gunner's) runs its shots `burst.gap` apart on what it sees now, then reloads
        if (this.#burst > 0) {
            motor?.lookAtTarget(at, { turn_speed: this.#turn * 2 });
            if (!interrupted && (this.#gap -= seconds) <= 0) {
                this.#burst--; this.#gap += k.gun.burst.gap;
                this.#shoot(me.rotation, { spread: k.gun.spread, at });
            }
            return;
        }
        if (!interrupted && canSee && this.#cooldown > 0 && this.#cooldown <= k.gun.telegraph) {
            // the telegraph: it leads where she is going, and the body and gun swing to it before the shot
            const speed = this.projectile_speed;
            const lead = target && !target.destroyed ? this.#physics.predictTargetPosition(me, target, { projectile_speed: speed, max_seconds: 1 }).position : at;
            this.#aim = lead; this.telegraph = { angle: angleTo(me.position, lead), share: 1 - this.#cooldown / k.gun.telegraph };
        } else this.telegraph = null;
        motor?.lookAtTarget(this.telegraph ? this.#aim : at, { turn_speed: this.telegraph ? this.#turn * 4 : this.#turn });
        if (!interrupted && this.#cooldown <= 0 && canSee) {
            this.#cooldown = k.gun.interval + this.#random() * k.gun.jitter;
            const aim = this.#aim ?? at; this.telegraph = null; this.#aim = null;
            this.#shoot(angleTo(me.position, aim), { spread: k.gun.spread, at: aim });
            if (k.gun.burst) { this.#burst = k.gun.burst.count - 1; this.#gap = k.gun.burst.gap; }
        }
    }
    #suppressing(seconds, interrupted) {
        const k = this.#k, me = this.#entity, motor = this.motor, T = this.investigate;
        const clear = this.#physics.observeTarget(me, T, { near_range: k.vision.range }).line_clear;
        motor?.lookAtTarget(T, { turn_speed: this.#turn });
        if (clear) { this.#flank = null; motor?.stopMovement(); }
        else if (!this.#flank) {
            // no line to the spot: it looks for one, as classic's flank did
            const spot = this.#physics.findFiringPlacement?.(me, T, { near_range: Math.min(k.vision.range, 380), inner_range: 60, max_candidates: 12 });
            this.#flank = spot ? spot.position : 'none';
            if (spot) motor?.moveTo(spot.position, { speed: k.speeds.search });
        }
        if (!interrupted) this.#cooldown -= seconds;
        if (!interrupted && clear && this.#cooldown <= 0) { this.#cooldown = k.gun.suppress_interval; this.#shoot(angleTo(me.position, T), { spread: k.gun.spread * 2, at: T }); }
        this.#suppress -= seconds;
        if (this.#suppress <= 0) { this.state = 'searching'; this.#flank = null; this.#progress = null; }
    }
    #searching(seconds) {
        const k = this.#k, me = this.#entity, motor = this.motor, T = this.investigate;
        if (!T) { this.state = 'idle'; return; }
        if (this.#listen > 0) { this.#listen -= seconds; motor?.stopMovement(); motor?.lookAtTarget(T, { turn_speed: this.#turn }); return; }   // (what was that?)
        const d = distance(me.position, T);
        // no headway for 5 s (a jam in a doorway): it gives up on the spot
        if (!this.#progress || d < this.#progress.best - 4) this.#progress = { best: d, since: 0 };
        else if ((this.#progress.since += seconds) > 5 && d > k.ranges.arrive) { this.state = 'idle'; this.investigate = null; this.#errand = null; motor?.stopMovement(); return; }
        const job = this.#errand;
        if (job && d <= ERRAND_REACH) {
            motor?.stopMovement(); motor?.lookAtTarget(job.face, { turn_speed: this.#turn });
            if ((job.left -= seconds) <= 0) { this.#errand = null; this.#look = 0; job.done(); }
            return;
        }
        // (he faces the way he goes, and where he means to go when he cannot get nearer; what he last aimed at no longer holds his eyes)
        if (job || d > k.ranges.arrive) { if (Math.hypot(...(me.linear_velocity ?? [0, 0])) < 4) motor?.lookAtTarget(T, { turn_speed: this.#turn }); else this.#unfix(); motor?.moveTo(T, { speed: k.speeds.search, face_movement: true, turn_speed: this.#turn, ...(job ? { arrival_distance: ERRAND_REACH * .6 } : {}) }); return; }
        motor?.stopMovement(); this.#unfix();
        // nothing here: it looks round, and its suspicion runs out
        this.#look += seconds;
        motor?.setRotation(me.rotation + (this.#look < k.suspicion.look ? 3.6 : 3) * seconds);
        if (this.#look >= k.suspicion.look) {
            this.suspicion -= k.suspicion.give_up * seconds;
            if (this.suspicion <= 0) { this.suspicion = 0; this.state = 'idle'; this.investigate = null; }
        }
    }
    /** Lets go of what its body was held to face. */
    #unfix() { if (this.motor?.facing) this.motor.clearFacing(); }
    #idle(seconds) {
        const k = this.#k, me = this.#entity, motor = this.motor;
        this.#wander_wait -= seconds;
        if (this.#wander_wait <= 0) {
            this.#wander_wait = 2 + this.#random() * 3.33;
            const spot = this.#physics.findWanderPlacement(me, { origin: this.#home, near_range: k.ranges.wander, angle_sample: this.#random(), radius_sample: this.#random() });
            this.#wander = spot ? spot.position : null;
            if (this.#wander) this.#unfix(); if (this.#wander) motor?.moveTo(this.#wander, { speed: k.speeds.wander, face_movement: true, turn_speed: this.#turn * .5 });
        }
    }
    /** The speed of the rounds it fires (for the lead); the forces set it from its weapon. */
    projectile_speed = FALLBACK_SPEED;
    /** Seconds before its next shot. */
    get cooldown() { return this.#cooldown; }
}
