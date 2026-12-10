'use client';

// The galaxy map: a search box and a side sheet over the full-bleed galaxy, the
// view settings panel, the add wizard, and the full-screen view of one system.

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { bodyColor, feederOf, hasDisk, OCTS, REGIONS, starOf } from './data';
import { prepareDiskTints } from './diskTint';
import { regionHits, searchHits } from './search';
import type { Hit } from './search';
import type { Address, ApiPlace, RegionKey, Vec3 } from './data';
import GalaxyScene, { DOUBLE_TAP_MS } from './GalaxyScene';
import type { Layers } from './GalaxyScene';
import { BodyIcon, CreateFlow, LandmarkIcon, PairFlow, SelectionDetail } from './parts';
import type { CreateKind, PlanetSlot } from './parts';
import SystemView from './SystemView';
import { useGalaxyStore } from './store';
import type { Store } from './store';
import styles from './galaxy.module.scss';

const cx = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(' ');

// Listed top of the stack first, like layers in a paint program.
const LAYER_ROWS: { key: keyof Layers; label: string; swatch: string | React.ReactNode; hint: string }[] = [
    { key: 'labels', label: 'Place names', swatch: <span className={styles.layerSwatchText}>Aa</span>, hint: 'Names beside systems and landmarks' },
    { key: 'transit', label: 'Arm lines', swatch: 'linear-gradient(90deg, #ff2fd6 0 25%, #ffe600 0 50%, #22e02a 0 75%, #2f8cff 0)', hint: 'The spiral arms as colored lines, with the Bakree and Omega routes' },
    { key: 'octants', label: 'Octants', swatch: 'conic-gradient(#4f8ff0 0 25%, #e9c24a 0 50%, #45c27a 0 75%, #e8584f 0)', hint: 'The eight colored octant slabs and their names' },
    { key: 'grid', label: 'Sector grid', swatch: <GridSwatch />, hint: 'Sectors, 5 klyr to a square' },
    { key: 'rim', label: 'Outer Rim', swatch: REGIONS.rim.color, hint: 'Sectors centered 38 klyr or more from Sagittarius A' },
    { key: 'territories', label: 'Territories', swatch: `linear-gradient(90deg, ${REGIONS.gu.color} 0 33%, ${REGIONS.ade.color} 0 66%, ${REGIONS.lr.color} 0)`, hint: 'Galactic Union, ADE and Llamanian Republic space' },
    { key: 'galaxy', label: 'Galaxy', swatch: <GalaxySwirl />, hint: 'The shape of the Milky Way' },
];

/** The Sector grid layer's swatch: three squares by three, in 1 px lines. */
function GridSwatch() {
    // Drawn in whole pixels: lines on the half pixel stay one pixel wide and sharp
    const at = [0.5, 4.5, 8.5, 12.5];
    return (
        <svg className={styles.layerSwatchGrid} width='13' height='13' viewBox='0 0 13 13' shapeRendering='crispEdges' aria-hidden>
            {at.map((v) => (
                <g key={v} stroke='#8792a8' strokeWidth='1'>
                    <line x1={v} y1='0' x2={v} y2='13' />
                    <line x1='0' y1={v} x2='13' y2={v} />
                </g>
            ))}
        </svg>
    );
}

/** The Galaxy layer's swatch: a warm core with two blue arms winding out of it, in the colors the disc is painted in. */
function GalaxySwirl() {
    return (
        <svg className={styles.layerSwatchIcon} width='12' height='12' viewBox='0 0 12 12' aria-hidden>
            {/* Two arms, each turned half a turn from the other, winding out clockwise */}
            <path d='M6 6C6 4 8 3 9.5 4C11 5 10.6 8.2 8.4 9.8' fill='none' stroke='#7f93cf' strokeWidth='1.5' strokeLinecap='round' />
            <path d='M6 6C6 8 4 9 2.5 8C1 7 1.4 3.8 3.6 2.2' fill='none' stroke='#7f93cf' strokeWidth='1.5' strokeLinecap='round' />
            <circle cx='6' cy='6' r='1.7' fill='#ffe2b4' />
        </svg>
    );
}

