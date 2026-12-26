// ===== LV0 BASEMENT =====
// THE AUDIO SYSTEM: one owner for the game's sound, after classic's sound system and ETERNAL's g7 audio threads.
// The mix (dialogue, music and sfx channels into a master), the levels and the dial that lowers the music under
// dialogue, a room's reverb, placed sounds heard from the listener (louder near, panned, muffled through walls),
// voice caps, and the music. Sounds are data (readSound): no caller writes Web Audio code. A backend makes the
// noise: `webAudioBackend` on a page, `recordingAudio` in tests and wherever there is no sound card; switching is one
// call and no caller knows which plays. It does not step itself: the Lobby calls `updateState` every frame, paused or
// not (the music sinks under a pause; it does not stop).
//
//   const audio = new audioSystem({ source: registry, levels: { music: .7 } });
//   audio.setBackend(new webAudioBackend({ load: name => fetch(`audio/${name}.ogg`).then(r => r.arrayBuffer()) }));
//   audio.listen(player.position);
//   audio.playSound('sounds:shot', { at: muzzle });
//   audio.setRoom('sounds:hall');
//   audio.music({ track: 'swig', level: .55, cutoff: 900 });
//   const motor = audio.holdSound('sounds:hum', { at: car.position });   // held until stopped:
//   motor.set({ at: car.position, pitch: 1.4, open: .6 }); motor.stop();
import { CHANNELS, readSound, readReverb, readHum } from './records.mjs';
import { hearAt, OPEN_CUTOFF } from './mix.mjs';
import { recordingAudio } from './recording.mjs';

const LEVEL_NAMES = ['master', ...CHANNELS];
const clamp01 = v => Math.min(1, Math.max(0, v));
/** How far the music sinks under a pause, how long a silent track is kept before it stops (s), and a track change's fade (s). */
const PAUSED_MUSIC = .3, MUSIC_KEEP = 4, MUSIC_FADE = .8;

export class audioSystem {
    #backend; #source; #levels; #duck; #ducked = false; #listener = [0, 0]; #hearing = null; #room = undefined;
    #voices = new Map(); #dialogue = []; #music = null; #fading = []; #paused = false; #seed = 987654321; #sounds = new Map(); #hums = new Map(); #held = new Set();
    #stats = { played: 0, capped: 0, unknown: 0 };

