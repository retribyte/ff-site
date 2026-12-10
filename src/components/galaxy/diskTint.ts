// The accretion disk tinted by the star a black hole feeds on (`feederOf` in data.ts).
//
// The tint is artistic license: a real disk's color comes from its heat (hottest, and bluest, at
// its inner edge), not from what it ate. The whole disk takes the star's color, 
// keeping the picture's brightness, so its hot inner edge is the brightest.
//
// Tinted once per color on a canvas, then cached, never as a CSS filter: a filter would be worked
// out again on every frame the disk turns (see AccretionDisk.tsx).

import { useEffect, useState } from 'react';

export const DISK_SRC = '/galaxy/accretion-disk.webp';

/**
 * Recolors the disk picture's pixels in place (RGBA, `size` square), `rgb` 0–255. Each pixel keeps
 * its brightness: dim gas is a dark shade of the star's color, bright gas the color itself, and
 * the brightest goes to white.
 */
export function tintDisk(data: Uint8ClampedArray, size: number, rgb: [number, number, number]) {
    // A dark star color would leave the disk unlit: the color at full brightness, its hue kept
    const top = Math.max(...rgb, 1);
    const tint = rgb.map((c) => c / top);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            if (!data[i + 3]) continue;
            const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
            // How bright, lifted so the mid disk is not muddy; past 1, toward white
            const v = Math.min(1.6, (lum / 0.45) ** 0.75);
            for (let k = 0; k < 3; k++) {
                const shade = v <= 1 ? tint[k] * v : tint[k] + (1 - tint[k]) * ((v - 1) / 0.6);
                data[i + k] = 255 * shade;
            }
        }
    }
}

/** Any CSS color as 0–255 RGB, read back through a canvas (which normalizes it), or null. */
function toRgb(color: string): [number, number, number] | null {
    const ctx = document.createElement('canvas').getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#000';
    ctx.fillStyle = color;
    const hex = /^#([0-9a-f]{6})$/i.exec(ctx.fillStyle);
    if (hex) {
        const n = parseInt(hex[1], 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    const rgba = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(ctx.fillStyle);
    return rgba ? [+rgba[1], +rgba[2], +rgba[3]] : null;
}

let source: Promise<ImageData> | null = null;
const tinted = new Map<string, Promise<string>>();
/** The tinted pictures already made, so a disk drawn again (another system, back again) shows at once. */
const done = new Map<string, string>();

function loadSource(): Promise<ImageData> {
    source ??= new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            const ctx = canvas.getContext('2d');
            if (!ctx) return reject(new Error('no 2d canvas'));
            ctx.drawImage(img, 0, 0);
            resolve(ctx.getImageData(0, 0, canvas.width, canvas.height));
        };
        img.onerror = () => reject(new Error(`could not load ${DISK_SRC}`));
        img.src = DISK_SRC;
    });
    return source;
}

/** The disk tinted to `color`, as an object URL kept for the page's life (a few colors at most). */
function tintedUrl(color: string): Promise<string> {
    let url = tinted.get(color);
    if (!url) {
        url = loadSource().then((src) => {
            const rgb = toRgb(color);
            if (!rgb) return DISK_SRC;
            const pixels = new ImageData(new Uint8ClampedArray(src.data), src.width, src.height);
            tintDisk(pixels.data, src.width, rgb);
            const canvas = document.createElement('canvas');
            canvas.width = src.width;
            canvas.height = src.height;
            canvas.getContext('2d')?.putImageData(pixels, 0, 0);
            return new Promise<string>((resolve) => canvas.toBlob((blob) => resolve(blob ? URL.createObjectURL(blob) : DISK_SRC), 'image/webp', 0.9));
        });
        url.then((u) => done.set(color, u), () => {});
        // A failure falls back to the plain disk, and may be tried again later
        url.catch(() => tinted.delete(color));
        tinted.set(color, url);
    }
    return url;
}

/** Starts making the tinted disks for these colors, so a system opened later shows its disk at once (`MapApp`, when the places load). */
export function prepareDiskTints(colors: string[]) {
    for (const color of new Set(colors)) tintedUrl(color).catch(() => {});
}

/**
 * The disk picture to draw: the plain one for an untinted disk, else the tinted one, or null
 * while it is being made (the disk waits, so it never shows the plain orange first; a failed
 * tint falls back to the plain picture).
 */
export function useDiskImage(tint: string | undefined): string | null {
    const [ready, setReady] = useState<{ tint: string; url: string } | null>(null);
    useEffect(() => {
        if (!tint || done.has(tint)) return;
        let live = true;
        tintedUrl(tint).then(
            (url) => live && setReady({ tint, url }),
            () => live && setReady({ tint, url: DISK_SRC }),
        );
        return () => {
            live = false;
        };
    }, [tint]);
    if (!tint) return DISK_SRC;
    return done.get(tint) ?? (ready?.tint === tint ? ready.url : null);
}
