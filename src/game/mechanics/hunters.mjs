// HUNTERS: the Demoness's own and Lilitu herself (classic's reference/classic/entities/hunters.js). A hunter is a ganger
// made for the dark: the gunner brain with night vision (its record's `vision.night`: shadow does not hide her, and in
// the dark it still picks her out), and on top of it a crimson dash to close on her (twice in a row for an alpha), a
// sidestep out of the line of fire when it is hit, and a claw up close. The Demoness adds a whip-claw at reach and
// dashes to whatever she last heard. Lilitu's duel (a record with `duel`) grows her kit as she bleeds:
//
//   I   (to `p2` of her health)  Ember Sigils where she last saw or heard her; a fan of ember bolts
//   II  (to `p3`)                + Shadow Step (a flare where she is and where she will be, then behind her and a claw);
//                                  Wing Gale (a cone that throws her back and breaks a blade's guard); Blood Mirror
//                                  (two one-hit decoys, and she may be any of the three); and only in II, Snuff: she draws the
//                                  dark in round a flame held against her and puts it out (`flame`; a wall between, a flit, or the flame in her eyes saves it)
//   III                          + Infernal Rite (the edges burn, the safe circle shrinks); quicker dashes; the whip
//                                  strikes twice
//
// A haymaker's `stagger` stops everything she does for a moment and loses whatever she was winding up. `enemyForces`
// plays one when an enemy record's `brain` is `hunter`; its numbers are the record's `hunter`, `whip` and `duel` blocks
// (`readHunter`). With a `tells` block her dash, claw and whip wind up first too, aimed where she stood as they began (step
// aside and they miss); one move winds up at a time, and she stands still and holds her fire for it (tells.mjs draws it).
// With a `lash` block the whip is a braid with a blade at its end: it winds up, then sweeps once right round her, cutting
// whoever its blade passes between `inner` and `whip.far` (nearer in it goes over them, and a flit takes them through it), then drags while she stands open.

import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';
import { gunnerBrain } from './gunner.mjs';
import { lashFlow, readLash } from './braid-lash.mjs';
import { clawFlow, whipFlow } from './cat-whip.mjs';

const TAU = Math.PI * 2, FRESH = .1;   // seconds a dash or a strike counts as just made
const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };
const angleTo = (from, to) => Math.atan2(to[1] - from[1], to[0] - from[0]);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const side = turn => turn > 0 ? '_r' : '_l';   // (which way a lash goes round: its clips are named for it)
const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };

/** Checks a hunter enemy record's `hunter` block (and its `whip` and `duel`, if it has them), and returns the record. */
export function readHunter(record, where = 'enemy') {
    const groups = {
        hunter: ['dashes', 'dash_every', 'dash_first', 'dash_near', 'dash_far', 'dash_short', 'chain_gap', 'retry', 'sidestep_chance', 'sidestep', 'sidestep_ready', 'sidestep_rest', 'noise', 'claw', 'claw_reach', 'claw_every'],
        tells: ['dash', 'claw', 'whip', 'rest', 'claw_spread', 'whip_width'],
        whip: ['damage', 'near', 'far', 'every', 'first', 'search_near', 'search_far'],
        duel: ['p2', 'p3', 'sigil_spread', 'sigil_reach', 'heard', 'bolt_every', 'bolt_tell', 'bolt_fan', 'bolt_spread', 'bolt_near', 'bolt_far', 'step_every', 'step_tell', 'step_behind', 'step_near', 'step_far', 'step_claw', 'gale_every', 'gale_tell', 'gale_reach', 'gale_spread', 'gale_push', 'gale_hit', 'guard_break', 'mirror_every', 'mirror_spread', 'rite_every', 'snuff_every', 'snuff_tell', 'snuff_reach', 'dash_every_3', 'whip_twice', 'quicker_3']
    };
    if (!record.hunter) throw new TypeError(`${where}.hunter is missing`);
    for (const [group, names] of Object.entries(groups)) {
        if (record[group] === undefined && group !== 'hunter') continue;
        for (const name of names) number(record[group][name], `${where}.${group}.${name}`);
    }
    if (record.lash) { readLash(record.lash, `${where}.lash`); if (!record.whip) throw new TypeError(`${where}.lash needs a whip: its damage, its reach and how often`); }
    if (record.duel) {
        const d = record.duel;
        for (const name of ['sigil_every', 'sigils']) if (!(Array.isArray(d[name]) && d[name].length === 3)) throw new TypeError(`${where}.duel.${name} is one number for each phase`);
        for (const name of ['sigil', 'rite', 'bolt_weapon', 'mirror']) if (typeof d[name] !== 'string') throw new TypeError(`${where}.duel.${name} is an id`);
        if (!d.first || typeof d.first !== 'object') throw new TypeError(`${where}.duel.first gives when each move is first due`);
    }
    if (record.expires !== undefined) number(record.expires, `${where}.expires`);
    return record;
}

