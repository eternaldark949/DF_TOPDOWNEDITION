// THE CLOTHING DYER: crafted at the workbench for her bedroom, after classic's engine/dyer.js. A `dyer` record
// (shops.json) is its rules: the screen that shows it, what it is paid in (scrap) and its `fee` a piece dyed, its
// `palette` (`[hex, name]` swatches, in the order shown), the outfit colours it dyes (`keys`: an outfit's main
// colours, its top, bottom and shoes and their trim, lining, accent and stripe), the `companions` that follow a
// dyed colour (a seam, a sheen, a shade: kept as far from it as they were from the colour they went with), the
// story `flag` the workbench sets when it is made, and where its `station` stands (`{map, object, at}`).
//
// Dyes are kept by the wardrobe, per outfit (`{key: hex}`), laid over its garments' values by `dyedValues`.
//
//   screen   its values are under `dye`: her scrap and the fee, the outfits she owns (the one picked is put on, so
//            she is seen as she'll look), the picked outfit's pieces with their colours, the palette, and Dye (its
//            cost), Undo choices and Original colours (free; asks once). It sends `dye_outfit` {id}, `dye_piece`
//            {key}, `dye_color` {hex}, `dye_apply`, `dye_undo` and `dye_reset`. Nothing is paid until Dye.

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9_]+:[a-z0-9_]+$/;

/** Checks a `dyer` record (`where` names it in errors) and returns it. */
export function readDyer(record, where = 'dyer') {
    if (!record || record.kind !== 'dyer') throw new TypeError(`${where} is not a dyer record`);
    for (const key of ['name', 'screen', 'hint', 'flag']) if (typeof record[key] !== 'string' || !record[key]) throw new TypeError(`${where}.${key} is text`);
    if (!ID.test(record.scrap ?? '')) throw new TypeError(`${where}.scrap names the item it is paid in`);
    if (!(Number.isInteger(record.fee) && record.fee > 0)) throw new TypeError(`${where}.fee is a whole price above 0`);
    if (!Array.isArray(record.palette) || !record.palette.length || !record.palette.every(s => Array.isArray(s) && HEX.test(s[0]) && typeof s[1] === 'string' && s[1])) throw new TypeError(`${where}.palette lists [hex, name]`);
    if (!Array.isArray(record.keys) || !record.keys.length || !record.keys.every(k => typeof record.labels?.[k] === 'string')) throw new TypeError(`${where}.keys lists the colours it dyes, each with its label`);
    if (!Array.isArray(record.companions) || !record.companions.every(c => typeof c === 'string' && c)) throw new TypeError(`${where}.companions lists suffixes`);
    const S = record.station;
    if (!S || typeof S.map !== 'string' || !ID.test(S.object ?? '') || !(Array.isArray(S.at) && S.at.length === 2 && S.at.every(Number.isFinite))) throw new TypeError(`${where}.station is {map, object, at}`);
    return record;
}

const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const toHex = c => '#' + c.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');

/**
 * A garment's `values` with `dyes` (`{key: hex}`) laid over them: each dyed key takes its colour, and each of its
 * `companions` (`<key>_seam`, ...) keeps the step it had from the key's own colour. Values it does not have stay
 * out, so a dye for a trim this garment lacks changes nothing. A copy; `values` is left alone.
 */
export function dyedValues(values, dyes, companions = []) {
    if (!dyes || !Object.keys(dyes).length) return values;
    const out = { ...values };
    for (const [key, hex] of Object.entries(dyes)) {
        if (!HEX.test(hex) || typeof values[key] !== 'string' || !HEX.test(values[key])) continue;
        out[key] = hex.toLowerCase();
        const own = rgb(values[key]), dyed = rgb(hex);
        for (const suffix of companions) {
            const near = values[`${key}_${suffix}`];
            if (typeof near === 'string' && HEX.test(near)) out[`${key}_${suffix}`] = toHex(rgb(near).map((v, i) => dyed[i] + v - own[i]));
        }
    }
    return out;
}

/** The colours of `item` (a catalog outfit) that `record` dyes, in its keys' order: `[{key, label, color}]`. */
export function dyeSlots(item, record) {
    const own = new Map();
    for (const { values = {} } of item?.wear ?? []) for (const [key, value] of Object.entries(values)) if (!own.has(key) && typeof value === 'string' && HEX.test(value)) own.set(key, value.toLowerCase());
    return record.keys.filter(key => own.has(key)).map(key => ({ key, label: record.labels[key], color: own.get(key) }));
}

/**
 * The dyer `rules` (a `dyer` record id) on `engine`'s UI. `player` is her state (her `inventory`, for scrap);
 * `wardrobe` her clothes: `{outfits()` (`[{id, name, item}]`, the outfits she owns), `outfit()` (the one she
 * wears), `wearOutfit(id)`, `dyes(id)`, `setDyes(id, dyes)`, `tryOn(id, dyes)` (shows dyes not yet paid for, null
 * to stop)`}`. Returns `{open(), pick(id), piece(key), color(hex), apply(), undo(), reset(), changes(), state()}`.
 */
