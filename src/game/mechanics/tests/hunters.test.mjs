// The hunters on the engine with the game's own data: night vision finds her in the dark where a ganger does not; a
// hunter dashes in and claws; Lilitu's duel lays sigils and fans ember bolts, sheds phases as she bleeds, brings two
// decoys that vanish, throws her with the Wing Gale; a stagger stops her and loses her wind-up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gameEngine } from '../../../engine/game-engine.mjs';
import { createEngineRegistry } from '../../../engine/directory/index.mjs';
import { gameLevel } from '../../../engine/lobby/runtime/game-level.mjs';
import { enemyForces } from '../enemies.mjs';
import { hazardField } from '../hazards.mjs';
import { meltShare, tellMarks } from '../tells.mjs';
import { catWhip, clawFlow, showTools, whipFlow } from '../cat-whip.mjs';
import { braidLash, lashFlow, showBraid } from '../braid-lash.mjs';

const read = name => JSON.parse(readFileSync(new URL(`../../data/libraries/${name}.json`, import.meta.url), 'utf8'));
async function arena(at = [200, 0], flame = () => false) {
    const registry = createEngineRegistry({ libraries: ['enemies', 'weapons', 'sounds', 'time', 'combat'].map(read) });
    const engine = new gameEngine({ asset_library: registry, time: registry.getResource('time:city_clock'), schedule_frame: null, ui: false });
    engine.registerLevel('arena', class extends gameLevel {}); await engine.loadLevel('arena'); engine.start();
    const her = engine.createEntity({ template: 'engine:character', position: at, data: { team: 'player', health: 1e5, max_health: 1e5 } }, { lifetime: 'session' });
    const hazards = hazardField({ engine, random: () => .5 });
    const forces = enemyForces({ engine, target: () => her, random: () => .5, hazards, flame });
    const told = [], shots = []; forces.on('hunter', ({ event }) => told.push(event)); forces.on('shot', s => shots.push(s));
    const run = (seconds, until = null) => { for (let i = 0; i < Math.round(seconds * 60); i++) { engine.updateState(); if (until?.()) return true; } return false; };
    return { engine, registry, her, forces, hazards, run, told, shots };
}

test('in the dark a hunter still picks her out, where a ganger does not', async () => {
    const { engine, her, forces, run } = await arena([200, 0]);
    her.set('hidden', true); her.set('visibility', .1);
    const ganger = forces.spawn('enemies:ganger', [0, 60], { rotation: 0 }), hunter = forces.spawn('enemies:hunter', [0, -60], { rotation: 0 });
    run(2);
    assert.equal(ganger.brain.state, 'idle');
    assert.equal(hunter.brain.state, 'alert');
    engine.dispose();
});

test('a hunter dashes across the room at her and claws up close', async () => {
    const { engine, her, forces, run, told } = await arena([330, 0]);
    const hunter = forces.spawn('enemies:hunter', [0, 0], { rotation: 0 });
    assert.ok(run(6, () => told.includes('dash')), told.join());
    assert.ok(Math.hypot(her.position[0] - hunter.entity.position[0], her.position[1] - hunter.entity.position[1]) < 120, 'it landed near her');
    // (it keeps its distance like a ganger: the claw is for when she comes close)
    const at = hunter.entity.position;
    engine.registerSystem('close', { beforePhysics() { engine.basement.physics.updateBody(her, { position: [at[0] + 40, at[1]] }); } });
    assert.ok(run(4, () => told.includes('claw')), told.join());
    assert.equal(hunter.brain.strike.kind, 'claw');
    assert.ok(!told.includes('tell'), 'one with no `tells` strikes at once, as classic did');
    assert.ok(her.get('health') < 1e5);
    engine.dispose();
});

