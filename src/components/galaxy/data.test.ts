import { describe, expect, it } from 'vitest';
import { childrenInOrder, designate, pairZoneLimits, feederOf, freeBand, hasDisk, hostOf, starDrawPx, isMainSequence, lumOf, mainSequenceType, massOf, letters, MOON_ORBIT_REFS, ORBIT_REFS, roman, SIZE_REFS, vary, type Body, type BodyKind, type Ref } from './data';

let nextId = 1;
function body(kind: BodyKind, parentId: number | null, orbit: number, extra: Partial<Body> = {}): Body {
    return { id: nextId++, kind, parentId, name: '', unnamed: true, ordinal: null, num: 0, gu: '', type: 'rocky', radiusKm: 1000, orbit, travelogue: [], ...extra };
}
const named = (name: string) => ({ name, unnamed: false });
const gu = (bodies: Body[]) => Object.fromEntries(bodies.map((b) => [b.id, b.gu]));

describe('roman and letters', () => {
    it('writes numerals past XX instead of falling back to digits', () => {
        expect([1, 4, 9, 14, 20, 21, 40, 49, 90, 99, 100].map(roman)).toEqual(['I', 'IV', 'IX', 'XIV', 'XX', 'XXI', 'XL', 'XLIX', 'XC', 'XCIX', 'C']);
    });
    it('goes on from z to aa instead of starting over', () => {
        expect([1, 2, 26, 27, 28, 52, 53, 702, 703].map(letters)).toEqual(['a', 'b', 'z', 'aa', 'ab', 'az', 'ba', 'zz', 'aaa']);
    });
});

describe('designate', () => {
    it("numbers a belt by the zone it sits in, not by how many belts came before", () => {
        const star = body('star', null, 0, named('Sol'));
        const planets = [0.39, 0.72, 1, 1.52, 5.2, 9.5, 19.2, 30].map((au) => body('planet', star.id, au));
        const asteroids = body('belt', star.id, 2.7);
        const kuiper = body('belt', star.id, 42);
        const out = gu(designate([star, ...planets, asteroids, kuiper]));
        expect(out[planets[4].id]).toBe('Sol-5');
        expect(out[asteroids.id]).toBe('Sol-V');
        expect(out[kuiper.id]).toBe('Sol-IX');
    });

    it('gives the belts sharing a zone a sub-index, outward', () => {
        const star = body('star', null, 0, named('Sol'));
        const neptune = body('planet', star.id, 30, { ordinal: 8 });
        const [kuiper, scattered, oort] = [42, 100, 5000].map((au) => body('belt', star.id, au));
        const out = gu(designate([star, neptune, oort, scattered, kuiper]));
        expect([out[kuiper.id], out[scattered.id], out[oort.id]]).toEqual(['Sol-IX.1', 'Sol-IX.2', 'Sol-IX.3']);
    });

    it('counts a ring against its planet\'s moons, and a station takes no letter', () => {
        const star = body('star', null, 0, named('Sol'));
        const saturn = body('planet', star.id, 9.5, { ordinal: 6 });
        const inner = body('belt', saturn.id, 100000);
        const dock = body('station', saturn.id, 150000, { ...named('Dock'), builtYear: 3016, iteration: 2 });
        const mimas = body('moon', saturn.id, 185000);
        const eRing = body('belt', saturn.id, 300000);
        const enceladus = body('moon', saturn.id, 238000);
        const out = gu(designate([star, saturn, inner, dock, mimas, eRing, enceladus]));
        expect(out[inner.id]).toBe('Sol-6-I');
        expect(out[mimas.id]).toBe('Sol-6a');
        expect(out[enceladus.id]).toBe('Sol-6b');
        expect(out[eRing.id]).toBe('Sol-6-III');
        expect(out[dock.id]).toBe('Sol-6.3016-02');
    });

    it('designates a station round the star or a moon, and leaves one with no build year undesignated', () => {
        const star = body('star', null, 0, named('Sol'));
        const earth = body('planet', star.id, 1, { ordinal: 3 });
        const luna = body('moon', earth.id, 384400);
        const gate = body('station', star.id, 0.5, { ...named('Gate'), builtYear: 2979, iteration: 3 });
        const lunar = body('station', luna.id, 5000, { ...named('Lunar'), builtYear: -120000 });
        const old = body('station', earth.id, 42000, named('Old'));
        const out = gu(designate([star, earth, luna, gate, lunar, old]));
        expect(out[gate.id]).toBe('Sol.2979-03');
        expect(out[lunar.id]).toBe('Sol-3a.-120000-01');
        expect(out[old.id]).toBe('');
        expect(out[luna.id]).toBe('Sol-3a');
    });

    it('letters a 27th moon aa', () => {
        const star = body('star', null, 0, named('Sol'));
        const jupiter = body('planet', star.id, 5.2);
        const moons = Array.from({ length: 28 }, (_, i) => body('moon', jupiter.id, 100000 + i * 1000));
        const out = gu(designate([star, jupiter, ...moons]));
        expect([out[moons[25].id], out[moons[26].id], out[moons[27].id]]).toEqual(['Sol-1z', 'Sol-1aa', 'Sol-1ab']);
    });
});

