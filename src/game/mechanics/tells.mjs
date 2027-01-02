// TELLS: how a hunter with a `tells` record (Lilitu, her Blood Mirrors) shows what she is about to do. Quiet on purpose:
// one move winds up at a time (hunters.mjs), her body says it first (an arm drawn back here, her wings in wings.mjs), and
// one thin pale mark on the floor says where it will land. Nothing is filled and nothing glows over the fight.
//
//   dash, step   a small ring closing where she will arrive      whip    a line growing along the way it will crack
//   claw         an arc drawing itself across her claw's reach   bolts   three short strokes along the fan
//   lash         a ring drawing itself right round her, as far out as its blade will pass
//   snuff        a dark ring closing round her and the flame she carries
//   gale         an arc rolling out between the cone's two edges; then its gust, three broken fronts of wind blown out the same way
//
// `tellMarks(brain, kind)` gives those marks (and the strands she melts into as she dashes, a claw's four cuts, a gale's wind) as drawing steps in world
// units from her. `tellPoses(rig, clips)` plays the clips named for a move (`tell_whip`, then `tell_whip_go` as it lands).

const PALE = '255, 248, 228', WINE = '210, 24, 58', DARK = '12, 2, 6';
const HAIR = '20, 4, 10', SLASH = .24, TALON = [-13, -4.5, 4, 12], SMEAR = .29, STRANDS = 9, FORM = .16, GUST = .42, LAYER = 'tell', ORDER = 5, FADE = .12;
const SWIFT = /_go$|_lash_(sweep|rest)_[lr]$/;   // clips that carry on from the one before, so barely fade in
const at = (a, r, o = [0, 0]) => [o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r];
const arc = (from, to, r, o) => Array.from({ length: 29 }, (_, i) => at(from + (to - from) * i / 28, r, o));

/** A thin line over a darker one, so it reads on a red carpet, gold trim and black stone alike; just
 * lit enough (`emits`, no reach to speak of) that the dark does not swallow it. */
function mark(points, alpha, width = 1.7, rgb = PALE) {
    const line = (stroke, line_width) => ({ shape: 'line', points, stroke, line_width, line_cap: 'round', line_join: 'round' });
    return [line(`rgba(${DARK}, ${(alpha * .6).toFixed(2)})`, width + 2), { ...line(`rgba(${rgb}, ${alpha.toFixed(2)})`, width), emits: { strength: +(alpha * .5).toFixed(2), reach: 1 } }];
}