test("a flit takes her through a hunter's claw, the Demoness's and Lilitu's whip: the blow is made and meets nothing", async () => {
    for (const [id, away, blow] of [['enemies:hunter', 40, 'claw'], ['enemies:lilitu', 50, 'claw'], ['enemies:lilitu', 95, 'whip']]) {
        const { engine, her, forces, run } = await arena([away, 0]);
        const blows = []; forces.on('hunter', e => { if (e.event === blow && 'landed' in e) blows.push(e.landed); });
        const cuts = []; engine.damage.on('hit', ({ target, kind }) => { if (target === her && kind === 'cut') cuts.push(kind); });
        const foe = forces.spawn(id, [0, 0], { rotation: 0 });
        engine.registerSystem('hold', { beforePhysics() { engine.basement.physics.updateBody(her, { position: [foe.entity.position[0] + away, foe.entity.position[1]] }); } });
        her.set('dodging', true);
        assert.ok(run(12, () => blows.length >= 2), `${id} made its ${blow}`);
        assert.deepEqual([blows.includes(true), cuts.length], [false, 0], `${id}'s ${blow} meets nothing mid-flit`);
        her.set('dodging', false); blows.length = 0;
        assert.ok(run(12, () => blows.includes(true)), `${id}'s ${blow} lands once the flit is over`);
        engine.dispose();
    }
});

test("Lilitu lays sigils and fans ember bolts, then sheds her grace as she bleeds and brings her mirror", async () => {
    const { engine, her, forces, hazards, run, told, shots } = await arena([300, 0]);
    const laid = []; hazards.on('laid', ({ hazard }) => laid.push(hazard.id));
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 });
    assert.ok(run(8, () => told.includes('bolts') && laid.includes('combat:sigil')), told.join());
    const fan = shots.filter(s => s.round.get('damage') === 12);
    assert.equal(fan.length, shots.length, 'she carries no gun: her bolts are all she fires');
    assert.ok(fan.length >= 3, 'a fan of three ember bolts');
    engine.damage.damage(lilitu.entity, { amount: 1100, grace: false });
    assert.ok(run(.2, () => told.includes('phase')) && lilitu.brain.phase === 2);
    let vanished = 0; forces.on('vanished', () => vanished++);
    assert.ok(run(4, () => told.includes('mirror')), told.join());
    const decoys = forces.list().filter(e => e.id === 'enemies:lilitu_mirror');
    assert.equal(decoys.length, 2);
    assert.ok(engine.damage.damage(decoys[0].entity, { amount: 1, kind: 'shot', grace: false }).killed, 'a decoy falls to one hit');
    run(10); assert.equal(vanished, 1, 'the other is gone when its time is up');
    engine.damage.damage(lilitu.entity, { amount: 1000, grace: false });
    assert.ok(run(3, () => laid.includes('combat:rite')) && lilitu.brain.phase === 3);
    engine.dispose();
});

test('the Wing Gale throws her back; a stagger stops Lilitu and loses her wind-up', async () => {
    const { engine, her, forces, run, told } = await arena([110, 0]);
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 });
    engine.damage.damage(lilitu.entity, { amount: 1100, grace: false });
    assert.ok(run(6, () => lilitu.brain.tell?.kind === 'gale'), told.join());
    lilitu.brain.stagger(1); assert.equal(lilitu.brain.tell, null);
    run(.9); assert.ok(!told.includes('gale'), 'nothing while staggered');
    engine.basement.physics.updateBody(her, { position: [110, 0] });
    assert.ok(run(10, () => told.includes('guard_broken')), told.join());
    // its wind is seen blowing out where it blew, inside its reach, and is soon gone
    const { gust } = lilitu.brain, D = lilitu.kind.duel, seen = age => tellMarks({ entity: lilitu.entity, tell: null, strike: null, dash: null, gust: { ...gust, age } }, lilitu.kind);
    assert.ok(gust.age < .05); const far = age => Math.max(...seen(age).flatMap(m => m.points).map(p => Math.hypot(...p)));
    assert.ok(far(.05) < far(.2) && far(.38) < D.gale_reach + 4, 'rolling out, no further than it reaches');
    for (const m of seen(.2)) for (const [x, y] of m.points) { const off = Math.atan2(y, x) - gust.angle; assert.ok(Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < D.gale_spread + .02, 'inside its cone'); }
    assert.deepEqual(seen(.5), []);
    engine.dispose();
});