// The view buttons' pictures. Every slanted edge is isometric: one unit up for two across.
const ICON = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinejoin: 'miter' as const, 'aria-hidden': true };
/** A slab seen from a corner: the view that turns. */
const TiltIcon = () => (
    <svg width='36' height='22' viewBox='0 0 36 24' {...ICON}>
        <path d='M18 2L34 10L18 18L2 10Z' />
        <path d='M1 10V15L18 23L35 15V10' />
    </svg>
);
/** The same slab from straight above. */
const TopIcon = () => (
    <svg width='22' height='22' viewBox='0 0 22 22' {...ICON}>
        <rect x='3' y='3' width='16' height='16' />
    </svg>
);
const RecenterIcon = () => (
    <svg width='22' height='22' viewBox='0 0 22 22' {...ICON} strokeWidth={1.6}>
        <circle cx='11' cy='11' r='6' />
        <path d='M11 1V21M1 11H21' />
    </svg>
);
const LayersIcon = () => (
    <svg width='22' height='22' viewBox='0 0 22 22' {...ICON} strokeWidth={1.6}>
        <path d='M11 2L20 6.5L11 11L2 6.5Z' />
        <path d='M11 6.5L20 11L11 15.5L2 11Z' />
        <path d='M11 11L20 15.5L11 20L2 15.5Z' />
    </svg>
);

/** Rotate or top-down, and back to the middle. Pictures only; the names are tooltips. */
export function ViewButtons({ store }: { store: Store }) {
    return (
        <div className={styles.viewBtns}>
            <div className={styles.seg} role='group' aria-label='Camera'>
                <button type='button' aria-pressed={store.view === 'tilt'} onClick={() => store.setView('tilt')} title='Rotate' aria-label='Rotate'><TiltIcon /></button>
                <button type='button' aria-pressed={store.view === 'top'} onClick={() => store.setView('top')} title='Top-down' aria-label='Top-down'><TopIcon /></button>
            </div>
            <button type='button' className={styles.iconBtn} onClick={store.resetView} title='Recenter the map' aria-label='Recenter the map'><RecenterIcon /></button>
        </div>
    );
}

/** The list of layers with a checkbox each. */
function LayerList({ store }: { store: Store }) {
    const set = (key: keyof Layers, on: boolean) => store.setLayers({ ...store.layers, [key]: on });
    return (
        <ul className={styles.layerList}>
            {/* The still picture (no WebGL) has every other layer painted in */}
            {LAYER_ROWS.filter((row) => !store.still || row.key === 'labels').map((row) => (
                <li key={row.key}>
                    <label title={row.hint}>
                        <input type='checkbox' checked={store.layers[row.key]} onChange={(e) => set(row.key, e.target.checked)} />
                        {typeof row.swatch === 'string' ? <i className={styles.layerSwatch} style={{ background: row.swatch }} /> : row.swatch}
                        {row.label}
                    </label>
                    {row.key === 'octants' && store.layers.octants && (
                        <div className={styles.layerLegend}>
                            {OCTS.map((o) => (
                                <span key={o.key}><i style={{ background: o.color }} />{o.key}</span>
                            ))}
                        </div>
                    )}
                    {row.key === 'territories' && store.layers.territories && (
                        <div className={styles.layerLegend}>
                            {(['gu', 'ade', 'lr'] as RegionKey[]).map((key) => (
                                <span key={key}><i style={{ background: REGIONS[key].color }} />{key.toUpperCase()}</span>
                            ))}
                        </div>
                    )}
                </li>
            ))}
        </ul>
    );
}

/** Whether a system's marker is its star and name or its most notable planet, moon or station (`featuredBody`). */
function MarkerChoice({ store }: { store: Store }) {
    const set = (planets: boolean) => store.setLayers({ ...store.layers, planets });
    return (
        <div className={styles.markerChoice}>
            Markers
            <div className={styles.seg} role='group' aria-label='Markers'>
                <button type='button' aria-pressed={!store.layers.planets} onClick={() => set(false)} title='Each system as its star, under its own name'>Star</button>
                <button type='button' aria-pressed={store.layers.planets} onClick={() => set(true)} title='Each system as its most notable planet, moon or station, under that name'>Planet</button>
            </div>
        </div>
    );
}

