// SPEECH: what people say over their heads, after classic's pedestrian quips and 949's emotes (entities/pedestrians.js
// `tryQuip`, `hearNoise`, `reactToEmote`; engine/player-draw-input.js `firePlayerEmote`). She never speaks: she makes a
// face in a bubble, and whoever is nearest answers in words.
//
//   lines     people of no name (the street's walkers, a venue's guests) say a line now and then: about a hostile near
//             them (`danger`), her drawn gun in front of them (`weapon`), else street talk (`roaming`), at `chance` a
//             second. Who is there is asked of the world's grid every `every` s, and only those on screen speak.
//   at once   bumped into by her on foot (`bumped`), a loud noise of hers (`danger`, likelier the closer), her car
//             going past close and fast (`near_miss`) or into them (`hit`); pulled out of their car (`pulled`), riding along
//             in it with her (`ridden`) and let out of it (`freed`);
//             standing there shouting (`angry`), going for her (`fight`) and laid out (`beaten`).
//             Whoever minds a door welcomes who arrives at it (`greet`, arrivals.mjs).
//   emotes    `emote(id)` puts one of her `emotes` over her head; after `emote.answer` s the nearest person within
//             `emote.reach` answers it: a named person with `answers` in their own words, anyone else from the lines.
//   voices    a cast record's `voice` names a set of lines of its own (a hotel's robots): whoever has it says those instead
//             of the street's, a named person too; what the voice lacks comes from the street's.
//   bumps     a voice may have `bumps` (`{again, forget, then}`): bumped again and again, its owner minds it more each time.
//             The first bump gets a `bumped` line, each after it the next set of `then` (the last set from there on), at
//             once and over whatever they were saying; bumps within `again` s of the last count as the same one, and
//             after `forget` s without any it starts over.
//   told      `tell(entity, talks)` is what someone says when talked to: one of their talks, its beats one after another.
//   manners   a line stays up for the time it takes to read, its speaker then keeps quiet for `cooldown` s, nobody says
//             a line someone else is saying, at most `most` talk at once, and none within `gap` of another (nor of her).
//
// The game keeps the bubbles; a page draws them (`bubbles()`: world positions, words, colours, scale) in one of the
// `speech_looks` record's looks. A `speech` record holds every number and every word.

const pair = (value, where) => { if (!(Array.isArray(value) && value.length === 2 && value.every(v => Number.isFinite(v) && v >= 0))) throw new TypeError(`${where} is two numbers`); };
const positive = (value, where) => { if (!(Number.isFinite(value) && value > 0)) throw new TypeError(`${where} is a number above 0`); };
const share = (value, where) => { if (!(Number.isFinite(value) && value >= 0)) throw new TypeError(`${where} is a number >= 0`); };
const words = (value, where) => { if (!Array.isArray(value) || !value.length || value.some(v => typeof v !== 'string' || !v)) throw new TypeError(`${where} is a list of lines`); };
const COLOR = /^#[0-9a-f]{6}$/i;
const LINES = ['roaming', 'weapon', 'danger', 'bumped', 'near_miss', 'hit', 'pulled', 'ridden', 'freed', 'angry', 'fight', 'beaten', 'greet'];
const POP_IN = 8 / 60, POP_OUT = 10 / 60;   // (classic's 8 and 10 frames)

