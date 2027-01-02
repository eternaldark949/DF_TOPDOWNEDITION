// HER CHARACTER PAGE: who she is, what she wears, her stats, what she is under and her fitted augments, after classic's
// Character screen (renderCharacterScreen, engine/screens-ui.js). A `character_sheet` record (`character:sheet`) says what
// it lists; this only reads what the game already keeps (her status effects, her bag, her wardrobe) and changes nothing.
// A stat is a property her status effects change, from the same base the game itself starts from, so the page shows what
// a flit really costs her now and what it would cost with nothing on her.

const fail = (where, what) => { throw new TypeError(`${where}: ${what}`); };
const text = v => typeof v === 'string' && !!v;
const HOLDER = 'player';

/** Checks a `character_sheet` record and returns it, each stat's base looked up (`{resource, field}`, or a plain number, or the name of a base the game hands over). */
export function readSheet(registry, id = 'character:sheet', bases = {}) {
    const sheet = registry.getResource(id);
    if (sheet?.kind !== 'character_sheet') fail(id, 'is not a character_sheet record');
    for (const key of ['name', 'line', 'home', 'city']) if (!text(sheet[key])) fail(id, `${key} is text`);
    if (!Array.isArray(sheet.wears) || !sheet.wears.every(w => text(w.category) && text(w.label) && text(w.none))) fail(id, 'wears is [{category, label, none}]');
    for (const [name, p] of Object.entries(sheet.properties ?? {})) if (!text(p.label) || ![undefined, true, false].includes(p.low)) fail(id, `properties.${name} is {label, low?}`);
    const number = (base, at) => {
        const value = typeof base === 'string' ? bases[base] : typeof base === 'object' ? base.field.split('.').reduce((o, k) => o?.[k], registry.getResource(base.resource)) : base;
        return Number.isFinite(value) ? value : fail(at, 'base is a number, a base the game gives, or {resource, field} naming one');
    };
    const stats = (sheet.stats ?? []).map((s, i) => {
        const at = `${id}.stats[${i}]`;
        if (!sheet.properties?.[s.property]) fail(at, 'property names one of properties');
        if (s.per !== undefined && !(s.per > 0)) fail(at, 'per is above 0');
        return { per: 1, unit: '', ...s, ...sheet.properties[s.property], base: number(s.base, at) };
    });
    return { ...sheet, stats };
}

const round = v => String(Math.round(v * 100) / 100);
/** Seconds of the world's clock: "1h 30m left", "12m left". */
function left(seconds) {
    const minutes = Math.floor(seconds / 60), h = Math.floor(minutes / 60);
    return `${h ? `${h}h ` : ''}${minutes ? `${minutes % 60}m` : '<1m'} left`;
}

/**
 * Her page on `engine`: provides the UI value `character`. `player` is her playerState; `worn()` gives the names she wears
 * by category, `weapon()` the name of the one she has out (or null), `bases` the bases only the game's code knows (`walk`).
 */
export function characterSheet({ engine, player, sheet = 'character:sheet', worn = () => ({}), weapon = () => null, bases = {} }) {
    const S = readSheet(engine.directory.assets, sheet, bases), nameOf = id => player.inventory.item(id).name;
    // (the same arrays and rows each look, changed in place: a new list would build the page again under a finger)
    const wears = S.wears.map(w => ({ id: w.category, label: w.label, value: '' }));
    const stats = S.stats.map(s => ({ id: s.property, label: s.label, was: '', value: '', unit: s.unit, tone: '', changed: false }));
    const gear = ['Weapon', 'Attachments', 'Stims', 'Currency', 'Scrap'].map(label => ({ id: label.toLowerCase(), label, value: '', unit: '' }));
    const set = (id, value, unit = '') => Object.assign(gear.find(g => g.id === id), { value, unit });
    let buffs = [], key = '';

    /** What an effect does to her, a chip each: "▲ Speed ×1.2", mint when it helps her and crimson when it does not. */
    const chipsOf = ({ effect, stacks }) => effect.modifiers.filter(m => S.properties[m.property]).map(m => {
        const { label, low = false } = S.properties[m.property], times = m.multiply ** stacks, plus = m.add * stacks, up = times > 1 || plus > 0;
        return { id: m.property, text: `${up ? '▲' : '▼'} ${label} ${times !== 1 ? `×${round(times)}` : `${plus > 0 ? '+' : ''}${round(plus)}`}`, tone: up !== low ? 'good' : 'bad' };
    });
    function buffsNow() {
        const timed = player.status.active(HOLDER).filter(e => e.left !== null);   // (an augment or a Resonance rank has no end: not a buff)
        const now = timed.map(e => `${e.id}×${e.stacks}`).join();
        if (now !== key) {
            key = now;
            buffs = timed.map(e => ({ id: e.id, name: e.stacks > 1 ? `${e.effect.name} ×${e.stacks}` : e.effect.name, icon: e.effect.icon, color: e.effect.color ?? '#f0a6c8', left: '', chips: chipsOf(e) }));
        }
        timed.forEach((e, i) => { buffs[i].left = left(e.left); });
        return buffs;
    }

    engine.ui?.provide('character', () => {
        const on = worn(), moves = engine.ui.getValue('moves');
        for (const [i, w] of S.wears.entries()) wears[i].value = on[w.category]?.join(', ') || w.none;
        for (const [i, s] of S.stats.entries()) {
            const now = player.value(s.property, s.base), changed = Math.abs(now - s.base) > .001;
            Object.assign(stats[i], { changed, was: round(s.base / s.per), value: round(now / s.per), tone: !changed ? '' : (now > s.base) !== !!s.low ? 'good' : 'bad' });
        }
        set('weapon', weapon() ?? 'Unarmed');
        set('attachments', player.attachments().map(nameOf).join(', ') || 'None');
        set('stims', `${moves?.boosters ?? 0} / ${moves?.max_boosters ?? 0}`);
        set('currency', player.money.toLocaleString('en-US'), 'PP');
        set('scrap', player.inventory.count(S.scrap).toLocaleString('en-US'));
        return { name: S.name, line: S.line, home: S.home, city: S.city, health_text: `${Math.ceil(player.health)} / ${player.max_health}`, wears, stats, gear, buffs: buffsNow() };
    });
    return { sheet: S };
}
