// A gun held off its owner's line of aim (the RB-98 at the hip, 14 units out; the gatling) would send its rounds along
// beside that line, past the shoulder of whoever is aimed at. Hers (preview weapons.mjs), the crew's (crew.mjs) and every enemy's (enemies.mjs) leave for a
// point on it instead: what is aimed at, `far` along.
const OFF_LINE = 6, BODY = 15;

/** Where a round leaves and its angle, `[[x, y], angle]`, for one at `from` aiming along `angle` with the gun's end at `muzzle`, at what is `far` units along (a function is asked only when it is needed). A muzzle on the line is left as it is; one past what is aimed at lets the round go on the line, short of it. */
export function muzzleLine(from, angle, muzzle, far) {
    const c = Math.cos(angle), s = Math.sin(angle), dx = muzzle[0] - from[0], dy = muzzle[1] - from[1];
    if (Math.abs(dy * c - dx * s) < OFF_LINE) return [muzzle, angle];
    const reach = typeof far === 'function' ? far() : far, near = Math.max(8, reach - BODY - 4);
    if (reach - BODY < dx * c + dy * s) return [[from[0] + c * near, from[1] + s * near], angle];
    return [muzzle, Math.atan2(from[1] + s * reach - muzzle[1], from[0] + c * reach - muzzle[0])];
}
