'use client';


import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import {
    COMPOSITIONS, STAR_TYPES, ZONES,
    bodyColor, componentsOf, describeSize, fmtNum, gravityG, habAU, habitability, groupLabel, groupWord, hostOf, isSlot, isStarry, lumOf, massEarths, massOf, starDrawPx, hasDisk, feederOf, DISK_REACH, orbitAU, primaryOf, regionLabel, sectorOf, systemName, unitOf, yearDays, zoneOf,
} from './data';
import type { Body, Place } from './data';
import { BodyFields, BodyIcon, ColorField, EditButtons, BodyName, SystemDot, BodyPortrait, BodyTexture, BodyTree, DeleteButton, designation, kindLabel, memberNames, RenameRow, TextFields, Travelogue, Writeup, placeTitle } from './parts';
import type { CreateKind, PlanetSlot } from './parts';
import type { Store } from './store';
import { AccretionDisk, GasStream } from './AccretionDisk';
import styles from './galaxy.module.scss';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

/** The body and what it circles, outermost first, stopping at the stars. */
function lineage(bodies: Body[], body: Body): Body[] {
    const out = [body];
    for (let up = bodies.find((b) => b.id === body.parentId); up && !isStarry(up); up = bodies.find((b) => b.id === up!.parentId)) out.unshift(up);
    return out;
}

// ---------- Diagram ----------
// Not to scale: sizes and distances go through a logarithm so orders of magnitude survive.
const LOG_SIZE = 1 / Math.log(1.25);
const bodyPx = (b: Body) => Math.max(b.kind === 'planet' ? 4 : 2.2, Math.min(26, Math.log(Math.max(b.radiusKm, 1) / 1000) * LOG_SIZE));
const MOON_GAP = 11;
/** Shrinks with the count, so the outermost of n sits at √n gaps rather than n. */
const moonGap = (count: number) => MOON_GAP / Math.sqrt(Math.max(1, count));
/** km: a ring this wide, or wider, fills its lane. */
const FULL_RING_KM = 65000;
/** Between a ring and the orbits or disc beside it. */
const RING_PAD = 0.75;
const PLANET_PAD = 2;
/** A ring that would leave less than this bare on each side fills its lane instead. */
const RING_SNAP = 1;
/** A ringed innermost lane is at least this wide, since the planet's padding comes out of it. */
const INNER_LANE = 7;

/** Moons and stations each take a slot; a ring lies in the lane inside the next one out. Rings past the last moon share one more slot. */
function moonLanes(kids: Body[]) {
    const moons = kids.filter((k) => k.kind !== 'belt');
    const ringsIn: Body[][] = Array.from({ length: moons.length + 1 }, () => []);
    for (const b of kids) if (b.kind === 'belt') ringsIn[moons.filter((m) => m.orbit < b.orbit).length].push(b);
    const slots = moons.length + (ringsIn[moons.length].length ? 1 : 0);
    const gap = moonGap(slots);
    const first = ringsIn[0].length ? Math.max(gap, INNER_LANE) : gap;
    /** Px past the planet's disc. */
    const slotAt = (slot: number) => first + gap * slot;
    const band = (ring: Body) => {
        const lane = ringsIn.findIndex((l) => l.includes(ring));
        const rings = ringsIn[lane];
        const from = lane ? slotAt(lane - 1) + RING_PAD : PLANET_PAD;
        const share = (slotAt(lane) - RING_PAD - from) / rings.length;
        const px = Math.max(1, share * Math.min(1, (ring.width ?? 0) / FULL_RING_KM));
        return { mid: from + share * (rings.indexOf(ring) + 0.5), px: (share - px) / 2 < RING_SNAP ? share : px };
    };
    return { moons, gap, slotAt, extent: slots ? slotAt(slots - 1) : 0, band, ringed: kids.length > moons.length };
}

const MOON_NAME_PX = 11;
/** Gentler than `moonGap`, to stay readable. The phone layout can't zoom, so its names stop shrinking sooner. */
const moonNamePx = (count: number, inline: boolean) => Math.max(inline ? 9 : 6, MOON_NAME_PX / Math.max(1, count) ** 0.25);
const PART_GAP = 4;
const SAT_GAP = 13;
const COMPANION_SCALE = 0.75;
/** Seconds; a group of planets takes half. */
const GROUP_SECONDS = 24;
const PLANET_FILL = 0.85;
const GAP_REACH = 11;
/** The band is drawn no wider than twice this. */
const BELT_REACH = 14;
/** Belts hold still; only planets, moons and stations travel. */
const BELT_LANES = [
    { at: -0.3, gap: 9 },
    { at: 0, gap: 13 },
    { at: 0.3, gap: 7 },
];

const HAB_SOFT = 10;
const HAB_COLOR = '#6fd18a';
/** Orbit-clock units (5 s each): a minute. */
const DISK_SECONDS = 12;
const STAR_GLOW = 30;

const ORBIT_FPS = 15;

/** Every write repaints the diagram, so skip moves too small to see. */
const MIN_STEP_PX = 0.5;

/** ms */
const ZOOM_REST_MS = 300;

/** Must match the stylesheet's phone breakpoint. */
const INLINE_MAX_W = 760;
/** Must match `.sysPanels`'s max-height in galaxy.module.scss. */
const SHEET_SHARE = 0.55;

const MAX_ZOOM = 6;
/** Other years scale by the square root, so far planets still visibly move. */
const YEAR_SECONDS = 40;
const MONTH_SECONDS = 8;

type Point = [number, number];
const translateTo = ([x, y]: Point) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
const rotateAbout = (a: number, cx: number, cy: number) => `rotate(${((a * 180) / Math.PI).toFixed(2)} ${cx.toFixed(2)} ${cy.toFixed(2)})`;

