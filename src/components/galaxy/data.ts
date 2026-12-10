// The galaxy map's frame math, regions and "no raw numbers" reference scales, and
// the shape the map's components work with. Frame math is lifted from the "Galactic
// Sector Grid" artifact (draft 4): 1 unit = 1 klyr, Sag A at the origin, bar along +y.
// The key lists (STAR_TYPES, COMPOSITIONS, LANDMARK_CATEGORIES) must match ff-server's
// src/galaxy/galaxy.validation.ts, which refuses keys it does not know.

import { decodeEntities } from '@/lib/html';
import type { WikiData, WikiValue } from '@/lib/types';

export type Vec3 = [number, number, number];
export type RegionKey = 'gu' | 'ade' | 'lr' | 'rim';
export type PlaceKind = 'system' | 'landmark';
export type BodyKind = 'star' | 'planet' | 'moon' | 'station' | 'belt' | 'barycenter';
export type Precision = 'exact' | 'region';

/** "This episode happened here." `episode` is null when that episode is gone from the archive. */
export interface TravelTag {
    id: number;
    creatorId: number;
    episodeSlug: string;
    episode: { slug: string; title: string; episode_no: number; reconstructed?: boolean; seasonTitle: string; seasonSlug: string } | null;
}

export interface Body {
    id: number;
    kind: BodyKind;
    /** With no name of its own (`unnamed`): a star reads "Unnamed star", a planet or moon its designation. */
    name: string;
    unnamed?: boolean;
    /** Planets: "this is planet N of its star", stored for one whose inner neighbours are not on the map. */
    ordinal: number | null;
    /** Planets: the number counted out from the star. Moons: 1 for a, 2 for b. Belts: the zone's numeral, 5 for V (inside planet 5's orbit). Stations: 0. Filled by `designate`. */
    num: number;
    /** Belts sharing a zone with others: 1, 2, ... outward (Sol-IX.1). Filled by `designate`. */
    sub?: number;
    /** A star of a system with several (A, B), or one of a pair of planets (the A of Sol-3-A). Filled by `designate`. */
    letter?: string;
    /** Barycenters: the colors of the pair, heaviest first, for its icon. Filled by `designate`. */
    pairColors?: string[];
    /** GU designation: Sol-3 for a planet, Sol-3a for a moon, Sol-V for a belt (Sol-6-I for a ring, Sol-IX.1 for one of a zone's belts), Sol-3.3016-02 for a station ('' until its build year is known). Filled by `designate`. */
    gu: string;
    parentId: number | null;
    /** star: key of STAR_TYPES. barycenter: 'stars' or 'planets'. planet/moon/station: key of COMPOSITIONS. */
    type: string;
    /** radius in km (planets, moons). Stars take theirs from the type. A barycenter's is how far out its pair reaches, set by `designate`. */
    radiusKm: number;
    /** Stars: mass in Suns, set by a member who knows it. Null or left out: the type's usual mass (`starMass`). */
    massSun?: number | null;
    /** AU round a star or a pair of stars, km round anything else (`unitOf`); belts: the middle of the band. 0 for the system's primary. */
    orbit: number;
    /** Belts: how wide the band is, in the unit of its orbit. */
    width?: number;
    /** Stations: the GUY year it was built, and which iteration of the station it is (entered by the member). */
    builtYear?: number | null;
    iteration?: number | null;
    /** Belts: it circles a planet or moon, so it is a ring. Filled by `designate`. */
    ring?: boolean;
    color?: string;
    /** ff-server-sanitized HTML: render with RichText. */
    note?: string;
    /** The wiki's slug for the same thing. */
    slug?: string;
    wiki?: WikiInfo;
    travelogue: TravelTag[];
}

export interface Place {
    id: number;
    kind: PlaceKind;
    /** A system nobody has named reads "Unnamed system" (`placeholder`). */
    name: string;
    placeholder?: boolean;
    pos: Vec3;
    precision: Precision;
    /** Region picked with "somewhere in ...". Exact places derive theirs. */
    regionHint?: RegionKey;
    /** Landmarks: key of LANDMARK_CATEGORIES. */
    category?: string;
    note?: string;
    owner: { id: number; username: string };
    slug?: string;
    wiki?: WikiInfo;
    bodies: Body[];
    travelogue: TravelTag[];
}

// ---------- ff-server's shapes (GET /galaxy/places) ----------
/** What the wiki says about the same slug (ff-server's cached row), ready to show. */
export interface WikiInfo {
    /** The article's title. */
    page: string;
    /** Address of its picture, at card width. */
    image?: string;
    /** The article's first paragraph. */
    intro?: string;
    faction?: string;
    /** How many wiki articles link to it (0 until ff-server's cache refresh has counted them). */
    links: number;
}

function wikiInfo(wiki: WikiData | null | undefined): WikiInfo | undefined {
    if (!wiki || typeof wiki.page_name !== 'string') return undefined;
    const text = (value: WikiValue | undefined) => {
        const s = decodeEntities(Array.isArray(value) ? value.join(', ') : typeof value === 'string' ? value : '').trim();
        return s || undefined;
    };
    const image = text(wiki.image_url);
    return {
        page: decodeEntities(wiki.page_name),
        image: image?.startsWith('https://') ? image : undefined,
        intro: text(wiki.intro)?.split(/\n+/)[0],
        faction: text(wiki.faction),
        links: typeof wiki.links_here === 'number' ? wiki.links_here : 0,
    };
}

export interface ApiBody {
    id: number;
    parentId: number | null;
    kind: 'STAR' | 'PLANET' | 'MOON' | 'STATION' | 'BELT' | 'BARYCENTER';
    name: string | null;
    slug: string | null;
    type: string;
    radiusKm: number | null;
    massSun?: number | null;
    orbit: number | null;
    width?: number | null;
    ordinal?: number | null;
    builtYear?: number | null;
    iteration?: number | null;
    color: string | null;
    description: string | null;
    wiki?: WikiData | null;
}

export interface ApiPlace {
    id: number;
    kind: 'SYSTEM' | 'LANDMARK';
    name: string | null;
    slug: string | null;
    x: number;
    y: number;
    z: number;
    region: 'GU' | 'ADE' | 'LR' | 'RIM' | null;
    category: string | null;
    description: string | null;
    creator: { id: number; username: string; icon: string | null };
    wiki?: WikiData | null;
    bodies: ApiBody[];
    travelogue: (TravelTag & { bodyId: number | null })[];
}

/** What `designate` needs of the place besides its bodies: the name designations fall back on when the primary has none. */
export const systemName = (p: { name: string; placeholder?: boolean }) => (p.placeholder ? null : p.name);

