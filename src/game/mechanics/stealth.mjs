// STEALTH: how well she can be seen, from the light where she stands, after classic's calculatePlayerVisibility
// (engine/world-state.js) and its HIDDEN meter. Her `visibility` (0 to 1) is what the guards' eyes read (gunner.mjs:
// how quickly they make her out, and whether her back is quiet enough to take), and below `hidden_below` she is
// `hidden`: in the dark, out of sight to any eye without night vision.
//
//   dark    how dark it is where she stands: the map's night (its tint's alpha) at the strength it is laid (dusk to
//           night on the world's clock; a lamp-lit interior always), thinned where its rooms thin it (an indoor room
//           to its fill while its lights are on, an outdoor one to the sky's). By day, or on a map with no night,
//           there is none and she is seen. Her own night vision changes how she sees, not how dark it is.
//   light   each light on her lifts it, as much as it lifts the dark where she stands (renderSystem's lights, the
//           same ones the night is drawn with, so a lamp whose shadow she stands in does not show her up, though its own
//           post never hides her from it): a point
//           light (a lamp, a shot's flash, a round going by) at `lamp`, a beam (headlights) at `beam`, a strip at `area`,
//           and the light grid's glow (lit windows, neon, a glowing machine) at `glow`; each times the light's own
//           `shows`, if it has one (a street lamp's).
//   seen    1 − dark × `dark`, plus the light, held between 0 and 1: classic's numbers (dark × 1.3, lamps .8,
//           headlights .9, glowing machines .6, a muzzle flash 1). A sneak's crouch scales it again where the guards
//           read it (`visibility_scale`, moves.mjs); she is hidden while the two together are under `hidden_below`.
//
//   shown   whether being hidden shows: the HIDDEN meter, and the grey of combat-effects.mjs. A map's `switches.hiding` says
//           (true or false); without it, everywhere but in a home of hers, where a dark room is only a dark room. An
//           encounter shows it wherever it is, and `show(true | false | null)` says so by hand until she leaves the map.
//           It changes nothing about how well she is seen: enemies read `visibility` either way.
//
//   eyes    the dark hides her only from eyes that need light. With one near that sees in it (`eyes()`, 0 to 1: how well
//           the best of them makes her out in the dark; enemies.mjs), the meter says DIM and counts only what the dark still
//           takes off its sight; near one that shadow is nothing to (1) there is no meter. `hidden` itself is unchanged.
//
// The lights are read as the frame draws them (`render` hook) and her visibility worked out from them on the next
// step, at most every `every` seconds (sooner after a shot near her, whose flash lasts a twentieth of a second).
import { lightAt } from '../../engine/basement/rendering/index.mjs';

/** Checks a `stealth` record and returns it. */
export function readStealth(record, where = 'stealth') {
    if (!record || record.kind !== 'stealth') throw new TypeError(`${where} is not a stealth record`);
    for (const name of ['dark', 'lamp', 'beam', 'area', 'glow', 'every', 'chest', 'mount']) if (!(Number.isFinite(record[name]) && record[name] >= 0)) throw new TypeError(`${where}.${name} is a number >= 0`);
    if (!(record.hidden_below > 0 && record.hidden_below <= 1)) throw new TypeError(`${where}.hidden_below is above 0, at most 1`);
    return record;
}

/**
 * Her visibility on `engine`, for `entity` (her), from the `stealth` record `record`. Registers the system `stealth`
 * and provides the UI value `stealth` ({hidden, word, hidden_share, percent}: the HUD's meter, HIDDEN or DIM, its bar and its number). Returns:
 *   visibility, hidden, dark   what was worked out last (her `visibility` and `hidden` properties too)
 *   sense(lights)              works it out now from these light records (the frame's; the system does this itself)
 *   refresh()                  works it out again on the next step (a flash near her)
 *   shown, show(on)            whether being hidden shows here, and saying so by hand: true, false, or null for the map's own
 *   on('hidden', fn)           fn({hidden}) when she slips into the dark or out of it
 * `encounter()` says whether anyone is after her here (none by default): then it always shows. `eyes()` says how well the best
 * eyes near her see in the dark, 0 (none, by default) to 1.
 */