function SystemDiagram({ place, selBodyId, onSelect, onEdit, onAdd, onBack, onFits, moving, onMoving }: { place: Place; selBodyId: number | null; onSelect: (id: number | null) => void; onEdit: (id: number) => void; onAdd?: (slot?: PlanetSlot) => void; onBack: () => void; /** Inline layout: whether the drawing clears the open sheet. */ onFits: (fits: boolean) => void; moving: boolean; onMoving: (on: boolean) => void }) {
    const hostRef = useRef<HTMLDivElement>(null);
    const svgRef = useRef<SVGSVGElement>(null);
    // So nothing is decided from the placeholder size
    const [box, setBox] = useState({ w: 1000, h: 700, measured: false });
    useEffect(() => {
        const host = hostRef.current!;
        const ro = new ResizeObserver(() => setBox({ w: Math.max(320, host.clientWidth), h: Math.max(320, host.clientHeight), measured: true }));
        ro.observe(host);
        return () => ro.disconnect();
    }, []);

    const [cam, setCam] = useState({ k: 1, x: 0, y: 0 });
    // Orbits pause during and just after a zoom so the browser only has the zoom's redraws to do
    const zoomedAt = useRef(0);
    const boxRef = useRef(box);
    // Phones: a static half-system laid out in lines down from the star, several times larger than full circles would fit
    const inline = box.w <= INLINE_MAX_W;
    const inlineRef = useRef(inline);
    useEffect(() => {
        boxRef.current = box;
        inlineRef.current = inline;
    });
    const fit = (c: { k: number; x: number; y: number }, b = boxRef.current) => {
        const k = Math.max(1, Math.min(MAX_ZOOM, c.k));
        return { k, x: Math.min(0, Math.max(b.w * (1 - k), c.x)), y: Math.min(0, Math.max(b.h * (1 - k), c.y)) };
    };
    const zoomAt = (px: number, py: number, factor: number, dx = 0, dy = 0) => {
        if (factor !== 1) zoomedAt.current = performance.now();
        setCam((c) => {
            const k = Math.max(1, Math.min(MAX_ZOOM, c.k * factor));
            const f = k / c.k;
            return fit({ k, x: px - (px - c.x) * f + dx, y: py - (py - c.y) * f + dy });
        });
    };
    useEffect(() => {
        const svg = svgRef.current!;
        // Not passive, so it can stop page scroll. Coalesced to one step per frame: each step redraws the whole diagram.
        let pending: { px: number; py: number; factor: number } | null = null;
        let raf = 0;
        const onWheel = (e: WheelEvent) => {
            e.preventDefault();
            if (inlineRef.current) return;
            zoomedAt.current = performance.now();
            const r = svg.getBoundingClientRect();
            const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0015));
            const [px, py] = [e.clientX - r.left, e.clientY - r.top];
            if (pending) {
                pending = { px, py, factor: pending.factor * factor };
                return;
            }
            pending = { px, py, factor };
            raf = requestAnimationFrame(() => {
                const step = pending!;
                pending = null;
                setCam((c) => {
                    const k = Math.max(1, Math.min(MAX_ZOOM, c.k * step.factor));
                    const f = k / c.k;
                    const b = boxRef.current;
                    return { k, x: Math.min(0, Math.max(b.w * (1 - k), step.px - (step.px - c.x) * f)), y: Math.min(0, Math.max(b.h * (1 - k), step.py - (step.py - c.y) * f)) };
                });
            });
        };
        svg.addEventListener('wheel', onWheel, { passive: false });
        return () => {
            cancelAnimationFrame(raf);
            svg.removeEventListener('wheel', onWheel);
        };
    }, []);
    const pointers = useRef(new Map<number, { x: number; y: number }>());
    const dragged = useRef(false);
    const onPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
        if (e.button !== 0) return;
        if (pointers.current.size === 0) dragged.current = false;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    };
    const onPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
        const was = pointers.current.get(e.pointerId);
        if (!was || inline) return;
        // Released where the diagram couldn't see it
        if (e.buttons === 0) return void pointers.current.delete(e.pointerId);
        const r = e.currentTarget.getBoundingClientRect();
        const others = [...pointers.current.entries()].filter(([id]) => id !== e.pointerId).map(([, p]) => p);
        const [dx, dy] = [e.clientX - was.x, e.clientY - was.y];
        if (!dragged.current && others.length === 0 && Math.hypot(dx, dy) < 5) return;
        if (!dragged.current) e.currentTarget.setPointerCapture(e.pointerId);
        dragged.current = true;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (others.length === 0) return setCam((c) => fit({ ...c, x: c.x + dx, y: c.y + dy }));
        const o = others[0];
        const before = Math.hypot(was.x - o.x, was.y - o.y);
        const after = Math.hypot(e.clientX - o.x, e.clientY - o.y);
        zoomAt((e.clientX + o.x) / 2 - r.left, (e.clientY + o.y) / 2 - r.top, before > 0 ? after / before : 1, dx / 2, dy / 2);
    };
    const onPointerUp = (e: React.PointerEvent<SVGSVGElement>) => void pointers.current.delete(e.pointerId);
    const onClickCapture = (e: React.MouseEvent) => {
        if (!dragged.current) return;
        dragged.current = false;
        e.stopPropagation();
    };

    // Not state: ticks write `transform` attributes directly, bypassing React. Plain SVG attributes, not CSS transforms:
    // `will-change` layers scale with zoom and once ran the browser to 28 GB.
    const clock = useRef(0);
    const movers = useRef(new Map<string, { node: SVGGElement | SVGCircleElement; at: (time: number) => Point; last: Point }>());
    /** Screen pixels per drawing unit. */
    const zoomRef = useRef(1);
    /** Spread onto the element. `at` is relative to what carries it. */
    const mover = (key: string, at: (time: number) => Point) => {
        const here = at(clock.current);
        return {
            ref: (node: SVGGElement | SVGCircleElement | null) => {
                if (node) movers.current.set(key, { node, at, last: here });
                else movers.current.delete(key);
            },
            transform: translateTo(here),
        };
    };
    const spinners = useRef(new Map<string, { node: SVGElement; cx: number; cy: number; reach: number; seconds: number; turn: number }>());
    /** Spread onto the element. `reach` sets when a turn is big enough to see. */
    const spinner = (key: string, cx: number, cy: number, reach: number, seconds: number) => {
        const turn = turned(clock.current, seconds);
        return {
            ref: (node: SVGElement | null) => {
                if (node) spinners.current.set(key, { node, cx, cy, reach, seconds, turn });
                else spinners.current.delete(key);
            },
            transform: rotateAbout(turn, cx, cy),
        };
    };
    useEffect(() => {
        if (!moving || inline) return;
        let last = performance.now();
        let raf = requestAnimationFrame(function step(now) {
            raf = requestAnimationFrame(step);
            // A few steps a second, not the screen's rate: every move repaints
            if (now - last < 1000 / ORBIT_FPS) return;
            if (now - zoomedAt.current < ZOOM_REST_MS) {
                last = now;
                return;
            }
            clock.current += Math.min(0.1, (now - last) / 5000);
            last = now;
            const minStep = MIN_STEP_PX / zoomRef.current;
            for (const m of movers.current.values()) {
                const p = m.at(clock.current);
                if (Math.hypot(p[0] - m.last[0], p[1] - m.last[1]) < minStep) continue;
                m.last = p;
                m.node.setAttribute('transform', translateTo(p));
            }
            for (const s of spinners.current.values()) {
                const turn = turned(clock.current, s.seconds);
                if (Math.abs(turn - s.turn) * s.reach < minStep) continue;
                s.turn = turn;
                s.node.setAttribute('transform', rotateAbout(turn, s.cx, s.cy));
            }
        });
        return () => cancelAnimationFrame(raf);
    }, [moving, inline]);

    const root = primaryOf(place);
    const star = root?.kind === 'star' ? root : undefined;
    const host = hostOf(place.bodies, root);
    const core = root?.kind === 'barycenter' ? componentsOf(place.bodies, root) : [];
    const kidsOf = (id: number) => place.bodies.filter((b) => b.parentId === id).sort((x, y) => x.orbit - y.orbit);
    const rootKids = root ? kidsOf(root.id) : [];
    const planets = rootKids.filter(isSlot);
    const starBelts = rootKids.filter((b) => b.kind === 'belt');
    const companions = rootKids.filter((b) => isStarry(b) && !core.includes(b));
    const { w: W, h: Hh } = box;
    // Refit in case the window shrank since the last zoom
    const view = inline ? { k: 1, x: 0, y: 0 } : fit(cam, box);
    useEffect(() => {
        zoomRef.current = view.k;
    });
    // The panels cover the left edge on wide screens
    const inset = W > 900 ? 400 : 0;
    const c = { x: inset + (W - inset) / 2, y: inline ? 0 : Hh / 2 };
    const typePx = (b: Body | undefined) => {
        return (b ? starDrawPx(b) : 24) * 1.25 * (b && hasDisk(place.bodies, b) ? DISK_REACH : 1);
    };
    const ownSats = (k: Body) => kidsOf(k.id).filter((m) => !componentsOf(place.bodies, k).includes(m));
    const coreReach = (k: Body) => (k.kind === 'star' ? typePx(k) * 0.8 : 12) + ownSats(k).length * PART_GAP;
    const coreR = core.length ? Math.max(...core.map(coreReach)) + 4 : 0;
    const starPx = core.length ? coreR + Math.max(...core.map(coreReach)) : typePx(star);
    const maxR = inline ? Hh - 120 : Math.min(W - inset, Hh) / 2 - 40;
    const slotParts = (p: Body, pr?: number) => {
        const group = p.kind === 'barycenter' ? componentsOf(place.bodies, p).sort((a, b) => b.radiusKm - a.radiusKm) : [];
        const kids = group.length ? kidsOf(p.id).filter((k) => !group.includes(k)) : kidsOf(p.id);
        const discPx = group.length ? Math.max(...group.map(bodyPx)) : bodyPx(p);
        const partPx = (k: Body) => Math.max(2.5, Math.min(bodyPx(k), pr ?? discPx));
        const extent = (k: Body) => partPx(k) + kidsOf(k.id).length * PART_GAP;
        const widest = group.length ? Math.max(...group.map(extent)) : 0;
        const groupR = group.length ? widest + 1.5 : 0;
        const inner = group.length ? groupR + widest : (pr ?? discPx);
        return { group, kids, discPx, partPx, groupR, inner };
    };
    const reach = (p: Body) => {
        const { kids, inner } = slotParts(p);
        return inner + moonLanes(kids).extent + 6;
    };
    const companionParts = (b: Body) => {
        const group = componentsOf(place.bodies, b);
        const px = b.kind === 'star' ? typePx(b) * COMPANION_SCALE : Math.max(...group.map((k) => typePx(k) * COMPANION_SCALE * 0.7), 8) * 1.8;
        return { group, px, sats: kidsOf(b.id).filter((k) => !group.includes(k)) };
    };
    const companionReach = (b: Body) => {
        const { px, sats } = companionParts(b);
        return px + sats.length * SAT_GAP + 8;
    };
    const base = starPx + 14;
    // A black hole's disk can leave no room on the left
    const besideStar = inline && c.x - starPx - 12 > 90;
    const room = maxR - base - (onAdd ? 34 : 0);
    const farthest = Math.log(Math.max(1, ...planets.map((p) => p.orbit), ...starBelts.map((b) => b.orbit), ...companions.map((b) => b.orbit)) + 1);
    const k = Math.min(150, room / Math.max(farthest, 0.2));
    // Open planet numbers (members who may add) are spread evenly in log distance between neighbours
    const rings: { planet?: Body; belt?: Body; companion?: Body; index: number; n: number; orbit: number; between?: [number, number]; reach: number; r: number; px: number }[] = [];
    planets.forEach((p, i) => {
        const before = planets[i - 1];
        const gaps = onAdd ? p.num - (before?.num ?? 0) - 1 : 0;
        const from = before?.orbit ?? p.orbit / 2 ** (gaps + 1);
        const at = (g: number) => from * (p.orbit / from) ** (g / (gaps + 1));
        for (let g = 1; g <= gaps; g++) rings.push({ index: i, n: (before?.num ?? 0) + g, orbit: at(g), between: [at(g - 1), at(g + 1)], reach: GAP_REACH, r: 0, px: 0 });
        rings.push({ planet: p, index: i, n: p.num, orbit: p.orbit, reach: reach(p), r: 0, px: slotParts(p).discPx });
    });
    for (const b of starBelts) rings.push({ belt: b, index: -1, n: b.num, orbit: b.orbit, reach: BELT_REACH, r: 0, px: 0 });
    companions.forEach((b, i) => rings.push({ companion: b, index: i, n: 0, orbit: b.orbit, reach: companionReach(b), r: 0, px: companionParts(b).px }));
    rings.sort((a, b) => a.orbit - b.orbit);
    // Pushed outward wherever two rings would overlap
    rings.forEach((ring, i) => {
        const want = base + Math.log(ring.orbit + 1) * k;
        ring.r = Math.max(want, i === 0 ? base + ring.reach : rings[i - 1].r + rings[i - 1].reach + ring.reach);
    });
    const last = rings[rings.length - 1];
    const over = Math.max(1, last ? (last.r - base) / Math.max(room, 1) : 0);
    for (const ring of rings) ring.r = base + (ring.r - base) / over;
    // On small screens rings sit closer than a big planet is wide; shrink discs to fit (companion stars keep their size)
    rings.forEach((ring, i) => {
        if (ring.companion) return;
        const gap = Math.min(ring.r - (rings[i - 1]?.r ?? starPx), (rings[i + 1]?.r ?? Infinity) - ring.r);
        ring.px = Math.max(2.5, Math.min(ring.px, gap * PLANET_FILL));
    });
    const addR = last ? Math.min(maxR, last.r + last.reach / over + 28) : base + 60;
    // An empty system (Sagittarius A) moves down so its star and the "+ add a planet" ring show whole
    if (inline && rings.length === 0) c.y = (onAdd ? addR : starPx + STAR_GLOW) + 16;
    const fits = !inline || c.y + (onAdd ? addR + 22 : last ? last.r + last.reach / over : base + 40) <= Hh * (1 - SHEET_SHARE);
    useEffect(() => {
        if (box.measured) onFits(fits);
    }, [box.measured, fits, onFits]);
    const auToPx = (au: number) => {
        const at = Math.log(au + 1);
        let [l0, r0] = [0, base];
        for (const ring of rings) {
            const l1 = Math.log(ring.orbit + 1);
            if (at <= l1) return l1 > l0 ? r0 + ((at - l0) / (l1 - l0)) * (ring.r - r0) : ring.r;
            [l0, r0] = [l1, ring.r];
        }
        return r0 + ((at - l0) * k) / over;
    };
    // Same bounds as zoneOf
    const hab = host && !host.hole ? [auToPx(habAU(host) * 0.9), auToPx(habAU(host) * 1.6)] : null;
    const stem = root?.gu || (root && !root.unnamed ? root.name : (systemName(place) ?? ''));
    const slotName = (n: number) => (stem ? `${stem}-${n}` : `planet ${n}`);
    // Golden angle, offset per system
    const angle = (id: number, index: number) => (((id * 137) % 360) * Math.PI) / 180 + index * 2.39996;
    // Square root of Kepler's periods, so the far ones still move
    const turned = (time: number, seconds: number) => (-time * 2 * Math.PI) / seconds;
    const round = (cx: number, cy: number, r: number, from: number, seconds: number) => (time: number): Point => {
        const a = from + turned(time, seconds);
        return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    };
    const held = (cx: number, cy: number, r: number, a: number) => (): Point => [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const planetYear = (index: number) => YEAR_SECONDS * Math.sqrt(yearDays(planets[index].orbit, host ?? 'sunlike') / 365.25);
    const companionYear = (b: Body) => YEAR_SECONDS * Math.sqrt(yearDays(b.orbit, host ?? 'sunlike') / 365.25);
    /** `at` in AU. */
    const satYear = (b: Body, j: number) => Math.max(6, Math.min(40, 6 + j * 4 + Math.sqrt(b.orbit) * 4));
    const tintOf = (b: Body) => {
        const f = feederOf(place.bodies, b);
        return f ? bodyColor(f) : undefined;
    };
    const fedWithin = (members: Body[]) => {
        for (const hole of members) {
            const f = hasDisk(place.bodies, hole) ? feederOf(place.bodies, hole) : undefined;
            const feeder = f && members.find((k) => k.id === f.id);
            if (feeder) return { hole, feeder };
        }
        return null;
    };
    const groupStream = (members: Body[], cx0: number, cy0: number, rr: number, at: (j: number) => number, still: (j: number) => number, sizeOf: (k: Body) => number, seconds: number) => {
        const fed = fedWithin(members);
        if (!fed) return null;
        const pos = (k: Body): Point => {
            const j = members.indexOf(k);
            const a = inline ? still(j) : at(j);
            return [cx0 + rr * Math.cos(a), cy0 + rr * Math.sin(a)];
        };
        const { hole, feeder } = fed;
        return (
            <GasStream key={`stream${hole.id}`} id={`galaxy-stream-${hole.id}`} star={pos(feeder)} starR={sizeOf(feeder)} hole={pos(hole)} diskR={sizeOf(hole)} color={bodyColor(feeder)} spin={inline ? undefined : spinner(`stream${hole.id}`, cx0, cy0, rr, seconds)} />
        );
    };
    const orbitStream = (b: Body, r: number, i: number, px: number) => {
        if (!star || b.kind !== 'star') return null;
        const a = inline ? Math.PI / 2 : angle(place.id, i + 50);
        const there: Point = [c.x + r * Math.cos(a), c.y + r * Math.sin(a)];
        const here: Point = [c.x, c.y];
        const fed = fedWithin([star, b]);
        if (!fed) return null;
        const holeIsStar = fed.hole.id === star.id;
        return (
            <GasStream
                id={`galaxy-stream-${fed.hole.id}`}
                star={holeIsStar ? there : here}
                starR={holeIsStar ? px : starPx}
                hole={holeIsStar ? here : there}
                diskR={holeIsStar ? starPx : px}
                color={bodyColor(fed.feeder)}
                spin={inline ? undefined : spinner(`stream${fed.hole.id}`, c.x, c.y, r, companionYear(b))}
            />
        );
    };
    /** `glowId` is an objectBoundingBox gradient, so it fits wherever the disc is carried. */
    const starDisc = (b: Body, x: number, y: number, px: number, glowId: string) => {
        if (hasDisk(place.bodies, b)) return <AccretionDisk x={x} y={y} reach={px} tint={tintOf(b)} spin={spinner(`disk${b.id}`, x, y, px, DISK_SECONDS)} />;
        return (
        <>
            {b.type === 'black_hole' && <circle cx={x} cy={y} r={px + 6} fill='none' stroke='#f0b44c' strokeWidth='3' opacity='.7' className={styles.starGlow} />}
            <circle cx={x} cy={y} r={px + STAR_GLOW * 0.6} fill={`url(#${glowId})`} className={styles.starGlow} />
            <circle cx={x} cy={y} r={px} fill={bodyColor(b)} className={styles.partDisc} />
        </>
        );
    };
    const partner = (k: Body, carry: { ref: (node: SVGGElement | SVGCircleElement | null) => void; transform: string }, drawn: React.ReactNode) => (
        <g key={k.id} className={styles.mover} {...carry}>
            <g className={cx(styles.part, selBodyId === k.id && styles.orbSelected)} onClick={(e) => (e.stopPropagation(), onSelect(k.id))} onDoubleClick={(e) => (e.stopPropagation(), onEdit(k.id))}>
                {drawn}
            </g>
        </g>
    );
    const glowStars = [...core, ...companions].flatMap((b) => (b.kind === 'star' ? [b] : componentsOf(place.bodies, b).filter((k) => k.kind === 'star')));
    const moonMonth = (m: Body) => Math.max(3, Math.min(24, MONTH_SECONDS * Math.sqrt(m.orbit / 384400)));
    /** What circles only one of a group, in rings round it that travel with it. */
    const partSats = (k: Body, kr: number) =>
        ownSats(k).map((m, mi) => {
            const sr = kr + PART_GAP * (mi + 1);
            const pick = (e: React.MouseEvent) => (e.stopPropagation(), onSelect(m.id));
            const open = (e: React.MouseEvent) => (e.stopPropagation(), onEdit(m.id));
            if (m.kind === 'belt') {
                return (
                    <g key={m.id} className={cx(styles.orb, selBodyId === m.id && styles.orbSelected)} style={{ color: bodyColor(m) }} onClick={pick} onDoubleClick={open}>
                        <circle cx={0} cy={0} r={sr} className={styles.ringBand} style={{ strokeWidth: 1.5 }} />
                        <circle cx={0} cy={0} r={sr} className={styles.orbitHit} style={{ strokeWidth: PART_GAP }} />
                    </g>
                );
            }
            return (
                <g key={m.id} className={cx(styles.orb, selBodyId === m.id && styles.orbSelected)} onClick={pick} onDoubleClick={open}>
                    <circle cx={0} cy={0} r={sr} className={styles.orbitLine} />
                    <circle cx={0} cy={0} r={sr} className={styles.orbitHit} style={{ strokeWidth: PART_GAP }} />
                  <g className={styles.mover} {...mover(`partsat${m.id}`, inline ? held(0, 0, sr, 0) : round(0, 0, sr, angle(k.id, mi + 1), isStarry(k) ? satYear(m, mi) : moonMonth(m)))}>
                    {m.kind === 'station' ? <rect x={-1.6} y={-1.6} width='3.2' height='3.2' fill={bodyColor(m)} transform='rotate(45)' /> : <circle cx={0} cy={0} r={1.8} fill={bodyColor(m)} />}
                  </g>
                </g>
            );
        });

    return (
        <div ref={hostRef} className={styles.sysDiagram}>
            <button type='button' className={cx(styles.iconBtn, styles.sysBack)} onClick={onBack} title='Back to the galaxy' aria-label='Back to the galaxy'>
                <svg width='14' height='14' viewBox='0 0 14 14' fill='none' stroke='currentColor' strokeWidth='2' aria-hidden><path d='M13 7H2M7 2L2 7l5 5' /></svg>
            </button>
            <svg
                ref={svgRef}
                viewBox={`0 0 ${W} ${Hh}`}
                width={W}
                height={Hh}
                className={styles.schematic}
                onClick={() => onSelect(null)}
                onClickCapture={onClickCapture}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                role='img'
                aria-label={`Diagram of the ${placeTitle(place)}: ${[...companions, ...planets].map((p) => p.name).join(', ') || 'no planets yet'}`}
            >
              <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                <defs>
                    {/* Gradients, not blur filters: a filter is recomputed every frame over an area that grows with zoom */}
                    {hab && (
                        <radialGradient id='galaxy-hab-zone' gradientUnits='userSpaceOnUse' cx={c.x} cy={c.y} r={hab[1] + HAB_SOFT}>
                            <stop offset={Math.max(0, hab[0] - HAB_SOFT) / (hab[1] + HAB_SOFT)} stopColor={HAB_COLOR} stopOpacity='0' />
                            <stop offset={(hab[0] + HAB_SOFT) / (hab[1] + HAB_SOFT)} stopColor={HAB_COLOR} stopOpacity='1' />
                            <stop offset={Math.max(hab[0] + HAB_SOFT, hab[1] - HAB_SOFT) / (hab[1] + HAB_SOFT)} stopColor={HAB_COLOR} stopOpacity='1' />
                            <stop offset='1' stopColor={HAB_COLOR} stopOpacity='0' />
                        </radialGradient>
                    )}
                    {star && (
                        <radialGradient id='galaxy-star-glow' gradientUnits='userSpaceOnUse' cx={c.x} cy={c.y} r={starPx + STAR_GLOW}>
                            <stop offset={(starPx - 2) / (starPx + STAR_GLOW)} stopColor={bodyColor(star)} stopOpacity='0.75' />
                            <stop offset={(starPx + STAR_GLOW * 0.4) / (starPx + STAR_GLOW)} stopColor={bodyColor(star)} stopOpacity='0.22' />
                            <stop offset='1' stopColor={bodyColor(star)} stopOpacity='0' />
                        </radialGradient>
                    )}
                    {glowStars.map((b) => (
                        <radialGradient key={b.id} id={`galaxy-glow-${b.id}`}>
                            <stop offset='0.45' stopColor={bodyColor(b)} stopOpacity='0.7' />
                            <stop offset='0.65' stopColor={bodyColor(b)} stopOpacity='0.2' />
                            <stop offset='1' stopColor={bodyColor(b)} stopOpacity='0' />
                        </radialGradient>
                    ))}
                </defs>
                {hab && <circle cx={c.x} cy={c.y} r={hab[1] + HAB_SOFT} fill='url(#galaxy-hab-zone)' className={styles.habZone} />}
                {star && (
                    <g className={cx(styles.orb, selBodyId === star.id && styles.orbSelected)} onClick={(e) => (e.stopPropagation(), onSelect(star.id))} onDoubleClick={() => onEdit(star.id)}>
                        {hasDisk(place.bodies, star) ? (
                            <AccretionDisk x={c.x} y={c.y} reach={starPx} tint={tintOf(star)} spin={spinner(`disk${star.id}`, c.x, c.y, starPx, DISK_SECONDS)} />
                        ) : (
                            <>
                                {star.type === 'black_hole' && <circle cx={c.x} cy={c.y} r={starPx + 10} fill='none' stroke='#f0b44c' strokeWidth='5' opacity='.7' />}
                                <circle cx={c.x} cy={c.y} r={starPx + STAR_GLOW} fill='url(#galaxy-star-glow)' className={styles.starGlow} />
                                <circle cx={c.x} cy={c.y} r={starPx} fill={bodyColor(star)} />
                            </>
                        )}
                        {besideStar ? (
                            <text x={c.x - starPx - 12} y={c.y + 22} textAnchor='end' className={styles.starName}>{star.name}</text>
                        ) : (
                            <text x={c.x} y={c.y + starPx + 20} textAnchor='middle' className={styles.starName}>{star.name}</text>
                        )}
                    </g>
                )}
                {root && core.length > 0 && (
                    <g className={cx(styles.orb, selBodyId === root.id && styles.orbSelected)} onClick={(e) => (e.stopPropagation(), onSelect(root.id))} onDoubleClick={() => onEdit(root.id)}>
                        <circle cx={c.x} cy={c.y} r={starPx + 6} className={styles.groupRing} />
                        <circle cx={c.x} cy={c.y} r={coreR} className={styles.orbitLine} style={{ pointerEvents: 'none' }} />
                        <path d={`M${c.x - 4} ${c.y}h8M${c.x} ${c.y - 4}v8`} stroke='currentColor' strokeWidth='1.2' opacity='0.6' pointerEvents='none' />
                        {core.map((k, j) => {
                            const at = j * ((2 * Math.PI) / core.length) + angle(place.id, 0);
                            const px = k.kind === 'star' ? typePx(k) * 0.8 : 10;
                            return partner(
                                k,
                                mover(`core${k.id}`, inline ? held(c.x, c.y, coreR, Math.PI + at) : round(c.x, c.y, coreR, at, GROUP_SECONDS)),
                                <>
                                    {k.kind === 'star' ? starDisc(k, 0, 0, px, `galaxy-glow-${k.id}`) : <g transform='translate(-8 -8)'><BodyIcon body={k} size={16} /></g>}
                                    {partSats(k, px)}
                                </>,
                            );
                        })}
                        {groupStream(
                            core,
                            c.x,
                            c.y,
                            coreR,
                            (j) => j * ((2 * Math.PI) / core.length) + angle(place.id, 0),
                            (j) => Math.PI + j * ((2 * Math.PI) / core.length) + angle(place.id, 0),
                            (k) => (k.kind === 'star' ? typePx(k) * 0.8 : 10),
                            GROUP_SECONDS,
                        )}
                        {besideStar ? (
                            <text x={c.x - starPx - 12} y={c.y + 22} textAnchor='end' className={styles.starName}>{root.name}</text>
                        ) : (
                            <text x={c.x} y={c.y + starPx + 20} textAnchor='middle' className={styles.starName}>{root.name}</text>
                        )}
                    </g>
                )}
                {rings.map((ring) => {
                    const { r, index: i } = ring;
                    const p = ring.planet;
                    if (ring.companion) {
                        const b = ring.companion;
                        const { group, px, sats } = companionParts(b);
                        return (
                            <g key={b.id} className={cx(styles.orb, selBodyId === b.id && styles.orbSelected)} onClick={(e) => (e.stopPropagation(), onSelect(b.id))} onDoubleClick={() => onEdit(b.id)}>
                                <circle cx={c.x} cy={c.y} r={r} className={styles.orbitLine} style={{ stroke: bodyColor(group[0] ?? b), strokeDasharray: '2 4' }} />
                                <circle cx={c.x} cy={c.y} r={r} className={styles.orbitHit} />
                              <g className={styles.mover} {...mover(`companion${b.id}`, inline ? held(c.x, c.y, r, Math.PI / 2) : round(c.x, c.y, r, angle(place.id, i + 50), companionYear(b)))}>
                                {b.kind === 'star' ? (
                                    starDisc(b, 0, 0, px, `galaxy-glow-${b.id}`)
                                ) : (
                                    <>
                                        <circle cx={0} cy={0} r={px + 4} className={styles.groupRing} />
                                        <circle cx={0} cy={0} r={px / 2} className={styles.orbitLine} style={{ pointerEvents: 'none' }} />
                                        {group.map((k, j) =>
                                            partner(
                                                k,
                                                mover(`group${k.id}`, inline ? held(0, 0, px / 2, j * ((2 * Math.PI) / group.length)) : round(0, 0, px / 2, j * ((2 * Math.PI) / group.length), GROUP_SECONDS)),
                                                k.kind === 'star' ? starDisc(k, 0, 0, Math.max(3, typePx(k) * COMPANION_SCALE * 0.6), `galaxy-glow-${k.id}`) : <g transform='translate(-6 -6)'><BodyIcon body={k} size={12} /></g>,
                                            ),
                                        )}
                                        {groupStream(group, 0, 0, px / 2, (j) => j * ((2 * Math.PI) / group.length), (j) => j * ((2 * Math.PI) / group.length), (k) => Math.max(3, typePx(k) * COMPANION_SCALE * 0.6), GROUP_SECONDS)}
                                    </>
                                )}
                                {sats.map((m, j) => {
                                    const sr = px + SAT_GAP * (j + 1);
                                    const on = selBodyId === m.id;
                                    if (m.kind === 'belt') {
                                        return (
                                            <g key={m.id} className={cx(styles.orb, on && styles.orbSelected)} style={{ color: bodyColor(m) }} onClick={(e) => (e.stopPropagation(), onSelect(m.id))} onDoubleClick={(e) => (e.stopPropagation(), onEdit(m.id))}>
                                                <circle cx={0} cy={0} r={sr} className={styles.ringBand} strokeDasharray='1 3' />
                                                <circle cx={0} cy={0} r={sr} className={styles.orbitHit} style={{ strokeWidth: SAT_GAP * 0.8 }} />
                                            </g>
                                        );
                                    }
                                    const dot = Math.min(m.kind === 'barycenter' ? 6 : bodyPx(m), SAT_GAP / 2);
                                    return (
                                        <g key={m.id} className={cx(styles.orb, on && styles.orbSelected)} onClick={(e) => (e.stopPropagation(), onSelect(m.id))} onDoubleClick={(e) => (e.stopPropagation(), onEdit(m.id))}>
                                            <circle cx={0} cy={0} r={sr} className={styles.orbitLine} style={m.kind === 'planet' ? { stroke: zoneOf(m.orbit, hostOf(place.bodies, b) ?? 'sunlike').color } : undefined} />
                                            <circle cx={0} cy={0} r={sr} className={styles.orbitHit} style={{ strokeWidth: SAT_GAP * 0.8 }} />
                                          <g className={styles.mover} {...mover(`sat${m.id}`, inline ? held(0, 0, sr, 0) : round(0, 0, sr, angle(b.id, j + 1), satYear(m, j)))}>
                                            {m.kind === 'station' ? (
                                                <rect x={-3} y={-3} width='6' height='6' fill={bodyColor(m)} transform='rotate(45)' />
                                            ) : m.kind === 'barycenter' ? (
                                                <g transform='translate(-6 -6)'><BodyIcon body={m} size={12} /></g>
                                            ) : (
                                                <>
                                                    <circle cx={0} cy={0} r={dot} fill={bodyColor(m)} />
                                                    <BodyTexture body={m} x={0} y={0} r={dot} />
                                                </>
                                            )}
                                          </g>
                                        </g>
                                    );
                                })}
                                {inline ? (
                                    <text x={-px - sats.length * SAT_GAP - 10} y={5} textAnchor='end' className={styles.starName}>{b.name}</text>
                                ) : (
                                    <text x={0} y={-px - 8 - sats.length * SAT_GAP} textAnchor='middle' className={styles.starName}>{b.name}</text>
                                )}
                              </g>
                                {orbitStream(b, r, i, px)}
                            </g>
                        );
                    }
                    if (ring.belt) {
                        const b = ring.belt;
                        const band = Math.max(8, Math.min(BELT_REACH * 2 - 2, auToPx(b.orbit + (b.width ?? 0) / 2) - auToPx(b.orbit - (b.width ?? 0) / 2)));
                        return (
                            <g key={b.id} className={cx(styles.orb, styles.belt, selBodyId === b.id && styles.orbSelected)} style={{ color: bodyColor(b) }} onClick={(e) => (e.stopPropagation(), onSelect(b.id))} onDoubleClick={() => onEdit(b.id)}>
                                <circle cx={c.x} cy={c.y} r={r} className={styles.beltBand} style={{ strokeWidth: band }} />
                                {BELT_LANES.map((lane) => (
                                    <circle key={lane.at} cx={c.x} cy={c.y} r={r + lane.at * band} className={styles.beltDots} strokeDasharray={`0.1 ${lane.gap}`} transform={`rotate(${lane.gap * 20} ${c.x} ${c.y})`} />
                                ))}
                                <circle cx={c.x} cy={c.y} r={r} className={styles.orbitHit} style={{ strokeWidth: band + 4 }} />
                                <text x={c.x} y={c.y + r + 4} textAnchor='middle' className={styles.beltName}>{b.name}</text>
                            </g>
                        );
                    }
                    if (!p) {
                        return (
                            <g key={`gap${ring.n}`} className={styles.addRing} onClick={(e) => (e.stopPropagation(), onAdd?.({ ordinal: ring.n, orbit: ring.orbit, between: ring.between }))}>
                                <circle cx={c.x} cy={c.y} r={r} className={styles.orbitHit} style={{ strokeWidth: GAP_REACH * 1.6 }} />
                                <circle cx={c.x} cy={c.y} r={r} />
                                <title>Add {slotName(ring.n)}</title>
                                {over <= 1.5 && <text x={c.x} y={inline ? c.y + r + 4 : c.y - r + 4} textAnchor='middle'>+ add {slotName(ring.n)}</text>}
                            </g>
                        );
                    }
                    const [bx, by] = [0, 0];
                    const pr = ring.px;
                    const zone = host ? zoneOf(p.orbit, host) : ZONES[2];
                    const { group, kids, partPx, groupR, inner } = slotParts(p, pr);
                    const { moons, gap, slotAt, extent, band, ringed } = moonLanes(kids);
                    return (
                        <g key={p.id} className={cx(styles.orb, selBodyId === p.id && styles.orbSelected)} onClick={(e) => (e.stopPropagation(), onSelect(p.id))} onDoubleClick={() => onEdit(p.id)}>
                            <circle cx={c.x} cy={c.y} r={r} className={styles.orbitLine} style={{ stroke: zone.color }} />
                            <circle cx={c.x} cy={c.y} r={r} className={styles.orbitHit} />
                          <g className={styles.mover} {...mover(`planet${p.id}`, inline ? held(c.x, c.y, r, Math.PI / 2) : round(c.x, c.y, r, angle(place.id, i), planetYear(i)))}>
                            {group.length === 0 ? (
                                <>
                                    <circle cx={bx} cy={by} r={pr} fill={bodyColor(p)} />
                                    <BodyTexture body={p} x={bx} y={by} r={pr} />
                                    <circle cx={bx} cy={by} r={pr} className={styles.shade} />
                                </>
                            ) : (
                                <>
                                    <circle cx={0} cy={0} r={inner + 3} className={styles.groupRing} />
                                    <circle cx={0} cy={0} r={groupR} className={styles.orbitLine} style={{ pointerEvents: 'none' }} />
                                    {group.map((k, j) => {
                                        const kr = partPx(k);
                                        return partner(
                                            k,
                                            mover(`group${k.id}`, inline ? held(0, 0, groupR, j * ((2 * Math.PI) / group.length)) : round(0, 0, groupR, j * ((2 * Math.PI) / group.length), GROUP_SECONDS / 2)),
                                            <>
                                                <circle cx={0} cy={0} r={kr} fill={bodyColor(k)} className={styles.partDisc} />
                                                <BodyTexture body={k} x={0} y={0} r={kr} />
                                                <circle cx={0} cy={0} r={kr} className={styles.shade} />
                                                {partSats(k, kr)}
                                            </>,
                                        );
                                    })}
                                </>
                            )}
                            {/* Inline: names beside the bodies, since the next orbits are above and below */}
                            {inline ? (
                                <text x={bx - inner - extent - 10} y={by + 5} textAnchor='end'>{group.length && p.unnamed ? group.map((k) => k.name).join(' & ') : p.name}</text>
                            ) : (
                                <text x={bx} y={by - inner - 8 - extent} textAnchor='middle'>{group.length && p.unnamed ? group.map((k) => k.name).join(' & ') : p.name}</text>
                            )}
                            {/* Rings first, so moons pass over them */}
                            {[...kids.filter((m) => m.kind === 'belt'), ...moons].map((m) => {
                                const row = moons.indexOf(m);
                                const mr = inner + slotAt(row);
                                const [mx, my] = [0, 0];
                                const on = selBodyId === m.id;
                                const moonPx = Math.min(bodyPx(m), MOON_GAP / 2, gap * 0.8);
                                if (m.kind === 'belt') {
                                    const { mid, px } = band(m);
                                    return (
                                        <g key={m.id} className={cx(styles.orb, on && styles.orbSelected)} style={{ color: bodyColor(m) }} onClick={(e) => (e.stopPropagation(), onSelect(m.id))} onDoubleClick={(e) => (e.stopPropagation(), onEdit(m.id))}>
                                            <circle cx={bx} cy={by} r={inner + mid} className={styles.ringBand} style={{ strokeWidth: px }} />
                                            <circle cx={bx} cy={by} r={inner + mid} className={styles.orbitHit} style={{ strokeWidth: Math.max(px, gap * 0.5) }} />
                                        </g>
                                    );
                                }
                                const rows = moons.length;
                                const namePx = moonNamePx(rows, inline);
                                const rowPx = namePx * (13 / MOON_NAME_PX);
                                const nameStyle = { '--moon-name': `${namePx}px` } as React.CSSProperties;
                                return (
                                    <g key={m.id} className={cx(styles.orb, on && styles.orbSelected)} onClick={(e) => (e.stopPropagation(), onSelect(m.id))} onDoubleClick={(e) => (e.stopPropagation(), onEdit(m.id))}>
                                        <circle cx={bx} cy={by} r={mr} className={styles.orbitLine} />
                                        <circle cx={bx} cy={by} r={mr} className={styles.orbitHit} style={{ strokeWidth: gap * (ringed ? 0.4 : 0.8) }} />
                                      <g className={styles.mover} {...mover(`moon${m.id}`, inline ? held(0, 0, mr, 0) : round(0, 0, mr, angle(p.id, row + 1), moonMonth(m)))}>
                                        {m.kind === 'station' ? (
                                            <rect x={mx - 3} y={my - 3} width='6' height='6' fill={bodyColor(m)} transform={`rotate(45 ${mx} ${my})`} />
                                        ) : (
                                            <>
                                                <circle cx={mx} cy={my} r={moonPx} fill={bodyColor(m)} />
                                                <BodyTexture body={m} x={mx} y={my} r={moonPx} />
                                                {place.bodies.filter((b) => b.kind === 'belt' && b.parentId === m.id).slice(0, 1).map((b) => (
                                                    <circle key={b.id} cx={mx} cy={my} r={moonPx + 2.5} className={styles.ringBand} style={{ color: bodyColor(b), strokeWidth: 1.5 }} />
                                                ))}
                                            </>
                                        )}
                                      </g>
                                        {inline ? (
                                            <text x={bx + inner + extent + 10} y={by + namePx * 0.36 + (row - (rows - 1) / 2) * rowPx} textAnchor='start' style={nameStyle} className={cx(styles.moonName, on && styles.moonNameOn)}>{m.name}</text>
                                        ) : (
                                            <text x={bx} y={by + inner + extent + 3 + namePx + row * rowPx} textAnchor='middle' style={nameStyle} className={cx(styles.moonName, on && styles.moonNameOn)}>{m.name}</text>
                                        )}
                                    </g>
                                );
                            })}
                          </g>
                        </g>
                    );
                })}
                {onAdd && (
                    <g className={styles.addRing} onClick={(e) => (e.stopPropagation(), onAdd())}>
                        <circle cx={c.x} cy={c.y} r={addR} className={styles.orbitHit} />
                        <circle cx={c.x} cy={c.y} r={addR} />
                        <text x={c.x} y={inline ? c.y + addR + 16 : c.y - addR - 7} textAnchor='middle'>+ add a planet</text>
                    </g>
                )}
              </g>
            </svg>
            {!inline && <button type='button' className={cx(styles.iconBtn, styles.sysMotion)} onClick={() => onMoving(!moving)} title={moving ? 'Pause the orbits' : 'Set the orbits moving'} aria-label={moving ? 'Pause the orbits' : 'Set the orbits moving'} aria-pressed={moving}>
                <svg width='14' height='14' viewBox='0 0 14 14' fill='currentColor' aria-hidden>
                    {moving ? <path d='M2 1H6V13H2ZM8 1H12V13H8Z' /> : <path d='M2 1L13 7L2 13Z' />}
                </svg>
            </button>}
            {host && !host.hole && (
                <div className={styles.sysLegend}>
                    {ZONES.map((z) => (
                        <span key={z.key}><i style={{ background: z.color }} />{z.label}</span>
                    ))}
                </div>
            )}
        </div>
    );
}

