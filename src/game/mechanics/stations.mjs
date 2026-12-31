// The map cabinets use the same stock, wallet and active effects as her inventory.
export function stations({ engine, player, moves, team, missions, picture, notify, bench = 'workbench', dyes = 'dyer' }) {
    const { physics } = engine.basement, { ui } = engine;
    const stock = ['items:bubble_tea', 'items:jean_soda', 'items:stellar_lemonade'];
    const labels = { vend: 'Buy · minispree', coffee: `Buy · Hot Coffee · ${player.inventory.item('items:hot_coffee').price} PP`, refill: 'Refill · Stims', craft: 'Craft · Workbench', dye: 'Dye · Clothing Dyer', rest: 'Rest · Bed' };
    const pictures = new Map();
    const menu = { cabinet: '', prompt: '', place: '', balance: '', note: '' };
    const unlocked = item => !item.vend_bounties || missions.count('missions.bounties') >= item.vend_bounties;
    for (const id of stock) {
        const item = player.inventory.item(id);
        menu[id.split(':')[1]] = item.name + '   ·   ' + item.price + ' PP\n' + item.description;
    }
    ui.provide('stations', menu);

    // Use the nearest point on the physical cabinet, including its ends.
    function nearby() {
        const her = player.entity;
        let best = null, reach = 48;
        const [x, y] = her.position;
        const bounds = { left: x - reach, top: y - reach, right: x + reach, bottom: y + reach };
        for (const { entity: e, bounds: b } of physics.queryEntitiesInBounds({ bounds, bounds_type: 'collision', sort_by: 'none' })) {
            if (!e?.get('station')) continue;
            const gap = Math.hypot(Math.max(0, b.left - x, x - b.right), Math.max(0, b.top - y, y - b.bottom));
            if (gap <= reach) { reach = gap; best = e; }
        }
        return best;
    }

    function use(station) {
        const kind = station?.get('station');
        if (kind === 'refill') {
            player.setHealth(player.max_health);
            moves.refill();
            team.refill();
            notify('Stims refilled · Vitals restored');
        } else if (kind === 'vend') {
            const object = station.get('object');
            if (!pictures.has(object)) pictures.set(object, picture(object));
            menu.cabinet = pictures.get(object);
            for (const id of stock) menu[id.split(':')[1] + '_available'] = unlocked(player.inventory.item(id));
            menu.balance = player.money + ' PP';
            menu.note = 'Drinks go in your bag, to have when you want one';
            ui.open('minispree');
        } else if (kind === 'coffee') {   // (the Cozy Cafe's side counter: a cup to go, no screen)
            const cup = 'items:hot_coffee', item = player.inventory.item(cup);
            notify(player.buy(cup) ? `${item.name} · in your bag (${player.inventory.count(cup)})` : player.money < item.price ? 'Not enough Personics' : 'She can carry no more coffee');
        } else if (kind === 'craft') ui.open(bench);   // (the workbench: crafting.mjs fills its screen as it opens)
        else if (kind === 'dye') ui.open(dyes);   // (the Clothing Dyer: dyer.mjs)
        else if (kind === 'rest') ui.open('rest');   // (a bed: rest.mjs)
    }
    ui.on('vend_drink', ({ data }) => {
        const id = data?.id;
        if (!ui.isOpen('minispree') || !stock.includes(id)) return;
        const item = player.inventory.item(id);
        if (!unlocked(item)) return;
        if (!player.buy(id)) {
            menu.note = player.money < item.price ? 'Not enough Personics' : 'Drink stack full';
            return;
        }
        // (hers to drink later, from the inventory; the cabinet stays open for another)
        menu.balance = player.money + ' PP';
        menu.note = `${item.name} is in your bag (${player.inventory.count(id)})`;
    });
    return {
        nearby, use,
        show(kind, place = '') { menu.prompt = labels[kind] ?? ''; menu.place = place; },
        label: kind => labels[kind]
    };
}
