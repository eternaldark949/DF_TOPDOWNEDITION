// DRIFT: her footing when she has had too much coffee (`status:adrenaline`). Her status effects give her `slide`, seconds
// her steps lag behind what she is asked for: she takes a moment to turn, and runs on when she should stop. None, and she
// moves exactly as asked.
const REST = .04;   // (slower than this share she stops)

/** `drift().move(way, slide, seconds)` is the way she goes when asked to go `way` ([x, y], up to 1 long). */
export function drift() {
    let going = [0, 0];
    return {
        move(way, slide, seconds) {
            if (!(slide > 0)) { going = [...way]; return going; }
            const k = 1 - Math.exp(-seconds / slide);
            going = [going[0] + (way[0] - going[0]) * k, going[1] + (way[1] - going[1]) * k];
            if (!way[0] && !way[1] && Math.hypot(...going) < REST) going = [0, 0];
            return going;
        }
    };
}
