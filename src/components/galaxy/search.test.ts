import { describe, expect, it } from 'vitest';
import type { Body, Place, WikiInfo } from './data';
import { featuredBody, findFolded, matchScore, placeWhat, regionHits, searchHits } from './search';

let nextId = 1;
const wiki = (links = 0): WikiInfo => ({ page: 'Page', links });
const body = (kind: Body['kind'], name: string, extra: Partial<Body> = {}): Body =>
    ({ id: nextId++, kind, parentId: null, name, unnamed: false, ordinal: null, num: 0, gu: '', type: 'rocky', radiusKm: 1000, orbit: 1, travelogue: [], ...extra }) as Body;
// Every test place sits in GU space (precision 'region'), so no territory picture is needed
const place = (name: string, bodies: Body[], extra: Partial<Place> = {}): Place =>
    ({ id: nextId++, kind: 'system', name, placeholder: false, precision: 'region', regionHint: 'gu', pos: [0, 0, 0], bodies, travelogue: [], ...extra }) as Place;

describe('matchScore', () => {
    it('ranks the whole name, then its start, then a word start, then anywhere', () => {
        expect(matchScore('Gelfi', 'gelfi')).toBe(100);
        expect(matchScore('Gelfi-2', 'gelfi')).toBe(70);
        expect(matchScore('Lanus Epsilon', 'eps')).toBe(50);
        expect(matchScore('Semarius', 'mar')).toBe(25);
        expect(matchScore('Sol', 'x')).toBe(0);
    });
});

describe('searchHits', () => {
    it('lets a system give way to a planet inside it that matches too', () => {
        const gelfi = place('Gelfi', [body('star', 'Gelfi'), body('planet', 'Gelfi-2', { unnamed: true, gu: 'Gelfi-2', num: 2 })]);
        const hits = searchHits([gelfi], 'gelfi');
        expect(hits.map((h) => h.label)).toEqual(['Gelfi-2']);
        expect(hits[0].sub).toBe('Rocky planet in Gelfi');
    });

    it('keeps a notable system beside its planets', () => {
        const sol = place('Sol', [body('star', 'Sol'), body('planet', 'Solace', { gu: 'Sol-3' })], { wiki: wiki() });
        expect(searchHits([sol], 'sol').map((h) => h.label)).toEqual(['Sol', 'Solace']);
    });

    it('finds a named body by designation only when the query looks like one', () => {
        const sol = place('Sol', [body('star', 'Sol'), body('planet', 'Earth', { gu: 'Sol-3' })]);
        expect(searchHits([sol], 'sol').map((h) => h.label)).toEqual(['Sol']);
        expect(searchHits([sol], 'sol-3').map((h) => h.label)).toEqual(['Earth']);
    });

    it('puts planets above systems, a wiki article above none, and the more linked article first', () => {
        const a = place('Vimburgra', [body('star', 'Vimburgra')]);
        const b = place('Ix', [body('star', 'Ix'), body('planet', 'Vimbo')]);
        const c = place('Qa', [body('star', 'Qa'), body('planet', 'Vimbu', { wiki: wiki(1) }), body('planet', 'Vimba', { wiki: wiki(9) })]);
        expect(searchHits([a, b, c], 'vim').map((h) => h.label)).toEqual(['Vimba', 'Vimbu', 'Vimbo', 'Vimburgra']);
    });
});

describe('accents and stars', () => {
    it('finds an accented name typed plainly, and the other way round', () => {
        const araia = place('Araia', [body('star', 'Araia'), body('planet', 'Domoleáin')]);
        expect(searchHits([araia], 'domoleain').map((h) => h.label)).toEqual(['Domoleáin']);
        expect(searchHits([araia], 'domoleáin').map((h) => h.label)).toEqual(['Domoleáin']);
    });

    it('marks the matching letters of the name as written', () => {
        const marked = (text: string, q: string) => {
            const at = findFolded(text, q);
            return at && text.slice(...at);
        };
        expect(marked('Domoleáin', 'leai')).toBe('leái');
        expect(marked('Domolea\u0301in', 'leai')).toBe('lea\u0301i');
        expect(marked('Domolea\u0301', 'lea')).toBe('lea\u0301');
        expect(marked('Sol', 'x')).toBeNull();
        expect(marked('Sol', '')).toBeNull();
    });

    it('finds a star by its own name, without hiding its system', () => {
        const alpha = place('Alpha Centauri', [body('star', 'Alpha Centauri'), body('star', 'Proxima'), body('star', 'Alpha Minor'), body('star', 'Alpha Centauri-C', { unnamed: true })]);
        expect(searchHits([alpha], 'proxima').map((h) => h.label)).toEqual(['Proxima']);
        expect(searchHits([alpha], 'alpha').map((h) => h.label).sort()).toEqual(['Alpha Centauri', 'Alpha Minor']);
    });
});