test("every dash, claw and whip of Lilitu's is shown first, one at a time, and misses her if she steps out of its way", async () => {
    const { engine, her, forces, run, told } = await arena([95, 0]);
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 }), brain = lilitu.brain, T = lilitu.kind.tells, seen = [];
    forces.on('hunter', e => { if (e.event === 'tell') { assert.equal(brain.telegraph, null, 'no shot lined up over it'); seen.push({ kind: e.kind, t: engine.clock?.time ?? 0 }); } });
    const hold = at => engine.basement.physics.updateBody(her, { position: at });
    // held in reach: it lands where it was shown
    let still = true; engine.registerSystem('hold', { beforePhysics() { if (still) hold([lilitu.entity.position[0] + 95, lilitu.entity.position[1]]); } });
    assert.ok(run(8, () => brain.tell?.kind === 'whip'), told.join());
    let steps = 0; const health = her.get('health');
    assert.ok(run(1, () => { steps++; return brain.strike?.age < .05; }), 'it cracks');
    assert.ok(Math.abs(steps / 60 - T.whip) < .06, `after ${T.whip} s of warning (${steps / 60})`);
    assert.ok(her.get('health') < health, 'stood still, she is caught');
    assert.equal(brain.pose, 'whip_go');
    // she steps aside as the next winds up
    assert.ok(run(8, () => brain.tell?.kind === 'whip'), told.join());
    still = false; const [x, y] = lilitu.entity.position, a = brain.tell.angle; hold([x + Math.cos(a) * 95 - Math.sin(a) * 60, y + Math.sin(a) * 95 + Math.cos(a) * 60]);
    const before = her.get('health'); run(T.whip + .05);
    assert.equal(brain.strike.kind, 'whip'); assert.equal(her.get('health'), before, 'stepped aside, it misses');
    // across the room: the ring shows where she will be
    hold([lilitu.entity.position[0] + 330, lilitu.entity.position[1]]);
    assert.ok(run(8, () => brain.tell?.kind === 'dash'), told.join());
    const to = brain.tell.to; assert.ok(run(1, () => brain.dash?.age < .05));
    assert.ok(Math.hypot(lilitu.entity.position[0] - to[0], lilitu.entity.position[1] - to[1]) < 21, 'and she lands on it');
    engine.dispose();
});

test("the Demoness's braid is shown first, then sweeps right round her: round the side is no escape, close in or out of reach is", async () => {
    const { engine, her, forces, run, told, shots } = await arena([95, 0]);
    const demoness = forces.spawn('enemies:demoness', [0, 0], { rotation: 0 }), { brain, kind } = demoness, L = kind.lash, me = demoness.entity;
    let cuts = 0; forces.on('hunter', e => { if (e.event === 'whip' && e.landed) cuts++; });   // (a round she fired before it may still land)
    let away = 95, round = 0; const place = () => engine.basement.physics.updateBody(her, { position: [me.position[0] + Math.cos(round) * away, me.position[1] + Math.sin(round) * away] });
    engine.registerSystem('hold', { beforePhysics() { place(); } });
    const lash = then => { round = 0; away = 95; assert.ok(run(20, () => brain.tell?.kind === 'lash'), told.join()); then?.(); const before = cuts, fired = shots.length, at = me.position; let steps = 0;
        assert.ok(run(L.wind + .1, () => { steps++; return brain.lash?.kind === 'sweep'; })); assert.ok(Math.abs(steps / 60 - L.wind) < .05, `${L.wind} s of warning`);
        assert.ok(run(L.sweep + .1, () => brain.lash?.kind === 'rest')); const lost = cuts - before;
        steps = 0; assert.ok(run(L.rest + .1, () => { steps++; return !brain.lash; })); assert.ok(Math.abs(steps / 60 - L.rest) < .05, 'then open while it drags');
        assert.equal(shots.length, fired, 'and no shot in any of it'); assert.ok(Math.hypot(me.position[0] - at[0], me.position[1] - at[1]) < 3, 'nor a step'); assert.equal(brain.tell, null); return lost; };
    assert.equal(lash(), 1, 'stood still: cut once');
    assert.equal(lash(() => { round = 2; }), 1, 'round the side: cut all the same');
    assert.equal(lash(() => { away = L.inner - 6; }), 0, 'close in, only the braid goes over her');
    assert.equal(lash(() => { away = kind.whip.far + 25; }), 0, 'out of reach');
    assert.equal(lash(() => her.set('dodging', true)), 0, 'and a flit takes her through it'); her.set('dodging', false);
    assert.ok(told.filter(t => t === 'lash').length === 5 && !told.includes('phase'));
    away = 95; assert.ok(run(20, () => brain.tell?.kind === 'lash')); run(.1); brain.stagger(.5); assert.equal(brain.tell, null); assert.equal(brain.pose, null, 'a haymaker stops it');
    for (const id of ['lilitu', 'lilitu_mirror', 'hunter', 'hunter_alpha']) assert.ok(!forces.spawn(`enemies:${id}`, [900, 900]).kind.lash, `${id} has no braid to swing`);
    engine.dispose();
});