export function fromApi(p: ApiPlace): Place {
    const tagsOf = (bodyId: number | null) => p.travelogue.filter((t) => t.bodyId === bodyId).map((t) => ({ id: t.id, creatorId: t.creatorId, episodeSlug: t.episodeSlug, episode: t.episode }));
    return {
        id: p.id,
        kind: p.kind === 'SYSTEM' ? 'system' : 'landmark',
        name: p.name ?? 'Unnamed system',
        placeholder: p.name === null,
        pos: [p.x, p.y, p.z],
        precision: p.region ? 'region' : 'exact',
        regionHint: p.region ? (p.region.toLowerCase() as RegionKey) : undefined,
        category: p.category ?? undefined,
        note: p.description ?? undefined,
        owner: { id: p.creator.id, username: p.creator.username },
        slug: p.slug ?? undefined,
        wiki: wikiInfo(p.wiki),
        bodies: designate(p.bodies.map((b) => ({
            id: b.id,
            kind: b.kind.toLowerCase() as BodyKind,
            name: b.name ?? 'Unnamed star',
            unnamed: b.name === null,
            parentId: b.parentId,
            type: b.type,
            radiusKm: b.radiusKm ?? 696000,
            massSun: b.massSun ?? null,
            orbit: b.orbit ?? 0,
            width: b.width ?? undefined,
            ordinal: b.ordinal ?? null,
            builtYear: b.builtYear ?? null,
            iteration: b.iteration ?? null,
            num: 0,
            gu: '',
            color: b.color ?? undefined,
            note: b.description ?? undefined,
            slug: b.slug ?? undefined,
            wiki: wikiInfo(b.wiki),
            travelogue: tagsOf(b.id),
        })), p.name),
        travelogue: tagsOf(null),
    };
}

// ---------- Addresses ----------
/** What the page's address says is open: nothing, a place picked on the galaxy, or a system's own view with perhaps a body picked. */
export interface Address {
    placeId: number | null;
    bodyId: number | null;
    level: 'galaxy' | 'system';
}

// A slug has no hyphen, so these can never be taken for one
const placeKey = (p: { id: number; slug?: string | null }) => p.slug ?? `system-${p.id}`;
const bodyKey = (b: { id: number; slug?: string | null }) => b.slug ?? `body-${b.id}`;

/** The address of what is open: /galaxy, /galaxy?at=rsjeno_base, /galaxy/sol or /galaxy/sol/earth. A thing with no slug goes by its number (system-22, body-51). */
export function addressUrl(place: Place | null, body: Body | null, level: 'galaxy' | 'system'): string {
    if (!place) return '/galaxy';
    if (level === 'system' && place.kind === 'system') return `/galaxy/${placeKey(place)}${body ? `/${bodyKey(body)}` : ''}`;
    return `/galaxy?at=${placeKey(place)}`;
}

/** Reads an address back (the path after /galaxy and the `at` of its query); null when it names something that is not on the map. */
export function readAddress(path: string[], at: string | null, places: { id: number; kind: string; slug?: string | null; bodies: { id: number; slug?: string | null }[] }[]): Address | null {
    const [placePart, bodyPart, ...rest] = path;
    if (rest.length > 0) return null;
    if (!placePart) {
        if (!at) return { placeId: null, bodyId: null, level: 'galaxy' };
        const place = places.find((p) => placeKey(p) === at);
        return place ? { placeId: place.id, bodyId: null, level: 'galaxy' } : null;
    }
    const place = places.find((p) => placeKey(p) === placePart);
    if (!place) return null;
    // A landmark has no view of its own: it is picked on the galaxy
    if (place.kind.toLowerCase() !== 'system') return bodyPart ? null : { placeId: place.id, bodyId: null, level: 'galaxy' };
    const body = bodyPart ? place.bodies.find((b) => bodyKey(b) === bodyPart) : null;
    if (bodyPart && !body) return null;
    return { placeId: place.id, bodyId: body?.id ?? null, level: 'system' };
}

