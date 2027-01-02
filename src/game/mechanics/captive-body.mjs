// CAPTIVE BODY: how the House of Death's captive is drawn (rite.mjs has its mind). A breathing mass of dark flesh with one
// great eye among lesser ones, and eight long arms that never lie still. Bound, a chalked circle and its runes hold it, four
// chains run to the circle's edge, and a thread of its light runs to each of the chanters as they drain it; the more has been
// taken, the paler it is. Loose, the circle is scuffed out, and it draws its arms back before it strikes.
import { readComponents } from '../../engine/basement/physics/index.mjs';

const TAU = Math.PI * 2, ARMS = 8, REDRAW = 1 / 24, CIRCLE = 104;
const VIOLET = '176, 112, 255', CHALK = '226, 206, 170';
// its lesser eyes: where, how large, and when each blinks
const EYES = [[-9, -13, 2.6, .3], [-14, 2, 3.1, 1.9], [-6, 14, 2.3, 3.4], [6, -18, 1.9, 4.6], [3, 19, 2, 2.4], [-19, -9, 1.7, 5.5], [-18, 12, 1.8, .9]];
const ink = (rgb, a) => `rgba(${rgb}, ${+Math.max(0, Math.min(1, a)).toFixed(3)})`;
const wrap = a => ((a + Math.PI) % TAU + TAU) % TAU - Math.PI;
const line = (points, stroke, line_width, extra = {}) => ({ shape: 'line', points, stroke, line_width, line_cap: 'round', line_join: 'round', ...extra });

/** The chalked circle on the floor, `share` of its light lit (the draining) and `fade` of it still there. */
export function circleSteps(share, fade, time) {
    const steps = [], glow = .25 + .55 * share, ring = (r, w, a) => steps.push({ shape: 'circle', x: 0, y: 0, radius: r, stroke: ink(CHALK, a * fade), line_width: w });
    ring(CIRCLE, 2, .5); ring(CIRCLE - 9, 1, .4); ring(46, 1.2, .35);
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6, b = a + TAU / 3; steps.push(line([[Math.cos(a) * 95, Math.sin(a) * 95], [Math.cos(b) * 95, Math.sin(b) * 95]], ink(CHALK, .2 * fade), 1)); }
    for (let i = 0; i < 12; i++) {
        // (a rune of its own at each hour, lit round the circle as the draining goes)
        const a = i * TAU / 12, lit = i / 12 < share, c = Math.cos(a), s = Math.sin(a), at = (r, t) => [c * r - s * t, s * r + c * t];
        steps.push(line([at(98, -4), at(102, i % 3 - 1), at(97, 4)], lit ? ink(VIOLET, .95 * fade) : ink(CHALK, .5 * fade), lit ? 1.8 : 1.1, lit ? { blend: 'add' } : {}));
        if (i % 2) steps.push(line([at(97, 0), at(102, 0)], lit ? ink(VIOLET, .8 * fade) : ink(CHALK, .4 * fade), 1));
    }
    if (share > 0 && fade > 0) steps.push({ shape: 'circle', x: 0, y: 0, radius: CIRCLE, blend: 'add', fill: { type: 'radial', from: [0, 0], inner_radius: 20, to: [0, 0], outer_radius: CIRCLE, stops: [[0, ink(VIOLET, .2 * glow * fade)], [.8, ink(VIOLET, .06 * glow * fade)], [1, ink(VIOLET, 0)]] } });
    return steps;
}

/** One arm's points, root to tip, in the body's frame: `time` its own slow writhing, `strike` (0 to 1) how far it is flung along `angle`, `back` how far drawn in. */
function armPoints(i, time, { strike = 0, angle = 0, back = 0, limp = 0 } = {}) {
    const base = (i + .5) * TAU / ARMS, off = wrap(base - angle), lean = strike * Math.max(0, Math.cos(off / 1.6)), way = base - off * lean * .75, long = (54 + 9 * Math.sin(i * 2.3)) * (1 - .35 * back) + 62 * lean;
    const points = []; let x = Math.cos(base) * 17, y = Math.sin(base) * 17, a = way;
    for (let k = 0; k <= 8; k++) { points.push([+x.toFixed(1), +y.toFixed(1)]); const q = k / 8; a = way + (1 - lean * .8) * (Math.sin(time * 1.3 + i * 1.7 - q * 3.2) * (.35 + q * .9) + (back + limp * .6) * q * 1.6 * (i % 2 ? 1 : -1)); x += Math.cos(a) * long / 8; y += Math.sin(a) * long / 8; }
    return points;
}