/** How strongly the starfield shows: at full strength it is dizzying to turn in. */
function SkySlider({ store }: { store: Store }) {
    return (
        <label className={styles.skySlider} title='How strongly the stars behind the map show'>
            Stars
            <input type='range' min='0' max='1' step='0.05' value={store.sky} onChange={(e) => store.setSky(Number(e.target.value))} />
        </label>
    );
}

/** Wide screens: the layers, which fold away, over the view settings, which do not. */
export function ViewSettings({ store }: { store: Store }) {
    const [open, setOpen] = useState(true);
    return (
        <section className={cx('pixel-panel', styles.viewPanel, styles.fade)} aria-label='View settings'>
            <button type='button' className={styles.viewPanelHead} onClick={() => setOpen(!open)} aria-expanded={open}>
                <span className='pixel-label'>Layers</span>
                <span aria-hidden>{open ? '▾' : '▸'}</span>
            </button>
            {open && <LayerList store={store} />}
            <div className={styles.viewPanelView}>
                <span className='pixel-label'>View</span>
                {!store.still && <ViewButtons store={store} />}
                <MarkerChoice store={store} />
                {!store.still && <SkySlider store={store} />}
            </div>
        </section>
    );
}

/** The add wizard is open (null: it is not), perhaps on a gap ring's planet, on a spot clicked on the map, or on one kind of thing. */
interface Creating {
    slot?: PlanetSlot;
    at?: Vec3;
    kind?: CreateKind;
}

/** The text with the first place the query matches in it marked. */
function Marked({ text, q }: { text: string; q: string }) {
    const at = q ? text.toLowerCase().indexOf(q) : -1;
    if (at < 0) return <>{text}</>;
    return (
        <>
            {text.slice(0, at)}
            <mark>{text.slice(at, at + q.length)}</mark>
            {text.slice(at + q.length)}
        </>
    );
}

function HitIcon({ hit }: { hit: Hit }) {
    if (hit.body) return <BodyIcon body={hit.body} />;
    const star = starOf(hit.p);
    return hit.p.kind === 'system' && star ? <BodyIcon body={star} /> : <LandmarkIcon category={hit.p.category} />;
}

