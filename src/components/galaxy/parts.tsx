'use client';


import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import DeleteControl from '@/components/DeleteControl';
import Link from 'next/link';
import RichText from '@/components/RichText';
import WikiLink from '@/components/WikiLink';
import { decodeEntities } from '@/lib/html';
import { seasonOrder } from '@/lib/seasons';
import { isValidSlug, slugify } from '@/lib/slug';
import {
    childrenInOrder, groupZoneLimits, BELT_TYPES, BELT_WIDTH_RANGE, MOON_ORBIT_RANGE, GROUP_PLANET_RANGE, GROUP_PLANET_REFS, GROUP_STAR_RANGE, GROUP_STAR_REFS, BELT_WIDTH_REFS, COMPOSITIONS, LANDMARK_CATEGORIES, MOON_ORBIT_REFS, ONE_OF_GROUP_SHARE, ORBIT_RANGE, ORBIT_REFS, REGIONS, RING_WIDTH_RANGE, RING_WIDTH_REFS, SIZE_RANGE, SIZE_REFS, STAR_TYPES, ZONES,
    beltDraft, beltWidthMax, bodyColor, landColor, describeSize, fmtNum, componentsOf, freeBand, fromT, groupLabel, groupMembers, groupWith, groupWord, fullAddress, gravityG, habAU, lifted, planetNumber, randomPointIn, regionAt, regionLabel, letters, ringRange, roman, satelliteRange, stationMark, wouldBe, wouldPair, hostOf, isSlot, isStarry, massOf, massEarths, orbitAU, isMainSequence, mainSequenceType, starHost, starMass, starMassBounds, starDrawPx, primaryOf, unitOf, sectorOf, toT, vary, yearDays, zoneOf, placeTitle,
} from './data';
import type { Body, BodyKind, Draft, Host, Place, Ref, RegionKey, Vec3 } from './data';
import type { Store, Where } from './store';
import ColourInput from '@/components/ColourInput';
import styles from './galaxy.module.scss';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');
export const KIND_LABEL: Record<string, string> = { star: 'Star', planet: 'Planet', moon: 'Moon', station: 'Station', belt: 'Belt', barycenter: 'Group', system: 'System', landmark: 'Landmark' };
/** "Planet 3", "Planet 3-A", "Star B", "Ring". */
export function kindLabel(b: Body): string {
    if (b.kind === 'planet') return `Planet ${b.num}${b.letter ? `-${b.letter}` : ''}`;
    if (b.kind === 'star' && b.letter) return `Star ${b.letter}`;
    if (b.kind === 'barycenter') return groupLabel(b);
    if (b.kind === 'belt' && b.ring) return 'Ring';
    return KIND_LABEL[b.kind];
}

// ---------- Inputs that never ask for a raw number ----------
interface ScaleProps {
    label: string;
    value: number;
    onChange: (v: number) => void;
    refs: Ref[];
    range: [number, number];
    readout: string;
    /** Planet orbits only: draws the warm-to-cold bands. */
    starType?: string | Host;
    /** Without it, a ruler to click along. */
    sizes?: boolean;
    unit: string;
    bounds: [number, number];
}

/** Click to type an exact number. */
function Readout({ text, value, unit, bounds, onChange, whole, label = `a value in ${unit}` }: { text: string; value: number; unit: string; bounds: [number, number]; onChange: (v: number) => void; whole?: boolean; label?: string }) {
    const [typed, setTyped] = useState<string | null>(null);
    const asText = String(Number(value.toPrecision(6)));
    if (typed === null) {
        return (
            <button type='button' className={styles.fieldReadout} onClick={() => setTyped(asText)} title={`Type ${label}`}>
                {text}
            </button>
        );
    }
    const commit = () => {
        const v = Number(typed);
        // Opened and left as it was: the rounded text must not replace the value (or set a star's default mass)
        if (typed !== asText && typed.trim() !== '' && Number.isFinite(v) && v > 0) onChange(Math.max(bounds[0], Math.min(bounds[1], whole ? Math.round(v) : v)));
        setTyped(null);
    };
    return (
        <span className={styles.fieldTyped}>
            <input
                type='number'
                autoFocus
                min={bounds[0]}
                max={bounds[1]}
                step={whole ? 1 : 'any'}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onFocus={(e) => e.currentTarget.select()}
                onBlur={commit}
                onKeyDown={(e) => {
                    if (e.key === 'Enter') e.currentTarget.blur();
                    if (e.key === 'Escape') {
                        e.stopPropagation();
                        setTyped(null);
                    }
                }}
                aria-label={label}
            />
            {unit}
        </span>
    );
}

function ScaleInput({ label, value, onChange, refs, range, readout, starType, sizes, unit, bounds }: ScaleProps) {
    const t = Math.max(0, Math.min(1, toT(value, range)));
    const nearest = refs.reduce((best, r) => (Math.abs(Math.log(value / r.value)) < Math.abs(Math.log(value / best.value)) ? r : best), refs[0]);
    const hab = starType ? habAU(starType) : 1;
    const bands = starType
        ? `linear-gradient(90deg, ${ZONES.map((z, i) => {
              const edges = [0, 0.5, 0.9, 1.6, 6, 1e6];
              const a = Math.max(0, Math.min(1, toT(Math.max(edges[i] * hab, range[0]), range))) * 100;
              const b = Math.max(0, Math.min(1, toT(Math.min(edges[i + 1] * hab, range[1]), range))) * 100;
              return `${z.color} ${a}%, ${z.color} ${b}%`;
          }).join(', ')})`
        : undefined;
    const nudge = (by: number) => onChange(fromT(Math.max(0, Math.min(1, t + by)), range));
    // Measured, so it holds at any width. Colliding labels keep their tick and show text on hover; the leftmost wins,
    // except minor labels, which yield to all
    const ruler = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const el = ruler.current;
        if (!el) return;
        const declutter = () => {
            const all = [...el.querySelectorAll<HTMLElement>('[data-ref]')];
            // A label that would run past the ruler's end goes left of its tick
            for (const label of all) label.toggleAttribute('data-flipped', label.offsetLeft + label.offsetWidth > el.clientWidth);
            // offsetLeft ignores the flip's transform
            const left = (label: HTMLElement) => label.offsetLeft - (label.hasAttribute('data-flipped') ? label.offsetWidth : 0);
            all.sort((a, b) => left(a) - left(b));
            const shown: HTMLElement[] = [];
            const clear = (label: HTMLElement) => shown.every((o) => left(label) + label.offsetWidth + 6 <= left(o) || left(o) + o.offsetWidth + 6 <= left(label));
            for (const label of [...all.filter((l) => !l.hasAttribute('data-minor')), ...all.filter((l) => l.hasAttribute('data-minor'))]) {
                const crowded = !clear(label);
                label.toggleAttribute('data-crowded', crowded);
                if (!crowded) shown.push(label);
            }
        };
        declutter();
        const watch = new ResizeObserver(declutter);
        watch.observe(el);
        return () => watch.disconnect();
    });

    return (
        <div className={styles.field}>
            <div className={styles.fieldHead}>
                <span className='pixel-label'>{label}</span>
                <Readout text={readout} value={value} unit={unit} bounds={bounds} onChange={onChange} />
            </div>
            {sizes ? (
                <div className={styles.lineup}>
                    {refs.map((r) => (
                        <button key={r.key} type='button' className={cx(nearest.key === r.key && styles.lineupOn)} onClick={() => onChange(vary(r.value, refs, range))} title={`Like ${r.label}`}>
                            <i style={{ width: 6 + 40 * toT(r.value, range), height: 6 + 40 * toT(r.value, range) }} />
                            <span>{r.label.replace('the ', '')}</span>
                        </button>
                    ))}
                </div>
            ) : (
                <div
                    ref={ruler}
                    className={styles.ruler}
                    style={{ background: bands }}
                    onClick={(e) => {
                        const box = e.currentTarget.getBoundingClientRect();
                        onChange(fromT(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)), range));
                    }}
                    onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') nudge(-0.02);
                        if (e.key === 'ArrowRight' || e.key === 'ArrowUp') nudge(0.02);
                    }}
                    role='slider'
                    aria-label={label}
                    aria-valuenow={Math.round(t * 100)}
                    tabIndex={0}
                >
                    {/* The range can be capped (a group's zone), leaving some refs beyond either end */}
                    {refs.filter((r) => r.value >= range[0] && r.value <= range[1]).map((r) => (
                        <span key={r.key} data-ref data-minor={r.minor || undefined} className={styles.rulerRef} style={{ left: `${toT(r.value, range) * 100}%` }} title={r.label.replace('the ', '')}>{r.label.replace('the ', '')}</span>
                    ))}
                    <b style={{ left: `${t * 100}%` }} />
                </div>
            )}
        </div>
    );
}

export interface BodyDraft {
    type: string;
    radiusKm: number;
    /** Stars: in Suns; null = the type's default. */
    massSun?: number | null;
    orbit: number;
    width?: number;
    /** Planets: "this is planet N". */
    ordinal?: number | null;
    /** Stations: GUY year built. */
    builtYear?: number | null;
    iteration?: number | null;
}

export interface PlanetSlot {
    ordinal: number;
    orbit: number;
    /** The neighbours' orbits. */
    between?: [number, number];
}

/** For a planet whose inner neighbours are not on the map. */
function PlanetNumber({ draft, onChange, system, selfId, host }: { draft: BodyDraft; onChange: (patch: Partial<BodyDraft>) => void; system?: Place; selfId?: number; host?: Body }) {
    const star = host ?? (system && primaryOf(system));
    const { n, min } = planetNumber((system?.bodies ?? []).filter((b) => b.id !== selfId), star?.id ?? null, draft.orbit, draft.ordinal ?? null);
    const prefix = star && (star.gu || (!star.unnamed ? star.name : ''));
    return (
        <div className={styles.field}>
            <div className={styles.fieldHead}>
                <span className='pixel-label'>Planet number</span>
                <span className={styles.fieldReadout}>{prefix ? `${prefix}-${n}` : `Planet ${n} of its star`}</span>
            </div>
            <div className={styles.stepper}>
                <button type='button' className={styles.chip} disabled={n <= min} onClick={() => onChange({ ordinal: n - 1 > min ? n - 1 : null })} aria-label='One planet closer to the star'>-</button>
                <Readout text={String(n)} value={n} unit='' bounds={[min, 99]} whole label='the planet number' onChange={(v) => onChange({ ordinal: v > min ? v : null })} />
                <button type='button' className={styles.chip} disabled={n >= 99} onClick={() => onChange({ ordinal: n + 1 })} aria-label='One planet farther from the star'>+</button>
            </div>
        </div>
    );
}

/** The member enters both; the map never makes them up. */
function StationBuilt({ draft, onChange, prefix }: { draft: BodyDraft; onChange: (patch: Partial<BodyDraft>) => void; prefix?: string }) {
    const [text, setText] = useState(draft.builtYear == null ? '' : String(draft.builtYear));
    const iteration = draft.iteration ?? 1;
    const known = draft.builtYear != null;
    const mark = stationMark(draft);
    const typed = (value: string) => {
        setText(value);
        const t = value.trim();
        if (t === '') onChange({ builtYear: null, iteration: null });
        else if (/^-?\d{1,9}$/.test(t)) onChange({ builtYear: Number(t), iteration });
    };
    return (
        <div className={styles.field}>
            <div className={styles.fieldHead}>
                <span className='pixel-label'>Built</span>
                <span className={styles.fieldReadout}>{known ? (prefix ? `${prefix}.${mark}` : mark) : 'No designation until the year is known'}</span>
            </div>
            <input inputMode='numeric' value={text} onChange={(e) => typed(e.target.value)} placeholder='GUY year it was built, e.g. 3016' aria-label='The GUY year it was built' />
            <div className={styles.stepper}>
                <span className='pixel-label'>Iteration</span>
                <button type='button' className={styles.chip} disabled={!known || iteration <= 1} onClick={() => onChange({ iteration: iteration - 1 })} aria-label='An earlier iteration'>-</button>
                <b>{iteration}</b>
                <button type='button' className={styles.chip} disabled={!known || iteration >= 99} onClick={() => onChange({ iteration: iteration + 1 })} aria-label='A later iteration'>+</button>
            </div>
        </div>
    );
}

