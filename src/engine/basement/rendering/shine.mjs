// ===== LV0 BASEMENT =====
// WET SHINE: a lamp in the wet floor at its foot, in the game's flat art: a soft streak of its colour, out from under it and
// a little toward the camera, with the water's ripples catching it in thin slivers that come and go. It is cut to the floors that are wet. The full mirror (bodies, signs) is reflectionPass's.
import { artScene } from './art.mjs';
import { readColor, mixColors } from './colors.mjs';

/**
 * How a wet floor shows a lamp. `strength` (0..1) at its brightest; `day` the share of it left in daylight; `length`
 * [least, most] world units it runs, the longer the farther the lamp is from the camera; `width` half across at its widest; `ripples` how many slivers catch it;
 * `sway` world units it moves; `beyond` how far outside the wet floor a lamp may stand and still show.
 */
export const SHINE = Object.freeze({ strength: .7, day: .4, length: Object.freeze([84, 124]), width: 20, ripples: 11, sway: 1.6, beyond: 6 });
const rgba = ([r, g, b], a) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${Math.round(Math.max(0, Math.min(1, a)) * 1000) / 1000})`;
/**
 * The packets of `lights` (a light layer's lights, each at its `base` on the ground when it hangs) that say `reflect` (0..1, how strongly a wet
 * floor shows them: those with a bulb to show) in the wet floors `rects` ([{x, y, w,
 * h}]): `wet` 0..1 how wet they are, `dark` 0..1 how dark it is, `camera` [x, y] where the view looks from, `time` the
 * seconds of play.
 */
export function wetShine(lights, rects, { camera, wet = 1, dark = 1, time = 0, look = SHINE } = {}) {
    const scene = new artScene(), k = look.strength * Math.min(1, wet) * (look.day + (1 - look.day) * Math.min(1, dark)); if (!(k > .004) || !rects.length) return [];
    for (const rect of rects) {
        const near = lights.filter(l => l.color && l.reflect > 0).map(l => ({ ...l, position: l.base ?? l.position })).filter(l => l.position[0] >= rect.x - look.beyond && l.position[0] <= rect.x + rect.w + look.beyond && l.position[1] >= rect.y - look.beyond && l.position[1] <= rect.y + rect.h + look.beyond);
        if (!near.length) continue;
        scene.enter({}, { blend: 'add' }).clip([['move', rect.x, rect.y], ['line', rect.x + rect.w, rect.y], ['line', rect.x + rect.w, rect.y + rect.h], ['line', rect.x, rect.y + rect.h], ['close']]);
        for (const l of near) {
            // from its foot, moved onto the floor when it hangs on a wall just past it, and away from that wall
            const x = Math.min(rect.x + rect.w, Math.max(rect.x, l.position[0])), y = Math.min(rect.y + rect.h, Math.max(rect.y, l.position[1])), gap = [x - rect.x, rect.x + rect.w - x, y - rect.y, rect.y + rect.h - y], side = gap.indexOf(Math.min(...gap)), wall = gap[side] < 30 ? [[1, 0], [-1, 0], [0, 1], [0, -1]][side] : [0, 0];
            const dx = camera[0] - x, dy = camera[1] - y, far = Math.hypot(dx, dy) || 1, vx = dx / far * .45 + wall[0], vy = dy / far * .45 + wall[1], v = Math.hypot(vx, vy) || 1, ux = vx / v, uy = vy / v;
            const [least, most] = look.length, length = least + (most - least) * Math.min(1, far / 400), tint = readColor(l.color), pale = readColor(mixColors(l.color, '#ffffff', .6)), bright = k * Math.min(1, l.reflect), seed = x * .37 + y * .61;
            // the soft body of it: a long oval of its colour, fading out
            const mid = length * .42; scene.enter({ matrix: [ux, uy, -uy, ux, x + ux * mid, y + uy * mid] }); scene.enter({ scale: [length * .58, look.width] });
            scene.fill([['move', 1, 0], ['ellipse', 0, 0, 1, 1, 0, 0, Math.PI * 2, 0], ['close']], { type: 'radial', from: [-.45, 0], inner_radius: 0, to: [0, 0], outer_radius: 1, stops: [[0, rgba(tint, bright * .5)], [.4, rgba(tint, bright * .22)], [1, rgba(tint, 0)]] });
            scene.leave(); scene.leave();
            // and the water's ripples catching it: thin slivers lying across the screen, no two alike, coming and going
            for (let i = 0; i < look.ripples; i++) {
                const r = n => { const v = Math.sin((seed + i * 7.13 + n * 3.7) * 12.9898) * 43758.5453; return v - Math.floor(v); }, t = (i + r(1) * .8) / look.ripples, along = 4 + length * t, off = (r(2) - .5) * look.width * 1.1 + Math.sin(time * 1.3 + i * 2.4 + seed) * look.sway, live = .55 + .45 * Math.sin(time * (1.1 + r(3)) + r(4) * 6.28);
                const half = look.width * (.22 + .5 * r(5)) * (.8 + .2 * live) * (1 - .35 * t), thin = .6 + .5 * r(6), cx = x + ux * along - uy * off, cy = y + uy * along + ux * off;
                scene.fill([['move', cx + half, cy], ['ellipse', cx, cy, half, thin, 0, 0, Math.PI * 2, 0], ['close']], rgba(t < .45 ? pale : tint, bright * live * (1 - t * .8)));
            }
        }
        scene.leave();
    }
    return scene.finish();
}
