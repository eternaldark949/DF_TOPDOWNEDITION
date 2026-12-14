// Compare built previews with the same street population and number of simulation ticks.
// node tools/bench-physics.mjs [baseline.html] ["DFAB Preview.html"]
// Run without other benchmarks. This times CPU simulation only, not display FPS.
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const files = process.argv.slice(2);
if (!files.length) files.push('DFAB Preview.html');
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
try {
    for (const file of files) {
        const page = await browser.newPage({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
        await page.addInitScript(() => {
            // Clothing is selected at spawn. Different looks can add hundreds of constraints.
            let seed = 180;
            Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
        });
        await page.route('http://localhost/preview.html*', route => route.fulfill({ path: resolve(file), contentType: 'text/html' }));
        await page.goto('http://localhost/preview.html?nomenu#sdc');
        await page.waitForFunction(() => window.preview?.running && preview.active_level?.level_id === 'sdc', null, { timeout: 90000 });
        const { poses, ...result } = await page.evaluate(() => {
            const { physics, profiler } = preview.basement;
            preview.time.setTime({ time: '23:11' });
            preview.time.setSpeed(0);
            // One synchronous task keeps scheduled frames out of the timed interval.
            const warmup = 60, ticks = 180;
            const step = () => { if (!preview.updateState()) throw new Error('Simulation stopped'); };
            if (physics.simulation_tick > warmup) throw new Error('Missed warmup window');
            while (physics.simulation_tick < warmup) step();
            profiler.configure({ enabled: true, history_frames: ticks });
            const before = physics.getStatistics();
            for (let i = 0; i < ticks; i++) profiler.frame(step);
            const after = physics.getStatistics(), frames = profiler.history();
            const perTick = key => (after[key] - before[key]) / ticks;
            const times = frames.map(f => f.operations['physics.step'].total_ms).sort((a, b) => a - b);
            const passes = frames.reduce((sum, f) => sum + f.operations['physics.collisions'].count, 0);
            const state = physics.savePhysicsState(), cloths = state.particles.cloths;
            const vertices = new Set(cloths.flatMap(c => c.bodies));
            const poses = state.bodies.filter(r => !vertices.has(r.body_id))
                .map(r => [r.body_id, r.position, r.rotation, r.linear_velocity, r.angular_velocity]);
            return {
                ticks, bodies: after.bodies, constraints: after.constraints, cloths: cloths.length,
                resting_cloths: cloths.filter(c => c.resting).length, poses,
                physics_mean_ms: times.reduce((a, b) => a + b, 0) / ticks,
                physics_median_ms: (times[ticks / 2 - 1] + times[ticks / 2]) / 2,
                physics_p95_ms: times[Math.ceil(.95 * ticks) - 1],
                collision_mean_ms: frames.reduce((sum, f) => sum + f.operations['physics.collisions'].total_ms, 0) / ticks,
                candidate_pairs_per_tick: perTick('candidate_pairs'), narrow_checks_per_tick: perTick('narrow_checks'),
                collision_passes_per_tick: passes / ticks, syncs_per_tick: perTick('spatial_sync_requests'),
                bounds_per_tick: perTick('bounds_calculations'), pair_builds_per_tick: perTick('broadphase_builds')
            };
        });
        const non_cloth_pose_hash = createHash('sha256').update(JSON.stringify(poses)).digest('hex');
        console.log(JSON.stringify({ file, ...result, non_cloth_pose_hash }, null, 2));
        await page.close();
    }
} finally { await browser.close(); }
