// The stream of gas a black hole pulls off the star it feeds on (`feederOf` in data.ts), as the
// system diagram draws it (`GasStream` in AccretionDisk.tsx).
//
// Real ones spill over at the point between the two where their pulls balance, from the star's
// side facing the hole. Because the pair is turning, the gas swings ahead as it falls, so it does
// not hit the disk head on: it joins the disk's outer edge in the direction the disk turns, at a
// bright hot spot. The diagram turns everything counterclockwise on screen, the disk included.
//
// Both ends go round together (two partners opposite each other, or a star and what it orbits),
// so the stream's shape never changes as they turn. It is drawn once for where they start and
// then turned as a whole on the orbit clock, never worked out again per frame.

type Point = [number, number];

/** How far round the disk, counterclockwise from the star's side, the stream lands. */
const LAND_TURN = (75 * Math.PI) / 180;
/** Where it ends, inside the disk, as a share of the disk's reach: it fades out on the way there (`enter` to `to`), so it sinks into the disk instead of stopping at its rim. */
const LAND_AT = 0.5;
/** Where it meets the disk's visible rim (the picture is faint past this): the hot spot, and where the fade starts. */
const ENTER_AT = 0.85;
const SAMPLES = 28;
/** Where the stream starts, as a share of the star's radius toward the hole. */
const BASE_IN = 0.5;

/** `v` turned counterclockwise on screen (y runs down) by `a`. */
const turn = ([x, y]: Point, a: number): Point => [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)];

export interface Stream {
    /** The outline, a closed path: wide where it leaves the star, narrowing toward the disk. */
    d: string;
    /** Where it starts (inside the star), where it meets the disk's rim (the hot spot) and where it has faded into the disk. */
    from: Point;
    enter: Point;
    to: Point;
}

/**
 * The stream from a star at `star` (drawn `starR` across) to a black hole at `hole` whose disk
 * reaches `diskR`, or null when the two are drawn overlapping (no room for one).
 */
export function streamOutline(star: Point, starR: number, hole: Point, diskR: number): Stream | null {
    const dx = star[0] - hole[0];
    const dy = star[1] - hole[1];
    const dist = Math.hypot(dx, dy);
    if (dist <= starR + diskR * ENTER_AT) return null;
    const u: Point = [dx / dist, dy / dist];
    // From inside the star, so the wide base's corners stay within its disc (the gas is the star's own color there)
    const from: Point = [star[0] - u[0] * starR * BASE_IN, star[1] - u[1] * starR * BASE_IN];
    const out = turn(u, LAND_TURN);
    const to: Point = [hole[0] + out[0] * diskR * LAND_AT, hole[1] + out[1] * diskR * LAND_AT];
    // Arriving along the disk's own turning, a quarter turn on from where it lands
    const along = turn(u, LAND_TURN + Math.PI / 2);
    const span = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const c1: Point = [from[0] - u[0] * span * 0.45, from[1] - u[1] * span * 0.45];
    const c2: Point = [to[0] - along[0] * span * 0.55, to[1] - along[1] * span * 0.55];

    const at = (t: number): Point => {
        const s = 1 - t;
        const k = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
        return [k[0] * from[0] + k[1] * c1[0] + k[2] * c2[0] + k[3] * to[0], k[0] * from[1] + k[1] * c1[1] + k[2] * c2[1] + k[3] * to[1]];
    };
    const slope = (t: number): Point => {
        const s = 1 - t;
        const x = 3 * s * s * (c1[0] - from[0]) + 6 * s * t * (c2[0] - c1[0]) + 3 * t * t * (to[0] - c2[0]);
        const y = 3 * s * s * (c1[1] - from[1]) + 6 * s * t * (c2[1] - c1[1]) + 3 * t * t * (to[1] - c2[1]);
        const n = Math.hypot(x, y) || 1;
        return [x / n, y / n];
    };
    // Nearly as wide as the star where it leaves (tapering fast past its edge), a thin thread by the time it lands
    const w0 = Math.max(1.5, starR * 0.45);
    const w1 = Math.max(0.6, Math.min(w0 * 0.5, diskR * 0.04));
    let enter: Point = to;
    const left: Point[] = [];
    const right: Point[] = [];
    for (let i = 0; i <= SAMPLES; i++) {
        const t = i / SAMPLES;
        const [px, py] = at(t);
        if (enter === to && Math.hypot(px - hole[0], py - hole[1]) <= diskR * ENTER_AT) enter = [px, py];
        const [sx, sy] = slope(t);
        const w = w1 + (w0 - w1) * (1 - t) ** 2;
        left.push([px - sy * w, py + sx * w]);
        right.push([px + sy * w, py - sx * w]);
    }
    const pts = [...left, ...right.reverse()];
    const d = `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
    return { d, from, enter, to };
}
