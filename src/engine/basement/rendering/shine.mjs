// ===== LV0 BASEMENT =====
// WET SHINE: a lamp in the wet floor at its foot, in the game's flat art: a soft streak of its colour, out from under it and
// a little toward the camera, with the water's ripples catching it in thin slivers that come and go. It is cut to the floors that are wet. The full mirror (bodies, signs) is reflectionPass's.
import { artScene } from './art.mjs';
import { readColor, mixColors } from './colors.mjs';

/**
 * How a wet floor shows a lamp. `strength` (0..1) at its brightest; `day` the share of it left in daylight; `length`
 * [least, most] world units it runs, the longer the farther the lamp is from the camera; `width` half across at its widest; `ripples` how many slivers catch it;
 * `sway` world units it moves; `lift` how far the night is lifted off a sign's
 * streak, times its brightness; `beyond` how far outside the wet floor a lamp may stand and still show.
 */
export const SHINE = Object.freeze({ strength: .7, day: .4, length: Object.freeze([84, 124]), width: 20, ripples: 11, sway: 1.6, beyond: 6, lift: 1.6 });
const OVAL = [['move', 1, 0], ['ellipse', 0, 0, 1, 1, 0, 0, Math.PI * 2, 0], ['close']];
const rgba = ([r, g, b], a) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${Math.round(Math.max(0, Math.min(1, a)) * 1000) / 1000})`;
/**
 * The packets of what shines in the wet ground. `lights` are a light layer's lights (each at its `base` on the ground when
 * it hangs) that say `reflect` (0..1, how strongly a wet floor shows them: those with a bulb to show). `rects` ([{x, y, w,
 * h}]) are the wet floors, each streak cut to its own and run out from the wall its lamp hangs on; null is open ground,
 * where they run down the screen. `signs` (lightGridSystem.signs) shine out from the walls they are on, as wide as they are.
 * `wet` 0..1 how wet it is, `dark` 0..1 how dark, `camera` [x, y] where the view looks from, `time` the seconds of play. With
 * `cuts` it gives instead what lifts the night off the signs' streaks (drawNight's `cuts`): a shop's glass lights little
 * else, so its shine would lie unseen in the dark.
 */
export function wetShine(lights, rects, { camera, signs = [], wet = 1, dark = 1, time = 0, cuts = false, look = SHINE } = {}) {
    const scene = new artScene(), k = look.strength * Math.min(1, wet) * (look.day + (1 - look.day) * Math.min(1, dark)); if (!(k > .004)) return [];
    const bulbs = lights.filter(l => l.color && l.reflect > 0).map(l => ({ at: l.base ?? l.position, color: l.color, bright: l.reflect, height: l.height ?? 0 }));
    const slivers = new Map(), flush = () => { for (const [paint, path] of slivers) scene.fill(path, paint); slivers.clear(); };
    // where a streak lies: from (x, y) along (ux, uy), `length` long and `wide` half across
    const shape = ({ at: [x, y], bright: by, height, out = null, span = 0 }) => {
        const dx = camera[0] - x, dy = camera[1] - y, far = Math.hypot(dx, dy) || 1, [wx, wy] = out ?? [0, .6], vx = dx / far * .45 + wx, vy = dy / far * .45 + wy, v = Math.hypot(vx, vy) || 1, ux = vx / v, uy = vy / v;
        // (the higher it hangs, the longer and wider it shows; and a wide sign reaches further than a small one)
        const tall = 1 + Math.min(1, Math.max(0, (height - 72) / 180)), [least, most] = look.length, length = (least + (most - least) * Math.min(1, far / 400)) * tall * (1 + Math.min(1.4, Math.max(0, span - look.width) / 200)), wide = Math.max(look.width * (.5 + tall / 2), span);
        return { x, y, ux, uy, tall, length, wide, bright: k * Math.min(1, by) };
    };
    // a sign lies along its wall and shows its face to the camera's side of it: that is the side it shines on
    const facing = ({ position, bounds: [l, t, r, b], color, reflect, height }) => { const flat = r - l >= b - t; return { at: position, color, bright: reflect, height, out: flat ? [0, camera[1] >= position[1] ? 1 : -1] : [camera[0] >= position[0] ? 1 : -1, 0], span: Math.min(480, (flat ? r - l : b - t) / 2), ripples: 5 }; };
    const streak = lamp => {
        const { x, y, ux, uy, tall, length, wide, bright } = shape(lamp), { color, ripples = look.ripples } = lamp, tint = readColor(color), pale = readColor(mixColors(color, '#ffffff', .6)), seed = x * .37 + y * .61;
        // the soft body of it: a long oval of its colour, fading out
        const mid = length * .42; scene.enter({ matrix: [ux, uy, -uy, ux, x + ux * mid, y + uy * mid] }); scene.enter({ scale: [length * .58, wide] });
        scene.fill(OVAL, { type: 'radial', from: [-.45, 0], inner_radius: 0, to: [0, 0], outer_radius: 1, stops: [[0, rgba(tint, bright * .5)], [.4, rgba(tint, bright * .22)], [1, rgba(tint, 0)]] });
        scene.leave(); scene.leave();
        // and the water's ripples catching it: thin slivers lying across the screen, no two alike, coming and going
        const n = Math.min(48, Math.round(ripples * tall * Math.max(1, wide / look.width / 1.6)));
        for (let i = 0; i < n; i++) {
            const r = q => { const h = Math.sin((seed + i * 7.13 + q * 3.7) * 12.9898) * 43758.5453; return h - Math.floor(h); }, t = (i + r(1) * .8) / n, along = 4 + length * t, off = (r(2) - .5) * wide * 1.1 + Math.sin(time * 1.3 + i * 2.4 + seed) * look.sway, live = .55 + .45 * Math.sin(time * (1.1 + r(3)) + r(4) * 6.28);
            const half = look.width * Math.sqrt(tall) * (.22 + .5 * r(5)) * (.8 + .2 * live) * (1 - .35 * t), thin = (.6 + .5 * r(6)) * Math.sqrt(tall), cx = x + ux * along - uy * off, cy = y + uy * along + ux * off;
            // (kept to twelve strengths, so those of one colour are one fill)
            const paint = rgba(t < .45 ? pale : tint, Math.ceil(bright * live * (1 - t * .8) * (.4 + .6 / tall) * 12) / 12); let batch = slivers.get(paint); if (!batch) slivers.set(paint, batch = []);
            batch.push(['move', cx + half, cy], ['ellipse', cx, cy, half, thin, 0, 0, Math.PI * 2, 0], ['close']);
        }
    };
    if (cuts) {   // (what lifts the dark off the signs' streaks: only their ovals, white)
        for (const sign of signs) { const { x, y, ux, uy, length, wide, bright } = shape(facing(sign)), mid = length * .42; scene.enter({ matrix: [ux, uy, -uy, ux, x + ux * mid, y + uy * mid] }); scene.enter({ scale: [length * .58, wide * 1.2] }); scene.fill(OVAL, { type: 'radial', from: [-.45, 0], inner_radius: 0, to: [0, 0], outer_radius: 1, stops: [[0, `rgba(255,255,255,${Math.min(.85, bright * look.lift)})`], [1, 'rgba(255,255,255,0)']] }); scene.leave(); scene.leave(); }
        return scene.finish();
    }
    scene.enter({}, { blend: 'add' });
    if (rects) for (const rect of rects) {
        const near = bulbs.filter(({ at: [x, y] }) => x >= rect.x - look.beyond && x <= rect.x + rect.w + look.beyond && y >= rect.y - look.beyond && y <= rect.y + rect.h + look.beyond); if (!near.length) continue;
        scene.enter().clip([['move', rect.x, rect.y], ['line', rect.x + rect.w, rect.y], ['line', rect.x + rect.w, rect.y + rect.h], ['line', rect.x, rect.y + rect.h], ['close']]);
        for (const bulb of near) {
            // from its foot, moved onto the floor when it hangs on a wall just past it, and away from that wall
            const x = Math.min(rect.x + rect.w, Math.max(rect.x, bulb.at[0])), y = Math.min(rect.y + rect.h, Math.max(rect.y, bulb.at[1])), gap = [x - rect.x, rect.x + rect.w - x, y - rect.y, rect.y + rect.h - y], side = gap.indexOf(Math.min(...gap));
            streak({ ...bulb, at: [x, y], out: gap[side] < 30 ? [[1, 0], [-1, 0], [0, 1], [0, -1]][side] : null });
        }
        flush(); scene.leave();
    } else for (const bulb of bulbs) streak(bulb);
    for (const sign of signs) streak(facing(sign));
    flush(); scene.leave(); return scene.finish();
}
