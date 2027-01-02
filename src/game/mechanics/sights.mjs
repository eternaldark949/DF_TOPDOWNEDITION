// SIGHTS: how she sees in a fight, after classic's night vision (events.js, draw.js, lighting.js) and scope.js.
//
//   night vision  a toggle: the dark lifts and the picture goes a moonlit violet silver, its darks opened, eased in and out
//                 (a `night_vision` record). It is the map level's `night_scale`, its own look eased out
//                 (`setLookScale`: a grade laid under this one would cut the darks off before they could be lifted) and
//                 the frame's `effects` in a slot of their own ('night_vision'); the enemies are not told.
//   scope         with a sniper up to her eye: the world darkens but for a lane about her width along her line of
//                 fire, out to where the shot would land; the lane sways, then steadies (the cue to take the shot);
//                 the camera leans down the line; time eases down while her focus lasts, and her focus refills
//                 with the scope down (a `scope` record). The veil, the lane and the lean are the page's, from `view()`.

import { effectStack, mixColors } from '../../engine/basement/rendering/index.mjs';
import { BODY_GROUP } from '../../engine/basement/physics/index.mjs';

const number = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); return value; };
function read(record, kind, fields, where) {
    if (!record || record.kind !== kind) throw new TypeError(`${where} is not a ${kind} record`);
    for (const name of fields) number(record[name], `${where}.${name}`);
    return record;
}
export const readNightVision = (record, where = 'night_vision') => {
    read(record, 'night_vision', ['ease'], where);
    if (!Array.isArray(record.effects) || record.effects.filter(e => e?.type === 'grade').length !== 1) throw new TypeError(`${where}.effects is a list of effects with one grade`);
    effectStack(record.effects);
    const R = record.rosy; if (R === undefined) return record;
    if (typeof R?.status !== 'string') throw new TypeError(`${where}.rosy.status names the status effect that brings it`);
    for (const [at, g] of [['rosy', R], ['rosy.warmth', R.warmth]]) if (typeof g?.hue !== 'string' || !(g.hue_amount >= 0 && g.hue_amount <= 1)) throw new TypeError(`${where}.${at} is {hue, hue_amount (0..1)}`);
    number(R.saturation, `${where}.rosy.saturation`);
    return record;
};
export const readScope = (record, where = 'scope') => {
    read(record, 'scope', ['ease_in', 'ease_out', 'veil', 'width', 'range', 'lean', 'sway', 'steady', 'slow', 'focus', 'recharge', 'fade'], where);
    if (!(record.slow >= .05 && record.slow <= 1)) throw new TypeError(`${where}.slow is between 0.05 and 1`);
    return record;
};
// (seconds of real time in a step: a slowed step is a longer stretch of it, so these ease the same in slow motion)
const realOf = (engine, seconds) => seconds / Math.max(.05, engine.time_scale);

/**
 * Night vision on `engine`. `level()` is the map level drawing the night (its `night_scale`). Registers the system
 * `night_vision`. While the record's `rosy.status` is on her (`has(status)`: Ms. Jean's soda) the silver turns rosy pink, and
 * plain sight a little warmer, as classic had it (an effects slot of its own, 'rosy'). Returns
 * `{toggle(on?), on, intensity, rosy, on(...)}`; it says `night_vision` with `{on}`.
 */
