// The preview's lost-property interaction uses native entities, the world clock and HUD bindings.
const SEARCH_RANGE = 60;
const STARTING_PERSONICS = 100;
const EMPTY = 'EMPTY. SOMEONE BEAT YOU TO IT.';

export function lostProperty({ engine, walker, canInteract }) {
    const { ui, time } = engine;
    const { elements } = engine.basement.physics;
    let balance = STARTING_PERSONICS, claims = new Map(), props = [], target = null;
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
        let nearest = null, distance = SEARCH_RANGE;
        for (const prop of props) {
            const gap = walker.distanceTo(prop);
            if (gap < distance) { nearest = prop; distance = gap; }
        }
        return nearest;
    }

    function publishTarget(next) {
        if (target === next) return;
        target = next;
        ui.setValue('loot.prompt', target ? 'Search · ' + target.get('loot').label : '');
    }

    return {
        get balance() { return balance; },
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
            balance += amount;
            notify('+' + amount + ' PERSONICS — ' + messages[Math.floor(Math.random() * messages.length)]);
            return true;
        },
        state() { return { balance, claims: [...claims] }; },
        restore(state) {
            balance = state?.balance ?? STARTING_PERSONICS;
            claims = new Map(state?.claims ?? []);
            refresh();
        },
        notify
    };
}

/** Refuses a lost-property section that is not `{balance, claims: [[id, day]]}` (the save service runs it before any section restores). */
export function checkLostProperty(state) {
    if (!state || !Number.isSafeInteger(state.balance) || state.balance < 0 || !Array.isArray(state.claims) ||
        !state.claims.every(entry => Array.isArray(entry) && entry.length === 2 && entry.every(value => typeof value === 'string'))) {
        throw new TypeError('lost_property: is {balance, claims: [[id, day]]}');
    }
}
