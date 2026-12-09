// The disk round a black hole in the system diagram, for those `hasDisk` (data.ts) gives one:
// worked out on the client, never stored. Every disk looks the same (the user's ruling, 2026-12-08).
//
// The disk is a fixed picture, public/galaxy/accretion-disk.webp, painted by
// scripts/paint-accretion-disk.mjs (the textbook disk of a black hole feeding on gas, after
// NASA's simulated disk on Wikimedia Commons). Its middle is transparent: the shadow and the
// thin photon ring are drawn here, so they stay crisp at any zoom. An <image>, not a filter,
// so nothing is worked out again while the orbits move or the diagram zooms.

/** The dark middle, as a share of the drawing's radius: the script's HOLE. */
const SHADOW = 0.24;
/** The photon ring, inside the shadow. */
const PHOTON_RING = 0.2;

/** A black hole's disk at (x, y), reaching `reach` px out; its shadow and photon ring included. */
export function AccretionDisk({ x, y, reach, spin }: { x: number; y: number; reach: number; /** Turns the disk on the diagram's orbit clock (`spinner` in SystemView): a `transform` attribute, never a CSS animation. */ spin?: { ref: (node: SVGElement | null) => void; transform: string } }) {
    return (
        <>
            <circle cx={x} cy={y} r={reach * SHADOW} fill='#000' />
            <image {...spin} href='/galaxy/accretion-disk.webp' x={x - reach} y={y - reach} width={reach * 2} height={reach * 2} preserveAspectRatio='none' />
            <circle cx={x} cy={y} r={reach * PHOTON_RING} fill='none' stroke='#ff5a1a' strokeWidth={Math.max(1, reach * 0.012)} />
        </>
    );
}
