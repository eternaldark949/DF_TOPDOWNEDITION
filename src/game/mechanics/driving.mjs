// HER DRIVING: getting into a car and out of it, and the wheel and pedals while she is in, after classic's
// engine/cars.js and TrafficVehicle.driverInput (traffic/traffic-vehicle.js). A `driving` record (`driving:drive`)
// holds the numbers.
//
//   in    E (or USE) beside a car's body, within `reach`: she takes the driver's seat (mounted on the car, so she
//         rides it and its physics carries her), out of sight until seating is drawn. A car off the street leaves
//         the traffic for good (the street life's `release`); every car she drives handles by `handling`.
//   wheel the stick points where the car should go, as classic's touch stick did: its push along the car is the
//         pedal, its angle off the nose the wheel, eased as the car's turn builds; hauled back while rolling it is
//         the brake, straight. Keys are pedals and wheel: up the throttle, down the brake and then reverse once
//         nearly stopped, left and right the wheel. The handbrake locks the rear.
//   out   E again: she steps out beside the driver's door (the other side, then the ends, when that is blocked) and
//         the car rolls on to a stop where it is.
//   view  at the wheel the camera draws back (`wheel_zoom`), leads the car the way it moves and draws back a little
//         more at speed (`view()`).
//   her car  her own car waits on `own_car.map` at its place, and stays where she leaves it while she is away.

const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** Checks a `driving` record and returns it. */
export function readDriving(record, where = 'driving') {
    if (!record || record.kind !== 'driving') throw new TypeError(`${where} is not a driving record`);
    number(record.reach, `${where}.reach`); number(record.exit_gap, `${where}.exit_gap`);
    const fields = {
        handling: ['max_speed', 'reverse_speed', 'acceleration', 'braking', 'max_steering', 'steering_rate', 'lateral_grip', 'drag', 'wheel_base_share'],
        stick: ['light_lock', 'full_lock_push', 'yaw_damp', 'haul_back', 'reverse_below'],
        camera: ['lead', 'lead_ease', 'wheel_zoom', 'zoom_span', 'zoom_floor']
    };
    for (const [group, names] of Object.entries(fields)) {
        if (!record[group]) throw new TypeError(`${where}.${group} is missing`);
        for (const name of names) number(record[group][name], `${where}.${group}.${name}`);
    }
    const own = record.own_car;
    if (own) {
        if (typeof own.map !== 'string' || typeof own.template !== 'string') throw new TypeError(`${where}.own_car needs a map and a template`);
        if (!Array.isArray(own.at) || own.at.length !== 2 || !own.at.every(Number.isFinite)) throw new TypeError(`${where}.own_car.at is [x, y]`);
        if (!Number.isFinite(own.rotation ?? 0)) throw new TypeError(`${where}.own_car.rotation is a number`);
    }
    return record;
}

/**
 * Her driving on `engine`, for the player `entity`. `agents()` is the street life of the map she is on, or null (a car
 * taken off its street is released from it). Registers the system `driving` (the camera's lead, her own car on its map,
 * the drive ended when a map is left) and the UI value `driving` (`{at_wheel, on_foot, use_label, prompt}`).
 * Returns `{near(), enter(car), exit(), drive(input), view(), car, own_car, driving, on}`; `on` hears `entered`
 * (`{car, taken}`), `exited` (`{car}`) and `exit_blocked` (`{car}`).
 */
