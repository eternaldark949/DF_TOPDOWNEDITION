// ===== LV0 BASEMENT =====
// THE RECORDING AUDIO BACKEND: plays nothing and writes down everything it is asked to play, on a clock it is handed
// (or that stands still). The audio system starts on one, so a game runs where there is no sound card (tests, a
// server, a page before its first gesture), and tests read `log` to hear what would have played.

export class recordingAudio {
    id = 'recording';
    /** Everything asked of it, in order: `{op: 'play' | 'hold' | 'level' | 'room' | 'music' | 'music_level' | 'music_cutoff' | 'stop', ...}`. */
    log = [];
    #now; #levels = {}; #room = null;
    /** `now()` is the clock its sounds are timed on, in seconds (default: one that stands at 0, moved by `advance`). */
    constructor({ now = null } = {}) { let t = 0; this.#now = now ?? (() => t); this.advance = s => { t += s; }; }
    now() { return this.#now(); }
    setLevel(name, value, glide) { this.#levels[name] = value; this.log.push({ op: 'level', name, value, glide }); }
    getLevel(name) { return this.#levels[name]; }
    setRoom(reverb, fade) { this.#room = reverb; this.log.push({ op: 'room', reverb, fade }); }
    get room() { return this.#room; }
    play(sound, options) {
        const voice = { op: 'play', sound, ...options, stopped: false };
        this.log.push(voice);
        return { stop: () => { voice.stopped = true; } };
    }
    /** A held hum (audioSystem.holdSound): its entry in the log keeps what it was last set to (`level`, `pitch`, ...) and whether it was stopped. */
    hold(hum, options) {
        const entry = { op: 'hold', hum, ...options, stopped: false };
        this.log.push(entry);
        return { set: values => { Object.assign(entry, values); }, stop: () => { entry.stopped = true; }, entry };
    }
    /** The hums held now (not stopped). */
    holding() { return this.log.filter(e => e.op === 'hold' && !e.stopped); }
    music(track) {
        const entry = { op: 'music', track, level: 0, cutoff: null, stopped: false, started: this.now() };
        this.log.push(entry);
        return {
            setLevel: (value, glide) => { entry.level = value; this.log.push({ op: 'music_level', track, value, glide }); },
            setCutoff: (hz, glide) => { entry.cutoff = hz; this.log.push({ op: 'music_cutoff', track, value: hz, glide }); },
            position: () => entry.duration ? { elapsed: this.now() - entry.started, duration: entry.duration } : null,
            stop: () => { entry.stopped = true; this.log.push({ op: 'stop', track }); },
            entry
        };
    }
    /** The sounds played since `since` (an index into the log). */
    played(since = 0) { return this.log.slice(since).filter(e => e.op === 'play'); }
    getStatistics() { return { logged: this.log.length }; }
}