/** Never empty. */
const within = (range: [number, number], limit: [number, number]): [number, number] => {
    const lo = Math.max(range[0], limit[0]);
    return [lo, Math.max(lo * 1.001, Math.min(range[1], limit[1]))];
};
const clampTo = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));

/** AU */
function StarDistance({ draft, onChange, primary, limit }: { draft: BodyDraft; onChange: (patch: Partial<BodyDraft>) => void; primary: Body; limit: [number, number] }) {
    const group = primary.kind === 'barycenter';
    const range = within(group ? GROUP_STAR_RANGE : ORBIT_RANGE, limit);
    // Not clamped to the slider: a typed orbit may lie beyond it, and the form shows what Save sends
    const orbit = draft.orbit;
    return (
        <ScaleInput
            label={group ? `Distance from the ${groupWord(primary.members ?? 2)}'s center` : `Distance from ${primary.name}`}
            value={orbit}
            onChange={(v) => onChange({ orbit: v })}
            refs={group ? GROUP_STAR_REFS : ORBIT_REFS}
            range={range}
            unit='AU'
            bounds={within([0.001, 1e5], limit)}
            readout={`${fmtNum(orbit)} AU`}
        />
    );
}

export function BodyFields({ kind, draft, onChange, starType, system, selfId, planet, primary }: { kind: BodyKind; draft: BodyDraft; onChange: (patch: Partial<BodyDraft>) => void; starType: string | Host; system?: Place; selfId?: number; /** Moons and stations. */ planet?: Body; primary?: Body }) {
    const zone: [number, number] = system ? groupZoneLimits(system.bodies, { id: selfId, kind, type: draft.type }, primary ?? planet) : [0, Infinity];
    // Clamp so what Save sends is what the slider shows (older saves can sit outside the zone)
    const zoneOrbit = clampTo(draft.orbit, [zone[0] + (kind === 'belt' ? (draft.width ?? 0) / 2 : 0), zone[1]]);
    useEffect(() => {
        if (zoneOrbit !== draft.orbit) onChange({ orbit: zoneOrbit });
    }, [zoneOrbit, draft.orbit, onChange]);
    if (kind === 'star') {
        return (
            <>
                <div className={styles.field}>
                    <div className={styles.fieldHead}>
                        <span className='pixel-label'>Kind of star</span>
                        <Readout
                            text={`${fmtNum(starMass(draft.type, draft.massSun))} M☉`}
                            value={starMass(draft.type, draft.massSun)}
                            unit='M☉'
                            bounds={starMassBounds(draft.type)}
                            onChange={(m) => onChange({ massSun: m, ...(isMainSequence(draft.type) && { type: mainSequenceType(m) }) })}
                        />
                    </div>
                    <div className={styles.chips}>
                        {Object.entries(STAR_TYPES).map(([key, s]) => (
                            <button key={key} type='button' className={cx(styles.chip, draft.type === key && styles.chipOn)} style={{ '--chip': s.color } as React.CSSProperties} onClick={() => onChange({ type: key, massSun: null })}>
                                <i className={styles.chipDot} />{s.label}
                            </button>
                        ))}
                    </div>
                </div>
                {primary && <StarDistance draft={draft} onChange={onChange} primary={primary} limit={zone} />}
            </>
        );
    }
    if (kind === 'barycenter') {
        if (!primary) return null;
        if (draft.type === 'stars') return <StarDistance draft={draft} onChange={onChange} primary={primary} limit={zone} />;
        const range = within(ORBIT_RANGE, zone);
        const orbit = draft.orbit;
        return (
            <>
                <ScaleInput
                    label='Distance from its star'
                    value={orbit}
                    onChange={(v) => onChange({ orbit: v })}
                    refs={ORBIT_REFS}
                    range={range}
                    starType={starType}
                    unit='AU'
                    bounds={within([0.001, 1e5], zone)}
                    readout={`${zoneOf(orbit, starType).label}, ${fmtNum(orbit)} AU, year of ${fmtNum(yearDays(orbit, starType))} eqx`}
                />
                <PlanetNumber draft={draft} onChange={onChange} system={system} selfId={selfId} host={primary} />
            </>
        );
    }
    if (kind === 'belt') {
        const ring = primary && !isStarry(primary) ? primary : null;
        const unit = ring ? 'km' : 'AU';
        const range: [number, number] = within(ring ? ringRange(ring) : ORBIT_RANGE, zone);
        const orbit = ring ? Math.max(draft.orbit, range[0]) : draft.orbit;
        const widest = (at: number) => Math.min(beltWidthMax(at, ring ? ring.radiusKm : 0), zone[0] > 0 ? 2 * (at - zone[0]) * 0.98 : Infinity, zone[1] < Infinity ? 2 * (zone[1] - at) * 0.98 : Infinity);
        const width = Math.min(draft.width ?? 1, widest(orbit));
        return (
            <>
                <div className={styles.field}>
                    <div className={styles.fieldHead}><span className='pixel-label'>Made of</span></div>
                    <div className={styles.chips}>
                        {BELT_TYPES.map((key) => (
                            <button key={key} type='button' className={cx(styles.chip, draft.type === key && styles.chipOn)} style={{ '--chip': COMPOSITIONS[key].color } as React.CSSProperties} onClick={() => onChange({ type: key })}>
                                <i className={styles.chipDot} />{key === 'rocky' ? 'Rock' : COMPOSITIONS[key].label}
                            </button>
                        ))}
                    </div>
                </div>
                <ScaleInput
                    label={ring ? 'Distance from what it circles' : 'Distance from its star'}
                    value={orbit}
                    onChange={(v) => onChange({ orbit: v, width: Math.min(width, widest(v)) })}
                    refs={ring ? MOON_ORBIT_REFS.filter((r) => r.value > range[0] * 1.15 && r.value <= range[1]) : ORBIT_REFS}
                    range={range}
                    starType={ring ? undefined : starType}
                    unit={unit}
                    bounds={within(ring ? [range[0], 1e9] : [0.001, 1e5], zone)}
                    readout={ring ? `${fmtNum(orbit)} km, ${fmtNum(orbit / ring.radiusKm)} radii out` : `${zoneOf(orbit, starType).label}, ${fmtNum(orbit)} AU`}
                />
                <ScaleInput
                    label='Width'
                    value={width}
                    onChange={(v) => onChange({ width: Math.min(v, widest(orbit)) })}
                    refs={ring ? RING_WIDTH_REFS : BELT_WIDTH_REFS}
                    range={ring ? RING_WIDTH_RANGE : BELT_WIDTH_RANGE}
                    unit={unit}
                    bounds={[ring ? 1 : 0.001, widest(orbit)]}
                    readout={`${fmtNum(width)} ${unit}, from ${fmtNum(orbit - width / 2)} to ${fmtNum(orbit + width / 2)}`}
                />
            </>
        );
    }
    // One of a group of planets is in km from the group's center, over the range the group was made with
    const orbitsStar = (kind === 'planet' && (!primary || isStarry(primary))) || (kind === 'station' && !!primary && isStarry(primary));
    const groupPlanet = kind === 'planet' && !orbitsStar;
    const satRange = within(groupPlanet ? GROUP_PLANET_RANGE : satelliteRange(kind, planet, draft.type), zone);
    const starRange = within(ORBIT_RANGE, zone);
    const starOrbit = draft.orbit;
    const temp = zoneOf(starOrbit, starType);
    const satRefs = groupPlanet
        ? GROUP_PLANET_REFS
        : [
              ...(planet && kind === 'moon' ? [{ key: 'roche', label: 'Roche limit', value: satRange[0], minor: true }] : []),
              ...MOON_ORBIT_REFS.filter((r) => r.value > satRange[0] * 1.15 && r.value <= satRange[1]),
          ];
    const satOrbit = groupPlanet ? draft.orbit : Math.max(draft.orbit, satRange[0]);
    return (
        <>
            {kind !== 'station' && (
                <div className={styles.field}>
                    <div className={styles.fieldHead}><span className='pixel-label'>Type</span></div>
                    <div className={styles.chips}>
                        {Object.entries(COMPOSITIONS).map(([key, comp]) => (
                            <button key={key} type='button' className={cx(styles.chip, draft.type === key && styles.chipOn)} style={{ '--chip': comp.color } as React.CSSProperties} onClick={() => onChange(kind === 'moon' && planet ? { type: key, orbit: Math.max(draft.orbit, satelliteRange(kind, planet, key)[0]) } : { type: key })}>
                                <i className={styles.chipDot} />{comp.label}
                            </button>
                        ))}
                    </div>
                </div>
            )}
            <ScaleInput
                label='Size'
                sizes
                value={draft.radiusKm}
                onChange={(v) => onChange({ radiusKm: v })}
                refs={kind === 'planet' ? SIZE_REFS.slice(1) : SIZE_REFS.slice(0, 4)}
                range={SIZE_RANGE}
                readout={`${describeSize(draft.radiusKm)}, ${fmtNum(draft.radiusKm)} km`}
                unit='km'
                bounds={[1, 1e7]}
            />
            {orbitsStar ? (
                <ScaleInput
                    label='Distance from its star'
                    value={starOrbit}
                    onChange={(v) => onChange({ orbit: v })}
                    refs={ORBIT_REFS}
                    range={starRange}
                    starType={starType}
                    unit='AU'
                    bounds={within([0.001, 1e5], zone)}
                    readout={`${temp.label}, ${fmtNum(starOrbit)} AU, year of ${fmtNum(yearDays(starOrbit, starType))} eqx`}
                />
            ) : (
                <ScaleInput
                    label={groupPlanet && primary ? `Distance from the ${groupWord(primary.members ?? 2)}'s center` : 'Distance from what it orbits'}
                    value={satOrbit}
                    onChange={(v) => onChange({ orbit: v })}
                    refs={satRefs}
                    range={satRange}
                    unit='km'
                    bounds={within([groupPlanet ? 1 : satRange[0], 1e9], zone)}
                    readout={`${fmtNum(satOrbit)} km`}
                />
            )}
            {orbitsStar && kind === 'planet' && <PlanetNumber draft={draft} onChange={onChange} system={system} selfId={selfId} host={primary} />}
            {kind === 'station' && <StationBuilt key={selfId ?? 'new'} draft={draft} onChange={onChange} prefix={primary?.gu || (primary && isStarry(primary) && !primary.unnamed ? primary.name : undefined) || planet?.gu || undefined} />}
        </>
    );
}

// ---------- Detail blocks ----------
export function Writeup({ of }: { of: Place | Body }) {
    const wiki = of.wiki;
    return (
        <>
            {of.note && <RichText html={of.note} />}
            {wiki && (
                <div className={styles.wiki}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {wiki.image && <img src={wiki.image} alt='' loading='lazy' />}
                    {wiki.intro && <p>{wiki.intro}</p>}
                    {wiki.faction && <p><span className='pixel-label'>Faction</span> {wiki.faction}</p>}
                    <WikiLink slug={of.slug ?? ''} page={wiki.page} />
                </div>
            )}
        </>
    );
}

/** `body` null: the place itself. */
export function TextFields({ store, place, body }: { store: Store; place: Place; body: Body | null }) {
    const of = body ?? place;
    const saved = {
        name: (body ? body.unnamed : place.placeholder) ? '' : of.name,
        description: decodeEntities(of.note ?? ''),
        slug: of.slug ?? '',
    };
    const value = (key: 'name' | 'description' | 'slug') => store.draft[key] ?? saved[key];
    const slug = value('slug').trim();
    const nameless = body ? body.kind !== 'station' : place.kind === 'system';

    // Placeholder: the slug ff-server would derive
    const generated = slugify(body ? (body.unnamed ? body.gu : body.name) : place.placeholder ? '' : place.name);
    const field = (key: 'name' | 'slug') => ({
        value: value(key),
        onChange: (e: React.ChangeEvent<HTMLInputElement>) => store.draftEdit({ [key]: e.target.value }),
        maxLength: 100,
    });

    return (
        <div className={styles.textFields}>
            <label className={styles.field}>
                <span className='pixel-label'>Name</span>
                <input {...field('name')} placeholder={!nameless ? undefined : body?.gu || 'Not named yet'} aria-invalid={!nameless && !value('name').trim()} />
            </label>
            {!body && place.kind === 'landmark' && (
                <label className={styles.field}>
                    <span className='pixel-label'>Kind</span>
                    <select value={store.draft.category ?? place.category ?? 'landmark'} onChange={(e) => store.draftEdit({ category: e.target.value })}>
                        {Object.entries(LANDMARK_CATEGORIES).map(([key, label]) => (
                            <option key={key} value={key}>{label}</option>
                        ))}
                    </select>
                </label>
            )}
            <label className={styles.field}>
                <span className='pixel-label'>Description</span>
                <textarea value={value('description')} onChange={(e) => store.draftEdit({ description: e.target.value })} rows={4} maxLength={5000} />
            </label>
            <label className={styles.field}>
                <span className='pixel-label'>Slug identifier</span>
                <input {...field('slug')} placeholder={generated || 'lowercase_with_underscores'} spellCheck={false} aria-invalid={!!slug && !isValidSlug(slug)} />
                {!!slug && !isValidSlug(slug) && <span className={styles.fieldError}>Lowercase letters and digits, joined by underscores</span>}
            </label>
        </div>
    );
}

