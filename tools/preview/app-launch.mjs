// Phone apps open out of the icon you tapped, as classic's ui/app-launch.js had them: the icon squishes in with a
// gold flash, then the app's launch screen (its glyph on a tile, its name, a line of light sweeping under it, on a
// ground lit in the app's own colour) grows from the icon to the app's frame, holds, and fades to the app.
// The phone itself rises out of the HUD's M button and grows to its size, and its home screen settles back in from
// a touch larger when an app closes. The accents and timings are data (`screens:app_launch`); reduced motion gets
// the plain switch.

const TAP_MS = 700;   // an app opening this soon after its icon's tap grows out of it (classic's window)

export function readAppLaunch(record) {
    const seconds = ['grow_seconds', 'splash_seconds', 'fade_seconds', 'rise_seconds', 'settle_seconds'];
    if (record?.kind !== 'app_launch' || !seconds.every(k => Number.isFinite(record[k]) && record[k] >= 0) ||
        !record.accents || typeof record.accents !== 'object' ||
        !Object.values(record.accents).every(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))) {
        throw new TypeError('app_launch is { grow_seconds, splash_seconds, fade_seconds, rise_seconds, settle_seconds, accents: { <phone app item>: "#rrggbb" } }');
    }
    return record;
}

export function mountAppLaunch(ui, record) {
    const launch = readAppLaunch(record);
    const still = () => globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let tap = null;

    function press(icon) {
        icon.classList.remove('tap-flash'); void icon.offsetWidth; icon.classList.add('tap-flash');
        clearTimeout(icon._tapFlash); icon._tapFlash = setTimeout(() => icon.classList.remove('tap-flash'), 600);
        icon.animate?.([{ transform: 'scale(0.86)' }, { transform: 'scale(1.08)', offset: 0.45 }, { transform: 'none' }],
            { duration: 380, easing: 'cubic-bezier(0.3, 0.7, 0.3, 1)' });
    }

    // Where the frame rests, without the transforms of its screen's entrance (NEU.ME slides in): its layout box.
    const layoutBox = (el, root) => {
        let left = 0, top = 0;
        for (let at = el; at && at !== ui.root; at = at.offsetParent) { left += at.offsetLeft; top += at.offsetTop; }
        return { left: root.left + left, top: root.top + top, width: el.offsetWidth, height: el.offsetHeight,
            right: root.left + left + el.offsetWidth, bottom: root.top + top + el.offsetHeight };
    };
    // The app's frame: a phone app's own phone frame, or the whole screen (the map).
    const frameOf = screen => {
        const el = ui.root.querySelector(`[data-ui="${CSS.escape(screen)}"]`);
        return el?.querySelector(':scope > .ph-frame') ?? el;
    };

    function splash({ item, rect, glyph, name }, screen) {
        const frame = frameOf(screen);
        if (!frame || !ui.stack.includes(screen)) return;
        ui.root.querySelectorAll('.app-splash').forEach(el => el.remove());
        const root = ui.root.getBoundingClientRect(), box = layoutBox(frame, root);
        if (!box.width || !box.height) return;
        const doc = ui.root.ownerDocument, make = (cls, text = '') => { const el = doc.createElement('div'); el.className = cls; el.textContent = text; return el; };
        const sp = make('app-splash');
        sp.setAttribute('aria-hidden', 'true');
        sp.style.setProperty('--acc', launch.accents[item]);
        Object.assign(sp.style, { left: `${box.left - root.left}px`, top: `${box.top - root.top}px`, width: `${box.width}px`, height: `${box.height}px` });
        sp.append(make('as-tile', glyph), make('as-name', name), make('as-line'));
        ui.root.append(sp);
        // From the icon's tile to the frame: a clip that opens out of it, the splash rising a touch as it does.
        const t = rect.top - box.top, l = rect.left - box.left, b = box.bottom - rect.bottom, r = box.right - rect.right;
        sp.style.transformOrigin = `${l + rect.width / 2}px ${t + rect.height / 2}px`;
        sp.animate?.([
            { clipPath: `inset(${t}px ${r}px ${b}px ${l}px round ${rect.width / 2}px)`, transform: 'scale(0.9)', opacity: 0.35 },
            { clipPath: 'inset(0px 0px 0px 0px round 14px)', transform: 'none', opacity: 1 }
        ], { duration: launch.grow_seconds * 1000, easing: 'cubic-bezier(0.2, 0.85, 0.25, 1)' });
        sp.style.transition = `opacity ${launch.fade_seconds}s ease`;
        setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), launch.fade_seconds * 1000 + 20); }, launch.splash_seconds * 1000);
    }

    const hudItem = id => ui.root.querySelector(`[data-ui="hud"] [data-ui-item="${id}"]`);
    const home = () => ui.root.querySelector('[data-ui="phone"] > .ph-frame');

    // The phone rises out of the M button: from the button's place and size to its own, overshooting a touch.
    function rise() {
        const phone = home(), button = hudItem('phone_button');
        if (!phone?.animate) return;
        const box = layoutBox(phone, ui.root.getBoundingClientRect()), from = button?.getBoundingClientRect();
        let start = { transform: 'translateY(40px) scale(0.92)', opacity: 0 };   // no button on screen: up from below
        if (from?.width && box.width) {
            const dx = from.left + from.width / 2 - (box.left + box.width / 2), dy = from.top + from.height / 2 - (box.top + box.height / 2);
            start = { transform: `translate(${dx}px, ${dy}px) scale(${(from.width / box.width).toFixed(4)})`, opacity: 0.2 };
        }
        phone.animate([start, { transform: 'scale(1.015)', opacity: 1, offset: 0.8 }, { transform: 'none', opacity: 1 }],
            { duration: launch.rise_seconds * 1000, easing: 'cubic-bezier(0.2, 0.9, 0.25, 1)' });
    }
    // Back from an app, the home screen settles in from a touch larger.
    function settle() {
        home()?.animate?.([{ transform: 'scale(1.06)', opacity: 0 }, { transform: 'none', opacity: 1 }],
            { duration: launch.settle_seconds * 1000, easing: 'cubic-bezier(0.2, 0.85, 0.25, 1)' });
    }
    ui.on('close', ({ screen }) => {
        if (screen !== 'phone' && launch.accents[appOf(screen)] && ui.stack.at(-1) === 'phone' && !still()) settle();
    });
    // Which phone app opens a screen, from the phone's own items (an app's on_click opens it).
    const appOf = screen => opened.get(screen);
    const opened = new Map();

    // The UI says which item was pressed (by pointer, key or controller) before its on_click opens the app.
    ui.on('click', ({ screen, item }) => {
        if (screen === 'hud' && item === 'phone_button') { const b = hudItem(item); if (b && !still()) press(b); return; }
        if (screen !== 'phone' || !launch.accents[item]) return;
        const app = ui.root.querySelector(`[data-ui="phone"] [data-ui-item="${CSS.escape(item)}"]`), icon = app?.querySelector('.ph-icon');
        if (!icon) return;
        tap = { item, at: performance.now(), rect: icon.getBoundingClientRect(), glyph: icon.textContent, name: app.querySelector('.ph-app-name')?.textContent ?? '' };
        if (!still()) press(icon);
    });
    ui.on('open', ({ screen }) => {
        if (screen === 'phone' && !still()) requestAnimationFrame(rise);
        const t = tap; tap = null;
        if (t) opened.set(screen, t.item);
        if (!t || performance.now() - t.at > TAP_MS || still()) return;
        requestAnimationFrame(() => splash(t, screen));   // (laid out first, so its frame can be measured)
    });
}