/** The body itself: `{time, gaze (radians, in its frame), open (its great eye, 0 to 1), pale (0 to 1), pose}`. */
export function captiveSteps({ time, gaze = 0, open = 1, pale = 0, pose = {}, rage = 0 }) {
    const steps = [], tint = (a, b) => a.map((v, i) => Math.round(v + (b[i] - v) * pale)).join(', ');
    const skin = tint([46, 24, 66], [104, 98, 112]), edge = tint([128, 74, 176], [168, 160, 178]), deep = tint([18, 8, 30], [52, 48, 58]);
    for (let i = 0; i < ARMS; i++) {
        const p = armPoints(i, time, pose), tip = p.slice(4), mid = p.slice(2);
        steps.push(line(p, `rgb(${edge})`, 8.4), line(p, `rgb(${deep})`, 6.6), line(mid, `rgb(${skin})`, 4.6), line(tip, ink(edge, .9), 1.8));
        for (const k of [2, 4, 6]) steps.push({ shape: 'circle', x: p[k][0], y: p[k][1], radius: 1.5 - k * .12, fill: ink(VIOLET, .55 * (1 - pale * .7)) });
    }
    const breath = 1 + .045 * Math.sin(time * 1.9), rim = [];
    for (let i = 0; i < 26; i++) { const a = i * TAU / 26, r = (25 + 2.6 * Math.sin(a * 3 + time * .7) + 1.8 * Math.sin(a * 5 - time * 1.1)) * breath; rim.push([+(Math.cos(a) * r).toFixed(1), +(Math.sin(a) * r * .94).toFixed(1)]); }
    steps.push({ shape: 'polygon', points: rim, fill: { type: 'radial', from: [5, -6], inner_radius: 2, to: [0, 0], outer_radius: 29, stops: [[0, `rgb(${edge})`], [.4, `rgb(${skin})`], [1, `rgb(${deep})`]] }, stroke: ink(edge, .8), line_width: 1.4 });
    for (let i = 0; i < 5; i++) { const a = i * TAU / 5 + .4; steps.push(line([[Math.cos(a) * 9, Math.sin(a) * 9], [Math.cos(a + .25) * 16, Math.sin(a + .25) * 16], [Math.cos(a + .1) * 23, Math.sin(a + .1) * 23]], ink(deep, .75), 1.3)); }
    for (const [x, y, r, when] of EYES) { const t = (time * .6 + when) % 4.2, lid = Math.min(1, t < .24 ? Math.abs(t - .12) / .12 : 1) * Math.min(1, open + .15); steps.push({ shape: 'ellipse', x, y, radius_x: r, radius_y: Math.max(.3, r * lid), fill: ink('236, 214, 255', .95 - pale * .4) }, { shape: 'circle', x: x + Math.cos(gaze) * r * .35, y: y + Math.sin(gaze) * r * .35, radius: r * .45 * lid, fill: '#14061f' }); }
    // the great eye, which watches whoever it means to have
    const big = 9.5, x = 7, lid = Math.max(.08, open), iris = rage > 0 ? '255, 84, 120' : VIOLET;
    steps.push({ shape: 'circle', x, y: 0, radius: big * 2.1, blend: 'add', fill: { type: 'radial', from: [x, 0], inner_radius: 1, to: [x, 0], outer_radius: big * 2.1, stops: [[0, ink(iris, .5 * open)], [1, ink(iris, 0)]] } },
        { shape: 'ellipse', x, y: 0, radius_x: big, radius_y: big * lid, fill: '#efe2f6', stroke: `rgb(${deep})`, line_width: 1.6, emits: { strength: +(.35 * open).toFixed(2), reach: 26, color: rage > 0 ? '#ff5478' : '#b070ff' } });
    const px = x + Math.cos(gaze) * 3.4, py = Math.sin(gaze) * 3.4 * lid;
    steps.push({ shape: 'ellipse', x: px, y: py, radius_x: 5.2, radius_y: 5.2 * lid, fill: ink(iris, 1) }, { shape: 'ellipse', x: px, y: py, radius_x: 1.7, radius_y: 4.6 * lid, fill: '#0c0314' }, { shape: 'circle', x: px - 1.8, y: py - 2 * lid, radius: 1.1 * lid, fill: 'rgba(255, 255, 255, .85)' });
    return steps;
}

