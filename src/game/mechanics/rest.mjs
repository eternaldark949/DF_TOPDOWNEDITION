// REST: sleeping in a bed until an hour she picks, after classic's Rest Mode (engine/shops-menus.js openSleepMenu, sleep).
// A bed is any object whose `data.station` is `rest` (stations.mjs opens the screen). One `rest` record (`rest:night`).
//
//   the screen  `rest` holds the game while she picks the hour; its values are under `rest`: `hour` (0 to 23, the slider's),
//               `wake` ("08:00"), `part` (the clock's phase then) and `length` (how long she would sleep). It sends
//               `rest_hour` as the hour moves and `rest_sleep` to go to bed.
//   asleep      the screen `rest.asleep` fades to black over the world and keeps her controls. After `asleep` s the clock
//               passes to the hour (tomorrow's when today's has gone), her timed effects with it; her health, stims and flits
//               are whole, and the game is saved. After `waking` s more the black lifts.
//
// The stages run on the Lobby's clock after physics. Dying in her sleep ends it with nothing given: the clinic has her then.

const TIMES = ['asleep', 'waking'], DAY = 86400;
const two = n => String(n).padStart(2, '0');
const titled = words => words[0].toUpperCase() + words.slice(1).replaceAll('_', ' ');

/** Checks a `rest` record and returns it. */
export function readRest(record, where = 'rest') {
    if (record?.kind !== 'rest') throw new TypeError(`${where} is not a rest record`);
    for (const key of Object.keys(record)) if (!['kind', 'wake', ...TIMES].includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    if (!(Number.isInteger(record.wake) && record.wake >= 0 && record.wake <= 23)) throw new TypeError(`${where}.wake is the hour first offered, 0 to 23`);
    for (const key of TIMES) if (!(Number.isFinite(record[key]) && record[key] >= 0)) throw new TypeError(`${where}.${key} is a number of seconds`);
    return record;
}

/** Game seconds from `now` (seconds into the day) to the next `hour` o'clock: a whole day when it is that hour now. */
export const until = (now, hour) => ((hour * 3600 - now) % DAY + DAY) % DAY || DAY;

/**
 * Her rest on `engine`. `player` is her state (player-state.mjs), `refill()` gives back her stims and flits, `save()` keeps
 * the game (returns whether it did), `notify(words)` says so. Returns `{sleep(hour), stage, active}`; `stage` is '' (up),
 * 'asleep' or 'waking'.
 */
export function rest({ engine, player, refill = () => {}, save = () => false, notify = () => {}, record = 'rest:night' }) {
    const { ui, time } = engine, R = readRest(engine.directory.assets.getResource(record), record);
    let stage = '', left = 0, target = R.wake;

    /** The screen's words for the hour picked. */
    function show(hour) {
        const minutes = Math.round(until(time.time_of_day, hour) / 60), h = Math.floor(minutes / 60), m = minutes % 60;
        const part = time.settings.phases.findLast(p => p.from <= hour * 3600)?.name ?? '';
        ui.setValue('rest', { hour, wake: `${two(hour)}:00`, part: part && titled(part), length: [h && `${h} h`, m && `${m} min`].filter(Boolean).join(' ') });
    }
    /** Puts her to bed until `hour` o'clock. False when she is asleep already. */
    function sleep(hour = ui.getValue('rest.hour')) {
        if (stage) return false;
        if (!(Number.isInteger(hour) && hour >= 0 && hour <= 23)) throw new TypeError('She sleeps until an hour, 0 to 23');
        target = hour; stage = 'asleep'; left = R.asleep;
        if (ui.isOpen('rest')) ui.close('rest');
        ui.open('rest.asleep');
        return true;
    }
    function up() { stage = ''; if (ui.isOpen('rest.asleep')) ui.close('rest.asleep'); }

    show(R.wake);
    ui.on('open', ({ screen }) => { if (screen === 'rest') show(R.wake); });
    ui.on('rest_hour', () => show(ui.getValue('rest.hour')));
    ui.on('rest_sleep', () => sleep());
    engine.registerSystem('rest', {
        afterPhysics(_context, seconds) {
            if (!stage) return;
            if (player.health <= 0) { up(); return; }
            if ((left -= seconds) > 0) return;
            if (stage === 'asleep') {
                player.status.updateState(time.pass(until(time.time_of_day, target)));
                player.setHealth(player.max_health); refill();
                notify(`RESTED UNTIL ${two(target)}:00 · ${save() ? 'GAME SAVED' : 'COULD NOT SAVE'}`);
                stage = 'waking'; left = R.waking;
            } else up();
        }
    });
    return {
        sleep,
        get stage() { return stage; },
        get active() { return stage !== ''; }
    };
}
