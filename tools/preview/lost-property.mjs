// The preview's lost-property interaction uses native entities, the world clock and HUD bindings; what it finds
// goes into the player's wallet (src/game/mechanics/player-state.mjs).
const SEARCH_RANGE = 60;
const EMPTY = 'EMPTY. SOMEONE BEAT YOU TO IT.';

/** `wallet` is where the money goes: `{earn(n)}` (the player's state). What was searched already gives up its prompt while `yields()` (a seat by it to sit on). */
export function lostProperty({ engine, walker, wallet, canInteract, reach = range => range, yields = () => false }) {
    const { ui, time } = engine;
    const { elements } = engine.basement.physics;
    let claims = new Map(), props = [], target = null;
    let currentDay = '', noticeLeft = 0;
    const date = () => [time.year, time.month, time.day].join('-');
    const key = prop => engine.active_level.level_id + ':' + prop.get('authored_id');

    function refresh() {
        currentDay = date();
        for (const prop of props) prop.set('searched', claims.get(key(prop)) === currentDay);
    }

    function notify(message) {
        noticeLeft = 3.5;
        ui.setValue('loot.notice', message);
    }

    function nearby() {
        if (!canInteract()) return null;
        let nearest = null, distance = reach(SEARCH_RANGE);   // (her augments can stretch it: `search_reach`)
        for (const prop of props) {
            const gap = walker.distanceTo(prop);
            if (gap < distance) { nearest = prop; distance = gap; }
        }
        return nearest;
    }

    function publishTarget(next) {
        if (next?.get('searched') && yields()) next = null;
        if (target === next) return;
        target = next;
        ui.setValue('loot.prompt', target ? 'Search · ' + target.get('loot').label : '');
    }

    return {
        levelEntered() { props = elements.getEntities({ tag: 'lost_property' }); refresh(); },
        levelLeaving() {
            props = [];
            publishTarget(null);
            ui.setValue('loot.notice', '');
            noticeLeft = 0;
        },
        afterPhysics(context, seconds) {
            if (props.length && date() !== currentDay) refresh();
            publishTarget(nearby());
            if (noticeLeft > 0) {
                noticeLeft -= seconds;
                if (noticeLeft <= 0) ui.setValue('loot.notice', '');
            }
        },
        search() {
            const prop = nearby();
            if (!prop) return false;
            if (date() !== currentDay) refresh();
            const id = key(prop);
            if (claims.get(id) === currentDay) {
                notify(EMPTY);
                return true;
            }
            const { minimum, maximum, messages } = prop.get('loot');
            const amount = minimum + Math.floor(Math.random() * (maximum - minimum + 1));
            claims.set(id, currentDay);
            prop.set('searched', true);
            wallet.earn(amount);
            notify('+' + amount + ' PERSONICS — ' + messages[Math.floor(Math.random() * messages.length)]);
            return true;
        },
        state() { return { claims: [...claims] }; },
        restore(state) {
            claims = new Map(state?.claims ?? []);
            refresh();
        },
        notify
    };
}

/** Refuses a lost-property section that is not `{claims: [[id, day]]}` (the save service runs it before any section restores). */
export function checkLostProperty(state) {
    if (!state || !Array.isArray(state.claims) ||
        !state.claims.every(entry => Array.isArray(entry) && entry.length === 2 && entry.every(value => typeof value === 'string'))) {
        throw new TypeError('lost_property: is {claims: [[id, day]]}');
    }
}
