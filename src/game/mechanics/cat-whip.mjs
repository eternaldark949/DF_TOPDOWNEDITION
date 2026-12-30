// CAT: Lilitu's cat o' nine tails and her talons. The whip hangs coiled at her hip (her `lilitu_whip` garment) until its
// blow winds up; then it is in her hand, its tails trailing behind her, and they sweep round and reach full length just as
// the blow lands, the tips a beat after the root, as a lash cracks; then they fall back and it is at her hip again.
//
// An enemy record's `cat` is `{tails, rest, spread}`: how many, how long they trail (world units), and how far the outer
// ones lie from the middle at full reach (radians). They reach as far as the record's `whip.far`, where its blow does.
//
// `catWhip(record, reach, wind)` follows the brain: `updateState(seconds, brain)` each step, `out` while it is in her hand, and
// `steps(body, hand, scale)` its drawing in world units from the hand. `showTools(entity, pose, out)` sets what the garments
// draw by: `whip_on_hip` while it hangs there, `claws_out` while a claw winds up and lands (longer talons).

const PULL = .1, LAG = .07, HELD = .1, FALL = .18, GRIP = .08, BACK = 2.5, POINTS = 18;   // seconds, and radians behind her
const ease = v => { const k = Math.max(0, Math.min(1, v)); return k * k * (3 - 2 * k); };

export function readCat(record, where = 'cat') {
    if (!(Number.isInteger(record?.tails) && record.tails > 0)) throw new TypeError(`${where}.tails is a whole number above 0`);
    for (const key of ['rest', 'spread']) if (!(Number.isFinite(record[key]) && record[key] > 0)) throw new TypeError(`${where}.${key} is above 0`);
    return record;
}

export function catWhip(record, reach, wind) {
    const cat = readCat(record); let clock = null, angle = 0, age = 0;   // `clock`: seconds from the blow, below 0 before it
    return {
        get out() { return clock !== null; },
        updateState(seconds, { tell, strike }) {
            age += seconds;
            if (tell?.kind === 'whip') { clock = (tell.share - 1) * wind; angle = tell.angle; if (tell.share < .1) age = 0; }
            else if (strike?.kind === 'whip' && strike.age < HELD + FALL) { clock = strike.age; angle = strike.angle; }
            else clock = null;
        },
        steps(body, hand, scale = 1) {
            if (clock === null) return [];
            const goal = [body[0] + Math.cos(angle) * reach - hand[0], body[1] + Math.sin(angle) * reach - hand[1]], far = Math.hypot(...goal), aim = Math.atan2(goal[1], goal[0]);
            const swung = t => ease((clock - LAG * t + PULL) / PULL), fall = 1 - ease((clock - HELD) / FALL), grown = ease(age / GRIP);
            const long = (cat.rest + (far - cat.rest) * ease((clock + PULL * .6) / PULL) * fall) * grown, slack = 1 - Math.min(1, (long - cat.rest) / (far - cat.rest));
            const steps = [], from = aim - BACK * (1 - swung(0)), grip = [Math.cos(from) * 8 * scale, Math.sin(from) * 8 * scale];
            for (let i = 0; i < cat.tails; i++) {
                const side = cat.tails > 1 ? 2 * i / (cat.tails - 1) - 1 : 0, own = 1 - .1 * ((i * 5) % 4) / 3, points = [];
                for (let n = 0; n <= POINTS; n++) {
                    const t = n / POINTS, a = aim - BACK * (1 - swung(t)) + side * cat.spread * (1 + 1.6 * Math.max(0, slack)) * Math.sqrt(t), r = long * own * t;
                    const sway = Math.sin(t * 5.5 + i * 1.9 + age * 9) * 3.4 * t * Math.max(.12, slack);
                    points.push([+(grip[0] + Math.cos(a) * r - Math.sin(a) * sway).toFixed(2), +(grip[1] + Math.sin(a) * r + Math.cos(a) * sway).toFixed(2)]);
                }
                const tip = points.at(-1);
                steps.push({ shape: 'line', points, stroke: 'rgba(12, 2, 6, .9)', line_width: 2.1, line_cap: 'round', line_join: 'round' },
                    { shape: 'line', points, stroke: i % 2 ? '#a8324a' : '#d2566a', line_width: 1.15, line_cap: 'round', line_join: 'round', emits: { strength: .2, reach: 1 } },
                    { shape: 'circle', x: tip[0], y: tip[1], radius: 1.15, fill: '#f0c878', emits: { strength: .35, reach: 3 } });
            }
            const line = (points, stroke, line_width) => ({ shape: 'line', points, stroke, line_width, line_cap: 'round' });
            steps.push(line([[-grip[0] * .5, -grip[1] * .5], grip], '#14060a', 3.4), line([[-grip[0] * .3, -grip[1] * .3], [grip[0] * .8, grip[1] * .8]], '#4a1420', 1.6),
                { shape: 'circle', x: grip[0], y: grip[1], radius: 2, fill: '#d9a044' }, { shape: 'circle', x: -grip[0] * .55, y: -grip[1] * .55, radius: 1.7, fill: '#d9a044' });
            return steps;
        }
    };
}

/** What her garments draw by; written only as it changes. */
export function showTools(entity, pose, out) {
    const claws = pose === 'claw' || pose === 'claw_go';
    if (entity.get('whip_on_hip') !== !out) entity.set('whip_on_hip', !out);
    if (!!entity.get('claws_out') !== claws) entity.set('claws_out', claws);
}
