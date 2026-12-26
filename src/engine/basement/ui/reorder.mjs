// ===== LV0 BASEMENT =====
// A filled list whose entries are put in order by hand: an entry is held by its handle (a list's `reorder`) and dragged
// up or down; it changes places with a neighbour as it passes that neighbour's middle, the others sliding to their new
// places rather than jumping, and when it is let go the list's new order is handed back. A press that moves less than a
// few pixels stays a click.

const still = view => typeof view?.matchMedia === 'function' && view.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Slides each entry of `list` from where it was drawn to where `change` puts it (measure, change, play the offset back
 * to nothing). `skip` is the entry being dragged, which follows the pointer instead.
 */
export function slideEntries(list, change, skip = null) {
    const entries = () => [...list.children].filter(el => el.dataset.uiItem);
    if (still(list.ownerDocument.defaultView) || typeof list.animate !== 'function') { change(); return; }
    const before = new Map(entries().map(el => [el, el.getBoundingClientRect()]));
    change();
    for (const el of entries()) {
        if (el === skip) continue;
        const was = before.get(el), now = el.getBoundingClientRect(); if (!was || !now.width) continue;
        const dx = was.left - now.left, dy = was.top - now.top; if (Math.abs(dx) < .5 && Math.abs(dy) < .5) continue;
        for (const a of el.getAnimations()) if (a.id === 'ui-reorder') a.cancel();
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 280, easing: 'cubic-bezier(.2,.8,.2,1)' }).id = 'ui-reorder';
    }
}

/**
 * Lets the entries of `list` be dragged by the item named `handle` inside each. `commit(entries)` gets the entry
 * elements in their new order when one is let go somewhere new. Returns a call that stops it.
 */
export function reorderList(list, handle, commit) {
    let drag = null, swallow = false;
    const entryOf = el => { while (el && el.parentElement !== list) el = el.parentElement; return el; };
    const handleOf = target => { const el = target.closest?.('[data-ui-item]'); return el && list.contains(el) && el.dataset.uiItem.endsWith(`.${handle}`) ? el : null; };
    const entries = () => [...list.children].filter(el => el.dataset.uiItem);
    const down = event => {
        if (drag || event.button !== 0) return;
        const grip = handleOf(event.target); if (!grip) return;
        drag = { id: event.pointerId, y: event.clientY, entry: entryOf(grip), grip, moved: false, order: entries() };
        grip.setPointerCapture?.(event.pointerId);
    };
    const move = event => {
        if (event.pointerId !== drag?.id) return;
        const el = drag.entry, dy = event.clientY - drag.y;
        if (!drag.moved) { if (Math.abs(dy) < 6) return; drag.moved = true; el.classList.add('is-dragging'); }
        el.style.transform = `translateY(${dy}px)`;
        // Measured by layout (offsetTop), not by what is on screen, so a neighbour still sliding cannot swap straight back.
        const mid = el.offsetTop + dy + el.offsetHeight / 2, prev = el.previousElementSibling, next = el.nextElementSibling;
        const gap = n => parseFloat(el.ownerDocument.defaultView?.getComputedStyle(list).rowGap) || parseFloat(el.ownerDocument.defaultView?.getComputedStyle(n).marginBottom) || 0;
        if (prev?.dataset.uiItem && mid < prev.offsetTop + prev.offsetHeight / 2) {
            slideEntries(list, () => list.insertBefore(el, prev), el);
            drag.y -= prev.offsetHeight + gap(prev);
        } else if (next?.dataset.uiItem && mid > next.offsetTop + next.offsetHeight / 2) {
            slideEntries(list, () => list.insertBefore(next, el), el);
            drag.y += next.offsetHeight + gap(next);
        } else return;
        el.style.transform = `translateY(${event.clientY - drag.y}px)`;
    };
    const up = event => {
        if (event.pointerId !== drag?.id) return;
        const { entry: el, moved, order } = drag; drag = null;
        if (!moved) return;
        swallow = true;   // the click the browser sends for this press is not a click
        const from = el.style.transform; el.classList.remove('is-dragging'); el.style.transform = '';
        if (from && typeof el.animate === 'function' && !still(el.ownerDocument.defaultView)) el.animate([{ transform: from }, { transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
        const now = entries(); if (now.some((e, i) => e !== order[i])) commit(now);
    };
    const click = event => { if (swallow) { swallow = false; event.stopPropagation(); event.preventDefault(); } };
    const reset = () => { setTimeout(() => { swallow = false; }, 0); };
    list.addEventListener('pointerdown', down);
    list.addEventListener('pointermove', move);
    list.addEventListener('pointerup', up); list.addEventListener('pointercancel', up);
    list.addEventListener('click', click, true); list.addEventListener('pointerup', reset);
    return () => {
        list.removeEventListener('pointerdown', down); list.removeEventListener('pointermove', move);
        list.removeEventListener('pointerup', up); list.removeEventListener('pointercancel', up);
        list.removeEventListener('click', click, true); list.removeEventListener('pointerup', reset);
    };
}
