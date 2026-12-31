// HER MOVES: what she does besides walk and fight, after classic's sneak.js, daytime-flit.js and the boosters in
// combat-effects.js. A `player_moves` record (`player:moves`) holds the numbers.
//
//   sneak    a toggle: a low, careful crouch at a share of her pace; her steps carry a third as far, she is harder to
//            make out, and an unaware back is hers to take. It sets her `sneaking`, `visibility` and `step_noise`.
//   sprint   held, not toggled: she runs at a multiple of her walk (twice her top jog), her steps louder (`step_noise`).
//            It ends a sneak, and a sneak ends it. The game says when she wants it (a held key, the stick at its rim)
//            and when she may (moving, not aiming or striking).
//   flit     a blink a fixed distance the way she is moving (or facing), through what is between (as classic's) but
//            landing clear, from a pool of attunement
//            that refills; for a moment after it she is `dodging` (out of reach of hazards, tethers, hooks and the hunters' claws, whips and braid), and it
//            puts out a burn. It is heard close by. Her status effects stretch it (`flit_distance`) and cheapen it
//            (`flit_cooldown`).
//   booster  a stim from a small supply: health back, refilled at a clinic.
//
// The pool and the supply go in the save (`player.moves`); the HUD reads them as the UI value `moves`.

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks a `player_moves` record and returns it. */
export function readMoves(record, where = 'player_moves') {
    if (!record || record.kind !== 'player_moves') throw new TypeError(`${where} is not a player_moves record`);
    const fields = { sneak: ['speed', 'step_noise', 'visibility'], sprint: ['speed', 'step_noise'], flit: ['capacity', 'cost', 'recharge', 'distance', 'minimum', 'dodge', 'noise'], booster: ['count', 'heal'] };
    for (const [group, names] of Object.entries(fields)) {
        if (!record[group]) throw new TypeError(`${where}.${group} is missing`);
        for (const name of names) number(record[group][name], `${where}.${group}.${name}`);
    }
    return record;
}

/**
 * Her moves on `engine`, for the player `entity`. `player` is her playerState (for the status effects that change a
 * flit, and her health); `noise(at, radius)` is how a flit is heard (the enemies' `hear`). Registers the system
 * `player_moves` (the pool refills, the dodge runs out), the save section `player.moves` and the UI value `moves`.
 * Returns `{sneak(on?), sprint(on), flit(angle?), booster(), refill(), pace(), sneaking, sprinting, attunement, boosters, last_flit, on}`; `on`
 * hears `sneak`, `sprint` (`{on}`), `flit` (`{from, to, angle, short}`), `flit_failed` (`{reason}`), `booster` (`{healed}`).
 */