describe('designate with several stars', () => {
    it('letters a companion star and counts its planets apart from the primary\'s', () => {
        const a = body('star', null, 0, { ...named('Gemella'), type: 'sunlike' });
        const a1 = body('planet', a.id, 1);
        const pair = body('barycenter', a.id, 3, { type: 'planets' });
        const big = body('planet', pair.id, 150000, { radiusKm: 60000, type: 'gas' });
        const small = body('planet', pair.id, 300000, { radiusKm: 30000, type: 'ice' });
        const pairMoon = body('moon', pair.id, 900000);
        const b = body('star', a.id, 40, { type: 'red_dwarf' });
        const b1 = body('planet', b.id, 0.5);
        const b2 = body('planet', b.id, 2);
        const belt = body('belt', b.id, 1.2, { width: 0.4 });
        const dock = body('station', b.id, 0.3, { ...named('Dock'), builtYear: 3016, iteration: 2 });
        const out = designate([a, a1, pair, big, small, pairMoon, b, b1, b2, belt, dock], 'Gemella');
        const byId = Object.fromEntries(out.map((x) => [x.id, x]));
        expect(byId[a.id].gu).toBe('Gemella-A');
        expect(byId[b.id].gu).toBe('Gemella-B');
        expect(byId[b.id].name).toBe('Gemella-B');
        expect(byId[a1.id].gu).toBe('Gemella-A-1');
        expect(byId[pair.id].gu).toBe('Gemella-A-2-AB');
        expect([byId[big.id].gu, byId[small.id].gu]).toEqual(['Gemella-A-2-A', 'Gemella-A-2-B']);
        expect(byId[pairMoon.id].gu).toBe('Gemella-A-2-ABa');
        expect([byId[b1.id].gu, byId[b2.id].gu]).toEqual(['Gemella-B-1', 'Gemella-B-2']);
        expect(byId[belt.id].gu).toBe('Gemella-B-II');
        expect(byId[dock.id].gu).toBe('Gemella-B.3016-02');
        // Each pair's reach and colors, for drawing it
        expect(byId[pair.id].radiusKm).toBe(330000);
        expect(byId[pair.id].pairColors).toHaveLength(2);
    });

    it('names a pair of stars by both letters, the heavier A, and counts the planets round both', () => {
        const duo = body('barycenter', null, 0, { type: 'stars' });
        const red = body('star', duo.id, 0.12, { type: 'red_dwarf' });
        const orange = body('star', duo.id, 0.05, { type: 'orange' });
        const p1 = body('planet', duo.id, 2);
        const out = designate([duo, red, orange, p1], 'Duo');
        const byId = Object.fromEntries(out.map((x) => [x.id, x]));
        expect([byId[orange.id].gu, byId[red.id].gu]).toEqual(['Duo-A', 'Duo-B']);
        expect(byId[duo.id].gu).toBe('Duo-AB');
        expect(byId[duo.id].name).toBe('Duo-AB');
        expect(byId[p1.id].gu).toBe('Duo-AB-1');
    });

    it('designates a hierarchical triple', () => {
        const all = body('barycenter', null, 0, { type: 'stars' });
        const sun = body('star', all.id, 1, { type: 'sunlike' });
        const inner = body('barycenter', all.id, 1.5, { type: 'stars' });
        const c1 = body('star', inner.id, 0.01, { type: 'red_dwarf' });
        const c2 = body('star', inner.id, 0.01, { type: 'red_dwarf' });
        const out = gu(designate([all, sun, inner, c1, c2], 'Tri'));
        expect([out[sun.id], out[c1.id], out[c2.id]]).toEqual(['Tri-A', 'Tri-B', 'Tri-C']);
        expect(out[inner.id]).toBe('Tri-BC');
        expect(out[all.id]).toBe('Tri-ABC');
    });

    it('gives nothing a designation when there is nothing to designate from', () => {
        const star = body('star', null, 0);
        const planet = body('planet', star.id, 1, named('Lakos'));
        const moon = body('moon', planet.id, 1000);
        const out = designate([star, planet, moon]);
        expect(out.map((b) => b.gu)).toEqual(['', '', '']);
        expect(out.map((b) => b.num)).toEqual([0, 1, 1]);
        expect(out[2].name).toBe('Unnamed moon');
    });

    it('leaves a single star unlettered', () => {
        const sol = body('star', null, 0, named('Sol'));
        const earth = body('planet', sol.id, 1, { ordinal: 3 });
        const out = gu(designate([sol, earth]));
        expect([out[sol.id], out[earth.id]]).toEqual(['', 'Sol-3']);
    });
});