const ROMAN: [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
/** 1 -> I, 99 -> XCIX; nothing for 0. */
export function roman(n: number): string {
    let out = '';
    for (const [value, digits] of ROMAN) for (; n >= value; n -= value) out += digits;
    return out;
}

/** The moon letters: 1 -> a, 26 -> z, 27 -> aa, 28 -> ab. */
export function letters(n: number): string {
    let out = '';
    for (; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(97 + ((n - 1) % 26)) + out;
    return out;
}

/** A station's part of its designation, its build year and iteration: 3016-02. '' while the year is not known. */
export const stationMark = (b: { builtYear?: number | null; iteration?: number | null }) => (b.builtYear == null ? '' : `${b.builtYear}-${String(b.iteration ?? 1).padStart(2, '0')}`);

const byOrbit = (a: Body, b: Body) => a.orbit - b.orbit || a.id - b.id;

/** A star, or the barycenter of a pair of stars: what planets count out from. */
export const isStarry = (b: Body) => b.kind === 'star' || (b.kind === 'barycenter' && b.type === 'stars');
/** A planet, or a pair of planets: what takes a planet number. */
export const isSlot = (b: Body) => b.kind === 'planet' || (b.kind === 'barycenter' && b.type === 'planets');
/** The pair a barycenter is the center of: its stars (or inner pairs of stars), or its planets. */
export const componentsOf = (bodies: Body[], b: Body) => (b.kind !== 'barycenter' ? [] : bodies.filter((k) => k.parentId === b.id && (b.type === 'stars' ? isStarry(k) : k.kind === 'planet')));
/**
 * What goes round `parentId` (null: the system's top level), in the order the body list shows it:
 * a barycenter's own pair first (A before B), then the rest outward by orbit. A pair's stars
 * may have wider orbits round their barycenter than a planet circling both, and must still lead;
 * a companion star going round a single star is not a pair and keeps its place by orbit.
 */
export function childrenInOrder(bodies: Body[], parentId: number | null): Body[] {
    const parent = parentId == null ? undefined : bodies.find((b) => b.id === parentId);
    const pair = new Set(parent ? componentsOf(bodies, parent).map((k) => k.id) : []);
    return bodies
        .filter((b) => b.parentId === parentId)
        .sort((a, b) => +!pair.has(a.id) - +!pair.has(b.id) || (pair.has(a.id) ? (a.letter ?? '').localeCompare(b.letter ?? '') : 0) || a.orbit - b.orbit);
}
/**
 * The pair zone: the two of a pair orbit inside everything else round their barycenter, and
 * everything else outside both. For a body round `parent` (or about to be), the orbits it may take
 * there, [min, max] in the orbit's unit; [0, Infinity] when no pair limits it. One of the pair stays
 * inside the first other body (a belt's inner edge), less its own reach if it is an inner pair;
 * anything else stays outside the farther of the pair (an inner pair reaching its orbit plus its
 * own farther one's), a belt by its inner edge. Kept 1% clear, so a slider end is never refused.
 */
export function pairZoneLimits(bodies: Body[], self: { id?: number; kind: BodyKind; type: string; width?: number | null }, parent: Body | undefined): [number, number] {
    if (parent?.kind !== 'barycenter') return [0, Infinity];
    const isMember = (k: { kind: BodyKind; type: string }) => (parent.type === 'stars' ? isStarry(k as Body) : k.kind === 'planet');
    const reach = (m: Body): number => m.orbit + (m.kind === 'barycenter' ? Math.max(0, ...componentsOf(bodies, m).map(reach)) : 0);
    const kids = bodies.filter((k) => k.parentId === parent.id && k.id !== self.id);
    const inner = (o: Body) => o.orbit - (o.kind === 'belt' ? (o.width ?? 0) / 2 : 0);
    if (isMember(self)) {
        const others = kids.filter((k) => !isMember(k));
        if (!others.length) return [0, Infinity];
        const own = self.id !== undefined && self.kind === 'barycenter' ? Math.max(0, ...componentsOf(bodies, self as Body).map(reach)) : 0;
        return [0, Math.min(...others.map(inner)) * 0.99 - own];
    }
    const members = kids.filter(isMember);
    if (!members.length) return [0, Infinity];
    return [Math.max(...members.map(reach)) * 1.01 + (self.kind === 'belt' ? (self.width ?? 0) / 2 : 0), Infinity];
}
/** Suns for a star or a pair of stars, Earths for anything else (a pair of planets: both). */
export function massOf(bodies: Body[], b: Body): number {
    if (b.kind === 'star') return starMass(b.type, b.massSun);
    if (b.kind === 'barycenter') return componentsOf(bodies, b).reduce((sum, k) => sum + massOf(bodies, k), 0);
    return massEarths(b);
}
/** Suns' worth of light: a star's, or both of a pair's. */
export function lumOf(bodies: Body[], b: Body): number {
    if (b.kind === 'star') return starLum(b.type, b.massSun);
    return componentsOf(bodies, b).reduce((sum, k) => sum + lumOf(bodies, k), 0);
}
const byMass = (bodies: Body[]) => (a: Body, b: Body) => massOf(bodies, b) - massOf(bodies, a) || a.id - b.id;
/** What an orbit round this body is measured in. */
export const unitOf = (bodies: Body[], b: Body): 'AU' | 'km' => {
    const parent = bodies.find((p) => p.id === b.parentId);
    return parent && isStarry(parent) ? 'AU' : 'km';
};
const AU_KM = 1.496e8;

/**
 * Numbers a system's bodies by the designation rules (wiki/reports/astronomical-designations.md).
 * Each star and each pair of stars counts its own planets outward, never below a stored
 * `ordinal` ("planet 3" leaves 1 and 2 open inside it); a pair of planets takes one
 * planet number and its planets are lettered by mass (Sol-3-A, Sol-3-B; the pair is
 * Sol-3-AB), the same form as a pair of stars. A planet's moons are lettered a, b, c (then aa, ab). Belts and rings take no
 * slot: a belt's numeral names the owned orbit its zone sits inside (Sol-V, inside planet
 * 5), one past the last beyond them all (Sol-IX), and the belts sharing a zone are .1,
 * .2 outward (Sol-IX.1); a ring counts against its planet's moons (Sol-6-I). A station is
 * its primary, then its build year and iteration (Sol-3.3016-02, Sol.3016-02 round the
 * star). With more than one star, the stars are lettered (the primary A, its companions
 * outward, a pair's stars heaviest first) and every designation goes through its star:
 * Vortox-A-3 round A, Vortox-AB-3 round the pair. `systemName` stands in for the
 * primary's name when it has none. Sets each body's `num`, `sub`, `letter` and `gu`, the
 * name of anything unnamed, and how far a barycenter's pair reaches (`radiusKm`). Run
 * again after an orbit changes.
 */
export function designate(bodies: Body[], systemName: string | null = null): Body[] {
    const root = bodies.find((b) => b.parentId === null);
    const multi = bodies.filter((b) => b.kind === 'star').length > 1;
    // With nothing to start from (an unnamed star and no system name) nothing gets a designation: "Unnamed-1" tells
    // nobody anything. The counting still runs, for the numbers and letters (`num`, `letter`) the lists show.
    const anonymous = !(root && !root.unnamed) && !systemName;
    const stem = root && !root.unnamed ? root.name : (systemName ?? '');
    const out = new Map<number, { num: number; sub?: number; letter?: string; gu: string; ring?: boolean }>();
    const kids = (parent: Body, kind: BodyKind) => bodies.filter((b) => b.parentId === parent.id && b.kind === kind).sort(byOrbit);
    const heaviest = byMass(bodies);
    const upper = (n: number) => letters(n).toUpperCase();

    // The stars' letters, only when there are several: the primary first, then each star's companions outward and each pair's stars heaviest first
    const starLetter = new Map<number, string>();
    const visit = (b: Body) => {
        if (b.kind === 'star') starLetter.set(b.id, upper(starLetter.size + 1));
        bodies.filter((k) => k.parentId === b.id && isStarry(k)).sort(b.kind === 'barycenter' ? heaviest : byOrbit).forEach(visit);
    };
    if (root && multi) visit(root);
    const pairLetters = (b: Body): string => [...componentsOf(bodies, b).map((k) => (k.kind === 'star' ? (starLetter.get(k.id) ?? '') : pairLetters(k))).join('')].sort().join('');
    /** What everything round this star or pair of stars starts with. */
    const prefix = (p: Body) => (!multi ? stem : `${stem}-${p.kind === 'star' ? starLetter.get(p.id) : pairLetters(p)}`);

    /** `owned`: the parent's planets or moons, outward, with their numbers. */
    const belts = (parent: Body, parentGu: string, owned: { orbit: number; num: number }[]) => {
        const zones = new Map<number, Body[]>();
        for (const b of kids(parent, 'belt')) {
            const zone = owned.find((o) => o.orbit > b.orbit)?.num ?? (owned.at(-1)?.num ?? 0) + 1;
            zones.set(zone, [...(zones.get(zone) ?? []), b]);
        }
        for (const [zone, members] of zones) {
            members.forEach((b, i) => {
                const sub = members.length > 1 ? i + 1 : undefined;
                out.set(b.id, { num: zone, sub, gu: `${parentGu}-${roman(zone)}${sub ? `.${sub}` : ''}`, ring: !isStarry(parent) });
            });
        }
    };
    const stations = (parent: Body, parentGu: string) => {
        for (const b of kids(parent, 'station')) {
            const mark = stationMark(b);
            out.set(b.id, { num: 0, gu: mark ? `${parentGu}.${mark}` : '' });
        }
    };
    const satellites = (parent: Body, parentGu: string) => {
        const moons = kids(parent, 'moon');
        moons.forEach((m, i) => {
            const gu = `${parentGu}${letters(i + 1)}`;
            out.set(m.id, { num: i + 1, gu });
            satellites(m, gu);
        });
        stations(parent, parentGu);
        belts(parent, parentGu, moons.map((m, i) => ({ orbit: m.orbit, num: i + 1 })));
    };
    for (const p of bodies.filter(isStarry)) {
        const pre = prefix(p);
        if (multi) out.set(p.id, { num: 0, letter: p.kind === 'star' ? starLetter.get(p.id) : pairLetters(p), gu: pre });
        let n = 0;
        const owned: { orbit: number; num: number }[] = [];
        for (const slot of bodies.filter((b) => b.parentId === p.id && isSlot(b)).sort(byOrbit)) {
            n = Math.max(n + 1, slot.ordinal ?? 0);
            owned.push({ orbit: slot.orbit, num: n });
            if (slot.kind === 'planet') {
                out.set(slot.id, { num: n, gu: `${pre}-${n}` });
                satellites(slot, `${pre}-${n}`);
                continue;
            }
            const pair = componentsOf(bodies, slot).sort(heaviest);
            const gu = `${pre}-${n}-${pair.map((_, i) => upper(i + 1)).join('')}`;
            out.set(slot.id, { num: n, gu });
            pair.forEach((c, i) => {
                out.set(c.id, { num: n, letter: upper(i + 1), gu: `${pre}-${n}-${upper(i + 1)}` });
                satellites(c, `${pre}-${n}-${upper(i + 1)}`);
            });
            satellites(slot, gu);
        }
        stations(p, pre);
        belts(p, pre, owned);
    }
    const unnamed = (b: Body, d: { gu: string; ring?: boolean }) =>
        d.gu || (b.kind === 'star' ? 'Unnamed star' : b.kind === 'barycenter' ? 'Unnamed pair' : `Unnamed ${b.kind === 'belt' ? (d.ring ? 'ring' : 'belt') : b.kind}`);
    return bodies.map((b) => {
        const d = { ...(out.get(b.id) ?? { num: 0, gu: '' }) };
        if (anonymous) d.gu = '';
        const reach = b.kind === 'barycenter' ? Math.max(0, ...componentsOf(bodies, b).map((k) => (b.type === 'stars' ? k.orbit * AU_KM : k.orbit + k.radiusKm))) : b.radiusKm;
        // An unnamed body nothing designated still needs something to read
        const lead = (k: Body): Body => (k.kind === 'barycenter' ? (componentsOf(bodies, k).sort(heaviest).map(lead)[0] ?? k) : k);
        const pairColors = b.kind === 'barycenter' ? componentsOf(bodies, b).sort(heaviest).map((k) => bodyColor(lead(k))) : undefined;
        return { ...b, num: d.num, sub: d.sub, letter: d.letter, gu: d.gu, ring: d.ring, radiusKm: reach, pairColors, name: b.unnamed ? unnamed(b, d) : b.name };
    });
}

/** A body that is not on the map yet: what `wouldBe` and `wouldPair` are told about it. */
export interface Draft {
    kind: BodyKind;
    parentId: number | null;
    name?: string | null;
    type: string;
    radiusKm?: number;
    orbit: number;
    width?: number;
    ordinal?: number | null;
    builtYear?: number | null;
    iteration?: number | null;
}

// Above every real id: a new body gets the next id, so it loses ties (equal mass) to bodies already on the map
const NEW_ID = Number.MAX_SAFE_INTEGER;
const asBody = (d: Draft, id: number): Body => ({
    id,
    kind: d.kind,
    parentId: d.parentId,
    name: d.name?.trim() || '',
    unnamed: !d.name?.trim(),
    ordinal: d.ordinal ?? null,
    num: 0,
    gu: '',
    type: d.type,
    radiusKm: d.radiusKm ?? 696000,
    orbit: d.orbit,
    width: d.width,
    builtYear: d.builtYear ?? null,
    iteration: d.iteration ?? null,
    travelogue: [],
});

/** The designation a new body would get in `place` (none yet: a brand new system with only an unnamed star). '' when it would have none. */
export function wouldBe(place: Place | undefined, draft: Draft): string {
    const bodies = place?.bodies ?? [asBody({ kind: 'star', parentId: null, type: 'sunlike', orbit: 0 }, NEW_ID - 1)];
    const parentId = draft.parentId ?? (place ? null : NEW_ID - 1);
    const out = designate([...bodies, asBody({ ...draft, parentId }, NEW_ID)], place ? systemName(place) : null);
    return out.find((b) => b.id === NEW_ID)?.gu ?? '';
}

/**
 * What making `body` one of a pair with `companion` would designate: the companion, and
 * the body itself (the heavier of the two is A, so the body may become A or B).
 */
export function wouldPair(place: Place, body: Body, companion: Omit<Draft, 'parentId' | 'orbit'>): { companion: string; body: string } {
    const center = asBody({ kind: 'barycenter', parentId: body.parentId, type: body.kind === 'star' ? 'stars' : 'planets', orbit: body.orbit, ordinal: body.ordinal }, NEW_ID - 1);
    center.unnamed = true;
    const bodies = place.bodies.map((b) => (b.id === body.id ? { ...b, parentId: center.id, ordinal: null, orbit: 1 } : b));
    const out = designate([...bodies, center, asBody({ ...companion, parentId: center.id, orbit: 2 }, NEW_ID)], systemName(place));
    return { companion: out.find((b) => b.id === NEW_ID)?.gu ?? '', body: out.find((b) => b.id === body.id)?.gu ?? '' };
}

/** The number a planet at `orbit` round `parentId` gets among that star's other planets when it claims `ordinal`, and the lowest it could have there. */
export function planetNumber(bodies: Body[], parentId: number | null, orbit: number, ordinal: number | null): { n: number; min: number } {
    const min = Math.max(0, ...bodies.filter((b) => b.parentId === parentId && isSlot(b) && b.orbit < orbit).map((b) => b.num)) + 1;
    return { n: Math.max(min, ordinal ?? 0), min };
}

export const LANDMARK_CATEGORIES: Record<string, string> = { landmark: 'Landmark', station: 'Station', cluster: 'Cluster', nebula: 'Nebula' };

// ---------- Frame ----------
export const S = 5;
export const N = 9;
export const H = 5;
export const DISK_R = 43.7;
export const RIM_R = 38;
const LET = 'ABCDEFGHI';
const D2R = Math.PI / 180;
const SUN_R = 26.7;
export const SUN_ANG = 117 * D2R;
const sHat = [Math.cos(SUN_ANG), Math.sin(SUN_ANG)];
const e0 = [-sHat[0], -sHat[1]];
const e90 = [Math.cos(27 * D2R), Math.sin(27 * D2R)];
export const SUN: Vec3 = [SUN_R * sHat[0], SUN_R * sHat[1], 0.066];
export const MAP_ROT = SUN_ANG - Math.atan2(164, 94);
export const PPK = 189 / 26.7;

const rot = (x: number, y: number, a: number): [number, number] => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** The eight octants, with the Sector Grid artifact's colors. N, E, S, W sit above the plane; the Greek four sit below them. */
export const OCTS: { key: string; sx: number; sy: number; sz: number; color: string }[] = [
    { key: 'N', sx: -1, sy: 1, sz: 1, color: '#e8584f' },
    { key: 'E', sx: 1, sy: 1, sz: 1, color: '#4f8ff0' },
    { key: 'S', sx: 1, sy: -1, sz: 1, color: '#e9c24a' },
    { key: 'W', sx: -1, sy: -1, sz: 1, color: '#45c27a' },
    { key: 'Alpha', sx: -1, sy: 1, sz: -1, color: '#7fd3e8' },
    { key: 'Beta', sx: 1, sy: 1, sz: -1, color: '#9b7cf0' },
    { key: 'Gamma', sx: 1, sy: -1, sz: -1, color: '#f08a3c' },
    { key: 'Omega', sx: -1, sy: -1, sz: -1, color: '#e060c8' },
];
const OCT_NAMES: Record<string, string> = Object.fromEntries(OCTS.map((o) => [`${o.sx},${o.sy},${o.sz}`, o.key]));

/** Direction of Andromeda in the plane (galactic longitude 121.2). */
export const ANDROMEDA_DIR: [number, number] = (() => {
    const cl = Math.cos(121.2 * D2R);
    const sl = Math.sin(121.2 * D2R);
    const x = cl * e0[0] + sl * e90[0];
    const y = cl * e0[1] + sl * e90[1];
    const n = Math.hypot(x, y);
    return [x / n, y / n];
})();

/**
 * Outer Rim rule from the Sector Grid artifact: a sector (column i, row j, any
 * octant) is Outer Rim when it holds some of the disk and its center is at
 * least RIM_R from Sag A.
 */
export const rimCell = (i: number, j: number) => Math.hypot(i * S, j * S) < DISK_R && Math.hypot(i * S + S / 2, j * S + S / 2) >= RIM_R;
export const RIM_CELLS: [number, number][] = [];
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (rimCell(i, j)) RIM_CELLS.push([i, j]);

export function sectorOf(p: Vec3): string {
    const [x, y, z] = p;
    const oct = OCT_NAMES[`${x >= 0 ? 1 : -1},${y >= 0 ? 1 : -1},${z >= 0 ? 1 : -1}`];
    const i = Math.min(N - 1, Math.floor(Math.abs(x) / S));
    const j = Math.min(N - 1, Math.floor(Math.abs(y) / S));
    return `Sector ${LET[j]}-${i + 1}, ${oct}`;
}

export function fullAddress(p: Vec3): string {
    const ax = Math.abs(p[0]);
    const ay = Math.abs(p[1]);
    const az = Math.abs(p[2]);
    const i = Math.min(N - 1, Math.floor(ax / S));
    const j = Math.min(N - 1, Math.floor(ay / S));
    const f = (v: number) => v.toFixed(3);
    const extra = az > H ? ` + ${Math.round((az - H) * 1000)}` : '';
    return `${f((ax - (i * S + S / 2)) * 1000)}, ${f((ay - (j * S + S / 2)) * 1000)}, ${f((Math.min(az, H) - H / 2) * 1000)}, ${sectorOf(p)}${extra}`;
}

// ---------- Regions ----------
export const REGIONS: Record<RegionKey, { name: string; short: string; color: string }> = {
    gu: { name: 'Galactic Union space', short: 'GU space', color: '#c48a4e' },
    ade: { name: 'ADE space', short: 'ADE space', color: '#e0506c' },
    lr: { name: 'Llamanian Republic space', short: 'LR space', color: '#66d6b8' },
    rim: { name: 'the Outer Rim', short: 'Outer Rim', color: '#f0b44c' },
};

const TERR_RGB: [RegionKey, number, number, number][] = [
    ['gu', 177, 118, 61],
    ['ade', 195, 46, 71],
    ['lr', 102, 211, 185],
];
const TW = 800;
const TH = 600;
let terrPixels: Uint8ClampedArray | null = null;
/** 0 = none, else index + 1 into TERR_RGB. Stray gaps inside a territory are filled from neighbours. */
let terrMap: Uint8Array | null = null;
const terrCells: Record<string, number[]> = { gu: [], ade: [], lr: [] };

/** Reads the artifact's territory image so regions can be tested and sampled. */
export function loadTerritories(): Promise<void> {
    if (terrPixels) return Promise.resolve();
    return new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
            const c = document.createElement('canvas');
            c.width = TW;
            c.height = TH;
            const g = c.getContext('2d')!;
            g.drawImage(img, 0, 0, TW, TH);
            terrPixels = g.getImageData(0, 0, TW, TH).data;
            const solid = new Uint8Array(TW * TH);
            for (let k = 0; k < TW * TH; k++) solid[k] = classifyPixel(k);
            terrMap = solid.slice();
            for (let k = 0; k < TW * TH; k++) {
                if (solid[k] || terrPixels[k * 4 + 3] === 0) continue;
                const x = k % TW;
                const y = Math.floor(k / TW);
                for (let dy = -3; dy <= 3 && !terrMap[k]; dy++)
                    for (let dx = -3; dx <= 3; dx++) {
                        const n = solid[(y + dy) * TW + x + dx];
                        if (n) {
                            terrMap[k] = n;
                            break;
                        }
                    }
            }
            for (let k = 0; k < TW * TH; k++) if (terrMap[k]) terrCells[TERR_RGB[terrMap[k] - 1][0]].push(k);
            resolve();
        };
        img.onerror = () => resolve();
        img.src = '/galaxy/territories.png';
    });
}

