// The galaxy map's search: what a typed query finds, best first, and what a region
// chip lists, also best first. Pure, so it is tested on its own (search.test.ts).
//
// "Best" is how much the rest of the lore cares about a thing, read from what the map
// has: a wiki article (and how many other articles link to it), episodes tagged on it,
// a name of its own. Most systems are named only for their planets ("Gelfi" for
// Gelfi-2), so a system stands aside for the bodies in it unless it is notable itself.

import { COMPOSITIONS, LANDMARK_CATEGORIES, REGIONS, STAR_TYPES, placeTitle, regionAt, starOf } from './data';
import type { Body, Place, RegionKey } from './data';

/** One search result: a place, or a body inside one. */
export interface Hit {
    p: Place;
    body: Body | null;
    /** The name the row shows. */
    label: string;
    /** The row's second line: what it is, and where ("Rocky planet in Gelfi"). */
    sub: string;
}

/** How well `text` matches the query: the whole of it, its start, the start of a word in it, anywhere in it, or not at all (0). */
export function matchScore(text: string, q: string): number {
    const t = text.toLowerCase();
    if (!q || !t.includes(q)) return 0;
    if (t === q) return 100;
    if (t.startsWith(q)) return 70;
    // A word starts after a space, a hyphen, an apostrophe or a bracket ("Lanus Epsilon", "Sol-3", "the Planet of Chaos")
    if (t.split(/[\s\-'’(]+/).some((word) => word.startsWith(q))) return 50;
    return 25;
}

// Among equally notable things, what people come looking for first; a system last, since it mostly stands for its planets
const KIND_ORDER = ['planet', 'landmark', 'moon', 'station', 'belt', 'barycenter', 'system'];
const kindOf = (h: Hit) => (h.body ? h.body.kind : h.p.kind === 'system' ? 'system' : 'landmark');

/** Whether a place or body is notable on its own: a wiki article or a tagged episode. */
const notable = (of: Place | Body) => !!of.wiki || of.travelogue.length > 0;

/**
 * Orders two hits by how much they are likely to matter, most first: a wiki article, then tagged episodes, then the
 * number of articles linking to it, then the number of episodes, then a name of its own, then a description, then kind.
 */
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

// What may stand for its system on the map: a planet, or a moon or station famous in its own right (Milban, the KYL Trade Center)
const FEATURED_KINDS = new Set(['planet', 'moon', 'station']);

/**
 * The body whose picture and name stand for a system on the map when markers show planets: its most notable planet,
 * moon or station by `byNotability`, the lowest numbered among equals. None for a landmark, a system with no such
 * body, or a system more notable than all of them (its own wiki article over plain planets), which keeps its star.
 */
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

/** What a body is, in a few words: "Rocky planet", "Ice moon", "Gas giant", "Ring". */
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

/**
 * What a place is, in a few words. A system names the bodies in it that have wiki articles, the most linked first
 * ("Sun-like star of Domoleáin", "Black hole of RSJENO base"); with none, how many planets it has. A landmark says
 * its kind.
 */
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
const KIND_WEIGHT: Record<string, number> = { planet: 12, moon: 10, landmark: 12, station: 8, belt: 4, barycenter: 2, system: 0 };
/** Points for being worth finding: a wiki article, episodes tagged on it, a description. */
const notability = (of: Place | Body) => (of.wiki ? 15 : 0) + (of.travelogue.length > 0 ? 10 : 0) + (of.note ? 3 : 0);

/**
 * Everything a typed query finds, best first: how well the name matches, plus its kind and notability, the most
 * linked wiki article first among equals. Bodies are matched by name (an unnamed one's name is its designation), and
 * a named one by its designation too when the query looks like one (has a digit or a hyphen), so "sol" does not list
 * every planet of Sol. A system gives way to a body inside it that matches as well, unless the system is notable.
 */
export function searchHits(places: Place[], query: string): Hit[] {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const designationLike = /[\d-]/.test(q);
    const found: { hit: Hit; score: number }[] = [];
    for (const p of places) {
        const bodies: { hit: Hit; score: number }[] = [];
        for (const b of p.bodies) {
            if (b.kind === 'star') continue;
            const hit = bodyHit(p, b);
            const match = Math.max(matchScore(hit.label, q), !b.unnamed && designationLike && b.gu ? matchScore(b.gu, q) - 10 : 0);
            if (match > 0) bodies.push({ hit, score: match + (KIND_WEIGHT[b.kind] ?? 0) + notability(b) });
        }
        const title = placeTitle(p);
        const match = matchScore(title, q);
        if (match > 0 && (bodies.length === 0 || notable(p))) {
            found.push({ hit: { p, body: null, label: title, sub: `${placeWhat(p)}, ${inRegion(p)}` }, score: match + KIND_WEIGHT[p.kind === 'system' ? 'system' : 'landmark'] + notability(p) });
        }
        found.push(...bodies);
    }
    const links = (h: Hit) => (h.body ?? h.p).wiki?.links ?? 0;
    return found.sort((a, b) => b.score - a.score || links(b.hit) - links(a.hit) || a.hit.label.localeCompare(b.hit.label)).map((f) => f.hit);
}

/**
 * What a region chip lists, best first (`byNotability`): every named body in the region's systems (and every unnamed
 * one that is notable) and every landmark there. A system has a row of its own only when it is notable itself or has nothing named in it; otherwise its
 * bodies stand for it. The chip already says where, so the second line says only what each is and which system.
 */
export function regionHits(places: Place[], region: RegionKey): Hit[] {
    const hits: Hit[] = [];
    for (const p of places) {
        if ((p.precision === 'region' ? p.regionHint : regionAt(p.pos)) !== region) continue;
        if (p.kind === 'landmark') {
            hits.push({ p, body: null, label: placeTitle(p), sub: placeWhat(p) });
            continue;
        }
        // An unnamed body only when it is notable (Gelfi-2, visited in an episode), going by its designation
        const bodies = p.bodies.filter((b) => b.kind !== 'star' && (!b.unnamed || notable(b))).map((b) => bodyHit(p, b));
        if (notable(p) || bodies.length === 0) hits.push({ p, body: null, label: placeTitle(p), sub: placeWhat(p) });
        hits.push(...bodies);
    }
    return hits.sort((a, b) => byNotability(a, b) || a.label.localeCompare(b.label));
}
