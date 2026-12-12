import { describe, expect, it } from 'vitest';
import { streamOutline } from './stream';

describe('streamOutline', () => {
    it('starts inside the star on the side facing the hole and lands on the disk ahead of it', () => {
        // The star to the right of the hole
        const s = streamOutline([100, 0], 10, [0, 0], 40);
        expect(s).not.toBeNull();
        expect(s!.from[0]).toBeCloseTo(95);
        expect(s!.from[1]).toBeCloseTo(0);
        // Meets the rim, then ends halfway into the disk
        expect(Math.hypot(...s!.enter)).toBeLessThanOrEqual(34);
        expect(Math.hypot(...s!.enter)).toBeGreaterThan(30);
        expect(Math.hypot(...s!.to)).toBeCloseTo(20);
        // Counterclockwise on screen (y runs down) from the star's side: above the hole
        expect(s!.to[1]).toBeLessThan(0);
        expect(s!.d.startsWith('M')).toBe(true);
    });

    it('draws nothing when the two overlap', () => {
        expect(streamOutline([40, 0], 10, [0, 0], 40)).toBeNull();
    });
});