function classifyPixel(k: number): number {
    if (!terrPixels || terrPixels[k * 4 + 3] < 40) return 0;
    let best = 0;
    let bestD = 60 * 60 * 3;
    TERR_RGB.forEach(([, r, g, b], i) => {
        const d = (terrPixels![k * 4] - r) ** 2 + (terrPixels![k * 4 + 1] - g) ** 2 + (terrPixels![k * 4 + 2] - b) ** 2;
        if (d < bestD) {
            bestD = d;
            best = i + 1;
        }
    });
    return best;
}

const classify = (k: number): RegionKey | null => (terrMap && terrMap[k] ? TERR_RGB[terrMap[k] - 1][0] : null);

// The territory plane: 800/PPK x 600/PPK klyr, offset, inside a group rotated by MAP_ROT.
const PLANE = { cx: (400 - 336) / PPK, cy: -(300 - 356) / PPK, w: 800 / PPK, h: 600 / PPK };

export function regionAt(p: Vec3): RegionKey | null {
    const [lx, ly] = rot(p[0], p[1], -MAP_ROT);
    const u = (lx - PLANE.cx) / PLANE.w + 0.5;
    const v = 0.5 - (ly - PLANE.cy) / PLANE.h;
    if (u >= 0 && u < 1 && v >= 0 && v < 1) {
        const key = classify(Math.floor(v * TH) * TW + Math.floor(u * TW));
        if (key) return key;
    }
    const i = Math.floor(Math.abs(p[0]) / S);
    const j = Math.floor(Math.abs(p[1]) / S);
    return i < N && j < N && rimCell(i, j) ? 'rim' : null;
}

