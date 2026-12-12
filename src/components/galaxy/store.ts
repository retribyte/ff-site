'use client';


import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useSession } from '@/components/auth/SessionProvider';
import { decodeEntities } from '@/lib/html';
import { designate, fromApi, loadTerritories, addressUrl, readAddress, systemName } from './data';
import type { ApiBody, ApiPlace, Body, BodyKind, Place, Precision, RegionKey, Vec3, Address } from './data';
import type { Layers, ViewMode } from './GalaxyScene';
import { episodeNumberLabel, seasonOrder } from '@/lib/seasons';
import type { Season } from '@/lib/types';

export interface EpisodeChoice {
    slug: string;
    /** "FF2 episode 4, Shady Business" */
    label: string;
}

async function call<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> {
    const res = await fetch(`/site/ff/galaxy${path}`, {
        method,
        ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => null)) as { status?: string; message?: string; data?: T } | null;
    if (!res.ok || json?.status !== 'success') {
        throw new Error(res.status === 401 ? 'Sign in to change the map.' : (json?.message ?? `The map could not be changed (HTTP ${res.status}).`));
    }
    return json.data as T;
}

export interface Where {
    pos: Vec3;
    precision: Precision;
    regionHint?: RegionKey;
}

const whereFields = (w: Where) => ({
    x: w.pos[0],
    y: w.pos[1],
    z: w.pos[2],
    region: w.precision === 'region' && w.regionHint ? w.regionHint.toUpperCase() : null,
});

/** `children` only when created with a new system. */
export interface NewBody {
    kind: BodyKind;
    name: string | null;
    type: string;
    radiusKm?: number;
    /** Stars: in Suns; null = the type's default. */
    massSun?: number | null;
    orbit?: number;
    width?: number;
    /** Planets: "this is planet N". */
    ordinal?: number | null;
    /** Stations: GUY year built. */
    builtYear?: number | null;
    iteration?: number | null;
    children?: NewBody[];
}

const bodyFields = (b: NewBody): Record<string, unknown> => ({
    kind: b.kind.toUpperCase(),
    name: b.name,
    type: b.type,
    ...(b.kind === 'belt' ? { orbit: b.orbit, width: b.width } : b.kind === 'star' ? b.orbit && { orbit: b.orbit } : { radiusKm: b.radiusKm, orbit: b.orbit }),
    ...(b.kind === 'star' && b.massSun != null && { massSun: b.massSun }),
    ...(b.kind === 'planet' && b.ordinal && { ordinal: b.ordinal }),
    ...(b.kind === 'station' && b.builtYear != null && { builtYear: b.builtYear, iteration: b.iteration ?? 1 }),
    ...(b.children && { children: b.children.map(bodyFields) }),
});

/** "" clears a description or slug. */
export interface TextPatch {
    name?: string;
    description?: string;
    slug?: string;
}

/** `color` null reverts to the type's color. */
export type BodyPatch = Partial<Pick<Body, 'type' | 'radiusKm' | 'massSun' | 'orbit' | 'width' | 'ordinal' | 'builtYear' | 'iteration'>> & { color?: string | null };

function patched(b: Body, patch: BodyPatch): Body {
    const { color, ...rest } = patch;
    return color === undefined ? { ...b, ...rest } : { ...b, ...rest, color: color ?? undefined };
}

export type EditDraft = BodyPatch & TextPatch & { category?: string };

/** Nothing is sent until `saveEdit`. */
interface Edit {
    placeId: number;
    bodyId: number | null;
    draft: EditDraft;
}

function changes(place: Place | undefined, bodyId: number | null, draft: EditDraft): boolean {
    const of = bodyId === null ? place : place?.bodies.find((b) => b.id === bodyId);
    if (!place || !of) return false;
    const body = bodyId === null ? null : (of as Body);
    return Object.entries(draft).some(([key, value]) => {
        if (key === 'name') return String(value).trim() !== ((body ? body.unnamed : place.placeholder) ? '' : of.name);
        if (key === 'description') return value !== decodeEntities(of.note ?? '');
        if (key === 'slug') return String(value).trim() !== (of.slug ?? '');
        if (key === 'category') return value !== (place.category ?? 'landmark');
        if (key === 'color') return (value ?? null) !== (body?.color ?? null);
        return (of as unknown as Record<string, unknown>)[key] !== value;
    });
}

const VIEW_KEY = 'galaxyView';
export const DEFAULT_SKY = 0.25;