/** Checks a `speech` record and returns it. */
export function readSpeech(record, where = 'speech') {
    if (!record || record.kind !== 'speech') throw new TypeError(`${where} is not a speech record`);
    for (const name of ['most', 'range', 'every', 'grace', 'danger_reach', 'weapon_reach']) positive(record[name], `${where}.${name}`);
    pair(record.gap, `${where}.gap`); pair(record.cooldown, `${where}.cooldown`); pair(record.emote?.answer, `${where}.emote.answer`);
    if (typeof record.team !== 'string') throw new TypeError(`${where}.team names the hostiles' team`);
    for (const [group, names] of Object.entries({ above: ['person', 'her'], size: ['text', 'least', 'most'], read: ['base', 'letter', 'most'], near_miss: ['speed', 'reach'], emote: ['seconds', 'reach'], noise: ['least'] })) for (const name of names) positive(record[group]?.[name], `${where}.${group}.${name}`);
    for (const name of ['roaming', 'weapon', 'danger']) share(record.chance?.[name], `${where}.chance.${name}`);
    for (const name of ['chance', 'closer']) share(record.noise[name], `${where}.noise.${name}`);
    share(record.near_miss.chance, `${where}.near_miss.chance`);
    for (const name of ['person', 'danger']) if (!COLOR.test(record.tones?.[name] ?? '')) throw new TypeError(`${where}.tones.${name} is '#rrggbb'`);
    if (!Array.isArray(record.emotes) || !record.emotes.length) throw new TypeError(`${where}.emotes lists her emotes`);
    for (const [i, e] of record.emotes.entries()) for (const key of ['id', 'label', 'path']) if (typeof e[key] !== 'string' || !e[key]) throw new TypeError(`${where}.emotes[${i}].${key} is text`);
    const emotes = record.emotes.map(e => e.id);
    for (const name of [...LINES, ...emotes]) words(record.lines?.[name], `${where}.lines.${name}`);
    if (!Array.isArray(record.alarmed) || record.alarmed.some(name => !LINES.includes(name))) throw new TypeError(`${where}.alarmed names lines`);
    for (const [id, sets] of Object.entries(record.answers ?? {})) for (const [emote, lines] of Object.entries(sets)) {
        if (!emotes.includes(emote)) throw new TypeError(`${where}.answers.${id} answers an emote she lacks: ${emote}`);
        words(lines, `${where}.answers.${id}.${emote}`);
    }
    for (const [id, set] of Object.entries(record.voices ?? {})) for (const [line, lines] of Object.entries(set)) {
        if (line === 'bumps') {
            const at = `${where}.voices.${id}.bumps`;
            positive(lines?.again, `${at}.again`); positive(lines.forget, `${at}.forget`);
            if (lines.forget <= lines.again) throw new TypeError(`${at}.forget is longer than again`);
            if (!Array.isArray(lines.then) || !lines.then.length) throw new TypeError(`${at}.then lists sets of lines`);
            lines.then.forEach((some, i) => words(some, `${at}.then[${i}]`));
            continue;
        }
        if (!LINES.includes(line) && !emotes.includes(line)) throw new TypeError(`${where}.voices.${id} has no such line: ${line}`);
        words(lines, `${where}.voices.${id}.${line}`);
    }
    return record;
}

/** Checks a `speech_looks` record and returns it. */
export function readSpeechLooks(record, where = 'speech_looks') {
    if (!record || record.kind !== 'speech_looks') throw new TypeError(`${where} is not a speech_looks record`);
    if (!Array.isArray(record.looks) || !record.looks.length || record.looks.some(l => typeof l?.id !== 'string' || typeof l.label !== 'string')) throw new TypeError(`${where}.looks lists {id, label}`);
    if (!record.looks.some(l => l.id === record.default)) throw new TypeError(`${where}.default names one of its looks`);
    words(record.css, `${where}.css`);
    return record;
}

/**
 * Speech on `engine` from the `speech` record. `her()` is her entity; `who(entity)` a named person's
 * `{id, name, color, quiet}` or null (a person of no name); `armed()` whether her gun is out; `car()` the car she
 * drives, or null; `quiet()` stops everyone (a scene, the setting off). Registers the system `speech` and provides the
 * UI value `speech` for her emotes' row: `{emotes: [{id, label}], open}`. Returns:
 *   bubbles()          what to draw: `{id, at, text, emote, kind ('person', 'named', 'danger' or 'her'), name, color, scale}`
 *   emote(id)          her emote; false while everyone is quiet
 *   say(entity, text, {kind, name, color})   a line over anyone's head
 *   tell(entity, talks, {name, color})   one of `talks` (a line, or a list of beats), the next one each time; false while quiet
 *   hear(at, reach)    a noise of hers
 *   alarm(entity, line)  one of the lines, said now (`hit`: her car went into them)
 */