export function stealth({ engine, entity, record = 'player:stealth', encounter = () => false, eyes = () => 0 }) {
    const R = readStealth(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    const weights = { point: R.lamp, beam: R.beam, area: R.area }, listeners = new Set();
    let near = [], since = Infinity, visibility = 1, hidden = false, dark = 0, share = 0, watched = 0, by_hand = null;
    const shows = () => { if (by_hand !== null) return by_hand; const map = engine.active_level?.definition; return map?.switches?.hiding ?? (!map?.home || !!encounter()); };

    // How dark the map is where she stands (0 by day or with no night).
    function darkness(at) {
        const level = engine.active_level;
        if (!level?.night || !level.night_on) return 0;
        const tint = /rgba?\(([^)]+)\)/.exec(level.night.tint)?.[1]?.split(',').map(Number), alpha = tint?.length === 4 ? tint[3] : 1;
        let k = alpha * (level.day_night ? level.night_amount : 1);
        for (const area of level.nightAreas?.({ lobby: { time: engine.time } }) ?? []) {
            if (area.rects?.some(q => at[0] >= q.x && at[0] <= q.x + q.w && at[1] >= q.y && at[1] <= q.y + q.h)) { k *= 1 - Math.min(1, area.cut); break; }
        }
        return Math.max(0, Math.min(1, k));
    }
    // A light with no shadow outline lights her only with nothing solid between: a raycast at her chest's height to
    // where it stands on the ground (`base`), not to where it is drawn, which leans with the camera past its own post.
    // What carries it blocks it only farther than `mount` from there: never a lamp's post, still a building's far wall.
    const clear = l => {
        const to = l.origin ?? l.base ?? l.position;
        const hit = physics.raycast({ from: entity.position, to, include_groups: 1, include_ghosts: false, ignore_body: entity, at_height: R.chest });
        if (!hit) return true;
        const [x, y] = entity.position, short = Math.hypot(to[0] - x, to[1] - y) - hit.distance;   // (how far from the light it struck)
        return l.carrier !== undefined && hit.body_id === l.carrier && short <= R.mount;
    };

    function sense(lights) {
        const at = entity.position;
        dark = darkness(at);
        let seen = 1;
        if (dark > 0) {
            const grid = engine.active_level?.light_grid, glow = grid ? Math.min(1, Math.max(...grid.sample(at[0], at[1])) * (grid.settings?.cut ?? 1)) : 0;
            seen = 1 - dark * R.dark + lightAtHer(lights, at) + glow * R.glow;
        }
        visibility = Math.max(0, Math.min(1, seen));
        const shown = visibility * (entity.get('visibility_scale') ?? 1), was = hidden;
        hidden = shown < R.hidden_below;
        entity.set('visibility', +visibility.toFixed(3));
        entity.set('hidden', hidden);
        watched = hidden ? Math.max(0, Math.min(1, eyes())) : 0;
        share = hidden ? 1 - Math.max(shown, watched) : 0;
        if (hidden !== was) for (const fn of listeners) fn({ hidden });
        since = 0;
        return visibility;
    }
    // (a light may say how much more it shows her up than its kind does, `shows`: a street lamp, whose pool the city's
    // night grade draws wider than it lifts the dark)
    let lightAtHer = (lights, at) => lights.reduce((sum, l) => sum + lightAt(at, [l], { clear, weights }) * (l.shows ?? 1), 0);

    engine.registerSystem('stealth', {
        afterPhysics(context, seconds) {
            since += seconds;
            if (since >= R.every) sense(near);
        },
        render(context, blend) {
            // the lights the night was just drawn with (found once a frame: this reads the render system's own list)
            const render = context.basement.render, level = engine.active_level;
            if (!render || !level?.night_on) { near = []; return; }
            const [x, y] = entity.position, out = [];
            for (const l of render.visibleLights(blend)) if (reaches(l, x, y)) out.push(l);
            for (const l of level.light_grid?.liveLights?.() ?? []) if (reaches(l, x, y)) out.push(l);
            near = out;
        },
        levelLeaving() { near = []; since = Infinity; by_hand = null; }
    });
    engine.ui?.provide?.('stealth', () => ({ hidden: hidden && watched < 1 && shows(), word: watched > 0 ? 'DIM' : 'HIDDEN', hidden_share: share, percent: hidden ? `${Math.round(share * 100)}%` : '' }));

    return {
        get visibility() { return visibility; }, get hidden() { return hidden; }, get dark() { return dark; },
        get shown() { return shows(); },
        show(on) { if (on !== null && typeof on !== 'boolean') throw new TypeError('show(on) is true, false, or null for the map\'s own'); by_hand = on; },
        sense, refresh() { since = Infinity; },
        on(event, fn) { if (event !== 'hidden') throw new TypeError(`stealth has no ${event} event`); listeners.add(fn); return () => listeners.delete(fn); },
        /** (tests) Another way to read the light: `fn(lights, at)`. */
        useLight(fn) { lightAtHer = fn; }
    };
}

// Whether a light's reach takes in [x, y] (a cheap box test before lightAt).
function reaches(l, x, y) {
    if (!Array.isArray(l?.position) || l.ground !== undefined) return false;
    const [lx, ly] = l.position, shape = l.shape ?? 'point';
    const r = shape === 'point' ? l.radius ?? 0 : shape === 'beam' ? (l.length ?? 0) + (l.width ?? 0) : Math.hypot(...(l.size ?? [0, 0])) / 2 || 2000;
    return Math.abs(x - lx) <= r && Math.abs(y - ly) <= r;
}
