// Tinting by the feeder star's color is artistic license; a real disk's color comes from its heat.
// Done once per color on a canvas and cached: a CSS filter would be recomputed every frame the disk turns.

import { useEffect, useState } from 'react';

export const DISK_SRC = '/galaxy/accretion-disk.webp';

/** In place, preserving each pixel's brightness; the brightest go to white. */
export function tintDisk(data: Uint8ClampedArray, size: number, rgb: [number, number, number]) {
    // Normalize to full brightness, or a dark star color would leave the disk unlit
    const top = Math.max(...rgb, 1);
    const tint = rgb.map((c) => c / top);
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            if (!data[i + 3]) continue;
            const lum = (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
            // Lifted so the mid disk isn't muddy
            const v = Math.min(1.6, (lum / 0.45) ** 0.75);
            for (let k = 0; k < 3; k++) {
                const shade = v <= 1 ? tint[k] * v : tint[k] + (1 - tint[k]) * ((v - 1) / 0.6);
                data[i + k] = 255 * shade;
            }
        }
    }
}

/** Parses any CSS color by letting a canvas normalize it. */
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

/** Object URLs are never revoked; there are only a few colors. */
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
        url.catch(() => tinted.delete(color));
        tinted.set(color, url);
    }
    return url;
}

/** Called when places load, so a system opened later shows its disk at once. */
export function prepareDiskTints(colors: string[]) {
    for (const color of new Set(colors)) tintedUrl(color).catch(() => {});
}

/** Null while the tint is being made, so the plain orange never flashes first; a failed tint falls back to plain. */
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