export function nightVision({ engine, level = () => engine.active_level, record = 'combat:night_vision', has = () => false }) {
    const N = readNightVision(engine.directory.assets.getResource(record), record), render = engine.basement.render;
    const listeners = new Map(), emit = (event, packet) => { for (const fn of [...(listeners.get(event) ?? [])]) fn(packet); };
    let wanted = false, k = 0, laid = 0, rosy = 0, blush = 0;   // (`rosy`: how far her sight has turned, 0 to 1; `blush`: as drawn)
    const R = N.rosy, stack = effectStack(N.effects), mix = (a, b) => a + (b - a) * rosy;
    const pinked = g => ({ ...g, saturation: mix(g.saturation, R.saturation), hue: mixColors(g.hue, R.hue, rosy), hue_amount: mix(g.hue_amount, R.hue_amount) });
    const effects = () => rosy ? stack.map(e => e.type === 'grade' ? pinked(e) : e) : stack;
    function toggle(on = !wanted) { wanted = !!on; emit('night_vision', { on: wanted }); return wanted; }
    function lay(context) {
        const at = level(); if (at && 'night_scale' in at) at.night_scale = 1 - k;
        const turned = rosy !== blush;
        if (turned) { render?.setEffects(rosy > 0 ? [{ type: 'grade', hue: R.warmth.hue, hue_amount: R.warmth.hue_amount }] : null, { amount: rosy, slot: 'rosy' }); blush = rosy; }
        if (!(turned && k > 0) && Math.abs(k - laid) < .004 && !(k === 0 && laid !== 0) && !(k === 1 && laid !== 1)) return;
        at?.setLookScale?.(context, 1 - k);
        render?.setEffects(k > 0 ? effects() : null, { amount: k, slot: 'night_vision' }); laid = k;
    }
    engine.registerSystem('night_vision', {
        afterPhysics(context, seconds) {
            const target = wanted ? 1 : 0, pink = R && has(R.status) ? 1 : 0; if (k === target && laid === k && rosy === pink) return;
            rosy += (pink - rosy) * (1 - Math.exp(-N.ease * realOf(engine, seconds))); if (Math.abs(pink - rosy) < .01) rosy = pink;
            k += (target - k) * (1 - Math.exp(-N.ease * realOf(engine, seconds)));
            if (Math.abs(target - k) < .002) k = target;
            lay(context);
        },
        levelEntered(context) { laid = blush = -1; lay(context); },
        levelLeaving() { const at = level(); if (at && 'night_scale' in at) at.night_scale = 1; if (at && 'look_scale' in at) at.look_scale = 1; }
    });
    engine.ui?.provide('night_vision', () => wanted);
    return {
        toggle,
        get on() { return wanted; },
        get intensity() { return k; },
        get rosy() { return rosy; },
        on(event, fn) { if (!listeners.has(event)) listeners.set(event, new Set()); listeners.get(event).add(fn); return () => listeners.get(event).delete(fn); }
    };
}

/**
 * The scope on `engine` for the player `entity`. `scoping()` is whether she has a sniper up to her eye now, `shot()`
 * where its next round leaves from (`{from, angle}`), `setting()` `{view, slow}` (the settings' Scope View and Scope
 * Slow-mo). Registers the system `scope`. Returns `{view(), focus, k}`: `view()` is null with the scope down, else
 * `{k, from, angle, far, steady, focus, lean, slowed}`, `lean` the share of the half view the camera leans down the line.
 */
export function scope({ engine, entity, scoping, shot, setting = () => ({ view: true, slow: true }), record = 'combat:scope' }) {
    const S = readScope(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    let k = 0, held = 0, focus = S.focus, scale = 1, end = null, clock = 0;
    function far(from, angle) {
        const to = [from[0] + Math.cos(angle) * S.range, from[1] + Math.sin(angle) * S.range];
        const hit = physics.raycast({ from, to, include_groups: BODY_GROUP.STATIC | BODY_GROUP.PROP, include_ghosts: false });
        return hit && hit.entity !== entity ? Math.min(S.range, hit.distance ?? S.range) : S.range;
    }
    engine.registerSystem('scope', {
        afterPhysics(context, seconds) {
            const real = realOf(engine, seconds), set = setting(), on = set.view !== false && !!scoping();
            clock += seconds;
            k += ((on ? 1 : 0) - k) * (1 - Math.exp(-(on ? S.ease_in : S.ease_out) * real)); if (k < .002) k = 0;
            held = on ? held + real : 0;
            // her focus: drains while she is slowed, refills with the scope down; as it runs out, time eases back
            const allowed = set.slow !== false;
            if (allowed && on) focus = Math.max(0, focus - real * k);
            else if (!on) focus = Math.min(S.focus, focus + real * S.recharge);
            const next = allowed ? 1 - (1 - S.slow) * k * Math.min(1, focus / S.fade) : 1;
            if (next < .999) { if (Math.abs(next - scale) > .002 || !end) { end = engine.slowTime(Math.max(.05, next), { slot: 'scope' }); scale = next; } }
            else if (end) { end(0); end = null; scale = 1; }
        },
        levelLeaving() { k = 0; held = 0; if (end) { end(0); end = null; scale = 1; } }
    });
    return {
        get k() { return k; },
        get focus() { return focus / S.focus; },
        view() {
            if (k <= 0) return null;
            const s = shot(); if (!s) return null;
            const steady = Math.min(1, held / S.steady), t = clock;
            const angle = s.angle + (Math.sin(t * 1.7) * .7 + Math.sin(t * 3.1) * .3) * S.sway * (1 - steady);
            return { k, from: [...s.from], angle, far: far(s.from, angle), steady, focus: focus / S.focus, lean: S.lean * k, slowed: scale < .999, width: S.width, veil: S.veil, veil_color: S.veil_color };
        }
    };
}