export function dyer({ engine, player, wardrobe, notify = () => {}, rules = 'shops:clothing_dyer' }) {
    const ui = engine.ui, record = readDyer(engine.directory.assets.getResource(rules), rules), bag = player.inventory;
    const scrap = () => bag.count(record.scrap);
    let open_ = false, outfit = null, slot = null, pending = {}, resetting = false;
    const item = () => wardrobe.outfits().find(o => o.id === outfit)?.item ?? null;
    const slots = () => dyeSlots(item(), record);
    /** The colour `key` wears now: its dye, else the outfit's own (and with this visit's choices, if `withPending`). */
    function colorOf(key, withPending = true) {
        if (withPending && pending[key]) return pending[key];
        return wardrobe.dyes(outfit)?.[key] ?? slots().find(s => s.key === key)?.color ?? null;
    }
    /** The pieces whose chosen colour differs from what they wear now. */
    const changes = () => Object.keys(pending).filter(key => pending[key] !== colorOf(key, false));
    function show() {
        if (!ui || !open_) return;
        const changed = changes(), cost = changed.length * record.fee, dyed = Object.keys(wardrobe.dyes(outfit) ?? {}).length, now = colorOf(slot);
        const name = item()?.name ?? '';
        ui.setValue('dye', {
            name: record.name, scrap_text: `${scrap()} scrap`, fee_text: `${record.fee} scrap a piece`, hint: record.hint, outfit: name,
            dyed_text: dyed ? `${dyed} piece${dyed > 1 ? 's' : ''} dyed` : 'Its own colours',
            outfits: wardrobe.outfits().map(o => ({ id: o.id, text: o.name, on: o.id === outfit })),
            pieces: slots().map(s => ({ key: s.key, text: s.label, color: colorOf(s.key), on: s.key === slot, changed: changed.includes(s.key) })),
            piece: record.labels[slot] ?? '', piece_color: now ?? '',
            palette: record.palette.map(([hex, label]) => ({ hex, name: label, on: hex.toLowerCase() === now })),
            apply_text: changed.length ? `Dye ${changed.length} · ${cost} scrap` : 'Dye', can_apply: changed.length > 0 && scrap() >= cost,
            can_undo: changed.length > 0, can_reset: dyed > 0, reset_text: resetting ? 'Sure?' : 'Original colours'
        });
    }
    function preview() { wardrobe.tryOn(outfit, changes().length ? Object.fromEntries(changes().map(k => [k, pending[k]])) : null); }
    /** Picks the outfit `id` to dye (one she owns): she puts it on. */
    function pick(id) {
        if (!wardrobe.outfits().some(o => o.id === id)) return false;
        if (outfit && changes().length) wardrobe.tryOn(outfit, null);
        outfit = id; pending = {}; resetting = false;
        if (wardrobe.outfit() !== id) wardrobe.wearOutfit(id);
        slot = slots()[0]?.key ?? null;
        show();
        return true;
    }
    function open() {
        open_ = true;
        const worn = wardrobe.outfit(), mine = wardrobe.outfits();
        pick(mine.some(o => o.id === worn) ? worn : mine[0]?.id);
        show();
    }
    function close() { if (outfit) wardrobe.tryOn(outfit, null); open_ = false; pending = {}; resetting = false; }
    /** Picks the piece `key` to dye. */
    function piece(key) { if (slots().some(s => s.key === key)) { slot = key; resetting = false; show(); } }
    /** Chooses `hex` for the piece picked (seen on her, not yet paid for). */
    function color(hex) {
        if (!slot || !HEX.test(hex ?? '')) return;
        pending[slot] = hex.toLowerCase(); resetting = false;
        preview(); show();
    }
    /** Dyes the changed pieces, the fee each. Returns whether it did. */
    function apply() {
        const changed = changes(), cost = changed.length * record.fee;
        if (!changed.length) return false;
        if (scrap() < cost) { notify(`NOT ENOUGH SCRAP (${cost} NEEDED)`); show(); return false; }
        bag.spend(record.scrap, cost);
        const own = new Map(slots().map(s => [s.key, s.color])), dyes = { ...(wardrobe.dyes(outfit) ?? {}) };
        for (const key of changed) { if (pending[key] === own.get(key)) delete dyes[key]; else dyes[key] = pending[key]; }   // (dyed back to its own colour: no dye)
        pending = {};
        wardrobe.tryOn(outfit, null);
        wardrobe.setDyes(outfit, dyes);
        notify(`${(item()?.name ?? '').toUpperCase()}: DYED`);
        show();
        return true;
    }
    /** Drops this visit's choices. */
    function undo() { pending = {}; resetting = false; wardrobe.tryOn(outfit, null); show(); }
    /** Puts the outfit back in its own colours on the second call in a row (free). Returns true once done. */
    function reset() {
        if (!Object.keys(wardrobe.dyes(outfit) ?? {}).length) return false;
        if (!resetting) { resetting = true; show(); return 'asking'; }
        resetting = false; pending = {};
        wardrobe.tryOn(outfit, null); wardrobe.setDyes(outfit, {});
        show();
        return true;
    }

    if (ui) {
        ui.on('open', ({ screen }) => { if (screen === record.screen) open(); });
        ui.on('close', ({ screen }) => { if (screen === record.screen) close(); });
        const when = fn => data => { if (open_) fn(data?.data ?? {}); };
        ui.on('dye_outfit', when(d => pick(d.id)));
        ui.on('dye_piece', when(d => piece(d.key)));
        ui.on('dye_color', when(d => color(d.hex)));
        ui.on('dye_apply', when(() => apply()));
        ui.on('dye_undo', when(() => undo()));
        ui.on('dye_reset', when(() => reset()));
    }
    return { open, close, pick, piece, color, apply, undo, reset, changes, rules: record, state: () => ({ outfit, slot, pending: { ...pending } }) };
}
