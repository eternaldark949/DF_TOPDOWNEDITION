// ===== LV0 BASEMENT =====
// A MAP VIEW: a stretch of another map seen through a window of this one (a street below a balcony). The stretch is
// built from that map's own data in a standalone world of its own that is never stepped,
// drawn once into packets and let go; what is kept is data. So every look, building, tree, lamp and car it shows is
// the other map's own, and changes whenever its data or its assets do. Building it costs about as much as walking
// into that stretch of the map, so it is done a share at a time (updateState with a budget), by whoever steps it.
import { physicsSystem } from '../physics/index.mjs';
import { cameraSystem, renderSystem, readNight, orderLooks, entityLights } from '../rendering/index.mjs';
import { viewLanes, carKinds, viewTraffic, VIEW_TRAFFIC } from './traffic.mjs';
import { readColor } from '../rendering/colors.mjs';
import { mapInstance } from '../maps/index.mjs';

/** A view's defaults: drawn far under this map's looks, still, and painted no finer than 0.75 px a unit of the other map. */
export const MAP_VIEW = Object.freeze({ turn: 0, parallax: 0, layer: -100, max_density: .75, margin: 160 });
const rect = v => Array.isArray(v) && v.length === 4 && v.every(Number.isFinite) && v[2] > 0 && v[3] > 0;
const point = v => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

/**
 * Reads a view record, or throws:
 *  map       the other map's id (whoever builds the view gives its definition)
 *  from      [x, y, w, h], the stretch of the other map seen, in its units
 *  eye       [x, y], where in the other map the viewer stands: the stretch's walls lean away from it, and it is the
 *            point `at` places (default the middle of `from`)
 *  at        [x, y], where the eye lands in this map
 *  scale     this map's units for one of the other map's (a street seen from high up is small)
 *  turn      degrees the stretch is turned by (180: what lay down the other map lies up this one), default 0
 *  window    [x, y, w, h], where in this map it shows: it is cut to this, and at night it is as dark here as the
 *            other map's own night is
 *  covered   [[x, y, w, h], ...], parts of the window this map's own floor stands over (a bay built out into it): no
 *            lamp from below shows there, and its night is this map's
 *  parallax  0 to 1: how far the stretch follows the camera (0 stays put; 0.35 slides a third as fast, so it reads
 *            as far below), clamped so it never slides past its edges
 *  layer     the look layer it is drawn in (default -100, under this map's floors)
 *  max_density  the most pixels a unit of the other map it is painted at (default 0.75: a stretch is big)
 *  traffic   true (the default) drives the other map's cars along the streets it shows, in its street life's car looks
 *            (its `agents` profiles on the car network); false leaves its streets still
 */
export function readMapView(record, where = 'view') {
    const fail = text => { throw new TypeError(`${where}: ${text}`); };
    if (!record || typeof record !== 'object' || Array.isArray(record)) fail('a view is { map, from, at, scale, window, covered?, eye?, turn?, parallax?, layer?, max_density?, traffic? }');
    if (typeof record.map !== 'string' || !record.map) fail('map is the id of the map seen');
    if (!rect(record.from)) fail('from is [x, y, w, h], the stretch of that map seen');
    if (!rect(record.window)) fail('window is [x, y, w, h], where in this map it shows');
    if (record.covered !== undefined && !(Array.isArray(record.covered) && record.covered.every(rect))) fail('covered is a list of [x, y, w, h], where this map\'s floor stands over the window');
    if (!point(record.at)) fail('at is [x, y], where its eye lands in this map');
    if (record.eye !== undefined && !point(record.eye)) fail('eye is [x, y], where the viewer stands in that map');
    if (!(Number.isFinite(record.scale) && record.scale > 0)) fail('scale is this map\'s units for one of that map\'s, above 0');
    const { turn = MAP_VIEW.turn, parallax = MAP_VIEW.parallax, layer = MAP_VIEW.layer, max_density = MAP_VIEW.max_density } = record;
    if (!Number.isFinite(turn)) fail('turn is degrees');
    if (!(parallax >= 0 && parallax <= 1)) fail('parallax is 0 to 1');
    if (!Number.isFinite(layer)) fail('layer is a look layer');
    if (!(Number.isFinite(max_density) && max_density > 0)) fail('max_density is pixels a unit, above 0');
    if (record.traffic !== undefined && typeof record.traffic !== 'boolean') fail('traffic is true or false');
    const [x, y, w, h] = record.from, eye = record.eye ?? [x + w / 2, y + h / 2];
    return Object.freeze({ map: record.map, from: [...record.from], window: [...record.window], covered: (record.covered ?? []).map(r => [...r]), at: [...record.at], eye: [...eye], scale: record.scale, turn, parallax, layer, max_density, traffic: record.traffic ?? true });
}