export function playerMoves({ engine, entity, player = null, moves = 'player:moves', noise = null }) {
    const M = readMoves(engine.directory.assets.getResource(moves), moves), physics = engine.basement.physics, damage = engine.damage;
    const listeners = new Map();
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const value = (property, base) => player ? player.value(property, base) : base;
    const state = { sneaking: false, sprinting: false, attunement: M.flit.capacity, boosters: M.booster.count, dodge: 0, clock: 0, last_flit: -Infinity };

    function sneak(on = !state.sneaking) {
        on = !!on;
        if (state.sneaking === on) return on;
        if (on) sprint(false);
        state.sneaking = on;
        entity.set('sneaking', on);
        entity.set('step_noise', on ? M.sneak.step_noise : 1);
        // (a quarter harder to make out: her visibility, which the light sets, is scaled while she sneaks)
        entity.set('visibility_scale', on ? M.sneak.visibility : 1);
        emit('sneak', { on });
        return on;
    }
    /** Runs while `on` (the game asks each step): her pace becomes the sprint's, her steps louder; it ends a sneak. Returns whether she sprints. */
    function sprint(on) {
        on = !!on;
        if (state.sprinting === on) return on;
        if (on) sneak(false);
        state.sprinting = on;
        entity.set('step_noise', on ? M.sprint.step_noise : 1);
        emit('sprint', { on });
        return on;
    }
    /** The share of her walk she moves at: a sneak's crouch, a sprint's run, else all of it. */
    const pace = () => state.sneaking ? M.sneak.speed : state.sprinting ? M.sprint.speed : 1;
    // (a second flit soon after the first costs less, by her `flit_follow_up` share, inside the record's `follow_up` s)
    const cost = () => Math.floor(value('flit_cooldown', M.flit.cost) * (state.clock - state.last_flit <= (M.flit.follow_up ?? 0) ? 1 - Math.min(1, value('flit_follow_up', 0)) : 1));
    /** Her pool's size: the record's capacity, as her status effects change it (`attunement`). */
    const capacity = () => Math.max(1, value('attunement', M.flit.capacity));

    /** A flit at `angle` (her facing when none): true when she went. */
    function flit(angle = entity.rotation) {
        if (entity.get('dead')) { emit('flit_failed', { reason: 'down' }); return false; }
        const price = cost();
        if (state.attunement < price) { emit('flit_failed', { reason: 'spent' }); return false; }
        const from = [...entity.position], distance = value('flit_distance', M.flit.distance);
        const landed = entity.motor?.teleportInDirection(undefined, { angle, distance, placement_mode: 'clear', min_distance: M.flit.minimum });
        if (!landed) { emit('flit_failed', { reason: 'blocked', angle }); return false; }
        const to = [...entity.position], travelled = Math.hypot(to[0] - from[0], to[1] - from[1]);
        state.attunement -= price; state.dodge = M.flit.dodge; state.last_flit = state.clock;
        entity.set('dodging', true);
        damage.cure(entity, 'burn');   // a flit puts out a burn, as classic's did
        noise?.(to, M.flit.noise);
        // (her `afterimage`: the ghost she leaves where she was draws eyes there, heard as far as the flit is)
        if (value('afterimage', 0) > 0) noise?.(from, M.flit.noise);
        engine.audio?.playSound('sounds:flit', { at: to });
        emit('flit', { from, to, angle, short: distance - travelled > Math.max(6, distance * .05) });
        return true;
    }
    /** A stim: health back, if she is hurt and has one. Returns what it healed (0 when it did nothing). */
    /** How many boosters she can carry: the record's count, as her augments change it (`boosters`). */
    const most = () => Math.max(0, Math.round(value('boosters', M.booster.count)));
    function booster() {
        state.boosters = Math.min(state.boosters, most());
        if (state.boosters < 1) { emit('booster', { healed: 0, reason: 'none' }); return 0; }
        const healed = damage.heal(entity, value('booster_heal', M.booster.heal));
        if (!(healed > 0)) { emit('booster', { healed: 0, reason: 'full' }); return 0; }
        state.boosters--;
        emit('booster', { healed });
        return healed;
    }
    /** A clinic or a checkpoint: the boosters back, and the pool full. */
    function refill() { state.boosters = most(); state.attunement = capacity(); }
    // her `flit_strike`: what she lands within `flit_strike_window` s of a flit hits harder by that share
    const stopAdjust = damage.adjust?.(({ from }) => from === entity && state.clock - state.last_flit <= value('flit_strike_window', 0) ? 1 + value('flit_strike', 0) : 1);

    engine.registerSystem('player_moves', {
        afterPhysics(context, seconds) {
            state.clock += seconds;
            state.attunement = Math.min(capacity(), state.attunement + M.flit.recharge * seconds);
            if (state.dodge > 0 && (state.dodge -= seconds) <= 0) { state.dodge = 0; entity.set('dodging', false); }
        },
        detach() { stopAdjust?.(); }
    });
    const check = data => { if (!data || !(data.attunement >= 0) || !(Number.isInteger(data.boosters) && data.boosters >= 0)) throw new TypeError('player.moves: is {attunement, boosters} attunement >= 0 (a step keeps it within her capacity), boosters a whole number'); };
    engine.saves?.section('player.moves', {
        capture: () => ({ attunement: state.attunement, boosters: state.boosters }), check,
        restore: data => { state.attunement = data.attunement; state.boosters = data.boosters; },
        reset: () => { sneak(false); sprint(false); refill(); }
    });
    engine.ui?.provide('moves', () => ({ sneaking: state.sneaking, sprinting: state.sprinting, attunement: state.attunement, attunement_share: state.attunement / capacity(), flit_ready: state.attunement >= cost(), boosters: Math.min(state.boosters, most()), max_boosters: most() }));

    return {
        sneak, sprint, flit, booster, refill, pace,
        addBooster() { if (state.boosters >= most()) return false; state.boosters++; return true; },
        get sneaking() { return state.sneaking; },
        get sprinting() { return state.sprinting; },
        get attunement() { return state.attunement; },
        get boosters() { return state.boosters; },
        /** Seconds since her last flit (Infinity before the first). */
        get since_flit() { return state.clock - state.last_flit; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
