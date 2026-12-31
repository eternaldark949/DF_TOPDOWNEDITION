// CAT: Lilitu's cat o' nine tails and her talons. The whip hangs coiled at her hip (her `lilitu_whip` garment) until its
// blow winds up. The blow rolls up through her: her hips sway away and snap back first, then her shoulders, her arm and
// her wrist (`tell_whip` and `tell_whip_go` in `wardrobe:hunter_tells`), and the tails last. They drag behind her as she
// draws back, are led round and out to full length as the blow lands, the tips a beat after the root, as a lash cracks;
// then nothing leads them: they carry on across, fall, and slide back over the floor to her hand and her hip.
//
// An enemy record's `cat` is `{tails, rest, spread}`: how many, how long they trail (world units), and how far the outer
// ones lie from the middle at full reach (radians). They reach as far as the record's `whip.far`, where its blow does.
//
// `catWhip(record, reach, wind)` follows the brain: `updateState(seconds, brain, {body, hand})` each step (where she and the end of the whip's grip are; the grip itself is on her hand, in her
// garment),
// `out` while it is in her hand, `tips` where its tails end, and `steps()` its tails in world units from the grip.
// `whipFlow(share)` is how far she turns as it winds up (radians: away from the blow, then through it), for the brain to
// turn her by. `clawFlow` is the same for her claw. `showTools(entity, pose, out, slashed)` sets what the garments draw by: `whip_on_hip` while it hangs there, `claws_out` while a
// claw winds up and lands (longer talons).

import { curved, swungRope } from './rope.mjs';

const PULL = .15, LAG = .075, LET_GO = .09, FALL = .62, STOW = .12, GRIP = .1, BACK = 2.7;   // seconds from the blow (stow and grip: how long each takes), and radians behind her
const TALONS = .4;   // seconds her talons stay long after a claw
const EARLY = .045, COIL = .55, THROUGH = .4;   // seconds the tails run ahead, so the blow lands as they do, and radians she turns
const NODES = 9, SLIDE = 900, DRAG = 4.2, CRACK = .1;
const ease = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };
const fling = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (2.2 - 1.2 * k); };   // (still moving as it arrives)
const mix = (a, b, k) => a + (b - a) * k;
const round = p => [+p[0].toFixed(2), +p[1].toFixed(2)];

export function readCat(record, where = 'cat') {
    if (!(Number.isInteger(record?.tails) && record.tails > 0)) throw new TypeError(`${where}.tails is a whole number above 0`);
    for (const key of ['rest', 'spread']) if (!(Number.isFinite(record[key]) && record[key] > 0)) throw new TypeError(`${where}.${key} is above 0`);
    return record;
}

export const whipFlow = share => share < .64 ? -COIL * ease(share / .62) : mix(-COIL, THROUGH, ease((share - .64) / .34));

