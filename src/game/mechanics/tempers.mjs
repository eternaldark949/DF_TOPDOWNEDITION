// TEMPERS: how one of the street's people takes it when she wrongs them (dragged out of their car: occupants.mjs). The
// `tempers` part of an `occupants` record holds the numbers.
//
//   run     they are off at once (the street life's own `join`: not handled here).
//   shout   up again, they stand there with their fists up, an arm out at her (`point` s) with every shout, `yell` s apart, for `seconds`, and then walk off;
//           with her coming at them within `heed`, or hitting them, they run after all.
//   fight   on their feet, they go for her with their fists: `speed` after her, a punch every `every` s that shows
//           `tell` s ahead and lands through melee.mjs. They have `health`, and nobody dies of it: the blow that would
//           have taken the last of it lays them out for `beaten` s, and then they have had enough and run. They let it be
//           after `seconds`, with her `lose` away, or `chase` s after she has driven off.
//
// While someone is in a temper this system moves and draws them; then `done(handle, {person, run})` has them back.
import { meleeStrike } from './melee.mjs';

const POSE_FADE = .08;

/** Checks a `tempers` record and returns it. */
export function readTempers(record, where = 'tempers') {
    if (!record) throw new TypeError(`${where} is missing`);
    const number = (v, at) => { if (!(Number.isFinite(v) && v >= 0)) throw new TypeError(`${where}.${at} is a number of 0 or more`); };
    const pair = (v, at) => { if (!(Array.isArray(v) && v.length === 2 && v.every(n => Number.isFinite(n) && n >= 0) && v[0] <= v[1])) throw new TypeError(`${where}.${at} is [least, most]`); };
    for (const name of ['shout', 'fight']) number(record[name]?.share, `${name}.share`);
    if (record.shout.share + record.fight.share > 1) throw new TypeError(`${where}: the shares of shout and fight come to 1 at most`);
    pair(record.shout.seconds, 'shout.seconds'); pair(record.shout.yell, 'shout.yell'); number(record.shout.heed, 'shout.heed'); number(record.shout.point, 'shout.point');
    if (!record.shout.clips?.stand || !record.shout.clips?.point) throw new TypeError(`${where}.shout.clips names stand and point`);
    for (const name of ['up', 'health', 'speed', 'stand', 'every', 'tell', 'seconds', 'lose', 'chase', 'beaten', 'knocked', 'flinch']) number(record.fight[name], `fight.${name}`);
    pair(record.fight.yell, 'fight.yell'); number(record.fight.punch?.damage, 'fight.punch.damage'); number(record.fight.punch?.reach, 'fight.punch.reach');
    if (!record.fight.clips?.left || !record.fight.clips?.right || !record.fight.clips?.fall || !record.fight.clips?.set) throw new TypeError(`${where}.fight.clips names set, left, right and fall`);
    return record;
}

/**
 * Tempers on `engine`, by the numbers `T` (a `tempers` record). `her()` is her entity; `said(person, line)` hears what they
 * shout (`angry`, `fight`, `beaten`); `done(handle, {person, run})` takes them back. Registers the system `tempers`.
 */