    /**
     * `source` is the Directory's data source (`getResource(id)`) the named sounds and reverbs come from; `levels`
     * `{master, dialogue, music, sfx}` 0..1; `duck` `[lowering, seconds]`: how far the music sinks under dialogue and
     * how fast; `backend` the one that plays (a silent recording one until another is set).
     */
    constructor({ source = null, levels = {}, duck = [.3, 2], backend = null } = {}) {
        this.#source = source;
        this.#levels = Object.fromEntries(LEVEL_NAMES.map(n => [n, clamp01(levels[n] ?? 1)]));
        if (!Array.isArray(duck) || !(duck[0] >= 0 && duck[0] <= 1) || !(duck[1] > 0)) throw new TypeError('duck is [lowering 0..1, seconds]');
        this.#duck = [...duck];
        this.setBackend(backend ?? new recordingAudio());
    }
    /** The backend that plays: its `id` is 'webaudio', 'recording', ... */
    get backend() { return this.#backend; }
    /** Plays through `backend` from now on: the levels, room and music carry over. Returns it. */
    setBackend(backend) {
        if (!backend || typeof backend.play !== 'function' || typeof backend.now !== 'function') throw new TypeError('An audio backend has now(), play(), setLevel(), setRoom() and music()');
        const music = this.#music;
        this.#music?.handle.stop(0); for (const f of this.#fading) f.handle.stop(0); this.#fading = [];
        this.#backend?.dispose?.();
        for (const h of this.#held) h.handle = null;
        this.#backend = backend; this.#voices.clear(); this.#dialogue = [];
        for (const name of LEVEL_NAMES) backend.setLevel(name, this.#effective(name), 0);
        if (this.#room !== undefined) backend.setRoom(this.#room, 0);
        this.#music = null;
        if (music) this.music(music.spec);
        for (const h of this.#held) this.#hold(h, 0);
        return backend;
    }
    /** The Directory's data source the named sounds come from. */
    setSource(source) { this.#source = source; this.#sounds.clear(); return this; }
    /** Wakes the backend after a gesture (browsers start sound suspended). */
    wake() { this.#backend.wake?.(); return this; }

    /** A level (0..1): 'master' or a channel's. */
    setLevel(name, value) {
        if (!LEVEL_NAMES.includes(name)) throw new TypeError(`A level is one of ${LEVEL_NAMES.join(', ')}`);
        this.#levels[name] = clamp01(value);
        this.#backend.setLevel(name, this.#effective(name), .02);
        return this;
    }
    getLevel(name) { return this.#levels[name]; }
    get levels() { return { ...this.#levels }; }
    /** Lowers the music as dialogue does, for as long as `on` (a cutscene, a phone call). */
    duck(on) { this.#ducked = !!on; this.#updateDuck(); return this; }
    get ducking() { return this.#ducked || this.#dialogue.length > 0; }
    #effective(name) { return name === 'music' ? this.#levels.music * (this.ducking ? 1 - this.#duck[0] : 1) : this.#levels[name]; }
    #updateDuck() { this.#backend.setLevel('music', this.#effective('music'), this.#duck[1] / 3); }

    /** Where the ears are (world units): placed sounds are heard from here. */
    listen(position) { this.#listener = [position[0], position[1]]; return this; }
    get listener() { return [...this.#listener]; }
    /** How muffled a sound at a point is (0 nothing between, 1 a shut wall): `fn(at)`, or null for nothing ever between. */
    setHearing(fn) { if (fn !== null && typeof fn !== 'function') throw new TypeError('Hearing is a function of a point, or null'); this.#hearing = fn; return this; }

    /** The room's reverb: a reverb record, its resource id, or null for none; a new room fades in over `fade` s as the old one goes. */
    setRoom(reverb, { fade = .35 } = {}) {
        const record = reverb === null ? null : readReverb(typeof reverb === 'string' ? this.#resource(reverb, 'reverb') : reverb);
        const key = JSON.stringify(record);
        if (key === JSON.stringify(this.#room)) return this;
        this.#room = record;
        this.#backend.setRoom(record, fade);
        return this;
    }
    get room() { return this.#room ?? null; }

    #resource(id, kind) {
        const r = this.#source?.getResource?.(id);
        if (!r || (r.kind && r.kind !== kind)) throw new Error(`No ${kind} named ${id}`);
        return r;
    }
    #sound(sound) {
        if (typeof sound !== 'string') return readSound(sound);
        let record = this.#sounds.get(sound);
        if (!record) { record = readSound(this.#resource(sound, 'sound'), sound); this.#sounds.set(sound, record); }
        return record;
    }
    #hum(hum) {
        if (typeof hum !== 'string') return readHum(hum);
        let record = this.#hums.get(hum);
        if (!record) { record = readHum(this.#resource(hum, 'hum'), hum); this.#hums.set(hum, record); }
        return record;
    }
    #random() { this.#seed = (this.#seed * 16807) % 2147483647; return this.#seed / 2147483647; }

    /**
     * Plays a sound (a sound record or its resource id). `at` places it in the world (heard from the listener; silent
     * past its reach); `volume` scales it, `pan` (-1..1) sets its side when it is not placed, `rate` its speed and pitch,
     * `muffle` (0..1) overrides the hearing. Returns the playing voice (`stop(fade)`), or null when nothing is heard:
     * out of reach, or its voices all ringing.
     */
    playSound(sound, { at = null, volume = 1, pan = 0, rate = 1, muffle = null } = {}) {
        let record;
        try { record = this.#sound(sound); }
        catch (error) { this.#stats.unknown++; throw error; }
        const now = this.#backend.now(), key = typeof sound === 'string' ? sound : record;
        const ringing = (this.#voices.get(key) ?? []).filter(end => end > now);
        if (ringing.length >= record.voices) { this.#voices.set(key, ringing); this.#stats.capped++; return null; }
        let gain = record.volume * volume, side = pan, cutoff = OPEN_CUTOFF;
        if (at) {
            const heard = hearAt(at, this.#listener, { reach: record.reach, muffle: muffle ?? this.#hearing?.(at) ?? 0 });
            gain *= heard.gain; side = heard.pan; cutoff = heard.cutoff;
            if (gain <= .002) return null;
        } else if (muffle) cutoff = hearAt(this.#listener, this.#listener, { muffle }).cutoff;
        if (record.vary) { rate *= 1 + (this.#random() - .5) * 2 * record.vary; gain *= 1 - this.#random() * record.vary; }
        ringing.push(now + record.length); this.#voices.set(key, ringing);
        if (record.channel === 'dialogue') { this.#dialogue.push(now + record.length); this.#updateDuck(); }
        this.#stats.played++;
        return this.#backend.play(record, { channel: record.channel, volume: gain, pan: side, rate, cutoff, dry: record.dry });
    }

    /**
     * Holds a hum (a hum record or its resource id) until it is stopped: a motor, a machine, the wind. `at` places it
     * (heard from the listener as a placed sound is, and silent past its reach, though it keeps its place); `volume`
     * scales it, `pitch` is a share of its root (1 its root), `open` (0..1) opens its voices' filters, `lift` (0..1)
     * brings in its voices that start `from` a lift, `dry` (true or false) overrides the record's. It swells in, and
     * sinks under a pause. Returns `{set(changes), stop(fade?), playing}`: `set` takes any of `at`, `volume`, `pitch`,
     * `open`, `lift` and `muffle`, and glides there; `stop` lets it die away over the record's `fade`.
     */
    holdSound(hum, { at = null, volume = 1, pitch = 1, open = 0, lift = 0, muffle = null, dry = null } = {}) {
        const record = this.#hum(hum), h = { record, dry: dry ?? record.dry, state: { at: at ? [at[0], at[1]] : null, volume, pitch, open, lift, muffle }, handle: null, sent: null };
        this.#held.add(h);
        this.#hold(h, record.swell);
        const system = this;
        return {
            set(changes = {}) {
                if (!system.#held.has(h)) return this;
                const { at: where, ...rest } = changes;
                if (where !== undefined) h.state.at = where ? [where[0], where[1]] : null;
                Object.assign(h.state, rest);
                system.#hold(h, record.glide);
                return this;
            },
            stop(fade = record.fade) { if (!system.#held.delete(h)) return; h.handle?.stop(fade); h.handle = null; },
            get playing() { return system.#held.has(h); }
        };
    }
    /** How many hums are held. */
    get held() { return this.#held.size; }
    /** Hears a held hum from the listener now and hands what changed to its voice on the backend (made the first time). */
    #hold(h, glide) {
        const { record, state } = h;
        let gain = record.volume * state.volume * (this.#paused ? 0 : 1), pan = 0, cutoff = OPEN_CUTOFF;
        if (state.at) { const heard = hearAt(state.at, this.#listener, { reach: record.reach, muffle: state.muffle ?? this.#hearing?.(state.at) ?? 0 }); gain *= heard.gain; pan = heard.pan; cutoff = heard.cutoff; }
        else if (state.muffle) cutoff = hearAt(this.#listener, this.#listener, { muffle: state.muffle }).cutoff;
        const want = { level: gain, pan, cutoff, pitch: record.root * state.pitch, open: Math.min(1, Math.max(0, state.open)), lift: Math.min(1, Math.max(0, state.lift)) };
        if (!h.handle) { h.handle = this.#backend.hold?.(record, { channel: record.channel, dry: h.dry, ...want, swell: glide }) ?? null; h.sent = want; return; }
        // (only what moved: a hum held still, heard from a listener standing still, costs nothing)
        const was = h.sent, moved = Math.abs(want.level - was.level) > .002 || Math.abs(want.pan - was.pan) > .01 || Math.abs(want.cutoff - was.cutoff) > 20
            || Math.abs(want.pitch - was.pitch) > .05 || Math.abs(want.open - was.open) > .01 || Math.abs(want.lift - was.lift) > .01;
        if (!moved) return;
        h.handle.set(want, glide); h.sent = want;
    }

    /**
     * The music: `{track, level, cutoff?, bpm?, beat0?}` (a file the backend's loader knows), or null for none. The
     * same track again glides to the new level and brightness; another fades the old one out and itself in. A track
     * kept silent for a few seconds is stopped.
     */
    music(spec) {
        const now = this.#backend.now();
        if (!spec || !spec.track) {
            if (this.#music) this.#music.spec = { ...this.#music.spec, level: 0 };
            this.#applyMusic(now);
            return this;
        }
        if (!this.#music || this.#music.spec.track !== spec.track) {
            if (this.#music) { this.#music.handle.setLevel(0, MUSIC_FADE / 3); this.#fading.push({ handle: this.#music.handle, until: now + MUSIC_FADE * 2 }); }
            this.#music = { spec, handle: this.#backend.music(spec.track), quiet_since: now, level: 0, cutoff: null };
        }
        this.#music.spec = { cutoff: OPEN_CUTOFF, ...spec };
        this.#applyMusic(now);
        return this;
    }
    #applyMusic(now) {
        const m = this.#music; if (!m) return;
        const level = (m.spec.level ?? 0) * (this.#paused ? PAUSED_MUSIC : 1), cutoff = m.spec.cutoff ?? OPEN_CUTOFF;
        if (Math.abs(level - m.level) > .002) { m.handle.setLevel(level, level > m.level ? .6 : .8); m.level = level; }
        if (m.cutoff === null || Math.abs(cutoff - m.cutoff) > 20) { m.handle.setCutoff(cutoff, m.cutoff === null ? 0 : .35); m.cutoff = cutoff; }
        if (level > .002) m.quiet_since = now;
    }
    /** The track playing now: `{track, level, cutoff, bpm}`, or null. */
    get playing() { const m = this.#music; return m && m.level > .002 ? { track: m.spec.track, level: m.level, cutoff: m.cutoff, bpm: m.spec.bpm ?? null } : null; }
    /** Beats played of the track playing, counted from where it actually is in its loop (lights keep time with it), or null. */
    musicBeat() {
        const m = this.#music, bpm = m?.spec.bpm; if (!bpm || m.level < .002) return null;
        const at = m.handle.position?.(); if (at === null || at === undefined) return null;
        const { elapsed, duration } = at, loops = duration ? Math.floor(elapsed / duration) : 0, per_loop = duration ? Math.round(duration * bpm / 60) : 0;
        return loops * per_loop + ((elapsed - loops * (duration || 0)) - (m.spec.beat0 ?? 0)) * bpm / 60;
    }

    /** Every frame, paused or not (the Lobby calls it): rings out finished voices, lets the music back up after dialogue, sinks it under a pause, stops silent tracks. */
    updateState({ paused = false } = {}) {
        const now = this.#backend.now();
        if (this.#dialogue.length && this.#dialogue.some(end => end <= now)) { this.#dialogue = this.#dialogue.filter(end => end > now); this.#updateDuck(); }
        if (paused !== this.#paused) { this.#paused = paused; this.#applyMusic(now); for (const h of this.#held) this.#hold(h, .1); }
        else for (const h of this.#held) if (h.state.at) this.#hold(h, .05);   // (the listener moves: placed hums are heard again)
        const m = this.#music;
        if (m && m.level <= .002 && now - m.quiet_since > MUSIC_KEEP) { m.handle.stop(0); this.#music = null; }
        this.#fading = this.#fading.filter(f => { if (f.until > now) return true; f.handle.stop(0); return false; });
        if (this.#voices.size > 256) for (const [key, ends] of this.#voices) if (!ends.some(end => end > now)) this.#voices.delete(key);
        return this;
    }
    /** What it has done: sounds played, refused by their voice cap, and asked for by a name nobody knows. */
    getStatistics() { return { ...this.#stats, ...(this.#backend.getStatistics?.() ?? {}) }; }
    dispose() { for (const h of this.#held) h.handle?.stop(0); this.#held.clear(); this.#music?.handle.stop(0); for (const f of this.#fading) f.handle.stop(0); this.#music = null; this.#fading = []; this.#backend.dispose?.(); }
}
