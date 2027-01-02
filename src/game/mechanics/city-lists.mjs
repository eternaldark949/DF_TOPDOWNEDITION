// CITY LISTS: the lists overlay, after ETERNAL's mockup: what she can do, her mission and what there is to see, over the
// running game. It opens and shuts like a glance at a watch; she keeps walking. A row pressed pins its place on her map.
//
//   activities   the `city_lists` record's: words and a place on its `map` (`object`: the nearest placement of that
//                template; `exit`: the nearest door to that map; `cast`: that person's post, on `map` if the row has one).
//   missions     the job on, its steps from the current one (missions.mjs `steps()`); with none on, the story's mission
//                and the record's `work`, who hands jobs out (a row with a `contract` waits until that is unlocked).
//   attractions  the places the map marks (map-guidance.mjs `marks`) under the record's filters.
//   nearest      activities and attractions are in order of distance from her, or, when she is indoors, from the door she
//                would come out of. Only while the lists are open, every `refresh` s of the game's clock.
//   values       `lists` {open, time, half, activities, missions, attractions}: rows {id, text, first, caption, pinned};
//                events `lists_toggle` and `lists_pin` {list, id}.
import { toMetres } from '../../engine/basement/units/index.mjs';

const plain = v => v && typeof v === 'object' && !Array.isArray(v);
const text = (v, where) => { if (typeof v !== 'string' || !v) throw new TypeError(`${where} is a text`); };
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const centre = t => [t.x + (t.w ?? t.width ?? 0) / 2, t.y + (t.h ?? t.height ?? 0) / 2];
const PLACES = ['object', 'exit', 'cast'];

/** Checks a `city_lists` record and returns it. */
export function readCityLists(record, where = 'city_lists') {
    if (record?.kind !== 'city_lists') throw new TypeError(`${where} is not a city_lists record`);
    text(record.map, `${where}.map`);
    if (!Number.isInteger(record.rows) || record.rows < 1) throw new TypeError(`${where}.rows is how many rows a list shows`);
    if (!(record.refresh > 0)) throw new TypeError(`${where}.refresh is seconds above 0`);
    for (const key of ['activities', 'job', 'story', 'attractions']) text(record.captions?.[key], `${where}.captions.${key}`);
    for (const list of ['activities', 'work']) {
        if (!Array.isArray(record[list])) throw new TypeError(`${where}.${list} is a list of rows`);
        record[list].forEach((row, i) => {
            const at = `${where}.${list}[${i}]`;
            if (!plain(row)) throw new TypeError(`${at} is a row`);
            text(row.text, `${at}.text`);
            if (PLACES.filter(key => typeof row[key] === 'string').length !== 1) throw new TypeError(`${at} has one place: ${PLACES.join(', ')}`);
        });
    }
    if (!Array.isArray(record.attractions) || record.attractions.some(f => typeof f !== 'string')) throw new TypeError(`${where}.attractions is a list of map filters`);
    return record;
}

/** "19:47" as `{time: '7:47', half: 'PM'}`. */
export function halfDay(clock) {
    const [h, m] = clock.split(':');
    return { time: `${(h % 12) || 12}:${m}`, half: h < 12 ? 'AM' : 'PM' };
}

/**
 * The lists on `engine`: `guidance` her map pins (map-guidance.mjs), `missions` her jobs (missions.mjs), `her` her entity.
 * Returns `{toggle(on?), pin(list, id), open, rows(list)}`.
 */