/** The body for enemyForces' `makeBody` on `engine`: the captive at `at`, `target()` her (whom it watches while it is bound). */
export function captiveBody(engine, kind, at, rotation, target = () => null) {
    const physics = engine.basement.physics, home = [...at], decoration = (layer, extra = {}) => engine.createEntity({ template: 'engine:decoration', position: at, look: { layer }, ...extra });
    const entity = engine.createEntity({ template: 'engine:character', position: at, rotation, collision_shape: { shape_type: 'circle', radius: kind.radius }, look: { layer: -40 } });
    const floor = decoration(-32), body = decoration(3, { data: { lights: [{ shape: 'point', position: [0, 0], shadows: 'static', radius: 230, intensity: .75, glow: .12, color: '#a070f0', height: 40 }] } }), binds = decoration(4);
    let time = Math.random() * 20, redraw = 0, broken = 0, opacity = 1, tied = true, wide = .3;
    const show = (e, name, steps, height = 0) => e.set('components', readComponents(steps.length ? [{ name, layers: [{ layer: 0, height, solid: false, steps }] }] : []));
    return {
        entity, turn_speed: 5, heated: () => [body], muzzle: () => [...entity.position], muzzleElevation: () => 20, die() {},
        updateState(seconds, enemy) {
            const b = enemy.brain, dead = b.state === 'dead'; time += seconds * (b.state === 'bound' ? .55 : dead ? .15 : 1.4);
            physics.updateBody(body, { position: entity.position, rotation: entity.rotation });
            if (b.loose || dead || b.state === 'leaving') broken += seconds;
            if ((redraw -= seconds) > 0) return; redraw = REDRAW;
            const pale = Math.min(1, b.kept.drunk / 3 + (b.state === 'bound' ? b.kept.drawn * .25 : 0)), her = target();
            const watched = b.prey ?? (her && !her.destroyed ? her : null), gaze = watched ? Math.atan2(watched.position[1] - entity.position[1], watched.position[0] - entity.position[0]) - entity.rotation : 0;
            // (half shut while it is drained, wide as it breaks out, and shutting as it goes or dies)
            const going = b.state === 'leaving' ? Math.max(0, (b.since - kind.captive.look) / kind.captive.sink) : 0, want = dead ? 0 : b.state === 'bound' ? .42 : 1 - going;
            wide += (want - wide) * .25;
            const t = b.tell, l = b.lashed, flung = l.age < .32 ? Math.sin(l.age / .32 * Math.PI) : 0, back = t ? t.share : b.state === 'bound' ? .45 : 0;
            show(body, 'captive', captiveSteps({ time, gaze, open: wide, pale, rage: b.wronged ? 1 : 0, pose: { strike: flung, angle: (flung ? l.angle : t?.angle ?? 0) - entity.rotation, back, limp: dead ? 1 : 0 } }), 6);
            const left = dead ? 1 - (enemy.fading ?? 0) : 1 - going;
            if (left !== opacity) { opacity = left; body.set('look', { ...body.get('look'), opacity: +left.toFixed(2), scale: +(1 - .35 * going).toFixed(2) }); }
            // what holds it: the circle, the chains and the threads the cult draws from it; gone once it is loose
            if (broken < 6) show(floor, 'circle', circleSteps(b.state === 'bound' ? b.kept.drawn : 0, Math.max(0, 1 - broken / 6), time));
            const steps = [], a = entity.position;
            if (b.state === 'bound') {
                for (let i = 0; i < 4; i++) { const w = (i + .5) * TAU / 4, tug = Math.sin(time * 2.2 + i * 1.9) * 2.5, links = []; for (let k = 0; k <= 9; k++) { const r = 20 + (CIRCLE - 6 - 20) * k / 9, bow = Math.sin(k / 9 * Math.PI) * tug; links.push([Math.cos(w) * r - Math.sin(w) * bow, Math.sin(w) * r + Math.cos(w) * bow]); }
                    steps.push(line(links, 'rgba(20, 12, 6, .8)', 5), line(links, '#8a6a3c', 3.2), line(links, '#e2c287', 1.2, { dash: [4, 4] })); }
                for (const [n, p] of (b.threads ?? []).entries()) { const to = [p[0] - a[0], p[1] - a[1]], q = []; for (let k = 0; k <= 10; k++) { const u = k / 10, s = Math.sin(u * Math.PI) * Math.sin(time * 4 + u * 6 + n) * 7, d = Math.hypot(...to) || 1; q.push([to[0] * u - to[1] / d * s, to[1] * u + to[0] / d * s]); }
                    const pulse = (time * 1.6 + n * .31) % 1, at = q[Math.min(10, Math.floor(pulse * 11))];
                    steps.push(line(q, ink(VIOLET, .22), 6, { blend: 'add' }), line(q, ink('226, 196, 255', .75), 1.5, { blend: 'add' }), { shape: 'circle', x: at[0], y: at[1], radius: 3.4, fill: ink('244, 230, 255', .9), blend: 'add' }); }
            } else if (t?.kind === 'lash') {
                // where the blow will land, filling as it winds up
                const k = kind.captive.lash, arc = [[0, 0]], n = 14; for (let i = 0; i <= n; i++) { const w = t.angle - k.arc / 2 + k.arc * i / n; arc.push([Math.cos(w) * k.reach, Math.sin(w) * k.reach]); }
                steps.push({ shape: 'polygon', points: arc, fill: ink(VIOLET, .08 + .2 * t.share), stroke: ink(VIOLET, .4 + .5 * t.share), line_width: 1.4 });
            } else if (t?.kind === 'grasp') { const r = kind.captive.grasp.far * t.share; steps.push(line([[0, 0], [Math.cos(t.angle) * r, Math.sin(t.angle) * r]], ink(VIOLET, .3 + .5 * t.share), 1 + 2 * t.share, { blend: 'add' })); }
            if (steps.length || tied) { physics.updateBody(binds, { position: a, rotation: 0 }); show(binds, 'binds', steps, 8); tied = steps.length > 0; }
        },
        /** Where it was held. */
        home,
        remove() { for (const e of [floor, body, binds, entity]) if (!e.destroyed) e.destroy(); }
    };
}
