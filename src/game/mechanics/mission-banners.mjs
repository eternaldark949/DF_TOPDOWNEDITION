// MISSION BANNERS: classic's mission banner (reference/classic/ui/ui-system.js showMissionBanner, its look in
// styles/panels-phone.css): a band of light across the top of the screen naming a job, with what just happened to it
// under the name and a small spinner beside that word.
//
//   states   a `mission_banner` record (jobs.json `banner`) names each state and the word it shows: `new` (a job taken,
//            classic's purple), `progress` (back on the job's map, classic's gold IN PROGRESS), `completed` (gold) and
//            `failed` (red: classic showed it when a job was abandoned). The state is also the band's class, so its colours
//            are the HUD's CSS (screens.json), not code.
//   timing   a banner slides in and stays `seconds` (classic's 5) of real play time, then slides out; one shown while
//            another is up sends that one out first and comes in `gap` s later. Back on a map with a job on it, the job's
//            banner shows as in progress `return_delay` s after she arrives (classic's 0.8, on the hub only).
//   values   the UI value `mission_banner`: `{text, status, state, active}`, `active` being `'active'` while it is in.
// The clock is the Lobby's: the system `mission_banners` counts down after physics, so a paused game holds the banner.

const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const STATES = ['new', 'progress', 'completed', 'failed'];

/** Checks a `mission_banner` record and returns it. */
export function readMissionBanner(record, where = 'mission_banner') {
    if (!plain(record) || record.kind !== 'mission_banner') throw new TypeError(`${where} is not a mission_banner record`);
    for (const k of ['seconds', 'gap', 'return_delay']) if (!(Number.isFinite(record[k]) && record[k] >= 0)) throw new TypeError(`${where}.${k} is a number of seconds`);
    if (!plain(record.states)) throw new TypeError(`${where}.states is {${STATES.join(', ')}}`);
    for (const k of STATES) if (typeof record.states[k] !== 'string' || !record.states[k]) throw new TypeError(`${where}.states.${k} is the word it shows`);
    return record;
}

/**
 * The banner on `engine` (its UI and clock), from the record `record` (a `mission_banner` resource id). `ongoing(map)` is the
 * banner text of a job on `map`, or null: on entering a map that has one, it shows as in progress. Returns
 * `{show(text, state), hide(), shown, state}`.
 */
export function missionBanner({ engine, record = 'jobs:banner', ongoing = () => null }) {
    const registry = engine.directory.assets, R = readMissionBanner(registry.getResource(record), record), ui = engine.ui;
    let now = { text: '', status: '', state: 'new', active: '' }, left = 0, next = null, wait = 0, returning = -1;
    const put = () => ui?.setValue('mission_banner', { ...now });

    /** Shows `text` in `state` (new, progress, completed or failed); a banner already in goes out first. */
    function show(text, state = 'new') {
        if (!STATES.includes(state)) throw new TypeError(`A mission banner's state is one of ${STATES.join(', ')}`);
        if (typeof text !== 'string' || !text) return false;
        returning = -1;
        if (now.active) { next = { text, state }; wait = R.gap; now.active = ''; left = 0; put(); return true; }
        now = { text, status: R.states[state], state, active: 'active' }; left = R.seconds; next = null; put();
        return true;
    }
    /** Takes the banner out now (it slides away), and drops one waiting to come in. */
    function hide() { next = null; returning = -1; if (now.active) { now.active = ''; left = 0; put(); } }

    engine.registerSystem('mission_banners', {
        afterPhysics(_context, seconds) {
            const real = seconds / (engine.time_scale > 0 ? engine.time_scale : 1);   // (classic's timer was real time: slow motion does not hold it)
            if (returning >= 0 && (returning -= real) < 0) { const text = ongoing(engine.active_level?.level_id ?? null); if (text && !now.active && !next) show(text, 'progress'); }
            if (next && (wait -= real) <= 0) { const n = next; next = null; show(n.text, n.state); return; }
            if (now.active && (left -= real) <= 0) { now.active = ''; put(); }
        },
        levelEntered() { returning = R.return_delay; },
        levelLeaving() { returning = -1; }
    });
    put();
    return { show, hide, get shown() { return now.active ? now.text : null; }, get state() { return now.active ? now.state : null; } };
}
