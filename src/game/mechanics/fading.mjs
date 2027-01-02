// FADING: people come and go by fading, never popping in or out of sight. person.mjs's `makePerson` hands everyone it
// makes to this, so it reaches all of them: the cast, a venue's crowd, the street's walkers, the crew, the enemies.
//
//   fading({engine, seconds})  registers the system `fading`, before whatever makes people (a map is left in the reverse
//             order, so those let go as it closes are gone with it). `seconds` is `people:settings`' `fade`.
//   fadeIn(engine, body)       someone just made: up from nothing, if made in view of the camera on a map already open
//             (while a map loads its screen is dark, and those in it were there all along).
//   fadeOut(engine, body, gone)  someone let go: in view they fade first, walking on as they were but a ghost to
//             everyone, and `gone()` (their body's removal) comes at the end; out of view it comes at once.
//   whole(engine, entity)      shown whole at once (a driver pulled out of a car was in it all along).
//
// Without the system (a test's bare world) everyone comes and goes at once. A look's `opacity` is what fades: what they
// carry (attached children) goes with them.

const systems = new WeakMap(), MARGIN = 60, OPENING = .3;

export function fading({ engine, seconds = .5 }) {
    if (!(Number.isFinite(seconds) && seconds > 0)) throw new TypeError('fading takes seconds above 0');
    const live = new Map();   // entity → {body, k: how much of them shows, way: 1 in or -1 out, gone}
    let open = false, clock = 0;
    const seen = ([x, y]) => { const v = engine.basement.camera.getVisibleBounds(); return x > v.left - MARGIN && x < v.right + MARGIN && y > v.top - MARGIN && y < v.bottom + MARGIN; };
    function show(entity, k) {
        const { opacity, ...look } = entity.get('look', {});
        entity.set('look', k < 1 ? { ...look, opacity: k } : look);
        for (const child of entity.children ?? []) if (!child.destroyed && child.get('look')) show(child, k);
    }
    const shown = entity => entity.get('look', {}).opacity ?? 1;
    const api = {
        in(body) {
            const entity = body.entity;
            if (!open || clock < OPENING || !seen(entity.position)) return;
            live.set(entity, { body, k: 0, way: 1, gone: null }); show(entity, 0);
        },
        out(body, gone) {
            const entity = body.entity, now = live.get(entity);
            if (entity.destroyed || now?.way === -1) return;
            const k = now?.k ?? shown(entity);
            if (!open || k <= .02 || entity.parent || !seen(entity.position)) { live.delete(entity); gone(); return; }
            // (nothing meets, finds or aims at them any more)
            entity.updateBody({ ghost: true, query_mask: 0 });
            live.set(entity, { body, k, way: -1, gone });
        },
        whole(entity) { if (live.get(entity)?.way === 1) { live.delete(entity); show(entity, 1); } },
        /** Those fading now, and which way. */
        get people() { return [...live].map(([entity, f]) => ({ entity, way: f.way, shown: f.k })); }
    };
    engine.registerSystem('fading', {
        levelEntered(_context, level) { open = !!level; clock = 0; },
        beforePhysics(_context, step) {
            clock += step;
            for (const [entity, f] of live) {
                if (entity.destroyed) { live.delete(entity); continue; }
                f.k = Math.min(1, Math.max(0, f.k + f.way * step / seconds));
                if (f.way < 0) {
                    if (f.k <= 0) { live.delete(entity); f.gone(); continue; }
                    f.body.updateState();   // (no one else steps them now: their walk carries on)
                }
                show(entity, f.k);   // (at 1 the look is left as it was made)
                if (f.way > 0 && f.k >= 1) live.delete(entity);
            }
        },
        levelLeaving() { open = false; for (const [entity, f] of [...live]) if (f.way < 0 && !entity.destroyed) f.gone(); live.clear(); }
    });
    systems.set(engine, api);
    return api;
}

export const fadeIn = (engine, body) => { systems.get(engine)?.in(body); };
export const fadeOut = (engine, body, gone) => { const f = systems.get(engine); if (f) f.out(body, gone); else gone(); };
export const whole = (engine, entity) => { systems.get(engine)?.whole(entity); };
