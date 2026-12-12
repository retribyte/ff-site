// Most systems are named only for their planets ("Gelfi" for Gelfi-2), so a system yields to
// the bodies in it unless it is notable itself.

import { COMPOSITIONS, LANDMARK_CATEGORIES, REGIONS, STAR_TYPES, placeTitle, regionAt, starOf } from './data';
import type { Body, Place, RegionKey } from './data';

export interface Hit {
    p: Place;
    body: Body | null;
    label: string;
    /** e.g. "Rocky planet in Gelfi" */
    sub: string;
}

/** Lowercase without accents, so "domoleain" finds "Domoleáin". */
export function fold(text: string): string {
    return text.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase();
}

/** Where `q` sits in `text`, in `text`'s own indices: folding can change the length. */
export function findFolded(text: string, q: string): [number, number] | null {
    const want = fold(q);
    let folded = '';
    const from: number[] = [];
    const to: number[] = [];
    let i = 0;
    for (const char of text) {
        const f = fold(char);
        // A bare accent belongs to the letter before it
        if (!f && to.length) to[to.length - 1] = i + char.length;
        for (let k = 0; k < f.length; k++) {
            from.push(i);
            to.push(i + char.length);
        }
        folded += f;
        i += char.length;
    }
    const at = want ? folded.indexOf(want) : -1;
    return at < 0 ? null : [from[at], to[at + want.length - 1]];
}