function editProblem(store: Store, place: Place, body: Body | null): string | null {
    const name = store.draft.name;
    const nameless = body ? body.kind !== 'station' : place.kind === 'system';
    if (name !== undefined && !name.trim() && !nameless) return 'It needs a name';
    const slug = store.draft.slug?.trim();
    if (slug && !isValidSlug(slug)) return 'The slug is not a valid one';
    return null;
}

export function EditButtons({ store, place, body, quiet }: { store: Store; place: Place; body: Body | null; quiet?: boolean }) {
    const [saving, setSaving] = useState(false);
    if (!store.editing) {
        return <button type='button' className={quiet ? styles.btnQuiet : styles.btn} onClick={() => store.startEdit(place.id, body?.id ?? null)}>Edit</button>;
    }
    const problem = editProblem(store, place, body);
    const save = async () => {
        setSaving(true);
        await store.saveEdit();
        setSaving(false);
    };
    return (
        <>
            <button type='button' className={styles.btn} onClick={() => void save()} disabled={saving || !!problem} title={problem ?? undefined}>{saving ? 'Saving…' : 'Save'}</button>
            <button type='button' className={styles.btnQuiet} onClick={store.cancelEdit} disabled={saving}>Cancel</button>
        </>
    );
}

export function ColorField({ store, body }: { store: Store; body: Body }) {
    if (body.kind === 'star' || body.kind === 'barycenter') return null;
    const gaia = body.type === 'gaia';
    const typeColor = gaia ? '#5ca84a' : (COMPOSITIONS[body.type]?.color ?? '#9aa3b8');
    const set = (color: string | null) => store.draftEdit({ color });
    return (
        <div className={styles.field}>
            <div className={styles.fieldHead}>
                <span className='pixel-label'>{gaia ? 'Land color' : 'Color'}</span>
                <span className={styles.fieldReadout}>{body.color ? body.color : `the ${(COMPOSITIONS[body.type]?.label ?? 'type').toLowerCase()} color`}</span>
            </div>
            <div className={styles.colorRow}>
                <ColourInput value={body.color ?? typeColor} onPick={set} label={gaia ? 'Land color' : 'Color'} />
                {body.color && <button type='button' className={styles.colorReset} onClick={() => set(null)}>Use the type&apos;s color</button>}
            </div>
        </div>
    );
}

export function Travelogue({ store, place, body }: { store: Store; place: Place; body: Body | null }) {
    const [adding, setAdding] = useState(false);
    const rows = body ? body.travelogue.map((tag) => ({ tag, via: '' })) : [...place.travelogue.map((tag) => ({ tag, via: '' })), ...place.bodies.flatMap((b) => b.travelogue.map((tag) => ({ tag, via: b.name })))];
    rows.sort((a, b) => {
        const [x, y] = [seasonOrder(a.tag.episode?.seasonTitle), seasonOrder(b.tag.episode?.seasonTitle)];
        return x[0] - y[0] || x[1].localeCompare(y[1]) || (a.tag.episode?.episode_no ?? 0) - (b.tag.episode?.episode_no ?? 0);
    });
    // Reconstructed episodes show as R1..Rn, which needs the whole season
    const reconstructed = rows.some(({ tag }) => tag.episode?.reconstructed);
    useEffect(() => {
        if (reconstructed) store.loadEpisodes();
        // `store` is a new object every render; depending on it would retry a failed load each time
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [reconstructed]);
    const user = store.user;
    if (rows.length === 0 && !user) return null;
    const here = body ? body.travelogue : place.travelogue;
    return (
        <section className={styles.travelogue}>
            <h4 className='pixel-label'>Travelogue</h4>
            {rows.length > 0 && (
                <ol>
                    {rows.map(({ tag, via }) => (
                        <li key={tag.id}>
                            <div className={styles.tagRow}>
                                <span>
                                    {tag.episode ? (
                                        <Link href={`/archives/${tag.episode.seasonSlug}/${tag.episode.slug}`}>
                                            {store.episodes?.find((e) => e.slug === tag.episode!.slug)?.label ?? `${tag.episode.seasonTitle} ${tag.episode.reconstructed ? 'reconstructed episode' : `episode ${tag.episode.episode_no}`}, ${tag.episode.title}`}
                                        </Link>
                                    ) : (
                                        <span className={styles.muted}>{tag.episodeSlug}</span>
                                    )}
                                    {via && <span className={styles.muted}> on {via}</span>}
                                </span>
                                {user && (user.id === tag.creatorId || store.canEdit(place)) && (
                                    <button type='button' className={styles.untag} title='Remove from the travelogue' aria-label={`Remove ${tag.episode?.title ?? tag.episodeSlug} from the travelogue`} onClick={() => store.untagEpisode(place.id, tag.id)}>
                                        ×
                                    </button>
                                )}
                            </div>
                        </li>
                    ))}
                </ol>
            )}
            {user &&
                (adding ? (
                    <EpisodePicker store={store} taken={here.map((tag) => tag.episodeSlug)} onPick={(slug) => store.tagEpisode(place.id, body?.id ?? null, slug)} onClose={() => setAdding(false)} />
                ) : (
                    <button type='button' className={styles.linkBtn} onClick={() => (store.loadEpisodes(), setAdding(true))}>
                        Tag an episode
                    </button>
                ))}
        </section>
    );
}

function EpisodePicker({ store, taken, onPick, onClose }: { store: Store; taken: string[]; onPick: (slug: string) => void; onClose: () => void }) {
    const [q, setQ] = useState('');
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    const matches = (store.episodes ?? []).filter((e) => !taken.includes(e.slug) && words.every((w) => e.label.toLowerCase().includes(w)));
    const shown = matches.slice(0, 8);
    return (
        <div className={styles.episodePicker}>
            <div className={styles.inlineForm}>
                <input
                    autoFocus
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => {
                        if (e.key === 'Escape') onClose();
                        if (e.key === 'Enter' && words.length > 0 && shown.length === 1) onPick(shown[0].slug);
                    }}
                    placeholder='Episode title or season'
                    aria-label='Find an episode'
                />
                <button type='button' className={styles.btnQuiet} onClick={onClose}>Done</button>
            </div>
            {store.episodes === null ? (
                <p className={styles.muted}>Loading episodes</p>
            ) : shown.length === 0 ? (
                <p className={styles.muted}>No episode matches</p>
            ) : (
                <ul>
                    {shown.map((e) => (
                        <li key={e.slug}>
                            <button type='button' onClick={() => onPick(e.slug)}>{e.label}</button>
                        </li>
                    ))}
                    {matches.length > shown.length && <li className={styles.muted}>and {matches.length - shown.length} more</li>}
                </ul>
            )}
        </div>
    );
}


export function designation(b: Body): string {
    if (b.kind === 'star') return b.letter ?? '';
    if (b.kind === 'barycenter') return b.type === 'stars' ? (b.letter ?? '') : '';
    if (b.kind === 'belt') return `${roman(b.num)}${b.sub ? `.${b.sub}` : ''}`;
    if (b.kind === 'moon') return letters(b.num);
    // A year and iteration mean nothing without the primary's part
    if (b.kind === 'station') return b.gu ? stationMark(b) : '';
    return '';
}

export function BodyName({ body, paren, nameClass }: { body: Body; paren?: boolean; nameClass?: string }) {
    return (
        <>
            {nameClass ? <span className={nameClass}>{body.name}</span> : body.name}
            {!body.unnamed && body.gu && <span className={styles.gu}>{paren ? `(${body.gu})` : body.gu}</span>}
        </>
    );
}

const DARK = 'rgba(0, 0, 0, 0.2)';
const LIGHT = 'rgba(255, 255, 255, 0.26)';
const CAP = 'rgba(240, 248, 255, 0.85)';
const SEA = 'rgba(46, 176, 146, 0.85)';
const ASH = 'rgba(30, 22, 22, 0.88)';
const CRUST = 'rgba(48, 20, 10, 0.5)';
const GLOW = 'rgba(255, 214, 120, 0.75)';

