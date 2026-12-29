// Use the same projected bulbs and interpolated poses as drawNight. Only marked
// lamps make a reflection. The long beam and the underglow are not extra bulbs.
import { artScene, drawLightReflection } from '../../src/engine/basement/rendering/index.mjs';

// Geometry and gradients stay the same as cars move. Bound the cache because
// a player can repaint their lamps with arbitrary colours.
const stamps = new Map();
function reflection(light) {
    const key = [light.color, light.radius, light.height, light.reflect, light.intensity, light.glow].join('/');
    if (!stamps.has(key)) {
        if (stamps.size >= 64) stamps.delete(stamps.keys().next().value);
        // The longer fall keeps the reflected core clear of the bumper.
        const bulb = { ...light, position: [0, 0], intensity: Math.min(1, light.intensity + light.glow) };
        stamps.set(key, drawLightReflection(new artScene(), bulb, { fall: 2.2 }).finish());
    }
    return stamps.get(key);
}

export function wetLamps(render, frame, blend, wet, darkness) {
    const strength = Math.min(1, wet) * darkness;
    if (!(strength > .002)) return;
    const { left, top, right, bottom } = render.getVisibleBounds(blend, 96);
    for (const light of render.visibleLights(blend)) {
        // (a car's: what hangs higher, a street lamp, the level itself shows in the wet ground)
        if (!light.reflect || light.height >= 24) continue;
        const [x, y] = light.position;
        if (x < left || x > right || y < top || y > bottom) continue;
        // On the floor, underneath tyres, people and bodywork.
        for (const packet of reflection(light)) {
            const [a, b, c, d, dx, dy] = packet.matrix;
            frame.submit({ ...packet, layer: -2, opacity: strength, matrix: [a, b, c, d, dx + x, dy + y] });
        }
    }
}
