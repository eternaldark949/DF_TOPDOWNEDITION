// CARVING: drawing steps shared by the tools that write buildings and rooms: plain shapes, and classic's Ornament kit
// (reference/classic/buildings/ornament-kit.js) as polygons: relief, acanthus, scrolls, rosettes and the lion's mask.
// The stone's colours are look values (`$teal` and its shades); `stone(steps, palette)` writes them in where none are read.
export const rect = (x, y, width, height, fill, more = {}) => ({ shape: 'rectangle', x, y, width, height, fill, ...more });
export const poly = (points, fill, more = {}) => ({ shape: 'polygon', points, fill, ...more });
export const line = (points, stroke, line_width, more = {}) => ({ shape: 'line', points, stroke, line_width, ...more });
export const circle = (x, y, radius, fill, more = {}) => ({ shape: 'circle', x, y, radius, fill, ...more });
export function random(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ----- Classic's ornament, as steps -----
export const arc = (cx, cy, rx, ry, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]; });
export function oval(x, y, rx, ry, rot = 0, n = 10) { const c = Math.cos(rot), s = Math.sin(rot); return arc(0, 0, rx, ry, 0, Math.PI * 2, n).slice(0, -1).map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]); }
export const quad = (a, b, c, n = 3) => Array.from({ length: n }, (_, i) => { const t = (i + 1) / n, u = 1 - t; return [u * u * a[0] + 2 * u * t * b[0] + t * t * c[0], u * u * a[1] + 2 * u * t * b[1] + t * t * c[1]]; });
// Relief: a cast shadow down-right, the face, and a lit rim along its upper-left edges
export function carve(points, fill = '$teal', o = 1.8, hi = '$teal_hi', lo = '$teal_dk') {
    const n = points.length; let area = 0; for (let i = 0; i < n; i++) { const a = points[i], b = points[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const lit = i => { const a = points[i % n], b = points[(i + 1) % n], s = area > 0 ? 1 : -1; return s * (b[1] - a[1]) * -1 + s * (b[0] - a[0]) * 1.1 > 0; };   // (an edge whose outward side looks up and left)
    const rims = []; let start = 0; while (start < n && lit(start)) start++;
    for (let k = 0, run = null; k <= n; k++) { const i = start + k; if (k < n && lit(i)) (run ??= [points[i % n]]).push(points[(i + 1) % n]); else if (run) { rims.push(run); run = null; } }
    return [poly(points.map(([x, y]) => [x + o * .8, y + o]), lo), poly(points, fill), ...rims.map(r => line(r, hi, Math.max(.8, o * .7)))];
}
export function leaf(x, y, len, ang, w = .32, curl = 1) {
    const c = Math.cos(ang), s = Math.sin(ang), pt = (t, k) => [x + c * len * t - s * len * w * k, y + s * len * t + c * len * w * k], out = [[x, y]], to = (b, e) => out.push(...quad(out.at(-1), b, e));
    for (let i = 0; i < 3; i++) { const t0 = i / 3, t1 = (i + 1) / 3; to(pt((t0 + t1) / 2, 1.5 * (1 - t0 * .45)), pt(t1, .35 * (1 - t1) + .12)); }
    to(pt(1.18, .5 * curl), pt(1.02, .85 * curl)); to(pt(.98, .2 * curl), pt(.94, -.1));
    for (let i = 2; i >= 0; i--) { const t0 = i / 3, t1 = (i + 1) / 3; to(pt((t0 + t1) / 2, -1.3 * (1 - t0 * .45)), pt(t0, i ? -.35 * (1 - t0) - .12 : 0)); }
    return [...carve(out, '$teal', Math.min(2, len * .05)), line([[x, y], pt(.5, .1), pt(.92, .25 * curl)], '$teal_lo', Math.max(1, len * .03))];
}
export function scroll(x, y, r, dir, ang) {
    const pts = []; for (let t = 0; t <= 2.6 * Math.PI; t += .3) { const q = r * (1 - t / (3.1 * Math.PI)), a = ang + dir * t; pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
    const tube = (w, col, d = 0) => line(pts.map(([u, v]) => [u + d, v + d]), col, w), out = [tube(r * .3, '$teal_dk', 1.4), tube(r * .26, '$teal'), tube(r * .08, '$teal_hi', -1)];
    for (let i = 0; i < 4; i++) { const t = .3 + i * .42, a = ang + dir * t, q = r * (1 - t / (3.1 * Math.PI)); out.push(...leaf(x + Math.cos(a) * q, y + Math.sin(a) * q, r * .55, a + dir * 1.1, .3)); }
    return out;
}
export const rosette = (x, y, r) => [...carve(oval(x, y, r, r, 0, 16), '$teal_mid'), ...carve(oval(x, y, r * .78, r * .78, 0, 16), '$teal_lo', 1.2, '$teal_lt'),
    ...Array.from({ length: 8 }, (_, k) => { const a = k * Math.PI / 4; return carve(oval(x + Math.cos(a) * r * .45, y + Math.sin(a) * r * .45, r * .3, r * .17, a, 8), '$teal', 1); }).flat(), ...carve(oval(x, y, r * .22, r * .22, 0, 8), '$teal_lt', 1)];
// The lion's mask: a flame-lobed mane, a furrowed brow, deep eyes, broad nose and muzzle, the mouth a shadow
export function lion(x, y, R) {
    const P = list => list.map(([u, v]) => [x + u * R, y + v * R]), out = [poly(oval(x + R * .05, y + R * .07, R * 1.1, R * 1.04, 0, 20), 'rgba(6,16,14,0.6)')];
    for (const [n, rr, sz, off] of [[18, .84, .3, 0], [14, .62, .24, .2]]) for (let k = 0; k < n; k++) { const a = -Math.PI / 2 + (k + off) * Math.PI * 2 / n; out.push(...carve(oval(x + Math.cos(a) * R * rr, y + Math.sin(a) * R * rr * .96, R * sz, R * sz * .5, a + Math.sin(k * 1.7) * .25, 8), k % 2 ? '$teal' : '$teal_mid', 1.4)); }
    out.push(...carve(oval(x, y + R * .06, R * .52, R * .6, 0, 16), '$teal_mid', 1.6));
    out.push(...carve(P([[-.52, -.1], [-.26, -.33], [0, -.2], [.26, -.33], [.52, -.1], [.46, -.01], [.24, -.16], [0, -.08], [-.24, -.16], [-.46, -.01]]), '$teal_lt', 1.4));
    for (const s of [-1, 1]) out.push(poly(oval(x + s * R * .23, y - R * .01, R * .13, R * .065, s * .32, 8), '$teal_dk'), circle(x + s * R * .2, y - R * .02, R * .03, '#cfeedd'));
    out.push(...carve(P([[-.08, -.16], [.08, -.16], [.2, .2], [0, .27], [-.2, .2]]), '$teal_lt', 1.2));
    for (const s of [-1, 1]) out.push(poly(oval(x + s * R * .09, y + R * .2, R * .05, R * .03, 0, 6), '$teal_dk'), ...carve(oval(x + s * R * .15, y + R * .34, R * .19, R * .14, 0, 10), '$teal', 1.2));
    out.push(poly(P([[-.2, .46], [.2, .46], [.12, .54], [-.12, .54]]), '$teal_dk'), ...carve(oval(x, y + R * .62, R * .14, R * .08, 0, 8), '$teal_mid', 1));
    return out;
}

// The same steps in another stone: `palette` gives {mid, base, lo, dk, hi, lt}
export const stone = (steps, { mid, base, lo, dk, hi, lt }) => { const to = { $teal: base, $teal_mid: mid, $teal_lo: lo, $teal_dk: dk, $teal_hi: hi, $teal_lt: lt }; return steps.map(s => ({ ...s, ...(to[s.fill] ? { fill: to[s.fill] } : {}), ...(to[s.stroke] ? { stroke: to[s.stroke] } : {}) })); };

// ----- Furniture, built up in layers at real heights (1 unit is 2 cm): the lobby's, the cafe's and the House of Death's -----
// (a pulse's window is a share of its period: at two places the board's would be off by a quarter of a second)
const fine = ({ on, ...rest }) => ({ ...rest, ...(on ? { on: on.map(x => Math.round(x * 1e6) / 1e6) } : {}) });
export const tidy = v => typeof v === 'number' ? Math.round(v * 100) / 100 : Array.isArray(v) ? v.map(tidy) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, k === 'pulse' ? fine(x) : tidy(x)])) : v;
export const prop = (name, layers, more = {}) => ({ kind: 'prop', physics_type: 'static', bounds: 'box', look: { layer: 1, values: {} }, ...more, components: [{ name, layers: layers.map((l, layer) => ({ layer: layer - 1, cover: false, ...l })) }] });
export const shade = (x, y, w, h, radius) => ({ height: 0, thickness: .1, solid: false, cover: undefined, steps: [rect(x, y, w, h, 'rgba(0,0,0,0.42)', { radius, blur: 4 })] });
export const body = (height, thickness, steps, sides) => ({ height, thickness, steps, sides });
export const flat = (height, steps, more = {}) => ({ height, thickness: 0, solid: false, steps, ...more });   // (details lie in a layer with no walls)
/** Art on a piece's sides, `w` by `h`, drawn from its middle across and its top down. The body under it has square corners:
 *  a rounded one's straight side is shorter than `w`, and the art would not fit on it. */
export const face = (w, h, faces, steps) => ({ storeys: { height: h, count: 1 }, bays: { width: w }, panels: [{ width: w, height: h, faces, detail: 4, steps }] });
/** Something that turns, `spin` radians a second: an entity of its own that nothing bumps into, over the piece it stands on.
 *  (it has no `depth` of its own: only things of one depth are ordered by what stands over what, and with another it could go under its piece) */
export const INERT = { collision_group: 0, collision_mask: 0, query_mask: 0 };
export const turning = (name, spin, layers) => ({ kind: 'decoration', physics_type: 'kinematic', ...INERT, angular_velocity: spin, look: { layer: 1, values: {} }, components: [{ name, layers: layers.map((l, layer) => ({ layer, cover: false, ...l })) }] });
