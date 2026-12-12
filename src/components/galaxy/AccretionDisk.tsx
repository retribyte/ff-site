import { useDiskImage } from './diskTint';
import styles from './galaxy.module.scss';
import { streamOutline } from './stream';

/** Share of the radius; must match HOLE in scripts/paint-accretion-disk.mjs. */
const SHADOW = 0.24;
const PHOTON_RING = 0.2;

/** From SystemView's `spinner`: driven as a `transform` attribute on the orbit clock, never a CSS animation. */
type Spin = { ref: (node: SVGElement | null) => void; transform: string };

/** `tint`: the color of the star feeding it. */
export function AccretionDisk({ x, y, reach, spin, tint }: { x: number; y: number; reach: number; spin?: Spin; tint?: string }) {
    const href = useDiskImage(tint);
    return (
        <>
            <circle cx={x} cy={y} r={reach * SHADOW} fill='#000' className={styles.diskShadow} />
            {/* Withheld until the tint is ready, so the untinted orange never flashes */}
            {href && <image {...spin} href={href} x={x - reach} y={y - reach} width={reach * 2} height={reach * 2} preserveAspectRatio='none' />}
            <circle cx={x} cy={y} r={reach * PHOTON_RING} fill='none' strokeWidth={Math.max(1, reach * 0.012)} className={styles.photonRing} style={tint ? ({ '--ring': tint } as React.CSSProperties) : undefined} />
        </>
    );
}

/** Shaped once for the starting positions; `spin` rotates it rather than recomputing. `id` must be unique per diagram (gradient ids). */
export function GasStream({ id, star, starR, hole, diskR, color, spin }: { id: string; star: [number, number]; starR: number; hole: [number, number]; diskR: number; color: string; spin?: Spin }) {
    const s = streamOutline(star, starR, hole, diskR);
    if (!s) return null;
    const spot = Math.max(2, diskR * 0.1);
    return (
        <g {...spin} pointerEvents='none'>
            <defs>
                {/* Linear approximation of the curved inner segment; padding keeps the outer part solid */}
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
