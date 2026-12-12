// Writes public/galaxy/accretion-disk.webp (deterministic): node scripts/paint-accretion-disk.mjs
// The middle is transparent: AccretionDisk.tsx draws the shadow and photon ring as SVG so they stay
// crisp at any zoom. Its SHADOW must match HOLE here.

import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const SIZE = 512;
const HOLE = 0.24;
const INNER = 0.3;

function hash(i, j) {
    let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Wraps every `period` along x, so it closes round the circle. */
function noise(x, y, period) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const w = (i) => ((i % period) + period) % period;
    const a = hash(w(xi), yi);
    const b = hash(w(xi + 1), yi);
    const c = hash(w(xi), yi + 1);
    const d = hash(w(xi + 1), yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x, y, period, octaves) {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let o = 0, f = 1; o < octaves; o++, f *= 2) {
        sum += amp * noise(x * f, y * f, period * f);
        norm += amp;
        amp *= 0.5;
    }
    return sum / norm;
}

const smooth = (a, b, v) => {
    const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
};

// Ember red to orange to a pale yellow-white at the hottest: [at, r, g, b]
const RAMP = [
    [0, 40, 4, 0],
    [0.3, 130, 24, 2],
    [0.55, 214, 72, 10],
    [0.78, 255, 140, 40],
    [1, 255, 226, 160],
];

function ramp(v) {
    for (let i = 1; i < RAMP.length; i++) {
        if (v <= RAMP[i][0]) {
            const [a0, ...c0] = RAMP[i - 1];
            const [a1, ...c1] = RAMP[i];
            const t = (v - a0) / (a1 - a0);
            return c0.map((c, k) => c + (c1[k] - c) * t);
        }
    }
    return RAMP[RAMP.length - 1].slice(1);
}

const out = Buffer.alloc(SIZE * SIZE * 4);
const half = SIZE / 2;
for (let py = 0; py < SIZE; py++) {
    for (let px = 0; px < SIZE; px++) {
        const dx = (px + 0.5 - half) / half;
        const dy = (py + 0.5 - half) / half;
        const r = Math.hypot(dx, dy);
        if (r >= 1 || r < HOLE) continue;
        const a = Math.atan2(dy, dx);
        const profile = smooth(INNER - 0.02, INNER + 0.07, r) * Math.pow(INNER / Math.max(r, INNER), 1.3) * (1 - smooth(0.62, 1, r));
        const u = a + 2.4 * Math.log(r);
        const streak = fbm((((u / (2 * Math.PI)) % 1) + 1) % 1 * 10, Math.log(r) * 16, 10, 5);
        // Doppler beaming: the approaching side is brighter
        const beam = 1 + 0.15 * Math.cos(a - Math.PI);
        const v = Math.max(0, Math.min(1, profile * beam * (0.4 + 1.3 * Math.pow(streak, 1.6))));
        const [cr, cg, cb] = ramp(v);
        const dark = 1 - smooth(0.26, 0.34, r);
        const glow = Math.min(1, v * 2.2);
        const alpha = glow + dark * (1 - glow);
        // The glow laid over black, stored unpremultiplied
        const i = (py * SIZE + px) * 4;
        out[i] = Math.round((cr * glow) / Math.max(alpha, 1e-6));
        out[i + 1] = Math.round((cg * glow) / Math.max(alpha, 1e-6));
        out[i + 2] = Math.round((cb * glow) / Math.max(alpha, 1e-6));
        out[i + 3] = Math.round(255 * alpha);
    }
}

const file = fileURLToPath(new URL('../public/galaxy/accretion-disk.webp', import.meta.url));
// Must stay untagged (no ICC profile): browsers color-manage tagged images but not the SVG drawn
// around them, so they mismatch on wide-gamut screens. Never call withMetadata/keepIccProfile.
await sharp(out, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ quality: 88, alphaQuality: 100 }).toFile(file);
const written = await sharp(file).metadata();
if (written.hasProfile || written.icc) throw new Error(`${file} came out with a color profile; it must be untagged`);
console.log(`Wrote ${file} (untagged)`);