export function cityLists({ engine, guidance, missions, her, notify = () => {}, record: id = 'lists:city' }) {
    const { ui } = engine, assets = engine.directory.assets, R = readCityLists(assets.getResource(id), id);
    /** Every place a row names, on the row's map or the city's: read once from the map's data, which is where they stay. */
    function placesOf(row) {
        const map = row.map ?? R.map, data = guidance.map(map);
        const at = row.object ? (data.placements ?? []).filter(p => p.object === row.object).map(p => p.at)
            : row.exit ? (data.triggers ?? []).filter(t => t.role === 'transition' && t.data?.target === row.exit).map(centre)
            : assets.getResource(`${map}:people`).placements.filter(p => p.cast === row.cast).map(p => p.at);
        if (!at.length) throw new TypeError(`${id}: "${row.text}" has no place on ${map}`);
        return at.map(p => ({ map, at: [...p] }));
    }
    const entry = kind => (row, i) => ({ ...row, id: `${kind}_${i}`, places: placesOf(row) });
    const activities = R.activities.map(entry('activity')), work = R.work.map(entry('work'));
    const sights = guidance.marks(R.map).filter(({ mark }) => R.attractions.includes(mark.filter))
        .map(({ label, at }, i) => ({ id: `sight_${i}`, text: label, places: [{ map: R.map, at }] }));
    let open = false, wait = 0;
    const shown = { activities: [], missions: [], attractions: [] }, targets = new Map();

    /** Where she is on the city's map: herself, or the door she would come out of (through as many maps as it takes). */
    function where() {
        for (let here = guidance.current, seen = new Set(); here && !seen.has(here);) {
            if (here === R.map) return her.position;
            const door = guidance.exits(R.map).find(e => e.target === here); if (door) return door.at;
            seen.add(here); here = guidance.exits(here).find(e => !seen.has(e.target))?.target;
        }
        return guidance.map(R.map).spawn ?? [0, 0];
    }
    function nearest(entries) {
        const from = where();
        return entries.map(e => { const place = e.places.reduce((a, b) => distance(b.at, from) < distance(a.at, from) ? b : a); return { ...e, place, metres: toMetres(distance(place.at, from)) }; })
            .sort((a, b) => a.metres - b.metres);   // (two things to do in one place keep the record's order)
    }
    /** Fills a list. The same rows in the same order stay the same list, so the screen keeps its elements. */
    function fill(list, caption, entries) {
        const pin = guidance.pin;
        const rows = entries.slice(0, R.rows).map((e, i) => {
            targets.set(`${list}/${e.id}`, e);
            return { id: e.id, text: e.text, first: i === 0, caption: i === 0 ? caption : '', pinned: !!pin && pin.label === (e.label ?? e.text) };
        });
        const old = shown[list];
        if (old.length === rows.length && rows.every((r, i) => r.id === old[i].id)) rows.forEach((r, i) => Object.assign(old[i], r));
        else shown[list] = rows;
    }
    function refresh() {
        targets.clear();
        fill('activities', R.captions.activities, nearest(activities));
        fill('attractions', R.captions.attractions, nearest(sights));
        const steps = missions.steps();
        if (steps.length) fill('missions', R.captions.job, steps.map((s, i) => ({ id: `step_${i}`, text: s.text, source: s.source, label: s.label })));
        else {
            const story = ui.getValue('story_page');
            fill('missions', R.captions.story, [...(story?.has ? [{ id: 'story', text: story.name }] : []),
                ...work.filter(w => !w.contract || missions.unlocked(w.contract)).map(w => ({ ...w, place: w.places[0] }))]);
        }
        show();
    }
    const show = () => ui.setValue('lists', { open, ...halfDay(engine.time.text()), ...shown });
    function toggle(on = !open) { open = !!on; if (open) { wait = R.refresh; refresh(); } else show(); }
    /** Pins a row's place on her map (a job's through missions.mjs, as its page does). False for a row with no place. */
    function pin(list, row) {
        const e = targets.get(`${list}/${row}`);
        if (!e || !(e.source || e.place)) return false;
        if (e.source) missions.pin(e.source);
        else { guidance.setPin(e.place.map, e.place.at, e.text); notify(`PINNED · ${e.text.toUpperCase()}`); }
        refresh();
        return true;
    }
    ui.on('lists_toggle', () => toggle());
    ui.on('lists_pin', ({ data }) => pin(data?.list, data?.id));
    engine.saves?.on('new_game', () => toggle(false));
    engine.registerSystem('city_lists', { afterPhysics(_context, seconds) { if (open && (wait -= seconds) <= 0) { wait = R.refresh; refresh(); } } });
    show();
    return { toggle, pin, get open() { return open; }, rows: list => shown[list] };
}