export function tempers({ engine, record: T, her, said = () => {}, done, random = Math.random }) {
    readTempers(T);
    const damage = engine.damage, live = new Map();   // person → {handle, kind, t, …}
    const between = ([low, high]) => low + random() * (high - low);
    const entityOf = handle => handle.entity ?? handle;
    /** Has a street body play a clip of the combat set, taught to it the first time. */
    function play(handle, clip, fade = POSE_FADE) {
        const body = handle.body; if (!body?.perform) return;
        if (!body.rig.getSnapshot().clips.some(c => c.clip_id === clip)) body.rig.addClip(engine.directory.assets.getResource(T.fight.clips.set).clips.find(c => c.clip_id === clip));
        body.perform(clip, { fade });
    }
    function finish(person, run) {
        const m = live.get(person); if (!m) return;
        live.delete(person);
        if (person.destroyed) return;
        for (const key of ['health', 'max_health', 'hit_grace']) if (m.kind === 'fight') person.set(key, undefined);
        m.handle.body?.stopPerforming?.({ fade: .3 });
        person.motor.clearFacing?.(); person.motor.setMovement([0, 0]);
        done(m.handle, { person, run });
    }
    // The last of a fighter's health is never taken: that blow lays them out.
    const stops = [
        damage.adjust(({ target, amount }) => { const m = live.get(target), health = target.get('health'); return m?.kind === 'fight' && amount >= health ? Math.max(0, health - 1) / amount : undefined; }),
        damage.on('hit', ({ target }) => {
            const m = live.get(target); if (m?.kind !== 'fight' || m.out) return;
            if (target.get('health') > 1.001) { m.flinch = T.fight.flinch; m.punch = null; return; }
            m.out = T.fight.beaten; m.punch = null; target.motor.setMovement([0, 0]); target.motor.clearFacing?.();
            target.set('health', undefined);   // (out of it: nothing more lands, and nobody aims at them)
            const at = her(), d = at ? [target.position[0] - at.position[0], target.position[1] - at.position[1]] : [1, 0], n = Math.hypot(...d) || 1;
            target.motor.knock?.([d[0] / n * T.fight.knocked, d[1] / n * T.fight.knocked]);   // (clear of her feet, onto their back)
            play(m.handle, T.fight.clips.fall); said(target, 'beaten');
        })
    ];

    function shout(person, m, seconds) {
        const at = her(), here = person.position;
        if (m.t < m.wait) { person.motor.setMovement([0, 0]); return; }
        const d = at ? [at.position[0] - here[0], at.position[1] - here[1]] : [1, 0], far = Math.hypot(...d);
        if (at && !at.parent && far < T.shout.heed) { finish(person, true); return; }
        if (m.t > m.wait + m.lasts || far > T.fight.lose) { finish(person, false); return; }
        person.motor.setMovement([0, 0]); person.motor.lookInDirection?.(d, { turn_speed: 9 });
        // (fists up, and an arm thrown out at her with every shout)
        if ((m.yell -= seconds) <= 0) { m.yell = between(T.shout.yell); m.point = T.shout.point; said(person, 'angry'); }
        const pose = (m.point -= seconds) > 0 ? T.shout.clips.point : T.shout.clips.stand;
        if (m.pose !== pose) { m.pose = pose; play(m.handle, pose, .14); }
    }
    function fight(person, m, seconds) {
        const F = T.fight, at = her(), here = person.position;
        if (m.out !== null) { if ((m.out -= seconds) <= 0) finish(person, true); else person.motor.setMovement([0, 0]); return; }
        if (m.t < m.wait) { person.motor.setMovement([0, 0]); return; }
        const d = at ? [at.position[0] - here[0], at.position[1] - here[1]] : null, far = d ? Math.hypot(...d) : Infinity;
        m.away = at?.parent ? m.away + seconds : 0;
        if (!at || far > F.lose || m.t > m.wait + F.seconds || m.away > F.chase || !damage.alive(at)) { finish(person, false); return; }
        if ((m.yell -= seconds) <= 0) { m.yell = between(F.yell); said(person, at.parent ? 'angry' : 'fight'); }
        person.motor.lookInDirection?.(d, { turn_speed: 12 });
        if (m.flinch > 0) { m.flinch -= seconds; person.motor.setMovement([0, 0]); return; }
        m.next -= seconds;
        if (m.punch) {
            person.motor.setMovement([0, 0]);
            m.punch.t += seconds;
            if (!m.punch.thrown && m.punch.t >= F.tell) { m.punch.thrown = true; play(m.handle, m.left ? F.clips.left : F.clips.right, .03); }
            if (m.punch.t < F.tell + .05) return;
            if (!at.get('dodging')) meleeStrike(engine, person, F.punch, { facing: Math.atan2(d[1], d[0]), random });
            m.punch = null; m.left = !m.left; m.next = F.every;
            return;
        }
        if (far > F.stand + (at.parent ? 60 : 0)) { person.motor.moveTo(at.position, { speed: F.speed, arrival_distance: F.stand * .8 }); return; }
        person.motor.setMovement([0, 0]);
        if (at.parent) return;
        if (m.next <= 0) { m.punch = { t: 0, thrown: false }; play(m.handle, F.clips.guard ?? F.clips.right, .12); }
    }

    engine.registerSystem('tempers', {
        beforePhysics(context, seconds) {
            for (const [person, m] of [...live]) {
                if (person.destroyed) { live.delete(person); continue; }
                m.t += seconds;
                (m.kind === 'fight' ? fight : shout)(person, m, seconds);
                if (live.has(person)) m.handle.updateState?.();
            }
        },
        levelLeaving() { for (const [person, m] of live) if (!person.destroyed) { if (m.handle.remove) m.handle.remove(); else person.destroy?.(); } live.clear(); },
        detach() { for (const stop of stops) stop?.(); }
    });
    return {
        settings: T,
        /** Someone (their spawn handle) in the temper `kind`, `shout` or `fight`, after `wait` seconds. */
        take(kind, handle, { wait = 0 } = {}) {
            if (kind !== 'shout' && kind !== 'fight') throw new TypeError(`Unknown temper ${kind}`);
            const person = entityOf(handle);
            live.set(person, { handle, kind, t: 0, wait, lasts: between(T.shout.seconds), yell: kind === 'shout' ? 1.2 : .9, flinch: 0, next: .1, punch: null, left: false, point: 0, pose: null, out: null, away: 0 });
            if (kind === 'fight') { person.set('health', T.fight.health); person.set('max_health', T.fight.health); person.set('hit_grace', .12); }
            return person;
        },
        /** The temper `person` is in now, or null. */
        of: person => live.get(person)?.kind ?? null,
        get people() { return [...live.keys()]; }
    };
}
