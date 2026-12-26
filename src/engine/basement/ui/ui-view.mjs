// ===== LV0 BASEMENT =====
// The UI's drawing: every open screen as page elements over the game, styled by its data's CSS. uiSystem keeps the
// state; this turns it into elements, writes only what changed each poll, plays the transitions and animations
// (Web Animations), and hands mouse and touch back to the system as hover, press, click and input.
import { drawBars, drawSparkline } from './charts.mjs';
import { dragPanel } from './drag.mjs';
import { reorderList } from './reorder.mjs';
import { ANIMATIONS, FLOW, FLOW_WITHIN } from './values.mjs';
import { GRAIN_SIZE, grainPixels, grainOffset } from '../rendering/effects.mjs';   // the one grain texture, as the grain effect draws it

// The root is a size container: screens' CSS sizes to it with cqw / cqh, the part of the page the UI really has, never
// vw / vh, which on a phone's browser measure the screen with its bars hidden and put a menu's foot under them.
const BASE_CSS = `
.ui-root { position: absolute; inset: 0; container-type: size; pointer-events: none; overflow: hidden; z-index: 10; font-family: system-ui, sans-serif; color: #f3eef7; user-select: none; -webkit-user-select: none; }
.ui-root *, .ui-root *::before, .ui-root *::after { box-sizing: border-box; }
.ui-root [hidden] { display: none !important; }
.ui-screen { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
.ui-screen.ui-modal { pointer-events: auto; }
.ui-screen.ui-leaving, .ui-screen.ui-leaving * { pointer-events: none !important; }
.ui-button, .ui-toggle, .ui-slider, .ui-input, .ui-focusable { pointer-events: auto; cursor: pointer; }
.ui-button { padding: 10px 22px; background: rgba(255,255,255,.08); border-radius: 6px; text-align: center; }
.ui-button.is-focus, .ui-toggle.is-focus, .ui-slider.is-focus { background-color: rgba(255,255,255,.22); }
.ui-button.is-inactive, .ui-toggle.is-inactive, .ui-slider.is-inactive { opacity: .4; cursor: default; }
.ui-toggle, .ui-slider { display: flex; justify-content: space-between; gap: 18px; padding: 8px 14px; border-radius: 6px; }
.ui-track { display: block; position: relative; height: 4px; width: 100%; background: rgba(255,255,255,.18); border-radius: 2px; }
.ui-bar { position: relative; min-width: 60px; height: 8px; background: rgba(255,255,255,.15); border-radius: 4px; overflow: hidden; }
.ui-fill { position: absolute; left: 0; top: 0; bottom: 0; background: currentColor; border-radius: inherit; }
.ui-input input { font: inherit; color: inherit; background: rgba(0,0,0,.3); border: 1px solid rgba(255,255,255,.3); border-radius: 4px; padding: 6px 8px; pointer-events: auto; }
.ui-chart-row { display:grid; grid-template-columns:minmax(0,1fr) auto 25%; align-items:center; gap:6px; }
summary.ui-chart-row { cursor:pointer; pointer-events:auto; list-style:none; }
summary.ui-chart-row::-webkit-details-marker { display:none; }
summary.ui-chart-row > :first-child::before { content:''; display:inline-block; width:.55em; height:.55em; border-right:2px solid; border-bottom:2px solid; transform:rotate(-45deg); margin:0 .8em 0 .2em; vertical-align:.12em; }
details[open] > summary.ui-chart-row > :first-child::before { transform:rotate(45deg); vertical-align:.25em; }
.ui-nudge { padding: 0 8px; cursor: pointer; font-size: 1.2em; line-height: 1.4; text-align: center; }
.ui-typed { cursor: text; }
.ui-typed input { width: 100%; min-width: 0; padding: 0; border: 0; border-bottom: 1px solid; background: none; color: inherit; font: inherit; text-align: inherit; outline: none; pointer-events: auto; user-select: text; -webkit-user-select: text; }
.ui-color { position: relative; display: flex; justify-content: space-between; align-items: center; gap: 18px; padding: 8px 14px; border-radius: 6px; pointer-events: auto; cursor: pointer; }
.ui-color.is-focus { background-color: rgba(255,255,255,.22); }
.ui-color.is-inactive { opacity: .4; }
.ui-swatch { width: 34px; height: 18px; border: 1px solid rgba(255,255,255,.5); border-radius: 4px; }
.ui-color input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; pointer-events: auto; }
.ui-panel, .ui-list { display: flex; flex-direction: column; }
`;
const ENTER_EASING = 'cubic-bezier(.2,.85,.25,1)';
// An entrance ends at the item's own look (a greyed item stays grey as it lands), so only where it starts is said.
const arriving = name => ANIMATIONS[name].length === 2 ? [{ ...ANIMATIONS[name][0], offset: 0 }] : ANIMATIONS[name];
const ALIGN = { start: 'flex-start', centre: 'center', end: 'flex-end', stretch: 'stretch' };
// Where an anchor puts an item, and how far it is pulled back over itself so the anchor is its own matching point.
const ANCHOR = {
    top_left: [0, 0], top: [50, 0], top_right: [100, 0], left: [0, 50], centre: [50, 50], right: [100, 50],
    bottom_left: [0, 100], bottom: [50, 100], bottom_right: [100, 100]
};
const kebab = k => k.startsWith('--') ? k : k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());