export function driving({ engine, entity, record = 'driving:drive', agents = () => null }) {
    const D = readDriving(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    const listeners = new Map();
    const emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    const state = { car: null, lead: [0, 0], zoom: 1, own: null, own_pose: null, near: null };

    /** A car's half length and half width, as it stands (its collision box, already at its scale). */
    function size(car) {
        const shape = car.collision_shape;
        const [l, w] = shape?.shape_type === 'box' ? shape.dimensions : [2 * (shape?.radius ?? 20), 2 * (shape?.radius ?? 20)];
        return [l / 2, w / 2];
    }
    /** How far her centre is from the car's body (0 inside it). */
    function gap(car) {
        const [x, y] = car.toLocal(entity.position), [hl, hw] = size(car);
        return Math.hypot(Math.max(0, Math.abs(x) - hl), Math.max(0, Math.abs(y) - hw));
    }
    /** The car she could get into now: the nearest one whose body is within `reach` of her, asked of the world's grid. */
    function near() {
        if (state.car) return null;
        let best = null, distance = D.reach;
        for (const hit of physics.peruseNearbyEntities(entity, { near_range: D.reach + 400 })) {
            const car = physics.elements.getEntityForBody(hit.body);
            if (!car || car.destroyed || car.kind !== 'vehicle' || !car.motor) continue;
            const d = gap(car); if (d <= distance) { best = car; distance = d; }
        }
        return best;
    }
    function show(thing, on) {
        const look = thing.get('look'); if (look) thing.set('look', { ...look, visible: on });
        for (const child of thing.children) show(child, on);
    }

    /** Into `car` (the nearest by default): true when she got in. */
    function enter(car = near()) {
        if (state.car || !car || car.destroyed || !car.motor) return false;
        const taken = !!agents()?.release(car);
        const [hl, hw] = size(car), H = D.handling;
        car.motor.assembleVehicle({ max_speed: H.max_speed, reverse_speed: H.reverse_speed, acceleration: H.acceleration, braking: H.braking,
            max_steering: H.max_steering, steering_rate: H.steering_rate, lateral_grip: H.lateral_grip, drag: H.drag, wheel_base: 2 * hl * H.wheel_base_share });
        car.motor.realignSteering(); car.motor.setHandbrake(0); car.motor.brakeVehicle(0); car.motor.accelerateVehicle(0);
        entity.motor?.setMovement?.([0, 0]);
        // (the driver's seat: classic's seating, a sixth of the length forward and most of the way to the left side)
        car.attach(entity, { at: [hl * 2 * .175, -hw * .72] });
        show(entity, false);
        car.set('driver', 'player');
        state.car = car; state.near = null;
        emit('entered', { car, taken });
        return true;
    }
    /** Out of the car beside it: true when she got out (false while every side is blocked). */
    function exit({ force = false } = {}) {
        const car = state.car; if (!car) return false;
        const [hl, hw] = size(car), out = D.exit_gap + 12, x = hl * 2 * .175;
        const points = [[x, -(hw + out)], [x, hw + out], [-(hl + out), 0], [hl + out, 0], [-x, -(hw + out)], [-x, hw + out]];
        if (force) for (let k = 2; k <= 6; k++) points.push([x, -(hw + out * k)], [x, hw + out * k]);
        if (!car.detach(entity, { exit_points: points, inherit_velocity: false })) { emit('exit_blocked', { car }); return false; }
        show(entity, true);
        // nobody at the wheel: it rolls on and comes to a stop where it is
        car.motor.realignSteering(); car.motor.accelerateVehicle(0); car.motor.setHandbrake(0); car.motor.brakeVehicle(.25);
        car.set('driver', null);
        state.car = null;
        emit('exited', { car });
        return true;
    }

    /**
     * One step at the wheel: `move` [x, y] from the stick or keys, `analog` true for a stick (it points where the car
     * should go) and false for keys (pedals and wheel), `handbrake` true while held.
     */
    function drive({ move = [0, 0], analog = false, handbrake = false } = {}) {
        const car = state.car; if (!car) return;
        const S = D.stick, motor = car.motor, speed = motor.getSpeed(), rolling = speed > S.reverse_below, [ix, iy] = move;
        let gas = 0, turn = 0;
        if (analog) {
            const a = car.rotation, push = Math.hypot(ix, iy);
            gas = ix * Math.cos(a) + iy * Math.sin(a);
            if (push > .1) {
                const off = wrap(Math.atan2(iy, ix) - a);
                if (!(rolling && Math.abs(off) > S.haul_back)) {   // (hauled back while rolling: the brake, not a spin)
                    const lock = S.light_lock + (1 - S.light_lock) * Math.min(1, push / S.full_lock_push);
                    turn = clamp(clamp(off * 2, -1, 1) * lock - (car.angular_velocity ?? 0) * S.yaw_damp, -1, 1);
                    if (Math.abs(turn) < .1 && Math.abs(off) < .05) turn = 0;
                }
            }
        } else {
            if (iy < 0) gas = 1;
            if (iy > 0) gas = rolling ? -1 : -.5;
            turn = ix < 0 ? -1 : ix > 0 ? 1 : 0;
        }
        if (gas > 0) { motor.brakeVehicle(0); motor.accelerateVehicle(Math.min(1, gas)); }
        else if (gas < 0 && rolling) { motor.accelerateVehicle(0); motor.brakeVehicle(Math.min(1, -gas)); }
        else if (gas < 0) { motor.brakeVehicle(0); motor.reverseVehicle(Math.min(1, -gas)); }
        else { motor.accelerateVehicle(0); motor.brakeVehicle(0); }
        motor.steerVehicle(turn);
        motor.setHandbrake(handbrake ? 1 : 0);
    }

    /** Where the camera should look: `{lead: [x, y]}` ahead of the car, and `zoom`, the share of the zoom to keep at its speed. */
    const view = () => ({ lead: [...state.lead], zoom: state.zoom });

    function placeOwnCar(level_id) {
        const own = D.own_car; state.own = null;
        if (!own || level_id !== own.map) return;
        const pose = state.own_pose ?? { position: own.at, rotation: own.rotation ?? 0 };
        const look = engine.directory.assets.resolveTemplate(own.template)?.look;
        state.own = engine.createEntity({ template: own.template, position: pose.position, rotation: pose.rotation, ...(look && own.look ? { look: { ...look, values: { ...look.values, ...own.look } } } : {}) });
        state.own.set('own_car', true); if (own.label) state.own.set('label', own.label);
    }

    engine.registerSystem('driving', {
        levelEntered(context, level) { placeOwnCar(level?.level_id); },
        levelLeaving() {
            if (state.car) exit({ force: true }) || (show(entity, true), state.car = null);
            if (state.own && !state.own.destroyed) state.own_pose = { position: [...state.own.position], rotation: state.own.rotation };
            state.own = null; state.lead = [0, 0]; state.zoom = 1;
        },
        afterPhysics(context, seconds) {
            const car = state.car, C = D.camera, k = 1 - Math.exp(-seconds / Math.max(1e-3, C.lead_ease));
            const v = car ? car.linear_velocity : [0, 0], speed = car ? Math.abs(car.motor.getSpeed()) : 0;
            state.lead = state.lead.map((value, i) => value + (v[i] * C.lead - value) * k);
            state.zoom += ((car ? C.wheel_zoom * Math.max(C.zoom_floor, 1 - C.zoom_span * speed / D.handling.max_speed) : 1) - state.zoom) * k;
            if (!car) state.near = near();
        }
    });
    engine.ui?.provide('driving', () => ({ at_wheel: !!state.car, on_foot: !state.car, use_label: state.car ? 'EXIT' : 'USE',
        prompt: state.car ? '' : state.near ? 'Drive · ' + (state.near.get('label') ?? 'Car') : '' }));

    return {
        near, enter, exit, drive, view,
        get car() { return state.car; },
        get driving() { return !!state.car; },
        /** Her own car on this map, or null. */
        get own_car() { return state.own && !state.own.destroyed ? state.own : null; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
