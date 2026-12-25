// ===== LV0 BASEMENT =====
// Deterministic, nested timings with no real waits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { frameProfiler } from '../index.mjs';

test('self time excludes nested samples and repeated calls aggregate', () => {
    let time = 0;
    const p = new frameProfiler({ enabled: true }, () => time);
    p.frame(() => p.measure('outer', () => {
        time += 3;
        p.measure('inner', () => time += 2);
        p.measure('inner', () => time += 5);
    }));
    const [frame] = p.history();
    assert.equal(frame.duration_ms, 10);
    assert.equal(frame.operations.outer.self_ms, 3);
    assert.deepEqual(frame.operations.inner, { count: 2, total_ms: 7, self_ms: 7, peak_ms: 5, average_ms: 3.5, frame_percent: 70 });
    frame.operations.inner.count = 0;
    assert.equal(p.history()[0].operations.inner.count, 2);
});

test('disabled and skipped frames run without reading the clock, filters use most specific switch', () => {
    let calls = 0;
    const p = new frameProfiler({}, () => calls++);
    const run = () => p.frame(() => {
        for (const name of ['a.b.c', 'a.b.d', 'a.c', 'b']) p.measure(name, () => {});
        return 12;
    });
    assert.equal(run(), 12);
    assert.equal(calls, 0);
    p.configure({ enabled: true, sample_every: 2, history_frames: 2, operations: { 'a.*': true, 'a.b.*': false, 'a.b.c': true } });
    run();
    const before = calls;
    assert.equal(run(), 12);
    assert.equal(calls, before);
    run(); run(); run();
    assert.deepEqual(p.history().map(f => f.frame), [3, 5]);
    assert.deepEqual(Object.keys(p.history()[0].operations), ['a.b.c', 'a.c']);
    assert.throws(() => p.configure({ sample_every: 0 }));
    assert.throws(() => p.configure({ operations: { bad: 1 } }));
    p.clear();
    assert.deepEqual(p.history(), []);
});

test('failed frames propagate errors without leaking scopes', () => {
    const p = new frameProfiler({ enabled: true });
    assert.throws(() => p.frame(() => p.measure('broken', () => { throw Error('failure'); })), /failure/);
    assert.equal(p.recording, false);
    p.frame(() => p.measure('ok', () => {}));
    assert.equal(p.history().length, 1);
    assert.equal(p.history()[0].operations.ok.count, 1);
});

test('HUD summary ranks self time across frames, including absent operations', () => {
    let t = 0;
    const p = new frameProfiler({ enabled: true }, () => t);
    p.frame(() => p.measure('outer', () => {
        t++;
        p.measure('inner', () => t += 6);
    }));
    p.frame(() => p.measure('outer', () => t += 3));
    assert.deepEqual(p.summary(), { count: 2, frame: 2, duration_ms: 5,
        rows: [{ name: 'inner', self_ms: 3, calls: .5 }, { name: 'outer', self_ms: 2, calls: 1 }] });
    assert.deepEqual(p.summary(1), p.summary(30, 1));
    assert.equal(p.summary(30, 2).count, 0);
    assert.throws(() => p.summary(0), RangeError);
});

test('adjacent phases share boundaries, exclude measured children and retain filtered time in the parent', () => {
    let t = 0;
    const p = new frameProfiler({ enabled: true, operations: { '*': true, 'draw.hidden': false } }, () => t);
    p.frame(() => p.measure('draw', () => p.phases(phase => {
        t++;
        phase('draw.fill');
        t += 2;
        p.measure('child', () => t += 3);
        phase('draw.hidden');
        t += 5;
        phase('draw.fill');
        t += 7;
        phase(null);
        t++;
        phase('draw.end');
        t += 4;
    })));
    const { operations, duration_ms } = p.history()[0];
    assert.equal(duration_ms, 23);
    assert.equal(operations.draw.self_ms, 7);
    assert.equal(operations['draw.fill'].count, 2);
    assert.equal(operations['draw.fill'].total_ms, 12);
    assert.equal(operations['draw.fill'].self_ms, 9);
    assert.equal(operations['draw.end'].self_ms, 4);
    assert.equal(operations['draw.hidden'], undefined);
    assert.equal(operations.child.self_ms, 3);
    assert.throws(() => p.frame(() => p.phases(phase => { phase('bad'); throw Error('failure'); })), /failure/);
    p.frame(() => p.measure('ok', () => t++));
    assert.equal(p.history().at(-1).operations.ok.self_ms, 1);
    assert.equal(p.phases(phase => phase), null);
});