export function speech({ engine, record = 'speech:speech', her, who = () => null, armed = () => false, car = () => null, quiet = () => false, open = () => false, random = Math.random }) {
    const S = readSpeech(engine.directory.assets.getResource(record), record), physics = engine.basement.physics, camera = engine.basement.camera;
    const faces = new Map(S.emotes.map(e => [e.id, e]));
    const live = [], rests = new WeakMap(), busy = new Map();   // the bubbles up; who rests till when; which line is said till when
    let now = 0, look_at = 0, next = 1, answer = null, telling = null;
    const bumps = new WeakMap();   // who has been bumped how often in a row, and when last
    const told = new WeakMap();   // which of their talks each person says next

    const between = ([low, high]) => low + random() * (high - low);
    const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const usable = e => e && !e.destroyed && e.kind === 'character' && e.visible !== false && !e.get('dead');
    const talking = entity => live.some(b => b.entity === entity);
    const rested = entity => !talking(entity) && !(rests.get(entity) > now);
    function onScreen(entity) {
        const v = camera.getVisibleBounds(), [x, y] = entity.position;
        return x > v.left && x < v.right && y > v.top && y < v.bottom;
    }
    /** Room for a line over `entity`: not too many talking, and none (nor she) too close beside it. */
    function room(entity) {
        if (live.length >= S.most) return false;
        const [x, y] = entity.position, apart = b => Math.abs(b.entity.position[0] - x) >= S.gap[0] || Math.abs(b.entity.position[1] - y) >= S.gap[1];
        return live.every(b => b.emote || apart(b));
    }
    function say(entity, text, { kind = 'person', name = null, color = S.tones.person } = {}) {
        const seconds = Math.min(S.read.most, S.read.base + text.length * S.read.letter);
        live.push({ id: next++, entity, text, emote: null, kind, name, color, since: now, seconds });
        rests.set(entity, now + seconds + between(S.cooldown)); busy.set(text, now + seconds + S.grace);
    }
    const pick = lines => { const free = lines.filter(text => !(busy.get(text) > now)); return free.length ? free[Math.floor(random() * free.length) % free.length] : null; };
    const wordsOf = (entity, line) => S.voices?.[entity.get('voice')]?.[line] ?? S.lines[line];
    /** Someone says one of `line`'s lines (or of `from`), in their own voice if they have one. */
    function speak(entity, line, from = wordsOf(entity, line)) {
        if (!room(entity) || !onScreen(entity)) return false;
        const text = pick(from); if (!text) return false;
        const alarmed = S.alarmed.includes(line), person = who(entity);
        if (person && !alarmed) { say(entity, text, { kind: 'named', name: person.name, color: person.color }); return true; }
        say(entity, text, { kind: alarmed ? 'danger' : 'person', color: alarmed ? S.tones.danger : S.tones.person });
        return true;
    }
    /** The people round a point, asked of the world's grid: `{entity, person}` (`person` null for one of no name). */
    function near(at, reach) {
        const found = [], me = her();
        for (const { entity, body } of physics.peruseNearbyEntities(at, { near_range: reach })) {
            const e = entity ?? physics.elements.getEntityForBody(body);
            if (e !== me && usable(e)) found.push(e);
        }
        return found;
    }
    const seated = e => !!e.parent;   // (in a car: only what happens to them there makes them speak)
    const stranger = e => { if (e.get('team') === S.team || telling?.entity === e) return false; const person = who(e); return !person || (!!S.voices?.[e.get('voice')] && !person.quiet); };

    function chatter() {
        const me = her(); if (!me) return;
        const around = near(me, S.range), foes = around.filter(e => e.get('team') === S.team), drawn = armed(), at_wheel = car();
        const fast = at_wheel && Math.hypot(...at_wheel.linear_velocity) >= S.near_miss.speed;
        for (const e of around) {
            if (live.length >= S.most) return;
            if (seated(e) || !rested(e) || !stranger(e)) continue;
            // her car going past them close and fast (but not into them: that is `hit`)
            if (fast) {
                const [vx, vy] = at_wheel.linear_velocity, dx = e.position[0] - at_wheel.position[0], dy = e.position[1] - at_wheel.position[1], v = Math.hypot(vx, vy);
                const ahead = (dx * vx + dy * vy) / v, aside = Math.abs(dx * vy - dy * vx) / v;
                if (aside < S.near_miss.reach && Math.abs(ahead) < v * S.every && random() < S.near_miss.chance) { speak(e, 'near_miss'); continue; }
            }
            let line = 'roaming';
            if (foes.some(f => distance(f.position, e.position) < S.danger_reach)) line = 'danger';
            else if (drawn && !at_wheel && distance(me.position, e.position) < S.weapon_reach) {
                const a = Math.atan2(me.position[1] - e.position[1], me.position[0] - e.position[0]) - e.rotation;
                if (Math.cos(a) > 0) line = 'weapon';   // (in front of them)
            }
            if (random() < S.chance[line] * S.every) speak(e, line);
        }
    }
    /** Whoever's line is up over `e`, or in its way, gives it up. */
    function makeWay(e) {
        for (let i = live.length - 1; i >= 0; i--) { const b = live[i]; if (!b.emote && Math.abs(b.entity.position[0] - e.position[0]) < S.gap[0] && Math.abs(b.entity.position[1] - e.position[1]) < S.gap[1]) live.splice(i, 1); }
    }
    /** The next beat of what is being told, once the one before has gone. */
    function beat() {
        if (!telling || talking(telling.entity)) return;
        if (!usable(telling.entity) || !telling.beats.length) { telling = null; return; }
        makeWay(telling.entity); say(telling.entity, telling.beats.shift(), telling.as);
    }
    function reply({ emote }) {
        const me = her(); if (!me) return;
        let best = null, reach = S.emote.reach;
        for (const e of near(me, reach)) {
            const person = who(e), d = distance(e.position, me.position);
            if (d > reach || e.get('team') === S.team || talking(e) || person?.quiet || telling?.entity === e || (person && !S.answers?.[person.id]?.[emote] && !S.voices?.[e.get('voice')]?.[emote])) continue;
            best = { e, person }; reach = d;
        }
        if (!best) return;
        const { e, person } = best;
        // (she is addressing them: they answer though they spoke a moment ago, and whoever's line is in the way gives it up)
        makeWay(e);
        const text = pick(S.answers?.[person?.id]?.[emote] ?? wordsOf(e, emote));
        if (text) say(e, text, person ? { kind: 'named', name: person.name, color: person.color } : {});
    }
    function bumped({ body_a, body_b, sensor_only }) {
        if (sensor_only || quiet() || car()) return;
        const me = her(), a = physics.elements.getEntityForBody(body_a), b = physics.elements.getEntityForBody(body_b);
        if (!me || (a !== me && b !== me)) return;
        const other = a === me ? b : a;
        if (!usable(other) || !stranger(other)) return;
        const ladder = S.voices?.[other.get('voice')]?.bumps;
        if (ladder) mind(other, ladder); else if (rested(other)) speak(other, 'bumped');
    }
    /** One more bump of someone who counts them (`bumps`). */
    function mind(entity, { again, forget, then }) {
        const last = bumps.get(entity), row = last && now - last.at < forget ? last.count : 0;
        if (row && now - last.at < again) return;
        makeWay(entity);
        if (speak(entity, 'bumped', row ? then[Math.min(row, then.length) - 1] : undefined)) bumps.set(entity, { count: row + 1, at: now });
    }
    const clear = () => { live.length = 0; busy.clear(); answer = null; telling = null; };

    const row = S.emotes.map(({ id, label }) => ({ id, label }));
    engine.ui?.provide('speech', () => ({ emotes: row, open: open() && !quiet() }));
    engine.registerSystem('speech', {
        attach(context) { context.defer(physics.on('contactBegin', bumped)); },
        afterPhysics(_context, seconds) {
            now += seconds;
            if (quiet()) { if (live.length || answer || telling) clear(); return; }
            for (let i = live.length - 1; i >= 0; i--) if (now - live[i].since >= live[i].seconds || !usable(live[i].entity)) live.splice(i, 1);
            beat();
            if (answer && now >= answer.at) { const due = answer; answer = null; reply(due); }
            if (now >= look_at) { look_at = now + S.every; for (const [text, until] of busy) if (until <= now) busy.delete(text); chatter(); }
        },
        levelLeaving: clear
    });

    return {
        settings: S, say,
        emote(id) {
            const me = her(); if (!faces.has(id)) throw new TypeError(`No emote ${id}`);
            if (quiet() || !me) return false;
            const mine = live.findIndex(b => b.emote); if (mine >= 0) live.splice(mine, 1);
            live.push({ id: next++, entity: me, text: '', emote: id, kind: 'her', name: null, color: '#ffe0a0', since: now, seconds: S.emote.seconds });
            answer = { emote: id, at: now + between(S.emote.answer) };
            return true;
        },
        tell(entity, talks, { name = null, color = S.tones.person } = {}) {
            if (quiet() || !usable(entity)) return false;
            const at = told.get(entity) ?? 0, beats = [talks[at % talks.length]].flat(); told.set(entity, at + 1);
            for (let i = live.length - 1; i >= 0; i--) if (live[i].entity === entity) live.splice(i, 1);
            telling = { entity, beats, as: { kind: name ? 'named' : 'person', name, color } }; beat();
            return true;
        },
        hear(at, reach) {
            if (quiet() || reach < S.noise.least) return;
            for (const e of near(at, Math.min(reach, S.range))) if (!seated(e) && rested(e) && stranger(e) && random() < S.noise.chance + S.noise.closer * (1 - distance(e.position, at) / reach)) speak(e, 'danger');
        },
        alarm(entity, line) {
            if (quiet() || !usable(entity) || !stranger(entity)) return;
            const i = live.findIndex(b => b.entity === entity); if (i >= 0) live.splice(i, 1);   // (whatever they were saying)
            makeWay(entity); speak(entity, line);
        },
        path: id => faces.get(id).path,
        bubbles: () => live.map(b => {
            const age = now - b.since, left = b.seconds - age, [x, y] = b.entity.position;
            const scale = age < POP_IN ? 1 - (1 - age / POP_IN) ** 3 : left < POP_OUT ? Math.max(0, left / POP_OUT) ** 2 : 1;
            return { id: b.id, at: [x, y], above: b.emote ? S.above.her : S.above.person, text: b.text, emote: b.emote, kind: b.kind, name: b.name, color: b.color, scale };
        })
    };
}
