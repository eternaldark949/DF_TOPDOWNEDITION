// ===== LV0 BASEMENT =====
// Synchronous CPU timings. Each engine owns its samples and its stack of nested operations.
export class frameProfiler {
    #now;
    #options = { enabled: false, sample_every: 1, history_frames: 120, operations: {} };
    #frames = [];
    #number = 0;
    #default_on = true;
    #until_sample = 0;
    #current = null;
    #parent = null;

    constructor(options = {}, now = () => performance.now()) {
        this.#now = now;
        this.configure(options);
    }

    get enabled() { return this.#options.enabled; }
    get recording() { return this.#current !== null; }

    configure(options) {
        if (this.recording) throw new Error('Configure profiling between frames');
        const next = { ...this.#options, ...options };
        for (const key of Object.keys(options)) {
            if (!Object.hasOwn(this.#options, key)) throw new TypeError('Unknown profiler option: ' + key);
        }
        if (typeof next.enabled !== 'boolean') throw new TypeError('enabled must be boolean');
        for (const key of ['sample_every', 'history_frames']) {
            if (!Number.isSafeInteger(next[key]) || next[key] < 1) throw new RangeError(key + ' must be a positive integer');
        }
        const rules = next.operations;
        if (!rules || typeof rules !== 'object' || Array.isArray(rules)) throw new TypeError('Expected operation switches');
        for (const [key, value] of Object.entries(rules)) {
            if (!/^(?:[^.*]+\.)*(?:[^.*]+|\*)$/.test(key) || typeof value !== 'boolean') throw new TypeError('Invalid operation switch: ' + key);
        }
        this.#options = { ...next, operations: { ...rules } };
        this.#frames = this.#frames.slice(-next.history_frames);
        this.#until_sample = 0;
        this.#default_on = rules["*"] ?? Object.keys(rules).length === 0;
    }

    #selected(name) {
        const rules = this.#options.operations;
        if (Object.hasOwn(rules, name)) return rules[name];
        for (let i = name.lastIndexOf('.'); i > 0; i = name.lastIndexOf('.', i - 1)) {
            const group = name.slice(0, i) + '.*';
            if (Object.hasOwn(rules, group)) return rules[group];
        }
        return this.#default_on;
    }

    // A failed frame is discarded. The next frame always starts with an empty stack.
    frame(run) {
        if (this.recording) throw new Error('Profiler frames cannot nest');
        if (!this.enabled) return run();
        this.#number++;
        if (this.#until_sample > 0) { this.#until_sample--; return run(); }
        this.#until_sample = this.#options.sample_every - 1;
        const start = this.#now(), operations = Object.create(null);
        this.#current = operations;
        try {
            const result = run();
            const duration_ms = this.#now() - start;
            for (const row of Object.values(operations)) {
                row.average_ms = row.total_ms / row.count;
                row.frame_percent = duration_ms ? 100 * row.self_ms / duration_ms : 0;
            }
            this.#frames.push({ frame: this.#number, duration_ms, operations });
            if (this.#frames.length > this.#options.history_frames) this.#frames.shift();
            return result;
        } finally {
            this.#current = null;
        }
    }

    measure(name, run) {
        if (!this.recording || !this.#selected(name)) return run();
        const parent = this.#parent, span = { children_ms: 0 };
        this.#parent = span;
        const start = this.#now();
        try { return run(); }
        finally {
            const elapsed = this.#now() - start;
            this.#parent = parent;
            if (parent) parent.children_ms += elapsed;
            const row = this.#current[name] ??= { count: 0, total_ms: 0, self_ms: 0, peak_ms: 0 };
            row.count++;
            row.total_ms += elapsed;
            row.self_ms += elapsed - span.children_ms;
            row.peak_ms = Math.max(row.peak_ms, elapsed);
        }
    }

    // The display reads a small aggregate without copying the entire history or
    // adding nested work twice. An absent operation costs zero for that sample.
    summary(limit = 30, after = 0) {
        if (!Number.isSafeInteger(limit) || limit < 1) throw new RangeError('Expected a positive sample limit');
        const totals = new Map();
        let count = 0, duration = 0;
        for (let i = this.#frames.length - 1; i >= 0 && count < limit; i--) {
            const sample = this.#frames[i];
            if (sample.frame <= after) break;
            count++;
            duration += sample.duration_ms;
            for (const [name, row] of Object.entries(sample.operations)) {
                totals.set(name, (totals.get(name) ?? 0) + row.self_ms);
            }
        }
        const rows = Array.from(totals, ([name, ms]) => ({ name, self_ms: ms / count }));
        rows.sort((a, b) => b.self_ms - a.self_ms);
        return { count, duration_ms: count ? duration / count : 0, rows, frame: this.#number };
    }

    history() { return structuredClone(this.#frames); }
    clear() { this.#frames.length = 0; }
}
