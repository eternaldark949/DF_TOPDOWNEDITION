// NOISE: the sounds that give her away, and the rings that show them, after classic's engine/noise.js. A noise at a
// spot carries `reach` world units: every enemy within it hears it (the game's `hear`, enemyForces' hear) and goes to
// look; through walls and shut doors only a share of the way (`walls`; an open door lets more through). Hers leave a ring where they were made, so she learns what gives her away: a pale lavender band that
// swells out to its reach with a rippling, jagged edge and fades in half a second (classic's "mirage" rings, which
// also bent the picture under them like heat shimmer; this draws the tinted band only), or a thin circle (`simple`).
// Theirs (an enemy's shot) leave an ember ring, at most `theirs_reach` across, when the sound reaches her. Her
// footsteps are heard too, as far as her shoes carry (`steps`, by her `shoes`) times her `step_noise` (moves.mjs: a
// sneak's quiet steps, a sprint's loud ones), but leave no ring, as classic's did not.
//
// A burst of fire reads as one swelling ring, not a stack: a sound within `gap` s of its source's newest ring swells
// that ring (`boost`) instead, each source keeps `per_source` rings at most, and all told her rings and theirs are
// held to `hers_most` and `theirs_most`. The rings are drawn over the night (the `render` hook), as sound is not light.

import { artScene } from '../../engine/basement/rendering/index.mjs';

const number = (value, where, min = 0) => { if (!(Number.isFinite(value) && value >= min)) throw new TypeError(`${where} is a number >= ${min}`); return value; };
const COLOR = /^#[0-9a-f]{6}$/i;

/** Checks a `sound_rings` record and returns it. */
export function readSoundRings(record, where = 'sound_rings') {
    if (!record || record.kind !== 'sound_rings') throw new TypeError(`${where} is not a sound_rings record`);
    for (const name of ['seconds', 'gap', 'per_source', 'hers_most', 'theirs_most', 'theirs_reach', 'enemy_shot', 'start', 'thickness', 'taper', 'jag', 'boost_add', 'boost_most', 'points']) number(record[name], `${where}.${name}`);
    for (const side of ['hers', 'theirs']) {
        const look = record[side];
        if (!look || !COLOR.test(look.color ?? '')) throw new TypeError(`${where}.${side}.color is '#rrggbb'`);
        for (const name of ['band', 'rim', 'line', 'simple']) number(look[name], `${where}.${side}.${name}`);
    }
    if (!(number(record.walls, `${where}.walls`) <= 1)) throw new TypeError(`${where}.walls is a share, 0 to 1`);
    if (!record.steps || typeof record.steps !== 'object') throw new TypeError(`${where}.steps is {shoe: reach}`);
    for (const [shoe, reach] of Object.entries(record.steps)) number(reach, `${where}.steps.${shoe}`);
    if (typeof record.step_shoe !== 'string' || !(record.step_shoe in record.steps)) throw new TypeError(`${where}.step_shoe names one of its steps`);
    return record;
}

/**
 * How far a noise made at `at` on `engine`'s map carries to another point, as a share of its reach: `share(point)`, 1 in the
 * same room, in a doorway or where there are no rooms, and behind walls `walls` (a shut way) up to 1, by the most open way
 * through the doors between (the room graph's `exposure`, as her own ears are muffled).
 */
export function carries(engine, at, walls) {
    const rooms = walls < 1 ? engine.active_level?.map?.rooms : null, from = rooms?.roomAt(at)?.id ?? null; let open = null;
    return point => {
        const to = from && (rooms.roomAt(point)?.id ?? null); if (!to || to === from) return 1;
        open ??= rooms.exposure(from); return walls + (1 - walls) * (open.get(to) ?? 0);
    };
}

/**
 * Noise on `engine`, from the `sound_rings` record `record`: `her` is her entity, `hear(at, reach)` tells the
 * enemies, `setting()` is the rings' look ('mirage', 'simple' or 'off'). Registers the system `sound_rings`.
 * Returns:
 *   emit(at, reach, {theirs, source, ring, hear})   a noise: hers by default (heard, and ringed unless `ring` is
 *                                                   false); `theirs` (an enemy's: rings only where it reaches her)
 *   rings                                           the rings showing ({at, reach, age, theirs, boost})
 *   steps                                           how many of her steps were heard (tests)
 */
