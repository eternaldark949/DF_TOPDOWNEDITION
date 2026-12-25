// The freelancer menu's frame as the preview runs it (src/game/data/libraries/freelancer-menu.json): the pages that carry
// its sidebar (pause.map, pause.inventory, pause.team), the small screen's sidebars behind classic's diamond handles, and
// the inventory page's Filter (classic's: one shelf at a time while it is ON, everything while it is OFF) and its pills.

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
    // Classic's pills: the page lists what she carries under a heading per shelf ("Weapons · 2"), each pill in the order
    // the player dragged it to (kept in saves, as classic's entryOrder was). The gold diamond at a pill's end opens its
    // actions (one pill open at a time); the same diamond is the handle a pill is dragged by.
    let order = [], open = null;
    const rank = list => { const at = new Map(order.map((id, i) => [id, i])); return list.map((item, i) => ({ item, i, r: at.get(item.id) ?? Infinity })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.item); };
    // A section put in order takes the place of the earliest of its pills in the kept order, so the others keep theirs.
    const keep = section => {
        const rest = order.filter(id => !section.includes(id)), first = order.findIndex(id => section.includes(id));
        const at = first < 0 ? rest.length : order.slice(0, first).filter(id => !section.includes(id)).length;
        order = [...rest.slice(0, at), ...section, ...rest.slice(at)];
    };
    const actionOf = item => item.action || (item.slot_item ? (item.equipped ? 'UNEQUIP' : 'EQUIP') : 'CONSUME');
    const sections = steadyList(), pills = new Map();
    const pillsOf = id => { if (!pills.has(id)) pills.set(id, steadyList()); return pills.get(id); };
    ui.provide('inventory', () => {
        const carried = [...(ui.getValue('player.items') ?? []), ...(ui.getValue('home_furniture') ?? []), ...(ui.getValue('garage_vehicles') ?? [])], shelf = shelves.find(s => s.filter === pick.shelf);
        if (open && !carried.some(item => item.id === open && item.usable)) open = null;
        const row = item => ({ ...item, open: item.id === open, action: actionOf(item), can_equip: item.usable && item.slot_item, can_consume: item.usable && !item.slot_item });
        // (a section goes by its filter; a second heading under one, as Creatures beside Vehicles, by its label too)
        const groups = shelves.map((s, i) => ({ id: shelves.findIndex(o => o.filter === s.filter) === i ? s.filter : `${s.filter}.${s.label}`, filter: s.filter, label: s.label, items: carried.filter(item => s.categories.includes(item.category)) }));
        const shelved = new Set(shelves.flatMap(s => s.categories));
        groups.push({ id: 'other', label: 'Other', items: carried.filter(item => !shelved.has(item.category)) });   // a kind no shelf names still shows
        const shown = groups.filter(g => g.items.length && (!pick.on || !shelf || g.filter === shelf.filter));
        return {
            sections: sections(shown.map(g => ({ id: g.id, label: g.label, count: g.items.length, items: pillsOf(g.id)(rank(g.items).map(row)) }))),
            is_empty: !shown.length,
            empty: pick.on && shelf ? `No owned ${shelf.filter}` : 'Nothing carried'
        };
    });
    ui.on('inventory_node', ({ data }) => {
        const item = [...(ui.getValue('player.items') ?? []), ...(ui.getValue('home_furniture') ?? []), ...(ui.getValue('garage_vehicles') ?? [])].find(entry => entry.id === data?.id);
        if (item?.usable) open = open === item.id ? null : item.id;
    });
    ui.on('use_item', () => { open = null; });
    ui.on('inventory_order', ({ value }) => { if (Array.isArray(value)) keep(value.map(String)); });
    ui.on('close', ({ screen }) => { if (screen === 'pause.inventory') open = null; });
    engine.saves?.section('inventory.order', {
        capture: () => [...order],
        check: state => { if (!Array.isArray(state) || !state.every(id => typeof id === 'string')) throw new TypeError('inventory.order is a list of item ids'); },
        restore: state => { order = [...state]; open = null; },
        reset: () => { order = []; open = null; }
    });

    return { get open() { return panels.nav || panels.filters; }, close() { panels.nav = panels.filters = false; } };
}
