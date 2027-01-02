// ===== LV0 BASEMENT =====
// A floating panel moves in its parent's coordinates. Its stored position survives a
// temporarily smaller parent, a taller panel or a change of orientation.
export function dragPanel(panel, handle, node, commit) {
    const view = panel.ownerDocument.defaultView;
    const initial = { left: panel.style.left, top: panel.style.top };
    let drag = null;
    const place = position => {
        const box = panel.offsetParent;
        if (!box || !panel.offsetWidth) return;
        const [x, y] = Array.isArray(position) && position.length === 2 && position.every(Number.isFinite)
            ? position : [panel.offsetLeft, panel.offsetTop];
        const left = Math.max(0, Math.min(x, box.clientWidth - panel.offsetWidth));
        const top = Math.max(0, Math.min(y, box.clientHeight - panel.offsetHeight));
        panel.style.left = left + 'px';
        panel.style.top = top + 'px';
        return [left, top];
    };
    const fit = () => {
        if (drag) return;
        if (!Array.isArray(node.value)) Object.assign(panel.style, initial);
        place(node.value);
    };
    const observer = new view.ResizeObserver(fit);
    observer.observe(panel);
    observer.observe(panel.parentElement);
    handle.style.touchAction = 'none';
    handle.style.cursor = 'grab';
    panel.style.pointerEvents = 'auto';
    panel.addEventListener('pointerdown', event => event.stopPropagation());
    handle.addEventListener('pointerdown', event => {
        if (drag || !node.enabled || event.button !== 0 || event.target.closest('[role],input')) return;
        handle.setPointerCapture(event.pointerId);
        drag = { id: event.pointerId, x: event.clientX - panel.offsetLeft, y: event.clientY - panel.offsetTop };
        handle.style.cursor = 'grabbing';
    });
    handle.addEventListener('pointermove', event => {
        if (event.pointerId !== drag?.id) return;
        drag.position = place([event.clientX - drag.x, event.clientY - drag.y]);
    });
    const finish = event => {
        if (event.pointerId !== drag?.id) return;
        const position = drag.position;
        drag = null;
        handle.style.cursor = 'grab';
        if (position && event.type === 'pointerup') commit(position);
        fit();
    };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) handle.addEventListener(type, finish);
    return { fit, dispose: () => observer.disconnect() };
}
