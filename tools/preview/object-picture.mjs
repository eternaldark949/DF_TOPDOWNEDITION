// A picture of a catalog object for a screen (Enni Cole's store): the object's own drawing (its template's
// components in its look values), seen from above, as a data URL the UI's `image` item shows. Drawn by the engine's
// Canvas backend from the same data the world draws. The picture is fitted to the object's floor shadow (its layer -1
// steps), else to its collision shape.
import { readComponents } from '../../src/engine/basement/physics/index.mjs';
import { drawComponents, canvasRenderer } from '../../src/engine/basement/rendering/index.mjs';

const PIXEL_RATIO = 2;

/** The box a list of drawing steps covers (rectangles, circles, ellipses, polygons; groups at their offset). */
function stepsBox(steps, box = [Infinity, Infinity, -Infinity, -Infinity], dx = 0, dy = 0) {
    const add = (x, y) => { box[0] = Math.min(box[0], x + dx); box[1] = Math.min(box[1], y + dy); box[2] = Math.max(box[2], x + dx); box[3] = Math.max(box[3], y + dy); };
    for (const s of steps ?? []) {
        if (s.shape === 'rectangle') { add(s.x, s.y); add(s.x + s.width, s.y + s.height); }
        else if (s.shape === 'circle') { add(s.x - s.radius, s.y - s.radius); add(s.x + s.radius, s.y + s.radius); }
        else if (s.shape === 'ellipse') { add(s.x - s.radius_x, s.y - s.radius_y); add(s.x + s.radius_x, s.y + s.radius_y); }
        else if (s.shape === 'polygon' || s.shape === 'curve') for (const [x, y] of s.points) add(x, y);
        else if (s.shape === 'group') stepsBox(s.steps, box, dx + (s.x ?? 0), dy + (s.y ?? 0));
    }
    return box;
}

/** Returns `object => data URL`: `object` a template id. `width` and `height` are the picture's size in CSS pixels. */
export function objectPicture(registry, { width = 120, height = 80, front = false } = {}) {
    const canvas = document.createElement('canvas');
    canvas.width = width * PIXEL_RATIO; canvas.height = height * PIXEL_RATIO;
    const ctx = canvas.getContext('2d');
    return object => {
        let t = registry.resolveTemplate(object);
        // The full face of a single-bay cabinet, using the same panels and finish as its leaned sides.
        if (front) {
            const steps = t.components.flatMap(c => c.layers.flatMap(l => (l.facade?.panels ?? [])
                .filter(p => p.faces?.includes('south')).flatMap(p => p.lit_steps ?? p.steps ?? [])));
            t = { ...t, components: [{ name: 'front', layers: [{ layer: 0, height: 0, solid: false, steps }] }] };
        }
        const floor = (t.components ?? []).flatMap(c => (c.layers ?? []).filter(l => l.layer === -1).flatMap(l => l.steps));
        let [x0, y0, x1, y1] = stepsBox(floor.length ? floor : (t.components ?? []).flatMap(c => (c.layers ?? []).flatMap(l => l.steps)));
        if (!Number.isFinite(x0)) [x0, y0, x1, y1] = [-50, -50, 50, 50];
        const k = Math.min(canvas.width * .9 / (x1 - x0), canvas.height * .9 / (y1 - y0));
        const cx = canvas.width / 2 - (x0 + x1) / 2 * k, cy = canvas.height / 2 - (y0 + y1) / 2 * k;
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
        const look = { ...(t.look ?? {}), lean: 0 };
        const components = readComponents(t.components ?? []);
        const thing = { entity_id: 'object_picture', template_id: object, world_scale: [1, 1, 1],
            get: (key, fallback) => key === 'components' ? components : key === 'look' ? look : fallback,
            getRenderState: () => ({ position: [0, 0], rotation: 0, elevation: 0 }) };
        ctx.setTransform(k, 0, 0, k, cx, cy);
        // (a patterned fill, the suite couch's glitter, needs the world's textures: the picture leaves it out)
        const plain = packet => packet?.material?.fill?.type !== 'pattern' && packet?.fill?.type !== 'pattern';
        for (const { packets } of drawComponents(thing, registry)) canvasRenderer.drawPackets(ctx, packets.filter(plain), { keep: true });
        return canvas.toDataURL('image/png');
    };
}
