// A CAR'S SEATS: where the people in a car sit, which way each can shoot from its window, and how far out of it they
// lean, after classic's TrafficVehicle.generateSeatLayout (traffic/traffic-vehicle.js) and vehicle-occupants.js.
// Pure: a car's half length and half width and the `seating` numbers of the `driving` record in, poses out.
//
//   seats  two to a row, driver's side (left, -y) first, the front row `front_share` of the half length ahead of the
//          centre and the back row `rear_share` behind it, `side_share` of the half width out to each side. Seat 0 is
//          the driver's.
//   arc    each seat shoots out of its own side, up to `arc_degrees` either side of square to the car; aimed with a
//          stick, past `knee_degrees` the aim eases into the arc's end rather than stopping dead, and a thumb that
//          crosses to the far door keeps the end of the window it was at instead of flipping round.
//   lean   leaning out (0 sat, 1 out) moves the body from the seat to `lean_out_share` of the half width out, at the
//          window, turned the way it aims.

const DEG = Math.PI / 180;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** The seats of a car `[hl, hw]` (half length, half width): `[{at: [x, y], side: -1 | 1, driver}]`, seat 0 the driver's. */
export function seatLayout([hl, hw], count, S) {
    const rows = Math.ceil(count / 2), front = hl * S.front_share, rear = -hl * S.rear_share, seats = [];
    for (let i = 0; i < count; i++) {
        const row = Math.floor(i / 2), x = rows === 1 ? front : front - row / (rows - 1) * (front - rear), side = i % 2 ? 1 : -1;
        seats.push({ at: [x, side * hw * S.side_share], side, driver: i === 0 });
    }
    return seats;
}

/** Whether `angle` (the world's) is inside the arc of `seat` on a car turned `rotation`. */
export function inArc(seat, rotation, angle, S) {
    return Math.abs(wrap(angle - (rotation + seat.side * Math.PI / 2))) <= S.arc_degrees * DEG + 1e-9;
}

/**
 * The world angle `seat` shoots along when aimed at `angle`, the car turned `rotation`: held inside its arc. `soft`
 * (a stick) eases past the knee and keeps the window's end it was at, `previous` its last answer.
 */
export function seatAim(seat, rotation, angle, S, { previous = null, soft = false } = {}) {
    const centre = rotation + seat.side * Math.PI / 2, arc = S.arc_degrees * DEG;
    let d = wrap(angle - centre);
    if (soft && Math.abs(d) > Math.PI / 2 && Number.isFinite(previous)) {
        const old = wrap(previous - centre);
        if (Math.abs(old) > .3) d = Math.sign(old) * Math.abs(d);
    }
    if (soft) {
        const knee = S.knee_degrees * DEG, span = arc - knee;
        if (Math.abs(d) > knee && span > 0) d = Math.sign(d) * (knee + span * Math.tanh((Math.abs(d) - knee) / span));
    }
    return centre + Math.max(-arc, Math.min(arc, d));
}

/** Where someone in `seat` sits on a car `[hl, hw]` leaning `lean` (0 to 1) out to shoot along `angle` (the world's): `{at, rotation}` in the car's frame. */
export function seatPose(seat, [, hw], rotation, angle, lean, S) {
    const k = Math.max(0, Math.min(1, lean)), y = seat.at[1] + (seat.side * hw * S.lean_out_share - seat.at[1]) * k;
    return { at: [seat.at[0], y], rotation: k > 0 && Number.isFinite(angle) ? wrap(angle - rotation) : 0 };
}