/** Rotated per body so no two look stamped. */
export function BodyTexture({ body, x, y, r, scope = 'map' }: { body: Body; x: number; y: number; r: number; /** Must differ where the same body is drawn twice on a page (clip ids). */ scope?: string }) {
    // Banded and polar types barely turn, keeping poles at top and bottom
    const banded = body.type === 'gas' || body.type === 'ice' || body.type === 'desert' || body.type === 'gaia' || body.type === 'hell';
    const turn = banded ? ((body.id * 47) % 50) - 25 : (body.id * 47) % 360;
    return (
        <g transform={`translate(${x} ${y}) scale(${r})`} pointerEvents='none'>
            <clipPath id={`galaxy-disc-${scope}-${body.id}`}><circle r='1' /></clipPath>
            <g clipPath={`url(#galaxy-disc-${scope}-${body.id})`}>
                <g transform={`rotate(${turn})`}>
                    {body.type === 'rocky' && (
                        <>
                            <path d='M-1.1 0.25C-0.6 0 -0.2 0.3 0.1 0.55S0.7 0.9 1.1 0.7V1.2H-1.1Z' fill={DARK} />
                            <circle cx='-0.35' cy='-0.3' r='0.27' fill={DARK} />
                            <circle cx='0.42' cy='-0.02' r='0.18' fill={DARK} />
                            <circle cx='0.2' cy='-0.58' r='0.11' fill={DARK} />
                            <circle cx='-0.41' cy='-0.36' r='0.13' fill={LIGHT} />
                        </>
                    )}
                    {body.type === 'ocean' && (
                        <>
                            <path d='M-0.75 -0.2C-0.6 -0.62 -0.1 -0.6 0.02 -0.25C0.12 0.05 -0.2 0.12 -0.3 0.3C-0.4 0.5 -0.62 0.4 -0.7 0.15Z' fill={LIGHT} />
                            <path d='M0.25 0.15C0.5 -0.05 0.85 0.2 0.7 0.5C0.6 0.75 0.3 0.8 0.2 0.55Z' fill={LIGHT} />
                            <path d='M0.3 -0.7C0.5 -0.75 0.7 -0.55 0.6 -0.42C0.5 -0.32 0.3 -0.45 0.3 -0.7Z' fill={LIGHT} />
                            <path d='M-1.1 0.5C-0.5 0.75 0.3 0.95 1.1 0.6V1.2H-1.1Z' fill={DARK} />
                        </>
                    )}
                    {body.type === 'gaia' && (() => {
                        const LAND = landColor(body);
                        return (
                        <>
                            <path d='M-0.8 -0.3C-0.65 -0.65 -0.15 -0.62 -0.05 -0.3C0.05 0 -0.25 0.1 -0.32 0.35C-0.4 0.6 -0.68 0.5 -0.74 0.2Z' fill={LAND} />
                            <path d='M0.2 0.05C0.45 -0.15 0.85 0.1 0.72 0.42C0.62 0.68 0.3 0.72 0.22 0.46Z' fill={LAND} />
                            <path d='M0.25 -0.52C0.45 -0.6 0.68 -0.45 0.58 -0.3C0.48 -0.2 0.28 -0.3 0.25 -0.52Z' fill={LAND} />
                            <path d='M-0.9 0.05Q-0.4 -0.08 0.1 0.08' fill='none' stroke={LIGHT} strokeWidth='0.07' strokeLinecap='round' />
                            <ellipse cx='0' cy='-1' rx='0.75' ry='0.3' fill={CAP} />
                            <ellipse cx='0' cy='1' rx='0.62' ry='0.25' fill={CAP} />
                        </>
                        );
                    })()}
                    {body.type === 'forest' && (
                        <>
                            <path d='M-0.85 -0.1C-0.7 -0.45 -0.3 -0.4 -0.25 -0.15C-0.2 0.1 -0.5 0.15 -0.55 0.35C-0.62 0.5 -0.85 0.35 -0.85 -0.1Z' fill={SEA} />
                            <path d='M0.1 0.3C0.35 0.15 0.8 0.3 0.75 0.6C0.7 0.85 0.3 0.85 0.15 0.62Z' fill={SEA} />
                            <path d='M0.2 -0.75C0.45 -0.82 0.75 -0.6 0.65 -0.4C0.55 -0.25 0.25 -0.35 0.2 -0.75Z' fill={SEA} />
                            <circle cx='0.05' cy='-0.15' r='0.16' fill={DARK} />
                            <circle cx='0.4' cy='0' r='0.11' fill={DARK} />
                            <circle cx='-0.25' cy='0.6' r='0.13' fill={DARK} />
                            <circle cx='-0.2' cy='-0.6' r='0.1' fill={DARK} />
                        </>
                    )}
                    {body.type === 'hell' && (
                        <>
                            <path d='M-0.6 -0.15L-0.2 -0.3L0.05 -0.05L-0.15 0.25L-0.55 0.2Z' fill={CRUST} />
                            <path d='M0.25 -0.25L0.7 -0.2L0.8 0.15L0.4 0.3L0.15 0.05Z' fill={CRUST} />
                            <path d='M-0.4 0.3L0.05 0.35L0.1 0.55L-0.45 0.55Z' fill={CRUST} />
                            <path d='M-0.9 -0.05L-0.6 -0.15M-0.2 -0.3L0.05 -0.05L0.15 0.05M0.05 -0.05L-0.15 0.25L0.05 0.35M0.8 0.15L1 0.2' fill='none' stroke={GLOW} strokeWidth='0.06' strokeLinecap='round' />
                            <path d='M-1.1 -1.1H1.1V-0.6Q0.8 -0.48 0.5 -0.62T-0.1 -0.56T-0.6 -0.66T-1.1 -0.55Z' fill={ASH} />
                            <path d='M-1.1 1.1H1.1V0.62Q0.75 0.5 0.4 0.64T-0.2 0.58T-0.7 0.66T-1.1 0.6Z' fill={ASH} />
                        </>
                    )}
                    {body.type === 'desert' && (
                        <>
                            <path d='M-1 -0.5Q-0.5 -0.7 0 -0.5T1 -0.5V-0.3Q0.5 -0.5 0 -0.3T-1 -0.3Z' fill={DARK} />
                            <path d='M-1 0.05Q-0.5 -0.15 0 0.05T1 0.05V0.3Q0.5 0.1 0 0.3T-1 0.3Z' fill={DARK} />
                            <path d='M-1 -0.2Q-0.5 -0.4 0 -0.2T1 -0.2V-0.1Q0.5 -0.3 0 -0.1T-1 -0.1Z' fill={LIGHT} />
                            <path d='M-1 0.6Q-0.5 0.4 0 0.6T1 0.6V0.72Q0.5 0.52 0 0.72T-1 0.72Z' fill={LIGHT} />
                        </>
                    )}
                    {body.type === 'ice' && (
                        <>
                            <ellipse cx='0' cy='-1' rx='0.85' ry='0.45' fill={LIGHT} />
                            <ellipse cx='0' cy='1' rx='0.7' ry='0.36' fill={LIGHT} />
                            <path d='M-0.8 0.1L-0.35 -0.1L0 0.15L0.4 -0.05L0.85 0.2M-0.35 -0.1L-0.2 -0.4M0.4 -0.05L0.3 0.4' fill='none' stroke={DARK} strokeWidth='0.07' />
                        </>
                    )}
                    {body.type === 'gas' && (
                        <>
                            <rect x='-1' y='-0.68' width='2' height='0.2' fill={DARK} />
                            <rect x='-1' y='-0.36' width='2' height='0.1' fill={LIGHT} />
                            <rect x='-1' y='-0.12' width='2' height='0.26' fill={DARK} />
                            <rect x='-1' y='0.3' width='2' height='0.09' fill={LIGHT} />
                            <rect x='-1' y='0.52' width='2' height='0.16' fill={DARK} />
                            <ellipse cx='0.36' cy='0.24' rx='0.22' ry='0.1' fill={LIGHT} />
                        </>
                    )}
                    {body.type === 'artificial' && (
                        <>
                            <path d='M-1 -0.34H1M-1 0.34H1M-0.34 -1V1M0.34 -1V1' fill='none' stroke={DARK} strokeWidth='0.08' />
                            <circle r='0.66' fill='none' stroke={LIGHT} strokeWidth='0.08' />
                        </>
                    )}
                </g>
            </g>
        </g>
    );
}

export function BodyPortrait({ body, size = 40, scope = 'portrait' }: { body: Body; size?: number; scope?: string }) {
    if (body.kind !== 'planet' && body.kind !== 'moon') return <BodyIcon body={body} size={size} />;
    return (
        <svg className={styles.bodyIcon} width={size} height={size} viewBox='0 0 40 40' aria-hidden>
            <circle cx='20' cy='20' r='19' fill={bodyColor(body)} />
            <BodyTexture body={body} x={20} y={20} r={19} scope={scope} />
            <circle cx='20' cy='20' r='18' className={styles.shade} />
        </svg>
    );
}

export function BodyIcon({ body, size = 16 }: { body: Body; size?: number }) {
    const c = bodyColor(body);
    const hole = body.kind === 'star' && body.type === 'black_hole';
    return (
        <svg className={styles.bodyIcon} width={size} height={size} viewBox='0 0 16 16' aria-hidden>
            {body.kind === 'star' && (
                <>
                    {[0, 45, 90, 135].map((a) => (
                        <line key={a} x1='8' y1='0.5' x2='8' y2='15.5' stroke={hole ? '#f0b44c' : c} strokeWidth='1.4' transform={`rotate(${a} 8 8)`} />
                    ))}
                    <circle cx='8' cy='8' r='4.2' fill={c} stroke={hole ? '#f0b44c' : 'none'} />
                </>
            )}
            {body.kind === 'planet' && (
                <>
                    <circle cx='8' cy='8' r='4.6' fill={c} />
                    <ellipse cx='8' cy='8' rx='7.4' ry='2.2' fill='none' stroke={c} strokeWidth='1.2' transform='rotate(-20 8 8)' />
                </>
            )}
            {body.kind === 'moon' && <path d='M10.5 1.8a6.4 6.4 0 1 0 0 12.4a5 5 0 1 1 0-12.4z' fill={c} />}
            {body.kind === 'station' && <path d='M8 1.5l6.5 6.5L8 14.5 1.5 8z M8 5.5L5.5 8 8 10.5 10.5 8z' fill={c} fillRule='evenodd' />}
            {body.kind === 'belt' && (
                <>
                    <circle cx='8' cy='8' r='6.2' fill='none' stroke={c} strokeWidth='2.2' strokeDasharray='1.7 1.55' />
                    {body.ring && <circle cx='8' cy='8' r='2.6' fill={c} opacity='0.55' />}
                </>
            )}
            {body.kind === 'barycenter' && (
                <>
                    <path d='M4.46 4.46A5 5 0 0 1 12.83 6.71' fill='none' stroke={body.groupColors?.[0] ?? c} strokeWidth='1.3' strokeLinecap='round' opacity='0.75' />
                    <path d='M11.54 11.54A5 5 0 0 1 3.17 9.29' fill='none' stroke={body.groupColors?.[1] ?? c} strokeWidth='1.3' strokeLinecap='round' opacity='0.75' />
                    <circle cx='4.46' cy='4.46' r='2.4' fill={body.groupColors?.[0] ?? c} />
                    <circle cx='11.54' cy='11.54' r='2.4' fill={body.groupColors?.[1] ?? c} />
                </>
            )}
        </svg>
    );
}

export function LandmarkIcon({ category, size = 16 }: { category?: string; size?: number }) {
    const c = '#7fd3e8';
    return (
        <svg className={styles.bodyIcon} width={size} height={size} viewBox='0 0 16 16' aria-hidden>
            {category === 'station' && <path d='M8 1.5l6.5 6.5L8 14.5 1.5 8z M8 5.5L5.5 8 8 10.5 10.5 8z' fill={c} fillRule='evenodd' />}
            {category === 'cluster' && [[8, 8, 2.4], [3.6, 5.2, 1.5], [12.2, 4.6, 1.3], [4.6, 11.8, 1.3], [12, 11.6, 1.6], [8, 2.6, 1]].map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={c} />)}
            {category === 'nebula' && (
                <>
                    <circle cx='6' cy='9' r='4.4' fill={c} opacity='0.55' />
                    <circle cx='10.4' cy='6.6' r='3.8' fill={c} opacity='0.55' />
                    <circle cx='10' cy='10.6' r='2.8' fill={c} opacity='0.55' />
                </>
            )}
            {category !== 'station' && category !== 'cluster' && category !== 'nebula' && <path d='M8 2l6 6-6 6-6-6z' fill={c} />}
        </svg>
    );
}

export function BodyTree({ place, selBodyId, onPick, onOpen }: { place: Place; selBodyId: number | null; onPick: (bodyId: number) => void; onOpen?: (bodyId: number) => void }) {
    const kids = (parentId: number | null) => childrenInOrder(place.bodies, parentId);
    const row = (b: Body, depth: number): React.ReactNode => (
        <li key={b.id}>
            <button type='button' className={cx(styles.treeRow, selBodyId === b.id && styles.treeRowOn)} style={{ paddingLeft: 8 + depth * 16 }} onClick={() => onPick(b.id)} onDoubleClick={() => onOpen?.(b.id)}>
                <BodyIcon body={b} />
                <span className={styles.desig}>{b.kind === 'station' || (b.kind === 'star' && !b.letter) ? '' : designation(b)}</span>
                {/* One text run, so a long designation wraps under the name instead of breaking it */}
                <span className={styles.treeName}>
                    <BodyName body={b} nameClass={styles.treeNameText} />
                </span>
                <span className={styles.muted}>{kindLabel(b)}</span>
            </button>
            {kids(b.id).length > 0 && <ul>{kids(b.id).map((k) => row(k, depth + 1))}</ul>}
        </li>
    );
    return <ul className={styles.tree}>{kids(null).map((b) => row(b, 0))}</ul>;
}

export function SystemDot({ place }: { place: Place }) {
    // useId's characters are not all safe in url(#...)
    const shade = `dots${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const stars = place.bodies.filter((b) => b.kind === 'star').sort((a, b) => (a.letter ?? '').localeCompare(b.letter ?? '') || a.id - b.id);
    if (stars.length < 2) {
        const star = stars[0];
        return <i className={styles.bigDot} style={{ background: star ? bodyColor(star) : '#7fd3e8', borderRadius: '50%' }} />;
    }
    const size = 44;
    const r = size / (stars.length * 0.9 + 1.3);
    const step = (size - 2 * r) / (stars.length - 1);
    const biggest = Math.max(...stars.map(starDrawPx));
    return (
        <svg className={styles.starDots} width={size} height={size} viewBox={`0 0 ${size} ${size}`} role='img' aria-label={`${stars.length} stars`}>
            <defs>
                <radialGradient id={shade} cx='0.35' cy='0.35' r='0.75'>
                    <stop offset='0.55' stopColor='#000' stopOpacity='0' />
                    <stop offset='1' stopColor='#000' stopOpacity='0.45' />
                </radialGradient>
            </defs>
            {stars.map((b, i) => ({ b, i })).reverse().map(({ b, i }) => {
                const at = r + i * step;
                const rr = r * (0.75 + 0.25 * (starDrawPx(b) / biggest));
                return (
                    <g key={b.id}>
                        <circle cx={at} cy={at} r={rr} fill={bodyColor(b)} stroke={b.type === 'black_hole' ? '#f0b44c' : 'rgba(0, 0, 0, 0.5)'} strokeWidth='1.5' />
                        <circle cx={at} cy={at} r={rr} fill={`url(#${shade})`} />
                    </g>
                );
            })}
        </svg>
    );
}

