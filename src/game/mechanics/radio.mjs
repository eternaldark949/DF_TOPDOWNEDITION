// RADIO: her music player, after ETERNAL's mockup and classic's music widget (ui/music-widget.js). A capsule on the HUD
// with the station's face, its play tab and what is on. For now it is a placeholder: the stations switch and play turns to
// pause, and no station has music of its own, so nothing here touches `engine.audio` (a map's music goes on as it was).
//
//   stations   a `radio` record lists them in order: `id`, `name`, `logo` (a picture), `face` and `play` (CSS backgrounds);
//              `track` is what the player says is on. A new station is a record and a picture, no code.
//   values     `radio` {open, playing, station, name, logo, face, play, track}; events `radio_toggle` (out or away),
//              `radio_next` (a tap on the face), `radio_play`.
//   the save   section `player.radio`: the station and whether the player is out.

const text = (v, where) => { if (typeof v !== 'string' || !v) throw new TypeError(`${where} is a text`); };

/** Checks a `radio` record and returns it. */
export function readRadio(record, where = 'radio') {
    if (record?.kind !== 'radio') throw new TypeError(`${where} is not a radio record`);
    text(record.track, `${where}.track`);
    if (!Array.isArray(record.stations) || !record.stations.length) throw new TypeError(`${where}.stations lists its stations`);
    record.stations.forEach((s, i) => { for (const key of ['id', 'name', 'logo', 'face', 'play']) text(s?.[key], `${where}.stations[${i}].${key}`); });
    if (new Set(record.stations.map(s => s.id)).size !== record.stations.length) throw new TypeError(`${where}.stations has two of one id`);
    return record;
}

/** The player on `engine`, from the radio record `id`. Returns `{toggle(on?), next(), play(on?), tune(id), open, playing, station}`. */
export function radio({ engine, record: id = 'radio:stations' }) {
    const { ui, saves } = engine, record = readRadio(engine.directory.assets.getResource(id), id), { stations } = record;
    let at = 0, open = false, playing = false;
    const show = () => { const { id: station, ...look } = stations[at]; ui.setValue('radio', { open, playing, station, ...look, track: record.track }); };
    const toggle = (on = !open) => { open = !!on; if (!open) playing = false; show(); };
    const next = () => { at = (at + 1) % stations.length; show(); };
    const play = (on = !playing) => { playing = open && !!on; show(); };
    function tune(station) { const i = stations.findIndex(s => s.id === station); if (i < 0) return false; at = i; show(); return true; }
    ui.on('radio_toggle', () => toggle()); ui.on('radio_next', () => next()); ui.on('radio_play', () => play());
    const restore = state => { at = Math.max(0, stations.findIndex(s => s.id === state.station)); open = state.open; playing = false; show(); };   // (a station since taken out: the first)
    saves?.section('player.radio', {
        capture: () => ({ station: stations[at].id, open }), restore,
        check: state => { if (typeof state?.station !== 'string' || typeof state.open !== 'boolean') throw new TypeError('Invalid radio state'); },
        reset: () => restore({ station: stations[0].id, open: false })
    });
    show();
    return { toggle, next, play, tune, get open() { return open; }, get playing() { return playing; }, get station() { return stations[at].id; } };
}
