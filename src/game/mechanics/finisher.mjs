// THE FINISHER: after classic's finisher.js. A kill worth it (a boss: a warden, the last Gatling Gunner standing,
// Lilitu; or a stylish one of hers, the last of those hunting her nearby: taken within a second of a flit, by hand, in
// one sniper shot, or with her untouched) eases time into slow motion: a beat on the body as it falls, then a beat on
// her while the kill's glitter rises, then time comes back. Firing again or flitting cuts it short. Not again for
// `cooldown` s. The setting is full, subtle (no camera move, shorter, less slow) or off. The numbers are a
// `finisher` record (`combat:finisher`); the camera, the glitter and her twirl are the page's, from `view()`.

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };
const FIELDS = ['cooldown', 'slow', 'subtle_slow', 'body', 'stella', 'subtle_body', 'subtle_stella', 'zoom_body', 'zoom_stella', 'ramp_in', 'ramp_out', 'cut_out', 'cut_after', 'alert_near', 'flit_window', 'untouched'];
const HUNTING = ['alert', 'suppressing', 'searching'];
export const FINISHER_SETTINGS = ['full', 'subtle', 'off'];

/** Checks a `finisher` record and returns it. */
export function readFinisher(record, where = 'finisher') {
    if (!record || record.kind !== 'finisher') throw new TypeError(`${where} is not a finisher record`);
    for (const name of FIELDS) number(record[name], `${where}.${name}`);
    for (const name of ['slow', 'subtle_slow']) if (!(record[name] >= .05 && record[name] <= 1)) throw new TypeError(`${where}.${name} is between 0.05 and 1`);
    return record;
}

/**
 * The finisher on `engine` for the player `entity`, over `forces` (the enemyForces). `weapon()` is the id of what she
 * holds (a sniper's one shot), `moves` her playerMoves (a flit's kill; a flit cuts it short), `setting()` one of
 * FINISHER_SETTINGS. Registers the system `finisher`. Returns:
 *   reason(enemy, death)  why this death is worth one, or null ('boss', 'flit', 'punch', 'one shot', 'untouched')
 *   cut()                 she acted: time comes back quickly
 *   view()                null, or `{reason, at, on: 'body' | 'her', share, zoom, subtle, twirl}` for the camera
 *   on('finisher' | 'burst' | 'ended', fn)
 */
export function finisher({ engine, entity, forces, weapon = () => null, moves = null, setting = () => 'full', record = 'combat:finisher' }) {
    const F = readFinisher(engine.directory.assets.getResource(record), record), damage = engine.damage;
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const hits = new WeakMap(), engaged = new WeakSet();
    let clock = 0, last = -Infinity, hurt = -Infinity, run = null;

    const stops = [
        damage.on('hit', ({ target, from }) => {
            if (target === entity) { hurt = clock; return; }
            if (from === entity) hits.set(target, (hits.get(target) ?? 0) + 1);
        }),
        forces.on('state', ({ enemy, to }) => { if (to === 'alert') engaged.add(enemy.entity); }),
        forces.on('death', ({ enemy, ...death }) => { const why = reason(enemy, death); if (why) start(enemy, why, death.at ?? enemy.entity.position); })
    ];
    if (moves) stops.push(moves.on('flit', () => { if (run && run.age > F.cut_after) cut(); }));

    function reason(enemy, { from = null, kind = null } = {}) {
        const mode = setting();
        if (mode === 'off' || run || clock - last < F.cooldown) return null;
        const others = forces.list().filter(o => o !== enemy && o.brain.state !== 'dead' && damage.alive(o.entity));
        // a boss (a warden, the Demoness, Lilitu: `boss`), or the last of its kind standing (`boss_when_last`: the Gatling Gunner)
        if (enemy.kind.boss) return 'boss';
        if (enemy.kind.boss_when_last && !others.some(o => o.id === enemy.id)) return 'boss';
        // a stylish one: hers, and the last of those hunting her nearby
        if (from !== entity) return null;
        const [x, y] = entity.position;
        if (others.some(o => HUNTING.includes(o.brain.state) && Math.hypot(o.entity.position[0] - x, o.entity.position[1] - y) < F.alert_near)) return null;
        if (moves && moves.since_flit <= F.flit_window) return 'flit';
        if (kind && kind !== 'shot') return 'punch';
        if ((hits.get(enemy.entity) ?? 0) <= 1 && /sniper/.test(weapon() ?? '')) return 'one shot';
        const full = (entity.get('health') ?? 0) >= (entity.get('max_health') ?? Infinity);
        if (full && clock - hurt > F.untouched && engaged.has(enemy.entity)) return 'untouched';
        return null;
    }

    function start(enemy, why, at) {
        const subtle = setting() === 'subtle', body = subtle ? F.subtle_body : F.body, stella = subtle ? F.subtle_stella : F.stella;
        last = clock;
        const end = engine.slowTime(subtle ? F.subtle_slow : F.slow, { seconds: body + stella, ramp_in: F.ramp_in, ramp_out: F.ramp_out, slot: 'finisher' });
        run = { reason: why, at: [...at], enemy, subtle, body, stella, age: 0, burst: false, end };
        emit('finisher', { reason: why, at: run.at, subtle, enemy });
    }
    function finish(cut_short) {
        const r = run; run = null;
        if (cut_short) r.end(F.cut_out);
        emit('ended', { reason: r.reason, at: r.at, cut: cut_short });
    }
    /** She fired again (or something took the stage): time comes back quickly. */
    function cut() { if (run) finish(true); }

    engine.registerSystem('finisher', {
        afterPhysics(context, seconds) {
            clock += seconds;
            if (!run) return;
            // its beats are in real time: a slowed step is a longer stretch of it
            run.age += seconds / Math.max(.05, engine.time_scale);
            if (!run.burst && run.age > run.body) { run.burst = true; emit('burst', { at: run.at, reason: run.reason }); }
            if (run.age > run.body + run.stella) finish(false);
        },
        levelLeaving() { if (run) finish(true); }
    });

    return {
        reason, cut,
        get running() { return !!run; },
        view() {
            if (!run) return null;
            const on = run.age > run.body ? 'her' : 'body', share = on === 'body' ? run.age / run.body : (run.age - run.body) / run.stella;
            // her twirl: two turns of the gun, eased in and out, over most of her beat (classic's twirlAngle)
            const p = on === 'her' ? Math.min(1, share / .85) : 0, eased = p < .5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2;
            return { reason: run.reason, at: run.at, on, share: Math.min(1, share), subtle: run.subtle, zoom: run.subtle ? 1 : on === 'body' ? F.zoom_body : F.zoom_stella, twirl: eased * Math.PI * 4 };
        },
        dispose() { for (const stop of stops) stop(); },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