/** How far off the plane a place picked on the flat map tends to sit, in klyr: about the thin disk's scale height, more in the bulge. */
const DISK_THICK = 0.8;
const BULGE_THICK = 1.6;
const BULGE_R = 6;

/**
 * A height off the galactic plane for a spot picked in two dimensions (the map is placed on from above, so nobody
 * chooses one): bell-shaped round the plane, never past half a sector's height. Sol's own, for scale, is +0.066.
 */
export function randomHeight(x: number, y: number): number {
    const bell = (Math.random() + Math.random() + Math.random() - 1.5) * 2;
    const z = bell * (Math.hypot(x, y) < BULGE_R ? BULGE_THICK : DISK_THICK);
    return Math.round(Math.max(-H / 2, Math.min(H / 2, z)) * 1000) / 1000;
}

/** A spot clicked on the flat map, given a height. */
export function lifted(p: Vec3): Vec3 {
    return [p[0], p[1], randomHeight(p[0], p[1])];
}

export function randomPointIn(region: RegionKey): Vec3 {
    if (region === 'rim' || !terrCells[region].length) {
        for (let tries = 0; tries < 200; tries++) {
            const [i, j] = RIM_CELLS[Math.floor(Math.random() * RIM_CELLS.length)];
            const p: Vec3 = [(Math.random() < 0.5 ? -1 : 1) * (i + Math.random()) * S, (Math.random() < 0.5 ? -1 : 1) * (j + Math.random()) * S, 0];
            if (Math.hypot(p[0], p[1]) < DISK_R - 0.5 && (region !== 'rim' || regionAt(p) === 'rim')) return lifted(p);
        }
        return lifted([0, RIM_R + 2, 0]);
    }
    const cells = terrCells[region];
    for (let tries = 0; tries < 40; tries++) {
        const k = cells[Math.floor(Math.random() * cells.length)];
        const u = ((k % TW) + Math.random()) / TW;
        const v = (Math.floor(k / TW) + Math.random()) / TH;
        const [x, y] = rot((u - 0.5) * PLANE.w + PLANE.cx, (0.5 - v) * PLANE.h + PLANE.cy, MAP_ROT);
        if (Math.hypot(x, y) < DISK_R) return lifted([x, y, 0]);
    }
    return [0, 0, 0];
}