describe('vary', () => {
    const nearest = (v: number, refs: Ref[]) => refs.reduce((best, r) => (Math.abs(Math.log(v / r.value)) < Math.abs(Math.log(v / best.value)) ? r : best), refs[0]);
    const lineups: [string, Ref[]][] = [
        ['planet sizes', SIZE_REFS.slice(1)],
        ['moon sizes', SIZE_REFS.slice(0, 4)],
        ['planet orbits', ORBIT_REFS],
        ['moon orbits', MOON_ORBIT_REFS],
    ];
    it.each(lineups)('keeps a pick from the %s lineup nearest the button picked, and moves it at least 4%%', (_, refs) => {
        for (const r of refs) {
            for (let k = 0; k < 400; k++) {
                const v = vary(r.value, refs, [1e-3, 1e9]);
                expect(nearest(v, refs).key).toBe(r.key);
                expect(Math.abs(Math.log(v / r.value))).toBeGreaterThan(0.04);
                expect(Math.abs(Math.log(v / r.value))).toBeLessThanOrEqual(0.5);
            }
        }
    });

    it('stays between the bounds it is given', () => {
        for (let k = 0; k < 400; k++) {
            const v = vary(2, ORBIT_REFS, [1.8, 2.3]);
            expect(v).toBeGreaterThan(1.8);
            expect(v).toBeLessThan(2.3);
        }
    });

    it('moves along a scale with no references', () => {
        const v = vary(100, [], [1, 1e4], () => 0.99);
        expect(v).not.toBe(100);
    });
});

describe('star mass', () => {
    it('reclassifies a main-sequence star from its mass, the usual type masses landing on their own type', () => {
        expect([0.1, 0.3, 0.6, 1, 1.2, 2, 3, 15, 200].map(mainSequenceType)).toEqual(['red_dwarf', 'red_dwarf', 'orange', 'sunlike', 'sunlike', 'white', 'blue_giant', 'blue_giant', 'blue_giant']);
        expect(['red_giant', 'neutron', 'black_hole'].some(isMainSequence)).toBe(false);
    });
    it('uses the type\'s mass and light until a mass is set; light then follows it on the main sequence only', () => {
        const sun = body('star', null, 0, { type: 'sunlike' });
        expect([massOf([sun], sun), lumOf([sun], sun)]).toEqual([1, 1]);
        const heavy = { ...sun, massSun: 2 };
        expect(massOf([heavy], heavy)).toBe(2);
        expect(lumOf([heavy], heavy)).toBeCloseTo(2 ** 3.5);
        const giant = body('star', null, 0, { type: 'red_giant', massSun: 3 });
        expect([massOf([giant], giant), lumOf([giant], giant)]).toEqual([3, 400]);
        const hole = body('star', null, 0, { type: 'black_hole', massSun: 1e-6 });
        expect(hostOf([hole], hole)).toEqual({ lum: 0, mass: 1e-6, hole: true });
    });
    it('weighs a pair of stars as the sum of their set masses', () => {
        const pair = body('barycenter', null, 0, { type: 'stars' });
        const a = body('star', pair.id, 0.2, { type: 'sunlike', massSun: 1.1 });
        const b = body('star', pair.id, 0.3, { type: 'red_dwarf' });
        expect(massOf([pair, a, b], pair)).toBeCloseTo(1.4);
    });
    it('draws a black hole by its mass, in log steps between a floor and a ceiling; other stars by type', () => {
        expect(starDrawPx({ type: 'black_hole' })).toBe(20);
        expect(starDrawPx({ type: 'black_hole', massSun: 10 })).toBe(20);
        expect(starDrawPx({ type: 'black_hole', massSun: 4305599 })).toBeCloseTo(65.1, 1);
        expect([starDrawPx({ type: 'black_hole', massSun: 1e-9 }), starDrawPx({ type: 'black_hole', massSun: 1e11 })]).toEqual([6, 100]);
        expect(starDrawPx({ type: 'sunlike', massSun: 1e6 })).toBe(24);
    });
});

