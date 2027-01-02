// WARDENS: the Sanctum's three, the Triumvirate (classic's reference/classic/entities/enemies.js, `GatlingGunner` with a
// persona). Each is a mantled war automaton twice her size with a gatling, and each has a move of its own, wound up
// where she can see it coming: Vesper lobs a burning censer over cover (and swings it round her: a wall of fire with one way out), Matins sings a hymn through walls that
// reveals her (or a slower one that turns and comes back to it: she is missed twice or not at all), Compline throws its chain hook past cover and drags her out (and sweeps the
// chain across the floor before it, standing to do it). Together they hold a slowly turning
// triangle round her (a circle strafe when one is left), fire only with a line on her (or on her cover, a moment after
// she slips behind it; anywhere once a hymn has revealed her) after a long readable telegraph, stagger their bursts
// so their fire comes in turns with a lull between, send one of them to a spot with a shot on where she went when she has hidden too long,
// and fire faster each time one falls. The last of them stands a moment while the others' light comes to it, and takes up
// the moves they had `also`, weaker (Last Rites). They kneel dark until woken (`wake`).
//
// `enemyForces` (enemies.mjs) plays one when an enemy record's `brain` is `warden`; its numbers are the record's
// `warden` block and each warden's `variants` entry (`readWarden`). The moves lay hazards (hazards.mjs) through the
// forces' `hazards`.

import { readEnemyDress } from './enemy-wear.mjs';

export const WARDEN_STATES = ['dormant', 'fighting', 'dead'];
export const WARDEN_MOVES = ['censer', 'hymn', 'hook', 'ash', 'response', 'penance'];
const APART = 4;   // seconds at least between one's moves, when it has more than one
const TAU = Math.PI * 2;

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks a warden enemy record's `warden` block and its `variants`, and returns the record. */
export function readWarden(record, where = 'enemy') {
    const w = record.warden;
    if (!w || typeof w !== 'object') throw new TypeError(`${where}.warden is missing`);
    const fields = {
        gun: ['burst', 'gap', 'reload', 'telegraph', 'spread', 'extend', 'extend_times', 'cover_fire', 'stagger', 'wake_hold'],
        enrage: ['gap_less', 'gap_min', 'reload_times', 'reload_min', 'burst_more'],
        squad: ['range', 'spin', 'separation', 'flank_after', 'flank_near', 'flank_far'],
        solo: ['near', 'far', 'flip'],
        speeds: ['formation', 'solo', 'flank'],
        last_rites: ['stand', 'power', 'every_times', 'first', 'apart']
    };
    for (const [group, names] of Object.entries(fields)) {
        if (!w[group] || typeof w[group] !== 'object') throw new TypeError(`${where}.warden.${group} is missing`);
        for (const name of names) number(w[group][name], `${where}.warden.${group}.${name}`);
    }
    if (typeof w.clips !== 'string') throw new TypeError(`${where}.warden.clips names the clips its moves play`);
    if (!(w.last_rites.power > 0)) throw new TypeError(`${where}.warden.last_rites.power is above 0`);
    if (!record.variants || !Object.keys(record.variants).length) throw new TypeError(`${where}.variants names the wardens`);
    for (const [name, v] of Object.entries(record.variants)) {
        // (its own move, and any it has `also`, each first made `first` s after it wakes)
        for (const [m, at] of [[v, `${where}.variants.${name}`], ...(v.also ?? []).map((m, i) => [m, `${where}.variants.${name}.also[${i}]`])]) {
            if (!WARDEN_MOVES.includes(m.move)) throw new TypeError(`${at}.move is one of ${WARDEN_MOVES.join(', ')}`);
            for (const field of ['every', 'wind', 'range', ...(m === v ? [] : ['first']), ...(m.stand === undefined ? [] : ['stand'])]) number(m[field], `${at}.${field}`);
            if (typeof m.hazard !== 'string') throw new TypeError(`${at}.hazard is a hazard record id`);
            if (m.sound !== undefined && typeof m.sound !== 'string') throw new TypeError(`${at}.sound is the sound of its wind-up`);
        }
        if (v.dress !== undefined) readEnemyDress(v.dress, `${where}.variants.${name}.dress`);   // (what it wears over its record's own)
        if (typeof v.name !== 'string') throw new TypeError(`${where}.variants.${name}.name is its name`);
    }
    return record;
}