/**
 * The region a place is in: `short` (GU space) where room is tight, `full` (Galactic Union space, Outer Rim) as a
 * value of its own, `phrase` (Galactic Union space, the Outer Rim) inside a sentence.
 */
export function regionLabel(place: Place, form: 'short' | 'full' | 'phrase' = 'short'): string {
    const key = place.precision === 'region' && place.regionHint ? place.regionHint : regionAt(place.pos);
    if (!key) return form === 'phrase' ? 'unclaimed space' : 'Unclaimed space';
    if (form === 'short') return REGIONS[key].short;
    return form === 'full' ? REGIONS[key].name.replace(/^the /, '') : REGIONS[key].name;
}

// ---------- "Numbers nobody knows": reference scales ----------
export interface Ref {
    key: string;
    label: string;
    value: number;
    /** On a crowded scale its name is the first to go (the tick stays): the Roche limit, a term members do not care about. */
    minor?: boolean;
}

/**
 * A value near `value` but not on it. Without this nearly every new body would get one of the few sizes and orbits the
 * reference buttons and the defaults give. It moves on the log scale the scales are drawn on, a random 20% to 60% of
 * the way to where another reference would be the nearest one (and never more than half a factor of e), so a body
 * made "like Earth" still reads as like Earth. On a scale with no references it moves by up to a third either way.
 * Kept inside `within` (the scale's range, or the neighbours an orbit must stay between), to 3 significant figures.
 */
export function vary(value: number, refs: Ref[], within: [number, number], rnd: () => number = Math.random): number {
    const ln = Math.log(Math.max(within[0], Math.min(within[1], value)));
    const at = refs.map((r) => Math.log(r.value)).sort((a, b) => a - b);
    let room: [number, number];
    if (at.length === 0) room = [0.3, 0.3];
    else {
        // The cell of the reference nearest the value: halfway (on the log scale) to the next reference each side, an
        // end reference mirroring its one neighbour, a lone reference reaching half a factor of e
        const i = at.reduce((best, a, k) => (Math.abs(a - ln) < Math.abs(at[best] - ln) ? k : best), 0);
        const below = i > 0 ? (at[i] - at[i - 1]) / 2 : i + 1 < at.length ? (at[i + 1] - at[i]) / 2 : 0.5;
        const above = i + 1 < at.length ? (at[i + 1] - at[i]) / 2 : below;
        room = [Math.max(0, ln - (at[i] - below)), Math.max(0, at[i] + above - ln)];
    }
    // Inside `within`, kept a little off its edges so the result never lands on a neighbour's orbit
    const lo = Math.log(within[0]);
    const hi = Math.log(within[1]);
    room = [Math.min(room[0], (ln - lo) * 0.9), Math.min(room[1], (hi - ln) * 0.9)].map((r) => Math.max(0, Math.min(0.5, r))) as [number, number];
    // Up or down at random, unless one side has (next to) no room
    const up = room[0] < 0.02 ? true : room[1] < 0.02 ? false : rnd() < 0.5;
    const by = (up ? room[1] : -room[0]) * (0.2 + 0.4 * rnd());
    return Number(Math.exp(ln + by).toPrecision(3));
}

/** Radius references, km. */
export const SIZE_REFS: Ref[] = [
    { key: 'ceres', label: 'Ceres', value: 473 },
    { key: 'moon', label: 'the Moon', value: 1737 },
    { key: 'mars', label: 'Mars', value: 3390 },
    { key: 'earth', label: 'Earth', value: 6371 },
    { key: 'neptune', label: 'Neptune', value: 24622 },
    { key: 'jupiter', label: 'Jupiter', value: 69911 },
];
export const SIZE_RANGE: [number, number] = [200, 140000];

/** Planet orbit references, AU. */
export const ORBIT_REFS: Ref[] = [
    { key: 'mercury', label: 'Mercury', value: 0.39 },
    { key: 'earth', label: 'Earth', value: 1 },
    { key: 'jupiter', label: 'Jupiter', value: 5.2 },
    { key: 'neptune', label: 'Neptune', value: 30 },
];
export const ORBIT_RANGE: [number, number] = [0.05, 80];

/** Moon and station orbit references, km from the parent. */
export const MOON_ORBIT_REFS: Ref[] = [
    { key: 'iss', label: 'low orbit', value: 7000 },
    { key: 'geo', label: 'geostationary', value: 42000 },
    { key: 'luna', label: 'the Moon', value: 384400 },
    { key: 'titan', label: 'Titan', value: 1222000 },
];
export const MOON_ORBIT_RANGE: [number, number] = [5000, 4000000];

/** How far apart a pair of stars may be, AU, against known pairs. */
export const PAIR_STAR_REFS: Ref[] = [
    { key: 'close', label: 'a close pair', value: 0.05 },
    { key: 'mercury', label: "Mercury's orbit", value: 0.39 },
    { key: 'earth', label: "Earth's orbit", value: 1 },
    { key: 'alphacen', label: 'Alpha Centauri A and B', value: 23 },
];
export const PAIR_STAR_RANGE: [number, number] = [0.01, 1000];
/** How far apart a pair of planets may be, km. */
export const PAIR_PLANET_REFS: Ref[] = [
    { key: 'pluto', label: 'Pluto and Charon', value: 19600 },
    { key: 'luna', label: 'Earth and the Moon', value: 384400 },
];
export const PAIR_PLANET_RANGE: [number, number] = [2000, 5000000];

/** What a belt or ring may be made of (keys of COMPOSITIONS). */
export const BELT_TYPES = ['rocky', 'ice'];
/** Belt widths round a star, AU. */
export const BELT_WIDTH_REFS: Ref[] = [
    { key: 'asteroid', label: 'the asteroid belt', value: 1 },
    { key: 'kuiper', label: 'the Kuiper belt', value: 20 },
];
export const BELT_WIDTH_RANGE: [number, number] = [0.01, 60];
/** Ring widths round a planet or moon, km. */
export const RING_WIDTH_REFS: Ref[] = [
    { key: 'thin', label: 'a thin ring', value: 500 },
    { key: 'saturn', label: "Saturn's rings", value: 66000 },
];
export const RING_WIDTH_RANGE: [number, number] = [10, 1000000];

/** How near and how far a ring's middle may be from the planet or moon it circles, km. */
export function ringRange(primary: { radiusKm: number }): [number, number] {
    const lo = Math.ceil(primary.radiusKm * 1.05);
    return [lo, Math.max(MOON_ORBIT_RANGE[1], lo * 100)];
}

/** The widest a belt may be at this orbit: its inner edge stays clear of what it circles (`primaryRadius` in the orbit's unit; 0 for a star, whose belts are measured in AU). */
export const beltWidthMax = (orbit: number, primaryRadius = 0) => Math.max(0, 2 * (orbit - primaryRadius * 1.02) * 0.98);

