// Saddle targets live in vehicle space. Solve the two segments in 3D, then express
// their yaw and pitch relative to the parent, as the humanoid rig carries them.
function limb(pose, joints, side, names, start, end, pole, facing) {
    const [base, middle, tip] = names.map(name => name + '_' + side);
    const a = joints[middle].position[0], b = joints[tip].position[0];
    const ray = end.map((v, i) => v - start[i]);
    const length = Math.hypot(...ray);
    const axis = ray.map(v => v / length);
    const d = Math.min(a + b, Math.max(Math.abs(a - b), length));
    const along = (a * a - b * b + d * d) / (2 * d);
    const radius = Math.sqrt(Math.max(0, a * a - along * along));
    // Project the preferred elbow/knee direction onto the plane normal to the reach.
    const dot = pole.reduce((sum, v, i) => sum + v * axis[i], 0);
    const bend = pole.map((v, i) => v - dot * axis[i]);
    const scale = radius / Math.hypot(...bend);
    const upper = axis.map((v, i) => along * v + scale * bend[i]);
    const lower = axis.map((v, i) => d * v - upper[i]);
    const yaw = ([x, y]) => Math.atan2(y, x);
    const tilt = ([x, y, z]) => Math.atan2(z, Math.hypot(x, y));
    pose[base] = { rotation: yaw(upper), pitch: tilt(upper) };
    pose[middle] = { rotation: yaw(lower) - yaw(upper), pitch: tilt(lower) - tilt(upper) };
    pose[tip] = { rotation: facing - yaw(lower), pitch: -tilt(lower) };
}

/** Own the humanoid's procedural pose only while seated. The normal walking controller rests. */
export function saddlePose(person, bike) {
    const { rig } = person, fit = bike.get('riding'), [seatX, seatY] = bike.get('saddle');
    const bars = bike.getComponent(fit.bars);
    const joints = Object.fromEntries(rig.definition.toJSON().joints.map(j => [j.name, j]));
    const layer = person.entity.get('look').layer;
    const setLayer = layer => person.entity.set('look', { ...person.entity.get('look'), layer });
    const mounted = (bike.get('look').layer ?? 0) + 1;
    person.releaseFeet();
    let lean = 0, lift = 0, previous;
    function step(seconds) {
        // Changing clothes rebuilds the humanoid look, including its walking layer.
        if (person.entity.get('look').layer !== mounted) setLayer(mounted);
        const speed = Math.abs(bike.motor.getSpeed());
        const turn = bars.rotation;
        const goal = Math.max(-1, Math.min(1, bike.angular_velocity * speed / 950)) * fit.lean;
        const raised = Math.max(0, Math.min(1, (speed - fit.plant_speed) / (fit.lift_speed - fit.plant_speed)));
        const ease = (value, target) => Math.abs(value - target) < .001 ? target : target + (value - target) * Math.exp(-14 * seconds);
        lean = ease(lean, goal);
        lift = ease(lift, raised);
        if (previous && previous.turn === turn && previous.lean === lean && previous.lift === lift) return;
        previous = { turn, lean, lift };
        const z = fit.seat_height;
        const pose = {
            root: { position: [0, 0], height: 0, rotation: 0 },
            pelvis: { position: [2, 0], height: z, rotation: 0 },
            torso: { scale: [1, 1], position: [10, lean * .6], height: z + 9, rotation: 0 },
            head: { position: [9, lean * .8], height: 16, rotation: turn * .6 }
        };
        for (const side of ['l', 'r']) {
            const sign = side === 'l' ? -1 : 1;
            const [gx, gy, gz] = fit.grip, [x, y] = bars.toEntity([gx, gy * sign]);
            const [sx, sy] = joints['shoulder_' + side].position;
            const shoulder = [19 + sx, lean + sy, z + 9 + joints['shoulder_' + side].height];
            limb(pose, joints, side, ['shoulder', 'elbow', 'hand'], shoulder, [x - seatX, y - seatY, gz], [-1, sign, -.5], turn);
            // The pitched chest projects farther forward at the shoulders than at the waist.
            pose['shoulder_' + side].position = [9 + sx, sy + lean * .4];
            const [px, py, pz] = fit.peg;
            const foot = [px, py * sign, pz].map((v, i) => sign > 0 ? v : fit.ground[i] + lift * (v - fit.ground[i]));
            foot[0] -= seatX;
            foot[1] -= seatY;
            limb(pose, joints, side, ['hip', 'knee', 'foot'], [2, joints['hip_' + side].position[1], z], foot, [1, sign * .42, 0], 0);
        }
        rig.setProceduralPose(pose);
    }
    step(0);
    return { step, stop() { setLayer(layer); rig.setProceduralPose(); } };
}