// ---------- Telemetry ----------
function Row({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className={styles.trow}>
            <span className={styles.tk}>{label}</span>
            <span className={styles.tleader} aria-hidden />
            <span className={styles.tv}>{value}</span>
        </div>
    );
}

function Meter({ score }: { score: number }) {
    const lit = Math.round((score / 100) * 8);
    return (
        <div className={styles.trow}>
            <span className={styles.tk}>Habitability</span>
            <span className={styles.meter} role='img' aria-label={`Habitability ${score} percent`}>
                {Array.from({ length: 8 }, (_, i) => (
                    <i key={i} className={cx(i < lit && (i === 0 ? styles.meterLow : i < 4 ? styles.meterMid : styles.meterHigh))} />
                ))}
            </span>
            <span className={styles.tv}>{score}%</span>
        </div>
    );
}

function Telemetry({ place, body }: { place: Place; body: Body }) {
    const host = hostOf(place.bodies, body);
    const parent = place.bodies.find((b) => b.id === body.parentId);
    const unit = unitOf(place.bodies, body);
    const around = place.bodies.filter((b) => b.parentId === body.id);
    if (body.kind === 'star' || (body.kind === 'barycenter' && body.type === 'stars')) {
        const type = STAR_TYPES[body.type];
        const lum = lumOf(place.bodies, body);
        return (
            <div className={styles.telemetry}>
                <Row label='Kind' value={body.kind === 'star' ? (type?.label ?? 'Star') : groupLabel(body)} />
                {body.kind === 'barycenter' && <Row label={`The ${groupWord(body.members ?? 2)}`} value={memberNames(place, body)} />}
                {lum > 0 && <Row label='Brightness' value={lum >= 0.95 && lum <= 1.05 ? 'like the Sun' : `${fmtNum(lum)} times the Sun`} />}
                <Row label='Mass' value={`${fmtNum(massOf(place.bodies, body))} Suns`} />
                {parent && <Row label='Orbits' value={`${parent.name} at ${fmtNum(body.orbit)} AU`} />}
                {host && !host.hole && <Row label='Temperate orbit' value={`about ${fmtNum(habAU(host) * 1.1)} AU out`} />}
                <Row label='Planets' value={around.filter(isSlot).length} />
                {body.kind === 'star' && around.some(isStarry) && <Row label='Companion stars' value={around.filter(isStarry).length} />}
                <Row label='Belts' value={around.filter((b) => b.kind === 'belt').length} />
            </div>
        );
    }
    if (body.kind === 'barycenter') {
        return (
            <div className={styles.telemetry}>
                <Row label='Kind' value={groupLabel(body)} />
                <Row label={`The ${groupWord(body.members ?? 2)}`} value={memberNames(place, body)} />
                <Row label='Mass' value={`${fmtNum(massOf(place.bodies, body))} Earths`} />
                <Row label='Orbits' value={`${parent?.name ?? 'nothing'} at ${fmtNum(body.orbit)} AU`} />
                {host && (
                    <>
                        <Row label='Year' value={`${fmtNum(yearDays(body.orbit, host))} equinoxes`} />
                        {!host.hole && <Row label='Climate' value={`${zoneOf(body.orbit, host).label} orbit`} />}
                    </>
                )}
                <Row label='Moons and stations' value={around.filter((b) => b.kind === 'moon' || b.kind === 'station').length} />
            </div>
        );
    }
    if (body.kind === 'belt') {
        const width = body.width ?? 0;
        return (
            <div className={styles.telemetry}>
                <Row label='Made of' value={body.type === 'rocky' ? 'Rock' : (COMPOSITIONS[body.type]?.label ?? 'Unknown')} />
                <Row label='Circles' value={`${parent?.name ?? 'nothing'} at ${fmtNum(body.orbit)} ${unit}`} />
                <Row label='Width' value={`${fmtNum(width)} ${unit}`} />
                <Row label='Reaches' value={`${fmtNum(body.orbit - width / 2)} to ${fmtNum(body.orbit + width / 2)} ${unit}`} />
                {!body.ring && host && (
                    <>
                        <Row label='Year' value={`${fmtNum(yearDays(body.orbit, host))} equinoxes`} />
                        {!host.hole && <Row label='Climate' value={`${zoneOf(body.orbit, host).label} orbit`} />}
                    </>
                )}
            </div>
        );
    }
    const hab = habitability(place, body);
    const au = orbitAU(place.bodies, body);
    return (
        <div className={styles.telemetry}>
            <Row label='Type' value={COMPOSITIONS[body.type]?.label ?? 'Unknown'} />
            <Row label='Size' value={`${describeSize(body.radiusKm)} (${fmtNum(body.radiusKm)} km)`} />
            <Row label='Orbits' value={`${parent?.name ?? 'nothing'}${unit === 'AU' ? ` at ${fmtNum(body.orbit)} AU` : `, ${fmtNum(body.orbit)} km out`}`} />
            {body.kind !== 'station' && <Row label='Gravity' value={`about ${fmtNum(gravityG(body))} g`} />}
            {body.kind !== 'station' && <Row label='Mass' value={`${fmtNum(massEarths(body))} Earths`} />}
            {body.kind === 'planet' && host && (
                <>
                    <Row label='Year' value={`${fmtNum(yearDays(au, host))} equinoxes`} />
                    {!host.hole && <Row label='Climate' value={`${zoneOf(au, host).label} orbit`} />}
                </>
            )}
            {body.kind !== 'planet' && <Row label='Bodies around it' value={around.length} />}
            {hab !== null && <Meter score={hab} />}
        </div>
    );
}