test("the lash runs through her: her body goes ahead of the blade, the braid trails her head, then swings past, back and to rest as hair does", async () => {
    const { engine, forces } = await arena([200, 0]), { entity, kind } = forces.spawn('enemies:demoness', [0, 0], { rotation: 0 }), L = kind.lash, far = kind.whip.far, step = 1 / 60;
    const ends = (a, b) => Math.abs(a - b) < 1e-9;
    assert.ok(ends(lashFlow('wind', 1).body, lashFlow('sweep', 0).body) && ends(lashFlow('sweep', 1).body, lashFlow('rest', 0).body), 'each part takes over where the last left her');
    assert.ok(lashFlow('wind', 1).body < 0 && lashFlow('sweep', 0).blade === 0 && ends(lashFlow('sweep', 1).blade, Math.PI * 2));
    for (let k = .1, was = 0; k < 1; k += .1) { const { body, blade } = lashFlow('sweep', k); assert.ok(body > blade - .5 && blade >= was, 'her body first, the blade after and never back'); was = blade; }
    for (const turn of [1, -1]) {
        const braid = braidLash(L, far), from = Math.PI, swung = []; let face = 0;
        const run = (part, share) => {
            const flow = lashFlow(part, share); face = turn * flow.body; const back = face + Math.PI, root = [Math.cos(back) * 8, Math.sin(back) * 8];
            braid.updateState(step, part === 'wind' ? { tell: { kind: 'lash', share, angle: 0, turn } } : { lash: { kind: part, share, angle: from + turn * flow.blade, turn } }, { body: [0, 0], root, back });
            for (const s of braid.steps()) for (const p of s.points) assert.ok(p.every(Number.isFinite));
            const [x, y] = braid.points.at(-1); return { out: Math.hypot(x, y), off: Math.atan2(Math.sin(Math.atan2(y, x) - back), Math.cos(Math.atan2(y, x) - back)) * turn, at: Math.atan2(y, x) };
        };
        const through = (part, seconds, seen) => { const n = Math.round(seconds * 60); for (let i = 1; i <= n; i++) seen(run(part, i / n), i / n); };
        braid.updateState(step, {}); assert.equal(braid.out, false); assert.deepEqual(braid.steps(), []);
        through('wind', L.wind, ({ out }, k) => { if (k === 1) assert.ok(out < L.length, 'coiled in close'); });
        through('sweep', L.sweep, ({ out, at }, k) => { if (k < .45) return; assert.ok(Math.abs(out - far) < 3, 'its blade out at its reach'); assert.ok(Math.abs(Math.sin((at - from - turn * lashFlow('sweep', k).blade) / 2)) < .03, 'where the blow is'); });
        through('rest', L.rest, ({ off, out }) => { swung.push(off); assert.ok(out < far + 12, 'never past the reach it was shown to have'); });
        const past = Math.max(...swung), back = Math.min(...swung.slice(swung.indexOf(past)));
        assert.ok(past > .6 && past < 2.2, `it carries on past her (${past.toFixed(2)}), not round to whoever she faces`);
        assert.ok(back < -.2, `swings back (${back.toFixed(2)})`); assert.ok(Math.abs(swung.at(-1)) < .15, 'and hangs behind her');
        braid.updateState(step, {}); assert.equal(braid.out, false);
    }
    showBraid(entity, true); assert.equal(entity.get('braid_out'), true); showBraid(entity, false); assert.equal(entity.get('braid_out'), false);
    engine.dispose();
});

