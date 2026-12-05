import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// Every length in the stylesheets comes out to a whole pixel at the 16px root, so the
// pixel font (Ari, crisp only when a run of text starts on a whole pixel) never inherits
// a fraction from padding, gaps or margins. See PLAN-pixel-grid.md.
//   - rem values are multiples of 0.0625rem (1px); prefer 0.125rem / 0.25rem steps;
//   - nothing under 0.25rem in rem: write borders, hairlines and nudges in px;
//   - font sizes are even px (rem in 0.125rem steps, or even px).

const SRC = path.resolve(import.meta.dirname, '..');

function scssFiles(dir: string): string[] {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === 'prototype' ? [] : scssFiles(p);
        return e.name.endsWith('.scss') ? [p] : [];
    });
}

// Blank out comments but keep line breaks, so line numbers still match.
function stripComments(css: string): string {
    return css
        .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
        .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const REM = /(?<![\w.-])(-?\d*\.?\d+)rem\b/g;
const PX = /(?<![\w.-])(-?\d*\.?\d+)px\b/g;
const whole = (n: number) => Math.abs(n - Math.round(n)) < 1e-6;

interface Offence { where: string; why: string }

function audit(): Offence[] {
    const out: Offence[] = [];
    for (const file of scssFiles(SRC)) {
        const rel = path.relative(path.resolve(SRC, '..'), file);
        stripComments(fs.readFileSync(file, 'utf8')).split('\n').forEach((line, i) => {
            const where = `${rel}:${i + 1}: ${line.trim()}`;
            for (const m of line.matchAll(REM)) {
                const v = Math.abs(parseFloat(m[1]));
                if (!whole(v * 16)) out.push({ where, why: `${m[0]} = ${v * 16}px, not a whole pixel` });
                else if (v > 0 && v < 0.25) out.push({ where, why: `${m[0]} is under 4px: write it in px` });
            }
            for (const m of line.matchAll(PX)) {
                if (!whole(parseFloat(m[1]))) out.push({ where, why: `${m[0]} is not a whole pixel` });
            }
            // Font sizes: the size in `font-size:` or `font:` (not the line-height after a slash).
            const font = line.match(/(?:^|[\s;{])font(-size)?\s*:\s*([^;]*)/);
            if (font) {
                const value = font[2].replace(/\/\s*[\d.]+(px|rem|em)?/g, '');
                for (const m of value.matchAll(/(?<![\w.-])(\d*\.?\d+)(px|rem)\b/g)) {
                    const px = parseFloat(m[1]) * (m[2] === 'rem' ? 16 : 1);
                    if (whole(px) && Math.round(px) % 2) out.push({ where, why: `font size ${m[0]} = ${px}px is odd: font sizes are even px` });
                }
            }
        });
    }
    return out;
}

describe('stylesheet lengths are whole pixels', () => {
    it('has no fractional, sub-4px rem or odd font-size values', () => {
        const offences = audit().map((o) => `${o.where}\n    ${o.why}`);
        expect(offences, `\n${offences.join('\n')}\n`).toEqual([]);
    });
});