// ---------- The view ----------
export default function SystemView({ store, place, onAdd }: { store: Store; place: Place; onAdd: (slot?: PlanetSlot, kind?: CreateKind) => void }) {
    const editing = store.editing;
    // Phones: decided once per system from the first `onFits`, and never again once the member opens or folds it
    const [sheet, setSheet] = useState(false);
    const sheetDecided = useRef<number | null>(null);
    // Phones: a diagram tap scrolls the sheet to the details card; a pick from the body list doesn't
    const panelsRef = useRef<HTMLElement>(null);
    const crumbsRef = useRef<HTMLElement>(null);
    const detailsRef = useRef<HTMLDivElement>(null);
    const [focusAsk, setFocusAsk] = useState(0);
    useEffect(() => {
        const panels = panelsRef.current;
        // The card is `display: contents` on phones, so measure its section
        const section = detailsRef.current?.firstElementChild as HTMLElement | null | undefined;
        if (!focusAsk || !panels || !section || !window.matchMedia('(max-width: 760px)').matches) return;
        panels.scrollTo({ top: section.offsetTop - (crumbsRef.current?.offsetHeight ?? 0), behavior: 'auto' });
    }, [focusAsk]);
    const onFits = useCallback((fits: boolean) => {
        if (sheetDecided.current === place.id) return;
        sheetDecided.current = place.id;
        setSheet(fits);
    }, [place.id]);
    const body = store.selBody;
    const root = primaryOf(place);
    const mine = store.canEdit(place);
    const planets = place.bodies.filter((b) => b.kind === 'planet');
    const pairable = body && (body.kind === 'star' || body.kind === 'planet') && !place.bodies.some((b) => b.id === body.parentId && b.kind === 'barycenter' && (body.kind === 'star' ? b.type === 'stars' : b.type === 'planets'));

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            // Skip if a dialog is open or just closed on this key
            if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('[aria-modal="true"]')) return;
            if (!(e.target as HTMLElement).closest('input, textarea, select')) store.closeSystem();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    });

    const shortcuts: { label: string; kind: CreateKind }[] = !body
        ? []
        : isStarry(body)
          ? [{ label: '+ Planet', kind: 'planet' }, { label: '+ Belt', kind: 'belt' }, { label: '+ Companion star', kind: pairable ? 'group' : 'companion' }]
          : isSlot(body)
            ? [{ label: '+ Moon', kind: 'moon' }, { label: '+ Ring', kind: 'belt' }, { label: '+ Companion planet', kind: pairable ? 'group' : 'planet' }]
            : body.kind === 'moon'
              ? [{ label: '+ Ring', kind: 'belt' }]
              : [];
    const addPlanet = (slot?: PlanetSlot) => {
        if (store.select(place.id, !slot && body && isStarry(body) ? body.id : null)) onAdd(slot, 'planet');
    };

    return (
        <div className={styles.sys}>
            <SystemDiagram place={place} selBodyId={body?.id ?? null} onSelect={(id) => store.select(place.id, id) && id !== null && (setSheet(true), setFocusAsk((n) => n + 1))} onEdit={(id) => store.select(place.id, id) && (mine && store.startEdit(place.id, id), setSheet(true), setFocusAsk((n) => n + 1))} onAdd={mine ? addPlanet : undefined} onBack={store.closeSystem} onFits={onFits} moving={store.motion} onMoving={store.setMotion} />
            <aside ref={panelsRef} className={cx(styles.sysPanels, styles.fade, !sheet && styles.sysShut)}>
              <div className={cx('pixel-panel', styles.sysCard, styles.fade)}>
                <nav ref={crumbsRef} className={styles.crumbs} aria-label='Where you are'>
                    <button type='button' onClick={store.closeSystem}>Galaxy</button>
                    <span aria-hidden>&gt;</span>
                    {body ? <button type='button' onClick={() => store.select(place.id)}>{placeTitle(place)}</button> : <b>{placeTitle(place)}</b>}
                    {body &&
                        lineage(place.bodies, body).map((b) => (
                            <Fragment key={b.id}>
                                <span aria-hidden>&gt;</span>
                                {b === body ? <b>{b.name}</b> : <button type='button' onClick={() => store.select(place.id, b.id)}>{b.name}</button>}
                            </Fragment>
                        ))}
                    <button type='button' className={styles.sysToggle} onClick={() => setSheet(!sheet)} aria-expanded={sheet} aria-label={sheet ? 'Fold the details away' : 'Show the details'}>
                        <svg viewBox='0 0 24 12' width='24' height='12' aria-hidden><path d={sheet ? 'M2 2l10 8 10-8' : 'M2 10l10-8 10 8'} fill='none' stroke='currentColor' strokeWidth='2.5' /></svg>
                    </button>
                </nav>

                <section className={styles.sysSection}>
                    <h4 className='pixel-label'>Bodies</h4>
                    <BodyTree place={place} selBodyId={body?.id ?? null} onPick={(id) => store.select(place.id, id)} onOpen={(id) => store.select(place.id, id) && mine && store.startEdit(place.id, id)} />
                    {mine && (
                        <div className={cx(styles.actions, styles.sysAdd)}>
                            {shortcuts.length === 0 && <button type='button' className={styles.btnQuiet} onClick={() => store.select(place.id, null) && onAdd()}>+ Add</button>}
                            {shortcuts.map(({ label, kind }) => (
                                <button key={label} type='button' className={styles.btnQuiet} onClick={() => onAdd(undefined, kind)}>{label}</button>
                            ))}
                        </div>
                    )}
                </section>
              </div>

              <div ref={detailsRef} className={cx('pixel-panel', styles.sysCard, styles.fade)}>
                {body ? (
                    <section className={styles.sysSection}>
                        <header className={styles.detailHead}>
                            <BodyPortrait body={body} />
                            <div>
                                <h3><BodyName body={body} paren /></h3>
                                <p className='pixel-label'>{body.kind === 'star' ? kindLabel(body) : `${kindLabel(body)} ${designation(body)}`.trim()}</p>
                            </div>
                        </header>
                        {!(editing && mine) && <Writeup of={body} />}
                        {editing && mine ? (
                            <>
                                <TextFields key={body.id} store={store} place={place} body={body} />
                                <BodyFields kind={body.kind} draft={body} starType={hostOf(place.bodies, body) ?? 'sunlike'} system={place} selfId={body.id} planet={place.bodies.find((b) => b.id === body.parentId && !isStarry(b))} primary={place.bodies.find((b) => b.id === body.parentId)} onChange={(patch) => store.draftEdit(patch)} />
                                <ColorField store={store} body={body} />
                            </>
                        ) : (
                            <Telemetry place={place} body={body} />
                        )}
                        {mine && (
                            <div className={styles.actions}>
                                <EditButtons store={store} place={place} body={body} />
                                {body.parentId !== null && !editing && <DeleteButton key={body.id} onDelete={() => store.removeBody(place.id, body.id)} />}
                            </div>
                        )}
                        <Travelogue store={store} place={place} body={body} />
                    </section>
                ) : (
                    <section className={styles.sysSection}>
                        <header className={styles.detailHead}>
                            <SystemDot place={place} />
                            <div>
                                <h3>{placeTitle(place)}</h3>
                                <p className='pixel-label'>{place.placeholder ? 'System, star not named yet' : 'System'}</p>
                            </div>
                        </header>
                        {editing && mine ? <TextFields key={place.id} store={store} place={place} body={null} /> : <Writeup of={place} />}
                        {place.placeholder && mine && !editing && <RenameRow key={place.id} store={store} place={place} />}
                        <div className={styles.telemetry}>
                            <Row label='Region' value={regionLabel(place, 'full')} />
                            <Row label='Position' value={place.precision === 'region' ? 'not pinned down' : sectorOf(place.pos)} />
                            <Row label={root?.kind === 'barycenter' ? 'Stars' : 'Star'} value={root?.kind === 'barycenter' ? memberNames(place, root) : (STAR_TYPES[root?.type ?? '']?.label ?? 'none')} />
                            {place.bodies.filter((b) => b.kind === 'star').length > 1 && <Row label='Stars in all' value={place.bodies.filter((b) => b.kind === 'star').length} />}
                            <Row label='Planets' value={planets.length} />
                            <Row label='Moons and stations' value={place.bodies.filter((b) => b.kind === 'moon' || b.kind === 'station').length} />
                            <Row label='Belts and rings' value={place.bodies.filter((b) => b.kind === 'belt').length} />
                            <Row label='Added by' value={place.owner.username} />
                        </div>
                        {mine && (
                            <div className={styles.actions}>
                                <EditButtons store={store} place={place} body={null} />
                            </div>
                        )}
                        <Travelogue store={store} place={place} body={null} />
                    </section>
                )}
              </div>
            </aside>
        </div>
    );
}
