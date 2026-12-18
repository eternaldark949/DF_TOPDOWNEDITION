// The freelancer menu's frame as the preview runs it (src/game/data/libraries/freelancer-menu.json): the pages that carry
// its sidebar (pause.map, pause.inventory, pause.team), the small screen's sidebars behind classic's diamond handles, and
// the inventory page's Filter (classic's: one shelf at a time while it is ON, everything while it is OFF).

/** Keeps a filled list the same list while the same entries are in it, so the page does not rebuild it every poll. */
function steadyList() {
    let last = [];
    return next => {
        if (next.length === last.length && next.every((entry, i) => entry.id === last[i].id)) { next.forEach((entry, i) => Object.assign(last[i], entry)); return last; }
        return (last = next);
    };
}

/**
 * `screens` are the game's screen records (screensOf(registry)); the pages in the frame are those that carry its sidebar
 * (`fl_left`, the `sidebar` part). Returns { open, close() } for what lies under the sidebars (a tap on the map puts them away).
 */
export function mountMenu({ engine, screens }) {
    const { ui } = engine, registry = engine.directory.assets;
    const framed = new Set(screens.filter(screen => screen.items.some(item => item.id === 'fl_left')).map(screen => screen.name));
    // On a small screen (700 px wide or 450 tall) the sidebars slide away; a handle brings one out and the other goes.
    const panels = { nav: false, filters: false };
    ui.provide('menu', () => ({ nav_open: panels.nav, filters_open: panels.filters }));
    ui.on('menu_nav_toggle', () => { panels.nav = !panels.nav; panels.filters = false; });
    ui.on('menu_filters_toggle', () => { panels.filters = !panels.filters; panels.nav = false; });
    // They are put away when the menu closes, not when one page swaps for another (back, then open, in one press).
    ui.on('close', ({ screen }) => {
        if (framed.has(screen)) queueMicrotask(() => { if (!ui.stack.some(name => framed.has(name))) panels.nav = panels.filters = false; });
    });

    // The inventory's shelves: each an `inventory_filter` resource (items.json) naming the item categories it holds.
    const shelves = registry.listResources({ kind: 'inventory_filter' }).map(id => registry.getResource(id));
    const pick = { on: false, shelf: shelves[0]?.filter ?? null };   // OFF to start: everything she carries, as the page listed it before
    ui.provide('inventory_filter', () => ({ on: pick.on, ...Object.fromEntries(shelves.map(s => [s.filter, s.filter === pick.shelf])) }));
    ui.on('inventory_filter', ({ data }) => { if (shelves.some(s => s.filter === data?.id)) pick.shelf = data.id; });
    ui.on('inventory_filter_all', () => { pick.on = !pick.on; });
    const listed = steadyList();
    ui.provide('inventory', () => {
        const carried = ui.getValue('player.items') ?? [], shelf = shelves.find(s => s.filter === pick.shelf);
        const shown = pick.on && shelf ? carried.filter(item => shelf.categories.includes(item.category)) : carried;
        return {
            items: listed(shown.map(item => ({ ...item }))), is_empty: !shown.length,
            empty: pick.on && shelf ? `No ${shelf.label.toLowerCase()} owned` : 'Nothing carried'
        };
    });

    return { get open() { return panels.nav || panels.filters; }, close() { panels.nav = panels.filters = false; } };
}