// Its camera draws one tile while standing at the eye: the walls lean from the eye, and only what the tile shows is drawn.
class tileCamera extends cameraSystem {
    tile = null;
    getView(blend = 1) { const v = super.getView(blend); return this.tile ? { ...v, bounds: this.tile } : v; }
    getVisibleBounds({ blend = 1, margin = 0 } = {}) { if (!this.tile) return super.getVisibleBounds({ blend, margin }); const b = this.tile; return Object.freeze({ left: b.left - margin, top: b.top - margin, right: b.right + margin, bottom: b.bottom + margin }); }
}
const LIGHT_SHAPES = new Set(['point']);
const multiply = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]], add2 = (a, b) => [a[0] + b[0], a[1] + b[1]];
// which of four ways a heading runs: 0 along +x, 1 along +y, 2 along -x, 3 along -y
const headingKey = heading => ((Math.round(heading / (Math.PI / 2)) % 4) + 4) % 4;
const apply = (m, [x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/**
 * One view, built a share at a time and then kept as data. `definition` is the other map's definition and
 * `map_options` what its mapInstance takes (door kinds, how objects are made); `asset_library` is the data source both
 * maps draw from. `updateState({budget_ms})` builds: first the stretch's regions, then its things' looks a few at a
 * time (by day, and at night what shines through the dark), and lets the world go once the last is drawn. `ready` says
 * it is done. Then `pictures(camera)` and `lights(camera)` give what to draw where the camera is.
 */
export class mapView {
    static #count = 0;
    #definition; #options; #source; #world = null; #map = null; #camera = null; #render = null; #todo = null; #day = []; #shines = [];
    day = []; shines = []; lights_kept = []; ready = false; serial = ++mapView.#count; traffic = null; #sprites = new Map();
    constructor({ view, definition, map_options = {}, asset_library }) {
        this.view = readMapView(view); this.#definition = definition; this.#options = map_options; this.#source = asset_library;
        if (!definition?.size) throw new TypeError(`A view of ${this.view.map} needs that map's definition`);
        this.night = definition.night ? readNight(definition.night) : null;
    }
    /** How much of the stretch is drawn, 0 to 1. */
    get progress() { return this.ready ? 1 : this.#todo ? (this.#todo.total - this.#todo.left.length) / (this.#todo.total + 1) : 0; }
    /**
     * Makes the stretch's world from the other map's data, with nothing in it built yet (a level calls it as it enters,
     * behind the level change: making a map's world costs about what entering that map does). updateState calls it if
     * no one has.
     */
    prepare() {
        if (this.ready || this.#world) return this;
        const [x, y, w, h] = this.view.from, margin = MAP_VIEW.margin;
        this.#world = new physicsSystem({ asset_library: this.#source });
        // (built round nowhere: updateState builds the stretch's regions, a share at a time)
        this.#map = new mapInstance(this.#world, this.#definition, { ...this.#options, focus: [x - 1e6, y - 1e6] });
        const [ex, ey] = this.view.eye, half = Math.max(Math.abs(ex - x), Math.abs(x + w - ex), Math.abs(ey - y), Math.abs(y + h - ey)) + margin;
        this.#camera = new tileCamera({ position: this.view.eye, viewport: { width: 2 * half, height: 2 * half } });
        this.#camera.tile = { left: x - margin, top: y - margin, right: x + w + margin, bottom: y + h + margin };
        this.#render = new renderSystem({ physics_system: this.#world, camera: this.#camera }).setStillPictures(false);
        if (this.#definition.height_view) this.#render.setHeightView(this.#definition.height_view);
        return this;
    }
    /**
     * Builds the stretch's regions, then draws its things' looks a few at a time, until `budget_ms` is spent. Returns
     * whether it is ready.
     */
    updateState({ budget_ms = 4, now = () => performance.now() } = {}) {
        if (this.ready) return true;
        this.prepare();
        const t0 = now(), spent = () => now() - t0 >= budget_ms;
        if (!this.#todo) {
            const [x, y, w, h] = this.view.from;
            const { pending } = this.#map.setFocus([[x + w / 2, y + h / 2]], { radius: Math.hypot(w, h) / 2 + MAP_VIEW.margin, keep: 0, budget_ms: Math.max(0, budget_ms - (now() - t0)), now });
            if (pending) return false;
            const left = this.#render.getVisibleEntities({ blend: 1 }).map(hit => hit.entity).filter(Boolean);
            // then its traffic's cars, each kind drawn once for each way its lanes run
            if (this.view.traffic) {
                const r = VIEW_TRAFFIC.reach, lanes = viewLanes(this.#definition.streets, [x - r, y - r, x + w + r, y + h + r]), kinds = carKinds(this.#definition.agents);
                if (lanes.length && kinds.length) {
                    this.#lanes = lanes; this.#kinds = kinds;
                    const ways = new Map(); for (const lane of lanes) { const k = headingKey(lane.heading); if (!ways.has(k)) ways.set(k, lane); }
                    for (let i = 0; i < kinds.length; i++) for (const [k, lane] of ways) left.push(() => this.#drawCar(i, k, lane));
                }
            }
            this.#todo = { left, total: left.length };
            if (spent()) return false;
        }
        // its things a few at a time: each drawn by day, and at night for what shines through the dark (lit windows)
        while (this.#todo.left.length) {
            if (typeof this.#todo.left[0] === 'function') { this.#todo.left.shift()(); if (spent()) return false; continue; }
            const batch = this.#todo.left.splice(0, 1);
            this.#day.push(...this.#render.collectLooks(1, { only: batch }).packets);
            if (this.night) for (const o of this.#render.collectLooks(1, { only: batch, covers: this.night.covers }).over) if (o.over === 'shine') this.#shines.push(o.packet);
            if (spent()) return false;
        }
        this.day = orderLooks(this.#day); this.shines = this.#shines; this.#day = []; this.#shines = [];
        if (this.#lanes && this.#sprites.size) {
            const drawn = [...new Set([...this.#sprites.keys()].map(key => Number(key.split(':')[0])))], kinds = drawn.map(i => this.#kinds[i]);
            this.#carKinds = drawn; this.traffic = new viewTraffic({ lanes: this.#lanes, kinds, settings: this.#definition.agents?.settings?.signals ?? {} });
        }
        if (this.night) this.lights_kept = this.#render.visibleLights(1, { margin: 0 }).filter(l => LIGHT_SHAPES.has(l.shape));
        this.dispose();
        return this.ready = true;
    }
    #lanes = null; #open = null; #kinds = null; #carKinds = [];
    // One kind of car drawn heading one way: made where a lane of that way runs through the stretch, drawn alone, its
    // lights kept, and taken away again.
    #drawCar(i, way, lane) {
        const kind = this.#kinds[i], s = Math.min(lane.length - 1, Math.max(0, lane.length / 2)), at = [lane.a[0] + lane.u[0] * s, lane.a[1] + lane.u[1] * s];
        const elements = this.#world.elements, look = this.#source?.resolveTemplate?.(kind.template)?.look;
        let car;
        try { car = elements.createEntity({ template: kind.template, position: at, rotation: way * Math.PI / 2, ...(look ? { look: { ...look, values: { ...look.values, ...kind.values } } } : {}) }); }
        catch { return; }   // (a template this world cannot make draws no car)
        const keep = this.#camera.tile, reach = 400;
        this.#camera.tile = { left: at[0] - reach, top: at[1] - reach, right: at[0] + reach, bottom: at[1] + reach };
        const packets = this.#render.collectLooks(1, { only: [car] }).packets;
        const lights = entityLights(car, { view: this.#render.heightViewAt(1) }).filter(l => LIGHT_SHAPES.has(l.shape) && !l.ground)
            .map(({ polygon, origin, shadows, at_height, ...l }) => ({ ...l, position: sub2(l.position, at), base: sub2(l.base ?? l.position, at) }));
        this.#camera.tile = keep; car.destroy();
        if (packets.length) this.#sprites.set(`${i}:${way}`, { packets, origin: at, lights });
    }
    /** Moves its traffic on by `seconds` (a level calls it each step). */
    step(seconds) { this.traffic?.step(seconds); }
    #cars(blend) {
        const out = [];
        for (const car of this.traffic?.where(blend) ?? []) { const i = this.#carKinds[car.kind], sprite = this.#sprites.get(`${i}:${headingKey(car.heading)}`); if (sprite) out.push({ ...car, i, sprite }); }
        return out;
    }
    /**
     * Picture packets for its cars where the camera is, between their last two steps (`blend`): each kind's look for
     * the way it heads, at its place along its lane, cut to the window, just over the view's own look.
     */
    cars(camera, { resolve = packets => packets, opacity = 1, blend = 1 } = {}) {
        if (!this.ready || !this.traffic) return [];
        const m = this.matrix(camera), [wx, wy, ww, wh] = this.view.window, clips = [{ geometry: { type: 'rect', size: [ww, wh] }, transform: [1, 0, 0, 1, wx + ww / 2, wy + wh / 2] }];
        return this.#cars(blend).map(({ i, heading, position, sprite }) => {
            const [ox, oy] = sprite.origin, way = headingKey(heading);
            return { type: 'picture', layer: this.view.layer, depth: .5, opacity, clips, picture: { key: `map_view:${this.serial}:car:${i}:${way}`, bounds: [ox - 300, oy - 300, 600, 600],
                matrix: multiply(m, [1, 0, 0, 1, position[0] - ox, position[1] - oy]), eager: true, max_density: this.view.max_density, build: () => resolve(sprite.packets) } };
        });
    }
    /**
     * The matrix that draws the other map's units in this one with the camera centred at `camera` ([x, y], this map's):
     * the eye at `at`, turned and scaled, slid by `parallax` of the camera's way from `at`, no further than the stretch
     * reaches past the window (or, where it is narrower than the window, no further than keeps it inside).
     */
    matrix(camera = this.view.at) {
        const { at, eye, scale, turn, parallax, from, window } = this.view, a = turn * Math.PI / 180, c = Math.cos(a) * scale, s = Math.sin(a) * scale;
        const base = multiply([c, s, -s, c, at[0], at[1]], [1, 0, 0, 1, -eye[0], -eye[1]]);
        if (!parallax || !point(camera)) return base;
        // how far the stretch can slide each way and still cover the window: its corners in this map, against the window's
        const corners = [[from[0], from[1]], [from[0] + from[2], from[1]], [from[0], from[1] + from[3]], [from[0] + from[2], from[1] + from[3]]].map(p => apply(base, p));
        const lo = [Math.min(...corners.map(p => p[0])), Math.min(...corners.map(p => p[1]))], hi = [Math.max(...corners.map(p => p[0])), Math.max(...corners.map(p => p[1]))];
        // (a stretch wider than the window slides while it still covers it; a narrower one while it stays inside it)
        const clamp = (v, i) => { const a = window[i] + window[i + 2] - hi[i], b = window[i] - lo[i]; return Math.max(Math.min(a, b), Math.min(Math.max(a, b), v)); };
        const dx = clamp((camera[0] - at[0]) * parallax, 0), dy = clamp((camera[1] - at[1]) * parallax, 1);
        return [base[0], base[1], base[2], base[3], base[4] + dx, base[5] + dy];
    }
    /**
     * The picture packet of its `part` where the camera is: 'day', its looks (drawn under this map's at its `layer`), or
     * 'night', what shines through the dark (drawn after the night). `resolve` turns its packets into what a picture
     * builds (renderSystem.picturePackets). Cut to the window, or to the `window` given (one box of
     * its `open` ones, for what is laid over the night). Null until it is ready, or when it has nothing to draw.
     */
    picture(camera, { part = 'day', resolve = packets => packets, opacity = 1, window = this.view.window } = {}) {
        const packets = part === 'day' ? this.day : this.shines;
        if (!this.ready || !packets.length) return null;
        const [wx, wy, ww, wh] = window;
        return { type: 'picture', layer: this.view.layer, opacity, clips: [{ geometry: { type: 'rect', size: [ww, wh] }, transform: [1, 0, 0, 1, wx + ww / 2, wy + wh / 2] }],
            picture: { key: `map_view:${this.serial}:${this.view.map}:${part}`, bounds: this.view.from, matrix: this.matrix(camera), eager: true, max_density: this.view.max_density, build: () => resolve(packets) } };
    }
    /** The lights its lamps throw at night, where the camera is: in this map, as big as `scale` makes them, stamped (they slide). */
    lights(camera, { blend = 1 } = {}) {
        if (!this.ready) return [];
        const m = this.matrix(camera), k = this.view.scale, [wx, wy, ww, wh] = this.view.window;
        const out = [], moving = this.#cars(blend).flatMap(({ position, sprite }) => sprite.lights.map(l => ({ ...l, position: add2(l.position, position), base: add2(l.base, position) })));
        for (const l of [...this.lights_kept, ...moving]) {
            const position = apply(m, l.position), base = apply(m, l.base ?? l.position);
            if (base[0] < wx || base[0] > wx + ww || base[1] < wy || base[1] > wy + wh || this.view.covered.some(([x, y, w, h]) => base[0] > x && base[0] < x + w && base[1] > y && base[1] < y + h)) continue;
            const { polygon, origin, shadows, at_height, ...rest } = l;
            out.push({ ...rest, position, base, radius: (l.radius ?? 0) * k, ...(l.inner_radius ? { inner_radius: l.inner_radius * k } : {}), still: 'stamp' });
        }
        return out;
    }
    /** What of its window is open to it, as `[x, y, w, h]` boxes: all of it, less what this map's floor stands over (`covered`). */
    get open() {
        return this.#open ??= this.view.covered.reduce((left, [cx, cy, cw, ch]) => left.flatMap(([x, y, w, h]) => {
            const x0 = Math.max(x, cx), x1 = Math.min(x + w, cx + cw), y0 = Math.max(y, cy), y1 = Math.min(y + h, cy + ch);
            if (x0 >= x1 || y0 >= y1) return [[x, y, w, h]];
            return [[x, y, w, y0 - y], [x, y1, w, y + h - y1], [x, y0, x0 - x, y1 - y0], [x1, y0, x + w - x1, y1 - y0]].filter(r => r[2] > 0 && r[3] > 0);
        }), [this.view.window]);
    }
    /** How dark its window is at night: the other map's own night tint's alpha (0 with no night). */
    get darkness() { return this.night ? readColor(this.night.tint)[3] : 0; }
    /**
     * Where this map's night (its `tint`) is thinned over the window, as nightAreas gives a room's: `{rects, cut}` so the
     * window is as dark as the other map's own night with the sky that dark (`sky`, 0 to 1, the clock's darkness), or
     * null where nothing is thinned. Cuts are kept to 1/64ths, as a room's are.
     */
    nightArea(tint, sky = 0) {
        const dark = readColor(tint)[3]; if (!(dark > 0)) return null;
        const cut = Math.round((1 - Math.min(1, Math.max(0, sky) * this.darkness / dark)) * 64) / 64;
        return cut > 0 && this.open.length ? { rects: this.open.map(([x, y, w, h]) => ({ x, y, w, h })), cut } : null;
    }
    /** Lets the world go now, built or not (leaving a map before its view is done). */
    dispose() { this.#map?.destroy(); this.#world?.clearWorld(); this.#map = this.#world = this.#render = this.#camera = this.#todo = null; }
}