/** Whole > prefix > word start > anywhere > 0. */
export function matchScore(text: string, query: string): number {
    const t = fold(text);
    const q = fold(query);
    if (!q || !t.includes(q)) return 0;
    if (t === q) return 100;
    if (t.startsWith(q)) return 70;
    if (t.split(/[\s\-'’(]+/).some((word) => word.startsWith(q))) return 50;
    return 25;
}

// Systems last: they mostly stand for their planets
const KIND_ORDER = ['planet', 'landmark', 'moon', 'station', 'star', 'belt', 'barycenter', 'system'];
const kindOf = (h: Hit) => (h.body ? h.body.kind : h.p.kind === 'system' ? 'system' : 'landmark');

const notable = (of: Place | Body) => !!of.wiki || of.travelogue.length > 0;

export function byNotability(a: Hit, b: Hit): number {
    const x = a.body ?? a.p;
    const y = b.body ?? b.p;
    const named = (h: Hit) => (h.body ? !h.body.unnamed : !h.p.placeholder);
    return (
        Number(!!y.wiki) - Number(!!x.wiki) ||
        Number(y.travelogue.length > 0) - Number(x.travelogue.length > 0) ||
        (y.wiki?.links ?? 0) - (x.wiki?.links ?? 0) ||
        y.travelogue.length - x.travelogue.length ||
        Number(named(b)) - Number(named(a)) ||
        Number(!!y.note) - Number(!!x.note) ||
        KIND_ORDER.indexOf(kindOf(a)) - KIND_ORDER.indexOf(kindOf(b))
    );
}

const FEATURED_KINDS = new Set(['planet', 'moon', 'station']);

/** None when the system outranks all its bodies; it then keeps its star. */
export function featuredBody(p: Place): Body | null {
    if (p.kind !== 'system') return null;
    const hit = (body: Body | null): Hit => ({ p, body, label: '', sub: '' });
    const best = p.bodies
        .filter((b) => FEATURED_KINDS.has(b.kind))
        .map(hit)
        .sort((a, b) => byNotability(a, b) || a.body!.num - b.body!.num || a.body!.id - b.body!.id)[0];
    if (!best || byNotability(hit(null), best) < 0) return null;
    return best.body;
}

export function bodyWhat(b: Body): string {
    const comp = COMPOSITIONS[b.type]?.label;
    if (b.kind === 'planet') return b.type === 'gas' ? 'Gas giant' : comp ? `${comp} planet` : 'Planet';
    if (b.kind === 'moon') return comp && b.type !== 'gas' ? `${comp} moon` : 'Moon';
    if (b.kind === 'station') return 'Station';
    if (b.kind === 'belt') return b.ring ? 'Ring' : b.type === 'ice' ? 'Ice belt' : 'Asteroid belt';
    if (b.kind === 'barycenter') return b.type === 'stars' ? 'Pair of stars' : 'Pair of planets';
    return 'Star';
}

/** "Earth", "Earth and Venus", "Earth, Venus and 2 more". */
function nameList(names: string[]): string {
    if (names.length <= 2) return names.join(' and ');
    return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

export function placeWhat(p: Place): string {
    if (p.kind === 'landmark') return LANDMARK_CATEGORIES[p.category ?? ''] ?? 'Landmark';
    const star = starOf(p);
    const type = star?.type === 'black_hole' ? 'Black hole' : star ? `${STAR_TYPES[star.type]?.label ?? 'Unknown'} star` : 'System';
    const written = p.bodies.filter((b) => b.kind !== 'star' && !b.unnamed && b.wiki).sort((a, b) => (b.wiki?.links ?? 0) - (a.wiki?.links ?? 0));
    if (written.length) return `${type} of ${nameList(written.map((b) => b.name))}`;
    const planets = p.bodies.filter((b) => b.kind === 'planet').length;
    return planets ? `${type}, ${planets} planet${planets === 1 ? '' : 's'}` : type;
}

/** "in GU space", "in the Outer Rim", "in unclaimed space". */
function inRegion(p: Place): string {
    const key = p.precision === 'region' && p.regionHint ? p.regionHint : regionAt(p.pos);
    return key ? `in ${key === 'rim' ? 'the Outer Rim' : REGIONS[key].short}` : 'in unclaimed space';
}

const bodyHit = (p: Place, b: Body): Hit => ({ p, body: b, label: b.kind === 'barycenter' && b.unnamed ? b.gu : b.name, sub: `${bodyWhat(b)} in ${placeTitle(p)}` });

// Typed search: what people come looking for counts above the systems
const KIND_WEIGHT: Record<string, number> = { planet: 12, moon: 10, landmark: 12, station: 8, star: 6, belt: 4, barycenter: 2, system: 0 };
/** Points for being worth finding: a wiki article, episodes tagged on it, a description. */
const notability = (of: Place | Body) => (of.wiki ? 15 : 0) + (of.travelogue.length > 0 ? 10 : 0) + (of.note ? 3 : 0);

/** Designations are matched only when the query looks like one (digit or hyphen), so "sol" doesn't list every planet of Sol. */
export function searchHits(places: Place[], query: string): Hit[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const designationLike = /[\d-]/.test(q);
    const found: { hit: Hit; score: number }[] = [];
    for (const p of places) {
        const bodies: { hit: Hit; score: number }[] = [];
        const title = placeTitle(p);
        for (const b of p.bodies) {
            // The system stands for a star that shares its name
            if (b.kind === 'star' && (b.unnamed || fold(b.name) === fold(title))) continue;
            const hit = bodyHit(p, b);
            const match = Math.max(matchScore(hit.label, q), !b.unnamed && designationLike && b.gu ? matchScore(b.gu, q) - 10 : 0);
            if (match > 0) bodies.push({ hit, score: match + (KIND_WEIGHT[b.kind] ?? 0) + notability(b) });
        }
        const match = matchScore(title, q);
        if (match > 0 && (bodies.every(({ hit }) => hit.body?.kind === 'star') || notable(p))) {
            found.push({ hit: { p, body: null, label: title, sub: `${placeWhat(p)}, ${inRegion(p)}` }, score: match + KIND_WEIGHT[p.kind === 'system' ? 'system' : 'landmark'] + notability(p) });
        }
        found.push(...bodies);
    }
    const links = (h: Hit) => (h.body ?? h.p).wiki?.links ?? 0;
    return found.sort((a, b) => b.score - a.score || links(b.hit) - links(a.hit) || a.hit.label.localeCompare(b.hit.label)).map((f) => f.hit);
}

export function regionHits(places: Place[], region: RegionKey): Hit[] {
    const hits: Hit[] = [];
    for (const p of places) {
        if ((p.precision === 'region' ? p.regionHint : regionAt(p.pos)) !== region) continue;
        if (p.kind === 'landmark') {
            hits.push({ p, body: null, label: placeTitle(p), sub: placeWhat(p) });
            continue;
        }
        const bodies = p.bodies.filter((b) => b.kind !== 'star' && (!b.unnamed || notable(b))).map((b) => bodyHit(p, b));
        if (notable(p) || bodies.length === 0) hits.push({ p, body: null, label: placeTitle(p), sub: placeWhat(p) });
        hits.push(...bodies);
    }
    return hits.sort((a, b) => byNotability(a, b) || a.label.localeCompare(b.label));
}
