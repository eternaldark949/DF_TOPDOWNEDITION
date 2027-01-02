// Prefer the controller when it has a rumble actuator: it has real strengths. A phone's browser can only turn its motor on
// and off, so a pulse there keeps the length the impact already assigns to its strength, or, asked `by_strength`, is cut
// short by it: a motor that has less time to spin up feels weaker, and ticks run together feel stronger. An app that can
// set a phone's strength (Android's VibrationEffect) would take the two numbers as they are, here.
/** The Vibration setting: off, nothing here buzzes. */
export const vibration = { on: true };
/** A little touch of `ms`, the same on every phone that can (none under the setting). */
export function tap(ms, device = globalThis.navigator) { if (!vibration.on) return; try { device?.vibrate?.(ms); } catch { /* no haptics */ } }
export function impactHaptics(gamepad, device = globalThis.navigator, { by_strength = false } = {}) {
    const controller = (ms, strength) => gamepad.rumble(ms, strength);
    const phone = (ms, strength) => device?.vibrate?.(Math.round(by_strength && ms ? Math.max(8, ms * (.3 + .7 * strength)) : ms));
    let lastOutput;

    return (ms, strength) => {
        if (!ms) {
            lastOutput?.(0, 0);
            lastOutput = undefined;
            return;
        }
        if (!vibration.on) return;
        const output = typeof gamepad.pad?.vibrationActuator?.playEffect === 'function' ? controller : phone;
        if (lastOutput && lastOutput !== output) lastOutput(0, 0);
        output(ms, strength);
        lastOutput = output;
    };
}