/**
 * One hunter, the Demoness or Lilitu: the ganger's brain and, after it, its dash, claw and whip and (with `duel`) her
 * duel. Besides the gunner's fields: `phase` (1..3, the duel), `tell` (`{kind, share, at?, to?}` while a duel move
 * winds up), `lash` (`{kind: 'sweep' | 'rest', share, angle, turn}` while a braid sweeps or drags: `angle` where its blade is, `turn` the way it goes, 1 or -1), `dash` (`{from, to, age}`, the last dash, for its trail), `strike` (`{kind, angle, age}`, the last claw or whip), `gust` (`{angle, age}`, the last Wing Gale's wind), `arms` (the clip her arms play) and `pose`
 * (the move winding up, or with `_go` the one just made: what her wings and arms follow, wings.mjs and tells.mjs), `staggered`, `expired` (a mirror's time is up).
 * `told(event, packet)` hears `tell` (a move starting to wind up), `lash` (it starts to sweep), `dash`, `claw`, `whip`, `phase`, `sigils`, `bolts`, `step`, `gale`, `guard_broken`, `mirror`, `rite`, `snuff` (`{landed}`).
 * `flame()` is whether the light she carries burns (Lilitu's Snuff).
 * `spawn(id, at, options)` brings the mirror's decoys; `noise(at, radius)` is a dash heard by others.
 */
export class hunterBrain extends gunnerBrain {
    phase = 1; tell = null; lash = null; dash = null; strike = null; gust = null; staggered = 0; expired = false;
    #k; #h; #physics; #damage; #target; #random; #told; #hazards; #spawn; #noise; #shoot; #flame;
    #t = 0; #dash_cd; #chain = 0; #claw_cd = 0; #whip_cd; #hit = false; #heard = null; #duel = null; #whip2 = 0; #dash_every; #made = null; #rested = 0;