export function PlaceHeader({ place }: { place: Place }) {
    return (
        <header className={styles.detailHead}>
            {place.kind === 'system' ? <SystemDot place={place} /> : <i className={styles.bigDot} style={{ background: '#7fd3e8', borderRadius: 0 }} />}
            <div>
                <h3>{placeTitle(place)}</h3>
                <p className='pixel-label'>
                    {place.kind === 'landmark' ? (LANDMARK_CATEGORIES[place.category ?? ''] ?? 'Landmark') : place.placeholder ? 'System, star not named yet' : 'System'}
                </p>
            </div>
        </header>
    );
}

export function PlaceFacts({ place }: { place: Place }) {
    return (
        <dl className={styles.facts}>
            <dt>Region</dt>
            <dd>{regionLabel(place, 'full')}</dd>
            <dt>Position</dt>
            <dd>{place.precision === 'region' ? `Somewhere in ${regionLabel(place, 'phrase')} (not pinned down)` : sectorOf(place.pos)}</dd>
            {place.precision === 'exact' && (
                <>
                    <dt>Address</dt>
                    <dd className={styles.mono}>{fullAddress(place.pos)}</dd>
                </>
            )}
            <dt>Added by</dt>
            <dd>{place.owner.username}</dd>
        </dl>
    );
}

export function BodyFacts({ place, body }: { place: Place; body: Body }) {
    const host = hostOf(place.bodies, body);
    const parent = place.bodies.find((b) => b.id === body.parentId);
    const unit = unitOf(place.bodies, body);
    if (body.kind === 'star' || body.kind === 'barycenter') {
        return (
            <dl className={styles.facts}>
                <dt>Kind</dt>
                <dd>{body.kind === 'star' ? STAR_TYPES[body.type]?.label : kindLabel(body)}</dd>
                {body.kind === 'barycenter' && (
                    <>
                        <dt>The {groupWord(body.members ?? 2)}</dt>
                        <dd>{memberNames(place, body)}</dd>
                    </>
                )}
                {parent && (
                    <>
                        <dt>Orbits</dt>
                        <dd>{parent.name} at {fmtNum(body.orbit)} {unit}</dd>
                    </>
                )}
                <dt>Planets</dt>
                <dd>{place.bodies.filter((b) => b.parentId === body.id && isSlot(b)).length}</dd>
            </dl>
        );
    }
    if (body.kind === 'belt') {
        return (
            <dl className={styles.facts}>
                <dt>Made of</dt>
                <dd>{body.type === 'rocky' ? 'Rock' : COMPOSITIONS[body.type]?.label}</dd>
                <dt>Circles</dt>
                <dd>{parent?.name ?? 'nothing'} at {fmtNum(body.orbit)} {unit}</dd>
                <dt>Width</dt>
                <dd>{fmtNum(body.width ?? 0)} {unit}</dd>
            </dl>
        );
    }
    return (
        <dl className={styles.facts}>
            <dt>Type</dt>
            <dd>{COMPOSITIONS[body.type]?.label}</dd>
            <dt>Size</dt>
            <dd>{describeSize(body.radiusKm)} ({fmtNum(body.radiusKm)} km)</dd>
            {body.kind !== 'station' && (
                <>
                    <dt>Gravity</dt>
                    <dd>about {fmtNum(gravityG(body))} g</dd>
                </>
            )}
            <dt>Orbits</dt>
            <dd>{parent?.name ?? 'nothing'}{unit === 'AU' ? ` at ${fmtNum(body.orbit)} AU` : `, ${fmtNum(body.orbit)} km out`}</dd>
            {body.kind === 'planet' && host && (
                <>
                    {!host.hole && (
                        <>
                            <dt>Climate</dt>
                            <dd>{zoneOf(orbitAU(place.bodies, body), host).label} orbit</dd>
                        </>
                    )}
                    <dt>Year</dt>
                    <dd>{fmtNum(yearDays(orbitAU(place.bodies, body), host))} equinoxes</dd>
                </>
            )}
        </dl>
    );
}

/** "Sol-A, Sol-B and Sol-C" */
export function memberNames(place: Place, b: Body): string {
    const names = groupMembers(place.bodies, b).sort((x, y) => (x.letter ?? '').localeCompare(y.letter ?? '')).map((k) => k.name);
    return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? 'none yet');
}

/** Key it by what it deletes: an armed prompt must not carry over to the next selection. */
export function DeleteButton({ onDelete }: { onDelete: () => void }) {
    return <DeleteControl onConfirm={onDelete} prompt='delete it?' confirmLabel='Yes, delete' cancelLabel='Keep' />;
}

export function SelectionDetail({ store }: { store: Store }) {
    const place = store.selPlace;
    if (!place) return null;
    const body = store.selBody;
    const mine = store.canEdit(place);
    const editing = store.editing;

    return (
        <div className={styles.detail}>
            {body ? (
                <>
                    <header className={styles.detailHead}>
                        <BodyPortrait body={body} />
                        <div>
                            <h3><BodyName body={body} paren /></h3>
                            <p className='pixel-label'>{kindLabel(body)} in {place.placeholder ? 'an unnamed system' : place.name}</p>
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
                        <BodyFacts place={place} body={body} />
                    )}
                    <Travelogue store={store} place={place} body={body} />
                    {mine && (
                        <div className={cx(styles.actions, styles.sheetActions)}>
                            <EditButtons store={store} place={place} body={body} />
                            {body.parentId !== null && !editing && <DeleteButton key={body.id} onDelete={() => store.removeBody(place.id, body.id)} />}
                        </div>
                    )}
                </>
            ) : (
                <>
                    <PlaceHeader place={place} />
                    {editing && mine ? <TextFields key={place.id} store={store} place={place} body={null} /> : <Writeup of={place} />}
                    <PlaceFacts place={place} />
                    {place.placeholder && mine && !editing && <RenameRow key={place.id} store={store} place={place} />}
                    {place.kind === 'system' && <BodyTree place={place} selBodyId={null} onPick={(id) => store.openSystem(place.id, id)} />}
                    <Travelogue store={store} place={place} body={null} />
                    <div className={cx(styles.actions, styles.sheetActions)}>
                        {place.kind === 'system' && <button type='button' className={styles.btn} onClick={() => store.openSystem(place.id)}>Open system</button>}
                        {mine && <EditButtons store={store} place={place} body={null} quiet />}
                        {mine && !editing && (
                            <button type='button' className={styles.btnQuiet} onClick={() => store.requestPlace((pos) => store.movePlace(place.id, { pos: [pos[0], pos[1], place.pos[2]], precision: 'exact' }))}>
                                {place.precision === 'region' ? 'Pin it down' : 'Move'}
                            </button>
                        )}
                        {mine && !editing && <DeleteButton key={place.id} onDelete={() => store.removePlace(place.id)} />}
                    </div>
                </>
            )}
        </div>
    );
}

export function RenameRow({ store, place }: { store: Store; place: Place }) {
    const [name, setName] = useState('');
    return (
        <form className={styles.inlineForm} onSubmit={(e) => (e.preventDefault(), name.trim() && store.renamePlace(place.id, name.trim()))}>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder='Name this star system' aria-label='System name' maxLength={100} />
            <button type='submit' className={styles.btn}>Name it</button>
        </form>
    );
}

// ---------- Where does it go? ----------
export function WherePicker({ store, where, onChange }: { store: Store; where: Where | null; onChange: (w: Where) => void }) {
    return (
        <div className={styles.field}>
            <div className={styles.fieldHead}>
                <span className='pixel-label'>Where is it?</span>
                <span className={styles.fieldReadout}>
                    {where ? (where.precision === 'region' && where.regionHint ? `Somewhere in ${REGIONS[where.regionHint].short}, ${sectorOf(where.pos)}` : `${sectorOf(where.pos)}, ${regionAt(where.pos) ? REGIONS[regionAt(where.pos)!].short : 'unclaimed space'}`) : 'Not placed yet'}
                </span>
            </div>
            <div className={styles.chips}>
                {(Object.keys(REGIONS) as RegionKey[]).map((key) => (
                    <button
                        key={key}
                        type='button'
                        className={cx(styles.chip, where?.regionHint === key && styles.chipOn)}
                        style={{ '--chip': REGIONS[key].color } as React.CSSProperties}
                        disabled={store.territories !== 'ready'}
                        onClick={() => onChange({ pos: randomPointIn(key), precision: 'region', regionHint: key })}
                        title={where?.regionHint === key ? 'Click again for a different spot' : undefined}
                    >
                        <i className={styles.chipDot} />{where?.regionHint === key ? `${REGIONS[key].short} (re-roll)` : REGIONS[key].short}
                    </button>
                ))}
                <button type='button' className={cx(styles.chip, where?.precision === 'exact' && styles.chipOn)} onClick={() => store.requestPlace((pos) => onChange({ pos: lifted(pos), precision: 'exact' }))}>
                    Pick the spot on the map
                </button>
            </div>
            {store.territories === 'failed' && <p className={styles.formError}>The territories could not be loaded, so only a spot on the map can be picked. Reload the page to try again.</p>}
        </div>
    );
}

// ---------- Add wizard ----------
export type CreateKind = 'system' | 'planet' | 'moon' | 'station' | 'belt' | 'companion' | 'landmark' | 'group';
const CREATE_KINDS: { key: Exclude<CreateKind, 'group'>; label: string }[] = [
    { key: 'system', label: 'Star system' },
    { key: 'planet', label: 'Planet' },
    { key: 'moon', label: 'Moon' },
    { key: 'station', label: 'Station' },
    { key: 'belt', label: 'Belt or ring' },
    { key: 'companion', label: 'Companion star' },
    { key: 'landmark', label: 'Landmark' },
];

/** The texture keys off `type` and `id`. */
const sample = (kind: BodyKind, type: string, id: number): Body => ({ id, kind, parentId: null, name: '', ordinal: null, num: 0, gu: '', type, radiusKm: 6371, orbit: 1, travelogue: [] });

function KindPicture({ kind }: { kind: Exclude<CreateKind, 'group'> }) {
    if (kind === 'landmark') return <LandmarkIcon category='landmark' size={28} />;
    const glow = (x: number, y: number, r: number, color: string) => (
        <>
            <circle cx={x} cy={y} r={r * 1.7} fill={color} opacity='0.18' />
            <circle cx={x} cy={y} r={r} fill={color} />
        </>
    );
    const disc = (b: Body, x: number, y: number, r: number) => (
        <>
            <circle cx={x} cy={y} r={r} fill={bodyColor(b)} />
            <BodyTexture body={b} x={x} y={y} r={r} scope='kind' />
            <circle cx={x} cy={y} r={r} className={styles.shade} />
        </>
    );
    const sun = STAR_TYPES.sunlike.color;
    return (
        <svg className={styles.kindPicture} width='56' height='36' viewBox='0 0 56 36' aria-hidden>
            {kind === 'system' && (
                <>
                    <circle cx='14' cy='18' r='28' className={styles.orbitLine} />
                    {glow(14, 18, 8, sun)}
                    {disc(sample('planet', 'ocean', 990001), 40.3, 8.4, 3.5)}
                </>
            )}
            {kind === 'planet' && (
                <>
                    <circle cx='-40' cy='18' r='68' className={styles.orbitLine} />
                    {disc(sample('planet', 'ocean', 990002), 28, 18, 11)}
                </>
            )}
            {kind === 'moon' && (
                <>
                    <circle cx='8' cy='18' r='22' className={styles.orbitLine} />
                    {disc(sample('planet', 'gas', 990003), 8, 18, 12)}
                    {disc(sample('moon', 'rocky', 990004), 30, 18, 4.5)}
                </>
            )}
            {kind === 'station' && (
                <>
                    <circle cx='14' cy='18' r='18' className={styles.orbitLine} />
                    {disc(sample('planet', 'rocky', 990005), 14, 18, 9)}
                    <rect x='29' y='14.5' width='7' height='7' fill={COMPOSITIONS.artificial.color} transform='rotate(45 32.5 18)' />
                </>
            )}
            {kind === 'belt' && (
                <g style={{ color: COMPOSITIONS.rocky.color }}>
                    <circle cx='-14' cy='18' r='42' className={styles.beltBand} style={{ strokeWidth: 12 }} />
                    {[{ at: -3.5, gap: 5 }, { at: 0, gap: 7 }, { at: 3.5, gap: 4 }].map((lane) => (
                        <circle key={lane.at} cx='-14' cy='18' r={42 + lane.at} className={styles.beltDots} strokeDasharray={`0.1 ${lane.gap}`} />
                    ))}
                </g>
            )}
            {kind === 'companion' && (
                <>
                    <circle cx='14' cy='18' r='26' className={styles.orbitLine} strokeDasharray='2 4' />
                    {glow(14, 18, 8, sun)}
                    {glow(38.7, 10, 4.5, STAR_TYPES.red_dwarf.color)}
                </>
            )}
        </svg>
    );
}

