// ===== LV1 LOBBY =====
// The clock's catch-up: a slow frame owes many steps, and the step budget stops it paying them all.
import test from 'node:test';
import assert from 'node:assert/strict';
import { levelLobby } from '../level-lobby.mjs';

const busy = ms => { const end = performance.now() + ms; while (performance.now() < end); };
const frameAfter = (lobby, ms) => { busy(ms); lobby.runEngine(); return lobby.steps_taken; };

test('a frame stops stepping once its steps have taken the step budget, and drops the backlog', t => {
    // A fake clock, so the budget is measured in the test's own milliseconds and not the machine's speed.
    let now = 1000;
    t.mock.method(performance, 'now', () => now);
    let stepped = 0;
    const lobby = new levelLobby({ STEP_MS: 1000 / 60, MAX_FRAME_MS: 100, MAX_STEPS: 6, STEP_BUDGET_MS: 5, GAME_SPEED: 1 })
        .plugIn({ simulateStep: () => { stepped++; now += 3; }, scheduleNextFrame: () => {} });
    lobby.runEngine();                       // the first frame only starts the clock
    now += 130;
    lobby.runEngine();                       // 130 ms (clamped to 100) owes 5 steps; 3 ms each, the 5 ms budget pays 2
    assert.equal(lobby.steps_taken, 2); assert.equal(stepped, 2);
    assert.ok(lobby.accumulator < lobby.step_ms, 'the rest of the backlog is dropped, not carried into the next frame');
});

test('without a step budget a slow frame catches up to MAX_STEPS', () => {
    const lobby = new levelLobby({ STEP_MS: 1000 / 60, MAX_FRAME_MS: 250, MAX_STEPS: 6, STEP_BUDGET_MS: 0, GAME_SPEED: 1 })
        .plugIn({ simulateStep: () => busy(3), scheduleNextFrame: () => {} });
    lobby.runEngine();
    assert.equal(frameAfter(lobby, 130), 6);   // 130 ms owes 7 steps: MAX_STEPS pays 6
});

test('a frame always takes at least one step it owes, however slow the step', () => {
    const lobby = new levelLobby({ STEP_MS: 1000 / 60, MAX_FRAME_MS: 100, MAX_STEPS: 6, STEP_BUDGET_MS: 1, GAME_SPEED: 1 })
        .plugIn({ simulateStep: () => busy(4), scheduleNextFrame: () => {} });
    lobby.runEngine();
    assert.equal(frameAfter(lobby, 40), 1);
});