export function useGalaxyStore(initial: ApiPlace[], start: Address) {
    const { user } = useSession();
    const [places, setPlaces] = useState<Place[]>(() => initial.map(fromApi));
    const [selPlaceId, setSelPlaceId] = useState<number | null>(start.placeId);
    const [selBodyId, setSelBodyId] = useState<number | null>(start.bodyId);
    const [level, setLevel] = useState<'galaxy' | 'system'>(start.level);
    const [view, setView] = useState<ViewMode>('tilt');
    const [layers, setLayers] = useState<Layers>({ galaxy: true, territories: true, rim: false, grid: true, octants: false, labels: true, transit: false, planets: false });
    // 0–1; full strength is dizzying to turn in
    const [sky, setSky] = useState(DEFAULT_SKY);
    const [motion, setMotion] = useState(true);
    const [restored, setRestored] = useState(false);
    const [flyToken, setFlyToken] = useState(0);
    const [resetToken, setResetToken] = useState(0);
    const [placing, setPlacing] = useState(false);
    const [still, setStill] = useState(false);
    const [territories, setTerritories] = useState<'loading' | 'ready' | 'failed'>('loading');
    const [error, setError] = useState<string | null>(null);
    const [episodes, setEpisodes] = useState<EpisodeChoice[] | null>(null);
    const episodesAsked = useRef(false);
    const placeCb = useRef<((pos: Vec3) => void) | null>(null);
    const [edit, setEdit] = useState<Edit | null>(null);

    useEffect(() => {
        void loadTerritories().then((loaded) => setTerritories(loaded ? 'ready' : 'failed'));
        // After first paint: the server render has no access to localStorage
        queueMicrotask(() => {
            let saved: Partial<{ view: unknown; layers: unknown; sky: unknown; motion: unknown }> = {};
            try {
                saved = JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}') ?? {};
            } catch {
            }
            // Touch-first devices default to the cheaper flat view
            if (saved.view === 'tilt' || saved.view === 'top') setView(saved.view);
            else if (window.matchMedia('(pointer: coarse), (max-width: 700px)').matches) setView('top');
            const kept = saved.layers;
            if (kept && typeof kept === 'object') {
                setLayers((now) => {
                    const next = { ...now };
                    for (const key of Object.keys(now) as (keyof Layers)[]) {
                        const on = (kept as Record<string, unknown>)[key];
                        if (typeof on === 'boolean') next[key] = on;
                    }
                    return next;
                });
            }
            if (typeof saved.sky === 'number' && saved.sky >= 0 && saved.sky <= 1) setSky(saved.sky);
            if (typeof saved.motion === 'boolean') setMotion(saved.motion);
            else if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) setMotion(false);
            setRestored(true);
        });
    }, []);

    useEffect(() => {
        if (!restored) return;
        try {
            localStorage.setItem(VIEW_KEY, JSON.stringify({ view, layers, sky, motion }));
        } catch {
        }
    }, [restored, view, layers, sky, motion]);

    // Draft fields render immediately everywhere, as if saved
    const shown = useMemo(() => {
        if (edit?.bodyId == null) return places;
        const fields: BodyPatch = Object.fromEntries(Object.entries(edit.draft).filter(([key]) => !['name', 'description', 'slug', 'category'].includes(key)));
        if (!Object.keys(fields).length) return places;
        return places.map((p) => (p.id === edit.placeId ? { ...p, bodies: designate(p.bodies.map((b) => (b.id === edit.bodyId ? patched(b, fields) : b)), systemName(p)) } : p));
    }, [places, edit]);
    const dirty = !!edit && changes(places.find((p) => p.id === edit.placeId), edit.bodyId, edit.draft);
    const editRef = useRef({ edit, dirty });
    useEffect(() => {
        editRef.current = { edit, dirty };
    });
    // null: the member chose to keep editing
    const leaveEdit = useCallback((placeId: number | null, bodyId: number | null): boolean => {
        const { edit: now, dirty: unsaved } = editRef.current;
        if (!now || (now.placeId === placeId && now.bodyId === bodyId)) return true;
        if (unsaved && !window.confirm('Discard your unsaved changes?')) return false;
        setEdit(null);
        return true;
    }, []);
    useEffect(() => {
        if (!dirty) return;
        const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
        // `beforeunload` misses links within the site. On window, so it runs before React's own click handlers.
        const onLink = (e: MouseEvent) => {
            if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            const link = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href]');
            if (!link || (link.target && link.target !== '_self') || link.origin !== window.location.origin) return;
            if (link.pathname === window.location.pathname && link.search === window.location.search) return;
            if (window.confirm('Discard your unsaved changes?')) return setEdit(null);
            e.preventDefault();
            e.stopPropagation();
        };
        window.addEventListener('beforeunload', onLeave);
        window.addEventListener('click', onLink, true);
        return () => {
            window.removeEventListener('beforeunload', onLeave);
            window.removeEventListener('click', onLink, true);
        };
    }, [dirty]);

    const selPlace = shown.find((p) => p.id === selPlaceId) ?? null;
    const selBody = selPlace?.bodies.find((b) => b.id === selBodyId) ?? null;

    // Entering or leaving a system pushes history; same-level picks replace it
    const url = addressUrl(selPlace, selBody, level);
    const lastUrl = useRef(url);
    useEffect(() => {
        lastUrl.current = url;
        const head = (u: string) => u.split('?')[0].split('/').slice(0, 3).join('/');
        const now = window.location.pathname + window.location.search;
        if (url === now) return;
        if (head(url) === head(now)) window.history.replaceState(null, '', url);
        else window.history.pushState(null, '', url);
    }, [url]);
    const placesRef = useRef(places);
    useEffect(() => {
        placesRef.current = places;
    });
    const followUrl = useCallback(() => {
        const path = window.location.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent);
        const to = readAddress(path, new URLSearchParams(window.location.search).get('at'), placesRef.current);
        if (!to) return;
        if (!leaveEdit(to.placeId, to.bodyId)) return window.history.pushState(null, '', lastUrl.current);
        setSelPlaceId(to.placeId);
        setSelBodyId(to.bodyId);
        setLevel(to.level);
    }, [leaveEdit]);
    useEffect(() => {
        window.addEventListener('popstate', followUrl);
        return () => window.removeEventListener('popstate', followUrl);
    }, [followUrl]);
    // A link to another map address (the navbar's Galaxy) keeps this component mounted, so it has to be followed here.
    // The map's own changes match `lastUrl` already.
    const pathname = usePathname();
    const search = useSearchParams().toString();
    useEffect(() => {
        const now = window.location.pathname + window.location.search;
        if (now !== lastUrl.current && /^\/galaxy(\/|$)/.test(window.location.pathname)) followUrl();
    }, [pathname, search, followUrl]);

    /** False when the member chose to keep editing instead. */
    const select = useCallback((placeId: number | null, bodyId: number | null = null): boolean => {
        if (!leaveEdit(placeId, bodyId)) return false;
        setSelPlaceId(placeId);
        setSelBodyId(bodyId);
        if (!placeId) setLevel('galaxy');
        else setFlyToken((n) => n + 1);
        return true;
    }, [leaveEdit]);

    const putPlace = (api: ApiPlace): Place => {
        const place = fromApi(api);
        setPlaces((all) => (all.some((p) => p.id === place.id) ? all.map((p) => (p.id === place.id ? place : p)) : [...all, place]));
        return place;
    };

    /** Shows any failure and returns null. */
    async function attempt<T>(change: () => Promise<T>): Promise<T | null> {
        try {
            const result = await change();
            setError(null);
            return result;
        } catch (e) {
            setError(e instanceof Error ? e.message : 'The map could not be changed.');
            return null;
        }
    }

    const refreshPlace = (id: number) => attempt(async () => putPlace(await call<ApiPlace>('GET', `/places/${id}`)));

    return {
        user,
        /** Only hides controls; ff-server enforces it. */
        canEdit: (place: Place) => !!user && (user.role === 'ADMIN' || user.id === place.owner.id),
        /** Placing "somewhere in" a region needs them. */
        territories,
        /** Nothing draws until true, so the defaults never flash by. */
        restored,
        /** No WebGL: the map falls back to a still picture. */
        still,
        setStill: useCallback(() => setStill(true), []),
        error,
        clearError: () => setError(null),
        places: shown,
        selPlace,
        selBody,
        editing: !!edit && edit.placeId === selPlaceId && edit.bodyId === selBodyId,
        draft: edit?.draft ?? {},
        dirty,
        startEdit(placeId: number, bodyId: number | null) {
            // Asking again for what is already being edited keeps its draft
            setEdit((now) => (now && now.placeId === placeId && now.bodyId === bodyId ? now : { placeId, bodyId, draft: {} }));
        },
        draftEdit(fields: EditDraft) {
            setEdit((now) => now && { ...now, draft: { ...now.draft, ...fields } });
        },
        cancelEdit() {
            setEdit(null);
        },
        /** The panel stays open on the draft if ff-server refuses it. */
        async saveEdit(): Promise<boolean> {
            const now = editRef.current.edit;
            if (!now) return true;
            if (!editRef.current.dirty) {
                setEdit(null);
                return true;
            }
            const draft = { ...now.draft };
            if (draft.name !== undefined) draft.name = draft.name.trim();
            if (draft.slug !== undefined) draft.slug = draft.slug.trim();
            const saved =
                now.bodyId === null
                    ? (await attempt(async () => putPlace(await call<ApiPlace>('PATCH', `/places/${now.placeId}`, draft)))) !== null
                    : (await attempt(() => call<ApiBody>('PATCH', `/bodies/${now.bodyId}`, draft))) !== null && (await refreshPlace(now.placeId)) !== null;
            // Anything typed while it was being sent, or another edit begun since, stays open
            if (saved) setEdit((current) => (current === now ? null : current));
            return saved;
        },
        level,
        view,
        setView,
        layers,
        setLayers,
        sky,
        setSky,
        motion,
        setMotion,
        flyToken,
        resetToken,
        resetView: () => setResetToken((n) => n + 1),
        placing,
        select,
        openSystem(placeId: number, bodyId: number | null = null) {
            if (select(placeId, bodyId)) setLevel('system');
        },
        closeSystem() {
            if (!leaveEdit(selPlaceId, null)) return;
            setLevel('galaxy');
            setSelBodyId(null);
        },
        requestPlace(cb: (pos: Vec3) => void) {
            placeCb.current = cb;
            setLevel('galaxy');
            setPlacing(true);
        },
        cancelPlace() {
            placeCb.current = null;
            setPlacing(false);
        },
        handlePlace(pos: Vec3) {
            placeCb.current?.(pos);
            placeCb.current = null;
            setPlacing(false);
        },
        /** A system is created with its star (`bodies: [star]`). */
        addPlace(p: { kind: 'system' | 'landmark'; name: string | null; where: Where; category?: string; star?: NewBody }) {
            return attempt(async () =>
                putPlace(
                    await call<ApiPlace>('POST', '/places', {
                        kind: p.kind.toUpperCase(),
                        name: p.name,
                        ...whereFields(p.where),
                        ...(p.category && { category: p.category }),
                        ...(p.star && { bodies: [bodyFields(p.star)] }),
                    }),
                ),
            );
        },
        movePlace(id: number, where: Where) {
            return attempt(async () => putPlace(await call<ApiPlace>('PATCH', `/places/${id}`, whereFields(where))));
        },
        renamePlace(id: number, name: string) {
            return attempt(async () => putPlace(await call<ApiPlace>('PATCH', `/places/${id}`, { name })));
        },
        async removePlace(id: number) {
            if ((await attempt(() => call<void>('DELETE', `/places/${id}`).then(() => true))) === null) return;
            setEdit(null);
            setPlaces((all) => all.filter((p) => p.id !== id));
            select(null);
        },
        async addBody(placeId: number, parentId: number, b: NewBody): Promise<number | null> {
            const made = await attempt(() => call<ApiBody>('POST', `/places/${placeId}/bodies`, { ...bodyFields(b), parentId }));
            if (!made) return null;
            await refreshPlace(placeId);
            return made.id;
        },
        /** POST /bodies/:id/group: makes a binary. */
        async groupBody(placeId: number, bodyId: number, group: { orbit: number; companion: Record<string, unknown>; circumbinary: boolean }): Promise<boolean> {
            const place = await attempt(() => call<ApiPlace>('POST', `/bodies/${bodyId}/group`, group));
            if (!place) return false;
            await refreshPlace(placeId);
            return true;
        },
        /** null until `loadEpisodes` resolves. */
        episodes,
        loadEpisodes() {
            if (episodesAsked.current) return;
            episodesAsked.current = true;
            void attempt(async () => {
                const res = await fetch('/site/ff/seasons');
                const json = (await res.json().catch(() => null)) as { data?: Season[] } | null;
                if (!res.ok || !json?.data) throw new Error('The episode list could not be loaded.');
                const seasons = [...json.data].sort((a, b) => {
                    const [x, y] = [seasonOrder(a.title), seasonOrder(b.title)];
                    return x[0] - y[0] || x[1].localeCompare(y[1]);
                });
                setEpisodes(
                    seasons.flatMap((season) => {
                        const all = [...(season.episodes ?? [])].sort((a, b) => a.episode_no - b.episode_no);
                        return all.map((e) => ({ slug: e.slug, label: `${season.title} episode ${episodeNumberLabel(e, all)}, ${e.title}` }));
                    }),
                );
            }).then((ok) => {
                if (ok === null) episodesAsked.current = false;
            });
        },
        async tagEpisode(placeId: number, bodyId: number | null, episode: string) {
            const made = await attempt(() => call<unknown>('POST', `/places/${placeId}/travelogue`, { episode, bodyId }));
            if (made === null) return false;
            await refreshPlace(placeId);
            return true;
        },
        async untagEpisode(placeId: number, tagId: number) {
            if ((await attempt(() => call<void>('DELETE', `/travelogue/${tagId}`).then(() => true))) === null) return;
            await refreshPlace(placeId);
        },
        async removeBody(placeId: number, bodyId: number) {
            if ((await attempt(() => call<void>('DELETE', `/bodies/${bodyId}`).then(() => true))) === null) return;
            setEdit(null);
            setSelBodyId(null);
            await refreshPlace(placeId);
        },
    };
}

export type Store = ReturnType<typeof useGalaxyStore>;
