// DOWNED: what her death plays, after classic's respawnPlayer (engine/combat-effects.js: "CRITICAL FAILURE - RESPONDING
// TO MEDBAY"; she woke beside the recovery bed in Dr. Yin's clinic with her health and boosters back and her drinks'
// effects gone). She falls (`fall` s, her `die_back`), the screen fades to black with OFFLINE (`fade` s, held `hold`
// s), she is taken to the clinic (`map`, at its map's `respawn`) and stood up, and the screen lifts into a warm amber with
// ONLINE (`online` s) that then clears (`clear` s) and gives her back. One `player_downed` record (`player:downed`).
//
// The stages are the UI value `downed`: `{stage}`, one of '' (none), 'falling', 'offline', 'online' and 'clearing',
// which the HUD's veil and words take as their class (their colours and fades are its CSS, screens.json). The clock is
// the Lobby's after physics; the trip to the clinic is the page's (`travel(map, at)`, awaited).

const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const TIMES = ['fall', 'fade', 'hold', 'online', 'clear'];

/** Checks a `player_downed` record and returns it. */
export function readDowned(record, where = 'player_downed') {
    if (!plain(record) || record.kind !== 'player_downed') throw new TypeError(`${where} is not a player_downed record`);
    for (const key of Object.keys(record)) if (!['kind', 'map', ...TIMES].includes(key)) throw new TypeError(`Unknown ${where} field: ${key}`);
    for (const key of TIMES) if (!(Number.isFinite(record[key]) && record[key] >= 0)) throw new TypeError(`${where}.${key} is a number of seconds`);
    if (typeof record.map !== 'string' || !record.map) throw new TypeError(`${where}.map is the map she wakes on`);
    return record;
}

/**
 * Her going down on `engine`. `entity` is her body; `fall()` lays her down, `travel(map, at)` takes her there (a
 * promise), `wake()` stands her up whole (health, boosters, drinks: the page's), `done()` hands her back. Starts on
 * her death (the damage system's). Returns `{stage, down, active}`.
 */
export function downed({ engine, entity, record = 'player:downed', fall = () => {}, travel, wake = () => {}, done = () => {} }) {
    const assets = engine.directory.assets, R = readDowned(assets.getResource(record), record);
    const spot = assets.getResource(`${R.map}:map`)?.respawn;
    const at = spot && Number.isFinite(spot.x) && Number.isFinite(spot.y) ? [spot.x, spot.y] : null;
    let stage = '', left = 0, trip = null;
    const put = () => engine.ui?.setValue('downed', { stage });
    const go = (next, seconds) => { stage = next; left = seconds; put(); };
    put();
    function down() {
        if (stage) return false;
        fall(); go('falling', R.fall);
        return true;
    }
    const stop = engine.damage.on('death', ({ target }) => { if (target === entity) down(); });
    engine.registerSystem('player_downed', {
        afterPhysics(context, seconds) {
            if (!stage || trip) return;
            if ((left -= seconds) > 0) return;
            if (stage === 'falling') go('offline', R.fade + R.hold);
            else if (stage === 'offline') {
                // (black, she is taken to the clinic; the clock waits for the trip)
                trip = Promise.resolve(travel(R.map, at)).catch(() => false).then(() => { trip = null; wake(); go('online', R.online); });
            }
            else if (stage === 'online') { go('clearing', R.clear); done(); }
            else if (stage === 'clearing') go('', 0);
        },
        detach() { stop?.(); }
    });
    return {
        /** The stage now ('' when she is up). */
        get stage() { return stage; },
        /** True from her fall until she has her controls back. */
        get active() { return stage !== '' && stage !== 'clearing'; },
        down
    };
}