function KindCards({ kind, onPick, off }: { kind: Exclude<CreateKind, 'group'> | null; onPick: (k: Exclude<CreateKind, 'group'>) => void; /** Why a kind can't be picked here. */ off: Partial<Record<CreateKind, string>> }) {
    return (
        <div className={styles.kindCards} role='tablist' aria-label='What are you adding?'>
            {CREATE_KINDS.map((k) => (
                <button key={k.key} type='button' role='tab' aria-selected={kind === k.key} className={cx(styles.kindCard, kind === k.key && styles.kindCardOn)} onClick={() => onPick(k.key)} disabled={!!off[k.key]} title={off[k.key]}>
                    <span className={styles.kindPictureBox}><KindPicture kind={k.key} /></span>
                    {k.label}
                </button>
            ))}
        </div>
    );
}

const inSystem = (b: Body, p: Place) => `${b.name} (${p.placeholder ? 'unnamed system' : p.name})`;

const BODY_GROUPS: { label: string; test: (b: Body) => boolean }[] = [
    { label: 'stars', test: (b) => b.kind === 'star' },
    { label: 'groups of stars', test: (b) => b.kind === 'barycenter' && b.type === 'stars' },
    { label: 'planets', test: (b) => b.kind === 'planet' },
    { label: 'groups of planets', test: (b) => b.kind === 'barycenter' && b.type === 'planets' },
    { label: 'moons', test: (b) => b.kind === 'moon' },
];
const groupOf = (b: Body) => BODY_GROUPS.findIndex((g) => g.test(b));
const byDesignation = (a: Body, b: Body) => (a.gu || a.name).localeCompare(b.gu || b.name, undefined, { numeric: true });

function BodyOptions({ items, here }: { items: { b: Body; p: Place }[]; here: Place | null }) {
    const own = items.filter((x) => x.p.id === here?.id).sort((x, y) => groupOf(x.b) - groupOf(y.b) || byDesignation(x.b, y.b));
    const rest = items.filter((x) => x.p.id !== here?.id);
    const option = ({ b, p }: { b: Body; p: Place }, local: boolean) => (
        <option key={b.id} value={b.id}>{local ? (b.unnamed || !b.gu ? b.name : `${b.name} (${b.gu})`) : inSystem(b, p)}</option>
    );
    return (
        <>
            {own.length > 0 && <optgroup label='This system'>{own.map((x) => option(x, true))}</optgroup>}
            {BODY_GROUPS.map((g) => {
                const these = rest.filter((x) => g.test(x.b)).sort((x, y) => placeTitle(x.p).localeCompare(placeTitle(y.p)) || byDesignation(x.b, y.b));
                return these.length > 0 && <optgroup key={g.label} label={`${here ? 'Other ' : ''}${g.label}`.replace(/^./, (c) => c.toUpperCase())}>{these.map((x) => option(x, false))}</optgroup>;
            })}
        </>
    );
}

function stationDraft(round: Body | undefined): BodyDraft {
    return round && isStarry(round) ? { type: 'artificial', radiusKm: 1, orbit: 1 } : { type: 'artificial', radiusKm: 473, orbit: 42000 };
}

const isPlanetGroup = (b: Body) => b.kind === 'barycenter' && b.type === 'planets';
/** A planet circles a star or a group of stars, or joins a group of planets. */
const holdsPlanets = (b: Body) => isStarry(b) || isPlanetGroup(b);

/** Joining a group, it starts out near the others. */
function companionDraft(bodies: Body[], host: Body | undefined): BodyDraft {
    const draft = fresh('companion', { type: 'red_dwarf', radiusKm: 0, orbit: 40 });
    if (host?.kind !== 'barycenter') return draft;
    return { ...draft, orbit: vary(Math.max(...componentsOf(bodies, host).map((k) => k.orbit)), GROUP_STAR_REFS, GROUP_STAR_RANGE) };
}

/** `light` keeps a planet's default orbit in the temperate band. */
function fresh(kind: Exclude<CreateKind, 'group'>, d: BodyDraft, { round, light, between }: { round?: Body; light?: string | Host; between?: [number, number] } = {}): BodyDraft {
    const out = { ...d };
    const sized = (refs: Ref[]) => {
        if (d.radiusKm >= SIZE_RANGE[0] && d.radiusKm <= SIZE_RANGE[1]) out.radiusKm = vary(d.radiusKm, refs, SIZE_RANGE);
    };
    if (kind === 'planet') {
        sized(SIZE_REFS.slice(1));
        const hab = habAU(light ?? 'sunlike');
        out.orbit = vary(d.orbit, ORBIT_REFS, between ?? [Math.max(ORBIT_RANGE[0], hab * 0.95), Math.min(ORBIT_RANGE[1], hab * 1.5)]);
    } else if (kind === 'moon' || kind === 'station') {
        if (kind === 'moon') sized(SIZE_REFS.slice(0, 4));
        out.orbit = round && isStarry(round) ? vary(d.orbit, ORBIT_REFS, ORBIT_RANGE) : vary(d.orbit, MOON_ORBIT_REFS, MOON_ORBIT_RANGE);
    } else if (kind === 'companion') {
        out.orbit = vary(d.orbit, ORBIT_REFS, ORBIT_RANGE);
    } else if (kind === 'belt') {
        const ring = round && !isStarry(round) ? round : null;
        const range: [number, number] = ring ? ringRange(ring) : ORBIT_RANGE;
        out.orbit = vary(Math.max(d.orbit, range[0]), ring ? MOON_ORBIT_REFS.filter((r) => r.value > range[0] * 1.15 && r.value <= range[1]) : ORBIT_REFS, range);
        out.width = Math.min(vary(d.width ?? 1, ring ? RING_WIDTH_REFS : BELT_WIDTH_REFS, ring ? RING_WIDTH_RANGE : BELT_WIDTH_RANGE), beltWidthMax(out.orbit, ring ? ring.radiusKm : 0));
    }
    return out;
}