export class uiView {
    #panels = new Map();
    #leaving = new Map();   // the steady roots of screens closed in this call, by id
    #styles = new Map();   // the shared styles (addStyle), by their CSS
    #document; #handlers; #css = new Map(); #base; #grain = null; #grainStyle = null; #grainTile = null;
    /** `root` is the element to draw in; `handlers` are the system's {hover, press, click, input}. */
    constructor(root, handlers) {
        if (!root?.ownerDocument) throw new TypeError('The UI draws into a page element');
        this.root = root; this.#document = root.ownerDocument; this.#handlers = handlers;
        root.classList.add('ui-root');
        this.#base = this.#style('ui-base', BASE_CSS);
    }
    #style(key, css) { const el = this.#document.createElement('style'); el.dataset.ui = key; el.textContent = css; this.root.prepend(el); return el; }
    /**
     * The film grain (readGrain's record, or null): a layer just under the UI's own, beside it in its parent, so it
     * lays over whatever the page draws there by overlay. It uses the supplied tile and offsets when present.
     * Each pixel is `size` CSS pixels, and the compositor jumps through the offsets `fps` times a second.
     */
    setGrain(grain) {
        this.#grain?.remove(); this.#grain = null; this.#grainStyle?.remove(); this.#grainStyle = null;
        const parent = this.root.parentNode, doc = this.#document; if (!grain || !parent) return;
        if (!grain.tile && !this.#grainTile) { const c = doc.createElement('canvas'); c.width = c.height = GRAIN_SIZE; const g = c.getContext('2d'); if (!g) return; const data = g.createImageData(GRAIN_SIZE, GRAIN_SIZE); data.data.set(grainPixels()); g.putImageData(data, 0, 0); this.#grainTile = c.toDataURL(); }
        const side = (grain.tile?.pixels ?? GRAIN_SIZE) * grain.size, cs = doc.defaultView?.getComputedStyle(this.root), z = Number.parseInt(cs?.zIndex, 10), el = doc.createElement('div');
        el.className = 'ui-grain'; el.setAttribute('aria-hidden', 'true');
        Object.assign(el.style, { position: cs?.position === 'fixed' ? 'fixed' : 'absolute', inset: `-${side}px`, pointerEvents: 'none', backgroundImage: `url(${JSON.stringify(grain.tile?.src ?? this.#grainTile)})`, backgroundSize: `${side}px ${side}px`,
            backgroundRepeat: 'repeat', imageRendering: grain.tile ? 'auto' : 'pixelated', mixBlendMode: 'overlay', opacity: String(grain.amount), willChange: 'transform', ...(Number.isFinite(z) ? { zIndex: String(z - 1) } : {}) });
        if (grain.fps > 0) {
            const offsets = grain.offsets ?? Array.from({ length: 12 }, (_, k) => grainOffset(k, true).map(v => -v));
            const frames = offsets.map(([x, y], k) => `${(k * 100 / offsets.length).toFixed(3)}% { transform: translate(${x * grain.size}px, ${y * grain.size}px); }`).join(' ');
            this.#grainStyle = doc.createElement('style'); this.#grainStyle.dataset.ui = 'grain';
            this.#grainStyle.textContent = `@keyframes ui-grain { ${frames} } .ui-grain { animation: ui-grain ${(offsets.length / grain.fps).toFixed(3)}s steps(1, end) infinite; } @media (prefers-reduced-motion: reduce) { .ui-grain { animation: none; } }`;
            parent.insertBefore(this.#grainStyle, this.root);
        }
        parent.insertBefore(el, this.root); this.#grain = el;
    }
    openScreen(screen) {
        const r = screen.record, el = this.#document.createElement('div');
        el.className = `ui-screen${r.modal ? ' ui-modal' : ''}${r.class ? ' ' + r.class : ''}`; el.dataset.ui = screen.name;
        this.#apply(el, r.style); this.#layout(el, r.layout);
        if (r.css && !this.#css.has(screen.name)) this.#css.set(screen.name, this.#style(`css-${screen.name}`, [r.css].flat().join('\n')));
        screen.element = el;
        for (const node of screen.roots) el.append(this.#build(screen, node));
        for (const node of screen.nodes.values()) node.rebuilt = false;   // (its lists were just built with it: the first poll need not build them again)
        this.root.append(el);
        for (const node of screen.nodes.values()) this.#mountPanel(screen, node);
        // A steady root the screen that just closed also had (the same id) is handed over: it shows at once, as it
        // stood, and only the rest of the screen plays the transition (a sidebar shared by pages holds still).
        const kept = new Set();
        for (const node of screen.roots) {
            const left = node.def.steady && this.#leaving.get(node.id); if (!left) continue;
            left.style.visibility = 'hidden'; this.#leaving.delete(node.id); kept.add(node);
            const scrolled = new Map([...left.querySelectorAll('[data-ui-item]')].filter(e => e.scrollTop > 0).map(e => [e.dataset.uiItem, e.scrollTop]));
            for (const e of node.element.querySelectorAll('[data-ui-item]')) if (scrolled.has(e.dataset.uiItem)) e.scrollTop = scrolled.get(e.dataset.uiItem);
        }
        const t = r.transition?.in;
        if (t && t.kind !== 'none') for (const target of kept.size ? screen.roots.filter(n => !kept.has(n)).map(n => n.element) : [el]) this.#animate(target, this.#frames(t), t.seconds ?? .25, 0, 'cubic-bezier(.2,.8,.25,1)');
        screen.roots.forEach((node, i) => { if (!kept.has(node)) this.#arrive(node, i); });
    }
    #mountPanel(screen, node) {
        if (!node.def.drag_handle) return;
        const handle = node.children.find(child => child.def.id === node.def.drag_handle);
        node.element.style.position = 'absolute';
        this.#panels.set(node, dragPanel(node.element, handle.element, node, value => this.#handlers.input(screen, node, value)));
    }
    #releasePanels(root) {
        for (const [node, panel] of this.#panels) if (root.contains(node.element)) {
            panel.dispose();
            this.#panels.delete(node);
        }
    }
    closeScreen(screen) {
        const el = screen.element; if (!el) return;
        this.#releasePanels(el);
        screen.element = null; el.classList.add('ui-leaving');
        // Its steady roots wait for the rest of this call: a screen opened in it with the same steady root takes them over.
        for (const node of screen.roots) if (node.def.steady && node.element) this.#leaving.set(node.id, node.element);
        if (this.#leaving.size) queueMicrotask(() => this.#leaving.clear());
        const t = screen.record.transition?.out;
        const done = () => el.remove();
        if (t && t.kind !== 'none' && typeof el.animate === 'function') { const a = this.#animate(el, [...this.#frames(t)].reverse(), t.seconds ?? .2, 0, 'ease-in'); a ? a.finished.then(done, done) : done(); }
        else done();
    }
    #frames(t) {
        if (t.kind === 'fade') return ANIMATIONS.fade;
        const d = { left: 'translateX(-40px)', right: 'translateX(40px)', top: 'translateY(-40px)', bottom: 'translateY(40px)' }[t.from ?? 'bottom'];
        return [{ opacity: 0, transform: d }, { opacity: 1, transform: 'none' }];
    }
    #animate(el, frames, seconds, delay = 0, easing = 'ease-out', fill = 'both') {
        if (typeof el.animate !== 'function' || !seconds) return null;
        return el.animate(frames, { duration: seconds * 1000, delay: delay * 1000, easing, fill });
    }
    /**
     * A node and all inside it come in. A `flow` puts what it holds in one line, in the order it stands on the page: each
     * shown item takes the next turn, a container with `flow: true` hands its own items turns in the same line instead of
     * taking one, and hidden items take none. An item's own `enter` still wins (and uses up its turn).
     */
    #arrive(node, i, line = null) {
        if (!node.visible) return;
        const { flow, animations } = node.def;
        if (line && !flow) line.turns.push(animations?.enter ? null : node);
        if (animations?.enter) this.#enter(node, i);
        const own = flow === true ? line : flow ? { ...FLOW, ...flow, turns: [] } : null;
        node.children.forEach((child, at) => this.#arrive(child, at, own));
        if (own && own !== line) this.#play(own);
    }
    // Sends a line in, each at its turn: a long one's turns are closer together, so its last item (a page's Back) is not kept waiting.
    #play({ name, seconds, delay, stagger, easing = ENTER_EASING, turns }) {
        const apart = Math.min(stagger, FLOW_WITHIN / Math.max(1, turns.length - 1));
        turns.forEach((node, turn) => { if (node?.element) this.#animate(node.element, arriving(name), seconds, delay + apart * turn, easing, 'backwards'); });
    }
    // The line a rebuilt container's new items stand in, from its first turn: its own flow, or the one it goes on with.
    #lineOf(node) {
        let at = node; while (at && at.def.flow === true) at = at.parent;
        return at?.def.flow ? { ...FLOW, ...at.def.flow, delay: 0, turns: [] } : null;
    }
    #enter(node, i) {
        const a = node.def.animations?.enter; if (!a || !node.element) return;
        const siblings = node.parent ? node.parent.children : null, at = siblings ? siblings.indexOf(node) : i;
        this.#animate(node.element, arriving(a.name), a.seconds ?? .3, (a.delay ?? 0) + (a.stagger ?? 0) * at, a.easing ?? ENTER_EASING, 'backwards');
    }
    /** Plays an item's animation for a moment (hover, click, focus). */
    play(node, moment) { const a = node.def.animations?.[moment]; if (a && node.element) this.#animate(node.element, ANIMATIONS[a.name], a.seconds ?? .25, a.delay ?? 0, a.easing ?? 'ease-out', 'none'); }
    /** Puts the page's own typing focus in an input item. */
    edit(node) {
        const input = node.element?.querySelector('input'); input?.focus();
        if (node.def.type === 'color') try { input?.showPicker?.(); } catch { /* a page opens its picker only from a press of its own */ }
    }
    #layout(el, layout) {
        if (!layout) return;
        const kind = layout.kind ?? 'list', s = el.style;
        if (kind === 'free') { s.display = 'block'; if (!el.classList.contains('ui-screen')) s.position ||= 'relative'; return; }
        if (kind === 'grid') { s.display = 'grid'; s.gridTemplateColumns = `repeat(${layout.columns ?? 1}, minmax(0, 1fr))`; }
        else { s.display = 'flex'; s.flexDirection = layout.direction ?? 'column'; if (layout.wrap) s.flexWrap = 'wrap'; }
        if (layout.spacing === 'auto') s.justifyContent = 'space-evenly'; else if (layout.spacing !== undefined) s.gap = `${layout.spacing}px`;
        if (layout.align) s.alignItems = ALIGN[layout.align];
        if (layout.justify && layout.spacing !== 'auto') s.justifyContent = ALIGN[layout.justify];
    }
    #apply(el, style) { if (style) for (const [k, v] of Object.entries(style)) el.style.setProperty(kebab(k), String(v)); }
    #build(screen, node) {
        const d = node.def, doc = this.#document, el = doc.createElement(d.type === 'image' ? 'img' : 'div');
        el.dataset.uiItem = node.id; node.element = el;
        el.className = `ui-item ui-${d.type}${d.focusable ? ' ui-focusable' : ''}`; this.#classes(el, node);
        if (['button', 'toggle', 'slider'].includes(d.type)) el.setAttribute('role', d.type === 'button' ? 'button' : d.type === 'toggle' ? 'switch' : 'slider');
        if (d.type === 'toggle' || d.type === 'slider') {
            el.innerHTML = '<span class="ui-label"></span><span class="ui-value"></span>';
            if (d.type === 'slider' && !d.choices) el.insertAdjacentHTML('beforeend', '<span class="ui-track"><span class="ui-fill"></span></span>');
        }
        if (d.type === 'slider' && d.precise) this.#precise(screen, node, el);
        if (d.type === 'color') {
            el.innerHTML = '<span class="ui-label"></span><span class="ui-value"></span><span class="ui-swatch"></span><input type="color" tabindex="-1">';
            const input = el.querySelector('input'); input.addEventListener('input', () => this.#handlers.input(screen, node, input.value));
        }
        if (d.type === 'sparkline') el.innerHTML = '<canvas width="96" height="22" style="display:block;width:100%;height:100%"></canvas>';
        if (d.type === 'bar') el.innerHTML = '<span class="ui-fill"></span>';
        if (d.type === 'input') {
            el.innerHTML = '<span class="ui-label"></span><input type="text">';
            const input = el.querySelector('input');
            input.addEventListener('input', () => this.#handlers.input(screen, node, input.value));
            input.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === 'Escape') input.blur(); });
        }
        if (d.position) {
            const [ax, ay] = ANCHOR[d.position.anchor], [ox, oy] = d.position.offset ?? [0, 0];
            // Measured from the nearest edge (a right anchor sets `right`), so an item keeps its own width wherever it sits.
            const s = el.style; s.position = 'absolute';
            if (ax === 100) s.right = `${-ox}px`; else s.left = ax === 50 ? `calc(50% + ${ox}px)` : `${ox}px`;
            if (ay === 100) s.bottom = `${-oy}px`; else s.top = ay === 50 ? `calc(50% + ${oy}px)` : `${oy}px`;
            s.translate = `${ax === 50 ? '-50%' : '0'} ${ay === 50 ? '-50%' : '0'}`;
        }
        if (d.type === 'panel' || d.type === 'list' || d.type === 'pad') this.#layout(el, d.layout);
        // A pad: where a finger or the mouse holds it, [x, y] from 0 to 1 across it from its top left, while it is held.
        if (d.type === 'pad') {
            el.style.touchAction = 'none'; el.setAttribute('role', 'slider');
            const at = e => { const r = el.getBoundingClientRect(), k = v => Math.max(0, Math.min(1, v)); return [k((e.clientX - r.left) / (r.width || 1)), k((e.clientY - r.top) / (r.height || 1))]; };
            let held = null;
            el.addEventListener('pointerdown', e => { if (!node.enabled || held !== null) return; held = e.pointerId; el.setPointerCapture?.(e.pointerId); this.#handlers.input(screen, node, at(e)); });
            el.addEventListener('pointermove', e => { if (e.pointerId === held) this.#handlers.input(screen, node, at(e)); });
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, e => { if (e.pointerId === held) held = null; });
        }
        // A slider with a track is dragged along it (letting go is a press of its row, which focuses it); keys and the pad step it.
        const track = d.type === 'slider' && el.querySelector('.ui-track');
        if (track) {
            let held = null; track.style.touchAction = 'none';
            const to = e => {
                const r = track.getBoundingClientRect(), share = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width || 1))), step = d.step ?? (d.max - d.min) / 100;
                this.#handlers.input(screen, node, Math.min(d.max, Math.max(d.min, Number((d.min + Math.round(share * (d.max - d.min) / step) * step).toFixed(6)))));
            };
            track.addEventListener('pointerdown', e => { if (!node.enabled || held !== null || e.button > 0) return; held = e.pointerId; track.setPointerCapture?.(e.pointerId); to(e); });
            track.addEventListener('pointermove', e => { if (e.pointerId === held) to(e); });
            for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) track.addEventListener(type, e => { if (e.pointerId === held) held = null; });
        }
        for (const child of node.children) el.append(this.#build(screen, child));
        // A list put in order by hand: the order its entries were let go in goes back as its value (each entry's id, else its index),
        // and the entries the game then sends in that order are drawn without playing their entrance again.
        if (d.type === 'list' && d.reorder) reorderList(el, d.reorder, moved => {
            const order = moved.map(e => node.children.find(c => c.element === e)).filter(Boolean).map(c => c.entry?.id ?? c.index);
            node.quiet = Date.now(); this.#handlers.input(screen, node, order);
        });
        if (d.type === 'list' && d.empty !== undefined) { const empty = doc.createElement('div'); empty.className = 'ui-empty'; empty.textContent = d.empty; el.append(empty); }
        const h = this.#handlers;
        // Hover starts when the pointer moves over an item, not when a screen opens under a pointer that is standing still.
        el.addEventListener('pointermove', () => { if (!node.hovered) h.hover(screen, node, true); });
        el.addEventListener('pointerleave', () => { h.hover(screen, node, false); h.press(screen, node, false); });
        el.addEventListener('pointerdown', e => { if (e.target.tagName !== 'INPUT') e.preventDefault(); h.press(screen, node, true); });
        el.addEventListener('pointerup', () => h.press(screen, node, false));
        // A click is the item's own when it can be pressed; a label or panel inside a pressable row lets it rise to the row.
        el.addEventListener('click', e => { if (!(d.type !== 'panel' && d.type !== 'list' && d.type !== 'label' || d.focusable || d.on_click)) return; e.stopPropagation(); h.click(screen, node); });
        node.rendered = null;
        return el;
    }
    /** A precise slider's extras: a − and a + that move it one `step`, and its value typed in place, to the nearest `precise`. */
    #precise(screen, node, el) {
        const d = node.def, doc = this.#document, shown = el.querySelector('.ui-value'), track = el.querySelector('.ui-track');
        for (const [way, sign] of [[-1, '−'], [1, '+']]) {
            const b = doc.createElement('span'); b.className = 'ui-nudge'; b.dataset.nudge = way; b.textContent = sign; b.setAttribute('role', 'button'); b.setAttribute('aria-label', way < 0 ? 'Less' : 'More');
            b.addEventListener('click', () => { if (node.enabled) this.#handlers.nudge(screen, node, way); });
            way < 0 ? track.before(b) : track.after(b);
        }
        shown.classList.add('ui-typed');
        shown.addEventListener('click', e => {
            if (!node.enabled || node.typing) return; e.stopPropagation();
            // (a phone's number pad has no minus, so a slider that goes below nothing takes the full keyboard)
            const input = doc.createElement('input'); input.type = 'text'; input.inputMode = d.min < 0 ? 'text' : 'decimal'; input.value = String(node.value); input.setAttribute('aria-label', node.text);
            node.typing = true; shown.replaceChildren(input); input.focus(); input.select();
            let ended = false;
            const end = keep => {
                if (ended) return; ended = true; node.typing = false; node.rendered = null;
                const typed = input.value.trim().replace(',', '.'), n = typed === '' ? NaN : Number(typed);
                input.remove(); shown.textContent = this.#valueText(screen, node);
                if (keep && Number.isFinite(n)) this.#handlers.input(screen, node, Math.min(d.max, Math.max(d.min, Number((Math.round(n / d.precise) * d.precise).toFixed(6)))));
            };
            input.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== 'Escape') return; e.preventDefault(); e.stopPropagation(); end(e.key === 'Enter'); });
            input.addEventListener('blur', () => end(true));
        });
    }
    /** Writes what changed since the last poll into each element of a screen. */
    /** Marks the root with the open screens (data-ui-open="pause pause.settings") and the top one, for CSS that spans screens. */
    syncRoot(names) { const open = names.join(' '), top = names.at(-1) ?? ''; if (this.root.dataset.uiOpen !== open) this.root.dataset.uiOpen = open; if (this.root.dataset.uiTop !== top) this.root.dataset.uiTop = top; }
    /** Loads a font for the page: { family, src, weight?, style? }; resolves true once it can be drawn. */
    /** CSS every screen may use, added once however often it is asked for. */
    addStyle(css) {
        if (this.#styles.has(css)) return;
        const el = this.#document.createElement('style'); el.dataset.ui = `style-${this.#styles.size}`; el.textContent = css;
        this.#base.before(el); this.#styles.set(css, el);   // (after every screen's own CSS: a screen outdoes it with a more particular selector)
    }
    async addFont({ family, src, weight = 'normal', style = 'normal' }) {
        const FontFaceType = this.#document.defaultView?.FontFace; if (!FontFaceType || !this.#document.fonts) return false;
        const face = new FontFaceType(family, `url(${JSON.stringify(src)})`, { weight: String(weight), style });
        this.#document.fonts.add(face); await face.load(); return true;
    }
    /** `layer` is the layer it draws at (its own, or the modal screen's it was opened from when that is higher). */
    syncScreen(screen, index, target, layer = screen.record.layer ?? 0) {
        const el = screen.element; if (!el) return;
        const z = String(layer * 100 + index); if (el.style.zIndex !== z) el.style.zIndex = z;
        el.classList.toggle('ui-target', target);
        for (const node of screen.nodes.values()) this.#syncNode(screen, node);
    }
    #syncNode(screen, node) {
        if (node.rebuilt) { node.rebuilt = false; this.#rebuild(screen, node); }
        const el = node.element; if (!el) return;
        const d = node.def, focus = screen.focus === node, on = node.active;
        const states = d.states ?? {}, style = { ...node.style, ...(!node.enabled && states.inactive), ...(on && states.active), ...(focus && states.focus), ...(node.hovered && node.enabled && states.hover), ...(node.pressed && node.enabled && states.pressed) };
        const value_text = this.#valueText(screen, node);
        const key = JSON.stringify([node.text, value_text, node.value, node.enabled, node.visible, focus, node.hovered, node.pressed, style, node.src, node.class, on]);
        if (key === node.rendered) return;
        const before = node.rendered ? JSON.parse(node.rendered) : null; node.rendered = key;
        el.hidden = !node.visible;
        if (before && before[10] !== node.class) this.#classes(el, node);
        el.classList.toggle('is-focus', focus); el.classList.toggle('is-hover', !!node.hovered); el.classList.toggle('is-pressed', !!node.pressed);
        el.classList.toggle('is-inactive', !node.enabled); el.classList.toggle('is-active', on);
        if (before) for (const k of Object.keys(before[7] ?? {})) if (!(k in style)) el.style.removeProperty(kebab(k));
        this.#apply(el, style);
        if (focus && !before?.[5]) this.#reveal(screen, el);
        if (d.position) el.style.position = 'absolute';
        if (d.type === 'toggle' || d.type === 'slider' || d.type === 'input' || d.type === 'color') el.querySelector('.ui-label').textContent = node.text;
        if ((d.type === 'toggle' || d.type === 'slider') && !node.typing) el.querySelector('.ui-value').textContent = value_text;
        if (d.type === 'color') { const input = el.querySelector('input'); el.querySelector('.ui-value').textContent = String(node.value); el.querySelector('.ui-swatch').style.background = node.value; if (input.value !== node.value) input.value = node.value; input.setAttribute('aria-label', node.text); }
        if (d.type === 'toggle') el.setAttribute('aria-checked', String(!!node.value));
        else if (d.type === 'button' && d.active !== undefined) el.setAttribute('aria-pressed', String(on));
        if (d.type === 'slider' && !d.choices) el.querySelector('.ui-fill').style.width = `${Math.max(0, Math.min(1, ((node.value ?? d.min) - d.min) / ((d.max - d.min) || 1))) * 100}%`;
        if (d.drag_handle && (!before || JSON.stringify(before[2]) !== JSON.stringify(node.value))) this.#panels.get(node)?.fit();
        if (d.type === 'bar_chart') drawBars(el, node.value);
        if (d.type === 'sparkline') drawSparkline(el.firstElementChild, d, node.value);
        if (d.type === 'bar') { const max = d.max ?? 1, min = d.min ?? 0; el.querySelector('.ui-fill').style.width = `${Math.max(0, Math.min(1, ((Number(node.value) || 0) - min) / ((max - min) || 1))) * 100}%`; }
        if (d.type === 'input') { const input = el.querySelector('input'); if (input.value !== String(node.value ?? '')) input.value = String(node.value ?? ''); if (d.placeholder) input.placeholder = d.placeholder; }
        if (d.type === 'image' && node.src && el.getAttribute('src') !== node.src) el.setAttribute('src', node.src);
        if (['button', 'label'].includes(d.type) && !node.children.length) el.textContent = node.text;
        if (d.type === 'list' && d.empty !== undefined) { const empty = el.querySelector(':scope > .ui-empty'); if (empty) empty.hidden = node.children.length > 0; }
    }
    /** Scrolls the panels that hold a newly focused item just far enough to show it, so keys and the pad reach every row of a panel taller than the screen. */
    #reveal(screen, el) {
        const view = this.#document.defaultView;
        for (let box = el.parentElement; box && box !== screen.element; box = box.parentElement) {
            if (box.scrollHeight <= box.clientHeight + 1 || !/auto|scroll/.test(view?.getComputedStyle(box).overflowY ?? '')) continue;
            const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
            if (r.top < b.top) box.scrollTop -= b.top - r.top; else if (r.bottom > b.bottom) box.scrollTop += Math.min(r.bottom - b.bottom, r.top - b.top);
        }
    }
    /** An item's own classes (its `class`, which may read a value), swapped for the new ones when they change. */
    #classes(el, node) {
        const next = String(node.class ?? node.def.class ?? '').split(/\s+/).filter(Boolean);
        el.classList.remove(...(el.uiClasses ?? [])); el.classList.add(...next); el.uiClasses = next;
    }
    #valueText(screen, node) {
        const d = node.def;
        if (d.type === 'toggle') return node.value ? (d.on_text ?? 'ON') : (d.off_text ?? 'OFF');
        if (d.type !== 'slider') return '';
        const choice = d.choices?.find(c => (c && typeof c === 'object' ? c.value : c) === node.value);
        const shown = choice && typeof choice === 'object' ? choice.text ?? String(choice.value) : String(choice ?? node.value);
        return d.value_text ? d.value_text.replaceAll('{value}', shown) : shown;
    }
    #rebuild(screen, node) {
        const el = node.element; if (!el) return;
        this.#releasePanels(el);
        for (const child of [...el.children]) if (child.dataset.uiItem) child.remove();
        const empty = el.querySelector(':scope > .ui-empty');
        for (const child of node.children) { const built = this.#build(screen, child); empty ? el.insertBefore(built, empty) : el.append(built); }
        const quiet = node.quiet && Date.now() - node.quiet < 1000; node.quiet = 0;   // (the entries a hand just put in order)
        const visit = n => { this.#mountPanel(screen, n); n.children.forEach(visit); }; node.children.forEach(visit);
        if (!quiet) { const line = this.#lineOf(node); node.children.forEach(child => this.#arrive(child, child.index, line)); if (line) this.#play(line); }
    }
    dispose() { this.#releasePanels(this.root); this.setGrain(null); for (const el of [...this.root.children]) if (el.classList?.contains('ui-screen')) el.remove(); this.#base?.remove(); for (const s of [...this.#css.values(), ...this.#styles.values()]) s.remove(); this.#css.clear(); this.#styles.clear(); this.root.classList.remove('ui-root'); }
}
