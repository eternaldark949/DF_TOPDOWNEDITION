// CAR ENGINES: whether a car's engine is off, starting or running. A `driving` record's `engine` group holds the numbers.
//
//   off       a car parked on its map (a placement: it has an `authored_id`) stands with its engine off and its lights
//             out: no headlight beams, lamp pools or underglow. The glows painted on its body stay, as a lamp's lens
//             catches the street light. It is held on its brakes, so someone walking into it does not roll it away.
//   running   a car out of the street's traffic, or one made for a ride, comes running, lights on.
//   start     `start(car)` cranks an engine that is off for `start_seconds` (the record's `start_sound` at the car), then it
//             runs and its lights come on. A running car needs no start.
//   left      `leave(car)`: a car left running keeps running `keep_running_seconds`, then stops and its lights go out.
//             Getting back in before then finds it running.
//
// A car's lights are its `lights` property: off, the property is emptied and what it held is kept to put back.

const OFF = 'off', STARTING = 'starting', RUNNING = 'running';
const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };

/** Checks a `driving` record's `engine` group (`{start_seconds, keep_running_seconds, start_sound}`) and returns it. */
export function readEngine(group, where = 'engine') {
    if (!group || typeof group !== 'object') throw new TypeError(`${where} is missing`);
    number(group.start_seconds, `${where}.start_seconds`); number(group.keep_running_seconds, `${where}.keep_running_seconds`);
    if (typeof group.start_sound !== 'string') throw new TypeError(`${where}.start_sound names a sound`);
    return group;
}

/**
 * The engines of the cars on `engine`, by the `engine` group of the `driving` record `record`. Registers the system
 * `engines`, which sets each car's engine as it appears. Returns `{state(car), running(car), start(car), leave(car), on}`;
 * `on` hears `started` (`{car}`: cranking), `running` (`{car}`) and `stopped` (`{car}`).
 */
export function engines({ engine, record = 'driving:drive' }) {
    const E = readEngine(engine.directory.assets.getResource(record)?.engine, `${record}.engine`), physics = engine.basement.physics;
    const listeners = new Map();
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const states = new WeakMap(), lights = new WeakMap();
    const timed = new Map();   // car -> seconds left: cranking (STARTING) or left running (RUNNING)
    const isCar = car => !!car && !car.destroyed && car.kind === 'vehicle';

    function light(car, on) {
        if (on) { if (lights.has(car)) { car.set('lights', lights.get(car)); lights.delete(car); } return; }
        if (lights.has(car)) return;
        const held = car.get('lights'); if (!Array.isArray(held) || !held.length) return;
        lights.set(car, held); car.set('lights', []);
    }
    function set(car, value) {
        states.set(car, value); light(car, value === RUNNING);
        if (value === OFF && car.get('driver') == null) car.motor?.brakeVehicle(1);   // (parked: held on its brakes, or whoever walks into it rolls it away; getting in lets them off)
    }
    /** Its engine's state: 'off', 'starting' or 'running' (a car seen for the first time is set by whether it was parked). */
    function state(car) {
        if (!isCar(car)) return null;
        if (!states.has(car)) set(car, typeof car.get('authored_id') === 'string' ? OFF : RUNNING);
        return states.get(car);
    }

    engine.registerSystem('engines', {
        attach(context) {
            context.defer(physics.on('entityRegistered', ({ entity }) => { if (isCar(entity)) state(entity); }));
            context.defer(physics.on('entityRemoved', ({ entity }) => { timed.delete(entity); }));
        },
        levelLeaving() { timed.clear(); },
        afterPhysics(context, seconds) {
            for (const [car, left] of timed) {
                if (car.destroyed) { timed.delete(car); continue; }
                if (left - seconds > 0) { timed.set(car, left - seconds); continue; }
                timed.delete(car);
                if (states.get(car) === STARTING) { set(car, RUNNING); emit('running', { car }); }
                else if (states.get(car) === RUNNING && car.get('driver') == null) { set(car, OFF); emit('stopped', { car }); }
            }
        }
    });

    return {
        state,
        /** Whether it runs (a car that is starting does not yet). */
        running: car => state(car) === RUNNING,
        /** Starts an engine that is off; true while it is starting (and until it runs), false when it already runs. */
        start(car) {
            const now = state(car); if (!now || now === RUNNING) { timed.delete(car); return false; }
            if (now === STARTING) return true;
            states.set(car, STARTING); timed.set(car, E.start_seconds);
            engine.audio?.playSound(E.start_sound, { at: car.position });
            emit('started', { car });
            if (E.start_seconds <= 0) { timed.delete(car); set(car, RUNNING); emit('running', { car }); return false; }
            return true;
        },
        /** Nobody at the wheel any more: a running engine keeps running a while, then stops; one still starting stops now. */
        leave(car) {
            const now = state(car); if (!now) return;
            if (now === STARTING) { timed.delete(car); set(car, OFF); emit('stopped', { car }); return; }
            if (now === RUNNING) timed.set(car, E.keep_running_seconds);
        },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