export function tellMarks(brain, kind) {
    const steps = [], here = brain.entity.position, local = p => [p[0] - here[0], p[1] - here[1]], { tell, strike, dash, gust } = brain, T = kind.tells;
    if (dash && dash.age < SMEAR) {
        // she melts across: strands of hair and wine run from where she stood, their ends drawn in after her
        const k = dash.age / SMEAR, start = local(dash.from), d = Math.hypot(...start) || 1, ux = start[0] / d, uy = start[1] / d, end = 1 - .97 * k ** 1.7;   // (how much of the way they still reach back)
        for (let i = 0; i < STRANDS; i++) {
            const side = i - (STRANDS - 1) / 2, back = end * (1 - .13 * ((i * 5) % 4)), alpha = .9 * (1 - k ** 3);
            const points = Array.from({ length: 21 }, (_, n) => { const t = n / 20, r = d * back * t, off = side * 5 * (.3 + .7 * Math.sin(Math.PI * Math.min(1, t * .9 + .08))) + Math.sin(t * 7 + i * 1.7 - dash.age * 18) * 6 * t; return [ux * r - uy * off, uy * r + ux * off]; });
            // (three lengths, each thinner than the one nearer her: a strand comes to a point)
            for (const [a, b, width] of [[0, 8, 7.5], [7, 14, 5], [13, 21, 2.2]]) steps.push(i % 2 ? { shape: 'line', points: points.slice(a, b), stroke: `rgba(${HAIR}, ${alpha.toFixed(2)})`, line_width: width, line_cap: 'round', line_join: 'round' } : mark(points.slice(a, b), alpha * .85, width * .6, WINE)[1]);
        }
    }
    if (strike?.kind === 'claw' && strike.age < SLASH) {   // (the whip's own tails show its crack: cat-whip.mjs)
        // four cuts drawn behind her talons as they cross, one a hair after another, thinning from the start as they go
        const quick = (from, seconds) => { const k = Math.max(0, Math.min(1, (strike.age - from) / seconds)); return 1 - (1 - k) ** 2; };
        TALON.forEach((r, i) => {
            const head = quick(-.02 + i * .008, .09), tail = quick(.06 + i * .008, .15), a = strike.angle, wide = .95 - Math.abs(i - 1.5) * .08; if (head - tail < .04) return;
            const cut = (from, to) => Array.from({ length: 17 }, (_, n) => { const k = from + (to - from) * n / 16; return at(a - wide + 2 * wide * k, kind.hunter.claw_reach + r + 9 * Math.sin(k * Math.PI)); });
            steps.push(...mark(cut(tail, head), .75 * (1 - strike.age / SLASH), 1), ...mark(cut(Math.max(tail, head - .4), head), .9 * (1 - strike.age / SLASH), 2));
        });
    }
    if (gust && gust.age < GUST) {
        const D = kind.duel, a = gust.angle;
        for (let i = 0; i < 3; i++) {
            const t = (gust.age - i * .06) / (GUST - .12); if (t <= 0 || t >= 1) continue;
            const r = 30 + (D.gale_reach - 30) * (1 - (1 - t) ** 2), wide = D.gale_spread * (.95 - i * .12), fade = .75 * (1 - t) * Math.min(1, t * 8);
            for (const [from, to] of [[-1, -.3], [-.2, .42], [.5, 1]]) steps.push(...mark(Array.from({ length: 13 }, (_, n) => { const k = from + (to - from) * n / 12, bow = Math.cos(k * 1.3); return at(a + k * wide, r * (.82 + .18 * bow) + Math.sin(k * 5 + i * 2) * 1.3); }), fade, 2 - t));
        }
    }
    if (tell) {
        const s = tell.share, alpha = .3 + .6 * s * s, a = tell.angle;   // (faint as it starts, plain just before it lands)
        if (tell.kind === 'dash' || tell.kind === 'step') steps.push(...mark(arc(0, Math.PI * 2, 27 - 12 * s, local(tell.to)), alpha));
        else if (tell.kind === 'snuff') { const o = local(tell.to); for (const [turn, r] of [[0, 74], [2.1, 88], [4.2, 102]]) steps.push(...mark(arc(turn + s * 5, turn + s * 5 + 2.3, 15 + (r - 15) * (1 - s), o), Math.min(1, alpha + .2), 2.4)); }
        else if (tell.kind === 'whip') steps.push(...mark([at(a, 20), at(a, 20 + (kind.whip.far - 20) * (.25 + .75 * s))], alpha));
        else if (tell.kind === 'lash') steps.push(...mark(arc(a + Math.PI, a + Math.PI + tell.turn * Math.PI * 2 * Math.max(.04, s), kind.whip.far), alpha * .8, 1.4));
        else if (tell.kind === 'claw') steps.push(...mark(arc(a - T.claw_spread, a - T.claw_spread + 2 * T.claw_spread * Math.max(.08, s), kind.hunter.claw_reach + kind.radius), alpha));
        else if (tell.kind === 'bolts') for (let i = 0; i < kind.duel.bolt_fan; i++) { const b = a + (i - (kind.duel.bolt_fan - 1) / 2) * kind.duel.bolt_spread; steps.push(...mark([at(b, 34), at(b, 38 + 44 * s)], alpha)); }
        else if (tell.kind === 'gale') {
            const D = kind.duel, r = D.gale_reach * (.3 + .7 * s);
            for (const side of [-1, 1]) steps.push(...mark([at(a + side * D.gale_spread, 34), at(a + side * D.gale_spread, D.gale_reach)], alpha * .55, 1));
            steps.push(...mark(arc(a - D.gale_spread, a + D.gale_spread, r), alpha));
        }
    }
    return steps;
}

/** How solid she is, 0 to 1: she thins as a dash or Shadow Step is about to go, and forms again as its strands reach her. */
export function meltShare({ tell, dash }) {
    const ease = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
    if (tell?.kind === 'dash' || tell?.kind === 'step') return 1 - .6 * ease((tell.share - .65) / .35);
    return dash && dash.age < FORM ? .2 + .8 * ease(dash.age / FORM) : 1;
}

/** Plays a move's clips over the gun hold: `updateState(seconds, pose)` each step, `pose` the brain's (`whip`, `whip_go`, null), `wind`
 * the seconds the move winds up, if it is (a second whip hard on the first is quicker, and so is its clip). What follows a blow plays to its end. */
export function tellPoses(rig, clips) {
    const joints = new Map(clips.map(c => [c.clip_id, [...new Set(c.tracks.map(t => t.joint))]])), lasts = new Map(clips.map(c => [c.clip_id, c.duration]));
    let playing = null, left = 0;
    return {
        get playing() { return playing; },
        updateState(seconds, pose, wind = null) {
            const clip = pose ? 'tell_' + pose : null;
            if (clip && joints.has(clip)) {
                if (clip !== playing) { rig.play(clip, { layer: LAYER, mask: joints.get(clip), order: ORDER, speed: wind ? lasts.get(clip) / wind : 1, fade: SWIFT.test(clip) ? .04 : FADE, restart: true }); playing = clip; }
                rig.setLayerWeight(LAYER, 1); left = clip.endsWith('_go') ? lasts.get(clip) : FADE;
            } else if (playing && (left -= seconds) <= 0) { rig.stop(LAYER); playing = null; }
            else if (playing && left < FADE) rig.setLayerWeight(LAYER, left / FADE);
        }
    };
}