export function CreateFlow({ store, onDone, slot, at: spot, kind: asked }: { store: Store; onDone: () => void; /** Opened from a gap ring. */ slot?: PlanetSlot; /** Opened from a spot clicked on the map. */ at?: Vec3; kind?: Exclude<CreateKind, 'group'> }) {
    const sel = store.selBody;
    const ctxPlanet = sel && isSlot(sel) ? sel : null;
    const ctxSystem = store.level === 'system' && store.selPlace?.kind === 'system' ? store.selPlace : null;
    const ctxHost = sel && isStarry(sel) ? sel : null;
    // Selecting a group or any of its members, a companion joins that group
    const ctxGroup = ctxSystem && sel ? (sel.kind === 'barycenter' ? sel : groupWith(ctxSystem.bodies, sel)) : undefined;
    const companionHostId = (ctxGroup?.type === 'stars' ? ctxGroup.id : ctxHost?.id) ?? (ctxSystem && primaryOf(ctxSystem)?.id) ?? null;
    const canCircle = (b: Body) => isStarry(b) || isSlot(b) || b.kind === 'moon';
    const ctxPrimary = sel && canCircle(sel) ? sel : ctxSystem ? (primaryOf(ctxSystem) ?? null) : null;
    const [kind, setKind] = useState<Exclude<CreateKind, 'group'> | null>(asked ?? (slot ? 'planet' : ctxPlanet ? 'moon' : ctxSystem ? (sel ? 'planet' : null) : 'system'));
    const [name, setName] = useState('');
    // Two separate choices because system and body ids can collide. 'new': a planet whose star isn't known yet
    const [systemId, setSystemId] = useState<number | 'new'>(ctxSystem?.id ?? 'new');
    const [bodyId, setBodyId] = useState<number | null>(asked === 'belt' ? (ctxPrimary?.id ?? null) : asked === 'companion' ? companionHostId : (ctxPlanet?.id ?? null));
    // null = the system's primary
    const [hostId, setHostId] = useState<number | null>(asked === 'planet' && ctxGroup?.type === 'planets' ? ctxGroup.id : (ctxHost?.id ?? null));
    const [where, setWhere] = useState<Where | null>(() => (spot ? { pos: lifted(spot), precision: 'exact' } : null));
    const [starType, setStarType] = useState('sunlike');
    const [starMassSun, setStarMassSun] = useState<number | null>(null);
    const [category, setCategory] = useState('landmark');
    const { between: slotBetween, ...slotAt } = slot ?? {};
    const systems = store.places.filter((p) => p.kind === 'system' && store.canEdit(p));
    const planetDraft = (sysId: number | 'new', hId: number | null): BodyDraft => {
        const sys = systems.find((p) => p.id === sysId);
        const host = sys && (sys.bodies.filter(holdsPlanets).find((b) => b.id === hId) ?? primaryOf(sys));
        if (sys && host && isPlanetGroup(host)) {
            const farthest = Math.max(...componentsOf(sys.bodies, host).map((k) => k.orbit));
            return { type: 'rocky', radiusKm: vary(6371, SIZE_REFS.slice(1), SIZE_RANGE), orbit: vary(farthest, GROUP_PLANET_REFS, GROUP_PLANET_RANGE) };
        }
        const light = sys ? (hostOf(sys.bodies, host) ?? 'sunlike') : starHost(starType, starMassSun);
        const hab = habAU(light);
        const band: [number, number] = [Math.max(ORBIT_RANGE[0], hab * 0.95), Math.min(ORBIT_RANGE[1], hab * 1.5)];
        return fresh('planet', { type: 'rocky', radiusKm: 6371, orbit: hab * 1.1, ...slotAt }, { light, between: slotBetween ?? (sys && host ? freeBand(sys.bodies, host.id, band) : band) });
    };
    const [draft, setDraft] = useState<BodyDraft>(() =>
        asked === 'belt'
            ? fresh('belt', beltDraft(ctxPrimary ?? undefined), { round: ctxPrimary ?? undefined })
            : asked === 'companion'
              ? companionDraft(ctxSystem?.bodies ?? [], ctxSystem?.bodies.find((b) => b.id === companionHostId))
              : ctxPlanet && asked !== 'planet'
                ? fresh('moon', { type: 'rocky', radiusKm: 1737, orbit: 384400 })
                : planetDraft(ctxSystem?.id ?? 'new', ctxHost?.id ?? null),
    );
    const [step, setStep] = useState(0);
    const [saving, setSaving] = useState(false);
    const [sized, setSized] = useState(false);

    // Mirrors PARENTS in ff-server's galaxy.validation.ts
    const planets = systems.flatMap((p) => p.bodies.filter(isSlot).map((b) => ({ b, p })));
    const mayHoldStation = (b: Body) => b.kind !== 'belt' && b.kind !== 'station';
    const stationParents = systems.flatMap((p) => p.bodies.filter(mayHoldStation).map((b) => ({ b, p })));
    const ctxStation = sel && mayHoldStation(sel) ? sel : ctxSystem ? (primaryOf(ctxSystem) ?? null) : null;
    const hosts = systems.flatMap((p) => p.bodies.filter(isStarry).map((b) => ({ b, p })));
    const isSatellite = kind === 'moon' || kind === 'station';
    const primaries = systems.flatMap((p) => p.bodies.filter(canCircle).map((b) => ({ b, p })));
    const here = ctxSystem ?? systems.find((p) => p.id === store.selPlace?.id) ?? null;
    const firstHere = (list: { b: Body; p: Place }[]) => list.find((x) => x.p.id === here?.id) ?? list[0];
    const parentPrimary = kind === 'belt' ? (primaries.find((x) => x.b.id === bodyId) ?? firstHere(primaries)) : null;
    const parentHost = kind === 'companion' ? (hosts.find((x) => x.b.id === bodyId) ?? firstHere(hosts)) : null;
    const satParents = kind === 'station' ? stationParents : planets;
    const parentPlanet = isSatellite ? (satParents.find((x) => x.b.id === bodyId) ?? firstHere(planets) ?? firstHere(satParents)) : null;
    const satRoundStar = !!parentPlanet && isStarry(parentPlanet.b);
    const parentSystem = kind === 'planet' ? systems.find((p) => p.id === systemId) : null;
    const systemHosts = parentSystem ? parentSystem.bodies.filter(holdsPlanets) : [];
    const planetHost = parentSystem ? (systemHosts.find((b) => b.id === hostId) ?? primaryOf(parentSystem)) : undefined;
    const needsWhere = kind === 'system' || kind === 'landmark' || (kind === 'planet' && !parentSystem);
    const hostLight: string | Host =
        kind === 'planet' ? (parentSystem ? (hostOf(parentSystem.bodies, planetHost) ?? 'sunlike') : starHost(starType, starMassSun)) : satRoundStar ? (hostOf(parentPlanet!.p.bodies, parentPlanet!.b) ?? 'sunlike') : 'sunlike';
    const nameOptional = (kind === 'planet' && !!parentSystem) || (kind === 'moon' && !!parentPlanet) || (kind === 'belt' && !!parentPrimary) || (kind === 'companion' && !!parentHost);
    // Everything Done needs except step 3's details
    const placed =
        (name.trim() !== '' || nameOptional) && (!needsWhere || where !== null) && (!isSatellite || !!parentPlanet) && (kind !== 'belt' || !!parentPrimary) && (kind !== 'companion' || !!parentHost);
    const joining = kind === 'companion' && parentHost?.b.kind === 'barycenter' ? parentHost.b : kind === 'planet' && planetHost && isPlanetGroup(planetHost) ? planetHost : null;
    const joinZone = joining ? groupZoneLimits((parentHost?.p ?? parentSystem)!.bodies, { kind: kind === 'companion' ? 'star' : 'planet', type: draft.type }, joining) : null;
    const noRoom = !!joinZone && joinZone[0] >= joinZone[1];
    const canSave = !saving && placed && !noRoom;

    const pickKind = (k: Exclude<CreateKind, 'group'>) => {
        setKind(k);
        setSized(false);
        // Never from the last kind's defaults, so a kind always starts the same way however it was reached
        if (k === 'belt') {
            const primary = ctxPrimary ?? (here && primaryOf(here)) ?? firstHere(primaries)?.b;
            setBodyId(primary?.id ?? null);
            setDraft(fresh('belt', beltDraft(primary), { round: primary }));
        } else if (k === 'companion') {
            const host = hosts.find((x) => x.b.id === (companionHostId ?? (here && primaryOf(here)?.id))) ?? hosts[0];
            setBodyId(host?.b.id ?? null);
            setDraft(companionDraft(host?.p.bodies ?? [], host?.b));
        } else if (k === 'moon') setDraft(fresh('moon', { type: 'rocky', radiusKm: 1737, orbit: 384400 }));
        else if (k === 'station') {
            const round = ctxStation ?? firstHere(planets)?.b ?? firstHere(stationParents)?.b;
            setBodyId(round?.id ?? null);
            setDraft(fresh('station', stationDraft(round), { round }));
        } else setDraft(planetDraft(systemId, hostId));
        if (k === 'moon') setBodyId(ctxPlanet?.id ?? firstHere(planets)?.b.id ?? null);
    };

    const save = async () => {
        if (!canSave) return;
        setSaving(true);
        const called = name.trim();
        const numbered = planetNumber(parentSystem?.bodies ?? [], planetHost?.id ?? null, draft.orbit, draft.ordinal ?? null);
        const ordinal = kind === 'planet' && numbered.n > numbered.min ? numbered.n : null;
        let ok = false;
        if (kind === 'landmark') {
            const p = await store.addPlace({ kind: 'landmark', name: called, category, where: where! });
            if (p) store.select(p.id);
            ok = !!p;
        } else if (kind === 'system') {
            const p = await store.addPlace({ kind: 'system', name: called, where: where!, star: { kind: 'star', name: called, type: starType, massSun: starMassSun } });
            if (p) store.openSystem(p.id);
            ok = !!p;
        } else if (kind === 'planet' && !parentSystem) {
            const planet = { kind: 'planet' as const, name: called, ...draft, ordinal };
            const p = await store.addPlace({ kind: 'system', name: null, where: where!, star: { kind: 'star', name: null, type: starType, massSun: starMassSun, children: [planet] } });
            if (p) store.openSystem(p.id, p.bodies.find((b) => b.kind === 'planet')?.id ?? null);
            ok = !!p;
        } else if (kind === 'planet' && parentSystem) {
            const id = planetHost ? await store.addBody(parentSystem.id, planetHost.id, { kind: 'planet', name: called || null, ...draft, ordinal }) : null;
            if (id) store.openSystem(parentSystem.id, id);
            ok = !!id;
        } else if (kind === 'companion' && parentHost) {
            const id = await store.addBody(parentHost.p.id, parentHost.b.id, { kind: 'star', name: called || null, type: draft.type, massSun: draft.massSun, orbit: draft.orbit });
            if (id) store.openSystem(parentHost.p.id, id);
            ok = !!id;
        } else if (kind === 'belt' && parentPrimary) {
            const ring = !isStarry(parentPrimary.b);
            const orbit = ring ? Math.max(draft.orbit, ringRange(parentPrimary.b)[0]) : draft.orbit;
            const width = Math.min(draft.width ?? 1, beltWidthMax(orbit, ring ? parentPrimary.b.radiusKm : 0));
            const id = await store.addBody(parentPrimary.p.id, parentPrimary.b.id, { kind: 'belt', name: called || null, type: draft.type, orbit, width });
            if (id) store.openSystem(parentPrimary.p.id, id);
            ok = !!id;
        } else if (parentPlanet) {
            const type = kind === 'station' ? 'artificial' : draft.type;
            const orbit = satRoundStar ? draft.orbit : Math.max(draft.orbit, satelliteRange(kind as BodyKind, parentPlanet.b, type)[0]);
            const id = await store.addBody(parentPlanet.p.id, parentPlanet.b.id, { kind: kind as BodyKind, name: called || null, ...draft, orbit, ordinal: null, type });
            if (id) store.openSystem(parentPlanet.p.id, id);
            ok = !!id;
        }
        setSaving(false);
        if (ok) onDone();
    };

    const kindPicker = <KindCards kind={kind} onPick={pickKind} off={ctxSystem && !ctxSystem.bodies.some(isSlot) ? { moon: 'Add a planet first' } : {}} />;

    const draftOf = (): Draft | null => {
        const base = { name: name.trim() || null, type: draft.type, radiusKm: draft.radiusKm, orbit: draft.orbit, width: draft.width, builtYear: draft.builtYear, iteration: draft.iteration };
        if (kind === 'planet') return { ...base, kind: 'planet', parentId: planetHost?.id ?? null, ordinal: planetNumber(parentSystem?.bodies ?? [], planetHost?.id ?? null, draft.orbit, draft.ordinal ?? null).n };
        if (kind === 'companion' && parentHost) return { ...base, kind: 'star', parentId: parentHost.b.id };
        if (kind === 'belt' && parentPrimary) return { ...base, kind: 'belt', parentId: parentPrimary.b.id };
        if (isSatellite && parentPlanet) return { ...base, kind: kind as BodyKind, parentId: parentPlanet.b.id };
        return null;
    };
    const drafted = draftOf();
    const placeOf = kind === 'planet' ? parentSystem : kind === 'companion' ? parentHost?.p : kind === 'belt' ? parentPrimary?.p : parentPlanet?.p;
    const designationNow = drafted ? wouldBe(placeOf ?? undefined, drafted) : '';
    const joinWord = joining ? groupWord((joining.members ?? 2) + 1) : '';
    const joinNote = joining && (
        <>
            <p className={styles.muted}>It joins {joining.name}, making it {/^(o|8|11-|18-)/.test(joinWord) ? 'an' : 'a'} {joinWord} {joining.type === 'stars' ? 'star' : 'planet'}.</p>
            {noRoom && <p className={styles.formError}>There is no room for it: something circling one member needs the others farther away, but what circles the whole group needs them closer. Move one of those first.</p>}
        </>
    );
    const designationHint = drafted && (
        <p className={styles.muted}>
            {kind === 'station' && !designationNow
                ? 'It gets a designation once you enter the year it was built.'
                : name.trim()
                  ? <>Its designation will be <b>{designationNow}</b>.</>
                  : <>With no name it goes by its designation, <b>{designationNow}</b>.</>}
        </p>
    );

    const whereKnown =
        (kind === 'planet' && !!ctxSystem && parentSystem?.id === ctxSystem.id) ||
        (kind === 'moon' && !!ctxPlanet && parentPlanet?.b.id === ctxPlanet.id) ||
        (kind === 'station' && !!ctxStation && parentPlanet?.b.id === ctxStation.id) ||
        (kind === 'belt' && !!ctxPrimary && parentPrimary?.b.id === ctxPrimary.id) ||
        (kind === 'companion' && !!ctxSystem && parentHost?.p.id === ctxSystem.id && parentHost.b.id === companionHostId);
    const named = !!kind && (name.trim() !== '' || kind === 'planet' || kind === 'moon' || kind === 'belt' || kind === 'companion');
    const nameField = kind && (
        <div className={styles.field}>
            <input className={styles.nameInput} value={name} onChange={(e) => setName(e.target.value)} placeholder={joining && kind === 'planet' ? 'New companion planet' : `New ${CREATE_KINDS.find((k) => k.key === kind)!.label.toLowerCase()}`} aria-label='Name' maxLength={100} autoFocus onKeyDown={(e) => e.key === 'Enter' && named && setStep(1)} />
            {whereKnown
                ? <>{joinNote}{designationHint}</>
                : name.trim() === '' && (kind === 'planet' || kind === 'moon' || kind === 'belt' || kind === 'companion') && (
                      <p className={styles.muted}>With no name, it will be given a designation after the next step.</p>
                  )}
        </div>
    );

    const parentField = kind === 'belt' ? (
        <div className={styles.field}>
            <div className={styles.fieldHead}><span className='pixel-label'>Circles</span></div>
            {/* AU vs km: switching between belt and ring starts over */}
            <select value={parentPrimary?.b.id ?? ''} onChange={(e) => (setBodyId(Number(e.target.value)), setDraft(((b) => fresh('belt', beltDraft(b), { round: b }))(primaries.find((x) => x.b.id === Number(e.target.value))?.b)))}>
                <BodyOptions items={primaries} here={here} />
            </select>
            {primaries.length === 0 && <p className={styles.muted}>Add its star system first.</p>}
        </div>
    ) : kind === 'companion' ? (
        <div className={styles.field}>
            <div className={styles.fieldHead}><span className='pixel-label'>Orbits</span></div>
            <select
                value={parentHost?.b.id ?? ''}
                onChange={(e) => {
                    const next = hosts.find((x) => x.b.id === Number(e.target.value));
                    setBodyId(Number(e.target.value));
                    if (next) setDraft({ ...draft, orbit: companionDraft(next.p.bodies, next.b).orbit });
                }}
            >
                <BodyOptions items={hosts} here={here} />
            </select>
            {joinNote}
            {hosts.length === 0 && <p className={styles.muted}>Add its star system first.</p>}
        </div>
    ) : (kind === 'planet' || isSatellite) && (
        <div className={styles.field}>
            <div className={styles.fieldHead}><span className='pixel-label'>{kind === 'planet' ? 'Star system' : 'Orbits'}</span></div>
            {kind === 'planet' ? (
                <select
                    value={systemId}
                    onChange={(e) => {
                        const id = e.target.value === 'new' ? 'new' : Number(e.target.value);
                        setSystemId(id);
                        setHostId(null);
                        setDraft({ ...draft, ordinal: null, orbit: planetDraft(id, null).orbit });
                    }}
                >
                    <option value='new'>I don&apos;t know its star yet</option>
                    {here && <optgroup label='This system'><option value={here.id}>{placeTitle(here)}</option></optgroup>}
                    <optgroup label={here ? 'Other systems' : 'Systems'}>
                        {systems.filter((p) => p.id !== here?.id).sort((a, b) => placeTitle(a).localeCompare(placeTitle(b))).map((p) => <option key={p.id} value={p.id}>{placeTitle(p)}</option>)}
                    </optgroup>
                </select>
            ) : (
                <select
                    value={parentPlanet?.b.id ?? ''}
                    onChange={(e) => {
                        const id = Number(e.target.value);
                        setBodyId(id);
                        // AU vs km: switching starts the orbit over
                        const next = satParents.find((x) => x.b.id === id)?.b;
                        if (kind === 'station' && next && isStarry(next) !== satRoundStar) setDraft(fresh('station', stationDraft(next), { round: next }));
                    }}
                >
                    <BodyOptions items={satParents} here={here} />
                </select>
            )}
            {isSatellite && satParents.length === 0 && <p className={styles.muted}>{kind === 'moon' ? 'Add its planet first.' : 'Add its star system first.'}</p>}
            {kind === 'planet' && !parentSystem && name.trim() === '' && <p className={styles.formError}>A planet with no name needs its star: pick its system, or go back and name it.</p>}
        </div>
    );
    const hostField = kind === 'planet' && systemHosts.length > 1 && (
        <div className={styles.field}>
            <div className={styles.fieldHead}><span className='pixel-label'>Circles</span></div>
            <select value={planetHost?.id ?? ''} onChange={(e) => (setHostId(Number(e.target.value)), setDraft({ ...draft, ordinal: null, orbit: planetDraft(systemId, Number(e.target.value)).orbit }))}>
                {systemHosts.map((b) => <option key={b.id} value={b.id}>{isPlanetGroup(b) ? `Part of ${b.name}` : b.kind === 'barycenter' ? `${(b.members ?? 2) > 2 ? 'All' : 'Both'} of ${b.name}` : b.name}</option>)}
            </select>
        </div>
    );

    const whereField = needsWhere && <WherePicker store={store} where={where} onChange={setWhere} />;
    const starField = (kind === 'system' || (kind === 'planet' && !parentSystem)) && (
        <BodyFields
            kind='star'
            draft={{ ...draft, type: starType, massSun: starMassSun }}
            onChange={(p) => {
                if (p.type) setStarType(p.type);
                if (p.massSun !== undefined) setStarMassSun(p.massSun);
            }}
            starType={starHost(starType, starMassSun)}
        />
    );
    const bodyFields = kind !== 'system' && kind !== 'landmark' && (
        <BodyFields
            kind={kind === 'companion' ? 'star' : (kind as BodyKind)}
            draft={draft}
            onChange={(p) => {
                if (p.radiusKm !== undefined) setSized(true);
                const giant = p.type !== undefined && kind === 'planet' && !sized && (p.type === 'gas') !== (draft.type === 'gas');
                setDraft({ ...draft, ...p, ...(giant ? { radiusKm: vary(p.type === 'gas' ? 69911 : 6371, SIZE_REFS.slice(1), SIZE_RANGE) } : {}) });
            }}
            starType={kind === 'belt' ? (parentPrimary ? (hostOf(parentPrimary.p.bodies, parentPrimary.b) ?? 'sunlike') : 'sunlike') : hostLight}
            system={parentSystem ?? parentPrimary?.p ?? parentPlanet?.p ?? parentHost?.p ?? undefined}
            planet={satRoundStar ? undefined : parentPlanet?.b}
            primary={kind === 'belt' ? parentPrimary?.b : kind === 'companion' ? parentHost?.b : kind === 'planet' ? planetHost : kind === 'station' ? parentPlanet?.b : undefined}
        />
    );
    const categoryField = kind === 'landmark' && (
        <div className={styles.field}>
            <div className={styles.fieldHead}><span className='pixel-label'>Kind of landmark</span></div>
            <div className={styles.chips}>
                {Object.entries(LANDMARK_CATEGORIES).map(([key, label]) => (
                    <button key={key} type='button' className={cx(styles.chip, category === key && styles.chipOn)} onClick={() => setCategory(key)}>{label}</button>
                ))}
            </div>
        </div>
    );

    const pages = [
        { title: 'What are you adding?', ready: named, body: <>{kindPicker}{nameField}</> },
        ...(!whereKnown && (parentField || whereField) ? [{ title: 'Where does it go?', ready: placed, body: <>{parentField}{whereField}</> }] : []),
        { title: 'What is it like?', ready: true, body: <>{kind === 'system' ? starField : kind === 'landmark' ? categoryField : <>{hostField}{bodyFields}{joinNote}{designationHint}</>}</> },
    ];
    const at = Math.min(step, pages.length - 1);
    return (
        <div className={styles.create}>
            <p className='pixel-label'>Step {at + 1} of {pages.length}</p>
            <h3>{pages[at].title}</h3>
            {pages[at].body}
            {store.error && <p className={styles.formError} role='alert'>{store.error}</p>}
            <div className={styles.actions}>
                {at > 0 && <button type='button' className={styles.btnQuiet} onClick={() => setStep(at - 1)}>Back</button>}
                {at < pages.length - 1 ? (
                    <button type='button' className={styles.btn} disabled={!pages[at].ready} onClick={() => setStep(at + 1)}>Next</button>
                ) : (
                    <button type='button' className={styles.btn} disabled={!canSave} onClick={save}>{saving ? 'Saving' : 'Done'}</button>
                )}
                <button type='button' className={styles.btnQuiet} onClick={() => (store.clearError(), onDone())}>Cancel</button>
            </div>
        </div>
    );
}