export default function MapApp({ places, start }: { places: ApiPlace[]; /** What the page's address says is open. */ start: Address }) {
    const store = useGalaxyStore(places, start);
    // Every black hole's tinted disk is made in the background as soon as the places are in, so none waits when its system opens
    useEffect(() => {
        prepareDiskTints(store.places.flatMap((p) => p.bodies.flatMap((b) => {
            const feeder = hasDisk(p.bodies, b) ? feederOf(p.bodies, b) : undefined;
            return feeder ? [bodyColor(feeder)] : [];
        })));
    }, [store.places]);
    const [query, setQuery] = useState('');
    const [region, setRegion] = useState<RegionKey | null>(null);
    const [creating, setCreating] = useState<Creating | null>(null);
    // Escape closes the add wizard (and only that: the system view behind it checks for an open dialog), unless a spot is being placed
    useEffect(() => {
        if (!creating) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape' || e.defaultPrevented || store.placing) return;
            // Marked as handled, for the system view's own listener whichever of the two runs first
            e.preventDefault();
            setCreating(null);
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [creating, store.placing]);
    // Typing on the galaxy with nothing picked goes into the search box: focused on the key's way down, so the letter
    // itself lands in it
    const searchBox = useRef<HTMLInputElement>(null);
    const typingFree = store.level === 'galaxy' && !store.selPlace && !creating && !store.placing;
    useEffect(() => {
        if (!typingFree) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ') return;
            const at = e.target as HTMLElement | null;
            if (at?.closest('input, textarea, select, [contenteditable], dialog') || document.activeElement === searchBox.current) return;
            searchBox.current?.focus();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [typingFree]);
    const [narrow, setNarrow] = useState<boolean | null>(null);
    // Phones: the view settings, opened from their button; holds the selection they were opened under, so picking a place folds them away
    const [settingsFor, setSettingsFor] = useState<number | null>(null);
    useEffect(() => {
        // Followed, not read once: a window can be resized or a phone turned after the page loads
        const media = window.matchMedia('(max-width: 760px)');
        const follow = () => setNarrow(media.matches);
        follow();
        media.addEventListener('change', follow);
        return () => media.removeEventListener('change', follow);
    }, []);

    const q = query.trim().toLowerCase();
    // A typed query and a region chip each give one list, best first
    const found: Hit[] = q ? searchHits(store.places, q).slice(0, 60) : region ? regionHits(store.places, region) : [];
    const place = store.selPlace;
    const inSystem = store.level === 'system' && place?.kind === 'system';
    // Phones: the sheet waits out the double-tap interval before it opens on a new pick, as the camera does, so it
    // cannot cover a marker low on the screen before the second tap lands on it. Closing is immediate.
    const placeId = place?.id ?? null;
    const [waited, setWaited] = useState<number | null>(null);
    // A new pick (or none) starts the wait again, even for the place picked last
    const [pickedId, setPickedId] = useState(placeId);
    if (pickedId !== placeId) {
        setPickedId(placeId);
        setWaited(null);
    }
    useEffect(() => {
        if (placeId === null || !narrow) return;
        const timer = setTimeout(() => setWaited(placeId), DOUBLE_TAP_MS);
        return () => clearTimeout(timer);
    }, [placeId, narrow]);
    const sheetOpen = placeId !== null && (!narrow || waited === placeId);

    const settingsOpen = settingsFor === (place?.id ?? 0);
    // The same plain button the system view adds with; a phone has room for fewer words
    const addButton = store.user ? (
        <button type='button' className={cx(styles.btnQuiet, styles.cAdd)} onClick={() => setCreating({})} title='Add a system or landmark'>{narrow ? '+ System' : '+ System or landmark'}</button>
    ) : (
        <Link href='/login' className={cx(styles.btnQuiet, styles.cAdd)}>{narrow ? 'Sign in to add' : 'Sign in to add to the map'}</Link>
    );

    // Nothing is drawn until the saved view settings are in, so the defaults never flash by
    if (!store.restored) return <main className={styles.root} />;

    return (
        <main className={styles.root} style={{ '--sky': store.sky } as React.CSSProperties}>
        <div className={styles.shell}>
            <div className={styles.stage}>
                <GalaxyScene
                    places={store.places}
                    selectedId={place?.id ?? null}
                    onSelect={(id) => store.select(id)}
                    view={store.view}
                    layers={store.layers}
                    placing={store.placing}
                    onPlace={store.handlePlace}
                    flyToken={store.flyToken}
                    resetToken={store.resetToken}
                    onStill={store.setStill}
                    sky={store.sky}
                    paused={inSystem}
                    onAddAt={store.user ? (at) => setCreating({ at }) : undefined}
                    onOpen={(id) => store.places.find((p) => p.id === id)?.kind === 'system' && store.openSystem(id)}
                />
                {store.placing && (
                    <div className={styles.placingBanner}>
                        Click the map where it belongs.
                        <button type='button' className={styles.btnQuiet} onClick={store.cancelPlace}>Cancel</button>
                    </div>
                )}
            </div>
            {!inSystem && (
                <>
                    <div className={styles.cLeft}>
                        {/* While it lists results it takes all the height the column has (the add button keeps its own), until a place's sheet needs room */}
                        <div className={cx('pixel-panel', styles.cSearch, (q || region) && !(place && sheetOpen) && styles.cSearchTall, styles.fade)}>
                            <input ref={searchBox} className={styles.search} value={query} onChange={(e) => (setQuery(e.target.value), setRegion(null))} placeholder='Search the galaxy' aria-label='Search the galaxy' />
                            <div className={styles.chips}>
                                {(Object.keys(REGIONS) as RegionKey[]).map((key) => (
                                    <button key={key} type='button' className={cx(styles.chip, region === key && styles.chipOn)} style={{ '--chip': REGIONS[key].color } as React.CSSProperties} onClick={() => (setRegion(region === key ? null : key), setQuery(''))}>
                                        <i className={styles.chipDot} />{REGIONS[key].short}
                                    </button>
                                ))}
                            </div>
                            {(q || region) && (
                                <div className={styles.hits}>
                                    {found.length === 0 && <p className={styles.muted}>Nothing there yet.</p>}
                                    <ul className={styles.tree}>
                                        {found.map((h) => (
                                            <li key={`${h.p.id}-${h.body?.id ?? 0}`}>
                                                <button type='button' className={cx(styles.treeRow, styles.hitRow)} onClick={() => ((h.body ? store.openSystem(h.p.id, h.body.id) : store.select(h.p.id)), setQuery(''), setRegion(null))}>
                                                    <HitIcon hit={h} />
                                                    <span className={styles.hitText}>
                                                        <span className={styles.hitName}><Marked text={h.label} q={q} /></span>
                                                        <span className={styles.hitSub}>{h.sub}</span>
                                                    </span>
                                                    {/* The wiki article's picture (the site has no image optimizer: images are unoptimized everywhere) */}
                                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                                    {(h.body ?? h.p).wiki?.image && <img className={styles.hitThumb} src={(h.body ?? h.p).wiki!.image} alt='' loading='lazy' onError={(e) => (e.currentTarget.style.display = 'none')} />}
                                                </button>
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                        {/* Phones: one row of buttons under the search box, the rest of the view settings opening beneath it */}
                        {narrow && !store.placing && (
                            <div className={styles.cBar}>
                                {addButton}
                                {!store.still && <ViewButtons store={store} />}
                                <button type='button' className={styles.iconBtn} aria-pressed={settingsOpen} onClick={() => setSettingsFor(settingsOpen ? null : (place?.id ?? 0))} title='Layers and view settings' aria-label='Layers and view settings'><LayersIcon /></button>
                            </div>
                        )}
                        {narrow && !store.placing && settingsOpen && (
                            <section className={cx('pixel-panel', styles.viewPanel, styles.fade)} aria-label='View settings'>
                                <LayerList store={store} />
                                <div className={styles.viewPanelView}>
                                    <MarkerChoice store={store} />
                                    {!store.still && <SkySlider store={store} />}
                                </div>
                            </section>
                        )}
                        {place && sheetOpen && !store.placing && (
                            <aside className={cx('pixel-panel', styles.cSheet, styles.fade)}>
                                <button type='button' className={styles.close} onClick={() => store.select(null)} aria-label='Close'>x</button>
                                <SelectionDetail store={store} />
                            </aside>
                        )}
                        {/* Under the open place, else under the search box: the same plain button the system view adds with */}
                        {!narrow && !store.placing && addButton}
                    </div>
                    {narrow === false && (
                        <div className={styles.cRight}>
                            <ViewSettings store={store} />
                        </div>
                    )}
                </>
            )}
            {inSystem && place && <SystemView store={store} place={place} onAdd={(slot, kind) => setCreating({ slot, kind })} />}
            {creating && (
                <div className={cx(styles.cModalWrap, store.placing && styles.tucked)} onMouseDown={(e) => e.target === e.currentTarget && !store.placing && setCreating(null)}>
                    <div className={cx('pixel-panel', styles.cModal)} role='dialog' aria-modal='true'>
                        {creating.kind === 'pair' ? <PairFlow store={store} onDone={() => setCreating(null)} /> : <CreateFlow store={store} {...creating} kind={creating.kind} onDone={() => setCreating(null)} />}
                    </div>
                </div>
            )}
            {store.error && !creating && (
                <p className={styles.toast} role='alert'>
                    {store.error}
                    <button type='button' className={styles.close} onClick={store.clearError} aria-label='Dismiss'>x</button>
                </p>
            )}
        </div>
        </main>
    );
}
