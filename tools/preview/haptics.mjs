// Prefer the controller when it has a rumble actuator. A phone's browser can vary pulse length,
// so use the duration the impact already assigns to its strength.
export function impactHaptics(gamepad, device = globalThis.navigator) {
    const controller = (ms, strength) => gamepad.rumble(ms, strength);
    const phone = ms => device?.vibrate?.(Math.round(ms));
    let lastOutput;

    return (ms, strength) => {
        if (!ms) {
            lastOutput?.(0, 0);
            lastOutput = undefined;
            return;
        }
        const output = typeof gamepad.pad?.vibrationActuator?.playEffect === 'function' ? controller : phone;
        if (lastOutput && lastOutput !== output) lastOutput(0, 0);
        output(ms, strength);
        lastOutput = output;
    };
}
