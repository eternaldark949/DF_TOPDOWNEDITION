// ===== LV0 BASEMENT =====
// THE WEB AUDIO BACKEND: plays the audio system's sounds on a page, after classic's sound kit and sound system.
//
//   master ── limiter ── speakers
//     ├── dialogue ┐
//     ├── music    ├── each channel: a wet input (its send feeds the reverb) and a dry one (beside the ear)
//     ├── sfx      ┘
//     └── reverb  (two convolvers: a new room fades in as the old one fades out)
//
// A sound's steps become oscillators and noise bursts through gain envelopes, and files decoded once through the
// loader it is handed; each voice goes through its own lowpass (the muffle) and panner into its channel.

import { humVoiceLevel } from './records.mjs';

const NOISE_SECONDS = 3;
/** How much of each channel's wet input reaches the reverb. */
const SENDS = { dialogue: .6, music: .5, sfx: 1 };

export class webAudioBackend {
    id = 'webaudio';
    #ctx = null; #load; #latency; #master; #limiter; #channels = {}; #reverb; #noise = null; #loops = null; #files = new Map(); #levels = {}; #room = null; #stats = { voices: 0, peak: 0 };

    /** `load(name)` gives a file's bytes (an ArrayBuffer, or a Promise of one) or null; `latency` is the context's latencyHint. */
    constructor({ load = null, latency = 'balanced', context = null } = {}) { this.#load = load; this.#latency = latency; if (context) this.#open(context); }
    /** The AudioContext, opened on first use (a browser starts it suspended until a gesture: `wake`). */
    get context() { return this.#ctx ?? this.#open(); }
    #open(given = null) {
        if (this.#ctx) return this.#ctx;
        const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
        if (!given && !Context) throw new Error('This page has no Web Audio');
        let ctx = given;
        if (!ctx) { try { ctx = new Context({ latencyHint: this.#latency }); } catch { ctx = new Context(); } }
        this.#ctx = ctx;
        this.#master = ctx.createGain(); this.#master.gain.value = this.#levels.master ?? 1;
        // A stack of loud sounds would sum past full scale and clip: a soft clip before the speakers, a straight line up
        // to .8 bending into full scale. (Classic used a compressor at -1 dB; the browser's compressor holds back the
        // start of every short sound by about 5 dB, so shots and steps came out dull. The curve touches nothing below .8.)
        const L = this.#limiter = ctx.createWaveShaper(), n = 4097, curve = new Float32Array(n), knee = .8;
        for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1, a = Math.abs(x); curve[i] = Math.sign(x) * (a <= knee ? a : knee + (1 - knee) * Math.tanh((a - knee) / (1 - knee))); }
        L.curve = curve; L.oversample = '2x';
        this.#master.connect(L); L.connect(ctx.destination);
        this.#reverb = new roomReverb(ctx, this.#master);
        for (const [name, send] of Object.entries(SENDS)) {
            const level = this.#levels[name] ?? 1, bus = gainNode(ctx, level, this.#master);
            const wet = gainNode(ctx, 1, bus), dry = gainNode(ctx, 1, bus), sent = gainNode(ctx, level * send, this.#reverb.input);
            wet.connect(sent);
            this.#channels[name] = { bus, wet, dry, sent, send };
        }
        if (this.#room) this.#reverb.setRoom(this.#room, 0);
        return ctx;
    }
    now() { return this.#ctx ? this.#ctx.currentTime : 0; }
    wake() { const ctx = this.context; if (ctx.state !== 'running' && !globalThis.document?.hidden) ctx.resume?.(); }
    suspend() { this.#ctx?.suspend?.(); }

    setLevel(name, value, glide = .05) {
        this.#levels[name] = value;
        if (!this.#ctx) return;
        const t = this.#ctx.currentTime, set = (param, v) => glide > 0 ? param.setTargetAtTime(v, t, glide) : param.setValueAtTime(v, t);
        if (name === 'master') return set(this.#master.gain, value);
        const ch = this.#channels[name]; if (!ch) return;
        set(ch.bus.gain, value); set(ch.sent.gain, value * ch.send);
    }
    setRoom(reverb, fade = .35) { this.#room = reverb; if (this.#ctx) this.#reverb.setRoom(reverb, fade); }

    #noiseBuffers() {
        if (this.#noise) return this.#noise;
        const ctx = this.#ctx, sr = ctx.sampleRate, len = Math.floor(sr * NOISE_SECONDS);
        const [white, pink, brown] = [0, 1, 2].map(() => ctx.createBuffer(1, len, sr)), w = white.getChannelData(0), p = pink.getChannelData(0), b = brown.getChannelData(0);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
        for (let i = 0; i < len; i++) {
            const x = Math.random() * 2 - 1; w[i] = x;
            b0 = .99886 * b0 + x * .0555179; b1 = .99332 * b1 + x * .0750759; b2 = .969 * b2 + x * .153852;   // Paul Kellet's pink filter
            b3 = .8665 * b3 + x * .3104856; b4 = .55 * b4 + x * .5329522; b5 = -.7616 * b5 - x * .016898;
            p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * .5362) * .11; b6 = x * .115926;
            last = (last + .02 * x) / 1.02; b[i] = last * 3.5;                                                   // brown: leaky integrated white
        }
        return (this.#noise = { white, pink, brown });
    }
    /** The same noises made to go round without a seam: each one's end runs into its start. */
    #noiseLoops() {
        if (this.#loops) return this.#loops;
        const ctx = this.#ctx, sr = ctx.sampleRate, over = Math.floor(sr * .05);
        return (this.#loops = Object.fromEntries(Object.entries(this.#noiseBuffers()).map(([color, buffer]) => {
            const from = buffer.getChannelData(0), len = from.length - over, out = ctx.createBuffer(1, len, sr), to = out.getChannelData(0);
            to.set(from.subarray(0, len)); for (let i = 0; i < over; i++) { const u = i / over; to[i] = from[i] * Math.sqrt(u) + from[len + i] * Math.sqrt(1 - u); }
            return [color, out];
        })));
    }
    /** A file's decoded buffer (a Promise), decoded once. */
    file(name) {
        if (!this.#files.has(name)) this.#files.set(name, Promise.resolve(this.#load ? this.#load(name) : null)
            .then(bytes => bytes ? (bytes instanceof ArrayBuffer ? this.context.decodeAudioData(bytes.slice(0)) : bytes) : null)
            .catch(error => { console.warn(`The sound file ${name} did not load`, error); return null; }));
        return this.#files.get(name);
    }

    /** Plays a sound record (readSound) into its channel: `{channel, volume, pan, rate, cutoff, dry}`. Returns `{stop(fade)}`. */
    play(sound, { channel = sound.channel, volume = 1, pan = 0, rate = 1, cutoff = 18000, dry = false }) {
        const ctx = this.context, ch = this.#channels[channel] ?? this.#channels.sfx, t = ctx.currentTime, sources = [];
        let out = gainNode(ctx, volume, null), tail = out;
        if (cutoff < 17000) { const f = filterNode(ctx, ['lowpass', cutoff, .7]); tail.connect(f); tail = f; }
        if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); tail.connect(p); tail = p; }
        tail.connect(dry ? ch.dry : ch.wet);
        const noise = sound.steps.some(s => s.shape === 'noise') ? this.#noiseBuffers() : null;
        for (const step of sound.steps) {
            const at = t + step.at / rate;
            if (step.shape === 'file') {
                this.file(step.file).then(buffer => {
                    if (!buffer || out === null) return;
                    const s = ctx.createBufferSource(), g = gainNode(ctx, step.amp, out);
                    s.buffer = buffer; s.loop = step.loop; s.playbackRate.value = step.rate * rate; s.connect(g);
                    this.#count(s); s.start(Math.max(at, ctx.currentTime)); sources.push(s);
                });
                continue;
            }
            const g = ctx.createGain(), end = at + (step.attack + step.decay) / rate;
            g.connect(out);
            g.gain.setValueAtTime(.0001, at);
            g.gain.exponentialRampToValueAtTime(Math.max(.0002, step.amp), at + Math.max(.001, step.attack / rate));
            g.gain.exponentialRampToValueAtTime(.0001, end);
            let source;
            if (step.shape === 'tone') {
                source = ctx.createOscillator(); source.type = step.wave;
                source.frequency.setValueAtTime(step.from * rate, at);
                if (step.to !== undefined && step.glide > 0) source.frequency.exponentialRampToValueAtTime(step.to * rate, at + step.glide / rate);
                if (step.filter) { const f = filterNode(ctx, step.filter); source.connect(f); f.connect(g); } else source.connect(g);
                source.start(at); source.stop(end + .01);
            } else {
                source = ctx.createBufferSource(); source.buffer = noise[step.color]; source.playbackRate.value = step.rate * rate;
                const f = filterNode(ctx, step.filter);
                if (step.sweep) f.frequency.exponentialRampToValueAtTime(step.sweep[0], at + step.sweep[1] / rate);
                source.connect(f); f.connect(g);
                const length = end - at + .03;
                source.start(at, Math.random() * Math.max(0, NOISE_SECONDS - length), length);
            }
            this.#count(source); sources.push(source);
        }
        return { stop: (fade = 0) => {
            if (out === null) return;
            const now = ctx.currentTime;
            out.gain.cancelScheduledValues(now); out.gain.setTargetAtTime(0, now, Math.max(.005, fade / 3));
            for (const s of sources) { try { s.stop(now + fade + .05); } catch { /* already stopped */ } }
            out = null;
        } };
    }
    /**
     * Holds a hum record (readHum) in its channel until stopped: each voice an oscillator at its ratio of the pitch (or noise going round),
     * through its own filter and gain, the bank through the hum's filter, then the voice's level, muffle and pan.
     * `{channel, dry, level, pan, cutoff, pitch, open, lift, swell}`; returns `{set(values, glide), stop(fade)}`.
     */
    hold(hum, { channel = hum.channel, dry = hum.dry, level = 1, pan = 0, cutoff = 18000, pitch = hum.root, open = 0, lift = 0, swell = hum.swell }) {
        const ctx = this.context, ch = this.#channels[channel] ?? this.#channels.sfx, t = ctx.currentTime;
        const out = gainNode(ctx, 0, null), muffle = filterNode(ctx, ['lowpass', cutoff, .7]);
        let tail = muffle; out.connect(muffle);
        const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
        if (panner) { panner.pan.value = Math.max(-1, Math.min(1, pan)); tail.connect(panner); tail = panner; }
        tail.connect(dry ? ch.dry : ch.wet);
        const bank = hum.filter ? filterNode(ctx, hum.filter) : null; if (bank) bank.connect(out);
        const into = bank ?? out, sources = [];
        const voices = hum.voices.map(v => {
            const noise = v.wave === 'white' || v.wave === 'pink' || v.wave === 'brown', o = noise ? ctx.createBufferSource() : ctx.createOscillator(), g = gainNode(ctx, humVoiceLevel(v, lift), null);
            if (noise) { o.buffer = this.#noiseLoops()[v.wave]; o.loop = true; } else o.type = v.wave;
            const speed = noise ? o.playbackRate : o.frequency, per = noise ? v.ratio / hum.root : v.ratio; speed.value = pitch * per; if (o.detune) o.detune.value = v.detune;
            let f = null;
            if (v.filter) { f = filterNode(ctx, v.filter); f.frequency.value = v.filter[1] + v.open * open; o.connect(f); f.connect(g); } else o.connect(g);
            let shake = null;
            if (v.judder) {
                const [rate, depth] = v.judder, gate = gainNode(ctx, 1 - depth / 2, into), swing = gainNode(ctx, depth / 2, gate.gain);
                shake = ctx.createOscillator(); shake.type = 'triangle'; shake.frequency.value = rate * pitch / hum.root; shake.connect(swing); shake.start(t); sources.push(shake); g.connect(gate);
            } else g.connect(into);
            if (v.wobble && o.detune) { const lfo = ctx.createOscillator(), depth = gainNode(ctx, v.wobble[1], o.detune); lfo.frequency.value = v.wobble[0]; lfo.connect(depth); lfo.start(t); sources.push(lfo); }
            if (noise) o.start(t, Math.random() * 2); else o.start(t);
            sources.push(o); this.#count(o);
            return { v, g, f, speed, per, shake };
        });
        const glideTo = (param, value, glide) => { const now = ctx.currentTime; param.cancelScheduledValues(now); param.setValueAtTime(param.value, now); glide > 0 ? param.setTargetAtTime(value, now, glide / 3) : param.setValueAtTime(value, now); };
        glideTo(out.gain, level, swell);
        let live = true;
        return {
            set: ({ level: l, pan: p, cutoff: c, pitch: hz, open: op, lift: li }, glide = hum.glide) => {
                if (!live) return;
                if (l !== undefined) glideTo(out.gain, l, glide);
                if (c !== undefined) glideTo(muffle.frequency, c, glide);
                if (p !== undefined && panner) glideTo(panner.pan, Math.max(-1, Math.min(1, p)), glide);
                for (const { v, g, f, speed, per, shake } of voices) {
                    if (hz !== undefined) { glideTo(speed, hz * per, glide); if (shake) glideTo(shake.frequency, v.judder[0] * hz / hum.root, glide); }
                    if (li !== undefined && v.from !== null) glideTo(g.gain, humVoiceLevel(v, li), glide);
                    if (op !== undefined && f && v.open) glideTo(f.frequency, v.filter[1] + v.open * op, glide);
                }
            },
            stop: (fade = hum.fade) => {
                if (!live) return; live = false;
                const now = ctx.currentTime;
                out.gain.cancelScheduledValues(now); out.gain.setValueAtTime(out.gain.value, now); out.gain.setTargetAtTime(0, now, Math.max(.005, fade / 3));
                for (const s of sources) { try { s.stop(now + fade * 2 + .05); } catch { /* already stopped */ } }
            }
        };
    }
    #count(source) {
        const S = this.#stats; S.voices++; if (S.voices > S.peak) S.peak = S.voices;
        source.addEventListener?.('ended', () => { S.voices--; }, { once: true });
    }

    /** A looped track in the music channel, in the room (it takes the reverb), through its own lowpass: `{setLevel, setCutoff, position, stop}`. */
    music(track) {
        const ctx = this.context, f = filterNode(ctx, ['lowpass', 18000, .5]), g = gainNode(ctx, 0, this.#channels.music.wet);
        f.connect(g);
        const state = { source: null, started: 0, duration: 0, stopped: false };
        this.file(track).then(buffer => {
            if (!buffer || state.stopped) return;
            const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.connect(f); s.start();
            Object.assign(state, { source: s, started: ctx.currentTime, duration: buffer.duration });
        });
        const glideTo = (param, v, glide) => { const t = ctx.currentTime; param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); glide > 0 ? param.setTargetAtTime(v, t, glide) : param.setValueAtTime(v, t); };
        return {
            setLevel: (v, glide) => glideTo(g.gain, v, glide),
            setCutoff: (hz, glide) => glideTo(f.frequency, hz, glide),
            /** Seconds played and the track's length, counted from what is coming out of the speakers now; null before it starts or while sound is held. */
            position: () => {
                if (!state.source || ctx.state !== 'running') return null;
                const elapsed = ctx.currentTime - state.started - (ctx.outputLatency || ctx.baseLatency || 0);
                return elapsed < 0 ? null : { elapsed, duration: state.duration };
            },
            stop: () => { state.stopped = true; try { state.source?.stop(); } catch { /* already stopped */ } g.disconnect(); }
        };
    }
    getStatistics() { return { voices: this.#stats.voices, peak_voices: this.#stats.peak, state: this.#ctx?.state ?? 'closed' }; }
    dispose() { this.#ctx?.close?.(); this.#ctx = null; }
}

function gainNode(ctx, level, dest) { const g = ctx.createGain(); g.gain.value = level; if (dest) g.connect(dest); return g; }
function filterNode(ctx, [type, freq, Q, gain]) {
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    if (Q !== undefined) f.Q.value = Q;
    if (gain !== undefined) f.gain.value = gain;
    return f;
}

/** The reverb: a room's tail made on the spot from its record (decaying noise whose highs fade toward `damp`), in two convolvers, so a new room fades in while the old one fades out; echoes off a far wall ring in it too. */
class roomReverb {
    #ctx; #slots; #live = 0; #key = null; #impulses = new Map();
    constructor(ctx, dest) {
        this.#ctx = ctx;
        this.input = ctx.createGain();
        this.#slots = [0, 1].map(() => {
            const delay = ctx.createDelay(2), conv = ctx.createConvolver(), g = gainNode(ctx, 0, dest);
            this.input.connect(delay); delay.connect(conv); conv.connect(g);
            const echo = ctx.createDelay(4), damp = filterNode(ctx, ['lowpass', 6000]), fb = gainNode(ctx, 0, null), level = gainNode(ctx, 0, null);
            this.input.connect(echo); echo.connect(damp); damp.connect(fb); fb.connect(echo); damp.connect(level); level.connect(g); level.connect(delay);
            return { delay, conv, g, echo, damp, fb, level, key: null };
        });
    }
    setRoom(room, fade) {
        const key = room ? JSON.stringify(room) : 'none';
        if (key === this.#key) return;
        this.#key = key;
        const ctx = this.#ctx, now = ctx.currentTime, tc = Math.max(.001, fade);
        this.#slots[this.#live].g.gain.setTargetAtTime(0, now, tc);
        if (!room || !(room.wet > 0)) return;
        this.#live ^= 1;
        const s = this.#slots[this.#live], on = room.echo > 0;
        if (s.key !== key) {
            s.conv.buffer = this.#impulse(room); s.key = key;
            s.delay.delayTime.setValueAtTime(Math.min(2, room.predelay / 1000), now);
            s.echo.delayTime.setValueAtTime(on ? room.echo : .01, now);
            s.damp.frequency.setValueAtTime(room.damp, now);
            s.fb.gain.setValueAtTime(on ? room.feedback : 0, now);
            s.level.gain.setValueAtTime(on ? room.echo_level / Math.max(.01, room.wet) : 0, now);   // (g carries `wet`: undo it, so echo_level is its own)
        }
        s.g.gain.cancelScheduledValues(now); s.g.gain.setValueAtTime(s.g.gain.value, now); s.g.gain.setTargetAtTime(room.wet, now, tc);
    }
    /** Stereo noise dying away over `decay` s (60 dB), its brightness closing from full to `damp` Hz, at unit energy. */
    #impulse({ decay, damp }) {
        const key = `${decay}|${damp}`;
        if (this.#impulses.has(key)) return this.#impulses.get(key);
        const ctx = this.#ctx, sr = ctx.sampleRate, len = Math.max(1, Math.floor(sr * Math.min(6, decay * 1.1))), buf = ctx.createBuffer(2, len, sr);
        const fall = Math.exp(-Math.log(1000) / (decay * sr)), fade_in = Math.floor(sr * .004);
        let seed = 0x2f6b ^ len;
        // mulberry32 in 32-bit integer maths: a doubles LCG repeats every few hundred samples, a buzz in every tail
        const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1; };
        let energy = 0;
        for (let c = 0; c < 2; c++) {
            const d = buf.getChannelData(c); let lp = 0, env = 1;
            for (let i0 = 0; i0 < len; i0 += 128) {
                const fc = 18000 * Math.pow(damp / 18000, i0 / len), a = 1 - Math.exp(-2 * Math.PI * fc / sr), i1 = Math.min(len, i0 + 128);
                for (let i = i0; i < i1; i++) { lp += (rnd() - lp) * a; d[i] = lp * env; env *= fall; }
            }
            for (let i = 0; i < fade_in && i < len; i++) d[i] *= i / fade_in;
            for (let i = 0; i < len; i++) energy += d[i] * d[i];
        }
        const norm = 1 / Math.sqrt(energy / 2 + 1e-9);   // a long hall and a small room sit at the same level for the same `wet`
        for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] *= norm; }
        this.#impulses.set(key, buf);
        return buf;
    }
}