const angleTo = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * One warden. `squad()` is every warden of its squad that still stands (itself among them), `shared` an object the
 * squad keeps together (who flanks, and `fallen`: `{variant, at}` of each that has fallen, `at` null for one from a save). `think(seconds)` each step. Its fields are what a page draws: `state`,
 * `telegraph` (`{kind: 'burst', angle, share}` before a burst), `winding` (`{kind, angle, share}` while its move winds
 * up), `firing` (a burst is on), `rage` (how many of the squad have fallen), `seen` (`{at, t}`, the last place and time
 * it saw her). `told(event, packet)` hears `woke`, `move` and `enraged`.
 */
export class wardenBrain {
    state = 'fighting'; telegraph = null; winding = null; firing = false; rage = 0; seen = null; variant; move; slot;
    #k; #w; #v; #physics; #entity; #target; #shoot; #random; #told; #blocks; #hazards; #squad; #shared;
    #t = 0; #hold = 0; #cooldown; #fired = 0; #gap = 0; #extended = 0; #burst; #reload; #shot_gap;
    #moves; #due = []; #tell = null; #made = null; #stand = 0; #facing = 0; #rites = null; #strafe = 1; #flank = null; #flank_at = 0;
    projectile_speed = 780;

    constructor({ physics, entity, kind, variant, slot = 0, target, shoot, squad, shared, hazards = null, blocks_sight = null, random = Math.random, told = () => {}, dormant = false }) {
        this.#k = kind; this.#w = kind.warden; this.#v = kind.variants[variant]; this.#physics = physics; this.#entity = entity; this.#target = target; this.#shoot = shoot;
        this.#squad = squad; this.#shared = shared; this.#hazards = hazards; this.#blocks = blocks_sight; this.#random = random; this.#told = told;
        this.#moves = [this.#v, ...(this.#v.also ?? [])];
        this.variant = variant; this.move = this.#v.move; this.slot = slot;
        const g = this.#w.gun;
        this.#burst = g.burst; this.#reload = g.reload; this.#shot_gap = g.gap; this.#cooldown = g.telegraph + .02;
        for (const _ of shared.fallen) this.#faster();   // (one brought back by a save burns as hot as it did)
        if (dormant) this.state = 'dormant'; else this.wake();
    }
    get entity() { return this.#entity; }
    get motor() { return this.#entity.motor; }
    /** Seconds before its next burst may begin. */
    get cooldown() { return this.#cooldown; }

    /** Wakes it: it moves at once, but its first burst waits `hold` s more its place in the squad's stagger. */
    wake(hold = this.#w.gun.wake_hold) {
        if (this.state === 'dead') return;
        this.state = 'fighting';
        this.#hold = hold + this.slot * this.#w.gun.stagger;
        this.#due = this.#moves.map(m => this.#t + (m.first ?? 2 + m.every * (.3 + .25 * this.slot)));
        this.#told('woke', {});
    }
    /** One of its squad has fallen: it fires faster. */
    enrage() { this.#faster(); this.#told('enraged', { rage: this.rage }); }
    #faster() {
        const e = this.#w.enrage;
        this.#shot_gap = Math.max(e.gap_min, this.#shot_gap - e.gap_less);
        this.#reload = Math.max(e.reload_min, this.#reload * e.reload_times);
        this.#burst += e.burst_more; this.rage++;
    }

    /** LAST RITES: none of its squad but it stands, and it has not yet taken up their moves. */
    #last() { return !this.#rites && this.#shared.fallen.length > 0 && this.#squad().every(o => o === this); }
    /** It takes up the moves the fallen had `also`, weaker and further apart, the first `first` s after it has stood for `stand` s. */
    #takeUp(stand) {
        const R = this.#w.last_rites, kinds = this.#k.variants, taken = this.#shared.fallen.filter(f => f.variant !== this.variant && kinds[f.variant]);
        this.#rites = { from: this.#t, stand, fallen: taken.map(f => ({ ...f, name: kinds[f.variant].name, eye: kinds[f.variant].eye })) };
        const moves = taken.flatMap(f => kinds[f.variant].also ?? []).map(m => ({ ...m, every: m.every * R.every_times, power: R.power }));
        this.#moves = [...this.#moves, ...moves];
        this.#due = [...this.#moves.slice(0, -moves.length || undefined).map((m, i) => Math.max(this.#due[i] ?? 0, this.#t + stand + 1)), ...moves.map((m, i) => this.#t + stand + R.first + i * R.apart)];
    }
    /** The rites while it stands for them: `{share, fallen: [{variant, at, name, eye}]}` (0 to 1), or null. */
    get rites() { const R = this.#rites; return R && this.state === 'fighting' && this.#t - R.from < R.stand ? { share: (this.#t - R.from) / R.stand, fallen: R.fallen } : null; }
    /** The squad's fallen, by variant (for a save). */
    get fallen() { return this.#shared.fallen.map(f => f.variant); }

    /** The move it last made, `{move, t}` (`t` seconds ago), or null. */
    get made() { return this.#made && { move: this.#made.move, t: this.#t - this.#made.t }; }
    /** What its body plays: the move winding up (`ash`), or the one just made (`ash_go`). */
    get arms() {   // (a sweep's by the side it goes to: `penance_l`, `penance_l_go`)
        const way = side => side ? side > 0 ? '_r' : '_l' : '';
        if (this.rites) return 'rites';
        return this.#tell ? this.#tell.m.move + way(this.#tell.side) : this.#made && this.#t - this.#made.t < .1 ? this.#made.move + way(this.#made.side) + '_go' : null;
    }

    interrupt() { return false; }
    struck() {}
    hear() { return false; }
    die() {
        if (this.state === 'dead') return;
        this.state = 'dead'; this.telegraph = null; this.winding = null; this.firing = false; this.motor?.stopMovement();
        if (this.#shared.flanker === this) this.#shared.flanker = null;
        this.#shared.fallen.push({ variant: this.variant, at: [...this.#entity.position] });
        for (const other of this.#squad()) if (other !== this && other.state !== 'dead') other.enrage();
    }

    /** Whether it has her now: a line on her, or a hymn's reveal. */
    get on_her() { return this.state === 'fighting' && this.seen?.t === this.#t; }

    think(seconds) {
        if (this.state !== 'fighting') return;
        this.#t += seconds; this.#hold = Math.max(0, this.#hold - seconds);
        const me = this.#entity, motor = this.motor, g = this.#w.gun, target = this.#target();
        const here = target && !target.destroyed && !target.get('dead') ? target : null;
        if (!here) { motor?.stopMovement(); this.telegraph = null; this.firing = false; return; }
        const her = [...here.position];
        // what it knows of her: sight (a clear line, and no smoke between), a hymn's reveal, and where it last saw her
        const look = this.#physics.observeTarget(me, here, { near_range: 1e5, fov: TAU });
        const sight = look.line_clear && !this.#blocks?.(me.position, her), revealed = !!here.get('revealed');
        if (sight || revealed) this.seen = { at: her, t: this.#t };
        const cover = !sight && !!this.seen && (revealed || (this.#fired > 0 && this.#t - this.seen.t < g.cover_fire));
        const aim = sight || revealed ? her : cover ? this.seen.at : her;

        // the last of them: it stands while the others' light comes to it, whatever it was winding up let go
        // (one a save brought back alone had done so already: it has their moves, and no more is made of it)
        if (this.#last()) {
            const now = this.#shared.fallen.some(f => f.at); this.#tell = null; this.winding = null; this.#stand = 0;
            this.#takeUp(now ? this.#w.last_rites.stand : 0); if (now) this.#told('last_rites', { fallen: this.#rites.fallen });
        }
        if (this.rites) {
            this.telegraph = null; this.firing = false; this.#fired = 0; this.#gap = 0; this.#cooldown = Math.max(g.telegraph + .5, this.#cooldown);
            motor?.stopMovement(); motor?.lookAtTarget(aim, { turn_speed: 2 });
            return;
        }

        this.#ownMove(her, sight, revealed);
        if (this.#planted(seconds)) { /* it stands and faces the way it sweeps */ } else this.#steer(her, look, seconds);

        // the gatling: no burst begins (or goes on) without a line on her or her cover, in the grace after waking, or
        // while Compline's hands are on its hook, Vesper's on its censer's chain, Matins' raised, or Compline is sweeping its chain; it will telegraph again first
        const blind = !(sight || cover || revealed), busy = ['hook', 'ash', 'response', 'penance'].includes(this.#tell?.m.move) || this.#stand > 0;
        if (this.#hold > 0 || blind || busy) {
            if (busy && !this.#tell) this.#cooldown -= seconds;   // (it rests as it sweeps)
            else if (busy && (this.#fired > 0 || this.#tell?.m.move !== 'hook')) this.#cooldown = this.#reload;   // (a burst its move cut short is a burst spent; and after a swing or a call it rests, so those are met on their own)
            this.telegraph = null; this.firing = false; this.#fired = 0; this.#gap = 0;
            this.#cooldown = Math.max(this.#cooldown, g.telegraph + seconds);
            if (!(this.#stand > 0 || this.#tell?.m.stand)) motor?.lookAtTarget(aim, { turn_speed: 4 });
            return;
        }
        if (this.#cooldown > 0) {
            this.#cooldown -= seconds; this.firing = false;
            if (this.#cooldown > 0 && this.#cooldown <= g.telegraph) {
                // the telegraph, leading where she is going
                const lead = sight ? this.#physics.predictTargetPosition(me, here, { projectile_speed: this.projectile_speed, max_seconds: 1 }).position : aim;
                this.telegraph = { kind: 'burst', angle: angleTo(me.position, lead), share: 1 - this.#cooldown / g.telegraph };
                motor?.lookAtTarget(lead, { turn_speed: 10 });
            } else { this.telegraph = null; motor?.lookAtTarget(aim, { turn_speed: 4 }); }
            return;
        }
        this.telegraph = null;
        motor?.lookAtTarget(aim, { turn_speed: 8 });
        if (this.#fired < this.#burst) {
            this.firing = true;
            if ((this.#gap -= seconds) <= 0) {
                this.#gap += this.#shot_gap; this.#fired++;
                this.#shoot(me.rotation, { spread: g.spread, at: aim });
            }
            return;
        }
        // the burst is spent: while the others reload it may keep the line hot a little longer (`extend_times`, 0: they leave a lull)
        const squad = this.#squad();
        if (squad.length > 1 && this.#extended < g.extend_times && squad.every(o => o === this || o.cooldown > g.telegraph)) { this.#fired -= g.extend; this.#extended++; return; }
        this.#cooldown = this.#reload; this.#fired = 0; this.#gap = 0; this.#extended = 0; this.firing = false;
    }

    /** A move it stands for (`stand` s after it winds up): it stops, and turns to face where the move is going and nowhere else. */
    #planted(seconds) {
        const T = this.#tell?.m.stand ? this.#tell : null;
        this.#stand = Math.max(0, this.#stand - seconds);
        if (!T && !this.#stand) return false;
        const a = T ? T.angle : this.#facing;
        this.motor?.stopMovement(); this.motor?.lookInDirection([Math.cos(a), Math.sin(a)], { turn_speed: 8 });
        return true;
    }

    /** Its formation place round her, a circle strafe alone, a route to her with no line, or the flank. */
    #steer(her, look, seconds) {
        const w = this.#w, me = this.#entity, motor = this.motor, squad = this.#squad(), dist = look.distance;
        this.#flanking(squad);
        if (this.#flank) { motor?.moveTo(this.#flank, { speed: w.speeds.flank, arrival_distance: 16, personal_space: w.squad.separation }); return; }
        if (!look.line_clear) { motor?.moveTo(her, { speed: w.speeds.formation, arrival_distance: w.squad.range * .6, personal_space: w.squad.separation }); return; }
        if (squad.length > 1) {
            const index = squad.indexOf(this), a = this.#t * w.squad.spin + index * TAU / squad.length;
            const place = [her[0] + Math.cos(a) * w.squad.range, her[1] + Math.sin(a) * w.squad.range];
            // (straight there: its place moves every step, and a fresh route each step would cost a path search each)
            motor?.moveTo(place, { speed: w.speeds.formation, arrival_distance: 10, personal_space: w.squad.separation, direct: true });
            return;
        }
        if (this.#random() < w.solo.flip * seconds) this.#strafe *= -1;   // (it turns its strafe about now and then)
        const toHer = angleTo(me.position, her);
        const a = dist < w.solo.near ? toHer + Math.PI : dist > w.solo.far ? toHer : toHer + Math.PI / 2 * this.#strafe;
        motor?.setMovement([Math.cos(a), Math.sin(a)], { speed: w.speeds.solo });
    }

    /** Hidden too long: one of the squad (only one) goes to a spot with a shot on where she was. */
    #flanking(squad) {
        const w = this.#w, shared = this.#shared;
        if (shared.flanker && (shared.flanker.state === 'dead' || !squad.includes(shared.flanker))) shared.flanker = null;
        const last = Math.max(...squad.map(o => o.seen ? o.seen.t : -Infinity));
        if (!this.seen || this.#t - last < w.squad.flank_after) { if (shared.flanker === this) shared.flanker = null; this.#flank = null; return; }
        if (!shared.flanker) shared.flanker = this;
        if (shared.flanker !== this) { this.#flank = null; return; }
        if (!this.#flank || this.#t > this.#flank_at) {
            this.#flank_at = this.#t + 1;
            const spot = this.#physics.findFiringPlacement?.(this.#entity, this.seen.at, { near_range: w.squad.flank_far, inner_range: w.squad.flank_near, max_candidates: 12 });
            this.#flank = spot ? spot.position : null;
        }
    }

    /** Its own move, one at a time: a wind-up that reads, then the censer, the hymn or the hook. */
    #ownMove(her, sight, revealed) {
        const me = this.#entity, hazards = this.#hazards;
        if (!hazards) return;
        const knows = sight || revealed, hidden = this.seen ? this.#t - this.seen.t : Infinity;
        if (this.#tell) {
            const T = this.#tell, v = T.m, move = v.move;
            if ((move === 'hook' || move === 'penance' && this.#t < T.from + v.wind * .6) && knows) T.angle = angleTo(me.position, her);   // it tracks her while it winds; a sweep's way is set by then
            this.winding = { kind: move, hazard: v.hazard, side: T.side, angle: T.angle, share: Math.min(1, (this.#t - T.from) / v.wind) };
            if (this.#t < T.from + v.wind) return;
            this.#tell = null; this.winding = null;
            const power = (me.get('damage_scale') ?? 1) * (v.power ?? 1);   // (a move taken up from the fallen is weaker)
            this.#made = { move, t: this.#t, side: T.side }; this.#stand = v.stand ?? 0; this.#facing = T.angle;
            if (move === 'censer') {
                const to = knows ? her : this.seen?.at;
                if (to) hazards.lay(v.hazard, to, { owner: me, power, from: [...me.position] });
            } else if (move === 'ash') {
                // (round where she stands, or was last seen; the way out to one side of her, never straight at it or away)
                const to = knows ? her : this.seen?.at, side = this.#random() < .5 ? -1 : 1;
                if (to) hazards.lay(v.hazard, to, { owner: me, power, angle: angleTo(me.position, to) + side * (Math.PI / 2 + (this.#random() - .5) * .8) });
            } else if (move === 'hymn' || move === 'response') hazards.lay(v.hazard, [...me.position], { owner: me, power });
            else hazards.lay(v.hazard, [...me.position], { owner: me, power, angle: T.angle, side: T.side ?? 1 });
            this.#told('move', { move });
            return;
        }
        if (this.#hold > 0) return;
        // (the one that has waited longest goes first, so a quick one never crowds the others out)
        for (const [i, m] of [...this.#moves.entries()].sort(([a], [b]) => this.#due[a] - this.#due[b])) {
            if (this.#t < this.#due[i]) return;
            const far = distance(her, me.position);
            if (m.move === 'censer' || m.move === 'ash') {   // (at her, or where it lost her: its own smoke hides her from it)
                const to = knows ? her : hidden < 4 ? this.seen.at : null;
                if (!to || distance(to, me.position) > m.range) continue;
            } else if (m.move === 'hook') { if (far > m.range || !(knows || hidden < 2)) continue; }
            else if (m.move === 'response' && far > m.range || m.move === 'penance' && (far > m.range || !knows)) continue;   // (past its edge it would never reach her)
            this.#due = this.#due.map((due, j) => j === i ? this.#t + m.every : Math.max(due, this.#t + m.wind + APART));
            this.#tell = { m, from: this.#t, side: m.move === 'penance' ? this.#random() < .5 ? -1 : 1 : 0, angle: angleTo(me.position, knows ? her : this.seen?.at ?? her) };
            this.#told('winding', { move: m.move, sound: m.sound });
            return;
        }
    }
}
