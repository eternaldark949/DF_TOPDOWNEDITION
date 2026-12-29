// ===== LV0 BASEMENT =====
// GLASS: where a map's windows are, for what is heard through them. A window is a facade panel with `drops` (the weather
// wets it: the rendering README, Rain on windows), hung by the map's `wall_panels` or worn by an object placed on it.

const apart = (r, [x, y]) => Math.hypot(Math.max(r.x - x, 0, x - (r.x + r.w)), Math.max(r.y - y, 0, y - (r.y + r.h)));
/**
 * A map's windows: `[{x, y, w, h, room, state}]`, each where it stands, the indoor room it lights (the nearest one of
 * `rooms`, a roomGraph's records; null in a map with none) and the weather that wets it. `source` is the Directory's
 * templates, for the windows that are objects; `state` the weather of one that names none (the renderer's DROPS.state).
 */
export function mapGlass(definition, { rooms = [], source = null, state = 'rain' } = {}) {
    const found = [], named = definition.wall_look?.panels ?? {}, indoor = rooms.filter(r => r.type !== 'outdoor');
    const add = (rect, drops) => {
        const middle = [rect.x + rect.w / 2, rect.y + rect.h / 2]; let room = null, least = Infinity;
        for (const r of indoor) for (const area of r.rects) { const d = apart(area, middle); if (d < least) { least = d; room = r.id; } }
        found.push(Object.freeze({ ...rect, room, state: drops.state ?? state }));
    };
    for (const p of definition.wall_panels ?? []) for (const ref of p.panels ?? []) { const panel = typeof ref === 'string' ? named[ref] : ref; if (panel?.drops) add({ x: p.x, y: p.y, w: p.w, h: p.h }, panel.drops); }
    for (const p of definition.placements ?? []) {
        if (!p.object || !p.at || !source?.hasTemplate?.(p.object)) continue;
        for (const component of source.getTemplate(p.object).components ?? []) for (const layer of component.layers ?? []) for (const panel of layer.facade?.panels ?? [])
            if (panel.drops) { const across = Math.abs(Math.cos(p.rotation ?? 0)) > .7, w = across ? panel.width : 6, h = across ? 6 : panel.width; add({ x: p.at[0] - w / 2, y: p.at[1] - h / 2, w, h }, panel.drops); }
    }
    return found;
}