test("her arms, shoulders and head have a clip for each part of the lash, either way round, as long as that part", () => {
    const { clips } = read('wardrobe').resources.hunter_tells, { lash } = read('enemies').resources.demoness, find = id => clips.find(c => c.clip_id === id);
    for (const [part, id] of [['wind', 'tell_lash'], ['sweep', 'tell_lash_sweep'], ['rest', 'tell_lash_rest']]) {
        const [r, l] = ['_r', '_l'].map(way => find(id + way)); assert.equal(r.duration, lash[part], id); assert.equal(l.duration, lash[part], id);
        const track = (c, joint) => c.tracks.find(t => t.joint === joint && t.channel === 'rotation').keys.map(k => k.value);
        for (const [a, b] of [['torso', 'torso'], ['head', 'head'], ['shoulder_l', 'shoulder_r'], ['elbow_r', 'elbow_l']]) assert.deepEqual(track(r, a), track(l, b).map(v => 0 - v), `${id} ${a}: a mirror`);
    }
    // arms first, then shoulders, then head: when each is moving fastest the way she turns
    const peak = joint => { const keys = find('tell_lash_sweep_r').tracks.find(t => t.joint === joint && t.channel === 'rotation').keys; let best = [0, 0]; keys.slice(1).forEach((k, i) => { const v = (k.value - keys[i].value) / (k.time - keys[i].time); if (v > best[0]) best = [v, (k.time + keys[i].time) / 2]; }); return best[1]; };
    assert.ok(peak('shoulder_r') < peak('torso') && peak('torso') < peak('head'), 'arms, shoulders, head');
});

test('the marks are thin lines, never fills or glows, and there are none while nothing winds up', async () => {
    const { engine, forces } = await arena([200, 0]), { entity, kind } = forces.spawn('enemies:lilitu', [10, 20], { rotation: 0 });
    const marks = brain => tellMarks({ entity, tell: null, strike: null, dash: null, ...brain }, kind);
    assert.deepEqual(marks({}), []);
    for (const move of ['dash', 'step', 'claw', 'whip', 'bolts', 'gale']) for (const share of [0, .5, 1]) {
        const steps = marks({ tell: { kind: move, share, angle: 1, to: [80, 40] } });
        assert.ok(steps.length >= 2 && steps.length <= 6, `${move}: ${steps.length} lines`);
        for (const s of steps) assert.ok(s.shape === 'line' && !s.fill && !s.blend && s.line_width < 4, move);
    }
    assert.deepEqual(marks({ strike: { kind: 'whip', angle: 0, age: .3 }, dash: { from: [0, 0], to: [50, 0], age: .3 } }), [], 'and what a move leaves is soon gone');
    engine.dispose();
});