    constructor(options) {
        super(options);
        const { physics, damage, kind, target, random = Math.random, told = () => {}, hazards = null, spawn = null, noise = null, shoot, flame = () => false } = options;
        this.#k = kind; this.#h = kind.hunter; this.#physics = physics; this.#damage = damage; this.#target = target; this.#random = random; this.#told = told;
        this.#hazards = hazards; this.#spawn = spawn; this.#noise = noise; this.#shoot = shoot; this.#flame = flame;
        this.#dash_every = this.#h.dash_every;
        this.#dash_cd = this.#h.dash_first * (1 + random() * 1.33);
        this.#whip_cd = kind.whip?.first ?? 0;
        if (kind.duel) { const f = kind.duel.first; this.#duel = { ...f }; }
    }

    /** How hard her blows land: 1, and more on a late wave. */
    get #power() { return this.entity.get('damage_scale') ?? 1; }

    get pose() { return this.state === 'dead' || this.staggered ? null : this.tell ? this.tell.kind + (this.tell.kind === 'lash' ? side(this.tell.turn) : '') : this.lash ? `lash_${this.lash.kind}${side(this.lash.turn)}` : this.#made?.age < FRESH ? this.#made.kind + '_go' : null; }

    /** The same for her arms: a claw out of a Shadow Step swings them, though her wings are still the step's. */
    get arms() { return !this.tell && this.strike?.kind === 'claw' && this.strike.age < FRESH && this.pose ? 'claw_go' : this.pose; }

    /** A haymaker (or a spill): nothing for `seconds`, and whatever she was winding up is lost. */
    stagger(seconds) { super.stagger(seconds); this.tell = this.lash = null; }
    struck(from) { super.struck(from); this.#hit = true; }
    /** Lilitu remembers where she last heard her (her sigils go there). */
    hear(at, strength = 1) { const heard = super.hear(at, strength); if (heard || this.state === 'alert') this.#heard = { at: [...at], t: this.#t }; return heard; }

    think(seconds) {
        if (this.state === 'dead') return;
        this.#t += seconds;
        if (this.dash) this.dash.age += seconds;
        if (this.strike) this.strike.age += seconds;
        if (this.gust) this.gust.age += seconds;
        if (this.#made) this.#made.age += seconds;
        if (this.#k.expires !== undefined && this.#t >= this.#k.expires) { this.expired = true; return; }
        if (this.staggered > 0) { this.staggered = Math.max(0, this.staggered - seconds); this.motor?.stopMovement(); return; }
        // (a hunter with `tells` stands and faces it while a move winds up, and holds her fire)
        // (one whose braid is swinging or dragging turns with it, and does nothing else)
        const still = this.lash || (this.tell && (this.#k.tells || this.tell.kind === 'lash'));
        if (this.lash) this.#swing(seconds);
        else if (still) { this.telegraph = null; this.motor?.stopMovement(); const [x, y] = this.entity.position, a = this.tell.angle + (this.tell.kind === 'lash' ? this.tell.turn * lashFlow('wind', this.tell.share).body : this.#k.cat && this.tell.kind === 'whip' ? whipFlow(this.tell.share) : this.#k.cat && this.tell.kind === 'claw' ? clawFlow(this.tell.share) : 0); this.motor?.lookAtTarget([x + Math.cos(a) * 100, y + Math.sin(a) * 100], { turn_speed: 14 }); }
        else super.think(seconds);
        if (this.state === 'dead') return;
        const h = this.#h, me = this.entity, target = this.#target();
        const her = target && !target.destroyed && !target.get('dead') ? target : null;
        this.#dash_cd -= seconds; this.#claw_cd -= seconds; this.#whip_cd -= seconds;
        const hit = this.#hit; this.#hit = false;
        const engaged = this.state === 'alert' || this.state === 'suppressing';
        if (!her) { this.tell = this.lash = null; return; }
        const tells = this.#k.tells;
        const at = her.position, d = distance(me.position, at), toHer = angleTo(me.position, at);
        this.#wind(her);
        // (with `tells`, a move waits for the one winding up, `rest` seconds after it, and for a shot being lined up)
        const free = this.#k.lash && (this.lash || this.tell) ? false : !tells || (!this.tell && !this.telegraph && this.#t >= this.#rested);
        if (tells && this.#k.duel) this.#duelStep(her, d, engaged, free);   // (her great moves have first pick of a free moment)
        // a dash at her from across the room (an alpha's second hard on the first)
        if (free && !(tells && this.tell) && engaged && this.#dash_cd <= 0 && d > h.dash_near && d < h.dash_far) {
            const to = [at[0] - Math.cos(toHer) * h.dash_short, at[1] - Math.sin(toHer) * h.dash_short];
            if (!tells) this.#dashed(this.#dashTo(to));
            else if (this.#blocked(me.position, to)) this.#dash_cd = h.retry;
            else this.#begin('dash', tells.dash, { to, angle: toHer });
        }
        // hit: a sidestep out of the line of fire, now and then
        if (hit && !still && this.#dash_cd > h.sidestep_ready && this.#dash_cd < this.#dash_every && this.#random() < h.sidestep_chance) {
            const side = this.#random() < .5 ? 1 : -1, ux = Math.cos(toHer), uy = Math.sin(toHer);
            if (this.#dashTo([me.position[0] - uy * h.sidestep * side, me.position[1] + ux * h.sidestep * side])) this.#dash_cd = Math.max(this.#dash_cd, h.sidestep_rest);
        }
        // a claw up close
        if (free && !this.tell && engaged && d < h.claw_reach + this.#k.radius && this.#claw_cd <= 0) {
            this.#claw_cd = h.claw_every;
            if (tells) this.#begin('claw', tells.claw, { angle: toHer }); else this.#strike(her, h.claw, 'claw');
        }
        const w = this.#k.whip;
        if (w) {
            // the whip-claw at reach
            if (free && !(tells && this.tell) && engaged && this.#whip_cd <= 0 && d > w.near && d < w.far && this.#clear(at)) {
                this.#whip_cd = w.every;
                if (this.#k.lash) this.#begin('lash', this.#k.lash.wind, { angle: toHer, turn: this.#random() < .5 ? 1 : -1 });
                else if (tells) this.#begin('whip', tells.whip, { angle: toHer }); else this.#strike(her, w.damage, 'whip');
                if (this.#k.duel && this.phase >= 3) this.#whip2 = this.#k.duel.whip_twice + (tells?.whip ?? 0);
            }
            // lost her: she is gone to the noise
            if (this.state === 'searching' && this.investigate && this.#dash_cd <= 0) {
                const dd = distance(me.position, this.investigate);
                if (dd > w.search_near && dd < w.search_far && this.#dashTo(this.investigate)) this.#dash_cd = this.#dash_every;
            }
        }
        if (this.#whip2 > 0 && (this.#whip2 -= seconds) <= 0) {
            this.#whip2 = 0;
            if (d < w.far + 10 && this.#clear(at)) { if (!tells) this.#strike(her, w.damage, 'whip'); else if (!this.tell) this.#begin('whip', tells.whip * .75, { angle: toHer }); }
        }
        if (this.#k.duel && !tells) this.#duelStep(her, d, engaged, free);
    }

    #begin(kind, seconds, more) { this.telegraph = null; this.tell = { kind, from: this.#t, at: this.#t + seconds, share: 0, ...more }; this.#told('tell', { kind }); }
    /** What is winding up: when it is due, the move happens, where it was aimed. */
    #wind(her) {
        const tl = this.tell; if (!tl) return;
        tl.share = Math.min(1, (this.#t - tl.from) / (tl.at - tl.from));
        if (tl.kind === 'bolts' || tl.kind === 'snuff') tl.angle = angleTo(this.entity.position, her.position);
        if (tl.kind === 'snuff') tl.to = [...her.position];   // (it closes on her, wherever she goes)
        if (this.#t < tl.at) return;
        this.tell = null; this.#made = { kind: tl.kind, age: 0 }; this.#rested = this.#t + (this.#k.tells?.rest ?? 0);
        if (tl.kind === 'bolts') this.#bolts(her);
        else if (tl.kind === 'step') this.#step(her, tl.to);
        else if (tl.kind === 'gale') this.#gale(her, tl.angle);
        else if (tl.kind === 'snuff') this.#told('snuff', { landed: !her.get('dodging') && distance(this.entity.position, her.position) < this.#k.duel.snuff_reach * 1.25 && this.#clear(her.position) });
        else if (tl.kind === 'dash') this.#dashed(this.#dashTo(tl.to));
        else if (tl.kind === 'lash') { this.lash = { kind: 'sweep', share: 0, age: 0, aim: tl.angle, round: 0, from: tl.angle + Math.PI, angle: tl.angle + Math.PI, turn: tl.turn }; this.#told('lash', { turn: tl.turn }); }
        else {
            const T = this.#k.tells, h = this.#h, me = this.entity.position, d = distance(me, her.position), off = Math.abs(wrap(angleTo(me, her.position) - tl.angle));
            const hits = tl.kind === 'claw' ? d < h.claw_reach + this.#k.radius && off < T.claw_spread
                : d < this.#k.whip.far + 10 && off < Math.PI / 2 && Math.sin(off) * d < T.whip_width / 2 && this.#clear(her.position);
            if (hits) this.#strike(her, tl.kind === 'claw' ? h.claw : this.#k.whip.damage, tl.kind, tl.angle);
            else { this.strike = { kind: tl.kind, angle: tl.angle, age: 0 }; this.#told(tl.kind, { landed: false }); }
        }
    }
    /** The braid's sweep, once round from behind her, and its swing after: her body goes ahead of it (`lashFlow`), then stands open. */
    #swing(seconds) {
        const s = this.lash, L = this.#k.lash, w = this.#k.whip, me = this.entity, her = this.#target();
        this.motor?.stopMovement(); this.telegraph = null; s.age += seconds;
        const was = s.round; s.share = Math.min(1, s.age / L[s.kind]);
        const flow = lashFlow(s.kind, s.share), face = s.aim + s.turn * flow.body;
        this.motor?.lookAtTarget([me.position[0] + Math.cos(face) * 100, me.position[1] + Math.sin(face) * 100], { turn_speed: 40 });
        if (s.kind === 'sweep') {
            const now = s.round = flow.blade; s.angle = s.from + s.turn * now;
            if (her && !her.destroyed && !her.get('dead')) {
                // how far round from where it began she stands: cut as the blade passes her, once (a flit, `dodging`, takes her through it)
                let on = (s.turn * (angleTo(me.position, her.position) - s.from)) % TAU; if (on < 0) on += TAU;
                const d = distance(me.position, her.position);
                if (on >= was && on < now && !her.get('dodging') && d >= L.inner && d < w.far + 10 && this.#clear(her.position)) this.#strike(her, w.damage, 'whip');
            }
        }
        if (s.share < 1) return;
        if (s.kind === 'sweep') this.lash = { ...s, kind: 'rest', share: 0, age: 0 };
        else { this.lash = null; this.#whip_cd = w.every; }   // (the next is `every` after she has recovered)
    }
    /** After a dash at her: the next (an alpha's second hard on the first), or a moment before it tries again. */
    #dashed(there) {
        const h = this.#h;
        if (!there) { this.#dash_cd = h.retry; return; }
        this.#chain++;
        this.#dash_cd = this.#chain < h.dashes ? h.chain_gap : this.#dash_every * (.8 + this.#random() * .4);
        if (this.#chain >= h.dashes) this.#chain = 0;
    }

    /** Lilitu's duel: her phase from her blood, then at most one tell at a time. */
    #duelStep(her, d, engaged, free) {
        const D = this.#k.duel, T = this.#duel, me = this.entity, now = this.#t, at = her.position;
        const share = me.get('health') / (me.get('max_health') || 1), phase = share > D.p2 ? 1 : share > D.p3 ? 2 : 3;
        if (phase > this.phase) {
            // she sheds her grace
            this.phase = phase; this.tell = null;
            this.#told('phase', { phase });
            if (phase === 2) { T.mirror = now + 1.5; T.step = now + 3; T.snuff = now + 2; }
            if (phase === 3) { T.rite = now + 1; this.#dash_every = D.dash_every_3; this.#dash_cd = Math.min(this.#dash_cd, .5); }
        }
        if (this.tell) return;
        const clear = this.#clear(at), quick = this.phase >= 3 ? D.quicker_3 : 1;
        // Ember Sigils where she last saw or heard her, and round it
        if (now >= T.sigil) {
            const fresh = engaged ? [...at] : this.#heard && now - this.#heard.t < D.heard ? this.#heard.at : null;
            T.sigil = now + D.sigil_every[this.phase - 1] * (.85 + this.#random() * .3);
            if (fresh && distance(fresh, me.position) < D.sigil_reach && this.#hazards) {
                const laid = [];
                for (let i = 0; i < D.sigils[this.phase - 1]; i++) {
                    const a = this.#random() * TAU, r = i ? D.sigil_spread * (.6 + this.#random() * .5) : 0;
                    const spot = [fresh[0] + Math.cos(a) * r, fresh[1] + Math.sin(a) * r];
                    if (i && this.#blocked(fresh, spot)) continue;
                    laid.push(this.#hazards.lay(D.sigil, spot, { owner: me }));
                }
                this.#told('sigils', { count: laid.length });
            }
        }
        // the Infernal Rite (III): the safe circle round where she stands
        if (this.phase >= 3 && now >= T.rite && this.#hazards) { T.rite = now + D.rite_every; this.#hazards.lay(D.rite, [...at], { owner: me }); this.#told('rite', {}); }
        if (!free) return;
        // Blood Mirror (II+): two decoys, and she may be any of the three
        if (this.phase >= 2 && now >= T.mirror && engaged) { T.mirror = now + D.mirror_every; this.#mirror(); return; }
        // Snuff (II alone): the dark drawn in round the flame she carries
        if (this.phase === 2 && now >= T.snuff && engaged && clear && d < D.snuff_reach && this.#flame()) {
            T.snuff = now + D.snuff_every; this.#begin('snuff', D.snuff_tell, { to: [...at], angle: angleTo(me.position, at) }); return;
        }
        // Wing Gale (II+) up close
        if (this.phase >= 2 && now >= T.gale && d < D.gale_reach * .85 && clear) {
            T.gale = now + D.gale_every; this.#begin('gale', D.gale_tell, { angle: angleTo(me.position, at) }); return;
        }
        // Shadow Step (II+): a flare where she is and where she will be
        if (this.phase >= 2 && now >= T.step && d > D.step_near && d < D.step_far && engaged) {
            const spot = this.#behind(her);
            if (spot) { T.step = now + D.step_every * (this.phase >= 3 ? .7 : 1); this.#begin('step', D.step_tell, { to: spot, angle: angleTo(me.position, at) }); return; }
        }
        // ember bolts at range, with a clear line
        if (now >= T.bolt && engaged && clear && d > D.bolt_near && d < D.bolt_far) { T.bolt = now + D.bolt_every * quick; this.#begin('bolts', D.bolt_tell, { angle: angleTo(me.position, at) }); }
    }

    #bolts(her) {
        const D = this.#k.duel, a = angleTo(this.entity.position, her.position);
        for (let i = 0; i < D.bolt_fan; i++) this.#shoot(a + (i - (D.bolt_fan - 1) / 2) * D.bolt_spread, { spread: 0, at: her.position, weapon: D.bolt_weapon });
        this.#told('bolts', { angle: a });
    }
    /** Shadow Step: there in a blink, and a claw. */
    #step(her, to) {
        const from = [...this.entity.position];
        if (!this.#teleport(to)) return;
        this.dash = { from, to: [...this.entity.position], age: 0 };
        this.#physics.updateBody(this.entity, { rotation: angleTo(this.entity.position, her.position) });   // (she comes out of it facing her, or her claw would swing at nothing)
        this.motor?.lookAtTarget(her.position, { turn_speed: 30 });
        this.#noise?.(this.entity.position, this.#h.noise);
        this.#told('step', { from, to });
        if (distance(this.entity.position, her.position) < 90) { this.#claw_cd = this.#h.claw_every; this.#strike(her, this.#h.claw * this.#k.duel.step_claw, 'claw'); }
    }
    /** Wing Gale: a cone of wind before her; caught, she is thrown back and her blade's guard broken. */
    #gale(her, angle) {
        const D = this.#k.duel, me = this.entity, at = her.position, d = distance(me.position, at);
        this.gust = { angle, age: 0 };
        this.#told('gale', { angle, caught: null });
        if (d > D.gale_reach || Math.abs(wrap(angleTo(me.position, at) - angle)) > D.gale_spread) return;
        const a = angleTo(me.position, at);
        if (!this.#damage.damage(her, { amount: D.gale_hit * this.#power, kind: 'blunt', from: me, at: [...at], direction: [Math.cos(a), Math.sin(a)], grace: false })) return;
        // (thrown: her own feet give for a quarter second while the gale carries her)
        her.motor?.suspendMovement(.25);
        her.body.setLinearVelocity([Math.cos(a) * D.gale_push, Math.sin(a) * D.gale_push]);
        // (her blade's guard is broken for `guard_break` s: the game's weapons hear it)
        this.#told('guard_broken', { target: her, seconds: D.guard_break });
    }
    /** Blood Mirror: two decoys beside her, and she trades places with one of them. */
    #mirror() {
        const D = this.#k.duel, me = this.entity, side = me.rotation + Math.PI / 2, spots = [[...me.position]];
        for (const s of [-1, 1]) {
            const spot = [me.position[0] + Math.cos(side) * D.mirror_spread * s, me.position[1] + Math.sin(side) * D.mirror_spread * s];
            if (!this.#blocked(me.position, spot)) spots.push(spot);
        }
        if (spots.length < 2 || !this.#spawn) return;
        for (let i = spots.length - 1; i > 0; i--) { const j = Math.floor(this.#random() * (i + 1)); [spots[i], spots[j]] = [spots[j], spots[i]]; }
        this.#teleport(spots[0]);
        const decoys = spots.slice(1).map(spot => this.#spawn(D.mirror, spot, { rotation: me.rotation }));
        for (const decoy of decoys) { decoy.brain.suspicion = this.suspicion; decoy.brain.state = this.state; decoy.brain.investigate = this.investigate; }
        this.#told('mirror', { decoys });
    }

    /** A crimson flit to `to`, if the way is clear and it is clear ground there; heard by others. */
    #dashTo(to) {
        const me = this.entity, from = [...me.position];
        if (this.#blocked(from, to)) return false;
        if (!this.#teleport(to)) return false;
        this.dash = { from, to: [...me.position], age: 0 };
        this.#noise?.(me.position, this.#h.noise);
        this.#told('dash', { from, to: this.dash.to });
        return true;
    }
    #teleport(to) {
        const me = this.entity, spot = this.#physics.findClearPlacement({ body: me, to, include_ghosts: false });
        if (!spot || distance(spot.position, to) > 20) return false;
        me.body.setPosition(spot.position, { placement_mode: 'clear' }); me.body.setLinearVelocity([0, 0]);
        return true;
    }
    /** A spot just behind her (or beside her) with nothing between, or null. */
    #behind(her) {
        const D = this.#k.duel, fa = her.rotation;
        for (const off of [Math.PI, Math.PI * .7, -Math.PI * .7, Math.PI / 2, -Math.PI / 2]) {
            const spot = [her.position[0] + Math.cos(fa + off) * D.step_behind, her.position[1] + Math.sin(fa + off) * D.step_behind];
            if (!this.#blocked(her.position, spot) && this.#physics.findClearPlacement({ body: this.entity, to: spot, include_ghosts: false })) return spot;
        }
        return null;
    }
    #blocked(a, b) { return !!this.#physics.raycast({ from: a, to: b, include_groups: BODY_GROUP.STATIC | BODY_GROUP.PROP, include_ghosts: false }); }
    #clear(at) { return !this.#blocked(this.entity.position, at); }
    #strike(her, amount, kind, angle = null) {
        const me = this.entity, a = angleTo(me.position, her.position);
        this.strike = { kind, angle: angle ?? a, age: 0 };
        // (a flit, `dodging`, takes her through it: the blow is made and meets nothing, as with the braid and the hazards)
        const landed = her.get('dodging') ? null : this.#damage.damage(her, { amount: amount * this.#power, kind: 'cut', from: me, at: [...her.position], direction: [Math.cos(a), Math.sin(a)], push: 30 });
        this.#told(kind, { landed: !!landed });
        return landed;
    }
}