export function catWhip(record, reach, wind) {
    const cat = readCat(record), side = i => cat.tails > 1 ? 2 * i / (cat.tails - 1) - 1 : 0, odd = i => (i * .618) % 1, own = i => 1 - .14 * odd(i);   // (no two tails alike)
    let clock = null, angle = 0, age = 0, stow = 0, tails = null, held = [0, 0], from = [0, 0];   // `clock`: seconds from the blow, below 0 before it
    return {
        get out() { return clock !== null; },
        get tips() { return clock === null ? [] : tails.map(t => [...t.points.at(-1)]); },
        updateState(seconds, { tell, strike, state }, { body, hand } = {}) {
            const winding = tell?.kind === 'whip';
            if (winding) { clock = (tell.share - 1) * (tell.at - tell.from || wind); angle = tell.angle; stow = 0; }
            else if (clock !== null) {
                // (landed, or put away early: lost to a stagger, or another move wants her hand)
                if (clock < 0) { if (strike?.kind === 'whip' && strike.age < .1) { clock = strike.age; angle = strike.angle; } else stow ||= 1e-6; }
                else clock += seconds;
                if (clock > FALL || tell) stow ||= 1e-6;
                if (stow) stow += seconds;
                if (stow > STOW || state === 'dead') { clock = null; tails = null; age = 0; return; }
            }
            if (clock === null) return;
            age += seconds; from = tails ? held : [...hand]; held = [...hand];
            tails ??= Array.from({ length: cat.tails }, () => { const t = new swungRope(NODES, { passes: 6 }); t.lay(t.line(hand, angle + Math.PI, 3)); return t; });
            const goal = [body[0] + Math.cos(angle) * reach - hand[0], body[1] + Math.sin(angle) * reach - hand[1]], far = Math.hypot(...goal), aim = Math.atan2(goal[1], goal[0]);
            const led = clock < LET_GO ? ease((clock + EARLY + PULL + .05) / .07) : 0, back = angle + Math.PI;
            const long = (clock < LET_GO ? mix(cat.rest, far, ease((clock + EARLY + PULL * .7) / PULL)) : mix(far, cat.rest * .8, ease((clock - LET_GO - .04) / (FALL - .16)))) * ease(age / GRIP) * (1 - .9 * ease(stow / STOW)) + 2;
            tails.forEach((tail, i) => {
                const length = long * own(i), path = led > 0 ? Array.from({ length: NODES }, (_, n) => {
                    const t = n / (NODES - 1), a = aim - BACK * (1 - fling((clock + EARLY - (LAG + .035 * odd(i + 3)) * t + PULL) / PULL)) + side(i) * cat.spread * Math.sqrt(t) * (1 + 2.4 * Math.max(0, 1 - fling((clock + EARLY - LAG * t + PULL) / PULL)));
                    return [hand[0] + Math.cos(a) * length * t, hand[1] + Math.sin(a) * length * t];
                }) : null;
                // loose, they fan a little behind her, each its own way
                const way = back + side(i) * .5 + Math.sin(age * 7 + i * 1.9) * .35;
                tail.updateState(seconds, { root: hand, length, pull: [Math.cos(way) * SLIDE, Math.sin(way) * SLIDE], drag: DRAG + (i * 5) % 4 * .5, lead: path && { path, weight: led } });
                if (clock > LET_GO + .2) { const [x, y] = tail.points.at(-1); tail.settle(tail.line(hand, Math.atan2(y - hand[1], x - hand[0]), length), .05 + .2 * ease((clock - LET_GO - .2) / .25)); }   // (drawn straight by the floor as they come home)
                if (stow) tail.settle(tail.line(hand, back + side(i) * .3, length), ease(stow / STOW));   // (gathered up, not left in a knot)
            });
        },
        steps() {
            if (clock === null) return [];
            const steps = [], crack = Math.max(0, 1 - Math.abs(clock - LAG + EARLY) / CRACK);
            // (from where her grip was a step ago: her arm is drawn somewhere between there and here, so they never part from it)
            tails.forEach((tail, i) => {
                const points = curved([from, ...tail.points].map(([x, y]) => [x - held[0], y - held[1]]), 1).map(round), tip = points.at(-1);
                steps.push({ shape: 'line', points, stroke: 'rgba(12, 2, 6, .9)', line_width: 2.1, line_cap: 'round', line_join: 'round' },
                    { shape: 'line', points, stroke: i % 2 ? '#a8324a' : '#d2566a', line_width: 1.15, line_cap: 'round', line_join: 'round', emits: { strength: .2, reach: 1 } },
                    { shape: 'circle', x: tip[0], y: tip[1], radius: +(1.15 + .9 * crack).toFixed(2), fill: '#f0c878', emits: { strength: +(.35 + .55 * crack).toFixed(2), reach: 3 } });   // (the gold tips catch the light as they crack)
            });
            return steps;
        }
    };
}

/** The same for her claw: a short coil, and round behind it. */
export const clawFlow = share => share < .6 ? -.35 * ease(share / .58) : mix(-.35, .3, ease((share - .6) / .4));

/** What her garments draw by; written only as it changes. `slashed`: seconds since her claw last cut (her talons stay long while it follows through). */
export function showTools(entity, pose, out, slashed = Infinity) {
    const claws = pose === 'claw' || pose === 'claw_go' || !out && slashed < TALONS;
    if (entity.get('whip_on_hip') !== !out) entity.set('whip_on_hip', !out);
    if (!!entity.get('claws_out') !== claws) entity.set('claws_out', claws);
}