describe('regionHits', () => {
    const sagA = place('Sagittarius A', [body('star', 'Sagittarius A', { type: 'black_hole' }), body('station', 'RSJENO base')], { wiki: wiki(7) });
    const araia = place('Araia', [body('star', 'Araia', { type: 'sunlike' }), body('planet', 'Domoleáin', { wiki: wiki(0) })]);
    const silord = place('Silord', [body('star', 'Silord', { type: 'sunlike' }), body('planet', 'Barbona', { wiki: wiki(7) })]);
    const sol = place('Sol', [body('star', 'Sol', { type: 'sunlike' }), body('planet', 'Earth', { wiki: wiki(28) }), body('moon', 'Phobos'), body('planet', 'Sol-9', { unnamed: true, gu: 'Sol-9' })]);
    const test = place('Duo Test', [body('star', 'Duo Test', { type: 'orange' }), body('planet', 'Duo Prime')], { note: 'Not canon' });
    const lonely = place('Jegon', [body('star', 'Jegon', { type: 'red_dwarf' })]);
    const elsewhere = place('Vega', [body('star', 'Vega'), body('planet', 'Vegan', { wiki: wiki(50) })], { regionHint: 'ade' });
    const hits = regionHits([lonely, test, sol, araia, silord, sagA, elsewhere], 'gu');
    const labels = hits.map((h) => h.label);

    it('lists the bodies, most linked articles first, with a notable system in its place among them', () => {
        expect(labels.slice(0, 4)).toEqual(['Earth', 'Barbona', 'Sagittarius A', 'Domoleáin']);
    });

    it('leaves out a system its bodies stand for, and unnamed bodies', () => {
        expect(labels).not.toContain('Araia');
        expect(labels).not.toContain('Sol');
        expect(labels).not.toContain('Sol-9');
        expect(labels).not.toContain('Vegan');
    });

    it('lists an unnamed body visited in an episode, by its designation, in place of its system', () => {
        const tag = { id: 1, creatorId: 1, episodeSlug: 'are_you_not_entertained' };
        const gelfi = place('Gelfi', [body('star', 'Gelfi'), body('planet', 'Gelfi-2', { unnamed: true, gu: 'Gelfi-2', travelogue: [tag] as Body['travelogue'] })]);
        expect(regionHits([gelfi, lonely], 'gu').map((h) => h.label)).toEqual(['Gelfi-2', 'Jegon']);
    });

    it('puts what has no article after what has, and a system with nothing named in it last', () => {
        expect(labels.slice(4)).toEqual(['Duo Prime', 'Phobos', 'RSJENO base', 'Jegon']);
    });

    it('says which system a body is in, and what a system holds', () => {
        expect(hits.find((h) => h.label === 'Domoleáin')?.sub).toBe('Rocky planet in Araia');
        expect(placeWhat(sol)).toBe('Sun-like star of Earth');
        expect(placeWhat(lonely)).toBe('Red dwarf star');
    });
});

describe('featuredBody', () => {
    const tag = { id: 1, creatorId: 1, episodeSlug: 'ff2_01', episode: null } as unknown as Body['travelogue'][number];

    it('picks the most notable planet, moon or station', () => {
        const qa = place('Qa', [body('star', 'Qa'), body('planet', 'Vimbu', { wiki: wiki(1), num: 1 }), body('planet', 'Vimba', { wiki: wiki(9), num: 2 })]);
        expect(featuredBody(qa)?.name).toBe('Vimba');
    });

    it('lets a famous moon or station stand for its system', () => {
        const milban = place('Milbanar', [body('star', 'Milbanar'), body('planet', 'Milbanar-1', { unnamed: true, num: 1 }), body('moon', 'Milban', { wiki: wiki(3) })]);
        expect(featuredBody(milban)?.name).toBe('Milban');
        const kyl = place('Kyl', [body('star', 'Kyl'), body('planet', 'Kyl-2', { unnamed: true, num: 2 }), body('station', 'KYL Trade Center', { travelogue: [tag] })]);
        expect(featuredBody(kyl)?.name).toBe('KYL Trade Center');
    });

    it('takes the lowest numbered planet among equals, and a planet over a moon', () => {
        const plain = place('Plain', [body('star', 'Plain'), body('moon', 'Ab', { num: 1 }), body('planet', 'Cee', { num: 3 }), body('planet', 'Bee', { num: 2 })]);
        expect(featuredBody(plain)?.name).toBe('Bee');
    });

    it('keeps the star for a landmark, a system with nothing to show, or a system more notable than its bodies', () => {
        expect(featuredBody(place('Gate', [], { kind: 'landmark' }))).toBeNull();
        expect(featuredBody(place('Lonely', [body('star', 'Lonely'), body('belt', 'Lonely-I')]))).toBeNull();
        expect(featuredBody(place('Sol', [body('star', 'Sol'), body('planet', 'Solace', { num: 3 })], { wiki: wiki() }))).toBeNull();
    });
});
