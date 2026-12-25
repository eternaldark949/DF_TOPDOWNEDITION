// FURNITURE FEEL: what moving her furniture (furnishing.mjs) sounds like and does to her hands. A piece drags over the
// floor under it with a held sound that rises and falls with how fast it scrapes, swinging included, deeper and louder the
// heavier it is; every few px of it are a tick in the phone or the controller; it knocks on what it meets.
//
//   the kit     `home:feel` (kind `drag_feel`): `full_speed` (px/s the scrape is at its fullest), `min_speed`,
//               `floors` {<floor>: {drag (a hum), down (its sound set down), grain (px from tick to tick), tick (0..1)}},
//               `other` (the floor used where one has no entry), `grab` (a sound), `bump` {wall, furniture (sounds),
//               full_speed, ms, every (s)}, `tick_ms`, `down_ms`.
//   haptics     `rumble(ms, strength)`: how long and how strong. What a phone or a controller can make of a strength is
//               the output's business (tools/preview/haptics.mjs), so an app with real strength control plugs in there.

const TAU = Math.PI * 2, clamp01 = v => Math.min(1, Math.max(0, v));

/** Checks a `drag_feel` record and returns it. */
export function readDragFeel(record, where = 'drag_feel') {
    if (!record || record.kind !== 'drag_feel') throw new TypeError(`${where} is not a drag_feel record`);
    const above = (set, keys, at) => { for (const k of keys) if (!(Number.isFinite(set?.[k]) && set[k] > 0)) throw new TypeError(`${at}.${k} is a number above 0`); };
    above(record, ['full_speed', 'min_speed', 'tick_ms', 'down_ms'], where); above(record.bump, ['full_speed', 'ms', 'every'], `${where}.bump`);
    for (const [at, id] of [['grab', record.grab], ['bump.wall', record.bump.wall], ['bump.furniture', record.bump.furniture]]) if (typeof id !== 'string') throw new TypeError(`${where}.${at} names a sound`);
    for (const [name, f] of Object.entries(record.floors ?? {})) {
        above(f, ['grain'], `${where}.floors.${name}`);
        if (typeof f.drag !== 'string' || typeof f.down !== 'string' || !(f.tick >= 0 && f.tick <= 1)) throw new TypeError(`${where}.floors.${name} is {drag, down, grain, tick (0..1)}`);
    }
    if (!record.floors?.[record.other]) throw new TypeError(`${where}.other names one of its floors`);
    return record;
}

/**
 * Gives `home` (furnishing.mjs) its sound and its feel. `rumble(ms, strength)` is the haptics output (`rumble(0)` stops
 * it). Registers the system `furniture_feel`. Returns `{floor, speed}`: the floor under the held piece and how fast it
 * scrapes (px/s), for tests and tools.
 */
export function furnitureFeel({ engine, home, rumble = () => {}, kit = 'home:feel' }) {
    const K = readDragFeel(engine.directory.assets.getResource(kit), kit), audio = engine.basement.audio;
    let drag = null, floor = null, speed = 0, last = null, along = 0, quiet = 0, since = Infinity;
    const floorOf = at => { const name = engine.active_level?.floorAt?.(at); return K.floors[name] ? name : K.other; };
    // heavier: lower and louder
    const voice = heft => ({ rate: 1.2 - .45 * heft, volume: .45 + .55 * heft });
    const shot = (sound, at, heft, share = 1) => { const v = voice(heft); audio?.playSound(sound, { at, rate: v.rate, volume: v.volume * share }); };
    const buzz = (ms, strength) => { rumble(ms, clamp01(strength)); quiet = ms / 1000 + .05; };
    function hush() { drag?.stop(); drag = null; floor = null; speed = 0; last = null; along = 0; }

    home.on('taken', ({ entity, heft }) => { shot(K.grab, entity.position, heft, .8); buzz(K.tick_ms, .3 + .4 * heft); });
    home.on('released', ({ position, heft, quiet: silent }) => {
        hush(); if (silent) return;
        shot(K.floors[floorOf(position)].down, position, heft); buzz(K.down_ms, .3 + .7 * heft);
    });
    home.on('bump', ({ what, position, speed: hit, heft }) => {
        if (since < K.bump.every) return; since = 0;
        const force = clamp01(hit / K.bump.full_speed); shot(K.bump[what], position, heft, .3 + .7 * force);
        buzz(K.bump.ms * (.5 + .5 * heft), force * (.45 + .55 * heft));
    });

    engine.registerSystem('furniture_feel', {
        afterPhysics(context, seconds) {
            since += seconds; quiet = Math.max(0, quiet - seconds);
            const e = home.entity; if (!e || !home.carrying) { if (drag) hush(); return; }
            // How fast it scrapes: the way it went, and its ends' way round.
            const now = { x: e.position[0], y: e.position[1], turn: e.rotation };
            if (!last) { last = now; return; }
            const turned = Math.atan2(Math.sin(now.turn - last.turn), Math.cos(now.turn - last.turn)), went = Math.hypot(now.x - last.x, now.y - last.y) + Math.abs(turned) * home.radius * .5;
            last = now;
            const heft = home.heft, raw = went / seconds; speed += (raw - speed) * (1 - Math.exp(-18 * seconds));
            const share = speed < K.min_speed ? 0 : clamp01(speed / K.full_speed), name = floorOf(e.position), F = K.floors[name], v = voice(heft);
            const set = { at: e.position, volume: share ? v.volume * (.25 + .75 * share) : 0, pitch: v.rate * (.75 + .5 * share), open: share, lift: share * (.4 + .6 * heft) };
            if (name !== floor) { drag?.stop(); drag = null; floor = name; }
            if (drag) drag.set(set); else if (share) drag = audio?.holdSound(F.drag, set) ?? null;
            // A tick for every `grain` px scraped: faster runs them together, which a motor that is only on or off gives as stronger.
            along = share ? along + went : 0;
            if (along >= F.grain && quiet <= 0 && F.tick > 0) { along %= F.grain; const s = F.tick * (.35 + .65 * heft) * (.6 + .4 * share); rumble(K.tick_ms, s); quiet = K.tick_ms / 1000 + .012; }
        },
        levelLeaving() { hush(); }
    });
    return { get floor() { return floor; }, get speed() { return speed; } };
}