/** A belt to start a new one from: an asteroid belt round a star, an icy ring round anything else. */
export function beltDraft(primary: { kind: BodyKind; radiusKm: number } | undefined): { type: string; radiusKm: number; orbit: number; width: number } {
    if (!primary || primary.kind === 'star') return { type: 'rocky', radiusKm: 0, orbit: 2.7, width: 1 };
    return { type: 'ice', radiusKm: 0, orbit: Math.round(primary.radiusKm * 1.8), width: Math.round(primary.radiusKm * 1.1) };
}

export const STAR_TYPES: Record<string, { label: string; color: string; lum: number; mass: number; px: number }> = {
    red_dwarf: { label: 'Red dwarf', color: '#ff7a5c', lum: 0.02, mass: 0.3, px: 16 },
    orange: { label: 'Orange dwarf', color: '#ffb36b', lum: 0.3, mass: 0.75, px: 20 },
    sunlike: { label: 'Sun-like', color: '#ffe9a8', lum: 1, mass: 1, px: 24 },
    white: { label: 'White star', color: '#f4f6ff', lum: 8, mass: 1.8, px: 28 },
    blue_giant: { label: 'Blue giant', color: '#9cc0ff', lum: 5000, mass: 15, px: 38 },
    red_giant: { label: 'Red giant', color: '#ff5a3c', lum: 400, mass: 1.2, px: 44 },
    neutron: { label: 'Neutron star', color: '#cfe8ff', lum: 0.5, mass: 1.5, px: 9 },
    black_hole: { label: 'Black hole', color: '#17131f', lum: 0, mass: 10, px: 20 },
};

/**
 * The main-sequence types, lightest first, each with the least mass (Suns) it starts at.
 * A star of one of these is reclassified from a mass typed in, and its light follows its
 * mass. A red giant, neutron star or black hole keeps its type: only the mass moves.
 */
const MAIN_SEQUENCE: [type: string, from: number][] = [['red_dwarf', 0], ['orange', 0.5], ['sunlike', 0.85], ['white', 1.4], ['blue_giant', 3]];
export const isMainSequence = (type: string) => MAIN_SEQUENCE.some(([t]) => t === type);
/** The main-sequence type a star of this mass (Suns) is. */
export const mainSequenceType = (mass: number) => MAIN_SEQUENCE.filter(([, from]) => mass >= from).pop()![0];
/** Suns: the mass a member set, else the type's usual. */
export const starMass = (type: string, massSun?: number | null) => massSun ?? STAR_TYPES[type]?.mass ?? 1;
/** Suns' worth of light. A main-sequence star with a mass set shines as that mass does (about M^3.5); otherwise the type's usual. */
export const starLum = (type: string, massSun?: number | null) => (massSun != null && isMainSequence(type) ? massSun ** 3.5 : (STAR_TYPES[type]?.lum ?? 1));
/**
 * How big a star is drawn, before the diagram's own scaling. A black hole with a mass set
 * grows with it in log steps (its horizon is in proportion to its mass, which runs over
 * twenty orders of magnitude): 8 px per tenfold from the usual 10 Suns at 20 px, between
 * 6 px (a tiny one) and 100 px, which the heaviest mass allowed (1e11 Suns) reaches.
 * Sagittarius A's 4.3 million Suns is about 65.
 */
export function starDrawPx(b: { type: string; massSun?: number | null }): number {
    const px = STAR_TYPES[b.type]?.px ?? 24;
    if (b.type !== 'black_hole' || b.massSun == null) return px;
    return Math.max(6, Math.min(100, px + 8 * Math.log10(b.massSun / STAR_TYPES.black_hole.mass)));
}
/**
 * Whether the diagram draws a black hole with an accretion disk (`AccretionDisk.tsx`; worked out
 * here, never stored): one with a star to steal gas from (`feederOf`: an X-ray binary), or a
 * supermassive one (SUPERMASSIVE_SUNS and up), which its galaxy keeps feeding. A small black hole
 * alone has none.
 */
export const SUPERMASSIVE_SUNS = 1e5;
export function hasDisk(bodies: Body[], b: Body): boolean {
    if (b.kind !== 'star' || b.type !== 'black_hole') return false;
    return starMass(b.type, b.massSun) >= SUPERMASSIVE_SUNS || !!feederOf(bodies, b);
}
/**
 * The star a black hole feeds on, if any: the nearest shining one. Its pair partner (inside a
 * pair of pairs, the nearest star of the other pair), else the nearest star going round it, else
 * the star it goes round. Only the nearest feeds: in a real system only a star close enough to
 * spill gas does, and the others just orbit. The disk's outer edge takes this star's color 
 * and the diagram draws the stream of gas from it.
 */
export function feederOf(bodies: Body[], b: Body): Body | undefined {
    if (b.kind !== 'star' || b.type !== 'black_hole') return undefined;
    const nearest = (ks: Body[]) => ks.filter((k) => k.kind === 'star' && k.type !== 'black_hole').sort((x, y) => x.orbit - y.orbit)[0];
    const parent = bodies.find((p) => p.id === b.parentId);
    if (parent?.kind === 'barycenter') {
        const others = componentsOf(bodies, parent).filter((k) => k.id !== b.id);
        const partner = nearest(others) ?? nearest(others.flatMap((k) => componentsOf(bodies, k)));
        if (partner) return partner;
    }
    return nearest(bodies.filter((k) => k.parentId === b.id)) ?? nearest(parent ? [parent] : []);
}
/** How far a disk reaches, in the hole's drawn radii (the layout makes room for it). */
export const DISK_REACH = 3;
/** What a mass typed in may be, in Suns: black holes anything, down to a tiny one. */
export const starMassBounds = (type: string): [number, number] => (type === 'black_hole' ? [1e-9, 1e11] : [0.01, 1000]);

export const COMPOSITIONS: Record<string, { label: string; color: string; density: number }> = {
    rocky: { label: 'Rocky', color: '#b98a64', density: 1 },
    ocean: { label: 'Ocean', color: '#3f8fd6', density: 0.9 },
    gaia: { label: 'Gaia', color: '#3fa0a8', density: 1 },
    forest: { label: 'Forest', color: '#4f9a3c', density: 1 },
    desert: { label: 'Desert', color: '#d9a954', density: 1 },
    ice: { label: 'Ice', color: '#bfe3f2', density: 0.35 },
    hell: { label: 'Hell', color: '#d4531c', density: 1.1 },
    gas: { label: 'Gas giant', color: '#d8a878', density: 0.24 },
    // A station's hull, or a planet or moon built over (a shell): stations never show a mass, so it weighs as rock
    artificial: { label: 'Artificial', color: '#9aa3b8', density: 1 },
};

/**
 * The closest a moon can orbit, in km from its planet's centre, before tides pull it
 * apart: the Roche limit for a solid body, 1.26 R (planet density / moon density)^(1/3).
 * Densities are the rough ones of COMPOSITIONS, so this is a floor, not a measurement.
 */
export function rocheKm(planet: { radiusKm: number; type: string }, moonType: string): number {
    const ratio = (COMPOSITIONS[planet.type]?.density ?? 1) / (COMPOSITIONS[moonType]?.density ?? 1);
    return 1.26 * planet.radiusKm * Math.cbrt(ratio);
}

/**
 * How near and how far a moon or station may orbit this planet, km. A moon stays
 * outside its Roche limit; a station is held together by its hull, so it only has to
 * clear the surface. With no planet known, the plain reference range.
 */
