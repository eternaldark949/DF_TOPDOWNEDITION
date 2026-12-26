// ===== LV0 BASEMENT =====
// A lamp's projected packet is new each frame. Track the original slot as the owner moves.
const sources = new WeakMap();
export function identifyLight(light, id) {
    sources.set(light, id);
    return light;
}

// Only budget changes fade. Missing lamps disappear immediately and the first view starts fully lit.
export class lightFade {
    #previous = new Map();
    #time = null;
    apply(lights, excluded, time, seconds) {
        const elapsed = this.#time === null ? 0 : time - this.#time;
        const next = new Map(), visible = [];
        for (const light of lights) {
            if (light.still === true) { visible.push(light); continue; }
            const id = sources.get(light) ?? light;
            const target = excluded.has(light) ? 0 : 1;
            const before = this.#previous.get(id);
            const phase = before === undefined || elapsed < 0 ? target
                : target ? Math.min(1, before + elapsed / seconds) : Math.max(0, before - elapsed / seconds);
            next.set(id, phase);
            if (phase === 0) continue;
            if (phase === 1) { visible.push(light); continue; }
            const k = phase * phase * (3 - 2 * phase);
            visible.push({ ...light, intensity: (light.intensity ?? 1) * k, glow: (light.glow ?? 0) * k });
        }
        this.#previous = next;
        this.#time = time;
        return visible;
    }
}