test("Lilitu's cat o' nine tails leaves her hip as its blow winds up, trails, cracks as far as the blow does, then slides home; put away at once if she is stopped", async () => {
    const { engine, forces } = await arena([200, 0]), { entity, kind } = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 });
    const reach = kind.whip.far, wind = kind.tells.whip, step = 1 / 60, at = (body, hand) => ({ body, hand });
    // (her hand behind her as it winds up, round to before her as it lands)
    const cat = catWhip(kind.cat, reach, wind), behind = at([0, 0], [-20, -18]), before = at([0, 0], [30, -4]);
    const windUp = (seconds = wind) => { for (let t = 0; t < seconds - 1e-6; t += step) cat.updateState(step, { tell: { kind: 'whip', share: t / seconds, from: 0, at: seconds, angle: 0 } }, t < seconds - .1 ? behind : before); };
    cat.updateState(step, {}); assert.equal(cat.out, false); assert.deepEqual(cat.steps(), []); assert.deepEqual(cat.tips, []);
    for (let t = 0; t < wind * .55; t += step) cat.updateState(step, { tell: { kind: 'whip', share: t / wind, from: 0, at: wind, angle: 0 } }, behind);
    assert.equal(cat.tips.length, 9, 'nine tails'); assert.ok(cat.tips.every(([x]) => x < 0), 'trailing behind her');
    windUp(); let furthest = 0;
    for (let age = 0; age < .08; age += step) { cat.updateState(step, { strike: { kind: 'whip', angle: 0, age } }, before); furthest = Math.max(furthest, ...cat.tips.map(([x]) => x)); }
    assert.ok(furthest > reach * .93 && furthest < reach + 14, `out as far as its blow (${furthest.toFixed(0)})`);
    assert.ok(cat.tips.every(([, y]) => Math.abs(y) < kind.tells.whip_width / 2 + 25), 'about as wide');
    showTools(entity, 'whip_go', cat.out); assert.equal(entity.get('whip_on_hip'), false);
    let out = 0; while (cat.out && out < 2) { out += step; for (const s of cat.steps()) for (const p of s.points ?? [[s.x, s.y]]) assert.ok(p.every(Number.isFinite)); cat.updateState(step, { strike: { kind: 'whip', angle: 0, age: .08 + out } }, before); }
    assert.ok(out > .4 && out < .9, `slides home (${out.toFixed(2)} s)`);
    // stopped as it winds up, or another move wants her hand: put away in a moment, and no crack
    for (const next of [{}, { tell: { kind: 'claw', share: .1, from: 0, at: .2, angle: 0 } }]) { windUp(.3); let s = 0; while (cat.out && s < 1) { cat.updateState(step, next, before); s += step; } assert.ok(s < .2, `${s.toFixed(2)} s`); }
    showTools(entity, 'claw', cat.out); assert.ok(entity.get('whip_on_hip') && entity.get('claws_out'), 'at her hip, and her talons out for a claw');
    showTools(entity, null, false, .2); assert.ok(entity.get('claws_out'), 'and while it follows through'); showTools(entity, null, false, .6); assert.ok(!entity.get('claws_out'));
    engine.dispose();
});

test('Lilitu melts across a dash: she thins as it goes, her strands are drawn in after her, and she is whole again', async () => {
    const { engine, forces } = await arena([600, 0]), { entity, kind } = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 }), [x, y] = entity.position, from = [x - 200, y];
    const at = share => meltShare({ tell: { kind: 'dash', share } }), after = age => meltShare({ tell: null, dash: { age } });
    assert.equal(at(.4), 1); assert.ok(at(.85) < 1 && at(1) < .5 && at(1) > .2, 'still to be seen as she goes');
    assert.ok(after(0) < .3 && after(.08) > after(.02) && after(.2) === 1); assert.equal(meltShare({ tell: { kind: 'claw', share: 1 }, dash: null }), 1);
    const strands = age => tellMarks({ entity, tell: null, strike: null, dash: { from, to: [x, y], age } }, kind), back = age => Math.max(0, ...strands(age).flatMap(s => s.points).map(([px]) => -px));
    assert.ok(back(.01) > 180 && back(.01) <= 201 && back(.1) > back(.2), 'from where she stood, then after her'); assert.deepEqual(strands(.3), []);
    for (const s of strands(.1)) for (const [px, py] of s.points) assert.ok(px < 12 && Math.abs(py) < 32, 'along the way she came');
    const { clips } = read('wardrobe').resources.hunter_tells; assert.equal(clips.find(c => c.clip_id === 'tell_dash').duration, kind.tells.dash);
    engine.dispose();
});