export function satelliteRange(kind: BodyKind, planet: { radiusKm: number; type: string } | undefined, type: string): [number, number] {
    if (!planet) return MOON_ORBIT_RANGE;
    const lo = Math.ceil(kind === 'moon' ? rocheKm(planet, type) : planet.radiusKm * 1.03);
    return [lo, Math.max(MOON_ORBIT_RANGE[1], lo * 100)];
}

/** The system's primary: its star, or the barycenter of its pair of stars. */
export const primaryOf = (place: Place) => place.bodies.find((b) => b.parentId === null);

/** The star that stands for the system (its marker's color, its header): the primary, or the heaviest star of the primary pair. */
/** What a place is called: its name, or for a system whose star has none, "Lakos's system" after its first named planet. */
export function placeTitle(place: Place): string {
    const planet = place.bodies.find((b) => b.kind === 'planet' && !b.unnamed);
    return place.placeholder && planet ? `${planet.name}'s system` : place.name;
}

export function starOf(place: Place): Body | undefined {
    let b = primaryOf(place);
    while (b?.kind === 'barycenter') b = componentsOf(place.bodies, b).sort(byMass(place.bodies))[0];
    return b;
}

/** Whether the place or anything in it has a wiki page (the map draws a system without one smaller). */
export function onWiki(place: Place): boolean {
    return !!place.wiki || place.bodies.some((b) => b.wiki);
}

/** Whether an episode went there: a travelogue tag on the place itself or on any of its bodies. */
export function visited(place: Place): boolean {
    return place.travelogue.length > 0 || place.bodies.some((b) => b.travelogue.length > 0);
}

/** What lights and holds a body's orbit: a star, or both stars of a pair. */
export interface Host {
    lum: number;
    mass: number;
    hole: boolean;
}

/** The star or pair of stars a body circles, itself if it is one (a moon: its planet's). */
export function hostOf(bodies: Body[], body: Body | undefined): Host | null {
    for (let b = body; b; b = bodies.find((p) => p.id === b!.parentId)) {
        if (isStarry(b)) {
            const lum = lumOf(bodies, b);
            return { lum, mass: massOf(bodies, b), hole: lum === 0 };
        }
    }
    return null;
}

/** How far from its star (AU) a body is, through whatever it orbits (a moon: its planet's distance; one of a pair of planets: the pair's). */
export function orbitAU(bodies: Body[], body: Body): number {
    let b: Body | undefined = body;
    while (b) {
        const parent = bodies.find((p) => p.id === b!.parentId);
        if (!parent || isStarry(parent)) return b.orbit;
        b = parent;
    }
    return 0;
}

export const toT = (v: number, [lo, hi]: [number, number]) => Math.log(v / lo) / Math.log(hi / lo);
export const fromT = (t: number, [lo, hi]: [number, number]) => lo * Math.pow(hi / lo, t);

function nearestRef(v: number, refs: Ref[]): { ref: Ref; ratio: number } {
    let best = refs[0];
    for (const r of refs) if (Math.abs(Math.log(v / r.value)) < Math.abs(Math.log(v / best.value))) best = r;
    return { ref: best, ratio: v / best.value };
}

const times = (ratio: number) => (ratio >= 0.85 && ratio <= 1.18 ? 'about the size of' : ratio > 1 ? `${ratio.toFixed(1)} times the size of` : `${Math.round(ratio * 100)}% the size of`);

export function describeSize(km: number): string {
    const { ref, ratio } = nearestRef(km, SIZE_REFS);
    return `${times(ratio)} ${ref.label}`;
}

export type Zone = 'scorching' | 'hot' | 'temperate' | 'cold' | 'frozen';
export const ZONES: { key: Zone; label: string; color: string; factor: number }[] = [
    { key: 'scorching', label: 'Scorching', color: '#ff6b4a', factor: 0.3 },
    { key: 'hot', label: 'Hot', color: '#ffb056', factor: 0.7 },
    { key: 'temperate', label: 'Temperate', color: '#6fd18a', factor: 1.1 },
    { key: 'cold', label: 'Cold', color: '#74b7f2', factor: 3 },
    { key: 'frozen', label: 'Frozen', color: '#b9c6e8', factor: 15 },
];

/** A star's type as a Host. */
const hostFrom = (h: string | Host): Host => (typeof h === 'string' ? starHost(h) : h);
/** A star of this type (and mass, if set) as a Host. */
export const starHost = (type: string, massSun?: number | null): Host => ({ lum: starLum(type, massSun), mass: starMass(type, massSun), hole: type === 'black_hole' });

/** Distance (AU) at which a planet gets Earth's sunlight from this star (a type) or Host. */
export const habAU = (host: string | Host) => Math.sqrt(Math.max(hostFrom(host).lum, 0.0005));

export function zoneOf(au: number, host: string | Host): (typeof ZONES)[number] {
    const rel = au / habAU(host);
    if (rel < 0.5) return ZONES[0];
    if (rel < 0.9) return ZONES[1];
    if (rel < 1.6) return ZONES[2];
    if (rel < 6) return ZONES[3];
    return ZONES[4];
}

export function yearDays(au: number, host: string | Host): number {
    return 365.25 * Math.sqrt(au ** 3 / Math.max(hostFrom(host).mass, 0.01));
}

export function gravityG(body: Body): number {
    return (body.radiusKm / 6371) * (COMPOSITIONS[body.type]?.density ?? 1);
}

/** Mass in Earth masses, from size and what it is made of. */
export function massEarths(body: Body): number {
    return (COMPOSITIONS[body.type]?.density ?? 1) * (body.radiusKm / 6371) ** 3;
}

/** A rough 0 to 100 "could people live here" score. Moons take their planet's orbit. */
export function habitability(place: Place, body: Body): number | null {
    const host = hostOf(place.bodies, body);
    if (!host || host.hole || body.kind === 'star' || body.kind === 'belt' || body.kind === 'barycenter') return null;
    const zone = zoneOf(orbitAU(place.bodies, body), host).key;
    const zoneScore = zone === 'temperate' ? 1 : zone === 'hot' || zone === 'cold' ? 0.45 : 0.05;
    const g = gravityG(body);
    const gravScore = body.kind === 'station' ? 1 : g >= 0.5 && g <= 1.5 ? 1 : g < 0.5 ? Math.max(0.15, g / 0.5) : Math.max(0.1, 1.5 / g);
    const comp: Record<string, number> = { gaia: 1, ocean: 1, forest: 0.95, rocky: 0.8, desert: 0.7, ice: 0.4, hell: 0.05, gas: 0, artificial: 0.75 };
    return Math.round(100 * zoneScore * gravScore * (comp[body.type] ?? 0.5));
}

export const fmtNum = (v: number) => (v > 0 && v < 0.01 ? v.toPrecision(1) : v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(1) : v.toFixed(2));

export function bodyColor(b: Body): string {
    // A Gaia world's own color is its land's (`landColor`); its seas keep the type's
    if (b.color && b.type !== 'gaia') return b.color;
    if (b.kind === 'star') return STAR_TYPES[b.type]?.color ?? '#ffe9a8';
    return COMPOSITIONS[b.type]?.color ?? '#9aa3b8';
}

/** A Gaia world's land: the body's own color when it has one, else green. */
export const landColor = (b: Body) => b.color ?? 'rgba(92, 168, 74, 0.9)';