export function noise({ engine, her, hear = null, setting = () => 'mirage', record = 'combat:sound_rings' }) {
    const R = readSoundRings(engine.directory.assets.getResource(record), record), physics = engine.basement.physics;
    const rings = [];
    let clock = 0, steps = 0;

    function emit(at, reach, { theirs = false, source = null, ring = true, hear: heard = !theirs } = {}) {
        if (!Array.isArray(at) || !(reach > 0)) return;
        if (heard && !theirs) hear?.(at, reach);
        if (!ring || setting() === 'off') return;
        const me = her();
        if (theirs) { if (!me || Math.hypot(me.position[0] - at[0], me.position[1] - at[1]) > reach) return; reach = Math.min(reach, R.theirs_reach); }
        // (a sound at her feet is hers as a source; anything else of hers is keyed by a patch of the map)
        const key = source ?? (!theirs && me && Math.abs(at[0] - me.position[0]) + Math.abs(at[1] - me.position[1]) < 60 ? me : `${Math.floor(at[0] / 90)},${Math.floor(at[1] / 90)}`);
        let young = null, mine = 0, oldest = -1, side = 0;
        for (let i = 0; i < rings.length; i++) {
            const r = rings[i]; if (r.theirs !== theirs) continue;
            side++; if (r.key !== key) continue;
            mine++; if (oldest < 0) oldest = i;
            if (!young || r.born > young.born) young = r;
        }
        if (young && clock - young.born < R.gap) { young.boost = Math.min(R.boost_most, young.boost + R.boost_add); young.reach = Math.max(young.reach, reach); return; }
        if (mine >= R.per_source) { rings.splice(oldest, 1); side--; }
        if (side >= (theirs ? R.theirs_most : R.hers_most)) return;
        rings.push({ at: [at[0], at[1]], reach, age: 0, born: clock, theirs, key, boost: 0, seed: (rings.length * 37.7 + clock * 13.1) % 100 });
    }

    // Her steps: a walk's footstep markers (the rig's `footstep_l`, `footstep_r`), heard as far as her shoes carry.
    function footstep({ body, entity, name }) {
        if (name !== 'footstep_l' && name !== 'footstep_r') return;
        const me = her(); if (!me || me.destroyed) return;
        if (entity !== me && body !== me && body?.body_id !== me.body_id) return;
        const shoe = me.get('shoes'), reach = (R.steps[shoe] ?? R.steps[R.step_shoe]) * (me.get('step_noise') ?? 1);
        steps++; emit(me.position, reach, { ring: false, source: me });
    }

    // A ring's band: its outer and inner edges, rippling (a rolling swell, a ripple and fine teeth that flicker).
    function band(r, t, simple) {
        const e = 1 - (1 - t) ** 2, rad = R.start + (r.reach - R.start) * e, look = r.theirs ? R.theirs : R.hers, k = (1 - t) ** 2 * (1 + r.boost);
        if (simple) return [{ shape: 'ellipse', x: r.at[0], y: r.at[1], radius_x: rad, radius_y: rad, stroke: look.color, line_width: look.line, alpha: +Math.min(1, look.simple * k).toFixed(3) }];
        const th = R.thickness * (1 - R.taper * e) * 2, amp = th * R.jag, ph = clock, s = r.seed, n = R.points, outer = [], inner = [];
        for (let i = 0; i < n; i++) {
            const a = i / n * Math.PI * 2, j = amp * (.42 * Math.sin(3 * a + s + ph * 5) + .26 * Math.sin(7 * a - s * 1.7 - ph * 8) + .16 * Math.sin(17 * a + s * .6 + ph * 13) + .3 * (i & 1 ? 1 : -1) * (.6 + .4 * Math.sin(ph * 20 + i)));
            const ro = Math.max(0, rad + th / 2 + j), ri = Math.max(0, rad - th / 2 + j * .55), c = Math.cos(a), sn = Math.sin(a);
            outer.push([r.at[0] + c * ro, r.at[1] + sn * ro]); inner.push([r.at[0] + c * ri, r.at[1] + sn * ri]);
        }
        const spawn = Math.max(0, 1 - t * 4), alpha = Math.min(1, look.band * k * (1 + .2 * spawn * spawn));
        // the band, an even-odd ring between its two edges, and a faint rim on its outer edge
        return [{ shape: 'polygon', points: [...outer, outer[0], ...inner.reverse(), inner[0]], fill: look.color, alpha: +alpha.toFixed(3), blend: 'add' },
            { shape: 'line', points: [...outer, outer[0]], stroke: look.color, line_width: look.line, alpha: +Math.min(1, alpha * look.rim).toFixed(3), blend: 'add' }];
    }

    const unlisten = physics.on('animationMarker', footstep);
    engine.registerSystem('sound_rings', {
        afterPhysics(context, seconds) {
            clock += seconds;
            for (let i = rings.length - 1; i >= 0; i--) if ((rings[i].age += seconds / R.seconds) >= 1) rings.splice(i, 1);
        },
        render(context, blend, frame) {
            const look = setting(); if (!rings.length || look === 'off' || !frame) return;
            const camera = context.basement.camera, steps = [];
            for (const r of rings) {
                // (a step's worth ahead of the last, blended, so a ring glides at any frame rate)
                const t = Math.min(1, r.age + (engine.paused ? 0 : blend) / engine.step_rate / R.seconds);
                if (camera?.boundsInView && !camera.boundsInView({ left: r.at[0] - r.reach, top: r.at[1] - r.reach, right: r.at[0] + r.reach, bottom: r.at[1] + r.reach }, { blend })) continue;
                steps.push(...band(r, t, look === 'simple'));
            }
            if (!steps.length) return;
            const scene = new artScene(); scene.draw(steps);
            for (const packet of scene.finish()) frame.submit({ ...packet, layer: 1e6 });
        },
        levelLeaving() { rings.length = 0; }
    });

    return { emit, get rings() { return rings; }, get steps() { return steps; }, dispose() { unlisten?.(); rings.length = 0; } };
}