test("Lilitu's claw rolls from her shoulder to her talons, its four cuts follow them across, and it swings out of a Shadow Step too", async () => {
    const { clips } = read('wardrobe').resources.hunter_tells, find = id => clips.find(c => c.clip_id === id), keys = (id, joint) => find(id).tracks.find(t => t.joint === joint && t.channel === 'rotation').keys;
    assert.equal(find('tell_claw').duration, read('enemies').resources.lilitu_form.tells.claw);
    // across the blow, when each is swinging fastest
    const peak = joint => { const all = [...keys('tell_claw', joint).map(k => [k.time - .22, k.value]), ...keys('tell_claw_go', joint).slice(1).map(k => [k.time, k.value])]; let best = [0, 0]; for (let i = 1; i < all.length; i++) { const v = (all[i][1] - all[i - 1][1]) / (all[i][0] - all[i - 1][0]); if (v > best[0]) best = [v, (all[i][0] + all[i - 1][0]) / 2]; } return best[1]; };
    assert.ok(peak('torso') < peak('shoulder_l') + .001 && peak('shoulder_l') < peak('hand_l'), 'shoulders, arm, wrist');
    for (const joint of ['pelvis', 'torso', 'head', 'shoulder_l', 'elbow_l', 'hand_l', 'shoulder_r', 'elbow_r']) assert.ok(Math.abs(keys('tell_claw', joint).at(-1).value - keys('tell_claw_go', joint)[0].value) < .06, joint);
    assert.ok(clawFlow(.55) < -.3 && clawFlow(1) > .25);
    const { engine, her, forces, run, told } = await arena([200, 0]), lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0 }), { entity, kind, brain } = lilitu, [ox, oy] = entity.position;
    const cuts = age => tellMarks({ entity, tell: null, dash: null, strike: { kind: 'claw', angle: 0, age } }, kind).flatMap(m => m.points), reach = kind.hunter.claw_reach + kind.radius;
    const middle = age => { const all = cuts(age).map(([x, y]) => Math.atan2(y, x)); return all.reduce((a, b) => a + b) / all.length; };
    assert.ok(middle(.02) < -.2 && middle(.02) < middle(.08) && middle(.08) < middle(.16), 'they cross with her hand');
    for (const age of [.02, .08, .16]) for (const p of cuts(age)) assert.ok(Math.hypot(...p) < reach + 12 && Math.abs(Math.atan2(p[1], p[0])) <= kind.tells.claw_spread + .01, 'where the blow lands');
    assert.deepEqual(cuts(.3), []);
    // behind her in a blink, and her arm swings though her wings are the step's
    entity.set('health', entity.get('max_health') * .6);
    assert.ok(run(20, () => told.includes('step') && brain.strike?.kind === 'claw' && brain.strike.age < .05 && brain.pose === 'step_go'), told.join()); assert.equal(brain.arms, 'claw_go');
    const [mx, my] = entity.position, toHer = Math.atan2(her.position[1] - my, her.position[0] - mx) - entity.rotation; assert.ok(Math.abs(Math.atan2(Math.sin(toHer), Math.cos(toHer))) < .2, 'facing her as she arrives');
    run(.3); if (!brain.tell) assert.notEqual(brain.arms, 'claw_go', 'once');
    engine.dispose();
});

test("the Wing Gale's clips last as long as it winds up, and carry on through the blow, one arm the mirror of the other", () => {
    const { clips } = read('wardrobe').resources.hunter_tells, find = id => clips.find(c => c.clip_id === id), of = (id, joint) => find(id).tracks.find(t => t.joint === joint && t.channel === 'rotation').keys.map(k => k.value);
    assert.equal(find('tell_gale').duration, read('enemies').resources.lilitu.duel.gale_tell);
    for (const id of ['tell_gale', 'tell_gale_go']) for (const joint of ['shoulder', 'elbow', 'hand']) assert.deepEqual(of(id, joint + '_l'), of(id, joint + '_r').map(v => 0 - v), `${id} ${joint}`);
    for (const joint of ['pelvis', 'torso', 'head', 'shoulder_l', 'elbow_l', 'hand_l']) assert.ok(Math.abs(of('tell_gale', joint).at(-1) - of('tell_gale_go', joint)[0]) < .06, joint);
});

test("Lilitu's whip rolls up through her: hips, shoulders, arm, then the tails, and its clips last as long as its blow winds up", () => {
    const { clips } = read('wardrobe').resources.hunter_tells, find = id => clips.find(c => c.clip_id === id), { tells } = read('enemies').resources.lilitu_form;
    assert.equal(find('tell_whip').duration, tells.whip);
    const turned = joint => { const keys = find('tell_whip').tracks.find(t => t.joint === joint && t.channel === 'rotation').keys; return keys.reduce((low, k) => k.value < low.value ? k : low).time; };   // when it stops drawing back
    assert.ok(turned('pelvis') < turned('torso') && turned('torso') < turned('shoulder_l') && turned('shoulder_l') < turned('hand_l'), 'hips, shoulders, arm, wrist');
    for (const joint of ['pelvis', 'torso', 'head', 'shoulder_l', 'elbow_l', 'hand_l', 'shoulder_r', 'elbow_r']) { const of = id => find(id).tracks.find(t => t.joint === joint && t.channel === 'rotation').keys; assert.ok(Math.abs(of('tell_whip').at(-1).value - of('tell_whip_go')[0].value) < .06, `${joint} carries on through the blow`); }
    assert.ok(whipFlow(.6) < -.4 && whipFlow(1) > .3, 'she turns away, then through it');
});