/** Orbits around the barycenter split the distance by mass, the heavier nearer. */
export function PairFlow({ store, onDone }: { store: Store; onDone: () => void }) {
    const place = store.selPlace;
    const body = store.selBody;
    const stars = body?.kind === 'star';
    const [name, setName] = useState('');
    const [type, setType] = useState(stars ? 'red_dwarf' : 'rocky');
    const [radiusKm, setRadiusKm] = useState(() => vary(body && !stars ? body.radiusKm * 0.5 : 3000, SIZE_REFS.slice(1), SIZE_RANGE));
    const [apart, setApart] = useState(() => (stars ? vary(0.5, GROUP_STAR_REFS, GROUP_STAR_RANGE) : vary(20000, GROUP_PLANET_REFS, GROUP_PLANET_RANGE)));
    const [wantBoth, setWantBoth] = useState(true);
    const [saving, setSaving] = useState(false);
    if (!place || !body) return null;
    const mine = massOf(place.bodies, body);
    const theirs = stars ? (STAR_TYPES[type]?.mass ?? 1) : massEarths({ ...body, type, radiusKm });
    const unit = stars ? 'AU' : 'km';
    const named = wouldPair(place, body, { kind: body.kind, name: name.trim() || null, type, radiusKm: stars ? undefined : radiusKm });
    const share = theirs / Math.max(mine + theirs, 1e-9);
    // Group zone: the lighter one's orbit must stay inside the first body that will circle both
    const around = place.bodies.filter((k) => k.parentId === body.id);
    const outer = (k: Body) => k.orbit + (k.kind === 'belt' ? (k.width ?? 0) / 2 : 0);
    const inner = (k: Body) => k.orbit - (k.kind === 'belt' ? (k.width ?? 0) / 2 : 0);
    const limitFor = (circlingBoth: boolean): { staying: Body[]; limit: [number, number] } => {
        // As ff-server's groupBody: a companion star never moves
        const moving = circlingBoth ? around.filter((k) => !stars || !isStarry(k)) : [];
        // What stays with the body circles only it, so the group must be far enough apart for it
        const staying = around.filter((k) => !moving.includes(k));
        return {
            staying,
            limit: [staying.length ? (Math.max(...staying.map(outer)) / ONE_OF_GROUP_SHARE) * 1.01 : 0, moving.length ? (Math.min(...moving.map(inner)) * 0.99) / Math.max(share, 1 - share) : Infinity],
        };
    };
    // What circles both needs the group close, what circles only one needs it wide: sometimes no distance does for both
    const ifBoth = limitFor(true);
    const canBoth = ifBoth.limit[0] < ifBoth.limit[1];
    const both = wantBoth && canBoth;
    const blocker = canBoth ? undefined : ifBoth.staying.reduce((a, k) => (outer(k) > outer(a) ? k : a));
    const apartLimit = both ? ifBoth.limit : limitFor(false).limit;
    const usual = stars ? GROUP_STAR_RANGE : GROUP_PLANET_RANGE;
    // A far companion can push the minimum past the usual range
    const apartRange = within([usual[0], Math.max(usual[1], apartLimit[0] * 10)], apartLimit);
    const apartBounds = within(stars ? [0.001, 1e5] : [100, 1e9], apartLimit);
    const apartShown = clampTo(apart, apartBounds);
    const save = async () => {
        setSaving(true);
        const apart = apartShown;
        const companion = { kind: body.kind.toUpperCase(), name: name.trim() || null, type, orbit: apart * (1 - share), ...(stars ? {} : { radiusKm }) };
        const ok = await store.groupBody(place.id, body.id, { orbit: apart * share, companion, circumbinary: both });
        setSaving(false);
        if (ok) onDone();
    };
    return (
        <div className={styles.create}>
            <h3>Make {body.name} part of a binary</h3>
            <p className={styles.muted}>The two will orbit a point between them, the heavier nearer{stars ? (both ? '; its planets count from both' : '') : '; they share one planet number'}.</p>
            <div className={styles.field}>
                <input className={styles.nameInput} value={name} onChange={(e) => setName(e.target.value)} placeholder={`Its companion ${stars ? 'star' : 'planet'}`} aria-label='Name' maxLength={100} autoFocus />
                {named.companion && (
                    <p className={styles.muted}>
                        {name.trim() ? 'Its designation will be ' : 'With no name it goes by its designation, '}
                        <b>{named.companion}</b>, and {body.name} {named.body === body.gu ? 'keeps' : 'becomes'} <b>{named.body}</b>.
                    </p>
                )}
            </div>
            <div className={styles.field}>
                <div className={styles.fieldHead}><span className='pixel-label'>{stars ? 'Kind of star' : 'Type'}</span></div>
                <div className={styles.chips}>
                    {Object.entries(stars ? STAR_TYPES : COMPOSITIONS).map(([key, t]) => (
                        <button key={key} type='button' className={cx(styles.chip, type === key && styles.chipOn)} style={{ '--chip': t.color } as React.CSSProperties} onClick={() => setType(key)}>
                            <i className={styles.chipDot} />{t.label}
                        </button>
                    ))}
                </div>
            </div>
            {!stars && <ScaleInput label='Size' sizes value={radiusKm} onChange={setRadiusKm} refs={SIZE_REFS.slice(1)} range={SIZE_RANGE} readout={`${describeSize(radiusKm)}, ${fmtNum(radiusKm)} km`} unit='km' bounds={[1, 1e7]} />}
            <ScaleInput
                label='How far apart they are'
                value={apartShown}
                onChange={setApart}
                refs={stars ? GROUP_STAR_REFS : GROUP_PLANET_REFS}
                range={apartRange}
                unit={unit}
                bounds={apartBounds}
                readout={`${fmtNum(apartShown)} ${unit}`}
            />
            <div>
                <label className={styles.check}>
                    <input type='checkbox' checked={both} disabled={!canBoth} aria-describedby={blocker && 'circle-both-why'} onChange={(e) => setWantBoth(e.target.checked)} />
                    {stars ? 'Its planets, belts and stations circle both stars' : 'Its moons, rings and stations circle both planets'}
                </label>
                {blocker && <p id='circle-both-why' className={styles.checkWhy}>The new star has to be too far out for that, beyond {blocker.name}.</p>}
            </div>
            {store.error && <p className={styles.formError} role='alert'>{store.error}</p>}
            <div className={styles.actions}>
                <button type='button' className={styles.btn} disabled={saving} onClick={save}>{saving ? 'Saving' : 'Done'}</button>
                <button type='button' className={styles.btnQuiet} onClick={() => (store.clearError(), onDone())}>Cancel</button>
            </div>
        </div>
    );
}

export { placeTitle } from './data';