describe('accretion disks', () => {
    it('gives a disk to a supermassive black hole, and to a small one only when a star feeds it', () => {
        const sgr = body('star', null, 0, { type: 'black_hole', massSun: 4305599 });
        expect(hasDisk([sgr], sgr)).toBe(true);
        const lone = body('star', null, 0, { type: 'black_hole' });
        expect(hasDisk([lone], lone)).toBe(false);
        // One of a pair with a star
        const pair = body('barycenter', null, 0, { type: 'stars' });
        const hole = body('star', pair.id, 0.1, { type: 'black_hole' });
        const sun = body('star', pair.id, 0.2, { type: 'sunlike' });
        expect(hasDisk([pair, hole, sun], hole)).toBe(true);
        expect(hasDisk([pair, hole, sun], sun)).toBe(false);
        // A star going round it, or it going round a star
        const host = body('star', null, 0, { type: 'black_hole' });
        const companion = body('star', host.id, 40, { type: 'red_dwarf' });
        expect(hasDisk([host, companion], host)).toBe(true);
        const star = body('star', null, 0, { type: 'orange' });
        const round = body('star', star.id, 40, { type: 'black_hole' });
        expect(hasDisk([star, round], round)).toBe(true);
        // Another black hole feeds nothing
        const twin = body('star', pair.id, 0.2, { type: 'black_hole' });
        expect(hasDisk([pair, hole, twin], hole)).toBe(false);
    });

    it('lists a pair before what circles it, but a companion star by its orbit', () => {
        const pair = body('barycenter', null, 0, { type: 'stars' });
        const b = body('star', pair.id, 23, { type: 'blue_giant', letter: 'B' });
        const a = body('star', pair.id, 0.2, { type: 'black_hole', letter: 'A' });
        const planet = body('planet', pair.id, 4.4, { type: 'gas' });
        expect(childrenInOrder([pair, planet, b, a], pair.id)).toEqual([a, b, planet]);
        const sun = body('star', null, 0, { type: 'sunlike' });
        const inner = body('planet', sun.id, 1, { type: 'rocky' });
        const companion = body('star', sun.id, 40, { type: 'red_dwarf' });
        const outer = body('planet', sun.id, 50, { type: 'ice' });
        expect(childrenInOrder([sun, outer, companion, inner], sun.id)).toEqual([inner, companion, outer]);
        expect(childrenInOrder([sun, outer, companion, inner], null)).toEqual([sun]);
    });

    it('keeps a pair inside what circles it, and that outside the pair', () => {
        const pair = body('barycenter', null, 0, { type: 'stars' });
        const a = body('star', pair.id, 0.01, { type: 'black_hole' });
        const b = body('star', pair.id, 0.2, { type: 'blue_giant' });
        const planet = body('planet', pair.id, 4.39, { type: 'gas' });
        const all = [pair, a, b, planet];
        // One of the pair stays inside the first planet
        expect(pairZoneLimits(all, b, pair)[0]).toBe(0);
        expect(pairZoneLimits(all, b, pair)[1]).toBeCloseTo(4.39 * 0.99);
        // The planet stays outside the farther star
        expect(pairZoneLimits(all, planet, pair)[0]).toBeCloseTo(0.2 * 1.01);
        // A belt's inner edge (`BodyFields` adds the width)
        expect(pairZoneLimits(all, { kind: 'belt', type: 'rocky', width: 1 }, pair)[0]).toBeCloseTo(0.2 * 1.01 + 0.5);
        // An inner pair reaches its orbit plus its own farther star's
        const inner = body('barycenter', pair.id, 1, { type: 'stars' });
        const c = body('star', inner.id, 0.5, { type: 'orange' });
        const d = body('star', inner.id, 0.3, { type: 'red_dwarf' });
        const withInner = [pair, a, inner, c, d, planet];
        expect(pairZoneLimits(withInner, planet, pair)[0]).toBeCloseTo(1.5 * 1.01);
        expect(pairZoneLimits(withInner, inner, pair)[1]).toBeCloseTo(4.39 * 0.99 - 0.5);
        // Nothing limits a body round a single star
        const sun = body('star', null, 0, { type: 'sunlike' });
        expect(pairZoneLimits([sun, planet], planet, sun)).toEqual([0, Infinity]);
    });

    it("keeps what circles one of a pair within a third of the pair's distance", () => {
        const pair = body('barycenter', null, 0, { type: 'stars' });
        const a = body('star', pair.id, 1, { type: 'blue_giant' });
        const b = body('star', pair.id, 8, { type: 'white' });
        const planet = body('planet', a.id, 2);
        const all = [pair, a, b, planet];
        expect(pairZoneLimits(all, planet, a)).toEqual([0, expect.closeTo(3 * 0.99)]);
        // The stars stay at least three times the planet's orbit apart
        expect(pairZoneLimits(all, b, pair)[0]).toBeCloseTo(6 * 1.01 - 1);
        // A planet circling both stars is not limited by it
        expect(pairZoneLimits(all, body('planet', pair.id, 71.7), pair)[1]).toBe(Infinity);
        // Round an inner pair that is one of the outer pair's stars
        const inner = body('barycenter', pair.id, 1, { type: 'stars' });
        const withInner = [pair, inner, body('star', inner.id, 0.1), body('star', inner.id, 0.1), b];
        expect(pairZoneLimits(withInner, { kind: 'planet', type: 'rocky' }, inner)[1]).toBeCloseTo(3 * 0.99);
        // Round one planet of a pair, in km
        const planets = body('barycenter', null, 0, { type: 'planets' });
        const p1 = body('planet', planets.id, 30000);
        const p2 = body('planet', planets.id, 60000);
        const moon = body('moon', p1.id, 20000);
        const twins = [planets, p1, p2, moon];
        expect(pairZoneLimits(twins, moon, p1)[1]).toBeCloseTo(30000 * 0.99);
        expect(pairZoneLimits(twins, p2, planets)[0]).toBeCloseTo(60000 * 1.01 - 30000);
    });

    it('feeds a black hole from its nearest star only', () => {
        const pair = body('barycenter', null, 0, { type: 'stars' });
        const hole = body('star', pair.id, 0.1, { type: 'black_hole' });
        const partner = body('star', pair.id, 0.2, { type: 'blue_giant' });
        const far = body('star', hole.id, 30, { type: 'red_dwarf' });
        // The pair partner beats a star going round it
        expect(feederOf([pair, hole, partner, far], hole)).toBe(partner);
        // Without a partner, the nearest of the stars going round it
        const host = body('star', null, 0, { type: 'black_hole' });
        const near = body('star', host.id, 2, { type: 'orange' });
        const out = body('star', host.id, 40, { type: 'red_dwarf' });
        expect(feederOf([host, out, near], host)).toBe(near);
        // Else the star it goes round
        const sun = body('star', null, 0, { type: 'orange' });
        const round = body('star', sun.id, 40, { type: 'black_hole' });
        expect(feederOf([sun, round], round)).toBe(sun);
        // In a pair of pairs, the nearest star of the other pair
        const outer = body('barycenter', null, 0, { type: 'stars' });
        const lone = body('star', outer.id, 5, { type: 'black_hole' });
        const inner = body('barycenter', outer.id, 5, { type: 'stars' });
        const a = body('star', inner.id, 0.3, { type: 'red_dwarf' });
        const b = body('star', inner.id, 0.1, { type: 'orange' });
        expect(feederOf([outer, lone, inner, a, b], lone)).toBe(b);
        // A supermassive one with nothing near still has a disk, but no feeder
        const sgr = body('star', null, 0, { type: 'black_hole', massSun: 4.3e6 });
        expect(feederOf([sgr], sgr)).toBeUndefined();
        expect(hasDisk([sgr], sgr)).toBe(true);
    });
});