test('on a late wave everything a hunter, the Demoness and Lilitu do hits harder: claw, whip, braid, gale, sigils, their fire, and her decoys', async () => {
    // the hits she takes from `id`, by kind, at a wave's strength and at none
    const taken = async (id, away, damage_scale, { bleed = 1, seconds = 20 } = {}) => {
        const { engine, her, forces, run } = await arena([away, 0]), hits = {};
        const foe = forces.spawn(id, [0, 0], { rotation: 0, damage_scale });
        foe.entity.set('health', foe.entity.get('max_health') * bleed);
        engine.damage.on('hit', ({ target, from, kind, amount }) => { if (target === her && from === foe.entity) (hits[kind] ??= new Set()).add(+amount.toFixed(3)); });
        engine.registerSystem('hold', { beforePhysics() { engine.basement.physics.updateBody(her, { position: [foe.entity.position[0] + away, foe.entity.position[1]] }); } });
        run(seconds);
        const decoys = forces.list().filter(e => e.id === 'enemies:lilitu_mirror').map(e => e.damage_scale);
        engine.dispose(); return { hits: Object.fromEntries(Object.entries(hits).map(([k, v]) => [k, [...v].sort((a, b) => a - b)])), decoys };
    };
    for (const [id, away, kinds, options] of [['enemies:hunter', 40, ['cut']], ['enemies:demoness', 90, ['cut']], ['enemies:lilitu', 95, ['cut']], ['enemies:lilitu', 50, ['cut', 'blunt', 'blast', 'burn'], { bleed: .5 }]]) {
        const plain = await taken(id, away, 1, options), late = await taken(id, away, 1.5, options);
        for (const kind of kinds) {
            assert.ok(plain.hits[kind]?.length, `${id} lands a ${kind}`);
            assert.deepEqual(late.hits[kind], plain.hits[kind].map(n => +(n * 1.5).toFixed(3)), `${id}'s ${kind}`);
        }
        if (options) assert.ok(late.decoys.every(n => n === 1.5), 'her decoys are as strong');
    }
});

test('Lilitu snuffs the flame she carries, in her second phase alone, and a wall between or her own flinch saves it', async () => {
    const carried = { lit: true }, { engine, her, forces, run } = await arena([260, 0], () => carried.lit), snuffs = [];
    forces.on('hunter', e => { if (e.event === 'snuff') snuffs.push(e.landed); });
    const lilitu = forces.spawn('enemies:lilitu', [0, 0], { rotation: 0, health: 3000 }), most = lilitu.entity.get('max_health'), D = lilitu.kind.duel;
    const winding = () => lilitu.brain.tell?.kind === 'snuff', pin = () => { engine.basement.physics.updateBody(lilitu.entity, { position: [0, 0], linear_velocity: [0, 0] }); engine.basement.physics.updateBody(her, { position: [260, 0], linear_velocity: [0, 0] }); return false; };   // (her gale would throw them apart)
    assert.ok(!run(8, () => pin() || winding()), 'not in her first');
    lilitu.entity.set('health', most * .5); assert.ok(run(25, () => pin() || winding()), 'in her second she does'); assert.ok(run(D.snuff_tell + .1, () => snuffs.length)); assert.deepEqual(snuffs, [true]);
    assert.ok(run(40, () => pin() || winding())); lilitu.brain.stagger(.15); run(D.snuff_tell + .2); assert.equal(snuffs.length, 1, 'a flinch loses it');
    assert.ok(run(60, () => pin() || winding())); engine.createEntity({ kind: 'prop', position: [(lilitu.entity.position[0] + her.position[0]) / 2, (lilitu.entity.position[1] + her.position[1]) / 2], collision_shape: { shape_type: 'circle', radius: 20 }, physics_type: 'static' });
    assert.ok(run(D.snuff_tell + .1, () => snuffs.length > 1)); assert.equal(snuffs.at(-1), false, 'behind a pillar it is safe');
    engine.dispose();
});
