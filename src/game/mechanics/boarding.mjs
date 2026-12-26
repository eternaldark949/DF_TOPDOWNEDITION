// BOARDING: taking an exit that leads out by doors (a lift bank's): its nearest door slides open while she walks up to
// it, she steps in, turns to face out, the door shuts on her, and only then does the trip begin. Where she
// gets off, the lift that leads back stands open and shuts behind her. Which doors is the exit's own data (`through`
// on its trigger); the doors are a door kind that `opens` when 'asked'. The pace is the `lifts:boarding` record:
//   front, inside      how far out from the door's middle she waits, and how far in past it she stands (world units)
//   arrive             how near counts as there; walk_speed: her pace (world units a second)
//   open_share         how far open the door must stand (0 to 1) before she steps in
//   settle             seconds she has inside, turning to face out, before the door shuts
//   linger             seconds the door she gets off by stands open before it shuts behind her
//   stuck_seconds, give_up_seconds   blocked this long, or this long in all, and the trip begins anyway: a guest standing
//                      in the way never keeps her from leaving
const NUMBERS = ['front', 'inside', 'arrive', 'walk_speed', 'open_share', 'settle', 'linger', 'stuck_seconds', 'give_up_seconds'];

export function readBoarding(record, where = 'boarding') {
    if (!record || typeof record !== 'object' || Array.isArray(record)) throw new TypeError(`${where} is {${NUMBERS.join(', ')}}`);
    for (const key of Object.keys(record)) if (key !== 'kind' && !NUMBERS.includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    for (const key of NUMBERS) if (!(Number.isFinite(record[key]) && record[key] > 0)) throw new RangeError(`${where}.${key} is a number over 0`);
    if (record.open_share > 1) throw new RangeError(`${where}.open_share is at most 1`);
    return record;
}

/**
 * Her way out through an exit's doors. `board(exit)` (a map level's exit) sets her off and resolves true once she is in
 * and the trip should begin (at once for an exit with no doors), or false if it was called off. `step(seconds)` walks
 * her: call it in place of the player's own controls while `active`.
 */
export function boarding({ engine, entity, turn_speed, record = 'lifts:boarding' }) {
    const R = readBoarding(engine.directory.assets.getResource(record), record);
    let ride = null, behind = null;
    const far = at => Math.hypot(at[0] - entity.position[0], at[1] - entity.position[1]);
    const map = () => engine.active_level?.map ?? null;
    function finish(boarded) {
        const { door, done } = ride; ride = null;
        entity.motor?.cancelMovement(); entity.motor?.setMovement([0, 0]); entity.motor?.clearFacing();
        map()?.askDoor(door, false);   // (they shut behind her, or on a ride called off)
        done(boarded);
    }
    function board(exit) {
        if (ride) return Promise.resolve(false);
        behind = null;
        const doors = (map()?.getDoors() ?? []).filter(d => exit?.through?.includes(d.door_key)).sort((a, b) => far(a.opening.position) - far(b.opening.position));
        const door = doors.find(d => map().askDoor(d.door_key));
        if (!door) return Promise.resolve(true);
        const [x, y] = door.opening.position, a = door.opening.rotation, across = [-Math.sin(a), Math.cos(a)];
        const side = Math.sign((entity.position[0] - x) * across[0] + (entity.position[1] - y) * across[1]) || 1, out = [across[0] * side, across[1] * side];
        return new Promise(done => { ride = { door: door.door_key, out, done, stage: 'front', t: 0, best: Infinity, still: 0, settled: 0,
            front: [x + out[0] * R.front, y + out[1] * R.front], inside: [x - out[0] * R.inside, y - out[1] * R.inside] }; });
    }
    function step(seconds) {
        if (!ride) return;
        const r = ride, motor = entity.motor; r.t += seconds;
        if (r.t > R.give_up_seconds) return finish(true);
        const at = r.stage === 'front' ? r.front : r.inside, distance = far(at);
        if (r.stage === 'front' && distance <= R.arrive) {
            motor.cancelMovement(); motor.setMovement([0, 0]); motor.lookInDirection([-r.out[0], -r.out[1]], { turn_speed });
            if ((map()?.doorOpenness(r.door) ?? 1) >= R.open_share) { r.stage = 'inside'; r.best = Infinity; r.still = 0; motor.clearFacing(); }
            return;
        }
        if (r.stage === 'inside' && (distance <= R.arrive || r.settled > 0)) {
            motor.cancelMovement(); motor.setMovement([0, 0]); motor.lookInDirection(r.out, { turn_speed });
            if ((r.settled += seconds) >= R.settle) { map()?.askDoor(r.door, false); if (!((map()?.doorOpenness(r.door) ?? 0) > 0)) finish(true); }
            return;
        }
        if (distance < r.best - 1) { r.best = distance; r.still = 0; } else if ((r.still += seconds) > R.stuck_seconds) return finish(true);
        motor.moveTo(at, { speed: R.walk_speed, direct: true, arrival_distance: 1, face_movement: true, ...(turn_speed ? { turn_speed } : {}) });
    }
    /** After a trip from the level `from`: the nearest lift leading back there stands open, then shuts behind her. */
    function arrived(from) {
        const exit = engine.active_level?.getExits?.().find(e => e.target === from && e.through.length); if (!exit) return false;
        const [door] = map().getDoors().filter(d => exit.through.includes(d.door_key)).sort((a, b) => far(a.opening.position) - far(b.opening.position));
        if (!door || !map().askDoor(door.door_key, true, { at_once: true })) return false;
        behind = { door: door.door_key, left: R.linger }; return true;
    }
    engine.registerSystem('boarding', {
        afterPhysics(context, seconds) { if (behind && (behind.left -= seconds) <= 0) { map()?.askDoor(behind.door, false); behind = null; } },
        levelLeaving() { behind = null; }
    });
    return {
        board, step, arrived,
        /** Calls it off where she stands (she falls, a scene takes her); returns whether she was boarding. */
        cancel() { if (!ride) return false; finish(false); return true; },
        get active() { return !!ride; },
        /** 'front' on her way to the door and waiting on it, 'inside' stepping in, '' when she is not boarding. */
        get stage() { return ride?.stage ?? ''; }
    };
}