describe('freeBand', () => {
    const star = body('star', null, 0);
    it('keeps the band when nothing is in it', () => {
        expect(freeBand([star, body('planet', star.id, 10)], star.id, [0.95, 1.5])).toEqual([0.95, 1.5]);
    });
    it('keeps the free part of the band beside a neighbour', () => {
        const [lo, hi] = freeBand([star, body('planet', star.id, 1)], star.id, [0.95, 1.5]);
        expect(lo).toBeCloseTo(1.2);
        expect(hi).toBe(1.5);
    });
    it('moves to the nearest free stretch when the band is full', () => {
        const bodies = [star, body('planet', star.id, 0.9), body('planet', star.id, 1.3), body('planet', star.id, 3)];
        const [lo, hi] = freeBand(bodies, star.id, [0.95, 1.5]);
        expect(lo).toBeCloseTo(1.56);
        expect(hi).toBeCloseTo(2.5);
    });
    it('keeps out of a belt by its width', () => {
        const [lo] = freeBand([star, body('belt', star.id, 1, { width: 0.4 })], star.id, [0.95, 1.5]);
        expect(lo).toBeCloseTo(1.44);
    });
    it('ignores stations and other stars\' bodies', () => {
        const other = body('star', null, 0);
        expect(freeBand([star, other, body('station', star.id, 1), body('planet', other.id, 1)], star.id, [0.95, 1.5])).toEqual([0.95, 1.5]);
    });
});
