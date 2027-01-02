// A picture of a car for a screen (Torque Auto's preview): the car's own drawing (its type's components, in the
// look values given), seen from above, nose to the right, with its underglow under it and its headlamps lit, as a
// data URL the UI's `image` item shows. Drawn by the engine's Canvas backend from the same data the world draws.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { drawComponents, canvasRenderer, rgba } from '../../src/engine/basement/rendering/index.mjs';

const PIXEL_RATIO = 2;

/**
 * Returns `(type, values) => data URL`: `type` a car template id, `values` its look values (paint, headlight,
 * underglow...). `width` and `height` are the picture's size in CSS pixels.
 */
export function carPicture(registry, { width = 260, height = 130 } = {}) {
    const types = new Map();
    const typeOf = type => {
        if (!types.has(type)) {
            const t = registry.resolveTemplate(type), xs = [], ys = [];
            for (const [x, y] of t.collision_shape?.points ?? [[-130, -50], [130, 50]]) { xs.push(x); ys.push(y); }
            types.set(type, { components: readComponents(t.components ?? []), look: t.look ?? {}, lights: t.lights ?? [],
                box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
        }
        return types.get(type);
    };
    const canvas = document.createElement('canvas');
    canvas.width = width * PIXEL_RATIO; canvas.height = height * PIXEL_RATIO;
    const ctx = canvas.getContext('2d');
    return (type, values = {}) => {
        const t = typeOf(type), look = { ...t.look, lean: 0, values: { ...(t.look.values ?? {}), ...values } };
        const [x0, y0, x1, y1] = t.box, k = Math.min(canvas.width * .78 / (x1 - x0), canvas.height * .62 / (y1 - y0));
        const cx = canvas.width / 2 - (x0 + x1) / 2 * k, cy = canvas.height / 2 - (y0 + y1) / 2 * k;
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        const v = look.values;
        // its underglow: a soft pool of its colour round the car, the car standing over it
        if (v.underglow_strength > 0 && v.underglow) {
            ctx.save(); ctx.filter = `blur(${14 * PIXEL_RATIO}px)`; ctx.fillStyle = rgba(v.underglow, .9);
            const pad = 10 * k, r = (y1 - y0) * k / 2;
            ctx.beginPath(); ctx.roundRect(cx + x0 * k - pad, cy + y0 * k - pad, (x1 - x0) * k + pad * 2, (y1 - y0) * k + pad * 2, r); ctx.fill(); ctx.restore();
        }
        // its body, as the world draws it
        const car = { entity_id: 'car_picture', template_id: type, world_scale: [1, 1, 1],
            get: (key, fallback) => key === 'components' ? t.components : key === 'look' ? look : fallback,
            getRenderState: () => ({ position: [0, 0], rotation: 0, elevation: 0 }) };
        ctx.setTransform(k, 0, 0, k, cx, cy);
        for (const { packets } of drawComponents(car, registry)) canvasRenderer.drawPackets(ctx, packets, { keep: true });
        // its headlamps lit: a glow at each lamp, in its headlight colour
        if (v.headlight) {
            ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'lighter';
            for (const light of t.lights.filter(l => l.shape === 'point' && l.color === '$headlight')) {
                const [lx, ly] = light.position, px = cx + lx * k, py = cy + ly * k, r = 16 * PIXEL_RATIO;
                const g = ctx.createRadialGradient(px, py, 0, px, py, r);
                g.addColorStop(0, rgba(v.headlight, .95)); g.addColorStop(.35, rgba(v.headlight, .45)); g.addColorStop(1, rgba(v.headlight, 0));
                ctx.fillStyle = g; ctx.fillRect(px - r, py - r, r * 2, r * 2);
            }
            ctx.globalCompositeOperation = 'source-over';
        }
        return canvas.toDataURL('image/png');
    };
}
