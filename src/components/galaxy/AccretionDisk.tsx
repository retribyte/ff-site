// The disk round a black hole in the system diagram, for those `hasDisk` (data.ts) gives one:
// worked out on the client, never stored. A disk fed by a star takes that star's color over its
// whole disk and photon ring (`feederOf`, `diskTint.ts`; the user's ruling, 2026-12-09); one with no
// star feeding it (a supermassive one alone) keeps the plain picture.
//
// The disk is a fixed picture, public/galaxy/accretion-disk.webp, painted by
// scripts/paint-accretion-disk.mjs (the textbook disk of a black hole feeding on gas, after
// NASA's simulated disk on Wikimedia Commons). Its middle is transparent: the shadow and the
// thin photon ring are drawn here, so they stay crisp at any zoom. An <image>, not a filter,
// so nothing is worked out again while the orbits move or the diagram zooms.

import { useDiskImage } from './diskTint';
import styles from './galaxy.module.scss';
import { streamOutline } from './stream';

/** The dark middle, as a share of the drawing's radius: the script's HOLE. */
const SHADOW = 0.24;
/** The photon ring, inside the shadow. */
const PHOTON_RING = 0.2;

type Spin = { ref: (node: SVGElement | null) => void; transform: string };

/** A black hole's disk at (x, y), reaching `reach` px out; its shadow and photon ring included. `tint`: the color of the star feeding it. */
export function AccretionDisk({ x, y, reach, spin, tint }: { x: number; y: number; reach: number; /** Turns the disk on the diagram's orbit clock (`spinner` in SystemView): a `transform` attribute, never a CSS animation. */ spin?: Spin; tint?: string }) {
    const href = useDiskImage(tint);
    return (
        <>
            <circle cx={x} cy={y} r={reach * SHADOW} fill='#000' className={styles.diskShadow} />
            <image {...spin} href={href} x={x - reach} y={y - reach} width={reach * 2} height={reach * 2} preserveAspectRatio='none' />
            {/* The ring is the disk's own light bent round the hole, so it takes the disk's color (`--ring`; the stylesheet's default is the plain disk's orange) */}
            <circle cx={x} cy={y} r={reach * PHOTON_RING} fill='none' strokeWidth={Math.max(1, reach * 0.012)} className={styles.photonRing} style={tint ? ({ '--ring': tint } as React.CSSProperties) : undefined} />
        </>
    );
}

/**
 * The stream of gas from the star feeding a black hole to its disk (`stream.ts`), in the star's
 * color, with a soft hot spot where it meets the disk's rim, then fading into the disk. Drawn for
 * where the two start; `spin` turns it with them about the point they go round (the orbit clock),
 * so its shape is never worked out again.
 * `id` names its gradients, once per diagram.
 */
export function GasStream({ id, star, starR, hole, diskR, color, spin }: { id: string; star: [number, number]; starR: number; hole: [number, number]; diskR: number; color: string; spin?: Spin }) {
    const s = streamOutline(star, starR, hole, diskR);
    if (!s) return null;
    const spot = Math.max(2, diskR * 0.1);
    return (
        <g {...spin} pointerEvents='none'>
            <defs>
                {/* Along the part inside the disk, rim to end (solid before it: the gradient pads): an approximation, since that part curves, but a short one */}
                <linearGradient id={`${id}-gas`} gradientUnits='userSpaceOnUse' x1={s.enter[0]} y1={s.enter[1]} x2={s.to[0]} y2={s.to[1]}>
                    <stop offset='0' stopColor={color} stopOpacity='0.85' />
                    <stop offset='1' stopColor={color} stopOpacity='0' />
                </linearGradient>
                <radialGradient id={`${id}-spot`}>
                    <stop offset='0' stopColor='#fffaf0' stopOpacity='0.6' />
                    <stop offset='0.45' stopColor={color} stopOpacity='0.35' />
                    <stop offset='1' stopColor={color} stopOpacity='0' />
                </radialGradient>
            </defs>
            <path d={s.d} fill={`url(#${id}-gas)`} />
            <circle cx={s.enter[0]} cy={s.enter[1]} r={spot} fill={`url(#${id}-spot)`} />
        </g>
    );
}
