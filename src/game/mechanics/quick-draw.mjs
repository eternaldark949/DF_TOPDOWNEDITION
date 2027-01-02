// QUICK DRAW: after classic's quick-draw.js. Armed, her gun stays in its holster; a release at a target draws and
// fires in one motion (`draw` s after it), the shot goes, and after `shot` s the gun goes back for the next. A release
// while she is still recovering from the last (`recover` s, or `recover_add` s more than the gun's own wait) is
// dropped, never queued. The numbers are a `quick_draw` record (`combat:quick_draw`); the gun, the shot and the body's
// draw are the caller's (`draw(angle)`, `fire(angle, target)`, `holster()`).

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };

/** Checks a `quick_draw` record and returns it. */
export function readQuickDraw(record, where = 'quick_draw') {
    if (!record || record.kind !== 'quick_draw') throw new TypeError(`${where} is not a quick_draw record`);
    for (const name of ['draw', 'shot', 'recover', 'recover_add']) number(record[name], `${where}.${name}`);
    return record;
}

/**
 * Quick draw on `engine`. `draw(angle)` brings the gun out toward `angle`, `fire(angle, target)` fires it, `holster()`
 * puts it back, `wait()` is how long the gun itself still waits before another shot (s). Registers the system
 * `quick_draw`. Returns `{arm(), cancel(), request(angle, target?), armed, phase, recovering, on}`; it says `armed`,
 * `drawn` (`{angle}`), `fired`, `ready`, `recovering`, `cancelled`.
 */
export function quickDraw({ engine, draw, fire, holster, wait = () => 0, record = 'combat:quick_draw' }) {
    const Q = readQuickDraw(engine.directory.assets.getResource(record), record);
    const listeners = new Map(), emit = (event, packet = {}) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    let state = null, recover = 0;

    function arm() {
        if (state) return false;
        state = { phase: 'ready', left: 0, angle: null, target: null };
        holster(); emit('armed');
        return true;
    }
    function cancel() { if (!state) return false; state = null; holster(); emit('cancelled'); return true; }
    function request(angle, target = null) {
        if (!state || state.phase !== 'ready' || !Number.isFinite(angle)) return false;
        if (recover > 0) { emit('recovering', { left: recover }); return false; }   // (dropped, never queued)
        state.phase = 'draw'; state.left = Q.draw; state.angle = angle; state.target = target ? [...target] : null;
        draw(angle); emit('drawn', { angle });
        return true;
    }
    engine.registerSystem('quick_draw', {
        beforePhysics(context, seconds) {
            recover = Math.max(0, recover - seconds);
            if (!state || state.phase === 'ready' || (state.left -= seconds) > 1e-9) return;
            if (state.phase === 'draw') {
                fire(state.angle, state.target);
                recover = Math.max(Q.recover, wait() + Q.recover_add);
                state.phase = 'shot'; state.left = Q.shot; emit('fired', { angle: state.angle });
            } else { state.phase = 'ready'; state.angle = null; state.target = null; holster(); emit('ready'); }
        },
        levelLeaving() { state = null; recover = 0; }
    });
    return {
        arm, cancel, request,
        get armed() { return !!state; },
        get phase() { return state?.phase ?? null; },
        /** Seconds until a release is taken again. */
        get recovering() { return recover; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}
